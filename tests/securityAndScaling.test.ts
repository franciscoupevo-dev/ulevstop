import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createAppServer } from '../server.ts';
import {
  type TokenVerifierFn,
  getAdminAlignmentReport,
  signAdminDelegation,
} from '../src/server/adminSecurity.ts';
import {
  validateProductionSecurityConfig,
  verifyMissionAttestation,
} from '../src/server/progressionSecurity.ts';
import { RoomManager } from '../src/server/roomManager.ts';
import { ServerStateStore, assertMultiInstanceSafety } from '../src/server/stateStore.ts';
import type { RoomState } from '../src/shared/gameTypes.ts';

function connectClient(url: string, authToken?: string, originHeader?: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioClient(url, {
      transports: ['websocket'],
      forceNew: true,
      auth: authToken ? { token: authToken } : undefined,
      extraHeaders: originHeader ? { Origin: originHeader } : undefined,
    });
    s.on('connect', () => resolve(s));
    s.on('connect_error', (err) => {
      s.close();
      reject(err);
    });
  });
}

function emitAck<T>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: T) => resolve(res));
  });
}

const TOKEN_USERS: Record<string, { email: string; emailVerified: boolean; localId: string }> = {
  'tok-super': {
    email: 'franciscoupevo@gmail.com',
    emailVerified: true,
    localId: 'uid_super_principal',
  },
  'tok-mod': {
    email: 'moderador@ulevo.ao',
    emailVerified: true,
    localId: 'uid_moderator_b',
  },
  'tok-admin': {
    email: 'gestor@ulevo.ao',
    emailVerified: true,
    localId: 'uid_admin_c',
  },
  'tok-player1': {
    email: 'jogador1@ulevo.ao',
    emailVerified: true,
    localId: 'uid_player_1',
  },
  'tok-player2': {
    email: 'jogador2@ulevo.ao',
    emailVerified: true,
    localId: 'uid_player_2',
  },
  'tok-spectator': {
    email: 'espectador@ulevo.ao',
    emailVerified: true,
    localId: 'uid_spectator_1',
  },
};

const mockTokenVerifier: TokenVerifierFn = async (authHeader) => {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const tok = authHeader.slice('Bearer '.length).trim();
  return TOKEN_USERS[tok] || null;
};

