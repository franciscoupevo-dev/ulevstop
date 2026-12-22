/**
 * ULEVO MUSIC ARENA — Local-only personal music library & match audio player.
 * Privacy guarantee:
 * - Audio files remain strictly inside the user's browser (IndexedDB or in-memory session fallback).
 * - Zero audio bytes are ever uploaded to Firebase, Redis, or any server, or sent over Socket.IO.
 * - Only ONE Blob object URL is retained at a time and is always revoked on switch/stop/unload.
 */

import type { MusicRepeatMode, MusicShareMode } from '../shared/gameTypes.ts';
import {
  getAudioHapticSettings,
  setCustomMusicActive,
  subscribeAudioHapticSettings,
  updateAudioHapticSettings,
} from './soundFx.ts';

export const SUPPORTED_AUDIO_EXTENSIONS = ['.mp3', '.wav', '.ogg', '.m4a'] as const;

export const SUPPORTED_AUDIO_MIMES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
] as const;

export const MAX_AUDIO_FILE_BYTES = 50 * 1024 * 1024; // 50 MB per track
export const MAX_LIBRARY_TRACKS = 40;

const DB_NAME = 'ulevo_music_arena_db';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';
const PREFS_KEY = 'ulevo_music_arena_prefs_v1';

const EXT_TO_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
};

export interface MusicTrackMeta {
  id: string;
  title: string;
  fileName: string;
  mimeType: string;
  size: number;
  duration: number;
  addedAt: number;
}

interface StoredTrackRecord extends MusicTrackMeta {
  blob: Blob;
}

export interface MusicArenaPreferences {
  selectedTrackId: string | null;
  repeatMode: MusicRepeatMode;
  shuffle: boolean;
  shareMode: MusicShareMode;
  autoPlayInMatch: boolean;
  pauseInBackground: boolean;
}

export interface MusicFormatSupport {
  mp3: boolean;
  wav: boolean;
  ogg: boolean;
  m4a: boolean;
}

export interface MusicArenaState {
  ready: boolean;
  storageMode: 'indexeddb' | 'memory_session';
  tracks: MusicTrackMeta[];
  selectedTrackId: string | null;
  isPlaying: boolean;
  isLoading: boolean;
  currentTime: number;
  duration: number;
  repeatMode: MusicRepeatMode;
  shuffle: boolean;
  shareMode: MusicShareMode;
  autoPlayInMatch: boolean;
  pauseInBackground: boolean;
  inMatch: boolean;
  notice: string | null;
  error: string | null;
  formatSupport: MusicFormatSupport;
}

export interface ImportTracksResult {
  added: MusicTrackMeta[];
  rejected: Array<{ fileName: string; reason: string }>;
}

const DEFAULT_PREFS: MusicArenaPreferences = {
  selectedTrackId: null,
  repeatMode: 'all',
  shuffle: false,
  shareMode: 'local_only',
  autoPlayInMatch: true,
  pauseInBackground: true,
};

