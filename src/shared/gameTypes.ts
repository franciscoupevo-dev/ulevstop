export type LanguageCode = 'pt-AO' | 'en' | 'fr';

export type GameMode =
  | 'classic'
  | 'lightning'
  | 'survival'
  | 'duel'
  | 'team'
  | 'tournament'
  | 'custom'
  | 'training'
  | 'local'
  | 'national_championship'
  | 'world_cup'
  | 'quick_duel'
  | 'daily_challenge'
  | 'marathon'
  | 'knockout'
  | 'advanced_survival'
  | 'advanced_custom';

export type DifficultyMode = 'casual' | 'standard' | 'pro';
export type RoomVisibility = 'public' | 'private';
export type PlayerTeam = 'gold' | 'purple' | null;

export type CoachPersonality = 'encouraging' | 'strict' | 'angolan_mentor';

export type UltraThemeId =
  | 'cyber_neon'
  | 'gold_ultra'
  | 'dark_pro'
  | 'light_premium'
  | 'color_pop'
  | 'angola_edition'
  | 'minimal_pro';

export type LegacyThemeId =
  | 'obsidian_gold'
  | 'daylight_ivory'
  | 'luanda_sunset'
  | 'royal_purple';

export type ThemeId = UltraThemeId | LegacyThemeId;

export type ColorScheme = 'dark' | 'light';
export type VictoryFxId =
  | 'crown_burst'
  | 'kuduro_pulse'
  | 'solar_flare'
  | 'aurora_wave'
  | 'angola_fireworks'
  | 'championship_confetti';
export type SoundPackId = 'classic_prime' | 'marimba_ao' | 'arcade_turbo';

export type AvatarId =
  | 'crown_pro'
  | 'kizomba_star'
  | 'palanca_negra'
  | 'luanda_striker'
  | 'cyber_queen'
  | 'baobab_sage'
  | 'sable_king'
  | 'velvet_ace'
  | 'kwanza_hawk'
  | 'golden_mask'
  | 'palanca_commander';

export type FrameId =
  | 'none'
  | 'gold_prime'
  | 'emerald_palanca'
  | 'royal_purple'
  | 'angola_flame'
  | 'diamond_cup'
  | 'neon_aura'
  | 'global_emerald';

export type PlayerTitleId =
  | 'rookie_stop'
  | 'luanda_sprinter'
  | 'cultural_sage'
  | 'mvp_collector'
  | 'national_star'
  | 'prime_champion'
  | 'palanca_legend'
  | 'club_captain'
  | 'elo_grandmaster'
  | 'kwanza_legend'
  | 'career_diplomat';

export type RoomPhase =
  | 'lobby'
  | 'countdown'
  | 'playing'
  | 'review'
  | 'round_results'
  | 'match_over';

export type AudioProfileId = 'immersive' | 'competitive' | 'silent' | 'custom';

export type AudioCueKey =
  | 'match_start'
  | 'countdown'
  | 'typing'
  | 'word_validate'
  | 'points'
  | 'victory'
  | 'defeat'
  | 'tie'
  | 'opponent_finished'
  | 'time_alert'
  | 'last_minute'
  | 'stop'
  | 'new_round'
  | 'player_join_leave'
  | 'notifications'
  | 'reactions';

export type AudioCueToggles = Record<AudioCueKey, boolean>;

export type MusicRepeatMode = 'off' | 'one' | 'all';
export type MusicShareMode = 'local_only' | 'private_room_sync';

export interface RoomMusicSyncState {
  authorized: boolean;
  hostPlayerId: string;
  hostName: string;
  trackTitle: string;
  playing: boolean;
  currentTime: number;
  duration: number;
  updatedAt: number;
}

