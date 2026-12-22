import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  CATEGORY_PACKS,
  MISSIONS_CATALOG,
  MODE_PRESETS,
  SHOP_CATALOG,
  getMissionPeriodKey,
  isPlausibleWord,
  pickRoundLetter,
  startsWithDrawnLetter,
} from '../shared/gameEngine.ts';
import type {
  DifficultyMode,
  GameMode,
  MatchAttestation,
  MissionClaimAttestation,
  ShopPurchaseAttestation,
  ShopTransactionRecord,
} from '../shared/gameTypes.ts';
import type { CompletedMatchRecord, ServerStateStore, SoloSessionRecord } from './stateStore.ts';

const PLACEHOLDER_SECRETS = new Set([
  'my_session_secret',
  'changeme',
  'secret',
  'dev-secret',
  'ulevo-dev-secret',
  'your_password',
  'password',
  'password_real',
  'upstash_password',
]);

const PLACEHOLDER_SECRET_SUBSTRINGS = [
  'my_session_secret',
  'changeme',
  'dev-secret',
  'ulevo-dev-secret',
  'your_secret',
  'your_password',
  'password_real',
  'upstash_password',
  'placeholder',
];

function isPlaceholderSecret(value: string): boolean {
  const trimmed = value.trim();
  const lower = trimmed.toLowerCase();
  if (!lower) return true;
  if (PLACEHOLDER_SECRETS.has(lower)) return true;
  if (PLACEHOLDER_SECRET_SUBSTRINGS.some((token) => lower.includes(token))) return true;
  if (/<[^>]+>/.test(trimmed)) return true;
  return false;
}

let cachedDevKey: string | null = null;
let runtimeAutoSecret: string | null = null;

export function setRuntimeSessionSecret(secret: string): void {
  const trimmed = secret.trim();
  if (trimmed.length >= 32 && !isPlaceholderSecret(trimmed) && new Set(trimmed).size >= 8) {
    runtimeAutoSecret = trimmed;
  }
}

export function getRuntimeSessionSecret(): string | null {
  return runtimeAutoSecret;
}

export function validateProductionSecurityConfig(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.SESSION_SECRET?.trim() || '';
  if (env.NODE_ENV === 'production') {
    const lowEntropy = new Set(secret).size < 8;
    if (!secret || secret.length < 32 || isPlaceholderSecret(secret) || lowEntropy) {
      throw new AntiCheatValidationError(
        'SESSION_SECRET persistente e aleatória (mínimo 32 caracteres) é obrigatória em produção.',
        500,
      );
    }
  }
  return secret;
}

export function getAttestationKey(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.SESSION_SECRET?.trim() || '';
  if (raw && raw.length >= 32 && !isPlaceholderSecret(raw) && new Set(raw).size >= 8) {
    return raw;
  }
  if (runtimeAutoSecret) {
    return runtimeAutoSecret;
  }
  validateProductionSecurityConfig(env);
  if (cachedDevKey) return cachedDevKey;

  const devKeyPath = path.resolve(process.cwd(), '.runtime-state', 'dev-session.key');
  try {
    if (fs.existsSync(devKeyPath)) {
      const saved = fs.readFileSync(devKeyPath, 'utf-8').trim();
      if (saved.length >= 32) {
        cachedDevKey = saved;
        return saved;
      }
    }
    fs.mkdirSync(path.dirname(devKeyPath), { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(devKeyPath, generated, { mode: 0o600 });
    cachedDevKey = generated;
    return generated;
  } catch {
    cachedDevKey = crypto.randomBytes(32).toString('hex');
    return cachedDevKey;
  }
}

const uidAttestTimestamps = new Map<string, number[]>();

export interface AttestVerifiedMatchInput {
  store: ServerStateStore;
  uid: string;
  matchId: string;
  claimedScore?: unknown;
  claimedDidWin?: unknown;
  claimedRoundCount?: unknown;
  claimedOnline?: unknown;
}

export interface AttestationOutcome {
  ok: true;
  attestation: MatchAttestation;
  claimId: string;
  anomalous: boolean;
  seasonXp: number;
  matchSummary: {
    matchId: string;
    roomCode: string;
    mode: GameMode;
    roundCount: number;
    categories: string[];
    winnerUid: string | null;
    winnerName: string;
    playerUids: string[];
    standingsSummary: Array<{ name: string; score: number }>;
  };
}

export class AntiCheatValidationError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = 'AntiCheatValidationError';
    this.statusCode = statusCode;
  }
}

