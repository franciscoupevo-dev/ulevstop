import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { getIsoWeekKey } from '../shared/gameEngine.ts';
import type {
  AdminRoleInfo,
  DifficultyMode,
  GameMode,
  MatchMvpInfo,
  RoomState,
  ShopTransactionRecord,
} from '../shared/gameTypes.ts';
import {
  REDIS_DEFAULT_COMMAND_TIMEOUT_MS,
  REDIS_DEFAULT_CONNECT_TIMEOUT_MS,
  REDIS_DEFAULT_HEALTH_CHECK_INTERVAL_MS,
  REDIS_DEFAULT_KEEPALIVE_MS,
  REDIS_DEFAULT_MAX_RECONNECT_DELAY_MS,
  type RedisProvider,
  type RedisProviderSelection,
  type ResolvedRedisConfig,
  resolveRedisConfig,
  sanitizeRedisErrorMessage,
} from './redisConfig.ts';

export interface PersistedRoomSnapshot {
  state: RoomState;
  usedLetters: string[];
  submissions: Record<string, Record<string, string>>;
  overrides: Record<string, { isValid?: boolean; contestedBy?: string[]; approvedBy?: string[] }>;
  stoppedByPlayerId: string | null;
  lastActivityAt: number;
  stateVersion?: number;
}

export interface MatchParticipantOutcome {
  uid: string;
  playerId: string;
  name: string;
  score: number;
  didWin: boolean;
  isSpectator: boolean;
  isMvp?: boolean;
  validWords?: number;
  uniqueWords?: number;
  stopsTriggered?: number;
  bestRoundScore?: number;
}

export interface CompletedMatchRecord {
  matchId: string;
  roomCode: string;
  mode: GameMode;
  roundCount: number;
  categoryCount: number;
  categories: string[];
  isOnlineMultiplayer: boolean;
  endedAt: number;
  hostUid: string | null;
  winnerUids: string[];
  winnerName: string;
  mvp?: MatchMvpInfo | null;
  standingsSummary: Array<{ uid: string | null; name: string; score: number }>;
  participants: Record<string, MatchParticipantOutcome>;
}

export interface SoloSessionRecord {
  matchId: string;
  uid: string;
  mode: 'local' | 'training';
  categories: string[];
  difficulty: DifficultyMode;
  extendedAlphabet: boolean;
  roundLimit: number;
  currentRound: number;
  currentLetter: string;
  usedLetters: string[];
  serverScore: number;
  roundsCompleted: number;
  validWords?: number;
  stopsTriggered?: number;
  bestRoundScore?: number;
  status: 'active' | 'match_over';
  startedAt: number;
  lastTurnAt: number;
}

export interface UserMissionProgressRecord {
  uid: string;
  dailyDate: string;
  dailyGames: number;
  dailyChallengeDone: boolean;
  dailyBestScore: number;
  weekKey: string;
  weeklyGames: number;
  weeklyWins: number;
  weeklyBestScore: number;
  weeklyMvps: number;
  updatedAt: number;
}

export interface SecurityAuditEvent {
  id: string;
  time: string;
  actor: string;
  action: string;
  detail: string;
}

export interface ServerLogEntry {
  id: string;
  time: string;
  level: 'info' | 'warn' | 'error';
  scope: string;
  message: string;
}

export interface PersistedServerState {
  version: number;
  rooms: Record<string, PersistedRoomSnapshot>;
  completedMatches: Record<string, CompletedMatchRecord>;
  soloSessions: Record<string, SoloSessionRecord>;
  consumedAttestations: Record<string, number>;
  consumedMissionClaims: Record<string, number>;
  consumedShopClaims: Record<string, number>;
  economyLedger: Record<string, ShopTransactionRecord[]>;
  userMissionStats: Record<string, UserMissionProgressRecord>;
  adminRoles: Record<string, AdminRoleInfo>;
  securityEvents: SecurityAuditEvent[];
  serverLogs: ServerLogEntry[];
  updatedAt: number;
}

export type RedisConnectionStatus =
  | 'disabled'
  | 'connected'
  | 'reconnecting'
  | 'fallback_single_instance'
  | 'misconfigured';

export interface RedisStartupVerification {
  pingOk: boolean;
  setGetDelOk: boolean;
  pubSubOk: boolean;
  adapterAttached: boolean;
  latencyMs: number | null;
  verifiedAt: string | null;
  error: string | null;
}

export type RedisSyncMode =
  | 'upstash_remote'
  | 'redis_remote'
  | 'single_instance_fallback'
  | 'single_instance_local';

export interface RedisDiagnostics {
  configured: boolean;
  provider: RedisProvider;
  selection: RedisProviderSelection;
  syncMode: RedisSyncMode;
  instanceId: string;
  activeInstances: number;
  tls: boolean;
  protocol: 'rediss:' | 'redis:' | null;
  status: RedisConnectionStatus;
  healthy: boolean;
  fallbackActive: boolean;
  adapterKey: string;
  stateKey: string;
  redactedUrl: string | null;
  latencyMs: number | null;
  reconnectCount: number;
  consecutiveFailures: number;
  lastCheckedAt: string | null;
  lastError: string | null;
  verification: RedisStartupVerification;
}

export interface RemoteRoomSyncEvent {
  originInstanceId: string;
  type: 'upsert' | 'delete';
  code: string;
  snapshot?: PersistedRoomSnapshot;
  sentAt: number;
}

const DEFAULT_STATE: PersistedServerState = {
  version: 6,
  rooms: {},
  completedMatches: {},
  soloSessions: {},
  consumedAttestations: {},
  consumedMissionClaims: {},
  consumedShopClaims: {},
  economyLedger: {},
  userMissionStats: {},
  adminRoles: {},
  securityEvents: [],
  serverLogs: [],
  updatedAt: Date.now(),
};

export interface StateStoreOptions {
  stateFilePath?: string;
  redisUrl?: string;
  redisProvider?: RedisProviderSelection;
  initialConfigError?: string | null;
  initialConfigStatus?: 'disabled' | 'fallback_single_instance' | 'misconfigured';
  ephemeral?: boolean;
  multiInstance?: boolean;
}

