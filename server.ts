import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { Server as SocketIOServer } from 'socket.io';
import JSZip from 'jszip';
import {
  AdminAuthError,
  type AdminPermission,
  type TokenVerifierFn,
  assignSecondaryAdminRole,
  getAdminAlignmentReport,
  hasAdminPermission,
  resolveAdminRoleForCaller,
  revokeSecondaryAdminRole,
  verifyFirebaseTokenDefault,
} from './src/server/adminSecurity.ts';
import {
  AIConfigError,
  AIUpstreamError,
  aiAdaptiveTraining,
  aiAnalyzeBotMatch,
  aiCoachHint,
  aiExplainWord,
  aiGenerateBotRound,
  aiGenerateChallenge,
  aiMatchDebrief,
  aiModerateText,
  aiPlayerAssistant,
  aiSuggestCategories,
  aiValidateRound,
  getAiTelemetry,
  isAiConfigured,
} from './src/server/aiEngine.ts';
import {
  formatConfigReportSummary,
  resolveAllowedOrigins,
  resolveAppConfig,
  writeSanitizedConfigReport,
} from './src/server/appConfig.ts';
import {
  AntiCheatValidationError,
  attestShopPurchase,
  attestVerifiedMatch,
  claimVerifiedMission,
  finishSoloSession,
  getMissionProgressSummary,
  getRuntimeSessionSecret,
  getUserEconomyHistory,
  setRuntimeSessionSecret,
  startSoloSession,
  submitSoloTurn,
  validateProductionSecurityConfig,
  verifyEconomyReceipt,
} from './src/server/progressionSecurity.ts';
import {
  type RedisProviderSelection,
  sanitizeRedisErrorMessage,
} from './src/server/redisConfig.ts';
import { RoomManager } from './src/server/roomManager.ts';
import { ServerStateStore } from './src/server/stateStore.ts';
import { SHOP_CATALOG } from './src/shared/gameEngine.ts';
import type {
  AdminRoleInfo,
  BotDifficulty,
  BotMatchMemory,
  BotPersonalityId,
  CoachPersonality,
  DifficultyMode,
  GameMode,
  LanguageCode,
} from './src/shared/gameTypes.ts';

const serverErrors: Array<{ id: string; time: string; route: string; message: string }> = [];

function sanitizeServerErrorMessage(err: unknown): string {
  const redacted = sanitizeRedisErrorMessage(
    err,
    process.env.UPSTASH_REDIS_URL,
    process.env.UPSTASH_REDIS_PASSWORD,
    process.env.UPSTASH_PASSWORD,
    process.env.REDIS_URL,
    process.env.AIVEN_REDIS_URL,
    process.env.SESSION_SECRET,
    process.env.GEMINI_API_KEY,
  );
  return redacted.replace(/Bearer\s+[A-Za-z0-9._\-+/=]+/gi, 'Bearer [REDACTED]').slice(0, 300);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function clampNum(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function stripControlChars(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g, ' ').trim();
}

const DANGEROUS_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function hasDangerousKeys(value: unknown, depth = 0): boolean {
  if (depth > 8 || !value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some((item) => hasDangerousKeys(item, depth + 1));
  }
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  for (const key of Object.keys(value)) {
    if (DANGEROUS_OBJECT_KEYS.has(key)) return true;
    if (hasDangerousKeys((value as Record<string, unknown>)[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

function formatUptime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function recordServerError(route: string, err: unknown, store?: ServerStateStore) {
  const message = sanitizeServerErrorMessage(err);
  serverErrors.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    time: new Date().toISOString(),
    route,
    message,
  });
  if (serverErrors.length > 60) serverErrors.length = 60;
  store?.appendServerLog('error', route, message);
}

export function getAllowedOrigins(env: NodeJS.ProcessEnv = process.env): Set<string> {
  return resolveAllowedOrigins(env);
}

export function isOriginAllowed(origin: string | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  if (!origin) return true;
  const normalized = origin.trim();
  if (!normalized) return true;
  const allowlist = getAllowedOrigins(env);
  if (allowlist.has(normalized)) return true;

  if (env.NODE_ENV !== 'production') {
    try {
      const u = new URL(normalized);
      if (u.hostname === '127.0.0.1' || u.hostname === 'localhost') {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

function createRateLimiter(maxRequests: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  const strikes = new Map<string, { count: number; blockedUntil: number }>();
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [ip, list] of hits.entries()) {
      const active = list.filter((t) => now - t < windowMs);
      if (active.length === 0) hits.delete(ip);
      else hits.set(ip, active);
    }
    for (const [ip, rec] of strikes.entries()) {
      if (rec.blockedUntil <= now && now - rec.blockedUntil > windowMs * 2) {
        strikes.delete(ip);
      }
    }
  }, windowMs);
  if (typeof cleanup.unref === 'function') cleanup.unref();

  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const strike = strikes.get(ip);
    if (strike && strike.blockedUntil > now) {
      const retrySec = Math.max(1, Math.ceil((strike.blockedUntil - now) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: 'Demasiadas tentativas consecutivas. Aguarda antes de tentar novamente.',
      });
      return;
    }

    const recent = (hits.get(ip) || []).filter((t) => now - t < windowMs);
    if (recent.length >= maxRequests) {
      const nextCount = (strike?.count || 0) + 1;
      const cooldownMs =
        nextCount >= 3 ? Math.min(windowMs * Math.min(nextCount - 1, 5), 300_000) : windowMs;
      strikes.set(ip, { count: nextCount, blockedUntil: now + cooldownMs });
      res.setHeader('Retry-After', String(Math.ceil(cooldownMs / 1000)));
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: 'Muitos pedidos em pouco tempo. Aguarda alguns segundos e tenta novamente.',
      });
      return;
    }
    recent.push(now);
    hits.set(ip, recent);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - recent.length)));
    next();
  };
}

export const verifyFirebaseToken = verifyFirebaseTokenDefault;

function handleAiRouteError(route: string, error: unknown, res: Response, fallbackMsg: string) {
  recordServerError(route, error);
  if (error instanceof AIConfigError || error instanceof AIUpstreamError) {
    if (error.statusCode === 429 || error.statusCode === 503) {
      res.setHeader('Retry-After', '5');
    }
    res.status(error.statusCode).json({ error: error.message, code: error.code });
    return;
  }
  res.status(500).json({
    error: error instanceof Error ? error.message : fallbackMsg,
  });
}

function parseLang(raw: unknown): LanguageCode {
  return ['pt-AO', 'en', 'fr'].includes(String(raw)) ? (String(raw) as LanguageCode) : 'pt-AO';
}

function parsePersonality(raw: unknown): CoachPersonality {
  return ['encouraging', 'strict', 'angolan_mentor'].includes(String(raw))
    ? (String(raw) as CoachPersonality)
    : 'angolan_mentor';
}