export function sanitizeTrackTitle(fileName: string): string {
  const withoutExt = String(fileName || '').replace(/\.[a-zA-Z0-9]{1,6}$/, '');
  const cleaned = withoutExt
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || 'Faixa sem título';
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function detectAudioFormatSupport(): MusicFormatSupport {
  if (typeof document === 'undefined') {
    return { mp3: true, wav: true, ogg: true, m4a: true };
  }
  try {
    const probe = document.createElement('audio');
    if (typeof probe.canPlayType !== 'function') {
      return { mp3: false, wav: false, ogg: false, m4a: false };
    }
    return {
      mp3: probe.canPlayType('audio/mpeg') !== '',
      wav: probe.canPlayType('audio/wav') !== '',
      ogg: probe.canPlayType('audio/ogg') !== '',
      m4a: probe.canPlayType('audio/mp4') !== '' || probe.canPlayType('audio/x-m4a') !== '',
    };
  } catch {
    return { mp3: false, wav: false, ogg: false, m4a: false };
  }
}

export function validateAudioFileCandidate(
  candidate: { name: string; type?: string; size: number },
  canPlay?: (mime: string) => boolean,
): { ok: true; mimeType: string; ext: string } | { ok: false; reason: string } {
  const rawName = String(candidate.name || '').trim();
  const lowerName = rawName.toLowerCase();
  const matchedExt = SUPPORTED_AUDIO_EXTENSIONS.find((ext) => lowerName.endsWith(ext)) || '';
  const rawType = String(candidate.type || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  if (!Number.isFinite(candidate.size) || candidate.size <= 0) {
    return { ok: false, reason: 'Ficheiro vazio ou inválido.' };
  }
  if (candidate.size > MAX_AUDIO_FILE_BYTES) {
    return {
      ok: false,
      reason: `Tamanho excede o limite de ${Math.round(MAX_AUDIO_FILE_BYTES / (1024 * 1024))} MB.`,
    };
  }

  const isSupportedMime = (SUPPORTED_AUDIO_MIMES as readonly string[]).includes(rawType);
  if (!matchedExt && !isSupportedMime) {
    return {
      ok: false,
      reason: 'Formato não suportado. Usa MP3, WAV, OGG ou M4A.',
    };
  }

  const resolvedMime = isSupportedMime ? rawType : EXT_TO_MIME[matchedExt] || 'audio/mpeg';
  const resolvedExt =
    matchedExt ||
    (resolvedMime.includes('wav')
      ? '.wav'
      : resolvedMime.includes('ogg')
        ? '.ogg'
        : resolvedMime.includes('mp4') || resolvedMime.includes('m4a') || resolvedMime.includes('aac')
          ? '.m4a'
          : '.mp3');

  if (canPlay && !canPlay(resolvedMime)) {
    return {
      ok: false,
      reason: `Este navegador não suporta reprodução de ${resolvedExt.slice(1).toUpperCase()}.`,
    };
  }

  return { ok: true, mimeType: resolvedMime, ext: resolvedExt };
}

export function computeNextTrackIndex(
  length: number,
  currentIndex: number,
  repeat: MusicRepeatMode,
  shuffle: boolean,
  direction: 1 | -1,
  rng: () => number = Math.random,
): number | null {
  if (length <= 0) return null;
  const safeCurrent = currentIndex >= 0 && currentIndex < length ? currentIndex : 0;
  if (length === 1) {
    return repeat === 'off' ? null : 0;
  }
  if (shuffle) {
    const raw = Math.floor(Math.max(0, Math.min(0.999999, rng())) * (length - 1));
    return raw >= safeCurrent ? raw + 1 : raw;
  }
  const next = safeCurrent + direction;
  if (next >= 0 && next < length) return next;
  if (repeat === 'all') {
    return direction === 1 ? 0 : length - 1;
  }
  return null;
}

function loadPreferences(): MusicArenaPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFS };
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<MusicArenaPreferences>;
    return {
      selectedTrackId:
        typeof parsed.selectedTrackId === 'string' && parsed.selectedTrackId.length <= 80
          ? parsed.selectedTrackId
          : null,
      repeatMode:
        parsed.repeatMode === 'off' || parsed.repeatMode === 'one' || parsed.repeatMode === 'all'
          ? parsed.repeatMode
          : DEFAULT_PREFS.repeatMode,
      shuffle: typeof parsed.shuffle === 'boolean' ? parsed.shuffle : DEFAULT_PREFS.shuffle,
      shareMode:
        parsed.shareMode === 'private_room_sync' ? 'private_room_sync' : 'local_only',
      autoPlayInMatch:
        typeof parsed.autoPlayInMatch === 'boolean'
          ? parsed.autoPlayInMatch
          : DEFAULT_PREFS.autoPlayInMatch,
      pauseInBackground:
        typeof parsed.pauseInBackground === 'boolean'
          ? parsed.pauseInBackground
          : DEFAULT_PREFS.pauseInBackground,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function savePreferences(prefs: MusicArenaPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore quota/private-mode restrictions
  }
}

function makeTrackId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `trk_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `trk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

async function probeBlobDuration(blob: Blob): Promise<number> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return 0;
  }
  return new Promise<number>((resolve) => {
    const audio = document.createElement('audio');
    const url = URL.createObjectURL(blob);
    let settled = false;
    const finish = (dur: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? Math.round(dur * 10) / 10 : 0);
    };
    const timer = setTimeout(() => finish(0), 4000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(0);
    audio.src = url;
  });
}