const MATCH_ID_RE = /^(mp|solo)_[a-zA-Z0-9_-]{6,100}$/;

export function attestVerifiedMatch(input: AttestVerifiedMatchInput): AttestationOutcome {
  const matchId = String(input.matchId || '').trim();
  if (!MATCH_ID_RE.test(matchId)) {
    throw new AntiCheatValidationError(
      'Identificador de partida (matchId) inválido ou ausente.',
      400,
    );
  }

  const match = input.store.getCompletedMatch(matchId);
  if (!match) {
    throw new AntiCheatValidationError(
      'Partida não encontrada ou ainda não finalizada no servidor.',
      404,
    );
  }

  const participant = match.participants[input.uid];
  if (!participant || participant.isSpectator) {
    throw new AntiCheatValidationError(
      'Apenas participantes reais desta partida podem obter atestado de XP.',
      403,
    );
  }

  const replayKey = `${matchId}:${input.uid}`;
  if (input.store.hasConsumedAttestation(replayKey)) {
    throw new AntiCheatValidationError(
      'Atestado desta partida já foi emitido (protecção contra repetição).',
      409,
    );
  }

  const now = Date.now();
  const recent = (uidAttestTimestamps.get(input.uid) || []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 20) {
    throw new AntiCheatValidationError(
      'Demasiadas partidas registadas em pouco tempo. Aguarda alguns minutos.',
      429,
    );
  }
  recent.push(now);
  uidAttestTimestamps.set(input.uid, recent);

  const preset = MODE_PRESETS[match.mode];
  if (!preset) {
    throw new AntiCheatValidationError('Modo de jogo inválido no registo da partida.', 400);
  }

  // Never trust client-provided score/win/rounds/multiplayer flags.
  // Log an anomaly if client payload attempted to claim different values.
  const spoofAttempt =
    (input.claimedScore !== undefined && Number(input.claimedScore) > participant.score + 5) ||
    (input.claimedDidWin !== undefined && Boolean(input.claimedDidWin) && !participant.didWin) ||
    (input.claimedRoundCount !== undefined && Number(input.claimedRoundCount) > match.roundCount) ||
    (input.claimedOnline !== undefined &&
      Boolean(input.claimedOnline) &&
      !match.isOnlineMultiplayer);

  const safeRounds = Math.max(1, Math.min(30, Math.floor(match.roundCount || 1)));
  const safeCats = Math.max(1, Math.min(20, Math.floor(match.categoryCount || 8)));
  const maxPerRound = safeCats * preset.uniquePoints + preset.stopBonus + 24;
  const maxPlausibleScore = safeRounds * maxPerRound;

  const validatedScore = Math.max(0, Math.min(Math.floor(participant.score), maxPlausibleScore));
  const modeMultiplier = match.isOnlineMultiplayer ? 1.25 : 1.0;
  const winBonus = participant.didWin ? (match.isOnlineMultiplayer ? 110 : 75) : 30;
  const computedXp = Math.max(
    25,
    Math.min(1800, Math.round(validatedScore * 1.35 * modeMultiplier) + winBonus),
  );
  const validatedXp = spoofAttempt ? Math.min(computedXp, 150) : computedXp;
  const seasonXp = spoofAttempt ? 40 : Math.max(20, Math.round(validatedXp * 0.85));
  const coinsReward = spoofAttempt
    ? 5
    : Math.max(
        10,
        Math.min(
          250,
          Math.round(validatedScore * 0.35 * modeMultiplier) + (participant.didWin ? 35 : 12),
        ),
      );
  const ratingDelta = spoofAttempt
    ? 0
    : match.isOnlineMultiplayer
      ? participant.didWin
        ? 24
        : -8
      : validatedScore >= 80
        ? 6
        : 0;
  const reputationDelta = spoofAttempt
    ? -12
    : Math.min(25, 5 + (participant.didWin ? 8 : 0) + (participant.isMvp ? 4 : 0));

  const nonce = crypto.randomBytes(12).toString('hex');
  const payload: Omit<MatchAttestation, 'signature'> = {
    matchId,
    roomCode: String(match.roomCode || 'LOCAL').slice(0, 24),
    mode: match.mode,
    validatedScore,
    validatedXp,
    coinsReward,
    reputationDelta,
    ratingDelta,
    didWin: Boolean(participant.didWin),
    isMvp: Boolean(participant.isMvp),
    validWords: Math.max(0, Math.round(participant.validWords || 0)),
    uniqueWords: Math.max(0, Math.round(participant.uniqueWords || 0)),
    stopsTriggered: Math.max(0, Math.round(participant.stopsTriggered || 0)),
    bestRoundScore: Math.max(0, Math.round(participant.bestRoundScore || 0)),
    roundCount: safeRounds,
    issuedAt: now,
    nonce,
  };

  const signature = crypto
    .createHmac('sha256', getAttestationKey())
    .update(`${input.uid}:${JSON.stringify(payload)}`)
    .digest('hex');

  input.store.markAttestationConsumed(replayKey);
  input.store.recordEconomyTransaction(input.uid, {
    id: `tx_match_${matchId}_${input.uid}`.slice(0, 100),
    kind: 'match_reward',
    label: `Partida ${match.mode} (${match.roomCode})`,
    coinsDelta: coinsReward,
    verified: true,
    createdAt: now,
  });

  if (spoofAttempt) {
    input.store.appendSecurityEvent(
      input.uid,
      'CLIENT_SCORE_SPOOF_IGNORED',
      `Client spoof on ${matchId} ignored; server score=${participant.score}, win=${participant.didWin}`,
    );
  }

  return {
    ok: true,
    anomalous: spoofAttempt,
    seasonXp,
    claimId: `${matchId}_${input.uid}`,
    attestation: {
      ...payload,
      signature,
    },
    matchSummary: {
      matchId,
      roomCode: match.roomCode,
      mode: match.mode,
      roundCount: safeRounds,
      categories: match.categories.slice(0, 20),
      winnerUid: match.winnerUids[0] || input.uid,
      winnerName: match.winnerName,
      playerUids: Array.from(new Set(Object.keys(match.participants))).slice(0, 12),
      standingsSummary: match.standingsSummary.slice(0, 12).map((s) => ({
        name: s.name.slice(0, 24),
        score: Math.max(0, Math.round(s.score)),
      })),
    },
  };
}

