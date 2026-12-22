import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';
import { RoomManager } from '../src/server/roomManager.ts';
import type {
  RoomCheerEvent,
  RoomMediaCommandEvent,
  RoomMediaPeerState,
  RoomMediaPolicy,
} from '../src/shared/gameTypes.ts';
import { parseSavedMediaPrefs } from '../src/lib/mediaConstants.ts';
import { scaleHapticPattern } from '../src/lib/soundFx.ts';
import { escapeCsvCell } from '../src/components/ScoreboardTable.tsx';

function connectClient(url: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioClient(url, { transports: ['websocket'], forceNew: true });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

function emitAck<T>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res: T) => resolve(res));
  });
}

function waitForEvent<T>(socket: Socket, event: string, timeoutMs = 1500): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`Timed out waiting for ${event}`));
    }, timeoutMs);
    const handler = (data: T) => {
      clearTimeout(timer);
      resolve(data);
    };
    socket.once(event, handler);
  });
}

async function createTestHub() {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer);
  const manager = new RoomManager(io);
  io.on('connection', (socket) => manager.attachSocket(socket));
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => {
      manager.dispose();
      io.close();
      httpServer.close();
    },
  };
}

test('media:state validates authoritative fields, syncs via media:sync, and emits media:peerLeft on disconnect', async () => {
  const hub = await createTestHub();
  const host = await connectClient(hub.baseUrl);
  const guest = await connectClient(hub.baseUrl);

  try {
    const created = await emitAck<{ ok: boolean; code: string; playerId: string }>(host, 'room:create', {
      playerName: 'HostAna',
      mode: 'classic',
      visibility: 'private',
      roundLimit: 2,
      durationSeconds: 60,
      categories: ['Nome', 'Cidade'],
    });
    assert.equal(created.ok, true);

    const joined = await emitAck<{ ok: boolean; playerId: string }>(guest, 'room:join', {
      code: created.code,
      playerName: 'GuestPedro',
    });
    assert.equal(joined.ok, true);

    // Attempt spoofed playerId/playerName and invalid filter + speaking while muted
    const statePromise = waitForEvent<RoomMediaPeerState>(guest, 'media:peerState');
    const res = await emitAck<{ ok: boolean }>(host, 'media:state', {
      playerId: 'spoofed-id',
      playerName: 'AdminFake',
      micOn: false,
      camOn: true,
      speaking: true,
      filter: 'evil_filter',
      raisedHand: true,
    });
    assert.equal(res.ok, true);

    const peerState = await statePromise;
    assert.equal(peerState.playerId, created.playerId);
    assert.equal(peerState.playerName, 'HostAna');
    assert.equal(peerState.micOn, false);
    assert.equal(peerState.camOn, true);
    assert.equal(peerState.speaking, false);
    assert.equal(peerState.filter, 'none');
    assert.equal(peerState.raisedHand, true);

    // Valid filter + micOn
    const res2 = await emitAck<{ ok: boolean }>(host, 'media:state', {
      micOn: true,
      camOn: true,
      speaking: true,
      filter: 'studio_gold',
      raisedHand: false,
    });
    assert.equal(res2.ok, true);

    const syncRes = await emitAck<{ ok: boolean; peers: RoomMediaPeerState[] }>(guest, 'media:sync', {});
    assert.equal(syncRes.ok, true);
    assert.equal(syncRes.peers.length, 1);
    assert.equal(syncRes.peers[0].filter, 'studio_gold');
    assert.equal(syncRes.peers[0].speaking, true);

    const leftPromise = waitForEvent<{ playerId: string }>(guest, 'media:peerLeft');
    host.disconnect();
    const left = await leftPromise;
    assert.equal(left.playerId, created.playerId);

    const syncAfter = await emitAck<{ ok: boolean; peers: RoomMediaPeerState[] }>(guest, 'media:sync', {});
    assert.equal(syncAfter.ok, true);
    assert.equal(syncAfter.peers.length, 0);
  } finally {
    host.disconnect();
    guest.disconnect();
    hub.close();
  }
});

