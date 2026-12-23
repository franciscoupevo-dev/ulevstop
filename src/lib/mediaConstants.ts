import type {
  AudioProcessingSettings,
  CameraFilterId,
  PushToTalkKey,
  RoomMediaPolicy,
  RtcPeerConnectionState,
  SpectatorStageMode,
  VideoQualityId,
} from '../shared/gameTypes.ts';

export const MEDIA_PREFS_STORAGE_KEY = 'ulevo_media_prefs_v1';

export interface CameraFilterMeta {
  id: CameraFilterId;
  label: string;
  className: string;
  cssFilter: string;
}

export const CAMERA_FILTERS: readonly CameraFilterMeta[] = [
  { id: 'none', label: 'Natural', className: 'cam-filter-none', cssFilter: 'none' },
  {
    id: 'warm_studio',
    label: 'Estúdio Suave',
    className: 'cam-filter-warm_studio',
    cssFilter: 'contrast(1.04) saturate(1.12) sepia(0.1) brightness(1.06)',
  },
  {
    id: 'studio_gold',
    label: 'Ouro Studio',
    className: 'cam-filter-studio_gold',
    cssFilter: 'contrast(1.06) saturate(1.14) sepia(0.18) brightness(1.03)',
  },
  {
    id: 'cinema',
    label: 'Cinema',
    className: 'cam-filter-cinema',
    cssFilter: 'contrast(1.16) saturate(0.88) brightness(0.96)',
  },
  {
    id: 'noir',
    label: 'Noir',
    className: 'cam-filter-noir',
    cssFilter: 'grayscale(1) contrast(1.22) brightness(1.02)',
  },
  {
    id: 'vivid',
    label: 'Vibrante',
    className: 'cam-filter-vivid',
    cssFilter: 'contrast(1.1) saturate(1.32) brightness(1.04)',
  },
];

export const CAMERA_FILTER_CLASS: Record<CameraFilterId, string> = {
  none: 'cam-filter-none',
  warm_studio: 'cam-filter-warm_studio',
  studio_gold: 'cam-filter-studio_gold',
  cinema: 'cam-filter-cinema',
  noir: 'cam-filter-noir',
  vivid: 'cam-filter-vivid',
};

export interface VideoQualityPreset {
  id: VideoQualityId;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  frameRate: number;
  maxBitrate: number;
}

export const VIDEO_QUALITY_PRESETS: Record<VideoQualityId, VideoQualityPreset> = {
  eco: {
    id: 'eco',
    label: 'Económica',
    shortLabel: '180p',
    width: 320,
    height: 180,
    frameRate: 15,
    maxBitrate: 250_000,
  },
  standard: {
    id: 'standard',
    label: 'Padrão',
    shortLabel: '360p',
    width: 640,
    height: 360,
    frameRate: 24,
    maxBitrate: 650_000,
  },
  hd: {
    id: 'hd',
    label: 'HD',
    shortLabel: '720p',
    width: 1280,
    height: 720,
    frameRate: 30,
    maxBitrate: 1_500_000,
  },
};

export const VIDEO_QUALITY_LIST: readonly VideoQualityPreset[] = [
  VIDEO_QUALITY_PRESETS.eco,
  VIDEO_QUALITY_PRESETS.standard,
  VIDEO_QUALITY_PRESETS.hd,
];

export const PUSH_TO_TALK_KEYS: ReadonlyArray<{ code: PushToTalkKey; label: string }> = [
  { code: 'AltLeft', label: 'Alt (esq.)' },
  { code: 'KeyV', label: 'Tecla V' },
  { code: 'KeyT', label: 'Tecla T' },
  { code: 'KeyM', label: 'Tecla M' },
  { code: 'ShiftLeft', label: 'Shift (esq.)' },
  { code: 'Space', label: 'Barra de Espaço' },
];

export const SPECTATOR_STAGE_MODES: ReadonlyArray<{
  id: SpectatorStageMode;
  label: string;
  hint: string;
}> = [
  { id: 'listen_only', label: 'Só assistir', hint: 'Espectadores apenas vêem e ouvem a transmissão.' },
  { id: 'request_approval', label: 'Com aprovação', hint: 'Espectadores pedem acesso e o anfitrião aprova.' },
  { id: 'open', label: 'Aberto', hint: 'Qualquer espectador pode ligar o microfone.' },
];

export const DEFAULT_AUDIO_SETTINGS: AudioProcessingSettings = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export const DEFAULT_ROOM_MEDIA_POLICY: RoomMediaPolicy = {
  allowPlayersMic: true,
  allowPlayersCam: true,
  spectatorStageMode: 'request_approval',
  spectatorsCanCam: false,
  spotlightPlayerId: null,
  approvedSpectatorIds: [],
  stageRequestIds: [],
  mutedByHostIds: [],
  camBlockedByHostIds: [],
};

export interface SavedMediaPrefs {
  selectedMicId: string;
  selectedCamId: string;
  selectedSpeakerId: string;
  videoQuality: VideoQualityId;
  filter: CameraFilterId;
  mirrored: boolean;
  audioSettings: AudioProcessingSettings;
  micSensitivity: number;
  pushToTalk: boolean;
  pushToTalkKey: PushToTalkKey;
  audioOnlyMode: boolean;
}

