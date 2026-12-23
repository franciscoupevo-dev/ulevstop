import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import { createAppServer } from '../server.ts';
import {
  attestShopPurchase,
  attestVerifiedMatch,
  finishSoloSession,
  startSoloSession,
  submitSoloTurn,
  verifyEconomyReceipt,
  verifyMatchAttestation,
  verifyShopPurchaseAttestation,
} from '../src/server/progressionSecurity.ts';
import { getAiTelemetry } from '../src/server/aiEngine.ts';
import { ServerStateStore } from '../src/server/stateStore.ts';

test('HTTP API security, 2.0 Ultra Coach 503 missing-key, server-authoritative solo & XP attestation, admin guards, rate limiting, and clean ZIP export', async () => {
  const prevGeminiKey = process.env.GEMINI_API_KEY;
  const prevSessionSecret = process.env.SESSION_SECRET;
  process.env.GEMINI_API_KEY = 'MY_GEMINI_API_KEY';
  process.env.SESSION_SECRET = 'test-session-secret-with-at-least-32-characters-1234';

  const { httpServer } = await createAppServer({ skipStatic: true, ephemeralState: true });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Health endpoint reports version 6.0.0, scaling safety, diagnostics, observability, and X-Request-Id tracing
    const healthResp = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthResp.status, 200);
    assert.ok(healthResp.headers.get('x-request-id'));
    const healthJson = (await healthResp.json()) as {
      ok: boolean;
      version?: string;
      aiConfigured?: boolean;
      multiInstanceSafe?: boolean;
      redisAdapterActive?: boolean;
      storeBackend?: string;
      wsTelemetry?: { totalConnections: number; duplicateStopsRejected: number };
      observability?: {
        recentLogCount?: number;
        recentErrorCount?: number;
      };
      socketIoStatus?: string;
      activeInstances?: number;
      syncMode?: string;
      http?: { totalApiRequests: number; avgLatencyMs: number };
    };
    assert.equal(healthJson.ok, true);
    assert.equal(healthJson.version, '6.10.0');
    assert.equal(healthResp.headers.get('permissions-policy'), 'camera=(self), microphone=(self), geolocation=()');
    assert.equal(healthResp.headers.get('cross-origin-opener-policy'), 'same-origin-allow-popups');
    const csp = healthResp.headers.get('content-security-policy') || '';
    assert.ok(csp.includes("default-src 'self'"));
    assert.ok(csp.includes("object-src 'none'"));
    assert.equal(csp.includes("frame-ancestors 'none'"), false);
    assert.equal(healthJson.socketIoStatus, 'connected');
    assert.equal(healthJson.activeInstances, 1);
    assert.ok(healthJson.syncMode);
    assert.equal(healthJson.aiConfigured, false);
    assert.equal(healthJson.multiInstanceSafe, true);
    assert.equal(healthJson.redisAdapterActive, false);
    assert.ok(healthJson.storeBackend);
    assert.equal(typeof healthJson.wsTelemetry?.totalConnections, 'number');
    assert.equal(typeof healthJson.observability?.recentLogCount, 'number');
    assert.equal(typeof healthJson.http?.avgLatencyMs, 'number');

    // 1b. Loja Prime 6.0 catalog (12 items) & unauthenticated purchase/history guards
    const shopCatalogResp = await fetch(`${baseUrl}/api/shop/catalog`);
    assert.equal(shopCatalogResp.status, 200);
    const shopCatalogJson = (await shopCatalogResp.json()) as { items?: Array<{ id: string }> };
    assert.ok(Array.isArray(shopCatalogJson.items) && shopCatalogJson.items.length === 12);

    const unauthShopHistory = await fetch(`${baseUrl}/api/shop/history`);
    assert.equal(unauthShopHistory.status, 401);

    const unauthShopPurchase = await fetch(`${baseUrl}/api/shop/purchase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ itemId: 'shop_avatar_kwanza_hawk', currentCoins: 500 }),
    });
    assert.equal(unauthShopPurchase.status, 401);

    // 2. Public rooms & online presence endpoints
    const roomsResp = await fetch(`${baseUrl}/api/rooms`);
    assert.equal(roomsResp.status, 200);
    const roomsJson = (await roomsResp.json()) as { rooms: unknown[] };
    assert.ok(Array.isArray(roomsJson.rooms));

    const presenceResp = await fetch(`${baseUrl}/api/presence/online`);
    assert.equal(presenceResp.status, 200);
    const presenceJson = (await presenceResp.json()) as { users: unknown[] };
    assert.ok(Array.isArray(presenceJson.users));

    // 3. Anti-cheat solo & match attestation reject unauthenticated requests with 401
    const unauthSolo = await fetch(`${baseUrl}/api/solo/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'local' }),
    });
    assert.equal(unauthSolo.status, 401);

    const unauthAttest = await fetch(`${baseUrl}/api/matches/attest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ matchId: 'solo_missing123456', rawScore: 120 }),
    });
    assert.equal(unauthAttest.status, 401);

    // 3b. Direct server-authoritative solo lifecycle & attestation ignores spoofed client claims
    const store = new ServerStateStore({ ephemeral: true });
    const session = startSoloSession({
      store,
      uid: 'user-verify-1',
      mode: 'local',
      categories: ['Nome', 'Cidade', 'Animal', 'Cor'],
      difficulty: 'standard',
      extendedAlphabet: false,
      roundLimit: 2,
    });
    const L1 = session.currentLetter;
    const turn1 = submitSoloTurn({
      store,
      uid: 'user-verify-1',
      matchId: session.matchId,
      round: 1,
      answers: {
        Nome: `${L1}arco`,
        Cidade: `${L1}uanda`,
        Animal: `${L1}eão`,
        Cor: `${L1}zul`,
      },
    });
    assert.equal(turn1.roundScore, 40);
    assert.equal(turn1.hasMoreRounds, true);

    const L2 = turn1.nextLetter!;
    const turn2 = submitSoloTurn({
      store,
      uid: 'user-verify-1',
      matchId: session.matchId,
      round: 2,
      answers: {
        Nome: `${L2}aria`,
        Cidade: `${L2}obito`,
      },
    });
    assert.equal(turn2.roundScore, 20);
    assert.equal(turn2.totalScore, 60);
    assert.equal(turn2.hasMoreRounds, false);

    const completed = finishSoloSession({
      store,
      uid: 'user-verify-1',
      playerName: 'AngolaPrime',
      matchId: session.matchId,
    });
    assert.equal(completed.participants['user-verify-1']?.score, 60);

    const normalAttest = attestVerifiedMatch({
      store,
      uid: 'user-verify-1',
      matchId: session.matchId,
      claimedScore: 60,
      claimedDidWin: true,
      claimedRoundCount: 2,
      claimedOnline: false,
    });
    assert.equal(normalAttest.anomalous, false);
    assert.equal(normalAttest.attestation.validatedScore, 60);
    assert.ok((normalAttest.attestation.coinsReward ?? 0) >= 10);
    assert.equal(typeof normalAttest.attestation.ratingDelta, 'number');
    assert.equal(typeof normalAttest.attestation.reputationDelta, 'number');
    assert.ok((normalAttest.attestation.reputationDelta ?? 0) >= 5 && (normalAttest.attestation.reputationDelta ?? 0) <= 25);
    assert.equal(verifyMatchAttestation('user-verify-1', normalAttest.attestation), true);
    assert.equal(verifyMatchAttestation('other-user', normalAttest.attestation), false);

    // 3c. Loja Prime shop attestation rejects insufficient coins, signs valid purchases, and records economy ledger
    assert.throws(
      () =>
        attestShopPurchase({
          store,
          uid: 'user-verify-1',
          itemId: 'shop_avatar_kwanza_hawk',
          reportedCoins: 20,
          unlockedCosmetics: [],
        }),
      /Moedas Ulevo insuficientes/,
    );
    const shopAttest = attestShopPurchase({
      store,
      uid: 'user-verify-1',
      itemId: 'shop_avatar_kwanza_hawk',
      reportedCoins: 300,
      unlockedCosmetics: [],
    });
    assert.equal(shopAttest.ok, true);
    assert.equal(typeof shopAttest.claimId, 'string');
    assert.equal(shopAttest.claimId, shopAttest.attestation.claimId);
    assert.equal(shopAttest.attestation.priceCoins, 180);
    assert.equal(shopAttest.attestation.cosmeticId, 'kwanza_hawk');
    assert.equal(verifyShopPurchaseAttestation('user-verify-1', shopAttest.attestation), true);
    assert.equal(verifyShopPurchaseAttestation('other-user', shopAttest.attestation), false);
    assert.equal(
      verifyShopPurchaseAttestation('user-verify-1', {
        ...shopAttest.attestation,
        signature: 'ZZZ_NOT_HEX',
      }),
      false,
    );
    assert.equal(
      verifyShopPurchaseAttestation('user-verify-1', {
        ...shopAttest.attestation,
        nonce: 'bad-nonce',
      }),
      false,
    );
    assert.equal(
      verifyShopPurchaseAttestation('user-verify-1', {
        ...shopAttest.attestation,
        issuedAt: Date.now() - 20 * 60_000,
      }),
      false,
    );
    assert.equal(verifyEconomyReceipt('user-verify-1', 'shop', shopAttest.attestation), true);
    assert.equal(verifyEconomyReceipt('user-verify-1', 'match', shopAttest.attestation), false);
    const ledger = store.getEconomyLedger('user-verify-1');
    assert.ok(ledger.length >= 2);
    assert.ok(ledger.some((tx) => tx.kind === 'purchase' && tx.itemId === 'shop_avatar_kwanza_hawk' && tx.coinsDelta === -180));
    assert.ok(ledger.some((tx) => tx.kind === 'match_reward' && tx.verified === true));

    // 4. Admin endpoints reject unauthenticated and forged bearer tokens
    const adminMeNoAuth = await fetch(`${baseUrl}/api/admin/me`);
    assert.equal(adminMeNoAuth.status, 200);
    assert.deepEqual(await adminMeNoAuth.json(), { isAdmin: false, role: null, permissions: [] });

    const adminNoAuth = await fetch(`${baseUrl}/api/admin/metrics`);
    assert.equal(adminNoAuth.status, 403);

    const adminRolesNoAuth = await fetch(`${baseUrl}/api/admin/roles`);
    assert.equal(adminRolesNoAuth.status, 403);

    const adminCloseNoAuth = await fetch(`${baseUrl}/api/admin/rooms/ABC123/close`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'test' }),
    });
    assert.equal(adminCloseNoAuth.status, 403);

    const adminForged = await fetch(`${baseUrl}/api/admin/metrics`, {
      headers: { Authorization: 'Bearer invalid.forged.jwt' },
    });
    assert.equal(adminForged.status, 403);

    // 5. AI status endpoint reports configured=false and telemetry without exposing secrets
    const aiStatusResp = await fetch(`${baseUrl}/api/ai/status`);
    assert.equal(aiStatusResp.status, 200);
    const aiStatus = (await aiStatusResp.json()) as {
      configured: boolean;
      setupHint: string | null;
      telemetry: { cacheSize: number };
    };
    assert.equal(aiStatus.configured, false);
    assert.ok(aiStatus.setupHint && aiStatus.setupHint.includes('GEMINI_API_KEY'));
    assert.equal(typeof aiStatus.telemetry.cacheSize, 'number');

    // 6. All 8 /api/ai/* routes fail cleanly with 503 AI_KEY_MISSING when GEMINI_API_KEY is missing/placeholder
    for (const [route, body] of [
      ['/api/ai/suggest-categories', { theme: 'Angola', language: 'pt-AO', count: 6 }],
      ['/api/ai/validate-round', { letter: 'L', language: 'pt-AO', entries: [{ category: 'Cidade', answer: 'Luanda' }] }],
      ['/api/ai/generate-challenge', { language: 'pt-AO', focus: 'Cultura' }],
      ['/api/ai/moderate', { text: 'Boa partida a todos!' }],
      ['/api/ai/coach-hint', { category: 'Cidade', letter: 'L', language: 'pt-AO', personality: 'angolan_mentor' }],
      ['/api/ai/explain-word', { word: 'Luanda', category: 'Cidade', letter: 'L', language: 'pt-AO' }],
      ['/api/ai/adaptive-training', { weakCategories: ['Animal'], recentAccuracy: 55, language: 'pt-AO' }],
      ['/api/ai/match-debrief', { mode: 'training', score: 80, roundCount: 3, didWin: true, language: 'pt-AO' }],
    ] as const) {
      const aiResp = await fetch(`${baseUrl}${route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      assert.equal(aiResp.status, 503, `Expected 503 for ${route} without GEMINI_API_KEY`);
      const errJson = (await aiResp.json()) as { code?: string };
      assert.equal(errJson.code, 'AI_KEY_MISSING');
    }

    // 7. Validation checks return 400 on missing required fields
    const badValidate = await fetch(`${baseUrl}/api/ai/validate-round`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ letter: '', language: 'pt-AO', entries: [] }),
    });
    assert.equal(badValidate.status, 400);

    const badCoach = await fetch(`${baseUrl}/api/ai/coach-hint`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ category: '', letter: '' }),
    });
    assert.equal(badCoach.status, 400);

    const badBotRound = await fetch(`${baseUrl}/api/ai/bot-round`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ letter: '', categories: [] }),
    });
    assert.equal(badBotRound.status, 400);

    const botRoundResp = await fetch(`${baseUrl}/api/ai/bot-round`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        letter: 'L',
        categories: ['Nome', 'Cidade', 'Animal', 'Comida'],
        language: 'pt-AO',
        botDifficulty: 'pro',
        botPersonality: 'professor_angola',
        matchMemory: {
          round: 2,
          previousBotWords: ['Luanda', 'Leão'],
          botScore: 25,
          playerScore: 40,
        },
      }),
    });
    assert.equal(botRoundResp.status, 200);
    const botRoundJson = (await botRoundResp.json()) as {
      botRound?: {
        letter: string;
        source: string;
        difficulty: string;
        personality?: string;
        memoryAvoidedCount?: number;
        answers: Record<string, string>;
      };
    };
    assert.equal(botRoundJson.botRound?.letter, 'L');
    assert.equal(botRoundJson.botRound?.difficulty, 'pro');
    assert.equal(botRoundJson.botRound?.personality, 'professor_angola');
    assert.equal(botRoundJson.botRound?.source, 'deterministic');
    assert.equal(botRoundJson.botRound?.memoryAvoidedCount, 2);
    assert.ok(Object.values(botRoundJson.botRound?.answers || {}).some((v) => v.length > 0));
    assert.notEqual(botRoundJson.botRound?.answers?.Cidade, 'Luanda');

    const botAnalysisResp = await fetch(`${baseUrl}/api/ai/bot-analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: 'pt-AO',
        botDifficulty: 'pro',
        botPersonality: 'professor_angola',
        playerScore: 95,
        botScore: 80,
        roundsPlayed: 3,
        strongCategories: ['Cidade'],
        weakCategories: ['Comida'],
      }),
    });
    assert.equal(botAnalysisResp.status, 200);
    const botAnalysisJson = (await botAnalysisResp.json()) as {
      analysis?: {
        headline: string;
        comparisonSummary: string;
        tacticalTip: string;
        source: string;
      };
    };
    assert.ok(botAnalysisJson.analysis?.headline);
    assert.ok(botAnalysisJson.analysis?.comparisonSummary);
    assert.ok(botAnalysisJson.analysis?.tacticalTip);
    assert.equal(botAnalysisJson.analysis?.source, 'deterministic');

    const badAssistant = await fetch(`${baseUrl}/api/ai/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'a' }),
    });
    assert.equal(badAssistant.status, 400);

    const assistantResp = await fetch(`${baseUrl}/api/ai/assistant`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Como funcionam as ligas e a pontuação no ULEVO STOP?',
        language: 'pt-AO',
        modeContext: 'national_championship',
      }),
    });
    assert.equal(assistantResp.status, 200);
    const assistantJson = (await assistantResp.json()) as {
      assistant?: { answer: string; quickTips: string[]; source: string };
    };
    assert.ok(assistantJson.assistant?.answer && assistantJson.assistant.answer.length > 10);
    assert.ok(Array.isArray(assistantJson.assistant?.quickTips) && assistantJson.assistant.quickTips.length > 0);
    assert.equal(assistantJson.assistant?.source, 'deterministic');

    // 8. Rate limiter on /api/ai/* triggers 429 after 20 requests within 60s
    let got429 = false;
    for (let i = 0; i < 20; i++) {
      const r = await fetch(`${baseUrl}/api/ai/moderate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'ok' }),
      });
      if (r.status === 429) {
        got429 = true;
        break;
      }
    }
    assert.equal(got429, true, 'Expected HTTP 429 rate limit on /api/ai/*');

    // 9. Project ZIP download excludes secrets/runtime artifacts while keeping source, Firebase configs & .env.example
    const zipResp = await fetch(`${baseUrl}/api/project-zip`);
    assert.equal(zipResp.status, 200);
    assert.equal(zipResp.headers.get('content-type'), 'application/zip');
    const buf = Buffer.from(await zipResp.arrayBuffer());
    const zip = await JSZip.loadAsync(buf);
    const names = Object.keys(zip.files);
    assert.ok(names.includes('package.json'));
    assert.ok(names.includes('server.ts'));
    assert.ok(names.includes('firestore.rules'));
    assert.ok(names.includes('firestore.indexes.json'));
    assert.ok(names.includes('firebase.json'));
    assert.ok(names.includes('.firebaserc'));
    assert.ok(names.includes('.env.example'));
    assert.equal(
      names.some(
        (n) =>
          n === '.env' ||
          n === '.env.local' ||
          n === 'DRAFT_firestore.rules' ||
          n.startsWith('node_modules/') ||
          n.startsWith('.runtime-state/') ||
          n.startsWith('dist/') ||
          n.endsWith('.pem') ||
          n.endsWith('.p12') ||
          n.endsWith('.key') ||
          n.endsWith('.sqlite') ||
          n.endsWith('.db') ||
          n.endsWith('.log'),
      ),
      false,
    );
  } finally {
    if (prevGeminiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevGeminiKey;
    if (prevSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSessionSecret;
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
  }
});

test('AI engine exposes global consumption budget telemetry and respects env overrides', () => {
  const prevMin = process.env.AI_MAX_CALLS_PER_MINUTE;
  const prevDay = process.env.AI_MAX_CALLS_PER_DAY;
  try {
    process.env.AI_MAX_CALLS_PER_MINUTE = '42';
    process.env.AI_MAX_CALLS_PER_DAY = '777';
    const snap = getAiTelemetry();
    assert.equal(snap.budget.minuteLimit, 42);
    assert.equal(snap.budget.dayLimit, 777);
    assert.equal(typeof snap.budget.minuteUsed, 'number');
    assert.equal(typeof snap.budget.dayUsed, 'number');
    assert.equal(typeof snap.budgetBlocked, 'number');
  } finally {
    if (prevMin === undefined) delete process.env.AI_MAX_CALLS_PER_MINUTE;
    else process.env.AI_MAX_CALLS_PER_MINUTE = prevMin;
    if (prevDay === undefined) delete process.env.AI_MAX_CALLS_PER_DAY;
    else process.env.AI_MAX_CALLS_PER_DAY = prevDay;
  }
});

test('ULEVO 6.10.0 exposes /api/health/live, /api/health/ready draining state, and handles malformed JSON safely', async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'probe-test-secret-with-strong-entropy-1234567890';
  const { httpServer, stateStore, markShuttingDown } = await createAppServer({
    skipStatic: true,
    ephemeralState: true,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  try {
    const liveResp = await fetch(`${baseUrl}/api/health/live`);
    assert.equal(liveResp.status, 200);
    const liveJson = (await liveResp.json()) as { status: string; version: string };
    assert.equal(liveJson.status, 'alive');
    assert.equal(liveJson.version, '6.10.0');

    const readyResp = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(readyResp.status, 200);
    const readyJson = (await readyResp.json()) as { status: string; ok: boolean };
    assert.equal(readyJson.ok, true);
    assert.equal(readyJson.status, 'ready');

    const badJsonResp = await fetch(`${baseUrl}/api/ai/moderate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"text": broken',
    });
    assert.equal(badJsonResp.status, 400);
    const badText = await badJsonResp.text();
    assert.equal(/SyntaxError:|at JSON\.parse|node_modules/i.test(badText), false);

    // Simulate SIGTERM drain
    markShuttingDown();
    const drainResp = await fetch(`${baseUrl}/api/health/ready`);
    assert.equal(drainResp.status, 503);
    const drainJson = (await drainResp.json()) as { status: string; shuttingDown: boolean };
    assert.equal(drainJson.status, 'draining');
    assert.equal(drainJson.shuttingDown, true);
  } finally {
    await stateStore.dispose();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  }
});

