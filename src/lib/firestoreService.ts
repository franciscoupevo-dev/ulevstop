import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  CURRENT_SEASON,
  buildInterClubWar,
  buildTournamentBracket,
  buildTournamentGroups,
  calculateLevelFromXp,
  computeProgressionUnlocks,
  generateChampionshipSchedule,
  mergePersonalRecords,
} from '../shared/gameEngine.ts';
import type {
  AdminRoleTier,
  AvatarId,
  ClubInviteRecord,
  ClubWarMatch,
  CoachPersonality,
  ColorScheme,
  FrameId,
  GameMode,
  LanguageCode,
  MatchAttestation,
  MissionClaimAttestation,
  PersonalRecords,
  PlayerTitleId,
  ShopPurchaseAttestation,
  ShopTransactionRecord,
  SoundPackId,
  ThemeId,
  TournamentBracketMatch,
  TournamentChampionRecord,
  TournamentGroupStanding,
  TournamentScheduleItem,
  TournamentScopeTier,
  TournamentStage,
  VictoryFxId,
} from '../shared/gameTypes.ts';
import { authFetch, db } from './firebase.ts';
import { OperationType, handleFirestoreError } from './firestoreErrors.ts';

export interface UserPrivateDoc {
  uid: string;
  email: string;
  publicProfile: boolean;
  allowFriendRequests: boolean;
  showOnlineStatus: boolean;
  preferredLanguage: LanguageCode;
  blockedUids: string[];
  favoriteRooms?: string[];
  compactUi?: boolean;
  reducedMotion?: boolean;
  colorScheme?: ColorScheme;
  themeId?: ThemeId;
  soundPack?: SoundPackId;
  coachPersonality?: CoachPersonality;
  activeSessionId?: string;
}

export interface PublicProfileDoc {
  uid: string;
  username: string;
  handle?: string;
  photoUrl?: string;
  avatarId?: AvatarId;
  frameId?: FrameId;
  titleId?: PlayerTitleId;
  themeId?: ThemeId;
  victoryFx?: VictoryFxId;
  bio?: string;
  country: string;
  province?: string;
  xp: number;
  seasonXp?: number;
  seasonId?: string;
  level: number;
  coins?: number;
  reputation?: number;
  competitiveRating?: number;
  wins: number;
  losses?: number;
  gamesPlayed: number;
  bestScore: number;
  weeklyScore: number;
  monthlyScore: number;
  winStreak: number;
  activeDaysStreak: number;
  lastActiveDate?: string;
  medals: string[];
  achievements: string[];
  achievementDates?: Record<string, string>;
  unlockedCosmetics?: string[];
  claimedMissions?: string[];
  personalRecords?: PersonalRecords;
  dailyMissionDate?: string;
  dailyGamesToday?: number;
  dailyChallengeDone?: boolean;
  isPublic: boolean;
  isBanned: boolean;
  lastAttestedMatchId?: string;
  lastMissionClaimId?: string;
  lastShopClaimId?: string;
}

export interface MatchRoundPreview {
  round: number;
  letter: string;
  winnerName?: string;
  topScore?: number;
  stoppedByName?: string;
  sampleEntries?: Array<{
    playerName: string;
    category: string;
    answer: string;
    points: number;
  }>;
}

export interface MatchRecordDoc {
  id: string;
  roomCode: string;
  mode: GameMode;
  hostUid: string;
  winnerUid?: string;
  winnerName: string;
  playerUids: string[];
  standingsSummary: Array<{ name: string; score: number }>;
  categories: string[];
  roundCount: number;
  validatedXp?: number;
  attestationSignature?: string;
  roundsPreview?: MatchRoundPreview[];
  isPublic: boolean;
  createdAt?: unknown;
}

export interface FriendshipDoc {
  id: string;
  userA: string;
  userB: string;
  requesterUid: string;
  requesterName?: string;
  targetName?: string;
  status: 'pending' | 'accepted' | 'blocked';
}

export interface ReportDoc {
  id: string;
  reporterUid: string;
  targetUid?: string;
  targetName?: string;
  reason: string;
  details: string;
  roomCode?: string;
  status: 'open' | 'reviewed' | 'resolved';
}

export interface CategoryPackDoc {
  id: string;
  name: string;
  language: LanguageCode;
  items: string[];
  isOfficial: boolean;
  createdBy: string;
}

export interface AppConfigDoc {
  maxPlayersPerRoom: number;
  defaultRoundDuration: number;
  maintenanceMode: boolean;
  featuredEventTitle: string;
}

export interface SeasonDoc {
  id: string;
  seasonId: string;
  title: string;
  theme: string;
  isActive: boolean;
  startsAt?: string;
  endsAt?: string;
}

export interface TournamentDoc {
  id: string;
  title: string;
  mode: GameMode;
  visibility: 'public' | 'private';
  status: 'open' | 'active' | 'completed';
  scopeTier?: TournamentScopeTier;
  institution?: string;
  province?: string;
  hostUid: string;
  hostName: string;
  maxParticipants: number;
  participantUids: string[];
  participantNames?: string[];
  roomCode?: string;
  winnerName?: string;
  championName?: string;
  stage?: TournamentStage;
  groupStandings?: TournamentGroupStanding[];
  schedule?: TournamentScheduleItem[];
  championHistory?: TournamentChampionRecord[];
  bracketMatches?: TournamentBracketMatch[];
  createdAt?: unknown;
}

export interface PrivateChatDoc {
  id: string;
  threadId: string;
  participants: string[];
  senderUid: string;
  senderName: string;
  recipientUid: string;
  text: string;
  createdAt?: unknown;
}

export interface PlayerGroupDoc {
  id: string;
  name: string;
  tag: string;
  description?: string;
  province?: string;
  emblemGlyph?: string;
  motto?: string;
  totalXp?: number;
  wins?: number;
  activeRoomCode?: string;
  ownerUid: string;
  memberUids: string[];
  captainUids?: string[];
  pendingInvites?: ClubInviteRecord[];
  rivalClubIds?: string[];
  clubWars?: ClubWarMatch[];
  isPublic: boolean;
}

export interface NotificationDoc {
  id: string;
  toUid: string;
  fromUid: string;
  fromName: string;
  type: 'invite' | 'friend_request' | 'season_reward' | 'system' | 'club_invite' | 'club_rivalry';
  title: string;
  body: string;
  roomCode?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface AdminAuditDoc {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetUid?: string;
  details: string;
  createdAt?: unknown;
}

export interface AdminMemberDoc {
  id: string;
  uid: string;
  email: string;
  role?: 'admin' | 'moderator';
  active?: boolean;
  permissions?: string[];
  grantedByUid?: string;
  grantSignature?: string;
}

export interface LearningProfileDoc {
  uid: string;
  totalAnswered: number;
  totalCorrect: number;
  weakCategories: string[];
  recentHistory: Array<{
    date: string;
    letter: string;
    accuracy: number;
    score: number;
  }>;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function yesterdayIso(): string {
  const d = new Date(Date.now() - 86_400_000);
  return d.toISOString().slice(0, 10);
}

function sanitizeHandle(name: string, uid: string): string {
  const clean = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 18);
  const suffix = uid.slice(0, 4).toLowerCase();
  return `@${clean || 'ulevo'}_${suffix}`.slice(0, 28);
}

function isMissingIndexError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message : String(err);
  return code === 'failed-precondition' || msg.toLowerCase().includes('requires an index');
}