export type LetterSelectionMode = 'random' | 'chosen';
export type BotSpeedId = 'slow' | 'balanced' | 'fast' | 'turbo';
export type BotPlayStyle = 'training' | 'challenge' | 'explain';
export type EntranceFxLevel = 'none' | 'subtle' | 'dynamic';
export type PlayProfileId = 'competitive' | 'casual' | 'custom';
export type ArenaThemeId = 'default' | 'emerald_pitch' | 'luanda_dusk' | 'obsidian_studio';

export type MatchPresetId =
  | 'quick'
  | 'custom'
  | 'private'
  | 'competitive'
  | 'casual'
  | 'friends'
  | 'bot'
  | 'custom_music'
  | 'silent'
  | 'custom_rules'
  | 'invite'
  | 'spectator'
  | 'tournament';

export interface RoomConfig {
  mode: GameMode;
  visibility: RoomVisibility;
  language: LanguageCode;
  difficulty: DifficultyMode;
  roundLimit: number; // 0 = unlimited
  durationSeconds: number;
  categories: string[];
  maxPlayers: number;
  extendedAlphabet: boolean;
  duplicatePoints: number;
  uniquePoints: number;
  aiAssistEnabled: boolean;
  allowSpectators?: boolean;
  minWordLength?: number;
  streakMultiplier?: boolean;
  letterMode?: LetterSelectionMode;
  chosenLetters?: string[];
  allowStop?: boolean;
  allowDuplicates?: boolean;
  invalidPenalty?: number;
  emptyPenalty?: number;
  speedBonusEnabled?: boolean;
  accuracyBonusEnabled?: boolean;
  inviteOnly?: boolean;
  allowRoomMusicSync?: boolean;
  hasPasscode?: boolean;
  presetId?: MatchPresetId;
}

export interface RoomPlayer {
  id: string;
  token: string;
  uid: string | null;
  name: string;
  avatarUrl?: string;
  avatarId?: AvatarId;
  frameId?: FrameId;
  titleId?: PlayerTitleId;
  country: string;
  province?: string;
  score: number;
  lives: number;
  streakCount?: number;
  team: PlayerTeam;
  isHost: boolean;
  isConnected: boolean;
  isReady: boolean;
  isEliminated: boolean;
  isSpectator?: boolean;
  hasSubmitted: boolean;
  answeredCount?: number;
  submittedAt?: number;
  lastActiveAt: number;
}

export interface AnswerEntry {
  playerId: string;
  playerName: string;
  category: string;
  answer: string;
  normalized: string;
  isValid: boolean;
  isDuplicate: boolean;
  points: number;
  contestedBy: string[];
  approvedBy: string[];
  aiVerdict?: {
    isValid: boolean;
    suspicious: boolean;
    explanation: string;
    confidence: number;
  };
}

export interface PlayerRoundSummary {
  playerId: string;
  playerName: string;
  team: PlayerTeam;
  gained: number;
  stopBonus: number;
  synergyBonus: number;
  streakBonus?: number;
  speedBonus?: number;
  accuracyBonus?: number;
  penaltyPoints?: number;
  totalScore: number;
  livesRemaining: number;
  eliminatedThisRound: boolean;
  entries: AnswerEntry[];
}

export interface RoundResult {
  round: number;
  letter: string;
  stoppedByPlayerId: string | null;
  stoppedByName: string | null;
  playerSummaries: PlayerRoundSummary[];
  teamTotals?: {
    gold: number;
    purple: number;
  };
}

export interface MatchMvpInfo {
  playerId: string;
  uid: string | null;
  playerName: string;
  score: number;
  validAnswers: number;
  uniqueAnswers: number;
  stopsTriggered: number;
  reason: string;
}

export interface MatchAwardEntry {
  playerId: string;
  playerName: string;
  valueLabel: string;
  detail: string;
}

export interface MatchAwardsSummary {
  mvp: MatchAwardEntry | null;
  bestAnswer: (MatchAwardEntry & { word: string; category: string; letter: string }) | null;
  fastestPlayer: MatchAwardEntry | null;
  mostConsistent: MatchAwardEntry | null;
  bestOverall: MatchAwardEntry | null;
}