test('Anti-cheat server-authoritative attestation blocks client score spoofing, replay attacks, and spectator/non-participant claims', async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-session-secret-with-at-least-32-characters-9876';

  const { httpServer, stateStore } = await createAppServer({
    skipStatic: true,
    ephemeralState: true,
    tokenVerifier: mockTokenVerifier,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Start, play, and finish a solo session cleanly
    const startResp = await fetch(`${baseUrl}/api/solo/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({
        mode: 'local',
        categories: ['Nome', 'Cidade'],
        difficulty: 'standard',
        extendedAlphabet: false,
        roundLimit: 1,
      }),
    });
    assert.equal(startResp.status, 200);
    const startData = (await startResp.json()) as { matchId: string; letter: string };
    assert.ok(startData.matchId.startsWith('solo_'));

    const turnResp = await fetch(`${baseUrl}/api/solo/turn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({
        matchId: startData.matchId,
        round: 1,
        answers: {
          Nome: `${startData.letter}arco`,
          Cidade: `${startData.letter}uanda`,
        },
      }),
    });
    assert.equal(turnResp.status, 200);
    const turnData = (await turnResp.json()) as { roundScore: number };
    assert.equal(turnData.roundScore, 20);

    // Duplicate submission of the same round must be rejected (409)
    const dupTurnResp = await fetch(`${baseUrl}/api/solo/turn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({
        matchId: startData.matchId,
        round: 1,
        answers: { Nome: `${startData.letter}arco` },
      }),
    });
    assert.equal(dupTurnResp.status, 409);

    const finishResp = await fetch(`${baseUrl}/api/solo/finish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({ matchId: startData.matchId, playerName: 'Jogador1' }),
    });
    assert.equal(finishResp.status, 200);

    // 2. Different user attempting to attest player1's match must fail (403)
    const intruderAttest = await fetch(`${baseUrl}/api/matches/attest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player2',
      },
      body: JSON.stringify({ matchId: startData.matchId, rawScore: 9999 }),
    });
    assert.equal(intruderAttest.status, 403);

    // 3. Unknown matchId must fail (404)
    const missingAttest = await fetch(`${baseUrl}/api/matches/attest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({ matchId: 'mp_nonexistent_123456', rawScore: 500 }),
    });
    assert.equal(missingAttest.status, 404);

    // 4. Client trying to spoof rawScore=999999, roundCount=50, isOnlineMultiplayer=true
    // Server MUST ignore spoofed fields, return authoritative score=20, flag anomalous=true, and audit-log it
    const spoofAttest = await fetch(`${baseUrl}/api/matches/attest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({
        matchId: startData.matchId,
        rawScore: 999999,
        didWin: true,
        roundCount: 50,
        isOnlineMultiplayer: true,
      }),
    });
    assert.equal(spoofAttest.status, 200);
    const spoofJson = (await spoofAttest.json()) as {
      anomalous: boolean;
      attestation: { validatedScore: number; validatedXp: number; roundCount: number; signature: string };
    };
    assert.equal(spoofJson.anomalous, true);
    assert.equal(spoofJson.attestation.validatedScore, 20);
    assert.equal(spoofJson.attestation.roundCount, 1);
    assert.equal(spoofJson.attestation.signature.length, 64);

    const events = stateStore.getSecurityEvents();
    assert.ok(events.some((e) => e.action === 'CLIENT_SCORE_SPOOF_IGNORED'));

    // 5. Replaying the same matchId for the same user must return 409 Conflict
    const replayAttest = await fetch(`${baseUrl}/api/matches/attest`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({ matchId: startData.matchId }),
    });
    assert.equal(replayAttest.status, 409);

    // 6. Server-authoritative Daily & Weekly Mission progress + HMAC claim & replay block
    const unauthMission = await fetch(`${baseUrl}/api/missions/progress`);
    assert.equal(unauthMission.status, 401);

    const incompleteClaim = await fetch(`${baseUrl}/api/missions/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({ missionId: 'daily_play_2' }),
    });
    assert.equal(incompleteClaim.status, 400);

    // Complete a 2nd solo match so daily_play_2 (2 games today) reaches 2/2
    const start2 = await fetch(`${baseUrl}/api/solo/start`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({
        mode: 'local',
        categories: ['Nome', 'Cidade', 'Animal', 'Cor', 'País', 'Comida', 'Objeto'],
        difficulty: 'standard',
        extendedAlphabet: false,
        roundLimit: 1,
      }),
    });
    const s2 = (await start2.json()) as { matchId: string; letter: string };
    await fetch(`${baseUrl}/api/solo/turn`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({
        matchId: s2.matchId,
        round: 1,
        answers: {
          Nome: `${s2.letter}na`,
          Cidade: `${s2.letter}uanda`,
          Animal: `${s2.letter}eão`,
          Cor: `${s2.letter}zul`,
          País: `${s2.letter}ngola`,
          Comida: `${s2.letter}rroz`,
          Objeto: `${s2.letter}nel`,
        },
      }),
    });
    await fetch(`${baseUrl}/api/solo/finish`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({ matchId: s2.matchId, playerName: 'Jogador1' }),
    });

    const progResp = await fetch(`${baseUrl}/api/missions/progress`, {
      headers: { Authorization: 'Bearer tok-player1' },
    });
    assert.equal(progResp.status, 200);
    const progJson = (await progResp.json()) as {
      missions: Array<{ id: string; completed: boolean; progress: number; claimed: boolean }>;
    };
    const dailyPlay = progJson.missions.find((m) => m.id === 'daily_play_2');
    assert.equal(dailyPlay?.completed, true);
    assert.equal(dailyPlay?.progress, 2);

    const claimResp = await fetch(`${baseUrl}/api/missions/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({ missionId: 'daily_play_2' }),
    });
    assert.equal(claimResp.status, 200);
    const claimJson = (await claimResp.json()) as {
      claimId: string;
      attestation: Parameters<typeof verifyMissionAttestation>[1];
    };
    assert.equal(verifyMissionAttestation('uid_player_1', claimJson.attestation), true);
    assert.equal(verifyMissionAttestation('uid_player_2', claimJson.attestation), false);

    // Replay of the same mission in the same period returns 409 Conflict
    const replayClaim = await fetch(`${baseUrl}/api/missions/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-player1',
      },
      body: JSON.stringify({ missionId: 'daily_play_2' }),
    });
    assert.equal(replayClaim.status, 409);
  } finally {
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});

test('Production SESSION_SECRET and Multi-Instance Redis safety guards fail closed on insecure configs', async () => {
  assert.throws(
    () => validateProductionSecurityConfig({ NODE_ENV: 'production', SESSION_SECRET: '' }),
    /SESSION_SECRET/,
  );
  assert.throws(
    () => validateProductionSecurityConfig({ NODE_ENV: 'production', SESSION_SECRET: 'MY_SESSION_SECRET' }),
    /SESSION_SECRET/,
  );
  assert.throws(
    () => validateProductionSecurityConfig({ NODE_ENV: 'production', SESSION_SECRET: 'too-short' }),
    /SESSION_SECRET/,
  );
  const valid = validateProductionSecurityConfig({
    NODE_ENV: 'production',
    SESSION_SECRET: '0123456789abcdef0123456789abcdef',
  });
  assert.equal(valid.length, 32);

  // Multi-instance without Redis must refuse unsafe startup
  assert.throws(() => assertMultiInstanceSafety({ MULTI_INSTANCE: 'true', REDIS_URL: '' }), /REDIS_URL/);
  assert.throws(() => assertMultiInstanceSafety({ WEB_CONCURRENCY: '2', REDIS_URL: '' }), /REDIS_URL/);
  const safeMulti = assertMultiInstanceSafety({
    MULTI_INSTANCE: 'true',
    REDIS_URL: 'redis://127.0.0.1:6379',
  });
  assert.equal(safeMulti.safe, true);
  assert.equal(safeMulti.redisConfigured, true);
});

