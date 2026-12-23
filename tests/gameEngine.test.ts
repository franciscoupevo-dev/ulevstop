import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ANGOLAN_PROVINCES,
  ANGOLA_PROVINCE_FLAGS,
  BOT_PERSONALITIES,
  CAREER_MILESTONES,
  CATEGORY_PACKS,
  EXTENDED_LETTERS,
  MEDAL_CATALOG,
  MISSIONS_CATALOG,
  MODE_PRESETS,
  SHOP_CATALOG,
  STANDARD_LETTERS,
  THEME_CATALOG,
  TITLE_CATALOG,
  TOURNAMENT_STAGES,
  calculateLevelFromXp,
  computeMatchMvp,
  computeProgressionUnlocks,
  evaluateRoundEntries,
  generateDeterministicBotAnalysis,
  generateDeterministicBotAnswers,
  getDailyChallengeSeed,
  getReputationTier,
  getRoundDurationForState,
  isPlausibleWord,
  mergePersonalRecords,
  normalizeThemeId,
  normalizeWord,
  pickRoundLetter,
  resolveDefaultBotPersonality,
  startsWithDrawnLetter,
} from '../src/shared/gameEngine.ts';
import type { GameMode, RoomConfig, RoomPlayer } from '../src/shared/gameTypes.ts';

function makePlayer(overrides: Partial<RoomPlayer> & { id: string; name: string }): RoomPlayer {
  return {
    token: `tok-${overrides.id}`,
    uid: null,
    country: 'AO',
    score: 0,
    lives: 0,
    team: null,
    isHost: false,
    isConnected: true,
    isReady: true,
    isEliminated: false,
    hasSubmitted: true,
    lastActiveAt: Date.now(),
    ...overrides,
  };
}

function makeConfig(overrides: Partial<RoomConfig> = {}): RoomConfig {
  const mode = overrides.mode || 'classic';
  const preset = MODE_PRESETS[mode];
  return {
    mode,
    visibility: 'public',
    language: 'pt-AO',
    difficulty: 'standard',
    roundLimit: preset.roundLimit,
    durationSeconds: preset.durationSeconds,
    categories: ['Cidade', 'Animal', 'Nome', 'Comida'],
    maxPlayers: preset.maxPlayers,
    extendedAlphabet: preset.extendedAlphabet,
    duplicatePoints: preset.duplicatePoints,
    uniquePoints: preset.uniquePoints,
    aiAssistEnabled: true,
    ...overrides,
  };
}

test('normalizeWord strips accents and normalizes spacing', () => {
  assert.equal(normalizeWord('  Maçã   Verde '), 'maca verde');
  assert.equal(normalizeWord('Água'), 'agua');
});

test('startsWithDrawnLetter matches accented characters accurately', () => {
  assert.equal(startsWithDrawnLetter('Águia', 'A'), true);
  assert.equal(startsWithDrawnLetter('Óscar', 'O'), true);
  assert.equal(startsWithDrawnLetter('Luanda', 'A'), false);
});

test('isPlausibleWord enforces casual, standard, and pro difficulty + minLength rules', () => {
  assert.equal(isPlausibleWord('Luanda', 'standard'), true);
  assert.equal(isPlausibleWord('aaaa', 'pro'), false);
  assert.equal(isPlausibleWord('ab', 'pro'), false);
  assert.equal(isPlausibleWord('ab', 'casual'), true);
  assert.equal(isPlausibleWord('Leo', 'standard', 5), false);
  assert.equal(isPlausibleWord('Luanda', 'standard', 5), true);
});

test('classic & lightning scoring detect duplicates and award mode-specific points + STOP bonus', () => {
  const classicCfg = makeConfig({ mode: 'classic', categories: ['Cidade', 'Animal'] });
  const lightningCfg = makeConfig({ mode: 'lightning', categories: ['Cidade', 'Animal'] });
  assert.equal(lightningCfg.durationSeconds, 35);
  assert.equal(lightningCfg.uniquePoints, 15);

  const players = [
    makePlayer({ id: 'p1', name: 'Ana', isHost: true }),
    makePlayer({ id: 'p2', name: 'Bruno' }),
  ];
  const submissions = new Map<string, Record<string, string>>([
    ['p1', { Cidade: 'Luanda', Animal: 'Leão' }],
    ['p2', { Cidade: 'Luanda', Animal: 'Lagarto' }],
  ]);

  const classicRes = evaluateRoundEntries({
    round: 1,
    letter: 'L',
    config: classicCfg,
    players,
    submissions,
    stoppedByPlayerId: 'p1',
  }).result;

  assert.equal(classicRes.playerSummaries.find((s) => s.playerId === 'p1')!.gained, 20);
  assert.equal(classicRes.playerSummaries.find((s) => s.playerId === 'p2')!.gained, 15);

  const lightningRes = evaluateRoundEntries({
    round: 1,
    letter: 'L',
    config: lightningCfg,
    players,
    submissions,
    stoppedByPlayerId: 'p1',
  }).result;

  assert.equal(lightningRes.playerSummaries.find((s) => s.playerId === 'p1')!.gained, 30);
});

