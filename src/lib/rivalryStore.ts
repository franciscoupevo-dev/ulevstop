import type { BotDifficulty, BotPersonalityId } from '../shared/gameTypes.ts';

export interface HeadToHeadRecord {
  opponentKey: string;
  opponentName: string;
  opponentUid?: string | null;
  isBot?: boolean;
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  currentStreak: number; // positive = win streak, negative = loss streak
  myBestScore: number;
  opponentBestScore: number;
  isRival: boolean;
  lastMode: string;
  lastPlayedAt: number;
}

export interface BotStatsSummary {
  matches: number;
  wins: number;
  losses: number;
  draws: number;
  bestPlayerScore: number;
  bestBotScore: number;
  winStreak: number;
  bestWinStreak: number;
  byDifficulty: Record<BotDifficulty, { matches: number; wins: number }>;
  lastPersonality?: BotPersonalityId;
  lastPlayedAt?: number;
}

const RIVALRY_KEY = 'ulevo_rivalries_v1';
const BOT_STATS_KEY = 'ulevo_bot_stats_v1';
const MAX_RIVALRIES = 100;

function emptyBotStats(): BotStatsSummary {
  return {
    matches: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    bestPlayerScore: 0,
    bestBotScore: 0,
    winStreak: 0,
    bestWinStreak: 0,
    byDifficulty: {
      casual: { matches: 0, wins: 0 },
      standard: { matches: 0, wins: 0 },
      pro: { matches: 0, wins: 0 },
      expert: { matches: 0, wins: 0 },
    },
  };
}

function normalizeKey(opponentName: string, opponentUid?: string | null, isBot?: boolean): string {
  if (isBot) {
    return `bot:${opponentName.trim().toLowerCase().slice(0, 48)}`;
  }
  if (opponentUid && opponentUid.trim().length >= 3) {
    return `uid:${opponentUid.trim().slice(0, 64)}`;
  }
  return `name:${opponentName.trim().toLowerCase().slice(0, 40)}`;
}

function readRivalriesRaw(): HeadToHeadRecord[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RIVALRY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((r): r is HeadToHeadRecord => Boolean(r && typeof r.opponentKey === 'string' && typeof r.opponentName === 'string'))
      .slice(0, MAX_RIVALRIES)
      .map((r) => ({
        opponentKey: String(r.opponentKey).slice(0, 80),
        opponentName: String(r.opponentName).slice(0, 48),
        opponentUid: typeof r.opponentUid === 'string' ? r.opponentUid.slice(0, 64) : null,
        isBot: Boolean(r.isBot),
        matches: Math.max(0, Math.floor(Number(r.matches) || 0)),
        wins: Math.max(0, Math.floor(Number(r.wins) || 0)),
        losses: Math.max(0, Math.floor(Number(r.losses) || 0)),
        draws: Math.max(0, Math.floor(Number(r.draws) || 0)),
        currentStreak: Math.max(-999, Math.min(999, Math.floor(Number(r.currentStreak) || 0))),
        myBestScore: Math.max(0, Math.floor(Number(r.myBestScore) || 0)),
        opponentBestScore: Math.max(0, Math.floor(Number(r.opponentBestScore) || 0)),
        isRival: Boolean(r.isRival),
        lastMode: String(r.lastMode || 'classic').slice(0, 32),
        lastPlayedAt: Math.max(0, Math.floor(Number(r.lastPlayedAt) || 0)),
      }));
  } catch {
    return [];
  }
}

function writeRivalriesRaw(list: HeadToHeadRecord[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(RIVALRY_KEY, JSON.stringify(list.slice(0, MAX_RIVALRIES)));
  } catch {
    // Ignore storage errors
  }
}

export function getRivalries(): HeadToHeadRecord[] {
  return readRivalriesRaw().sort((a, b) => {
    if (a.isRival !== b.isRival) return a.isRival ? -1 : 1;
    if (b.matches !== a.matches) return b.matches - a.matches;
    return b.lastPlayedAt - a.lastPlayedAt;
  });
}

export function recordMatchConfrontation(params: {
  opponentName: string;
  opponentUid?: string | null;
  isBot?: boolean;
  myScore: number;
  opponentScore: number;
  mode: string;
}): HeadToHeadRecord {
  const cleanName = String(params.opponentName || 'Adversário').trim().slice(0, 48) || 'Adversário';
  const key = normalizeKey(cleanName, params.opponentUid, params.isBot);
  const myScore = Math.max(0, Math.floor(params.myScore || 0));
  const oppScore = Math.max(0, Math.floor(params.opponentScore || 0));
  const list = readRivalriesRaw();
  const idx = list.findIndex((r) => r.opponentKey === key);
  const prev: HeadToHeadRecord =
    idx >= 0
      ? list[idx]
      : {
          opponentKey: key,
          opponentName: cleanName,
          opponentUid: params.opponentUid || null,
          isBot: Boolean(params.isBot),
          matches: 0,
          wins: 0,
          losses: 0,
          draws: 0,
          currentStreak: 0,
          myBestScore: 0,
          opponentBestScore: 0,
          isRival: false,
          lastMode: params.mode,
          lastPlayedAt: 0,
        };

  const won = myScore > oppScore;
  const lost = myScore < oppScore;
  const nextStreak = won
    ? prev.currentStreak >= 0
      ? prev.currentStreak + 1
      : 1
    : lost
      ? prev.currentStreak <= 0
        ? prev.currentStreak - 1
        : -1
      : 0;

  const updated: HeadToHeadRecord = {
    ...prev,
    opponentName: cleanName,
    matches: prev.matches + 1,
    wins: prev.wins + (won ? 1 : 0),
    losses: prev.losses + (lost ? 1 : 0),
    draws: prev.draws + (!won && !lost ? 1 : 0),
    currentStreak: nextStreak,
    myBestScore: Math.max(prev.myBestScore, myScore),
    opponentBestScore: Math.max(prev.opponentBestScore, oppScore),
    lastMode: String(params.mode || 'classic').slice(0, 32),
    lastPlayedAt: Date.now(),
  };

  if (idx >= 0) {
    list[idx] = updated;
  } else {
    list.unshift(updated);
  }

  // Keep pinned rivals + most recently played up to MAX_RIVALRIES
  const trimmed = list
    .sort((a, b) => {
      if (a.isRival !== b.isRival) return a.isRival ? -1 : 1;
      return b.lastPlayedAt - a.lastPlayedAt;
    })
    .slice(0, MAX_RIVALRIES);

  writeRivalriesRaw(trimmed);
  return updated;
}

