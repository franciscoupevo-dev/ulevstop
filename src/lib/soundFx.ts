import type {
  AudioCueKey,
  AudioCueToggles,
  AudioProfileId,
  SoundPackId,
} from '../shared/gameTypes.ts';

export type AudioChannel = 'effects' | 'timer' | 'notifications' | 'music' | 'voice';
export type MusicContext = 'menu' | 'match' | 'tournament';
export type HapticIntensity = 'subtle' | 'balanced' | 'strong';
export type HapticCue =
  | 'tap'
  | 'letter_draw'
  | 'countdown_tick'
  | 'stop_critical'
  | 'vote_contest'
  | 'elimination_warning'
  | 'victory'
  | 'invite'
  | 'achievement'
  | 'level_up'
  | 'heartbeat'
  | 'combo';

export const AUDIO_CUE_KEYS: AudioCueKey[] = [
  'match_start',
  'countdown',
  'typing',
  'word_validate',
  'points',
  'victory',
  'defeat',
  'tie',
  'opponent_finished',
  'time_alert',
  'last_minute',
  'stop',
  'new_round',
  'player_join_leave',
  'notifications',
  'reactions',
];

export const AUDIO_CUE_LABELS: Record<AudioCueKey, string> = {
  match_start: 'Início da partida',
  countdown: 'Contagem regressiva',
  typing: 'Escrever respostas',
  word_validate: 'Validar palavra',
  points: 'Receber pontos',
  victory: 'Vitória',
  defeat: 'Derrota',
  tie: 'Empate',
  opponent_finished: 'Adversário termina',
  time_alert: 'Alerta de tempo',
  last_minute: 'Último minuto',
  stop: 'Som de STOP',
  new_round: 'Nova ronda',
  player_join_leave: 'Entrada e saída de jogadores',
  notifications: 'Notificações da sala',
  reactions: 'Reacções emoji',
};

export const DEFAULT_CUE_TOGGLES: AudioCueToggles = {
  match_start: true,
  countdown: true,
  typing: true,
  word_validate: true,
  points: true,
  victory: true,
  defeat: true,
  tie: true,
  opponent_finished: true,
  time_alert: true,
  last_minute: true,
  stop: true,
  new_round: true,
  player_join_leave: true,
  notifications: true,
  reactions: true,
};

const COMPETITIVE_CUE_TOGGLES: AudioCueToggles = {
  match_start: true,
  countdown: true,
  typing: false,
  word_validate: false,
  points: false,
  victory: true,
  defeat: true,
  tie: true,
  opponent_finished: true,
  time_alert: true,
  last_minute: true,
  stop: true,
  new_round: true,
  player_join_leave: false,
  notifications: false,
  reactions: false,
};

export interface AudioHapticSettings {
  muted: boolean;
  masterVolume: number;
  musicEnabled: boolean;
  musicVolume: number;
  sfxEnabled: boolean;
  effectsVolume: number;
  timerVolume: number;
  notificationsVolume: number;
  voiceVolume: number;
  audioProfile: AudioProfileId;
  cueToggles: AudioCueToggles;
  hapticsEnabled: boolean;
  hapticIntensity: HapticIntensity;
  reducedMotion: boolean;
}

const STORAGE_KEY = 'ulevo_audio_haptics_v1';

const DEFAULT_SETTINGS: AudioHapticSettings = {
  muted: false,
  masterVolume: 0.8,
  musicEnabled: true,
  musicVolume: 0.45,
  sfxEnabled: true,
  effectsVolume: 0.85,
  timerVolume: 0.65,
  notificationsVolume: 0.75,
  voiceVolume: 0.95,
  audioProfile: 'immersive',
  cueToggles: { ...DEFAULT_CUE_TOGGLES },
  hapticsEnabled: true,
  hapticIntensity: 'balanced',
  reducedMotion: false,
};

const HAPTIC_PATTERNS: Record<HapticCue, number[]> = {
  tap: [14],
  letter_draw: [24, 36, 42],
  countdown_tick: [18],
  stop_critical: [75, 45, 110],
  vote_contest: [22, 30, 22],
  elimination_warning: [90, 50, 90, 50, 120],
  victory: [40, 35, 55, 35, 115],
  invite: [30, 50, 30],
  achievement: [30, 40, 60],
  level_up: [45, 30, 65, 30, 95],
  heartbeat: [38, 70, 52],
  combo: [20, 28, 36],
};

const INTENSITY_SCALE: Record<HapticIntensity, number> = {
  subtle: 0.6,
  balanced: 1.0,
  strong: 1.4,
};

function clamp01(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(1, Math.round(num * 100) / 100));
}

function sanitizeCueToggles(raw: unknown, base: AudioCueToggles): AudioCueToggles {
  const next: AudioCueToggles = { ...base };
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    for (const key of AUDIO_CUE_KEYS) {
      if (typeof rec[key] === 'boolean') {
        next[key] = rec[key] as boolean;
      }
    }
  }
  return next;
}

function sanitizeAudioProfile(raw: unknown, fallback: AudioProfileId): AudioProfileId {
  return raw === 'immersive' || raw === 'competitive' || raw === 'silent' || raw === 'custom'
    ? raw
    : fallback;
}