test('survival & advanced_survival tighten timer, unlock extended alphabet, and eliminate on low score', () => {
  const cfg = makeConfig({ mode: 'survival' });
  assert.equal(getRoundDurationForState(cfg, 1), 60);
  assert.equal(getRoundDurationForState(cfg, 5), 40);
  assert.equal(getRoundDurationForState(cfg, 12), 25);

  const advCfg = makeConfig({ mode: 'advanced_survival' });
  assert.equal(getRoundDurationForState(advCfg, 1), 45);
  assert.equal(getRoundDurationForState(advCfg, 8), 20);

  const picked = pickRoundLetter([...STANDARD_LETTERS], 3, 'survival', false);
  assert.ok(EXTENDED_LETTERS.includes(picked));

  const player = makePlayer({ id: 'p1', name: 'Carlos', lives: 1, isHost: true });
  const { result } = evaluateRoundEntries({
    round: 1,
    letter: 'B',
    config: cfg,
    players: [player],
    submissions: new Map([['p1', { Cidade: '' }]]),
    stoppedByPlayerId: null,
  });

  assert.equal(result.playerSummaries[0].livesRemaining, 0);
  assert.equal(result.playerSummaries[0].eliminatedThisRound, true);
});

test('team mode applies synergy bonus for complementary unique answers and totals gold vs purple', () => {
  const cfg = makeConfig({ mode: 'team', categories: ['Cidade', 'Animal'] });
  const players = [
    makePlayer({ id: 'g1', name: 'Ouro1', team: 'gold', isHost: true }),
    makePlayer({ id: 'g2', name: 'Ouro2', team: 'gold' }),
    makePlayer({ id: 'r1', name: 'Purp1', team: 'purple' }),
  ];

  const submissions = new Map<string, Record<string, string>>([
    ['g1', { Cidade: 'Luanda', Animal: 'Leão' }],
    ['g2', { Cidade: 'Lubango', Animal: 'Lagarto' }],
    ['r1', { Cidade: 'Lisboa', Animal: '' }],
  ]);

  const { result } = evaluateRoundEntries({
    round: 1,
    letter: 'L',
    config: cfg,
    players,
    submissions,
    stoppedByPlayerId: null,
  });

  const g1 = result.playerSummaries.find((s) => s.playerId === 'g1')!;
  const g2 = result.playerSummaries.find((s) => s.playerId === 'g2')!;
  const r1 = result.playerSummaries.find((s) => s.playerId === 'r1')!;

  assert.equal(g1.synergyBonus, 6);
  assert.equal(g2.synergyBonus, 6);
  assert.equal(r1.synergyBonus, 0);
  assert.equal(result.teamTotals?.gold, 52);
  assert.equal(result.teamTotals?.purple, 10);
});

test('2.0 modes: knockout eliminates lowest scorer, marathon awards streak combo, daily_challenge is deterministic, spectators excluded', () => {
  // Knockout mode
  const knockoutCfg = makeConfig({ mode: 'knockout', categories: ['Cidade', 'Animal'] });
  const kPlayers = [
    makePlayer({ id: 'k1', name: 'Forte', isHost: true }),
    makePlayer({ id: 'k2', name: 'Fraco' }),
    makePlayer({ id: 'spec', name: 'Observador', isSpectator: true }),
  ];
  const kSubs = new Map<string, Record<string, string>>([
    ['k1', { Cidade: 'Luanda', Animal: 'Leão' }],
    ['k2', { Cidade: '', Animal: '' }],
    ['spec', { Cidade: 'Lubango', Animal: 'Lobo' }],
  ]);
  const kRes = evaluateRoundEntries({
    round: 1,
    letter: 'L',
    config: knockoutCfg,
    players: kPlayers,
    submissions: kSubs,
    stoppedByPlayerId: null,
  }).result;
  assert.equal(kRes.playerSummaries.length, 2); // Spectator excluded
  assert.equal(kRes.playerSummaries.find((s) => s.playerId === 'k2')!.eliminatedThisRound, true);
  assert.equal(kRes.playerSummaries.find((s) => s.playerId === 'k1')!.eliminatedThisRound, false);

  // Marathon streak bonus
  const marCfg = makeConfig({ mode: 'marathon', categories: ['Cidade', 'Animal'] });
  const mPlayer = makePlayer({ id: 'm1', name: 'Maratonista', streakCount: 2, isHost: true });
  const mRes = evaluateRoundEntries({
    round: 3,
    letter: 'L',
    config: marCfg,
    players: [mPlayer],
    submissions: new Map([['m1', { Cidade: 'Luanda', Animal: 'Leão' }]]),
    stoppedByPlayerId: null,
  }).result;
  assert.equal(mRes.playerSummaries[0].streakBonus, 9); // (2+1)*3

  // Daily challenge deterministic seed
  const seedA = getDailyChallengeSeed('2026-12-11');
  const seedB = getDailyChallengeSeed('2026-12-11');
  assert.deepEqual(seedA, seedB);
  assert.equal(pickRoundLetter([], 1, 'daily_challenge', false, '2026-12-11'), seedA.letters[0]);
});