function createdAtMillis(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number') return val;
  if (typeof (val as { toMillis?: () => number }).toMillis === 'function') {
    return (val as { toMillis: () => number }).toMillis();
  }
  if (typeof (val as { seconds?: number }).seconds === 'number') {
    return (val as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export async function ensureUserAccount(
  user: User,
  preferredLanguage: LanguageCode = 'pt-AO',
): Promise<{ privateData: UserPrivateDoc; publicData: PublicProfileDoc }> {
  const uid = user.uid;
  const userPath = `users/${uid}`;
  const pubPath = `public_profiles/${uid}`;
  const today = todayIso();

  let privateData: UserPrivateDoc;
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (!userSnap.exists()) {
      const initialPrivate = {
        uid,
        email: (user.email || 'user@ulevo.ao').slice(0, 200),
        publicProfile: true,
        allowFriendRequests: true,
        showOnlineStatus: true,
        preferredLanguage,
        blockedUids: [],
        favoriteRooms: [],
        compactUi: false,
        reducedMotion: false,
        colorScheme: 'dark' as ColorScheme,
        themeId: 'gold_ultra' as ThemeId,
        soundPack: 'classic_prime' as SoundPackId,
        coachPersonality: 'angolan_mentor' as CoachPersonality,
        activeSessionId: `web-${Date.now()}`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', uid), initialPrivate);
      privateData = {
        uid,
        email: initialPrivate.email,
        publicProfile: true,
        allowFriendRequests: true,
        showOnlineStatus: true,
        preferredLanguage,
        blockedUids: [],
        favoriteRooms: [],
        compactUi: false,
        reducedMotion: false,
        colorScheme: 'dark',
        themeId: 'gold_ultra',
        soundPack: 'classic_prime',
        coachPersonality: 'angolan_mentor',
        activeSessionId: initialPrivate.activeSessionId,
      };
    } else {
      privateData = userSnap.data() as UserPrivateDoc;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }

  let publicData: PublicProfileDoc;
  try {
    const pubSnap = await getDoc(doc(db, 'public_profiles', uid));
    if (!pubSnap.exists()) {
      const baseName =
        (user.displayName || user.email?.split('@')[0] || 'Jogador')
          .replace(/[^a-zA-Z0-9À-ÿ _-]/g, '')
          .trim()
          .slice(0, 24) || 'Jogador';
      const safeUser = baseName.length >= 2 ? baseName : `${baseName}01`;
      const initialPub = {
        uid,
        username: safeUser,
        handle: sanitizeHandle(safeUser, uid),
        photoUrl: (user.photoURL || '').slice(0, 500),
        avatarId: 'crown_pro' as AvatarId,
        frameId: 'none' as FrameId,
        titleId: 'rookie_stop' as PlayerTitleId,
        themeId: 'gold_ultra' as ThemeId,
        victoryFx: 'crown_burst' as VictoryFxId,
        bio: 'Jogador competitivo de ULEVO STOP.',
        country: 'AO',
        province: 'Luanda',
        xp: 0,
        seasonXp: 0,
        seasonId: CURRENT_SEASON.id,
        level: 1,
        coins: 0,
        reputation: 100,
        competitiveRating: 1000,
        wins: 0,
        losses: 0,
        gamesPlayed: 0,
        bestScore: 0,
        weeklyScore: 0,
        monthlyScore: 0,
        winStreak: 0,
        activeDaysStreak: 1,
        lastActiveDate: today,
        medals: [],
        achievements: [],
        achievementDates: {},
        unlockedCosmetics: [
          'crown_pro',
          'luanda_striker',
          'none',
          'crown_burst',
          'rookie_stop',
          'gold_ultra',
          'light_premium',
          'dark_pro',
          'minimal_pro',
        ],
        claimedMissions: [],
        personalRecords: {
          bestRoundScore: 0,
          totalValidWords: 0,
          totalUniqueWords: 0,
          totalStopsTriggered: 0,
          mvpCount: 0,
          totalScoreAccumulated: 0,
          highestWinStreak: 0,
        },
        dailyMissionDate: today,
        dailyGamesToday: 0,
        dailyChallengeDone: false,
        isPublic: true,
        isBanned: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'public_profiles', uid), initialPub);
      publicData = { ...initialPub };
    } else {
      const existing = pubSnap.data() as PublicProfileDoc;
      if (existing.lastActiveDate !== today && !existing.isBanned) {
        const nextStreak =
          existing.lastActiveDate === yesterdayIso()
            ? (existing.activeDaysStreak || 0) + 1
            : 1;
        await updateDoc(doc(db, 'public_profiles', uid), {
          activeDaysStreak: nextStreak,
          lastActiveDate: today,
          dailyMissionDate: today,
          dailyGamesToday: 0,
          dailyChallengeDone: false,
          updatedAt: serverTimestamp(),
        });
        publicData = {
          ...existing,
          activeDaysStreak: nextStreak,
          lastActiveDate: today,
          dailyMissionDate: today,
          dailyGamesToday: 0,
          dailyChallengeDone: false,
        };
      } else {
        publicData = existing;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, pubPath);
  }

  return { privateData, publicData };
}

export async function updateUserSettings(
  uid: string,
  profileUpdates: Partial<
    Pick<
      PublicProfileDoc,
      | 'username'
      | 'handle'
      | 'bio'
      | 'country'
      | 'province'
      | 'photoUrl'
      | 'avatarId'
      | 'frameId'
      | 'titleId'
      | 'themeId'
      | 'victoryFx'
      | 'isPublic'
    >
  >,
  privateUpdates: Partial<
    Pick<
      UserPrivateDoc,
      | 'publicProfile'
      | 'allowFriendRequests'
      | 'showOnlineStatus'
      | 'preferredLanguage'
      | 'blockedUids'
      | 'favoriteRooms'
      | 'compactUi'
      | 'reducedMotion'
      | 'colorScheme'
      | 'themeId'
      | 'soundPack'
      | 'coachPersonality'
    >
  >,
): Promise<void> {
  if (Object.keys(profileUpdates).length > 0) {
    try {
      const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (profileUpdates.username !== undefined) payload.username = profileUpdates.username.trim().slice(0, 24);
      if (profileUpdates.handle !== undefined) {
        const cleanH = profileUpdates.handle.trim().replace(/^@+/, '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 24);
        if (cleanH) payload.handle = `@${cleanH}`;
      }
      if (profileUpdates.bio !== undefined) payload.bio = profileUpdates.bio.trim().slice(0, 160);
      if (profileUpdates.country !== undefined) payload.country = profileUpdates.country.trim().slice(0, 8);
      if (profileUpdates.province !== undefined) payload.province = profileUpdates.province.trim().slice(0, 40);
      if (profileUpdates.photoUrl !== undefined) payload.photoUrl = profileUpdates.photoUrl.trim().slice(0, 500);
      if (profileUpdates.avatarId !== undefined) payload.avatarId = profileUpdates.avatarId;
      if (profileUpdates.frameId !== undefined) payload.frameId = profileUpdates.frameId;
      if (profileUpdates.titleId !== undefined) payload.titleId = profileUpdates.titleId;
      if (profileUpdates.themeId !== undefined) payload.themeId = profileUpdates.themeId;
      if (profileUpdates.victoryFx !== undefined) payload.victoryFx = profileUpdates.victoryFx;
      if (profileUpdates.isPublic !== undefined) payload.isPublic = Boolean(profileUpdates.isPublic);
      await updateDoc(doc(db, 'public_profiles', uid), payload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `public_profiles/${uid}`);
    }
  }

  if (Object.keys(privateUpdates).length > 0) {
    try {
      const privPayload: Record<string, unknown> = { ...privateUpdates, updatedAt: serverTimestamp() };
      if (privateUpdates.blockedUids) privPayload.blockedUids = privateUpdates.blockedUids.slice(0, 100);
      if (privateUpdates.favoriteRooms) privPayload.favoriteRooms = privateUpdates.favoriteRooms.slice(0, 20);
      await updateDoc(doc(db, 'users', uid), privPayload);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    }
  }
}

export async function recordCompletedMatch(params: {
  user: User;
  matchId?: string;
  roomCode: string;
  mode: GameMode;
  categories: string[];
  roundCount: number;
  standings: Array<{ uid: string | null; name: string; score: number }>;
  userScore: number;
  didWin: boolean;
  isOnlineMultiplayer: boolean;
  roundsPreview?: MatchRoundPreview[];
}): Promise<PublicProfileDoc | null> {
  const uid = params.user.uid;
  if (!params.matchId) {
    // Offline local pass-and-play without server session skips XP mutation
    return null;
  }

  let attestation: MatchAttestation;
  let claimId: string;
  let seasonXpGain: number;
  let matchSummary: {
    matchId: string;
    roomCode: string;
    mode: GameMode;
    roundCount: number;
    categories: string[];
    winnerUid: string | null;
    winnerName: string;
    playerUids: string[];
    standingsSummary: Array<{ name: string; score: number }>;
  };

  try {
    const resp = await authFetch('/api/matches/attest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        matchId: params.matchId,
      }),
    });
    if (!resp.ok) {
      return null;
    }
    const data = (await resp.json()) as {
      attestation?: MatchAttestation;
      claimId?: string;
      seasonXp?: number;
      matchSummary?: typeof matchSummary;
    };
    if (!data.attestation || !data.claimId || !data.matchSummary) {
      return null;
    }
    attestation = data.attestation;
    claimId = data.claimId;
    seasonXpGain = typeof data.seasonXp === 'number' ? data.seasonXp : Math.round(attestation.validatedXp * 0.85);
    matchSummary = data.matchSummary;
  } catch {
    return null;
  }

  const safeValidatedScore = attestation.validatedScore;
  const safeGainedXp = attestation.validatedXp;
  const serverDidWin = attestation.didWin;

  let updatedProfile: PublicProfileDoc | null = null;
  try {
    const pubRef = doc(db, 'public_profiles', uid);
    const snap = await getDoc(pubRef);
    if (!snap.exists()) return null;
    const prev = snap.data() as PublicProfileDoc;
    if (prev.isBanned) return prev;
    if (prev.lastAttestedMatchId === attestation.matchId) return prev;

    const today = todayIso();
    const sameDay = prev.dailyMissionDate === today;
    const nextDailyGames = (sameDay ? prev.dailyGamesToday || 0 : 0) + 1;
    const nextDailyChallengeDone =
      (sameDay ? Boolean(prev.dailyChallengeDone) : false) || matchSummary.mode === 'daily_challenge';

    let missionBonusXp = 0;
    if (nextDailyGames === 2 && sameDay && (prev.dailyGamesToday || 0) < 2) {
      missionBonusXp += 120;
    }
    if (matchSummary.mode === 'daily_challenge' && !(sameDay && prev.dailyChallengeDone)) {
      missionBonusXp += 200;
    }

    const totalDeltaXp = Math.min(safeGainedXp + 320, safeGainedXp + missionBonusXp);
    const nextXp = prev.xp + totalDeltaXp;
    const nextSeasonXp =
      (prev.seasonId === CURRENT_SEASON.id ? prev.seasonXp || 0 : 0) + seasonXpGain + missionBonusXp;
    const nextLevel = calculateLevelFromXp(nextXp).level;
    const nextWinStreak = serverDidWin ? prev.winStreak + 1 : 0;
    const nextGamesPlayed = prev.gamesPlayed + 1;

    const achievements = new Set(prev.achievements || []);
    const achievementDates: Record<string, string> = { ...(prev.achievementDates || {}) };
    const addAchievement = (id: string) => {
      if (!achievements.has(id)) {
        achievements.add(id);
        achievementDates[id] = today;
      } else if (!achievementDates[id]) {
        achievementDates[id] = today;
      }
    };
    const medals = new Set(prev.medals || []);

    if (serverDidWin) addAchievement('first_victory');
    if (matchSummary.mode === 'lightning') addAchievement('lightning_reflex');
    if (safeValidatedScore >= 80) addAchievement('angola_master');
    if (nextWinStreak >= 3) {
      addAchievement('streak_3');
      medals.add('streak_gold');
    }
    if (params.isOnlineMultiplayer) addAchievement('social_host');
    if (serverDidWin && (matchSummary.mode === 'national_championship' || matchSummary.mode === 'daily_challenge')) {
      addAchievement('national_champion');
      medals.add('palanca_badge');
    }
    if (matchSummary.mode === 'marathon' || matchSummary.mode === 'advanced_survival') {
      addAchievement('marathon_survivor');
    }
    if (safeValidatedScore >= 150) {
      addAchievement('secret_palanca');
    }
    if (nextGamesPlayed >= 25) {
      addAchievement('secret_centurion');
    }
    if (nextLevel >= 5) medals.add('veteran_luanda');
    if (serverDidWin) medals.add('champion_crown');

    const nextRecords = mergePersonalRecords(prev.personalRecords, {
      bestRoundScore: attestation.bestRoundScore,
      validWords: attestation.validWords,
      uniqueWords: attestation.uniqueWords,
      stopsTriggered: attestation.stopsTriggered,
      isMvp: attestation.isMvp,
      matchScore: safeValidatedScore,
      winStreak: nextWinStreak,
    });
    if (nextRecords.mvpCount >= 1) {
      medals.add('mvp_award');
    }

    const unlockedCosmetics = new Set([
      ...(prev.unlockedCosmetics || []),
      ...computeProgressionUnlocks({
        level: nextLevel,
        wins: prev.wins + (serverDidWin ? 1 : 0),
        gamesPlayed: nextGamesPlayed,
        bestScore: Math.max(prev.bestScore, safeValidatedScore),
        seasonXp: nextSeasonXp,
        mvpCount: nextRecords.mvpCount,
        achievements: Array.from(achievements),
      }),
    ]);

    const coinsGain = Math.max(0, Math.min(250, Math.round(attestation.coinsReward || 0)));
    const ratingDelta = Math.max(-50, Math.min(50, Math.round(attestation.ratingDelta || 0)));
    const reputationDelta = Math.max(-50, Math.min(25, Math.round(attestation.reputationDelta ?? 5)));
    const nextCoins = Math.max(0, (prev.coins || 0) + coinsGain);
    const nextRating = Math.max(0, Math.min(10000, (prev.competitiveRating ?? 1000) + ratingDelta));
    const nextReputation = Math.max(0, Math.min(5000, (prev.reputation ?? 100) + reputationDelta));

    const unlockedCosmeticsFinal = new Set([
      ...Array.from(unlockedCosmetics),
      ...computeProgressionUnlocks({
        level: nextLevel,
        wins: prev.wins + (serverDidWin ? 1 : 0),
        gamesPlayed: nextGamesPlayed,
        bestScore: Math.max(prev.bestScore, safeValidatedScore),
        seasonXp: nextSeasonXp,
        mvpCount: nextRecords.mvpCount,
        reputation: nextReputation,
        achievements: Array.from(achievements),
      }),
    ]);

    const updatedFields = {
      xp: nextXp,
      seasonXp: nextSeasonXp,
      seasonId: CURRENT_SEASON.id,
      level: nextLevel,
      coins: nextCoins,
      reputation: nextReputation,
      competitiveRating: nextRating,
      wins: prev.wins + (serverDidWin ? 1 : 0),
      losses: (prev.losses || 0) + (serverDidWin ? 0 : 1),
      gamesPlayed: nextGamesPlayed,
      bestScore: Math.max(prev.bestScore, safeValidatedScore),
      weeklyScore: prev.weeklyScore + safeValidatedScore,
      monthlyScore: prev.monthlyScore + safeValidatedScore,
      winStreak: nextWinStreak,
      medals: Array.from(medals).slice(0, 30),
      achievements: Array.from(achievements).slice(0, 40),
      achievementDates,
      unlockedCosmetics: Array.from(unlockedCosmeticsFinal).slice(0, 60),
      personalRecords: nextRecords,
      dailyMissionDate: today,
      dailyGamesToday: nextDailyGames,
      dailyChallengeDone: nextDailyChallengeDone,
      lastAttestedMatchId: attestation.matchId,
      updatedAt: serverTimestamp(),
    };

    // Atomic batch: create immutable /match_claims/{claimId} + update /public_profiles/{uid} together
    const batch = writeBatch(db);
    batch.set(doc(db, 'match_claims', claimId), {
      matchId: attestation.matchId,
      uid,
      roomCode: attestation.roomCode,
      mode: attestation.mode,
      validatedScore: safeValidatedScore,
      validatedXp: safeGainedXp,
      seasonXp: seasonXpGain,
      coinsReward: coinsGain,
      reputationDelta,
      ratingDelta,
      didWin: serverDidWin,
      isMvp: Boolean(attestation.isMvp),
      validWords: Math.max(0, Math.round(attestation.validWords || 0)),
      uniqueWords: Math.max(0, Math.round(attestation.uniqueWords || 0)),
      stopsTriggered: Math.max(0, Math.round(attestation.stopsTriggered || 0)),
      bestRoundScore: Math.max(0, Math.round(attestation.bestRoundScore || 0)),
      roundCount: attestation.roundCount,
      signature: attestation.signature,
      nonce: attestation.nonce,
      createdAt: serverTimestamp(),
    });
    batch.update(pubRef, updatedFields);
    await batch.commit();
    updatedProfile = { ...prev, ...updatedFields };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `public_profiles/${uid}`);
  }

  // Persist shared match history summary if not already written by another participant
  try {
    const matchRef = doc(db, 'matches', matchSummary.matchId);
    const existingMatch = await getDoc(matchRef).catch(() => null);
    if (!existingMatch?.exists()) {
      const sanitizedPreview = Array.isArray(params.roundsPreview)
        ? params.roundsPreview.slice(0, 15).map((r) => ({
            round: Math.max(1, Math.min(100, Math.round(r.round || 1))),
            letter: String(r.letter || '?').slice(0, 4),
            ...(r.winnerName ? { winnerName: String(r.winnerName).slice(0, 28) } : {}),
            ...(typeof r.topScore === 'number' ? { topScore: Math.max(0, Math.round(r.topScore)) } : {}),
            ...(r.stoppedByName ? { stoppedByName: String(r.stoppedByName).slice(0, 28) } : {}),
            ...(Array.isArray(r.sampleEntries)
              ? {
                  sampleEntries: r.sampleEntries.slice(0, 6).map((e) => ({
                    playerName: String(e.playerName || '').slice(0, 24),
                    category: String(e.category || '').slice(0, 32),
                    answer: String(e.answer || '').slice(0, 48),
                    points: Math.max(0, Math.round(e.points || 0)),
                  })),
                }
              : {}),
          }))
        : undefined;

      await setDoc(matchRef, {
        roomCode: (matchSummary.roomCode || 'LOCAL').slice(0, 24),
        mode: matchSummary.mode,
        hostUid: uid,
        winnerUid: matchSummary.winnerUid || uid,
        winnerName: matchSummary.winnerName.slice(0, 32),
        playerUids: matchSummary.playerUids.slice(0, 12),
        standingsSummary: matchSummary.standingsSummary.slice(0, 12),
        categories: matchSummary.categories.slice(0, 20),
        roundCount: Math.max(1, Math.min(100, matchSummary.roundCount || 1)),
        validatedXp: safeGainedXp,
        attestationSignature: attestation.signature.slice(0, 128),
        ...(sanitizedPreview && sanitizedPreview.length > 0 ? { roundsPreview: sanitizedPreview } : {}),
        isPublic: true,
        createdAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking if concurrent participant already persisted the match doc
  }

  return updatedProfile;
}

export interface ServerMissionStatusItem {
  id: string;
  cadence: 'daily' | 'weekly';
  periodKey: string;
  target: number;
  progress: number;
  completed: boolean;
  claimed: boolean;
  xpReward: number;
}

export async function fetchServerMissionProgress(): Promise<{
  dailyDate: string;
  weekKey: string;
  missions: ServerMissionStatusItem[];
} | null> {
  try {
    const resp = await authFetch('/api/missions/progress');
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      dailyDate?: string;
      weekKey?: string;
      missions?: ServerMissionStatusItem[];
    };
    if (!Array.isArray(data.missions)) return null;
    return {
      dailyDate: data.dailyDate || todayIso(),
      weekKey: data.weekKey || '',
      missions: data.missions,
    };
  } catch {
    return null;
  }
}

export async function claimMissionReward(
  user: User,
  missionId: string,
): Promise<{
  profile: PublicProfileDoc;
  rewardXp: number;
  rewardCoins: number;
  leveledUp: boolean;
  newLevel: number;
}> {
  const uid = user.uid;
  const resp = await authFetch('/api/missions/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ missionId }),
  });
  const payload = (await resp.json().catch(() => ({}))) as {
    claimId?: string;
    attestation?: MissionClaimAttestation;
    error?: string;
  };
  if (!resp.ok || !payload.claimId || !payload.attestation) {
    throw new Error(payload.error || 'Não foi possível validar o resgate desta missão.');
  }

  const { claimId, attestation } = payload;
  const pubRef = doc(db, 'public_profiles', uid);
  const snap = await getDoc(pubRef);
  if (!snap.exists()) {
    throw new Error('Perfil público não encontrado.');
  }
  const prev = snap.data() as PublicProfileDoc;
  if (prev.isBanned) {
    throw new Error('Conta restrita para progressão.');
  }

  const nextXp = prev.xp + attestation.rewardXp;
  const nextSeasonXp =
    (prev.seasonId === CURRENT_SEASON.id ? prev.seasonXp || 0 : 0) + attestation.seasonXp;
  const rewardCoins = Math.max(0, Math.min(120, Math.round(attestation.rewardCoins || 0)));
  const nextCoins = Math.max(0, (prev.coins || 0) + rewardCoins);
  const nextLevel = calculateLevelFromXp(nextXp).level;
  const claimPeriodKey = `${attestation.missionId}_${attestation.periodKey}`;
  const claimedMissions = Array.from(
    new Set([claimPeriodKey, ...(prev.claimedMissions || [])]),
  ).slice(0, 80);

  const unlockedCosmetics = Array.from(
    new Set([
      ...(prev.unlockedCosmetics || []),
      ...computeProgressionUnlocks({
        level: nextLevel,
        wins: prev.wins,
        gamesPlayed: prev.gamesPlayed,
        bestScore: prev.bestScore,
        seasonXp: nextSeasonXp,
        mvpCount: prev.personalRecords?.mvpCount || 0,
        achievements: prev.achievements || [],
      }),
    ]),
  ).slice(0, 60);

  const updatedFields = {
    xp: nextXp,
    seasonXp: nextSeasonXp,
    seasonId: CURRENT_SEASON.id,
    level: nextLevel,
    coins: nextCoins,
    claimedMissions,
    unlockedCosmetics,
    lastMissionClaimId: claimId,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'mission_claims', claimId), {
      missionId: attestation.missionId,
      periodKey: attestation.periodKey,
      uid,
      cadence: attestation.cadence,
      rewardXp: attestation.rewardXp,
      seasonXp: attestation.seasonXp,
      rewardCoins,
      signature: attestation.signature,
      nonce: attestation.nonce,
      createdAt: serverTimestamp(),
    });
    batch.update(pubRef, updatedFields);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `mission_claims/${claimId}`);
  }

  return {
    profile: { ...prev, ...updatedFields },
    rewardXp: attestation.rewardXp,
    rewardCoins,
    leveledUp: nextLevel > prev.level,
    newLevel: nextLevel,
  };
}