function loadInitialSettings(): AudioHapticSettings {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_SETTINGS, cueToggles: { ...DEFAULT_CUE_TOGGLES } };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, cueToggles: { ...DEFAULT_CUE_TOGGLES } };
    const parsed = JSON.parse(raw) as Partial<AudioHapticSettings>;
    return {
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_SETTINGS.muted,
      masterVolume: clamp01(parsed.masterVolume, DEFAULT_SETTINGS.masterVolume),
      musicEnabled:
        typeof parsed.musicEnabled === 'boolean'
          ? parsed.musicEnabled
          : DEFAULT_SETTINGS.musicEnabled,
      musicVolume: clamp01(parsed.musicVolume, DEFAULT_SETTINGS.musicVolume),
      sfxEnabled:
        typeof parsed.sfxEnabled === 'boolean' ? parsed.sfxEnabled : DEFAULT_SETTINGS.sfxEnabled,
      effectsVolume: clamp01(parsed.effectsVolume, DEFAULT_SETTINGS.effectsVolume),
      timerVolume: clamp01(parsed.timerVolume, DEFAULT_SETTINGS.timerVolume),
      notificationsVolume: clamp01(
        parsed.notificationsVolume,
        DEFAULT_SETTINGS.notificationsVolume,
      ),
      voiceVolume: clamp01(parsed.voiceVolume, DEFAULT_SETTINGS.voiceVolume),
      audioProfile: sanitizeAudioProfile(parsed.audioProfile, DEFAULT_SETTINGS.audioProfile),
      cueToggles: sanitizeCueToggles(parsed.cueToggles, DEFAULT_CUE_TOGGLES),
      hapticsEnabled:
        typeof parsed.hapticsEnabled === 'boolean'
          ? parsed.hapticsEnabled
          : DEFAULT_SETTINGS.hapticsEnabled,
      hapticIntensity:
        parsed.hapticIntensity === 'subtle' ||
        parsed.hapticIntensity === 'balanced' ||
        parsed.hapticIntensity === 'strong'
          ? parsed.hapticIntensity
          : DEFAULT_SETTINGS.hapticIntensity,
      reducedMotion:
        typeof parsed.reducedMotion === 'boolean'
          ? parsed.reducedMotion
          : DEFAULT_SETTINGS.reducedMotion,
    };
  } catch {
    return { ...DEFAULT_SETTINGS, cueToggles: { ...DEFAULT_CUE_TOGGLES } };
  }
}

let settings: AudioHapticSettings = loadInitialSettings();
let audioCtx: AudioContext | null = null;
let currentSoundPack: SoundPackId = 'classic_prime';
const listeners = new Set<(next: AudioHapticSettings) => void>();

// Centralized Ultra Audio Manager state (zero-leak / anti-duplicate)
const cueLastPlayed = new Map<string, number>();
let activeMusicContext: MusicContext | null = null;
let pendingMusicContext: MusicContext | null = null;
let musicIntervalId: ReturnType<typeof setInterval> | null = null;
let musicStepIndex = 0;
let customMusicActive = false;
let lifecycleListenersAttached = false;
let isDocumentHidden = false;
const scheduledTimers = new Set<ReturnType<typeof setTimeout>>();

export function applyReducedMotionToDocument(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.reducedMotion = enabled ? 'true' : 'false';
}

export function isReducedMotionActive(): boolean {
  if (settings.reducedMotion) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

function shouldSkipDuplicateCue(key: string, cooldownMs: number): boolean {
  const now = Date.now();
  const prev = cueLastPlayed.get(key) ?? 0;
  if (now - prev < cooldownMs) return true;
  cueLastPlayed.set(key, now);
  if (cueLastPlayed.size > 64) {
    const cutoff = now - 30000;
    for (const [k, ts] of cueLastPlayed.entries()) {
      if (ts < cutoff) cueLastPlayed.delete(k);
    }
  }
  return false;
}

function scheduleTone(delayMs: number, fn: () => void): void {
  if (typeof window === 'undefined') return;
  const handle = setTimeout(() => {
    scheduledTimers.delete(handle);
    fn();
  }, delayMs);
  scheduledTimers.add(handle);
}

function clearPendingTimers(): void {
  for (const handle of scheduledTimers) {
    clearTimeout(handle);
  }
  scheduledTimers.clear();
}

function persistAndNotify(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  }
  applyReducedMotionToDocument(settings.reducedMotion);
  syncMusicPlayback();
  const snapshot = getAudioHapticSettings();
  for (const listener of listeners) {
    listener(snapshot);
  }
}

export function getAudioHapticSettings(): AudioHapticSettings {
  return { ...settings, cueToggles: { ...settings.cueToggles } };
}

export function isCueEnabled(cue: AudioCueKey, snapshot: AudioHapticSettings = settings): boolean {
  if (snapshot.muted || !snapshot.sfxEnabled) return false;
  return snapshot.cueToggles[cue] !== false;
}

export function setCustomMusicActive(active: boolean): void {
  const next = Boolean(active);
  if (customMusicActive === next) return;
  customMusicActive = next;
  syncMusicPlayback();
}

export function isCustomMusicActive(): boolean {
  return customMusicActive;
}

export function getEffectiveVoiceVolume(
  peerPercent = 100,
  snapshot: AudioHapticSettings = settings,
): number {
  if (snapshot.muted || snapshot.masterVolume <= 0 || snapshot.voiceVolume <= 0) return 0;
  const peerFactor = clamp01(peerPercent / 100, 1);
  return Math.max(0, Math.min(1, peerFactor * snapshot.masterVolume * snapshot.voiceVolume));
}

