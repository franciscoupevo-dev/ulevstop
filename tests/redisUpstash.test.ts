import assert from 'node:assert/strict';
import net from 'node:net';
import test from 'node:test';
import { io as ioClient, type Socket as ClientSocket } from 'socket.io-client';
import { createAppServer } from '../server.ts';
import {
  redactRedisUrl,
  resolveRedisConfig,
  sanitizeRedisErrorMessage,
} from '../src/server/redisConfig.ts';
import { startLocalRespTlsServer } from './helpers/localRespTlsServer.ts';

async function getClosedPort(): Promise<number> {
  const srv = net.createServer();
  await new Promise<void>((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const addr = srv.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  await new Promise<void>((resolve) => srv.close(() => resolve()));
  return port;
}

async function emitWithAck<T = Record<string, unknown>>(
  socket: ClientSocket,
  event: string,
  payload: unknown,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout à espera do ack de "${event}".`));
    }, 5000);
    socket.emit(event, payload, (res: T & { ok?: boolean; error?: string }) => {
      clearTimeout(timer);
      if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
        reject(new Error(res.error || `Falha em ${event}`));
        return;
      }
      resolve(res);
    });
  });
}

test('Redis config enforces explicit Upstash/Aiven selection, rediss:// TLS, REST rejection, and credential redaction', () => {
  // 1. Default Upstash detection & strict TLS defaults
  const upstashCfg = resolveRedisConfig(undefined, {
    UPSTASH_REDIS_URL: 'rediss://default:super_secret_token_abc@eu1-ulevo-12345.upstash.io:6379',
  });
  assert.equal(upstashCfg.enabled, true);
  assert.equal(upstashCfg.provider, 'upstash');
  assert.equal(upstashCfg.tls, true);
  assert.equal(upstashCfg.tlsRejectUnauthorized, true);
  assert.equal(upstashCfg.protocol, 'rediss:');
  assert.equal(upstashCfg.stateKey, 'ulevo:upstash:server_state:v3');
  assert.equal(upstashCfg.adapterKey, 'ulevo-upstash-sio');
  assert.equal(
    upstashCfg.redactedUrl,
    'rediss://***:***@eu1-ulevo-12345.upstash.io:6379',
  );
  assert.equal(upstashCfg.redactedUrl?.includes('super_secret_token_abc'), false);

  // 2. Rejects mixing Upstash & Aiven silently when REDIS_PROVIDER="auto"
  assert.throws(
    () =>
      resolveRedisConfig(undefined, {
        UPSTASH_REDIS_URL: 'rediss://default:tokA@eu1-ulevo.upstash.io:6379',
        AIVEN_REDIS_URL: 'rediss://default:tokB@valkey-ulevo.aivencloud.com:25061',
      }),
    /REDIS_PROVIDER/,
  );

  // 3. Explicit provider selection isolates namespaces cleanly
  const pickUpstash = resolveRedisConfig(undefined, {
    REDIS_PROVIDER: 'upstash',
    UPSTASH_REDIS_URL: 'rediss://default:tokA@eu1-ulevo.upstash.io:6379',
    AIVEN_REDIS_URL: 'rediss://default:tokB@valkey-ulevo.aivencloud.com:25061',
  });
  assert.equal(pickUpstash.provider, 'upstash');
  assert.equal(pickUpstash.host, 'eu1-ulevo.upstash.io');

  const pickAiven = resolveRedisConfig(undefined, {
    REDIS_PROVIDER: 'aiven',
    UPSTASH_REDIS_URL: 'rediss://default:tokA@eu1-ulevo.upstash.io:6379',
    AIVEN_REDIS_URL: 'rediss://default:tokB@valkey-ulevo.aivencloud.com:25061',
  });
  assert.equal(pickAiven.provider, 'aiven');
  assert.equal(pickAiven.host, 'valkey-ulevo.aivencloud.com');
  assert.equal(pickAiven.adapterKey, 'ulevo-aiven-sio');
  assert.notEqual(pickAiven.stateKey, pickUpstash.stateKey);

  // 4. Safe default timeouts & health check interval
  assert.equal(upstashCfg.connectTimeoutMs, 10_000);
  assert.equal(upstashCfg.commandTimeoutMs, 5_000);
  assert.equal(upstashCfg.healthCheckIntervalMs, 60_000);

  // 5. Upstash ignores AIVEN_REDIS_URL (empty/omitted/invalid) and prefers UPSTASH_REDIS_URL over stale Aiven REDIS_URL
  const upstashOnly = resolveRedisConfig(undefined, {
    REDIS_PROVIDER: 'upstash',
    UPSTASH_REDIS_URL: 'rediss://default:tokUp@eu1-ulevo.upstash.io:6379',
    REDIS_URL: 'rediss://default:tokOldAiven@valkey-old.aivencloud.com:25061',
    AIVEN_REDIS_URL: 'not-even-a-valid-uri',
  });
  assert.equal(upstashOnly.provider, 'upstash');
  assert.equal(upstashOnly.host, 'eu1-ulevo.upstash.io');

  // 6. Auto mode refuses silently selecting a stale Aiven REDIS_URL when UPSTASH_REDIS_URL is also set
  assert.throws(
    () =>
      resolveRedisConfig(undefined, {
        REDIS_URL: 'rediss://default:tokOldAiven@valkey-old.aivencloud.com:25061',
        UPSTASH_REDIS_URL: 'rediss://default:tokUp@eu1-ulevo.upstash.io:6379',
      }),
    /Conflito/,
  );

  // 7. Rejects Upstash REST URL, bare token, and plain redis:// for Upstash
  assert.throws(
    () =>
      resolveRedisConfig(undefined, {
        REDIS_URL: 'https://eu1-ulevo.upstash.io',
      }),
    /REST/,
  );
  assert.throws(
    () =>
      resolveRedisConfig(undefined, {
        REDIS_URL: 'raw-token-without-scheme',
      }),
    /URI completo TCP TLS/,
  );
  assert.throws(
    () =>
      resolveRedisConfig(undefined, {
        REDIS_PROVIDER: 'upstash',
        REDIS_URL: 'redis://default:tokA@eu1-ulevo.upstash.io:6379',
      }),
    /rediss:\/\//,
  );
  assert.throws(
    () =>
      resolveRedisConfig(undefined, {
        REDIS_PROVIDER: 'upstash',
        REDIS_URL: 'rediss://default:tokB@valkey-ulevo.aivencloud.com:25061',
      }),
    /Conflito/,
  );

  // 8. Redaction & error sanitization never expose secrets across multiple candidate URIs
  const sensitiveUri = 'rediss://default:VerySecretUpstashPass_42@eu1-ulevo.upstash.io:6379';
  const secondaryUri = 'rediss://default:OtherSecretPass_99@valkey-ulevo.aivencloud.com:25061';
  assert.equal(redactRedisUrl(sensitiveUri).includes('VerySecretUpstashPass_42'), false);
  const sanitized = sanitizeRedisErrorMessage(
    new Error(`connect failed for ${sensitiveUri} with password VerySecretUpstashPass_42 and OtherSecretPass_99`),
    null,
    sensitiveUri,
    secondaryUri,
  );
  assert.equal(sanitized.includes('VerySecretUpstashPass_42'), false);
  assert.equal(sanitized.includes('OtherSecretPass_99'), false);
});

test('Real rediss:// TLS connection, cross-server Socket.IO Redis adapter Pub/Sub, room sync, and reconnect recovery', async () => {
  const prevRejectUnauth = process.env.REDIS_TLS_REJECT_UNAUTHORIZED;
  const prevHealthInterval = process.env.REDIS_HEALTH_CHECK_INTERVAL_MS;
  process.env.REDIS_TLS_REJECT_UNAUTHORIZED = 'false';
  process.env.REDIS_HEALTH_CHECK_INTERVAL_MS = '1200';

  const tlsServer = await startLocalRespTlsServer({
    password: 'tls_integration_secret_7733',
  });

  let serverA: Awaited<ReturnType<typeof createAppServer>> | null = null;
  let serverB: Awaited<ReturnType<typeof createAppServer>> | null = null;
  let clientA: ClientSocket | null = null;
  let clientB: ClientSocket | null = null;

  try {
    serverA = await createAppServer({
      skipStatic: true,
      ephemeralState: true,
      redisUrl: tlsServer.redissUrl,
      redisProvider: 'upstash',
    });
    serverB = await createAppServer({
      skipStatic: true,
      ephemeralState: true,
      redisUrl: tlsServer.redissUrl,
      redisProvider: 'upstash',
    });

    await new Promise<void>((resolve) => serverA!.httpServer.listen(0, '127.0.0.1', resolve));
    await new Promise<void>((resolve) => serverB!.httpServer.listen(0, '127.0.0.1', resolve));

    const addrA = serverA.httpServer.address();
    const addrB = serverB.httpServer.address();
    const portA = typeof addrA === 'object' && addrA ? addrA.port : 0;
    const portB = typeof addrB === 'object' && addrB ? addrB.port : 0;
    const baseUrlA = `http://127.0.0.1:${portA}`;
    const baseUrlB = `http://127.0.0.1:${portB}`;

    // Verify /api/health and /api/health/redis on both servers
    const [healthARes, healthBRes] = await Promise.all([
      fetch(`${baseUrlA}/api/health/redis`),
      fetch(`${baseUrlB}/api/health`),
    ]);
    assert.equal(healthARes.status, 200);
    assert.equal(healthBRes.status, 200);

    const healthAJson = (await healthARes.json()) as {
      ok: boolean;
      mode: string;
      syncMode: string;
      activeInstances: number;
      socketIoStatus: string;
      redis: {
        provider: string;
        tls: boolean;
        protocol: string;
        healthy: boolean;
        redactedUrl: string;
        syncMode: string;
        activeInstances: number;
        instanceId: string;
      };
    };
    const healthBJson = (await healthBRes.json()) as {
      ok: boolean;
      version: string;
      syncMode: string;
      activeInstances: number;
      socketIoStatus: string;
      redisAdapterActive: boolean;
      storeBackend: string;
      redis: {
        provider: string;
        tls: boolean;
        healthy: boolean;
        syncMode: string;
        activeInstances: number;
        instanceId: string;
      };
    };

    assert.equal(healthAJson.ok, true);
    assert.equal(healthAJson.mode, 'connected');
    assert.equal(healthAJson.syncMode, 'upstash_remote');
    assert.equal(healthAJson.socketIoStatus, 'connected');
    assert.equal(healthAJson.redis.provider, 'upstash');
    assert.equal(healthAJson.redis.tls, true);
    assert.equal(healthAJson.redis.protocol, 'rediss:');
    assert.equal(healthAJson.redis.healthy, true);
    assert.equal(healthAJson.redis.redactedUrl.includes('tls_integration_secret_7733'), false);

    assert.equal(healthBJson.version, '6.10.0');
    assert.equal(healthBJson.syncMode, 'upstash_remote');
    assert.equal(healthBJson.socketIoStatus, 'connected');
    assert.equal(healthBJson.activeInstances, 2);
    assert.equal(healthBJson.redis.activeInstances, 2);
    assert.notEqual(healthAJson.redis.instanceId, healthBJson.redis.instanceId);
    assert.equal(healthBJson.redisAdapterActive, true);
    assert.equal(healthBJson.storeBackend, 'redis');
    assert.equal(healthBJson.redis.tls, true);

    // Wait for Server A's heartbeat refresh to discover Server B (activeInstances === 2)
    let serverASeesTwo = false;
    for (let attempt = 0; attempt < 20; attempt++) {
      const probe = await fetch(`${baseUrlA}/api/health/redis`);
      if (probe.status === 200) {
        const probeJson = (await probe.json()) as { activeInstances: number };
        if (probeJson.activeInstances === 2) {
          serverASeesTwo = true;
          break;
        }
      }
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.equal(serverASeesTwo, true, 'Server A must report activeInstances === 2 while Server B is online');

    // Connect Client 1 -> Server A, Client 2 -> Server B
    clientA = ioClient(baseUrlA, { transports: ['websocket'] });
    clientB = ioClient(baseUrlB, { transports: ['websocket'] });

    await Promise.all([
      new Promise<void>((resolve) => clientA!.once('connect', () => resolve())),
      new Promise<void>((resolve) => clientB!.once('connect', () => resolve())),
    ]);

    // Client 1 creates room on Server A
    const createRes = await emitWithAck<{ ok: boolean; code: string; state: { players: unknown[] } }>(
      clientA,
      'room:create',
      {
        playerName: 'AnfitriaA',
        title: 'Sala Upstash Sync',
        mode: 'classic',
        visibility: 'public',
      },
    );
    assert.equal(createRes.ok, true);
    assert.ok(createRes.code);

    // Client 2 joins room on Server B (requires Redis snapshot hydration!)
    const joinRes = await emitWithAck<{
      ok: boolean;
      code: string;
      state: { code: string; players: Array<{ name: string }> };
    }>(clientB, 'room:join', {
      code: createRes.code,
      playerName: 'JogadorB',
    });
    assert.equal(joinRes.ok, true);
    assert.equal(joinRes.state.code, createRes.code);
    assert.equal(
      joinRes.state.players.some((p) => p.name === 'JogadorB'),
      true,
    );

    // Cross-server Pub/Sub delivery: Client 2 sends chat on Server B -> Client 1 receives on Server A
    const msgOnAPromise = new Promise<{ senderName: string; text: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Client A não recebeu chat via Redis Adapter.')), 5000);
      clientA!.on('chat:message', (msg: { senderName: string; text: string }) => {
        if (msg.text === 'Olá desde o servidor B!') {
          clearTimeout(timer);
          resolve(msg);
        }
      });
    });

    await emitWithAck(clientB, 'chat:send', {
      text: 'Olá desde o servidor B!',
    });
    const receivedOnA = await msgOnAPromise;
    assert.equal(receivedOnA.text, 'Olá desde o servidor B!');

    // Cross-server social reaction delivery: Client 2 emits room:hype on Server B -> Client 1 receives room:cheer on Server A
    const cheerOnAPromise = new Promise<{ emoji: string; effect: string; senderName: string }>(
      (resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error('Client A não recebeu reacção social via Redis Adapter.')),
          5000,
        );
        clientA!.once('room:cheer', (evt: { emoji: string; effect: string; senderName: string }) => {
          clearTimeout(timer);
          resolve(evt);
        });
      },
    );
    await emitWithAck(clientB, 'room:hype', { emoji: '🎉' });
    const receivedCheer = await cheerOnAPromise;
    assert.equal(receivedCheer.emoji, '🎉');
    assert.equal(receivedCheer.effect, 'party');
    assert.equal(receivedCheer.senderName, 'JogadorB');

    // Drop all TLS sockets to validate automatic reconnection & Pub/Sub recovery
    tlsServer.forceDropAllSockets();

    let recovered = false;
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise((r) => setTimeout(r, 150));
      const probe = await fetch(`${baseUrlA}/api/health/redis`);
      if (probe.status === 200) {
        const probeJson = (await probe.json()) as {
          redis: { healthy: boolean; reconnectCount: number };
        };
        if (probeJson.redis.healthy && probeJson.redis.reconnectCount >= 1) {
          recovered = true;
          break;
        }
      }
    }
    assert.equal(recovered, true, 'Redis client must recover after TLS socket drop');

    // Verify cross-server Pub/Sub still delivers packets after reconnect
    const msgOnBPromise = new Promise<{ senderName: string; text: string }>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Client B não recebeu chat após reconexão Redis.')), 5000);
      clientB!.on('chat:message', (msg: { senderName: string; text: string }) => {
        if (msg.text === 'Pós-reconexão confirmada!') {
          clearTimeout(timer);
          resolve(msg);
        }
      });
    });

    await emitWithAck(clientA, 'chat:send', {
      text: 'Pós-reconexão confirmada!',
    });
    const receivedOnB = await msgOnBPromise;
    assert.equal(receivedOnB.text, 'Pós-reconexão confirmada!');

    // Shut down Server B explicitly and verify Server A's activeInstances drops back to 1
    clientB.disconnect();
    clientB = null;
    await serverB!.stateStore.dispose();
    await new Promise<void>((resolve) => serverB!.httpServer.close(() => resolve()));
    serverB = null;

    let droppedToOne = false;
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise((r) => setTimeout(r, 150));
      const probe = await fetch(`${baseUrlA}/api/health/redis`);
      if (probe.status === 200) {
        const probeJson = (await probe.json()) as { activeInstances: number };
        if (probeJson.activeInstances === 1) {
          droppedToOne = true;
          break;
        }
      }
    }
    assert.equal(droppedToOne, true, 'Server A must report activeInstances === 1 after Server B shuts down');

    const counts = tlsServer.getCommandCounts();
    assert.ok((counts.PUBLISH || 0) >= 3);
    assert.ok((counts.PSUBSCRIBE || 0) >= 2);
    assert.ok((counts.PING || 0) >= 2);
    assert.ok((counts.HSET || 0) >= 2);
    assert.ok((counts.HGETALL || 0) >= 2);
    assert.ok((counts.HDEL || 0) >= 1);
  } finally {
    clientA?.disconnect();
    clientB?.disconnect();
    if (serverA) {
      await serverA.stateStore.dispose();
      await new Promise<void>((resolve) => serverA!.httpServer.close(() => resolve()));
    }
    if (serverB) {
      await serverB.stateStore.dispose();
      await new Promise<void>((resolve) => serverB!.httpServer.close(() => resolve()));
    }
    await tlsServer.close();
    if (prevRejectUnauth === undefined) delete process.env.REDIS_TLS_REJECT_UNAUTHORIZED;
    else process.env.REDIS_TLS_REJECT_UNAUTHORIZED = prevRejectUnauth;
    if (prevHealthInterval === undefined) delete process.env.REDIS_HEALTH_CHECK_INTERVAL_MS;
    else process.env.REDIS_HEALTH_CHECK_INTERVAL_MS = prevHealthInterval;
  }
});