export interface CreateAppServerOptions {
  skipStatic?: boolean;
  stateFilePath?: string;
  ephemeralState?: boolean;
  tokenVerifier?: TokenVerifierFn;
  redisUrl?: string;
  redisProvider?: RedisProviderSelection;
  multiInstance?: boolean;
}

export async function createAppServer(options?: CreateAppServerOptions) {
  const appConfig = resolveAppConfig(process.env, {
    redisUrl: options?.redisUrl,
    redisProvider: options?.redisProvider,
    multiInstance: options?.multiInstance,
    existingSessionSecret: getRuntimeSessionSecret(),
  });

  if (appConfig.isProduction) {
    validateProductionSecurityConfig(process.env);
  }
  if (appConfig.sessionSecret) {
    setRuntimeSessionSecret(appConfig.sessionSecret);
  }
  if (!appConfig.report.ready) {
    throw new Error(appConfig.report.errors.join(' | '));
  }

  const multiInstanceSafe = !appConfig.multiInstance || Boolean(appConfig.redis.url);
  const stateStore = new ServerStateStore({
    stateFilePath: options?.stateFilePath,
    ephemeral: options?.ephemeralState,
    redisUrl: appConfig.redis.explicitOverride
      ? options?.redisUrl
      : appConfig.redis.url,
    redisProvider: appConfig.redis.explicitOverride
      ? options?.redisProvider
      : appConfig.redis.providerSelection,
    initialConfigError: appConfig.redis.explicitOverride ? null : appConfig.redis.configError,
    initialConfigStatus: appConfig.redis.explicitOverride
      ? undefined
      : appConfig.redis.initialStatus,
    multiInstance: appConfig.multiInstance,
  });
  stateStore.appendServerLog('info', 'config', formatConfigReportSummary(appConfig.report));
  if (!options?.ephemeralState) {
    writeSanitizedConfigReport(appConfig, process.env);
  }
  const tokenVerifier = options?.tokenVerifier || verifyFirebaseTokenDefault;

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '512kb' }));
  app.use(
    (
      err: { type?: string; status?: number } | null,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction,
    ) => {
      if (!err) {
        next();
        return;
      }
      if (err.type === 'entity.too.large' || err.status === 413) {
        res.status(413).json({ error: 'Payload demasiado grande (limite máximo: 512KB).' });
        return;
      }
      if (err instanceof SyntaxError || err.type === 'entity.parse.failed' || err.status === 400) {
        res.status(400).json({ error: 'JSON inválido no corpo do pedido.' });
        return;
      }
      next(err);
    },
  );

  let isShuttingDown = false;
  const markShuttingDown = () => {
    isShuttingDown = true;
  };

  const httpLatencies: number[] = [];
  let totalHttpRequests = 0;
  let http4xxCount = 0;
  let http5xxCount = 0;

  // Baseline HTTP security headers + X-Request-Id tracing & latency ring buffer
  app.use((req, res, next) => {
    const rawReqId = String(req.headers['x-request-id'] || '').trim();
    const requestId = /^[a-zA-Z0-9_-]{6,48}$/.test(rawReqId) ? rawReqId : crypto.randomUUID();
    res.setHeader('X-Request-Id', requestId);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('X-Download-Options', 'noopen');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Origin-Agent-Cluster', '?1');
    res.setHeader('X-XSS-Protection', '0');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; base-uri 'self'; object-src 'none'; script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' wss: ws: https://*.googleapis.com https://*.firebaseio.com https://*.gstatic.com; frame-src 'self' https://*.firebaseapp.com https://accounts.google.com; media-src 'self' blob: data:;",
    );
    if (appConfig.isProduction || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    if (req.path.startsWith('/api/')) {
      const startNs = process.hrtime.bigint();
      res.on('finish', () => {
        totalHttpRequests += 1;
        if (res.statusCode >= 500) http5xxCount += 1;
        else if (res.statusCode >= 400) http4xxCount += 1;
        const durationMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        httpLatencies.push(Math.round(durationMs * 10) / 10);
        if (httpLatencies.length > 100) httpLatencies.shift();
      });
    }
    next();
  });

  // Strict Origin CORS enforcement on API endpoints
  app.use('/api/', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin && !isOriginAllowed(origin)) {
      stateStore.appendSecurityEvent(
        req.ip || 'unknown',
        'CORS_BLOCKED',
        `Blocked unauthorized Origin: ${origin.slice(0, 120)} on ${req.path}`,
      );
      res.status(403).json({ error: 'Origem não autorizada pela política CORS.' });
      return;
    }
    if (origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Request-Id, X-Requested-With',
      );
      res.setHeader(
        'Access-Control-Expose-Headers',
        'X-Request-Id, Retry-After, X-RateLimit-Limit, X-RateLimit-Remaining',
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    }
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    if (req.body && typeof req.body === 'object' && hasDangerousKeys(req.body)) {
      stateStore.appendSecurityEvent(
        req.ip || 'unknown',
        'INJECTION_PAYLOAD_BLOCKED',
        `Blocked dangerous object key on ${req.method} ${req.path}`,
      );
      res.status(400).json({ error: 'Pedido rejeitado: estrutura de dados inválida.' });
      return;
    }
    next();
  });

  const aiRateLimit = createRateLimiter(20, 60_000);
  const zipRateLimit = createRateLimiter(5, 60_000);
  const attestRateLimit = createRateLimiter(25, 60_000);
  const soloRateLimit = createRateLimiter(45, 60_000);
  const adminRateLimit = createRateLimiter(60, 60_000);
  const apiRateLimit = createRateLimiter(140, 60_000);
  app.use('/api/', apiRateLimit);

  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) {
          callback(null, true);
        } else {
          callback(new Error('CORS_ORIGIN_DENIED'));
        }
      },
      credentials: true,
    },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        stateStore.appendSecurityEvent(
          req.socket.remoteAddress || 'unknown',
          'WS_CORS_BLOCKED',
          `Blocked Socket.IO handshake from disallowed Origin: ${String(origin).slice(0, 120)}`,
        );
        callback('Origem não autorizada.', false);
      }
    },
    pingInterval: 15000,
    pingTimeout: 20000,
  });

  if (stateStore.isRedisConfigured()) {
    try {
      const redisConn = await stateStore.connectRedisIfConfigured();
      if (redisConn.enabled && redisConn.pubClient && redisConn.subClient) {
        const { createAdapter } = await import('@socket.io/redis-adapter');
        io.adapter(
          createAdapter(redisConn.pubClient, redisConn.subClient, {
            key: redisConn.adapterKey,
            requestsTimeout: 5000,
          }),
        );
        stateStore.setSocketIoAdapterAttached(true);
      } else if (redisConn.fallbackActive && redisConn.error) {
        recordServerError('redis_adapter_fallback', new Error(redisConn.error), stateStore);
      }
    } catch (err) {
      const safeErr = new Error(
        sanitizeRedisErrorMessage(
          err,
          options?.redisUrl,
          appConfig.redis.url,
          process.env.UPSTASH_REDIS_URL,
          process.env.UPSTASH_REDIS_PASSWORD,
          process.env.UPSTASH_PASSWORD,
          process.env.REDIS_URL,
          process.env.AIVEN_REDIS_URL,
        ),
      );
      recordServerError('redis_adapter_init', safeErr, stateStore);
      throw safeErr;
    }
  }

  const roomManager = new RoomManager(io, tokenVerifier, stateStore);
  io.on('connection', (socket) => {
    roomManager.attachSocket(socket);
  });
  httpServer.on('close', () => {
    roomManager.dispose();
    void stateStore.dispose();
  });

  const adminFailTracker = new Map<string, { timestamps: number[]; blockedUntil: number }>();
  const adminFailCleanup = setInterval(() => {
    const now = Date.now();
    for (const [ip, rec] of adminFailTracker.entries()) {
      const fresh = rec.timestamps.filter((t) => now - t < 5 * 60_000);
      if (fresh.length === 0 && rec.blockedUntil <= now) {
        adminFailTracker.delete(ip);
      } else {
        adminFailTracker.set(ip, { timestamps: fresh, blockedUntil: rec.blockedUntil });
      }
    }
  }, 60_000);
  if (typeof adminFailCleanup.unref === 'function') adminFailCleanup.unref();

  function recordAdminFailure(ip: string, route: string): boolean {
    const now = Date.now();
    const rec = adminFailTracker.get(ip) || { timestamps: [], blockedUntil: 0 };
    const fresh = rec.timestamps.filter((t) => now - t < 5 * 60_000);
    fresh.push(now);
    const shouldBlock = fresh.length >= 8;
    adminFailTracker.set(ip, {
      timestamps: fresh,
      blockedUntil: shouldBlock ? now + 60_000 : rec.blockedUntil,
    });
    if (shouldBlock) {
      stateStore.appendSecurityEvent(
        ip,
        'ADMIN_BRUTE_FORCE_BLOCKED',
        `Temporary 60s block after ${fresh.length} failed admin auth attempts on ${route}`,
      );
    }
    return shouldBlock;
  }

  async function requireAdmin(
    req: Request,
    res: Response,
    permission?: AdminPermission,
  ): Promise<AdminRoleInfo | null> {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const failRec = adminFailTracker.get(ip);
    if (failRec && failRec.blockedUntil > Date.now()) {
      const retrySec = Math.max(1, Math.ceil((failRec.blockedUntil - Date.now()) / 1000));
      res.setHeader('Retry-After', String(retrySec));
      res.status(429).json({
        error: 'Demasiadas tentativas administrativas inválidas. Aguarda antes de tentar novamente.',
      });
      return null;
    }

    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified || !verified.emailVerified) {
      recordAdminFailure(ip, req.path);
      res.status(403).json({ error: 'Acesso reservado a administradores verificados.' });
      return null;
    }
    const actor = resolveAdminRoleForCaller(verified, stateStore);
    if (!actor || (permission && !hasAdminPermission(actor, permission))) {
      recordAdminFailure(ip, req.path);
      stateStore.appendSecurityEvent(
        verified.email,
        'ADMIN_UNAUTHORIZED_ATTEMPT',
        `Denied ${req.method} ${req.path} (permission=${permission || 'any'})`,
      );
      res.status(403).json({ error: 'Permissões administrativas insuficientes.' });
      return null;
    }
    if (failRec) {
      adminFailTracker.delete(ip);
    }
    return actor;
  }

  const getHttpDiagnostics = () => {
    const sorted = [...httpLatencies].sort((a, b) => a - b);
    const avgLatencyMs =
      sorted.length > 0
        ? Math.round((sorted.reduce((sum, v) => sum + v, 0) / sorted.length) * 10) / 10
        : 0;
    const p95LatencyMs =
      sorted.length > 0 ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] : 0;
    return {
      totalApiRequests: totalHttpRequests,
      errors4xx: http4xxCount,
      errors5xx: http5xxCount,
      avgLatencyMs,
      p95LatencyMs,
    };
  };

  app.get('/api/health/live', (_req, res) => {
    res.json({
      ok: true,
      status: 'alive',
      version: '6.10.0',
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  app.get('/api/health/ready', (_req, res) => {
    const redis = stateStore.getRedisDiagnostics();
    const redisOk = !appConfig.multiInstance || (redis.configured && redis.healthy);
    const ready = appConfig.report.ready && !isShuttingDown && redisOk;
    res.status(ready ? 200 : 503).json({
      ok: ready,
      status: ready ? 'ready' : isShuttingDown ? 'draining' : 'not_ready',
      version: '6.10.0',
      configReady: appConfig.report.ready,
      shuttingDown: isShuttingDown,
      multiInstance: appConfig.multiInstance,
      syncMode: redis.syncMode,
    });
  });

  app.get('/api/health', (_req, res) => {
    const aiConfigured = isAiConfigured();
    const mem = process.memoryUsage();
    const roomMetrics = roomManager.getMetrics();
    const redis = stateStore.getRedisDiagnostics();
    res.json({
      ok: true,
      version: '6.10.0',
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(mem.rss / (1024 * 1024)),
      aiConfigured,
      configReady: appConfig.report.ready,
      multiInstanceSafe,
      socketIoStatus: 'connected',
      activeInstances: redis.activeInstances,
      syncMode: redis.syncMode,
      redisAdapterActive: stateStore.getBackendMode() === 'redis',
      storeBackend: stateStore.getBackendMode(),
      redis,
      http: getHttpDiagnostics(),
      observability: {
        recentLogCount: stateStore.getServerLogs().length,
        recentErrorCount: serverErrors.length,
      },
      ...roomMetrics,
    });
  });

  app.get('/api/health/redis', async (_req, res) => {
    const redis = await stateStore.checkRedisHealth();
    const config = {
      ready: appConfig.report.ready,
      manualActionRequired: appConfig.report.manualActionRequired,
      providerSelection: appConfig.redis.providerSelection,
      legacyAivenIgnored: appConfig.redis.legacyAivenIgnored,
      expectedHost: appConfig.report.redis.expectedHost,
      matchesExpectedHost: appConfig.report.redis.matchesExpectedHost,
    };
    const meta = {
      socketIoStatus: 'connected',
      activeInstances: redis.activeInstances,
      syncMode: redis.syncMode,
    };
    if (!redis.configured) {
      res.json({ ok: true, mode: 'disabled', ...meta, redis, config });
      return;
    }
    if (redis.healthy) {
      res.json({ ok: true, mode: 'connected', ...meta, redis, config });
      return;
    }
    const configErr = appConfig.report.redis.configError;
    const setupHint = appConfig.report.redis.configured
      ? null
      : configErr && configErr.toLowerCase().includes('http/rest')
        ? `UPSTASH_REDIS_URL atual em Settings > Secrets usa HTTP/REST. Substitui pelo URI TCP TLS real (rediss://default:<PASSWORD_REAL>@${appConfig.report.redis.expectedHost}) e reinicia a app.`
        : configErr && configErr.toLowerCase().includes('redis://')
          ? `UPSTASH_REDIS_URL atual usa redis:// sem TLS. Substitui por rediss://default:<PASSWORD_REAL>@${appConfig.report.redis.expectedHost} em Settings > Secrets e reinicia a app.`
          : `Define UPSTASH_REDIS_URL em Settings > Secrets com o URI TCP TLS real (rediss://default:<PASSWORD_REAL>@${appConfig.report.redis.expectedHost}).`;
    res.status(503).json({
      ok: false,
      mode: redis.status,
      ...meta,
      redis,
      config,
      setupHint,
    });
  });

  app.get('/api/rooms', async (_req, res) => {
    const cached = await stateStore.getCachedJson<ReturnType<typeof roomManager.getPublicRooms>>('public_rooms');
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.json({ rooms: cached });
      return;
    }
    const rooms = roomManager.getPublicRooms();
    void stateStore.setCachedJson('public_rooms', rooms, 2);
    res.setHeader('X-Cache', 'MISS');
    res.json({ rooms });
  });

  app.get('/api/presence/online', (_req, res) => {
    res.json({ users: roomManager.getOnlinePlayersList() });
  });

  // Server-authoritative Solo & Training session endpoints
  app.post('/api/solo/start', soloRateLimit, async (req, res) => {
    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified) {
      res.status(401).json({ error: 'Autenticação necessária para iniciar sessão.' });
      return;
    }
    try {
      const mode = req.body?.mode === 'training' ? 'training' : 'local';
      const categories = Array.isArray(req.body?.categories)
        ? req.body.categories.map((c: unknown) => String(c))
        : [];
      const difficulty = (req.body?.difficulty || 'standard') as DifficultyMode;
      const extendedAlphabet = Boolean(req.body?.extendedAlphabet);
      const roundLimit = Number(req.body?.roundLimit ?? 5);
      const session = startSoloSession({
        store: stateStore,
        uid: verified.localId,
        mode,
        categories,
        difficulty,
        extendedAlphabet,
        roundLimit,
      });
      res.json({
        ok: true,
        matchId: session.matchId,
        round: session.currentRound,
        letter: session.currentLetter,
        roundLimit: session.roundLimit,
      });
    } catch (err) {
      if (err instanceof AntiCheatValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      recordServerError('/api/solo/start', err);
      res.status(500).json({ error: 'Erro ao iniciar sessão solo.' });
    }
  });

  app.post('/api/solo/turn', soloRateLimit, async (req, res) => {
    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified) {
      res.status(401).json({ error: 'Autenticação necessária.' });
      return;
    }
    try {
      const matchId = String(req.body?.matchId || '');
      const round = Number(req.body?.round || 0);
      const answers =
        req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
      const result = submitSoloTurn({
        store: stateStore,
        uid: verified.localId,
        matchId,
        round,
        answers,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      if (err instanceof AntiCheatValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      recordServerError('/api/solo/turn', err);
      res.status(500).json({ error: 'Erro ao registar ronda solo.' });
    }
  });

  app.post('/api/solo/finish', soloRateLimit, async (req, res) => {
    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified) {
      res.status(401).json({ error: 'Autenticação necessária.' });
      return;
    }
    try {
      const matchId = String(req.body?.matchId || '');
      const playerName = String(req.body?.playerName || verified.email.split('@')[0] || 'Jogador');
      const record = finishSoloSession({
        store: stateStore,
        uid: verified.localId,
        playerName,
        matchId,
      });
      res.json({
        ok: true,
        matchId: record.matchId,
        serverScore: record.participants[verified.localId]?.score ?? 0,
        roundCount: record.roundCount,
      });
    } catch (err) {
      if (err instanceof AntiCheatValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      recordServerError('/api/solo/finish', err);
      res.status(500).json({ error: 'Erro ao concluir sessão solo.' });
    }
  });

  // Authoritative server-only attestation (never trusts client-supplied score/win/roundCount/multiplayer)
  app.post('/api/matches/attest', attestRateLimit, async (req, res) => {
    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified) {
      res.status(401).json({ error: 'Autenticação necessária para validar XP da partida.' });
      return;
    }

    try {
      const result = attestVerifiedMatch({
        store: stateStore,
        uid: verified.localId,
        matchId: String(req.body?.matchId || ''),
        claimedScore: req.body?.rawScore,
        claimedDidWin: req.body?.didWin,
        claimedRoundCount: req.body?.roundCount,
        claimedOnline: req.body?.isOnlineMultiplayer,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof AntiCheatValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      recordServerError('/api/matches/attest', err);
      res.status(500).json({ error: 'Erro ao validar resultados da partida.' });
    }
  });

  app.get('/api/missions/progress', async (req, res) => {
    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified) {
      res.status(401).json({ error: 'Autenticação necessária para consultar missões.' });
      return;
    }
    try {
      const summary = getMissionProgressSummary(stateStore, verified.localId);
      res.json({ ok: true, ...summary });
    } catch (err) {
      recordServerError('/api/missions/progress', err);
      res.status(500).json({ error: 'Erro ao carregar missões.' });
    }
  });

  app.post('/api/missions/claim', attestRateLimit, async (req, res) => {
    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified) {
      res.status(401).json({ error: 'Autenticação necessária para resgatar recompensas.' });
      return;
    }
    try {
      const result = claimVerifiedMission({
        store: stateStore,
        uid: verified.localId,
        missionId: String(req.body?.missionId || ''),
      });
      res.json(result);
    } catch (err) {
      if (err instanceof AntiCheatValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      recordServerError('/api/missions/claim', err, stateStore);
      res.status(500).json({ error: 'Erro ao validar recompensa da missão.' });
    }
  });

  app.get('/api/shop/catalog', async (_req, res) => {
    const cached = await stateStore.getCachedJson<typeof SHOP_CATALOG>('shop_catalog');
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      res.json({ items: cached });
      return;
    }
    void stateStore.setCachedJson('shop_catalog', SHOP_CATALOG, 60);
    res.setHeader('X-Cache', 'MISS');
    res.json({ items: SHOP_CATALOG });
  });

  app.get('/api/shop/history', async (req, res) => {
    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified) {
      res.status(401).json({ error: 'Autenticação necessária para consultar histórico económico.' });
      return;
    }
    res.json({
      ok: true,
      transactions: getUserEconomyHistory(stateStore, verified.localId),
    });
  });

  app.post('/api/shop/purchase', attestRateLimit, async (req, res) => {
    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified) {
      res.status(401).json({ error: 'Autenticação necessária para comprar na Loja Prime.' });
      return;
    }
    try {
      const result = attestShopPurchase({
        store: stateStore,
        uid: verified.localId,
        itemId: String(req.body?.itemId || ''),
        reportedCoins: req.body?.currentCoins,
        unlockedCosmetics: req.body?.unlockedCosmetics,
      });
      res.json(result);
    } catch (err) {
      if (err instanceof AntiCheatValidationError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      recordServerError('/api/shop/purchase', err, stateStore);
      res.status(500).json({ error: 'Erro ao processar compra na Loja Prime.' });
    }
  });

  // Independent HMAC-SHA256 receipt verifier (strict hex, constant-time, expiration window)
  app.post('/api/economy/verify-receipt', attestRateLimit, async (req, res) => {
    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified) {
      res.status(401).json({ error: 'Autenticação necessária para verificar recibo económico.' });
      return;
    }
    const kind = req.body?.kind;
    if (kind !== 'match' && kind !== 'mission' && kind !== 'shop') {
      res.status(400).json({ error: 'Tipo de recibo inválido (esperado: match, mission ou shop).' });
      return;
    }
    const attestation = req.body?.attestation;
    if (!attestation || typeof attestation !== 'object' || Array.isArray(attestation)) {
      res.status(400).json({ error: 'Objeto attestation obrigatório.' });
      return;
    }
    const valid = verifyEconomyReceipt(verified.localId, kind, attestation);
    res.json({ ok: true, kind, valid });
  });

  app.get('/api/ai/status', (_req, res) => {
    const configured = isAiConfigured();
    res.json({
      configured,
      setupHint: configured
        ? null
        : 'Define GEMINI_API_KEY em Settings > Secrets para activar o motor de IA.',
      telemetry: getAiTelemetry(),
    });
  });

  app.post('/api/ai/suggest-categories', aiRateLimit, async (req, res) => {
    try {
      const theme = String(req.body?.theme || 'Angola e Cultura').trim().slice(0, 80);
      const language = parseLang(req.body?.language);
      const count = clampInt(req.body?.count, 3, 20, 8);
      const categories = await aiSuggestCategories({ theme, language, count });
      res.json({ categories });
    } catch (error) {
      handleAiRouteError('/api/ai/suggest-categories', error, res, 'Erro na sugestão de categorias por IA.');
    }
  });

  app.post('/api/ai/validate-round', aiRateLimit, async (req, res) => {
    try {
      const letter = String(req.body?.letter || '').trim().slice(0, 2);
      const language = parseLang(req.body?.language);
      const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
      if (!letter) {
        res.status(400).json({ error: 'Letra em falta.' });
        return;
      }
      const evaluations = await aiValidateRound({ letter, language, entries });
      res.json({ evaluations });
    } catch (error) {
      handleAiRouteError('/api/ai/validate-round', error, res, 'Erro na validação assistida por IA.');
    }
  });

  app.post('/api/ai/generate-challenge', aiRateLimit, async (req, res) => {
    try {
      const language = parseLang(req.body?.language);
      const focus = String(req.body?.focus || 'Cultura Angolana').trim().slice(0, 100);
      const challenge = await aiGenerateChallenge({ language, focus });
      res.json({ challenge });
    } catch (error) {
      handleAiRouteError('/api/ai/generate-challenge', error, res, 'Erro ao gerar desafio temático por IA.');
    }
  });

  app.post('/api/ai/moderate', aiRateLimit, async (req, res) => {
    try {
      const text = String(req.body?.text || '').trim().slice(0, 300);
      if (!text) {
        res.json({ allowed: true, reason: 'ok' });
        return;
      }
      const result = await aiModerateText(text);
      res.json(result);
    } catch (error) {
      handleAiRouteError('/api/ai/moderate', error, res, 'Erro na moderação de conteúdo.');
    }
  });

  app.post('/api/ai/coach-hint', aiRateLimit, async (req, res) => {
    try {
      const category = String(req.body?.category || '').trim().slice(0, 60);
      const letter = String(req.body?.letter || '').trim().slice(0, 2);
      if (!category || !letter) {
        res.status(400).json({ error: 'Categoria e letra são obrigatórias.' });
        return;
      }
      const hint = await aiCoachHint({
        category,
        letter,
        language: parseLang(req.body?.language),
        personality: parsePersonality(req.body?.personality),
      });
      res.json({ hint });
    } catch (error) {
      handleAiRouteError('/api/ai/coach-hint', error, res, 'Erro ao obter pista do Coach IA.');
    }
  });

  app.post('/api/ai/explain-word', aiRateLimit, async (req, res) => {
    try {
      const word = String(req.body?.word || '').trim().slice(0, 60);
      const category = String(req.body?.category || '').trim().slice(0, 60);
      const letter = String(req.body?.letter || '').trim().slice(0, 2);
      if (!word || !category || !letter) {
        res.status(400).json({ error: 'Palavra, categoria e letra são obrigatórias.' });
        return;
      }
      const explanation = await aiExplainWord({
        word,
        category,
        letter,
        language: parseLang(req.body?.language),
        personality: parsePersonality(req.body?.personality),
      });
      res.json({ explanation });
    } catch (error) {
      handleAiRouteError('/api/ai/explain-word', error, res, 'Erro ao explicar palavra com IA.');
    }
  });

  app.post('/api/ai/adaptive-training', aiRateLimit, async (req, res) => {
    try {
      const weakCategories = Array.isArray(req.body?.weakCategories)
        ? req.body.weakCategories.map((c: unknown) => String(c).trim().slice(0, 40)).filter(Boolean).slice(0, 6)
        : ['Província ou Município de Angola', 'Prato Típico Angolano'];
      const recentAccuracy = clampNum(req.body?.recentAccuracy, 0, 100, 60);
      const drill = await aiAdaptiveTraining({
        weakCategories,
        recentAccuracy,
        language: parseLang(req.body?.language),
        personality: parsePersonality(req.body?.personality),
      });
      res.json({ drill });
    } catch (error) {
      handleAiRouteError('/api/ai/adaptive-training', error, res, 'Erro ao gerar treino adaptativo IA.');
    }
  });

  app.post('/api/ai/match-debrief', aiRateLimit, async (req, res) => {
    try {
      const mode = String(req.body?.mode || 'classic').trim().slice(0, 32) as GameMode;
      const score = clampInt(req.body?.score, 0, 10000, 0);
      const roundCount = clampInt(req.body?.roundCount, 1, 30, 1);
      const didWin = Boolean(req.body?.didWin);
      const strongCategories = Array.isArray(req.body?.strongCategories)
        ? req.body.strongCategories.map((c: unknown) => String(c).trim().slice(0, 40)).filter(Boolean).slice(0, 4)
        : [];
      const weakCategories = Array.isArray(req.body?.weakCategories)
        ? req.body.weakCategories.map((c: unknown) => String(c).trim().slice(0, 40)).filter(Boolean).slice(0, 4)
        : [];
      const debrief = await aiMatchDebrief({
        mode,
        score,
        roundCount,
        strongCategories,
        weakCategories,
        didWin,
        language: parseLang(req.body?.language),
        personality: parsePersonality(req.body?.personality),
      });
      res.json({ debrief });
    } catch (error) {
      handleAiRouteError('/api/ai/match-debrief', error, res, 'Erro ao gerar análise pós-partida por IA.');
    }
  });

  app.post('/api/ai/bot-round', aiRateLimit, async (req, res) => {
    try {
      const letter = String(req.body?.letter || 'A').trim().slice(0, 2);
      const categories = Array.isArray(req.body?.categories)
        ? req.body.categories.map((c: unknown) => String(c).trim().slice(0, 48)).filter(Boolean).slice(0, 12)
        : [];
      if (!letter || categories.length === 0) {
        res.status(400).json({ error: 'Letra e categorias são obrigatórias.' });
        return;
      }
      const rawDiff = String(req.body?.botDifficulty || 'standard');
      const botDifficulty: BotDifficulty =
        rawDiff === 'casual' || rawDiff === 'pro' || rawDiff === 'expert' ? rawDiff : 'standard';
      const rawPers = String(req.body?.botPersonality || '');
      const validPers: BotPersonalityId[] = [
        'kamba_chill',
        'luanda_tactician',
        'palanca_grandmaster',
        'professor_angola',
      ];
      const botPersonality = validPers.includes(rawPers as BotPersonalityId)
        ? (rawPers as BotPersonalityId)
        : undefined;
      const rawMem = req.body?.matchMemory;
      const matchMemory: BotMatchMemory | undefined =
        rawMem && typeof rawMem === 'object'
          ? {
              round: clampInt(rawMem.round, 1, 30, 1),
              previousBotWords: Array.isArray(rawMem.previousBotWords)
                ? rawMem.previousBotWords.map((w: unknown) => String(w).trim().slice(0, 48)).filter(Boolean).slice(-40)
                : [],
              botScore: clampInt(rawMem.botScore, 0, 20000, 0),
              playerScore: clampInt(rawMem.playerScore, 0, 20000, 0),
            }
          : undefined;
      const botRound = await aiGenerateBotRound({
        letter,
        categories,
        language: parseLang(req.body?.language),
        botDifficulty,
        botPersonality,
        matchMemory,
      });
      res.json({ botRound });
    } catch (error) {
      handleAiRouteError('/api/ai/bot-round', error, res, 'Erro ao gerar jogada do Adversário IA.');
    }
  });

  app.post('/api/ai/bot-analysis', aiRateLimit, async (req, res) => {
    try {
      const rawDiff = String(req.body?.botDifficulty || 'standard');
      const botDifficulty: BotDifficulty =
        rawDiff === 'casual' || rawDiff === 'pro' || rawDiff === 'expert' ? rawDiff : 'standard';
      const rawPers = String(req.body?.botPersonality || 'luanda_tactician');
      const validPers: BotPersonalityId[] = [
        'kamba_chill',
        'luanda_tactician',
        'palanca_grandmaster',
        'professor_angola',
      ];
      const botPersonality: BotPersonalityId = validPers.includes(rawPers as BotPersonalityId)
        ? (rawPers as BotPersonalityId)
        : 'luanda_tactician';
      const analysis = await aiAnalyzeBotMatch({
        language: parseLang(req.body?.language),
        botDifficulty,
        botPersonality,
        playerScore: clampInt(req.body?.playerScore, 0, 20000, 0),
        botScore: clampInt(req.body?.botScore, 0, 20000, 0),
        roundsPlayed: clampInt(req.body?.roundsPlayed, 1, 30, 1),
        strongCategories: Array.isArray(req.body?.strongCategories)
          ? req.body.strongCategories.map((c: unknown) => String(c).trim().slice(0, 40)).filter(Boolean).slice(0, 4)
          : [],
        weakCategories: Array.isArray(req.body?.weakCategories)
          ? req.body.weakCategories.map((c: unknown) => String(c).trim().slice(0, 40)).filter(Boolean).slice(0, 4)
          : [],
      });
      res.json({ analysis });
    } catch (error) {
      handleAiRouteError('/api/ai/bot-analysis', error, res, 'Erro na análise contra Adversário IA.');
    }
  });

  app.post('/api/ai/assistant', aiRateLimit, async (req, res) => {
    try {
      const question = String(req.body?.question || '').trim().slice(0, 300);
      if (question.length < 2) {
        res.status(400).json({ error: 'Escreve uma pergunta com pelo menos 2 caracteres.' });
        return;
      }
      const modeContext = req.body?.modeContext
        ? (String(req.body.modeContext).trim().slice(0, 32) as GameMode)
        : undefined;
      const assistant = await aiPlayerAssistant({
        question,
        language: parseLang(req.body?.language),
        personality: parsePersonality(req.body?.personality),
        modeContext,
      });
      res.json({ assistant });
    } catch (error) {
      handleAiRouteError('/api/ai/assistant', error, res, 'Erro no Assistente IA.');
    }
  });

  // Non-circular server-verified Admin endpoints
  app.get('/api/admin/me', adminRateLimit, async (req, res) => {
    const verified = await tokenVerifier(req.headers.authorization);
    if (!verified || !verified.emailVerified) {
      res.json({ isAdmin: false, role: null, permissions: [] });
      return;
    }
    const actor = resolveAdminRoleForCaller(verified, stateStore);
    if (!actor) {
      res.json({ isAdmin: false, role: null, permissions: [] });
      return;
    }
    res.json({
      isAdmin: true,
      uid: actor.uid,
      email: actor.email,
      role: actor.role,
      permissions: actor.permissions,
    });
  });

  app.get('/api/admin/metrics', adminRateLimit, async (req, res) => {
    const actor = await requireAdmin(req, res, 'metrics:read');
    if (!actor) return;

    const mem = process.memoryUsage();
    res.json({
      actorRole: actor.role,
      actorPermissions: actor.permissions,
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: Math.round(mem.rss / (1024 * 1024)),
      ...roomManager.getMetrics(),
      publicRooms: roomManager.getPublicRooms(),
      activeRooms: roomManager.getAdminRoomsSnapshot(),
      aiTelemetry: getAiTelemetry(),
      httpTelemetry: getHttpDiagnostics(),
      adminAlignment: getAdminAlignmentReport(),
      redis: stateStore.getRedisDiagnostics(),
      securityEvents: stateStore.getSecurityEvents(),
      recentErrors: serverErrors,
      recentLogs: stateStore.getServerLogs(),
    });
  });

  app.get('/api/admin/config', adminRateLimit, async (req, res) => {
    const actor = await requireAdmin(req, res, 'metrics:read');
    if (!actor) return;
    res.json({
      report: appConfig.report,
      adminAlignment: getAdminAlignmentReport(),
      redis: stateStore.getRedisDiagnostics(),
    });
  });

  app.get('/api/admin/system-health', adminRateLimit, async (req, res) => {
    const actor = await requireAdmin(req, res, 'metrics:read');
    if (!actor) return;

    const uptimeSeconds = Math.round(process.uptime());
    const mem = process.memoryUsage();
    const redis = stateStore.getRedisDiagnostics();
    const httpStats = getHttpDiagnostics();
    const aiStats = getAiTelemetry();
    const roomMetrics = roomManager.getMetrics();
    const alignment = getAdminAlignmentReport();
    const secEvents = stateStore.getSecurityEvents();
    const recentCriticalEvents = secEvents.filter((e) =>
      ['ADMIN_BRUTE_FORCE_BLOCKED', 'INJECTION_PAYLOAD_BLOCKED', 'ADMIN_SIGNATURE_INVALID', 'ADMIN_IDENTITY_MISMATCH'].includes(
        e.action,
      ),
    );

    const alerts: Array<{ severity: 'critical' | 'warn' | 'info'; scope: string; message: string }> = [];
    if (redis.status === 'misconfigured') {
      alerts.push({
        severity: 'critical',
        scope: 'redis',
        message: 'UPSTASH_REDIS_URL inválida (esperado TCP TLS rediss:// em vez de HTTP/REST).',
      });
    } else if (!redis.healthy && redis.configured) {
      alerts.push({
        severity: 'warn',
        scope: 'redis',
        message: 'Redis indisponível; servidor a operar em fallback seguro de instância única.',
      });
    }
    if (!alignment.aligned) {
      alerts.push({
        severity: 'warn',
        scope: 'rbac',
        message: `ADMIN_EMAIL (${alignment.runtimeAdminEmail}) difere do Super Admin oficial em firestore.rules (${alignment.firestoreRulesSuperAdminEmail}).`,
      });
    }
    if (appConfig.isProduction && appConfig.sessionSecretSource !== 'secret') {
      alerts.push({
        severity: 'critical',
        scope: 'security',
        message: 'SESSION_SECRET persistente não confirmada para produção.',
      });
    } else if (!appConfig.isProduction && appConfig.sessionSecretSource === 'auto_generated') {
      alerts.push({
        severity: 'info',
        scope: 'security',
        message: 'SESSION_SECRET efémera gerada em memória (apenas desenvolvimento).',
      });
    }
    if (httpStats.errors5xx > 0) {
      alerts.push({
        severity: 'critical',
        scope: 'api',
        message: `${httpStats.errors5xx} erro(s) HTTP 5xx registados neste ciclo.`,
      });
    }
    if (!isAiConfigured()) {
      alerts.push({
        severity: 'warn',
        scope: 'ai',
        message: 'GEMINI_API_KEY ausente; Kamba Bot opera com fallback determinístico.',
      });
    }
    if (recentCriticalEvents.length > 0) {
      alerts.push({
        severity: 'warn',
        scope: 'security',
        message: `${recentCriticalEvents.length} alerta(s) de segurança recentes bloqueados automaticamente.`,
      });
    }

    const overallStatus: 'healthy' | 'degraded' | 'critical' = alerts.some(
      (a) => a.severity === 'critical',
    )
      ? 'critical'
      : alerts.some((a) => a.severity === 'warn')
        ? 'degraded'
        : 'healthy';

    res.json({
      ok: overallStatus !== 'critical',
      overallStatus,
      checkedAt: new Date().toISOString(),
      uptimeSeconds,
      uptimeFormatted: formatUptime(uptimeSeconds),
      memoryMb: Math.round(mem.rss / (1024 * 1024)),
      heapUsedMb: Math.round(mem.heapUsed / (1024 * 1024)),
      environment: {
        nodeEnv: appConfig.nodeEnv,
        isProduction: appConfig.isProduction,
        multiInstance: appConfig.multiInstance,
        appUrl: appConfig.appUrl,
        sessionSecretStatus: appConfig.sessionSecretSource,
        configReady: appConfig.report.ready,
        legacyAivenIgnored: appConfig.redis.legacyAivenIgnored,
      },
      services: {
        redis: {
          status: redis.status,
          healthy: redis.healthy,
          syncMode: redis.syncMode,
          tls: redis.tls,
          latencyMs: redis.latencyMs,
          activeInstances: redis.activeInstances,
          reconnectCount: redis.reconnectCount,
        },
        firebase: {
          configured: Boolean(appConfig.report.ready),
          superAdminAligned: alignment.aligned,
          firestoreRulesSuperAdminEmail: alignment.firestoreRulesSuperAdminEmail,
          runtimeAdminEmail: alignment.runtimeAdminEmail,
        },
        socketIo: {
          status: 'connected',
          connectedSockets: roomMetrics.connectedSockets,
          onlinePlayers: roomMetrics.onlinePlayers,
          totalRooms: roomMetrics.totalRooms,
          activeMatches: roomMetrics.activeMatches,
          wsTelemetry: roomMetrics.wsTelemetry,
        },
        apis: httpStats,
        ai: {
          configured: isAiConfigured(),
          ...aiStats,
        },
      },
      alerts,
      securitySummary: {
        totalEvents: secEvents.length,
        criticalBlockedCount: recentCriticalEvents.length,
        errorCount: serverErrors.length,
      },
    });
  });

  app.post('/api/admin/redis/verify', adminRateLimit, async (req, res) => {
    const actor = await requireAdmin(req, res, 'metrics:read');
    if (!actor) return;
    const verification = await stateStore.runRedisVerificationProbe();
    stateStore.appendSecurityEvent(
      actor.email,
      'REDIS_VERIFY_PROBE',
      `ping=${verification.pingOk} setGetDel=${verification.setGetDelOk} pubSub=${verification.pubSubOk}`,
    );
    res.json({
      ok: verification.pingOk && verification.setGetDelOk && verification.pubSubOk,
      verification,
      redis: stateStore.getRedisDiagnostics(),
    });
  });

  app.get('/api/admin/roles', adminRateLimit, async (req, res) => {
    const actor = await requireAdmin(req, res, 'roles:manage');
    if (!actor) return;
    res.json({ roles: stateStore.getAdminRoles() });
  });

  app.post('/api/admin/roles', adminRateLimit, async (req, res) => {
    const actor = await requireAdmin(req, res, 'roles:manage');
    if (!actor) return;
    try {
      const rawExpiresAt = req.body?.expiresAt;
      const expiresAt =
        rawExpiresAt !== undefined && rawExpiresAt !== null && rawExpiresAt !== ''
          ? Number(rawExpiresAt)
          : undefined;
      const record = assignSecondaryAdminRole({
        actor,
        store: stateStore,
        targetUid: String(req.body?.targetUid || ''),
        targetEmail: String(req.body?.targetEmail || ''),
        role: req.body?.role,
        expiresAt,
      });
      res.json({ ok: true, role: record });
    } catch (err) {
      if (err instanceof AdminAuthError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      recordServerError('/api/admin/roles', err);
      res.status(500).json({ error: 'Erro ao atribuir função administrativa.' });
    }
  });

  app.delete('/api/admin/roles/:uid', adminRateLimit, async (req, res) => {
    const actor = await requireAdmin(req, res, 'roles:manage');
    if (!actor) return;
    try {
      const removed = revokeSecondaryAdminRole({
        actor,
        store: stateStore,
        targetUid: String(req.params.uid || ''),
      });
      if (!removed) {
        res.status(404).json({ error: 'Função administrativa não encontrada.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof AdminAuthError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      recordServerError('/api/admin/roles/:uid', err);
      res.status(500).json({ error: 'Erro ao revogar função administrativa.' });
    }
  });

  app.post('/api/admin/rooms/:code/close', adminRateLimit, async (req, res) => {
    const actor = await requireAdmin(req, res, 'rooms:close');
    if (!actor) return;
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!/^[A-Z0-9]{3,12}$/.test(code)) {
      res.status(400).json({ error: 'Código de sala inválido.' });
      return;
    }
    const reason = stripControlChars(
      String(req.body?.reason || 'Sala encerrada pela administração.'),
    ).slice(0, 120);
    const closed = roomManager.forceCloseRoom(code, reason);
    if (!closed) {
      res.status(404).json({ error: 'Sala não encontrada.' });
      return;
    }
    stateStore.appendSecurityEvent(actor.email, 'ROOM_CLOSED', `Closed room ${code}: ${reason}`);
    res.json({ ok: true, code });
  });

  app.post('/api/admin/audit', adminRateLimit, async (req, res) => {
    const actor = await requireAdmin(req, res, 'audit:read');
    if (!actor) return;
    const action = stripControlChars(String(req.body?.action || 'ADMIN_ACTION')).slice(0, 60) || 'ADMIN_ACTION';
    const detail = stripControlChars(String(req.body?.detail || '')).slice(0, 240);
    stateStore.appendSecurityEvent(actor.email, action, detail);
    res.json({ ok: true });
  });

  app.get('/api/project-zip', zipRateLimit, async (req, res) => {
    const requireAuthForZip =
      appConfig.isProduction && process.env.ALLOW_PUBLIC_PROJECT_ZIP !== 'true';
    if (requireAuthForZip) {
      const actor = await requireAdmin(req, res, 'roles:manage');
      if (!actor) return;
      stateStore.appendSecurityEvent(
        actor.email,
        'PROJECT_ZIP_DOWNLOADED',
        'Authorized Super Admin exported sanitized project source ZIP in production.',
      );
    }
    try {
      const zip = new JSZip();
      const rootDir = process.cwd();
      const skipDirs = new Set([
        'node_modules',
        'dist',
        'dev-dist',
        '.git',
        '.aistudio',
        '.runtime-state',
        'coverage',
        'test-results',
        'playwright-report',
      ]);
      const skipFiles = new Set([
        '.env',
        '.env.local',
        '.env.production',
        '.env.development',
        'DRAFT_firestore.rules',
      ]);

      function walk(currentDir: string, zipFolder: JSZip) {
        const entries = fs.readdirSync(currentDir, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            if (skipDirs.has(entry.name)) continue;
            const subFolder = zipFolder.folder(entry.name);
            if (subFolder) walk(path.join(currentDir, entry.name), subFolder);
          } else if (entry.isFile()) {
            if (
              skipFiles.has(entry.name) ||
              (entry.name.startsWith('.env.') && entry.name !== '.env.example') ||
              entry.name.endsWith('.log') ||
              entry.name.endsWith('.key') ||
              entry.name.endsWith('.pem') ||
              entry.name.endsWith('.p12') ||
              entry.name.endsWith('.sqlite') ||
              entry.name.endsWith('.db') ||
              entry.name.endsWith('.zip') ||
              entry.name.endsWith('.tar.gz') ||
              entry.name.endsWith('.tgz') ||
              /^(serviceaccount|firebase-adminsdk|.*credentials.*)\.json$/i.test(entry.name)
            ) {
              continue;
            }
            const fullPath = path.join(currentDir, entry.name);
            zipFolder.file(entry.name, fs.readFileSync(fullPath));
          }
        }
      }

      walk(rootDir, zip);
      const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="ulevo-stop-ultra-prime.zip"');
      res.send(buffer);
    } catch (error) {
      recordServerError('/api/project-zip', error);
      res.status(500).json({ error: 'Falha ao gerar arquivo ZIP do projecto.' });
    }
  });

  if (!options?.skipStatic) {
    if (process.env.NODE_ENV !== 'production') {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          hmr:
            process.env.DISABLE_HMR === 'true'
              ? false
              : {
                  server: httpServer,
                  path: '/vite-hmr',
                },
          watch: process.env.DISABLE_HMR === 'true' ? null : undefined,
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.resolve(process.cwd(), 'dist');
      app.use(
        express.static(distDir, {
          setHeaders(res, filePath) {
            const base = path.basename(filePath);
            if (
              base === 'sw.js' ||
              base === 'manifest.webmanifest' ||
              base === 'index.html' ||
              base === 'registerSW.js'
            ) {
              res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            } else if (filePath.includes(`${path.sep}assets${path.sep}`) && !filePath.includes(`${path.sep}aistudio${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else {
              res.setHeader('Cache-Control', 'public, max-age=86400');
            }
          },
        }),
      );
      app.get('*', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return {
    app,
    httpServer,
    io,
    roomManager,
    stateStore,
    configReport: appConfig.report,
    markShuttingDown,
  };
}

const isDirectEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isDirectEntry) {
  const port = Number(process.env.PORT) || 3000;
  createAppServer()
    .then(({ httpServer, io, stateStore, markShuttingDown }) => {
      httpServer.listen(port, '0.0.0.0', () => {
        console.log(`ULEVO STOP server running on http://0.0.0.0:${port}`);
      });

      let shuttingDown = false;
      const gracefulShutdown = (signal: NodeJS.Signals) => {
        if (shuttingDown) return;
        shuttingDown = true;
        markShuttingDown();
        console.log(`Received ${signal}; shutting down ULEVO STOP gracefully...`);

        const forceTimer = setTimeout(() => {
          console.error('Graceful shutdown timed out after 10s; forcing exit.');
          process.exit(1);
        }, 10_000);
        forceTimer.unref?.();

        Promise.resolve()
          .then(
            () =>
              new Promise<void>((resolve) => {
                io.close(() => resolve());
              }),
          )
          .then(
            () =>
              new Promise<void>((resolve) => {
                if (!httpServer.listening) {
                  resolve();
                  return;
                }
                httpServer.close(() => resolve());
              }),
          )
          .then(() => stateStore.dispose())
          .then(() => {
            clearTimeout(forceTimer);
            process.exit(0);
          })
          .catch((shutdownErr) => {
            clearTimeout(forceTimer);
            console.error('Error during graceful shutdown:', shutdownErr);
            process.exit(1);
          });
      };

      process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
      process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
