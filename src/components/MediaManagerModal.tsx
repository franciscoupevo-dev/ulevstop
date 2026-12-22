import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  Crown,
  FlipHorizontal2,
  Headphones,
  Loader2,
  Lock,
  Mic,
  MicOff,
  Pin,
  PinOff,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  SwitchCamera,
  Unlock,
  UserCheck,
  UserMinus,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  CameraFilterId,
  PushToTalkKey,
  RoomPlayer,
} from '../shared/gameTypes.ts';
import type { useRoomMedia } from '../hooks/useRoomMedia.ts';
import {
  CAMERA_FILTERS,
  CAMERA_FILTER_CLASS,
  PUSH_TO_TALK_KEYS,
  SPECTATOR_STAGE_MODES,
  VIDEO_QUALITY_LIST,
  describeConnectionState,
  formatMediaDeviceLabel,
  getParticipantInitials,
} from '../lib/mediaConstants.ts';

export type MediaManagerTab = 'devices' | 'audio' | 'stage';

export interface MediaManagerModalProps {
  open: boolean;
  onClose: () => void;
  media: ReturnType<typeof useRoomMedia>;
  myName: string;
  myPlayerId?: string | null;
  players?: RoomPlayer[];
  localOnly?: boolean;
  initialTab?: MediaManagerTab;
  title?: string;
}

const VU_SEGMENTS = 20;

const MicSelfTestAudio: React.FC<{ stream: MediaStream; speakerId: string }> = ({
  stream,
  speakerId,
}) => {
  const ref = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const audioTracks = stream.getAudioTracks();
    const audioOnly = new MediaStream(audioTracks);
    el.srcObject = audioOnly;
    el.volume = 0.85;
    if (speakerId && 'setSinkId' in el) {
      const sinkEl = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
      void sinkEl.setSinkId?.(speakerId).catch(() => {});
    }
    void el.play().catch(() => {});
    return () => {
      el.srcObject = null;
    };
  }, [speakerId, stream]);

  return <audio ref={ref} playsInline className="hidden" />;
};