export const DEFAULT_SAVED_MEDIA_PREFS: SavedMediaPrefs = {
  selectedMicId: '',
  selectedCamId: '',
  selectedSpeakerId: '',
  videoQuality: 'standard',
  filter: 'none',
  mirrored: true,
  audioSettings: { ...DEFAULT_AUDIO_SETTINGS },
  micSensitivity: 22,
  pushToTalk: false,
  pushToTalkKey: 'AltLeft',
  audioOnlyMode: false,
};

const VALID_FILTERS = new Set<string>(CAMERA_FILTERS.map((f) => f.id));
const VALID_QUALITIES = new Set<string>(VIDEO_QUALITY_LIST.map((q) => q.id));
const VALID_PTT_KEYS = new Set<string>(PUSH_TO_TALK_KEYS.map((k) => k.code));

export function parseSavedMediaPrefs(raw: unknown): SavedMediaPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_SAVED_MEDIA_PREFS, audioSettings: { ...DEFAULT_AUDIO_SETTINGS } };
  }
  const obj = raw as Record<string, unknown>;
  const safeId = (val: unknown): string =>
    typeof val === 'string' && val.length <= 256 ? val : '';
  const rawAudio =
    obj.audioSettings && typeof obj.audioSettings === 'object' && !Array.isArray(obj.audioSettings)
      ? (obj.audioSettings as Record<string, unknown>)
      : {};
  const rawSens = typeof obj.micSensitivity === 'number' && Number.isFinite(obj.micSensitivity)
    ? Math.round(obj.micSensitivity)
    : DEFAULT_SAVED_MEDIA_PREFS.micSensitivity;

  return {
    selectedMicId: safeId(obj.selectedMicId),
    selectedCamId: safeId(obj.selectedCamId),
    selectedSpeakerId: safeId(obj.selectedSpeakerId),
    videoQuality:
      typeof obj.videoQuality === 'string' && VALID_QUALITIES.has(obj.videoQuality)
        ? (obj.videoQuality as VideoQualityId)
        : DEFAULT_SAVED_MEDIA_PREFS.videoQuality,
    filter:
      typeof obj.filter === 'string' && VALID_FILTERS.has(obj.filter)
        ? (obj.filter as CameraFilterId)
        : DEFAULT_SAVED_MEDIA_PREFS.filter,
    mirrored: typeof obj.mirrored === 'boolean' ? obj.mirrored : DEFAULT_SAVED_MEDIA_PREFS.mirrored,
    audioSettings: {
      echoCancellation:
        typeof rawAudio.echoCancellation === 'boolean'
          ? rawAudio.echoCancellation
          : DEFAULT_AUDIO_SETTINGS.echoCancellation,
      noiseSuppression:
        typeof rawAudio.noiseSuppression === 'boolean'
          ? rawAudio.noiseSuppression
          : DEFAULT_AUDIO_SETTINGS.noiseSuppression,
      autoGainControl:
        typeof rawAudio.autoGainControl === 'boolean'
          ? rawAudio.autoGainControl
          : DEFAULT_AUDIO_SETTINGS.autoGainControl,
    },
    micSensitivity: Math.max(10, Math.min(50, rawSens)),
    pushToTalk:
      typeof obj.pushToTalk === 'boolean' ? obj.pushToTalk : DEFAULT_SAVED_MEDIA_PREFS.pushToTalk,
    pushToTalkKey:
      typeof obj.pushToTalkKey === 'string' && VALID_PTT_KEYS.has(obj.pushToTalkKey)
        ? (obj.pushToTalkKey as PushToTalkKey)
        : DEFAULT_SAVED_MEDIA_PREFS.pushToTalkKey,
    audioOnlyMode:
      typeof obj.audioOnlyMode === 'boolean'
        ? obj.audioOnlyMode
        : DEFAULT_SAVED_MEDIA_PREFS.audioOnlyMode,
  };
}

export function getPttKeyLabel(code: PushToTalkKey): string {
  return PUSH_TO_TALK_KEYS.find((k) => k.code === code)?.label || 'Alt (esq.)';
}

export function describeConnectionState(state?: RtcPeerConnectionState): {
  label: string;
  tone: 'ok' | 'warn' | 'bad' | 'idle';
} {
  switch (state) {
    case 'connected':
      return { label: 'Ligado', tone: 'ok' };
    case 'connecting':
    case 'new':
      return { label: 'A ligar…', tone: 'warn' };
    case 'disconnected':
      return { label: 'Instável', tone: 'warn' };
    case 'failed':
      return { label: 'Falhou', tone: 'bad' };
    case 'closed':
      return { label: 'Desligado', tone: 'idle' };
    default:
      return { label: 'Inactivo', tone: 'idle' };
  }
}

export function formatMediaDeviceLabel(
  device: Pick<MediaDeviceInfo, 'label' | 'deviceId'>,
  index: number,
  fallbackKind: string,
): string {
  const trimmed = (device.label || '').trim();
  if (trimmed) return trimmed;
  if (device.deviceId === 'default') return `${fallbackKind} predefinido`;
  return `${fallbackKind} ${index + 1}`;
}

export function getParticipantInitials(name: string): string {
  const parts = (name || 'J').trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}
