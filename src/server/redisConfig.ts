export type RedisProvider = 'upstash' | 'aiven' | 'standard' | 'none';
export type RedisProviderSelection = 'auto' | 'upstash' | 'aiven' | 'standard';

export const REDIS_DEFAULT_CONNECT_TIMEOUT_MS = 10_000;
export const REDIS_DEFAULT_COMMAND_TIMEOUT_MS = 5_000;
export const REDIS_DEFAULT_HEALTH_CHECK_INTERVAL_MS = 60_000;
export const REDIS_DEFAULT_KEEPALIVE_MS = 15_000;
export const REDIS_DEFAULT_MAX_RECONNECT_DELAY_MS = 5_000;

export interface ResolvedRedisConfig {
  enabled: boolean;
  provider: RedisProvider;
  selection: RedisProviderSelection;
  url: string | null;
  redactedUrl: string | null;
  protocol: 'rediss:' | 'redis:' | null;
  tls: boolean;
  tlsRejectUnauthorized: boolean;
  host: string | null;
  port: number | null;
  stateKey: string;
  roomKeyPrefix: string;
  roomSyncChannel: string;
  adapterKey: string;
  connectTimeoutMs: number;
  commandTimeoutMs: number;
  healthCheckIntervalMs: number;
  keepAliveMs: number;
  maxReconnectDelayMs: number;
}

function clampTimeout(raw: unknown, fallback: number, min = 500, max = 30_000): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function redactRedisUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const hasAuth = Boolean(parsed.username || parsed.password);
    const authPart = hasAuth ? (parsed.username ? '***:***@' : '***@') : '';
    const pathPart = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : '';
    return `${parsed.protocol}//${authPart}${parsed.host}${pathPart}`;
  } catch {
    return '[REDACTED_INVALID_REDIS_URI]';
  }
}

export function sanitizeRedisErrorMessage(
  err: unknown,
  rawUrl?: string | null,
  ...extraUrls: Array<string | null | undefined>
): string {
  let msg = err instanceof Error ? err.message : String(err || 'Erro desconhecido no Redis.');
  const candidates = [rawUrl, ...extraUrls];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.password) {
        const decoded = decodeURIComponent(parsed.password);
        msg = msg.split(parsed.password).join('[REDACTED]');
        if (decoded) msg = msg.split(decoded).join('[REDACTED]');
      }
      msg = msg.split(candidate).join(redactRedisUrl(candidate));
    } catch {
      msg = msg.split(candidate).join('[REDACTED]');
    }
  }
  // Mask any embedded URI credentials in third-party error messages
  msg = msg.replace(/(rediss?:\/\/)([^@\s/]+)@/gi, '$1***:***@');
  return msg.slice(0, 260);
}

function parseProviderSelection(raw: unknown): RedisProviderSelection {
  const normalized = String(raw || 'auto').trim().toLowerCase();
  if (!normalized || normalized === 'auto') return 'auto';
  if (normalized === 'upstash' || normalized === 'aiven' || normalized === 'standard') {
    return normalized;
  }
  throw new Error(
    `REDIS_PROVIDER inválido ("${normalized}"). Valores permitidos: auto, upstash, aiven, standard.`,
  );
}

function inferProviderFromHost(hostname: string): Exclude<RedisProvider, 'none'> {
  const host = hostname.toLowerCase();
  if (host.endsWith('.upstash.io')) return 'upstash';
  if (host.endsWith('.aivencloud.com') || host.includes('aiven')) return 'aiven';
  return 'standard';
}

