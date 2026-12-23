import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Hand,
  LayoutGrid,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Pin,
  PinOff,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Video,
  VideoOff,
  VolumeX,
} from 'lucide-react';
import type {
  CameraFilterId,
  MediaLayoutMode,
  RoomMediaPeerState,
  RoomPhase,
  RoomPlayer,
} from '../shared/gameTypes.ts';
import type { useRoomMedia } from '../hooks/useRoomMedia.ts';
import {
  CAMERA_FILTER_CLASS,
  describeConnectionState,
  getParticipantInitials,
} from '../lib/mediaConstants.ts';

export interface SpectatorBroadcastStageProps {
  media: ReturnType<typeof useRoomMedia>;
  myName: string;
  myPlayerId: string | null;
  players: RoomPlayer[];
  phase: RoomPhase;
  currentLetter: string;
  totalCategories: number;
  spectatorCount: number;
  isSpectator: boolean;
  onOpenManager: (tab?: 'devices' | 'audio' | 'stage') => void;
}

interface StageParticipant {
  id: string;
  name: string;
  isLocal: boolean;
  isSpectator: boolean;
  isHost: boolean;
  micOn: boolean;
  camOn: boolean;
  speaking: boolean;
  filter: CameraFilterId;
  mirrored: boolean;
  raisedHand: boolean;
  stream: MediaStream | null;
  locallyMuted: boolean;
}

const PROGRESS_WIDTH_STEPS = [
  'w-0',
  'w-[5%]',
  'w-[10%]',
  'w-[15%]',
  'w-[20%]',
  'w-[25%]',
  'w-[30%]',
  'w-[35%]',
  'w-[40%]',
  'w-[45%]',
  'w-[50%]',
  'w-[55%]',
  'w-[60%]',
  'w-[65%]',
  'w-[70%]',
  'w-[75%]',
  'w-[80%]',
  'w-[85%]',
  'w-[90%]',
  'w-[95%]',
  'w-full',
] as const;

function pctToWidthClass(pct: number): string {
  const idx = Math.max(0, Math.min(PROGRESS_WIDTH_STEPS.length - 1, Math.round(pct / 5)));
  return PROGRESS_WIDTH_STEPS[idx];
}