test('Non-circular tiered Admin RBAC enforces super_admin delegation, moderator scoping, and immediate revocation', async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-session-secret-with-at-least-32-characters-rbac';

  const { httpServer, stateStore } = await createAppServer({
    skipStatic: true,
    ephemeralState: true,
    tokenVerifier: mockTokenVerifier,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Standard user is NOT admin
    const playerMe = await fetch(`${baseUrl}/api/admin/me`, {
      headers: { Authorization: 'Bearer tok-player1' },
    });
    assert.deepEqual(await playerMe.json(), { isAdmin: false, role: null, permissions: [] });

    const playerMetrics = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: 'Bearer tok-player1' },
    });
    assert.equal(playerMetrics.status, 403);

    // 2. Principal Super Admin resolves super_admin role
    const superMe = await fetch(`${baseUrl}/api/admin/me`, {
      headers: { Authorization: 'Bearer tok-super' },
    });
    const superJson = (await superMe.json()) as { isAdmin: boolean; role: string };
    assert.equal(superJson.isAdmin, true);
    assert.equal(superJson.role, 'super_admin');

    // 3. Cannot self-modify or grant super_admin tier
    const badGrant = await fetch(`${baseUrl}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-super',
      },
      body: JSON.stringify({
        targetUid: 'uid_moderator_b',
        targetEmail: 'moderador@ulevo.ao',
        role: 'super_admin',
      }),
    });
    assert.equal(badGrant.status, 400);

    // 4. Super Admin grants 'moderator' to User B and 'admin' to User C
    const grantMod = await fetch(`${baseUrl}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-super',
      },
      body: JSON.stringify({
        targetUid: 'uid_moderator_b',
        targetEmail: 'moderador@ulevo.ao',
        role: 'moderator',
      }),
    });
    assert.equal(grantMod.status, 200);

    const grantAdmin = await fetch(`${baseUrl}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-super',
      },
      body: JSON.stringify({
        targetUid: 'uid_admin_c',
        targetEmail: 'gestor@ulevo.ao',
        role: 'admin',
      }),
    });
    assert.equal(grantAdmin.status, 200);

    // 5. Moderator can read /api/admin/metrics and log audit, but CANNOT manage roles
    const modMe = await fetch(`${baseUrl}/api/admin/me`, {
      headers: { Authorization: 'Bearer tok-mod' },
    });
    const modMeJson = (await modMe.json()) as { isAdmin: boolean; role: string };
    assert.equal(modMeJson.isAdmin, true);
    assert.equal(modMeJson.role, 'moderator');

    const modMetrics = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: 'Bearer tok-mod' },
    });
    assert.equal(modMetrics.status, 200);

    const modManageRoles = await fetch(`${baseUrl}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-mod',
      },
      body: JSON.stringify({
        targetUid: 'uid_player_1',
        targetEmail: 'jogador1@ulevo.ao',
        role: 'admin',
      }),
    });
    assert.equal(modManageRoles.status, 403);

    // 6. Full delegated 'admin' also cannot delegate roles (locked to super_admin only)
    const adminManageRoles = await fetch(`${baseUrl}/api/admin/roles`, {
      method: 'GET',
      headers: { Authorization: 'Bearer tok-admin' },
    });
    assert.equal(adminManageRoles.status, 403);

    // 7. Super Admin revokes Moderator -> immediate 403 on next request
    const revokeMod = await fetch(`${baseUrl}/api/admin/roles/uid_moderator_b`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer tok-super' },
    });
    assert.equal(revokeMod.status, 200);

    const modAfterRevoke = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: 'Bearer tok-mod' },
    });
    assert.equal(modAfterRevoke.status, 403);

    // 8. Unsigned/tampered persisted delegation record (grantSignature stripped) must be rejected (403)
    stateStore.setAdminRoleRecord({
      uid: 'uid_moderator_b',
      email: 'moderador@ulevo.ao',
      role: 'moderator',
      permissions: ['metrics:read'],
      active: true,
    });
    const unsignedAttempt = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: 'Bearer tok-mod' },
    });
    assert.equal(unsignedAttempt.status, 403);
    assert.ok(stateStore.getSecurityEvents().some((e) => e.action === 'ADMIN_SIGNATURE_INVALID'));
  } finally {
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});

