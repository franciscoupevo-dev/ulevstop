import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  FlipHorizontal2,
  Hand,
  Loader2,
  Mic,
  MicOff,
  Pin,
  PinOff,
  Radio,
  RefreshCw,
  SlidersHorizontal,
  SwitchCamera,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { CameraFilterId, RoomMediaPeerState } from '../shared/gameTypes.ts';
import type { useRoomMedia } from '../hooks/useRoomMedia.ts';
import type { MediaManagerTab } from './MediaManagerModal.tsx';
import {
  CAMERA_FILTERS,
  CAMERA_FILTER_CLASS,
  VIDEO_QUALITY_PRESETS,
  describeConnectionState,
  getParticipantInitials,
  getPttKeyLabel,
} from '../lib/mediaConstants.ts';
import {
  getAudioHapticSettings,
  getEffectiveVoiceVolume,
  subscribeAudioHapticSettings,
  type AudioHapticSettings,
} from '../lib/soundFx.ts';

export type RoomMediaController = ReturnType<typeof useRoomMedia>;

export interface LiveMediaStageProps {
  media: RoomMediaController;
  myName: string;
  myPlayerId?: string | null;
  localOnly?: boolean;
  compact?: boolean;
  title?: string;
  defaultCollapsed?: boolean;
  hideRemoteVideos?: boolean;
  onOpenManager?: (tab?: MediaManagerTab) => void;
}

const SCALE_STEPS = ['scale-y-[0.22]', 'scale-y-[0.42]', 'scale-y-[0.62]', 'scale-y-[0.82]', 'scale-y-100'];

const VoiceMeterBars: React.FC<{ level: number; active: boolean }> = ({ level, active }) => {
  const weights = [0.65, 1.0, 0.85, 0.95, 0.6];
  return (
    <span className="inline-flex items-end gap-0.5 h-3.5 shrink-0" aria-hidden="true">
      {weights.map((w, idx) => {
        const scaled = active ? Math.min(100, Math.max(12, Math.round(level * w))) : 0;
        const stepIdx = active ? Math.min(SCALE_STEPS.length - 1, Math.floor((scaled / 101) * SCALE_STEPS.length)) : 0;
        return (
          <span
            key={idx}
            className={`w-0.5 h-3.5 rounded-full origin-bottom transition-transform duration-100 ${
              active ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-slate-400/50 dark:bg-white/20'
            } ${SCALE_STEPS[stepIdx]}`}
          />
        );
      })}
    </span>
  );
};

const RemoteAudioElement: React.FC<{
  stream: MediaStream;
  muted: boolean;
  volume: number;
  speakerId: string;
}> = ({ stream, muted, volume, speakerId }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioSettings, setAudioSettings] = useState<AudioHapticSettings>(() =>
    getAudioHapticSettings(),
  );

  useEffect(() => subscribeAudioHapticSettings(setAudioSettings), []);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    const effective = muted ? 0 : getEffectiveVoiceVolume(volume, audioSettings);
    el.muted = muted || audioSettings.muted || effective <= 0;
    el.volume = effective;
    if (speakerId && 'setSinkId' in el) {
      const sinkEl = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
      void sinkEl.setSinkId?.(speakerId).catch(() => {});
    }
    void el.play().catch(() => {});
  }, [audioSettings, muted, speakerId, stream, volume]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
};

