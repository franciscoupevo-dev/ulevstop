import React, { useEffect, useState } from 'react';
import {
  Award,
  Check,
  Coins,
  Download,
  Globe,
  LogIn,
  LogOut,
  Moon,
  Palette,
  Save,
  Shield,
  ShoppingBag,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Trophy,
  User as UserIcon,
  UserX,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { PWAInstallButton } from './PWAControls.tsx';
import {
  ACHIEVEMENTS,
  ANGOLAN_PROVINCES,
  AVATAR_CATALOG,
  CAREER_MILESTONES,
  CURRENT_SEASON,
  FRAME_CATALOG,
  MEDAL_CATALOG,
  MISSIONS_CATALOG,
  THEME_CATALOG,
  TITLE_CATALOG,
  VICTORY_FX_CATALOG,
  calculateLevelFromXp,
  computeProgressionUnlocks,
  getCompetitiveRankTier,
  getMissionPeriodKey,
  getProvinceFlag,
  getReputationTier,
  normalizeThemeId,
} from '../shared/gameEngine.ts';
import type {
  AvatarId,
  ColorScheme,
  EntranceFxLevel,
  FrameId,
  GameMode,
  LanguageCode,
  PlayerTitleId,
  SoundPackId,
  ThemeId,
  VictoryFxId,
} from '../shared/gameTypes.ts';
import { MODE_LABELS } from '../shared/i18n.ts';
import {
  type LocalReplayRecord,
  type MatchRecordDoc,
  type PublicProfileDoc,
  type ServerMissionStatusItem,
  type UserPrivateDoc,
  claimMissionReward,
  fetchProfilesByUids,
  fetchServerMissionProgress,
  fetchUserMatches,
  loadLocalReplayRecords,
  updateUserSettings,
} from '../lib/firestoreService.ts';
import { downloadPlayerProfileCard } from '../lib/shareCard.ts';
import { AudioHapticPanel } from './AudioHapticControl.tsx';
import {
  AwardEmblemBadge,
  TrophyMedalUnlockModal,
  type AwardUnlockItem,
} from './CelebrationEffects.tsx';
import { MatchReplayModal, type ReplayableMatchItem } from './MatchReplayModal.tsx';
import { LeagueBadge } from './RadialTimer.tsx';
import {
  isSoundMuted,
  playAchievementSound,
  playLevelUpSound,
  playXpRewardSound,
  setSoundMuted,
  subscribeAudioHapticSettings,
} from '../lib/soundFx.ts';
import {
  ARENA_THEMES,
  applyPlayProfile,
  getExperiencePrefs,
  subscribeExperiencePrefs,
  toggleFavoriteEmote,
  updateExperiencePrefs,
  type ExperiencePreferences,
} from '../lib/userPrefs.ts';

const EMOTE_PICKER_OPTIONS = ['🔥', '👏', '⚡', '👑', '🇦🇴', '🎯', '😂', '😱', '🥁', '💪', '🏆', '😎'];

interface ProfileViewProps {
  user: User | null;
  profile: PublicProfileDoc | null;
  privateData: UserPrivateDoc | null;
  language: LanguageCode;
  isAdmin?: boolean;
  themeId: ThemeId;
  colorScheme: ColorScheme;
  compactUi: boolean;
  soundPack: SoundPackId;
  onThemeChange: (theme: ThemeId) => void;
  onColorSchemeChange: (scheme: ColorScheme) => void;
  onCompactChange: (compact: boolean) => void;
  onSoundPackChange: (pack: SoundPackId) => void;
  onOpenAdmin?: () => void;
  onOpenShop?: () => void;
  onChangeLanguage: (lang: LanguageCode) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onProfileUpdated: () => void;
  onRematchMode?: (mode: GameMode) => void;
  onNotify: (msg: string) => void;
  onOpenMusicArena?: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  profile,
  privateData,
  language,
  isAdmin,
  themeId,
  colorScheme,
  compactUi,
  soundPack,
  onThemeChange,
  onColorSchemeChange,
  onCompactChange,
  onSoundPackChange,
  onOpenAdmin,
  onOpenShop,
  onChangeLanguage,
  onSignIn,
  onSignOut,
  onProfileUpdated,
  onRematchMode,
  onNotify,
  onOpenMusicArena,
}) => {
  const [username, setUsername] = useState(profile?.username || '');
  const [handle, setHandle] = useState(profile?.handle || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [country, setCountry] = useState(profile?.country || 'AO');
  const [province, setProvince] = useState(profile?.province || 'Luanda');
  const [photoUrl, setPhotoUrl] = useState(profile?.photoUrl || '');
  const [avatarId, setAvatarId] = useState<AvatarId>(profile?.avatarId || 'crown_pro');
  const [frameId, setFrameId] = useState<FrameId>(profile?.frameId || 'none');
  const [titleId, setTitleId] = useState<PlayerTitleId>(profile?.titleId || 'rookie_stop');
  const [victoryFx, setVictoryFx] = useState<VictoryFxId>(profile?.victoryFx || 'crown_burst');
  const [isPublic, setIsPublic] = useState(profile?.isPublic ?? true);
  const [allowFriendRequests, setAllowFriendRequests] = useState(
    privateData?.allowFriendRequests ?? true,
  );
  const [showOnlineStatus, setShowOnlineStatus] = useState(
    privateData?.showOnlineStatus ?? true,
  );
  const [muted, setMuted] = useState(() => isSoundMuted());
  const [saving, setSaving] = useState(false);
  const [matches, setMatches] = useState<MatchRecordDoc[]>([]);
  const [localReplays, setLocalReplays] = useState<LocalReplayRecord[]>([]);
  const [replayMatch, setReplayMatch] = useState<ReplayableMatchItem | null>(null);
  const [blockedProfiles, setBlockedProfiles] = useState<
    Record<string, { username: string; province?: string }>
  >({});
  const [serverMissions, setServerMissions] = useState<ServerMissionStatusItem[] | null>(null);
  const [claimingMissionId, setClaimingMissionId] = useState<string | null>(null);
  const [celebratedAwards, setCelebratedAwards] = useState<AwardUnlockItem[]>([]);
  const [unseenAwardIds, setUnseenAwardIds] = useState<Set<string>>(new Set());
  const [expPrefs, setExpPrefs] = useState<ExperiencePreferences>(() => getExperiencePrefs());

  useEffect(() => {
    const unsubAudio = subscribeAudioHapticSettings((next) => setMuted(next.muted));
    const unsubPrefs = subscribeExperiencePrefs(setExpPrefs);
    return () => {
      unsubAudio();
      unsubPrefs();
    };
  }, []);

  useEffect(() => {
    if (profile) {
      setUsername(profile.username);
      setHandle(profile.handle || '');
      setBio(profile.bio || '');
      setCountry(profile.country || 'AO');
      setProvince(profile.province || 'Luanda');
      setPhotoUrl(profile.photoUrl || '');
      setAvatarId(profile.avatarId || 'crown_pro');
      setFrameId(profile.frameId || 'none');
      setTitleId(profile.titleId || 'rookie_stop');
      setVictoryFx(profile.victoryFx || 'crown_burst');
      setIsPublic(profile.isPublic);
    }
    if (privateData) {
      setAllowFriendRequests(privateData.allowFriendRequests);
      setShowOnlineStatus(privateData.showOnlineStatus);
    }
  }, [profile, privateData]);

  useEffect(() => {
    setLocalReplays(loadLocalReplayRecords());
    if (!user) {
      setMatches([]);
      setServerMissions(null);
      setUnseenAwardIds(new Set());
      return;
    }
    void fetchUserMatches(user.uid)
      .then(setMatches)
      .catch(() => setMatches([]));
    void fetchServerMissionProgress()
      .then((res) => setServerMissions(res?.missions || null))
      .catch(() => setServerMissions(null));
  }, [user?.uid, profile?.xp, profile?.gamesPlayed]);

  useEffect(() => {
    const blocked = privateData?.blockedUids || [];
    if (!user || blocked.length === 0) {
      setBlockedProfiles({});
      return;
    }
    void fetchProfilesByUids(blocked)
      .then(setBlockedProfiles)
      .catch(() => {});
  }, [user?.uid, privateData?.blockedUids]);

  useEffect(() => {
    if (!user || !profile) return;
    const seenKey = `ulevo_seen_awards_${user.uid}`;
    const pendingKey = `ulevo_pending_profile_awards_${user.uid}`;
    const unlockedMedals = profile.medals || [];
    const unlockedTrophies = profile.achievements || [];
    const currentAll = [...unlockedMedals.map((id) => `medal:${id}`), ...unlockedTrophies.map((id) => `trophy:${id}`)];
    try {
      const rawPending = window.localStorage.getItem(pendingKey);
      const pendingList: string[] = rawPending ? (JSON.parse(rawPending) as string[]) : [];
      const rawSeen = window.localStorage.getItem(seenKey);
      if (!rawSeen) {
        window.localStorage.setItem(seenKey, JSON.stringify(currentAll));
        if (pendingList.length > 0) {
          setUnseenAwardIds(new Set(pendingList));
        }
        return;
      }
      const seenSet = new Set(JSON.parse(rawSeen) as string[]);
      const newlyUnlockedKeys = currentAll.filter((k) => !seenSet.has(k));
      const highlightSet = new Set([...pendingList, ...newlyUnlockedKeys]);
      if (highlightSet.size > 0) {
        setUnseenAwardIds(highlightSet);
      }
      if (newlyUnlockedKeys.length > 0) {
        const queue: AwardUnlockItem[] = [];
        for (const k of newlyUnlockedKeys) {
          if (k.startsWith('medal:')) {
            const id = k.slice(6);
            const mDef = MEDAL_CATALOG.find((m) => m.id === id);
            if (mDef) {
              queue.push({
                id: mDef.id,
                kind: 'medal',
                title: mDef.title[language],
                description: mDef.description[language],
                accentColor: mDef.accentColor,
                secondaryColor: mDef.secondaryColor,
                rarityLabel: mDef.rarity.toUpperCase(),
              });
            }
          } else if (k.startsWith('trophy:')) {
            const id = k.slice(7);
            const tDef = ACHIEVEMENTS.find((a) => a.id === id);
            if (tDef) {
              queue.push({
                id: tDef.id,
                kind: 'trophy',
                title: tDef.title[language],
                description: tDef.description[language],
                accentColor: tDef.isSecret ? '#A855F7' : '#F5C75E',
                secondaryColor: tDef.isSecret ? '#EC4899' : '#D97706',
                unlockDate: profile.achievementDates?.[tDef.id],
                xpReward: tDef.xpReward,
                isSecret: tDef.isSecret,
              });
            }
          }
        }
        if (queue.length > 0) {
          setCelebratedAwards(queue);
        }
        window.localStorage.setItem(seenKey, JSON.stringify(currentAll));
      }
      if (pendingList.length > 0) {
        window.localStorage.removeItem(pendingKey);
      }
    } catch {
      // Ignore storage errors
    }
  }, [user?.uid, profile?.medals?.length, profile?.achievements?.length, language]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (username.trim().length < 2) {
      onNotify('O nome de utilizador deve ter pelo menos 2 caracteres.');
      return;
    }
    setSaving(true);
    try {
      const normalizedTheme = normalizeThemeId(themeId);
      await updateUserSettings(
        user.uid,
        {
          username,
          handle,
          bio,
          country,
          province,
          photoUrl,
          avatarId,
          frameId,
          titleId,
          themeId: normalizedTheme,
          victoryFx,
          isPublic,
        },
        {
          publicProfile: isPublic,
          allowFriendRequests,
          showOnlineStatus,
          preferredLanguage: language,
          compactUi,
          colorScheme,
          themeId: normalizedTheme,
          soundPack,
        },
      );
      onNotify('Perfil, cosméticos e preferências guardados!');
      onProfileUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao guardar perfil.');
    } finally {
      setSaving(false);
    }
  };

  const handleClaimMission = async (missionId: string) => {
    if (!user) {
      onNotify('Inicia sessão para resgatar recompensas verificadas.');
      return;
    }
    setClaimingMissionId(missionId);
    try {
      const result = await claimMissionReward(user, missionId);
      playXpRewardSound();
      const coinsText = result.rewardCoins > 0 ? ` + ${result.rewardCoins} Moedas` : '';
      if (result.leveledUp) {
        setTimeout(() => playLevelUpSound(), 280);
        onNotify(`Subiste para Nível ${result.newLevel}! +${result.rewardXp} XP${coinsText}!`);
      } else {
        playAchievementSound();
        onNotify(`Missão resgatada no servidor: +${result.rewardXp} XP${coinsText}!`);
      }
      const nextProgress = await fetchServerMissionProgress().catch(() => null);
      if (nextProgress?.missions) setServerMissions(nextProgress.missions);
      onProfileUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Não foi possível resgatar a missão.');
    } finally {
      setClaimingMissionId(null);
    }
  };

  const handleUnblock = async (targetUid: string) => {
    if (!user || !privateData) return;
    try {
      const nextBlocked = (privateData.blockedUids || []).filter((id) => id !== targetUid);
      await updateUserSettings(user.uid, {}, { blockedUids: nextBlocked });
      onNotify('Jogador desbloqueado.');
      onProfileUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao desbloquear utilizador.');
    }
  };

  const handleRemoveFavoriteRoom = async (roomCode: string) => {
    if (!user || !privateData) return;
    try {
      const nextRooms = (privateData.favoriteRooms || []).filter((c) => c !== roomCode);
      await updateUserSettings(user.uid, {}, { favoriteRooms: nextRooms });
      onNotify(`Sala ${roomCode} removida dos favoritos.`);
      onProfileUpdated();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao remover sala favorita.');
    }
  };

  const toggleSound = () => {
    const next = !muted;
    setMuted(next);
    setSoundMuted(next);
  };

  const selectedAvatar = AVATAR_CATALOG.find((a) => a.id === avatarId) || AVATAR_CATALOG[0];
  const selectedFrame = FRAME_CATALOG.find((f) => f.id === frameId) || FRAME_CATALOG[0];
  const selectedTitle = TITLE_CATALOG.find((t) => t.id === titleId) || TITLE_CATALOG[0];
  const provinceFlag = getProvinceFlag(province);
  const normalizedThemeId = normalizeThemeId(themeId);
  const levelInfo = profile ? calculateLevelFromXp(profile.xp) : null;
  const seasonXp = profile?.seasonXp || 0;
  const maxSeasonXp = CURRENT_SEASON.tiers[CURRENT_SEASON.tiers.length - 1]?.requiredSeasonXp || 2400;
  const seasonPct = Math.min(100, Math.round((seasonXp / maxSeasonXp) * 100));

  const unlockedSet = new Set([
    ...(profile?.unlockedCosmetics || []),
    ...computeProgressionUnlocks({
      level: levelInfo?.level || 1,
      wins: profile?.wins || 0,
      gamesPlayed: profile?.gamesPlayed || 0,
      bestScore: profile?.bestScore || 0,
      seasonXp,
      mvpCount: profile?.personalRecords?.mvpCount || 0,
      reputation: profile?.reputation ?? 100,
      achievements: profile?.achievements || [],
    }),
  ]);

  const records = profile?.personalRecords;
  const winRate =
    profile && profile.gamesPlayed > 0
      ? Math.round((profile.wins / profile.gamesPlayed) * 100)
      : 0;
  const avgScore =
    profile && profile.gamesPlayed > 0
      ? Math.round((records?.totalScoreAccumulated || profile.weeklyScore || 0) / profile.gamesPlayed)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#D97706] dark:text-[#F5C75E]">
            Conta, Cosméticos, Temporada & Privacidade
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F7F4EE]">
            O Teu Perfil Prime 6.10.0
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && onOpenAdmin && (
            <button
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#7C5CFF]/20 border border-[#7C5CFF]/40 text-xs font-semibold text-slate-900 dark:text-white hover:bg-[#7C5CFF]/30 cursor-pointer min-h-[40px]"
            >
              <Shield className="w-4 h-4 text-[#7C5CFF] dark:text-[#F5C75E]" />
              Painel Admin
            </button>
          )}
          <button
            onClick={toggleSound}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-[#F7F4EE] cursor-pointer min-h-[40px]"
          >
            {muted ? (
              <VolumeX className="w-4 h-4 text-rose-500" />
            ) : (
              <Volume2 className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
            )}
            {muted ? 'Som desligado' : 'Som ligado'}
          </button>

          {(isAdmin || import.meta.env.DEV) && (
            <a
              href="/api/project-zip"
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 text-xs font-semibold text-[#D97706] dark:text-[#F5C75E] hover:bg-slate-50 dark:hover:bg-white/5 min-h-[40px]"
            >
              <Download className="w-4 h-4" />
              Exportar Projecto (.zip)
            </a>
          )}
        </div>
      </div>

      <PWAInstallButton variant="card" label="Instalar no Telemóvel" onNotify={onNotify} />

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left column: Identity Preview, Appearance, Audio, Season Pass & Missions */}
        <div className="lg:col-span-5 min-w-0 space-y-5">
          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-5 shadow-sm dark:shadow-none">
            <div className="flex items-center gap-4">
              <div
                className={`w-16 h-16 rounded-2xl bg-slate-100 dark:bg-[#1B1B2E] border-2 ${selectedFrame.borderClass} flex items-center justify-center overflow-hidden shrink-0`}
              >
                {photoUrl ? (
                  <img
                    src={photoUrl}
                    alt={username || 'Avatar'}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-3xl" aria-hidden="true">
                    {selectedAvatar.glyph}
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="text-lg font-bold text-slate-900 dark:text-[#F7F4EE] truncate">
                    {user ? profile?.username || user.displayName : 'Modo Convidado'}
                  </h3>
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold text-white"
                    style={{
                      background: `linear-gradient(90deg, ${provinceFlag.colors[0]}, ${provinceFlag.colors[1]})`,
                    }}
                    title={`${provinceFlag.province} · ${provinceFlag.tagline}`}
                  >
                    {provinceFlag.glyph} {provinceFlag.code}
                  </span>
                </div>
                <p className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 truncate">
                  {selectedTitle.badgeGlyph} {selectedTitle.label[language]}
                </p>
                <p className="text-xs font-mono text-[#D97706] dark:text-[#F5C75E] truncate">
                  {user ? `${profile?.handle || '@jogador'} · ${province}, ${country}` : 'Sessão local'}
                </p>
                <p className="text-xs text-slate-500 dark:text-[#AAA8BB] truncate">
                  {user ? user.email : 'Entra com Google para sincronizar progresso'}
                </p>
              </div>
            </div>

            {profile && levelInfo && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3.5 space-y-2 border border-slate-200/80 dark:border-white/5">
                <div className="flex items-center justify-between text-xs font-semibold">
                  <span className="text-slate-900 dark:text-[#F7F4EE]">
                    Nível {levelInfo.level} · {profile.xp} XP
                  </span>
                  <span className="text-[#D97706] dark:text-[#F5C75E] font-mono">
                    {profile.wins}V / {profile.gamesPlayed}J · {winRate}%
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#F5C75E]"
                    style={{ width: `${levelInfo.progressPct}%` }}
                  />
                </div>
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                  <LeagueBadge xp={profile.xp} language={language} showProgress />
                  {(() => {
                    const rp = profile.competitiveRating ?? 1000;
                    const rankTier = getCompetitiveRankTier(rp);
                    const repScore = profile.reputation ?? 100;
                    const repTier = getReputationTier(repScore);
                    return (
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                        <span
                          className="px-2 py-0.5 rounded-md font-bold border"
                          style={{
                            color: rankTier.accentHex,
                            borderColor: `${rankTier.accentHex}55`,
                            backgroundColor: `${rankTier.accentHex}16`,
                          }}
                        >
                          {rankTier.badgeText} · {rp} RP
                        </span>
                        <span
                          className="px-2 py-0.5 rounded-md font-bold border"
                          style={{
                            color: repTier.accentHex,
                            borderColor: `${repTier.accentHex}55`,
                            backgroundColor: `${repTier.accentHex}14`,
                          }}
                          title={`Reputação Fair-Play: ${repTier.label[language]}`}
                        >
                          {repTier.badgeText} · {repScore} Rep
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-[#D97706] dark:text-[#F5C75E] font-bold">
                          <Coins className="w-3 h-3" />
                          {profile.coins ?? 0}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadPlayerProfileCard({
                        username: profile.username,
                        handle: profile.handle || '@jogador',
                        country: profile.country,
                        province: profile.province || 'Luanda',
                        level: profile.level,
                        xp: profile.xp,
                        wins: profile.wins,
                        gamesPlayed: profile.gamesPlayed,
                        bestScore: profile.bestScore,
                        winStreak: profile.winStreak,
                        medalsCount: profile.medals.length,
                        avatarGlyph: selectedAvatar.glyph,
                        titleLabel: `${selectedTitle.badgeGlyph} ${selectedTitle.label[language]}`,
                        mvpCount: records?.mvpCount || 0,
                      })
                    }
                    className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#F5C75E]/15 border border-[#F5C75E]/40 text-xs font-bold text-[#92400E] dark:text-[#F5C75E] hover:bg-[#F5C75E]/25 cursor-pointer min-h-[38px]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Cartão (.png)
                  </button>
                  {onOpenShop && (
                    <button
                      type="button"
                      onClick={onOpenShop}
                      className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-lg bg-[#7C5CFF]/15 border border-[#7C5CFF]/40 text-xs font-bold text-[#7C5CFF] dark:text-[#C4B5FD] hover:bg-[#7C5CFF]/25 cursor-pointer min-h-[38px]"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      Loja Prime ({profile.coins ?? 0})
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* 7 Ultra Themes, Light/Dark, Compact UI & Audio */}
            <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-[#AAA8BB] flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F5C75E]" />
                  Temas Ultra ({THEME_CATALOG.length}) & Aparência
                </span>
                <div className="flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#09090F] p-1 border border-slate-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => onColorSchemeChange('dark')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                      colorScheme === 'dark'
                        ? 'bg-[#F5C75E] text-[#09090F]'
                        : 'text-slate-600 dark:text-[#AAA8BB]'
                    }`}
                  >
                    <Moon className="w-3 h-3" />
                    Escuro
                  </button>
                  <button
                    type="button"
                    onClick={() => onColorSchemeChange('light')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold cursor-pointer ${
                      colorScheme === 'light'
                        ? 'bg-[#F5C75E] text-[#09090F]'
                        : 'text-slate-600 dark:text-[#AAA8BB]'
                    }`}
                  >
                    <Sun className="w-3 h-3" />
                    Claro
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {THEME_CATALOG.map((th) => {
                  const isUnlocked = !user || unlockedSet.has(th.id);
                  const isSelected = normalizedThemeId === th.id;
                  return (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => {
                        if (!isUnlocked) {
                          onNotify(`Bloqueado: ${th.unlockLabel?.[language] || 'Joga partidas para desbloquear'}`);
                          return;
                        }
                        onThemeChange(th.id);
                        onNotify(`Tema ${th.label[language]} activado!`);
                      }}
                      className={`px-3 py-2.5 rounded-xl text-xs border text-left cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                        isSelected
                          ? 'border-[#F5C75E] bg-[#F5C75E]/15 text-slate-900 dark:text-[#F7F4EE]'
                          : isUnlocked
                            ? 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1B1B2E] text-slate-700 dark:text-[#AAA8BB] hover:border-[#F5C75E]/50'
                            : 'border-slate-200/70 dark:border-white/5 bg-slate-100/60 dark:bg-[#09090F]/50 text-slate-400 opacity-75'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-5 h-5 rounded-md shrink-0 border border-white/20"
                          style={{
                            background: `linear-gradient(135deg, ${th.bg} 40%, ${th.accent} 100%)`,
                          }}
                        />
                        <div className="min-w-0">
                          <span className="font-semibold block truncate">{th.label[language]}</span>
                          <span className="text-[10px] opacity-80 block truncate">
                            {isUnlocked ? (th.scheme === 'light' ? 'Claro' : 'Escuro') : th.unlockLabel?.[language]}
                          </span>
                        </div>
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F5C75E] shrink-0" />}
                    </button>
                  );
                })}
              </div>

              <div className="grid sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB] mb-1">
                    Pacote de Som
                  </label>
                  <select
                    value={soundPack}
                    onChange={(e) => onSoundPackChange(e.target.value as SoundPackId)}
                    className="w-full rounded-lg bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none min-h-[38px]"
                  >
                    <option value="classic_prime">Clássico Prime</option>
                    <option value="marimba_ao">Marimba de Angola</option>
                    <option value="arcade_turbo">Arcade Turbo</option>
                  </select>
                </div>
                <label className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 px-3 py-2 cursor-pointer self-end min-h-[38px]">
                  <span className="text-xs font-medium text-slate-800 dark:text-[#F7F4EE]">
                    Modo Compacto
                  </span>
                  <input
                    type="checkbox"
                    checked={compactUi}
                    onChange={(e) => onCompactChange(e.target.checked)}
                    className="accent-[#F5C75E] w-4 h-4"
                  />
                </label>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-[#09090F]/80 border border-slate-200 dark:border-white/10 p-3.5">
                <AudioHapticPanel
                  compact
                  onOpenMusicArena={onOpenMusicArena}
                  onSyncRemoteSettings={(patch) => {
                    if (user && patch.reducedMotion !== undefined) {
                      void updateUserSettings(user.uid, {}, { reducedMotion: patch.reducedMotion }).catch(() => {});
                    }
                  }}
                  onTested={(vibrated) =>
                    onNotify(
                      vibrated
                        ? 'Teste de áudio e vibração tátil executado!'
                        : 'Áudio testado (vibração disponível em dispositivos móveis compatíveis).',
                    )
                  }
                />
              </div>

              {/* Personalização Prime (local preferences — keeps Firestore theme allowlist untouched) */}
              <div className="rounded-xl bg-slate-50 dark:bg-[#09090F]/80 border border-slate-200 dark:border-white/10 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F5C75E]" />
                    Personalização Prime
                  </span>
                  <span className="text-[10px] text-slate-500 dark:text-[#AAA8BB]">
                    Guardado neste dispositivo
                  </span>
                </div>

                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB]">
                    Perfil de jogo
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        applyPlayProfile('competitive');
                        onNotify('Perfil Competitivo activado (foco e áudio mínimo).');
                      }}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                        expPrefs.playProfile === 'competitive'
                          ? 'bg-[#F5C75E] text-[#09090F] border-[#F5C75E]'
                          : 'bg-white dark:bg-[#131320] text-slate-700 dark:text-[#AAA8BB] border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <Zap className="w-3.5 h-3.5" />
                      Competitivo
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        applyPlayProfile('casual');
                        onNotify('Perfil Casual activado (ambiente imersivo).');
                      }}
                      className={`px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer inline-flex items-center justify-center gap-1.5 ${
                        expPrefs.playProfile === 'casual'
                          ? 'bg-[#F5C75E] text-[#09090F] border-[#F5C75E]'
                          : 'bg-white dark:bg-[#131320] text-slate-700 dark:text-[#AAA8BB] border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Casual
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB]">
                    Tema de arena ({ARENA_THEMES.length})
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {ARENA_THEMES.map((at) => (
                      <button
                        key={at.id}
                        type="button"
                        onClick={() => {
                          updateExperiencePrefs({ arenaThemeId: at.id, playProfile: 'custom' });
                          onNotify(`Tema de arena: ${at.label}`);
                        }}
                        className={`min-w-0 p-2 rounded-lg border text-left cursor-pointer ${
                          expPrefs.arenaThemeId === at.id
                            ? 'border-[#F5C75E] bg-[#F5C75E]/15 text-slate-900 dark:text-white'
                            : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#131320] text-slate-700 dark:text-[#AAA8BB]'
                        }`}
                      >
                        <p className="text-[11px] font-bold truncate">{at.label}</p>
                        <p className="text-[10px] opacity-80 line-clamp-1">{at.description}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB] mb-1">
                      Efeitos de entrada
                    </label>
                    <select
                      value={expPrefs.entranceFx}
                      onChange={(e) =>
                        updateExperiencePrefs({
                          entranceFx: e.target.value as EntranceFxLevel,
                          playProfile: 'custom',
                        })
                      }
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="none">Nenhum</option>
                      <option value="subtle">Subtil</option>
                      <option value="dynamic">Dinâmico</option>
                    </select>
                  </div>
                  <div className="flex flex-col justify-end gap-1.5 text-xs text-slate-800 dark:text-[#F7F4EE]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={expPrefs.animatedBg}
                        onChange={(e) =>
                          updateExperiencePrefs({
                            animatedBg: e.target.checked,
                            playProfile: 'custom',
                          })
                        }
                        className="accent-[#F5C75E]"
                      />
                      Fundo animado suave
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={expPrefs.lowPowerMode}
                        onChange={(e) =>
                          updateExperiencePrefs({
                            lowPowerMode: e.target.checked,
                          })
                        }
                        className="accent-[#F5C75E]"
                      />
                      Modo de baixo consumo
                    </label>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="block text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB]">
                    Emotes favoritos do chat ({expPrefs.favoriteEmotes.length}/6)
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {EMOTE_PICKER_OPTIONS.map((em) => {
                      const active = expPrefs.favoriteEmotes.includes(em);
                      return (
                        <button
                          key={em}
                          type="button"
                          onClick={() => toggleFavoriteEmote(em)}
                          aria-pressed={active}
                          aria-label={`Emote favorito ${em}`}
                          className={`h-8 w-8 rounded-lg border text-sm flex items-center justify-center cursor-pointer transition-colors ${
                            active
                              ? 'border-[#F5C75E] bg-[#F5C75E]/20'
                              : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#131320] opacity-70 hover:opacity-100'
                          }`}
                        >
                          {em}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Language */}
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
              <label className="text-xs font-semibold text-slate-600 dark:text-[#AAA8BB] flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F5C75E]" />
                Idioma da Interface
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { code: 'pt-AO', label: 'PT (Angola)' },
                    { code: 'en', label: 'English' },
                    { code: 'fr', label: 'Français' },
                  ] as const
                ).map((lang) => (
                  <button
                    key={lang.code}
                    type="button"
                    onClick={() => onChangeLanguage(lang.code)}
                    className={`py-2 px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                      language === lang.code
                        ? 'bg-[#F5C75E] text-[#09090F]'
                        : 'bg-slate-100 dark:bg-[#1B1B2E] text-slate-700 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>

            {user ? (
              <button
                onClick={onSignOut}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-rose-600/15 border border-rose-500/30 text-xs font-semibold text-rose-600 dark:text-rose-300 hover:bg-rose-600/25 cursor-pointer min-h-[44px]"
              >
                <LogOut className="w-4 h-4" />
                Terminar Sessão
              </button>
            ) : (
              <button
                onClick={onSignIn}
                className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] cursor-pointer min-h-[48px]"
              >
                <LogIn className="w-4 h-4" />
                Entrar / Criar Conta com Google
              </button>
            )}
          </div>

          {/* Season Pass & Missions */}
          {profile && (
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-4 shadow-sm dark:shadow-none">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                  {CURRENT_SEASON.name[language]}
                </h3>
                <span className="font-mono text-xs font-bold text-[#D97706] dark:text-[#F5C75E]">
                  {seasonXp} / {maxSeasonXp} SXP
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div className="h-full bg-[#7C5CFF]" style={{ width: `${seasonPct}%` }} />
              </div>
              <div className="space-y-1.5">
                {CURRENT_SEASON.tiers.map((tier) => {
                  const unlocked = seasonXp >= tier.requiredSeasonXp;
                  return (
                    <div
                      key={tier.tier}
                      className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${
                        unlocked
                          ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-50 dark:bg-[#1B1B2E] text-slate-600 dark:text-[#AAA8BB]'
                      }`}
                    >
                      <span className="font-semibold">
                        Patamar {tier.tier}: {tier.rewardLabel[language]}
                      </span>
                      <span className="font-mono flex items-center gap-1">
                        {unlocked ? <Check className="w-3.5 h-3.5" /> : `${tier.requiredSeasonXp} XP`}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                <h4 className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center justify-between gap-1.5">
                  <span className="inline-flex items-center gap-1.5">
                    <Target className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F5C75E]" />
                    Missões Diárias & Semanais
                  </span>
                  <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                    Validação Servidor
                  </span>
                </h4>
                {MISSIONS_CATALOG.map((m) => {
                  const srv = serverMissions?.find((s) => s.id === m.id);
                  const periodKey = srv?.periodKey || getMissionPeriodKey(m.cadence);
                  const claimedLocal = (profile.claimedMissions || []).includes(`${m.id}_${periodKey}`);
                  const val =
                    srv?.progress ??
                    (m.metric === 'games'
                      ? profile.dailyGamesToday || 0
                      : m.metric === 'daily_mode'
                        ? profile.dailyChallengeDone
                          ? 1
                          : 0
                        : m.metric === 'wins'
                          ? profile.wins
                          : m.metric === 'mvp'
                            ? records?.mvpCount || 0
                            : profile.bestScore);
                  const claimed = Boolean(srv?.claimed || claimedLocal);
                  const completed = srv ? srv.completed : val >= m.target;
                  const pct = Math.min(100, Math.round((val / m.target) * 100));
                  return (
                    <div key={m.id} className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3 space-y-1.5 text-xs border border-slate-200/70 dark:border-white/5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                                m.cadence === 'daily'
                                  ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                  : 'bg-[#7C5CFF]/15 text-[#7C5CFF] dark:text-[#C4B5FD]'
                              }`}
                            >
                              {m.cadence === 'daily' ? 'Diária' : 'Semanal'}
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-[#F7F4EE] truncate">
                              {m.title[language]}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB] mt-0.5">
                            {m.description[language]} ({Math.min(val, m.target)}/{m.target})
                          </p>
                        </div>
                        <span className="font-mono font-bold text-[#D97706] dark:text-[#F5C75E] shrink-0">
                          +{m.xpReward} XP
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                        <div
                          className={`h-full ${claimed ? 'bg-emerald-500' : 'bg-[#F5C75E]'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      {completed && !claimed && (
                        <button
                          type="button"
                          disabled={claimingMissionId === m.id}
                          onClick={() => void handleClaimMission(m.id)}
                          className="w-full py-1.5 px-3 rounded-lg bg-[#F5C75E] text-[#09090F] font-bold text-[11px] hover:bg-[#ffdf91] disabled:opacity-60 cursor-pointer"
                        >
                          {claimingMissionId === m.id ? 'A validar...' : `Resgatar +${m.xpReward} XP`}
                        </button>
                      )}
                      {claimed && (
                        <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                          <Check className="w-3 h-3" />
                          Recompensa resgatada neste período
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right column: Full Identity, Cosmetics, Blocked List, History */}
        <div className="lg:col-span-7 min-w-0 space-y-5">
          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 shadow-sm dark:shadow-none">
            {!user ? (
              <div className="space-y-3 py-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  Por que criar conta no ULEVO STOP 2.0?
                </h3>
                <p className="text-sm text-slate-600 dark:text-[#AAA8BB] leading-relaxed">
                  Com a tua conta Google manténs o teu @handle único, província em Angola, Passe de
                  Temporada, avatares, molduras, chat privado com amigos, grupos e histórico
                  verificado no servidor.
                </p>
              </div>
            ) : (
              <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                  <Shield className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                  Identidade, Cosméticos & Privacidade
                </h3>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1">
                      Nome de apresentação
                    </label>
                    <input
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      maxLength={24}
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-300 dark:border-white/15 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1">
                      Identificador (@handle)
                    </label>
                    <input
                      value={handle}
                      onChange={(e) => setHandle(e.target.value)}
                      maxLength={26}
                      placeholder="@campeao_luanda"
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-300 dark:border-white/15 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1">
                      País
                    </label>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-300 dark:border-white/15 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                    >
                      <option value="AO">Angola (AO)</option>
                      <option value="PT">Portugal (PT)</option>
                      <option value="BR">Brasil (BR)</option>
                      <option value="MZ">Moçambique (MZ)</option>
                      <option value="CV">Cabo Verde (CV)</option>
                      <option value="FR">França (FR)</option>
                      <option value="INT">Internacional</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1">
                      Província (Ligas Regionais)
                    </label>
                    <select
                      value={province}
                      onChange={(e) => setProvince(e.target.value)}
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-300 dark:border-white/15 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                    >
                      {ANGOLAN_PROVINCES.map((prov) => (
                        <option key={prov} value={prov}>
                          {prov}
                        </option>
                      ))}
                      <option value="Diáspora / Internacional">Diáspora / Internacional</option>
                    </select>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1">
                      URL da Foto de Perfil (opcional)
                    </label>
                    <input
                      value={photoUrl}
                      onChange={(e) => setPhotoUrl(e.target.value)}
                      maxLength={500}
                      placeholder="https://..."
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-300 dark:border-white/15 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1">
                      Efeito de Vitória
                    </label>
                    <select
                      value={victoryFx}
                      onChange={(e) => setVictoryFx(e.target.value as VictoryFxId)}
                      className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-300 dark:border-white/15 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                    >
                      {VICTORY_FX_CATALOG.map((fx) => (
                        <option key={fx.id} value={fx.id}>
                          {fx.label[language]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Avatar, Title & Frame selectors */}
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                    Avatar Prime (quando sem foto personalizada)
                  </span>
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                    {AVATAR_CATALOG.map((av) => {
                      const unlocked = unlockedSet.has(av.id);
                      return (
                        <button
                          key={av.id}
                          type="button"
                          onClick={() => {
                            if (!unlocked) {
                              onNotify(`Avatar bloqueado: ${av.unlockRequirement?.label || 'Desbloqueia por progressão'}`);
                              return;
                            }
                            setAvatarId(av.id);
                          }}
                          title={`${av.label}${unlocked ? '' : ` (${av.unlockRequirement?.label})`}`}
                          className={`p-2 rounded-xl border text-center cursor-pointer relative ${
                            avatarId === av.id
                              ? 'border-[#F5C75E] bg-[#F5C75E]/15'
                              : unlocked
                                ? 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1B1B2E]'
                                : 'border-slate-200/50 dark:border-white/5 bg-slate-100/50 dark:bg-[#09090F]/50 opacity-50'
                          }`}
                        >
                          <span className="text-xl block">{av.glyph}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                    Título & Distintivo Competitivo ({TITLE_CATALOG.length})
                  </span>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {TITLE_CATALOG.map((t) => {
                      const unlocked = unlockedSet.has(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            if (!unlocked) {
                              onNotify(`Título bloqueado: ${t.unlockRequirement.label[language]}`);
                              return;
                            }
                            setTitleId(t.id);
                          }}
                          className={`px-3 py-2 rounded-xl border text-left text-xs cursor-pointer flex items-center justify-between gap-2 ${
                            titleId === t.id
                              ? 'border-[#F5C75E] bg-[#F5C75E]/15 text-slate-900 dark:text-[#F7F4EE]'
                              : unlocked
                                ? 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1B1B2E] text-slate-700 dark:text-[#AAA8BB]'
                                : 'border-slate-200/50 dark:border-white/5 bg-slate-100/50 dark:bg-[#09090F]/50 text-slate-400 opacity-65'
                          }`}
                        >
                          <span className="font-semibold truncate">
                            {t.badgeGlyph} {t.label[language]}
                          </span>
                          <span className="text-[10px] shrink-0">
                            {unlocked ? (titleId === t.id ? 'Activo' : 'Desbloq.') : t.unlockRequirement.label[language]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                    Moldura de Perfil
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {FRAME_CATALOG.map((fr) => {
                      const unlocked = unlockedSet.has(fr.id);
                      return (
                        <button
                          key={fr.id}
                          type="button"
                          onClick={() => {
                            if (!unlocked) {
                              onNotify(`Moldura bloqueada: ${fr.unlockLabel || 'Desbloqueia por progressão'}`);
                              return;
                            }
                            setFrameId(fr.id);
                          }}
                          className={`px-3 py-2 rounded-xl border-2 text-xs font-semibold cursor-pointer ${
                            frameId === fr.id
                              ? 'border-[#F5C75E] bg-[#F5C75E]/15 text-slate-900 dark:text-[#F7F4EE]'
                              : unlocked
                                ? 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1B1B2E] text-slate-700 dark:text-[#AAA8BB]'
                                : 'border-slate-200/50 dark:border-white/5 bg-slate-100/50 dark:bg-[#09090F]/40 text-slate-400 opacity-60'
                          }`}
                        >
                          <span className="block">{fr.label}</span>
                          {!unlocked && fr.unlockLabel && (
                            <span className="block text-[10px] font-normal opacity-80">{fr.unlockLabel}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1">
                    Biografia
                  </label>
                  <input
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    maxLength={160}
                    placeholder="Campeão de Luanda no STOP..."
                    className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-300 dark:border-white/15 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                  />
                </div>

                <div className="space-y-2 pt-1">
                  <label className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-4 py-3 cursor-pointer">
                    <span className="text-sm text-slate-900 dark:text-[#F7F4EE]">
                      Perfil público visível nos rankings
                    </span>
                    <input
                      type="checkbox"
                      checked={isPublic}
                      onChange={(e) => setIsPublic(e.target.checked)}
                      className="accent-[#F5C75E] w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-4 py-3 cursor-pointer">
                    <span className="text-sm text-slate-900 dark:text-[#F7F4EE]">
                      Permitir pedidos de amizade e convites
                    </span>
                    <input
                      type="checkbox"
                      checked={allowFriendRequests}
                      onChange={(e) => setAllowFriendRequests(e.target.checked)}
                      className="accent-[#F5C75E] w-4 h-4"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-4 py-3 cursor-pointer">
                    <span className="text-sm text-slate-900 dark:text-[#F7F4EE]">
                      Mostrar estado online aos amigos
                    </span>
                    <input
                      type="checkbox"
                      checked={showOnlineStatus}
                      onChange={(e) => setShowOnlineStatus(e.target.checked)}
                      className="accent-[#F5C75E] w-4 h-4"
                    />
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] disabled:opacity-50 cursor-pointer min-h-[46px]"
                >
                  <Save className="w-4 h-4" />
                  {saving ? 'A guardar...' : 'Guardar Alterações'}
                </button>
              </form>
            )}
          </div>

          {/* Favorite Rooms & Blocked Players */}
          {user && privateData && (
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-3">
                <h4 className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                  Salas Favoritas ({(privateData.favoriteRooms || []).length})
                </h4>
                {!(privateData.favoriteRooms || []).length ? (
                  <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                    Marca salas com estrela no lobby para acederes rapidamente.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {(privateData.favoriteRooms || []).map((code) => (
                      <div
                        key={code}
                        className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-[#1B1B2E] px-3 py-2 text-xs"
                      >
                        <span className="font-mono font-bold text-[#D97706] dark:text-[#F5C75E]">
                          {code}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveFavoriteRoom(code)}
                          className="text-slate-500 hover:text-rose-500 cursor-pointer"
                          title="Remover favorito"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-3">
                <h4 className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5">
                  <UserX className="w-4 h-4 text-rose-500" />
                  Jogadores Bloqueados ({(privateData.blockedUids || []).length})
                </h4>
                {!(privateData.blockedUids || []).length ? (
                  <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                    Nenhum utilizador bloqueado.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {(privateData.blockedUids || []).map((blockedId) => {
                      const info = blockedProfiles[blockedId];
                      return (
                        <div
                          key={blockedId}
                          className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-[#1B1B2E] px-3 py-2 text-xs"
                        >
                          <span className="truncate text-slate-700 dark:text-[#F7F4EE]">
                            {info?.username ? (
                              <>
                                <strong>{info.username}</strong>
                                {info.province ? (
                                  <span className="text-slate-500 dark:text-[#AAA8BB]">
                                    {' '}
                                    · {info.province}
                                  </span>
                                ) : null}
                              </>
                            ) : (
                              <span className="font-mono text-slate-500 dark:text-[#AAA8BB]">
                                Jogador ({blockedId.slice(0, 8)}…)
                              </span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={() => void handleUnblock(blockedId)}
                            className="text-emerald-600 dark:text-emerald-400 font-semibold cursor-pointer shrink-0"
                          >
                            Desbloquear
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Account Recovery & Data Portability */}
          {user && profile && (
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-xl">
                <h4 className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-[#7C5CFF]" />
                  Recuperação de Conta & Cópia de Dados
                </h4>
                <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                  A tua conta usa autenticação Google ({privateData?.email || user.email}). Podes recuperar o acesso Google ou descarregar uma cópia do teu histórico e conquistas.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <a
                  href="https://accounts.google.com/signin/recovery"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-800 dark:text-[#F7F4EE] hover:border-[#F5C75E]"
                >
                  Recuperação Google
                </a>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      const payload = {
                        exportedAt: new Date().toISOString(),
                        profile,
                        preferences: {
                          language: privateData?.preferredLanguage,
                          themeId,
                          colorScheme,
                          soundPack,
                        },
                        matches: matches.slice(0, 20),
                        localReplays,
                      };
                      const blob = new Blob([JSON.stringify(payload, null, 2)], {
                        type: 'application/json',
                      });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `ulevo-stop-${profile.username || 'conta'}.json`;
                      a.click();
                      URL.revokeObjectURL(url);
                      onNotify('Cópia dos teus dados descarregada!');
                    } catch {
                      onNotify('Não foi possível exportar os dados.');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5C75E] text-[#09090F] text-xs font-bold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Exportar Meus Dados (.json)
                </button>
              </div>
            </div>
          )}

          {/* Personal Records & Achievement History */}
          {user && profile && (
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-4">
              <h4 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                  Recordes Pessoais & Estatísticas Avançadas
                </span>
                <span className="font-mono text-xs text-[#D97706] dark:text-[#F5C75E]">
                  {records?.mvpCount || 0} MVP
                </span>
              </h4>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { label: 'Melhor Ronda', value: `${records?.bestRoundScore || profile.bestScore} pts` },
                  { label: 'Palavras Válidas', value: `${records?.totalValidWords || 0}` },
                  { label: 'Respostas Únicas', value: `${records?.totalUniqueWords || 0}` },
                  { label: 'STOPs Rápidos', value: `${records?.totalStopsTriggered || 0}` },
                  { label: 'Taxa de Vitórias', value: `${winRate}%` },
                  { label: 'Média / Partida', value: `${avgScore} pts` },
                  { label: 'Maior Série', value: `${Math.max(records?.highestWinStreak || 0, profile.winStreak)} V` },
                  { label: 'Reputação', value: `${profile.reputation ?? 100} · ${getReputationTier(profile.reputation).label[language]}` },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3 border border-slate-200/70 dark:border-white/5"
                  >
                    <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">{stat.label}</p>
                    <p className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-[#F7F4EE] mt-0.5 truncate">
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Phase 1: Career Milestones */}
              <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h5 className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5">
                    <Target className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                    Marcos de Carreira ({CAREER_MILESTONES.length})
                  </h5>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-[#AAA8BB]">
                    {unlockedSet.size} desbloqueáveis
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {CAREER_MILESTONES.map((ms) => {
                    const currentVal =
                      ms.metric === 'games'
                        ? profile.gamesPlayed
                        : ms.metric === 'wins'
                          ? profile.wins
                          : ms.metric === 'xp'
                            ? profile.xp
                            : ms.metric === 'reputation'
                              ? profile.reputation ?? 100
                              : records?.mvpCount || 0;
                    const done = currentVal >= ms.target;
                    const pct = Math.min(100, Math.round((currentVal / ms.target) * 100));
                    return (
                      <div
                        key={ms.id}
                        className={`rounded-xl p-3 border text-xs space-y-1.5 ${
                          done
                            ? 'bg-emerald-500/10 border-emerald-500/35 text-slate-900 dark:text-[#F7F4EE]'
                            : 'bg-slate-50 dark:bg-[#1B1B2E] border-slate-200/70 dark:border-white/5 text-slate-700 dark:text-[#AAA8BB]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold truncate">
                            {ms.badgeGlyph} {ms.title[language]}
                          </span>
                          <span className="font-mono text-[10px] font-bold text-[#D97706] dark:text-[#F5C75E] shrink-0">
                            {Math.min(currentVal, ms.target)}/{ms.target}
                          </span>
                        </div>
                        <p className="text-[11px] opacity-85">{ms.description[language]}</p>
                        <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                          <div
                            className={`h-full transition-all duration-300 ${done ? 'bg-emerald-500' : 'bg-[#F5C75E]'}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h5 className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                    Medalhas Oficiais ({(profile.medals || []).length}/{MEDAL_CATALOG.length})
                  </h5>
                  {unseenAwardIds.size > 0 && (
                    <span className="text-[11px] font-semibold text-[#D97706] dark:text-[#F5C75E]">
                      {unseenAwardIds.size} recém-desbloqueado(s)
                    </span>
                  )}
                </div>

                <div className="grid sm:grid-cols-2 gap-2.5">
                  {MEDAL_CATALOG.map((medal) => {
                    const unlocked = (profile.medals || []).includes(medal.id);
                    const isNew = unseenAwardIds.has(`medal:${medal.id}`);
                    return (
                      <button
                        key={medal.id}
                        type="button"
                        onClick={() => {
                          if (!unlocked) {
                            onNotify(`Medalha bloqueada: ${medal.description[language]}`);
                            return;
                          }
                          setUnseenAwardIds((prev) => {
                            const next = new Set(prev);
                            next.delete(`medal:${medal.id}`);
                            return next;
                          });
                          setCelebratedAwards([
                            {
                              id: medal.id,
                              kind: 'medal',
                              title: medal.title[language],
                              description: medal.description[language],
                              accentColor: medal.accentColor,
                              secondaryColor: medal.secondaryColor,
                              rarityLabel: medal.rarity.toUpperCase(),
                            },
                          ]);
                        }}
                        className={`group rounded-xl p-3 text-left border transition-transform duration-200 cursor-pointer flex items-center gap-3 ${
                          unlocked
                            ? isNew
                              ? 'bg-[#F5C75E]/15 border-[#F5C75E] text-slate-900 dark:text-[#F7F4EE] animate-trophy-reveal'
                              : 'bg-slate-50 dark:bg-[#1B1B2E] border-[#F5C75E]/35 text-slate-900 dark:text-[#F7F4EE] hover:-translate-y-0.5'
                            : 'bg-slate-50/70 dark:bg-[#09090F]/50 border-slate-200/70 dark:border-white/5 text-slate-500 dark:text-[#AAA8BB] opacity-75'
                        }`}
                      >
                        <AwardEmblemBadge
                          kind="medal"
                          unlocked={unlocked}
                          accentColor={medal.accentColor}
                          secondaryColor={medal.secondaryColor}
                          isNew={isNew}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold truncate">{medal.title[language]}</span>
                            <span className="text-[10px] font-mono uppercase text-[#D97706] dark:text-[#F5C75E] shrink-0">
                              {isNew ? 'Novo' : unlocked ? medal.rarity : 'Bloqueada'}
                            </span>
                          </div>
                          <p className="text-[11px] opacity-85 line-clamp-2 mt-0.5">
                            {medal.description[language]}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                  <h5 className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5">
                    <Trophy className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                    Troféus & Conquistas ({profile.achievements.length}/{ACHIEVEMENTS.length})
                  </h5>
                  <span className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">
                    Toca num desbloqueado para celebrar
                  </span>
                </div>
                <div className="grid sm:grid-cols-2 gap-2.5 max-h-72 overflow-y-auto pr-1">
                  {ACHIEVEMENTS.map((ach) => {
                    const unlocked = profile.achievements.includes(ach.id);
                    const unlockDate = profile.achievementDates?.[ach.id];
                    const hidden = Boolean(ach.isSecret && !unlocked);
                    const isNew = unseenAwardIds.has(`trophy:${ach.id}`);
                    const accentColor = ach.isSecret ? '#A855F7' : '#F5C75E';
                    const secondaryColor = ach.isSecret ? '#EC4899' : '#D97706';
                    return (
                      <button
                        key={ach.id}
                        type="button"
                        onClick={() => {
                          if (!unlocked) {
                            onNotify(
                              hidden
                                ? 'Troféu secreto: completa desafios especiais para desbloquear.'
                                : `Troféu bloqueado: ${ach.description[language]}`,
                            );
                            return;
                          }
                          setUnseenAwardIds((prev) => {
                            const next = new Set(prev);
                            next.delete(`trophy:${ach.id}`);
                            return next;
                          });
                          setCelebratedAwards([
                            {
                              id: ach.id,
                              kind: 'trophy',
                              title: ach.title[language],
                              description: ach.description[language],
                              accentColor,
                              secondaryColor,
                              unlockDate,
                              xpReward: ach.xpReward,
                              isSecret: ach.isSecret,
                            },
                          ]);
                        }}
                        className={`rounded-xl p-2.5 text-left text-xs border transition-transform duration-200 cursor-pointer flex items-center gap-3 ${
                          unlocked
                            ? isNew
                              ? 'bg-[#F5C75E]/15 border-[#F5C75E] text-slate-900 dark:text-[#F7F4EE] animate-trophy-reveal'
                              : 'bg-[#F5C75E]/10 border-[#F5C75E]/35 text-slate-900 dark:text-[#F7F4EE] hover:-translate-y-0.5'
                            : 'bg-slate-50 dark:bg-[#1B1B2E] border-transparent text-slate-500 dark:text-[#AAA8BB]'
                        }`}
                      >
                        <AwardEmblemBadge
                          kind="trophy"
                          unlocked={unlocked}
                          accentColor={accentColor}
                          secondaryColor={secondaryColor}
                          isNew={isNew}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold truncate">
                              {hidden ? 'Troféu Secreto' : ach.title[language]}
                            </span>
                            <span className="font-mono text-[10px] text-[#D97706] dark:text-[#F5C75E] shrink-0">
                              {isNew ? 'Novo' : unlocked ? unlockDate || 'Desbloq.' : `+${ach.xpReward} XP`}
                            </span>
                          </div>
                          <p className="text-[11px] opacity-80 truncate mt-0.5">
                            {hidden ? 'Completa desafios especiais para descobrir.' : ach.description[language]}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <TrophyMedalUnlockModal
            awards={celebratedAwards}
            onClose={() => setCelebratedAwards([])}
          />

          <MatchReplayModal
            match={replayMatch}
            language={language}
            onClose={() => setReplayMatch(null)}
            onRematchMode={onRematchMode}
          />

          {/* Match History & Replay in Profile */}
          {(matches.length > 0 || localReplays.length > 0) && (
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                  <UserIcon className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                  {matches.length > 0
                    ? `Histórico Verificado (${matches.length})`
                    : `Histórico Local Offline (${localReplays.length})`}
                </h4>
                <span className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">
                  Toca para rever rondas e repetir modo
                </span>
              </div>
              <div className="grid sm:grid-cols-2 gap-2">
                {(matches.length > 0 ? matches : localReplays).slice(0, 6).map((m) => {
                  const localVersion = localReplays.find((lr) => lr.id === m.id);
                  const mergedPreview =
                    'roundsPreview' in m && m.roundsPreview?.length
                      ? m.roundsPreview
                      : localVersion?.roundsPreview;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() =>
                        setReplayMatch({
                          id: m.id,
                          mode: m.mode,
                          roomCode: m.roomCode,
                          winnerName: m.winnerName,
                          standingsSummary: m.standingsSummary,
                          categories: m.categories,
                          roundCount: m.roundCount,
                          validatedXp: 'validatedXp' in m ? m.validatedXp : undefined,
                          roundsPreview: mergedPreview,
                        })
                      }
                      className="text-left rounded-xl bg-slate-50 dark:bg-[#1B1B2E] border border-transparent hover:border-[#F5C75E] px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-[#F7F4EE] truncate">
                          {MODE_LABELS[m.mode]?.[language]?.name || m.mode}
                        </p>
                        <p className="text-slate-500 dark:text-[#AAA8BB] truncate">
                          Sala {m.roomCode} · Vencedor: {m.winnerName} · {m.roundCount} rondas
                        </p>
                      </div>
                      <span className="font-mono font-bold text-[#D97706] dark:text-[#F5C75E] shrink-0">
                        {'validatedXp' in m && typeof m.validatedXp === 'number'
                          ? `+${m.validatedXp} XP`
                          : `${m.standingsSummary[0]?.score ?? 0} pts`}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