export function updateAudioHapticSettings(
  patch: Partial<Omit<AudioHapticSettings, 'cueToggles'>> & {
    cueToggles?: Partial<AudioCueToggles>;
  },
): AudioHapticSettings {
  const touchesMix =
    patch.musicEnabled !== undefined ||
    patch.sfxEnabled !== undefined ||
    patch.cueToggles !== undefined ||
    patch.musicVolume !== undefined ||
    patch.effectsVolume !== undefined ||
    patch.timerVolume !== undefined ||
    patch.notificationsVolume !== undefined ||
    (patch.muted !== undefined && patch.muted !== settings.muted);

  const nextProfile =
    patch.audioProfile !== undefined
      ? sanitizeAudioProfile(patch.audioProfile, settings.audioProfile)
      : touchesMix && settings.audioProfile !== 'custom'
        ? 'custom'
        : settings.audioProfile;

  settings = {
    muted: typeof patch.muted === 'boolean' ? patch.muted : settings.muted,
    masterVolume:
      patch.masterVolume !== undefined
        ? clamp01(patch.masterVolume, settings.masterVolume)
        : settings.masterVolume,
    musicEnabled:
      typeof patch.musicEnabled === 'boolean' ? patch.musicEnabled : settings.musicEnabled,
    musicVolume:
      patch.musicVolume !== undefined
        ? clamp01(patch.musicVolume, settings.musicVolume)
        : settings.musicVolume,
    sfxEnabled: typeof patch.sfxEnabled === 'boolean' ? patch.sfxEnabled : settings.sfxEnabled,
    effectsVolume:
      patch.effectsVolume !== undefined
        ? clamp01(patch.effectsVolume, settings.effectsVolume)
        : settings.effectsVolume,
    timerVolume:
      patch.timerVolume !== undefined
        ? clamp01(patch.timerVolume, settings.timerVolume)
        : settings.timerVolume,
    notificationsVolume:
      patch.notificationsVolume !== undefined
        ? clamp01(patch.notificationsVolume, settings.notificationsVolume)
        : settings.notificationsVolume,
    voiceVolume:
      patch.voiceVolume !== undefined
        ? clamp01(patch.voiceVolume, settings.voiceVolume)
        : settings.voiceVolume,
    audioProfile: nextProfile,
    cueToggles: patch.cueToggles
      ? sanitizeCueToggles(patch.cueToggles, settings.cueToggles)
      : settings.cueToggles,
    hapticsEnabled:
      typeof patch.hapticsEnabled === 'boolean' ? patch.hapticsEnabled : settings.hapticsEnabled,
    hapticIntensity:
      patch.hapticIntensity === 'subtle' ||
      patch.hapticIntensity === 'balanced' ||
      patch.hapticIntensity === 'strong'
        ? patch.hapticIntensity
        : settings.hapticIntensity,
    reducedMotion:
      typeof patch.reducedMotion === 'boolean' ? patch.reducedMotion : settings.reducedMotion,
  };
  persistAndNotify();
  return getAudioHapticSettings();
}

export function applyAudioProfile(
  profile: 'immersive' | 'competitive' | 'silent',
): AudioHapticSettings {
  if (profile === 'silent') {
    return updateAudioHapticSettings({
      muted: true,
      musicEnabled: false,
      sfxEnabled: false,
      audioProfile: 'silent',
    });
  }
  if (profile === 'competitive') {
    return updateAudioHapticSettings({
      muted: false,
      musicEnabled: false,
      sfxEnabled: true,
      effectsVolume: 0.7,
      timerVolume: 0.85,
      notificationsVolume: 0.4,
      audioProfile: 'competitive',
      cueToggles: { ...COMPETITIVE_CUE_TOGGLES },
    });
  }
  return updateAudioHapticSettings({
    muted: false,
    musicEnabled: true,
    sfxEnabled: true,
    musicVolume: 0.45,
    effectsVolume: 0.85,
    timerVolume: 0.65,
    notificationsVolume: 0.75,
    audioProfile: 'immersive',
    cueToggles: { ...DEFAULT_CUE_TOGGLES },
  });
}

export function setAudioCueEnabled(cue: AudioCueKey, enabled: boolean): AudioHapticSettings {
  return updateAudioHapticSettings({
    cueToggles: { [cue]: Boolean(enabled) },
  });
}

export function resetAudioHapticSettings(): AudioHapticSettings {
  settings = { ...DEFAULT_SETTINGS, cueToggles: { ...DEFAULT_CUE_TOGGLES } };
  persistAndNotify();
  return getAudioHapticSettings();
}

export function subscribeAudioHapticSettings(
  cb: (next: AudioHapticSettings) => void,
): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function setSoundMuted(value: boolean): void {
  updateAudioHapticSettings({ muted: value });
}

export function isSoundMuted(): boolean {
  return settings.muted;
}

export function setSoundPack(pack: SoundPackId): void {
  currentSoundPack = pack;
}

export function getSoundPack(): SoundPackId {
  return currentSoundPack;
}

