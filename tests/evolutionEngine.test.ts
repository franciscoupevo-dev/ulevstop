import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioClient, type Socket } from 'socket.io-client';
import {
  MAX_AUDIO_FILE_BYTES,
  computeNextTrackIndex,
  formatDuration,
  sanitizeTrackTitle,
  validateAudioFileCandidate,
} from '../src/lib/musicArena.ts';
import {
  clearRivalries,
  getBotStats,
  getRivalries,
  recordBotMatchResult,
  recordMatchConfrontation,
  resetBotStats,
  toggleRivalFlag,
} from '../src/lib/rivalryStore.ts';
import {
  AUDIO_CUE_KEYS,
  applyAudioProfile,
  disposeAudioEngine,
  getAudioHapticSettings,
  getEffectiveVoiceVolume,
  isCueEnabled,
  isCustomMusicActive,
  resetAudioHapticSettings,
  setAudioCueEnabled,
  setCustomMusicActive,
  updateAudioHapticSettings,
} from '../src/lib/soundFx.ts';
import {
  ARENA_THEMES,
  DEFAULT_FAVORITE_EMOTES,
  applyPlayProfile,
  getExperiencePrefs,
  resetExperiencePrefs,
  toggleFavoriteEmote,
  updateExperiencePrefs,
} from '../src/lib/userPrefs.ts';
import { RoomManager } from '../src/server/roomManager.ts';
import {
  QUICK_CHAT_PRESETS,
  computeMatchAwards,
  evaluateRoundEntries,
  explainWordDeterministically,
  generateDeterministicBotAnswers,
  getBotDifficultyLabel,
  getBotPostMatchComment,
  getBotPreMatchComment,
  pickRoundLetter,
  sanitizeChosenLetters,
} from '../src/shared/gameEngine.ts';
import type { RoomConfig, RoomPlayer, RoomState } from '../src/shared/gameTypes.ts';

function connectClient(url: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const s = ioClient(url, { transports: ['websocket'], forceNew: true });
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
  });
}