const HEX_64_RE = /^[a-f0-9]{64}$/;
const HEX_24_RE = /^[a-f0-9]{24}$/;
const DEFAULT_RECEIPT_MAX_AGE_MS = 15 * 60_000;
const MAX_CLOCK_SKEW_MS = 5 * 60_000;

function safeTimingEqualHex(actual: string, expected: string): boolean {
  if (!HEX_64_RE.test(actual) || !HEX_64_RE.test(expected)) return false;
  const a = Buffer.from(actual, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function isIssuedAtValid(issuedAt: unknown, maxAgeMs = DEFAULT_RECEIPT_MAX_AGE_MS): boolean {
  if (typeof issuedAt !== 'number' || !Number.isFinite(issuedAt)) return false;
  const now = Date.now();
  if (issuedAt > now + MAX_CLOCK_SKEW_MS) return false;
  if (maxAgeMs > 0 && now - issuedAt > maxAgeMs) return false;
  return true;
}

export function verifyMatchAttestation(
  uid: string,
  attestation: MatchAttestation,
  options?: { maxAgeMs?: number },
): boolean {
  if (
    !attestation?.signature ||
    !attestation?.nonce ||
    !HEX_24_RE.test(attestation.nonce) ||
    !attestation?.matchId ||
    !isIssuedAtValid(attestation.issuedAt, options?.maxAgeMs)
  ) {
    return false;
  }
  const { signature, ...rest } = attestation;
  const expected = crypto
    .createHmac('sha256', getAttestationKey())
    .update(`${uid}:${JSON.stringify(rest)}`)
    .digest('hex');
  return safeTimingEqualHex(signature, expected);
}

export interface MissionProgressStatus {
  id: string;
  cadence: 'daily' | 'weekly';
  periodKey: string;
  target: number;
  progress: number;
  completed: boolean;
  claimed: boolean;
  xpReward: number;
}

function computeMissionProgressValue(
  metric: (typeof MISSIONS_CATALOG)[number]['metric'],
  cadence: 'daily' | 'weekly',
  record: ReturnType<ServerStateStore['getUserMissionProgress']>,
): number {
  switch (metric) {
    case 'daily_mode':
      return record.dailyChallengeDone ? 1 : 0;
    case 'games':
      return cadence === 'daily' ? record.dailyGames : record.weeklyGames;
    case 'weekly_games':
      return record.weeklyGames;
    case 'wins':
      return record.weeklyWins;
    case 'high_score':
      return cadence === 'daily' ? record.dailyBestScore : record.weeklyBestScore;
    case 'mvp':
      return record.weeklyMvps;
    default:
      return 0;
  }
}

export function getMissionProgressSummary(
  store: ServerStateStore,
  uid: string,
): {
  dailyDate: string;
  weekKey: string;
  missions: MissionProgressStatus[];
} {
  const nowDate = new Date();
  const stats = store.getUserMissionProgress(uid, nowDate);
  const missions: MissionProgressStatus[] = MISSIONS_CATALOG.map((m) => {
    const periodKey = getMissionPeriodKey(m.cadence, nowDate);
    const progress = computeMissionProgressValue(m.metric, m.cadence, stats);
    const replayKey = `mission:${m.id}:${periodKey}:${uid}`;
    return {
      id: m.id,
      cadence: m.cadence,
      periodKey,
      target: m.target,
      progress,
      completed: progress >= m.target,
      claimed: store.hasConsumedMissionClaim(replayKey),
      xpReward: m.xpReward,
    };
  });
  return {
    dailyDate: stats.dailyDate,
    weekKey: stats.weekKey,
    missions,
  };
}

export function claimVerifiedMission(input: {
  store: ServerStateStore;
  uid: string;
  missionId: string;
}): {
  ok: true;
  claimId: string;
  attestation: MissionClaimAttestation;
} {
  const missionId = String(input.missionId || '').trim();
  const mission = MISSIONS_CATALOG.find((m) => m.id === missionId);
  if (!mission) {
    throw new AntiCheatValidationError('Missão desconhecida.', 400);
  }

  const nowDate = new Date();
  const periodKey = getMissionPeriodKey(mission.cadence, nowDate);
  const replayKey = `mission:${mission.id}:${periodKey}:${input.uid}`;
  if (input.store.hasConsumedMissionClaim(replayKey)) {
    throw new AntiCheatValidationError(
      'Recompensa desta missão já foi resgatada neste período.',
      409,
    );
  }

  const stats = input.store.getUserMissionProgress(input.uid, nowDate);
  const progress = computeMissionProgressValue(mission.metric, mission.cadence, stats);
  if (progress < mission.target) {
    throw new AntiCheatValidationError(
      `Missão ainda incompleta (${progress}/${mission.target}).`,
      400,
    );
  }

  const now = Date.now();
  const nonce = crypto.randomBytes(12).toString('hex');
  const rewardCoins = Math.max(15, Math.min(120, Math.round(mission.xpReward * 0.25)));
  const payload: Omit<MissionClaimAttestation, 'signature'> = {
    missionId: mission.id,
    periodKey,
    cadence: mission.cadence,
    rewardXp: mission.xpReward,
    seasonXp: Math.round(mission.xpReward * 0.85),
    rewardCoins,
    issuedAt: now,
    nonce,
  };
  const signature = crypto
    .createHmac('sha256', getAttestationKey())
    .update(`${input.uid}:${JSON.stringify(payload)}`)
    .digest('hex');

  input.store.markMissionClaimConsumed(replayKey);
  input.store.recordEconomyTransaction(input.uid, {
    id: `tx_mission_${mission.id}_${periodKey}_${input.uid}`.slice(0, 100),
    kind: 'mission_reward',
    label: `Missão: ${mission.title['pt-AO']}`,
    coinsDelta: rewardCoins,
    verified: true,
    createdAt: now,
  });

  return {
    ok: true,
    claimId: `${mission.id}_${periodKey}_${input.uid}`,
    attestation: {
      ...payload,
      signature,
    },
  };
}

export function verifyMissionAttestation(
  uid: string,
  attestation: MissionClaimAttestation,
  options?: { maxAgeMs?: number },
): boolean {
  if (
    !attestation?.signature ||
    !attestation?.nonce ||
    !HEX_24_RE.test(attestation.nonce) ||
    !attestation?.missionId ||
    !isIssuedAtValid(attestation.issuedAt, options?.maxAgeMs)
  ) {
    return false;
  }
  const { signature, ...rest } = attestation;
  const expected = crypto
    .createHmac('sha256', getAttestationKey())
    .update(`${uid}:${JSON.stringify(rest)}`)
    .digest('hex');
  return safeTimingEqualHex(signature, expected);
}

export function attestShopPurchase(input: {
  store: ServerStateStore;
  uid: string;
  itemId: string;
  reportedCoins?: unknown;
  unlockedCosmetics?: unknown;
}): {
  ok: true;
  claimId: string;
  attestation: ShopPurchaseAttestation;
} {
  const itemId = String(input.itemId || '').trim();
  const item = SHOP_CATALOG.find((entry) => entry.id === itemId);
  if (!item) {
    throw new AntiCheatValidationError('Artigo da Loja Prime inválido ou indisponível.', 400);
  }

  const unlocked = Array.isArray(input.unlockedCosmetics)
    ? input.unlockedCosmetics
        .slice(0, 60)
        .map((x) => String(x || '').trim().slice(0, 64))
        .filter(Boolean)
    : [];
  if (unlocked.includes(item.cosmeticId)) {
    throw new AntiCheatValidationError('Este item já está desbloqueado na tua conta.', 409);
  }

  const rawCoins = Number(input.reportedCoins ?? 0);
  const coins = Number.isInteger(rawCoins) && rawCoins >= 0 && rawCoins <= 10_000_000 ? rawCoins : -1;
  if (coins < item.priceCoins) {
    throw new AntiCheatValidationError(
      `Moedas Ulevo insuficientes (${Math.max(0, coins)}/${item.priceCoins}).`,
      400,
    );
  }

  const replayKey = `shop:${item.id}:${input.uid}`;
  if (input.store.hasConsumedShopClaim(replayKey)) {
    throw new AntiCheatValidationError('Este artigo já foi adquirido nesta conta.', 409);
  }

  const now = Date.now();
  const nonce = crypto.randomBytes(12).toString('hex');
  const claimId = `shop_${item.id}_${nonce.slice(0, 12)}_${input.uid}`.slice(0, 120);
  const payload: Omit<ShopPurchaseAttestation, 'signature'> = {
    claimId,
    itemId: item.id,
    cosmeticId: item.cosmeticId,
    category: item.category,
    priceCoins: item.priceCoins,
    issuedAt: now,
    nonce,
  };

  const signature = crypto
    .createHmac('sha256', getAttestationKey())
    .update(`${input.uid}:${JSON.stringify(payload)}`)
    .digest('hex');

  input.store.markShopClaimConsumed(replayKey);
  input.store.recordEconomyTransaction(input.uid, {
    id: claimId,
    kind: 'purchase',
    itemId: item.id,
    label: item.name['pt-AO'],
    coinsDelta: -item.priceCoins,
    balanceAfter: coins - item.priceCoins,
    verified: true,
    createdAt: now,
  });
  input.store.appendServerLog(
    'info',
    'loja_prime',
    `Shop purchase attested uid=${input.uid} item=${item.id} price=${item.priceCoins}`,
  );

  return {
    ok: true,
    claimId,
    attestation: {
      ...payload,
      signature,
    },
  };
}

export function getUserEconomyHistory(store: ServerStateStore, uid: string): ShopTransactionRecord[] {
  return store.getEconomyLedger(uid);
}

export function verifyShopPurchaseAttestation(
  uid: string,
  attestation: ShopPurchaseAttestation,
  options?: { maxAgeMs?: number },
): boolean {
  if (
    !attestation?.signature ||
    !attestation?.nonce ||
    !HEX_24_RE.test(attestation.nonce) ||
    !attestation?.itemId ||
    !attestation?.claimId ||
    !isIssuedAtValid(attestation.issuedAt, options?.maxAgeMs)
  ) {
    return false;
  }
  const { signature, ...rest } = attestation;
  const expected = crypto
    .createHmac('sha256', getAttestationKey())
    .update(`${uid}:${JSON.stringify(rest)}`)
    .digest('hex');
  return safeTimingEqualHex(signature, expected);
}

export function verifyEconomyReceipt(
  uid: string,
  kind: 'match' | 'mission' | 'shop',
  attestation: unknown,
): boolean {
  if (!attestation || typeof attestation !== 'object') return false;
  if (kind === 'match') return verifyMatchAttestation(uid, attestation as MatchAttestation);
  if (kind === 'mission') return verifyMissionAttestation(uid, attestation as MissionClaimAttestation);
  if (kind === 'shop') return verifyShopPurchaseAttestation(uid, attestation as ShopPurchaseAttestation);
  return false;
}

export function startSoloSession(params: {
  store: ServerStateStore;
  uid: string;
  mode: 'local' | 'training';
  categories: string[];
  difficulty: DifficultyMode;
  extendedAlphabet: boolean;
  roundLimit: number;
}): SoloSessionRecord {
  const cleanCats = params.categories
    .map((c) => String(c || '').trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 16);
  const categories = cleanCats.length > 0 ? cleanCats : CATEGORY_PACKS[0].items['pt-AO'];
  const safeLimit =
    params.roundLimit === 0 ? 15 : Math.max(1, Math.min(25, Math.floor(params.roundLimit || 5)));
  const firstLetter = pickRoundLetter([], 1, params.mode, params.extendedAlphabet);
  const now = Date.now();
  const session: SoloSessionRecord = {
    matchId: `solo_${crypto.randomUUID()}`,
    uid: params.uid,
    mode: params.mode,
    categories,
    difficulty: ['casual', 'standard', 'pro'].includes(params.difficulty)
      ? params.difficulty
      : 'standard',
    extendedAlphabet: Boolean(params.extendedAlphabet),
    roundLimit: safeLimit,
    currentRound: 1,
    currentLetter: firstLetter,
    usedLetters: [firstLetter],
    serverScore: 0,
    roundsCompleted: 0,
    validWords: 0,
    stopsTriggered: 0,
    bestRoundScore: 0,
    status: 'active',
    startedAt: now,
    lastTurnAt: now,
  };
  params.store.saveSoloSession(session);
  return session;
}

export function submitSoloTurn(params: {
  store: ServerStateStore;
  uid: string;
  matchId: string;
  round: number;
  answers: Record<string, string>;
}): {
  roundScore: number;
  totalScore: number;
  roundsCompleted: number;
  nextRound: number;
  nextLetter: string | null;
  hasMoreRounds: boolean;
  categoryResults: Array<{ category: string; answer: string; points: number }>;
} {
  const session = params.store.getSoloSession(params.matchId);
  if (!session) {
    throw new AntiCheatValidationError('Sessão solo não encontrada.', 404);
  }
  if (session.uid !== params.uid) {
    throw new AntiCheatValidationError('Não autorizado para esta sessão.', 403);
  }
  if (session.status !== 'active' || session.roundsCompleted >= session.roundLimit) {
    throw new AntiCheatValidationError('Sessão solo já terminada.', 409);
  }
  if (params.round !== session.roundsCompleted + 1 || params.round !== session.currentRound) {
    throw new AntiCheatValidationError('Ronda inválida ou já submetida.', 409);
  }

  const categoryResults = session.categories.map((cat) => {
    const ans = String(params.answers?.[cat] || '').trim().slice(0, 60);
    const valid = Boolean(
      ans &&
        startsWithDrawnLetter(ans, session.currentLetter) &&
        isPlausibleWord(ans, session.difficulty),
    );
    return { category: cat, answer: ans, points: valid ? 10 : 0 };
  });

  const roundScore = categoryResults.reduce((acc, item) => acc + item.points, 0);
  const roundValidWords = categoryResults.filter((item) => item.points > 0).length;
  session.serverScore += roundScore;
  session.roundsCompleted += 1;
  session.validWords = (session.validWords || 0) + roundValidWords;
  session.stopsTriggered = (session.stopsTriggered || 0) + (roundValidWords > 0 ? 1 : 0);
  session.bestRoundScore = Math.max(session.bestRoundScore || 0, roundScore);
  session.lastTurnAt = Date.now();

  const hasMoreRounds = session.roundsCompleted < session.roundLimit;
  let nextLetter: string | null = null;
  if (hasMoreRounds) {
    session.currentRound += 1;
    nextLetter = pickRoundLetter(
      session.usedLetters,
      session.currentRound,
      session.mode,
      session.extendedAlphabet,
    );
    session.usedLetters.push(nextLetter);
    session.currentLetter = nextLetter;
  }

  params.store.saveSoloSession(session);
  return {
    roundScore,
    totalScore: session.serverScore,
    roundsCompleted: session.roundsCompleted,
    nextRound: session.currentRound,
    nextLetter,
    hasMoreRounds,
    categoryResults,
  };
}

export function finishSoloSession(params: {
  store: ServerStateStore;
  uid: string;
  playerName: string;
  matchId: string;
}): CompletedMatchRecord {
  const session = params.store.getSoloSession(params.matchId);
  if (!session) {
    throw new AntiCheatValidationError('Sessão solo não encontrada.', 404);
  }
  if (session.uid !== params.uid) {
    throw new AntiCheatValidationError('Não autorizado para finalizar esta sessão.', 403);
  }
  if (session.roundsCompleted < 1) {
    throw new AntiCheatValidationError(
      'Completa pelo menos 1 ronda antes de finalizar a partida.',
      400,
    );
  }

  session.status = 'match_over';
  session.lastTurnAt = Date.now();
  params.store.saveSoloSession(session);

  const safeName = String(params.playerName || 'Jogador').trim().slice(0, 32) || 'Jogador';
  const didWin = session.serverScore > 0;
  const record: CompletedMatchRecord = {
    matchId: session.matchId,
    roomCode: session.mode === 'training' ? 'TREINO-COACH' : 'LOCAL',
    mode: session.mode,
    roundCount: session.roundsCompleted,
    categoryCount: session.categories.length,
    categories: session.categories,
    isOnlineMultiplayer: false,
    endedAt: Date.now(),
    hostUid: params.uid,
    winnerUids: didWin ? [params.uid] : [],
    winnerName: safeName,
    mvp: didWin
      ? {
          playerId: params.uid,
          uid: params.uid,
          playerName: safeName,
          score: session.serverScore,
          validAnswers: session.validWords || 0,
          uniqueAnswers: session.validWords || 0,
          stopsTriggered: session.stopsTriggered || 0,
          reason: `Sessão Solo com ${session.validWords || 0} palavras válidas`,
        }
      : null,
    standingsSummary: [{ uid: params.uid, name: safeName, score: session.serverScore }],
    participants: {
      [params.uid]: {
        uid: params.uid,
        playerId: params.uid,
        name: safeName,
        score: session.serverScore,
        didWin,
        isSpectator: false,
        isMvp: didWin,
        validWords: session.validWords || 0,
        uniqueWords: session.validWords || 0,
        stopsTriggered: session.stopsTriggered || 0,
        bestRoundScore: session.bestRoundScore || 0,
      },
    },
  };

  params.store.saveCompletedMatch(record);
  return record;
}