export function computeEffectiveGain(
  baseGain: number,
  channel: AudioChannel = 'effects',
  snapshot: AudioHapticSettings = settings,
): number {
  if (snapshot.muted || snapshot.masterVolume <= 0) return 0;
  if (channel === 'voice') {
    if (snapshot.voiceVolume <= 0) return 0;
    return Math.max(0, Math.min(1, baseGain * snapshot.masterVolume * snapshot.voiceVolume));
  }
  if (channel === 'music') {
    if (!snapshot.musicEnabled || snapshot.musicVolume <= 0) return 0;
    return Math.max(0, Math.min(0.18, baseGain * snapshot.masterVolume * snapshot.musicVolume));
  }
  if (!snapshot.sfxEnabled) return 0;
  const channelVol =
    channel === 'timer'
      ? snapshot.timerVolume
      : channel === 'notifications'
        ? snapshot.notificationsVolume
        : snapshot.effectsVolume;
  if (channelVol <= 0) return 0;
  return Math.max(0, Math.min(0.4, baseGain * snapshot.masterVolume * channelVol));
}

export function isVibrationSupported(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}

export function scaleHapticPattern(
  cue: HapticCue,
  intensity: HapticIntensity = settings.hapticIntensity,
): number[] {
  const factor = INTENSITY_SCALE[intensity] ?? 1.0;
  return HAPTIC_PATTERNS[cue].map((ms) => Math.max(8, Math.round(ms * factor)));
}

export function triggerHaptic(cue: HapticCue): boolean {
  if (!settings.hapticsEnabled) return false;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return false;
  }
  try {
    const pattern = scaleHapticPattern(cue, settings.hapticIntensity);
    return navigator.vibrate(pattern);
  } catch {
    return false;
  }
}

function getCtx(autoResume = true): AudioContext | null {
  if (settings.muted || settings.masterVolume <= 0 || typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  if (audioCtx && audioCtx.state === 'suspended' && autoResume) {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(
  freq: number,
  durationMs: number,
  type: OscillatorType = 'sine',
  baseGain = 0.08,
  channel: AudioChannel = 'effects',
) {
  if (isDocumentHidden && channel === 'music') return;
  const effectiveGain = computeEffectiveGain(baseGain, channel);
  if (effectiveGain <= 0) return;
  const ctx = getCtx(channel !== 'music');
  if (!ctx || (channel === 'music' && ctx.state === 'suspended')) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const stopAt = ctx.currentTime + Math.max(0.03, durationMs / 1000);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.0008, ctx.currentTime);
    gain.gain.linearRampToValueAtTime(effectiveGain, ctx.currentTime + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0005, stopAt);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore teardown races
      }
    };
    osc.start();
    osc.stop(stopAt + 0.01);
  } catch {
    // Ignore audio context restrictions
  }
}

// Original procedural music loops (menu, match, tournament)
const MUSIC_MOTIFS: Record<MusicContext, { intervalMs: number; notes: number[]; wave: OscillatorType }> = {
  menu: {
    intervalMs: 620,
    notes: [261.63, 329.63, 392.0, 493.88, 392.0, 329.63, 293.66, 392.0],
    wave: 'sine',
  },
  match: {
    intervalMs: 420,
    notes: [293.66, 349.23, 440.0, 349.23, 329.63, 392.0, 523.25, 392.0],
    wave: 'triangle',
  },
  tournament: {
    intervalMs: 340,
    notes: [329.63, 440.0, 523.25, 659.25, 587.33, 493.88, 440.0, 523.25],
    wave: 'triangle',
  },
};

function stopMusicIntervalOnly(): void {
  if (musicIntervalId !== null) {
    clearInterval(musicIntervalId);
    musicIntervalId = null;
  }
}

export function stopAmbientMusic(): void {
  activeMusicContext = null;
  pendingMusicContext = null;
  stopMusicIntervalOnly();
}

export function syncMusicPlayback(): void {
  const target = activeMusicContext ?? pendingMusicContext;
  if (!target) {
    stopMusicIntervalOnly();
    return;
  }
  if (
    isDocumentHidden ||
    customMusicActive ||
    settings.muted ||
    !settings.musicEnabled ||
    settings.masterVolume <= 0 ||
    settings.musicVolume <= 0
  ) {
    stopMusicIntervalOnly();
    return;
  }
  if (musicIntervalId === null) {
    startMusicLoop(target);
  }
}

function startMusicLoop(context: MusicContext): void {
  if (typeof window === 'undefined') return;
  stopMusicIntervalOnly();
  const ctx = getCtx(false);
  if (!ctx || ctx.state === 'suspended') {
    pendingMusicContext = context;
    return;
  }
  pendingMusicContext = null;
  const motif = MUSIC_MOTIFS[context];
  const wave: OscillatorType =
    currentSoundPack === 'marimba_ao'
      ? 'sine'
      : currentSoundPack === 'arcade_turbo' && context !== 'menu'
        ? 'square'
        : motif.wave;
  const baseGain = context === 'menu' ? 0.038 : context === 'match' ? 0.044 : 0.05;

  musicIntervalId = setInterval(() => {
    if (isDocumentHidden || customMusicActive || settings.muted || !settings.musicEnabled) {
      stopMusicIntervalOnly();
      return;
    }
    const freq = motif.notes[musicStepIndex % motif.notes.length];
    const isDownbeat = musicStepIndex % 4 === 0;
    const adjustedFreq = currentSoundPack === 'marimba_ao' ? freq * 0.8909 : freq;
    tone(adjustedFreq, Math.round(motif.intervalMs * 0.72), wave, baseGain, 'music');
    if (isDownbeat) {
      tone(adjustedFreq * 0.5, Math.round(motif.intervalMs * 0.85), 'sine', baseGain * 0.75, 'music');
    }
    musicStepIndex = (musicStepIndex + 1) % 64;
  }, motif.intervalMs);
}