export async function purchaseShopItem(
  user: User,
  itemId: string,
): Promise<{
  profile: PublicProfileDoc;
  itemId: string;
  cosmeticId: string;
  category: ShopPurchaseAttestation['category'];
  priceCoins: number;
}> {
  const uid = user.uid;
  const pubRef = doc(db, 'public_profiles', uid);
  const snap = await getDoc(pubRef);
  if (!snap.exists()) {
    throw new Error('Perfil público não encontrado.');
  }
  const prev = snap.data() as PublicProfileDoc;
  if (prev.isBanned) {
    throw new Error('Conta restrita para compras na Loja Prime.');
  }

  const resp = await authFetch('/api/shop/purchase', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      itemId,
      reportedCoins: prev.coins || 0,
      unlockedCosmetics: prev.unlockedCosmetics || [],
    }),
  });
  const payload = (await resp.json().catch(() => ({}))) as {
    claimId?: string;
    attestation?: ShopPurchaseAttestation;
    error?: string;
  };
  const resolvedClaimId = payload.claimId || payload.attestation?.claimId;
  if (!resp.ok || !resolvedClaimId || !payload.attestation) {
    throw new Error(payload.error || 'Não foi possível concluir a compra na Loja Prime.');
  }

  const att = payload.attestation;
  const nextCoins = Math.max(0, (prev.coins || 0) - att.priceCoins);
  const unlockedCosmetics = Array.from(
    new Set([...(prev.unlockedCosmetics || []), att.cosmeticId]),
  ).slice(0, 60);
  const nextAchievements = Array.from(
    new Set([...(prev.achievements || []), 'eco_collector']),
  ).slice(0, 40);

  const updatedFields = {
    coins: nextCoins,
    unlockedCosmetics,
    achievements: nextAchievements,
    lastShopClaimId: att.claimId,
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'shop_claims', att.claimId), {
      claimId: att.claimId,
      uid,
      itemId: att.itemId,
      cosmeticId: att.cosmeticId,
      category: att.category,
      priceCoins: att.priceCoins,
      signature: att.signature,
      nonce: att.nonce,
      createdAt: serverTimestamp(),
    });
    batch.update(pubRef, updatedFields);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shop_claims/${att.claimId}`);
  }

  return {
    profile: { ...prev, ...updatedFields },
    itemId: att.itemId,
    cosmeticId: att.cosmeticId,
    category: att.category,
    priceCoins: att.priceCoins,
  };
}

export async function fetchShopHistory(uid: string): Promise<ShopTransactionRecord[]> {
  const merged = new Map<string, ShopTransactionRecord>();
  try {
    const resp = await authFetch('/api/shop/history');
    if (resp.ok) {
      const data = (await resp.json()) as { transactions?: ShopTransactionRecord[] };
      for (const tx of data.transactions || []) {
        merged.set(tx.id, tx);
      }
    }
  } catch {
    // Non-blocking fallback to Firestore shop_claims
  }

  try {
    const q = query(
      collection(db, 'shop_claims'),
      where('uid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(30),
    );
    const snap = await getDocs(q).catch(async (err) => {
      if (isMissingIndexError(err)) {
        return getDocs(query(collection(db, 'shop_claims'), where('uid', '==', uid), limit(30)));
      }
      throw err;
    });
    for (const d of snap.docs) {
      const claim = d.data() as {
        claimId: string;
        itemId: string;
        priceCoins: number;
        createdAt?: unknown;
      };
      const id = claim.claimId || d.id;
      if (!merged.has(id)) {
        merged.set(id, {
          id,
          kind: 'purchase',
          itemId: claim.itemId,
          label: `Compra: ${claim.itemId}`,
          coinsDelta: -Math.abs(claim.priceCoins || 0),
          verified: true,
          createdAt: createdAtMillis(claim.createdAt) || Date.now(),
        });
      }
    }
  } catch {
    // Keep server ledger entries if Firestore query fails
  }

  return Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export async function fetchLeaderboard(
  sortField: 'xp' | 'weeklyScore' | 'monthlyScore' | 'seasonXp' = 'xp',
  filters?: { country?: string; province?: string },
): Promise<PublicProfileDoc[]> {
  try {
    const constraints = [where('isPublic', '==', true)];
    if (filters?.country) constraints.push(where('country', '==', filters.country));
    if (filters?.province) constraints.push(where('province', '==', filters.province));

    const q = query(
      collection(db, 'public_profiles'),
      ...constraints,
      orderBy(sortField, 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PublicProfileDoc);
  } catch (err) {
    if (isMissingIndexError(err)) {
      try {
        const fallbackQ = query(
          collection(db, 'public_profiles'),
          where('isPublic', '==', true),
          limit(120),
        );
        const snap = await getDocs(fallbackQ);
        return snap.docs
          .map((d) => d.data() as PublicProfileDoc)
          .filter((p) => {
            if (filters?.country && p.country !== filters.country) return false;
            if (filters?.province && p.province !== filters.province) return false;
            return true;
          })
          .sort((a, b) => (Number(b[sortField]) || 0) - (Number(a[sortField]) || 0))
          .slice(0, 50);
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, 'public_profiles');
      }
    }
    handleFirestoreError(err, OperationType.LIST, 'public_profiles');
  }
}

export async function fetchModeLeaderboard(mode: GameMode): Promise<Array<{ name: string; bestScore: number; wins: number }>> {
  try {
    const q = query(
      collection(db, 'matches'),
      where('isPublic', '==', true),
      limit(120),
    );
    const snap = await getDocs(q);
    const agg = new Map<string, { name: string; bestScore: number; wins: number }>();
    for (const d of snap.docs) {
      const m = d.data() as MatchRecordDoc;
      if (m.mode !== mode) continue;
      for (const s of m.standingsSummary || []) {
        const prev = agg.get(s.name) || { name: s.name, bestScore: 0, wins: 0 };
        prev.bestScore = Math.max(prev.bestScore, s.score || 0);
        if (m.winnerName === s.name) prev.wins += 1;
        agg.set(s.name, prev);
      }
    }
    return Array.from(agg.values())
      .sort((a, b) => b.bestScore - a.bestScore)
      .slice(0, 20);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'matches');
  }
}

export async function fetchUserMatches(uid: string): Promise<MatchRecordDoc[]> {
  try {
    const q = query(
      collection(db, 'matches'),
      where('playerUids', 'array-contains', uid),
      orderBy('createdAt', 'desc'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MatchRecordDoc, 'id'>) }));
  } catch (err) {
    if (isMissingIndexError(err)) {
      try {
        const fallbackQ = query(
          collection(db, 'matches'),
          where('playerUids', 'array-contains', uid),
          limit(50),
        );
        const snap = await getDocs(fallbackQ);
        return snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<MatchRecordDoc, 'id'>) }))
          .sort((a, b) => createdAtMillis(b.createdAt) - createdAtMillis(a.createdAt))
          .slice(0, 20);
      } catch (fallbackErr) {
        handleFirestoreError(fallbackErr, OperationType.LIST, 'matches');
      }
    }
    handleFirestoreError(err, OperationType.LIST, 'matches');
  }
}

export async function fetchFriendships(uid: string): Promise<FriendshipDoc[]> {
  try {
    const qA = query(collection(db, 'friendships'), where('userA', '==', uid), limit(40));
    const qB = query(collection(db, 'friendships'), where('userB', '==', uid), limit(40));
    const [sA, sB] = await Promise.all([getDocs(qA), getDocs(qB)]);
    const map = new Map<string, FriendshipDoc>();
    sA.docs.forEach((d) => map.set(d.id, { id: d.id, ...(d.data() as Omit<FriendshipDoc, 'id'>) }));
    sB.docs.forEach((d) => map.set(d.id, { id: d.id, ...(d.data() as Omit<FriendshipDoc, 'id'>) }));
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'friendships');
  }
}

export async function sendFriendRequest(params: {
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
}): Promise<void> {
  if (params.fromUid === params.toUid) return;
  const [userA, userB] = [params.fromUid, params.toUid].sort();
  const id = `f_${userA}_${userB}`;
  try {
    await setDoc(doc(db, 'friendships', id), {
      userA,
      userB,
      requesterUid: params.fromUid,
      requesterName: params.fromName.slice(0, 32),
      targetName: params.toName.slice(0, 32),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await sendNotification({
      toUid: params.toUid,
      fromUid: params.fromUid,
      fromName: params.fromName,
      type: 'friend_request',
      title: 'Pedido de Amizade',
      body: `${params.fromName} quer adicionar-te aos amigos no ULEVO STOP.`,
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `friendships/${id}`);
  }
}

export async function updateFriendshipStatus(
  id: string,
  status: 'accepted' | 'blocked',
): Promise<void> {
  try {
    await updateDoc(doc(db, 'friendships', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `friendships/${id}`);
  }
}

export async function removeFriendship(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'friendships', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `friendships/${id}`);
  }
}

export async function submitReport(params: {
  reporterUid: string;
  targetUid?: string;
  targetName?: string;
  reason: string;
  details: string;
  roomCode?: string;
}): Promise<void> {
  const id = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'reports', id), {
      reporterUid: params.reporterUid,
      targetUid: (params.targetUid || '').slice(0, 128),
      targetName: (params.targetName || '').slice(0, 40),
      reason: params.reason.trim().slice(0, 80),
      details: params.details.trim().slice(0, 500),
      roomCode: (params.roomCode || '').slice(0, 24),
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
  }
}

const FS_CACHE_TTL_MS = 30_000;
let officialCategoriesCache: { data: CategoryPackDoc[]; expiresAt: number } | null = null;
let appConfigCache: { data: AppConfigDoc | null; expiresAt: number } | null = null;
let seasonsCache: { data: SeasonDoc[]; expiresAt: number } | null = null;

export async function fetchOfficialCategories(forceRefresh = false): Promise<CategoryPackDoc[]> {
  if (!forceRefresh && officialCategoriesCache && officialCategoriesCache.expiresAt > Date.now()) {
    return officialCategoriesCache.data;
  }
  try {
    const q = query(
      collection(db, 'categories_custom'),
      where('isOfficial', '==', true),
      limit(30),
    );
    const snap = await getDocs(q);
    const data = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CategoryPackDoc, 'id'>) }));
    officialCategoriesCache = { data, expiresAt: Date.now() + FS_CACHE_TTL_MS };
    return data;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'categories_custom');
  }
}

export async function saveCategoryPack(params: {
  id?: string;
  name: string;
  language: LanguageCode;
  items: string[];
  isOfficial: boolean;
  createdBy: string;
}): Promise<void> {
  const id = params.id || `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await setDoc(doc(db, 'categories_custom', id), {
      name: params.name.trim().slice(0, 60),
      language: params.language,
      items: params.items.map((x) => x.trim().slice(0, 40)).filter(Boolean).slice(0, 20),
      isOfficial: params.isOfficial,
      createdBy: params.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    officialCategoriesCache = null;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `categories_custom/${id}`);
  }
}