test('rtc:signal relays sanitized offers inside same room and blocks cross-room or oversized payloads', async () => {
  const hub = await createTestHub();
  const a1 = await connectClient(hub.baseUrl);
  const a2 = await connectClient(hub.baseUrl);
  const b1 = await connectClient(hub.baseUrl);

  try {
    const roomA = await emitAck<{ ok: boolean; code: string; playerId: string }>(a1, 'room:create', {
      playerName: 'Alpha1',
      mode: 'classic',
      visibility: 'private',
      categories: ['Nome'],
    });
    const joinA = await emitAck<{ ok: boolean; playerId: string }>(a2, 'room:join', {
      code: roomA.code,
      playerName: 'Alpha2',
    });
    const roomB = await emitAck<{ ok: boolean; code: string; playerId: string }>(b1, 'room:create', {
      playerName: 'Beta1',
      mode: 'classic',
      visibility: 'private',
      categories: ['Nome'],
    });
    assert.equal(roomA.ok && joinA.ok && roomB.ok, true);

    let betaReceived = false;
    b1.on('rtc:signal', () => {
      betaReceived = true;
    });

    // Cross-room signaling must fail and never deliver
    const crossRes = await emitAck<{ ok: boolean; error?: string }>(a1, 'rtc:signal', {
      targetPlayerId: roomB.playerId,
      kind: 'offer',
      data: { type: 'offer', sdp: 'v=0\r\no=- 1 1 IN IP4 127.0.0.1\r\n' },
    });
    assert.equal(crossRes.ok, false);

    // Oversized SDP (>32 KB) rejected
    const bigSdp = await emitAck<{ ok: boolean }>(a1, 'rtc:signal', {
      targetPlayerId: joinA.playerId,
      kind: 'offer',
      data: { type: 'offer', sdp: 'x'.repeat(33000) },
    });
    assert.equal(bigSdp.ok, false);

    // Mismatched SDP type rejected
    const badType = await emitAck<{ ok: boolean }>(a1, 'rtc:signal', {
      targetPlayerId: joinA.playerId,
      kind: 'offer',
      data: { type: 'answer', sdp: 'v=0\r\n' },
    });
    assert.equal(badType.ok, false);

    // Oversized ICE rejected
    const bigIce = await emitAck<{ ok: boolean }>(a1, 'rtc:signal', {
      targetPlayerId: joinA.playerId,
      kind: 'ice',
      data: { candidate: 'c'.repeat(2100), sdpMid: '0', sdpMLineIndex: 0 },
    });
    assert.equal(bigIce.ok, false);

    // Valid same-room offer succeeds and strips unexpected fields
    const offerPromise = waitForEvent<{ fromPlayerId: string; kind: string; data: Record<string, unknown> }>(
      a2,
      'rtc:signal',
    );
    const okRes = await emitAck<{ ok: boolean }>(a1, 'rtc:signal', {
      targetPlayerId: joinA.playerId,
      kind: 'offer',
      data: { type: 'offer', sdp: 'v=0\r\ns=ulevo\r\n', injected: '<script>' },
    });
    assert.equal(okRes.ok, true);
    const relayed = await offerPromise;
    assert.equal(relayed.fromPlayerId, roomA.playerId);
    assert.equal(relayed.kind, 'offer');
    assert.deepEqual(relayed.data, { type: 'offer', sdp: 'v=0\r\ns=ulevo\r\n' });

    await new Promise((r) => setTimeout(r, 80));
    assert.equal(betaReceived, false);
  } finally {
    a1.disconnect();
    a2.disconnect();
    b1.disconnect();
    hub.close();
  }
});

test('room:hype supports expanded emojis/effects and enforces rate limit of 6 per 8s', async () => {
  const hub = await createTestHub();
  const c1 = await connectClient(hub.baseUrl);

  try {
    const created = await emitAck<{ ok: boolean; code: string; playerId: string }>(c1, 'room:create', {
      playerName: 'HypeHost',
      mode: 'classic',
      visibility: 'private',
      categories: ['Nome'],
    });
    assert.equal(created.ok, true);

    const firstEvt = waitForEvent<RoomCheerEvent>(c1, 'room:cheer');
    const r1 = await emitAck<{ ok: boolean }>(c1, 'room:hype', { emoji: '😱', effect: 'panic' });
    assert.equal(r1.ok, true);
    const evt = await firstEvt;
    assert.equal(evt.emoji, '😱');
    assert.equal(evt.effect, 'panic');
    assert.equal(evt.playerId, created.playerId);

    const secondEvt = waitForEvent<RoomCheerEvent>(c1, 'room:cheer');
    const r2 = await emitAck<{ ok: boolean }>(c1, 'room:hype', { emoji: '🥁' });
    assert.equal(r2.ok, true);
    assert.equal((await secondEvt).effect, 'drums');

    for (let i = 0; i < 4; i += 1) {
      const ok = await emitAck<{ ok: boolean }>(c1, 'room:hype', { emoji: '🔥' });
      assert.equal(ok.ok, true);
    }

    const blocked = await emitAck<{ ok: boolean; error?: string }>(c1, 'room:hype', { emoji: '⚡' });
    assert.equal(blocked.ok, false);
  } finally {
    c1.disconnect();
    hub.close();
  }
});