export function startAmbientMusic(context: MusicContext): void {
  if (activeMusicContext === context && musicIntervalId !== null) return;
  activeMusicContext = context;
  pendingMusicContext = context;
  musicStepIndex = 0;
  if (
    isDocumentHidden ||
    customMusicActive ||
    settings.muted ||
    !settings.musicEnabled ||
    settings.masterVolume <= 0 ||
    settings.musicVolume <= 0
  ) {
    stopMusicIntervalOnly();
    return;
  }
  startMusicLoop(context);
}

export function getActiveMusicContext(): MusicContext | null {
  return activeMusicContext;
}

export function unlockAudioFromGesture(): void {
  const ctx = getCtx(true);
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        if (pendingMusicContext || activeMusicContext) {
          syncMusicPlayback();
        }
      })
      .catch(() => {});
  } else if (pendingMusicContext || activeMusicContext) {
    syncMusicPlayback();
  }
}

export function attachAudioLifecycleListeners(): () => void {
  applyReducedMotionToDocument(settings.reducedMotion);
  if (typeof window === 'undefined' || typeof document === 'undefined') return () => {};
  if (lifecycleListenersAttached) return () => {};
  lifecycleListenersAttached = true;

  const onGesture = () => {
    unlockAudioFromGesture();
  };
  const onVisibility = () => {
    isDocumentHidden = document.visibilityState === 'hidden';
    if (isDocumentHidden) {
      stopMusicIntervalOnly();
      if (audioCtx && audioCtx.state === 'running') {
        void audioCtx.suspend().catch(() => {});
      }
    } else {
      if (audioCtx && audioCtx.state === 'suspended' && !settings.muted) {
        void audioCtx.resume().catch(() => {});
      }
      syncMusicPlayback();
    }
  };

  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });
  document.addEventListener('visibilitychange', onVisibility);

  return () => {
    lifecycleListenersAttached = false;
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('keydown', onGesture);
    document.removeEventListener('visibilitychange', onVisibility);
    clearPendingTimers();
    stopAmbientMusic();
  };
}

export function playLetterDrawSound() {
  if (shouldSkipDuplicateCue('letter_draw', 180)) return;
  if (currentSoundPack === 'marimba_ao') {
    tone(392.0, 110, 'sine', 0.1, 'effects');
    scheduleTone(80, () => tone(493.88, 120, 'sine', 0.1, 'effects'));
    scheduleTone(160, () => tone(587.33, 180, 'sine', 0.11, 'effects'));
    return;
  }
  if (currentSoundPack === 'arcade_turbo') {
    tone(660, 75, 'square', 0.07, 'effects');
    scheduleTone(70, () => tone(880, 90, 'square', 0.07, 'effects'));
    scheduleTone(140, () => tone(1174, 140, 'square', 0.08, 'effects'));
    return;
  }
  tone(523.25, 90, 'triangle', 0.09, 'effects');
  scheduleTone(80, () => tone(659.25, 110, 'triangle', 0.09, 'effects'));
  scheduleTone(160, () => tone(783.99, 160, 'triangle', 0.1, 'effects'));
}

export function playRoomEnterSound() {
  if (shouldSkipDuplicateCue('room_enter', 260)) return;
  tone(440, 75, 'sine', 0.065, 'effects');
  scheduleTone(65, () => tone(587.33, 110, 'triangle', 0.075, 'effects'));
}

export function playStartMatchSound() {
  if (!isCueEnabled('match_start')) return;
  if (shouldSkipDuplicateCue('start_match', 350)) return;
  const wave: OscillatorType = currentSoundPack === 'arcade_turbo' ? 'square' : 'triangle';
  tone(440, 85, wave, 0.08, 'effects');
  scheduleTone(90, () => tone(554.37, 90, wave, 0.085, 'effects'));
  scheduleTone(180, () => tone(880, 175, wave, 0.1, 'effects'));
}

export function playCountdownCue(isFinal = false) {
  if (!isCueEnabled('countdown')) return;
  if (shouldSkipDuplicateCue(isFinal ? 'countdown_final' : 'countdown_step', 280)) return;
  if (isFinal) {
    tone(880, 150, 'triangle', 0.09, 'timer');
  } else {
    tone(523.25, 70, 'sine', 0.065, 'timer');
  }
}

export function playStopSound() {
  if (!isCueEnabled('stop')) return;
  if (shouldSkipDuplicateCue('stop_cue', 320)) return;
  const wave: OscillatorType = currentSoundPack === 'marimba_ao' ? 'triangle' : 'square';
  tone(880, 110, wave, 0.085, 'effects');
  scheduleTone(100, () => tone(587.33, 220, wave, 0.085, 'effects'));
}

export function playCorrectAnswerSound() {
  if (shouldSkipDuplicateCue('correct_ans', 140)) return;
  tone(659.25, 70, 'sine', 0.07, 'effects');
  scheduleTone(55, () => tone(880, 110, 'triangle', 0.08, 'effects'));
}