export async function deleteCategoryPack(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'categories_custom', id));
    officialCategoriesCache = null;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories_custom/${id}`);
  }
}

export async function fetchAppConfig(forceRefresh = false): Promise<AppConfigDoc | null> {
  if (!forceRefresh && appConfigCache && appConfigCache.expiresAt > Date.now()) {
    return appConfigCache.data;
  }
  try {
    const snap = await getDoc(doc(db, 'config', 'app'));
    const data = snap.exists() ? (snap.data() as AppConfigDoc) : null;
    appConfigCache = { data, expiresAt: Date.now() + FS_CACHE_TTL_MS };
    return data;
  } catch {
    return appConfigCache?.data ?? null;
  }
}

export async function saveAppConfig(cfg: AppConfigDoc): Promise<void> {
  try {
    await setDoc(doc(db, 'config', 'app'), {
      maxPlayersPerRoom: Math.max(2, Math.min(24, cfg.maxPlayersPerRoom)),
      defaultRoundDuration: Math.max(20, Math.min(300, cfg.defaultRoundDuration)),
      maintenanceMode: Boolean(cfg.maintenanceMode),
      featuredEventTitle: cfg.featuredEventTitle.trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
    appConfigCache = null;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'config/app');
  }
}

// Tournaments
export async function fetchTournaments(uid?: string): Promise<TournamentDoc[]> {
  try {
    const q = query(collection(db, 'tournaments'), where('visibility', '==', 'public'), limit(30));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TournamentDoc, 'id'>) }));
    if (uid) {
      const ownQ = query(
        collection(db, 'tournaments'),
        where('participantUids', 'array-contains', uid),
        limit(20),
      );
      const ownSnap = await getDocs(ownQ).catch(() => null);
      if (ownSnap) {
        const map = new Map<string, TournamentDoc>(list.map((t) => [t.id, t]));
        ownSnap.docs.forEach((d) => map.set(d.id, { id: d.id, ...(d.data() as Omit<TournamentDoc, 'id'>) }));
        return Array.from(map.values()).sort((a, b) => createdAtMillis(b.createdAt) - createdAtMillis(a.createdAt));
      }
    }
    return list.sort((a, b) => createdAtMillis(b.createdAt) - createdAtMillis(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'tournaments');
  }
}

export async function createTournament(params: {
  title: string;
  mode: GameMode;
  visibility: 'public' | 'private';
  scopeTier?: TournamentScopeTier;
  institution?: string;
  province?: string;
  maxParticipants: number;
  hostUid: string;
  hostName: string;
}): Promise<string> {
  const id = `trn_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const cleanInstitution = (params.institution || '').trim().slice(0, 80);
  const hostClean = params.hostName.slice(0, 32);
  try {
    await setDoc(doc(db, 'tournaments', id), {
      title: params.title.trim().slice(0, 80),
      mode: params.mode,
      visibility: params.visibility,
      status: 'open',
      stage: 'qualifiers',
      ...(params.scopeTier ? { scopeTier: params.scopeTier } : {}),
      ...(cleanInstitution ? { institution: cleanInstitution } : {}),
      province: (params.province || 'Luanda').slice(0, 40),
      hostUid: params.hostUid,
      hostName: hostClean,
      maxParticipants: Math.max(2, Math.min(32, params.maxParticipants)),
      participantUids: [params.hostUid],
      participantNames: [hostClean],
      groupStandings: buildTournamentGroups([hostClean]),
      schedule: generateChampionshipSchedule([hostClean]),
      championHistory: [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `tournaments/${id}`);
  }
}

export async function joinTournament(t: TournamentDoc, uid: string, name: string): Promise<void> {
  if (t.participantUids.includes(uid)) return;
  if (t.participantUids.length >= t.maxParticipants) {
    throw new Error('Este torneio já atingiu o número máximo de participantes.');
  }
  try {
    await updateDoc(doc(db, 'tournaments', t.id), {
      participantUids: [...t.participantUids, uid].slice(0, 32),
      participantNames: [...(t.participantNames || []), name.slice(0, 32)].slice(0, 32),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tournaments/${t.id}`);
  }
}

export async function updateTournamentState(
  id: string,
  updates: Partial<
    Pick<
      TournamentDoc,
      | 'status'
      | 'roomCode'
      | 'winnerName'
      | 'championName'
      | 'bracketMatches'
      | 'stage'
      | 'groupStandings'
      | 'schedule'
      | 'championHistory'
    >
  >,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'tournaments', id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `tournaments/${id}`);
  }
}

export async function generateAndSaveTournamentBracket(t: TournamentDoc): Promise<TournamentBracketMatch[]> {
  const names =
    t.participantNames && t.participantNames.length > 0
      ? t.participantNames
      : [t.hostName];
  const bracketMatches = buildTournamentBracket(names);
  const groupStandings = buildTournamentGroups(names);
  const schedule = generateChampionshipSchedule(names);
  await updateTournamentState(t.id, {
    status: 'active',
    stage: t.stage && t.stage !== 'qualifiers' ? t.stage : 'groups',
    groupStandings,
    schedule,
    bracketMatches,
  });
  return bracketMatches;
}

export async function updateTournamentStageAndSchedule(
  t: TournamentDoc,
  stage: TournamentStage,
): Promise<void> {
  const names =
    t.participantNames && t.participantNames.length > 0 ? t.participantNames : [t.hostName];
  const groupStandings =
    t.groupStandings && t.groupStandings.length >= names.length
      ? t.groupStandings
      : buildTournamentGroups(names);
  const schedule =
    t.schedule && t.schedule.length > 0 ? t.schedule : generateChampionshipSchedule(names);
  await updateTournamentState(t.id, {
    stage,
    status: stage === 'completed' ? 'completed' : stage === 'qualifiers' ? 'open' : 'active',
    groupStandings,
    schedule,
  });
}

export async function recordChampionshipWinner(
  t: TournamentDoc,
  winnerName: string,
  province?: string,
  score?: number,
): Promise<void> {
  const cleanWinner = winnerName.trim().slice(0, 32);
  if (!cleanWinner) return;
  const entry: TournamentChampionRecord = {
    seasonOrEdition: t.title.slice(0, 40),
    championName: cleanWinner,
    province: (province || t.province || 'Angola').slice(0, 40),
    ...(typeof score === 'number' ? { score } : {}),
    wonAt: todayIso(),
  };
  const nextHistory = [entry, ...(t.championHistory || [])].slice(0, 20);
  await updateTournamentState(t.id, {
    stage: 'completed',
    status: 'completed',
    winnerName: cleanWinner,
    championName: cleanWinner,
    championHistory: nextHistory,
  });
}

export async function advanceTournamentBracketMatch(
  t: TournamentDoc,
  matchId: string,
  winnerName: string,
): Promise<{ bracketMatches: TournamentBracketMatch[]; championName?: string }> {
  const current = Array.isArray(t.bracketMatches) ? [...t.bracketMatches] : [];
  const nextBracket: TournamentBracketMatch[] = current.map((m) =>
    m.id === matchId ? { ...m, winnerName, status: 'completed' as const } : m,
  );
  const allDone = nextBracket.length > 0 && nextBracket.every((m) => m.status === 'completed' && m.winnerName);
  let championName: string | undefined;

  if (allDone) {
    const winners = nextBracket
      .map((m) => m.winnerName)
      .filter((w): w is string => Boolean(w));
    if (winners.length === 1) {
      championName = winners[0];
    } else if (winners.length >= 2) {
      const nextStage = buildTournamentBracket(winners).map((m, i) => ({
        ...m,
        id: `r${nextBracket.length + i + 1}_${m.id}`,
      }));
      nextBracket.push(...nextStage);
    }
  }

  const nextHistory = championName
    ? [
        {
          seasonOrEdition: t.title.slice(0, 40),
          championName: championName.slice(0, 32),
          province: (t.province || 'Angola').slice(0, 40),
          wonAt: todayIso(),
        },
        ...(t.championHistory || []),
      ].slice(0, 20)
    : undefined;

  await updateTournamentState(t.id, {
    bracketMatches: nextBracket.slice(0, 16),
    ...(championName
      ? {
          stage: 'completed',
          status: 'completed',
          winnerName: championName,
          championName,
          championHistory: nextHistory,
        }
      : {}),
  });
  return { bracketMatches: nextBracket.slice(0, 16), championName };
}

// Private Direct Messages
export function makeThreadId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

export function subscribePrivateMessages(
  uid: string,
  otherUid: string,
  onMessages: (msgs: PrivateChatDoc[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const threadId = makeThreadId(uid, otherUid);
  const q = query(
    collection(db, 'private_chats'),
    where('participants', 'array-contains', uid),
    limit(80),
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PrivateChatDoc, 'id'>) }))
        .filter((m) => m.threadId === threadId)
        .sort((a, b) => createdAtMillis(a.createdAt) - createdAtMillis(b.createdAt));
      onMessages(list);
    },
    (err) => {
      onError?.(err);
    },
  );
}

export async function sendPrivateMessage(params: {
  senderUid: string;
  senderName: string;
  recipientUid: string;
  text: string;
}): Promise<void> {
  const clean = params.text.replace(/[<>]/g, '').trim().slice(0, 300);
  if (!clean) return;
  const id = `dm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const participants = [params.senderUid, params.recipientUid].sort();
  try {
    await setDoc(doc(db, 'private_chats', id), {
      threadId: participants.join('__'),
      participants,
      senderUid: params.senderUid,
      senderName: params.senderName.slice(0, 32),
      recipientUid: params.recipientUid,
      text: clean,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `private_chats/${id}`);
  }
}

// Player Groups & Communities
export async function fetchPlayerGroups(): Promise<PlayerGroupDoc[]> {
  try {
    const q = query(collection(db, 'player_groups'), where('isPublic', '==', true), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PlayerGroupDoc, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'player_groups');
  }
}

export async function createPlayerGroup(params: {
  name: string;
  tag: string;
  description: string;
  province: string;
  emblemGlyph?: string;
  motto?: string;
  ownerUid: string;
}): Promise<void> {
  const id = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'player_groups', id), {
      name: params.name.trim().slice(0, 50),
      tag: params.tag.trim().toUpperCase().slice(0, 8),
      description: params.description.trim().slice(0, 180),
      province: params.province.slice(0, 40),
      emblemGlyph: (params.emblemGlyph || '🛡️').slice(0, 16),
      motto: (params.motto || 'Unidos pela velocidade das palavras.').trim().slice(0, 120),
      totalXp: 0,
      wins: 0,
      ownerUid: params.ownerUid,
      memberUids: [params.ownerUid],
      captainUids: [],
      pendingInvites: [],
      rivalClubIds: [],
      clubWars: [],
      isPublic: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `player_groups/${id}`);
  }
}

export async function joinPlayerGroup(group: PlayerGroupDoc, uid: string): Promise<void> {
  if (group.memberUids.includes(uid)) return;
  try {
    await updateDoc(doc(db, 'player_groups', group.id), {
      memberUids: [...group.memberUids, uid].slice(0, 50),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `player_groups/${group.id}`);
  }
}

export async function leavePlayerGroup(group: PlayerGroupDoc, uid: string): Promise<void> {
  if (group.ownerUid === uid) {
    throw new Error('O fundador não pode abandonar o clube.');
  }
  const nextMembers = group.memberUids.filter((id) => id !== uid);
  try {
    await updateDoc(doc(db, 'player_groups', group.id), {
      memberUids: nextMembers,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `player_groups/${group.id}`);
  }
}

export async function promoteClubCaptain(group: PlayerGroupDoc, targetUid: string): Promise<void> {
  if (targetUid === group.ownerUid) return;
  const nextCaptains = Array.from(new Set([...(group.captainUids || []), targetUid])).slice(0, 15);
  try {
    await updateDoc(doc(db, 'player_groups', group.id), {
      captainUids: nextCaptains,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `player_groups/${group.id}`);
  }
}

export async function demoteClubCaptain(group: PlayerGroupDoc, targetUid: string): Promise<void> {
  const nextCaptains = (group.captainUids || []).filter((id) => id !== targetUid);
  try {
    await updateDoc(doc(db, 'player_groups', group.id), {
      captainUids: nextCaptains,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `player_groups/${group.id}`);
  }
}

export async function kickClubMember(group: PlayerGroupDoc, targetUid: string): Promise<void> {
  if (targetUid === group.ownerUid) {
    throw new Error('Não é possível remover o fundador do clube.');
  }
  const nextMembers = group.memberUids.filter((id) => id !== targetUid);
  try {
    await updateDoc(doc(db, 'player_groups', group.id), {
      memberUids: nextMembers,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `player_groups/${group.id}`);
  }
}

export async function inviteUserToClub(params: {
  group: PlayerGroupDoc;
  fromUid: string;
  fromName: string;
  toUid: string;
  toUsername: string;
}): Promise<void> {
  const cleanInvite: ClubInviteRecord = {
    uid: params.toUid,
    username: params.toUsername.slice(0, 28),
    invitedByUid: params.fromUid,
    createdAt: Date.now(),
  };
  const nextInvites = [
    cleanInvite,
    ...(params.group.pendingInvites || []).filter((inv) => inv.uid !== params.toUid),
  ].slice(0, 30);
  try {
    await updateDoc(doc(db, 'player_groups', params.group.id), {
      pendingInvites: nextInvites,
      updatedAt: serverTimestamp(),
    });
    await sendNotification({
      toUid: params.toUid,
      fromUid: params.fromUid,
      fromName: params.fromName,
      type: 'club_invite',
      title: `Convite do Clube [${params.group.tag}]`,
      body: `${params.fromName} convidou-te para o clube ${params.group.name}.`,
      ...(params.group.activeRoomCode ? { roomCode: params.group.activeRoomCode } : {}),
    }).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `player_groups/${params.group.id}`);
  }
}

export async function declareClubRivalry(params: {
  group: PlayerGroupDoc;
  rivalGroup: PlayerGroupDoc;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  if (params.group.id === params.rivalGroup.id) return;
  const nextRivals = Array.from(
    new Set([...(params.group.rivalClubIds || []), params.rivalGroup.id]),
  ).slice(0, 20);
  try {
    await updateDoc(doc(db, 'player_groups', params.group.id), {
      rivalClubIds: nextRivals,
      updatedAt: serverTimestamp(),
    });
    if (params.rivalGroup.ownerUid !== params.actorUid) {
      await sendNotification({
        toUid: params.rivalGroup.ownerUid,
        fromUid: params.actorUid,
        fromName: params.actorName,
        type: 'club_rivalry',
        title: `Rivalidade Declarada: [${params.group.tag}]`,
        body: `O clube ${params.group.name} desafiou o clube ${params.rivalGroup.name} como rival oficial!`,
      }).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `player_groups/${params.group.id}`);
  }
}

export async function startInterClubWar(params: {
  group: PlayerGroupDoc;
  rivalGroup: PlayerGroupDoc;
  roomCode?: string;
}): Promise<ClubWarMatch> {
  const war = buildInterClubWar({
    opponentClubId: params.rivalGroup.id,
    opponentClubName: params.rivalGroup.name,
    opponentTag: params.rivalGroup.tag,
    roomCode: params.roomCode,
  });
  const nextWars = [war, ...(params.group.clubWars || [])].slice(0, 20);
  try {
    await updateDoc(doc(db, 'player_groups', params.group.id), {
      clubWars: nextWars,
      updatedAt: serverTimestamp(),
    });
    return war;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `player_groups/${params.group.id}`);
  }
}

export async function recordInterClubWarScore(params: {
  group: PlayerGroupDoc;
  warId: string;
  clubScore: number;
  opponentScore: number;
}): Promise<void> {
  const cScore = Math.max(0, Math.round(params.clubScore));
  const oScore = Math.max(0, Math.round(params.opponentScore));
  const nextWars: ClubWarMatch[] = (params.group.clubWars || []).map((w) => {
    if (w.id !== params.warId) return w;
    return {
      ...w,
      clubScore: cScore,
      opponentScore: oScore,
      status: 'completed',
      winnerClubId: cScore >= oScore ? params.group.id : w.opponentClubId,
    };
  });
  const didWin = cScore > oScore;
  try {
    await updateDoc(doc(db, 'player_groups', params.group.id), {
      clubWars: nextWars,
      ...(didWin ? { wins: (params.group.wins || 0) + 1 } : {}),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `player_groups/${params.group.id}`);
  }
}

export async function setClubActiveRoom(groupId: string, roomCode: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'player_groups', groupId), {
      activeRoomCode: roomCode.trim().toUpperCase().slice(0, 16),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `player_groups/${groupId}`);
  }
}

// Notifications
export async function sendNotification(params: {
  toUid: string;
  fromUid: string;
  fromName: string;
  type: 'invite' | 'friend_request' | 'season_reward' | 'system' | 'club_invite' | 'club_rivalry';
  title: string;
  body: string;
  roomCode?: string;
}): Promise<void> {
  const id = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'notifications', id), {
      toUid: params.toUid,
      fromUid: params.fromUid,
      fromName: params.fromName.slice(0, 32),
      type: params.type,
      title: params.title.slice(0, 80),
      body: params.body.slice(0, 240),
      ...(params.roomCode ? { roomCode: params.roomCode.slice(0, 16) } : {}),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

export function subscribeNotifications(
  uid: string,
  onData: (items: NotificationDoc[]) => void,
  onError?: (err: unknown) => void,
): () => void {
  const q = query(collection(db, 'notifications'), where('toUid', '==', uid), limit(25));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationDoc, 'id'>) }))
        .sort((a, b) => createdAtMillis(b.createdAt) - createdAtMillis(a.createdAt));
      onData(items);
    },
    (err) => {
      if (onError) {
        onError(err);
      } else {
        try {
          handleFirestoreError(err, OperationType.LIST, 'notifications');
        } catch {
          // Swallow inside listener callback so React subscription teardown remains safe
        }
      }
    },
  );
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

// Learning Profile (AI Coach)
export async function fetchLearningProfile(uid: string): Promise<LearningProfileDoc | null> {
  try {
    const snap = await getDoc(doc(db, 'learning_logs', uid));
    return snap.exists() ? (snap.data() as LearningProfileDoc) : null;
  } catch {
    return null;
  }
}

export async function recordLearningOutcome(params: {
  uid: string;
  answeredCount: number;
  correctCount: number;
  weakCategories: string[];
  letter: string;
  score: number;
}): Promise<LearningProfileDoc> {
  const ref = doc(db, 'learning_logs', params.uid);
  const existingSnap = await getDoc(ref).catch(() => null);
  const prev = existingSnap?.exists() ? (existingSnap.data() as LearningProfileDoc) : null;

  const accuracy =
    params.answeredCount > 0 ? Math.round((params.correctCount / params.answeredCount) * 100) : 0;
  const nextWeak = Array.from(
    new Set([...params.weakCategories, ...(prev?.weakCategories || [])]),
  ).slice(0, 10);
  const nextHistory = [
    {
      date: todayIso(),
      letter: params.letter,
      accuracy,
      score: params.score,
    },
    ...(prev?.recentHistory || []),
  ].slice(0, 25);

  const nextDoc: LearningProfileDoc = {
    uid: params.uid,
    totalAnswered: (prev?.totalAnswered || 0) + params.answeredCount,
    totalCorrect: (prev?.totalCorrect || 0) + params.correctCount,
    weakCategories: nextWeak,
    recentHistory: nextHistory,
  };

  try {
    await setDoc(ref, {
      ...nextDoc,
      updatedAt: serverTimestamp(),
    });
    return nextDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `learning_logs/${params.uid}`);
  }
}

// Admin Dashboard, Seasons, Permissions & Audit
export async function fetchSeasons(forceRefresh = false): Promise<SeasonDoc[]> {
  if (!forceRefresh && seasonsCache && seasonsCache.expiresAt > Date.now()) {
    return seasonsCache.data;
  }
  try {
    const snap = await getDocs(query(collection(db, 'seasons'), limit(20)));
    const data = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SeasonDoc, 'id'>) }));
    seasonsCache = { data, expiresAt: Date.now() + FS_CACHE_TTL_MS };
    return data;
  } catch {
    return seasonsCache?.data ?? [];
  }
}