test('escapeCsvCell neutralizes spreadsheet formulas and quotes delimiters safely', () => {
  assert.equal(escapeCsvCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(escapeCsvCell("+cmd|'/C calc'!A0"), "'+cmd|'/C calc'!A0");
  assert.equal(escapeCsvCell('-1+1'), "'-1+1");
  assert.equal(escapeCsvCell('@HYPERLINK("x")'), `"'@HYPERLINK(""x"")"` );
  assert.equal(escapeCsvCell('  =1+2'), "'  =1+2");
  assert.equal(escapeCsvCell('\t=1'), "'\t=1");
  assert.equal(escapeCsvCell('Luanda, AO'), '"Luanda, AO"');
  assert.equal(escapeCsvCell('Said "Stop"'), '"Said ""Stop"""');
  assert.equal(escapeCsvCell('Benguela'), 'Benguela');
  assert.equal(escapeCsvCell(120), '120');
  assert.equal(escapeCsvCell(null), '');
});

test('scaleHapticPattern returns positive durations for heartbeat and combo cues', () => {
  for (const cue of ['heartbeat', 'combo'] as const) {
    const subtle = scaleHapticPattern(cue, 'subtle');
    const strong = scaleHapticPattern(cue, 'strong');
    assert.ok(Array.isArray(subtle) && subtle.length > 0);
    assert.ok(subtle.every((n) => typeof n === 'number' && n >= 8));
    assert.ok(strong[0] >= subtle[0]);
  }
});

test('spectator stage workflow enforces request_approval policy and host-only moderation', async () => {
  const hub = await createTestHub();
  const host = await connectClient(hub.baseUrl);
  const spectator = await connectClient(hub.baseUrl);

  try {
    const created = await emitAck<{ ok: boolean; code: string; playerId: string }>(host, 'room:create', {
      playerName: 'Anfitriao',
      mode: 'classic',
      visibility: 'private',
      allowSpectators: true,
      categories: ['Nome'],
    });
    assert.equal(created.ok, true);

    const joined = await emitAck<{ ok: boolean; playerId: string }>(spectator, 'room:join', {
      code: created.code,
      playerName: 'Comentador',
      spectate: true,
    });
    assert.equal(joined.ok, true);

    const sync = await emitAck<{ ok: boolean; policy: RoomMediaPolicy }>(spectator, 'media:sync', {});
    assert.equal(sync.ok, true);
    assert.equal(sync.policy.spectatorStageMode, 'request_approval');
    assert.equal(sync.policy.spectatorsCanCam, false);

    // Unapproved spectator cannot turn on mic or cam
    const blockedMic = await emitAck<{ ok: boolean; state?: RoomMediaPeerState }>(spectator, 'media:state', {
      micOn: true,
      camOn: true,
    });
    assert.equal(blockedMic.ok, false);
    assert.equal(blockedMic.state?.micOn, false);
    assert.equal(blockedMic.state?.camOn, false);

    // Spectator cannot self-approve or alter policy
    const badPolicy = await emitAck<{ ok: boolean }>(spectator, 'media:policy', {
      spectatorStageMode: 'open',
    });
    assert.equal(badPolicy.ok, false);
    const badMod = await emitAck<{ ok: boolean }>(spectator, 'media:moderate', {
      action: 'approve_stage',
      targetPlayerId: joined.playerId,
    });
    assert.equal(badMod.ok, false);

    // Spectator requests stage
    const reqRes = await emitAck<{ ok: boolean; policy: RoomMediaPolicy }>(spectator, 'media:stageRequest', {
      request: true,
    });
    assert.equal(reqRes.ok, true);
    assert.ok(reqRes.policy.stageRequestIds.includes(joined.playerId));

    // Host approves stage
    const cmdPromise = waitForEvent<RoomMediaCommandEvent>(spectator, 'media:command');
    const approveRes = await emitAck<{ ok: boolean; policy: RoomMediaPolicy }>(host, 'media:moderate', {
      action: 'approve_stage',
      targetPlayerId: joined.playerId,
    });
    assert.equal(approveRes.ok, true);
    assert.ok(approveRes.policy.approvedSpectatorIds.includes(joined.playerId));
    assert.equal((await cmdPromise).action, 'approve_stage');

    // Approved spectator can now enable mic, but cam remains blocked until spectatorsCanCam is enabled
    const okMic = await emitAck<{ ok: boolean; state?: RoomMediaPeerState }>(spectator, 'media:state', {
      micOn: true,
      camOn: false,
    });
    assert.equal(okMic.ok, true);
    assert.equal(okMic.state?.micOn, true);
    assert.equal(okMic.state?.onStage, true);

    const blockedCam = await emitAck<{ ok: boolean; state?: RoomMediaPeerState }>(spectator, 'media:state', {
      micOn: true,
      camOn: true,
    });
    assert.equal(blockedCam.ok, false);
    assert.equal(blockedCam.state?.camOn, false);

    // Host enables spectatorsCanCam -> now cam succeeds
    const camPolicy = await emitAck<{ ok: boolean; policy: RoomMediaPolicy }>(host, 'media:policy', {
      spectatorsCanCam: true,
    });
    assert.equal(camPolicy.ok, true);
    assert.equal(camPolicy.policy.spectatorsCanCam, true);

    const okCam = await emitAck<{ ok: boolean; state?: RoomMediaPeerState }>(spectator, 'media:state', {
      micOn: true,
      camOn: true,
      quality: 'hd',
    });
    assert.equal(okCam.ok, true);
    assert.equal(okCam.state?.camOn, true);
    assert.equal(okCam.state?.quality, 'hd');

    // Host switches to listen_only -> cuts active spectator stream and clears approvals
    const listenRes = await emitAck<{ ok: boolean; policy: RoomMediaPolicy }>(host, 'media:policy', {
      spectatorStageMode: 'listen_only',
    });
    assert.equal(listenRes.ok, true);
    assert.equal(listenRes.policy.approvedSpectatorIds.length, 0);

    const syncAfter = await emitAck<{ ok: boolean; peers: RoomMediaPeerState[] }>(host, 'media:sync', {});
    assert.equal(syncAfter.peers.some((p) => p.playerId === joined.playerId && (p.micOn || p.camOn)), false);
  } finally {
    host.disconnect();
    spectator.disconnect();
    hub.close();
  }
});

test('host mute lock, mute_all, spotlight, and cross-room moderation isolation work authoritatively', async () => {
  const hub = await createTestHub();
  const hostA = await connectClient(hub.baseUrl);
  const playerA = await connectClient(hub.baseUrl);
  const hostB = await connectClient(hub.baseUrl);

  try {
    const roomA = await emitAck<{ ok: boolean; code: string; playerId: string }>(hostA, 'room:create', {
      playerName: 'HostA',
      mode: 'classic',
      visibility: 'private',
      categories: ['Nome'],
    });
    const joinA = await emitAck<{ ok: boolean; playerId: string }>(playerA, 'room:join', {
      code: roomA.code,
      playerName: 'PlayerA',
    });
    const roomB = await emitAck<{ ok: boolean; code: string; playerId: string }>(hostB, 'room:create', {
      playerName: 'HostB',
      mode: 'classic',
      visibility: 'private',
      categories: ['Nome'],
    });
    assert.equal(roomA.ok && joinA.ok && roomB.ok, true);

    await emitAck(hostA, 'media:state', { micOn: true });
    await emitAck(playerA, 'media:state', { micOn: true });

    // Cross-room mute and spotlight rejected
    const crossMute = await emitAck<{ ok: boolean }>(hostA, 'media:moderate', {
      action: 'mute',
      targetPlayerId: roomB.playerId,
    });
    assert.equal(crossMute.ok, false);
    const crossSpot = await emitAck<{ ok: boolean }>(hostA, 'media:spotlight', {
      targetPlayerId: roomB.playerId,
    });
    assert.equal(crossSpot.ok, false);

    // Non-host cannot spotlight
    const nonHostSpot = await emitAck<{ ok: boolean }>(playerA, 'media:spotlight', {
      targetPlayerId: joinA.playerId,
    });
    assert.equal(nonHostSpot.ok, false);

    // Host sets & clears spotlight
    const spotOk = await emitAck<{ ok: boolean; policy: RoomMediaPolicy }>(hostA, 'media:spotlight', {
      targetPlayerId: joinA.playerId,
    });
    assert.equal(spotOk.ok, true);
    assert.equal(spotOk.policy.spotlightPlayerId, joinA.playerId);

    // mute_all silences playerA without muting hostA
    const muteAllCmd = waitForEvent<RoomMediaCommandEvent>(playerA, 'media:command');
    const muteAllRes = await emitAck<{ ok: boolean }>(hostA, 'media:moderate', { action: 'mute_all' });
    assert.equal(muteAllRes.ok, true);
    assert.equal((await muteAllCmd).action, 'mute_all');

    const syncMuteAll = await emitAck<{ ok: boolean; peers: RoomMediaPeerState[] }>(hostA, 'media:sync', {});
    assert.equal(syncMuteAll.peers.find((p) => p.playerId === roomA.playerId)?.micOn, true);
    assert.equal(syncMuteAll.peers.find((p) => p.playerId === joinA.playerId)?.micOn ?? false, false);

    // Host locks playerA mic -> playerA cannot re-enable until unlocked
    const lockRes = await emitAck<{ ok: boolean; policy: RoomMediaPolicy }>(hostA, 'media:moderate', {
      action: 'mute',
      targetPlayerId: joinA.playerId,
      lock: true,
    });
    assert.equal(lockRes.ok, true);
    assert.ok(lockRes.policy.mutedByHostIds.includes(joinA.playerId));

    const blockedReenable = await emitAck<{ ok: boolean }>(playerA, 'media:state', { micOn: true });
    assert.equal(blockedReenable.ok, false);

    const unlockRes = await emitAck<{ ok: boolean; policy: RoomMediaPolicy }>(hostA, 'media:moderate', {
      action: 'unmute_lock',
      targetPlayerId: joinA.playerId,
    });
    assert.equal(unlockRes.ok, true);
    assert.equal(unlockRes.policy.mutedByHostIds.includes(joinA.playerId), false);

    const reenableOk = await emitAck<{ ok: boolean }>(playerA, 'media:state', { micOn: true });
    assert.equal(reenableOk.ok, true);
  } finally {
    hostA.disconnect();
    playerA.disconnect();
    hostB.disconnect();
    hub.close();
  }
});

test('parseSavedMediaPrefs validates allowlists and clamps numeric bounds safely', () => {
  const fallback = parseSavedMediaPrefs(null);
  assert.equal(fallback.videoQuality, 'standard');
  assert.equal(fallback.pushToTalkKey, 'AltLeft');
  assert.equal(fallback.micSensitivity, 22);

  const sanitized = parseSavedMediaPrefs({
    selectedMicId: 'm'.repeat(400),
    selectedCamId: 'cam-2',
    videoQuality: '8k_fake',
    filter: '<script>',
    micSensitivity: 999,
    pushToTalk: true,
    pushToTalkKey: 'F12',
    audioSettings: { echoCancellation: false, noiseSuppression: 'yes' },
  });
  assert.equal(sanitized.selectedMicId, '');
  assert.equal(sanitized.selectedCamId, 'cam-2');
  assert.equal(sanitized.videoQuality, 'standard');
  assert.equal(sanitized.filter, 'none');
  assert.equal(sanitized.micSensitivity, 50);
  assert.equal(sanitized.pushToTalk, true);
  assert.equal(sanitized.pushToTalkKey, 'AltLeft');
  assert.equal(sanitized.audioSettings.echoCancellation, false);
  assert.equal(sanitized.audioSettings.noiseSuppression, true);
});
