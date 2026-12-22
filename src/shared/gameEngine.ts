import { MODE_LABELS } from './i18n.ts';
import type {
  AnswerEntry,
  AvatarId,
  BotDifficulty,
  BotMatchMemory,
  BotPerformanceAnalysis,
  BotPersonalityId,
  BotPersonalityMeta,
  BotPlayStyle,
  BotRoundResponse,
  BotSpeedId,
  CareerMilestoneDef,
  ClubWarMatch,
  ColorScheme,
  CompetitiveRankInfo,
  DifficultyMode,
  FrameId,
  GameMode,
  LanguageCode,
  LeagueDivisionInfo,
  LeagueTierId,
  LetterSelectionMode,
  MatchAwardsSummary,
  MatchMvpInfo,
  PersonalRecords,
  PlayerRoundSummary,
  PlayerTitleId,
  ReputationTierInfo,
  RoomConfig,
  RoomPlayer,
  RoundCompetitorStats,
  RoundResult,
  ShopItemDef,
  ThemeId,
  TournamentBracketMatch,
  TournamentGroupStanding,
  TournamentScheduleItem,
  TournamentScopeTier,
  TournamentStage,
  UltraThemeId,
  VictoryFxId,
} from './gameTypes.ts';

export const STANDARD_LETTERS = 'ABCDEFGHIJKLMNOPRSTUV';
export const EXTENDED_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVXZ';

export const ANGOLAN_PROVINCES = [
  'Luanda',
  'Icolo e Bengo',
  'Bengo',
  'Benguela',
  'Bié',
  'Cabinda',
  'Cuando',
  'Cubango',
  'Cuanza Norte',
  'Cuanza Sul',
  'Cunene',
  'Huambo',
  'Huíla',
  'Lunda Norte',
  'Lunda Sul',
  'Malanje',
  'Moxico',
  'Moxico Leste',
  'Namibe',
  'Uíge',
  'Zaire',
] as const;

export interface CategoryPackPreset {
  id: string;
  name: Record<LanguageCode, string>;
  description: Record<LanguageCode, string>;
  items: Record<LanguageCode, string[]>;
  tag: 'angola' | 'classic' | 'culture' | 'global';
}

export const CATEGORY_PACKS: CategoryPackPreset[] = [
  {
    id: 'angola_essencial',
    tag: 'angola',
    name: {
      'pt-AO': 'Angola Essencial',
      en: 'Angola Essentials',
      fr: 'Essentiels d’Angola',
    },
    description: {
      'pt-AO': 'Províncias, municípios, gastronomia, música e cultura angolana.',
      en: 'Provinces, municipalities, food, music, and Angolan culture.',
      fr: 'Provinces, municipalités, gastronomie, musique et culture angolaise.',
    },
    items: {
      'pt-AO': [
        'Província ou Município de Angola',
        'Prato Típico Angolano',
        'Músico ou Artista Angolano',
        'Nome',
        'Cidade ou País',
        'Animal',
        'Clube ou Desporto',
        'Expressão ou Palavra Local',
      ],
      en: [
        'Angolan Province or City',
        'Traditional Dish',
        'Artist or Musician',
        'First Name',
        'Country',
        'Animal',
        'Sports Club or Sport',
        'Cultural Landmark',
      ],
      fr: [
        'Province ou Ville d’Angola',
        'Plat Traditionnel',
        'Artiste ou Musicien',
        'Prénom',
        'Pays',
        'Animal',
        'Club ou Sport',
        'Patrimoine Culturel',
      ],
    },
  },
  {
    id: 'classico_ultra',
    tag: 'classic',
    name: {
      'pt-AO': 'Clássico Ultra Prime',
      en: 'Classic Ultra Prime',
      fr: 'Classique Ultra Prime',
    },
    description: {
      'pt-AO': 'As categorias tradicionais do STOP evoluídas para competição.',
      en: 'Traditional STOP categories refined for competitive play.',
      fr: 'Les catégories traditionnelles du Baccalauréat pour la compétition.',
    },
    items: {
      'pt-AO': ['Nome', 'Animal', 'País', 'Cidade', 'Fruta', 'Objecto', 'Profissão', 'Comida'],
      en: ['Name', 'Animal', 'Country', 'City', 'Fruit', 'Object', 'Profession', 'Food'],
      fr: ['Prénom', 'Animal', 'Pays', 'Ville', 'Fruit', 'Objet', 'Métier', 'Nourriture'],
    },
  },
  {
    id: 'cultura_desporto',
    tag: 'culture',
    name: {
      'pt-AO': 'Cultura, Música & Girabola',
      en: 'Culture, Music & Football',
      fr: 'Culture, Musique & Football',
    },
    description: {
      'pt-AO': 'Desporto, celebridades, música africana e cinema.',
      en: 'Sports, personalities, African music, and cinema.',
      fr: 'Sport, personnalités, musique africaine et cinéma.',
    },
    items: {
      'pt-AO': [
        'Personalidade Histórica',
        'Desporto ou Clube',
        'Estilo ou Instrumento Musical',
        'Filme ou Série',
        'Capital Mundial',
        'Marca ou App',
        'Profissão Criativa',
        'Rio, Mar ou Montanha',
      ],
      en: [
        'Historical Figure',
        'Sport or Club',
        'Musical Instrument or Genre',
        'Movie or Series',
        'World Capital',
        'Brand or App',
        'Creative Job',
        'River, Sea or Mountain',
      ],
      fr: [
        'Personnalité Historique',
        'Sport ou Club',
        'Instrument ou Genre Musical',
        'Film ou Série',
        'Capitale Mondiale',
        'Marque ou App',
        'Métier Créatif',
        'Fleuve, Mer ou Montagne',
      ],
    },
  },
  {
    id: 'mundial_champions',
    tag: 'global',
    name: {
      'pt-AO': 'Mundial das Nações',
      en: 'World Cup Nations',
      fr: 'Coupe du Monde',
    },
    description: {
      'pt-AO': 'Capitais, monumentos, inventos, ciência e desporto internacional.',
      en: 'Capitals, landmarks, inventions, science, and world sports.',
      fr: 'Capitales, monuments, inventions, sciences et sports mondiaux.',
    },
    items: {
      'pt-AO': [
        'País',
        'Capital Mundial',
        'Idioma ou Nacionalidade',
        'Monumento ou Maravilha',
        'Prato Internacional',
        'Ciência ou Invenção',
        'Desporto Olímpico',
        'Artista Global',
      ],
      en: [
        'Country',
        'World Capital',
        'Language or Nationality',
        'Landmark or Wonder',
        'World Dish',
        'Science or Invention',
        'Olympic Sport',
        'Global Artist',
      ],
      fr: [
        'Pays',
        'Capitale Mondiale',
        'Langue ou Nationalité',
        'Monument',
        'Plat International',
        'Science ou Invention',
        'Sport Olympique',
        'Artiste Mondial',
      ],
    },
  },
];

export interface ModePreset {
  mode: GameMode;
  durationSeconds: number;
  roundLimit: number;
  maxPlayers: number;
  uniquePoints: number;
  duplicatePoints: number;
  stopBonus: number;
  extendedAlphabet: boolean;
  isOnlineCompatible: boolean;
  allowSpectatorsDefault: boolean;
  categoryPackIndex: number;
}

export const MODE_PRESETS: Record<GameMode, ModePreset> = {
  classic: {
    mode: 'classic',
    durationSeconds: 90,
    roundLimit: 10,
    maxPlayers: 12,
    uniquePoints: 10,
    duplicatePoints: 5,
    stopBonus: 5,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 1,
  },
  lightning: {
    mode: 'lightning',
    durationSeconds: 35,
    roundLimit: 8,
    maxPlayers: 12,
    uniquePoints: 15,
    duplicatePoints: 7,
    stopBonus: 8,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 1,
  },
  survival: {
    mode: 'survival',
    durationSeconds: 60,
    roundLimit: 12,
    maxPlayers: 12,
    uniquePoints: 12,
    duplicatePoints: 6,
    stopBonus: 5,
    extendedAlphabet: true,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 0,
  },
  duel: {
    mode: 'duel',
    durationSeconds: 60,
    roundLimit: 5,
    maxPlayers: 2,
    uniquePoints: 10,
    duplicatePoints: 5,
    stopBonus: 5,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 1,
  },
  team: {
    mode: 'team',
    durationSeconds: 80,
    roundLimit: 8,
    maxPlayers: 12,
    uniquePoints: 10,
    duplicatePoints: 5,
    stopBonus: 5,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 0,
  },
  tournament: {
    mode: 'tournament',
    durationSeconds: 60,
    roundLimit: 6,
    maxPlayers: 12,
    uniquePoints: 12,
    duplicatePoints: 6,
    stopBonus: 6,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 2,
  },
  custom: {
    mode: 'custom',
    durationSeconds: 90,
    roundLimit: 10,
    maxPlayers: 12,
    uniquePoints: 10,
    duplicatePoints: 5,
    stopBonus: 5,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 0,
  },
  training: {
    mode: 'training',
    durationSeconds: 75,
    roundLimit: 5,
    maxPlayers: 1,
    uniquePoints: 10,
    duplicatePoints: 10,
    stopBonus: 5,
    extendedAlphabet: false,
    isOnlineCompatible: false,
    allowSpectatorsDefault: false,
    categoryPackIndex: 0,
  },
  local: {
    mode: 'local',
    durationSeconds: 90,
    roundLimit: 10,
    maxPlayers: 12,
    uniquePoints: 10,
    duplicatePoints: 5,
    stopBonus: 0,
    extendedAlphabet: false,
    isOnlineCompatible: false,
    allowSpectatorsDefault: false,
    categoryPackIndex: 0,
  },
  national_championship: {
    mode: 'national_championship',
    durationSeconds: 70,
    roundLimit: 8,
    maxPlayers: 12,
    uniquePoints: 14,
    duplicatePoints: 7,
    stopBonus: 7,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 0,
  },
  world_cup: {
    mode: 'world_cup',
    durationSeconds: 75,
    roundLimit: 10,
    maxPlayers: 12,
    uniquePoints: 15,
    duplicatePoints: 7,
    stopBonus: 8,
    extendedAlphabet: true,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 3,
  },
  quick_duel: {
    mode: 'quick_duel',
    durationSeconds: 25,
    roundLimit: 3,
    maxPlayers: 2,
    uniquePoints: 12,
    duplicatePoints: 6,
    stopBonus: 6,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 1,
  },
  daily_challenge: {
    mode: 'daily_challenge',
    durationSeconds: 60,
    roundLimit: 5,
    maxPlayers: 12,
    uniquePoints: 14,
    duplicatePoints: 7,
    stopBonus: 6,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 0,
  },
  marathon: {
    mode: 'marathon',
    durationSeconds: 65,
    roundLimit: 20,
    maxPlayers: 12,
    uniquePoints: 10,
    duplicatePoints: 5,
    stopBonus: 5,
    extendedAlphabet: true,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 2,
  },
  knockout: {
    mode: 'knockout',
    durationSeconds: 50,
    roundLimit: 11,
    maxPlayers: 12,
    uniquePoints: 12,
    duplicatePoints: 6,
    stopBonus: 6,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 1,
  },
  advanced_survival: {
    mode: 'advanced_survival',
    durationSeconds: 45,
    roundLimit: 12,
    maxPlayers: 12,
    uniquePoints: 16,
    duplicatePoints: 8,
    stopBonus: 8,
    extendedAlphabet: true,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 3,
  },
  advanced_custom: {
    mode: 'advanced_custom',
    durationSeconds: 75,
    roundLimit: 10,
    maxPlayers: 12,
    uniquePoints: 12,
    duplicatePoints: 6,
    stopBonus: 6,
    extendedAlphabet: false,
    isOnlineCompatible: true,
    allowSpectatorsDefault: true,
    categoryPackIndex: 0,
  },
};