test('CORS policy blocks disallowed Origins on HTTP /api/* and Socket.IO while permitting valid origins', async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-session-secret-with-at-least-32-characters-cors';

  const { httpServer } = await createAppServer({ skipStatic: true, ephemeralState: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Disallowed Origin returns 403 on API routes
    const badHttp = await fetch(`${baseUrl}/api/rooms`, {
      headers: { Origin: 'https://evil-attacker.example' },
    });
    assert.equal(badHttp.status, 403);

    // Allowed AI Studio origin returns 200 + ACAO header
    const goodHttp = await fetch(`${baseUrl}/api/rooms`, {
      headers: { Origin: 'https://ais-dev-fstwz4s77kgcgcc4wtukoe-935480862452.europe-west2.run.app' },
    });
    assert.equal(goodHttp.status, 200);
    assert.equal(
      goodHttp.headers.get('access-control-allow-origin'),
      'https://ais-dev-fstwz4s77kgcgcc4wtukoe-935480862452.europe-west2.run.app',
    );

    // Socket.IO rejects disallowed Origin
    await assert.rejects(
      () => connectClient(baseUrl, undefined, 'https://evil-attacker.example'),
    );

    // Socket.IO accepts allowed Origin
    const allowedSock = await connectClient(
      baseUrl,
      undefined,
      'https://ais-pre-fstwz4s77kgcgcc4wtukoe-935480862452.europe-west2.run.app',
    );
    assert.equal(allowedSock.connected, true);
    allowedSock.disconnect();
  } finally {
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});

test('Multiplayer room state persists across server restarts, restores drafts/timers, blocks duplicate STOP, and issues authoritative matchId for attestation', async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-session-secret-with-at-least-32-characters-mp00';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ulevo-state-test-'));
  const stateFilePath = path.join(tmpDir, 'server-state.json');

  // Instance 1: Create room with verified players, start round, sync drafts, then shut down
  const startServerInstance = async () => {
    const store = new ServerStateStore({ stateFilePath });
    const app = express();
    const httpServer = http.createServer(app);
    const io = new SocketIOServer(httpServer);
    const manager = new RoomManager(io, mockTokenVerifier, store);
    io.on('connection', (socket) => manager.attachSocket(socket));
    await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const addr = httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    return {
      baseUrl: `http://127.0.0.1:${port}`,
      manager,
      store,
      stop: async () => {
        manager.dispose();
        await store.dispose();
        io.close();
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      },
    };
  };

  let hub1: Awaited<ReturnType<typeof startServerInstance>> | null = null;
  let hub2: Awaited<ReturnType<typeof startServerInstance>> | null = null;

  try {
    hub1 = await startServerInstance();
    const c1 = await connectClient(hub1.baseUrl, 'tok-player1');
    const c2 = await connectClient(hub1.baseUrl, 'tok-player2');

    const created = await emitAck<{
      ok: boolean;
      code: string;
      playerId: string;
      token: string;
      state: RoomState;
    }>(c1, 'room:create', {
      playerName: 'HostPersist',
      idToken: 'tok-player1',
      mode: 'classic',
      visibility: 'public',
      roundLimit: 1,
      durationSeconds: 90,
      categories: ['Nome', 'Cidade'],
    });
    assert.equal(created.ok, true);

    const joined = await emitAck<{
      ok: boolean;
      playerId: string;
      token: string;
      state: RoomState;
    }>(c2, 'room:join', {
      code: created.code,
      playerName: 'GuestPersist',
      idToken: 'tok-player2',
    });
    assert.equal(joined.ok, true);

    const playing1 = new Promise<RoomState>((resolve) => {
      c1.on('room:state', (st: RoomState) => {
        if (st.phase === 'playing') resolve(st);
      });
    });
    await emitAck<{ ok: boolean }>(c1, 'game:start');
    const playState1 = await playing1;
    assert.ok(playState1.matchId && playState1.matchId.startsWith(`mp_${created.code}_`));
    const letter = playState1.currentLetter;

    c1.emit('game:syncDraft', { answers: { Nome: `${letter}arco`, Cidade: `${letter}uanda` } });
    c2.emit('game:syncDraft', { answers: { Nome: `${letter}aria`, Cidade: `${letter}obito` } });
    await new Promise((r) => setTimeout(r, 80));

    c1.disconnect();
    c2.disconnect();
    await hub1.stop();
    hub1 = null;

    // Instance 2 boots from persisted stateFilePath
    hub2 = await startServerInstance();
    const r1 = await connectClient(hub2.baseUrl, 'tok-player1');
    const r2 = await connectClient(hub2.baseUrl, 'tok-player2');

    const recon1 = await emitAck<{ ok: boolean; playerId: string; state: RoomState }>(r1, 'room:join', {
      code: created.code,
      token: created.token,
      idToken: 'tok-player1',
      playerName: 'HostPersist',
    });
    assert.equal(recon1.ok, true);
    assert.equal(recon1.playerId, created.playerId);
    assert.equal(recon1.state.phase, 'playing');
    assert.equal(recon1.state.currentLetter, letter);
    assert.equal(recon1.state.matchId, playState1.matchId);
    assert.equal(recon1.state.players.find((p) => p.id === created.playerId)?.isHost, true);

    const recon2 = await emitAck<{ ok: boolean; playerId: string; state: RoomState }>(r2, 'room:join', {
      code: created.code,
      token: joined.token,
      idToken: 'tok-player2',
      playerName: 'GuestPersist',
    });
    assert.equal(recon2.ok, true);
    assert.equal(recon2.playerId, joined.playerId);

    const reviewPromise = new Promise<RoomState>((resolve) => {
      r1.on('room:state', (st: RoomState) => {
        if (st.phase === 'review') resolve(st);
      });
    });

    // Concurrent/duplicate STOP guard: second STOP during grace/review is rejected cleanly
    const stop1 = await emitAck<{ ok: boolean }>(r1, 'game:stop', {
      answers: { Nome: `${letter}arco`, Cidade: `${letter}uanda` },
    });
    assert.equal(stop1.ok, true);

    const stop2 = await emitAck<{ ok: boolean }>(r2, 'game:stop', {
      answers: { Nome: `${letter}aria`, Cidade: `${letter}obito` },
    });
    assert.equal(stop2.ok, false);

    const reviewState = await reviewPromise;
    assert.equal(reviewState.phase, 'review');

    // Finish review -> match_over writes authoritative CompletedMatchRecord on server
    const matchOverP = new Promise<RoomState>((resolve) => {
      r1.on('room:state', (st: RoomState) => {
        if (st.phase === 'match_over') resolve(st);
      });
    });
    const finRes = await emitAck<{ ok: boolean }>(r1, 'review:finish');
    assert.equal(finRes.ok, true);
    const overState = await matchOverP;
    assert.equal(overState.phase, 'match_over');

    const completedMatch = hub2.manager.getCompletedMatch(overState.matchId!);
    assert.ok(completedMatch, 'Expected CompletedMatchRecord saved on match_over');
    assert.equal(completedMatch.isOnlineMultiplayer, true);
    assert.equal(completedMatch.participants['uid_player_1']?.score, 20 + 5); // 2 unique answers (20) + STOP bonus (5)

    r1.disconnect();
    r2.disconnect();
  } finally {
    if (hub1) await hub1.stop();
    if (hub2) await hub2.stop();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  }
});

