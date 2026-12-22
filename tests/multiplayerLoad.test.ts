import assert from 'node:assert/strict';
import test from 'node:test';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createAppServer } from '../server.ts';
import type { RoomState } from '../src/shared/gameTypes.ts';

function emitWithAck<T = Record<string, unknown>>(
  socket: Socket,
  event: string,
  payload?: unknown,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ack on ${event}`)), 8000);
    socket.emit(event, payload, (res: T) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

function waitForRoomPhase(
  socket: Socket,
  targetPhase: RoomState['phase'],
  timeoutMs = 10_000,
): Promise<RoomState> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('room:state', onState);
      reject(new Error(`Timeout waiting for room phase ${targetPhase}`));
    }, timeoutMs);

    const onState = (state: RoomState) => {
      if (state.phase === targetPhase) {
        clearTimeout(timer);
        socket.off('room:state', onState);
        resolve(state);
      }
    };
    socket.on('room:state', onState);
  });
}

test('Multiplayer load & stability: 24 concurrent clients across 12 rooms, simultaneous STOP storm, reconnect recovery, and wsTelemetry', async () => {
  const { httpServer } = await createAppServer({ skipStatic: true, ephemeralState: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  const socketsToCleanup: Socket[] = [];
  const connectClient = async (): Promise<Socket> => {
    const sock = ioClient(baseUrl, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    socketsToCleanup.push(sock);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 6000);
      sock.once('connect', () => {
        clearTimeout(timer);
        resolve();
      });
      sock.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    return sock;
  };

  try {
    const ROOM_COUNT = 12;
    const roomHandles: Array<{
      code: string;
      host: Socket;
      rival: Socket;
      rivalToken: string;
      rivalId: string;
    }> = [];

    // 1. Connect 24 clients and spin up 12 rooms in parallel
    await Promise.all(
      Array.from({ length: ROOM_COUNT }, async (_, idx) => {
        const [host, rival] = await Promise.all([connectClient(), connectClient()]);
        const created = await emitWithAck<{
          ok: boolean;
          code: string;
          playerId: string;
          token: string;
          error?: string;
        }>(host, 'room:create', {
          playerName: `HostLoad${idx}`,
          mode: 'classic',
          language: 'pt-AO',
          visibility: 'public',
          roundLimit: 2,
          durationSeconds: 30,
          categories: ['Nome', 'Cidade', 'Animal', 'Cor'],
        });
        assert.equal(created.ok, true, created.error);

        const joined = await emitWithAck<{
          ok: boolean;
          code: string;
          playerId: string;
          token: string;
          error?: string;
        }>(rival, 'room:join', {
          code: created.code,
          playerName: `RivalLoad${idx}`,
        });
        assert.equal(joined.ok, true, joined.error);

        roomHandles[idx] = {
          code: created.code,
          host,
          rival,
          rivalToken: joined.token,
          rivalId: joined.playerId,
        };
      }),
    );

    // 2. Start all 12 matches concurrently and wait for countdown -> playing phase
    const playingStates = await Promise.all(
      roomHandles.map(async (room) => {
        const playingPromise = waitForRoomPhase(room.host, 'playing', 8000);
        const startRes = await emitWithAck<{ ok: boolean; error?: string }>(room.host, 'game:start');
        assert.equal(startRes.ok, true, startRes.error);
        return playingPromise;
      }),
    );

    // 3. Concurrent draft sync & simultaneous STOP race storm across all 12 rooms
    await Promise.all(
      roomHandles.map(async (room, idx) => {
        const state = playingStates[idx];
        const L = state.currentLetter;
        const hostAnswers = {
          Nome: `${L}uanda`,
          Cidade: `${L}obito`,
          Animal: `${L}eao`,
          Cor: `${L}ilac`,
        };
        const rivalAnswers = {
          Nome: `${L}ucas`,
          Cidade: `${L}isboa`,
          Animal: `${L}obo`,
          Cor: `${L}aranja`,
        };
        room.host.emit('game:syncDraft', { answers: hostAnswers });
        room.rival.emit('game:syncDraft', { answers: rivalAnswers });

        const reviewPromise = waitForRoomPhase(room.host, 'review', 8000);
        const [stopA, stopB] = await Promise.all([
          emitWithAck<{ ok: boolean; error?: string }>(room.host, 'game:stop', {
            answers: hostAnswers,
          }),
          emitWithAck<{ ok: boolean; error?: string }>(room.rival, 'game:stop', {
            answers: rivalAnswers,
          }),
        ]);
        const okCount = [stopA.ok, stopB.ok].filter(Boolean).length;
        assert.equal(okCount, 1, `Expected exactly 1 STOP winner in room ${room.code}`);

        const reviewState = await reviewPromise;
        assert.equal(reviewState.phase, 'review');
        assert.ok(reviewState.currentReviewEntries.length >= 4);
      }),
    );

    // 4. Disconnect & sessionToken reconnect recovery on Room 0
    const targetRoom = roomHandles[0];
    targetRoom.rival.disconnect();
    await new Promise((r) => setTimeout(r, 80));

    const reconnectedSocket = await connectClient();
    const rejoin = await emitWithAck<{
      ok: boolean;
      code: string;
      playerId: string;
      state: RoomState;
      error?: string;
    }>(reconnectedSocket, 'room:join', {
      code: targetRoom.code,
      token: targetRoom.rivalToken,
    });
    assert.equal(rejoin.ok, true, rejoin.error);
    assert.equal(rejoin.code, targetRoom.code);
    assert.equal(rejoin.playerId, targetRoom.rivalId);
    assert.equal(
      rejoin.state.players.find((p) => p.id === targetRoom.rivalId)?.isConnected,
      true,
    );

    // 5. Verify observability metrics reflect all 24+ connections, reconnects, and duplicate STOP blocks
    const healthResp = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthResp.status, 200);
    const healthJson = (await healthResp.json()) as {
      version: string;
      wsTelemetry?: {
        totalConnections: number;
        totalReconnects: number;
        duplicateStopsRejected: number;
      };
    };
    assert.equal(healthJson.version, '6.10.0');
    const ws = healthJson.wsTelemetry;
    assert.ok(ws && ws.totalConnections >= ROOM_COUNT * 2 + 1);
    assert.ok(ws && ws.totalReconnects >= 1);
    assert.ok(ws && ws.duplicateStopsRejected >= ROOM_COUNT);
  } finally {
    for (const sock of socketsToCleanup) {
      if (sock.connected) sock.disconnect();
      else sock.close();
    }
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});
