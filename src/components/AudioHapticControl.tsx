import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronUp,
  Clock,
  Mic,
  Music,
  Music2,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Vibrate,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import {
  AUDIO_CUE_KEYS,
  AUDIO_CUE_LABELS,
  type AudioHapticSettings,
  type HapticIntensity,
  applyAudioProfile,
  getAudioHapticSettings,
  isVibrationSupported,
  resetAudioHapticSettings,
  setAudioCueEnabled,
  subscribeAudioHapticSettings,
  testAudioAndHapticsPreview,
  testMusicPreview,
  triggerHaptic,
  updateAudioHapticSettings,
} from '../lib/soundFx.ts';

interface AudioHapticPanelProps {
  compact?: boolean;
  onTested?: (vibrated: boolean) => void;
  onOpenMusicArena?: () => void;
  onSyncRemoteSettings?: (patch: {
    soundEnabled?: boolean;
    reducedMotion?: boolean;
  }) => void;
}

export const AudioHapticPanel: React.FC<AudioHapticPanelProps> = ({
  compact = false,
  onTested,
  onOpenMusicArena,
  onSyncRemoteSettings,
}) => {
  const [state, setState] = useState<AudioHapticSettings>(() => getAudioHapticSettings());
  const [showCueToggles, setShowCueToggles] = useState(false);
  const vibSupported = isVibrationSupported();

  useEffect(() => {
    return subscribeAudioHapticSettings(setState);
  }, []);

  const toPct = (v: number) => `${Math.round(v * 100)}%`;

  const renderSlider = (
    label: string,
    icon: React.ReactNode,
    value: number,
    onChange: (val: number) => void,
    disabled = false,
  ) => (
    <label className={`block space-y-1 ${disabled ? 'opacity-50' : ''}`}>
      <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-[#AAA8BB]">
        <span className="inline-flex items-center gap-1.5">
          {icon}
          {label}
        </span>
        <span className="font-mono tabular-nums text-[#D97706] dark:text-[#F5C75E]">
          {toPct(value)}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        value={Math.round(value * 100)}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value) / 100)}
        className="w-full h-1.5 rounded-lg appearance-none bg-slate-200 dark:bg-white/10 accent-[#F5C75E] cursor-pointer"
      />
    </label>
  );

  return (
    <div className={compact ? 'space-y-3' : 'space-y-3.5'}>
      {/* Audio Profiles */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB]">
          <span>Perfil de áudio</span>
          {state.audioProfile === 'custom' && (
            <span className="text-[10px] text-amber-600 dark:text-amber-400">Personalizado</span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'immersive', label: 'Imersivo' },
              { id: 'competitive', label: 'Competitivo' },
              { id: 'silent', label: 'Silencioso' },
            ] as const
          ).map((prof) => (
            <button
              key={prof.id}
              type="button"
              onClick={() => {
                applyAudioProfile(prof.id);
                onSyncRemoteSettings?.({ soundEnabled: prof.id !== 'silent' });
                if (prof.id !== 'silent') triggerHaptic('tap');
              }}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                state.audioProfile === prof.id
                  ? 'bg-[#F5C75E] text-[#09090F] border-[#F5C75E]'
                  : 'bg-slate-50 dark:bg-[#1B1B2E] text-slate-600 dark:text-[#AAA8BB] border-slate-200 dark:border-white/10'
              }`}
            >
              {prof.label}
            </button>
          ))}
        </div>
      </div>

      {onOpenMusicArena && (
        <button
          type="button"
          onClick={onOpenMusicArena}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300 text-xs font-bold hover:bg-amber-500/20 cursor-pointer transition-colors"
        >
          <Music2 className="w-4 h-4" />
          <span>Abrir ULEVO Music Arena</span>
        </button>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            const nextMuted = !state.muted;
            updateAudioHapticSettings({ muted: nextMuted });
            onSyncRemoteSettings?.({ soundEnabled: !nextMuted });
            triggerHaptic('tap');
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer min-h-[34px] ${
            state.muted
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-300'
              : 'bg-[#F5C75E]/15 border-[#F5C75E]/40 text-[#92400E] dark:text-[#F5C75E]'
          }`}
        >
          {state.muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          {state.muted ? 'Áudio Silenciado' : 'Áudio Activo'}
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !state.musicEnabled;
            updateAudioHapticSettings({ musicEnabled: next });
            triggerHaptic('tap');
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer min-h-[34px] ${
            state.musicEnabled
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
              : 'bg-slate-100 dark:bg-[#1B1B2E] border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#AAA8BB]'
          }`}
        >
          <Music className="w-3.5 h-3.5" />
          {state.musicEnabled ? 'Música Ligada' : 'Música Desligada'}
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !state.sfxEnabled;
            updateAudioHapticSettings({ sfxEnabled: next });
            triggerHaptic('tap');
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer min-h-[34px] ${
            state.sfxEnabled
              ? 'bg-sky-500/12 border-sky-500/35 text-sky-700 dark:text-sky-300'
              : 'bg-slate-100 dark:bg-[#1B1B2E] border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#AAA8BB]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          {state.sfxEnabled ? 'Efeitos Ligados' : 'Efeitos Desligados'}
        </button>

        <button
          type="button"
          onClick={() => {
            const next = !state.hapticsEnabled;
            updateAudioHapticSettings({ hapticsEnabled: next });
            if (next) triggerHaptic('tap');
          }}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer min-h-[34px] ${
            state.hapticsEnabled
              ? 'bg-[#7C5CFF]/15 border-[#7C5CFF]/40 text-[#5B21B6] dark:text-[#C4B5FD]'
              : 'bg-slate-100 dark:bg-[#1B1B2E] border-slate-200 dark:border-white/10 text-slate-500 dark:text-[#AAA8BB]'
          }`}
        >
          <Vibrate className="w-3.5 h-3.5" />
          {state.hapticsEnabled ? 'Vibração Ligada' : 'Vibração Desligada'}
        </button>
      </div>

      <div className="space-y-2.5 pt-1">
        {renderSlider(
          'Volume Geral',
          <Volume2 className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F5C75E]" />,
          state.masterVolume,
          (v) => {
            updateAudioHapticSettings({ masterVolume: v, muted: v === 0 });
            onSyncRemoteSettings?.({ soundEnabled: v > 0 });
          },
        )}

        <div className="grid sm:grid-cols-1 gap-2 rounded-xl bg-slate-50/80 dark:bg-[#09090F]/70 p-3">
          {renderSlider(
            'Música Ambiente & Torneios',
            <Music className="w-3 h-3 text-emerald-500" />,
            state.musicVolume,
            (v) => updateAudioHapticSettings({ musicVolume: v, musicEnabled: v > 0 }),
            state.muted || !state.musicEnabled,
          )}
          {renderSlider(
            'Efeitos Sonoros & STOP',
            <Sparkles className="w-3 h-3 text-[#7C5CFF]" />,
            state.effectsVolume,
            (v) => updateAudioHapticSettings({ effectsVolume: v, sfxEnabled: v > 0 }),
            state.muted || !state.sfxEnabled,
          )}
          {renderSlider(
            'Contagem do Relógio',
            <Clock className="w-3 h-3 text-amber-500" />,
            state.timerVolume,
            (v) => updateAudioHapticSettings({ timerVolume: v }),
            state.muted || !state.sfxEnabled,
          )}
          {renderSlider(
            'Convites & Notificações',
            <Bell className="w-3 h-3 text-sky-500" />,
            state.notificationsVolume,
            (v) => updateAudioHapticSettings({ notificationsVolume: v }),
            state.muted || !state.sfxEnabled,
          )}
          {renderSlider(
            'Voz da Sala (Microfones)',
            <Mic className="w-3 h-3 text-rose-500" />,
            state.voiceVolume,
            (v) => updateAudioHapticSettings({ voiceVolume: v }),
            state.muted,
          )}
        </div>

        {/* Individual configurable audio cues */}
        <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowCueToggles((v) => !v)}
            className="w-full flex items-center justify-between px-3 py-2 text-[11px] font-semibold text-slate-700 dark:text-[#AAA8BB] bg-slate-50/70 dark:bg-white/[0.03] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            <span>Efeitos sonoros individuais ({AUDIO_CUE_KEYS.length})</span>
            {showCueToggles ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
          {showCueToggles && (
            <div className="max-h-40 overflow-y-auto p-2.5 grid grid-cols-1 gap-1.5 text-[11px]">
              {AUDIO_CUE_KEYS.map((cueKey) => (
                <label
                  key={cueKey}
                  className="flex items-center justify-between gap-2 cursor-pointer select-none py-0.5"
                >
                  <span className="text-slate-700 dark:text-zinc-200">{AUDIO_CUE_LABELS[cueKey]}</span>
                  <input
                    type="checkbox"
                    checked={state.cueToggles[cueKey] !== false}
                    onChange={(e) => setAudioCueEnabled(cueKey, e.target.checked)}
                    className="accent-amber-500 rounded"
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-white/10">
        <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB]">
          <span className="inline-flex items-center gap-1.5">
            <Vibrate className="w-3.5 h-3.5 text-[#7C5CFF]" />
            Intensidade Tátil (Vibration API)
          </span>
          {!vibSupported && (
            <span className="text-[10px] font-normal text-slate-400">
              Hardware móvel necessário
            </span>
          )}
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'subtle', label: 'Suave' },
              { id: 'balanced', label: 'Equilibrado' },
              { id: 'strong', label: 'Forte' },
            ] as Array<{ id: HapticIntensity; label: string }>
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              disabled={!state.hapticsEnabled}
              onClick={() => {
                updateAudioHapticSettings({ hapticIntensity: opt.id });
                triggerHaptic('tap');
              }}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border cursor-pointer disabled:opacity-45 ${
                state.hapticIntensity === opt.id
                  ? 'bg-[#7C5CFF] text-white border-[#7C5CFF]'
                  : 'bg-slate-50 dark:bg-[#1B1B2E] text-slate-600 dark:text-[#AAA8BB] border-slate-200 dark:border-white/10'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200 dark:border-white/10">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-[#AAA8BB]">
          <Wind className="w-3.5 h-3.5 text-sky-500" />
          Reduzir animações
        </span>
        <button
          type="button"
          onClick={() => {
            const next = !state.reducedMotion;
            updateAudioHapticSettings({ reducedMotion: next });
            onSyncRemoteSettings?.({ reducedMotion: next });
            triggerHaptic('tap');
          }}
          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
            state.reducedMotion
              ? 'bg-sky-500 text-white border-sky-500'
              : 'bg-slate-100 dark:bg-[#1B1B2E] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#AAA8BB]'
          }`}
        >
          {state.reducedMotion ? 'Reduzido' : 'Normal'}
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => {
            const vibrated = testAudioAndHapticsPreview();
            onTested?.(vibrated);
          }}
          className="flex-1 py-2 px-3 rounded-lg bg-[#F5C75E] text-[#09090F] text-xs font-bold hover:bg-[#ffdf91] cursor-pointer min-h-[44px] sm:min-h-[38px]"
        >
          Testar Som & Vibração
        </button>
        <button
          type="button"
          onClick={() => {
            testMusicPreview();
          }}
          className="py-2 px-3 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-500/25 cursor-pointer min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5"
        >
          <Play className="w-3.5 h-3.5" />
          Música
        </button>
        <button
          type="button"
          title="Repor predefinições de áudio"
          onClick={() => {
            resetAudioHapticSettings();
            onSyncRemoteSettings?.({ soundEnabled: true, reducedMotion: false });
            triggerHaptic('tap');
          }}
          className="p-2 rounded-lg bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white cursor-pointer min-h-[44px] sm:min-h-[38px] min-w-[44px] sm:min-w-[38px] inline-flex items-center justify-center"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const QuickAudioControlButton: React.FC<{
  onNotify?: (msg: string) => void;
  onOpenMusicArena?: () => void;
  onSyncRemoteSettings?: (patch: { soundEnabled?: boolean; reducedMotion?: boolean }) => void;
}> = ({ onNotify, onOpenMusicArena, onSyncRemoteSettings }) => {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<AudioHapticSettings>(() => getAudioHapticSettings());
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribeAudioHapticSettings(setSettings);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          triggerHaptic('tap');
        }}
        aria-label="Controlos de volume e vibração"
        title={`Volume ${Math.round(settings.masterVolume * 100)}% · Música ${settings.musicEnabled ? 'activa' : 'desligada'} · Vibração ${settings.hapticsEnabled ? 'activa' : 'desligada'}`}
        className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-[#131320] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F7F4EE] hover:border-[#F5C75E]/50 cursor-pointer min-h-[40px]"
      >
        {settings.muted || settings.masterVolume === 0 ? (
          <VolumeX className="w-4 h-4 text-rose-500" />
        ) : (
          <Volume2 className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
        )}
        <span className="hidden sm:inline font-mono text-[11px] font-semibold">
          {settings.muted ? '0%' : `${Math.round(settings.masterVolume * 100)}%`}
        </span>
        <SlidersHorizontal className="w-3 h-3 text-slate-400 hidden sm:inline" />
      </button>

      {open && (
        <div className="absolute right-0 top-12 w-80 max-w-[92vw] max-h-[82vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 shadow-2xl p-4 space-y-3 z-50">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-2">
            <span className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE]">
              Central de Áudio & Vibração
            </span>
            <span className="text-[10px] font-mono text-[#D97706] dark:text-[#F5C75E]">
              MATCH AUDIO 6.10.0
            </span>
          </div>
          <AudioHapticPanel
            compact
            onOpenMusicArena={
              onOpenMusicArena
                ? () => {
                    setOpen(false);
                    onOpenMusicArena();
                  }
                : undefined
            }
            onSyncRemoteSettings={onSyncRemoteSettings}
            onTested={(vibrated) =>
              onNotify?.(
                vibrated
                  ? 'Teste de som e vibração tátil executado!'
                  : 'Teste de áudio executado (vibração requer navegador compatível).',
              )
            }
          />
        </div>
      )}
    </div>
  );
};
