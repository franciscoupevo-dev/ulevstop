import type { DifficultyMode, GameMode, MatchPresetId } from '../shared/gameTypes.ts';

export interface MatchPresetDefinition {
  id: MatchPresetId;
  label: string;
  hint: string;
  mode: GameMode;
  visibility?: 'public' | 'private';
  maxPlayers?: number;
  roundLimit?: number;
  durationSeconds?: number;
  difficulty?: DifficultyMode;
  allowStop?: boolean;
  allowDuplicates?: boolean;
  allowSpectators?: boolean;
  inviteOnly?: boolean;
  allowRoomMusicSync?: boolean;
  speedBonusEnabled?: boolean;
  accuracyBonusEnabled?: boolean;
  streakMultiplier?: boolean;
  invalidPenalty?: number;
  emptyPenalty?: number;
  openRulesPanel?: boolean;
  action?: 'bot' | 'music' | 'silent';
}

export const MATCH_PRESETS: MatchPresetDefinition[] = [
  {
    id: 'quick',
    label: 'Partida rápida',
    hint: '3 rondas · 45s',
    mode: 'lightning',
    visibility: 'public',
    roundLimit: 3,
    durationSeconds: 45,
    difficulty: 'standard',
    allowStop: true,
    speedBonusEnabled: true,
  },
  {
    id: 'custom',
    label: 'Personalizada',
    hint: 'Categorias e pontos livres',
    mode: 'custom',
    visibility: 'public',
    roundLimit: 5,
    durationSeconds: 60,
    openRulesPanel: true,
  },
  {
    id: 'private',
    label: 'Partida privada',
    hint: 'Código + senha opcional',
    mode: 'classic',
    visibility: 'private',
    roundLimit: 5,
    durationSeconds: 60,
    openRulesPanel: true,
  },
  {
    id: 'competitive',
    label: 'Competitiva',
    hint: 'Pro · sem repetidas + bónus',
    mode: 'classic',
    visibility: 'public',
    difficulty: 'pro',
    roundLimit: 6,
    durationSeconds: 50,
    allowStop: true,
    allowDuplicates: false,
    speedBonusEnabled: true,
    accuracyBonusEnabled: true,
    streakMultiplier: true,
    invalidPenalty: 2,
  },
  {
    id: 'casual',
    label: 'Casual',
    hint: 'Fácil · 90s sem penalização',
    mode: 'classic',
    visibility: 'public',
    difficulty: 'casual',
    roundLimit: 4,
    durationSeconds: 90,
    allowStop: true,
    allowDuplicates: true,
    invalidPenalty: 0,
    emptyPenalty: 0,
  },
  {
    id: 'friends',
    label: 'Com amigos',
    hint: 'Sala privada até 8',
    mode: 'classic',
    visibility: 'private',
    maxPlayers: 8,
    roundLimit: 6,
    durationSeconds: 65,
    allowSpectators: true,
    allowRoomMusicSync: true,
  },
  {
    id: 'bot',
    label: 'Com Kamba Bot',
    hint: 'Duelo offline inteligente',
    mode: 'training',
    action: 'bot',
  },
  {
    id: 'custom_music',
    label: 'Com música local',
    hint: 'Abre ULEVO Music Arena',
    mode: 'classic',
    visibility: 'private',
    allowRoomMusicSync: true,
    action: 'music',
  },
  {
    id: 'silent',
    label: 'Áudio desligado',
    hint: 'Activa perfil silencioso',
    mode: 'classic',
    visibility: 'public',
    action: 'silent',
  },
  {
    id: 'custom_rules',
    label: 'Regras avançadas',
    hint: 'Letras, STOP e penalizações',
    mode: 'advanced_custom',
    visibility: 'public',
    roundLimit: 5,
    durationSeconds: 60,
    openRulesPanel: true,
  },
  {
    id: 'invite',
    label: 'Por convite',
    hint: 'Oculta da lista pública',
    mode: 'classic',
    visibility: 'private',
    inviteOnly: true,
    roundLimit: 5,
    durationSeconds: 60,
  },
  {
    id: 'spectator',
    label: 'Com espectador',
    hint: 'Bancada aberta ao vivo',
    mode: 'classic',
    visibility: 'public',
    allowSpectators: true,
    roundLimit: 5,
    durationSeconds: 60,
  },
  {
    id: 'tournament',
    label: 'Torneio',
    hint: '6 rondas · fases eliminatórias',
    mode: 'tournament',
    visibility: 'public',
    maxPlayers: 8,
    roundLimit: 6,
    durationSeconds: 55,
    allowSpectators: true,
    streakMultiplier: true,
  },
];