test('RoomManager enforces MAX_ROOMS cap, game:syncDraft 120ms throttle, and late game:stop guard', async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-session-secret-with-at-least-32-characters-cap1';
  const store = new ServerStateStore({ ephemeral: true });
  const app = express();
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer);
  const manager = new RoomManager(io, mockTokenVerifier, store);
  io.on('connection', (socket) => manager.attachSocket(socket));
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const c1 = await connectClient(baseUrl, 'tok-player1');
    const c2 = await connectClient(baseUrl, 'tok-player2');

    // 1. Verify MAX_ROOMS cap rejects new room creation when at 500 rooms
    const roomsMap = (manager as unknown as { rooms: Map<string, unknown> }).rooms;
    for (let i = 0; i < 500; i++) {
      roomsMap.set(`CAP${String(i).padStart(3, '0')}`, {});
    }
    const cappedRes = await emitAck<{ ok: boolean; error?: string }>(c1, 'room:create', {
      playerName: 'CapHost',
      idToken: 'tok-player1',
      mode: 'classic',
      visibility: 'private',
      roundLimit: 1,
      durationSeconds: 60,
      categories: ['Nome', 'Cidade'],
    });
    assert.equal(cappedRes.ok, false);
    assert.match(cappedRes.error || '', /cheio/i);
    roomsMap.clear();

    // 2. Create a real room and verify 120ms draft throttle + late STOP guard
    const created = await emitAck<{ ok: boolean; code: string; playerId: string }>(c1, 'room:create', {
      playerName: 'ThrottleHost',
      idToken: 'tok-player1',
      mode: 'classic',
      visibility: 'private',
      roundLimit: 1,
      durationSeconds: 60,
      categories: ['Nome', 'Cidade'],
    });
    assert.equal(created.ok, true);

    const joined = await emitAck<{ ok: boolean }>(c2, 'room:join', {
      code: created.code,
      playerName: 'ThrottleGuest',
      idToken: 'tok-player2',
    });
    assert.equal(joined.ok, true);

    const playingP = new Promise<RoomState>((resolve) => {
      c1.on('room:state', (st: RoomState) => {
        if (st.phase === 'playing') resolve(st);
      });
    });
    await emitAck<{ ok: boolean }>(c1, 'game:start');
    const playState = await playingP;
    const letter = playState.currentLetter;

    // Rapid double draft within 120ms: second draft is throttled
    c1.emit('game:syncDraft', { answers: { Nome: `${letter}lberto`, Cidade: '' } });
    c1.emit('game:syncDraft', { answers: { Nome: `${letter}lberto`, Cidade: `${letter}uanda` } });
    await new Promise((r) => setTimeout(r, 40));

    const internalRoom = roomsMap.get(created.code) as {
      state: RoomState;
      submissions: Map<string, Record<string, string>>;
    };
    const subAfterRapid = internalRoom.submissions.get(created.playerId);
    assert.equal(subAfterRapid?.Nome, `${letter}lberto`);
    assert.equal(subAfterRapid?.Cidade, '');

    // After 160ms, draft is accepted
    await new Promise((r) => setTimeout(r, 160));
    c1.emit('game:syncDraft', { answers: { Nome: `${letter}lberto`, Cidade: `${letter}uanda` } });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(internalRoom.submissions.get(created.playerId)?.Cidade, `${letter}uanda`);

    // Simulate expired round (> roundEndsAt + 500ms) -> late STOP and draft rejected
    internalRoom.state.roundEndsAt = Date.now() - 1000;
    const lateStop = await emitAck<{ ok: boolean; error?: string }>(c1, 'game:stop', {
      answers: { Nome: `${letter}lberto`, Cidade: `${letter}uanda` },
    });
    assert.equal(lateStop.ok, false);
    assert.match(lateStop.error || '', /terminou/i);

    c1.disconnect();
    c2.disconnect();
  } finally {
    manager.dispose();
    await store.dispose();
    io.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  }
});