export interface PersonalRecords {
  bestRoundScore: number;
  totalValidWords: number;
  totalUniqueWords: number;
  totalStopsTriggered: number;
  mvpCount: number;
  totalScoreAccumulated: number;
  highestWinStreak: number;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  emoji?: string;
  isSystem?: boolean;
  timestamp: number;
}

export interface RoomState {
  code: string;
  matchId?: string;
  title: string;
  phase: RoomPhase;
  config: RoomConfig;
  round: number;
  currentLetter: string;
  roundStartedAt?: number | null;
  roundEndsAt: number | null;
  reviewEndsAt: number | null;
  countdownSeconds: number;
  players: RoomPlayer[];
  currentReviewEntries: AnswerEntry[];
  roundHistory: RoundResult[];
  chat: ChatMessage[];
  tournamentStage?: 'qualifier' | 'semifinal' | 'final';
  dailySeedDate?: string;
  winnerIds: string[];
  mvp?: MatchMvpInfo | null;
  awards?: MatchAwardsSummary | null;
  musicSync?: RoomMusicSyncState | null;
  rematchVotes?: string[];
  matchNumber?: number;
  createdAt: number;
}

export interface PublicRoomListing {
  code: string;
  title: string;
  mode: GameMode;
  language: LanguageCode;
  phase: RoomPhase;
  playerCount: number;
  maxPlayers: number;
  spectatorCount: number;
  allowSpectators: boolean;
  hasPasscode?: boolean;
  round: number;
  roundLimit: number;
  hostName: string;
}

export interface AIValidationItem {
  category: string;
  answer: string;
  isValid: boolean;
  suspicious: boolean;
  confidence: number;
  explanation: string;
}

export interface AIChallenge {
  title: string;
  subtitle: string;
  theme: string;
  categories: string[];
  recommendedDuration: number;
  suggestedLetter?: string;
}

export interface AICoachHintResponse {
  clue: string;
  strategyTip: string;
  exampleAngle: string;
}

export interface AIWordExplanation {
  word: string;
  category: string;
  fitsCategory: boolean;
  meaning: string;
  culturalNote: string;
  learningTip: string;
}

export interface AIAdaptiveDrill {
  focusLabel: string;
  recommendedDifficulty: DifficultyMode;
  categories: string[];
  targetLetter: string;
  coachNote: string;
}

export interface AIMatchDebrief {
  headline: string;
  strengths: string[];
  focusArea: string;
  recommendedMode: GameMode;
  coachSummary: string;
}

export type RoomHypeEffectId =
  | 'fire'
  | 'clap'
  | 'idea'
  | 'thunder'
  | 'crown'
  | 'angola'
  | 'target'
  | 'panic'
  | 'drums'
  | 'laugh'
  | 'cool'
  | 'mindblown'
  | 'hundred'
  | 'heart'
  | 'party'
  | 'cry';

export interface RoomCheerEvent {
  id: string;
  playerId?: string;
  senderName: string;
  emoji: string;
  effect?: RoomHypeEffectId;
  message?: string;
  timestamp: number;
}

export type CameraFilterId = 'none' | 'studio_gold' | 'cinema' | 'noir' | 'vivid' | 'warm_studio';

export type VideoQualityId = 'eco' | 'standard' | 'hd';

export type SpectatorStageMode = 'listen_only' | 'request_approval' | 'open';

export type MediaLayoutMode = 'auto' | 'spotlight' | 'grid';

export type PushToTalkKey = 'AltLeft' | 'KeyV' | 'KeyT' | 'KeyM' | 'ShiftLeft' | 'Space';

export interface AudioProcessingSettings {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
}

export interface RoomMediaPolicy {
  allowPlayersMic: boolean;
  allowPlayersCam: boolean;
  spectatorStageMode: SpectatorStageMode;
  spectatorsCanCam: boolean;
  spotlightPlayerId: string | null;
  approvedSpectatorIds: string[];
  stageRequestIds: string[];
  mutedByHostIds: string[];
  camBlockedByHostIds: string[];
}