test('all 17 modes (9 original + 8 prime 2.0), 21 Angolan provinces, and Angola packs are configured', () => {
  const allModes: GameMode[] = [
    'classic',
    'lightning',
    'survival',
    'duel',
    'team',
    'tournament',
    'custom',
    'training',
    'local',
    'national_championship',
    'world_cup',
    'quick_duel',
    'daily_challenge',
    'marathon',
    'knockout',
    'advanced_survival',
    'advanced_custom',
  ];
  for (const m of allModes) {
    assert.ok(MODE_PRESETS[m], `Missing preset for mode ${m}`);
    assert.ok(MODE_PRESETS[m].durationSeconds >= 25);
    assert.ok(MODE_PRESETS[m].maxPlayers >= 1);
  }
  assert.equal(MODE_PRESETS.duel.maxPlayers, 2);
  assert.equal(MODE_PRESETS.quick_duel.maxPlayers, 2);
  assert.equal(MODE_PRESETS.training.maxPlayers, 1);
  assert.equal(ANGOLAN_PROVINCES.length, 21);
  assert.ok(CATEGORY_PACKS.some((p) => p.id === 'angola_essencial'));
  assert.ok(CATEGORY_PACKS.some((p) => p.id === 'mundial_champions'));
  assert.equal(calculateLevelFromXp(0).level, 1);
  assert.ok(calculateLevelFromXp(900).level >= 4);
});

test('Ultra Update catalogs: 7 themes, 21 provincial emblems, titles, missions, MVP computation, and personal records', () => {
  assert.equal(THEME_CATALOG.length, 7);
  assert.equal(normalizeThemeId('obsidian_gold'), 'gold_ultra');
  assert.equal(normalizeThemeId('daylight_ivory'), 'light_premium');
  assert.equal(normalizeThemeId('luanda_sunset'), 'angola_edition');
  assert.equal(normalizeThemeId('royal_purple'), 'cyber_neon');
  assert.equal(normalizeThemeId('cyber_neon'), 'cyber_neon');

  assert.equal(ANGOLA_PROVINCE_FLAGS.length, 21);
  for (const prov of ANGOLAN_PROVINCES) {
    assert.ok(
      ANGOLA_PROVINCE_FLAGS.some((f) => f.province === prov),
      `Missing provincial emblem for ${prov}`,
    );
  }
  assert.ok(TITLE_CATALOG.length >= 7);
  assert.ok(MISSIONS_CATALOG.some((m) => m.cadence === 'daily'));
  assert.ok(MISSIONS_CATALOG.some((m) => m.cadence === 'weekly'));

  const players = [
    makePlayer({ id: 'p1', uid: 'u1', name: 'Ana', score: 95, isHost: true }),
    makePlayer({ id: 'p2', uid: 'u2', name: 'Bruno', score: 65 }),
  ];
  const mvp = computeMatchMvp(players, [
    {
      round: 1,
      letter: 'L',
      stoppedByPlayerId: 'p1',
      stoppedByName: 'Ana',
      playerSummaries: [
        {
          playerId: 'p1',
          playerName: 'Ana',
          team: null,
          gained: 45,
          stopBonus: 5,
          synergyBonus: 0,
          totalScore: 95,
          livesRemaining: 3,
          eliminatedThisRound: false,
          entries: [
            {
              playerId: 'p1',
              playerName: 'Ana',
              category: 'Cidade',
              answer: 'Luanda',
              normalized: 'luanda',
              isValid: true,
              isDuplicate: false,
              points: 10,
              contestedBy: [],
              approvedBy: [],
            },
          ],
        },
      ],
    },
  ]);
  assert.equal(mvp?.playerId, 'p1');
  assert.equal(mvp?.uniqueAnswers, 1);
  assert.equal(mvp?.stopsTriggered, 1);

  const records = mergePersonalRecords(undefined, {
    bestRoundScore: 45,
    validWords: 6,
    uniqueWords: 4,
    stopsTriggered: 1,
    isMvp: true,
    matchScore: 95,
    winStreak: 2,
  });
  assert.equal(records.mvpCount, 1);
  assert.equal(records.bestRoundScore, 45);
  assert.equal(records.totalValidWords, 6);

  const unlocks = computeProgressionUnlocks({
    level: 6,
    wins: 5,
    gamesPlayed: 10,
    bestScore: 155,
    seasonXp: 1000,
    mvpCount: 2,
    achievements: ['national_champion', 'secret_palanca'],
  });
  assert.ok(unlocks.includes('angola_edition'));
  assert.ok(unlocks.includes('prime_champion'));
  assert.ok(unlocks.includes('mvp_collector'));

  const expectedMedalIds = ['champion_crown', 'streak_gold', 'mvp_award', 'veteran_luanda', 'palanca_badge'];
  for (const id of expectedMedalIds) {
    const m = MEDAL_CATALOG.find((item) => item.id === id);
    assert.ok(m, `Missing medal definition for ${id}`);
    assert.ok(m.title['pt-AO'] && m.title.en && m.title.fr);
    assert.ok(m.description['pt-AO'] && m.description.en && m.description.fr);
  }
});