test('Master 3.0 RBAC rejects expired tokens, expired delegations, identity mismatches, unverified emails, reports ADMIN_EMAIL mismatch, and blocks placeholder SESSION_SECRET', async () => {
  const prevSecret = process.env.SESSION_SECRET;
  const prevAdminEmail = process.env.ADMIN_EMAIL;
  process.env.SESSION_SECRET = 'test-session-secret-with-at-least-32-characters-master3';
  process.env.ADMIN_EMAIL = 'ulevoseg@gmail.com';

  // Angle-bracket / password placeholders must fail closed in production
  assert.throws(() =>
    validateProductionSecurityConfig({
      NODE_ENV: 'production',
      SESSION_SECRET: '<COLOCA_AQUI_UM_SEGREDO_DE_PRODUCAO_COM_32_CHARS>',
    }),
  );

  // Alignment report flags runtime vs firestore.rules divergence without auto-changing either
  const alignment = getAdminAlignmentReport(process.env);
  assert.equal(alignment.aligned, false);
  assert.equal(alignment.runtimeAdminEmail, 'ulevoseg@gmail.com');
  assert.equal(alignment.firestoreRulesSuperAdminEmail, 'franciscoupevo@gmail.com');
  assert.equal(alignment.requiresOwnerConfirmation, true);

  const customTokens: Record<string, { email: string; emailVerified: boolean; localId: string }> = {
    'tok-runtime-super': {
      email: 'ulevoseg@gmail.com',
      emailVerified: true,
      localId: 'uid_runtime_super',
    },
    'tok-unverified-super': {
      email: 'ulevoseg@gmail.com',
      emailVerified: false,
      localId: 'uid_unverified_super',
    },
    'tok-divergent-email': {
      email: 'franciscoupevo@gmail.com',
      emailVerified: true,
      localId: 'uid_firestore_super',
    },
    'tok-impostor-same-uid': {
      email: 'atacante@ulevo.ao',
      emailVerified: true,
      localId: 'uid_delegated_exp',
    },
    'tok-delegated-exp': {
      email: 'expirado@ulevo.ao',
      emailVerified: true,
      localId: 'uid_delegated_exp',
    },
    'tok-delegated-valid': {
      email: 'valido@ulevo.ao',
      emailVerified: true,
      localId: 'uid_delegated_valid',
    },
  };

  const verifier: TokenVerifierFn = async (authHeader) => {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
    const tok = authHeader.slice('Bearer '.length).trim();
    // Simulate expired/invalid/forged token returning null
    if (tok === 'tok-expired') return null;
    return customTokens[tok] || null;
  };

  const { httpServer, stateStore } = await createAppServer({
    skipStatic: true,
    ephemeralState: true,
    tokenVerifier: verifier,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Authorized runtime Super Admin receives adminAlignment warning
    const cfgRes = await fetch(`${baseUrl}/api/admin/config`, {
      headers: { Authorization: 'Bearer tok-runtime-super' },
    });
    assert.equal(cfgRes.status, 200);
    const cfgJson = (await cfgRes.json()) as {
      adminAlignment?: { aligned: boolean; runtimeAdminEmail: string; firestoreRulesSuperAdminEmail: string };
    };
    assert.equal(cfgJson.adminAlignment?.aligned, false);
    assert.equal(cfgJson.adminAlignment?.runtimeAdminEmail, 'ulevoseg@gmail.com');
    assert.equal(cfgJson.adminAlignment?.firestoreRulesSuperAdminEmail, 'franciscoupevo@gmail.com');

    // 2. Unverified email matching ADMIN_EMAIL is denied (403)
    const unverifiedRes = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: 'Bearer tok-unverified-super' },
    });
    assert.equal(unverifiedRes.status, 403);

    // 3. Expired token / missing token is denied (403) and /api/admin/me returns isAdmin: false
    const expiredMetrics = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: 'Bearer tok-expired' },
    });
    assert.equal(expiredMetrics.status, 403);
    const expiredMe = await fetch(`${baseUrl}/api/admin/me`, {
      headers: { Authorization: 'Bearer tok-expired' },
    });
    assert.deepEqual(await expiredMe.json(), { isAdmin: false, role: null, permissions: [] });

    // 4. Divergent email (firestore.rules email while ADMIN_EMAIL points elsewhere) is NOT silently granted super_admin
    const divergentMe = await fetch(`${baseUrl}/api/admin/me`, {
      headers: { Authorization: 'Bearer tok-divergent-email' },
    });
    assert.deepEqual(await divergentMe.json(), { isAdmin: false, role: null, permissions: [] });

    // 5. Cannot delegate a conflicting role onto firestore.rules Super Admin email while mismatch exists
    const conflictGrant = await fetch(`${baseUrl}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-runtime-super',
      },
      body: JSON.stringify({
        targetUid: 'uid_firestore_super',
        targetEmail: 'franciscoupevo@gmail.com',
        role: 'moderator',
      }),
    });
    assert.equal(conflictGrant.status, 400);

    // 6. Delegated admin with valid future expiresAt works; tampered signature fails
    const futureExp = Date.now() + 60 * 60_000;
    const validGrant = await fetch(`${baseUrl}/api/admin/roles`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer tok-runtime-super',
      },
      body: JSON.stringify({
        targetUid: 'uid_delegated_valid',
        targetEmail: 'valido@ulevo.ao',
        role: 'admin',
        expiresAt: futureExp,
      }),
    });
    assert.equal(validGrant.status, 200);
    const validMe = await fetch(`${baseUrl}/api/admin/me`, {
      headers: { Authorization: 'Bearer tok-delegated-valid' },
    });
    assert.equal(((await validMe.json()) as { isAdmin: boolean }).isAdmin, true);

    // 7. Expired delegated role is rejected with ADMIN_DELEGATION_EXPIRED
    const pastExp = Date.now() - 5_000;
    const pastSig = signAdminDelegation({
      uid: 'uid_delegated_exp',
      email: 'expirado@ulevo.ao',
      role: 'moderator',
      grantedByUid: 'uid_runtime_super',
      active: true,
      expiresAt: pastExp,
    });
    stateStore.setAdminRoleRecord({
      uid: 'uid_delegated_exp',
      email: 'expirado@ulevo.ao',
      role: 'moderator',
      permissions: ['metrics:read'],
      active: true,
      grantedByUid: 'uid_runtime_super',
      grantSignature: pastSig,
      expiresAt: pastExp,
    });
    const expDelegatedRes = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: 'Bearer tok-delegated-exp' },
    });
    assert.equal(expDelegatedRes.status, 403);
    assert.ok(stateStore.getSecurityEvents().some((e) => e.action === 'ADMIN_DELEGATION_EXPIRED'));

    // 8. Mismatched email sharing the same UID is rejected with ADMIN_IDENTITY_MISMATCH
    const mismatchRes = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: 'Bearer tok-impostor-same-uid' },
    });
    assert.equal(mismatchRes.status, 403);
    assert.ok(stateStore.getSecurityEvents().some((e) => e.action === 'ADMIN_IDENTITY_MISMATCH'));

    // 9. Unauthorized unauthenticated access to admin metrics & roles is blocked (403)
    const noAuthMetrics = await fetch(`${baseUrl}/api/admin/metrics`);
    assert.equal(noAuthMetrics.status, 403);
    const noAuthRoles = await fetch(`${baseUrl}/api/admin/roles`);
    assert.equal(noAuthRoles.status, 403);

    // 10. Tampered signature on otherwise valid record is rejected with ADMIN_SIGNATURE_INVALID
    stateStore.setAdminRoleRecord({
      uid: 'uid_delegated_valid',
      email: 'valido@ulevo.ao',
      role: 'admin',
      permissions: ['metrics:read'],
      active: true,
      grantedByUid: 'uid_runtime_super',
      grantSignature: '0'.repeat(64),
      expiresAt: futureExp,
    });
    const tamperedRes = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: 'Bearer tok-delegated-valid' },
    });
    assert.equal(tamperedRes.status, 403);
    assert.ok(stateStore.getSecurityEvents().some((e) => e.action === 'ADMIN_SIGNATURE_INVALID'));

    // 11. Bonus Ultra Prime: /api/admin/system-health returns structured health & CORP/rate-limit headers
    const healthRes = await fetch(`${baseUrl}/api/admin/system-health`, {
      headers: { Authorization: 'Bearer tok-runtime-super' },
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.ok(healthRes.headers.get('x-ratelimit-limit'));
    const healthJson = (await healthRes.json()) as {
      overallStatus: string;
      services: { redis: unknown; firebase: unknown; socketIo: unknown; apis: unknown; ai: unknown };
      uptimeFormatted: string;
    };
    assert.ok(['healthy', 'degraded', 'critical'].includes(healthJson.overallStatus));
    assert.ok(healthJson.uptimeFormatted);
    assert.ok(healthJson.services.firebase && healthJson.services.redis && healthJson.services.socketIo);

    // 12. Prototype pollution payload is blocked with 400 and logged
    const protoRes = await fetch(`${baseUrl}/api/ai/moderate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"text":"ola","__proto__":{"polluted":true}}',
    });
    assert.equal(protoRes.status, 400);
    assert.ok(stateStore.getSecurityEvents().some((e) => e.action === 'INJECTION_PAYLOAD_BLOCKED'));
  } finally {
    await stateStore.dispose();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
    if (prevAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevAdminEmail;
  }
});