function emitAck<T>(socket: Socket, event: string, payload?: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting ack for ${event}`)), 6000);
    socket.emit(event, payload, (res: T) => {
      clearTimeout(timer);
      resolve(res);
    });
  });
}

function waitForPhase(socket: Socket, phase: RoomState['phase'], timeoutMs = 8000): Promise<RoomState> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('room:state', onState);
      reject(new Error(`Timeout waiting for phase ${phase}`));
    }, timeoutMs);
    const onState = (st: RoomState) => {
      if (st.phase === phase) {
        clearTimeout(timer);
        socket.off('room:state', onState);
        resolve(st);
      }
    };
    socket.on('room:state', onState);
  });
}

async function createTestHub() {
  const app = express();
  const httpServer = http.createServer(app);
  const io = new SocketIOServer(httpServer);
  const manager = new RoomManager(io);
  io.on('connection', (socket) => manager.attachSocket(socket));
  await new Promise<void>((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
  const addr = httpServer.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    manager,
    close: async () => {
      manager.dispose();
      await new Promise<void>((resolve) => io.close(() => resolve()));
      httpServer.close();
    },
  };
}

function withMockLocalStorage<T>(fn: () => T): T {
  const store = new Map<string, string>();
  const storage = {
    getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
    setItem: (k: string, v: string) => {
      store.set(k, String(v));
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
  const g = globalThis as unknown as { window?: unknown };
  const hadWindow = Object.prototype.hasOwnProperty.call(g, 'window');
  const prevWindow = g.window;
  Object.defineProperty(g, 'window', {
    configurable: true,
    writable: true,
    value: { localStorage: storage },
  });
  try {
    return fn();
  } finally {
    if (hadWindow) {
      Object.defineProperty(g, 'window', {
        configurable: true,
        writable: true,
        value: prevWindow,
      });
    } else {
      delete g.window;
    }
  }
}

function makePlayer(id: string, name: string, score = 0, isHost = false): RoomPlayer {
  return {
    id,
    token: id,
    uid: null,
    name,
    country: 'AO',
    score,
    lives: 3,
    team: null,
    isHost,
    isConnected: true,
    isReady: true,
    isEliminated: false,
    hasSubmitted: true,
    lastActiveAt: Date.now(),
  };
}

function makeConfig(overrides: Partial<RoomConfig> = {}): RoomConfig {
  return {
    mode: 'classic',
    visibility: 'public',
    language: 'pt-AO',
    difficulty: 'standard',
    roundLimit: 3,
    durationSeconds: 60,
    categories: ['Nome', 'Animal', 'Cidade', 'Fruta'],
    maxPlayers: 8,
    extendedAlphabet: false,
    duplicatePoints: 5,
    uniquePoints: 10,
    aiAssistEnabled: false,
    allowSpectators: true,
    ...overrides,
  };
}

test('ULEVO Music Arena pure helpers validate formats, sanitize titles, format durations, and stay offline-only', () => {
  assert.equal(sanitizeTrackTitle('Kizomba__Mix-01.mp3'), 'Kizomba Mix 01');
  assert.equal(sanitizeTrackTitle('   .wav'), 'Faixa sem título');
  assert.equal(sanitizeTrackTitle('a'.repeat(120) + '.ogg').length, 80);

  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(-5), '0:00');
  assert.equal(formatDuration(Number.NaN), '0:00');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(180), '3:00');

  assert.equal(validateAudioFileCandidate({ name: 'a.mp3', type: 'audio/mpeg', size: 1024 }).ok, true);
  assert.equal(validateAudioFileCandidate({ name: 'b.wav', type: 'audio/wav', size: 2048 }).ok, true);
  assert.equal(validateAudioFileCandidate({ name: 'c.ogg', type: 'audio/ogg', size: 2048 }).ok, true);
  assert.equal(validateAudioFileCandidate({ name: 'd.m4a', type: 'audio/mp4', size: 2048 }).ok, true);
  assert.equal(validateAudioFileCandidate({ name: 'e.mp3', size: 0 }).ok, false);
  assert.equal(
    validateAudioFileCandidate({ name: 'huge.mp3', size: MAX_AUDIO_FILE_BYTES + 1 }).ok,
    false,
  );
  assert.equal(validateAudioFileCandidate({ name: 'doc.pdf', type: 'application/pdf', size: 500 }).ok, false);
  const blockedCodec = validateAudioFileCandidate(
    { name: 'track.ogg', type: 'audio/ogg', size: 1000 },
    () => false,
  );
  assert.equal(blockedCodec.ok, false);

  assert.equal(computeNextTrackIndex(0, 0, 'off', false, 1), null);
  assert.equal(computeNextTrackIndex(1, 0, 'off', false, 1), null);
  assert.equal(computeNextTrackIndex(1, 0, 'one', false, 1), 0);
  assert.equal(computeNextTrackIndex(1, 0, 'all', false, 1), 0);
  assert.equal(computeNextTrackIndex(3, 2, 'off', false, 1), null);
  assert.equal(computeNextTrackIndex(3, 2, 'all', false, 1), 0);
  assert.equal(computeNextTrackIndex(3, 0, 'all', false, -1), 2);
  const shuffled = computeNextTrackIndex(4, 1, 'off', true, 1, () => 0.4);
  assert.notEqual(shuffled, 1);
  assert.ok(shuffled !== null && shuffled >= 0 && shuffled < 4);

  // Privacy invariant: local music module must never issue network calls
  const src = fs.readFileSync(path.resolve('src/lib/musicArena.ts'), 'utf8');
  assert.equal(/\b(fetch|XMLHttpRequest|WebSocket)\s*\(/.test(src), false);
  assert.equal(/socket\.io/.test(src), false);
});

test('ULEVO Match Audio Engine profiles, per-cue toggles, voice channel, custom music gating, and disposal', () => {
  resetAudioHapticSettings();
  try {
    assert.equal(AUDIO_CUE_KEYS.length, 16);
    assert.ok(AUDIO_CUE_KEYS.includes('reactions'));

    const silent = applyAudioProfile('silent');
    assert.equal(silent.muted, true);
    assert.equal(silent.musicEnabled, false);
    assert.equal(silent.sfxEnabled, false);
    assert.equal(silent.audioProfile, 'silent');

    const comp = applyAudioProfile('competitive');
    assert.equal(comp.muted, false);
    assert.equal(comp.musicEnabled, false);
    assert.equal(comp.sfxEnabled, true);
    assert.equal(comp.audioProfile, 'competitive');
    assert.equal(isCueEnabled('reactions'), false);

    const imm = applyAudioProfile('immersive');
    assert.equal(imm.muted, false);
    assert.equal(imm.musicEnabled, true);
    assert.equal(imm.sfxEnabled, true);
    assert.equal(imm.audioProfile, 'immersive');
    assert.equal(isCueEnabled('reactions'), true);

    setAudioCueEnabled('reactions', false);
    assert.equal(isCueEnabled('reactions'), false);
    setAudioCueEnabled('reactions', true);
    assert.equal(isCueEnabled('reactions'), true);

    const targetCue = AUDIO_CUE_KEYS[0];
    setAudioCueEnabled(targetCue, false);
    assert.equal(isCueEnabled(targetCue), false);
    setAudioCueEnabled(targetCue, true);
    assert.equal(isCueEnabled(targetCue), true);

    updateAudioHapticSettings({ masterVolume: 0.8, voiceVolume: 0.5, muted: false });
    assert.ok(Math.abs(getEffectiveVoiceVolume() - 0.4) < 1e-6);
    updateAudioHapticSettings({ muted: true });
    assert.equal(getEffectiveVoiceVolume(), 0);
    assert.equal(getAudioHapticSettings().voiceVolume, 0.5);

    setCustomMusicActive(true);
    assert.equal(isCustomMusicActive(), true);
    setCustomMusicActive(false);
    assert.equal(isCustomMusicActive(), false);

    disposeAudioEngine();
  } finally {
    setCustomMusicActive(false);
    resetAudioHapticSettings();
  }
});

test('gameEngine handles chosen letters, daily challenge lock, duplicate blocking, penalties, bonuses, clamp, and awards', () => {
  assert.deepEqual(sanitizeChosenLetters('m, l, m, 9, a, z'), ['M', 'L', 'A', 'Z']);
  assert.deepEqual(sanitizeChosenLetters(['k', 'w', 'y']), ['K', 'W', 'Y']);

  assert.equal(
    pickRoundLetter([], 1, 'classic', false, undefined, { letterMode: 'chosen', chosenLetters: ['M', 'L'] }),
    'M',
  );
  assert.equal(
    pickRoundLetter([], 2, 'classic', false, undefined, { letterMode: 'chosen', chosenLetters: ['M', 'L'] }),
    'L',
  );
  // Daily challenge ignores chosen letters
  const dailyA = pickRoundLetter([], 1, 'daily_challenge', false, '2026-12-18');
  const dailyB = pickRoundLetter([], 1, 'daily_challenge', false, '2026-12-18', {
    letterMode: 'chosen',
    chosenLetters: ['Z', 'X'],
  });
  assert.equal(dailyA, dailyB);

  const p1 = makePlayer('p1', 'Ana', 0, true);
  const p2 = makePlayer('p2', 'Bruno', 0, false);
  const startedAt = 1_000_000;
  const config = makeConfig({
    allowDuplicates: false,
    invalidPenalty: 4,
    emptyPenalty: 2,
    speedBonusEnabled: true,
    accuracyBonusEnabled: true,
  });

  const { result } = evaluateRoundEntries({
    round: 1,
    letter: 'M',
    config,
    players: [p1, p2],
    submissions: new Map([
      ['p1', { Nome: 'Maria', Animal: 'Macaco', Cidade: 'Malanje', Fruta: 'Manga' }],
      ['p2', { Nome: 'Maria', Animal: 'Zebra', Cidade: '', Fruta: 'Morango' }],
    ]),
    stoppedByPlayerId: 'p1',
    roundStartedAt: startedAt,
    submissionTimes: new Map([
      ['p1', startedAt + 12_000], // <= 50% of 60s -> speedBonus +3
      ['p2', startedAt + 55_000],
    ]),
  });

  const s1 = result.playerSummaries.find((s) => s.playerId === 'p1')!;
  const s2 = result.playerSummaries.find((s) => s.playerId === 'p2')!;
  // Nome 'Maria' is duplicate -> 0 pts when allowDuplicates is false
  const p1Nome = s1.entries.find((e) => e.category === 'Nome')!;
  assert.equal(p1Nome.isDuplicate, true);
  assert.equal(p1Nome.points, 0);
  assert.equal(s1.speedBonus, 3);
  assert.equal(s1.accuracyBonus, 3);
  assert.equal(s1.penaltyPoints, 0);

  // p2: Maria (dup 0), Zebra (invalid -4), '' (empty -2), Morango (unique +10) => 4
  assert.equal(s2.penaltyPoints, 6);
  assert.equal(s2.gained, 4);

  // Clamp >= 0 when penalties exceed base points
  const { result: clampRes } = evaluateRoundEntries({
    round: 2,
    letter: 'M',
    config,
    players: [p1],
    submissions: new Map([['p1', { Nome: 'Z', Animal: '', Cidade: '', Fruta: '' }]]),
    stoppedByPlayerId: null,
  });
  assert.equal(clampRes.playerSummaries[0].gained, 0);

  p1.score = s1.gained;
  p2.score = s2.gained;
  const awards = computeMatchAwards([p1, p2], [result], new Map([['p1', 12_000], ['p2', 55_000]]));
  assert.ok(awards.mvp);
  assert.ok(awards.bestAnswer);
  assert.equal(awards.fastestPlayer?.playerId, 'p1');
  assert.ok(awards.mostConsistent);
  assert.ok(awards.bestOverall);
  assert.ok(QUICK_CHAT_PRESETS.length >= 4);

  // Lexicon fix verification: 'D' animals in pt-AO must not include 'Golfinho'
  const engineSrc = fs.readFileSync(path.resolve('src/shared/gameEngine.ts'), 'utf8');
  assert.equal(engineSrc.includes("'Golfinho'"), false);
});

test('Kamba Bot Prime supports expert difficulty, speed scaling, explanations, and fairness invariant', () => {
  assert.equal(getBotDifficultyLabel('expert'), 'Especialista');
  const pre = getBotPreMatchComment({
    botPersonality: 'palanca_grandmaster',
    botDifficulty: 'expert',
    playStyle: 'challenge',
    mode: 'classic',
  });
  assert.ok(pre.includes('Especialista'));
  assert.ok(pre.includes('Clássico'));

  const postWin = getBotPostMatchComment({
    botPersonality: 'luanda_tactician',
    botDifficulty: 'standard',
    playerScore: 80,
    botScore: 50,
  });
  assert.ok(postWin.includes('+30'));

  const exp = explainWordDeterministically({
    word: 'Malanje',
    category: 'Cidade',
    letter: 'M',
    isValid: true,
    isDuplicate: false,
  });
  assert.ok(exp.length > 10);
  const expEmpty = explainWordDeterministically({
    word: '',
    category: 'Animal',
    letter: 'M',
    isValid: false,
    isDuplicate: false,
  });
  assert.ok(expEmpty.includes('Sem resposta'));

  const baseParams = {
    letter: 'M',
    categories: ['Nome', 'Animal', 'Cidade', 'Fruta'],
    language: 'pt-AO' as const,
    botDifficulty: 'expert' as const,
    botPlayStyle: 'explain' as const,
    mode: 'classic' as const,
  };
  const slow = generateDeterministicBotAnswers({ ...baseParams, botSpeed: 'slow' });
  const turbo = generateDeterministicBotAnswers({ ...baseParams, botSpeed: 'turbo' });
  assert.equal(slow.difficulty, 'expert');
  assert.ok(turbo.estimatedDelayMs < slow.estimatedDelayMs);
  // Deterministic answers identical for same parameters (no player answer leakage)
  const repeat = generateDeterministicBotAnswers({ ...baseParams, botSpeed: 'slow' });
  assert.deepEqual(repeat.answers, slow.answers);

  // Source check on server.ts /api/ai/bot-round
  const serverSrc = fs.readFileSync(path.resolve('server.ts'), 'utf8');
  const botRoundIdx = serverSrc.indexOf("'/api/ai/bot-round'");
  assert.ok(botRoundIdx > -1);
  const botRoundSlice = serverSrc.slice(botRoundIdx, botRoundIdx + 1200);
  assert.ok(botRoundSlice.includes("'expert'"));
  assert.equal(/playerAnswers|humanAnswers|submissions/.test(botRoundSlice), false);
});

test('rivalryStore and userPrefs persist W/L/D, streaks, rival flag, bot stats, profiles, and emote bounds', () => {
  withMockLocalStorage(() => {
    try {
      clearRivalries();
      resetBotStats();
      resetExperiencePrefs();
      resetAudioHapticSettings();

      const r1 = recordMatchConfrontation({
        opponentName: 'Nzinga',
        myScore: 45,
        opponentScore: 30,
        mode: 'classic',
      });
      assert.equal(r1.wins, 1);
      assert.equal(r1.currentStreak, 1);

      const r2 = recordMatchConfrontation({
        opponentName: 'Nzinga',
        myScore: 20,
        opponentScore: 40,
        mode: 'classic',
      });
      assert.equal(r2.losses, 1);
      assert.equal(r2.currentStreak, -1);

      const r3 = recordMatchConfrontation({
        opponentName: 'Nzinga',
        myScore: 30,
        opponentScore: 30,
        mode: 'classic',
      });
      assert.equal(r3.draws, 1);
      assert.equal(r3.currentStreak, 0);

      const toggled = toggleRivalFlag(r3.opponentKey);
      assert.equal(toggled[0].isRival, true);
      assert.equal(getRivalries().length, 1);

      const bStats = recordBotMatchResult({
        difficulty: 'expert',
        personality: 'palanca_grandmaster',
        botDisplayName: 'Kamba Bot',
        playerScore: 55,
        botScore: 40,
        mode: 'classic',
      });
      assert.equal(bStats.matches, 1);
      assert.equal(bStats.wins, 1);
      assert.equal(bStats.byDifficulty.expert.wins, 1);
      assert.equal(getBotStats().bestWinStreak, 1);

      assert.equal(ARENA_THEMES.length, 4);
      const compPrefs = applyPlayProfile('competitive');
      assert.equal(compPrefs.playProfile, 'competitive');
      assert.equal(compPrefs.arenaThemeId, 'obsidian_studio');

      const casualPrefs = applyPlayProfile('casual');
      assert.equal(casualPrefs.playProfile, 'casual');
      assert.equal(casualPrefs.animatedBg, true);

      updateExperiencePrefs({ favoriteEmotes: [...DEFAULT_FAVORITE_EMOTES] });
      const added = toggleFavoriteEmote('🚀');
      assert.equal(added.favoriteEmotes.length, 6);
      assert.ok(added.favoriteEmotes.includes('🚀'));

      // Remove down to 2; further removal is ignored
      let cur = updateExperiencePrefs({ favoriteEmotes: ['🔥', '👏', '⚡'] });
      cur = toggleFavoriteEmote('⚡');
      assert.equal(cur.favoriteEmotes.length, 2);
      cur = toggleFavoriteEmote('👏');
      assert.equal(cur.favoriteEmotes.length, 2);
      assert.equal(getExperiencePrefs().favoriteEmotes.length, 2);
    } finally {
      clearRivalries();
      resetBotStats();
      resetExperiencePrefs();
      resetAudioHapticSettings();
    }
  });
});

test('RoomManager enforces private passcode, inviteOnly, chosen letters, allowStop/finishSheet, rematch, and metadata-only music sync', async () => {
  const hub = await createTestHub();
  const host = await connectClient(hub.baseUrl);
  const guest = await connectClient(hub.baseUrl);

  try {
    // 1. Public room rejects music:syncState
    const pubRes = await emitAck<{ ok: boolean; code: string; state: RoomState }>(host, 'room:create', {
      playerName: 'HostPub',
      mode: 'classic',
      visibility: 'public',
    });
    assert.equal(pubRes.ok, true);
    const pubSync = await emitAck<{ ok: boolean; error?: string }>(host, 'music:syncState', {
      trackTitle: 'Semba',
      playing: true,
      currentTime: 5,
      duration: 120,
    });
    assert.equal(pubSync.ok, false);

    // 2. Private room without allowRoomMusicSync rejects sync
    const privNoSync = await emitAck<{ ok: boolean; code: string }>(host, 'room:create', {
      playerName: 'HostPriv1',
      mode: 'classic',
      visibility: 'private',
      allowRoomMusicSync: false,
    });
    assert.equal(privNoSync.ok, true);
    const deniedSync = await emitAck<{ ok: boolean }>(host, 'music:syncState', {
      trackTitle: 'Semba',
      playing: true,
    });
    assert.equal(deniedSync.ok, false);

    // 3. Private room with passcode, inviteOnly, chosenLetters, allowStop: false, allowRoomMusicSync: true
    const createRes = await emitAck<{ ok: boolean; code: string; state: RoomState }>(host, 'room:create', {
      playerName: 'HostPrime',
      mode: 'classic',
      visibility: 'private',
      passcode: '7391',
      inviteOnly: true,
      allowRoomMusicSync: true,
      allowStop: false,
      letterMode: 'chosen',
      chosenLetters: ['M', 'L'],
      roundLimit: 1,
      durationSeconds: 45,
      categories: ['Nome', 'Cidade'],
    });
    assert.equal(createRes.ok, true);
    assert.equal(createRes.state.config.hasPasscode, true);
    const serialized = JSON.stringify(createRes.state);
    assert.equal(serialized.includes('passcodeHash'), false);
    assert.equal(serialized.includes('passcodeSalt'), false);
    assert.equal(serialized.includes('7391'), false);
    assert.equal(
      hub.manager.getPublicRooms().some((r) => r.code === createRes.code),
      false,
    );

    // Missing & wrong passcode rejected
    const noPass = await emitAck<{ ok: boolean }>(guest, 'room:join', {
      code: createRes.code,
      playerName: 'GuestPrime',
    });
    assert.equal(noPass.ok, false);
    const badPass = await emitAck<{ ok: boolean }>(guest, 'room:join', {
      code: createRes.code,
      playerName: 'GuestPrime',
      passcode: '0000',
    });
    assert.equal(badPass.ok, false);

    // Correct passcode accepted
    const goodPass = await emitAck<{ ok: boolean; state: RoomState }>(guest, 'room:join', {
      code: createRes.code,
      playerName: 'GuestPrime',
      passcode: '7391',
    });
    assert.equal(goodPass.ok, true);

    // Music sync security checks
    const guestSync = await emitAck<{ ok: boolean }>(guest, 'music:syncState', {
      trackTitle: 'Unauthorized',
      playing: true,
    });
    assert.equal(guestSync.ok, false);

    for (const forbidden of [
      { trackTitle: 'X', blob: 'abc' },
      { trackTitle: 'X', data: 'abc' },
      { trackTitle: 'X', dataUrl: 'data:audio/wav;base64,AAA' },
      { trackTitle: 'X', base64: 'AAA' },
      { trackTitle: 'data:audio/mp3;base64,AAA', playing: true },
    ]) {
      const bad = await emitAck<{ ok: boolean }>(host, 'music:syncState', forbidden);
      assert.equal(bad.ok, false);
    }

    const okSync = await emitAck<{ ok: boolean; musicSync: { trackTitle: string; playing: boolean } | null }>(
      host,
      'music:syncState',
      { trackTitle: 'Kuduro Prime', playing: true, currentTime: 12.34, duration: 180 },
    );
    assert.equal(okSync.ok, true);
    assert.equal(okSync.musicSync?.trackTitle, 'Kuduro Prime');
    assert.equal(okSync.musicSync?.playing, true);

    const clearedSync = await emitAck<{ ok: boolean; musicSync: unknown }>(host, 'music:syncState', {
      clear: true,
    });
    assert.equal(clearedSync.ok, true);
    assert.equal(clearedSync.musicSync, null);

    // Start round 1 -> chosen letter 'M'
    const playing1Promise = waitForPhase(host, 'playing');
    const startRes = await emitAck<{ ok: boolean }>(host, 'game:start');
    assert.equal(startRes.ok, true);
    const playing1 = await playing1Promise;
    assert.equal(playing1.currentLetter, 'M');

    // Real-time floating emoji reactions (🔥, 👏, 💡, 👑) during active round
    const waitCheer = (sock: Socket) =>
      new Promise<{ emoji: string; effect?: string; senderName: string }>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Timeout waiting for room:cheer')), 4000);
        sock.once('room:cheer', (evt) => {
          clearTimeout(t);
          resolve(evt);
        });
      });
    const roundReactions: Array<[Socket, Socket, string, string, string]> = [
      [host, guest, '🔥', 'fire', 'HostPrime'],
      [guest, host, '👏', 'clap', 'GuestPrime'],
      [host, guest, '💡', 'idea', 'HostPrime'],
      [guest, host, '👑', 'crown', 'GuestPrime'],
    ];
    for (const [sender, receiver, emoji, expectedEffect, expectedSender] of roundReactions) {
      const incoming = waitCheer(receiver);
      const ack = await emitAck<{ ok: boolean }>(sender, 'room:hype', { emoji });
      assert.equal(ack.ok, true);
      const evt = await incoming;
      assert.equal(evt.emoji, emoji);
      assert.equal(evt.effect, expectedEffect);
      assert.equal(evt.senderName, expectedSender);
    }

    // allowStop: false -> game:stop rejected
    const stopRes = await emitAck<{ ok: boolean }>(host, 'game:stop', {
      answers: { Nome: 'Maria', Cidade: 'Malanje' },
    });
    assert.equal(stopRes.ok, false);

    // Both finish sheet -> transitions to review
    const reviewPromise = waitForPhase(host, 'review');
    const finHost = await emitAck<{ ok: boolean }>(host, 'game:finishSheet', {
      answers: { Nome: 'Maria', Cidade: 'Malanje' },
    });
    assert.equal(finHost.ok, true);
    const finGuest = await emitAck<{ ok: boolean }>(guest, 'game:finishSheet', {
      answers: { Nome: 'Mateus', Cidade: 'Moxico' },
    });
    assert.equal(finGuest.ok, true);
    const reviewState = await reviewPromise;
    assert.equal(reviewState.phase, 'review');

    // Finalize review -> match_over (roundLimit: 1)
    const matchOverPromise = waitForPhase(host, 'match_over');
    const finishReview = await emitAck<{ ok: boolean }>(host, 'review:finish');
    assert.equal(finishReview.ok, true);
    const matchOverState = await matchOverPromise;
    assert.ok(matchOverState.awards?.mvp);
    const firstMatchId = matchOverState.matchId;

    // Guest rematch registers vote
    const guestVote = await emitAck<{ ok: boolean; started: boolean; votes: number }>(
      guest,
      'game:rematch',
    );
    assert.equal(guestVote.ok, true);
    assert.equal(guestVote.started, false);
    assert.equal(guestVote.votes, 1);

    // Host rematch starts round 1 immediately with matchNumber === 2 and reset scores
    const playing2Promise = waitForPhase(host, 'countdown');
    const hostRematch = await emitAck<{ ok: boolean; started: boolean; matchNumber?: number }>(
      host,
      'game:rematch',
    );
    assert.equal(hostRematch.ok, true);
    assert.equal(hostRematch.started, true);
    assert.equal(hostRematch.matchNumber, 2);
    const countdown2 = await playing2Promise;
    assert.equal(countdown2.matchNumber, 2);
    assert.notEqual(countdown2.matchId, firstMatchId);
    assert.ok(countdown2.players.every((p) => p.score === 0));
  } finally {
    host.disconnect();
    guest.disconnect();
    await hub.close();
  }
});

test('Social Reactions Prime broadcasts all 7 new emojis (😂, 😎, 🤯, 💯, ❤️, 🎉, 😭), normalizes bare heart, enforces reconnect-safe rate limit, and guards NaN room configs', async () => {
  const hub = await createTestHub();
  const a = await connectClient(hub.baseUrl);
  const b = await connectClient(hub.baseUrl);

  try {
    const createRes = await emitAck<{ ok: boolean; code: string; token: string; state: RoomState }>(
      a,
      'room:create',
      {
        playerName: 'Alice',
        mode: 'classic',
        durationSeconds: Number.NaN,
        roundLimit: Number.POSITIVE_INFINITY,
      },
    );
    assert.equal(createRes.ok, true);
    assert.ok(Number.isFinite(createRes.state.config.durationSeconds));
    assert.ok(Number.isFinite(createRes.state.config.roundLimit));

    const stateAfterUpdate = new Promise<RoomState>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Timeout waiting for room:state')), 4000);
      a.once('room:state', (st: RoomState) => {
        clearTimeout(t);
        resolve(st);
      });
    });
    const updateRes = await emitAck<{ ok: boolean }>(a, 'room:updateConfig', {
      durationSeconds: Number.NaN,
      roundLimit: Number.NaN,
      invalidPenalty: Number.NaN,
    });
    assert.equal(updateRes.ok, true);
    const updatedState = await stateAfterUpdate;
    assert.ok(Number.isFinite(updatedState.config.durationSeconds));
    assert.ok(Number.isFinite(updatedState.config.roundLimit));
    assert.ok(Number.isFinite(updatedState.config.invalidPenalty ?? 0));

    const joinRes = await emitAck<{ ok: boolean }>(b, 'room:join', {
      code: createRes.code,
      playerName: 'Beto',
    });
    assert.equal(joinRes.ok, true);

    const waitCheer = (sock: Socket) =>
      new Promise<{ emoji: string; effect?: string }>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('Timeout waiting for room:cheer')), 4000);
        sock.once('room:cheer', (evt) => {
          clearTimeout(t);
          resolve(evt);
        });
      });

    // Split across two players to stay strictly inside the 6-per-8s anti-spam rate limit
    const checks: Array<[Socket, Socket, string, string, string]> = [
      [a, b, '😂', '😂', 'laugh'],
      [a, b, '😎', '😎', 'cool'],
      [a, b, '🤯', '🤯', 'mindblown'],
      [a, b, '💯', '💯', 'hundred'],
      [b, a, '❤️', '❤️', 'heart'],
      [b, a, '❤', '❤️', 'heart'],
      [b, a, '🎉', '🎉', 'party'],
      [b, a, '😭', '😭', 'cry'],
    ];

    for (const [sender, receiver, sentEmoji, expectedEmoji, expectedEffect] of checks) {
      const incoming = waitCheer(receiver);
      const ack = await emitAck<{ ok: boolean }>(sender, 'room:hype', { emoji: sentEmoji });
      assert.equal(ack.ok, true, `Failed sending ${sentEmoji}`);
      const evt = await incoming;
      assert.equal(evt.emoji, expectedEmoji);
      assert.equal(evt.effect, expectedEffect);
    }

    // Reconnecting player A must NOT bypass the 6-per-8s anti-spam limit on playerId
    assert.equal((await emitAck<{ ok: boolean }>(a, 'room:hype', { emoji: '🔥' })).ok, true);
    assert.equal((await emitAck<{ ok: boolean }>(a, 'room:hype', { emoji: '👏' })).ok, true);
    assert.equal((await emitAck<{ ok: boolean }>(a, 'room:hype', { emoji: '👑' })).ok, false);

    a.disconnect();
    const a2 = await connectClient(hub.baseUrl);
    try {
      const rejoin = await emitAck<{ ok: boolean }>(a2, 'room:join', {
        code: createRes.code,
        playerName: 'Alice',
        token: createRes.token,
      });
      assert.equal(rejoin.ok, true);
      const blockedAfterReconnect = await emitAck<{ ok: boolean }>(a2, 'room:hype', { emoji: '👑' });
      assert.equal(blockedAfterReconnect.ok, false);
    } finally {
      a2.disconnect();
    }
  } finally {
    a.disconnect();
    b.disconnect();
    await hub.close();
  }
});