test('ULEVO STOP 6.0 catalogs & engines: Career milestones, Reputation tiers, 12 shop items, 6 stages, Bot 6.0 personalities, match memory & analysis', () => {
  assert.equal(SHOP_CATALOG.length, 12);
  assert.equal(CAREER_MILESTONES.length, 5);
  assert.equal(TOURNAMENT_STAGES.length, 6);
  assert.equal(BOT_PERSONALITIES.length, 4);

  assert.equal(getReputationTier(100).id, 'neutral');
  assert.equal(getReputationTier(350).id, 'exemplar');
  assert.equal(getReputationTier(500).id, 'ambassador');
  assert.equal(getReputationTier(50).id, 'suspect');

  const highRepUnlocks = computeProgressionUnlocks({
    level: 2,
    wins: 1,
    gamesPlayed: 3,
    bestScore: 50,
    seasonXp: 100,
    mvpCount: 0,
    reputation: 320,
    achievements: [],
  });
  assert.ok(highRepUnlocks.includes('career_diplomat'));

  const persona = resolveDefaultBotPersonality('pro', 'professor_angola');
  assert.equal(persona.id, 'professor_angola');

  const botRound1 = generateDeterministicBotAnswers({
    letter: 'L',
    categories: ['Cidade', 'Animal', 'Nome'],
    language: 'pt-AO',
    botDifficulty: 'pro',
    botPersonality: 'professor_angola',
  });
  const firstCidade = botRound1.answers.Cidade;
  assert.ok(firstCidade.length > 0);

  const botRound2 = generateDeterministicBotAnswers({
    letter: 'L',
    categories: ['Cidade', 'Animal', 'Nome'],
    language: 'pt-AO',
    botDifficulty: 'pro',
    botPersonality: 'professor_angola',
    matchMemory: {
      round: 2,
      previousBotWords: [firstCidade, botRound1.answers.Animal].filter(Boolean),
      botScore: 20,
      playerScore: 30,
    },
  });
  assert.equal(botRound2.personality, 'professor_angola');
  assert.ok((botRound2.memoryAvoidedCount ?? 0) >= 1);
  if (botRound2.answers.Cidade) {
    assert.notEqual(normalizeWord(botRound2.answers.Cidade), normalizeWord(firstCidade));
  }

  const analysis = generateDeterministicBotAnalysis({
    language: 'pt-AO',
    botDifficulty: 'pro',
    botPersonality: 'professor_angola',
    playerScore: 110,
    botScore: 95,
    roundsPlayed: 3,
    strongCategories: ['Cidade'],
    weakCategories: ['Animal'],
  });
  assert.equal(analysis.source, 'deterministic');
  assert.ok(analysis.headline.length > 5);
  assert.ok(analysis.comparisonSummary.includes('110'));
  assert.ok(analysis.tacticalTip.length > 5);
});