export function playWrongAnswerSound() {
  if (shouldSkipDuplicateCue('wrong_ans', 160)) return;
  tone(246.94, 110, 'triangle', 0.065, 'effects');
  scheduleTone(95, () => tone(196.0, 140, 'triangle', 0.065, 'effects'));
}

export function playVictorySound() {
  if (!isCueEnabled('victory')) return;
  if (shouldSkipDuplicateCue('victory', 500)) return;
  const wave: OscillatorType = currentSoundPack === 'arcade_turbo' ? 'sawtooth' : 'triangle';
  [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
    scheduleTone(idx * 110, () => tone(f, 180, wave, 0.09, 'effects'));
  });
}

export function playTieSound() {
  if (!isCueEnabled('tie')) return;
  if (shouldSkipDuplicateCue('tie', 500)) return;
  tone(440, 120, 'sine', 0.075, 'effects');
  scheduleTone(130, () => tone(523.25, 160, 'sine', 0.08, 'effects'));
  scheduleTone(270, () => tone(440, 190, 'sine', 0.07, 'effects'));
}

export function playDefeatSound() {
  if (!isCueEnabled('defeat')) return;
  if (shouldSkipDuplicateCue('defeat', 500)) return;
  [392.0, 349.23, 293.66].forEach((f, idx) => {
    scheduleTone(idx * 130, () => tone(f, 175, 'triangle', 0.075, 'effects'));
  });
}

export function playXpRewardSound() {
  if (shouldSkipDuplicateCue('xp_reward', 250)) return;
  tone(587.33, 65, 'sine', 0.07, 'effects');
  scheduleTone(60, () => tone(783.99, 75, 'sine', 0.075, 'effects'));
  scheduleTone(125, () => tone(1046.5, 130, 'triangle', 0.085, 'effects'));
}

export function playAchievementSound() {
  if (shouldSkipDuplicateCue('achievement', 400)) return;
  [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, idx) => {
    scheduleTone(idx * 75, () => tone(f, 150, 'triangle', 0.08, 'effects'));
  });
  triggerHaptic('achievement');
}

export function playPurchaseSound() {
  if (shouldSkipDuplicateCue('purchase', 220)) return;
  tone(783.99, 75, 'sine', 0.08, 'effects');
  scheduleTone(65, () => tone(1046.5, 95, 'triangle', 0.085, 'effects'));
  scheduleTone(145, () => tone(1318.5, 165, 'triangle', 0.09, 'effects'));
  triggerHaptic('achievement');
}

export function playLevelUpSound() {
  if (shouldSkipDuplicateCue('level_up', 600)) return;
  [440, 554.37, 659.25, 880, 1108.73].forEach((f, idx) => {
    scheduleTone(idx * 85, () => tone(f, 190, 'triangle', 0.095, 'effects'));
  });
  triggerHaptic('level_up');
}

export function playTournamentFanfareSound() {
  if (shouldSkipDuplicateCue('tournament', 550)) return;
  [392.0, 523.25, 659.25, 783.99].forEach((f, idx) => {
    scheduleTone(idx * 95, () => tone(f, 165, 'triangle', 0.085, 'effects'));
  });
}

export function playInviteChime() {
  if (shouldSkipDuplicateCue('invite', 220)) return;
  tone(783.99, 90, 'sine', 0.085, 'notifications');
  scheduleTone(95, () => tone(1046.5, 150, 'sine', 0.095, 'notifications'));
}

export function playNotificationCue() {
  if (!isCueEnabled('notifications')) return;
  if (shouldSkipDuplicateCue('notification_cue', 180)) return;
  tone(659.25, 75, 'sine', 0.075, 'notifications');
  scheduleTone(70, () => tone(880, 120, 'sine', 0.085, 'notifications'));
}

export function playTickSound() {
  if (!isCueEnabled('time_alert')) return;
  if (shouldSkipDuplicateCue('tick', 220)) return;
  tone(440, 45, 'sine', 0.055, 'timer');
}

export function playActionConfirmSound() {
  if (shouldSkipDuplicateCue('confirm', 90)) return;
  tone(587.33, 55, 'triangle', 0.06, 'effects');
  scheduleTone(45, () => tone(880, 75, 'triangle', 0.065, 'effects'));
}

export function playVoteSound(vote: 'approve' | 'contest') {
  if (shouldSkipDuplicateCue(`vote_${vote}`, 110)) return;
  if (vote === 'approve') {
    tone(659.25, 70, 'sine', 0.065, 'effects');
  } else {
    tone(329.63, 95, 'triangle', 0.075, 'effects');
  }
}

export function playWarningSound() {
  if (shouldSkipDuplicateCue('warning', 250)) return;
  tone(280, 110, 'sawtooth', 0.065, 'notifications');
  scheduleTone(120, () => tone(210, 150, 'sawtooth', 0.07, 'notifications'));
}

export function testMusicPreview(): boolean {
  unlockAudioFromGesture();
  if (settings.muted || !settings.musicEnabled || settings.musicVolume <= 0 || settings.masterVolume <= 0) {
    return false;
  }
  [329.63, 392.0, 493.88, 523.25].forEach((f, idx) => {
    scheduleTone(idx * 180, () => tone(f, 220, 'sine', 0.075, 'music'));
  });
  return true;
}