export async function saveSeasonConfig(season: Omit<SeasonDoc, 'id'>): Promise<void> {
  try {
    await setDoc(doc(db, 'seasons', season.seasonId), {
      ...season,
      updatedAt: serverTimestamp(),
    });
    seasonsCache = null;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `seasons/${season.seasonId}`);
  }
}

export async function recordAdminAuditLog(params: {
  adminUid: string;
  adminEmail: string;
  action: string;
  targetUid?: string;
  details: string;
}): Promise<void> {
  const id = `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  try {
    await setDoc(doc(db, 'admin_logs', id), {
      adminUid: params.adminUid,
      adminEmail: params.adminEmail.slice(0, 200),
      action: params.action.slice(0, 64),
      ...(params.targetUid ? { targetUid: params.targetUid.slice(0, 128) } : {}),
      details: params.details.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `admin_logs/${id}`);
  }
}

export async function setAdminRole(
  targetUid: string,
  targetEmail: string,
  grant: boolean,
  actor: { uid: string; email: string },
  role: Extract<AdminRoleTier, 'admin' | 'moderator'> = 'moderator',
): Promise<void> {
  try {
    if (grant) {
      const resp = await authFetch('/api/admin/roles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUid, targetEmail, role }),
      });
      const data = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        role?: {
          uid: string;
          email: string;
          role: 'admin' | 'moderator';
          active: boolean;
          permissions: string[];
          grantedByUid: string;
          grantSignature?: string;
        };
      };
      if (!resp.ok || !data.role) {
        throw new Error(data.error || 'Falha ao atribuir função administrativa no servidor.');
      }

      await setDoc(doc(db, 'admins', targetUid), {
        uid: data.role.uid,
        email: data.role.email.slice(0, 200),
        role: data.role.role,
        active: true,
        permissions: data.role.permissions,
        grantedByUid: data.role.grantedByUid || actor.uid,
        grantSignature: (data.role.grantSignature || '').slice(0, 128),
        createdAt: serverTimestamp(),
      });
    } else {
      const resp = await authFetch(`/api/admin/roles/${encodeURIComponent(targetUid)}`, {
        method: 'DELETE',
      });
      if (!resp.ok && resp.status !== 404) {
        const errData = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Falha ao revogar função administrativa.');
      }
      await deleteDoc(doc(db, 'admins', targetUid)).catch(() => {});
    }

    await recordAdminAuditLog({
      adminUid: actor.uid,
      adminEmail: actor.email,
      action: grant ? 'ADMIN_ROLE_GRANTED' : 'ADMIN_ROLE_REVOKED',
      targetUid,
      details: `${grant ? `Atribuída função ${role}` : 'Revogada função'} para ${targetEmail || targetUid}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `admins/${targetUid}`);
  }
}

