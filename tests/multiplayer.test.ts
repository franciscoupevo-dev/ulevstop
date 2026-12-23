import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';
import { RoomManager } from '../src/server/roomManager.ts';
import type { RoomState } from '../src/shared/gameTypes.ts';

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
    manager,
    close: () => {
      manager.dispose();
      io.close();
      httpServer.close();
    },
  };
}

test('full multiplayer room lifecycle: create, join, reconnect, start, STOP, contestation, and match completion', async () => {
  const hub = await createTestHub();
  const c1 = await connectClient(hub.baseUrl);
  const c2 = await connectClient(hub.baseUrl);

  try {
    const createRes = await emitAck<{ ok: boolean; code: string; playerId: string; token: string; state: RoomState }>(
      c1,
      'room:create',
      {
        playerName: 'LuandaHost',
        uid: 'forged-uid-should-be-ignored',
        mode: 'classic',
        visibility: 'public',
        roundLimit: 1,
        durationSeconds: 60,
        categories: ['Nome', 'Cidade'],
      },
    );
    assert.equal(createRes.ok, true);
    assert.equal(createRes.code.length, 6);
    assert.equal(createRes.state.players[0].uid, null);
    assert.equal(hub.manager.getPublicRooms().length, 1);

    const joinRes = await emitAck<{ ok: boolean; playerId: string; token: string; state: RoomState }>(
      c2,
      'room:join',
      {
        code: createRes.code,
        playerName: 'BenguelaPro',
      },
    );
    assert.equal(joinRes.ok, true);
    assert.equal(joinRes.state.players.length, 2);

    c2.disconnect();
    await new Promise((r) => setTimeout(r, 80));
    const c2Reconnected = await connectClient(hub.baseUrl);
    const reconRes = await emitAck<{ ok: boolean; playerId: string; state: RoomState }>(
      c2Reconnected,
      'room:join',
      {
        code: createRes.code,
        token: joinRes.token,
        playerName: 'BenguelaPro',
      },
    );
    assert.equal(reconRes.ok, true);
    assert.equal(reconRes.playerId, joinRes.playerId);

    const toggleReady1 = await emitAck<{ ok: boolean }>(c2Reconnected, 'room:toggleReady');
    assert.equal(toggleReady1.ok, true);
    const toggleReady2 = await emitAck<{ ok: boolean }>(c2Reconnected, 'room:toggleReady');
    assert.equal(toggleReady2.ok, true);

    const badStart = await emitAck<{ ok: boolean; error?: string }>(c2Reconnected, 'game:start');
    assert.equal(badStart.ok, false);

    const playingPromise = new Promise<RoomState>((resolve) => {
      c1.on('room:state', (st: RoomState) => {
        if (st.phase === 'playing') resolve(st);
      });
    });
    const startRes = await emitAck<{ ok: boolean }>(c1, 'game:start');
    assert.equal(startRes.ok, true);

    const playingState = await playingPromise;
    assert.equal(playingState.phase, 'playing');
    const L = playingState.currentLetter;

    const progressPromise = new Promise<{ playerId: string; answeredCount: number }>((resolve) => {
      c1.once('room:progress', (evt) => resolve(evt));
    });
    c2Reconnected.emit('game:syncDraft', {
      answers: { Nome: `${L}aria`, Cidade: `${L}isboa` },
    });
    const progressEvt = await progressPromise;
    assert.equal(progressEvt.playerId, joinRes.playerId);
    assert.equal(progressEvt.answeredCount, 2);
    await new Promise((r) => setTimeout(r, 30));

    const reviewPromise = new Promise<RoomState>((resolve) => {
      c1.on('room:state', (st: RoomState) => {
        if (st.phase === 'review') resolve(st);
      });
    });

    const stopRes = await emitAck<{ ok: boolean }>(c1, 'game:stop', {
      answers: { Nome: `${L}arco`, Cidade: `${L}uanda` },
    });
    assert.equal(stopRes.ok, true);

    const reviewState = await reviewPromise;
    assert.equal(reviewState.phase, 'review');
    assert.equal(reviewState.currentReviewEntries.length, 4);

    const voteRes = await emitAck<{ ok: boolean }>(c1, 'review:vote', {
      targetPlayerId: joinRes.playerId,
      category: 'Cidade',
      vote: 'contest',
    });
    assert.equal(voteRes.ok, true);

    const matchOverPromise = new Promise<RoomState>((resolve) => {
      c1.on('room:state', (st: RoomState) => {
        if (st.phase === 'match_over') resolve(st);
      });
    });
    const finRes = await emitAck<{ ok: boolean }>(c1, 'review:finish');
    assert.equal(finRes.ok, true);

    const finalState = await matchOverPromise;
    assert.equal(finalState.phase, 'match_over');
    assert.ok(finalState.winnerIds.length >= 1);

    c2Reconnected.disconnect();
  } finally {
    c1.disconnect();
    hub.close();
  }
});

