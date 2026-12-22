import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type {
  AudioProcessingSettings,
  CameraFilterId,
  PushToTalkKey,
  RoomMediaCommandEvent,
  RoomMediaModerationAction,
  RoomMediaPeerState,
  RoomMediaPolicy,
  RtcPeerConnectionState,
  RtcSignalKind,
  SpectatorStageMode,
  VideoQualityId,
} from '../shared/gameTypes.ts';
import { playCameraShutterSound, playMicToggleSound, triggerHaptic } from '../lib/soundFx.ts';
import {
  CAMERA_FILTERS,
  DEFAULT_ROOM_MEDIA_POLICY,
  MEDIA_PREFS_STORAGE_KEY,
  type SavedMediaPrefs,
  VIDEO_QUALITY_PRESETS,
  parseSavedMediaPrefs,
} from '../lib/mediaConstants.ts';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const MAX_ACTIVE_RTC_PEERS = 12;

interface PeerEntry {
  pc: RTCPeerConnection;
  makingOffer: boolean;
  ignoreOffer: boolean;
  pendingIce: RTCIceCandidateInit[];
  restartAttempts: number;
  disconnectTimer: ReturnType<typeof setTimeout> | null;
}

export interface LocalTrackInfo {
  micLabel: string | null;
  camLabel: string | null;
  width: number | null;
  height: number | null;
  frameRate: number | null;
}

export interface UseRoomMediaOptions {
  socket: Socket | null;
  roomCode: string | null;
  myPlayerId: string | null;
  enabled: boolean;
  isHost?: boolean;
  isSpectator?: boolean;
  onNotify?: (msg: string) => void;
}

function loadSavedPrefs(): SavedMediaPrefs {
  if (typeof window === 'undefined') return parseSavedMediaPrefs(null);
  try {
    const raw = window.localStorage.getItem(MEDIA_PREFS_STORAGE_KEY);
    if (!raw) return parseSavedMediaPrefs(null);
    return parseSavedMediaPrefs(JSON.parse(raw));
  } catch {
    return parseSavedMediaPrefs(null);
  }
}

function savePrefs(prefs: SavedMediaPrefs): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MEDIA_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function isEditableElement(el: EventTarget | null): boolean {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return Boolean(el.closest('[contenteditable="true"]'));
}

function describeMediaError(err: unknown, kind: 'mic' | 'cam'): string {
  const label = kind === 'mic' ? 'microfone' : 'câmara';
  const name = err instanceof Error ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return `Permissão de ${label} negada. Autoriza o acesso nas definições do navegador.`;
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return `Nenhum(a) ${label} encontrado(a) neste dispositivo.`;
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return `O(a) ${label} está a ser utilizado(a) por outra aplicação.`;
  }
  if (name === 'OverconstrainedError') {
    return `O(a) ${label} seleccionado(a) não suporta esta resolução ou está indisponível.`;
  }
  return `Não foi possível activar o(a) ${label} neste dispositivo.`;
}

function sanitizePolicy(raw: unknown): RoomMediaPolicy {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_ROOM_MEDIA_POLICY };
  }
  const obj = raw as Record<string, unknown>;
  const strList = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((item): item is string => typeof item === 'string').slice(0, 64) : [];
  const rawMode = obj.spectatorStageMode;
  const spectatorStageMode: SpectatorStageMode =
    rawMode === 'listen_only' || rawMode === 'request_approval' || rawMode === 'open'
      ? rawMode
      : 'request_approval';

  return {
    allowPlayersMic: typeof obj.allowPlayersMic === 'boolean' ? obj.allowPlayersMic : true,
    allowPlayersCam: typeof obj.allowPlayersCam === 'boolean' ? obj.allowPlayersCam : true,
    spectatorStageMode,
    spectatorsCanCam: typeof obj.spectatorsCanCam === 'boolean' ? obj.spectatorsCanCam : false,
    spotlightPlayerId: typeof obj.spotlightPlayerId === 'string' ? obj.spotlightPlayerId : null,
    approvedSpectatorIds: strList(obj.approvedSpectatorIds),
    stageRequestIds: strList(obj.stageRequestIds),
    mutedByHostIds: strList(obj.mutedByHostIds),
    camBlockedByHostIds: strList(obj.camBlockedByHostIds),
  };
}