export async function fetchAdminDashboardData(): Promise<{
  profiles: PublicProfileDoc[];
  reports: ReportDoc[];
  matches: MatchRecordDoc[];
  categories: CategoryPackDoc[];
  tournaments: TournamentDoc[];
  seasons: SeasonDoc[];
  adminLogs: AdminAuditDoc[];
  admins: AdminMemberDoc[];
}> {
  try {
    const [pSnap, rSnap, mSnap, cSnap, tSnap, sSnap, lSnap, aSnap] = await Promise.all([
      getDocs(query(collection(db, 'public_profiles'), limit(100))),
      getDocs(query(collection(db, 'reports'), limit(50))),
      getDocs(query(collection(db, 'matches'), orderBy('createdAt', 'desc'), limit(30))),
      getDocs(query(collection(db, 'categories_custom'), limit(50))),
      getDocs(query(collection(db, 'tournaments'), limit(30))),
      getDocs(query(collection(db, 'seasons'), limit(15))),
      getDocs(query(collection(db, 'admin_logs'), limit(40))),
      getDocs(query(collection(db, 'admins'), limit(30))),
    ]);
    return {
      profiles: pSnap.docs.map((d) => d.data() as PublicProfileDoc),
      reports: rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportDoc, 'id'>) })),
      matches: mSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MatchRecordDoc, 'id'>) })),
      categories: cSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CategoryPackDoc, 'id'>) })),
      tournaments: tSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TournamentDoc, 'id'>) })),
      seasons: sSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SeasonDoc, 'id'>) })),
      adminLogs: lSnap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AdminAuditDoc, 'id'>) }))
        .sort((a, b) => createdAtMillis(b.createdAt) - createdAtMillis(a.createdAt)),
      admins: aSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminMemberDoc, 'id'>) })),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin_dashboard');
  }
}