export function testAudioAndHapticsPreview(): boolean {
  unlockAudioFromGesture();
  playLetterDrawSound();
  return triggerHaptic('stop_critical');
}

function pitchSweep(
  startFreq: number,
  endFreq: number,
  durationMs: number,
  type: OscillatorType,
  baseGain: number,
  channel: AudioChannel = 'effects',
) {
  const effectiveGain = computeEffectiveGain(baseGain, channel);
  if (effectiveGain <= 0) return;
  const ctx = getCtx(true);
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    const dur = Math.max(0.04, durationMs / 1000);
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(24, startFreq), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + dur);
    gain.gain.setValueAtTime(0.0008, now);
    gain.gain.linearRampToValueAtTime(effectiveGain, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {
        // Ignore teardown races
      }
    };
    osc.start(now);
    osc.stop(now + dur + 0.01);
  } catch {
    // Ignore audio context restrictions
  }
}

export function playHeartbeatSound(intensity: 'warm' | 'critical' = 'warm') {
  const cooldown = intensity === 'critical' ? 380 : 650;
  if (shouldSkipDuplicateCue(`heartbeat_${intensity}`, cooldown)) return;
  const gain = intensity === 'critical' ? 0.2 : 0.12;
  pitchSweep(intensity === 'critical' ? 74 : 62, 34, 130, 'sine', gain, 'timer');
  scheduleTone(intensity === 'critical' ? 145 : 175, () => {
    pitchSweep(intensity === 'critical' ? 88 : 72, 38, 160, 'sine', gain * 0.85, 'timer');
  });
}

export function playRouletteTickSound(step = 0) {
  if (shouldSkipDuplicateCue('roulette_tick', 38)) return;
  const freq = 420 + Math.min(12, step) * 28;
  tone(freq, 34, 'triangle', 0.045, 'effects');
}

export function playComboStreakSound(streak: number) {
  if (shouldSkipDuplicateCue('combo_streak', 220)) return;
  const notes = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
  const baseIdx = Math.min(notes.length - 2, Math.max(0, streak - 2));
  tone(notes[baseIdx], 75, 'triangle', 0.075, 'effects');
  scheduleTone(55, () => tone(notes[baseIdx + 1], 130, 'triangle', 0.09, 'effects'));
  if (streak >= 5) {
    scheduleTone(120, () => tone(notes[notes.length - 1], 180, 'sine', 0.095, 'effects'));
  }
}

export function playStopUnlockedSound() {
  if (shouldSkipDuplicateCue('stop_unlocked', 900)) return;
  tone(659.25, 65, 'triangle', 0.07, 'effects');
  scheduleTone(60, () => tone(987.77, 140, 'triangle', 0.085, 'effects'));
}

export function playDramaticStopSlamSound() {
  if (!isCueEnabled('stop')) return;
  if (shouldSkipDuplicateCue('stop_slam', 360)) return;
  pitchSweep(155, 36, 320, 'sine', 0.24, 'effects');
  const wave: OscillatorType = currentSoundPack === 'marimba_ao' ? 'triangle' : 'sawtooth';
  tone(587.33, 120, wave, 0.07, 'effects');
  scheduleTone(70, () => tone(440, 260, wave, 0.08, 'effects'));
}

export function playHypeReactionSound(effect?: string) {
  if (!isCueEnabled('reactions')) return;
  if (shouldSkipDuplicateCue(`hype_${effect || 'default'}`, 180)) return;
  switch (effect) {
    case 'thunder':
      pitchSweep(960, 110, 240, 'sawtooth', 0.075, 'notifications');
      break;
    case 'drums':
      [0, 55, 110, 165, 225].forEach((delay, idx) => {
        scheduleTone(delay, () => tone(150 + idx * 14, 55, 'triangle', 0.075, 'effects'));
      });
      break;
    case 'crown':
      tone(659.25, 70, 'sine', 0.065, 'notifications');
      scheduleTone(60, () => tone(987.77, 90, 'sine', 0.07, 'notifications'));
      scheduleTone(125, () => tone(1318.5, 150, 'triangle', 0.08, 'notifications'));
      break;
    case 'panic':
      pitchSweep(520, 780, 140, 'triangle', 0.065, 'notifications');
      break;
    case 'idea':
      tone(880, 60, 'sine', 0.06, 'notifications');
      scheduleTone(60, () => tone(1318.5, 130, 'triangle', 0.07, 'notifications'));
      break;
    case 'clap':
      tone(740, 40, 'triangle', 0.05, 'notifications');
      scheduleTone(65, () => tone(820, 40, 'triangle', 0.05, 'notifications'));
      break;
    case 'laugh':
      [0, 55, 110].forEach((delay, idx) => {
        scheduleTone(delay, () => tone(560 + idx * 90, 42, 'triangle', 0.05, 'notifications'));
      });
      break;
    case 'cool':
      tone(440, 75, 'sine', 0.055, 'notifications');
      scheduleTone(70, () => tone(554.37, 110, 'triangle', 0.06, 'notifications'));
      break;
    case 'mindblown':
      pitchSweep(260, 1180, 190, 'sawtooth', 0.055, 'notifications');
      break;
    case 'hundred':
      tone(783.99, 65, 'triangle', 0.06, 'notifications');
      scheduleTone(60, () => tone(1046.5, 120, 'sine', 0.075, 'notifications'));
      break;
    case 'heart':
      tone(523.25, 80, 'sine', 0.055, 'notifications');
      scheduleTone(80, () => tone(659.25, 120, 'sine', 0.06, 'notifications'));
      break;
    case 'party':
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        scheduleTone(idx * 45, () => tone(freq, 70, 'triangle', 0.06, 'notifications'));
      });
      break;
    case 'cry':
      pitchSweep(620, 310, 180, 'sine', 0.055, 'notifications');
      break;
    default:
      pitchSweep(340, 680, 130, 'sine', 0.065, 'notifications');
      break;
  }
}