test('ULEVO 6.9 production mode protects /api/project-zip behind Super Admin and sets CSP header', async () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevSecret = process.env.SESSION_SECRET;
  const prevAdminEmail = process.env.ADMIN_EMAIL;
  const prevAllowZip = process.env.ALLOW_PUBLIC_PROJECT_ZIP;
  const prevAppUrl = process.env.APP_URL;

  process.env.NODE_ENV = 'production';
  process.env.SESSION_SECRET = 'prod-zip-gate-test-secret-with-strong-entropy-9876543210';
  process.env.ADMIN_EMAIL = 'franciscoupevo@gmail.com';
  process.env.ALLOW_PUBLIC_PROJECT_ZIP = 'false';
  process.env.APP_URL = 'https://ulevo-stop.onrender.com';

  const tokenVerifier = async (authHeader: string | undefined) => {
    if (authHeader === 'Bearer tok-super-69') {
      return {
        localId: 'uid-super-69',
        email: 'franciscoupevo@gmail.com',
        emailVerified: true,
        displayName: 'Super Admin 6.9',
      };
    }
    if (authHeader === 'Bearer tok-player-69') {
      return {
        localId: 'uid-player-69',
        email: 'jogador@example.com',
        emailVerified: true,
        displayName: 'Jogador Comum',
      };
    }
    return null;
  };

  const { httpServer, stateStore } = await createAppServer({
    skipStatic: true,
    ephemeralState: true,
    tokenVerifier,
  });

  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const address = httpServer.address();
  const baseUrl = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;

  try {
    const anonResp = await fetch(`${baseUrl}/api/project-zip`);
    assert.equal(anonResp.status, 403);
    const csp = anonResp.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("default-src 'self'"));
    assert.ok(csp.includes("object-src 'none'"));

    const playerResp = await fetch(`${baseUrl}/api/project-zip`, {
      headers: { Authorization: 'Bearer tok-player-69' },
    });
    assert.equal(playerResp.status, 403);

    const adminResp = await fetch(`${baseUrl}/api/project-zip`, {
      headers: { Authorization: 'Bearer tok-super-69' },
    });
    assert.equal(adminResp.status, 200);
    assert.ok((adminResp.headers.get('content-type') || '').includes('application/zip'));
    assert.ok(
      stateStore.getSecurityEvents().some((e) => e.action === 'PROJECT_ZIP_DOWNLOADED'),
    );
  } finally {
    await stateStore.dispose();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
    if (prevAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = prevAdminEmail;
    if (prevAllowZip === undefined) delete process.env.ALLOW_PUBLIC_PROJECT_ZIP;
    else process.env.ALLOW_PUBLIC_PROJECT_ZIP = prevAllowZip;
    if (prevAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prevAppUrl;
  }
});