export async function resolveModerationReport(
  id: string,
  status: 'reviewed' | 'resolved',
  actor?: { uid: string; email: string },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'reports', id), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (actor) {
      await recordAdminAuditLog({
        adminUid: actor.uid,
        adminEmail: actor.email,
        action: 'REPORT_UPDATED',
        details: `Denúncia ${id} marcada como ${status}`,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${id}`);
  }
}

export async function setPlayerBanStatus(
  uid: string,
  isBanned: boolean,
  actor?: { uid: string; email: string },
): Promise<void> {
  try {
    await updateDoc(doc(db, 'public_profiles', uid), {
      isBanned,
      updatedAt: serverTimestamp(),
    });
    if (actor) {
      await recordAdminAuditLog({
        adminUid: actor.uid,
        adminEmail: actor.email,
        action: isBanned ? 'PLAYER_BANNED' : 'PLAYER_UNBANNED',
        targetUid: uid,
        details: `Estado de banimento alterado para ${isBanned}`,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `public_profiles/${uid}`);
  }
}

export async function fetchProfilesByUids(
  uids: string[],
): Promise<Record<string, { username: string; province?: string; avatarId?: string }>> {
  const unique = Array.from(new Set(uids.filter((u) => typeof u === 'string' && u.length > 0))).slice(0, 20);
  if (unique.length === 0) return {};
  const entries = await Promise.all(
    unique.map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, 'public_profiles', uid));
        if (!snap.exists()) return null;
        const d = snap.data() as PublicProfileDoc;
        return [uid, { username: d.username, province: d.province, avatarId: d.avatarId }] as const;
      } catch {
        return null;
      }
    }),
  );
  const out: Record<string, { username: string; province?: string; avatarId?: string }> = {};
  for (const item of entries) {
    if (item) out[item[0]] = item[1];
  }
  return out;
}

export interface LocalReplayRecord {
  id: string;
  mode: GameMode;
  roomCode: string;
  winnerName: string;
  standingsSummary: Array<{ name: string; score: number }>;
  categories: string[];
  roundCount: number;
  roundsPreview: MatchRoundPreview[];
  playedAt: string;
}

const LOCAL_REPLAY_KEY = 'ulevo_local_match_history';

export function saveLocalReplayRecord(record: LocalReplayRecord): void {
  try {
    const existing = loadLocalReplayRecords();
    const next = [record, ...existing.filter((r) => r.id !== record.id)].slice(0, 12);
    localStorage.setItem(LOCAL_REPLAY_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

export function loadLocalReplayRecords(): LocalReplayRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_REPLAY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalReplayRecord[];
    return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
  } catch {
    return [];
  }
}
