import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EXTENDED_LETTERS,
  LEAGUE_DIVISIONS,
  MODE_PRESETS,
  STANDARD_LETTERS,
  TOURNAMENT_SCOPES,
  evaluateRoundEntries,
  generateDeterministicBotAnswers,
  getDailyChallengeSeed,
  getPlayerLeagueDivision,
  getRoundDurationForState,
  pickRoundLetter,
  resolveCompetitiveTiebreaker,
  startsWithDrawnLetter,
  summarizeRoundPerformance,
} from '../src/shared/gameEngine.ts';
import type { GameMode, LanguageCode, RoomConfig, RoomPlayer } from '../src/shared/gameTypes.ts';

function makePlayer(overrides: Partial<RoomPlayer> & { id: string; name: string }): RoomPlayer {
  return {
    token: `tok-${overrides.id}`,
    uid: null,
    country: 'AO',
    score: 0,
    lives: 3,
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

function makeConfig(mode: GameMode, overrides: Partial<RoomConfig> = {}): RoomConfig {
  const preset = MODE_PRESETS[mode];
  return {
    mode,
    visibility: 'public',
    language: 'pt-AO',
    difficulty: 'standard',
    roundLimit: preset.roundLimit,
    durationSeconds: preset.durationSeconds,
    categories: ['Nome', 'Cidade', 'Animal', 'Comida'],
    maxPlayers: preset.maxPlayers,
    extendedAlphabet: preset.extendedAlphabet,
    duplicatePoints: preset.duplicatePoints,
    uniquePoints: preset.uniquePoints,
    aiAssistEnabled: true,
    ...overrides,
  };
}

const ALL_17_MODES: GameMode[] = [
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

test('all 17 game modes produce valid round evaluations and mode-specific invariants', () => {
  assert.equal(Object.keys(MODE_PRESETS).length, 17);

  for (const mode of ALL_17_MODES) {
    const cfg = makeConfig(mode);
    const preset = MODE_PRESETS[mode];
    const p1 = makePlayer({
      id: 'p1',
      name: 'Jogador1',
      isHost: true,
      team: mode === 'team' ? 'gold' : null,
      lives: mode === 'survival' || mode === 'advanced_survival' ? 1 : 3,
    });
    const players =
      preset.maxPlayers === 1
        ? [p1]
        : [
            p1,
            makePlayer({
              id: 'p2',
              name: 'Jogador2',
              team: mode === 'team' ? 'purple' : null,
              lives: mode === 'survival' || mode === 'advanced_survival' ? 1 : 3,
            }),
          ];

    const submissions = new Map<string, Record<string, string>>([
      ['p1', { Nome: 'Luanda', Cidade: 'Lobito', Animal: 'Leão', Comida: 'Laranja' }],
    ]);
    if (players.length > 1) {
      submissions.set('p2', { Nome: 'Luanda', Cidade: 'Lubango', Animal: 'Lobo', Comida: '' });
    }

    const { result } = evaluateRoundEntries({
      round: 1,
      letter: 'L',
      config: cfg,
      players,
      submissions,
      stoppedByPlayerId: 'p1',
    });

    assert.equal(result.round, 1, `Mode ${mode} round number mismatch`);
    assert.equal(result.letter, 'L', `Mode ${mode} letter mismatch`);
    assert.equal(result.playerSummaries.length, players.length, `Mode ${mode} player count`);

    const s1 = result.playerSummaries.find((s) => s.playerId === 'p1')!;
    const expectedStopBonus = preset.stopBonus;
    assert.equal(s1.stopBonus, expectedStopBonus, `Mode ${mode} stop bonus`);
    assert.ok(s1.gained > 0, `Mode ${mode} expected positive gained score`);
  }
});

test('specific mechanics across classic, lightning, duel, quick_duel, tournament, national_championship, world_cup, training, local', () => {
  // classic vs lightning points & timer
  assert.equal(MODE_PRESETS.classic.durationSeconds, 90);
  assert.equal(MODE_PRESETS.lightning.durationSeconds, 35);

  // duel vs quick_duel
  assert.equal(MODE_PRESETS.duel.maxPlayers, 2);
  assert.equal(MODE_PRESETS.duel.roundLimit, 5);
  assert.equal(MODE_PRESETS.quick_duel.maxPlayers, 2);
  assert.equal(MODE_PRESETS.quick_duel.durationSeconds, 25);
  assert.equal(MODE_PRESETS.quick_duel.roundLimit, 3);

  // training & local offline compatibility
  assert.equal(MODE_PRESETS.training.isOnlineCompatible, false);
  assert.equal(MODE_PRESETS.training.maxPlayers, 1);
  assert.equal(MODE_PRESETS.local.isOnlineCompatible, false);
  assert.equal(MODE_PRESETS.local.stopBonus, 0);

  // tournament scopes
  assert.deepEqual(
    TOURNAMENT_SCOPES.map((s) => s.id),
    ['escolar', 'provincial', 'nacional', 'africano', 'mundial'],
  );

  // national_championship & world_cup
  assert.equal(MODE_PRESETS.national_championship.uniquePoints, 14);
  assert.equal(MODE_PRESETS.world_cup.uniquePoints, 15);
  assert.equal(MODE_PRESETS.world_cup.extendedAlphabet, true);

  // custom & advanced_custom overrides (minWordLength + streakMultiplier)
  const customCfg = makeConfig('custom', { minWordLength: 5, uniquePoints: 20 });
  const advCustomCfg = makeConfig('advanced_custom', { streakMultiplier: true });
  const players = [makePlayer({ id: 'c1', name: 'Custom', streakCount: 2, isHost: true })];

  const customRes = evaluateRoundEntries({
    round: 1,
    letter: 'L',
    config: customCfg,
    players,
    submissions: new Map([['c1', { Nome: 'Leo', Cidade: 'Luanda', Animal: '', Comida: '' }]]),
    stoppedByPlayerId: null,
  }).result;
  // "Leo" has length 3 (<5) so invalid; "Luanda" has length 6 >=5 so 20 pts
  assert.equal(customRes.playerSummaries[0].gained, 20);

  const advCustomRes = evaluateRoundEntries({
    round: 1,
    letter: 'L',
    config: advCustomCfg,
    players,
    submissions: new Map([['c1', { Nome: 'Lucas', Cidade: 'Luanda', Animal: 'Leão', Comida: '' }]]),
    stoppedByPlayerId: null,
  }).result;
  assert.equal(advCustomRes.playerSummaries[0].streakBonus, 9); // (2 + 1) * 3
});

test('survival, advanced_survival, marathon, knockout, daily_challenge, and team mode rules', () => {
  // Survival timer decay + extended alphabet on round 3+
  const surv = makeConfig('survival');
  assert.equal(getRoundDurationForState(surv, 1), 60);
  assert.equal(getRoundDurationForState(surv, 4), 45);
  assert.equal(getRoundDurationForState(surv, 10), 25);

  const advSurv = makeConfig('advanced_survival');
  assert.equal(getRoundDurationForState(advSurv, 1), 45);
  assert.equal(getRoundDurationForState(advSurv, 5), 29);
  assert.equal(getRoundDurationForState(advSurv, 12), 20);
  const pickedAdv = pickRoundLetter([...STANDARD_LETTERS], 1, 'advanced_survival', false);
  assert.ok(EXTENDED_LETTERS.includes(pickedAdv));

  // Daily challenge deterministic across calls
  const seed = getDailyChallengeSeed('2026-12-13');
  assert.equal(seed.letters.length, 10);
  assert.equal(pickRoundLetter([], 2, 'daily_challenge', false, '2026-12-13'), seed.letters[1]);

  // Marathon streak cap at 18
  const mar = makeConfig('marathon');
  const marRes = evaluateRoundEntries({
    round: 10,
    letter: 'L',
    config: mar,
    players: [makePlayer({ id: 'm1', name: 'Runner', streakCount: 9, isHost: true })],
    submissions: new Map([['m1', { Nome: 'Lúcio', Cidade: 'Luanda', Animal: 'Leão', Comida: '' }]]),
    stoppedByPlayerId: null,
  }).result;
  assert.equal(marRes.playerSummaries[0].streakBonus, 18);

  // Knockout eliminates lowest scorer
  const ko = makeConfig('knockout');
  const koRes = evaluateRoundEntries({
    round: 1,
    letter: 'L',
    config: ko,
    players: [
      makePlayer({ id: 'k1', name: 'Top', isHost: true }),
      makePlayer({ id: 'k2', name: 'Low' }),
    ],
    submissions: new Map([
      ['k1', { Nome: 'Lucas', Cidade: 'Luanda', Animal: 'Leão', Comida: 'Laranja' }],
      ['k2', { Nome: 'Lia', Cidade: '', Animal: '', Comida: '' }],
    ]),
    stoppedByPlayerId: null,
  }).result;
  assert.equal(koRes.playerSummaries.find((s) => s.playerId === 'k2')?.eliminatedThisRound, true);
  assert.equal(koRes.playerSummaries.find((s) => s.playerId === 'k1')?.eliminatedThisRound, false);

  // Team gold vs purple totals
  const team = makeConfig('team', { categories: ['Nome', 'Cidade'] });
  const teamRes = evaluateRoundEntries({
    round: 1,
    letter: 'L',
    config: team,
    players: [
      makePlayer({ id: 'g1', name: 'Gold1', team: 'gold', isHost: true }),
      makePlayer({ id: 'g2', name: 'Gold2', team: 'gold' }),
      makePlayer({ id: 'p1', name: 'Purple1', team: 'purple' }),
    ],
    submissions: new Map([
      ['g1', { Nome: 'Lucas', Cidade: 'Luanda' }],
      ['g2', { Nome: 'Lúcia', Cidade: 'Lobito' }],
      ['p1', { Nome: 'Lázaro', Cidade: '' }],
    ]),
    stoppedByPlayerId: null,
  }).result;
  assert.ok((teamRes.teamTotals?.gold ?? 0) > (teamRes.teamTotals?.purple ?? 0));
});

test('generateDeterministicBotAnswers supports casual/standard/pro across PT-AO, EN, and FR', () => {
  const langs: LanguageCode[] = ['pt-AO', 'en', 'fr'];
  const cats = ['Nome', 'Cidade', 'Animal', 'Comida', 'Cor'];

  for (const language of langs) {
    const casual = generateDeterministicBotAnswers({
      letter: 'L',
      categories: cats,
      language,
      botDifficulty: 'casual',
    });
    const pro = generateDeterministicBotAnswers({
      letter: 'L',
      categories: cats,
      language,
      botDifficulty: 'pro',
    });

    assert.equal(casual.source, 'deterministic');
    assert.equal(pro.source, 'deterministic');
    assert.ok(casual.estimatedDelayMs > pro.estimatedDelayMs);

    const casualCount = Object.values(casual.answers).filter(Boolean).length;
    const proCount = Object.values(pro.answers).filter(Boolean).length;
    assert.ok(proCount >= casualCount);
    for (const ans of Object.values(pro.answers)) {
      if (ans) assert.equal(startsWithDrawnLetter(ans, 'L'), true, `Invalid bot word ${ans}`);
    }
  }
});

test('league divisions and competitive tiebreaker resolve accurately', () => {
  assert.equal(LEAGUE_DIVISIONS.length, 6);
  assert.equal(getPlayerLeagueDivision(0).id, 'bronze');
  assert.equal(getPlayerLeagueDivision(400).id, 'silver');
  assert.equal(getPlayerLeagueDivision(1200).id, 'gold');
  assert.equal(getPlayerLeagueDivision(2800).id, 'platinum');
  assert.equal(getPlayerLeagueDivision(5500).id, 'diamond');
  assert.equal(getPlayerLeagueDivision(10000).id, 'ultra_prime');
  assert.equal(getPlayerLeagueDivision(10000).progressPct, 100);

  const p1 = makePlayer({ id: 'a', name: 'Ana', score: 60, isHost: true });
  const p2 = makePlayer({ id: 'b', name: 'Bruno', score: 60 });
  const { result } = evaluateRoundEntries({
    round: 1,
    letter: 'L',
    config: makeConfig('classic', { categories: ['Nome', 'Cidade'] }),
    players: [p1, p2],
    submissions: new Map([
      ['a', { Nome: 'Luanda', Cidade: 'Lobito' }], // 2 unique
      ['b', { Nome: 'Lucas', Cidade: '' }], // 1 unique
    ]),
    stoppedByPlayerId: 'a',
  });

  const stats = summarizeRoundPerformance([p1, p2], [result]);
  assert.equal(stats[0].playerId, 'a');
  assert.equal(stats[0].accuracyPct, 100);
  assert.equal(stats[1].accuracyPct, 50);

  const resolved = resolveCompetitiveTiebreaker([p1, p2], [result]);
  assert.equal(resolved.tieBrokenByMetric, true);
  assert.deepEqual(resolved.winnerIds, ['a']);
});