const VideoTile: React.FC<{
  stream: MediaStream | null;
  label: string;
  isLocal?: boolean;
  micOn: boolean;
  speaking: boolean;
  raisedHand?: boolean;
  mirrored?: boolean;
  filter: CameraFilterId;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  compact?: boolean;
  isSpotlight?: boolean;
  canSpotlight?: boolean;
  onToggleSpotlight?: () => void;
  locallyMuted?: boolean;
  onToggleLocalMute?: () => void;
  connTone?: 'ok' | 'warn' | 'bad' | 'idle';
  connLabel?: string;
  onReconnect?: () => void;
  isSpectator?: boolean;
}> = ({
  stream,
  label,
  isLocal = false,
  micOn,
  speaking,
  raisedHand = false,
  mirrored = false,
  filter,
  videoRef,
  compact = false,
  isSpotlight = false,
  canSpotlight = false,
  onToggleSpotlight,
  locallyMuted = false,
  onToggleLocalMute,
  connTone = 'ok',
  connLabel,
  onReconnect,
  isSpectator = false,
}) => {
  const internalRef = useRef<HTMLVideoElement | null>(null);
  const targetRef = videoRef || internalRef;

  const hasLiveVideo = Boolean(
    stream && stream.getVideoTracks().some((t) => t.readyState === 'live' && (isLocal || !t.muted)),
  );

  useEffect(() => {
    const el = targetRef.current;
    if (!el) return;
    if (hasLiveVideo && stream) {
      if (el.srcObject !== stream) {
        el.srcObject = stream;
      }
      void el.play().catch(() => {});
    } else if (el.srcObject) {
      el.srcObject = null;
    }
  }, [hasLiveVideo, stream, targetRef]);

  return (
    <div
      className={`group relative rounded-lg overflow-hidden bg-slate-900 border ${
        speaking
          ? 'border-emerald-400 ring-2 ring-emerald-400/60'
          : isSpotlight
            ? 'border-amber-400/80'
            : 'border-slate-700/70 dark:border-white/15'
      } ${compact ? 'h-32 w-full' : 'aspect-video w-full'}`}
    >
      {hasLiveVideo && stream ? (
        <video
          ref={targetRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${mirrored ? 'cam-mirror' : ''} ${
            CAMERA_FILTER_CLASS[filter] || 'cam-filter-none'
          }`}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-slate-300 bg-slate-900 px-2 text-center">
          <span className="w-9 h-9 rounded-full bg-white/10 font-display text-xs font-bold flex items-center justify-center">
            {getParticipantInitials(label)}
          </span>
          <span className="text-[10px] text-slate-400">
            {connLabel || 'A ligar câmara…'}
          </span>
          {!isLocal && connTone === 'bad' && onReconnect && (
            <button
              type="button"
              onClick={onReconnect}
              className="mt-0.5 px-2 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[10px] font-semibold text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-2.5 h-2.5" />
              Reconectar
            </button>
          )}
        </div>
      )}

      {speaking && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg border-2 border-emerald-400 animate-speaking-ring"
        />
      )}

      <div className="absolute top-1.5 right-1.5 flex items-center gap-1">
        {canSpotlight && onToggleSpotlight && (
          <button
            type="button"
            onClick={onToggleSpotlight}
            aria-pressed={isSpotlight}
            title={isSpotlight ? 'Remover destaque' : `Destacar ${label} na transmissão`}
            aria-label={isSpotlight ? `Remover destaque de ${label}` : `Destacar ${label}`}
            className={`p-1 rounded-md transition-opacity cursor-pointer focus-visible:opacity-100 ${
              isSpotlight
                ? 'bg-amber-400 text-slate-950 opacity-100'
                : 'bg-black/60 text-white opacity-0 group-hover:opacity-100 hover:bg-black/80'
            }`}
          >
            {isSpotlight ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
          </button>
        )}
        {!isLocal && onToggleLocalMute && (
          <button
            type="button"
            onClick={onToggleLocalMute}
            aria-pressed={locallyMuted}
            title={locallyMuted ? `Activar som de ${label}` : `Silenciar ${label} para ti`}
            aria-label={locallyMuted ? `Activar som de ${label}` : `Silenciar ${label} para ti`}
            className={`p-1 rounded-md transition-opacity cursor-pointer focus-visible:opacity-100 ${
              locallyMuted
                ? 'bg-rose-600 text-white opacity-100'
                : 'bg-black/60 text-white opacity-0 group-hover:opacity-100 hover:bg-black/80'
            }`}
          >
            {locallyMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
          </button>
        )}
        {raisedHand && (
          <span
            title="Mão levantada"
            aria-label="Mão levantada"
            className="rounded-md bg-amber-400 text-slate-950 p-1 shadow"
          >
            <Hand className="w-3 h-3" />
          </span>
        )}
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent px-2 py-1.5 flex items-center justify-between gap-1.5">
        <span className="text-[11px] font-semibold text-white truncate">
          {label}
          {isLocal ? ' (Tu)' : isSpectator ? ' · Voz' : ''}
        </span>
        <span className="inline-flex items-center gap-1 shrink-0 text-white/90">
          {micOn ? (
            <Mic className={`w-3 h-3 ${speaking ? 'text-emerald-300' : 'text-white/90'}`} aria-label="Microfone ligado" />
          ) : (
            <MicOff className="w-3 h-3 text-rose-300" aria-label="Microfone desligado" />
          )}
        </span>
      </div>
    </div>
  );
};

export const LiveMediaStage: React.FC<LiveMediaStageProps> = ({
  media,
  myName,
  myPlayerId = null,
  localOnly = false,
  compact = false,
  title = localOnly ? 'Estúdio Local' : 'Voz & Câmara',
  defaultCollapsed = false,
  hideRemoteVideos = false,
  onOpenManager,
}) => {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  const remotePeers = localOnly
    ? []
    : (Object.values(media.peerStates) as RoomMediaPeerState[]).filter(
        (p) => p.playerId !== myPlayerId,
      );

  const videoPeers = media.audioOnlyMode || hideRemoteVideos ? [] : remotePeers.filter((p) => p.camOn);
  const audioOnlyPeers = hideRemoteVideos
    ? []
    : remotePeers.filter(
        (p) => (media.audioOnlyMode || !p.camOn) && (p.micOn || p.camOn || p.raisedHand),
      );
  const activeCount =
    (media.micOn || media.camOn ? 1 : 0) +
    remotePeers.filter((p) => p.micOn || p.camOn).length;
  const totalVideoTiles = (media.camOn ? 1 : 0) + videoPeers.length;
  const pendingRequests = localOnly ? 0 : media.policy.stageRequestIds.length;

  const statusSubtitle = (() => {
    if (media.micOn && media.pushToTalk) {
      return media.pttActive
        ? 'A transmitir (Push-to-Talk)'
        : `Segura ${getPttKeyLabel(media.pushToTalkKey)} para falar`;
    }
    if (activeCount > 0) {
      return `${activeCount} ${activeCount === 1 ? 'activo' : 'activos'}${
        media.speaking ? ' · A falar' : ''
      }${media.camOn ? ` · ${VIDEO_QUALITY_PRESETS[media.videoQuality].shortLabel}` : ''}`;
    }
    if (!localOnly && media.isSpectator && !media.isOnStage) {
      return media.hasRequestedStage
        ? 'Pedido de palco enviado'
        : media.policy.spectatorStageMode === 'listen_only'
          ? 'Transmissão só de escuta'
          : 'A assistir à transmissão';
    }
    return localOnly ? 'Pré-visualização privada' : 'Pronto para ligar';
  })();

  const showStageRequestBtn =
    !localOnly &&
    media.isSpectator &&
    !media.isOnStage &&
    media.policy.spectatorStageMode === 'request_approval';

  return (
    <section
      aria-label={title}
      className="rounded-xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 overflow-hidden"
    >
      {/* Single authoritative remote audio sink for the entire room */}
      {!localOnly &&
        Object.entries(media.remoteStreams).map(([peerId, stream]) => (
          <RemoteAudioElement
            key={peerId}
            stream={stream}
            muted={media.deafened || Boolean(media.locallyMutedPeers[peerId])}
            volume={media.peerVolumes[peerId] ?? 100}
            speakerId={media.selectedSpeakerId}
          />
        ))}

      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <Radio
            className={`w-4 h-4 shrink-0 ${
              activeCount > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
            }`}
          />
          <div className="min-w-0">
            <h3 className="font-display text-xs font-bold text-slate-900 dark:text-[#F7F4EE] truncate">
              {title}
            </h3>
            <p className="text-[11px] text-slate-600 dark:text-slate-400 truncate">
              {statusSubtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onOpenManager && (
            <button
              type="button"
              onClick={() => onOpenManager(media.isHost && pendingRequests > 0 ? 'stage' : 'devices')}
              aria-label={`Abrir gestor de ${title}`}
              title="Gerir dispositivos, áudio e moderação"
              className="px-2 py-1.5 rounded-lg text-[11px] font-semibold text-slate-700 hover:text-slate-900 dark:text-slate-200 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Gerir</span>
              {media.isHost && pendingRequests > 0 && (
                <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-[#F5C75E]">
                  ({pendingRequests})
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-expanded={!collapsed}
            aria-label={collapsed ? `Expandir ${title}` : `Compactar ${title}`}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
          >
            {collapsed ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-3 space-y-2.5">
          {media.isHost && pendingRequests > 0 && onOpenManager && (
            <button
              type="button"
              onClick={() => onOpenManager('stage')}
              className="w-full rounded-lg bg-amber-500/12 border border-amber-500/35 px-2.5 py-2 text-left text-[11px] font-semibold text-amber-800 dark:text-[#F5C75E] hover:bg-amber-500/20 flex items-center justify-between gap-2 cursor-pointer"
            >
              <span>
                {pendingRequests}{' '}
                {pendingRequests === 1 ? 'espectador pediu palco' : 'espectadores pediram palco'}
              </span>
              <span className="underline shrink-0">Gerir</span>
            </button>
          )}

          {media.mediaError && (
            <div
              role="alert"
              className="rounded-lg bg-rose-50 dark:bg-rose-500/12 border border-rose-200 dark:border-rose-500/30 px-2.5 py-2 text-[11px] text-rose-800 dark:text-rose-200 flex items-start justify-between gap-2"
            >
              <span>{media.mediaError}</span>
              <button
                type="button"
                onClick={media.clearError}
                aria-label="Fechar aviso"
                className="text-rose-600 dark:text-rose-300 hover:opacity-80 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {totalVideoTiles > 0 && (
            <div
              className={`grid gap-2 ${
                totalVideoTiles === 1
                  ? 'grid-cols-1'
                  : compact
                    ? 'grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2'
              }`}
            >
              {media.camOn && (
                <VideoTile
                  stream={media.localStream}
                  label={myName || 'Jogador'}
                  isLocal
                  micOn={media.micOn}
                  speaking={media.speaking}
                  raisedHand={media.raisedHand}
                  mirrored={media.mirrored}
                  filter={media.filter}
                  videoRef={localVideoRef}
                  compact={compact}
                  isSpotlight={Boolean(!localOnly && myPlayerId && media.policy.spotlightPlayerId === myPlayerId)}
                  canSpotlight={!localOnly && media.isHost && Boolean(myPlayerId)}
                  onToggleSpotlight={
                    myPlayerId
                      ? () =>
                          media.setSpotlight(
                            media.policy.spotlightPlayerId === myPlayerId ? null : myPlayerId,
                          )
                      : undefined
                  }
                />
              )}
              {videoPeers.map((peer) => {
                const conn = describeConnectionState(media.peerConnStates[peer.playerId]);
                const isSpot = media.policy.spotlightPlayerId === peer.playerId;
                return (
                  <VideoTile
                    key={peer.playerId}
                    stream={media.remoteStreams[peer.playerId] || null}
                    label={peer.playerName}
                    micOn={peer.micOn}
                    speaking={peer.speaking}
                    raisedHand={peer.raisedHand}
                    filter={peer.filter}
                    compact={compact}
                    isSpectator={peer.isSpectator}
                    isSpotlight={isSpot}
                    canSpotlight={media.isHost}
                    onToggleSpotlight={() => media.setSpotlight(isSpot ? null : peer.playerId)}
                    locallyMuted={Boolean(media.locallyMutedPeers[peer.playerId])}
                    onToggleLocalMute={() => media.toggleLocalMutePeer(peer.playerId)}
                    connTone={conn.tone}
                    connLabel={conn.label}
                    onReconnect={() => media.reconnectPeer(peer.playerId)}
                  />
                );
              })}
            </div>
          )}

          {((media.micOn && !media.camOn) || audioOnlyPeers.length > 0) && (
            <div className="space-y-1.5">
              {media.micOn && !media.camOn && (
                <div
                  className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 text-xs ${
                    media.speaking
                      ? 'border-emerald-400/70 bg-emerald-50/70 dark:bg-emerald-500/12'
                      : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D16]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-amber-500/20 text-amber-800 dark:text-[#F5C75E] text-[10px] font-bold flex items-center justify-center shrink-0">
                      {getParticipantInitials(myName)}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-[#F7F4EE] truncate">
                      {myName} (Tu)
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {media.raisedHand && (
                      <Hand className="w-3.5 h-3.5 text-amber-600 dark:text-[#F5C75E]" aria-label="Mão levantada" />
                    )}
                    <VoiceMeterBars
                      level={media.audioLevel}
                      active={media.micOn && (!media.pushToTalk || media.pttActive)}
                    />
                  </div>
                </div>
              )}

              {audioOnlyPeers.map((peer) => {
                const mutedLocally = Boolean(media.locallyMutedPeers[peer.playerId]);
                return (
                  <div
                    key={peer.playerId}
                    className={`rounded-lg px-2.5 py-1.5 border flex items-center justify-between gap-2 text-xs ${
                      peer.speaking && !mutedLocally
                        ? 'border-emerald-400/70 bg-emerald-50/70 dark:bg-emerald-500/12'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0D0D16]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-violet-500/20 text-violet-800 dark:text-violet-200 text-[10px] font-bold flex items-center justify-center shrink-0">
                        {getParticipantInitials(peer.playerName)}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-[#F7F4EE] truncate">
                        {peer.playerName}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {peer.raisedHand && (
                        <Hand className="w-3.5 h-3.5 text-amber-600 dark:text-[#F5C75E]" aria-label="Mão levantada" />
                      )}
                      {peer.micOn ? (
                        <VoiceMeterBars level={peer.speaking ? 72 : 16} active={peer.speaking && !mutedLocally} />
                      ) : (
                        <MicOff className="w-3.5 h-3.5 text-slate-400" aria-label="Microfone desligado" />
                      )}
                      <button
                        type="button"
                        onClick={() => media.toggleLocalMutePeer(peer.playerId)}
                        aria-pressed={mutedLocally}
                        aria-label={
                          mutedLocally
                            ? `Activar som de ${peer.playerName}`
                            : `Silenciar ${peer.playerName} para ti`
                        }
                        className={`p-1 rounded cursor-pointer ${
                          mutedLocally
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
                        }`}
                      >
                        {mutedLocally ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Primary Single-Row Dock */}
          <div className="flex items-center gap-1.5">
            {showStageRequestBtn ? (
              <button
                type="button"
                onClick={media.toggleStageRequest}
                aria-pressed={media.hasRequestedStage}
                className={`flex-1 min-w-0 justify-center px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap border transition-colors cursor-pointer ${
                  media.hasRequestedStage
                    ? 'bg-amber-400 text-slate-950 border-amber-400'
                    : 'bg-[#7C5CFF] text-white border-[#7C5CFF] hover:bg-[#6B48F5]'
                }`}
              >
                <Hand className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {media.hasRequestedStage ? 'Pedido enviado' : 'Pedir palco'}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => void media.toggleMic()}
                  disabled={media.busy === 'mic' || (!media.micOn && !media.canUseMic)}
                  aria-pressed={media.micOn}
                  title={!media.micOn && media.micBlockReason ? media.micBlockReason : undefined}
                  aria-label={media.micOn ? 'Desligar microfone' : 'Ligar microfone'}
                  className={`flex-1 min-w-0 justify-center px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    media.micOn
                      ? media.pushToTalk && !media.pttActive
                        ? 'bg-amber-500/15 text-amber-800 dark:text-[#F5C75E] border-amber-500/50'
                        : 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
                      : 'bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  {media.busy === 'mic' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : media.micOn ? (
                    <Mic className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <MicOff className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>{media.micOn && media.pushToTalk ? 'PTT' : 'Mic'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => void media.toggleCam()}
                  disabled={media.busy === 'cam' || (!media.camOn && !media.canUseCam)}
                  aria-pressed={media.camOn}
                  title={!media.camOn && media.camBlockReason ? media.camBlockReason : undefined}
                  aria-label={media.camOn ? 'Desligar câmara' : 'Ligar câmara'}
                  className={`flex-1 min-w-0 justify-center px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap border transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    media.camOn
                      ? 'bg-[#7C5CFF] text-white border-[#7C5CFF] hover:bg-[#6B48F5]'
                      : 'bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  {media.busy === 'cam' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : media.camOn ? (
                    <Video className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <VideoOff className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span>Câmara</span>
                </button>
              </>
            )}

            {!localOnly && (
              <>
                <button
                  type="button"
                  onClick={media.toggleRaisedHand}
                  aria-pressed={media.raisedHand}
                  title={media.raisedHand ? 'Baixar a mão' : 'Levantar a mão'}
                  aria-label={media.raisedHand ? 'Baixar a mão' : 'Levantar a mão'}
                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                    media.raisedHand
                      ? 'bg-amber-400 text-slate-950 border-amber-400'
                      : 'bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  <Hand className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => media.setDeafened(!media.deafened)}
                  aria-pressed={media.deafened}
                  title={media.deafened ? 'Activar áudio da sala' : 'Silenciar áudio da sala'}
                  aria-label={media.deafened ? 'Activar áudio da sala' : 'Silenciar áudio da sala'}
                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer shrink-0 ${
                    media.deafened
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15 hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                >
                  {media.deafened ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
              </>
            )}
          </div>

          {media.micOn && media.pushToTalk && (
            <button
              type="button"
              onPointerDown={() => media.setPttPressed(true)}
              onPointerUp={() => media.setPttPressed(false)}
              onPointerLeave={() => media.setPttPressed(false)}
              onPointerCancel={() => media.setPttPressed(false)}
              onBlur={() => media.setPttPressed(false)}
              className={`w-full min-h-[38px] rounded-lg text-xs font-semibold border transition-colors select-none cursor-pointer flex items-center justify-center gap-1.5 ${
                media.pttActive
                  ? 'bg-emerald-600 text-white border-emerald-600'
                  : 'bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/15'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              {media.pttActive
                ? 'A falar… larga para silenciar'
                : `Segura para falar (${getPttKeyLabel(media.pushToTalkKey)})`}
            </button>
          )}

          {media.camOn && (
            <div className="pt-2 border-t border-slate-200/80 dark:border-white/10 flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => media.setMirrored(!media.mirrored)}
                aria-pressed={media.mirrored}
                className="px-2 py-1 rounded-md text-[11px] font-semibold border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FlipHorizontal2 className="w-3 h-3" />
                Espelhar
              </button>
              <button
                type="button"
                onClick={() => media.captureSnapshot(localVideoRef.current, 'ulevo-stop')}
                className="px-2 py-1 rounded-md text-[11px] font-semibold border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Camera className="w-3 h-3" />
                Foto
              </button>
              {media.videoInputs.length >= 2 && (
                <button
                  type="button"
                  onClick={() => void media.cycleCamera()}
                  title="Alternar câmara"
                  aria-label="Alternar câmara"
                  className="p-1 rounded-md border border-slate-200 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
                >
                  <SwitchCamera className="w-3.5 h-3.5" />
                </button>
              )}
              <label className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 ml-auto">
                <span className="sr-only">Filtro da câmara</span>
                <select
                  value={media.filter}
                  onChange={(e) => media.setFilter(e.target.value as CameraFilterId)}
                  aria-label="Filtro da câmara"
                  className="rounded-md border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] px-2 py-1 text-[11px] font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#7C5CFF]/50"
                >
                  {CAMERA_FILTERS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