test('ULEVO 6.10.0 POST /api/economy/verify-receipt rejects unauthenticated requests and validates HMAC receipts', async () => {
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'verify-receipt-secret-with-strong-entropy-1234567890';
  const authUid = 'user-receipt-check-610';
  const fakeVerifier = async (authHeader?: string) => {
    if (authHeader === 'Bearer valid-token-610') {
      return { localId: authUid, email: 'player@ulevo.ao', emailVerified: true };
    }
    return null;
  };
  const { httpServer, stateStore } = await createAppServer({
    skipStatic: true,
    ephemeralState: true,
    tokenVerifier: fakeVerifier,
  });
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const baseUrl = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}`;
  try {
    // 1. Unauthenticated -> 401
    const unauthResp = await fetch(`${baseUrl}/api/economy/verify-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: 'shop', attestation: {} }),
    });
    assert.equal(unauthResp.status, 401);

    // 2. Invalid kind -> 400
    const badKindResp = await fetch(`${baseUrl}/api/economy/verify-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token-610' },
      body: JSON.stringify({ kind: 'invalid', attestation: {} }),
    });
    assert.equal(badKindResp.status, 400);

    // 3. Issue a genuine shop purchase receipt via API -> returns top-level claimId
    const purchaseResp = await fetch(`${baseUrl}/api/shop/purchase`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token-610' },
      body: JSON.stringify({
        itemId: 'shop_avatar_kwanza_hawk',
        currentCoins: 500,
        unlockedCosmetics: [],
      }),
    });
    assert.equal(purchaseResp.status, 200);
    const purchaseJson = (await purchaseResp.json()) as {
      ok: boolean;
      claimId?: string;
      attestation: Record<string, unknown>;
    };
    assert.equal(purchaseJson.ok, true);
    assert.equal(typeof purchaseJson.claimId, 'string');
    assert.equal(purchaseJson.claimId, purchaseJson.attestation.claimId);

    // 4. Genuine receipt verifies true
    const validResp = await fetch(`${baseUrl}/api/economy/verify-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token-610' },
      body: JSON.stringify({ kind: 'shop', attestation: purchaseJson.attestation }),
    });
    assert.equal(validResp.status, 200);
    assert.deepEqual(await validResp.json(), { ok: true, kind: 'shop', valid: true });

    // 5. Tampered signature or expired issuedAt verifies false
    const tamperedResp = await fetch(`${baseUrl}/api/economy/verify-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token-610' },
      body: JSON.stringify({
        kind: 'shop',
        attestation: { ...purchaseJson.attestation, priceCoins: 1 },
      }),
    });
    assert.equal(tamperedResp.status, 200);
    assert.deepEqual(await tamperedResp.json(), { ok: true, kind: 'shop', valid: false });

    const expiredResp = await fetch(`${baseUrl}/api/economy/verify-receipt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer valid-token-610' },
      body: JSON.stringify({
        kind: 'shop',
        attestation: { ...purchaseJson.attestation, issuedAt: Date.now() - 20 * 60_000 },
      }),
    });
    assert.equal(expiredResp.status, 200);
    assert.deepEqual(await expiredResp.json(), { ok: true, kind: 'shop', valid: false });
  } finally {
    await stateStore.dispose();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    if (prevSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = prevSecret;
  }
});