function validateAndParseRedisUri(
  rawUrl: string,
  expectedProvider: RedisProviderSelection,
): { parsed: URL; provider: Exclude<RedisProvider, 'none'> } {
  const trimmed = rawUrl.trim();

  if (/^https?:\/\//i.test(trimmed)) {
    throw new Error(
      'URL HTTP/REST detectada (ex.: Upstash REST). Esta integração exige o protocolo Redis TCP TLS (rediss://default:<password>@<host>:6379), não a API REST.',
    );
  }
  if (!trimmed.includes('://')) {
    throw new Error(
      'REDIS_URL inválida: indica o URI completo TCP TLS (ex.: rediss://default:<password>@<endpoint>.upstash.io:6379) e não apenas o token isolado.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('REDIS_URL malformada. Verifica esquema (rediss://), host e porta.');
  }

  if (parsed.protocol !== 'rediss:' && parsed.protocol !== 'redis:') {
    throw new Error(
      `Protocolo Redis não suportado ("${parsed.protocol}"). Usa rediss:// (TCP TLS) ou redis:// (apenas ambiente local).`,
    );
  }

  if (!parsed.hostname) {
    throw new Error('REDIS_URL inválida: hostname em falta.');
  }

  const hostProvider = inferProviderFromHost(parsed.hostname);
  if (expectedProvider === 'upstash' && hostProvider === 'aiven') {
    throw new Error(
      'Conflito de configuração: REDIS_PROVIDER="upstash" não pode apontar para um servidor Aiven.',
    );
  }
  if (expectedProvider === 'aiven' && hostProvider === 'upstash') {
    throw new Error(
      'Conflito de configuração: REDIS_PROVIDER="aiven" não pode apontar para um servidor Upstash.',
    );
  }

  const resolvedProvider: Exclude<RedisProvider, 'none'> =
    expectedProvider === 'auto' ? hostProvider : expectedProvider;

  if (resolvedProvider === 'upstash' && parsed.protocol !== 'rediss:') {
    throw new Error(
      'Upstash Redis exige ligação TCP encriptada com TLS (rediss://).',
    );
  }
  if (hostProvider === 'aiven' && parsed.protocol !== 'rediss:') {
    throw new Error(
      'Aiven Redis/Valkey exige ligação TCP encriptada com TLS (rediss://).',
    );
  }

  return { parsed, provider: resolvedProvider };
}

export function resolveRedisConfig(
  options?: {
    redisUrl?: string;
    redisProvider?: RedisProviderSelection;
  },
  env: NodeJS.ProcessEnv = process.env,
): ResolvedRedisConfig {
  const selection = parseProviderSelection(options?.redisProvider ?? env.REDIS_PROVIDER);

  const explicitOptionUrl = options?.redisUrl !== undefined ? options.redisUrl.trim() : undefined;
  const genericEnvUrl = (env.REDIS_URL || '').trim();
  const upstashEnvUrl = (env.UPSTASH_REDIS_URL || '').trim();
  const aivenEnvUrl = (env.AIVEN_REDIS_URL || '').trim();

  let selectedUrl = '';

  if (explicitOptionUrl !== undefined) {
    selectedUrl = explicitOptionUrl;
  } else if (selection === 'upstash') {
    // UPSTASH_REDIS_URL takes precedence; AIVEN_REDIS_URL is ignored and never required.
    selectedUrl = upstashEnvUrl || genericEnvUrl;
    if (!selectedUrl) {
      throw new Error(
        'REDIS_PROVIDER="upstash" seleccionado, mas UPSTASH_REDIS_URL (ou REDIS_URL) não foi definida.',
      );
    }
  } else if (selection === 'aiven') {
    selectedUrl = aivenEnvUrl || genericEnvUrl;
    if (!selectedUrl) {
      throw new Error(
        'REDIS_PROVIDER="aiven" seleccionado, mas AIVEN_REDIS_URL (ou REDIS_URL) não foi definida.',
      );
    }
  } else if (selection === 'standard') {
    selectedUrl = genericEnvUrl;
  } else {
    // 'auto' mode: reject ambiguous dual-provider configuration so Aiven and Upstash never mix silently
    if (upstashEnvUrl && aivenEnvUrl) {
      throw new Error(
        'UPSTASH_REDIS_URL e AIVEN_REDIS_URL estão ambas definidas. Define explicitamente REDIS_PROVIDER="upstash" ou REDIS_PROVIDER="aiven" para não misturar dados.',
      );
    }
    if (genericEnvUrl && (upstashEnvUrl || aivenEnvUrl)) {
      let genericProvider: Exclude<RedisProvider, 'none'> | null = null;
      try {
        genericProvider = inferProviderFromHost(new URL(genericEnvUrl).hostname);
      } catch {
        genericProvider = null;
      }
      if (upstashEnvUrl && genericProvider && genericProvider !== 'upstash') {
        throw new Error(
          `Conflito de configuração: REDIS_URL aponta para "${genericProvider}" enquanto UPSTASH_REDIS_URL também está definida. Define REDIS_PROVIDER="upstash" ou remove a REDIS_URL antiga.`,
        );
      }
      if (aivenEnvUrl && genericProvider && genericProvider !== 'aiven') {
        throw new Error(
          `Conflito de configuração: REDIS_URL aponta para "${genericProvider}" enquanto AIVEN_REDIS_URL também está definida. Define REDIS_PROVIDER="aiven" ou remove a REDIS_URL antiga.`,
        );
      }
    }
    selectedUrl = upstashEnvUrl || aivenEnvUrl || genericEnvUrl;
  }

  const connectTimeoutMs = clampTimeout(
    env.REDIS_CONNECT_TIMEOUT_MS,
    REDIS_DEFAULT_CONNECT_TIMEOUT_MS,
  );
  const commandTimeoutMs = clampTimeout(
    env.REDIS_COMMAND_TIMEOUT_MS,
    REDIS_DEFAULT_COMMAND_TIMEOUT_MS,
  );
  const healthCheckIntervalMs = clampTimeout(
    env.REDIS_HEALTH_CHECK_INTERVAL_MS,
    REDIS_DEFAULT_HEALTH_CHECK_INTERVAL_MS,
    1000,
    300_000,
  );
  const keepAliveMs = clampTimeout(env.REDIS_KEEPALIVE_MS, REDIS_DEFAULT_KEEPALIVE_MS, 1000, 60_000);
  const maxReconnectDelayMs = clampTimeout(
    env.REDIS_MAX_RECONNECT_DELAY_MS,
    REDIS_DEFAULT_MAX_RECONNECT_DELAY_MS,
    500,
    30_000,
  );
  const tlsRejectUnauthorized = env.REDIS_TLS_REJECT_UNAUTHORIZED !== 'false';

  if (!selectedUrl) {
    return {
      enabled: false,
      provider: 'none',
      selection,
      url: null,
      redactedUrl: null,
      protocol: null,
      tls: false,
      tlsRejectUnauthorized,
      host: null,
      port: null,
      stateKey: 'ulevo:local:server_state:v3',
      roomKeyPrefix: 'ulevo:local:room:',
      roomSyncChannel: 'ulevo:local:room_sync',
      adapterKey: 'ulevo-local-sio',
      connectTimeoutMs,
      commandTimeoutMs,
      healthCheckIntervalMs,
      keepAliveMs,
      maxReconnectDelayMs,
    };
  }

  const { parsed, provider } = validateAndParseRedisUri(selectedUrl, selection);
  const hostProvider = inferProviderFromHost(parsed.hostname);
  const effectiveTlsRejectUnauthorized =
    hostProvider === 'upstash' || hostProvider === 'aiven' ? true : tlsRejectUnauthorized;
  const tls = parsed.protocol === 'rediss:';
  const defaultPort = 6379;
  const port = parsed.port ? Number(parsed.port) || defaultPort : defaultPort;

  // Strict namespace isolation between Aiven, Upstash, and Standard
  const ns = provider;
  return {
    enabled: true,
    provider,
    selection,
    url: selectedUrl,
    redactedUrl: redactRedisUrl(selectedUrl),
    protocol: parsed.protocol as 'rediss:' | 'redis:',
    tls,
    tlsRejectUnauthorized: effectiveTlsRejectUnauthorized,
    host: parsed.hostname,
    port,
    stateKey: `ulevo:${ns}:server_state:v3`,
    roomKeyPrefix: `ulevo:${ns}:room:`,
    roomSyncChannel: `ulevo:${ns}:room_sync`,
    adapterKey: `ulevo-${ns}-sio`,
    connectTimeoutMs,
    commandTimeoutMs,
    healthCheckIntervalMs,
    keepAliveMs,
    maxReconnectDelayMs,
  };
}