export function normalizeWord(input: string): string {
  return input
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function startsWithDrawnLetter(answer: string, letter: string): boolean {
  const normAnswer = normalizeWord(answer);
  const normLetter = normalizeWord(letter);
  if (!normAnswer || !normLetter) return false;
  return normAnswer[0] === normLetter[0];
}

export function isPlausibleWord(
  answer: string,
  difficulty: DifficultyMode,
  minLengthOverride?: number,
): boolean {
  const cleaned = normalizeWord(answer).replace(/[^a-z0-9\s-]/g, '');
  if (!cleaned) return false;
  const compact = cleaned.replace(/\s/g, '');
  if (minLengthOverride && compact.length < minLengthOverride) {
    return false;
  }
  if (difficulty === 'casual') return cleaned.length >= 2;
  if (difficulty === 'pro') {
    if (cleaned.length < 3) return false;
    if (/^(.)\1{2,}$/.test(compact)) return false;
    return true;
  }
  if (cleaned.length < 2) return false;
  if (/^(.)\1{3,}$/.test(compact)) return false;
  return true;
}

export function getDailyChallengeSeed(dateIso = new Date().toISOString().slice(0, 10)): {
  dateIso: string;
  letters: string[];
  packIndex: number;
} {
  let hash = 2166136261;
  for (let i = 0; i < dateIso.length; i++) {
    hash ^= dateIso.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const pool = [...STANDARD_LETTERS];
  const letters: string[] = [];
  let state = Math.abs(hash);
  for (let i = 0; i < 10; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    const available = pool.filter((ch) => !letters.includes(ch));
    const src = available.length > 0 ? available : pool;
    letters.push(src[state % src.length]);
  }
  return {
    dateIso,
    letters,
    packIndex: Math.abs(hash) % CATEGORY_PACKS.length,
  };
}

export function sanitizeChosenLetters(raw: unknown): string[] {
  const tokens: string[] = Array.isArray(raw)
    ? raw.map((item) => String(item || ''))
    : typeof raw === 'string'
      ? raw.split(/[\s,;|]+/)
      : [];
  const allowed = new Set([...EXTENDED_LETTERS, 'W', 'Y', 'K']);
  const out: string[] = [];
  for (const token of tokens) {
    for (const ch of token.toUpperCase()) {
      if (allowed.has(ch) && !out.includes(ch)) {
        out.push(ch);
      }
      if (out.length >= 26) return out;
    }
  }
  return out;
}

export function pickRoundLetter(
  usedLetters: string[],
  round: number,
  mode: GameMode,
  extendedAlphabet: boolean,
  dailyDateIso?: string,
  options?: { letterMode?: LetterSelectionMode; chosenLetters?: string[] },
): string {
  if (mode === 'daily_challenge') {
    const seed = getDailyChallengeSeed(dailyDateIso);
    return seed.letters[(round - 1) % seed.letters.length];
  }
  if (options?.letterMode === 'chosen' && options.chosenLetters && options.chosenLetters.length > 0) {
    const clean = sanitizeChosenLetters(options.chosenLetters);
    if (clean.length > 0) {
      return clean[(Math.max(1, round) - 1) % clean.length];
    }
  }
  const useExtended =
    extendedAlphabet ||
    mode === 'advanced_survival' ||
    mode === 'world_cup' ||
    (mode === 'survival' && round >= 3);
  const pool = useExtended ? EXTENDED_LETTERS : STANDARD_LETTERS;
  const available = [...pool].filter((ch) => !usedLetters.includes(ch));
  const source = available.length > 0 ? available : [...pool];
  return source[Math.floor(Math.random() * source.length)];
}

export function getRoundDurationForState(config: RoomConfig, round: number): number {
  if (config.mode === 'survival') {
    const base = config.durationSeconds || 60;
    return Math.max(25, base - (round - 1) * 5);
  }
  if (config.mode === 'advanced_survival') {
    const base = config.durationSeconds || 45;
    return Math.max(20, base - (round - 1) * 4);
  }
  return config.durationSeconds;
}

export function evaluateRoundEntries(params: {
  round: number;
  letter: string;
  config: RoomConfig;
  players: RoomPlayer[];
  submissions: Map<string, Record<string, string>>;
  existingOverrides?: Map<string, { isValid?: boolean; contestedBy?: string[]; approvedBy?: string[] }>;
  stoppedByPlayerId: string | null;
  roundStartedAt?: number | null;
  submissionTimes?: Map<string, number>;
}): {
  entries: AnswerEntry[];
  result: RoundResult;
} {
  const {
    round,
    letter,
    config,
    players,
    submissions,
    existingOverrides,
    stoppedByPlayerId,
    roundStartedAt,
    submissionTimes,
  } = params;
  const activePlayers = players.filter((p) => !p.isEliminated && !p.isSpectator);
  const preset = MODE_PRESETS[config.mode] || MODE_PRESETS.classic;
  const uniquePts = config.uniquePoints ?? preset.uniquePoints;
  const allowDuplicates = config.allowDuplicates !== false;
  const dupPts = allowDuplicates ? (config.duplicatePoints ?? preset.duplicatePoints) : 0;
  const invalidPenalty = Math.max(0, Math.min(15, Math.floor(config.invalidPenalty || 0)));
  const emptyPenalty = Math.max(0, Math.min(10, Math.floor(config.emptyPenalty || 0)));
  const roundDurationMs = Math.max(10_000, getRoundDurationForState(config, round) * 1000);

  const countsByCategory = new Map<string, Map<string, number>>();
  for (const cat of config.categories) {
    countsByCategory.set(cat, new Map());
  }

  const rawEntries: AnswerEntry[] = [];

  for (const player of activePlayers) {
    const playerMap = submissions.get(player.id) || {};
    for (const category of config.categories) {
      const answer = String(playerMap[category] || '').trim().slice(0, 60);
      const normalized = normalizeWord(answer);
      const key = `${player.id}::${category}`;
      const override = existingOverrides?.get(key);

      const baseValid =
        answer.length > 0 &&
        startsWithDrawnLetter(answer, letter) &&
        isPlausibleWord(answer, config.difficulty, config.minWordLength);

      const contestedBy = override?.contestedBy ?? [];
      const approvedBy = override?.approvedBy ?? [];
      const contestedOut =
        contestedBy.length > approvedBy.length &&
        contestedBy.length >= Math.max(1, Math.floor(activePlayers.length / 2));

      const isValid =
        override?.isValid !== undefined
          ? override.isValid
          : baseValid && !contestedOut;

      if (isValid && normalized) {
        const catMap = countsByCategory.get(category)!;
        catMap.set(normalized, (catMap.get(normalized) || 0) + 1);
      }

      rawEntries.push({
        playerId: player.id,
        playerName: player.name,
        category,
        answer,
        normalized,
        isValid,
        isDuplicate: false,
        points: 0,
        contestedBy,
        approvedBy,
      });
    }
  }

  for (const entry of rawEntries) {
    if (!entry.isValid || !entry.normalized) {
      entry.points = 0;
      entry.isDuplicate = false;
      continue;
    }
    const freq = countsByCategory.get(entry.category)?.get(entry.normalized) || 1;
    entry.isDuplicate = freq > 1;
    entry.points = entry.isDuplicate ? dupPts : uniquePts;
  }

  const playerSummaries: PlayerRoundSummary[] = activePlayers.map((player) => {
    const playerEntries = rawEntries.filter((e) => e.playerId === player.id);
    const validCount = playerEntries.filter((e) => e.isValid).length;
    const baseGained = playerEntries.reduce((acc, e) => acc + e.points, 0);

    let stopBonus = 0;
    if (
      stoppedByPlayerId === player.id &&
      validCount >= Math.max(1, Math.ceil(config.categories.length * 0.5))
    ) {
      stopBonus = preset.stopBonus;
    }

    let synergyBonus = 0;
    if (config.mode === 'team' && player.team) {
      const teammates = activePlayers.filter(
        (other) => other.id !== player.id && other.team === player.team,
      );
      for (const entry of playerEntries) {
        if (entry.isValid && !entry.isDuplicate) {
          const teammateUnique = teammates.some((tm) =>
            rawEntries.some(
              (te) =>
                te.playerId === tm.id &&
                te.category === entry.category &&
                te.isValid &&
                !te.isDuplicate,
            ),
          );
          if (teammateUnique) synergyBonus += 3;
        }
      }
    }

    const totalCategories = Math.max(1, config.categories.length);

    // Marathon / Advanced custom streak multiplier bonus
    let streakBonus = 0;
    const streakEnabled = config.mode === 'marathon' || Boolean(config.streakMultiplier);
    if (streakEnabled && validCount >= Math.max(1, Math.ceil(totalCategories * 0.5))) {
      const nextStreak = (player.streakCount || 0) + 1;
      streakBonus = Math.min(18, nextStreak * 3);
    }

    // Balanced optional speed & accuracy bonuses (combined with streak stay within server attestation cap)
    let speedBonus = 0;
    if (config.speedBonusEnabled && validCount >= Math.max(1, Math.ceil(totalCategories * 0.6))) {
      const submittedAt = submissionTimes?.get(player.id) ?? player.submittedAt;
      if (roundStartedAt && submittedAt && submittedAt >= roundStartedAt) {
        const elapsed = submittedAt - roundStartedAt;
        if (elapsed <= roundDurationMs * 0.5) {
          speedBonus = 3;
        }
      }
    }

    let accuracyBonus = 0;
    if (config.accuracyBonusEnabled && totalCategories >= 4 && validCount === totalCategories) {
      accuracyBonus = 3;
    }

    // Optional configurable penalties for invalid / empty responses
    let penaltyPoints = 0;
    if (invalidPenalty > 0 || emptyPenalty > 0) {
      for (const entry of playerEntries) {
        if (!entry.answer.trim()) {
          penaltyPoints += emptyPenalty;
        } else if (!entry.isValid) {
          penaltyPoints += invalidPenalty;
        }
      }
    }

    const totalGained = Math.max(
      0,
      baseGained + stopBonus + synergyBonus + streakBonus + speedBonus + accuracyBonus - penaltyPoints,
    );
    let livesRemaining = player.lives;
    let eliminatedThisRound = false;

    if (config.mode === 'survival' || config.mode === 'advanced_survival') {
      const ratio = config.mode === 'advanced_survival' ? 0.45 : 0.35;
      const minThreshold = Math.max(
        uniquePts,
        Math.floor(config.categories.length * uniquePts * ratio),
      );
      if (totalGained < minThreshold) {
        livesRemaining = Math.max(0, player.lives - 1);
        if (livesRemaining === 0) eliminatedThisRound = true;
      }
    }

    return {
      playerId: player.id,
      playerName: player.name,
      team: player.team,
      gained: totalGained,
      stopBonus,
      synergyBonus,
      streakBonus,
      speedBonus,
      accuracyBonus,
      penaltyPoints,
      totalScore: player.score + totalGained,
      livesRemaining,
      eliminatedThisRound,
      entries: playerEntries,
    };
  });

  // Knockout mode: eliminate lowest scorer when more than 1 active player remains
  if (config.mode === 'knockout' && playerSummaries.length > 1) {
    const ranked = [...playerSummaries].sort((a, b) => {
      if (a.gained !== b.gained) return a.gained - b.gained;
      return a.totalScore - b.totalScore;
    });
    ranked[0].eliminatedThisRound = true;
  }

  const stopper = activePlayers.find((p) => p.id === stoppedByPlayerId) || null;
  let teamTotals: { gold: number; purple: number } | undefined;
  if (config.mode === 'team') {
    teamTotals = {
      gold: playerSummaries
        .filter((s) => s.team === 'gold')
        .reduce((acc, s) => acc + s.totalScore, 0),
      purple: playerSummaries
        .filter((s) => s.team === 'purple')
        .reduce((acc, s) => acc + s.totalScore, 0),
    };
  }

  return {
    entries: rawEntries,
    result: {
      round,
      letter,
      stoppedByPlayerId,
      stoppedByName: stopper?.name || null,
      playerSummaries,
      teamTotals,
    },
  };
}

export interface AchievementDef {
  id: string;
  title: Record<LanguageCode, string>;
  description: Record<LanguageCode, string>;
  xpReward: number;
  isSecret?: boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'first_victory',
    title: { 'pt-AO': 'Primeira Coroa', en: 'First Crown', fr: 'Première Couronne' },
    description: {
      'pt-AO': 'Vence a tua primeira partida no ULEVO STOP.',
      en: 'Win your first ULEVO STOP match.',
      fr: 'Remporte ta première partie sur ULEVO STOP.',
    },
    xpReward: 150,
  },
  {
    id: 'lightning_reflex',
    title: { 'pt-AO': 'Raio de Luanda', en: 'Lightning Reflex', fr: 'Éclair Tactique' },
    description: {
      'pt-AO': 'Completa uma partida no Modo Relâmpago.',
      en: 'Complete a Lightning Mode match.',
      fr: 'Termine une partie en Mode Éclair.',
    },
    xpReward: 200,
  },
  {
    id: 'angola_master',
    title: { 'pt-AO': 'Mestre de Angola', en: 'Angola Master', fr: 'Maître d’Angola' },
    description: {
      'pt-AO': 'Atinge 80+ pontos numa partida.',
      en: 'Score 80+ points in a match.',
      fr: 'Marque 80+ points en une partie.',
    },
    xpReward: 250,
  },
  {
    id: 'streak_3',
    title: { 'pt-AO': 'Sequência Imparável', en: 'Unstoppable Streak', fr: 'Série Imparable' },
    description: {
      'pt-AO': 'Alcança 3 vitórias consecutivas.',
      en: 'Reach a 3-win streak.',
      fr: 'Atteins 3 victoires consécutives.',
    },
    xpReward: 300,
  },
  {
    id: 'social_host',
    title: { 'pt-AO': 'Anfitrião Viral', en: 'Viral Host', fr: 'Hôte Viral' },
    description: {
      'pt-AO': 'Joga uma partida multiplayer online.',
      en: 'Play an online multiplayer match.',
      fr: 'Joue une partie multijoueur en ligne.',
    },
    xpReward: 150,
  },
  {
    id: 'national_champion',
    title: { 'pt-AO': 'Orgulho Nacional', en: 'National Pride', fr: 'Fierté Nationale' },
    description: {
      'pt-AO': 'Vence no Campeonato Nacional ou Desafio Diário.',
      en: 'Win a National Championship or Daily Challenge.',
      fr: 'Remporte un Championnat National ou Défi Quotidien.',
    },
    xpReward: 350,
  },
  {
    id: 'marathon_survivor',
    title: { 'pt-AO': 'Resistência Pura', en: 'Pure Endurance', fr: 'Endurance Pure' },
    description: {
      'pt-AO': 'Conclui uma Maratona ou Sobrevivência Avançada.',
      en: 'Finish a Marathon or Advanced Survival match.',
      fr: 'Termine un Marathon ou Survie Avancée.',
    },
    xpReward: 400,
  },
  {
    id: 'secret_palanca',
    isSecret: true,
    title: { 'pt-AO': 'Palanca Negra Dourada', en: 'Golden Sable', fr: 'Hippotrague Doré' },
    description: {
      'pt-AO': 'Segredo: alcança 150+ pontos numa única partida competitiva.',
      en: 'Secret: reach 150+ points in a single competitive match.',
      fr: 'Secret : atteins 150+ points en une seule partie.',
    },
    xpReward: 500,
  },
  {
    id: 'secret_centurion',
    isSecret: true,
    title: { 'pt-AO': 'Lenda das 25 Partidas', en: 'Legend of 25', fr: 'Légende des 25' },
    description: {
      'pt-AO': 'Segredo: completa 25 partidas na tua carreira.',
      en: 'Secret: complete 25 career matches.',
      fr: 'Secret : complète 25 parties en carrière.',
    },
    xpReward: 600,
  },
  {
    id: 'club_strategist',
    title: { 'pt-AO': 'Estrategista de Clube', en: 'Club Strategist', fr: 'Stratège de Club' },
    description: {
      'pt-AO': 'Participa numa rivalidade ou campeonato inter-clubes.',
      en: 'Compete in an inter-club rivalry or club war.',
      fr: 'Participe à une guerre inter-clubs.',
    },
    xpReward: 250,
  },
  {
    id: 'global_finalist',
    title: { 'pt-AO': 'Finalista Global', en: 'Global Finalist', fr: 'Finaliste Mondial' },
    description: {
      'pt-AO': 'Vence ou disputa a Grande Final de um Campeonato Global.',
      en: 'Reach or win a Global Championship Grand Final.',
      fr: 'Atteins ou remporte une Grande Finale mondiale.',
    },
    xpReward: 400,
  },
  {
    id: 'eco_collector',
    title: { 'pt-AO': 'Coleccionador Prime', en: 'Prime Collector', fr: 'Collectionneur Prime' },
    description: {
      'pt-AO': 'Adquire cosméticos exclusivos na Loja Prime 6.0.',
      en: 'Collect exclusive cosmetics from Prime Shop 6.0.',
      fr: 'Collectionne des cosmétiques exclusifs de la Boutique Prime 6.0.',
    },
    xpReward: 200,
  },
];

export interface MedalDef {
  id: 'champion_crown' | 'streak_gold' | 'palanca_badge' | 'veteran_luanda' | 'mvp_award';
  title: Record<LanguageCode, string>;
  description: Record<LanguageCode, string>;
  rarity: 'ouro' | 'platina' | 'elite' | 'lendaria';
  accentColor: string;
  secondaryColor: string;
}

export const MEDAL_CATALOG: MedalDef[] = [
  {
    id: 'champion_crown',
    title: { 'pt-AO': 'Coroa de Campeão', en: 'Champion Crown', fr: 'Couronne de Champion' },
    description: {
      'pt-AO': 'Vence uma partida verificada no servidor.',
      en: 'Win a server-verified match.',
      fr: 'Remporte une partie vérifiée sur le serveur.',
    },
    rarity: 'ouro',
    accentColor: '#F5C75E',
    secondaryColor: '#D97706',
  },
  {
    id: 'streak_gold',
    title: { 'pt-AO': 'Sequência de Ouro', en: 'Golden Streak', fr: 'Série Dorée' },
    description: {
      'pt-AO': 'Alcança 3 vitórias consecutivas na arena.',
      en: 'Reach 3 consecutive victories.',
      fr: 'Atteins 3 victoires consécutives.',
    },
    rarity: 'ouro',
    accentColor: '#FACC15',
    secondaryColor: '#EA580C',
  },
  {
    id: 'mvp_award',
    title: { 'pt-AO': 'Estrela MVP', en: 'MVP Star', fr: 'Étoile MVP' },
    description: {
      'pt-AO': 'Eleito Jogador Mais Valioso (MVP) de uma partida.',
      en: 'Named Match MVP.',
      fr: 'Élu meilleur joueur (MVP) d’une partie.',
    },
    rarity: 'elite',
    accentColor: '#38BDF8',
    secondaryColor: '#6366F1',
  },
  {
    id: 'veteran_luanda',
    title: { 'pt-AO': 'Veterano de Luanda', en: 'Luanda Veteran', fr: 'Vétéran de Luanda' },
    description: {
      'pt-AO': 'Atinge o Nível 5 de carreira.',
      en: 'Reach Career Level 5.',
      fr: 'Atteins le Niveau 5 de carrière.',
    },
    rarity: 'platina',
    accentColor: '#A78BFA',
    secondaryColor: '#7C3AED',
  },
  {
    id: 'palanca_badge',
    title: { 'pt-AO': 'Brasão da Palanca', en: 'Palanca Crest', fr: 'Blason Palanca' },
    description: {
      'pt-AO': 'Vence o Campeonato Nacional ou Desafio Diário.',
      en: 'Win National Championship or Daily Challenge.',
      fr: 'Remporte le Championnat National ou Défi Quotidien.',
    },
    rarity: 'lendaria',
    accentColor: '#FB7185',
    secondaryColor: '#F59E0B',
  },
];

export interface MissionDef {
  id: string;
  cadence: 'daily' | 'weekly';
  title: Record<LanguageCode, string>;
  description: Record<LanguageCode, string>;
  target: number;
  xpReward: number;
  metric: 'games' | 'wins' | 'daily_mode' | 'high_score' | 'weekly_games' | 'mvp';
}

export const MISSIONS_CATALOG: MissionDef[] = [
  {
    id: 'daily_play_2',
    cadence: 'daily',
    title: {
      'pt-AO': 'Aquecimento Diário',
      en: 'Daily Warmup',
      fr: 'Échauffement Quotidien',
    },
    description: {
      'pt-AO': 'Jogar 2 partidas hoje',
      en: 'Play 2 matches today',
      fr: 'Jouer 2 parties aujourd’hui',
    },
    target: 2,
    xpReward: 120,
    metric: 'games',
  },
  {
    id: 'daily_challenge_clear',
    cadence: 'daily',
    title: {
      'pt-AO': 'Desafio Diário de Angola',
      en: 'Angola Daily Challenge',
      fr: 'Défi Quotidien d’Angola',
    },
    description: {
      'pt-AO': 'Completar o modo Desafio Diário hoje',
      en: 'Complete the Daily Challenge mode today',
      fr: 'Compléter le Défi Quotidien aujourd’hui',
    },
    target: 1,
    xpReward: 200,
    metric: 'daily_mode',
  },
  {
    id: 'daily_score_60',
    cadence: 'daily',
    title: {
      'pt-AO': 'Mente Veloz',
      en: 'Sharp Mind',
      fr: 'Esprit Vif',
    },
    description: {
      'pt-AO': 'Alcançar 60+ pontos numa partida de hoje',
      en: 'Score 60+ points in a match today',
      fr: 'Atteindre 60+ points aujourd’hui',
    },
    target: 60,
    xpReward: 150,
    metric: 'high_score',
  },
  {
    id: 'weekly_wins_5',
    cadence: 'weekly',
    title: {
      'pt-AO': 'Campeão da Semana',
      en: 'Champion of the Week',
      fr: 'Champion de la Semaine',
    },
    description: {
      'pt-AO': 'Vencer 5 partidas esta semana',
      en: 'Win 5 matches this week',
      fr: 'Gagner 5 parties cette semaine',
    },
    target: 5,
    xpReward: 550,
    metric: 'wins',
  },
  {
    id: 'weekly_100_pts',
    cadence: 'weekly',
    title: {
      'pt-AO': 'Centurião Semanal',
      en: 'Weekly Centurion',
      fr: 'Centurion Hebdomadaire',
    },
    description: {
      'pt-AO': 'Atingir 100+ pontos numa única partida',
      en: 'Reach 100+ points in a single match',
      fr: 'Atteindre 100+ points en une partie',
    },
    target: 100,
    xpReward: 400,
    metric: 'high_score',
  },
  {
    id: 'weekly_mvp_2',
    cadence: 'weekly',
    title: {
      'pt-AO': 'Estrela MVP',
      en: 'MVP Star',
      fr: 'Étoile MVP',
    },
    description: {
      'pt-AO': 'Conquistar o título de MVP em 2 partidas',
      en: 'Earn Match MVP in 2 matches',
      fr: 'Devenir MVP dans 2 parties',
    },
    target: 2,
    xpReward: 450,
    metric: 'mvp',
  },
];

export function getIsoWeekKey(date = new Date()): string {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;
}

export function getMissionPeriodKey(cadence: 'daily' | 'weekly', date = new Date()): string {
  return cadence === 'daily' ? date.toISOString().slice(0, 10) : getIsoWeekKey(date);
}

export interface SeasonTier {
  tier: number;
  requiredSeasonXp: number;
  rewardId: string;
  rewardLabel: Record<LanguageCode, string>;
  rewardType: 'frame' | 'theme' | 'fx' | 'avatar' | 'title';
}

export const CURRENT_SEASON = {
  id: 'S01_ANGOLA_PRIME',
  name: {
    'pt-AO': 'Temporada 1 · Ascensão de Luanda',
    en: 'Season 1 · Rise of Luanda',
    fr: 'Saison 1 · Ascension de Luanda',
  } as Record<LanguageCode, string>,
  tiers: [
    {
      tier: 1,
      requiredSeasonXp: 150,
      rewardId: 'gold_prime',
      rewardType: 'frame',
      rewardLabel: { 'pt-AO': 'Moldura Ouro Prime', en: 'Gold Prime Frame', fr: 'Cadre Or Prime' },
    },
    {
      tier: 2,
      requiredSeasonXp: 450,
      rewardId: 'palanca_negra',
      rewardType: 'avatar',
      rewardLabel: { 'pt-AO': 'Avatar Palanca Negra', en: 'Sable Antelope Avatar', fr: 'Avatar Palanca Negra' },
    },
    {
      tier: 3,
      requiredSeasonXp: 900,
      rewardId: 'angola_edition',
      rewardType: 'theme',
      rewardLabel: { 'pt-AO': 'Tema Angola Edition', en: 'Angola Edition Theme', fr: 'Thème Angola Edition' },
    },
    {
      tier: 4,
      requiredSeasonXp: 1500,
      rewardId: 'kuduro_pulse',
      rewardType: 'fx',
      rewardLabel: { 'pt-AO': 'Efeito Vitória Kuduro', en: 'Kuduro Victory FX', fr: 'Effet Victoire Kuduro' },
    },
    {
      tier: 5,
      requiredSeasonXp: 2400,
      rewardId: 'diamond_cup',
      rewardType: 'frame',
      rewardLabel: { 'pt-AO': 'Moldura Taça Diamante', en: 'Diamond Cup Frame', fr: 'Cadre Coupe Diamant' },
    },
  ] satisfies SeasonTier[],
};

export interface ProvinceFlagMeta {
  province: (typeof ANGOLAN_PROVINCES)[number];
  code: string;
  colors: [string, string];
  glyph: string;
  tagline: string;
}

export const ANGOLA_PROVINCE_FLAGS: ProvinceFlagMeta[] = [
  { province: 'Luanda', code: 'LUA', colors: ['#E11D48', '#FACC15'], glyph: '🌊', tagline: 'Capital Atlântica' },
  { province: 'Icolo e Bengo', code: 'ICO', colors: ['#059669', '#F5C75E'], glyph: '🌾', tagline: 'Terras do Kwanza' },
  { province: 'Bengo', code: 'BGO', colors: ['#10B981', '#FBBF24'], glyph: '🌿', tagline: 'Lagoas & Palmares' },
  { province: 'Benguela', code: 'BGU', colors: ['#0284C7', '#FACC15'], glyph: '⛵', tagline: 'Baía das Acácias' },
  { province: 'Bié', code: 'BIE', colors: ['#D97706', '#16A34A'], glyph: '⛰️', tagline: 'Coração do Planalto' },
  { province: 'Cabinda', code: 'CAB', colors: ['#15803D', '#F5C75E'], glyph: '🌴', tagline: 'Floresta do Maiombe' },
  { province: 'Cuando', code: 'CDO', colors: ['#CA8A04', '#0F766E'], glyph: '🦁', tagline: 'Rios do Leste' },
  { province: 'Cubango', code: 'CUB', colors: ['#0D9488', '#F59E0B'], glyph: '💧', tagline: 'Berço do Okavango' },
  { province: 'Cuanza Norte', code: 'CNO', colors: ['#16A34A', '#DC2626'], glyph: '☕', tagline: 'Terras do Café' },
  { province: 'Cuanza Sul', code: 'CSU', colors: ['#2563EB', '#F5C75E'], glyph: '🏞️', tagline: 'Cachoeiras & Costa' },
  { province: 'Cunene', code: 'CNN', colors: ['#B45309', '#FDE047'], glyph: '☀️', tagline: 'Sol do Sul' },
  { province: 'Huambo', code: 'HBO', colors: ['#EA580C', '#FACC15'], glyph: '🏔️', tagline: 'Planalto Central' },
  { province: 'Huíla', code: 'HLA', colors: ['#4F46E5', '#F5C75E'], glyph: '🌋', tagline: 'Serra da Leba' },
  { province: 'Lunda Norte', code: 'LNO', colors: ['#0EA5E9', '#EAB308'], glyph: '💎', tagline: 'Brilho do Norte' },
  { province: 'Lunda Sul', code: 'LSU', colors: ['#7C3AED', '#FACC15'], glyph: '✨', tagline: 'Cultura Chokwe' },
  { province: 'Malanje', code: 'MAL', colors: ['#0F172A', '#F5C75E'], glyph: '🦌', tagline: 'Palanca Negra & Kalandula' },
  { province: 'Moxico', code: 'MOX', colors: ['#DC2626', '#16A34A'], glyph: '🌅', tagline: 'Terras do Nascente' },
  { province: 'Moxico Leste', code: 'MOL', colors: ['#F97316', '#0D9488'], glyph: '🧭', tagline: 'Fronteira Dourada' },
  { province: 'Namibe', code: 'NAM', colors: ['#D97706', '#0284C7'], glyph: '🏜️', tagline: 'Deserto & Welwitschia' },
  { province: 'Uíge', code: 'UIG', colors: ['#B91C1C', '#FACC15'], glyph: '🥁', tagline: 'Ritmos do Norte' },
  { province: 'Zaire', code: 'ZAI', colors: ['#1D4ED8', '#FACC15'], glyph: '⚓', tagline: 'Estuário do Zaire' },
];

export function getProvinceFlag(province?: string): ProvinceFlagMeta {
  return (
    ANGOLA_PROVINCE_FLAGS.find((p) => p.province === province) || ANGOLA_PROVINCE_FLAGS[0]
  );
}

export const AVATAR_CATALOG: Array<{
  id: AvatarId;
  label: string;
  glyph: string;
  accent: string;
  unlockRequirement?: { label: string; minLevel?: number; minWins?: number; achievementId?: string };
}> = [
  { id: 'crown_pro', label: 'Coroa Prime', glyph: '👑', accent: '#F5C75E' },
  { id: 'luanda_striker', label: 'Ataque Luanda', glyph: '⚡', accent: '#38BDF8' },
  {
    id: 'kizomba_star',
    label: 'Estrela Kizomba',
    glyph: '🎵',
    accent: '#EC4899',
    unlockRequirement: { label: 'Nível 2 ou 2 partidas', minLevel: 2 },
  },
  {
    id: 'baobab_sage',
    label: 'Sábio Imbondeiro',
    glyph: '🌳',
    accent: '#F59E0B',
    unlockRequirement: { label: 'Nível 3', minLevel: 3 },
  },
  {
    id: 'palanca_negra',
    label: 'Palanca Negra',
    glyph: '🦌',
    accent: '#10B981',
    unlockRequirement: { label: 'Nível 3 ou 450 SXP', minLevel: 3 },
  },
  {
    id: 'cyber_queen',
    label: 'Rainha Cyber',
    glyph: '💎',
    accent: '#A855F7',
    unlockRequirement: { label: '3 vitórias', minWins: 3 },
  },
  {
    id: 'sable_king',
    label: 'Rei do STOP',
    glyph: '🏆',
    accent: '#F97316',
    unlockRequirement: { label: '5 vitórias', minWins: 5 },
  },
  {
    id: 'velvet_ace',
    label: 'Ás Veloz',
    glyph: '🔥',
    accent: '#EF4444',
    unlockRequirement: { label: 'Conquista Raio de Luanda', achievementId: 'lightning_reflex' },
  },
  {
    id: 'kwanza_hawk',
    label: 'Falcão do Kwanza',
    glyph: '🦅',
    accent: '#F59E0B',
    unlockRequirement: { label: 'Loja Prime · 180 Moedas' },
  },
  {
    id: 'golden_mask',
    label: 'Máscara Chokwe Ouro',
    glyph: '🎭',
    accent: '#EAB308',
    unlockRequirement: { label: 'Loja Prime · 320 Moedas' },
  },
  {
    id: 'palanca_commander',
    label: 'Comandante Palanca 6.0',
    glyph: '🛡️',
    accent: '#10B981',
    unlockRequirement: { label: 'Loja Prime 6.0 · 360 Moedas' },
  },
];

export const FRAME_CATALOG: Array<{
  id: FrameId;
  label: string;
  borderClass: string;
  unlockLabel?: string;
}> = [
  { id: 'none', label: 'Padrão', borderClass: 'border-white/15 dark:border-white/15' },
  {
    id: 'gold_prime',
    label: 'Ouro Prime',
    borderClass: 'border-[#F5C75E] ring-2 ring-[#F5C75E]/35',
    unlockLabel: '1ª Vitória ou 150 SXP',
  },
  {
    id: 'emerald_palanca',
    label: 'Palanca Esmeralda',
    borderClass: 'border-emerald-400 ring-2 ring-emerald-400/30',
    unlockLabel: '150+ pts numa partida',
  },
  {
    id: 'royal_purple',
    label: 'Púrpura Real',
    borderClass: 'border-[#7C5CFF] ring-2 ring-[#7C5CFF]/35',
    unlockLabel: 'Nível 4 ou 25 partidas',
  },
  {
    id: 'angola_flame',
    label: 'Chama Nacional',
    borderClass: 'border-rose-500 ring-2 ring-amber-400/40',
    unlockLabel: 'Conquista Orgulho Nacional',
  },
  {
    id: 'diamond_cup',
    label: 'Diamante Mundial',
    borderClass: 'border-cyan-300 ring-2 ring-cyan-300/40',
    unlockLabel: 'Nível 6 ou 2400 SXP',
  },
  {
    id: 'neon_aura',
    label: 'Aura Neon 5.0',
    borderClass: 'border-fuchsia-400 ring-2 ring-cyan-400/50',
    unlockLabel: 'Loja Prime · 240 Moedas',
  },
  {
    id: 'global_emerald',
    label: 'Esmeralda Global 6.0',
    borderClass: 'border-emerald-400 ring-2 ring-amber-400/50',
    unlockLabel: 'Loja Prime 6.0 · 260 Moedas',
  },
];

export interface ThemeMeta {
  id: UltraThemeId;
  label: Record<LanguageCode, string>;
  description: Record<LanguageCode, string>;
  scheme: ColorScheme;
  accent: string;
  surface: string;
  bg: string;
  unlockLabel?: Record<LanguageCode, string>;
}

export const THEME_CATALOG: ThemeMeta[] = [
  {
    id: 'gold_ultra',
    label: { 'pt-AO': 'Gold Ultra', en: 'Gold Ultra', fr: 'Gold Ultra' },
    description: {
      'pt-AO': 'Obsidiana profunda com ouro metálico e contraste prime.',
      en: 'Deep obsidian with metallic gold accents.',
      fr: 'Obsidienne profonde et or métallique.',
    },
    scheme: 'dark',
    accent: '#F5C75E',
    surface: '#131320',
    bg: '#09090F',
  },
  {
    id: 'cyber_neon',
    label: { 'pt-AO': 'Cyber Neon', en: 'Cyber Neon', fr: 'Cyber Néon' },
    description: {
      'pt-AO': 'Noite futurista em ciano eléctrico e violeta de alto contraste.',
      en: 'Futuristic night in electric cyan and violet.',
      fr: 'Nuit futuriste en cyan électrique et violet.',
    },
    scheme: 'dark',
    accent: '#22D3EE',
    surface: '#10142C',
    bg: '#060814',
    unlockLabel: {
      'pt-AO': 'Nível 2 ou 2 partidas',
      en: 'Level 2 or 2 matches',
      fr: 'Niveau 2 ou 2 parties',
    },
  },
  {
    id: 'dark_pro',
    label: { 'pt-AO': 'Dark Pro', en: 'Dark Pro', fr: 'Dark Pro' },
    description: {
      'pt-AO': 'Grafite competitivo focado em nitidez e leitura veloz.',
      en: 'Competitive slate dark theme built for focus.',
      fr: 'Graphite compétitif conçu pour la concentration.',
    },
    scheme: 'dark',
    accent: '#60A5FA',
    surface: '#151B26',
    bg: '#0B0F17',
  },
  {
    id: 'light_premium',
    label: { 'pt-AO': 'Light Premium', en: 'Light Premium', fr: 'Light Premium' },
    description: {
      'pt-AO': 'Marfim luminoso diurno com tipografia escura de alta nitidez.',
      en: 'Warm daylight ivory with crisp ink.',
      fr: 'Ivoire lumineux de jour à haut contraste.',
    },
    scheme: 'light',
    accent: '#B45309',
    surface: '#FFFFFF',
    bg: '#F7F5F0',
  },
  {
    id: 'color_pop',
    label: { 'pt-AO': 'Color Pop', en: 'Color Pop', fr: 'Color Pop' },
    description: {
      'pt-AO': 'Energia vibrante em coral, turquesa e âmbar sobre fundo escuro.',
      en: 'Vibrant coral, teal and amber energy.',
      fr: 'Énergie vibrante corail, turquoise et ambre.',
    },
    scheme: 'dark',
    accent: '#FB7185',
    surface: '#1E1538',
    bg: '#120C24',
    unlockLabel: {
      'pt-AO': 'Nível 2 ou 1 vitória',
      en: 'Level 2 or 1 win',
      fr: 'Niveau 2 ou 1 victoire',
    },
  },
  {
    id: 'angola_edition',
    label: { 'pt-AO': 'Angola Edition', en: 'Angola Edition', fr: 'Édition Angola' },
    description: {
      'pt-AO': 'Orgulho nacional em carmesim, negro e ouro soberano.',
      en: 'National pride in crimson, obsidian and sovereign gold.',
      fr: 'Fierté nationale en cramoisi, noir et or souverain.',
    },
    scheme: 'dark',
    accent: '#FACC15',
    surface: '#1E1110',
    bg: '#110808',
    unlockLabel: {
      'pt-AO': 'Nível 3 ou 450 SXP',
      en: 'Level 3 or 450 SXP',
      fr: 'Niveau 3 ou 450 SXP',
    },
  },
  {
    id: 'minimal_pro',
    label: { 'pt-AO': 'Minimal Pro', en: 'Minimal Pro', fr: 'Minimal Pro' },
    description: {
      'pt-AO': 'Estilo limpo e minimalista com foco total nas categorias.',
      en: 'Clean Swiss minimalism with sharp cobalt contrast.',
      fr: 'Minimalisme épuré à fort contraste cobalt.',
    },
    scheme: 'light',
    accent: '#1D4ED8',
    surface: '#FFFFFF',
    bg: '#F3F4F6',
  },
];

export function normalizeThemeId(raw?: string | null): UltraThemeId {
  switch (raw) {
    case 'cyber_neon':
    case 'gold_ultra':
    case 'dark_pro':
    case 'light_premium':
    case 'color_pop':
    case 'angola_edition':
    case 'minimal_pro':
      return raw;
    case 'obsidian_gold':
      return 'gold_ultra';
    case 'daylight_ivory':
      return 'light_premium';
    case 'luanda_sunset':
      return 'angola_edition';
    case 'royal_purple':
      return 'cyber_neon';
    default:
      return 'gold_ultra';
  }
}

export function getThemeMeta(themeId?: string | null): ThemeMeta {
  const normalized = normalizeThemeId(themeId);
  return THEME_CATALOG.find((t) => t.id === normalized) || THEME_CATALOG[0];
}

export const VICTORY_FX_CATALOG: Array<{
  id: VictoryFxId;
  label: Record<LanguageCode, string>;
  unlockLabel?: string;
}> = [
  { id: 'crown_burst', label: { 'pt-AO': 'Explosão de Coroa', en: 'Crown Burst', fr: 'Éclat Couronne' } },
  {
    id: 'kuduro_pulse',
    label: { 'pt-AO': 'Pulso Kuduro', en: 'Kuduro Pulse', fr: 'Pouls Kuduro' },
    unlockLabel: 'Nível 2 ou 1500 SXP',
  },
  {
    id: 'solar_flare',
    label: { 'pt-AO': 'Clarão Solar', en: 'Solar Flare', fr: 'Éclat Solaire' },
    unlockLabel: '2 vitórias',
  },
  {
    id: 'aurora_wave',
    label: { 'pt-AO': 'Onda Aurora', en: 'Aurora Wave', fr: 'Onde Aurore' },
    unlockLabel: 'Nível 4',
  },
  {
    id: 'angola_fireworks',
    label: { 'pt-AO': 'Fogo da Independência', en: 'Sovereign Fireworks', fr: 'Feux Souverains' },
    unlockLabel: 'Loja Prime · 280 Moedas',
  },
  {
    id: 'championship_confetti',
    label: { 'pt-AO': 'Chuva de Campeão 6.0', en: 'Championship Rain 6.0', fr: 'Pluie de Champion 6.0' },
    unlockLabel: 'Loja Prime 6.0 · 300 Moedas',
  },
];

export interface PlayerTitleDef {
  id: PlayerTitleId;
  label: Record<LanguageCode, string>;
  badgeGlyph: string;
  unlockRequirement: {
    label: Record<LanguageCode, string>;
    minLevel?: number;
    minWins?: number;
    minGames?: number;
    minMvp?: number;
    achievementId?: string;
  };
}

export const TITLE_CATALOG: PlayerTitleDef[] = [
  {
    id: 'rookie_stop',
    badgeGlyph: '🎯',
    label: { 'pt-AO': 'Estrategista do STOP', en: 'STOP Strategist', fr: 'Stratège STOP' },
    unlockRequirement: {
      label: { 'pt-AO': 'Disponível de início', en: 'Starter title', fr: 'Titre initial' },
    },
  },
  {
    id: 'luanda_sprinter',
    badgeGlyph: '⚡',
    label: { 'pt-AO': 'Relâmpago de Luanda', en: 'Luanda Sprinter', fr: 'Éclair de Luanda' },
    unlockRequirement: {
      label: { 'pt-AO': '2 vitórias ou Modo Relâmpago', en: '2 wins or Lightning mode', fr: '2 victoires ou Éclair' },
      minWins: 2,
      achievementId: 'lightning_reflex',
    },
  },
  {
    id: 'cultural_sage',
    badgeGlyph: '🌍',
    label: { 'pt-AO': 'Guardião da Cultura', en: 'Culture Guardian', fr: 'Gardien Culturel' },
    unlockRequirement: {
      label: { 'pt-AO': '5 partidas ou 80+ pts numa partida', en: '5 matches or 80+ pts', fr: '5 parties ou 80+ pts' },
      minGames: 5,
      achievementId: 'angola_master',
    },
  },
  {
    id: 'mvp_collector',
    badgeGlyph: '⭐',
    label: { 'pt-AO': 'Craque MVP', en: 'MVP Ace', fr: 'As MVP' },
    unlockRequirement: {
      label: { 'pt-AO': '1+ MVP de Partida ou Nível 3', en: '1+ Match MVP or Level 3', fr: '1+ MVP ou Niveau 3' },
      minMvp: 1,
      minLevel: 3,
    },
  },
  {
    id: 'national_star',
    badgeGlyph: '🇦🇴',
    label: { 'pt-AO': 'Estrela Nacional', en: 'National Star', fr: 'Étoile Nationale' },
    unlockRequirement: {
      label: { 'pt-AO': 'Nível 4 ou Orgulho Nacional', en: 'Level 4 or National Pride', fr: 'Niveau 4 ou Fierté Nationale' },
      minLevel: 4,
      achievementId: 'national_champion',
    },
  },
  {
    id: 'prime_champion',
    badgeGlyph: '👑',
    label: { 'pt-AO': 'Campeão Ultra Prime', en: 'Ultra Prime Champion', fr: 'Champion Ultra Prime' },
    unlockRequirement: {
      label: { 'pt-AO': 'Nível 6 ou 10 vitórias', en: 'Level 6 or 10 wins', fr: 'Niveau 6 ou 10 victoires' },
      minLevel: 6,
      minWins: 10,
    },
  },
  {
    id: 'palanca_legend',
    badgeGlyph: '🦌',
    label: { 'pt-AO': 'Lenda Palanca Negra', en: 'Golden Sable Legend', fr: 'Légende Palanca Negra' },
    unlockRequirement: {
      label: { 'pt-AO': '150+ pts numa partida ou Nível 8', en: '150+ pts or Level 8', fr: '150+ pts ou Niveau 8' },
      minLevel: 8,
      achievementId: 'secret_palanca',
    },
  },
  {
    id: 'club_captain',
    badgeGlyph: '🛡️',
    label: { 'pt-AO': 'Capitão de Clube', en: 'Club Captain', fr: 'Capitaine de Club' },
    unlockRequirement: {
      label: { 'pt-AO': 'Loja Prime · 150 Moedas', en: 'Prime Shop · 150 Coins', fr: 'Boutique Prime · 150 Pièces' },
    },
  },
  {
    id: 'elo_grandmaster',
    badgeGlyph: '♟️',
    label: { 'pt-AO': 'Grão-Mestre Mundial', en: 'World Grandmaster', fr: 'Grand Maître Mondial' },
    unlockRequirement: {
      label: { 'pt-AO': 'Loja Prime · 400 Moedas', en: 'Prime Shop · 400 Coins', fr: 'Boutique Prime · 400 Pièces' },
    },
  },
  {
    id: 'kwanza_legend',
    badgeGlyph: '🌊',
    label: { 'pt-AO': 'Lenda do Kwanza 6.0', en: 'Kwanza Legend 6.0', fr: 'Légende du Kwanza 6.0' },
    unlockRequirement: {
      label: { 'pt-AO': 'Loja Prime 6.0 · 420 Moedas', en: 'Prime Shop 6.0 · 420 Coins', fr: 'Boutique Prime 6.0 · 420 Pièces' },
    },
  },
  {
    id: 'career_diplomat',
    badgeGlyph: '🤝',
    label: { 'pt-AO': 'Embaixador Fair-Play', en: 'Fair-Play Ambassador', fr: 'Ambassadeur Fair-Play' },
    unlockRequirement: {
      label: { 'pt-AO': 'Nível 5 ou 300+ Reputação', en: 'Level 5 or 300+ Reputation', fr: 'Niveau 5 ou 300+ Réputation' },
      minLevel: 5,
    },
  },
];

export const SHOP_CATALOG: ShopItemDef[] = [
  {
    id: 'shop_avatar_kwanza_hawk',
    cosmeticId: 'kwanza_hawk',
    category: 'avatar',
    name: { 'pt-AO': 'Avatar Falcão do Kwanza', en: 'Kwanza Hawk Avatar', fr: 'Avatar Faucon du Kwanza' },
    description: {
      'pt-AO': 'Emblema exclusivo 5.0 inspirado na velocidade sobre o rio Kwanza.',
      en: 'Exclusive 5.0 emblem inspired by swift vision over the Kwanza river.',
      fr: 'Emblème exclusif 5.0 inspiré par le fleuve Kwanza.',
    },
    priceCoins: 180,
    rarity: 'raro',
    glyph: '🦅',
    accentHex: '#F59E0B',
  },
  {
    id: 'shop_avatar_golden_mask',
    cosmeticId: 'golden_mask',
    category: 'avatar',
    name: { 'pt-AO': 'Máscara Chokwe Dourada', en: 'Golden Chokwe Mask', fr: 'Masque Chokwe Doré' },
    description: {
      'pt-AO': 'Homenagem artística à herança cultural da Lunda com brilho dourado.',
      en: 'Artistic tribute to Lunda cultural heritage in sovereign gold.',
      fr: 'Hommage à l’héritage culturel de Lunda en or souverain.',
    },
    priceCoins: 320,
    rarity: 'lendario',
    glyph: '🎭',
    accentHex: '#EAB308',
  },
  {
    id: 'shop_frame_neon_aura',
    cosmeticId: 'neon_aura',
    category: 'frame',
    name: { 'pt-AO': 'Moldura Aura Neon 5.0', en: 'Neon Aura 5.0 Frame', fr: 'Cadre Aura Néon 5.0' },
    description: {
      'pt-AO': 'Aro luminoso bi-cromático fúcsia e ciano para destacar o teu perfil.',
      en: 'Fuchsia and cyan luminous rim for high-rank visibility.',
      fr: 'Bordure lumineuse fuchsia et cyan de haut rang.',
    },
    priceCoins: 240,
    rarity: 'epico',
    glyph: '✨',
    accentHex: '#D946EF',
  },
  {
    id: 'shop_fx_angola_fireworks',
    cosmeticId: 'angola_fireworks',
    category: 'fx',
    name: { 'pt-AO': 'Celebração Fogo Soberano', en: 'Sovereign Fireworks FX', fr: 'Effet Feux Souverains' },
    description: {
      'pt-AO': 'Efeito especial de vitória em ouro, carmesim e brilho estelar.',
      en: 'Victory burst in gold, crimson, and celestial sparks.',
      fr: 'Explosion de victoire en or, cramoisi et étincelles.',
    },
    priceCoins: 280,
    rarity: 'epico',
    glyph: '🎆',
    accentHex: '#FACC15',
  },
  {
    id: 'shop_title_club_captain',
    cosmeticId: 'club_captain',
    category: 'title',
    name: { 'pt-AO': 'Título: Capitão de Clube', en: 'Title: Club Captain', fr: 'Titre : Capitaine de Club' },
    description: {
      'pt-AO': 'Insígnia de liderança exibida nas salas e torneios escolares/clubes.',
      en: 'Leadership insignia displayed in rooms and club tournaments.',
      fr: 'Insigne de leadership affichée dans les salles et tournois.',
    },
    priceCoins: 150,
    rarity: 'comum',
    glyph: '🛡️',
    accentHex: '#38BDF8',
  },
  {
    id: 'shop_title_elo_grandmaster',
    cosmeticId: 'elo_grandmaster',
    category: 'title',
    name: { 'pt-AO': 'Título: Grão-Mestre Mundial', en: 'Title: World Grandmaster', fr: 'Titre : Grand Maître' },
    description: {
      'pt-AO': 'Estatuto supremo para estrategistas do ULEVO STOP 5.0.',
      en: 'Supreme strategist title for top ULEVO STOP 5.0 competitors.',
      fr: 'Titre suprême de stratège ULEVO STOP 5.0.',
    },
    priceCoins: 400,
    rarity: 'lendario',
    glyph: '♟️',
    accentHex: '#A855F7',
  },
  {
    id: 'shop_theme_cyber_neon',
    cosmeticId: 'cyber_neon',
    category: 'theme',
    name: { 'pt-AO': 'Tema Cyber Neon (Acesso Directo)', en: 'Cyber Neon Theme Unlock', fr: 'Thème Cyber Néon' },
    description: {
      'pt-AO': 'Desbloqueia imediatamente o tema futurista Cyber Neon sem esperar pelo nível 2.',
      en: 'Instant unlock for the Cyber Neon high-contrast dark theme.',
      fr: 'Déblocage immédiat du thème Cyber Néon.',
    },
    priceCoins: 120,
    rarity: 'comum',
    glyph: '💠',
    accentHex: '#22D3EE',
  },
  {
    id: 'shop_theme_angola_edition',
    cosmeticId: 'angola_edition',
    category: 'theme',
    name: { 'pt-AO': 'Tema Angola Edition (Acesso Directo)', en: 'Angola Edition Theme Unlock', fr: 'Thème Angola Edition' },
    description: {
      'pt-AO': 'Desbloqueia de imediato o tema nacional carmesim e ouro.',
      en: 'Instant unlock for the crimson and gold Angola Edition theme.',
      fr: 'Déblocage immédiat du thème Angola Edition.',
    },
    priceCoins: 200,
    rarity: 'raro',
    glyph: '🇦🇴',
    accentHex: '#FACC15',
  },
  {
    id: 'shop_avatar_palanca_commander',
    cosmeticId: 'palanca_commander',
    category: 'avatar',
    name: { 'pt-AO': 'Avatar Comandante Palanca 6.0', en: 'Palanca Commander 6.0 Avatar', fr: 'Avatar Commandant Palanca 6.0' },
    description: {
      'pt-AO': 'Insígnia táctica da temporada global para capitães de clube e líderes.',
      en: 'Tactical global-ecosystem insignia forged for club captains.',
      fr: 'Insigne tactique de la saison mondiale pour capitaines de club.',
    },
    priceCoins: 360,
    rarity: 'lendario',
    glyph: '🛡️',
    accentHex: '#10B981',
  },
  {
    id: 'shop_frame_global_emerald',
    cosmeticId: 'global_emerald',
    category: 'frame',
    name: { 'pt-AO': 'Moldura Esmeralda Global 6.0', en: 'Global Emerald 6.0 Frame', fr: 'Cadre Émeraude Global 6.0' },
    description: {
      'pt-AO': 'Contorno duplo em esmeralda africana e ouro para torneios internacionais.',
      en: 'Dual emerald and gold crest frame for international tournaments.',
      fr: 'Bordure double émeraude et or pour tournois internationaux.',
    },
    priceCoins: 260,
    rarity: 'epico',
    glyph: '💠',
    accentHex: '#10B981',
  },
  {
    id: 'shop_fx_championship_confetti',
    cosmeticId: 'championship_confetti',
    category: 'fx',
    name: { 'pt-AO': 'Celebração Chuva de Campeão 6.0', en: 'Championship Confetti FX', fr: 'Effet Pluie de Champion' },
    description: {
      'pt-AO': 'Chuva de confetis dourados e esmeralda ao conquistar o pódio final.',
      en: 'Golden & emerald championship shower upon podium victory.',
      fr: 'Pluie dorée et émeraude sur le podium final.',
    },
    priceCoins: 300,
    rarity: 'epico',
    glyph: '🎊',
    accentHex: '#34D399',
  },
  {
    id: 'shop_title_kwanza_legend',
    cosmeticId: 'kwanza_legend',
    category: 'title',
    name: { 'pt-AO': 'Título: Lenda do Kwanza 6.0', en: 'Title: Kwanza Legend 6.0', fr: 'Titre : Légende du Kwanza 6.0' },
    description: {
      'pt-AO': 'Título prestigiado da edição 6.0 reconhecido em todo o ecossistema global.',
      en: 'Prestigious 6.0 ecosystem title recognized across global leaderboards.',
      fr: 'Titre prestigieux de l’écosystème mondial 6.0.',
    },
    priceCoins: 420,
    rarity: 'lendario',
    glyph: '🌊',
    accentHex: '#0EA5E9',
  },
];

export const ANGOLA_SCHOOL_PRESETS: Array<{
  id: string;
  name: string;
  province: string;
  tierLabel: string;
}> = [
  { id: 'imel_luanda', name: 'IMEL — Instituto Médio de Economia de Luanda', province: 'Luanda', tierLabel: 'Ensino Médio' },
  { id: 'uan_luanda', name: 'Universidade Agostinho Neto (UAN)', province: 'Luanda', tierLabel: 'Universitário' },
  { id: 'isptec_luanda', name: 'ISPTEC — Instituto Superior Politécnico', province: 'Luanda', tierLabel: 'Universitário' },
  { id: 'oscar_ribas', name: 'Universidade Óscar Ribas', province: 'Luanda', tierLabel: 'Universitário' },
  { id: 'katyavala_bgu', name: 'Universidade Katyavala Bwila', province: 'Benguela', tierLabel: 'Universitário' },
  { id: 'liceu_huambo', name: 'Liceu Nacional do Huambo', province: 'Huambo', tierLabel: 'Ensino Secundário' },
  { id: 'lubango_politecnico', name: 'Instituto Politécnico da Huíla', province: 'Huíla', tierLabel: 'Ensino Médio' },
  { id: 'cabinda_11nov', name: 'Universidade 11 de Novembro', province: 'Cabinda', tierLabel: 'Universitário' },
];

export const COMPETITIVE_RANKS: CompetitiveRankInfo[] = [
  { id: 'apprentice', label: { 'pt-AO': 'Aprendiz', en: 'Apprentice', fr: 'Apprenti' }, minRating: 0, accentHex: '#94A3B8', badgeText: 'APR' },
  { id: 'tactician', label: { 'pt-AO': 'Táctico', en: 'Tactician', fr: 'Tacticien' }, minRating: 1050, accentHex: '#22C55E', badgeText: 'TAC' },
  { id: 'veteran', label: { 'pt-AO': 'Veterano', en: 'Veteran', fr: 'Vétéran' }, minRating: 1200, accentHex: '#38BDF8', badgeText: 'VET' },
  { id: 'luanda_master', label: { 'pt-AO': 'Mestre de Luanda', en: 'Luanda Master', fr: 'Maître de Luanda' }, minRating: 1400, accentHex: '#A855F7', badgeText: 'MST' },
  { id: 'grandmaster', label: { 'pt-AO': 'Grão-Mestre', en: 'Grandmaster', fr: 'Grand Maître' }, minRating: 1650, accentHex: '#F59E0B', badgeText: 'GM' },
  { id: 'world_legend', label: { 'pt-AO': 'Lenda Mundial', en: 'World Legend', fr: 'Légende Mondiale' }, minRating: 1900, accentHex: '#FACC15', badgeText: 'LND' },
];

export function getCompetitiveRankTier(rating: number): CompetitiveRankInfo {
  const safe = Math.max(0, Math.round(rating || 1000));
  for (let i = COMPETITIVE_RANKS.length - 1; i >= 0; i--) {
    if (safe >= COMPETITIVE_RANKS[i].minRating) return COMPETITIVE_RANKS[i];
  }
  return COMPETITIVE_RANKS[0];
}

export const REPUTATION_TIERS: ReputationTierInfo[] = [
  { id: 'suspect', label: { 'pt-AO': 'Em Observação', en: 'Under Review', fr: 'En Observation' }, minReputation: 0, accentHex: '#EF4444', badgeText: 'OBS' },
  { id: 'neutral', label: { 'pt-AO': 'Fair-Play Padrão', en: 'Standard Fair-Play', fr: 'Fair-Play Standard' }, minReputation: 80, accentHex: '#94A3B8', badgeText: 'STD' },
  { id: 'respected', label: { 'pt-AO': 'Competidor Respeitado', en: 'Respected Competitor', fr: 'Compétiteur Respecté' }, minReputation: 150, accentHex: '#38BDF8', badgeText: 'RSP' },
  { id: 'exemplar', label: { 'pt-AO': 'Honra Exemplar', en: 'Exemplar Honor', fr: 'Honneur Exemplaire' }, minReputation: 300, accentHex: '#10B981', badgeText: 'EXM' },
  { id: 'ambassador', label: { 'pt-AO': 'Embaixador Global', en: 'Global Ambassador', fr: 'Ambassadeur Mondial' }, minReputation: 500, accentHex: '#F5C75E', badgeText: 'AMB' },
];

export function getReputationTier(reputation: number | undefined): ReputationTierInfo {
  const safe = Math.max(0, Math.round(typeof reputation === 'number' ? reputation : 100));
  for (let i = REPUTATION_TIERS.length - 1; i >= 0; i--) {
    if (safe >= REPUTATION_TIERS[i].minReputation) return REPUTATION_TIERS[i];
  }
  return REPUTATION_TIERS[1];
}

export const CAREER_MILESTONES: CareerMilestoneDef[] = [
  {
    id: 'career_first_5',
    title: { 'pt-AO': 'Primeiros 5 Duelos', en: 'First 5 Matches', fr: '5 Premiers Matchs' },
    description: { 'pt-AO': 'Completa 5 partidas verificadas', en: 'Complete 5 verified matches', fr: 'Complète 5 matchs vérifiés' },
    metric: 'games',
    target: 5,
    badgeGlyph: '🎯',
  },
  {
    id: 'career_wins_10',
    title: { 'pt-AO': 'Decacampeão', en: '10 Victories', fr: '10 Victoires' },
    description: { 'pt-AO': 'Conquista 10 vitórias na carreira', en: 'Earn 10 career victories', fr: 'Remporte 10 victoires en carrière' },
    metric: 'wins',
    target: 10,
    badgeGlyph: '🏆',
  },
  {
    id: 'career_rep_300',
    title: { 'pt-AO': 'Guardião Fair-Play', en: 'Fair-Play Guardian', fr: 'Gardien Fair-Play' },
    description: { 'pt-AO': 'Atinge 300 pontos de reputação', en: 'Reach 300 reputation points', fr: 'Atteins 300 points de réputation' },
    metric: 'reputation',
    target: 300,
    badgeGlyph: '🤝',
  },
  {
    id: 'career_xp_5000',
    title: { 'pt-AO': 'Veterano 5.000 XP', en: '5,000 XP Veteran', fr: 'Vétéran 5 000 XP' },
    description: { 'pt-AO': 'Acumula 5.000 XP totais', en: 'Accumulate 5,000 total XP', fr: 'Cumule 5 000 XP totaux' },
    metric: 'xp',
    target: 5000,
    badgeGlyph: '⚡',
  },
  {
    id: 'career_mvp_5',
    title: { 'pt-AO': 'Ícone MVP', en: 'MVP Icon', fr: 'Icône MVP' },
    description: { 'pt-AO': 'Eleito MVP em 5 partidas', en: 'Earned Match MVP 5 times', fr: 'Élu MVP 5 fois' },
    metric: 'mvp',
    target: 5,
    badgeGlyph: '⭐',
  },
];

export const TOURNAMENT_STAGES: Array<{
  id: TournamentStage;
  label: Record<LanguageCode, string>;
}> = [
  { id: 'qualifiers', label: { 'pt-AO': 'Qualificações', en: 'Qualifiers', fr: 'Qualifications' } },
  { id: 'groups', label: { 'pt-AO': 'Fase de Grupos', en: 'Group Stage', fr: 'Phase de Groupes' } },
  { id: 'knockout', label: { 'pt-AO': 'Eliminatórias', en: 'Knockout', fr: 'Éliminatoires' } },
  { id: 'semifinal', label: { 'pt-AO': 'Meias-Finais', en: 'Semifinals', fr: 'Demi-finales' } },
  { id: 'final', label: { 'pt-AO': 'Grande Final', en: 'Grand Final', fr: 'Grande Finale' } },
  { id: 'completed', label: { 'pt-AO': 'Concluído', en: 'Completed', fr: 'Terminé' } },
];

export function buildTournamentGroups(participantNames: string[]): TournamentGroupStanding[] {
  const names = participantNames.map((n) => n.trim()).filter(Boolean).slice(0, 32);
  if (names.length === 0) return [];
  const groupLabels = names.length > 8 ? ['Grupo A', 'Grupo B', 'Grupo C', 'Grupo D'] : names.length > 3 ? ['Grupo A', 'Grupo B'] : ['Grupo A'];
  return names.map((name, idx) => ({
    groupName: groupLabels[idx % groupLabels.length],
    participantName: name,
    played: 0,
    wins: 0,
    points: 0,
    diff: 0,
  }));
}

export function generateChampionshipSchedule(participantNames: string[], startIsoDate?: string): TournamentScheduleItem[] {
  const names = participantNames.map((n) => n.trim()).filter(Boolean).slice(0, 16);
  const baseDate = startIsoDate ? new Date(startIsoDate) : new Date();
  const baseMs = Number.isNaN(baseDate.getTime()) ? Date.now() : baseDate.getTime();
  const fmt = (offsetDays: number) => new Date(baseMs + offsetDays * 86_400_000).toISOString().slice(0, 10);

  if (names.length < 2) {
    return [
      { id: 'sched_qual', roundLabel: 'Qualificação Aberta', scheduledAt: fmt(0), matchup: `${names[0] || 'Inscrito 1'} vs Vaga Aberta` },
      { id: 'sched_final', roundLabel: 'Grande Final', scheduledAt: fmt(2), matchup: 'Vencedor Q1 vs Vencedor Q2' },
    ];
  }
  const items: TournamentScheduleItem[] = [];
  for (let i = 0; i < names.length; i += 2) {
    const a = names[i];
    const b = names[i + 1] || 'BYE';
    const stageName = names.length > 4 ? 'Fase de Grupos / Quartos' : names.length > 2 ? 'Meias-Finais' : 'Grande Final';
    items.push({
      id: `sched_${i / 2 + 1}`,
      roundLabel: stageName,
      scheduledAt: fmt(Math.floor(i / 4)),
      matchup: `${a} vs ${b}`,
    });
  }
  items.push({
    id: 'sched_grand_final',
    roundLabel: 'Grande Final Global',
    scheduledAt: fmt(3),
    matchup: 'Campeão Chave A vs Campeão Chave B',
  });
  return items;
}

export function buildInterClubWar(params: {
  opponentClubId: string;
  opponentClubName: string;
  opponentTag: string;
  roomCode?: string;
}): ClubWarMatch {
  return {
    id: `war_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    opponentClubId: params.opponentClubId,
    opponentClubName: params.opponentClubName.slice(0, 48),
    opponentTag: params.opponentTag.slice(0, 6).toUpperCase(),
    clubScore: 0,
    opponentScore: 0,
    status: 'scheduled',
    roomCode: params.roomCode,
    createdAt: Date.now(),
  };
}

export function buildTournamentBracket(participantNames: string[]): TournamentBracketMatch[] {
  const names = participantNames.map((n) => n.trim()).filter(Boolean).slice(0, 16);
  if (names.length < 2) {
    return [
      {
        id: 'qf_1',
        stageLabel: 'Final',
        playerA: names[0] || 'A aguardar inscrito',
        playerB: 'Vaga Aberta',
        winnerName: null,
        status: 'pending',
      },
    ];
  }
  const matches: TournamentBracketMatch[] = [];
  const stageLabel = names.length > 4 ? 'Quartas de Final' : names.length > 2 ? 'Meias-Finais' : 'Grande Final';
  for (let i = 0; i < names.length; i += 2) {
    const playerA = names[i];
    const playerB = names[i + 1] || 'BYE (Apuramento Directo)';
    const isBye = !names[i + 1];
    matches.push({
      id: `m_${Math.floor(i / 2) + 1}`,
      stageLabel,
      playerA,
      playerB,
      winnerName: isBye ? playerA : null,
      status: isBye ? 'completed' : 'pending',
    });
  }
  return matches;
}

export function computeProgressionUnlocks(stats: {
  level: number;
  wins: number;
  gamesPlayed: number;
  bestScore: number;
  seasonXp?: number;
  mvpCount?: number;
  reputation?: number;
  achievements: string[];
}): string[] {
  const unlocked = new Set<string>([
    'crown_pro',
    'luanda_striker',
    'none',
    'crown_burst',
    'rookie_stop',
    'gold_ultra',
    'light_premium',
    'dark_pro',
    'minimal_pro',
    'obsidian_gold',
    'daylight_ivory',
  ]);
  const ach = new Set(stats.achievements || []);
  const sXp = stats.seasonXp || 0;
  const mvps = stats.mvpCount || 0;
  const rep = typeof stats.reputation === 'number' ? stats.reputation : 100;

  if (stats.level >= 2 || stats.gamesPlayed >= 2) {
    unlocked.add('kizomba_star');
    unlocked.add('kuduro_pulse');
    unlocked.add('cyber_neon');
  }
  if (stats.level >= 2 || stats.wins >= 1) {
    unlocked.add('color_pop');
  }
  if (stats.level >= 3 || sXp >= 450) {
    unlocked.add('baobab_sage');
    unlocked.add('palanca_negra');
    unlocked.add('angola_edition');
  }
  if (stats.wins >= 1 || sXp >= 150) unlocked.add('gold_prime');
  if (stats.wins >= 2) unlocked.add('solar_flare');
  if (stats.wins >= 3) unlocked.add('cyber_queen');
  if (stats.wins >= 5) unlocked.add('sable_king');
  if (ach.has('lightning_reflex')) unlocked.add('velvet_ace');
  if (stats.bestScore >= 150 || ach.has('secret_palanca')) unlocked.add('emerald_palanca');
  if (stats.level >= 4 || stats.gamesPlayed >= 25 || ach.has('secret_centurion')) {
    unlocked.add('royal_purple');
    unlocked.add('aurora_wave');
  }
  if (ach.has('national_champion')) unlocked.add('angola_flame');
  if (stats.level >= 6 || sXp >= 2400) unlocked.add('diamond_cup');

  // Titles
  if (stats.wins >= 2 || ach.has('lightning_reflex')) unlocked.add('luanda_sprinter');
  if (stats.gamesPlayed >= 5 || ach.has('angola_master')) unlocked.add('cultural_sage');
  if (mvps >= 1 || stats.level >= 3) unlocked.add('mvp_collector');
  if (stats.level >= 4 || ach.has('national_champion')) unlocked.add('national_star');
  if (stats.level >= 6 || stats.wins >= 10) unlocked.add('prime_champion');
  if (stats.level >= 8 || ach.has('secret_palanca') || stats.bestScore >= 150) {
    unlocked.add('palanca_legend');
  }
  if (stats.level >= 5 || rep >= 300) {
    unlocked.add('career_diplomat');
  }

  for (const tier of CURRENT_SEASON.tiers) {
    if (sXp >= tier.requiredSeasonXp) unlocked.add(tier.rewardId);
  }

  return Array.from(unlocked);
}

export function computeMatchMvp(
  players: RoomPlayer[],
  roundHistory: RoundResult[],
): MatchMvpInfo | null {
  const competitors = players.filter((p) => !p.isSpectator);
  if (competitors.length === 0) return null;

  const statsMap = new Map<
    string,
    { validAnswers: number; uniqueAnswers: number; stopsTriggered: number }
  >();
  for (const p of competitors) {
    statsMap.set(p.id, { validAnswers: 0, uniqueAnswers: 0, stopsTriggered: 0 });
  }

  for (const round of roundHistory) {
    if (round.stoppedByPlayerId && statsMap.has(round.stoppedByPlayerId)) {
      statsMap.get(round.stoppedByPlayerId)!.stopsTriggered += 1;
    }
    for (const sum of round.playerSummaries) {
      const bucket = statsMap.get(sum.playerId);
      if (!bucket) continue;
      for (const entry of sum.entries) {
        if (entry.isValid) {
          bucket.validAnswers += 1;
          if (!entry.isDuplicate) bucket.uniqueAnswers += 1;
        }
      }
    }
  }

  const ranked = [...competitors].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const sb = statsMap.get(b.id)!;
    const sa = statsMap.get(a.id)!;
    if (sb.uniqueAnswers !== sa.uniqueAnswers) return sb.uniqueAnswers - sa.uniqueAnswers;
    if (sb.validAnswers !== sa.validAnswers) return sb.validAnswers - sa.validAnswers;
    return sb.stopsTriggered - sa.stopsTriggered;
  });

  const winner = ranked[0];
  const st = statsMap.get(winner.id) || { validAnswers: 0, uniqueAnswers: 0, stopsTriggered: 0 };
  const reason =
    st.uniqueAnswers >= 4
      ? `${st.uniqueAnswers} respostas únicas decisivas`
      : st.stopsTriggered >= 1
        ? `${st.stopsTriggered} STOP rápido(s) + ${winner.score} pts`
        : `Maior pontuação da arena (${winner.score} pts)`;

  return {
    playerId: winner.id,
    uid: winner.uid,
    playerName: winner.name,
    score: winner.score,
    validAnswers: st.validAnswers,
    uniqueAnswers: st.uniqueAnswers,
    stopsTriggered: st.stopsTriggered,
    reason,
  };
}

export function computeMatchAwards(
  players: RoomPlayer[],
  roundHistory: RoundResult[],
  avgSubmitMsByPlayer?: Map<string, number>,
): MatchAwardsSummary {
  const competitors = players.filter((p) => !p.isSpectator);
  if (competitors.length === 0) {
    return {
      mvp: null,
      bestAnswer: null,
      fastestPlayer: null,
      mostConsistent: null,
      bestOverall: null,
    };
  }

  const mvpInfo = computeMatchMvp(players, roundHistory);
  const acc = new Map<
    string,
    {
      name: string;
      score: number;
      roundScores: number[];
      valid: number;
      total: number;
      unique: number;
      stops: number;
      speedBonuses: number;
    }
  >();

  for (const p of competitors) {
    acc.set(p.id, {
      name: p.name,
      score: p.score,
      roundScores: [],
      valid: 0,
      total: 0,
      unique: 0,
      stops: 0,
      speedBonuses: 0,
    });
  }

  let bestAnswer: MatchAwardsSummary['bestAnswer'] = null;
  let bestAnswerWeight = -1;

  for (const round of roundHistory) {
    if (round.stoppedByPlayerId && acc.has(round.stoppedByPlayerId)) {
      acc.get(round.stoppedByPlayerId)!.stops += 1;
    }
    for (const sum of round.playerSummaries) {
      const bucket = acc.get(sum.playerId);
      if (!bucket) continue;
      bucket.roundScores.push(sum.gained);
      if (sum.speedBonus && sum.speedBonus > 0) bucket.speedBonuses += 1;
      for (const entry of sum.entries) {
        bucket.total += 1;
        if (entry.isValid && entry.answer.trim()) {
          bucket.valid += 1;
          if (!entry.isDuplicate) bucket.unique += 1;
          const weight =
            entry.points * 10 +
            (entry.isDuplicate ? 0 : 120) +
            Math.min(30, entry.answer.trim().length * 2);
          if (weight > bestAnswerWeight) {
            bestAnswerWeight = weight;
            bestAnswer = {
              playerId: sum.playerId,
              playerName: sum.playerName,
              word: entry.answer.trim(),
              category: entry.category,
              letter: round.letter,
              valueLabel: `${entry.points} pts`,
              detail: `${entry.isDuplicate ? 'Válida' : 'Única'} · ${entry.category} (${round.letter})`,
            };
          }
        }
      }
    }
  }

  const entries = Array.from(acc.entries());

  // Fastest player: lowest avgSubmitMs if recorded, otherwise most stops + speed bonuses
  let fastestPlayer: MatchAwardsSummary['fastestPlayer'] = null;
  const timed = entries
    .map(([id, st]) => ({ id, st, ms: avgSubmitMsByPlayer?.get(id) }))
    .filter((item): item is { id: string; st: NonNullable<ReturnType<typeof acc.get>>; ms: number } =>
      typeof item.ms === 'number' && Number.isFinite(item.ms) && item.ms > 0,
    )
    .sort((a, b) => a.ms - b.ms);
  if (timed.length > 0) {
    const top = timed[0];
    fastestPlayer = {
      playerId: top.id,
      playerName: top.st.name,
      valueLabel: `${(top.ms / 1000).toFixed(1)}s`,
      detail: 'Tempo médio de submissão mais rápido',
    };
  } else {
    const byStops = [...entries].sort((a, b) => {
      if (b[1].stops !== a[1].stops) return b[1].stops - a[1].stops;
      if (b[1].speedBonuses !== a[1].speedBonuses) return b[1].speedBonuses - a[1].speedBonuses;
      return b[1].score - a[1].score;
    });
    const top = byStops[0];
    if (top && (top[1].stops > 0 || top[1].speedBonuses > 0)) {
      fastestPlayer = {
        playerId: top[0],
        playerName: top[1].name,
        valueLabel: `${top[1].stops} STOP`,
        detail: `${top[1].stops} STOP(s) accionado(s)`,
      };
    }
  }

  // Most consistent: highest accuracy % (tie-break by lowest score variance across rounds)
  const consistencyRanked = [...entries]
    .filter(([, st]) => st.total > 0)
    .map(([id, st]) => {
      const accuracy = st.valid / st.total;
      const mean =
        st.roundScores.length > 0
          ? st.roundScores.reduce((a, b) => a + b, 0) / st.roundScores.length
          : 0;
      const variance =
        st.roundScores.length > 1
          ? st.roundScores.reduce((a, b) => a + (b - mean) ** 2, 0) / st.roundScores.length
          : 0;
      return { id, st, accuracy, variance };
    })
    .sort((a, b) => {
      if (Math.abs(b.accuracy - a.accuracy) > 0.001) return b.accuracy - a.accuracy;
      if (a.variance !== b.variance) return a.variance - b.variance;
      return b.st.valid - a.st.valid;
    });
  const mostConsistentTop = consistencyRanked[0];
  const mostConsistent = mostConsistentTop
    ? {
        playerId: mostConsistentTop.id,
        playerName: mostConsistentTop.st.name,
        valueLabel: `${Math.round(mostConsistentTop.accuracy * 100)}%`,
        detail: `${mostConsistentTop.st.valid}/${mostConsistentTop.st.total} respostas válidas`,
      }
    : null;

  // Best overall: weighted composite of score, unique ratio, accuracy, and stops
  const overallRanked = [...entries]
    .map(([id, st]) => {
      const accuracyPct = st.total > 0 ? Math.round((st.valid / st.total) * 100) : 0;
      const rating = Math.round(st.score + st.unique * 4 + accuracyPct * 0.6 + st.stops * 10);
      return { id, st, rating, accuracyPct };
    })
    .sort((a, b) => b.rating - a.rating);
  const bestOverallTop = overallRanked[0];
  const bestOverall = bestOverallTop
    ? {
        playerId: bestOverallTop.id,
        playerName: bestOverallTop.st.name,
        valueLabel: `${bestOverallTop.rating} índ.`,
        detail: `${bestOverallTop.st.score} pts · ${bestOverallTop.st.unique} únicas · ${bestOverallTop.accuracyPct}%`,
      }
    : null;

  return {
    mvp: mvpInfo
      ? {
          playerId: mvpInfo.playerId,
          playerName: mvpInfo.playerName,
          valueLabel: `${mvpInfo.score} pts`,
          detail: mvpInfo.reason,
        }
      : null,
    bestAnswer,
    fastestPlayer,
    mostConsistent,
    bestOverall,
  };
}

export const QUICK_CHAT_PRESETS: string[] = [
  'Boa sorte a todos!',
  'Bela palavra!',
  'Quase que fazia STOP!',
  'Vamos para a revanche!',
  'Grande ronda!',
  'Estou pronto!',
];

export function mergePersonalRecords(
  prev: PersonalRecords | undefined,
  delta: {
    bestRoundScore?: number;
    validWords?: number;
    uniqueWords?: number;
    stopsTriggered?: number;
    isMvp?: boolean;
    matchScore?: number;
    winStreak?: number;
  },
): PersonalRecords {
  const base: PersonalRecords = prev || {
    bestRoundScore: 0,
    totalValidWords: 0,
    totalUniqueWords: 0,
    totalStopsTriggered: 0,
    mvpCount: 0,
    totalScoreAccumulated: 0,
    highestWinStreak: 0,
  };
  return {
    bestRoundScore: Math.max(base.bestRoundScore || 0, Math.round(delta.bestRoundScore || 0)),
    totalValidWords: (base.totalValidWords || 0) + Math.max(0, Math.round(delta.validWords || 0)),
    totalUniqueWords: (base.totalUniqueWords || 0) + Math.max(0, Math.round(delta.uniqueWords || 0)),
    totalStopsTriggered:
      (base.totalStopsTriggered || 0) + Math.max(0, Math.round(delta.stopsTriggered || 0)),
    mvpCount: (base.mvpCount || 0) + (delta.isMvp ? 1 : 0),
    totalScoreAccumulated:
      (base.totalScoreAccumulated || 0) + Math.max(0, Math.round(delta.matchScore || 0)),
    highestWinStreak: Math.max(base.highestWinStreak || 0, Math.round(delta.winStreak || 0)),
  };
}

export function calculateLevelFromXp(xp: number): {
  level: number;
  currentLevelXp: number;
  nextLevelXp: number;
  progressPct: number;
} {
  const safeXp = Math.max(0, Math.floor(xp));
  const level = Math.floor(Math.sqrt(safeXp / 100)) + 1;
  const baseForCurrent = (level - 1) * (level - 1) * 100;
  const baseForNext = level * level * 100;
  const span = Math.max(100, baseForNext - baseForCurrent);
  const progressPct = Math.min(100, Math.round(((safeXp - baseForCurrent) / span) * 100));
  return {
    level,
    currentLevelXp: safeXp - baseForCurrent,
    nextLevelXp: span,
    progressPct,
  };
}

export const TOURNAMENT_SCOPES: Array<{
  id: TournamentScopeTier;
  label: Record<LanguageCode, string>;
  description: Record<LanguageCode, string>;
}> = [
  {
    id: 'escolar',
    label: { 'pt-AO': 'Escolar / Universitário', en: 'School / University', fr: 'Scolaire / Universitaire' },
    description: {
      'pt-AO': 'Competições entre turmas, escolas, colégios e faculdades.',
      en: 'Competitions across schools, classes, and universities.',
      fr: 'Compétitions entre écoles, lycées et universités.',
    },
  },
  {
    id: 'provincial',
    label: { 'pt-AO': 'Provincial (21 Províncias)', en: 'Provincial League', fr: 'Ligue Provinciale' },
    description: {
      'pt-AO': 'Disputa oficial por província de Angola.',
      en: 'Official provincial rivalry cup.',
      fr: 'Coupe provinciale officielle.',
    },
  },
  {
    id: 'nacional',
    label: { 'pt-AO': 'Nacional de Angola', en: 'Angola National', fr: 'National d’Angola' },
    description: {
      'pt-AO': 'Campeonato nacional unificando todas as províncias.',
      en: 'National championship across all provinces.',
      fr: 'Championnat national réunissant toutes les provinces.',
    },
  },
  {
    id: 'africano',
    label: { 'pt-AO': 'Campeonato Africano', en: 'African Championship', fr: 'Championnat Africain' },
    description: {
      'pt-AO': 'Liga continental PALOP & África Austral/Lusófona.',
      en: 'Continental championship across African nations.',
      fr: 'Championnat continental africain.',
    },
  },
  {
    id: 'mundial',
    label: { 'pt-AO': 'Copa do Mundo ULEVO', en: 'ULEVO World Cup', fr: 'Coupe du Monde ULEVO' },
    description: {
      'pt-AO': 'Torneio internacional aberto em PT-AO, EN e FR.',
      en: 'Global championship in PT-AO, EN, and FR.',
      fr: 'Tournoi mondial ouvert en PT-AO, EN et FR.',
    },
  },
];

export const LEAGUE_DIVISIONS: Array<{
  id: LeagueTierId;
  label: Record<LanguageCode, string>;
  minXp: number;
  maxXp: number | null;
  accentHex: string;
  badgeText: string;
}> = [
  {
    id: 'bronze',
    label: { 'pt-AO': 'Liga Bronze', en: 'Bronze League', fr: 'Ligue Bronze' },
    minXp: 0,
    maxXp: 399,
    accentHex: '#C27D38',
    badgeText: 'BRZ',
  },
  {
    id: 'silver',
    label: { 'pt-AO': 'Liga Prata', en: 'Silver League', fr: 'Ligue Argent' },
    minXp: 400,
    maxXp: 1199,
    accentHex: '#94A3B8',
    badgeText: 'PRT',
  },
  {
    id: 'gold',
    label: { 'pt-AO': 'Liga Ouro', en: 'Gold League', fr: 'Ligue Or' },
    minXp: 1200,
    maxXp: 2799,
    accentHex: '#F59E0B',
    badgeText: 'OUR',
  },
  {
    id: 'platinum',
    label: { 'pt-AO': 'Liga Platina', en: 'Platinum League', fr: 'Ligue Platine' },
    minXp: 2800,
    maxXp: 5499,
    accentHex: '#22D3EE',
    badgeText: 'PLT',
  },
  {
    id: 'diamond',
    label: { 'pt-AO': 'Liga Diamante', en: 'Diamond League', fr: 'Ligue Diamant' },
    minXp: 5500,
    maxXp: 9999,
    accentHex: '#818CF8',
    badgeText: 'DIA',
  },
  {
    id: 'ultra_prime',
    label: { 'pt-AO': 'Ultra Prime', en: 'Ultra Prime', fr: 'Ultra Prime' },
    minXp: 10000,
    maxXp: null,
    accentHex: '#F5C75E',
    badgeText: 'ULT',
  },
];

export function getPlayerLeagueDivision(xp: number): LeagueDivisionInfo {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  let idx = 0;
  for (let i = LEAGUE_DIVISIONS.length - 1; i >= 0; i--) {
    if (safeXp >= LEAGUE_DIVISIONS[i].minXp) {
      idx = i;
      break;
    }
  }
  const current = LEAGUE_DIVISIONS[idx];
  const next = LEAGUE_DIVISIONS[idx + 1] || null;
  if (!next) {
    return {
      ...current,
      progressPct: 100,
      xpToNext: 0,
    };
  }
  const span = Math.max(1, next.minXp - current.minXp);
  const progressPct = Math.min(100, Math.round(((safeXp - current.minXp) / span) * 100));
  return {
    ...current,
    nextDivisionLabel: next.label,
    progressPct,
    xpToNext: Math.max(0, next.minXp - safeXp),
  };
}

export function summarizeRoundPerformance(
  players: RoomPlayer[],
  roundHistory: RoundResult[],
): RoundCompetitorStats[] {
  const competitors = players.filter((p) => !p.isSpectator);
  const map = new Map<
    string,
    { validWords: number; uniqueWords: number; totalSlots: number; stopsTriggered: number }
  >();

  for (const p of competitors) {
    map.set(p.id, { validWords: 0, uniqueWords: 0, totalSlots: 0, stopsTriggered: 0 });
  }

  for (const round of roundHistory) {
    if (round.stoppedByPlayerId && map.has(round.stoppedByPlayerId)) {
      map.get(round.stoppedByPlayerId)!.stopsTriggered += 1;
    }
    for (const sum of round.playerSummaries) {
      const st = map.get(sum.playerId);
      if (!st) continue;
      for (const entry of sum.entries) {
        st.totalSlots += 1;
        if (entry.isValid) {
          st.validWords += 1;
          if (!entry.isDuplicate) st.uniqueWords += 1;
        }
      }
    }
  }

  return competitors
    .map((p) => {
      const st = map.get(p.id) || {
        validWords: 0,
        uniqueWords: 0,
        totalSlots: 0,
        stopsTriggered: 0,
      };
      const accuracyPct =
        st.totalSlots > 0 ? Math.round((st.validWords / st.totalSlots) * 100) : 0;
      return {
        playerId: p.id,
        playerName: p.name,
        score: p.score,
        validWords: st.validWords,
        uniqueWords: st.uniqueWords,
        stopsTriggered: st.stopsTriggered,
        accuracyPct,
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.uniqueWords !== a.uniqueWords) return b.uniqueWords - a.uniqueWords;
      if (b.validWords !== a.validWords) return b.validWords - a.validWords;
      return b.stopsTriggered - a.stopsTriggered;
    });
}

export function resolveCompetitiveTiebreaker(
  players: RoomPlayer[],
  roundHistory: RoundResult[],
): {
  ordered: RoundCompetitorStats[];
  winnerIds: string[];
  tieBrokenByMetric: boolean;
} {
  const ordered = summarizeRoundPerformance(players, roundHistory);
  if (ordered.length === 0) {
    return { ordered: [], winnerIds: [], tieBrokenByMetric: false };
  }
  const top = ordered[0];
  const sameScore = ordered.filter((item) => item.score === top.score);
  if (sameScore.length <= 1) {
    return { ordered, winnerIds: [top.playerId], tieBrokenByMetric: false };
  }

  // Exact match on all tiebreak dimensions stays a true co-win; otherwise highest tiebreak metric wins cleanly
  const exactTieWinners = ordered
    .filter(
      (item) =>
        item.score === top.score &&
        item.uniqueWords === top.uniqueWords &&
        item.validWords === top.validWords &&
        item.stopsTriggered === top.stopsTriggered,
    )
    .map((item) => item.playerId);

  return {
    ordered,
    winnerIds: exactTieWinners,
    tieBrokenByMetric: exactTieWinners.length < sameScore.length,
  };
}

const BOT_COMMON_WORDS: Record<
  LanguageCode,
  Record<
    'person' | 'animal' | 'place' | 'food' | 'object' | 'profession' | 'sport' | 'color' | 'generic',
    Record<string, string[]>
  >
> = {
  'pt-AO': {
    person: {
      A: ['António', 'Ana', 'Adilson'], B: ['Beatriz', 'Bruno', 'Bernardo'], C: ['Carlos', 'Carla', 'Celso'],
      D: ['Diogo', 'Daniela', 'Domingos'], E: ['Eduardo', 'Elsa', 'Emanuel'], F: ['Fábio', 'Fátima', 'Fernando'],
      G: ['Gabriel', 'Gisela', 'Gonçalo'], H: ['Henrique', 'Helena', 'Hélder'], I: ['Inês', 'Igor', 'Isabel'],
      J: ['João', 'Joana', 'José'], K: ['Kelson', 'Katila', 'Kiluanji'], L: ['Lucas', 'Luana', 'Lúcia'],
      M: ['Mateus', 'Maria', 'Mário'], N: ['Nuno', 'Nádia', 'Nelson'], O: ['Orlando', 'Olívia', 'Osvaldo'],
      P: ['Paulo', 'Patrícia', 'Pedro'], Q: ['Quim', 'Quésia'], R: ['Rafael', 'Raquel', 'Rodrigo'],
      S: ['Sérgio', 'Sofia', 'Samuel'], T: ['Tiago', 'Tatiana', 'Telma'], U: ['Ulisses', 'Úrsula'],
      V: ['Vítor', 'Vanessa', 'Valter'], W: ['Wilson', 'Walter', 'Wanessa'], X: ['Xavier', 'Ximena'],
      Y: ['Yuri', 'Yara', 'Yasmin'], Z: ['Zé', 'Zuleica', 'Zacarias'],
    },
    animal: {
      A: ['Antílope', 'Águia'], B: ['Búfalo', 'Baleia'], C: ['Cão', 'Camelo', 'Crocodilo'],
      D: ['Dromedário', 'Doninha'], E: ['Elefante', 'Esquilo'], F: ['Falcão', 'Flamingo'],
      G: ['Girafa', 'Galo', 'Gazela'], H: ['Hiena', 'Hipopótamo'], I: ['Iguana', 'Impala'],
      J: ['Jacaré', 'Jaguar'], K: ['Koala', 'Kiwi'], L: ['Leão', 'Leopardo', 'Lobo'],
      M: ['Macaco', 'Morcego'], N: ['Naja', 'Nambu'], O: ['Onça', 'Ovelha'],
      P: ['Palanca Negra', 'Pato', 'Pantera'], Q: ['Quati', 'Quero-quero'], R: ['Rinoceronte', 'Rato'],
      S: ['Sapo', 'Serpente'], T: ['Tigre', 'Tartaruga'], U: ['Urso', 'Urubu'],
      V: ['Vaca', 'Veado'], W: ['Wombat', 'Wallaby'], X: ['Xexéu', 'Xaréu'],
      Y: ['Yak', 'Yorkshire'], Z: ['Zebra', 'Zebu'],
    },
    place: {
      A: ['Angola', 'Ambriz', 'Alemanha'], B: ['Benguela', 'Bié', 'Brasil'], C: ['Cabinda', 'Cuanza Sul', 'Cunene'],
      D: ['Dondo', 'Dinamarca'], E: ['Espanha', 'Egipto'], F: ['França', 'Funchal'],
      G: ['Gabela', 'Gana'], H: ['Huambo', 'Huíla', 'Holanda'], I: ['Itália', 'Icolo e Bengo'],
      J: ['Japão', 'Jamaica'], K: ['Kuito', 'Kenia'], L: ['Luanda', 'Lobito', 'Lunda Norte'],
      M: ['Malanje', 'Moxico', 'Moçambique'], N: ['Namibe', 'Namíbia', 'Ndola'], O: ['Ondjiva', 'Omã'],
      P: ['Portugal', 'Porto Amboim'], Q: ['Quibala', 'Quénia'], R: ['Rússia', 'Roma'],
      S: ['Saurimo', 'Soyo', 'Sumbe'], T: ['Tômbwa', 'Tunísia'], U: ['Uíge', 'Uruguai'],
      V: ['Viana', 'Vietname'], W: ['Waku Kungo', 'Washington'], X: ['Xangongo', 'Xá-Muteba'],
      Y: ['Yaoundé', 'Yemen'], Z: ['Zaire', 'Zâmbia'],
    },
    food: {
      A: ['Arroz', 'Abacate', 'Atum'], B: ['Banana', 'Bolo', 'Bife'], C: ['Calulu', 'Caju', 'Chouriço'],
      D: ['Dendém', 'Doce'], E: ['Esparguete', 'Ervilha'], F: ['Funge', 'Feijão', 'Frango'],
      G: ['Goiaba', 'Gelado'], H: ['Hambúrguer', 'Hortelã'], I: ['Iogurte', 'Inhame'],
      J: ['Jaca', 'Jindungo'], K: ['Kizaca', 'Kiwi'], L: ['Laranja', 'Lagosta'],
      M: ['Mufete', 'Manga', 'Muamba'], N: ['Nectarina', 'Nabo'], O: ['Ovo', 'Omelete'],
      P: ['Papaia', 'Peixe', 'Pão'], Q: ['Queijo', 'Quiabo'], R: ['Rissol', 'Repolho'],
      S: ['Sopa', 'Salada'], T: ['Tomate', 'Tangerina'], U: ['Uva', 'Umbigo'],
      V: ['Vinho', 'Vagem'], W: ['Waffle', 'Wasabi'], X: ['Xarope', 'Xima'],
      Y: ['Yakisoba', 'Yam'], Z: ['Zimbro', 'Zimboa'],
    },
    object: {
      A: ['Anel', 'Armário'], B: ['Bola', 'Banco', 'Balde'], C: ['Cadeira', 'Caderno', 'Caneta'],
      D: ['Dado', 'Disco'], E: ['Espelho', 'Escada'], F: ['Faca', 'Fogão'],
      G: ['Garfo', 'Garrafa'], H: ['Harpão', 'Hélice'], I: ['Impressora', 'Íman'],
      J: ['Janela', 'Jarro'], K: ['Kit', 'Keyboard'], L: ['Livro', 'Lápis'],
      M: ['Mesa', 'Mala', 'Martelo'], N: ['Navio', 'Novelo'], O: ['Óculos', 'Ouro'],
      P: ['Prato', 'Porta'], Q: ['Quadro', 'Quarto'], R: ['Relógio', 'Rádio'],
      S: ['Sapato', 'Sofá'], T: ['Telefone', 'Teclado'], U: ['Urna', 'Uniforme'],
      V: ['Vaso', 'Vela'], W: ['Walkie', 'Webcam'], X: ['Xadrez', 'Xícara'],
      Y: ['Yo-yo', 'Yacht'], Z: ['Zíper', 'Zabumba'],
    },
    profession: {
      A: ['Advogado', 'Arquitecto'], B: ['Bombeiro', 'Barbeiro'], C: ['Carpinteiro', 'Cozinheiro'],
      D: ['Dentista', 'Docente'], E: ['Enfermeiro', 'Engenheiro'], F: ['Farmacêutico', 'Fotógrafo'],
      G: ['Gestor', 'Guia'], H: ['Historiador', 'Hotel'], I: ['Informático', 'Inspector'],
      J: ['Jornalista', 'Juiz'], K: ['Karatéca', 'Kinesiologista'], L: ['Lavrador', 'Livreiro'],
      M: ['Médico', 'Músico', 'Mecânico'], N: ['Navegador', 'Nutricionista'], O: ['Oftalmologista', 'Operário'],
      P: ['Professor', 'Piloto', 'Pintor'], Q: ['Químico', 'Quitandeira'], R: ['Repórter', 'Relojoeiro'],
      S: ['Soldado', 'Secretário'], T: ['Taxista', 'Técnico'], U: ['Urbanista', 'Urologista'],
      V: ['Veterinário', 'Vendedor'], W: ['Webdesigner', 'Webmaster'], X: ['Xilógrafo'],
      Y: ['Youtuber', 'Yogi'], Z: ['Zelador', 'Zoólogo'],
    },
    sport: {
      A: ['Atletismo', 'Andebol'], B: ['Basquetebol', 'Boxe'], C: ['Ciclismo', 'Cricket'],
      D: ['Dardo', 'Decatlo'], E: ['Esgrima', 'Escalada'], F: ['Futebol', 'Futsal'],
      G: ['Ginástica', 'Golfe'], H: ['Hóquei', 'Hipismo'], I: ['Iatismo'],
      J: ['Judo', 'Jiu-jitsu'], K: ['Karaté', 'Kayak'], L: ['Luta Livre', 'Lançamento'],
      M: ['Maratona', 'Motocross'], N: ['Natação', 'Náutica'], O: ['Orientação'],
      P: ['Petro de Luanda', 'Patinagem'], Q: ['Quidditch', 'Quimono'], R: ['Rugby', 'Remo'],
      S: ['Sagrada Esperança', 'Surf'], T: ['Ténis', 'Taekwondo'], U: ['Ultraligeiro'],
      V: ['Voleibol', 'Vela'], W: ['Windsurf', 'Wrestling'], X: ['Xadrez'],
      Y: ['Yoga'], Z: ['Zumba'],
    },
    color: {
      A: ['Azul', 'Amarelo'], B: ['Branco', 'Bege'], C: ['Cinzento', 'Castanho'],
      D: ['Dourado'], E: ['Esmeralda', 'Escarlate'], F: ['Fúcsia'],
      G: ['Grená', 'Grafite'], H: ['Hortênsia'], I: ['Índigo'],
      J: ['Jade'], K: ['Khaki'], L: ['Laranja', 'Lilás'],
      M: ['Marrom', 'Magenta'], N: ['Negro', 'Nude'], O: ['Ocre', 'Ouro'],
      P: ['Preto', 'Prata'], Q: ['Quartzo'], R: ['Rosa', 'Roxo'],
      S: ['Salmão', 'Sépia'], T: ['Turquesa'], U: ['Uva'],
      V: ['Verde', 'Vermelho', 'Violeta'], W: ['Wenge'], X: ['Xanadu'],
      Y: ['Yellow'], Z: ['Zircão'],
    },
    generic: {
      A: ['Amizade', 'Alegria'], B: ['Beleza', 'Brilho'], C: ['Coragem', 'Cultura'],
      D: ['Desafio', 'Destino'], E: ['Energia', 'Esperança'], F: ['Força', 'Festa'],
      G: ['Glória', 'Grandeza'], H: ['Harmonia', 'Honra'], I: ['Ideia', 'Impulso'],
      J: ['Justiça', 'Juventude'], K: ['Kamba', 'Kuduro'], L: ['Liberdade', 'Luz'],
      M: ['Música', 'Mérito'], N: ['Nação', 'Nobreza'], O: ['Orgulho', 'Ordem'],
      P: ['Paz', 'Progresso'], Q: ['Qualidade', 'Querer'], R: ['Ritmo', 'Respeito'],
      S: ['Semba', 'Sucesso'], T: ['Talento', 'Triunfo'], U: ['União', 'Universo'],
      V: ['Vitória', 'Valor'], W: ['Web', 'Winner'], X: ['Xilofone', 'Xerife'],
      Y: ['Yaka'], Z: ['Zelo', 'Zona'],
    },
  },
  en: {
    person: {
      A: ['Alice', 'Andrew'], B: ['Brian', 'Bella'], C: ['Chloe', 'Charles'], D: ['David', 'Diana'],
      E: ['Emily', 'Ethan'], F: ['Frank', 'Fiona'], G: ['Grace', 'George'], H: ['Henry', 'Hannah'],
      I: ['Isaac', 'Iris'], J: ['James', 'Julia'], K: ['Kevin', 'Kate'], L: ['Liam', 'Laura'],
      M: ['Maya', 'Michael'], N: ['Nathan', 'Nora'], O: ['Oliver', 'Olivia'], P: ['Peter', 'Paula'],
      Q: ['Quinn', 'Quentin'], R: ['Rachel', 'Robert'], S: ['Sarah', 'Samuel'], T: ['Thomas', 'Tessa'],
      U: ['Umar', 'Ursula'], V: ['Victor', 'Valerie'], W: ['William', 'Wendy'], X: ['Xavier', 'Xena'],
      Y: ['Yara', 'Yusuf'], Z: ['Zoe', 'Zachary'],
    },
    animal: {
      A: ['Antelope', 'Alligator'], B: ['Buffalo', 'Bear'], C: ['Cheetah', 'Camel'], D: ['Dolphin', 'Deer'],
      E: ['Elephant', 'Eagle'], F: ['Falcon', 'Fox'], G: ['Giraffe', 'Gazelle'], H: ['Hippo', 'Hyena'],
      I: ['Iguana', 'Impala'], J: ['Jaguar', 'Jackal'], K: ['Kangaroo', 'Koala'], L: ['Lion', 'Leopard'],
      M: ['Monkey', 'Moose'], N: ['Nightingale', 'Newt'], O: ['Owl', 'Octopus'], P: ['Panther', 'Penguin'],
      Q: ['Quail', 'Quokka'], R: ['Rhino', 'Rabbit'], S: ['Shark', 'Snake'], T: ['Tiger', 'Turtle'],
      U: ['Urchin', 'Urial'], V: ['Vulture', 'Viper'], W: ['Whale', 'Wolf'], X: ['Xerus'],
      Y: ['Yak'], Z: ['Zebra'],
    },
    place: {
      A: ['Angola', 'Australia'], B: ['Brazil', 'Belgium'], C: ['Canada', 'Cairo'], D: ['Denmark', 'Dakar'],
      E: ['Egypt', 'England'], F: ['France', 'Finland'], G: ['Ghana', 'Germany'], H: ['Huambo', 'Hungary'],
      I: ['Italy', 'India'], J: ['Japan', 'Jamaica'], K: ['Kenya', 'Kyoto'], L: ['Luanda', 'London'],
      M: ['Morocco', 'Madrid'], N: ['Namibia', 'Norway'], O: ['Oslo', 'Oman'], P: ['Portugal', 'Paris'],
      Q: ['Qatar', 'Quebec'], R: ['Rome', 'Rwanda'], S: ['Spain', 'Senegal'], T: ['Tokyo', 'Tunisia'],
      U: ['Uganda', 'Uruguay'], V: ['Vienna', 'Vietnam'], W: ['Warsaw', 'Wales'], X: ['Xiamen'],
      Y: ['Yaounde', 'Yemen'], Z: ['Zambia', 'Zurich'],
    },
    food: {
      A: ['Apple', 'Avocado'], B: ['Banana', 'Bread'], C: ['Cheese', 'Chicken'], D: ['Dates', 'Donut'],
      E: ['Egg', 'Eggplant'], F: ['Fish', 'Fig'], G: ['Grape', 'Garlic'], H: ['Honey', 'Ham'],
      I: ['Ice Cream'], J: ['Jam', 'Juice'], K: ['Kiwi', 'Kale'], L: ['Lemon', 'Lamb'],
      M: ['Mango', 'Melon'], N: ['Noodles', 'Nectarine'], O: ['Orange', 'Olive'], P: ['Papaya', 'Pasta'],
      Q: ['Quinoa', 'Quiche'], R: ['Rice', 'Radish'], S: ['Salad', 'Soup'], T: ['Tomato', 'Taco'],
      U: ['Udon'], V: ['Vanilla', 'Veal'], W: ['Watermelon', 'Waffle'], X: ['Xigua'],
      Y: ['Yogurt', 'Yam'], Z: ['Zucchini'],
    },
    object: {
      A: ['Anchor', 'Atlas'], B: ['Bottle', 'Book'], C: ['Chair', 'Camera'], D: ['Desk', 'Drum'],
      E: ['Envelope', 'Engine'], F: ['Fork', 'Flashlight'], G: ['Guitar', 'Glass'], H: ['Hammer', 'Hat'],
      I: ['Iron', 'Ink'], J: ['Jacket', 'Jar'], K: ['Key', 'Keyboard'], L: ['Lamp', 'Laptop'],
      M: ['Mirror', 'Map'], N: ['Notebook', 'Needle'], O: ['Oar', 'Oven'], P: ['Pen', 'Phone'],
      Q: ['Quill', 'Quilt'], R: ['Radio', 'Ring'], S: ['Spoon', 'Sofa'], T: ['Table', 'Tablet'],
      U: ['Umbrella'], V: ['Vase', 'Violin'], W: ['Watch', 'Window'], X: ['Xylophone'],
      Y: ['Yacht'], Z: ['Zipper'],
    },
    profession: {
      A: ['Architect', 'Artist'], B: ['Baker', 'Barber'], C: ['Chef', 'Carpenter'], D: ['Doctor', 'Dentist'],
      E: ['Engineer', 'Editor'], F: ['Farmer', 'Firefighter'], G: ['Guard', 'Geologist'], H: ['Historian'],
      I: ['Inspector'], J: ['Journalist', 'Judge'], K: ['Keeper'], L: ['Lawyer', 'Librarian'],
      M: ['Mechanic', 'Musician'], N: ['Nurse', 'Navigator'], O: ['Optician'], P: ['Pilot', 'Painter'],
      Q: ['Quartermaster'], R: ['Reporter'], S: ['Scientist', 'Surgeon'], T: ['Teacher', 'Tailor'],
      U: ['Umpire'], V: ['Vet'], W: ['Writer', 'Welder'], X: ['X-ray Tech'],
      Y: ['Youtuber'], Z: ['Zoologist'],
    },
    sport: {
      A: ['Archery', 'Athletics'], B: ['Basketball', 'Boxing'], C: ['Cycling', 'Cricket'], D: ['Diving'],
      E: ['Equestrian'], F: ['Football', 'Fencing'], G: ['Golf', 'Gymnastics'], H: ['Hockey', 'Handball'],
      I: ['Ice Skating'], J: ['Judo'], K: ['Karate', 'Kayaking'], L: ['Lacrosse'],
      M: ['Marathon'], N: ['Netball'], O: ['Orienteering'], P: ['Polo'],
      Q: ['Quidditch'], R: ['Rugby', 'Rowing'], S: ['Soccer', 'Swimming'], T: ['Tennis'],
      U: ['Ultimate'], V: ['Volleyball'], W: ['Wrestling'], X: ['X-Games'],
      Y: ['Yachting'], Z: ['Zumba'],
    },
    color: {
      A: ['Amber', 'Aqua'], B: ['Blue', 'Black'], C: ['Cyan', 'Crimson'], D: ['Denim'],
      E: ['Emerald'], F: ['Fuchsia'], G: ['Gold', 'Green'], H: ['Hazel'],
      I: ['Indigo'], J: ['Jade'], K: ['Khaki'], L: ['Lime', 'Lavender'],
      M: ['Magenta'], N: ['Navy'], O: ['Orange', 'Olive'], P: ['Purple', 'Pink'],
      Q: ['Quartz'], R: ['Red', 'Rose'], S: ['Silver', 'Scarlet'], T: ['Teal', 'Turquoise'],
      U: ['Umber'], V: ['Violet'], W: ['White'], X: ['Xanadu'],
      Y: ['Yellow'], Z: ['Zaffre'],
    },
    generic: {
      A: ['Action', 'Adventure'], B: ['Balance', 'Bravery'], C: ['Courage', 'Clarity'], D: ['Destiny', 'Dream'],
      E: ['Energy', 'Echo'], F: ['Freedom', 'Focus'], G: ['Glory', 'Growth'], H: ['Harmony', 'Hope'],
      I: ['Idea', 'Impact'], J: ['Justice', 'Journey'], K: ['Knowledge'], L: ['Light', 'Legacy'],
      M: ['Motion', 'Merit'], N: ['Nation', 'Noble'], O: ['Order', 'Origin'], P: ['Peace', 'Power'],
      Q: ['Quest', 'Quality'], R: ['Rhythm', 'Respect'], S: ['Speed', 'Success'], T: ['Talent', 'Triumph'],
      U: ['Unity'], V: ['Victory', 'Vision'], W: ['Wisdom', 'Wonder'], X: ['Xenon'],
      Y: ['Youth'], Z: ['Zenith'],
    },
  },
  fr: {
    person: {
      A: ['Antoine', 'Amélie'], B: ['Baptiste', 'Béatrice'], C: ['Camille', 'Charles'], D: ['David', 'Diane'],
      E: ['Emma', 'Éric'], F: ['Fabien', 'Fanny'], G: ['Gabriel', 'Gaëlle'], H: ['Hugo', 'Hélène'],
      I: ['Inès', 'Ivan'], J: ['Julien', 'Julie'], K: ['Karim', 'Katia'], L: ['Lucas', 'Léa'],
      M: ['Marc', 'Marie'], N: ['Nicolas', 'Nadia'], O: ['Olivier', 'Océane'], P: ['Paul', 'Pauline'],
      Q: ['Quentin'], R: ['Rémi', 'Rose'], S: ['Samuel', 'Sophie'], T: ['Thomas', 'Théa'],
      U: ['Ulysse'], V: ['Victor', 'Valérie'], W: ['William'], X: ['Xavier'],
      Y: ['Yanis', 'Yasmine'], Z: ['Zoé', 'Zacharie'],
    },
    animal: {
      A: ['Antilope', 'Aigle'], B: ['Buffle', 'Baleine'], C: ['Chien', 'Chameau'], D: ['Dauphin'],
      E: ['Éléphant'], F: ['Faucon'], G: ['Girafe', 'Gazelle'], H: ['Hyène', 'Hibou'],
      I: ['Iguane'], J: ['Jaguar'], K: ['Kangourou', 'Koala'], L: ['Lion', 'Léopard'],
      M: ['Mouton', 'Morse'], N: ['Narval'], O: ['Ours', 'Oiseau'], P: ['Panthère', 'Poule'],
      Q: ['Quetzal'], R: ['Rhinocéros', 'Renard'], S: ['Serpent', 'Singe'], T: ['Tigre', 'Tortue'],
      U: ['Urubu'], V: ['Vache', 'Vautour'], W: ['Wallaby'], X: ['Xérus'],
      Y: ['Yack'], Z: ['Zèbre'],
    },
    place: {
      A: ['Angola', 'Alger'], B: ['Belgique', 'Benguela'], C: ['Canada', 'Cabinda'], D: ['Dakar', 'Danemark'],
      E: ['Espagne', 'Égypte'], F: ['France', 'Finlande'], G: ['Gabon', 'Grèce'], H: ['Huambo', 'Haïti'],
      I: ['Italie', 'Inde'], J: ['Japon', 'Jamaïque'], K: ['Kenya', 'Kinshasa'], L: ['Luanda', 'Lyon'],
      M: ['Maroc', 'Marseille'], N: ['Namibie', 'Niger'], O: ['Oslo', 'Oman'], P: ['Portugal', 'Paris'],
      Q: ['Québec'], R: ['Rome', 'Rwanda'], S: ['Sénégal', 'Suisse'], T: ['Tunisie', 'Togo'],
      U: ['Uruguay'], V: ['Vienne', 'Vietnam'], W: ['Warsaw'], X: ['Xiamen'],
      Y: ['Yaoundé'], Z: ['Zambie'],
    },
    food: {
      A: ['Ananas', 'Abricot'], B: ['Banane', 'Beurre'], C: ['Citron', 'Chocolat'], D: ['Datte'],
      E: ['Épinard'], F: ['Fraise', 'Fromage'], G: ['Gâteau', 'Goyave'], H: ['Haricot'],
      I: ['Igname'], J: ['Jambon'], K: ['Kiwi'], L: ['Lait', 'Légume'],
      M: ['Mangue', 'Melon'], N: ['Noix'], O: ['Orange', 'Olive'], P: ['Pomme', 'Pain'],
      Q: ['Quiche'], R: ['Riz', 'Raisin'], S: ['Soupe', 'Salade'], T: ['Tomate', 'Tarte'],
      U: ['Udon'], V: ['Vanille', 'Viande'], W: ['Waffle'], X: ['Xérès'],
      Y: ['Yaourt'], Z: ['Zeste'],
    },
    object: {
      A: ['Anneau', 'Armoire'], B: ['Ballon', 'Bureau'], C: ['Chaise', 'Cahier'], D: ['Disque'],
      E: ['Échelle', 'Écran'], F: ['Fourchette', 'Fenêtre'], G: ['Guitare', 'Gomme'], H: ['Horloge'],
      I: ['Imprimante'], J: ['Journal'], K: ['Képi'], L: ['Livre', 'Lampe'],
      M: ['Miroir', 'Marteau'], N: ['Navire'], O: ['Ordinateur'], P: ['Porte', 'Plume'],
      Q: ['Quille'], R: ['Radio', 'Règle'], S: ['Stylo', 'Sac'], T: ['Table', 'Téléphone'],
      U: ['Urne'], V: ['Vase', 'Vélo'], W: ['Wagon'], X: ['Xylophone'],
      Y: ['Yacht'], Z: ['Zip'],
    },
    profession: {
      A: ['Avocat', 'Architecte'], B: ['Boulanger'], C: ['Charpentier', 'Cuisinier'], D: ['Dentiste'],
      E: ['Écrivain', 'Enseignant'], F: ['Fermier'], G: ['Guide'], H: ['Historien'],
      I: ['Infirmier', 'Ingénieur'], J: ['Journaliste', 'Juge'], K: ['Kinésithérapeute'], L: ['Libraire'],
      M: ['Médecin', 'Musicien'], N: ['Navigateur'], O: ['Opticien'], P: ['Pilote', 'Peintre'],
      Q: ['Quincaillier'], R: ['Reporter'], S: ['Soldat', 'Scientifique'], T: ['Tailleur'],
      U: ['Urbaniste'], V: ['Vétérinaire'], W: ['Webmaster'], X: ['Xylographe'],
      Y: ['Youtuber'], Z: ['Zoologiste'],
    },
    sport: {
      A: ['Athlétisme'], B: ['Basket', 'Boxe'], C: ['Cyclisme'], D: ['Danse'],
      E: ['Escrime'], F: ['Football'], G: ['Golf', 'Gymnastique'], H: ['Handball', 'Hockey'],
      I: ['Initiation'], J: ['Judo'], K: ['Karaté'], L: ['Lutte'],
      M: ['Marathon'], N: ['Natation'], O: ['Orientation'], P: ['Patinage'],
      Q: ['Quilles'], R: ['Rugby'], S: ['Surf', 'Ski'], T: ['Tennis'],
      U: ['Ultimate'], V: ['Volley', 'Voile'], W: ['Water-polo'], X: ['X-Games'],
      Y: ['Yoga'], Z: ['Zumba'],
    },
    color: {
      A: ['Argent', 'Azur'], B: ['Bleu', 'Blanc'], C: ['Cyan'], D: ['Doré'],
      E: ['Émeraude'], F: ['Fuchsia'], G: ['Gris', 'Grenat'], H: ['Héliotrope'],
      I: ['Indigo'], J: ['Jaune', 'Jade'], K: ['Kaki'], L: ['Lilas'],
      M: ['Marron', 'Magenta'], N: ['Noir'], O: ['Orange', 'Or'], P: ['Pourpre'],
      Q: ['Quartz'], R: ['Rouge', 'Rose'], S: ['Saumon'], T: ['Turquoise'],
      U: ['Uva'], V: ['Vert', 'Violet'], W: ['Wengé'], X: ['Xanadu'],
      Y: ['Yuzu'], Z: ['Zinzolin'],
    },
    generic: {
      A: ['Amour', 'Avenir'], B: ['Beauté', 'Bravoure'], C: ['Courage', 'Culture'], D: ['Défi'],
      E: ['Énergie', 'Espoir'], F: ['Force', 'Fête'], G: ['Gloire'], H: ['Harmonie'],
      I: ['Idée'], J: ['Justice'], K: ['Kuduro'], L: ['Liberté', 'Lumière'],
      M: ['Musique', 'Mérite'], N: ['Nation'], O: ['Ordre'], P: ['Paix', 'Progrès'],
      Q: ['Qualité'], R: ['Rythme', 'Respect'], S: ['Succès'], T: ['Talent', 'Triomphe'],
      U: ['Union'], V: ['Victoire', 'Valeur'], W: ['Web'], X: ['Xénon'],
      Y: ['Yeux'], Z: ['Zèle'],
    },
  },
};

function classifyCategoryBucket(
  category: string,
): 'person' | 'animal' | 'place' | 'food' | 'object' | 'profession' | 'sport' | 'color' | 'generic' {
  const c = normalizeWord(category);
  if (/nome|person|prenom|name|artista|musico|cantor|celebridade|autor/.test(c)) return 'person';
  if (/animal|bicho|fauna/.test(c)) return 'animal';
  if (/pais|cidade|provincia|municipio|capital|lugar|place|pays|ville|rio|mar|geografia/.test(c)) return 'place';
  if (/fruta|prato|comida|alimento|bebida|food|fruit|dish|nourriture|cuisine/.test(c)) return 'food';
  if (/object|objeto|coisa|thing|objet|marca|instrumento/.test(c)) return 'object';
  if (/profiss|job|career|metier/.test(c)) return 'profession';
  if (/desporto|esporte|clube|sport/.test(c)) return 'sport';
  if (/cor|color|couleur/.test(c)) return 'color';
  return 'generic';
}

export const BOT_PERSONALITIES: BotPersonalityMeta[] = [
  {
    id: 'kamba_chill',
    name: 'Kamba Ngola',
    tagline: {
      'pt-AO': 'Descontraído e acolhedor, ideal para aquecer vocabulário.',
      en: 'Friendly warm-up rival with steady everyday picks.',
      fr: 'Rival amical et détendu pour s’échauffer.',
    },
    preferredDifficulty: 'casual',
    accentHex: '#22C55E',
    glyph: '😎',
  },
  {
    id: 'luanda_tactician',
    name: 'Kizomba Tactician',
    tagline: {
      'pt-AO': 'Equilibrado e rítmico; acelera quando fica atrás no marcador.',
      en: 'Balanced tactician that accelerates when trailing in score.',
      fr: 'Tacticien équilibré qui accélère s’il est mené au score.',
    },
    preferredDifficulty: 'standard',
    accentHex: '#38BDF8',
    glyph: '⚡',
  },
  {
    id: 'palanca_grandmaster',
    name: 'Palanca Grandmaster',
    tagline: {
      'pt-AO': 'Veloz e implacável, escolhe palavras raras e evita repetições.',
      en: 'Relentless speedster selecting rare words and zero repeats.',
      fr: 'Rapide et redoutable, vocabulaire rare sans répétitions.',
    },
    preferredDifficulty: 'pro',
    accentHex: '#F5C75E',
    glyph: '🦌',
  },
  {
    id: 'professor_angola',
    name: 'Professor Mukanda',
    tagline: {
      'pt-AO': 'Focado em cultura, geografia e províncias de Angola e do mundo.',
      en: 'Cultural scholar favoring Angolan heritage and global trivia.',
      fr: 'Érudit privilégiant la culture d’Angola et le savoir mondial.',
    },
    preferredDifficulty: 'standard',
    accentHex: '#A855F7',
    glyph: '📚',
  },
];

export function resolveDefaultBotPersonality(
  difficulty: BotDifficulty,
  explicit?: BotPersonalityId,
): BotPersonalityMeta {
  if (explicit) {
    const found = BOT_PERSONALITIES.find((p) => p.id === explicit);
    if (found) return found;
  }
  if (difficulty === 'expert') {
    return BOT_PERSONALITIES.find((p) => p.id === 'palanca_grandmaster') || BOT_PERSONALITIES[2];
  }
  return (
    BOT_PERSONALITIES.find((p) => p.preferredDifficulty === difficulty) || BOT_PERSONALITIES[1]
  );
}

export function getBotDifficultyLabel(difficulty: BotDifficulty): string {
  switch (difficulty) {
    case 'casual':
      return 'Fácil';
    case 'standard':
      return 'Média';
    case 'pro':
      return 'Difícil';
    case 'expert':
      return 'Especialista';
  }
}

export function getBotPreMatchComment(params: {
  botPersonality: BotPersonalityId;
  botDifficulty: BotDifficulty;
  playStyle: BotPlayStyle;
  mode: GameMode;
}): string {
  const persona = resolveDefaultBotPersonality(params.botDifficulty, params.botPersonality);
  if (params.playStyle === 'explain') {
    return `${persona.name}: Modo Explicação activo — no final da ronda detalho cada escolha para reforçar o teu vocabulário.`;
  }
  if (params.playStyle === 'training') {
    return `${persona.name}: Ritmo de treino (${getBotDifficultyLabel(params.botDifficulty)}). Foca-te na precisão antes da velocidade.`;
  }
  if (params.botDifficulty === 'expert') {
    return `${persona.name}: Nível Especialista ligado no modo ${MODE_LABELS[params.mode]?.['pt-AO']?.name || params.mode}. Sem repetições e STOP implacável.`;
  }
  return `${persona.name}: Desafio aceite! Boa sorte nesta partida de ${MODE_LABELS[params.mode]?.['pt-AO']?.name || params.mode}.`;
}

export function getBotPostMatchComment(params: {
  botPersonality: BotPersonalityId;
  botDifficulty: BotDifficulty;
  playerScore: number;
  botScore: number;
}): string {
  const persona = resolveDefaultBotPersonality(params.botDifficulty, params.botPersonality);
  const diff = params.playerScore - params.botScore;
  if (diff > 20) {
    return `${persona.name}: Domínio total (+${diff} pts)! Sobe a dificuldade para me testares a sério.`;
  }
  if (diff > 0) {
    return `${persona.name}: Boa vitória por ${diff} pts! Na próxima vou apertar o ritmo.`;
  }
  if (diff === 0) {
    return `${persona.name}: Empate exacto! Uma única resposta única teria decidido tudo.`;
  }
  return `${persona.name}: Fiquei ${Math.abs(diff)} pts à frente desta vez. Revê as categorias vazias e pede revanche!`;
}

export function explainWordDeterministically(params: {
  word: string;
  category: string;
  letter: string;
  isValid: boolean;
  isDuplicate: boolean;
}): string {
  const clean = params.word.trim();
  const bucket = classifyCategoryBucket(params.category);
  const bucketHint: Record<string, string> = {
    name: 'nome próprio',
    animal: 'espécie ou ser vivo do reino animal',
    place: 'cidade, província ou país',
    fruit: 'fruta ou alimento natural',
    food: 'prato, bebida ou ingrediente',
    object: 'objecto físico de uso quotidiano',
    profession: 'profissão ou ofício',
    sport: 'modalidade desportiva',
    color: 'cor ou tonalidade',
    generic: `termo associado a "${params.category}"`,
  };
  if (!clean) {
    return `Sem resposta em ${params.category}. Prepara 1 ${bucketHint[bucket] || 'termo'} com a letra ${params.letter} para evitar perdas.`;
  }
  if (!startsWithDrawnLetter(clean, params.letter)) {
    return `"${clean}" não começa com a letra sorteada (${params.letter}), por isso foi invalidada.`;
  }
  if (!params.isValid) {
    return `"${clean}" não cumpriu as regras mínimas de validação desta ronda.`;
  }
  if (params.isDuplicate) {
    return `"${clean}" é um(a) ${bucketHint[bucket] || 'termo'} válido(a), mas repetido(a) — aposta em alternativas menos óbvias com ${params.letter}.`;
  }
  return `"${clean}" foi uma resposta única válida como ${bucketHint[bucket] || 'termo'} com a letra ${params.letter}.`;
}

export function generateDeterministicBotAnswers(params: {
  letter: string;
  categories: string[];
  language: LanguageCode;
  botDifficulty: BotDifficulty;
  botPersonality?: BotPersonalityId;
  botSpeed?: BotSpeedId;
  botPlayStyle?: BotPlayStyle;
  mode?: GameMode;
  matchMemory?: BotMatchMemory;
}): BotRoundResponse {
  // Fairness invariant: this function NEVER accepts or inspects the human player's current-round answers.
  const letter = (params.letter || 'A').trim().charAt(0).toUpperCase() || 'A';
  const lang = params.language || 'pt-AO';
  const lexicon = BOT_COMMON_WORDS[lang] || BOT_COMMON_WORDS['pt-AO'];
  const personalityMeta = resolveDefaultBotPersonality(params.botDifficulty, params.botPersonality);
  const speed: BotSpeedId = params.botSpeed || 'balanced';
  const playStyle: BotPlayStyle = params.botPlayStyle || 'challenge';
  const priorSet = new Set(
    (params.matchMemory?.previousBotWords || []).map((w) => normalizeWord(w)).filter(Boolean),
  );
  const scoreDiff = (params.matchMemory?.playerScore || 0) - (params.matchMemory?.botScore || 0);
  const trailingBoost = scoreDiff > 15 ? 0.06 : 0;

  const baseProb =
    params.botDifficulty === 'casual'
      ? 0.56
      : params.botDifficulty === 'standard'
        ? 0.78
        : params.botDifficulty === 'pro'
          ? 0.94
          : 0.99;
  const styleProbAdjust = playStyle === 'training' ? -0.06 : playStyle === 'challenge' ? 0.02 : 0;
  const modeProbAdjust = params.mode === 'lightning' ? -0.05 : params.mode === 'marathon' ? 0.02 : 0;
  const fillProbability = Math.max(
    0.4,
    Math.min(1, baseProb + trailingBoost + styleProbAdjust + modeProbAdjust),
  );

  const answers: Record<string, string> = {};
  const roundNum = Math.max(1, params.matchMemory?.round || 1);
  const seedBase = letter.charCodeAt(0) + params.categories.length * 17 + roundNum * 13;
  let memoryAvoidedCount = 0;

  params.categories.forEach((cat, idx) => {
    const roll = ((seedBase + idx * 31) % 100) / 100;
    if (roll > fillProbability) {
      answers[cat] = '';
      return;
    }
    const bucket = classifyCategoryBucket(cat);
    const candidates =
      lexicon[bucket][letter] ||
      lexicon.generic[letter] ||
      BOT_COMMON_WORDS['pt-AO'][bucket][letter] ||
      [`${letter}lex`];

    const nonRepeated = candidates.filter((c) => !priorSet.has(normalizeWord(c)));
    if (nonRepeated.length < candidates.length && nonRepeated.length > 0) {
      memoryAvoidedCount += 1;
    }
    const pool = nonRepeated.length > 0 ? nonRepeated : candidates;

    let pickIdx = (idx + seedBase) % pool.length;
    if (
      params.botDifficulty === 'expert' ||
      params.botDifficulty === 'pro' ||
      personalityMeta.id === 'palanca_grandmaster'
    ) {
      // Pick longest/rarest candidate to maximize unique potential cleanly
      let bestIdx = pool.length - 1;
      for (let i = 0; i < pool.length; i += 1) {
        if (pool[i].length > pool[bestIdx].length) bestIdx = i;
      }
      pickIdx = bestIdx;
    } else if (personalityMeta.id === 'professor_angola' && pool.length > 1) {
      pickIdx = Math.min(pool.length - 1, 1);
    }

    const chosen = pool[pickIdx] || pool[0] || '';
    answers[cat] =
      chosen && normalizeWord(chosen).startsWith(normalizeWord(letter))
        ? chosen
        : `${letter}${chosen.slice(1) || 'alvo'}`;
  });

  const diffSuffix = getBotDifficultyLabel(params.botDifficulty);
  const botName = `${personalityMeta.name} · ${diffSuffix}`;
  const personaTag = `${personalityMeta.glyph} ${personalityMeta.name} (${diffSuffix})`;

  const speedFactor =
    speed === 'slow' ? 1.35 : speed === 'fast' ? 0.78 : speed === 'turbo' ? 0.62 : 1;
  const paceAdjust = scoreDiff > 15 ? -2500 : scoreDiff < -20 ? 2000 : 0;
  const baseDelay =
    params.botDifficulty === 'casual'
      ? 26000
      : params.botDifficulty === 'standard'
        ? 19000
        : params.botDifficulty === 'pro'
          ? 13500
          : 10500;
  const estimatedDelayMs = Math.max(7000, Math.round((baseDelay + paceAdjust) * speedFactor));

  const baseStop =
    params.botDifficulty === 'casual'
      ? 48
      : params.botDifficulty === 'standard'
        ? 34
        : params.botDifficulty === 'pro'
          ? 24
          : 19;
  const modeStopFactor = params.mode === 'lightning' ? 0.78 : 1;
  const stopThresholdSeconds = Math.max(
    12,
    Math.round((baseStop - (scoreDiff > 15 ? 3 : 0)) * speedFactor * modeStopFactor),
  );

  const trailingNote =
    scoreDiff > 15
      ? lang === 'en'
        ? 'Trailing in score — pushing pace!'
        : lang === 'fr'
          ? 'En retard au score — accélération !'
          : 'A recuperar desvantagem — ritmo acelerado!'
      : '';

  const roundQuip =
    lang === 'en'
      ? `${personalityMeta.name} locked "${letter}"${memoryAvoidedCount > 0 ? ` (avoided ${memoryAvoidedCount} repeat(s))` : ''}. ${trailingNote}`.trim()
      : lang === 'fr'
        ? `${personalityMeta.name} a verrouillé "${letter}"${memoryAvoidedCount > 0 ? ` (${memoryAvoidedCount} répétition(s) évitée(s))` : ''}. ${trailingNote}`.trim()
        : `${personalityMeta.name} fechou a letra "${letter}"${memoryAvoidedCount > 0 ? ` (evitou ${memoryAvoidedCount} repetição(ões))` : ''}. ${trailingNote}`.trim();

  return {
    botName,
    personaTag,
    personality: personalityMeta.id,
    difficulty: params.botDifficulty,
    speed,
    playStyle,
    letter,
    answers,
    estimatedDelayMs,
    stopThresholdSeconds,
    memoryAvoidedCount,
    roundQuip,
    source: 'deterministic',
  };
}

export function generateDeterministicBotAnalysis(params: {
  language: LanguageCode;
  botDifficulty: BotDifficulty;
  botPersonality: BotPersonalityId;
  playerScore: number;
  botScore: number;
  roundsPlayed: number;
  strongCategories: string[];
  weakCategories: string[];
}): BotPerformanceAnalysis {
  const persona = resolveDefaultBotPersonality(params.botDifficulty, params.botPersonality);
  const diff = params.playerScore - params.botScore;
  const won = diff > 0;
  const tied = diff === 0;
  const lang = params.language || 'pt-AO';

  if (lang === 'en') {
    return {
      headline: won
        ? `Victory over ${persona.name} (+${diff} pts)`
        : tied
          ? `Dead heat against ${persona.name}`
          : `${persona.name} edged ahead (${diff} pts)`,
      comparisonSummary: `Over ${params.roundsPlayed} rounds you scored ${params.playerScore} pts vs ${params.botScore} pts by ${persona.name}.`,
      botAdaptation: `Match memory prevented repeated vocabulary across rounds while adjusting stop pacing for ${params.botDifficulty} tier.`,
      playerStrengths: params.strongCategories.length ? params.strongCategories : ['Quick reaction', 'Clean letter accuracy'],
      tacticalTip: params.weakCategories.length
        ? `Focus on building 2 rare nouns per letter in: ${params.weakCategories.slice(0, 2).join(', ')}.`
        : 'Challenge Palanca Grandmaster on Pro difficulty to push unique-answer bonuses.',
      difficultyRating: `${persona.name} · ${params.botDifficulty.toUpperCase()}`,
      source: 'deterministic',
    };
  }

  if (lang === 'fr') {
    return {
      headline: won
        ? `Victoire face à ${persona.name} (+${diff} pts)`
        : tied
          ? `Égalité parfaite contre ${persona.name}`
          : `${persona.name} l’emporte (${diff} pts)`,
      comparisonSummary: `Sur ${params.roundsPlayed} manches, tu as cumulé ${params.playerScore} pts contre ${params.botScore} pts pour ${persona.name}.`,
      botAdaptation: `La mémoire de partie a évité les doublons et adapté le tempo (${params.botDifficulty}).`,
      playerStrengths: params.strongCategories.length ? params.strongCategories : ['Réactivité rapide', 'Précision alphabétique'],
      tacticalTip: params.weakCategories.length
        ? `Prépare 2 mots rares d’avance pour : ${params.weakCategories.slice(0, 2).join(', ')}.`
        : 'Affronte Palanca Grandmaster en niveau Pro pour maximiser les bonus uniques.',
      difficultyRating: `${persona.name} · ${params.botDifficulty.toUpperCase()}`,
      source: 'deterministic',
    };
  }

  return {
    headline: won
      ? `Vitória sobre ${persona.name} (+${diff} pts)`
      : tied
        ? `Empate técnico contra ${persona.name}`
        : `${persona.name} levou vantagem (${diff} pts)`,
    comparisonSummary: `Em ${params.roundsPlayed} ronda(s), somaste ${params.playerScore} pts contra ${params.botScore} pts de ${persona.name}.`,
    botAdaptation: `A memória contextual da partida evitou palavras repetidas entre rondas e ajustou o ritmo STOP ao nível ${params.botDifficulty}.`,
    playerStrengths: params.strongCategories.length ? params.strongCategories : ['Velocidade de resposta', 'Boa precisão inicial'],
    tacticalTip: params.weakCategories.length
      ? `Treina 2 termos únicos por letra nas categorias: ${params.weakCategories.slice(0, 2).join(', ')}.`
      : 'Experimenta enfrentar Palanca Grandmaster no nível Pro para testar o limite máximo de vocabulário.',
    difficultyRating: `${persona.name} · ${params.botDifficulty.toUpperCase()}`,
    source: 'deterministic',
  };
}