export function useRoomMedia({
  socket,
  roomCode,
  myPlayerId,
  enabled,
  isHost = false,
  isSpectator = false,
  onNotify,
}: UseRoomMediaOptions) {
  const initialPrefsRef = useRef<SavedMediaPrefs | null>(null);
  if (initialPrefsRef.current === null) {
    initialPrefsRef.current = loadSavedPrefs();
  }
  const initial = initialPrefsRef.current;

  const [micOn, setMicOn] = useState(false);
  const [camOn, setCamOn] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [filter, setFilterState] = useState<CameraFilterId>(initial.filter);
  const [mirrored, setMirroredState] = useState<boolean>(initial.mirrored);
  const [videoQuality, setVideoQualityState] = useState<VideoQualityId>(initial.videoQuality);
  const [audioSettings, setAudioSettingsState] = useState<AudioProcessingSettings>(initial.audioSettings);
  const [micSensitivity, setMicSensitivityState] = useState<number>(initial.micSensitivity);
  const [pushToTalk, setPushToTalkState] = useState<boolean>(initial.pushToTalk);
  const [pushToTalkKey, setPushToTalkKeyState] = useState<PushToTalkKey>(initial.pushToTalkKey);
  const [pttActive, setPttActive] = useState(false);
  const [audioOnlyMode, setAudioOnlyModeState] = useState<boolean>(initial.audioOnlyMode);
  const [deafened, setDeafened] = useState(false);
  const [raisedHand, setRaisedHand] = useState(false);
  const [busy, setBusy] = useState<'mic' | 'cam' | 'device' | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [localTrackInfo, setLocalTrackInfo] = useState<LocalTrackInfo>({
    micLabel: null,
    camLabel: null,
    width: null,
    height: null,
    frameRate: null,
  });

  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [videoInputs, setVideoInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicIdState] = useState<string>(initial.selectedMicId);
  const [selectedCamId, setSelectedCamIdState] = useState<string>(initial.selectedCamId);
  const [selectedSpeakerId, setSelectedSpeakerIdState] = useState<string>(initial.selectedSpeakerId);

  const [peerStates, setPeerStates] = useState<Record<string, RoomMediaPeerState>>({});
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [peerConnStates, setPeerConnStates] = useState<Record<string, RtcPeerConnectionState>>({});
  const [peerVolumes, setPeerVolumes] = useState<Record<string, number>>({});
  const [locallyMutedPeers, setLocallyMutedPeers] = useState<Record<string, boolean>>({});
  const [policy, setPolicy] = useState<RoomMediaPolicy>({ ...DEFAULT_ROOM_MEDIA_POLICY });

  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamsRef = useRef<Record<string, MediaStream>>({});
  const peerStatesRef = useRef<Record<string, RoomMediaPeerState>>({});
  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const micOnRef = useRef(false);
  const camOnRef = useRef(false);
  const speakingRef = useRef(false);
  const filterRef = useRef<CameraFilterId>(initial.filter);
  const videoQualityRef = useRef<VideoQualityId>(initial.videoQuality);
  const audioSettingsRef = useRef<AudioProcessingSettings>(initial.audioSettings);
  const micSensitivityRef = useRef<number>(initial.micSensitivity);
  const pushToTalkRef = useRef<boolean>(initial.pushToTalk);
  const pushToTalkKeyRef = useRef<PushToTalkKey>(initial.pushToTalkKey);
  const pttActiveRef = useRef(false);
  const audioOnlyModeRef = useRef<boolean>(initial.audioOnlyMode);
  const raisedHandRef = useRef(false);
  const selectedMicIdRef = useRef<string>(initial.selectedMicId);
  const selectedCamIdRef = useRef<string>(initial.selectedCamId);
  const facingModeRef = useRef<'user' | 'environment'>('user');
  const lastSpeakingEmitRef = useRef(0);
  const myPlayerIdRef = useRef<string | null>(myPlayerId);
  const roomCodeRef = useRef<string | null>(roomCode);
  const socketRef = useRef<Socket | null>(socket);
  const onNotifyRef = useRef(onNotify);
  const prefsRef = useRef<SavedMediaPrefs>(initial);
  const analyserCtxRef = useRef<AudioContext | null>(null);
  const analyserRafRef = useRef<number | null>(null);

  const mediaSupported =
    typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
  const isSecure = typeof window === 'undefined' ? true : window.isSecureContext !== false;
  const canSelectSpeaker =
    typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype;

  useEffect(() => {
    myPlayerIdRef.current = myPlayerId;
  }, [myPlayerId]);

  useEffect(() => {
    roomCodeRef.current = roomCode;
  }, [roomCode]);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  const persistPrefPatch = useCallback((patch: Partial<SavedMediaPrefs>) => {
    const next: SavedMediaPrefs = { ...prefsRef.current, ...patch };
    prefsRef.current = next;
    savePrefs(next);
  }, []);

  const syncLocalTrackInfo = useCallback((stream: MediaStream | null) => {
    const audioTrack = stream?.getAudioTracks()[0] || null;
    const videoTrack = stream?.getVideoTracks()[0] || null;
    const vSettings = videoTrack?.getSettings?.() || {};
    setLocalTrackInfo({
      micLabel: audioTrack?.label ? audioTrack.label.trim() : null,
      camLabel: videoTrack?.label ? videoTrack.label.trim() : null,
      width: typeof vSettings.width === 'number' ? vSettings.width : null,
      height: typeof vSettings.height === 'number' ? vSettings.height : null,
      frameRate: typeof vSettings.frameRate === 'number' ? Math.round(vSettings.frameRate) : null,
    });
  }, []);

  const refreshDevices = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      setAudioInputs(devices.filter((d) => d.kind === 'audioinput'));
      setVideoInputs(devices.filter((d) => d.kind === 'videoinput'));
      setAudioOutputs(devices.filter((d) => d.kind === 'audiooutput'));
    } catch {
      // Ignore enumerateDevices restrictions
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refreshDevices();
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!md?.addEventListener) return;
    const onChange = () => {
      void refreshDevices();
    };
    md.addEventListener('devicechange', onChange);
    return () => {
      md.removeEventListener('devicechange', onChange);
    };
  }, [enabled, refreshDevices]);

  const permissions = useMemo(() => {
    const isMultiplayer = Boolean(socket && roomCode && myPlayerId);
    if (!isMultiplayer) {
      return {
        isOnStage: true,
        hasRequestedStage: false,
        isMutedByHost: false,
        isCamBlockedByHost: false,
        canUseMic: true,
        canUseCam: true,
        micBlockReason: null as string | null,
        camBlockReason: null as string | null,
      };
    }

    const mutedByHost = !isHost && Boolean(myPlayerId && policy.mutedByHostIds.includes(myPlayerId));
    const camBlockedByHost =
      !isHost && Boolean(myPlayerId && policy.camBlockedByHostIds.includes(myPlayerId));
    const hasRequestedStage = Boolean(myPlayerId && policy.stageRequestIds.includes(myPlayerId));

    if (isSpectator) {
      const isOnStage =
        policy.spectatorStageMode === 'open' ||
        (policy.spectatorStageMode === 'request_approval' &&
          Boolean(myPlayerId && policy.approvedSpectatorIds.includes(myPlayerId)));
      let canUseMic = isOnStage && !mutedByHost;
      let micBlockReason: string | null = null;
      if (mutedByHost) {
        canUseMic = false;
        micBlockReason = 'O anfitrião silenciou o teu microfone.';
      } else if (policy.spectatorStageMode === 'listen_only') {
        canUseMic = false;
        micBlockReason = 'Transmissão em modo só de escuta.';
      } else if (!isOnStage) {
        canUseMic = false;
        micBlockReason = 'Pede acesso ao palco para falar.';
      }

      let canUseCam = isOnStage && policy.spectatorsCanCam && !camBlockedByHost;
      let camBlockReason: string | null = null;
      if (camBlockedByHost) {
        canUseCam = false;
        camBlockReason = 'O anfitrião bloqueou a tua câmara.';
      } else if (policy.spectatorStageMode === 'listen_only') {
        canUseCam = false;
        camBlockReason = 'Transmissão em modo só de escuta.';
      } else if (!isOnStage) {
        canUseCam = false;
        camBlockReason = 'Pede acesso ao palco para usar câmara.';
      } else if (!policy.spectatorsCanCam) {
        canUseCam = false;
        camBlockReason = 'Câmara desactivada para espectadores.';
      }

      return {
        isOnStage,
        hasRequestedStage,
        isMutedByHost: mutedByHost,
        isCamBlockedByHost: camBlockedByHost,
        canUseMic,
        canUseCam,
        micBlockReason,
        camBlockReason,
      };
    }

    let canUseMic = (isHost || policy.allowPlayersMic) && !mutedByHost;
    let micBlockReason: string | null = null;
    if (mutedByHost) {
      canUseMic = false;
      micBlockReason = 'O anfitrião silenciou o teu microfone.';
    } else if (!isHost && !policy.allowPlayersMic) {
      canUseMic = false;
      micBlockReason = 'Microfones desactivados pelo anfitrião.';
    }

    let canUseCam = (isHost || policy.allowPlayersCam) && !camBlockedByHost;
    let camBlockReason: string | null = null;
    if (camBlockedByHost) {
      canUseCam = false;
      camBlockReason = 'O anfitrião bloqueou a tua câmara.';
    } else if (!isHost && !policy.allowPlayersCam) {
      canUseCam = false;
      camBlockReason = 'Câmaras desactivadas pelo anfitrião.';
    }

    return {
      isOnStage: true,
      hasRequestedStage: false,
      isMutedByHost: mutedByHost,
      isCamBlockedByHost: camBlockedByHost,
      canUseMic,
      canUseCam,
      micBlockReason,
      camBlockReason,
    };
  }, [isHost, isSpectator, myPlayerId, policy, roomCode, socket]);

  const permissionsRef = useRef(permissions);
  useEffect(() => {
    permissionsRef.current = permissions;
  }, [permissions]);

  const emitMediaState = useCallback(
    (
      patch?: Partial<{
        micOn: boolean;
        camOn: boolean;
        speaking: boolean;
        filter: CameraFilterId;
        raisedHand: boolean;
        quality: VideoQualityId;
      }>,
      withAck = false,
    ): Promise<{ ok: boolean; error?: string }> => {
      const sock = socketRef.current;
      if (!sock || !roomCodeRef.current || !myPlayerIdRef.current) {
        return Promise.resolve({ ok: true });
      }
      const nextMic = patch?.micOn ?? micOnRef.current;
      const nextCam = patch?.camOn ?? camOnRef.current;
      const canSpeakNow = nextMic && (!pushToTalkRef.current || pttActiveRef.current);
      const nextSpeaking = canSpeakNow ? (patch?.speaking ?? speakingRef.current) : false;
      const nextFilter = patch?.filter ?? filterRef.current;
      const nextHand = patch?.raisedHand ?? raisedHandRef.current;
      const nextQuality = patch?.quality ?? videoQualityRef.current;

      const payload = {
        micOn: nextMic,
        camOn: nextCam,
        speaking: nextSpeaking,
        filter: nextFilter,
        raisedHand: nextHand,
        quality: nextQuality,
      };

      if (!withAck) {
        sock.emit('media:state', payload);
        return Promise.resolve({ ok: true });
      }

      return new Promise((resolve) => {
        sock.emit('media:state', payload, (res?: { ok?: boolean; error?: string }) => {
          resolve({ ok: Boolean(res?.ok), error: res?.error });
        });
      });
    },
    [],
  );

  const stopVoiceAnalyser = useCallback(() => {
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (analyserCtxRef.current) {
      void analyserCtxRef.current.close().catch(() => {});
      analyserCtxRef.current = null;
    }
    setAudioLevel(0);
    if (speakingRef.current) {
      speakingRef.current = false;
      setSpeaking(false);
    }
  }, []);

  const startVoiceAnalyser = useCallback(
    (stream: MediaStream) => {
      stopVoiceAnalyser();
      const audioTrack = stream.getAudioTracks()[0];
      if (!audioTrack || typeof window === 'undefined') return;
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      try {
        const ctx = new Ctor();
        const source = ctx.createMediaStreamSource(new MediaStream([audioTrack]));
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.62;
        source.connect(analyser);
        analyserCtxRef.current = ctx;

        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (!analyserCtxRef.current) return;
          const transmitting = micOnRef.current && (!pushToTalkRef.current || pttActiveRef.current);
          if (!micOnRef.current) {
            setAudioLevel(0);
            if (speakingRef.current) {
              speakingRef.current = false;
              setSpeaking(false);
              void emitMediaState({ speaking: false });
            }
          } else {
            analyser.getByteFrequencyData(data);
            let sum = 0;
            for (let i = 0; i < data.length; i += 1) sum += data[i];
            const avg = sum / data.length;
            const level = Math.min(100, Math.round(avg * 2.1));
            setAudioLevel(transmitting ? level : 0);

            const highThreshold = micSensitivityRef.current;
            const lowThreshold = Math.max(6, Math.round(highThreshold * 0.62));
            const nowSpeaking =
              transmitting && (speakingRef.current ? level >= lowThreshold : level >= highThreshold);
            const now = Date.now();
            if (nowSpeaking !== speakingRef.current && now - lastSpeakingEmitRef.current >= 160) {
              speakingRef.current = nowSpeaking;
              lastSpeakingEmitRef.current = now;
              setSpeaking(nowSpeaking);
              void emitMediaState({ speaking: nowSpeaking });
            }
          }
          analyserRafRef.current = requestAnimationFrame(tick);
        };
        analyserRafRef.current = requestAnimationFrame(tick);
      } catch {
        // Ignore audio meter setup failure
      }
    },
    [emitMediaState, stopVoiceAnalyser],
  );

  const applyMicTrackEnabled = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const enabledNow = micOnRef.current && (!pushToTalkRef.current || pttActiveRef.current);
    for (const track of stream.getAudioTracks()) {
      track.enabled = enabledNow;
    }
    if (!enabledNow && speakingRef.current) {
      speakingRef.current = false;
      setSpeaking(false);
      void emitMediaState({ speaking: false });
    }
  }, [emitMediaState]);

  const applyVideoSenderBitrate = useCallback(
    async (sender: RTCRtpSender, quality: VideoQualityId) => {
      if (sender.track?.kind !== 'video' || typeof sender.getParameters !== 'function') return;
      try {
        const preset = VIDEO_QUALITY_PRESETS[quality];
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        params.encodings[0].maxBitrate = preset.maxBitrate;
        params.encodings[0].maxFramerate = preset.frameRate;
        await sender.setParameters(params);
      } catch {
        // Some browsers reject setParameters before negotiation completes
      }
    },
    [],
  );

  const closePeer = useCallback((peerId: string) => {
    const entry = peersRef.current.get(peerId);
    if (entry) {
      if (entry.disconnectTimer) {
        clearTimeout(entry.disconnectTimer);
        entry.disconnectTimer = null;
      }
      try {
        entry.pc.onicecandidate = null;
        entry.pc.ontrack = null;
        entry.pc.onnegotiationneeded = null;
        entry.pc.onconnectionstatechange = null;
        entry.pc.oniceconnectionstatechange = null;
        entry.pc.close();
      } catch {
        // Ignore close races
      }
      peersRef.current.delete(peerId);
    }
    setRemoteStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      remoteStreamsRef.current = next;
      return next;
    });
    setPeerConnStates((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }, []);

  const syncTracksToPeer = useCallback(
    async (pc: RTCPeerConnection) => {
      if (pc.signalingState === 'closed') return;
      const stream = localStreamRef.current;
      const desiredTracks = stream ? stream.getTracks() : [];

      for (const sender of pc.getSenders()) {
        if (sender.track && !desiredTracks.some((t) => t.id === sender.track?.id)) {
          try {
            const transceiver = pc.getTransceivers().find((tr) => tr.sender === sender);
            if (transceiver && (transceiver.direction === 'sendrecv' || transceiver.direction === 'sendonly')) {
              await sender.replaceTrack(null);
              transceiver.direction = transceiver.direction === 'sendrecv' ? 'recvonly' : 'inactive';
            } else {
              pc.removeTrack(sender);
            }
          } catch {
            // Ignore removeTrack race
          }
        }
      }

      if (stream) {
        for (const track of desiredTracks) {
          if (pc.getSenders().some((s) => s.track?.id === track.id)) continue;
          try {
            const reusable = pc.getTransceivers().find(
              (tr) =>
                tr.direction !== 'stopped' &&
                tr.currentDirection !== 'stopped' &&
                tr.sender.track === null &&
                tr.receiver.track?.kind === track.kind,
            );
            let sender: RTCRtpSender;
            if (reusable && typeof reusable.sender.replaceTrack === 'function') {
              await reusable.sender.replaceTrack(track);
              if (typeof reusable.sender.setStreams === 'function') {
                reusable.sender.setStreams(stream);
              }
              reusable.direction = 'sendrecv';
              sender = reusable.sender;
            } else {
              sender = pc.addTrack(track, stream);
            }
            if (track.kind === 'video') {
              void applyVideoSenderBitrate(sender, videoQualityRef.current);
            }
          } catch {
            // Ignore addTrack race
          }
        }
      }
    },
    [applyVideoSenderBitrate],
  );

  const sendOfferToPeer = useCallback(async (peerId: string, entry: PeerEntry, iceRestart = false) => {
    if (!socketRef.current || !roomCodeRef.current) return;
    if (entry.makingOffer || entry.pc.signalingState !== 'stable') return;
    try {
      entry.makingOffer = true;
      const offer = await entry.pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
      if (entry.pc.signalingState !== 'stable') return;
      await entry.pc.setLocalDescription(offer);
      socketRef.current.emit('rtc:signal', {
        targetPlayerId: peerId,
        kind: 'offer' as RtcSignalKind,
        data: { type: offer.type, sdp: offer.sdp },
      });
    } catch {
      // Ignore transient negotiation race
    } finally {
      entry.makingOffer = false;
    }
  }, []);

  const ensurePeerConnection = useCallback(
    (peerId: string, attachLocalTracks = true): PeerEntry | null => {
      if (!myPlayerIdRef.current || peerId === myPlayerIdRef.current) return null;
      if (typeof RTCPeerConnection === 'undefined') return null;

      const existing = peersRef.current.get(peerId);
      if (existing) return existing;
      if (peersRef.current.size >= MAX_ACTIVE_RTC_PEERS) return null;

      const pc = new RTCPeerConnection({
        iceServers: ICE_SERVERS,
        iceCandidatePoolSize: 2,
        bundlePolicy: 'max-bundle',
      });
      const entry: PeerEntry = {
        pc,
        makingOffer: false,
        ignoreOffer: false,
        pendingIce: [],
        restartAttempts: 0,
        disconnectTimer: null,
      };
      peersRef.current.set(peerId, entry);
      setPeerConnStates((prev) => ({ ...prev, [peerId]: 'connecting' }));

      pc.onicecandidate = (ev) => {
        if (ev.candidate && socketRef.current && roomCodeRef.current) {
          socketRef.current.emit('rtc:signal', {
            targetPlayerId: peerId,
            kind: 'ice' as RtcSignalKind,
            data: ev.candidate.toJSON(),
          });
        }
      };

      const publishRemoteStream = () => {
        const tracks = pc
          .getReceivers()
          .map((r) => r.track)
          .filter((t): t is MediaStreamTrack => Boolean(t && t.readyState !== 'ended'));
        if (tracks.length === 0) return;
        for (const t of tracks) {
          if (t.kind === 'video') {
            t.enabled = !audioOnlyModeRef.current;
          }
        }
        const fresh = new MediaStream(tracks);
        setRemoteStreams((prev) => {
          const next = { ...prev, [peerId]: fresh };
          remoteStreamsRef.current = next;
          return next;
        });
      };

      pc.ontrack = (ev) => {
        if (ev.track.kind === 'video') {
          ev.track.enabled = !audioOnlyModeRef.current;
        }
        ev.track.onended = publishRemoteStream;
        ev.track.onunmute = publishRemoteStream;
        ev.track.onmute = publishRemoteStream;
        const byId = new Map<string, MediaStreamTrack>();
        for (const r of pc.getReceivers()) {
          if (r.track && r.track.readyState !== 'ended') {
            byId.set(r.track.id, r.track);
          }
        }
        const base = ev.streams?.[0];
        if (base) {
          for (const t of base.getTracks()) {
            if (t.readyState !== 'ended') byId.set(t.id, t);
          }
        }
        if (ev.track.readyState !== 'ended') {
          byId.set(ev.track.id, ev.track);
        }
        const tracks = Array.from(byId.values());
        for (const t of tracks) {
          if (t.kind === 'video') t.enabled = !audioOnlyModeRef.current;
        }
        if (tracks.length > 0) {
          const fresh = new MediaStream(tracks);
          setRemoteStreams((prev) => {
            const next = { ...prev, [peerId]: fresh };
            remoteStreamsRef.current = next;
            return next;
          });
        }
      };

      pc.onnegotiationneeded = () => {
        void sendOfferToPeer(peerId, entry, false);
      };

      const handleConnState = () => {
        const state = (pc.connectionState || 'new') as RtcPeerConnectionState;
        setPeerConnStates((prev) => (prev[peerId] === state ? prev : { ...prev, [peerId]: state }));

        if (state === 'connected') {
          entry.restartAttempts = 0;
          if (entry.disconnectTimer) {
            clearTimeout(entry.disconnectTimer);
            entry.disconnectTimer = null;
          }
          for (const sender of pc.getSenders()) {
            if (sender.track?.kind === 'video') {
              void applyVideoSenderBitrate(sender, videoQualityRef.current);
            }
          }
          return;
        }

        if (state === 'disconnected') {
          if (!entry.disconnectTimer) {
            entry.disconnectTimer = setTimeout(() => {
              entry.disconnectTimer = null;
              if (
                peersRef.current.get(peerId) === entry &&
                entry.pc.connectionState === 'disconnected' &&
                entry.restartAttempts < 2
              ) {
                entry.restartAttempts += 1;
                void sendOfferToPeer(peerId, entry, true);
              }
            }, 4000);
          }
          return;
        }

        if (state === 'failed') {
          if (entry.restartAttempts < 1) {
            entry.restartAttempts += 1;
            setPeerConnStates((prev) => ({ ...prev, [peerId]: 'connecting' }));
            void sendOfferToPeer(peerId, entry, true);
          } else {
            setPeerConnStates((prev) => ({ ...prev, [peerId]: 'failed' }));
          }
          return;
        }

        if (state === 'closed') {
          closePeer(peerId);
        }
      };

      pc.onconnectionstatechange = handleConnState;
      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'failed') {
          handleConnState();
        }
      };

      if (attachLocalTracks) {
        void syncTracksToPeer(pc);
      }
      return entry;
    },
    [applyVideoSenderBitrate, closePeer, sendOfferToPeer, syncTracksToPeer],
  );

  const renegotiateAll = useCallback(() => {
    for (const [peerId, entry] of peersRef.current.entries()) {
      void (async () => {
        await syncTracksToPeer(entry.pc);
        if (entry.pc.signalingState === 'stable') {
          await sendOfferToPeer(peerId, entry, false);
        }
      })();
    }
  }, [sendOfferToPeer, syncTracksToPeer]);

  const replaceTrackOnAllPeers = useCallback(
    async (kind: 'audio' | 'video', newTrack: MediaStreamTrack): Promise<void> => {
      let needsRenegotiation = false;
      for (const entry of peersRef.current.values()) {
        const sender = entry.pc.getSenders().find((s) => s.track?.kind === kind);
        if (sender && typeof sender.replaceTrack === 'function') {
          try {
            await sender.replaceTrack(newTrack);
            if (kind === 'video') {
              await applyVideoSenderBitrate(sender, videoQualityRef.current);
            }
          } catch {
            needsRenegotiation = true;
          }
        } else {
          needsRenegotiation = true;
        }
      }
      if (needsRenegotiation) {
        renegotiateAll();
      }
    },
    [applyVideoSenderBitrate, renegotiateAll],
  );

  const stopAudioTracksLocally = useCallback(
    (notifyServer: boolean) => {
      const stream = localStreamRef.current;
      if (stream) {
        for (const track of stream.getAudioTracks()) {
          track.onended = null;
          track.enabled = false;
          track.stop();
          stream.removeTrack(track);
        }
        if (stream.getTracks().length === 0) {
          localStreamRef.current = null;
          setLocalStream(null);
          syncLocalTrackInfo(null);
        } else {
          const fresh = new MediaStream(stream.getTracks());
          localStreamRef.current = fresh;
          setLocalStream(fresh);
          syncLocalTrackInfo(fresh);
        }
      }
      stopVoiceAnalyser();
      micOnRef.current = false;
      pttActiveRef.current = false;
      setMicOn(false);
      setPttActive(false);
      if (notifyServer) {
        void emitMediaState({ micOn: false, speaking: false });
      }
      renegotiateAll();
    },
    [emitMediaState, renegotiateAll, stopVoiceAnalyser, syncLocalTrackInfo],
  );

  const stopVideoTracksLocally = useCallback(
    (notifyServer: boolean) => {
      const stream = localStreamRef.current;
      if (stream) {
        for (const track of stream.getVideoTracks()) {
          track.onended = null;
          track.enabled = false;
          track.stop();
          stream.removeTrack(track);
        }
        if (stream.getTracks().length === 0) {
          localStreamRef.current = null;
          setLocalStream(null);
          syncLocalTrackInfo(null);
        } else {
          const fresh = new MediaStream(stream.getTracks());
          localStreamRef.current = fresh;
          setLocalStream(fresh);
          syncLocalTrackInfo(fresh);
        }
      }
      camOnRef.current = false;
      setCamOn(false);
      if (notifyServer) {
        void emitMediaState({ camOn: false });
      }
      renegotiateAll();
    },
    [emitMediaState, renegotiateAll, syncLocalTrackInfo],
  );

  const stopAllMedia = useCallback(
    (notifyServer = true) => {
      stopVoiceAnalyser();
      const stream = localStreamRef.current;
      if (stream) {
        for (const track of stream.getTracks()) {
          try {
            track.onended = null;
            track.stop();
          } catch {
            // Ignore
          }
        }
        localStreamRef.current = null;
      }
      setLocalStream(null);
      syncLocalTrackInfo(null);
      micOnRef.current = false;
      camOnRef.current = false;
      raisedHandRef.current = false;
      pttActiveRef.current = false;
      setMicOn(false);
      setCamOn(false);
      setRaisedHand(false);
      setPttActive(false);
      for (const peerId of Array.from(peersRef.current.keys())) {
        closePeer(peerId);
      }
      if (notifyServer) {
        void emitMediaState({ micOn: false, camOn: false, speaking: false, raisedHand: false });
      }
    },
    [closePeer, emitMediaState, stopVoiceAnalyser, syncLocalTrackInfo],
  );

  const acquireAudioTrack = useCallback(
    async (deviceId: string, settings: AudioProcessingSettings): Promise<MediaStreamTrack> => {
      const base: MediaTrackConstraints = {
        echoCancellation: settings.echoCancellation,
        noiseSuppression: settings.noiseSuppression,
        autoGainControl: settings.autoGainControl,
      };
      try {
        const audioStream = await navigator.mediaDevices.getUserMedia({
          audio: deviceId ? { ...base, deviceId: { exact: deviceId } } : base,
          video: false,
        });
        const track = audioStream.getAudioTracks()[0];
        if (!track) throw new Error('TrackStartError');
        return track;
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (deviceId && (name === 'OverconstrainedError' || name === 'NotFoundError')) {
          selectedMicIdRef.current = '';
          setSelectedMicIdState('');
          persistPrefPatch({ selectedMicId: '' });
          const fallback = await navigator.mediaDevices.getUserMedia({ audio: base, video: false });
          const track = fallback.getAudioTracks()[0];
          if (!track) throw err;
          return track;
        }
        throw err;
      }
    },
    [persistPrefPatch],
  );

  const acquireVideoTrack = useCallback(
    async (
      deviceId: string,
      quality: VideoQualityId,
      facingMode: 'user' | 'environment' = 'user',
    ): Promise<MediaStreamTrack> => {
      const preset = VIDEO_QUALITY_PRESETS[quality];
      const base: MediaTrackConstraints = {
        width: { ideal: preset.width },
        height: { ideal: preset.height },
        frameRate: { ideal: preset.frameRate },
      };
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({
          video: deviceId
            ? { ...base, deviceId: { exact: deviceId } }
            : { ...base, facingMode },
          audio: false,
        });
        const track = videoStream.getVideoTracks()[0];
        if (!track) throw new Error('TrackStartError');
        return track;
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (deviceId && (name === 'OverconstrainedError' || name === 'NotFoundError')) {
          selectedCamIdRef.current = '';
          setSelectedCamIdState('');
          persistPrefPatch({ selectedCamId: '' });
          const fallback = await navigator.mediaDevices.getUserMedia({ video: base, audio: false });
          const track = fallback.getVideoTracks()[0];
          if (!track) throw err;
          return track;
        }
        throw err;
      }
    },
    [persistPrefPatch],
  );

  const attachEndedGuard = useCallback(
    (track: MediaStreamTrack, kind: 'audio' | 'video') => {
      track.onended = () => {
        const active = localStreamRef.current?.getTracks().some((t) => t.id === track.id);
        if (!active) return;
        if (kind === 'audio') {
          stopAudioTracksLocally(true);
          onNotifyRef.current?.('O microfone foi desconectado ou revogado pelo sistema.');
        } else {
          stopVideoTracksLocally(true);
          onNotifyRef.current?.('A câmara foi desconectada ou revogada pelo sistema.');
        }
        void refreshDevices();
      };
    },
    [refreshDevices, stopAudioTracksLocally, stopVideoTracksLocally],
  );

  // Sync signaling, policy, and moderation listeners when inside a multiplayer room
  useEffect(() => {
    if (!enabled || !socket || !roomCode || !myPlayerId) {
      peerStatesRef.current = {};
      setPeerStates({});
      remoteStreamsRef.current = {};
      setRemoteStreams({});
      setPeerConnStates({});
      setPolicy({ ...DEFAULT_ROOM_MEDIA_POLICY });
      return;
    }

    const connectIfNeeded = (peer: RoomMediaPeerState) => {
      if (peer.playerId === myPlayerIdRef.current) return;
      const shouldConnect = peer.micOn || peer.camOn || micOnRef.current || camOnRef.current;
      if (!shouldConnect) {
        closePeer(peer.playerId);
        return;
      }
      const entry = ensurePeerConnection(peer.playerId);
      if (
        entry &&
        myPlayerIdRef.current &&
        entry.pc.signalingState === 'stable' &&
        !entry.makingOffer &&
        entry.pc.remoteDescription === null &&
        (peer.micOn || peer.camOn) &&
        !micOnRef.current &&
        !camOnRef.current
      ) {
        try {
          if (entry.pc.getTransceivers().length === 0) {
            entry.pc.addTransceiver('audio', { direction: 'recvonly' });
            entry.pc.addTransceiver('video', { direction: 'recvonly' });
          }
        } catch {
          // Ignore transceiver errors
        }
      }
    };

    const onPeerState = (peer: RoomMediaPeerState) => {
      if (!peer?.playerId) return;
      setPeerStates((prev) => {
        const next = { ...prev, [peer.playerId]: peer };
        peerStatesRef.current = next;
        return next;
      });
      connectIfNeeded(peer);
    };

    const onPeerLeft = (payload: { playerId?: string }) => {
      const pid = payload?.playerId;
      if (!pid) return;
      closePeer(pid);
      setPeerStates((prev) => {
        if (!(pid in prev)) return prev;
        const next = { ...prev };
        delete next[pid];
        peerStatesRef.current = next;
        return next;
      });
    };

    const onPolicyState = (rawPolicy: RoomMediaPolicy) => {
      setPolicy(sanitizePolicy(rawPolicy));
    };

    const onMediaCommand = (cmd: RoomMediaCommandEvent) => {
      if (!cmd?.action) return;
      const by = cmd.byName || 'Anfitrião';
      if (cmd.action === 'mute' || cmd.action === 'mute_all') {
        const wasOn = micOnRef.current;
        if (wasOn) {
          stopAudioTracksLocally(false);
          playMicToggleSound(false);
        }
        if (wasOn || cmd.reason) {
          onNotifyRef.current?.(
            cmd.reason ||
              (cmd.action === 'mute_all'
                ? `${by} silenciou todos os microfones.`
                : `${by} silenciou o teu microfone.`),
          );
        }
      } else if (cmd.action === 'cam_off') {
        const wasOn = camOnRef.current;
        if (wasOn) {
          stopVideoTracksLocally(false);
        }
        if (wasOn || cmd.reason) {
          onNotifyRef.current?.(cmd.reason || `${by} desligou a tua câmara.`);
        }
      } else if (cmd.action === 'unmute_lock') {
        onNotifyRef.current?.(`${by} voltou a permitir o teu microfone.`);
      } else if (cmd.action === 'cam_unlock') {
        onNotifyRef.current?.(`${by} voltou a permitir a tua câmara.`);
      } else if (cmd.action === 'approve_stage') {
        triggerHaptic('tap');
        onNotifyRef.current?.(`${by} aprovou o teu acesso ao palco! Já podes ligar o microfone.`);
      } else if (cmd.action === 'revoke_stage') {
        if (micOnRef.current) stopAudioTracksLocally(false);
        if (camOnRef.current) stopVideoTracksLocally(false);
        onNotifyRef.current?.(`${by} retirou-te do palco de comentários.`);
      } else if (cmd.action === 'decline_stage') {
        onNotifyRef.current?.(`${by} recusou o pedido de acesso ao palco.`);
      }
    };

    const onRtcSignal = async (payload: {
      fromPlayerId?: string;
      kind?: RtcSignalKind;
      data?: unknown;
    }) => {
      const fromId = payload?.fromPlayerId;
      const kind = payload?.kind;
      if (!fromId || !kind || fromId === myPlayerIdRef.current) return;
      const entry = ensurePeerConnection(fromId, kind !== 'offer');
      if (!entry) return;
      const { pc } = entry;
      const polite = Boolean(myPlayerIdRef.current && myPlayerIdRef.current > fromId);

      try {
        if (kind === 'offer' || kind === 'answer') {
          const desc = payload.data as RTCSessionDescriptionInit;
          if (!desc || typeof desc.sdp !== 'string') return;
          const offerCollision =
            kind === 'offer' && (entry.makingOffer || pc.signalingState !== 'stable');
          entry.ignoreOffer = !polite && offerCollision;
          if (entry.ignoreOffer) return;

          if (offerCollision && pc.signalingState === 'have-local-offer') {
            await pc.setLocalDescription({ type: 'rollback' });
          }
          await pc.setRemoteDescription(desc);

          if (entry.pendingIce.length > 0) {
            for (const c of entry.pendingIce) {
              await pc.addIceCandidate(c).catch(() => {});
            }
            entry.pendingIce = [];
          }

          if (kind === 'offer') {
            await syncTracksToPeer(pc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socketRef.current?.emit('rtc:signal', {
              targetPlayerId: fromId,
              kind: 'answer' as RtcSignalKind,
              data: { type: answer.type, sdp: answer.sdp },
            });
          }
        } else if (kind === 'ice') {
          const candidate = payload.data as RTCIceCandidateInit;
          if (!candidate || typeof candidate.candidate !== 'string') return;
          if (!pc.remoteDescription) {
            entry.pendingIce.push(candidate);
          } else if (!entry.ignoreOffer) {
            await pc.addIceCandidate(candidate).catch(() => {});
          }
        }
      } catch {
        // Ignore transient WebRTC negotiation error
      }
    };

    const syncFromServer = (reannounce: boolean) => {
      socket.emit(
        'media:sync',
        {},
        (res?: { ok?: boolean; peers?: RoomMediaPeerState[]; policy?: RoomMediaPolicy }) => {
          if (!res?.ok) return;
          if (res.policy) {
            setPolicy(sanitizePolicy(res.policy));
          }
          if (Array.isArray(res.peers)) {
            const next: Record<string, RoomMediaPeerState> = {};
            for (const p of res.peers) {
              next[p.playerId] = p;
            }
            peerStatesRef.current = next;
            setPeerStates(next);
            for (const p of res.peers) {
              connectIfNeeded(p);
            }
          }
          if (reannounce && (micOnRef.current || camOnRef.current || raisedHandRef.current)) {
            void emitMediaState();
          }
        },
      );
    };

    let reconnectSyncTimer: ReturnType<typeof setTimeout> | null = null;
    const onSocketConnect = () => {
      if (reconnectSyncTimer) clearTimeout(reconnectSyncTimer);
      reconnectSyncTimer = setTimeout(() => {
        reconnectSyncTimer = null;
        syncFromServer(true);
      }, 450);
    };

    socket.on('media:peerState', onPeerState);
    socket.on('media:peerLeft', onPeerLeft);
    socket.on('media:policyState', onPolicyState);
    socket.on('media:command', onMediaCommand);
    socket.on('rtc:signal', onRtcSignal);
    socket.on('connect', onSocketConnect);

    syncFromServer(false);

    return () => {
      if (reconnectSyncTimer) clearTimeout(reconnectSyncTimer);
      socket.off('media:peerState', onPeerState);
      socket.off('media:peerLeft', onPeerLeft);
      socket.off('media:policyState', onPolicyState);
      socket.off('media:command', onMediaCommand);
      socket.off('rtc:signal', onRtcSignal);
      socket.off('connect', onSocketConnect);
      stopAllMedia(true);
    };
  }, [
    closePeer,
    emitMediaState,
    enabled,
    ensurePeerConnection,
    myPlayerId,
    roomCode,
    socket,
    stopAllMedia,
    stopAudioTracksLocally,
    stopVideoTracksLocally,
    syncTracksToPeer,
  ]);

  // Cleanup local-only preview stream on unmount
  useEffect(() => {
    return () => {
      stopAllMedia(false);
    };
  }, [stopAllMedia]);

  // Push-to-talk global shortcut (strictly ignores typing inside editable fields)
  useEffect(() => {
    if (!enabled || !pushToTalk || !micOn) {
      if (pttActiveRef.current) {
        pttActiveRef.current = false;
        setPttActive(false);
        applyMicTrackEnabled();
      }
      return;
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.code !== pushToTalkKeyRef.current) return;
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;
      if (e.code === 'Space' || e.code === 'AltLeft') {
        e.preventDefault();
      }
      if (!pttActiveRef.current) {
        pttActiveRef.current = true;
        setPttActive(true);
        applyMicTrackEnabled();
      }
    };

    const release = () => {
      if (pttActiveRef.current) {
        pttActiveRef.current = false;
        setPttActive(false);
        applyMicTrackEnabled();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === pushToTalkKeyRef.current) {
        release();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', release);
    };
  }, [applyMicTrackEnabled, enabled, micOn, pushToTalk]);

  const initiatePeersForBroadcast = useCallback(() => {
    for (const peer of Object.values(peerStatesRef.current)) {
      if (peer.playerId !== myPlayerIdRef.current) {
        ensurePeerConnection(peer.playerId);
      }
    }
    renegotiateAll();
  }, [ensurePeerConnection, renegotiateAll]);

  const toggleMic = useCallback(async () => {
    setMediaError(null);
    if (micOnRef.current) {
      stopAudioTracksLocally(true);
      playMicToggleSound(false);
      return;
    }

    if (!permissionsRef.current.canUseMic) {
      const msg = permissionsRef.current.micBlockReason || 'O microfone não está disponível neste momento.';
      setMediaError(msg);
      onNotifyRef.current?.(msg);
      return;
    }

    if (!mediaSupported) {
      setMediaError('O navegador não suporta captura de microfone neste contexto.');
      return;
    }

    setBusy('mic');
    try {
      const audioTrack = await acquireAudioTrack(selectedMicIdRef.current, audioSettingsRef.current);
      attachEndedGuard(audioTrack, 'audio');
      audioTrack.enabled = !pushToTalkRef.current || pttActiveRef.current;

      const existingVideo = localStreamRef.current ? localStreamRef.current.getVideoTracks() : [];
      const combined = new MediaStream([...existingVideo, audioTrack]);
      localStreamRef.current = combined;
      setLocalStream(combined);
      syncLocalTrackInfo(combined);
      micOnRef.current = true;
      setMicOn(true);

      const ack = await emitMediaState({ micOn: true }, Boolean(socketRef.current && roomCodeRef.current));
      if (!ack.ok) {
        stopAudioTracksLocally(false);
        const msg = ack.error || 'O anfitrião não permite ligar o microfone.';
        setMediaError(msg);
        onNotifyRef.current?.(msg);
        return;
      }

      startVoiceAnalyser(combined);
      playMicToggleSound(true);
      triggerHaptic('tap');
      initiatePeersForBroadcast();
      void refreshDevices();
    } catch (err) {
      setMediaError(describeMediaError(err, 'mic'));
    } finally {
      setBusy(null);
    }
  }, [
    acquireAudioTrack,
    attachEndedGuard,
    emitMediaState,
    initiatePeersForBroadcast,
    mediaSupported,
    refreshDevices,
    startVoiceAnalyser,
    stopAudioTracksLocally,
    syncLocalTrackInfo,
  ]);

  const toggleCam = useCallback(async () => {
    setMediaError(null);
    if (camOnRef.current) {
      stopVideoTracksLocally(true);
      return;
    }

    if (!permissionsRef.current.canUseCam) {
      const msg = permissionsRef.current.camBlockReason || 'A câmara não está disponível neste momento.';
      setMediaError(msg);
      onNotifyRef.current?.(msg);
      return;
    }

    if (!mediaSupported) {
      setMediaError('O navegador não suporta captura de câmara neste contexto.');
      return;
    }

    setBusy('cam');
    try {
      const videoTrack = await acquireVideoTrack(
        selectedCamIdRef.current,
        videoQualityRef.current,
        facingModeRef.current,
      );
      attachEndedGuard(videoTrack, 'video');

      const existingAudio = localStreamRef.current ? localStreamRef.current.getAudioTracks() : [];
      const combined = new MediaStream([...existingAudio, videoTrack]);
      localStreamRef.current = combined;
      setLocalStream(combined);
      syncLocalTrackInfo(combined);
      camOnRef.current = true;
      setCamOn(true);

      const ack = await emitMediaState(
        { camOn: true, quality: videoQualityRef.current },
        Boolean(socketRef.current && roomCodeRef.current),
      );
      if (!ack.ok) {
        stopVideoTracksLocally(false);
        const msg = ack.error || 'O anfitrião não permite ligar a câmara.';
        setMediaError(msg);
        onNotifyRef.current?.(msg);
        return;
      }

      playCameraShutterSound();
      triggerHaptic('tap');
      initiatePeersForBroadcast();
      void refreshDevices();
    } catch (err) {
      setMediaError(describeMediaError(err, 'cam'));
    } finally {
      setBusy(null);
    }
  }, [
    acquireVideoTrack,
    attachEndedGuard,
    emitMediaState,
    initiatePeersForBroadcast,
    mediaSupported,
    refreshDevices,
    stopVideoTracksLocally,
    syncLocalTrackInfo,
  ]);

  const selectMic = useCallback(
    async (deviceId: string) => {
      selectedMicIdRef.current = deviceId;
      setSelectedMicIdState(deviceId);
      persistPrefPatch({ selectedMicId: deviceId });
      if (!micOnRef.current || !mediaSupported) return;

      setBusy('device');
      setMediaError(null);
      try {
        const newTrack = await acquireAudioTrack(deviceId, audioSettingsRef.current);
        attachEndedGuard(newTrack, 'audio');
        newTrack.enabled = !pushToTalkRef.current || pttActiveRef.current;

        const oldStream = localStreamRef.current;
        const oldAudio = oldStream ? oldStream.getAudioTracks() : [];
        const keepVideo = oldStream ? oldStream.getVideoTracks() : [];

        await replaceTrackOnAllPeers('audio', newTrack);
        for (const t of oldAudio) {
          t.onended = null;
          t.stop();
        }
        const combined = new MediaStream([...keepVideo, newTrack]);
        localStreamRef.current = combined;
        setLocalStream(combined);
        syncLocalTrackInfo(combined);
        startVoiceAnalyser(combined);
        void refreshDevices();
      } catch (err) {
        setMediaError(describeMediaError(err, 'mic'));
      } finally {
        setBusy(null);
      }
    },
    [
      acquireAudioTrack,
      attachEndedGuard,
      mediaSupported,
      persistPrefPatch,
      refreshDevices,
      replaceTrackOnAllPeers,
      startVoiceAnalyser,
      syncLocalTrackInfo,
    ],
  );

  const selectCam = useCallback(
    async (deviceId: string) => {
      selectedCamIdRef.current = deviceId;
      setSelectedCamIdState(deviceId);
      persistPrefPatch({ selectedCamId: deviceId });
      if (!camOnRef.current || !mediaSupported) return;

      setBusy('device');
      setMediaError(null);
      try {
        const newTrack = await acquireVideoTrack(deviceId, videoQualityRef.current, facingModeRef.current);
        attachEndedGuard(newTrack, 'video');

        const oldStream = localStreamRef.current;
        const keepAudio = oldStream ? oldStream.getAudioTracks() : [];
        const oldVideo = oldStream ? oldStream.getVideoTracks() : [];

        await replaceTrackOnAllPeers('video', newTrack);
        for (const t of oldVideo) {
          t.onended = null;
          t.stop();
        }
        const combined = new MediaStream([...keepAudio, newTrack]);
        localStreamRef.current = combined;
        setLocalStream(combined);
        syncLocalTrackInfo(combined);
        void refreshDevices();
      } catch (err) {
        setMediaError(describeMediaError(err, 'cam'));
      } finally {
        setBusy(null);
      }
    },
    [
      acquireVideoTrack,
      attachEndedGuard,
      mediaSupported,
      persistPrefPatch,
      refreshDevices,
      replaceTrackOnAllPeers,
      syncLocalTrackInfo,
    ],
  );

  const cycleCamera = useCallback(async () => {
    if (videoInputs.length >= 2) {
      const idx = videoInputs.findIndex((d) => d.deviceId === selectedCamIdRef.current);
      const next = videoInputs[(idx + 1) % videoInputs.length];
      if (next) {
        await selectCam(next.deviceId);
        return;
      }
    }
    facingModeRef.current = facingModeRef.current === 'user' ? 'environment' : 'user';
    if (camOnRef.current) {
      await selectCam('');
    }
  }, [selectCam, videoInputs]);

  const selectSpeaker = useCallback(
    (deviceId: string) => {
      setSelectedSpeakerIdState(deviceId);
      persistPrefPatch({ selectedSpeakerId: deviceId });
    },
    [persistPrefPatch],
  );

  const setVideoQuality = useCallback(
    async (quality: VideoQualityId) => {
      videoQualityRef.current = quality;
      setVideoQualityState(quality);
      persistPrefPatch({ videoQuality: quality });
      if (camOnRef.current) {
        void emitMediaState({ quality });
        const videoTrack = localStreamRef.current?.getVideoTracks()[0];
        const preset = VIDEO_QUALITY_PRESETS[quality];
        if (videoTrack && typeof videoTrack.applyConstraints === 'function') {
          try {
            await videoTrack.applyConstraints({
              width: { ideal: preset.width },
              height: { ideal: preset.height },
              frameRate: { ideal: preset.frameRate },
            });
            syncLocalTrackInfo(localStreamRef.current);
          } catch {
            // Re-acquire track if applyConstraints fails
            await selectCam(selectedCamIdRef.current);
          }
        }
        for (const entry of peersRef.current.values()) {
          for (const sender of entry.pc.getSenders()) {
            if (sender.track?.kind === 'video') {
              await applyVideoSenderBitrate(sender, quality);
            }
          }
        }
      }
    },
    [applyVideoSenderBitrate, emitMediaState, persistPrefPatch, selectCam, syncLocalTrackInfo],
  );

  const setAudioSetting = useCallback(
    async (key: keyof AudioProcessingSettings, value: boolean) => {
      const next: AudioProcessingSettings = { ...audioSettingsRef.current, [key]: value };
      audioSettingsRef.current = next;
      setAudioSettingsState(next);
      persistPrefPatch({ audioSettings: next });

      const audioTrack = localStreamRef.current?.getAudioTracks()[0];
      if (micOnRef.current && audioTrack && typeof audioTrack.applyConstraints === 'function') {
        try {
          await audioTrack.applyConstraints({
            echoCancellation: next.echoCancellation,
            noiseSuppression: next.noiseSuppression,
            autoGainControl: next.autoGainControl,
          });
        } catch {
          await selectMic(selectedMicIdRef.current);
        }
      }
    },
    [persistPrefPatch, selectMic],
  );

  const setMicSensitivity = useCallback(
    (value: number) => {
      const clamped = Math.max(10, Math.min(50, Math.round(value)));
      micSensitivityRef.current = clamped;
      setMicSensitivityState(clamped);
      persistPrefPatch({ micSensitivity: clamped });
    },
    [persistPrefPatch],
  );

  const setPushToTalk = useCallback(
    (next: boolean) => {
      pushToTalkRef.current = next;
      pttActiveRef.current = false;
      setPushToTalkState(next);
      setPttActive(false);
      persistPrefPatch({ pushToTalk: next });
      applyMicTrackEnabled();
    },
    [applyMicTrackEnabled, persistPrefPatch],
  );

  const setPushToTalkKey = useCallback(
    (key: PushToTalkKey) => {
      pushToTalkKeyRef.current = key;
      setPushToTalkKeyState(key);
      persistPrefPatch({ pushToTalkKey: key });
    },
    [persistPrefPatch],
  );

  const setPttPressed = useCallback(
    (pressed: boolean) => {
      if (!pushToTalkRef.current || !micOnRef.current) return;
      if (pttActiveRef.current === pressed) return;
      pttActiveRef.current = pressed;
      setPttActive(pressed);
      applyMicTrackEnabled();
    },
    [applyMicTrackEnabled],
  );

  const setMirrored = useCallback(
    (next: boolean) => {
      setMirroredState(next);
      persistPrefPatch({ mirrored: next });
    },
    [persistPrefPatch],
  );

  const setAudioOnlyMode = useCallback(
    (next: boolean) => {
      audioOnlyModeRef.current = next;
      setAudioOnlyModeState(next);
      persistPrefPatch({ audioOnlyMode: next });
      for (const stream of Object.values(remoteStreamsRef.current)) {
        for (const t of stream.getVideoTracks()) {
          t.enabled = !next;
        }
      }
    },
    [persistPrefPatch],
  );

  const updateFilter = useCallback(
    (nextFilter: CameraFilterId) => {
      filterRef.current = nextFilter;
      setFilterState(nextFilter);
      persistPrefPatch({ filter: nextFilter });
      void emitMediaState({ filter: nextFilter });
    },
    [emitMediaState, persistPrefPatch],
  );

  const toggleRaisedHand = useCallback(() => {
    const next = !raisedHandRef.current;
    raisedHandRef.current = next;
    setRaisedHand(next);
    triggerHaptic('tap');
    void emitMediaState({ raisedHand: next });
  }, [emitMediaState]);

  const setPeerVolume = useCallback((peerId: string, volume: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(volume)));
    setPeerVolumes((prev) => ({ ...prev, [peerId]: clamped }));
  }, []);

  const toggleLocalMutePeer = useCallback((peerId: string) => {
    setLocallyMutedPeers((prev) => ({ ...prev, [peerId]: !prev[peerId] }));
  }, []);

  const reconnectPeer = useCallback(
    (peerId: string) => {
      const existing = peersRef.current.get(peerId);
      if (existing) {
        existing.restartAttempts = 0;
        setPeerConnStates((prev) => ({ ...prev, [peerId]: 'connecting' }));
        void sendOfferToPeer(peerId, existing, true);
        return;
      }
      const entry = ensurePeerConnection(peerId);
      if (entry && !micOnRef.current && !camOnRef.current) {
        try {
          if (entry.pc.getTransceivers().length === 0) {
            entry.pc.addTransceiver('audio', { direction: 'recvonly' });
            entry.pc.addTransceiver('video', { direction: 'recvonly' });
          }
        } catch {
          // Ignore
        }
      }
    },
    [ensurePeerConnection, sendOfferToPeer],
  );

  const updatePolicy = useCallback(
    (
      patch: Partial<
        Pick<
          RoomMediaPolicy,
          'allowPlayersMic' | 'allowPlayersCam' | 'spectatorStageMode' | 'spectatorsCanCam'
        >
      >,
    ) => {
      const sock = socketRef.current;
      if (!sock || !roomCodeRef.current) return;
      sock.emit('media:policy', patch, (res?: { ok?: boolean; policy?: RoomMediaPolicy; error?: string }) => {
        if (res?.ok && res.policy) {
          setPolicy(sanitizePolicy(res.policy));
        } else if (res?.error) {
          onNotifyRef.current?.(res.error);
        }
      });
    },
    [],
  );

  const moderatePeer = useCallback(
    (action: RoomMediaModerationAction, targetPlayerId?: string, lock = true) => {
      const sock = socketRef.current;
      if (!sock || !roomCodeRef.current) return;
      sock.emit(
        'media:moderate',
        { action, targetPlayerId, lock },
        (res?: { ok?: boolean; policy?: RoomMediaPolicy; error?: string }) => {
          if (res?.ok && res.policy) {
            setPolicy(sanitizePolicy(res.policy));
          } else if (res?.error) {
            onNotifyRef.current?.(res.error);
          }
        },
      );
    },
    [],
  );

  const setSpotlight = useCallback((targetPlayerId: string | null) => {
    const sock = socketRef.current;
    if (!sock || !roomCodeRef.current) return;
    sock.emit(
      'media:spotlight',
      { targetPlayerId },
      (res?: { ok?: boolean; policy?: RoomMediaPolicy; error?: string }) => {
        if (res?.ok && res.policy) {
          setPolicy(sanitizePolicy(res.policy));
        } else if (res?.error) {
          onNotifyRef.current?.(res.error);
        }
      },
    );
  }, []);

  const toggleStageRequest = useCallback(() => {
    const sock = socketRef.current;
    if (!sock || !roomCodeRef.current) return;
    const nextRequest = !permissionsRef.current.hasRequestedStage;
    triggerHaptic('tap');
    sock.emit(
      'media:stageRequest',
      { request: nextRequest },
      (res?: { ok?: boolean; policy?: RoomMediaPolicy; error?: string }) => {
        if (res?.ok && res.policy) {
          setPolicy(sanitizePolicy(res.policy));
          onNotifyRef.current?.(
            nextRequest
              ? 'Pedido de palco enviado ao anfitrião.'
              : 'Pedido de palco cancelado.',
          );
        } else if (res?.error) {
          onNotifyRef.current?.(res.error);
        }
      },
    );
  }, []);

  const captureSnapshot = useCallback(
    (videoEl: HTMLVideoElement | null, label = 'ulevo-momento') => {
      if (!videoEl || !camOnRef.current || videoEl.videoWidth === 0) return;
      try {
        const canvas = document.createElement('canvas');
        canvas.width = videoEl.videoWidth;
        canvas.height = videoEl.videoHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const meta = CAMERA_FILTERS.find((f) => f.id === filterRef.current);
        ctx.filter = meta?.cssFilter || 'none';
        if (mirrored) {
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.filter = 'none';
        const link = document.createElement('a');
        link.download = `${label}-${Date.now()}.png`;
        link.href = canvas.toDataURL('image/png');
        link.click();
        playCameraShutterSound();
        onNotifyRef.current?.('Foto guardada com sucesso!');
      } catch {
        onNotifyRef.current?.('Não foi possível guardar a foto.');
      }
    },
    [mirrored],
  );

  return {
    micOn,
    camOn,
    speaking,
    audioLevel,
    filter,
    mirrored,
    videoQuality,
    audioSettings,
    micSensitivity,
    pushToTalk,
    pushToTalkKey,
    pttActive,
    audioOnlyMode,
    deafened,
    raisedHand,
    busy,
    mediaError,
    mediaSupported,
    isSecureContext: isSecure,
    canSelectSpeaker,
    localStream,
    localTrackInfo,
    audioInputs,
    videoInputs,
    audioOutputs,
    selectedMicId,
    selectedCamId,
    selectedSpeakerId,
    peerStates,
    remoteStreams,
    peerConnStates,
    peerVolumes,
    locallyMutedPeers,
    policy,
    isHost,
    isSpectator,
    ...permissions,
    setMirrored,
    setDeafened,
    setFilter: updateFilter,
    setVideoQuality,
    setAudioSetting,
    setMicSensitivity,
    setPushToTalk,
    setPushToTalkKey,
    setPttPressed,
    setAudioOnlyMode,
    setPeerVolume,
    toggleLocalMutePeer,
    selectMic,
    selectCam,
    cycleCamera,
    selectSpeaker,
    refreshDevices,
    reconnectPeer,
    updatePolicy,
    moderatePeer,
    setSpotlight,
    toggleStageRequest,
    clearError: () => setMediaError(null),
    toggleMic,
    toggleCam,
    toggleRaisedHand,
    captureSnapshot,
    stopAllMedia,
  };
}
