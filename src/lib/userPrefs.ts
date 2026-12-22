import type { ArenaThemeId, EntranceFxLevel, PlayProfileId } from '../shared/gameTypes.ts';
import { applyAudioProfile, updateAudioHapticSettings } from './soundFx.ts';

export interface ExperiencePreferences {
  animatedBg: boolean;
  entranceFx: EntranceFxLevel;
  playProfile: PlayProfileId;
  lowPowerMode: boolean;
  arenaThemeId: ArenaThemeId;
  favoriteEmotes: string[];
}

export const DEFAULT_FAVORITE_EMOTES = ['🔥', '👏', '⚡', '👑', '🇦🇴', '🎯'];

export const ARENA_THEMES: Array<{
  id: ArenaThemeId;
  label: string;
  description: string;
}> = [
  {
    id: 'default',
    label: 'Padrão do tema',
    description: 'Segue o teu tema Ultra principal.',
  },
  {
    id: 'emerald_pitch',
    label: 'Estádio Esmeralda',
    description: 'Realce verde competitivo para a mesa de jogo.',
  },
  {
    id: 'luanda_dusk',
    label: 'Entardecer de Luanda',
    description: 'Tom âmbar e púrpura suave inspirado na marginal.',
  },
  {
    id: 'obsidian_studio',
    label: 'Estúdio Obsidiana',
    description: 'Superfície sóbria de alto foco para torneios.',
  },
];

const STORAGE_KEY = 'ulevo_experience_prefs_v1';

const DEFAULT_PREFS: ExperiencePreferences = {
  animatedBg: false,
  entranceFx: 'subtle',
  playProfile: 'casual',
  lowPowerMode: false,
  arenaThemeId: 'default',
  favoriteEmotes: [...DEFAULT_FAVORITE_EMOTES],
};

function sanitizeArenaTheme(raw: unknown): ArenaThemeId {
  return raw === 'emerald_pitch' || raw === 'luanda_dusk' || raw === 'obsidian_studio'
    ? raw
    : 'default';
}

function sanitizeEntranceFx(raw: unknown): EntranceFxLevel {
  return raw === 'none' || raw === 'subtle' || raw === 'dynamic' ? raw : 'subtle';
}

function sanitizePlayProfile(raw: unknown): PlayProfileId {
  return raw === 'competitive' || raw === 'casual' || raw === 'custom' ? raw : 'casual';
}

function sanitizeEmotes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [...DEFAULT_FAVORITE_EMOTES];
  const valid = raw
    .map((item) => String(item || '').trim())
    .filter((item) => item.length > 0 && item.length <= 8);
  const unique = Array.from(new Set(valid)).slice(0, 6);
  return unique.length > 0 ? unique : [...DEFAULT_FAVORITE_EMOTES];
}

function loadPrefs(): ExperiencePreferences {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_PREFS, favoriteEmotes: [...DEFAULT_FAVORITE_EMOTES] };
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS, favoriteEmotes: [...DEFAULT_FAVORITE_EMOTES] };
    const parsed = JSON.parse(raw) as Partial<ExperiencePreferences>;
    return {
      animatedBg: typeof parsed.animatedBg === 'boolean' ? parsed.animatedBg : DEFAULT_PREFS.animatedBg,
      entranceFx: sanitizeEntranceFx(parsed.entranceFx),
      playProfile: sanitizePlayProfile(parsed.playProfile),
      lowPowerMode:
        typeof parsed.lowPowerMode === 'boolean' ? parsed.lowPowerMode : DEFAULT_PREFS.lowPowerMode,
      arenaThemeId: sanitizeArenaTheme(parsed.arenaThemeId),
      favoriteEmotes: sanitizeEmotes(parsed.favoriteEmotes),
    };
  } catch {
    return { ...DEFAULT_PREFS, favoriteEmotes: [...DEFAULT_FAVORITE_EMOTES] };
  }
}