export function playCameraShutterSound() {
  if (shouldSkipDuplicateCue('cam_shutter', 200)) return;
  tone(1400, 32, 'triangle', 0.06, 'effects');
  scheduleTone(42, () => tone(860, 48, 'sine', 0.05, 'effects'));
}

export function playMicToggleSound(enabled: boolean) {
  if (shouldSkipDuplicateCue('mic_toggle', 120)) return;
  if (enabled) {
    tone(520, 55, 'sine', 0.055, 'notifications');
    scheduleTone(50, () => tone(760, 80, 'sine', 0.06, 'notifications'));
  } else {
    tone(620, 55, 'sine', 0.05, 'notifications');
    scheduleTone(50, () => tone(420, 80, 'sine', 0.05, 'notifications'));
  }
}

// ULEVO MATCH AUDIO ENGINE (6.1+) granular cues
export function playTypingTickSound() {
  if (!isCueEnabled('typing')) return;
  if (shouldSkipDuplicateCue('typing_tick', 75)) return;
  tone(640, 18, 'triangle', 0.018, 'effects');
}

export function playWordValidateSound(valid: boolean) {
  if (!isCueEnabled('word_validate')) return;
  if (shouldSkipDuplicateCue(`word_val_${valid ? 'ok' : 'no'}`, 130)) return;
  if (valid) {
    tone(659.25, 65, 'sine', 0.065, 'effects');
    scheduleTone(55, () => tone(987.77, 105, 'triangle', 0.075, 'effects'));
  } else {
    tone(277.18, 95, 'triangle', 0.06, 'effects');
    scheduleTone(80, () => tone(220, 115, 'triangle', 0.055, 'effects'));
  }
}

export function playPointsAwardedSound(points = 10) {
  if (!isCueEnabled('points')) return;
  if (shouldSkipDuplicateCue('points_awarded', 220)) return;
  const high = points >= 40 ? 1174.66 : points >= 20 ? 1046.5 : 880;
  tone(587.33, 60, 'sine', 0.065, 'effects');
  scheduleTone(55, () => tone(783.99, 75, 'sine', 0.07, 'effects'));
  scheduleTone(120, () => tone(high, 120, 'triangle', 0.08, 'effects'));
}

export function playOpponentFinishedSound() {
  if (!isCueEnabled('opponent_finished')) return;
  if (shouldSkipDuplicateCue('opponent_finished', 550)) return;
  tone(523.25, 70, 'triangle', 0.07, 'notifications');
  scheduleTone(70, () => tone(659.25, 85, 'triangle', 0.075, 'notifications'));
  scheduleTone(150, () => tone(587.33, 120, 'triangle', 0.07, 'notifications'));
}

export function playTimeAlertSound() {
  if (!isCueEnabled('time_alert')) return;
  if (shouldSkipDuplicateCue('time_alert', 900)) return;
  tone(660, 75, 'triangle', 0.075, 'timer');
  scheduleTone(120, () => tone(880, 95, 'triangle', 0.085, 'timer'));
}

export function playLastMinuteSound() {
  if (!isCueEnabled('last_minute')) return;
  if (shouldSkipDuplicateCue('last_minute', 2500)) return;
  tone(440, 110, 'sine', 0.07, 'timer');
  scheduleTone(130, () => tone(587.33, 140, 'triangle', 0.08, 'timer'));
}

export function playNewRoundSound() {
  if (!isCueEnabled('new_round')) return;
  if (shouldSkipDuplicateCue('new_round', 450)) return;
  tone(392, 80, 'triangle', 0.075, 'effects');
  scheduleTone(85, () => tone(523.25, 95, 'triangle', 0.08, 'effects'));
  scheduleTone(175, () => tone(659.25, 140, 'triangle', 0.085, 'effects'));
}

export function playPlayerJoinedSound() {
  if (!isCueEnabled('player_join_leave')) return;
  if (shouldSkipDuplicateCue('player_join', 450)) return;
  tone(523.25, 55, 'sine', 0.05, 'notifications');
  scheduleTone(60, () => tone(783.99, 90, 'sine', 0.06, 'notifications'));
}

export function playPlayerLeftSound() {
  if (!isCueEnabled('player_join_leave')) return;
  if (shouldSkipDuplicateCue('player_left', 450)) return;
  tone(587.33, 55, 'sine', 0.05, 'notifications');
  scheduleTone(65, () => tone(392, 95, 'sine', 0.055, 'notifications'));
}

export function disposeAudioEngine(): void {
  clearPendingTimers();
  stopAmbientMusic();
  cueLastPlayed.clear();
  customMusicActive = false;
  if (audioCtx) {
    const ref = audioCtx;
    audioCtx = null;
    if (ref.state !== 'closed' && typeof ref.close === 'function') {
      void ref.close().catch(() => {});
    }
  }
}
