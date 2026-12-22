import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAppServer, getAllowedOrigins } from '../server.ts';
import {
  UPSTASH_DEFAULT_HOST,
  UPSTASH_DEFAULT_PORT,
  resolveAppConfig,
  writeSanitizedConfigReport,
} from '../src/server/appConfig.ts';
import { resolveRedisConfig } from '../src/server/redisConfig.ts';

test('Auto-config applies Upstash default, safe timeouts, auto-generates SESSION_SECRET, and stays ready on single-instance fallback', () => {
  const cfg = resolveAppConfig({});
  assert.equal(cfg.report.ready, true);
  assert.equal(cfg.redis.providerSelection, 'upstash');
  assert.equal(cfg.redis.url, '');
  assert.equal(cfg.redis.initialStatus, 'fallback_single_instance');
  assert.equal(cfg.redis.connectTimeoutMs, 10_000);
  assert.equal(cfg.redis.commandTimeoutMs, 5_000);
  assert.equal(cfg.redis.healthCheckIntervalMs, 60_000);
  assert.equal(cfg.redis.keepAliveMs, 15_000);
  assert.equal(cfg.redis.maxReconnectDelayMs, 5_000);
  assert.equal(cfg.redis.tlsRejectUnauthorized, true);
  assert.equal(cfg.multiInstance, false);
  assert.equal(cfg.sessionSecretSource, 'auto_generated');
  assert.ok(cfg.sessionSecret.length >= 64);
  assert.equal(cfg.report.manualSecretsRequired.some((m) => m.name === 'UPSTASH_REDIS_URL'), true);
  assert.equal(cfg.report.manualSecretsRequired.some((m) => m.name === 'SESSION_SECRET'), false);
});

test('Auto-config blocks legacy Aiven and ignores AIVEN_REDIS_URL / stale Aiven REDIS_URL', () => {
  const cfg = resolveAppConfig({
    REDIS_PROVIDER: 'aiven',
    AIVEN_REDIS_URL: 'rediss://default:old_aiven_secret_123@valkey-old.aivencloud.com:23094',
    REDIS_URL: 'rediss://default:old_aiven_secret_456@valkey-old.aivencloud.com:23094',
  });
  assert.equal(cfg.redis.providerSelection, 'upstash');
  assert.equal(cfg.redis.url, '');
  assert.equal(cfg.redis.legacyAivenIgnored, true);
  assert.equal(cfg.report.redis.legacyAivenIgnored, true);
  assert.equal(cfg.report.ready, true);

  const reportJson = JSON.stringify(cfg.report);
  assert.equal(reportJson.includes('old_aiven_secret_123'), false);
  assert.equal(reportJson.includes('old_aiven_secret_456'), false);
});

test('Auto-config assembles Upstash TCP TLS URI from UPSTASH_REDIS_PASSWORD and rejects REST/bare/readonly/placeholder inputs', () => {
  const assembled = resolveAppConfig({
    UPSTASH_REDIS_PASSWORD: 'MyRealUpstashPwd!99',
  });
  assert.equal(assembled.redis.providerSelection, 'upstash');
  assert.equal(
    assembled.redis.url,
    `rediss://default:${encodeURIComponent('MyRealUpstashPwd!99')}@${UPSTASH_DEFAULT_HOST}:${UPSTASH_DEFAULT_PORT}`,
  );
  assert.equal(assembled.report.redis.source, 'UPSTASH_REDIS_PASSWORD');
  assert.equal(assembled.report.redis.matchesExpectedHost, true);
  assert.equal(JSON.stringify(assembled.report).includes('MyRealUpstashPwd!99'), false);

  const restOnly = resolveAppConfig({
    UPSTASH_REDIS_URL: `https://${UPSTASH_DEFAULT_HOST}`,
  });
  assert.equal(restOnly.redis.url, '');
  assert.equal(restOnly.redis.initialStatus, 'misconfigured');
  assert.match(restOnly.redis.configError || '', /REST/i);

  const bareToken = resolveAppConfig({
    UPSTASH_REDIS_URL: 'just_a_bare_token_without_scheme',
  });
  assert.equal(bareToken.redis.url, '');
  assert.match(bareToken.redis.configError || '', /token/i);
  assert.equal(JSON.stringify(bareToken.report).includes('just_a_bare_token_without_scheme'), false);

  const placeholder = resolveAppConfig({
    UPSTASH_REDIS_URL: `rediss://default:<PASSWORD_REAL>@${UPSTASH_DEFAULT_HOST}:6379`,
  });
  assert.equal(placeholder.redis.url, '');
  assert.match(placeholder.redis.configError || '', /placeholder/i);

  const readOnly = resolveAppConfig({
    UPSTASH_REDIS_REST_READONLY_TOKEN: 'ro_token_value_12345',
    UPSTASH_REDIS_URL: `rediss://default:ro_token_value_12345@${UPSTASH_DEFAULT_HOST}:6379`,
  });
  assert.equal(readOnly.redis.url, '');
  assert.match(readOnly.redis.configError || '', /READONLY/i);
  assert.equal(JSON.stringify(readOnly.report).includes('ro_token_value_12345'), false);
});