class MusicArenaController {
  private prefs: MusicArenaPreferences = loadPreferences();
  private state: MusicArenaState;
  private listeners = new Set<(next: MusicArenaState) => void>();
  private dbPromise: Promise<IDBDatabase | null> | null = null;
  private memoryBlobs = new Map<string, Blob>();
  private audioEl: HTMLAudioElement | null = null;
  private activeObjectUrl: string | null = null;
  private loadedTrackId: string | null = null;
  private lifecycleAttached = false;
  private unsubAudioSettings: (() => void) | null = null;
  private wasPlayingBeforeHidden = false;
  private initStarted = false;

  constructor() {
    this.state = {
      ready: false,
      storageMode: 'indexeddb',
      tracks: [],
      selectedTrackId: this.prefs.selectedTrackId,
      isPlaying: false,
      isLoading: false,
      currentTime: 0,
      duration: 0,
      repeatMode: this.prefs.repeatMode,
      shuffle: this.prefs.shuffle,
      shareMode: this.prefs.shareMode,
      autoPlayInMatch: this.prefs.autoPlayInMatch,
      pauseInBackground: this.prefs.pauseInBackground,
      inMatch: false,
      notice: null,
      error: null,
      formatSupport: detectAudioFormatSupport(),
    };
  }

  private emit(): void {
    const snapshot: MusicArenaState = {
      ...this.state,
      tracks: this.state.tracks.slice(),
      formatSupport: { ...this.state.formatSupport },
    };
    for (const cb of this.listeners) {
      cb(snapshot);
    }
  }

  private patch(partial: Partial<MusicArenaState>): void {
    this.state = { ...this.state, ...partial };
    this.emit();
  }