export interface RoomMediaPeerState {
  playerId: string;
  playerName: string;
  isSpectator: boolean;
  micOn: boolean;
  camOn: boolean;
  speaking: boolean;
  filter: CameraFilterId;
  raisedHand?: boolean;
  quality?: VideoQualityId;
  onStage?: boolean;
  mutedByHost?: boolean;
  camBlockedByHost?: boolean;
}

export type RoomMediaModerationAction =
  | 'mute'
  | 'unmute_lock'
  | 'cam_off'
  | 'cam_unlock'
  | 'mute_all'
  | 'approve_stage'
  | 'revoke_stage'
  | 'decline_stage';

export interface RoomMediaCommandEvent {
  action: RoomMediaModerationAction;
  byName: string;
  reason?: string;
}

export type RtcPeerConnectionState =
  | 'new'
  | 'connecting'
  | 'connected'
  | 'disconnected'
  | 'failed'
  | 'closed';

export type RtcSignalKind = 'offer' | 'answer' | 'ice';

export interface MatchAttestation {
  matchId: string;
  roomCode: string;
  mode: GameMode;
  validatedScore: number;
  validatedXp: number;
  coinsReward?: number;
  reputationDelta?: number;
  ratingDelta?: number;
  didWin: boolean;
  isMvp?: boolean;
  validWords?: number;
  uniqueWords?: number;
  stopsTriggered?: number;
  bestRoundScore?: number;
  roundCount: number;
  issuedAt: number;
  nonce: string;
  signature: string;
}

export interface MissionClaimAttestation {
  missionId: string;
  periodKey: string;
  cadence: 'daily' | 'weekly';
  rewardXp: number;
  seasonXp: number;
  rewardCoins?: number;
  unlockRewardId?: string;
  issuedAt: number;
  nonce: string;
  signature: string;
}

export type ShopItemCategory = 'avatar' | 'frame' | 'theme' | 'fx' | 'title';
export type ShopItemRarity = 'comum' | 'raro' | 'epico' | 'lendario';

export interface ShopItemDef {
  id: string;
  cosmeticId: string;
  category: ShopItemCategory;
  name: Record<LanguageCode, string>;
  description: Record<LanguageCode, string>;
  priceCoins: number;
  rarity: ShopItemRarity;
  glyph: string;
  accentHex: string;
}

export interface ShopPurchaseAttestation {
  claimId: string;
  itemId: string;
  cosmeticId: string;
  category: ShopItemCategory;
  priceCoins: number;
  issuedAt: number;
  nonce: string;
  signature: string;
}

export interface ShopTransactionRecord {
  id: string;
  kind: 'purchase' | 'match_reward' | 'mission_reward';
  itemId?: string;
  label: string;
  coinsDelta: number;
  balanceAfter?: number;
  verified: boolean;
  createdAt: number;
}

export type AdminRoleTier = 'super_admin' | 'admin' | 'moderator';

export interface AdminRoleInfo {
  uid: string;
  email: string;
  role: AdminRoleTier;
  permissions: string[];
  active: boolean;
  grantedByUid?: string;
  grantedByEmail?: string;
  grantSignature?: string;
  createdAt?: number;
  expiresAt?: number;
}

export interface DirectRoomInvite {
  id: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  roomCode: string;
  mode: GameMode;
  createdAt: number;
}

export type LeagueTierId =
  | 'bronze'
  | 'silver'
  | 'gold'
  | 'platinum'
  | 'diamond'
  | 'ultra_prime';

export interface LeagueDivisionInfo {
  id: LeagueTierId;
  label: Record<LanguageCode, string>;
  minXp: number;
  maxXp: number | null;
  accentHex: string;
  badgeText: string;
  nextDivisionLabel?: Record<LanguageCode, string>;
  progressPct: number;
  xpToNext: number;
}