const BroadcastTile: React.FC<{
  item: StageParticipant;
  featured?: boolean;
  pinnedByUser?: boolean;
  pinnedByHost?: boolean;
  audioOnlyMode: boolean;
  connLabel?: string;
  onTogglePin: (id: string) => void;
}> = ({
  item,
  featured = false,
  pinnedByUser = false,
  pinnedByHost = false,
  audioOnlyMode,
  connLabel,
  onTogglePin,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const showVideo = item.camOn && (item.isLocal || !audioOnlyMode);
  const hasLiveVideo = Boolean(
    showVideo &&
      item.stream &&
      item.stream.getVideoTracks().some((t) => t.readyState === 'live' && (item.isLocal || !t.muted)),
  );

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (hasLiveVideo && item.stream) {
      if (el.srcObject !== item.stream) {
        el.srcObject = item.stream;
      }
      void el.play().catch(() => {});
    } else if (el.srcObject) {
      el.srcObject = null;
    }
  }, [hasLiveVideo, item.stream]);

  const roleTag = item.isHost
    ? 'Anfitrião'
    : item.isSpectator
      ? 'Comentador'
      : 'Jogador';

  return (
    <div
      className={`group relative rounded-xl overflow-hidden bg-slate-950 border transition-colors ${
        item.speaking
          ? 'border-emerald-400 ring-2 ring-emerald-400/55'
          : 'border-slate-800 dark:border-white/12'
      } ${featured ? 'aspect-video w-full' : 'aspect-video w-full'}`}
    >
      {hasLiveVideo && item.stream ? (
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${item.mirrored ? 'cam-mirror' : ''} ${
            CAMERA_FILTER_CLASS[item.filter] || 'cam-filter-none'
          }`}
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-slate-900 text-slate-200 p-3 text-center">
          <span
            className={`rounded-full font-display font-bold flex items-center justify-center ${
              item.speaking
                ? 'bg-emerald-500/25 text-emerald-200 ring-2 ring-emerald-400/70'
                : 'bg-white/10 text-slate-100'
            } ${featured ? 'w-16 h-16 text-lg' : 'w-11 h-11 text-sm'}`}
          >
            {getParticipantInitials(item.name)}
          </span>
          <span className="text-[11px] text-slate-400">
            {item.camOn && audioOnlyMode
              ? 'Vídeo pausado (só áudio)'
              : item.camOn && !hasLiveVideo
                ? connLabel && connLabel !== 'Ligado'
                  ? connLabel
                  : 'A ligar câmara…'
                : 'Apenas voz'}
          </span>
        </div>
      )}

      {item.speaking && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-xl border-2 border-emerald-400 animate-speaking-ring"
        />
      )}

      <div className="absolute top-2 right-2 flex items-center gap-1.5">
        {item.raisedHand && (
          <span
            title="Mão levantada"
            aria-label="Mão levantada"
            className="rounded-md bg-amber-400 text-slate-950 p-1 shadow-xs"
          >
            <Hand className="w-3 h-3" />
          </span>
        )}
        <button
          type="button"
          onClick={() => onTogglePin(item.id)}
          aria-pressed={pinnedByUser}
          title={pinnedByUser ? 'Soltar destaque local' : `Fixar ${item.name} em destaque`}
          aria-label={pinnedByUser ? `Soltar ${item.name}` : `Fixar ${item.name}`}
          className={`p-1.5 rounded-lg backdrop-blur-xs transition-opacity cursor-pointer focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C75E] ${
            pinnedByUser
              ? 'bg-amber-400 text-slate-950 opacity-100'
              : 'bg-black/60 text-white opacity-0 group-hover:opacity-100 hover:bg-black/80'
          }`}
        >
          {pinnedByUser ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
        </button>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-3 py-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className={`font-semibold text-white truncate ${featured ? 'text-sm' : 'text-xs'}`}>
            {item.name}
            {item.isLocal ? ' (Tu)' : ''}
          </p>
          <p className="text-[11px] text-white/80 truncate">
            {roleTag}
            {pinnedByHost ? ' · Realização' : pinnedByUser ? ' · Fixado' : ''}
            {item.speaking ? ' · A falar' : ''}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0 text-white">
          {item.locallyMuted && (
            <VolumeX className="w-3.5 h-3.5 text-rose-300" aria-label="Silenciado por ti" />
          )}
          {item.micOn ? (
            <Mic
              className={`w-3.5 h-3.5 ${item.speaking ? 'text-emerald-300' : 'text-white/90'}`}
              aria-label="Microfone ligado"
            />
          ) : (
            <MicOff className="w-3.5 h-3.5 text-rose-300" aria-label="Microfone desligado" />
          )}
          {!item.camOn && <VideoOff className="w-3.5 h-3.5 text-white/60" aria-label="Sem vídeo" />}
        </div>
      </div>
    </div>
  );
};

export const SpectatorBroadcastStage: React.FC<SpectatorBroadcastStageProps> = ({
  media,
  myName,
  myPlayerId,
  players,
  phase,
  currentLetter,
  totalCategories,
  spectatorCount,
  isSpectator,
  onOpenManager,
}) => {
  const [layout, setLayout] = useState<MediaLayoutMode>('auto');
  const [localPinId, setLocalPinId] = useState<string | null>(null);
  const [lastSpeakerId, setLastSpeakerId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const stageRef = useRef<HTMLElement | null>(null);

  const stageParticipants = useMemo<StageParticipant[]>(() => {
    const list: StageParticipant[] = [];
    const hostMap = new Map(players.map((p) => [p.id, p]));

    if (media.micOn || media.camOn) {
      const me = myPlayerId ? hostMap.get(myPlayerId) : null;
      list.push({
        id: myPlayerId || 'local',
        name: myName || me?.name || 'Tu',
        isLocal: true,
        isSpectator: Boolean(me?.isSpectator ?? isSpectator),
        isHost: Boolean(me?.isHost),
        micOn: media.micOn,
        camOn: media.camOn,
        speaking: media.speaking,
        filter: media.filter,
        mirrored: media.mirrored,
        raisedHand: media.raisedHand,
        stream: media.localStream,
        locallyMuted: false,
      });
    }

    for (const peer of Object.values(media.peerStates) as RoomMediaPeerState[]) {
      if (peer.playerId === myPlayerId) continue;
      if (!peer.micOn && !peer.camOn) continue;
      const info = hostMap.get(peer.playerId);
      list.push({
        id: peer.playerId,
        name: peer.playerName,
        isLocal: false,
        isSpectator: peer.isSpectator,
        isHost: Boolean(info?.isHost),
        micOn: peer.micOn,
        camOn: peer.camOn,
        speaking: peer.speaking,
        filter: peer.filter,
        mirrored: false,
        raisedHand: Boolean(peer.raisedHand),
        stream: media.remoteStreams[peer.playerId] || null,
        locallyMuted: Boolean(media.locallyMutedPeers[peer.playerId]),
      });
    }

    return list.sort((a, b) => {
      if (a.camOn !== b.camOn) return a.camOn ? -1 : 1;
      if (a.speaking !== b.speaking) return a.speaking ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [
    isSpectator,
    media.camOn,
    media.filter,
    media.localStream,
    media.locallyMutedPeers,
    media.micOn,
    media.mirrored,
    media.peerStates,
    media.raisedHand,
    media.remoteStreams,
    media.speaking,
    myName,
    myPlayerId,
    players,
  ]);

  useEffect(() => {
    const activeSpeaker = stageParticipants.find((p) => p.speaking);
    if (activeSpeaker && activeSpeaker.id !== lastSpeakerId) {
      setLastSpeakerId(activeSpeaker.id);
    }
  }, [lastSpeakerId, stageParticipants]);

  useEffect(() => {
    if (localPinId && !stageParticipants.some((p) => p.id === localPinId)) {
      setLocalPinId(null);
    }
  }, [localPinId, stageParticipants]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement && document.fullscreenElement === stageRef.current));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial inside restricted iframes
    }
  };

  const featuredId = useMemo(() => {
    if (stageParticipants.length === 0) return null;
    if (localPinId && stageParticipants.some((p) => p.id === localPinId)) return localPinId;
    if (
      media.policy.spotlightPlayerId &&
      stageParticipants.some((p) => p.id === media.policy.spotlightPlayerId)
    ) {
      return media.policy.spotlightPlayerId;
    }
    if (lastSpeakerId && stageParticipants.some((p) => p.id === lastSpeakerId)) {
      return lastSpeakerId;
    }
    return stageParticipants[0].id;
  }, [lastSpeakerId, localPinId, media.policy.spotlightPlayerId, stageParticipants]);

  const effectiveLayout: 'spotlight' | 'grid' =
    layout === 'grid'
      ? 'grid'
      : layout === 'spotlight'
        ? 'spotlight'
        : stageParticipants.length >= 3 || Boolean(localPinId || media.policy.spotlightPlayerId)
          ? 'spotlight'
          : 'grid';

  const featuredItem = stageParticipants.find((p) => p.id === featuredId) || stageParticipants[0];
  const secondaryItems = featuredItem
    ? stageParticipants.filter((p) => p.id !== featuredItem.id)
    : [];

  const camCount = stageParticipants.filter((p) => p.camOn).length;
  const micCount = stageParticipants.filter((p) => p.micOn).length;
  const competitors = useMemo(
    () =>
      players
        .filter((p) => !p.isSpectator)
        .sort((a, b) => (b.answeredCount ?? 0) - (a.answeredCount ?? 0) || b.score - a.score),
    [players],
  );

  const handleTogglePin = (id: string) => {
    setLocalPinId((prev) => (prev === id ? null : id));
  };

  return (
    <section
      ref={stageRef}
      aria-label="Palco de transmissão ao vivo"
      className={`rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 overflow-hidden ${
        isFullscreen ? 'p-6 flex flex-col justify-between bg-[#09090F] dark:bg-[#09090F]' : ''
      }`}
    >
      {/* Broadcast Toolbar */}
      <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Radio
              className={`w-4 h-4 shrink-0 ${
                stageParticipants.length > 0
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-400'
              }`}
            />
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-[#F7F4EE]">
              Transmissão ao Vivo
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-[#AAA8BB] mt-0.5 tabular-nums">
            {camCount} {camCount === 1 ? 'câmara' : 'câmaras'}
            <span aria-hidden="true"> · </span>
            {micCount} {micCount === 1 ? 'microfone' : 'microfones'}
            {spectatorCount > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                {spectatorCount} a assistir
              </>
            )}
            {media.audioOnlyMode && (
              <>
                <span aria-hidden="true"> · </span>
                Só áudio
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Disposição da transmissão"
            className="inline-flex rounded-lg bg-slate-100 dark:bg-[#0D0D16] p-0.5 border border-slate-200 dark:border-white/10"
          >
            {(
              [
                { id: 'auto', label: 'Automático' },
                { id: 'spotlight', label: 'Destaque' },
                { id: 'grid', label: 'Grelha' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={layout === opt.id}
                onClick={() => setLayout(opt.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1 ${
                  layout === opt.id
                    ? 'bg-white dark:bg-[#1B1B2E] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-[#AAA8BB]'
                }`}
              >
                {opt.id === 'grid' && <LayoutGrid className="w-3 h-3" />}
                {opt.id === 'auto' && <Sparkles className="w-3 h-3" />}
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onOpenManager(isSpectator ? 'stage' : 'devices')}
            className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Gerir
          </button>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            aria-label={isFullscreen ? 'Sair de ecrã inteiro' : 'Ver transmissão em ecrã inteiro'}
            title={isFullscreen ? 'Sair de ecrã inteiro' : 'Ecrã inteiro'}
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer shrink-0"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Video Stage */}
      <div className="p-4 sm:p-5 space-y-4">
        {stageParticipants.length === 0 ? (
          <div className="rounded-xl bg-slate-950/95 text-slate-200 px-6 py-10 text-center space-y-3">
            <div className="w-11 h-11 rounded-full bg-white/10 mx-auto flex items-center justify-center">
              <Video className="w-5 h-5 text-slate-300" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-semibold text-white">
                Nenhuma câmara ou microfone activo neste momento
              </p>
              <p className="text-xs text-slate-400 leading-relaxed">
                Assim que os jogadores ou comentadores ligarem a câmara ou o microfone, o vídeo e o som aparecem aqui automaticamente.
              </p>
            </div>
            {isSpectator && (
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                {media.isOnStage ? (
                  <button
                    type="button"
                    onClick={() => void media.toggleMic()}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Mic className="w-3.5 h-3.5" />
                    Entrar como comentador
                  </button>
                ) : media.policy.spectatorStageMode === 'request_approval' ? (
                  <button
                    type="button"
                    onClick={media.toggleStageRequest}
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                      media.hasRequestedStage
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-[#7C5CFF] hover:bg-[#6B48F5] text-white'
                    }`}
                  >
                    <Hand className="w-3.5 h-3.5" />
                    {media.hasRequestedStage ? 'Pedido de palco enviado' : 'Pedir acesso ao palco'}
                  </button>
                ) : (
                  <span className="text-xs text-slate-400">
                    O anfitrião definiu esta transmissão como só de escuta.
                  </span>
                )}
              </div>
            )}
          </div>
        ) : effectiveLayout === 'spotlight' && featuredItem ? (
          <div className="space-y-3">
            <BroadcastTile
              item={featuredItem}
              featured
              pinnedByUser={localPinId === featuredItem.id}
              pinnedByHost={!localPinId && media.policy.spotlightPlayerId === featuredItem.id}
              audioOnlyMode={media.audioOnlyMode}
              connLabel={
                featuredItem.isLocal
                  ? undefined
                  : describeConnectionState(media.peerConnStates[featuredItem.id]).label
              }
              onTogglePin={handleTogglePin}
            />
            {secondaryItems.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {secondaryItems.map((item) => (
                  <BroadcastTile
                    key={item.id}
                    item={item}
                    pinnedByUser={localPinId === item.id}
                    pinnedByHost={media.policy.spotlightPlayerId === item.id}
                    audioOnlyMode={media.audioOnlyMode}
                    connLabel={
                      item.isLocal
                        ? undefined
                        : describeConnectionState(media.peerConnStates[item.id]).label
                    }
                    onTogglePin={handleTogglePin}
                  />
                ))}
              </div>
            )}
          </div>
        ) : (
          <div
            className={`grid gap-3 ${
              stageParticipants.length === 1
                ? 'grid-cols-1 max-w-2xl mx-auto'
                : 'grid-cols-1 sm:grid-cols-2'
            }`}
          >
            {stageParticipants.map((item) => (
              <BroadcastTile
                key={item.id}
                item={item}
                pinnedByUser={localPinId === item.id}
                pinnedByHost={media.policy.spotlightPlayerId === item.id}
                audioOnlyMode={media.audioOnlyMode}
                connLabel={
                  item.isLocal
                    ? undefined
                    : describeConnectionState(media.peerConnStates[item.id]).label
                }
                onTogglePin={handleTogglePin}
              />
            ))}
          </div>
        )}

        {/* Live round progress strip for spectators during playing */}
        {phase === 'playing' && competitors.length > 0 && (
          <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-100">
                Ritmo da ronda · Letra {currentLetter}
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                {totalCategories} categorias
              </span>
            </div>
            <div className="grid sm:grid-cols-2 gap-x-6 gap-y-2.5">
              {competitors.map((p) => {
                const answered = p.answeredCount ?? 0;
                const pct = totalCategories > 0 ? Math.round((answered / totalCategories) * 100) : 0;
                const peer = p.id === myPlayerId
                  ? { micOn: media.micOn, camOn: media.camOn, speaking: media.speaking }
                  : media.peerStates[p.id];
                return (
                  <div key={p.id} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-900 dark:text-[#F7F4EE] truncate flex items-center gap-1.5">
                        <span className="truncate">{p.name}</span>
                        {peer?.micOn && (
                          <Mic
                            className={`w-3 h-3 shrink-0 ${
                              peer.speaking ? 'text-emerald-500' : 'text-slate-400'
                            }`}
                            aria-hidden="true"
                          />
                        )}
                        {peer?.camOn && (
                          <Video className="w-3 h-3 shrink-0 text-[#7C5CFF]" aria-hidden="true" />
                        )}
                      </span>
                      <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-[#AAA8BB] shrink-0">
                        {answered}/{totalCategories} · {p.score} pts
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-transform duration-200 ${
                          pct >= 75 ? 'bg-amber-500' : 'bg-[#7C5CFF]'
                        } ${pctToWidthClass(pct)}`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