test('Auto-config enforces TLS on remote Upstash/Aiven hosts and supports ALLOWED_ORIGIN + ALLOWED_ORIGINS', () => {
  const cfg = resolveAppConfig({
    REDIS_PROVIDER: 'upstash',
    UPSTASH_REDIS_URL: `rediss://default:ValidSecretPass_77@${UPSTASH_DEFAULT_HOST}:6379`,
    REDIS_TLS_REJECT_UNAUTHORIZED: 'false',
    ALLOWED_ORIGIN: 'https://play.ulevostop.ao',
    ALLOWED_ORIGINS: 'https://admin.ulevostop.ao, https://club.ulevostop.ao',
    NG_ALLOWED_HOSTS: 'published.example.run.app',
  });
  assert.equal(cfg.redis.tlsRejectUnauthorized, true);
  assert.equal(cfg.appUrl, 'https://published.example.run.app');
  assert.equal(cfg.allowedOrigins.includes('https://play.ulevostop.ao'), true);
  assert.equal(cfg.allowedOrigins.includes('https://admin.ulevostop.ao'), true);

  const origins = getAllowedOrigins({
    NODE_ENV: 'production',
    ALLOWED_ORIGIN: 'https://single.ulevostop.ao',
    ALLOWED_ORIGINS: 'https://multi.ulevostop.ao',
  });
  assert.equal(origins.has('https://single.ulevostop.ao'), true);
  assert.equal(origins.has('https://multi.ulevostop.ao'), true);

  const directUpstash = resolveRedisConfig(undefined, {
    UPSTASH_REDIS_URL: `rediss://default:ValidSecretPass_77@${UPSTASH_DEFAULT_HOST}:6379`,
    REDIS_TLS_REJECT_UNAUTHORIZED: 'false',
  });
  assert.equal(directUpstash.tlsRejectUnauthorized, true);
});

test('Production multi-instance fails closed without SESSION_SECRET and Upstash credentials', () => {
  const cfg = resolveAppConfig({
    NODE_ENV: 'production',
    MULTI_INSTANCE: 'true',
  });
  assert.equal(cfg.report.ready, false);
  assert.ok(cfg.report.errors.some((e) => e.includes('SESSION_SECRET')));
  assert.ok(cfg.report.errors.some((e) => e.includes('Upstash')));
});

test('Sanitized config report file never leaks secrets and detects unrecognized Redis key names only', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ulevo-cfg-'));
  const reportFile = path.join(tmpDir, 'config-report.json');
  try {
    const fakeEnv: NodeJS.ProcessEnv = {
      GEMINI_API_KEY: 'AIzaSy_FAKE_SECRET_DO_NOT_LEAK_999',
      SESSION_SECRET: 'super_secret_hmac_key_that_must_never_leak_123456',
      UPSTASH_REDIS_URL: `rediss://default:UpstashPwdNeverLeak_88@${UPSTASH_DEFAULT_HOST}:6379`,
      UPSTASH_CUSTOM_TYPO: 'typo_value_never_leak',
    };
    const cfg = resolveAppConfig(fakeEnv);
    writeSanitizedConfigReport(cfg, fakeEnv, reportFile);
    const raw = fs.readFileSync(reportFile, 'utf-8');
    assert.equal(raw.includes('AIzaSy_FAKE_SECRET_DO_NOT_LEAK_999'), false);
    assert.equal(raw.includes('super_secret_hmac_key_that_must_never_leak_123456'), false);
    assert.equal(raw.includes('UpstashPwdNeverLeak_88'), false);
    assert.equal(raw.includes('typo_value_never_leak'), false);
    assert.equal(cfg.report.unrecognizedRedisEnvKeys.includes('UPSTASH_CUSTOM_TYPO'), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Admin config and Redis verify routes reject unauthenticated callers with 403', async () => {
  const srv = await createAppServer({
    skipStatic: true,
    ephemeralState: true,
    redisUrl: '',
    tokenVerifier: async () => null,
  });
  await new Promise<void>((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  try {
    const addr = srv.httpServer.address();
    const port = typeof addr === 'object' && addr ? addr.port : 0;
    const base = `http://127.0.0.1:${port}`;

    const cfgRes = await fetch(`${base}/api/admin/config`);
    assert.equal(cfgRes.status, 403);

    const verifyRes = await fetch(`${base}/api/admin/redis/verify`, { method: 'POST' });
    assert.equal(verifyRes.status, 403);
  } finally {
    await new Promise<void>((resolve) => srv.httpServer.close(() => resolve()));
  }
});

test('Production single-instance fails closed on missing or low-entropy SESSION_SECRET and warns on ADMIN_EMAIL mismatch', () => {
  const missingProd = resolveAppConfig({
    NODE_ENV: 'production',
    MULTI_INSTANCE: 'false',
  });
  assert.equal(missingProd.report.ready, false);
  assert.ok(missingProd.report.errors.some((e) => e.includes('SESSION_SECRET')));

  const lowEntropyProd = resolveAppConfig({
    NODE_ENV: 'production',
    MULTI_INSTANCE: 'false',
    SESSION_SECRET: 'a'.repeat(48),
  });
  assert.equal(lowEntropyProd.report.ready, false);
  assert.ok(lowEntropyProd.report.errors.some((e) => e.includes('baixa entropia')));

  const mismatch = resolveAppConfig({
    ADMIN_EMAIL: 'ulevoseg@gmail.com',
  });
  assert.equal(mismatch.report.ready, true);
  assert.ok(
    mismatch.report.warnings.some(
      (w) => w.includes('Desalinhamento administrativo') && w.includes('ulevoseg@gmail.com') && w.includes('franciscoupevo@gmail.com'),
    ),
  );
});

