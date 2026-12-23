import assert from 'node:assert/strict';
import test from 'node:test';
import { io as ioClient, type Socket } from 'socket.io-client';
import { createAppServer } from '../server.ts';
import type { RoomState } from '../src/shared/gameTypes.ts';

interface ScaleTierReport {
  tierClients: number;
  roomsCreated: number;
  operationsMeasured: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  maxLatencyMs: number;
  rssMb: number;
  heapUsedMb: number;
  cpuTotalMs: number;
  failures: number;
  reconnectRecovered: boolean;
}

function measureAck<T = Record<string, unknown>>(
  socket: Socket,
  event: string,
  payload?: unknown,
): Promise<{ res: T; latencyMs: number }> {
  const startNs = process.hrtime.bigint();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timeout waiting ack on ${event}`)),
      12_000,
    );
    socket.emit(event, payload, (res: T) => {
      clearTimeout(timer);
      const latencyMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
      resolve({ res, latencyMs });
    });
  });
}

function waitForPhase(
  socket: Socket,
  targetPhase: RoomState['phase'],
  timeoutMs = 12_000,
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

async function runProgressiveScaleStage(
  baseUrl: string,
  targetClients: number,
  playersPerRoom = 5,
): Promise<ScaleTierReport> {
  const roomCount = Math.floor(targetClients / playersPerRoom);
  const sockets: Socket[] = [];
  const latencies: number[] = [];
  let failures = 0;

  const connectClient = async (): Promise<Socket> => {
    const startNs = process.hrtime.bigint();
    const sock = ioClient(baseUrl, {
      transports: ['websocket'],
      forceNew: true,
      reconnection: false,
    });
    sockets.push(sock);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Socket connect timeout')), 12_000);
      sock.once('connect', () => {
        clearTimeout(timer);
        latencies.push(Number(process.hrtime.bigint() - startNs) / 1_000_000);
        resolve();
      });
      sock.once('connect_error', (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });
    return sock;
  };

  const cpuStart = process.cpuUsage();

  try {
    // 1. Connect targetClients in controlled parallel waves of 25 sockets
    const waveSize = 25;
    const connected: Socket[] = [];
    for (let offset = 0; offset < targetClients; offset += waveSize) {
      const count = Math.min(waveSize, targetClients - offset);
      const wave = await Promise.all(
        Array.from({ length: count }, async () => {
          try {
            return await connectClient();
          } catch {
            failures += 1;
            return null;
          }
        }),
      );
      for (const s of wave) {
        if (s) connected.push(s);
      }
    }

    // 2. Partition all connected clients into active multiplayer rooms
    const roomHandles: Array<{
      code: string;
      host: Socket;
      guests: Socket[];
      firstGuestToken: string;
      firstGuestId: string;
    }> = [];

    for (let w = 0; w < roomCount; w += 10) {
      const batch = Array.from({ length: Math.min(10, roomCount - w) }, async (_, bi) => {
        const roomIdx = w + bi;
        const base = roomIdx * playersPerRoom;
        const host = connected[base];
        const guests = connected.slice(base + 1, base + playersPerRoom);
        if (!host || guests.length === 0) {
          failures += 1;
          return;
        }

        try {
          const created = await measureAck<{
            ok: boolean;
            code: string;
            playerId: string;
            token: string;
            error?: string;
          }>(host, 'room:create', {
            playerName: `ScaleHost${roomIdx}`,
            mode: 'classic',
            language: 'pt-AO',
            visibility: 'public',
            roundLimit: 2,
            durationSeconds: 30,
            categories: ['Nome', 'Cidade', 'Animal', 'Cor'],
          });
          latencies.push(created.latencyMs);
          if (!created.res.ok) {
            failures += 1;
            return;
          }

          let firstGuestToken = '';
          let firstGuestId = '';
          const joinResults = await Promise.all(
            guests.map((g, gi) =>
              measureAck<{
                ok: boolean;
                code: string;
                playerId: string;
                token: string;
                error?: string;
              }>(g, 'room:join', {
                code: created.res.code,
                playerName: `ScaleGuest${roomIdx}_${gi}`,
              }),
            ),
          );
          joinResults.forEach((jr, gi) => {
            latencies.push(jr.latencyMs);
            if (!jr.res.ok) failures += 1;
            if (gi === 0) {
              firstGuestToken = jr.res.token;
              firstGuestId = jr.res.playerId;
            }
          });

          roomHandles.push({
            code: created.res.code,
            host,
            guests,
            firstGuestToken,
            firstGuestId,
          });
        } catch {
          failures += 1;
        }
      });
      await Promise.all(batch);
    }

    // 3. Ready toggle + room chat broadcast storm across ALL connected clients
    await Promise.all(
      roomHandles.map(async (room, idx) => {
        try {
          const readyP = Promise.all(
            room.guests.map((g) => measureAck<{ ok: boolean }>(g, 'room:toggleReady')),
          );
          const chatP = measureAck<{ ok: boolean }>(room.host, 'chat:send', {
            text: `Ola sala ${idx}`,
          });
          const [readyRes, chatRes] = await Promise.all([readyP, chatP]);
          for (const rr of readyRes) {
            latencies.push(rr.latencyMs);
            if (!rr.res.ok) failures += 1;
          }
          latencies.push(chatRes.latencyMs);
          if (!chatRes.res.ok) failures += 1;
        } catch {
          failures += 1;
        }
      }),
    );

    // 4. Live match gameplay & STOP contention on up to 5 active rooms while ALL clients remain connected
    const activeMatchRooms = roomHandles.slice(0, Math.min(5, roomHandles.length));
    await Promise.all(
      activeMatchRooms.map(async (room) => {
        try {
          const playPromise = waitForPhase(room.host, 'playing', 12_000);
          const started = await measureAck<{ ok: boolean }>(room.host, 'game:start');
          latencies.push(started.latencyMs);
          if (!started.res.ok) {
            failures += 1;
            return;
          }
          const playState = await playPromise;
          const L = playState.currentLetter;
          const hostAnswers = {
            Nome: `${L}uanda`,
            Cidade: `${L}obito`,
            Animal: `${L}eao`,
            Cor: `${L}aranja`,
          };
          room.host.emit('game:syncDraft', { answers: hostAnswers });
          const reviewPromise = waitForPhase(room.host, 'review', 12_000);
          const stopped = await measureAck<{ ok: boolean }>(room.host, 'game:stop', {
            answers: hostAnswers,
          });
          latencies.push(stopped.latencyMs);
          if (!stopped.res.ok) failures += 1;
          await reviewPromise;
        } catch {
          failures += 1;
        }
      }),
    );

    // 5. Disconnect & session token reconnect recovery test while all sockets stay open
    let reconnectRecovered = false;
    const targetRoom = roomHandles[0];
    if (targetRoom && targetRoom.guests[0] && targetRoom.firstGuestToken) {
      targetRoom.guests[0].disconnect();
      await new Promise((r) => setTimeout(r, 60));
      const reconnected = await connectClient();
      const rejoin = await measureAck<{
        ok: boolean;
        playerId: string;
        state: RoomState;
      }>(reconnected, 'room:join', {
        code: targetRoom.code,
        token: targetRoom.firstGuestToken,
      });
      latencies.push(rejoin.latencyMs);
      reconnectRecovered =
        Boolean(rejoin.res.ok) &&
        rejoin.res.playerId === targetRoom.firstGuestId &&
        Boolean(rejoin.res.state.players.find((p) => p.id === targetRoom.firstGuestId)?.isConnected);
    }

    const cpuDelta = process.cpuUsage(cpuStart);
    const mem = process.memoryUsage();
    const sorted = [...latencies].sort((a, b) => a - b);
    const avgLatencyMs =
      sorted.length > 0
        ? Math.round((sorted.reduce((sum, v) => sum + v, 0) / sorted.length) * 100) / 100
        : 0;
    const p95LatencyMs =
      sorted.length > 0
        ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] * 100) /
          100
        : 0;
    const p99LatencyMs =
      sorted.length > 0
        ? Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] * 100) /
          100
        : 0;
    const maxLatencyMs =
      sorted.length > 0 ? Math.round(sorted[sorted.length - 1] * 100) / 100 : 0;

    return {
      tierClients: targetClients,
      roomsCreated: roomHandles.length,
      operationsMeasured: sorted.length,
      avgLatencyMs,
      p95LatencyMs,
      p99LatencyMs,
      maxLatencyMs,
      rssMb: Math.round((mem.rss / (1024 * 1024)) * 10) / 10,
      heapUsedMb: Math.round((mem.heapUsed / (1024 * 1024)) * 10) / 10,
      cpuTotalMs: Math.round(((cpuDelta.user + cpuDelta.system) / 1000) * 10) / 10,
      failures,
      reconnectRecovered,
    };
  } finally {
    for (const sock of sockets) {
      if (sock.connected) sock.disconnect();
      else sock.close();
    }
    await new Promise((r) => setTimeout(r, 80));
  }
}

test('Phase C Multiplayer Progressive Stress Benchmark: 10, 25, 50, 100, and 250 concurrent Socket.IO clients with latency (avg/p95/p99), memory, CPU & recovery telemetry', async () => {
  const { httpServer } = await createAppServer({ skipStatic: true, ephemeralState: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const reports: ScaleTierReport[] = [];
    for (const tier of [10, 25, 50, 100, 250]) {
      const report = await runProgressiveScaleStage(baseUrl, tier, 5);
      reports.push(report);
      console.info(
        `[SCALE-6.10.0][${tier} clients] rooms=${report.roomsCreated} ops=${report.operationsMeasured} avg=${report.avgLatencyMs}ms p95=${report.p95LatencyMs}ms p99=${report.p99LatencyMs}ms max=${report.maxLatencyMs}ms rss=${report.rssMb}MB heap=${report.heapUsedMb}MB cpu=${report.cpuTotalMs}ms failures=${report.failures} reconnect=${report.reconnectRecovered}`,
      );
      assert.equal(report.failures, 0, `Expected 0 failures at ${tier} clients`);
      assert.equal(report.reconnectRecovered, true, `Expected reconnect recovery at ${tier} clients`);
      assert.equal(report.roomsCreated, tier / 5);
    }

    const healthResp = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthResp.status, 200);
    const healthJson = (await healthResp.json()) as {
      version: string;
      wsTelemetry?: { totalConnections: number; totalReconnects: number };
    };
    assert.equal(healthJson.version, '6.10.0');
    assert.ok((healthJson.wsTelemetry?.totalConnections ?? 0) >= 435);
    assert.ok((healthJson.wsTelemetry?.totalReconnects ?? 0) >= 5);
  } finally {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});