test('custom config update, team mode, duel + spectator mode, chat filtering/rate-limit, presence, and admin forceCloseRoom', async () => {
  const hub = await createTestHub();
  const c1 = await connectClient(hub.baseUrl);
  const c2 = await connectClient(hub.baseUrl);
  const c3 = await connectClient(hub.baseUrl);
  const spec = await connectClient(hub.baseUrl);

  try {
    // Team mode room + host config update
    const teamRoom = await emitAck<{ ok: boolean; code: string; state: RoomState }>(c1, 'room:create', {
      playerName: 'CapitaoOuro',
      mode: 'team',
      visibility: 'private',
      categories: ['Nome', 'Cidade'],
    });
    assert.equal(teamRoom.ok, true);
    assert.equal(teamRoom.state.players[0].team, 'gold');

    const c2Join = await emitAck<{ ok: boolean; state: RoomState }>(c2, 'room:join', {
      code: teamRoom.code,
      playerName: 'Parceiro',
    });
    assert.equal(c2Join.ok, true);
    assert.equal(c2Join.state.players[1].team, 'purple');

    const badCfg = await emitAck<{ ok: boolean }>(c2, 'room:updateConfig', { durationSeconds: 45 });
    assert.equal(badCfg.ok, false);

    const goodCfg = await emitAck<{ ok: boolean }>(c1, 'room:updateConfig', {
      durationSeconds: 45,
      roundLimit: 4,
      difficulty: 'pro',
      extendedAlphabet: true,
    });
    assert.equal(goodCfg.ok, true);

    const swRes = await emitAck<{ ok: boolean }>(c2, 'room:switchTeam', { team: 'gold' });
    assert.equal(swRes.ok, true);

    const blockedLink = await emitAck<{ ok: boolean }>(c1, 'chat:send', {
      text: 'Visita https://spam.example.com agora',
    });
    assert.equal(blockedLink.ok, false);

    const chatPromise = new Promise<{ text: string }>((resolve) => {
      c2.once('chat:message', (msg) => resolve(msg));
    });
    const xssSanitized = await emitAck<{ ok: boolean }>(c1, 'chat:send', {
      text: '<script>alert(1)</script> Ola malta',
    });
    assert.equal(xssSanitized.ok, true);
    const delivered = await chatPromise;
    assert.equal(delivered.text.includes('<'), false);
    assert.equal(delivered.text.includes('>'), false);

    for (let i = 0; i < 3; i++) {
      const r = await emitAck<{ ok: boolean }>(c1, 'chat:send', { text: `msg ${i}` });
      assert.equal(r.ok, true);
    }
    const rateLimited = await emitAck<{ ok: boolean }>(c1, 'chat:send', { text: '6th msg' });
    assert.equal(rateLimited.ok, false);

    // Quick duel enforces max 2 active players, while allowing spectator join
    const duelRoom = await emitAck<{ ok: boolean; code: string }>(c1, 'room:create', {
      playerName: 'Duelista1',
      mode: 'quick_duel',
      visibility: 'public',
      allowSpectators: true,
    });
    assert.equal(duelRoom.ok, true);
    const d2 = await emitAck<{ ok: boolean }>(c2, 'room:join', {
      code: duelRoom.code,
      playerName: 'Duelista2',
    });
    assert.equal(d2.ok, true);
    const d3 = await emitAck<{ ok: boolean }>(c3, 'room:join', {
      code: duelRoom.code,
      playerName: 'Intruso3',
    });
    assert.equal(d3.ok, false);

    // Spectator can join full room with spectate: true
    const specJoin = await emitAck<{ ok: boolean; playerId: string; state: RoomState }>(spec, 'room:join', {
      code: duelRoom.code,
      playerName: 'EspectadorVIP',
      spectate: true,
    });
    assert.equal(specJoin.ok, true);
    assert.equal(
      specJoin.state.players.find((p) => p.id === specJoin.playerId)?.isSpectator,
      true,
    );
    const listing = hub.manager.getPublicRooms().find((r) => r.code === duelRoom.code);
    assert.equal(listing?.playerCount, 2);
    assert.equal(listing?.spectatorCount, 1);

    // Start duel & verify spectator cannot trigger STOP
    const playingP = new Promise<RoomState>((resolve) => {
      c1.on('room:state', (st: RoomState) => {
        if (st.code === duelRoom.code && st.phase === 'playing') resolve(st);
      });
    });
    await emitAck<{ ok: boolean }>(c1, 'game:start');
    await playingP;
    // Spectator can cheer live and gets rate-limited cleanly, while cannot trigger STOP
    const cheerPromise = new Promise<{ senderName: string; emoji: string }>((resolve) => {
      c1.once('room:cheer', (evt) => resolve(evt));
    });
    const cheerOk = await emitAck<{ ok: boolean }>(spec, 'spectator:cheer', { emoji: '🔥' });
    assert.equal(cheerOk.ok, true);
    const cheerEvt = await cheerPromise;
    assert.equal(cheerEvt.emoji, '🔥');
    assert.ok(cheerEvt.senderName.includes('Espectador'));

    const specStopAttempt = await emitAck<{ ok: boolean }>(spec, 'game:stop', { answers: {} });
    assert.equal(specStopAttempt.ok, false);

    // Admin forceCloseRoom notifies participants and deletes room
    const closedPromise = new Promise<{ reason: string }>((resolve) => {
      spec.once('room:closed', (payload) => resolve(payload));
    });
    const closed = hub.manager.forceCloseRoom(duelRoom.code, 'Encerrada por teste');
    assert.equal(closed, true);
    const closedEvent = await closedPromise;
    assert.equal(closedEvent.reason, 'Encerrada por teste');

    // Host transfer & Tournament stage
    const tourRoom = await emitAck<{ ok: boolean; code: string; state: RoomState }>(c1, 'room:create', {
      playerName: 'HostOriginal',
      mode: 'tournament',
      visibility: 'public',
    });
    assert.equal(tourRoom.ok, true);
    assert.equal(tourRoom.state.tournamentStage, 'qualifier');

    const jTour = await emitAck<{ ok: boolean; playerId: string }>(c2, 'room:join', {
      code: tourRoom.code,
      playerName: 'NovoHost',
    });
    assert.equal(jTour.ok, true);

    const hostTransferPromise = new Promise<RoomState>((resolve) => {
      c2.on('room:state', (st: RoomState) => {
        if (st.code === tourRoom.code && st.players.some((p) => p.id === jTour.playerId && p.isHost)) {
          resolve(st);
        }
      });
    });

    await emitAck<{ ok: boolean }>(c1, 'room:leave');
    const transferredState = await hostTransferPromise;
    assert.equal(transferredState.players.find((p) => p.id === jTour.playerId)?.isHost, true);
  } finally {
    c1.disconnect();
    c2.disconnect();
    c3.disconnect();
    spec.disconnect();
    hub.close();
  }
});