  private persistPrefs(): void {
    this.prefs = {
      selectedTrackId: this.state.selectedTrackId,
      repeatMode: this.state.repeatMode,
      shuffle: this.state.shuffle,
      shareMode: this.state.shareMode,
      autoPlayInMatch: this.state.autoPlayInMatch,
      pauseInBackground: this.state.pauseInBackground,
    };
    savePreferences(this.prefs);
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (this.dbPromise) return this.dbPromise;
    if (typeof indexedDB === 'undefined') {
      this.state.storageMode = 'memory_session';
      this.dbPromise = Promise.resolve(null);
      return this.dbPromise;
    }
    this.dbPromise = new Promise<IDBDatabase | null>((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => {
          this.state.storageMode = 'memory_session';
          resolve(null);
        };
      } catch {
        this.state.storageMode = 'memory_session';
        resolve(null);
      }
    });
    return this.dbPromise;
  }

  private ensureAudioElement(): HTMLAudioElement | null {
    if (typeof document === 'undefined') return null;
    if (this.audioEl) return this.audioEl;
    const el = document.createElement('audio');
    el.preload = 'metadata';
    el.addEventListener('timeupdate', () => {
      const nextTime = Number.isFinite(el.currentTime) ? el.currentTime : 0;
      if (Math.abs(nextTime - this.state.currentTime) >= 0.25) {
        this.patch({ currentTime: nextTime });
      }
    });
    el.addEventListener('loadedmetadata', () => {
      const dur = Number.isFinite(el.duration) ? el.duration : this.state.duration;
      this.patch({ duration: dur });
    });
    el.addEventListener('play', () => {
      setCustomMusicActive(true);
      this.patch({ isPlaying: true, error: null });
    });
    el.addEventListener('pause', () => {
      setCustomMusicActive(false);
      this.patch({ isPlaying: false });
    });
    el.addEventListener('ended', () => {
      if (this.state.repeatMode === 'one') {
        el.currentTime = 0;
        void el.play().catch(() => {
          setCustomMusicActive(false);
          this.patch({ isPlaying: false });
        });
        return;
      }
      void this.advanceTrack(1, true);
    });
    el.addEventListener('error', () => {
      setCustomMusicActive(false);
      this.patch({
        isPlaying: false,
        isLoading: false,
        error: 'Não foi possível reproduzir esta faixa neste dispositivo.',
      });
    });
    this.audioEl = el;
    this.applyVolumeFromSoundFx();
    return el;
  }

  private applyVolumeFromSoundFx(): void {
    const el = this.audioEl;
    if (!el) return;
    const audio = getAudioHapticSettings();
    const silent = audio.muted || !audio.musicEnabled;
    el.muted = silent;
    el.volume = silent
      ? 0
      : Math.max(0, Math.min(1, audio.masterVolume * audio.musicVolume));
  }

  private revokeActiveUrl(): void {
    if (this.activeObjectUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
      try {
        URL.revokeObjectURL(this.activeObjectUrl);
      } catch {
        // Ignore
      }
    }
    this.activeObjectUrl = null;
    this.loadedTrackId = null;
  }

  private attachLifecycle(): void {
    if (this.lifecycleAttached || typeof window === 'undefined' || typeof document === 'undefined') {
      return;
    }
    this.lifecycleAttached = true;
    this.unsubAudioSettings = subscribeAudioHapticSettings(() => {
      this.applyVolumeFromSoundFx();
    });
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    window.addEventListener('pagehide', this.handlePageHide);
  }

  private handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    if (document.visibilityState === 'hidden') {
      if (this.state.pauseInBackground && this.state.isPlaying && this.audioEl) {
        this.wasPlayingBeforeHidden = true;
        this.audioEl.pause();
      }
    } else if (this.wasPlayingBeforeHidden && this.audioEl && this.loadedTrackId) {
      this.wasPlayingBeforeHidden = false;
      void this.audioEl.play().catch(() => {
        // Browser may require a fresh tap after backgrounding
      });
    }
  };

  private handlePageHide = (): void => {
    this.pause();
    if (this.audioEl) {
      this.audioEl.removeAttribute('src');
      this.audioEl.load();
    }
    this.revokeActiveUrl();
  };

  public async init(): Promise<void> {
    if (this.initStarted) return;
    this.initStarted = true;
    this.attachLifecycle();
    if (typeof window === 'undefined') {
      this.patch({ ready: true });
      return;
    }
    const db = await this.openDb();
    if (!db) {
      this.patch({
        ready: true,
        storageMode: 'memory_session',
        notice: 'Armazenamento local indisponível; as músicas ficam apenas nesta sessão.',
      });
      return;
    }
    try {
      const tracks = await new Promise<MusicTrackMeta[]>((resolve) => {
        const list: MusicTrackMeta[] = [];
        const tx = db.transaction(STORE_NAME, 'readonly');
        const store = tx.objectStore(STORE_NAME);
        const cursorReq = store.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) {
            resolve(list.sort((a, b) => a.addedAt - b.addedAt));
            return;
          }
          const rec = cursor.value as Partial<StoredTrackRecord>;
          if (typeof rec.id === 'string' && typeof rec.title === 'string') {
            list.push({
              id: rec.id,
              title: rec.title,
              fileName: String(rec.fileName || rec.title),
              mimeType: String(rec.mimeType || 'audio/mpeg'),
              size: Number(rec.size || 0),
              duration: Number(rec.duration || 0),
              addedAt: Number(rec.addedAt || 0),
            });
          }
          cursor.continue();
        };
        cursorReq.onerror = () => resolve([]);
      });

      const validSelected =
        this.state.selectedTrackId && tracks.some((t) => t.id === this.state.selectedTrackId)
          ? this.state.selectedTrackId
          : tracks[0]?.id ?? null;

      const selectedMeta = tracks.find((t) => t.id === validSelected);
      this.patch({
        ready: true,
        storageMode: 'indexeddb',
        tracks,
        selectedTrackId: validSelected,
        duration: selectedMeta?.duration || 0,
      });
      this.persistPrefs();
    } catch {
      this.patch({ ready: true, storageMode: 'memory_session' });
    }
  }

  public getState(): MusicArenaState {
    return {
      ...this.state,
      tracks: this.state.tracks.slice(),
      formatSupport: { ...this.state.formatSupport },
    };
  }

  public subscribe(cb: (next: MusicArenaState) => void): () => void {
    void this.init();
    this.listeners.add(cb);
    cb(this.getState());
    return () => {
      this.listeners.delete(cb);
    };
  }

  private async readTrackBlob(id: string): Promise<Blob | null> {
    if (this.memoryBlobs.has(id)) {
      return this.memoryBlobs.get(id) || null;
    }
    const db = await this.openDb();
    if (!db) return null;
    return new Promise<Blob | null>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => {
          const rec = req.result as StoredTrackRecord | undefined;
          resolve(rec?.blob instanceof Blob ? rec.blob : null);
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  public async importTracks(fileInput: FileList | File[]): Promise<ImportTracksResult> {
    const files = Array.from(fileInput || []);
    const added: MusicTrackMeta[] = [];
    const rejected: Array<{ fileName: string; reason: string }> = [];
    if (files.length === 0) return { added, rejected };
    await this.init();

    const canPlay = (mime: string): boolean => {
      if (typeof document === 'undefined') return true;
      const probe = document.createElement('audio');
      return probe.canPlayType(mime) !== '';
    };

    const db = await this.openDb();
    let currentCount = this.state.tracks.length;

    for (const file of files) {
      if (currentCount >= MAX_LIBRARY_TRACKS) {
        rejected.push({
          fileName: file.name,
          reason: `Limite de ${MAX_LIBRARY_TRACKS} faixas na biblioteca atingido.`,
        });
        continue;
      }
      const check = validateAudioFileCandidate(
        { name: file.name, type: file.type, size: file.size },
        canPlay,
      );
      if (!check.ok) {
        rejected.push({ fileName: file.name, reason: check.reason });
        continue;
      }
      const duration = await probeBlobDuration(file);
      const meta: MusicTrackMeta = {
        id: makeTrackId(),
        title: sanitizeTrackTitle(file.name),
        fileName: file.name.slice(0, 140),
        mimeType: check.mimeType,
        size: file.size,
        duration,
        addedAt: Date.now() + added.length,
      };
      const record: StoredTrackRecord = { ...meta, blob: file };

      if (db) {
        const stored = await new Promise<boolean>((resolve) => {
          try {
            const tx = db.transaction(STORE_NAME, 'readwrite');
            tx.objectStore(STORE_NAME).put(record);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => resolve(false);
          } catch {
            resolve(false);
          }
        });
        if (!stored) {
          this.memoryBlobs.set(meta.id, file);
        }
      } else {
        this.memoryBlobs.set(meta.id, file);
      }
      added.push(meta);
      currentCount += 1;
    }

    if (added.length > 0) {
      const nextTracks = [...this.state.tracks, ...added];
      const nextSelected = this.state.selectedTrackId || added[0].id;
      const selectedMeta = nextTracks.find((t) => t.id === nextSelected);
      this.patch({
        tracks: nextTracks,
        selectedTrackId: nextSelected,
        duration: this.loadedTrackId ? this.state.duration : selectedMeta?.duration || 0,
        error: rejected.length > 0 ? `${rejected.length} ficheiro(s) ignorado(s).` : null,
        notice: `${added.length} música(s) adicionada(s) à biblioteca local (guardada apenas neste dispositivo).`,
      });
      this.persistPrefs();
    } else if (rejected.length > 0) {
      this.patch({
        error: rejected[0].reason,
      });
    }

    return { added, rejected };
  }

  public async removeTrack(id: string): Promise<void> {
    await this.init();
    const wasSelected = this.state.selectedTrackId === id;
    if (this.loadedTrackId === id) {
      this.stop();
    }
    this.memoryBlobs.delete(id);
    const db = await this.openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).delete(id);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    const nextTracks = this.state.tracks.filter((t) => t.id !== id);
    const nextSelected = wasSelected ? nextTracks[0]?.id ?? null : this.state.selectedTrackId;
    const selectedMeta = nextTracks.find((t) => t.id === nextSelected);
    this.patch({
      tracks: nextTracks,
      selectedTrackId: nextSelected,
      currentTime: wasSelected ? 0 : this.state.currentTime,
      duration: wasSelected ? selectedMeta?.duration || 0 : this.state.duration,
      notice: 'Faixa removida da biblioteca local.',
    });
    this.persistPrefs();
  }

  public async clearLibrary(): Promise<void> {
    await this.init();
    this.stop();
    this.memoryBlobs.clear();
    const db = await this.openDb();
    if (db) {
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    }
    this.patch({
      tracks: [],
      selectedTrackId: null,
      currentTime: 0,
      duration: 0,
      notice: 'Biblioteca local limpa.',
    });
    this.persistPrefs();
  }

  public async selectTrack(id: string, autoplay = false): Promise<boolean> {
    await this.init();
    const meta = this.state.tracks.find((t) => t.id === id);
    if (!meta) return false;
    this.patch({
      selectedTrackId: id,
      duration: meta.duration || 0,
      currentTime: this.loadedTrackId === id ? this.state.currentTime : 0,
      error: null,
    });
    this.persistPrefs();
    if (autoplay) {
      return this.playSelected();
    }
    return true;
  }

  public async playSelected(): Promise<boolean> {
    await this.init();
    const targetId = this.state.selectedTrackId || this.state.tracks[0]?.id || null;
    if (!targetId) {
      this.patch({ notice: 'Importa pelo menos uma música local para reproduzir.' });
      return false;
    }
    const meta = this.state.tracks.find((t) => t.id === targetId);
    if (!meta) return false;

    const el = this.ensureAudioElement();
    if (!el) return false;

    if (this.loadedTrackId !== targetId || !this.activeObjectUrl) {
      this.patch({ isLoading: true, error: null, selectedTrackId: targetId });
      const blob = await this.readTrackBlob(targetId);
      if (!blob) {
        this.patch({
          isLoading: false,
          error: 'O ficheiro local desta faixa não está disponível.',
        });
        return false;
      }
      this.revokeActiveUrl();
      const url = URL.createObjectURL(blob);
      this.activeObjectUrl = url;
      this.loadedTrackId = targetId;
      el.src = url;
      el.currentTime = 0;
      this.patch({
        isLoading: false,
        duration: meta.duration || 0,
        currentTime: 0,
      });
      this.persistPrefs();
    }

    const audio = getAudioHapticSettings();
    if (!audio.musicEnabled) {
      updateAudioHapticSettings({ musicEnabled: true });
    }
    this.applyVolumeFromSoundFx();
    try {
      await el.play();
      setCustomMusicActive(true);
      this.patch({ isPlaying: true, error: null, notice: null });
      return true;
    } catch {
      setCustomMusicActive(false);
      this.patch({
        isPlaying: false,
        notice: 'O navegador bloqueou a reprodução automática. Toca em Reproduzir para iniciar.',
      });
      return false;
    }
  }

  public pause(): void {
    this.wasPlayingBeforeHidden = false;
    if (this.audioEl && !this.audioEl.paused) {
      this.audioEl.pause();
    }
    setCustomMusicActive(false);
    if (this.state.isPlaying) {
      this.patch({ isPlaying: false });
    }
  }

  public stop(): void {
    this.wasPlayingBeforeHidden = false;
    if (this.audioEl) {
      this.audioEl.pause();
      try {
        this.audioEl.currentTime = 0;
      } catch {
        // Ignore seek error when unloaded
      }
      this.audioEl.removeAttribute('src');
      this.audioEl.load();
    }
    this.revokeActiveUrl();
    setCustomMusicActive(false);
    this.patch({ isPlaying: false, currentTime: 0, isLoading: false });
  }

  public async togglePlay(): Promise<boolean> {
    if (this.state.isPlaying) {
      this.pause();
      return false;
    }
    return this.playSelected();
  }

  private async advanceTrack(direction: 1 | -1, autoplayIfPlaying: boolean): Promise<boolean> {
    const { tracks, selectedTrackId, repeatMode, shuffle, isPlaying } = this.state;
    const currentIdx = tracks.findIndex((t) => t.id === selectedTrackId);
    const nextIdx = computeNextTrackIndex(tracks.length, currentIdx, repeatMode, shuffle, direction);
    if (nextIdx === null) {
      this.pause();
      if (this.audioEl) {
        try {
          this.audioEl.currentTime = 0;
        } catch {
          // Ignore
        }
      }
      this.patch({ currentTime: 0 });
      return false;
    }
    return this.selectTrack(tracks[nextIdx].id, autoplayIfPlaying || isPlaying);
  }

  public nextTrack(): Promise<boolean> {
    return this.advanceTrack(1, this.state.isPlaying);
  }

  public prevTrack(): Promise<boolean> {
    if (this.audioEl && this.audioEl.currentTime > 3) {
      this.seek(0);
      return Promise.resolve(this.state.isPlaying);
    }
    return this.advanceTrack(-1, this.state.isPlaying);
  }

  public seek(seconds: number): void {
    const maxDur = Math.max(0, this.state.duration || this.audioEl?.duration || 0);
    const clamped = Math.max(0, Math.min(maxDur || 0, Number.isFinite(seconds) ? seconds : 0));
    if (this.audioEl && this.loadedTrackId) {
      try {
        this.audioEl.currentTime = clamped;
      } catch {
        // Ignore seek error
      }
    }
    this.patch({ currentTime: clamped });
  }

  public setRepeatMode(mode: MusicRepeatMode): void {
    this.patch({ repeatMode: mode });
    this.persistPrefs();
  }

  public cycleRepeatMode(): void {
    const order: MusicRepeatMode[] = ['off', 'all', 'one'];
    const idx = order.indexOf(this.state.repeatMode);
    this.setRepeatMode(order[(idx + 1) % order.length]);
  }

  public toggleShuffle(): void {
    this.patch({ shuffle: !this.state.shuffle });
    this.persistPrefs();
  }

  public setShareMode(mode: MusicShareMode): void {
    this.patch({
      shareMode: mode === 'private_room_sync' ? 'private_room_sync' : 'local_only',
    });
    this.persistPrefs();
  }

  public setAutoPlayInMatch(enabled: boolean): void {
    this.patch({ autoPlayInMatch: Boolean(enabled) });
    this.persistPrefs();
  }

  public setPauseInBackground(enabled: boolean): void {
    this.patch({ pauseInBackground: Boolean(enabled) });
    this.persistPrefs();
  }

  public clearNotice(): void {
    if (this.state.notice || this.state.error) {
      this.patch({ notice: null, error: null });
    }
  }

  public async enterMatch(localMusicAllowed = true): Promise<void> {
    await this.init();
    this.patch({ inMatch: true });
    if (!localMusicAllowed) {
      this.pause();
      return;
    }
    const audio = getAudioHapticSettings();
    if (
      this.state.autoPlayInMatch &&
      this.state.selectedTrackId &&
      !audio.muted &&
      audio.musicEnabled &&
      !this.state.isPlaying
    ) {
      await this.playSelected();
    }
  }

  public leaveMatch(): void {
    if (!this.state.inMatch) return;
    this.pause();
    this.patch({ inMatch: false });
  }

  public dispose(): void {
    this.stop();
    this.memoryBlobs.clear();
    if (this.unsubAudioSettings) {
      this.unsubAudioSettings();
      this.unsubAudioSettings = null;
    }
    if (this.lifecycleAttached && typeof window !== 'undefined' && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      window.removeEventListener('pagehide', this.handlePageHide);
      this.lifecycleAttached = false;
    }
    this.audioEl = null;
    this.listeners.clear();
  }
}

export const musicArena = new MusicArenaController();