const ToggleSwitch: React.FC<{
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}> = ({ id, label, description, checked, disabled = false, onChange }) => (
  <div className="flex items-start justify-between gap-4 py-2.5">
    <label htmlFor={id} className={`min-w-0 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <span className="block text-sm font-medium text-slate-900 dark:text-[#F7F4EE]">{label}</span>
      {description && (
        <span className="block text-xs text-slate-600 dark:text-[#AAA8BB] mt-0.5 leading-relaxed">
          {description}
        </span>
      )}
    </label>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF] ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${
        checked
          ? 'bg-emerald-600 border-emerald-600'
          : 'bg-slate-200 dark:bg-white/15 border-slate-300 dark:border-white/20'
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

export const MediaManagerModal: React.FC<MediaManagerModalProps> = ({
  open,
  onClose,
  media,
  myName,
  myPlayerId = null,
  players = [],
  localOnly = false,
  initialTab = 'devices',
  title = 'Gestor de Microfone e Câmara',
}) => {
  const [activeTab, setActiveTab] = useState<MediaManagerTab>(initialTab);
  const [testingMic, setTestingMic] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(localOnly && initialTab === 'stage' ? 'devices' : initialTab);
      void media.refreshDevices();
      const t = setTimeout(() => closeBtnRef.current?.focus(), 40);
      return () => clearTimeout(t);
    }
    setTestingMic(false);
    return undefined;
  }, [initialTab, localOnly, media.refreshDevices, open]);

  useEffect(() => {
    if (!media.micOn && testingMic) {
      setTestingMic(false);
    }
  }, [media.micOn, testingMic]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    const el = previewVideoRef.current;
    if (!el) return;
    if (open && activeTab === 'devices' && media.camOn && media.localStream) {
      if (el.srcObject !== media.localStream) {
        el.srcObject = media.localStream;
      }
    } else if (el.srcObject) {
      el.srcObject = null;
    }
  }, [activeTab, media.camOn, media.localStream, open]);

  const remoteParticipants = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        isHost: boolean;
        isSpectator: boolean;
        isConnected: boolean;
      }
    >();
    for (const p of players) {
      if (p.id === myPlayerId) continue;
      map.set(p.id, {
        id: p.id,
        name: p.name,
        isHost: p.isHost,
        isSpectator: Boolean(p.isSpectator),
        isConnected: p.isConnected,
      });
    }
    for (const peer of Object.values(media.peerStates)) {
      if (peer.playerId === myPlayerId || map.has(peer.playerId)) continue;
      map.set(peer.playerId, {
        id: peer.playerId,
        name: peer.playerName,
        isHost: false,
        isSpectator: peer.isSpectator,
        isConnected: true,
      });
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.isSpectator !== b.isSpectator) return a.isSpectator ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
  }, [media.peerStates, myPlayerId, players]);

  const stageRequestPlayers = useMemo(() => {
    return media.policy.stageRequestIds
      .map((id) => players.find((p) => p.id === id))
      .filter((p): p is RoomPlayer => Boolean(p));
  }, [media.policy.stageRequestIds, players]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await media.refreshDevices();
    setTimeout(() => setRefreshing(false), 260);
  };

  if (!open) return null;

  const tabs: Array<{ id: MediaManagerTab; label: string; count?: number }> = [
    { id: 'devices', label: 'Dispositivos e Vídeo' },
    { id: 'audio', label: 'Áudio e Voz' },
    ...(!localOnly
      ? [
          {
            id: 'stage' as MediaManagerTab,
            label: 'Palco e Moderação',
            count: stageRequestPlayers.length > 0 ? stageRequestPlayers.length : undefined,
          },
        ]
      : []),
  ];

  const thresholdBarIdx = Math.min(
    VU_SEGMENTS - 1,
    Math.max(0, Math.floor((media.micSensitivity / 100) * VU_SEGMENTS)),
  );

  const spotlightOptions = players.filter((p) => p.isConnected);
  const canSwitchCamera = media.videoInputs.length >= 2;

  const modalContent = (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="media-manager-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {testingMic && media.micOn && media.localStream && (
        <MicSelfTestAudio stream={media.localStream} speakerId={media.selectedSpeakerId} />
      )}

      <div className="w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/12 shadow-2xl overflow-hidden text-slate-900 dark:text-[#F7F4EE]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/10 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="media-manager-title"
              className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2"
            >
              <SlidersHorizontal className="w-4 h-4 text-[#7C5CFF] shrink-0" />
              <span className="truncate">{title}</span>
            </h2>
            <p className="text-xs text-slate-600 dark:text-[#AAA8BB] mt-0.5">
              {localOnly
                ? 'Escolhe câmara, microfone e processamento de áudio para o estúdio local.'
                : media.isHost
                  ? 'Configura os teus dispositivos, o palco de espectadores e a moderação da sala.'
                  : media.isSpectator
                    ? 'Ajusta os teus dispositivos e acompanha as regras da transmissão ao vivo.'
                    : 'Configura dispositivos, qualidade de vídeo, push-to-talk e volume dos jogadores.'}
            </p>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Fechar gestor de microfone e câmara"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Strip */}
        <div
          role="tablist"
          aria-label="Secções do gestor de média"
          className="px-5 py-2.5 border-b border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0D0D16] flex items-center gap-1.5 overflow-x-auto shrink-0"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer min-h-[36px] inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7C5CFF] ${
                  active
                    ? 'bg-white dark:bg-[#1B1B2E] text-slate-900 dark:text-white shadow-xs border border-slate-200 dark:border-white/12'
                    : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white border border-transparent'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span className="font-mono tabular-nums text-[11px] font-bold text-amber-700 dark:text-[#F5C75E]">
                    ({tab.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto flex-1 space-y-5">
          {(!media.mediaSupported || !media.isSecureContext) && (
            <div
              role="alert"
              className="rounded-xl bg-amber-50 dark:bg-amber-500/12 border border-amber-200 dark:border-amber-500/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-100"
            >
              O navegador exige uma ligação segura (HTTPS) e suporte a captura de média para activar microfone e câmara.
            </div>
          )}

          {media.mediaError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-500/12 border border-rose-200 dark:border-rose-500/30 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-start justify-between gap-3"
            >
              <span>{media.mediaError}</span>
              <button
                type="button"
                onClick={media.clearError}
                aria-label="Fechar aviso"
                className="text-rose-600 dark:text-rose-300 hover:opacity-80 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {activeTab === 'devices' && (
            <div className="grid md:grid-cols-12 gap-6">
              {/* Preview Column */}
              <div className="md:col-span-6 space-y-3">
                <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-200 dark:border-white/12">
                  {media.camOn && media.localStream ? (
                    <video
                      ref={previewVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${media.mirrored ? 'cam-mirror' : ''} ${
                        CAMERA_FILTER_CLASS[media.filter] || 'cam-filter-none'
                      }`}
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-300 p-4 text-center">
                      <span className="w-14 h-14 rounded-full bg-white/10 font-display text-base font-bold flex items-center justify-center">
                        {getParticipantInitials(myName)}
                      </span>
                      <p className="text-xs text-slate-300">
                        {media.camBlockReason || 'A tua câmara está desligada.'}
                      </p>
                    </div>
                  )}

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 py-2 flex items-center justify-between gap-2 text-[11px] text-white">
                    <span className="font-semibold truncate">{myName} (Tu)</span>
                    <span className="font-mono tabular-nums text-white/85 whitespace-nowrap shrink-0">
                      {media.camOn && media.localTrackInfo.width && media.localTrackInfo.height
                        ? `${media.localTrackInfo.width}×${media.localTrackInfo.height}${
                            media.localTrackInfo.frameRate ? ` · ${media.localTrackInfo.frameRate} fps` : ''
                          }`
                        : media.camOn
                          ? 'Activa'
                          : 'Desligada'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void media.toggleCam()}
                    disabled={media.busy !== null || (!media.camOn && !media.canUseCam)}
                    aria-pressed={media.camOn}
                    className={`flex-1 min-w-[130px] min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                      media.camOn
                        ? 'bg-[#7C5CFF] text-white border-[#7C5CFF] hover:bg-[#6B48F5]'
                        : 'bg-slate-900 dark:bg-[#F5C75E] text-white dark:text-[#09090F] border-transparent hover:opacity-95'
                    }`}
                  >
                    {media.busy === 'cam' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : media.camOn ? (
                      <Video className="w-3.5 h-3.5" />
                    ) : (
                      <VideoOff className="w-3.5 h-3.5" />
                    )}
                    {media.camOn ? 'Desligar câmara' : 'Ligar câmara'}
                  </button>

                  {canSwitchCamera && (
                    <button
                      type="button"
                      onClick={() => void media.cycleCamera()}
                      disabled={media.busy !== null}
                      title="Alternar câmara"
                      aria-label="Alternar câmara"
                      className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
                    >
                      <SwitchCamera className="w-3.5 h-3.5" />
                      Alternar
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => media.setMirrored(!media.mirrored)}
                    aria-pressed={media.mirrored}
                    className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      media.mirrored
                        ? 'border-amber-500/50 bg-amber-500/12 text-amber-800 dark:text-[#F5C75E]'
                        : 'border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <FlipHorizontal2 className="w-3.5 h-3.5" />
                    Espelhar
                  </button>

                  <button
                    type="button"
                    disabled={!media.camOn}
                    onClick={() => media.captureSnapshot(previewVideoRef.current, 'ulevo-estudio')}
                    className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Foto
                  </button>
                </div>

                <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 space-y-2">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Filtro visual da câmara
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {CAMERA_FILTERS.map((f) => {
                      const active = media.filter === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => media.setFilter(f.id as CameraFilterId)}
                          aria-pressed={active}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-[#7C5CFF] text-white border-[#7C5CFF]'
                              : 'bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/12 hover:bg-slate-100 dark:hover:bg-white/10'
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Device Pickers Column */}
              <div className="md:col-span-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE]">
                    Dispositivos detectados
                  </h3>
                  <button
                    type="button"
                    onClick={() => void handleRefresh()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-[#F5C75E] hover:underline cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    Actualizar lista
                  </button>
                </div>

                <div className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                      Câmara ({media.videoInputs.length})
                    </span>
                    <select
                      value={media.selectedCamId}
                      disabled={media.busy !== null}
                      onChange={(e) => void media.selectCam(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C5CFF]"
                    >
                      <option value="">Câmara predefinida do sistema</option>
                      {media.videoInputs.map((dev, idx) => (
                        <option key={`${dev.deviceId}-${idx}`} value={dev.deviceId}>
                          {formatMediaDeviceLabel(dev, idx, 'Câmara')}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                      Microfone ({media.audioInputs.length})
                    </span>
                    <select
                      value={media.selectedMicId}
                      disabled={media.busy !== null}
                      onChange={(e) => void media.selectMic(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C5CFF]"
                    >
                      <option value="">Microfone predefinido do sistema</option>
                      {media.audioInputs.map((dev, idx) => (
                        <option key={`${dev.deviceId}-${idx}`} value={dev.deviceId}>
                          {formatMediaDeviceLabel(dev, idx, 'Microfone')}
                        </option>
                      ))}
                    </select>
                  </label>

                  {!localOnly && (
                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                        Saída de áudio / Colunas
                      </span>
                      <select
                        value={media.selectedSpeakerId}
                        disabled={!media.canSelectSpeaker || media.audioOutputs.length === 0}
                        onChange={(e) => media.selectSpeaker(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C5CFF] disabled:opacity-55"
                      >
                        <option value="">Saída predefinida do sistema</option>
                        {media.audioOutputs.map((dev, idx) => (
                          <option key={`${dev.deviceId}-${idx}`} value={dev.deviceId}>
                            {formatMediaDeviceLabel(dev, idx, 'Coluna')}
                          </option>
                        ))}
                      </select>
                      {!media.canSelectSpeaker && (
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                          Este navegador gere a saída de som directamente nas definições do dispositivo.
                        </span>
                      )}
                    </label>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200/80 dark:border-white/10 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Qualidade de transmissão
                    </span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Aplica-se sem desligar a chamada
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label="Qualidade de vídeo"
                    className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0D0D16]"
                  >
                    {VIDEO_QUALITY_LIST.map((preset) => {
                      const active = media.videoQuality === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          aria-pressed={active}
                          disabled={media.busy !== null}
                          onClick={() => void media.setVideoQuality(preset.id)}
                          className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer text-center whitespace-nowrap ${
                            active
                              ? 'bg-white dark:bg-[#1B1B2E] text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {preset.label}{' '}
                          <span className="font-mono tabular-nums text-[10px] opacity-75">
                            {preset.shortLabel}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {!localOnly && (
                  <div className="pt-2 border-t border-slate-200/80 dark:border-white/10">
                    <ToggleSwitch
                      id="media-audio-only"
                      label="Poupar dados (só áudio)"
                      description="Oculta os vídeos recebidos dos outros jogadores mantendo as vozes activas."
                      checked={media.audioOnlyMode}
                      onChange={media.setAudioOnlyMode}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'audio' && (
            <div className="space-y-6">
              {/* Mic Level & Self-Test */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE]">
                      Nível do microfone e teste
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-[#AAA8BB]">
                      {media.micOn
                        ? media.localTrackInfo.micLabel || 'Microfone activo'
                        : media.micBlockReason || 'Liga o microfone para verificar o volume de entrada.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void media.toggleMic()}
                      disabled={media.busy !== null || (!media.micOn && !media.canUseMic)}
                      aria-pressed={media.micOn}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                        media.micOn
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-slate-900 dark:bg-[#F5C75E] text-white dark:text-[#09090F]'
                      }`}
                    >
                      {media.micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                      {media.micOn ? 'Desligar mic' : 'Ligar mic'}
                    </button>
                    <button
                      type="button"
                      disabled={!media.micOn}
                      aria-pressed={testingMic}
                      onClick={() => setTestingMic((v) => !v)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                        testingMic
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-800 dark:text-[#F5C75E]'
                          : 'bg-slate-50 dark:bg-[#0D0D16] border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <Headphones className="w-3.5 h-3.5" />
                      {testingMic ? 'Parar retorno' : 'Testar voz'}
                    </button>
                  </div>
                </div>

                {/* 20-segment VU meter (no inline styles) */}
                <div
                  role="meter"
                  aria-label="Nível de entrada do microfone"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={media.audioLevel}
                  className="grid grid-cols-20 gap-1 h-7 items-center px-2.5 rounded-xl bg-slate-100 dark:bg-[#0D0D16] border border-slate-200 dark:border-white/10"
                >
                  {Array.from({ length: VU_SEGMENTS }).map((_, idx) => {
                    const barPct = ((idx + 1) / VU_SEGMENTS) * 100;
                    const lit = media.micOn && media.audioLevel >= barPct - 3;
                    const isThreshold = idx === thresholdBarIdx;
                    let color = 'bg-slate-300 dark:bg-white/10';
                    if (lit) {
                      color =
                        idx >= 16
                          ? 'bg-rose-500'
                          : idx >= 12
                            ? 'bg-amber-400'
                            : 'bg-emerald-500';
                    }
                    return (
                      <span
                        key={idx}
                        className={`rounded-xs transition-colors duration-75 ${color} ${
                          isThreshold ? 'h-5 ring-1 ring-slate-900 dark:ring-white' : 'h-3'
                        }`}
                      />
                    );
                  })}
                </div>

                {testingMic && (
                  <p className="text-xs text-amber-700 dark:text-[#F5C75E]">
                    Retorno local activo. Usa auscultadores para evitar eco enquanto testas o microfone.
                  </p>
                )}

                <label className="block space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      Sensibilidade de detecção de voz
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 dark:text-[#AAA8BB]">
                      {media.micSensitivity}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={50}
                    value={media.micSensitivity}
                    onChange={(e) => media.setMicSensitivity(Number(e.target.value))}
                    className="w-full accent-[#7C5CFF] cursor-pointer"
                  />
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Aumenta o valor em ambientes ruidosos para evitar activar o anel de fala com som de fundo.
                  </span>
                </label>
              </div>

              {/* DSP & Push-to-Talk */}
              <div className="grid md:grid-cols-2 gap-6 pt-4 border-t border-slate-200 dark:border-white/10">
                <div className="divide-y divide-slate-200/80 dark:divide-white/10">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE] pb-2">
                    Tratamento de áudio
                  </h3>
                  <ToggleSwitch
                    id="dsp-echo"
                    label="Cancelamento de eco"
                    description="Evita que o som das colunas volte pelo microfone."
                    checked={media.audioSettings.echoCancellation}
                    onChange={(v) => void media.setAudioSetting('echoCancellation', v)}
                  />
                  <ToggleSwitch
                    id="dsp-noise"
                    label="Supressão de ruído"
                    description="Reduz ruído de teclado, ventoinha e fundo."
                    checked={media.audioSettings.noiseSuppression}
                    onChange={(v) => void media.setAudioSetting('noiseSuppression', v)}
                  />
                  <ToggleSwitch
                    id="dsp-agc"
                    label="Controlo automático de ganho"
                    description="Equilibra automaticamente o volume da tua voz."
                    checked={media.audioSettings.autoGainControl}
                    onChange={(v) => void media.setAudioSetting('autoGainControl', v)}
                  />
                </div>

                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE]">
                    Premir para falar (Push-to-Talk)
                  </h3>
                  <ToggleSwitch
                    id="audio-ptt"
                    label="Activar premir para falar"
                    description="Mantém o microfone pronto mas só transmite enquanto segurares a tecla ou o botão no ecrã."
                    checked={media.pushToTalk}
                    onChange={media.setPushToTalk}
                  />
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                      Tecla de atalho
                    </span>
                    <select
                      value={media.pushToTalkKey}
                      disabled={!media.pushToTalk}
                      onChange={(e) => media.setPushToTalkKey(e.target.value as PushToTalkKey)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C5CFF] disabled:opacity-50"
                    >
                      {PUSH_TO_TALK_KEYS.map((k) => (
                        <option key={k.code} value={k.code}>
                          {k.label}
                        </option>
                      ))}
                    </select>
                    <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                      O atalho pausa automaticamente enquanto escreves respostas nas categorias ou no chat.
                    </span>
                  </label>
                </div>
              </div>

              {/* Per-Peer Mixer (multiplayer) */}
              {!localOnly && (
                <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE]">
                      Misturador da sala (volume individual)
                    </h3>
                    <button
                      type="button"
                      onClick={() => media.setDeafened(!media.deafened)}
                      aria-pressed={media.deafened}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        media.deafened
                          ? 'bg-rose-600 text-white border-rose-600'
                          : 'bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15'
                      }`}
                    >
                      {media.deafened ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                      {media.deafened ? 'Som da sala silenciado' : 'Silenciar toda a sala'}
                    </button>
                  </div>

                  {remoteParticipants.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                      Ainda não existem outros participantes ligados nesta sala.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-200/80 dark:divide-white/10">
                      {remoteParticipants.map((p) => {
                        const peer = media.peerStates[p.id];
                        const conn = describeConnectionState(media.peerConnStates[p.id]);
                        const vol = media.peerVolumes[p.id] ?? 100;
                        const muted = Boolean(media.locallyMutedPeers[p.id]);
                        const hasMedia = Boolean(peer?.micOn || peer?.camOn);
                        return (
                          <div
                            key={p.id}
                            className="py-2.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-slate-900 dark:text-[#F7F4EE] truncate">
                                {p.name}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {p.isSpectator ? 'Espectador' : p.isHost ? 'Anfitrião' : 'Jogador'}
                                <span aria-hidden="true"> · </span>
                                {peer?.micOn ? 'Mic ligado' : 'Mic desligado'}
                                <span aria-hidden="true"> · </span>
                                {hasMedia ? (
                                  <span
                                    className={
                                      conn.tone === 'ok'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : conn.tone === 'bad'
                                          ? 'text-rose-600 dark:text-rose-400'
                                          : 'text-amber-600 dark:text-[#F5C75E]'
                                    }
                                  >
                                    {conn.label}
                                  </span>
                                ) : (
                                  'Sem transmissão'
                                )}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => media.toggleLocalMutePeer(p.id)}
                                aria-pressed={muted}
                                aria-label={muted ? `Activar som de ${p.name}` : `Silenciar ${p.name} para ti`}
                                className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border cursor-pointer ${
                                  muted
                                    ? 'bg-rose-600 text-white border-rose-600'
                                    : 'bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15'
                                }`}
                              >
                                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                              </button>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                value={muted ? 0 : vol}
                                disabled={muted || media.deafened}
                                aria-label={`Volume de ${p.name}`}
                                onChange={(e) => media.setPeerVolume(p.id, Number(e.target.value))}
                                className="w-24 sm:w-28 accent-emerald-500 cursor-pointer disabled:opacity-40"
                              />
                              <span className="w-9 text-right font-mono tabular-nums text-[11px] text-slate-600 dark:text-[#AAA8BB]">
                                {muted ? '0%' : `${vol}%`}
                              </span>
                              {hasMedia && (conn.tone === 'bad' || conn.tone === 'warn') && (
                                <button
                                  type="button"
                                  onClick={() => media.reconnectPeer(p.id)}
                                  title={`Reconectar áudio e vídeo de ${p.name}`}
                                  aria-label={`Reconectar ${p.name}`}
                                  className="min-h-[36px] px-2.5 rounded-lg border border-slate-200 dark:border-white/15 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer inline-flex items-center gap-1"
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  Reconectar
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'stage' && !localOnly && (
            <div className="space-y-6">
              {!media.isHost && (
                <div className="rounded-xl bg-slate-50 dark:bg-[#0D0D16] border border-slate-200 dark:border-white/10 px-4 py-3 text-xs text-slate-700 dark:text-slate-200 flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#7C5CFF] shrink-0" />
                    Apenas o anfitrião pode alterar as permissões de transmissão da sala.
                  </span>
                  {media.isSpectator && media.policy.spectatorStageMode === 'request_approval' && !media.isOnStage && (
                    <button
                      type="button"
                      onClick={media.toggleStageRequest}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                        media.hasRequestedStage
                          ? 'bg-amber-500/15 text-amber-800 dark:text-[#F5C75E] border border-amber-500/40'
                          : 'bg-[#7C5CFF] text-white'
                      }`}
                    >
                      {media.hasRequestedStage ? 'Cancelar pedido' : 'Pedir palco'}
                    </button>
                  )}
                </div>
              )}

              {/* Room Broadcast Policy */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE]">
                    Regras da transmissão
                  </h3>
                  {media.isHost && (
                    <button
                      type="button"
                      onClick={() => media.moderatePeer('mute_all')}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/12 text-rose-700 dark:text-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <MicOff className="w-3.5 h-3.5" />
                      Silenciar todos
                    </button>
                  )}
                </div>

                <div className="divide-y divide-slate-200/80 dark:divide-white/10">
                  <ToggleSwitch
                    id="policy-players-mic"
                    label="Permitir microfone aos jogadores"
                    description="Jogadores activos podem comunicar por voz durante o lobby, ronda e revisão."
                    checked={media.policy.allowPlayersMic}
                    disabled={!media.isHost}
                    onChange={(v) => media.updatePolicy({ allowPlayersMic: v })}
                  />
                  <ToggleSwitch
                    id="policy-players-cam"
                    label="Permitir câmara aos jogadores"
                    description="Jogadores podem partilhar vídeo ao vivo para a sala e para os espectadores."
                    checked={media.policy.allowPlayersCam}
                    disabled={!media.isHost}
                    onChange={(v) => media.updatePolicy({ allowPlayersCam: v })}
                  />
                  <ToggleSwitch
                    id="policy-spec-cam"
                    label="Permitir câmara a espectadores no palco"
                    description="Quando desactivado, espectadores aprovados participam apenas como comentadores de voz."
                    checked={media.policy.spectatorsCanCam}
                    disabled={!media.isHost || media.policy.spectatorStageMode === 'listen_only'}
                    onChange={(v) => media.updatePolicy({ spectatorsCanCam: v })}
                  />
                </div>

                <div className="pt-2 space-y-2">
                  <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Participação de espectadores no palco
                  </span>
                  <div
                    role="group"
                    aria-label="Modo de palco para espectadores"
                    className="grid sm:grid-cols-3 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0D0D16]"
                  >
                    {SPECTATOR_STAGE_MODES.map((m) => {
                      const active = media.policy.spectatorStageMode === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          disabled={!media.isHost}
                          aria-pressed={active}
                          onClick={() => media.updatePolicy({ spectatorStageMode: m.id })}
                          className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                            !media.isHost ? 'cursor-not-allowed opacity-75' : 'cursor-pointer'
                          } ${
                            active
                              ? 'bg-white dark:bg-[#1B1B2E] text-slate-900 dark:text-white shadow-xs'
                              : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {SPECTATOR_STAGE_MODES.find((m) => m.id === media.policy.spectatorStageMode)?.hint}
                  </p>
                </div>

                {/* Realization / Spotlight */}
                <label className="block space-y-1 pt-2">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Realização · Câmara em destaque na transmissão
                  </span>
                  <select
                    value={media.policy.spotlightPlayerId || ''}
                    disabled={!media.isHost}
                    onChange={(e) => media.setSpotlight(e.target.value || null)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#7C5CFF] disabled:opacity-60"
                  >
                    <option value="">Automático (acompanhar quem está a falar)</option>
                    {spotlightOptions.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.isHost ? ' (Anfitrião)' : p.isSpectator ? ' (Espectador)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Pending Stage Requests */}
              {media.isHost && stageRequestPlayers.length > 0 && (
                <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                  <h3 className="text-sm font-semibold text-amber-700 dark:text-[#F5C75E]">
                    Pedidos de palco pendentes ({stageRequestPlayers.length})
                  </h3>
                  <div className="divide-y divide-slate-200/80 dark:divide-white/10">
                    {stageRequestPlayers.map((spec) => (
                      <div key={spec.id} className="py-2 flex items-center justify-between gap-3">
                        <span className="text-sm font-medium text-slate-900 dark:text-[#F7F4EE] truncate">
                          {spec.name}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => media.moderatePeer('approve_stage', spec.id)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Subir ao palco
                          </button>
                          <button
                            type="button"
                            onClick={() => media.moderatePeer('decline_stage', spec.id)}
                            className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
                          >
                            Recusar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Unified Roster & Moderation */}
              <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE]">
                  Controlo por participante ({players.length})
                </h3>
                <div className="divide-y divide-slate-200/80 dark:divide-white/10">
                  {players.map((p) => {
                    const isMe = p.id === myPlayerId;
                    const peer = isMe
                      ? { micOn: media.micOn, camOn: media.camOn, speaking: media.speaking }
                      : media.peerStates[p.id];
                    const isSpotlight = media.policy.spotlightPlayerId === p.id;
                    const isMutedLocked = media.policy.mutedByHostIds.includes(p.id);
                    const isCamLocked = media.policy.camBlockedByHostIds.includes(p.id);
                    const isApprovedSpec =
                      Boolean(p.isSpectator) &&
                      (media.policy.spectatorStageMode === 'open' ||
                        media.policy.approvedSpectatorIds.includes(p.id));

                    return (
                      <div
                        key={p.id}
                        className="py-2.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5 truncate">
                            {p.isHost && <Crown className="w-3.5 h-3.5 text-[#F5C75E] shrink-0" />}
                            <span className="truncate">
                              {p.name}
                              {isMe ? ' (Tu)' : ''}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {p.isHost
                              ? 'Anfitrião'
                              : p.isSpectator
                                ? isApprovedSpec
                                  ? 'Espectador · No palco'
                                  : 'Espectador'
                                : 'Jogador'}
                            {isSpotlight && ' · Em destaque'}
                            {isMutedLocked && ' · Mic bloqueado'}
                            {isCamLocked && ' · Câmara bloqueada'}
                            {!isMutedLocked && peer?.micOn && ' · Mic activo'}
                            {!isCamLocked && peer?.camOn && ' · Câmara activa'}
                          </p>
                        </div>

                        {media.isHost && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => media.setSpotlight(isSpotlight ? null : p.id)}
                              aria-pressed={isSpotlight}
                              className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                                isSpotlight
                                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-800 dark:text-[#F5C75E]'
                                  : 'bg-slate-50 dark:bg-[#0D0D16] border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {isSpotlight ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
                              {isSpotlight ? 'Soltar' : 'Destacar'}
                            </button>

                            {!isMe && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    media.moderatePeer(isMutedLocked ? 'unmute_lock' : 'mute', p.id, true)
                                  }
                                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                                    isMutedLocked
                                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-slate-50 dark:bg-[#0D0D16] border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  {isMutedLocked ? (
                                    <Unlock className="w-3 h-3" />
                                  ) : (
                                    <Lock className="w-3 h-3" />
                                  )}
                                  {isMutedLocked ? 'Liberar mic' : 'Bloquear mic'}
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    media.moderatePeer(
                                      isCamLocked ? 'cam_unlock' : 'cam_off',
                                      p.id,
                                      true,
                                    )
                                  }
                                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                                    isCamLocked
                                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-slate-50 dark:bg-[#0D0D16] border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  {isCamLocked ? (
                                    <Video className="w-3 h-3" />
                                  ) : (
                                    <VideoOff className="w-3 h-3" />
                                  )}
                                  {isCamLocked ? 'Liberar câm.' : 'Bloquear câm.'}
                                </button>

                                {p.isSpectator && media.policy.spectatorStageMode !== 'open' && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      media.moderatePeer(
                                        isApprovedSpec ? 'revoke_stage' : 'approve_stage',
                                        p.id,
                                      )
                                    }
                                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                                      isApprovedSpec
                                        ? 'bg-rose-50 dark:bg-rose-500/12 border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-200'
                                        : 'bg-[#7C5CFF] border-[#7C5CFF] text-white'
                                    }`}
                                  >
                                    {isApprovedSpec ? (
                                      <UserMinus className="w-3 h-3" />
                                    ) : (
                                      <UserCheck className="w-3 h-3" />
                                    )}
                                    {isApprovedSpec ? 'Retirar' : 'Subir ao palco'}
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0D0D16] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 shrink-0">
          <p className="text-[11px] text-slate-600 dark:text-[#AAA8BB] text-center sm:text-left">
            As preferências de câmara e microfone ficam guardadas apenas neste dispositivo.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto min-h-[42px] px-5 py-2 rounded-xl bg-slate-900 dark:bg-[#F5C75E] text-white dark:text-[#09090F] text-xs font-bold hover:opacity-95 cursor-pointer whitespace-nowrap"
          >
            Concluir
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document === 'undefined') return modalContent;
  return createPortal(modalContent, document.body);
};