let currentPrefs: ExperiencePreferences = loadPrefs();
const listeners = new Set<(next: ExperiencePreferences) => void>();

export function applyExperiencePrefsToDocument(prefs: ExperiencePreferences = currentPrefs): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.lowPower = prefs.lowPowerMode ? 'true' : 'false';
  root.dataset.animatedBg = prefs.animatedBg && !prefs.lowPowerMode ? 'true' : 'false';
  root.dataset.entranceFx = prefs.lowPowerMode ? 'none' : prefs.entranceFx;
  root.dataset.arenaTheme = prefs.arenaThemeId;
}

export function isLowPowerModeActive(): boolean {
  return currentPrefs.lowPowerMode;
}

export function getExperiencePrefs(): ExperiencePreferences {
  return { ...currentPrefs, favoriteEmotes: [...currentPrefs.favoriteEmotes] };
}

function persistAndNotify(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(currentPrefs));
    } catch {
      // Ignore quota restrictions
    }
  }
  applyExperiencePrefsToDocument(currentPrefs);
  const snapshot = getExperiencePrefs();
  for (const cb of listeners) {
    cb(snapshot);
  }
}

export function updateExperiencePrefs(
  patch: Partial<ExperiencePreferences>,
): ExperiencePreferences {
  currentPrefs = {
    animatedBg: typeof patch.animatedBg === 'boolean' ? patch.animatedBg : currentPrefs.animatedBg,
    entranceFx: patch.entranceFx !== undefined ? sanitizeEntranceFx(patch.entranceFx) : currentPrefs.entranceFx,
    playProfile:
      patch.playProfile !== undefined ? sanitizePlayProfile(patch.playProfile) : currentPrefs.playProfile,
    lowPowerMode:
      typeof patch.lowPowerMode === 'boolean' ? patch.lowPowerMode : currentPrefs.lowPowerMode,
    arenaThemeId:
      patch.arenaThemeId !== undefined ? sanitizeArenaTheme(patch.arenaThemeId) : currentPrefs.arenaThemeId,
    favoriteEmotes:
      patch.favoriteEmotes !== undefined ? sanitizeEmotes(patch.favoriteEmotes) : currentPrefs.favoriteEmotes,
  };
  persistAndNotify();
  return getExperiencePrefs();
}

export function applyPlayProfile(profile: 'competitive' | 'casual'): ExperiencePreferences {
  if (profile === 'competitive') {
    applyAudioProfile('competitive');
    updateAudioHapticSettings({ reducedMotion: false });
    return updateExperiencePrefs({
      playProfile: 'competitive',
      animatedBg: false,
      entranceFx: 'none',
      arenaThemeId: 'obsidian_studio',
    });
  }
  applyAudioProfile('immersive');
  return updateExperiencePrefs({
    playProfile: 'casual',
    animatedBg: true,
    entranceFx: 'subtle',
    arenaThemeId: 'default',
  });
}

export function toggleFavoriteEmote(emoji: string): ExperiencePreferences {
  const clean = String(emoji || '').trim().slice(0, 8);
  if (!clean) return getExperiencePrefs();
  const exists = currentPrefs.favoriteEmotes.includes(clean);
  if (exists && currentPrefs.favoriteEmotes.length <= 2) {
    return getExperiencePrefs();
  }
  const next = exists
    ? currentPrefs.favoriteEmotes.filter((e) => e !== clean)
    : [...currentPrefs.favoriteEmotes, clean].slice(-6);
  return updateExperiencePrefs({ favoriteEmotes: next });
}

export function resetExperiencePrefs(): ExperiencePreferences {
  currentPrefs = { ...DEFAULT_PREFS, favoriteEmotes: [...DEFAULT_FAVORITE_EMOTES] };
  persistAndNotify();
  return getExperiencePrefs();
}

export function subscribeExperiencePrefs(
  cb: (next: ExperiencePreferences) => void,
): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