export interface CompetitiveRankInfo {
  id: string;
  label: Record<LanguageCode, string>;
  minRating: number;
  accentHex: string;
  badgeText: string;
}

export interface ReputationTierInfo {
  id: 'suspect' | 'neutral' | 'respected' | 'exemplar' | 'ambassador';
  label: Record<LanguageCode, string>;
  minReputation: number;
  accentHex: string;
  badgeText: string;
}

export interface CareerMilestoneDef {
  id: string;
  title: Record<LanguageCode, string>;
  description: Record<LanguageCode, string>;
  metric: 'games' | 'wins' | 'xp' | 'reputation' | 'mvp';
  target: number;
  badgeGlyph: string;
}

export type ClubRole = 'leader' | 'captain' | 'member';

export interface ClubInviteRecord {
  uid: string;
  username: string;
  invitedByUid: string;
  createdAt: number;
}

export interface ClubWarMatch {
  id: string;
  opponentClubId: string;
  opponentClubName: string;
  opponentTag: string;
  clubScore: number;
  opponentScore: number;
  status: 'scheduled' | 'active' | 'completed';
  roomCode?: string;
  winnerClubId?: string;
  createdAt: number;
}

export type TournamentStage =
  | 'qualifiers'
  | 'groups'
  | 'knockout'
  | 'semifinal'
  | 'final'
  | 'completed';

export interface TournamentGroupStanding {
  groupName: string;
  participantName: string;
  played: number;
  wins: number;
  points: number;
  diff: number;
}

export interface TournamentScheduleItem {
  id: string;
  roundLabel: string;
  scheduledAt: string;
  matchup: string;
}

export interface TournamentChampionRecord {
  seasonOrEdition: string;
  championName: string;
  province?: string;
  score?: number;
  wonAt: string;
}

export interface TournamentBracketMatch {
  id: string;
  stageLabel: string;
  playerA: string;
  playerB: string;
  winnerName: string | null;
  status: 'pending' | 'completed';
}

export type TournamentScopeTier =
  | 'escolar'
  | 'provincial'
  | 'nacional'
  | 'africano'
  | 'mundial';

export type BotDifficulty = 'casual' | 'standard' | 'pro' | 'expert';

export type BotPersonalityId =
  | 'kamba_chill'
  | 'luanda_tactician'
  | 'palanca_grandmaster'
  | 'professor_angola';

export interface BotPersonalityMeta {
  id: BotPersonalityId;
  name: string;
  tagline: Record<LanguageCode, string>;
  preferredDifficulty: BotDifficulty;
  accentHex: string;
  glyph: string;
}

export interface BotMatchMemory {
  round: number;
  previousBotWords: string[];
  botScore: number;
  playerScore: number;
  playerStreakRounds?: number;
}

export interface BotRoundResponse {
  botName: string;
  personaTag?: string;
  personality?: BotPersonalityId;
  difficulty: BotDifficulty;
  letter: string;
  answers: Record<string, string>;
  estimatedDelayMs: number;
  stopThresholdSeconds?: number;
  memoryAvoidedCount?: number;
  roundQuip?: string;
  speed?: BotSpeedId;
  playStyle?: BotPlayStyle;
  source: 'gemini' | 'deterministic';
}

export interface BotPerformanceAnalysis {
  headline: string;
  comparisonSummary: string;
  botAdaptation: string;
  playerStrengths: string[];
  tacticalTip: string;
  difficultyRating: string;
  source: 'gemini' | 'deterministic';
}

export interface PlayerAssistantResponse {
  answer: string;
  quickTips: string[];
  suggestedMode?: GameMode;
  source: 'gemini' | 'deterministic';
}

export interface RoundCompetitorStats {
  playerId: string;
  playerName: string;
  score: number;
  validWords: number;
  uniqueWords: number;
  stopsTriggered: number;
  accuracyPct: number;
}