interface ManagedRedisClient {
  isOpen?: boolean;
  isReady?: boolean;
  connect: () => Promise<unknown>;
  quit: () => Promise<unknown>;
  destroy?: () => void;
  close?: () => Promise<unknown>;
  ping: () => Promise<string>;
  get: (k: string) => Promise<string | null>;
  set: (k: string, v: string, opts?: { EX?: number }) => Promise<unknown>;
  del: (k: string) => Promise<unknown>;
  hSet?: (k: string, field: string, value: string) => Promise<unknown>;
  hGetAll?: (k: string) => Promise<Record<string, string>>;
  hDel?: (k: string, field: string | string[]) => Promise<unknown>;
  publish: (channel: string, message: string) => Promise<unknown>;
  subscribe: (
    channels: string | string[],
    listener: (message: string, channel: string) => void,
  ) => Promise<unknown>;
  duplicate: () => ManagedRedisClient;
  on: (event: string, listener: (...args: unknown[]) => void) => unknown;
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} excedeu o limite de ${ms} ms.`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export class ServerStateStore {
  private readonly instanceId = crypto.randomUUID();
  private state: PersistedServerState;
  private filePath: string;
  private ephemeral: boolean;
  private multiInstance: boolean;
  private redisConfig: ResolvedRedisConfig;
  private redisConfigError: string | null = null;
  private redisClient: ManagedRedisClient | null = null;
  private pubClient: ManagedRedisClient | null = null;
  private subClient: ManagedRedisClient | null = null;
  private syncSubClient: ManagedRedisClient | null = null;
  private redisStatus: RedisConnectionStatus = 'disabled';
  private redisHealthy = false;
  private fallbackActive = false;
  private redisReconnectCount = 0;
  private consecutiveFailures = 0;
  private lastLatencyMs: number | null = null;
  private lastCheckedAt: string | null = null;
  private lastRedisError: string | null = null;
  private activeInstances = 1;
  private healthTimer: ReturnType<typeof setInterval> | null = null;
  private remoteRoomSyncListeners = new Set<(event: RemoteRoomSyncEvent) => void>();
  private pendingProbeResolvers = new Map<string, () => void>();
  private verification: RedisStartupVerification = {
    pingOk: false,
    setGetDelOk: false,
    pubSubOk: false,
    adapterAttached: false,
    latencyMs: null,
    verifiedAt: null,
    error: null,
  };
  private roomPublishQueue = new Map<string, Promise<void>>();
  private lastPublishedRoomHash = new Map<string, string>();
  private memoryCache = new Map<string, { value: string; expiresAt: number }>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private disposed = false;

  constructor(options?: StateStoreOptions) {
    this.ephemeral = Boolean(options?.ephemeral);
    this.multiInstance =
      options?.multiInstance ??
      (process.env.MULTI_INSTANCE === 'true' || Number(process.env.WEB_CONCURRENCY || 1) > 1);

    const buildFallbackConfig = (selection: RedisProviderSelection): ResolvedRedisConfig => ({
      enabled: false,
      provider: 'none',
      selection,
      url: null,
      redactedUrl: null,
      protocol: null,
      tls: false,
      tlsRejectUnauthorized: true,
      host: null,
      port: null,
      stateKey: 'ulevo:local:server_state:v3',
      roomKeyPrefix: 'ulevo:local:room:',
      roomSyncChannel: 'ulevo:local:room_sync',
      adapterKey: 'ulevo-local-sio',
      connectTimeoutMs: REDIS_DEFAULT_CONNECT_TIMEOUT_MS,
      commandTimeoutMs: REDIS_DEFAULT_COMMAND_TIMEOUT_MS,
      healthCheckIntervalMs: REDIS_DEFAULT_HEALTH_CHECK_INTERVAL_MS,
      keepAliveMs: REDIS_DEFAULT_KEEPALIVE_MS,
      maxReconnectDelayMs: REDIS_DEFAULT_MAX_RECONNECT_DELAY_MS,
    });

    if (options?.initialConfigError && !(options.redisUrl || '').trim()) {
      const sanitized = sanitizeRedisErrorMessage(
        options.initialConfigError,
        options.redisUrl,
        process.env.UPSTASH_REDIS_URL,
        process.env.UPSTASH_REDIS_PASSWORD,
        process.env.UPSTASH_PASSWORD,
        process.env.REDIS_URL,
        process.env.AIVEN_REDIS_URL,
      );
      if (this.multiInstance) {
        throw new Error(sanitized);
      }
      this.redisConfigError = sanitized;
      this.lastRedisError = sanitized;
      this.redisStatus = options.initialConfigStatus || 'fallback_single_instance';
      this.fallbackActive = true;
      this.redisConfig = buildFallbackConfig(options.redisProvider || 'upstash');
    } else {
      try {
        this.redisConfig = resolveRedisConfig({
          redisUrl: options?.redisUrl,
          redisProvider: options?.redisProvider,
        });
        this.redisStatus = this.redisConfig.enabled ? 'reconnecting' : 'disabled';
      } catch (err) {
        const sanitized = sanitizeRedisErrorMessage(
          err,
          options?.redisUrl,
          process.env.UPSTASH_REDIS_URL,
          process.env.UPSTASH_REDIS_PASSWORD,
          process.env.UPSTASH_PASSWORD,
          process.env.REDIS_URL,
          process.env.AIVEN_REDIS_URL,
        );
        if (this.multiInstance) {
          throw new Error(sanitized);
        }
        this.redisConfigError = sanitized;
        this.lastRedisError = sanitized;
        this.redisStatus = 'misconfigured';
        this.fallbackActive = true;
        this.redisConfig = buildFallbackConfig(options?.redisProvider || 'auto');
      }
    }

    this.filePath =
      options?.stateFilePath ||
      path.resolve(process.cwd(), '.runtime-state', 'server-state.json');
    this.state = structuredClone(DEFAULT_STATE);
    if (!this.ephemeral) {
      this.loadFromDiskSync();
    }
    if (this.redisConfigError) {
      this.appendServerLog('warn', 'redis', `Fallback de instância única activo: ${this.redisConfigError}`);
    }
  }

  public getInstanceId(): string {
    return this.instanceId;
  }

  public isRedisConfigured(): boolean {
    return this.redisConfig.enabled;
  }

  public getRedisConfigSummary(): ResolvedRedisConfig {
    return { ...this.redisConfig, url: this.redisConfig.redactedUrl };
  }

  public getBackendMode(): 'redis' | 'file' | 'memory' {
    if (this.redisClient && this.redisHealthy && !this.fallbackActive) return 'redis';
    if (this.ephemeral) return 'memory';
    return 'file';
  }

  private getInstancesHashKey(): string {
    return `ulevo:${this.redisConfig.provider}:instances`;
  }

  private getSyncMode(): RedisSyncMode {
    if (this.redisClient && this.redisHealthy && !this.fallbackActive) {
      return this.redisConfig.provider === 'upstash' ? 'upstash_remote' : 'redis_remote';
    }
    if (this.fallbackActive || this.redisConfig.enabled || this.redisConfigError !== null) {
      return 'single_instance_fallback';
    }
    return 'single_instance_local';
  }

  private async refreshInstanceHeartbeat(): Promise<void> {
    if (!this.redisClient || !this.redisHealthy || this.disposed) {
      this.activeInstances = 1;
      return;
    }
    if (
      typeof this.redisClient.hSet !== 'function' ||
      typeof this.redisClient.hGetAll !== 'function'
    ) {
      this.activeInstances = 1;
      return;
    }
    const now = Date.now();
    const staleThresholdMs = 90_000;
    const hashKey = this.getInstancesHashKey();
    try {
      await withTimeout(
        this.redisClient.hSet(hashKey, this.instanceId, String(now)),
        this.redisConfig.commandTimeoutMs,
        'Redis HSET heartbeat',
      );
      const entries = await withTimeout(
        this.redisClient.hGetAll(hashKey),
        this.redisConfig.commandTimeoutMs,
        'Redis HGETALL instances',
      );
      let alive = 0;
      const staleIds: string[] = [];
      for (const [id, rawTs] of Object.entries(entries || {})) {
        const ts = Number(rawTs);
        if (Number.isFinite(ts) && now - ts <= staleThresholdMs) {
          alive += 1;
        } else {
          staleIds.push(id);
        }
      }
      if (staleIds.length > 0 && typeof this.redisClient.hDel === 'function') {
        await withTimeout(
          this.redisClient.hDel(hashKey, staleIds),
          this.redisConfig.commandTimeoutMs,
          'Redis HDEL stale instances',
        ).catch(() => {});
      }
      this.activeInstances = Math.max(1, alive);
    } catch {
      // Keep last known count on transient heartbeat errors
    }
  }

  public getRedisDiagnostics(): RedisDiagnostics {
    return {
      configured: this.redisConfig.enabled || this.redisConfigError !== null,
      provider: this.redisConfig.provider,
      selection: this.redisConfig.selection,
      syncMode: this.getSyncMode(),
      instanceId: this.instanceId.slice(0, 8),
      activeInstances: this.activeInstances,
      tls: this.redisConfig.tls,
      protocol: this.redisConfig.protocol,
      status: this.redisStatus,
      healthy: this.redisHealthy,
      fallbackActive: this.fallbackActive,
      adapterKey: this.redisConfig.adapterKey,
      stateKey: this.redisConfig.stateKey,
      redactedUrl: this.redisConfig.redactedUrl,
      latencyMs: this.lastLatencyMs,
      reconnectCount: this.redisReconnectCount,
      consecutiveFailures: this.consecutiveFailures,
      lastCheckedAt: this.lastCheckedAt,
      lastError: this.lastRedisError,
      verification: { ...this.verification },
    };
  }

  public setSocketIoAdapterAttached(attached: boolean): void {
    this.verification.adapterAttached = attached;
  }

  public onRemoteRoomSync(listener: (event: RemoteRoomSyncEvent) => void): () => void {
    this.remoteRoomSyncListeners.add(listener);
    return () => {
      this.remoteRoomSyncListeners.delete(listener);
    };
  }

  private async closeClientSafely(client: ManagedRedisClient | null): Promise<void> {
    if (!client) return;
    try {
      if (client.isOpen) {
        await withTimeout(client.quit(), 1500, 'Redis quit').catch(() => {
          if (typeof client.destroy === 'function') client.destroy();
        });
      } else if (typeof client.destroy === 'function') {
        client.destroy();
      }
    } catch {
      try {
        if (typeof client.destroy === 'function') client.destroy();
      } catch {
        // Ignore teardown noise
      }
    }
  }

  public async connectRedisIfConfigured(): Promise<{
    enabled: boolean;
    fallbackActive: boolean;
    adapterKey: string;
    pubClient?: unknown;
    subClient?: unknown;
    error?: string;
  }> {
    if (!this.redisConfig.enabled || !this.redisConfig.url) {
      return {
        enabled: false,
        fallbackActive: this.fallbackActive,
        adapterKey: this.redisConfig.adapterKey,
        error: this.redisConfigError || undefined,
      };
    }

    const rawUrl = this.redisConfig.url;
    let bootstrapAborted = false;
    let initialConnected = false;
    let client: ManagedRedisClient | null = null;
    let pubClient: ManagedRedisClient | null = null;
    let subClient: ManagedRedisClient | null = null;
    let syncSubClient: ManagedRedisClient | null = null;

    try {
      const { createClient } = await import('redis');
      const socketBase = {
        connectTimeout: this.redisConfig.connectTimeoutMs,
        keepAlive: true,
        keepAliveInitialDelay: this.redisConfig.keepAliveMs,
        reconnectStrategy: (retries: number) => {
          if (this.disposed || bootstrapAborted) return false;
          if (!initialConnected && retries >= 1) {
            return false;
          }
          if (!this.multiInstance && !this.redisHealthy && retries >= 8) {
            this.fallbackActive = true;
            this.redisStatus = 'fallback_single_instance';
          } else {
            this.redisStatus = 'reconnecting';
          }
          this.redisReconnectCount += 1;
          return Math.min(250 * 2 ** Math.min(retries, 4), this.redisConfig.maxReconnectDelayMs);
        },
      };

      const tlsServerName =
        this.redisConfig.host && net.isIP(this.redisConfig.host) === 0
          ? this.redisConfig.host
          : undefined;

      const socketConfig = this.redisConfig.tls
        ? {
            ...socketBase,
            tls: true as const,
            ...(tlsServerName ? { servername: tlsServerName } : {}),
            rejectUnauthorized: this.redisConfig.tlsRejectUnauthorized,
          }
        : {
            ...socketBase,
            tls: false as const,
          };

      client = createClient({
        url: rawUrl,
        socket: socketConfig,
      }) as unknown as ManagedRedisClient;

      pubClient = client.duplicate();
      subClient = client.duplicate();
      syncSubClient = client.duplicate();

      const attachLifecycle = (c: ManagedRedisClient, role: string) => {
        c.on('error', (err) => {
          const safeMsg = sanitizeRedisErrorMessage(err, rawUrl);
          this.lastRedisError = safeMsg;
          this.consecutiveFailures += 1;
          if (role === 'command' || role === 'pub' || role === 'sub') {
            this.redisHealthy = false;
            if (!this.disposed && !bootstrapAborted) {
              this.redisStatus = this.fallbackActive ? 'fallback_single_instance' : 'reconnecting';
              this.appendServerLog('warn', 'redis', `[${role}] erro Redis (${this.redisConfig.provider}): ${safeMsg}`);
            }
          }
        });
        c.on('reconnecting', () => {
          if (!this.disposed && !bootstrapAborted && role === 'command') {
            this.redisHealthy = false;
            this.redisStatus = 'reconnecting';
          }
        });
        c.on('ready', () => {
          if (role === 'command') {
            this.redisHealthy = true;
            this.fallbackActive = false;
            this.redisStatus = 'connected';
            this.consecutiveFailures = 0;
            this.lastRedisError = null;
          }
        });
        c.on('end', () => {
          if (role === 'command' && !this.disposed) {
            this.redisHealthy = false;
            this.redisStatus = this.fallbackActive ? 'fallback_single_instance' : 'disabled';
          }
        });
      };

      attachLifecycle(client, 'command');
      attachLifecycle(pubClient, 'pub');
      attachLifecycle(subClient, 'sub');
      attachLifecycle(syncSubClient, 'sync_sub');

      await withTimeout(
        Promise.all([
          client.connect(),
          pubClient.connect(),
          subClient.connect(),
          syncSubClient.connect(),
        ]),
        this.redisConfig.connectTimeoutMs + 1000,
        `Ligação Redis (${this.redisConfig.provider})`,
      );
      initialConnected = true;

      this.redisClient = client;
      this.pubClient = pubClient;
      this.subClient = subClient;
      this.syncSubClient = syncSubClient;

      await syncSubClient.subscribe(this.redisConfig.roomSyncChannel, (message) => {
        try {
          const parsed = JSON.parse(message) as
            | RemoteRoomSyncEvent
            | { originInstanceId: string; type: 'probe'; nonce: string; sentAt: number };
          if (!parsed) return;
          if (parsed.type === 'probe' && typeof parsed.nonce === 'string') {
            const resolver = this.pendingProbeResolvers.get(parsed.nonce);
            if (resolver) {
              this.pendingProbeResolvers.delete(parsed.nonce);
              resolver();
            }
            return;
          }
          const event = parsed as RemoteRoomSyncEvent;
          if (event.originInstanceId === this.instanceId) return;
          if (event.type === 'upsert' && event.snapshot) {
            this.state.rooms[event.code] = event.snapshot;
          } else if (event.type === 'delete') {
            delete this.state.rooms[event.code];
          }
          for (const listener of this.remoteRoomSyncListeners) {
            try {
              listener(event);
            } catch {
              // Isolate listener errors
            }
          }
        } catch {
          // Ignore malformed sync packets
        }
      });

      const health = await this.checkRedisHealth();
      if (!health.healthy) {
        throw new Error(health.lastError || 'Redis PING falhou após ligação.');
      }

      const raw = await withTimeout(
        client.get(this.redisConfig.stateKey),
        this.redisConfig.commandTimeoutMs,
        'Redis GET estado inicial',
      );
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as Partial<PersistedServerState>;
          this.mergeLoadedState(parsed);
        } catch {
          // Ignore corrupt remote JSON and keep initialized structure
        }
      } else {
        await withTimeout(
          client.set(this.redisConfig.stateKey, JSON.stringify(this.state)),
          this.redisConfig.commandTimeoutMs,
          'Redis SET estado inicial',
        );
      }

      await this.runRedisVerificationProbe().catch(() => {});

      this.healthTimer = setInterval(() => {
        void this.checkRedisHealth();
      }, this.redisConfig.healthCheckIntervalMs);
      if (typeof this.healthTimer.unref === 'function') {
        this.healthTimer.unref();
      }

      this.appendServerLog(
        'info',
        'redis',
        `Ligação Redis (${this.redisConfig.provider}, TLS=${this.redisConfig.tls}) activa em ${this.redisConfig.redactedUrl}`,
      );

      return {
        enabled: true,
        fallbackActive: false,
        adapterKey: this.redisConfig.adapterKey,
        pubClient,
        subClient,
      };
    } catch (err) {
      bootstrapAborted = true;
      const safeErr = sanitizeRedisErrorMessage(err, rawUrl);
      await Promise.all([
        this.closeClientSafely(syncSubClient),
        this.closeClientSafely(subClient),
        this.closeClientSafely(pubClient),
        this.closeClientSafely(client),
      ]);
      this.redisClient = null;
      this.pubClient = null;
      this.subClient = null;
      this.syncSubClient = null;
      this.redisHealthy = false;
      this.lastRedisError = safeErr;
      this.consecutiveFailures += 1;

      if (this.multiInstance) {
        throw new Error(`Redis obrigatório em modo multi-instância falhou (${this.redisConfig.provider}): ${safeErr}`);
      }

      // Safe single-instance fallback: gameplay continues seamlessly via local disk/memory!
      this.fallbackActive = true;
      this.redisStatus = 'fallback_single_instance';
      this.appendServerLog(
        'warn',
        'redis',
        `Redis indisponível (${this.redisConfig.provider}); fallback seguro de instância única activado: ${safeErr}`,
      );
      return {
        enabled: false,
        fallbackActive: true,
        adapterKey: this.redisConfig.adapterKey,
        error: safeErr,
      };
    }
  }

  public async checkRedisHealth(): Promise<RedisDiagnostics> {
    if (!this.redisConfig.enabled || !this.redisClient) {
      this.lastCheckedAt = new Date().toISOString();
      return this.getRedisDiagnostics();
    }

    const startNs = process.hrtime.bigint();
    try {
      const pong = await withTimeout(
        this.redisClient.ping(),
        this.redisConfig.commandTimeoutMs,
        'Redis PING',
      );
      const latencyMs = Math.round((Number(process.hrtime.bigint() - startNs) / 1_000_000) * 100) / 100;
      if (String(pong).toUpperCase() !== 'PONG') {
        throw new Error(`Resposta inesperada ao PING: ${String(pong)}`);
      }
      this.lastLatencyMs = latencyMs;
      this.lastCheckedAt = new Date().toISOString();
      this.redisHealthy = true;
      this.fallbackActive = false;
      this.redisStatus = 'connected';
      this.consecutiveFailures = 0;
      this.lastRedisError = null;
      await this.refreshInstanceHeartbeat();
    } catch (err) {
      this.lastCheckedAt = new Date().toISOString();
      this.redisHealthy = false;
      this.activeInstances = 1;
      this.consecutiveFailures += 1;
      this.lastRedisError = sanitizeRedisErrorMessage(err, this.redisConfig.url);
      this.redisStatus = this.fallbackActive ? 'fallback_single_instance' : 'reconnecting';
    }
    return this.getRedisDiagnostics();
  }

  public async runRedisVerificationProbe(): Promise<RedisStartupVerification> {
    const adapterAttached = this.verification.adapterAttached;
    const verifiedAt = new Date().toISOString();
    if (!this.redisConfig.enabled || !this.redisClient) {
      this.verification = {
        pingOk: false,
        setGetDelOk: false,
        pubSubOk: false,
        adapterAttached,
        latencyMs: null,
        verifiedAt,
        error: this.lastRedisError || 'Redis não ligado.',
      };
      return { ...this.verification };
    }

    let pingOk = false;
    let setGetDelOk = false;
    let pubSubOk = false;
    let latencyMs: number | null = null;
    const errors: string[] = [];
    const probeKey = `ulevo:${this.redisConfig.provider}:probe:${this.instanceId}`;
    const nonce = crypto.randomBytes(12).toString('hex');

    try {
      const startNs = process.hrtime.bigint();
      const pong = await withTimeout(
        this.redisClient.ping(),
        this.redisConfig.commandTimeoutMs,
        'Redis probe PING',
      );
      latencyMs = Math.round((Number(process.hrtime.bigint() - startNs) / 1_000_000) * 100) / 100;
      pingOk = String(pong).toUpperCase() === 'PONG';
      if (!pingOk) errors.push(`PING inesperado: ${String(pong)}`);
    } catch (err) {
      errors.push(sanitizeRedisErrorMessage(err, this.redisConfig.url));
    }

    try {
      await withTimeout(
        this.redisClient.set(probeKey, nonce, { EX: 15 }),
        this.redisConfig.commandTimeoutMs,
        'Redis probe SET',
      );
      const readBack = await withTimeout(
        this.redisClient.get(probeKey),
        this.redisConfig.commandTimeoutMs,
        'Redis probe GET',
      );
      await withTimeout(
        this.redisClient.del(probeKey),
        this.redisConfig.commandTimeoutMs,
        'Redis probe DEL',
      ).catch(() => {});
      setGetDelOk = readBack === nonce;
      if (!setGetDelOk) errors.push('SET/GET retornou valor divergente.');
    } catch (err) {
      errors.push(sanitizeRedisErrorMessage(err, this.redisConfig.url));
    }

    if (this.pubClient && this.syncSubClient) {
      try {
        const pubSubTimeoutMs = Math.min(this.redisConfig.commandTimeoutMs, 3500);
        const received = new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => {
            this.pendingProbeResolvers.delete(nonce);
            resolve(false);
          }, pubSubTimeoutMs);
          this.pendingProbeResolvers.set(nonce, () => {
            clearTimeout(timer);
            resolve(true);
          });
        });
        await withTimeout(
          this.pubClient.publish(
            this.redisConfig.roomSyncChannel,
            JSON.stringify({
              originInstanceId: this.instanceId,
              type: 'probe',
              nonce,
              sentAt: Date.now(),
            }),
          ),
          pubSubTimeoutMs,
          'Redis probe PUBLISH',
        );
        pubSubOk = await received;
        if (!pubSubOk) errors.push('Pub/Sub probe expirou sem receber confirmação.');
      } catch (err) {
        this.pendingProbeResolvers.delete(nonce);
        errors.push(sanitizeRedisErrorMessage(err, this.redisConfig.url));
      }
    } else {
      errors.push('Clientes Pub/Sub não inicializados.');
    }

    this.verification = {
      pingOk,
      setGetDelOk,
      pubSubOk,
      adapterAttached: this.verification.adapterAttached,
      latencyMs,
      verifiedAt,
      error: errors.length > 0 ? errors.join(' | ').slice(0, 260) : null,
    };
    return { ...this.verification };
  }

  public async fetchRoomSnapshotFromRedis(code: string): Promise<PersistedRoomSnapshot | null> {
    const normalized = code.trim().toUpperCase();
    if (!normalized || !this.redisClient || !this.redisHealthy) {
      return this.state.rooms[normalized] || null;
    }
    try {
      const raw = await withTimeout(
        this.redisClient.get(`${this.redisConfig.roomKeyPrefix}${normalized}`),
        this.redisConfig.commandTimeoutMs,
        `Redis GET sala ${normalized}`,
      );
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PersistedRoomSnapshot;
      if (!parsed?.state?.code) return null;
      this.state.rooms[normalized] = parsed;
      return parsed;
    } catch {
      return this.state.rooms[normalized] || null;
    }
  }

  public async getCachedJson<T>(key: string): Promise<T | null> {
    const cacheKey = `ulevo:cache:${key}`;
    if (this.redisClient && this.redisHealthy && !this.fallbackActive) {
      try {
        const raw = await withTimeout(
          this.redisClient.get(cacheKey),
          this.redisConfig.commandTimeoutMs,
          `Redis CACHE GET ${key}`,
        );
        if (raw) {
          return JSON.parse(raw) as T;
        }
        return null;
      } catch {
        // Fall through to bounded in-memory cache
      }
    }
    const local = this.memoryCache.get(cacheKey);
    if (!local) return null;
    if (local.expiresAt <= Date.now()) {
      this.memoryCache.delete(cacheKey);
      return null;
    }
    try {
      return JSON.parse(local.value) as T;
    } catch {
      this.memoryCache.delete(cacheKey);
      return null;
    }
  }

  public async setCachedJson(key: string, value: unknown, ttlSeconds = 30): Promise<void> {
    const safeTtl = Math.max(1, Math.min(3600, Math.floor(ttlSeconds)));
    const cacheKey = `ulevo:cache:${key}`;
    const serialized = JSON.stringify(value);
    this.memoryCache.set(cacheKey, {
      value: serialized,
      expiresAt: Date.now() + safeTtl * 1000,
    });
    if (this.memoryCache.size > 200) {
      const oldestKey = this.memoryCache.keys().next().value;
      if (oldestKey) this.memoryCache.delete(oldestKey);
    }
    if (this.redisClient && this.redisHealthy && !this.fallbackActive) {
      await withTimeout(
        this.redisClient.set(cacheKey, serialized, { EX: safeTtl }),
        this.redisConfig.commandTimeoutMs,
        `Redis CACHE SET ${key}`,
      ).catch(() => {});
    }
  }

  private enqueueRoomPublish(
    type: 'upsert' | 'delete',
    code: string,
    snapshot?: PersistedRoomSnapshot,
  ): void {
    const prev = this.roomPublishQueue.get(code) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(() => this.publishRoomSnapshot(type, code, snapshot))
      .finally(() => {
        if (this.roomPublishQueue.get(code) === next) {
          this.roomPublishQueue.delete(code);
        }
      });
    this.roomPublishQueue.set(code, next);
  }

  private async publishRoomSnapshot(
    type: 'upsert' | 'delete',
    code: string,
    snapshot?: PersistedRoomSnapshot,
  ): Promise<void> {
    if (!this.redisClient || !this.pubClient || !this.redisHealthy) return;
    const roomKey = `${this.redisConfig.roomKeyPrefix}${code}`;
    try {
      if (type === 'upsert' && snapshot) {
        const serialized = JSON.stringify(snapshot);
        const digest = crypto.createHash('sha1').update(serialized).digest('hex');
        if (this.lastPublishedRoomHash.get(code) === digest) {
          return;
        }
        await withTimeout(
          this.redisClient.set(roomKey, serialized, { EX: 2700 }),
          this.redisConfig.commandTimeoutMs,
          `Redis SET sala ${code}`,
        );
        this.lastPublishedRoomHash.set(code, digest);
      } else if (type === 'delete') {
        this.lastPublishedRoomHash.delete(code);
        await withTimeout(
          this.redisClient.del(roomKey),
          this.redisConfig.commandTimeoutMs,
          `Redis DEL sala ${code}`,
        );
      }
      const event: RemoteRoomSyncEvent = {
        originInstanceId: this.instanceId,
        type,
        code,
        snapshot,
        sentAt: Date.now(),
      };
      await withTimeout(
        this.pubClient.publish(this.redisConfig.roomSyncChannel, JSON.stringify(event)),
        this.redisConfig.commandTimeoutMs,
        `Redis PUBLISH sync sala ${code}`,
      );
    } catch (err) {
      this.lastRedisError = sanitizeRedisErrorMessage(err, this.redisConfig.url);
    }
  }

  private mergeLoadedState(parsed: Partial<PersistedServerState>): void {
    this.state = {
      version: 6,
      rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
      completedMatches:
        parsed.completedMatches && typeof parsed.completedMatches === 'object'
          ? parsed.completedMatches
          : {},
      soloSessions:
        parsed.soloSessions && typeof parsed.soloSessions === 'object'
          ? parsed.soloSessions
          : {},
      consumedAttestations:
        parsed.consumedAttestations && typeof parsed.consumedAttestations === 'object'
          ? parsed.consumedAttestations
          : {},
      consumedMissionClaims:
        parsed.consumedMissionClaims && typeof parsed.consumedMissionClaims === 'object'
          ? parsed.consumedMissionClaims
          : {},
      consumedShopClaims:
        parsed.consumedShopClaims && typeof parsed.consumedShopClaims === 'object'
          ? parsed.consumedShopClaims
          : {},
      economyLedger:
        parsed.economyLedger && typeof parsed.economyLedger === 'object'
          ? parsed.economyLedger
          : {},
      userMissionStats:
        parsed.userMissionStats && typeof parsed.userMissionStats === 'object'
          ? parsed.userMissionStats
          : {},
      adminRoles:
        parsed.adminRoles && typeof parsed.adminRoles === 'object' ? parsed.adminRoles : {},
      securityEvents: Array.isArray(parsed.securityEvents) ? parsed.securityEvents : [],
      serverLogs: Array.isArray(parsed.serverLogs) ? parsed.serverLogs : [],
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
    this.pruneExpired();
  }

  private loadFromDiskSync(): void {
    try {
      if (!fs.existsSync(this.filePath)) return;
      const raw = fs.readFileSync(this.filePath, 'utf-8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw) as Partial<PersistedServerState>;
      this.mergeLoadedState(parsed);
    } catch {
      // Fall back to empty state if file is unreadable
    }
  }

  private pruneExpired(): void {
    const now = Date.now();
    const matchTtlMs = 24 * 60 * 60_000;
    const attestationTtlMs = 7 * 24 * 60 * 60_000;
    const missionClaimTtlMs = 14 * 24 * 60 * 60_000;
    const shopClaimTtlMs = 30 * 24 * 60 * 60_000;
    const soloTtlMs = 6 * 60 * 60_000;

    for (const [id, m] of Object.entries(this.state.completedMatches)) {
      if (now - m.endedAt > matchTtlMs) {
        delete this.state.completedMatches[id];
      }
    }
    for (const [k, ts] of Object.entries(this.state.consumedAttestations)) {
      if (now - ts > attestationTtlMs) {
        delete this.state.consumedAttestations[k];
      }
    }
    for (const [k, ts] of Object.entries(this.state.consumedMissionClaims)) {
      if (now - ts > missionClaimTtlMs) {
        delete this.state.consumedMissionClaims[k];
      }
    }
    for (const [k, ts] of Object.entries(this.state.consumedShopClaims)) {
      if (now - ts > shopClaimTtlMs) {
        delete this.state.consumedShopClaims[k];
      }
    }
    for (const [id, s] of Object.entries(this.state.soloSessions)) {
      if (now - s.lastTurnAt > soloTtlMs) {
        delete this.state.soloSessions[id];
      }
    }
  }

  public scheduleSave(immediate = false): void {
    if (this.disposed) return;
    this.state.updatedAt = Date.now();
    if (this.ephemeral) {
      if (this.redisClient && this.redisHealthy) {
        void this.redisClient
          .set(this.redisConfig.stateKey, JSON.stringify(this.state))
          .catch(() => {});
      }
      return;
    }
    if (immediate) {
      if (this.saveTimer) {
        clearTimeout(this.saveTimer);
        this.saveTimer = null;
      }
      this.flushSync();
      return;
    }
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flushSync();
    }, 150);
    if (typeof this.saveTimer.unref === 'function') {
      this.saveTimer.unref();
    }
  }

  public flushSync(): void {
    if (this.ephemeral) return;
    this.pruneExpired();
    const serialized = JSON.stringify(this.state);
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
      fs.writeFileSync(tmp, serialized, 'utf-8');
      fs.renameSync(tmp, this.filePath);
    } catch {
      // Avoid crashing gameplay if disk write temporarily fails
    }
    if (this.redisClient && this.redisHealthy) {
      void this.redisClient
        .set(this.redisConfig.stateKey, serialized)
        .catch((err) => {
          this.lastRedisError = sanitizeRedisErrorMessage(err, this.redisConfig.url);
        });
    }
  }

  public async dispose(): Promise<void> {
    this.disposed = true;
    if (this.healthTimer) {
      clearInterval(this.healthTimer);
      this.healthTimer = null;
    }
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.flushSync();
    if (this.redisClient && typeof this.redisClient.hDel === 'function') {
      await withTimeout(
        this.redisClient.hDel(this.getInstancesHashKey(), this.instanceId),
        1000,
        'Redis HDEL instance shutdown',
      ).catch(() => {});
    }
    await Promise.all([
      this.closeClientSafely(this.syncSubClient),
      this.closeClientSafely(this.subClient),
      this.closeClientSafely(this.pubClient),
      this.closeClientSafely(this.redisClient),
    ]);
    this.syncSubClient = null;
    this.subClient = null;
    this.pubClient = null;
    this.redisClient = null;
    this.redisHealthy = false;
    this.activeInstances = 1;
    this.verification.adapterAttached = false;
    this.pendingProbeResolvers.clear();
    this.remoteRoomSyncListeners.clear();
    this.lastPublishedRoomHash.clear();
    this.memoryCache.clear();
  }

  // Rooms
  public getAllRoomSnapshots(): PersistedRoomSnapshot[] {
    return Object.values(this.state.rooms);
  }

  public saveRoomSnapshot(snapshot: PersistedRoomSnapshot): void {
    this.state.rooms[snapshot.state.code] = snapshot;
    this.scheduleSave(false);
    this.enqueueRoomPublish('upsert', snapshot.state.code, snapshot);
  }

  public deleteRoomSnapshot(code: string): void {
    if (this.state.rooms[code]) {
      delete this.state.rooms[code];
      this.scheduleSave(false);
    }
    this.enqueueRoomPublish('delete', code);
  }

  // Authoritative Mission Progress per UID
  public getUserMissionProgress(uid: string, nowDate = new Date()): UserMissionProgressRecord {
    const today = nowDate.toISOString().slice(0, 10);
    const week = getIsoWeekKey(nowDate);
    const existing = this.state.userMissionStats[uid];
    if (!existing) {
      return {
        uid,
        dailyDate: today,
        dailyGames: 0,
        dailyChallengeDone: false,
        dailyBestScore: 0,
        weekKey: week,
        weeklyGames: 0,
        weeklyWins: 0,
        weeklyBestScore: 0,
        weeklyMvps: 0,
        updatedAt: Date.now(),
      };
    }

    return {
      uid,
      dailyDate: today,
      dailyGames: existing.dailyDate === today ? existing.dailyGames : 0,
      dailyChallengeDone: existing.dailyDate === today ? existing.dailyChallengeDone : false,
      dailyBestScore: existing.dailyDate === today ? existing.dailyBestScore : 0,
      weekKey: week,
      weeklyGames: existing.weekKey === week ? existing.weeklyGames : 0,
      weeklyWins: existing.weekKey === week ? existing.weeklyWins : 0,
      weeklyBestScore: existing.weekKey === week ? existing.weeklyBestScore : 0,
      weeklyMvps: existing.weekKey === week ? existing.weeklyMvps : 0,
      updatedAt: existing.updatedAt,
    };
  }

  public recordMatchMissionProgress(
    uid: string,
    delta: { mode: GameMode; score: number; didWin: boolean; isMvp?: boolean },
  ): UserMissionProgressRecord {
    const current = this.getUserMissionProgress(uid);
    const score = Math.max(0, Math.round(delta.score || 0));
    const updated: UserMissionProgressRecord = {
      uid,
      dailyDate: current.dailyDate,
      dailyGames: current.dailyGames + 1,
      dailyChallengeDone:
        current.dailyChallengeDone || delta.mode === 'daily_challenge',
      dailyBestScore: Math.max(current.dailyBestScore, score),
      weekKey: current.weekKey,
      weeklyGames: current.weeklyGames + 1,
      weeklyWins: current.weeklyWins + (delta.didWin ? 1 : 0),
      weeklyBestScore: Math.max(current.weeklyBestScore, score),
      weeklyMvps: current.weeklyMvps + (delta.isMvp ? 1 : 0),
      updatedAt: Date.now(),
    };
    this.state.userMissionStats[uid] = updated;
    return updated;
  }

  // Completed Matches (Authoritative Anti-Cheat Truth)
  public saveCompletedMatch(record: CompletedMatchRecord): void {
    const alreadySaved = Boolean(this.state.completedMatches[record.matchId]);
    this.state.completedMatches[record.matchId] = record;

    if (!alreadySaved) {
      for (const participant of Object.values(record.participants)) {
        if (!participant.uid || participant.isSpectator) continue;
        this.recordMatchMissionProgress(participant.uid, {
          mode: record.mode,
          score: participant.score,
          didWin: participant.didWin,
          isMvp: participant.isMvp,
        });
      }
    }

    const keys = Object.keys(this.state.completedMatches);
    if (keys.length > 500) {
      const oldest = keys
        .map((k) => ({ k, t: this.state.completedMatches[k].endedAt }))
        .sort((a, b) => a.t - b.t)
        .slice(0, keys.length - 500);
      for (const item of oldest) delete this.state.completedMatches[item.k];
    }
    this.scheduleSave(true);
  }

  public getCompletedMatch(matchId: string): CompletedMatchRecord | null {
    return this.state.completedMatches[matchId] || null;
  }

  // Solo / Training Sessions
  public saveSoloSession(session: SoloSessionRecord): void {
    this.state.soloSessions[session.matchId] = session;
    this.scheduleSave(true);
  }

  public getSoloSession(matchId: string): SoloSessionRecord | null {
    return this.state.soloSessions[matchId] || null;
  }

  // Replay protection
  public hasConsumedAttestation(key: string): boolean {
    return Boolean(this.state.consumedAttestations[key]);
  }

  public markAttestationConsumed(key: string): void {
    this.state.consumedAttestations[key] = Date.now();
    this.scheduleSave(true);
  }

  public hasConsumedMissionClaim(key: string): boolean {
    return Boolean(this.state.consumedMissionClaims[key]);
  }

  public markMissionClaimConsumed(key: string): void {
    this.state.consumedMissionClaims[key] = Date.now();
    this.scheduleSave(true);
  }

  public hasConsumedShopClaim(key: string): boolean {
    return Boolean(this.state.consumedShopClaims[key]);
  }

  public markShopClaimConsumed(key: string): void {
    this.state.consumedShopClaims[key] = Date.now();
    this.scheduleSave(true);
  }

  public recordEconomyTransaction(uid: string, tx: ShopTransactionRecord): void {
    if (!uid) return;
    const list = Array.isArray(this.state.economyLedger[uid]) ? this.state.economyLedger[uid] : [];
    const deduped = [tx, ...list.filter((entry) => entry.id !== tx.id)].slice(0, 50);
    this.state.economyLedger[uid] = deduped;
    this.scheduleSave(false);
  }

  public getEconomyLedger(uid: string): ShopTransactionRecord[] {
    if (!uid) return [];
    const list = this.state.economyLedger[uid];
    return Array.isArray(list) ? [...list] : [];
  }

  // Secondary Admin Roles
  public getAdminRoles(): AdminRoleInfo[] {
    return Object.values(this.state.adminRoles);
  }

  public getAdminRoleByUid(uid: string): AdminRoleInfo | null {
    return this.state.adminRoles[uid] || null;
  }

  public getAdminRoleByEmail(email: string): AdminRoleInfo | null {
    const target = email.trim().toLowerCase();
    return (
      Object.values(this.state.adminRoles).find(
        (r) => r.email.trim().toLowerCase() === target && r.active,
      ) || null
    );
  }

  public setAdminRoleRecord(record: AdminRoleInfo): void {
    this.state.adminRoles[record.uid] = record;
    this.scheduleSave(true);
  }

  public deleteAdminRoleRecord(uid: string): boolean {
    if (!this.state.adminRoles[uid]) return false;
    delete this.state.adminRoles[uid];
    this.scheduleSave(true);
    return true;
  }

  // Security Audit Events & Structured Logs
  public getSecurityEvents(): SecurityAuditEvent[] {
    return [...this.state.securityEvents];
  }

  public appendSecurityEvent(actor: string, action: string, detail: string): void {
    this.state.securityEvents.unshift({
      id: `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      time: new Date().toISOString(),
      actor: actor.slice(0, 80),
      action: action.slice(0, 60),
      detail: detail.slice(0, 240),
    });
    if (this.state.securityEvents.length > 120) {
      this.state.securityEvents.length = 120;
    }
    this.scheduleSave(false);
  }

  public getServerLogs(): ServerLogEntry[] {
    return [...this.state.serverLogs];
  }

  public appendServerLog(
    level: ServerLogEntry['level'],
    scope: string,
    message: string,
  ): void {
    this.state.serverLogs.unshift({
      id: `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      time: new Date().toISOString(),
      level,
      scope: scope.slice(0, 48),
      message: message.slice(0, 260),
    });
    if (this.state.serverLogs.length > 120) {
      this.state.serverLogs.length = 120;
    }
    this.scheduleSave(false);
  }
}

export function assertMultiInstanceSafety(env: NodeJS.ProcessEnv = process.env): {
  multiInstance: boolean;
  redisConfigured: boolean;
  provider: RedisProvider;
  safe: boolean;
} {
  const multiInstance =
    env.MULTI_INSTANCE === 'true' || Number(env.WEB_CONCURRENCY || 1) > 1;
  try {
    const resolved = resolveRedisConfig(undefined, env);
    const redisConfigured = resolved.enabled;
    const safe = !multiInstance || redisConfigured;
    if (!safe) {
      throw new Error(
        'Configuração insegura: MULTI_INSTANCE activo sem UPSTASH_REDIS_URL nem REDIS_URL. Configura UPSTASH_REDIS_URL (ou REDIS_URL) para sincronizar salas Socket.IO entre instâncias.',
      );
    }
    return { multiInstance, redisConfigured, provider: resolved.provider, safe };
  } catch (err) {
    if (multiInstance) {
      throw err;
    }
    return { multiInstance: false, redisConfigured: false, provider: 'none', safe: true };
  }
}
