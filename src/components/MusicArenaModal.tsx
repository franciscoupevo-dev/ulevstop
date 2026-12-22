import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  Lock,
  Music2,
  Pause,
  Play,
  Radio,
  Repeat,
  Repeat1,
  ShieldCheck,
  Shuffle,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  MAX_LIBRARY_TRACKS,
  formatDuration,
  musicArena,
  type MusicArenaState,
} from '../lib/musicArena.ts';
import {
  getAudioHapticSettings,
  subscribeAudioHapticSettings,
  updateAudioHapticSettings,
  type AudioHapticSettings,
} from '../lib/soundFx.ts';
import type { RoomMusicSyncState } from '../shared/gameTypes.ts';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function useMusicArenaState(): MusicArenaState {
  const [state, setState] = useState<MusicArenaState>(() => musicArena.getState());
  useEffect(() => musicArena.subscribe(setState), []);
  return state;
}

interface MusicArenaModalProps {
  open: boolean;
  onClose: () => void;
}

export const MusicArenaModal: React.FC<MusicArenaModalProps> = ({ open, onClose }) => {
  const state = useMusicArenaState();
  const [audioSettings, setAudioSettings] = useState<AudioHapticSettings>(() =>
    getAudioHapticSettings(),
  );
  const [isDragging, setIsDragging] = useState(false);
  const [importErrors, setImportErrors] = useState<Array<{ fileName: string; reason: string }>>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => subscribeAudioHapticSettings(setAudioSettings), []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const selectedTrack = state.tracks.find((t) => t.id === state.selectedTrackId) || null;
  const maxDuration = Math.max(0, state.duration || selectedTrack?.duration || 0);
  const musicMuted = audioSettings.muted || !audioSettings.musicEnabled;

  const handleFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const result = await musicArena.importTracks(files);
    setImportErrors(result.rejected);
  };

  const supportedFormats = [
    { key: 'MP3', ok: state.formatSupport.mp3 },
    { key: 'WAV', ok: state.formatSupport.wav },
    { key: 'OGG', ok: state.formatSupport.ogg },
    { key: 'M4A', ok: state.formatSupport.m4a },
  ];

  const repeatLabel =
    state.repeatMode === 'one'
      ? 'Repetir faixa'
      : state.repeatMode === 'all'
        ? 'Repetir lista'
        : 'Não repetir';

  const modal = (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/65 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ULEVO Music Arena"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#131320] text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-white/10 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-white/95 dark:bg-[#131320]/95 backdrop-blur border-b border-zinc-200 dark:border-white/10">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <Music2 className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold leading-tight truncate">
                ULEVO Music Arena
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate">
                Biblioteca pessoal local · nunca enviada para servidores
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Music Arena"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          {/* Now Playing Deck */}
          <section className="rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-50 dark:bg-white/[0.03] p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  {state.isPlaying
                    ? 'A reproduzir agora'
                    : state.isLoading
                      ? 'A carregar faixa...'
                      : selectedTrack
                        ? 'Faixa seleccionada (pré-visualização e partida)'
                        : 'Sem música seleccionada'}
                </p>
                <p className="font-display text-base font-bold truncate mt-0.5">
                  {selectedTrack ? selectedTrack.title : 'Importa uma música do teu dispositivo'}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-zinc-600 dark:text-zinc-300 shrink-0">
                {formatDuration(state.currentTime)} / {formatDuration(maxDuration)}
              </span>
            </div>

            {/* Seek bar */}
            <input
              type="range"
              min={0}
              max={maxDuration > 0 ? maxDuration : 1}
              step={0.25}
              value={Math.min(state.currentTime, maxDuration > 0 ? maxDuration : 0)}
              disabled={!selectedTrack || maxDuration <= 0}
              onChange={(e) => musicArena.seek(Number(e.target.value))}
              aria-label="Posição da música"
              className="w-full h-1.5 rounded-lg cursor-pointer accent-amber-500 disabled:opacity-40"
            />

            {/* Transport controls */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => musicArena.toggleShuffle()}
                  aria-label="Reprodução aleatória"
                  aria-pressed={state.shuffle}
                  title="Aleatório"
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                    state.shuffle
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10'
                  }`}
                >
                  <Shuffle className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void musicArena.prevTrack()}
                  disabled={state.tracks.length === 0}
                  aria-label="Música anterior"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-40"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void musicArena.togglePlay()}
                  disabled={state.tracks.length === 0 || state.isLoading}
                  aria-label={state.isPlaying ? 'Pausar música' : 'Reproduzir música'}
                  className="inline-flex h-10 px-4 items-center justify-center gap-1.5 rounded-xl ulevo-themed-accent-btn font-semibold text-sm shadow-sm hover:opacity-95 disabled:opacity-40"
                >
                  {state.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  <span>{state.isPlaying ? 'Pausar' : 'Tocar'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void musicArena.nextTrack()}
                  disabled={state.tracks.length === 0}
                  aria-label="Próxima música"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10 disabled:opacity-40"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => musicArena.cycleRepeatMode()}
                  aria-label={repeatLabel}
                  title={repeatLabel}
                  className={`inline-flex h-9 w-9 items-center justify-center rounded-lg border transition-colors ${
                    state.repeatMode !== 'off'
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-600 dark:text-amber-400'
                      : 'border-zinc-200 dark:border-white/10 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/10'
                  }`}
                >
                  {state.repeatMode === 'one' ? (
                    <Repeat1 className="w-4 h-4" />
                  ) : (
                    <Repeat className="w-4 h-4" />
                  )}
                </button>
              </div>

              {/* Independent music volume (does not mute SFX) */}
              <div className="flex items-center gap-2 min-w-[155px] flex-1 sm:flex-initial justify-end">
                <button
                  type="button"
                  onClick={() =>
                    updateAudioHapticSettings({
                      musicEnabled: !audioSettings.musicEnabled,
                      muted: audioSettings.muted && !audioSettings.musicEnabled ? false : audioSettings.muted,
                    })
                  }
                  aria-label={musicMuted ? 'Activar música' : 'Silenciar apenas música'}
                  title="Desligar música sem desligar efeitos sonoros"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10"
                >
                  {musicMuted ? <VolumeX className="w-4 h-4 text-rose-500" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(audioSettings.musicVolume * 100)}
                  onChange={(e) =>
                    updateAudioHapticSettings({
                      musicVolume: Number(e.target.value) / 100,
                      musicEnabled: Number(e.target.value) > 0,
                    })
                  }
                  aria-label="Volume da música"
                  className="w-24 sm:w-28 h-1.5 cursor-pointer accent-amber-500"
                />
                <span className="text-xs font-mono tabular-nums w-8 text-right text-zinc-600 dark:text-zinc-400">
                  {Math.round(audioSettings.musicVolume * 100)}%
                </span>
              </div>
            </div>

            {(state.notice || state.error) && (
              <div
                className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs border ${
                  state.error
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                    : 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                }`}
              >
                <span>{state.error || state.notice}</span>
                <button
                  type="button"
                  onClick={() => musicArena.clearNotice()}
                  aria-label="Fechar aviso"
                  className="shrink-0 opacity-70 hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </section>

          {/* Import dropzone */}
          <section
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const dropped = e.dataTransfer.files ? Array.from(e.dataTransfer.files) : [];
              void handleFiles(dropped);
            }}
            className={`rounded-xl border-2 border-dashed p-4 text-center transition-colors ${
              isDragging
                ? 'border-amber-500 bg-amber-500/10'
                : 'border-zinc-300 dark:border-white/15 bg-zinc-50/70 dark:bg-white/[0.02]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/x-m4a,.mp3,.wav,.ogg,.m4a"
              className="hidden"
              onChange={(e) => {
                const picked = e.target.files ? Array.from(e.target.files) : [];
                e.currentTarget.value = '';
                void handleFiles(picked);
              }}
            />
            <div className="flex flex-col items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-300 dark:border-white/15 bg-white dark:bg-white/5 px-4 py-2 text-sm font-semibold hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Importar músicas do dispositivo</span>
              </button>
              <span className="text-xs text-zinc-600 dark:text-zinc-400">
                ou arrasta ficheiros para aqui (máx. {MAX_LIBRARY_TRACKS} faixas, 50 MB/cada)
              </span>
            </div>
            <p className="mt-2.5 text-[11px] text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
              <span>Suporte detectado neste navegador:</span>
              {supportedFormats.map((f) => (
                <span key={f.key} className="inline-flex items-center gap-1 font-medium">
                  {f.ok ? (
                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <X className="w-3 h-3 text-rose-500" />
                  )}
                  <span className={f.ok ? 'text-zinc-700 dark:text-zinc-200' : 'line-through opacity-60'}>
                    {f.key}
                  </span>
                </span>
              ))}
            </p>
            {importErrors.length > 0 && (
              <ul className="mt-2 text-left text-xs text-rose-600 dark:text-rose-400 space-y-0.5 max-w-md mx-auto">
                {importErrors.slice(0, 4).map((err, i) => (
                  <li key={`${err.fileName}-${i}`}>
                    {err.fileName}: {err.reason}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Personal Library */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400">
                Biblioteca pessoal ({state.tracks.length}/{MAX_LIBRARY_TRACKS})
              </h3>
              {state.tracks.length > 1 && (
                <button
                  type="button"
                  onClick={() => void musicArena.clearLibrary()}
                  className="text-xs text-rose-600 dark:text-rose-400 hover:underline font-medium"
                >
                  Limpar biblioteca
                </button>
              )}
            </div>

            {state.tracks.length === 0 ? (
              <div className="rounded-xl border border-zinc-200 dark:border-white/10 p-5 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Ainda não importaste nenhuma música. Os ficheiros ficam guardados apenas no armazenamento local deste navegador.
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto rounded-xl border border-zinc-200 dark:border-white/10 divide-y divide-zinc-200 dark:divide-white/10">
                {state.tracks.map((track, index) => {
                  const isSelected = track.id === state.selectedTrackId;
                  const isTrackPlaying = isSelected && state.isPlaying;
                  return (
                    <div
                      key={track.id}
                      className={`flex items-center gap-2.5 px-3 py-2 text-sm transition-colors ${
                        isSelected ? 'bg-amber-500/10' : 'hover:bg-zinc-50 dark:hover:bg-white/[0.03]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (isSelected) {
                            void musicArena.togglePlay();
                          } else {
                            void musicArena.selectTrack(track.id, true);
                          }
                        }}
                        aria-label={isTrackPlaying ? `Pausar ${track.title}` : `Reproduzir ${track.title}`}
                        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors ${
                          isSelected
                            ? 'border-amber-500/50 bg-amber-500 text-zinc-950'
                            : 'border-zinc-200 dark:border-white/10 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/10'
                        }`}
                      >
                        {isTrackPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void musicArena.selectTrack(track.id, false)}
                        className="flex-1 min-w-0 text-left"
                      >
                        <p className="font-medium truncate text-zinc-900 dark:text-zinc-100">
                          {index + 1}. {track.title}
                        </p>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                          {formatDuration(track.duration)} · {formatBytes(track.size)}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => void musicArena.removeTrack(track.id)}
                        aria-label={`Remover ${track.title}`}
                        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Playback & Privacy Preferences */}
          <section className="rounded-xl border border-zinc-200 dark:border-white/10 p-3.5 space-y-3 bg-zinc-50/50 dark:bg-white/[0.02]">
            <div className="flex flex-wrap gap-3 text-xs">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={state.autoPlayInMatch}
                  onChange={(e) => musicArena.setAutoPlayInMatch(e.target.checked)}
                  className="accent-amber-500 rounded"
                />
                <span>Iniciar faixa seleccionada automaticamente na partida</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={state.pauseInBackground}
                  onChange={(e) => musicArena.setPauseInBackground(e.target.checked)}
                  className="accent-amber-500 rounded"
                />
                <span>Pausar em segundo plano</span>
              </label>
            </div>

            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-400 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Privacidade e modo de reprodução
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => musicArena.setShareMode('local_only')}
                  className={`text-left rounded-lg border p-2.5 transition-colors ${
                    state.shareMode === 'local_only'
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-100/70 dark:hover:bg-white/5'
                  }`}
                >
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5" />
                    Apenas para mim (padrão)
                  </p>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                    Áudio 100% privado. Nada é partilhado com a sala.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => musicArena.setShareMode('private_room_sync')}
                  className={`text-left rounded-lg border p-2.5 transition-colors ${
                    state.shareMode === 'private_room_sync'
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-zinc-200 dark:border-white/10 hover:bg-zinc-100/70 dark:hover:bg-white/5'
                  }`}
                >
                  <p className="text-xs font-semibold flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5" />
                    Estado na sala privada (opcional)
                  </p>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                    Partilha apenas título e pausa/reprodução em salas privadas autorizadas. Nunca envia o ficheiro.
                  </p>
                </button>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Armazenamento actual:{' '}
                {state.storageMode === 'indexeddb'
                  ? 'IndexedDB local do navegador'
                  : 'Memória temporária desta sessão'}
                . Os efeitos sonoros continuam independentes e a música nunca altera a pontuação competitiva.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );

  return createPortal(modal, document.body);
};

interface MiniMusicPlayerBarProps {
  onOpenLibrary: () => void;
  remoteSync?: RoomMusicSyncState | null;
  isHost?: boolean;
  className?: string;
}

export const MiniMusicPlayerBar: React.FC<MiniMusicPlayerBarProps> = ({
  onOpenLibrary,
  remoteSync,
  isHost = false,
  className = '',
}) => {
  const state = useMusicArenaState();
  const [audioSettings, setAudioSettings] = useState<AudioHapticSettings>(() =>
    getAudioHapticSettings(),
  );
  const [hideRemote, setHideRemote] = useState(false);

  useEffect(() => subscribeAudioHapticSettings(setAudioSettings), []);

  const selectedTrack = state.tracks.find((t) => t.id === state.selectedTrackId) || null;
  const musicMuted = audioSettings.muted || !audioSettings.musicEnabled;
  const showRemoteBanner =
    !isHost && !hideRemote && remoteSync && remoteSync.authorized && remoteSync.trackTitle;

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 dark:border-white/10 bg-white/85 dark:bg-white/[0.04] px-3 py-2 text-xs">
        <button
          type="button"
          onClick={onOpenLibrary}
          className="flex items-center gap-2 min-w-0 text-left hover:opacity-85 transition-opacity"
        >
          <Music2 className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span className="font-semibold truncate max-w-[160px] sm:max-w-[240px]">
            {selectedTrack ? selectedTrack.title : 'Music Arena · escolher faixa'}
          </span>
          {selectedTrack && (
            <span className="font-mono tabular-nums text-[11px] text-zinc-500 dark:text-zinc-400 shrink-0">
              {formatDuration(state.currentTime)}/{formatDuration(state.duration || selectedTrack.duration)}
            </span>
          )}
        </button>

        <div className="flex items-center gap-1">
          {selectedTrack && (
            <>
              <button
                type="button"
                onClick={() => void musicArena.prevTrack()}
                aria-label="Faixa anterior"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/10"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => void musicArena.togglePlay()}
                aria-label={state.isPlaying ? 'Pausar música' : 'Tocar música'}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md ulevo-themed-accent-btn"
              >
                {state.isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => void musicArena.nextTrack()}
                aria-label="Próxima faixa"
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/10"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() =>
              updateAudioHapticSettings({
                musicEnabled: !audioSettings.musicEnabled,
              })
            }
            aria-label={musicMuted ? 'Activar música' : 'Silenciar música'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-zinc-200 dark:border-white/10 hover:bg-zinc-100 dark:hover:bg-white/10"
          >
            {musicMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-500" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={onOpenLibrary}
            className="h-7 px-2.5 rounded-md border border-zinc-200 dark:border-white/10 font-medium hover:bg-zinc-100 dark:hover:bg-white/10"
          >
            Biblioteca
          </button>
        </div>
      </div>

      {showRemoteBanner && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-900 dark:text-amber-200">
          <span className="truncate">
            <Radio className="w-3 h-3 inline mr-1.5" />
            Sala privada ({remoteSync.hostName}): {remoteSync.playing ? 'a ouvir' : 'em pausa'}{' '}
            <strong>{remoteSync.trackTitle}</strong> (apenas estado sincronizado, sem envio de áudio)
          </span>
          <button
            type="button"
            onClick={() => setHideRemote(true)}
            className="shrink-0 underline hover:opacity-80"
          >
            Ocultar
          </button>
        </div>
      )}
    </div>
  );
};