test('Safe single-instance fallback activates when Redis is unreachable, while multi-instance fails closed', async () => {
  const prevTimeout = process.env.REDIS_CONNECT_TIMEOUT_MS;
  process.env.REDIS_CONNECT_TIMEOUT_MS = '700';

  const deadPort = await getClosedPort();
  const deadUpstashUrl = `rediss://default:secret_fallback_tok@127.0.0.1:${deadPort}`;

  let singleServer: Awaited<ReturnType<typeof createAppServer>> | null = null;
  let client: ClientSocket | null = null;

  try {
    // 1. Single-instance mode MUST NOT crash gameplay when Redis is unavailable
    singleServer = await createAppServer({
      skipStatic: true,
      ephemeralState: true,
      redisUrl: deadUpstashUrl,
      redisProvider: 'standard',
      multiInstance: false,
    });
    await new Promise<void>((resolve) => singleServer!.httpServer.listen(0, '127.0.0.1', resolve));
    const addr = singleServer.httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const baseUrl = `http://127.0.0.1:${port}`;

    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthJson = (await healthRes.json()) as {
      ok: boolean;
      redisAdapterActive: boolean;
      storeBackend: string;
      redis: {
        fallbackActive: boolean;
        status: string;
        healthy: boolean;
        lastError: string | null;
        redactedUrl: string | null;
      };
    };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.redisAdapterActive, false);
    assert.equal(healthJson.storeBackend, 'memory');
    assert.equal(healthJson.redis.fallbackActive, true);
    assert.equal(healthJson.redis.status, 'fallback_single_instance');
    assert.equal(healthJson.redis.healthy, false);
    assert.equal((healthJson.redis.lastError || '').includes('secret_fallback_tok'), false);
    assert.equal((healthJson.redis.redactedUrl || '').includes('secret_fallback_tok'), false);

    // /api/health/redis reports 503 degraded while app gameplay keeps working
    const redisProbe = await fetch(`${baseUrl}/api/health/redis`);
    assert.equal(redisProbe.status, 503);

    // Gameplay room creation continues normally under single-instance fallback
    client = ioClient(baseUrl, { transports: ['websocket'] });
    await new Promise<void>((resolve) => client!.once('connect', () => resolve()));
    const roomRes = await emitWithAck<{ ok: boolean; code: string }>(client, 'room:create', {
      playerName: 'FallbackPlayer',
      mode: 'classic',
    });
    assert.equal(roomRes.ok, true);
    assert.ok(roomRes.code);

    // 2. Multi-instance mode MUST fail closed if Redis cannot connect
    await assert.rejects(
      () =>
        createAppServer({
          skipStatic: true,
          ephemeralState: true,
          redisUrl: deadUpstashUrl,
          redisProvider: 'standard',
          multiInstance: true,
        }),
      /multi-instância/i,
    );
  } finally {
    client?.disconnect();
    if (singleServer) {
      await new Promise<void>((resolve) => singleServer!.httpServer.close(() => resolve()));
    }
    if (prevTimeout === undefined) delete process.env.REDIS_CONNECT_TIMEOUT_MS;
    else process.env.REDIS_CONNECT_TIMEOUT_MS = prevTimeout;
  }
});