export function toggleRivalFlag(opponentKey: string): HeadToHeadRecord[] {
  const list = readRivalriesRaw();
  const next = list.map((r) =>
    r.opponentKey === opponentKey ? { ...r, isRival: !r.isRival } : r,
  );
  writeRivalriesRaw(next);
  return getRivalries();
}

export function clearRivalries(): void {
  writeRivalriesRaw([]);
}

export function getBotStats(): BotStatsSummary {
  const base = emptyBotStats();
  if (typeof window === 'undefined') return base;
  try {
    const raw = window.localStorage.getItem(BOT_STATS_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<BotStatsSummary>;
    return {
      matches: Math.max(0, Math.floor(Number(parsed.matches) || 0)),
      wins: Math.max(0, Math.floor(Number(parsed.wins) || 0)),
      losses: Math.max(0, Math.floor(Number(parsed.losses) || 0)),
      draws: Math.max(0, Math.floor(Number(parsed.draws) || 0)),
      bestPlayerScore: Math.max(0, Math.floor(Number(parsed.bestPlayerScore) || 0)),
      bestBotScore: Math.max(0, Math.floor(Number(parsed.bestBotScore) || 0)),
      winStreak: Math.max(0, Math.floor(Number(parsed.winStreak) || 0)),
      bestWinStreak: Math.max(0, Math.floor(Number(parsed.bestWinStreak) || 0)),
      byDifficulty: {
        casual: {
          matches: Math.max(0, Math.floor(Number(parsed.byDifficulty?.casual?.matches) || 0)),
          wins: Math.max(0, Math.floor(Number(parsed.byDifficulty?.casual?.wins) || 0)),
        },
        standard: {
          matches: Math.max(0, Math.floor(Number(parsed.byDifficulty?.standard?.matches) || 0)),
          wins: Math.max(0, Math.floor(Number(parsed.byDifficulty?.standard?.wins) || 0)),
        },
        pro: {
          matches: Math.max(0, Math.floor(Number(parsed.byDifficulty?.pro?.matches) || 0)),
          wins: Math.max(0, Math.floor(Number(parsed.byDifficulty?.pro?.wins) || 0)),
        },
        expert: {
          matches: Math.max(0, Math.floor(Number(parsed.byDifficulty?.expert?.matches) || 0)),
          wins: Math.max(0, Math.floor(Number(parsed.byDifficulty?.expert?.wins) || 0)),
        },
      },
      lastPersonality: parsed.lastPersonality,
      lastPlayedAt: parsed.lastPlayedAt,
    };
  } catch {
    return base;
  }
}

export function recordBotMatchResult(params: {
  difficulty: BotDifficulty;
  personality: BotPersonalityId;
  botDisplayName: string;
  playerScore: number;
  botScore: number;
  mode: string;
}): BotStatsSummary {
  const prev = getBotStats();
  const pScore = Math.max(0, Math.floor(params.playerScore || 0));
  const bScore = Math.max(0, Math.floor(params.botScore || 0));
  const won = pScore > bScore;
  const lost = pScore < bScore;
  const nextStreak = won ? prev.winStreak + 1 : 0;
  const diffBucket = prev.byDifficulty[params.difficulty] || { matches: 0, wins: 0 };

  const next: BotStatsSummary = {
    matches: prev.matches + 1,
    wins: prev.wins + (won ? 1 : 0),
    losses: prev.losses + (lost ? 1 : 0),
    draws: prev.draws + (!won && !lost ? 1 : 0),
    bestPlayerScore: Math.max(prev.bestPlayerScore, pScore),
    bestBotScore: Math.max(prev.bestBotScore, bScore),
    winStreak: nextStreak,
    bestWinStreak: Math.max(prev.bestWinStreak, nextStreak),
    byDifficulty: {
      ...prev.byDifficulty,
      [params.difficulty]: {
        matches: diffBucket.matches + 1,
        wins: diffBucket.wins + (won ? 1 : 0),
      },
    },
    lastPersonality: params.personality,
    lastPlayedAt: Date.now(),
  };

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(BOT_STATS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  }

  recordMatchConfrontation({
    opponentName: params.botDisplayName,
    isBot: true,
    myScore: pScore,
    opponentScore: bScore,
    mode: params.mode,
  });

  return next;
}

export function resetBotStats(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(BOT_STATS_KEY);
  } catch {
    // Ignore
  }
}
