/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Award,
  Bell,
  Bot,
  Brain,
  Calendar,
  Coins,
  Crown,
  Eye,
  Flame,
  Gamepad2,
  Globe2,
  HelpCircle,
  Play,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Skull,
  Sliders,
  Smartphone,
  Sparkles,
  Swords,
  Timer,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { ArenaDashboardPanel } from './components/ArenaDashboardPanel.tsx';
import { GameModeGrid } from './components/GameModeCard.tsx';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls.tsx';
import { MusicArenaModal } from './components/MusicArenaModal.tsx';
import { PlayerAssistantModal } from './components/PlayerAssistantModal.tsx';
import { TitanIntroOverlay } from './components/TitanIntroOverlay.tsx';
import { TUTORIAL_DISMISSED_KEY, TutorialModal } from './components/TutorialModal.tsx';
import {
  applyExperiencePrefsToDocument,
  getExperiencePrefs,
  subscribeExperiencePrefs,
} from './lib/userPrefs.ts';

const AdminPanelView = lazy(() =>
  import('./components/AdminPanelView.tsx').then((m) => ({ default: m.AdminPanelView })),
);
const LocalGameView = lazy(() =>
  import('./components/LocalGameView.tsx').then((m) => ({ default: m.LocalGameView })),
);
const MultiplayerArena = lazy(() =>
  import('./components/MultiplayerArena.tsx').then((m) => ({ default: m.MultiplayerArena })),
);
const ProfileView = lazy(() =>
  import('./components/ProfileView.tsx').then((m) => ({ default: m.ProfileView })),
);
const RankingsAndSocialView = lazy(() =>
  import('./components/RankingsAndSocialView.tsx').then((m) => ({
    default: m.RankingsAndSocialView,
  })),
);
const ShopView = lazy(() =>
  import('./components/ShopView.tsx').then((m) => ({ default: m.ShopView })),
);
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase.ts';
import {
  type NotificationDoc,
  type PublicProfileDoc,
  type UserPrivateDoc,
  ensureUserAccount,
  fetchAppConfig,
  markNotificationRead,
  subscribeNotifications,
  updateUserSettings,
} from './lib/firestoreService.ts';
import { QuickAudioControlButton } from './components/AudioHapticControl.tsx';
import {
  LevelUpToastBanner,
  TrophyMedalUnlockModal,
  type AwardUnlockItem,
} from './components/CelebrationEffects.tsx';
import {
  attachAudioLifecycleListeners,
  playLevelUpSound,
  setSoundPack,
  startAmbientMusic,
  triggerHaptic,
  updateAudioHapticSettings,
} from './lib/soundFx.ts';
import {
  ACHIEVEMENTS,
  CURRENT_SEASON,
  MEDAL_CATALOG,
  calculateLevelFromXp,
  getThemeMeta,
  normalizeThemeId,
} from './shared/gameEngine.ts';
import type {
  AIChallenge,
  AdminRoleTier,
  ColorScheme,
  GameMode,
  LanguageCode,
  SoundPackId,
  ThemeId,
} from './shared/gameTypes.ts';
import { MODE_LABELS, UI_COPY } from './shared/i18n.ts';

type AppTab = 'home' | 'local' | 'multiplayer' | 'rankings' | 'shop' | 'profile' | 'admin';
type ModeGroupFilter = 'all' | 'leagues' | 'speed' | 'endurance' | 'social' | 'solo';

const MODE_CARDS: Array<{
  mode: GameMode;
  group: Exclude<ModeGroupFilter, 'all'>;
  icon: React.FC<{ className?: string }>;
  target: 'multiplayer' | 'local' | 'training';
  badge?: string;
}> = [
  { mode: 'classic', group: 'social', icon: Crown, target: 'multiplayer' },
  { mode: 'national_championship', group: 'leagues', icon: Award, target: 'multiplayer', badge: '2.0' },
  { mode: 'world_cup', group: 'leagues', icon: Globe2, target: 'multiplayer', badge: '2.0' },
  { mode: 'daily_challenge', group: 'leagues', icon: Calendar, target: 'multiplayer', badge: 'Diário' },
  { mode: 'lightning', group: 'speed', icon: Zap, target: 'multiplayer' },
  { mode: 'quick_duel', group: 'speed', icon: Swords, target: 'multiplayer', badge: '2.0' },
  { mode: 'duel', group: 'speed', icon: Swords, target: 'multiplayer' },
  { mode: 'survival', group: 'endurance', icon: Flame, target: 'multiplayer' },
  { mode: 'advanced_survival', group: 'endurance', icon: ShieldAlert, target: 'multiplayer', badge: '2.0' },
  { mode: 'marathon', group: 'endurance', icon: Timer, target: 'multiplayer', badge: '2.0' },
  { mode: 'knockout', group: 'endurance', icon: Skull, target: 'multiplayer', badge: '2.0' },
  { mode: 'team', group: 'social', icon: Users, target: 'multiplayer' },
  { mode: 'tournament', group: 'leagues', icon: Trophy, target: 'multiplayer' },
  { mode: 'custom', group: 'social', icon: Sliders, target: 'multiplayer' },
  { mode: 'advanced_custom', group: 'social', icon: Sparkles, target: 'multiplayer', badge: '2.0' },
  { mode: 'training', group: 'solo', icon: Brain, target: 'training' },
  { mode: 'local', group: 'solo', icon: Smartphone, target: 'local' },
];

export default function App() {
  const [tab, setTab] = useState<AppTab>('home');
  const [modeFilter, setModeFilter] = useState<ModeGroupFilter>('all');
  const [introRevealing, setIntroRevealing] = useState(false);
  const handleIntroRevealStart = useCallback(() => setIntroRevealing(true), []);

  const [language, setLanguageState] = useState<LanguageCode>(() => {
    try {
      const saved = localStorage.getItem('ulevo_lang');
      if (saved === 'pt-AO' || saved === 'en' || saved === 'fr') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'pt-AO';
  });

  const [themeId, setThemeIdState] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem('ulevo_theme');
      if (saved) return normalizeThemeId(saved);
    } catch {
      // Ignore storage errors
    }
    return 'gold_ultra';
  });

  const [colorScheme, setColorSchemeState] = useState<ColorScheme>(() => {
    try {
      const saved = localStorage.getItem('ulevo_scheme');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage errors
    }
    return getThemeMeta(
      (() => {
        try {
          return localStorage.getItem('ulevo_theme');
        } catch {
          return null;
        }
      })(),
    ).scheme;
  });

  const [compactUi, setCompactUiState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ulevo_compact') === 'true';
    } catch {
      return false;
    }
  });

  const [soundPack, setSoundPackState] = useState<SoundPackId>(() => {
    try {
      const saved = localStorage.getItem('ulevo_soundpack') as SoundPackId | null;
      if (saved === 'classic_prime' || saved === 'marimba_ao' || saved === 'arcade_turbo') {
        setSoundPack(saved);
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'classic_prime';
  });

  const setLanguage = (next: LanguageCode) => {
    setLanguageState(next);
    try {
      localStorage.setItem('ulevo_lang', next);
    } catch {
      // Ignore
    }
  };

  const setColorScheme = (next: ColorScheme) => {
    setColorSchemeState(next);
    try {
      localStorage.setItem('ulevo_scheme', next);
    } catch {
      // Ignore
    }
  };

  const setThemeId = (next: ThemeId) => {
    const normalized = normalizeThemeId(next);
    const meta = getThemeMeta(normalized);
    setThemeIdState(normalized);
    setColorScheme(meta.scheme);
    try {
      localStorage.setItem('ulevo_theme', normalized);
    } catch {
      // Ignore
    }
  };

  const setCompactUi = (next: boolean) => {
    setCompactUiState(next);
    try {
      localStorage.setItem('ulevo_compact', String(next));
    } catch {
      // Ignore
    }
  };

  const setActiveSoundPack = (next: SoundPackId) => {
    setSoundPackState(next);
    setSoundPack(next);
    try {
      localStorage.setItem('ulevo_soundpack', next);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    const root = document.documentElement;
    const normalized = normalizeThemeId(themeId);
    root.classList.toggle('dark', colorScheme === 'dark');
    root.dataset.theme = normalized;
    root.dataset.compact = String(compactUi);
  }, [colorScheme, themeId, compactUi]);

  useEffect(() => {
    const unsubAudio = attachAudioLifecycleListeners();
    applyExperiencePrefsToDocument(getExperiencePrefs());
    const unsubPrefs = subscribeExperiencePrefs(applyExperiencePrefsToDocument);
    return () => {
      unsubAudio();
      unsubPrefs();
    };
  }, []);

  useEffect(() => {
    if (tab !== 'local' && tab !== 'multiplayer') {
      startAmbientMusic('menu');
    }
  }, [tab]);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<PublicProfileDoc | null>(null);
  const [privateData, setPrivateData] = useState<UserPrivateDoc | null>(null);
  const [adminRole, setAdminRole] = useState<AdminRoleTier | null>(null);
  const [adminPermissions, setAdminPermissions] = useState<string[]>([]);
  const [featuredEvent, setFeaturedEvent] = useState<string>('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [levelUpBanner, setLevelUpBanner] = useState<number | null>(null);
  const [unlockedAwardsModal, setUnlockedAwardsModal] = useState<AwardUnlockItem[]>([]);
  const lastKnownLevelRef = React.useRef<number | null>(null);
  const lastKnownAwardsRef = React.useRef<{ medals: Set<string>; achievements: Set<string> } | null>(null);

  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  const [selectedLocalMode, setSelectedLocalMode] = useState<'local' | 'training' | 'bot'>('local');
  const [selectedMpMode, setSelectedMpMode] = useState<GameMode>('classic');
  const [pendingChallenge, setPendingChallenge] = useState<{
    title: string;
    categories: string[];
    recommendedDuration?: number;
    key: number;
  } | null>(null);
  const [deepLinkRoom, setDeepLinkRoom] = useState<string | undefined>(undefined);
  const [quickJoinCode, setQuickJoinCode] = useState('');
  const [coverImgFailed, setCoverImgFailed] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  const [showMusicArena, setShowMusicArena] = useState(false);
  const [showTutorial, setShowTutorial] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TUTORIAL_DISMISSED_KEY) !== 'true';
    } catch {
      return false;
    }
  });
  const handleCloseTutorial = useCallback(() => setShowTutorial(false), []);

  const notify = (msg: string) => {
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 3400);
    return () => clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    const modeParam = params.get('mode');
    if (roomParam) {
      setDeepLinkRoom(roomParam.trim().toUpperCase());
      setTab('multiplayer');
    } else if (modeParam === 'training') {
      setSelectedLocalMode('training');
      setTab('local');
    } else if (modeParam === 'local') {
      setSelectedLocalMode('local');
      setTab('local');
    }
  }, []);

  useEffect(() => {
    if (!authReady) return;
    let active = true;
    const loadConfig = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      void fetchAppConfig().then((cfg) => {
        if (active && cfg?.featuredEventTitle) setFeaturedEvent(cfg.featuredEventTitle);
      });
    };
    loadConfig();
    window.addEventListener('online', loadConfig);
    return () => {
      active = false;
      window.removeEventListener('online', loadConfig);
    };
  }, [authReady]);

  useEffect(() => {
    if (!notifOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notifOpen]);

  const syncUserDocs = async (currentUser: User) => {
    try {
      const { privateData: priv, publicData: pub } = await ensureUserAccount(
        currentUser,
        language,
      );
      setPrivateData(priv);
      setProfile(pub);
      const syncedLevel = calculateLevelFromXp(pub.xp || 0).level;
      if (lastKnownLevelRef.current !== null && syncedLevel > lastKnownLevelRef.current) {
        setLevelUpBanner(syncedLevel);
        playLevelUpSound();
      }
      lastKnownLevelRef.current = syncedLevel;

      const currentMedals = new Set(pub.medals || []);
      const currentAchievements = new Set(pub.achievements || []);
      if (lastKnownAwardsRef.current !== null && tab !== 'profile') {
        const newlyUnlocked: AwardUnlockItem[] = [];
        const pendingKeys: string[] = [];
        for (const mId of currentMedals) {
          if (!lastKnownAwardsRef.current.medals.has(mId)) {
            pendingKeys.push(`medal:${mId}`);
            const mDef = MEDAL_CATALOG.find((m) => m.id === mId);
            if (mDef) {
              newlyUnlocked.push({
                id: mDef.id,
                kind: 'medal',
                title: mDef.title[language],
                description: mDef.description[language],
                accentColor: mDef.accentColor,
                secondaryColor: mDef.secondaryColor,
                rarityLabel: mDef.rarity.toUpperCase(),
              });
            }
          }
        }
        for (const aId of currentAchievements) {
          if (!lastKnownAwardsRef.current.achievements.has(aId)) {
            pendingKeys.push(`trophy:${aId}`);
            const aDef = ACHIEVEMENTS.find((a) => a.id === aId);
            if (aDef) {
              newlyUnlocked.push({
                id: aDef.id,
                kind: 'trophy',
                title: aDef.title[language],
                description: aDef.description[language],
                accentColor: aDef.isSecret ? '#A855F7' : '#F5C75E',
                secondaryColor: aDef.isSecret ? '#EC4899' : '#D97706',
                unlockDate: pub.achievementDates?.[aDef.id],
                xpReward: aDef.xpReward,
                isSecret: aDef.isSecret,
              });
            }
          }
        }
        if (pendingKeys.length > 0) {
          try {
            window.localStorage.setItem(
              `ulevo_pending_profile_awards_${currentUser.uid}`,
              JSON.stringify(pendingKeys),
            );
            window.localStorage.setItem(
              `ulevo_seen_awards_${currentUser.uid}`,
              JSON.stringify([
                ...Array.from(currentMedals).map((id) => `medal:${id}`),
                ...Array.from(currentAchievements).map((id) => `trophy:${id}`),
              ]),
            );
          } catch {
            // Ignore storage errors
          }
        }
        if (newlyUnlocked.length > 0) {
          setUnlockedAwardsModal(newlyUnlocked);
        }
      }
      lastKnownAwardsRef.current = {
        medals: currentMedals,
        achievements: currentAchievements,
      };
      if (priv.preferredLanguage) setLanguage(priv.preferredLanguage);
      if (priv.themeId) setThemeId(priv.themeId);
      if (priv.colorScheme) setColorScheme(priv.colorScheme);
      if (typeof priv.compactUi === 'boolean') setCompactUi(priv.compactUi);
      if (typeof priv.reducedMotion === 'boolean') {
        updateAudioHapticSettings({ reducedMotion: priv.reducedMotion });
      }
      if (priv.soundPack) setActiveSoundPack(priv.soundPack);

      try {
        const meResp = await authFetch('/api/admin/me');
        if (meResp.ok) {
          const meData = (await meResp.json()) as {
            isAdmin?: boolean;
            role?: AdminRoleTier | null;
            permissions?: string[];
          };
          if (meData.isAdmin && meData.role) {
            setAdminRole(meData.role);
            setAdminPermissions(meData.permissions || []);
          } else {
            setAdminRole(null);
            setAdminPermissions([]);
          }
        }
      } catch {
        setAdminRole(null);
        setAdminPermissions([]);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao sincronizar perfil.');
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
      if (currentUser) {
        void syncUserDocs(currentUser);
      } else {
        setProfile(null);
        setPrivateData(null);
        setAdminRole(null);
        setAdminPermissions([]);
        setNotifications([]);
        lastKnownLevelRef.current = null;
        lastKnownAwardsRef.current = null;
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeNotifications(user.uid, setNotifications);
    return unsub;
  }, [user?.uid]);

  const handleSignIn = async () => {
    try {
      await signInWithGoogle();
      notify('Sessão iniciada com sucesso!');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Não foi possível entrar.');
    }
  };

  const handleSignOut = async () => {
    try {
      await logOut();
      notify('Sessão terminada.');
      if (tab === 'admin') setTab('home');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Erro ao sair.');
    }
  };

  const isAdmin = Boolean(user && user.emailVerified && adminRole);
  const copy = UI_COPY[language];
  const activePlayerName = profile?.username || user?.displayName || 'Jogador';
  const blockedUidSet = new Set(privateData?.blockedUids || []);
  const visibleNotifications = notifications.filter((n) => !blockedUidSet.has(n.fromUid));
  const unreadNotifs = visibleNotifications.filter((n) => !n.read).length;

  const openMode = (mode: GameMode, target: 'multiplayer' | 'local' | 'training' | 'bot') => {
    triggerHaptic('tap');
    if (target === 'local') {
      setSelectedLocalMode('local');
      setTab('local');
    } else if (target === 'training') {
      setSelectedLocalMode('training');
      setTab('local');
    } else if (target === 'bot') {
      setSelectedLocalMode('bot');
      setTab('local');
    } else {
      setPendingChallenge(null);
      setSelectedMpMode(mode);
      setDeepLinkRoom(undefined);
      setTab('multiplayer');
    }
  };

  const handleJoinRoomDirect = (code: string, mode?: GameMode) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    setPendingChallenge(null);
    if (mode) setSelectedMpMode(mode);
    setDeepLinkRoom(clean);
    setNotifOpen(false);
    setTab('multiplayer');
  };

  const handleStartChallengeRoom = (challenge: AIChallenge) => {
    setSelectedMpMode('advanced_custom');
    setDeepLinkRoom(undefined);
    setPendingChallenge({
      title: challenge.title,
      categories: challenge.categories,
      recommendedDuration: challenge.recommendedDuration,
      key: Date.now(),
    });
    setTab('multiplayer');
    notify(`Desafio "${challenge.title}" carregado na sala personalizada!`);
  };

  const filteredModes =
    modeFilter === 'all' ? MODE_CARDS : MODE_CARDS.filter((m) => m.group === modeFilter);

  return (
    <div className="min-h-screen ulevo-themed-bg flex flex-col transition-colors overflow-x-clip">
      <TitanIntroOverlay onRevealStart={handleIntroRevealStart} />
      {/* Three-Zone Top Bar Contract (h-14 mobile for <=15% sticky viewport) */}
      <header className="sticky top-0 z-40 bg-[var(--ulevo-surface)]/92 backdrop-blur-md border-b border-[var(--ulevo-border)]">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-2 sm:gap-6">
          <button
            onClick={() => setTab('home')}
            className="font-display text-[15px] sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-[#F7F4EE] whitespace-nowrap shrink-0 cursor-pointer"
          >
            ULEVO <span className="text-[#D97706] dark:text-[#F5C75E]">STOP</span>{' '}
            <span className="text-xs font-mono text-[#7C5CFF] hidden sm:inline">6.10.0</span>
          </button>

          <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-600 dark:text-[#AAA8BB]">
            <button
              onClick={() => setTab('home')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'home' ? 'text-[#D97706] dark:text-[#F5C75E] underline underline-offset-8' : ''
              }`}
            >
              {copy.navPlay}
            </button>
            <button
              onClick={() => setTab('multiplayer')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'multiplayer'
                  ? 'text-[#D97706] dark:text-[#F5C75E] underline underline-offset-8'
                  : ''
              }`}
            >
              {copy.navRooms}
            </button>
            <button
              onClick={() => setTab('rankings')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'rankings'
                  ? 'text-[#D97706] dark:text-[#F5C75E] underline underline-offset-8'
                  : ''
              }`}
            >
              {copy.navRankings}
            </button>
            <button
              onClick={() => setTab('shop')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'shop'
                  ? 'text-[#D97706] dark:text-[#F5C75E] underline underline-offset-8'
                  : ''
              }`}
            >
              {copy.navShop}
            </button>
            <button
              onClick={() => setTab('profile')}
              className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'profile'
                  ? 'text-[#D97706] dark:text-[#F5C75E] underline underline-offset-8'
                  : ''
              }`}
            >
              {copy.navProfile}
            </button>
            {isAdmin && (
              <button
                onClick={() => setTab('admin')}
                className={`hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === 'admin'
                    ? 'text-[#D97706] dark:text-[#F5C75E] underline underline-offset-8'
                    : ''
                }`}
              >
                {copy.navAdmin}
              </button>
            )}
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen(false);
                setTab('shop');
                triggerHaptic('tap');
              }}
              aria-label={copy.quickShop}
              aria-current={tab === 'shop' ? 'page' : undefined}
              title={copy.quickShop}
              className={`p-2 rounded-xl border transition-colors cursor-pointer min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center ${
                tab === 'shop'
                  ? 'bg-amber-500/20 border-[#D97706] dark:border-[#F5C75E] text-[#D97706] dark:text-[#F5C75E] shadow-sm'
                  : 'bg-amber-500/10 border-amber-500/30 text-[#D97706] dark:text-[#F5C75E] hover:bg-amber-500/20'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowAssistant(true)}
              aria-label="Assistente IA"
              title="Assistente Tático ULEVO IA"
              className="p-2 rounded-xl bg-slate-100 dark:bg-[#131320] border border-slate-200 dark:border-white/10 text-[#7C5CFF] dark:text-[#F5C75E] hover:bg-slate-200 dark:hover:bg-[#1B1B2E] cursor-pointer min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center"
            >
              <Bot className="w-4 h-4" />
            </button>
            <QuickAudioControlButton
              onNotify={notify}
              onOpenMusicArena={() => setShowMusicArena(true)}
              onSyncRemoteSettings={(patch) => {
                if (user && patch.reducedMotion !== undefined) {
                  void updateUserSettings(user.uid, {}, { reducedMotion: patch.reducedMotion }).catch(() => {});
                }
              }}
            />
            {user && (
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notificações"
                className="relative p-2 rounded-xl bg-slate-100 dark:bg-[#131320] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F7F4EE] cursor-pointer min-h-[36px] min-w-[36px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs > 0 && (
                  <span className="absolute -top-1 -right-1 px-1.5 py-0.5 rounded-md bg-rose-500 text-white text-[10px] font-bold leading-none">
                    {unreadNotifs}
                  </span>
                )}
              </button>
            )}

            {!authReady ? (
              <span className="text-xs text-slate-500 dark:text-[#AAA8BB]">...</span>
            ) : user ? (
              <div className="flex items-center gap-1.5">
                {profile && (
                  <button
                    type="button"
                    onClick={() => setTab('shop')}
                    title={copy.navShop}
                    className="hidden sm:inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs font-mono font-bold text-[#D97706] dark:text-[#F5C75E] hover:bg-amber-500/20 transition-colors cursor-pointer min-h-[40px]"
                  >
                    <Coins className="w-3.5 h-3.5" />
                    <span>{profile.coins ?? 0}</span>
                  </button>
                )}
                <button
                  onClick={() => setTab('profile')}
                  className="max-w-[78px] sm:max-w-none truncate px-2.5 sm:px-4 py-2 rounded-xl bg-slate-100 dark:bg-[#131320] border border-slate-200 dark:border-white/15 text-xs font-semibold text-[#D97706] dark:text-[#F5C75E] hover:bg-slate-200 dark:hover:bg-[#1B1B2E] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] sm:min-h-[40px]"
                >
                  {profile?.username || user.displayName || 'Conta'}
                </button>
              </div>
            ) : (
              <button
                onClick={() => void handleSignIn()}
                className="px-3 sm:px-4 py-2 rounded-xl bg-[#F5C75E] text-[#09090F] text-xs font-bold hover:bg-[#ffdf91] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] sm:min-h-[40px]"
              >
                {copy.signIn}
              </button>
            )}

            {/* Real-time Notifications Drawer */}
            {notifOpen && user && (
              <div className="absolute right-0 top-14 w-80 max-w-[90vw] rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 shadow-2xl p-4 space-y-3 z-50">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE]">
                    Notificações ({visibleNotifications.length})
                  </span>
                  <button
                    onClick={() => setNotifOpen(false)}
                    className="text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                {visibleNotifications.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                    Sem notificações recentes.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {visibleNotifications.map((n) => (
                      <div
                        key={n.id}
                        className={`rounded-xl p-2.5 text-xs space-y-1 border ${
                          n.read
                            ? 'bg-slate-50 dark:bg-[#1B1B2E]/60 border-transparent'
                            : 'bg-[#F5C75E]/10 border-[#F5C75E]/30'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-[#F7F4EE]">
                            {n.title}
                          </span>
                          {!n.read && (
                            <button
                              onClick={() => void markNotificationRead(n.id)}
                              className="text-[10px] font-semibold text-[#D97706] dark:text-[#F5C75E] cursor-pointer"
                            >
                              Lida
                            </button>
                          )}
                        </div>
                        <p className="text-slate-600 dark:text-[#AAA8BB]">{n.body}</p>
                        {n.roomCode && (
                          <button
                            onClick={() => {
                              void markNotificationRead(n.id);
                              handleJoinRoomDirect(n.roomCode!);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#F5C75E] text-[#09090F] font-bold text-[11px] cursor-pointer"
                          >
                            Entrar na Sala {n.roomCode}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-6 pb-24 md:pb-12 ${
          introRevealing ? 'titan-home-reveal' : ''
        }`}
      >
        {tab === 'home' && (
          <div className="space-y-10">
            {/* Hero 2-Column Split */}
            <section className="grid lg:grid-cols-12 gap-6 items-stretch">
              <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 sm:p-8 flex flex-col justify-between gap-6 shadow-sm dark:shadow-none">
                <div className="space-y-4">
                  <div className="hero-badge-float relative inline-flex w-fit max-w-full rounded-xl px-3 py-1.5 border border-[var(--ulevo-accent)]/25 bg-[var(--ulevo-accent)]/[0.06] dark:bg-[var(--ulevo-accent)]/[0.08]">
                    <span className="hero-badge-glow" aria-hidden="true" />
                    <span className="hero-badge-particles" aria-hidden="true">
                      <span className="hero-particle hero-particle-1" />
                      <span className="hero-particle hero-particle-2" />
                      <span className="hero-particle hero-particle-3" />
                      <span className="hero-particle hero-particle-4" />
                      <span className="hero-particle hero-particle-5" />
                      <span className="hero-particle hero-particle-6" />
                    </span>
                    <div className="relative z-10 flex flex-wrap items-center gap-2 text-xs text-[#D97706] dark:text-[#F5C75E] font-medium">
                      <span>Angola & Internacional</span>
                      <span aria-hidden="true">·</span>
                      <span>17 Modos + Espectador</span>
                      <span aria-hidden="true">·</span>
                      <span>{featuredEvent || CURRENT_SEASON.name[language]}</span>
                    </div>
                  </div>

                  <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.06] text-balance text-slate-900 dark:text-[#F7F4EE]">
                    {copy.tagline.split('. ').slice(0, 2).join('. ')}.{' '}
                    <span className="text-[#D97706] dark:text-[#F5C75E]">
                      {copy.tagline.split('. ')[2] || 'Domina o jogo.'}
                    </span>
                  </h1>

                  <p className="text-sm sm:text-base text-slate-600 dark:text-[#AAA8BB] leading-relaxed max-w-xl">
                    {copy.heroSub}
                  </p>
                </div>

                <div className="space-y-4">
                  <div className="flex flex-wrap gap-3">
                    <button
                      onClick={() => setTab('multiplayer')}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] transition-colors cursor-pointer min-h-[48px] whitespace-nowrap shrink-0"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      {copy.createRoom}
                    </button>

                    <button
                      onClick={() => openMode('daily_challenge', 'multiplayer')}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#7C5CFF] text-white font-semibold text-sm hover:bg-[#6d49ff] transition-colors cursor-pointer min-h-[48px] whitespace-nowrap shrink-0"
                    >
                      <Calendar className="w-4 h-4" />
                      Desafio Diário
                    </button>

                    <button
                      onClick={() => openMode('training', 'bot')}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/15 text-slate-900 dark:text-[#F7F4EE] font-semibold text-sm hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer min-h-[48px] whitespace-nowrap shrink-0"
                    >
                      <Bot className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                      Vs Bot IA
                    </button>

                    <button
                      onClick={() => openMode('training', 'training')}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/15 text-slate-900 dark:text-[#F7F4EE] font-semibold text-sm hover:bg-slate-200 dark:hover:bg-white/10 transition-colors cursor-pointer min-h-[48px] whitespace-nowrap shrink-0"
                    >
                      <Brain className="w-4 h-4 text-[#7C5CFF] dark:text-[#F5C75E]" />
                      {copy.soloTraining}
                    </button>

                    <PWAInstallButton label={copy.installApp} onNotify={notify} />

                    <button
                      type="button"
                      onClick={() => setShowTutorial(true)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-3.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/15 text-slate-700 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white font-semibold text-xs cursor-pointer min-h-[48px] whitespace-nowrap shrink-0"
                    >
                      <HelpCircle className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                      Como Jogar
                    </button>
                  </div>

                  {/* Quick Join / Spectate Room Code Bar */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleJoinRoomDirect(quickJoinCode);
                    }}
                    className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1"
                  >
                    <input
                      value={quickJoinCode}
                      onChange={(e) => setQuickJoinCode(e.target.value.toUpperCase())}
                      placeholder="Código da sala para entrar ou assistir..."
                      aria-label="Código da sala para entrar ou assistir"
                      maxLength={10}
                      className="flex-1 min-w-0 rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3.5 py-2.5 text-xs font-mono uppercase text-slate-900 dark:text-white outline-none min-h-[42px]"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-[#1B1B2E] text-white text-xs font-semibold cursor-pointer min-h-[42px] whitespace-nowrap shrink-0"
                    >
                      <Eye className="w-3.5 h-3.5 text-[#F5C75E]" />
                      Entrar / Assistir
                    </button>
                  </form>

                  {!user && (
                    <p className="text-xs text-slate-500 dark:text-[#AAA8BB] leading-relaxed">
                      {copy.guestNotice}
                    </p>
                  )}
                </div>
              </div>

              {/* Official Cover Image Integration */}
              <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/10 bg-[#131320] relative min-h-[260px] lg:min-h-[380px]">
                {!coverImgFailed ? (
                  <img
                    src="/assets/aistudio/file_00000000b8308210819ee1ec889fdec7_43a06bcb.png"
                    alt="Capa oficial do jogo ULEVO STOP Ultra Prime"
                    referrerPolicy="no-referrer"
                    decoding="async"
                    fetchPriority="high"
                    onError={() => setCoverImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 bg-gradient-to-br from-[#1C1438] via-[#09090F] to-[#261B0A]">
                    <Crown className="w-12 h-12 text-[#F5C75E] mb-3" />
                    <span className="font-display text-2xl font-extrabold text-[#F7F4EE]">
                      ULEVO STOP 6.10.0 — TITAN PRIME
                    </span>
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090F]/85 via-transparent to-transparent pointer-events-none" />
                <div className="absolute bottom-4 left-5 right-5 flex items-center justify-between text-xs text-[#F7F4EE]">
                  <span className="font-semibold">17 Modos · Clubes · Campeonatos · Coach IA</span>
                  <span className="font-mono text-[#F5C75E]">TITAN PRIME RC 6.10.0</span>
                </div>
              </div>
            </section>

            {/* Painel da Arena — Live Overview & Quick Actions */}
            <ArenaDashboardPanel
              user={user}
              profile={profile}
              language={language}
              isAdmin={isAdmin}
              onSignIn={() => void handleSignIn()}
              onOpenMultiplayer={() => setTab('multiplayer')}
              onOpenBotMatch={() => openMode('training', 'bot')}
              onOpenLocal={() => openMode('local', 'local')}
              onOpenRankings={() => setTab('rankings')}
              onOpenShop={() => setTab('shop')}
              onOpenMusicArena={() => setShowMusicArena(true)}
              onOpenProfile={() => setTab('profile')}
              onOpenAdmin={() => setTab('admin')}
            />

            {/* 17 Game Modes with Clean Filter Controls */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-[#F7F4EE]">
                    17 Modos de Jogo Competitivos
                  </h2>
                  <p className="text-sm text-slate-600 dark:text-[#AAA8BB]">
                    Todos os 17 modos preservados com IA competitiva, Clubes, Loja Prime e rankings 6.10.0.
                  </p>
                </div>
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10">
                  {(['pt-AO', 'en', 'fr'] as LanguageCode[]).map((code) => (
                    <button
                      key={code}
                      onClick={() => setLanguage(code)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        language === code
                          ? 'bg-[#F5C75E] text-[#09090F]'
                          : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {code === 'pt-AO' ? 'PT-AO' : code.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    { id: 'all', label: 'Todos (17)' },
                    { id: 'leagues', label: 'Ligas & Mundial' },
                    { id: 'speed', label: 'Duelos & Rápidos' },
                    { id: 'endurance', label: 'Sobrevivência & Maratona' },
                    { id: 'social', label: 'Equipas & Personalizado' },
                    { id: 'solo', label: 'Local & Coach IA' },
                  ] as const
                ).map((grp) => (
                  <button
                    key={grp.id}
                    onClick={() => setModeFilter(grp.id)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer border ${
                      modeFilter === grp.id
                        ? 'bg-[#F5C75E] text-[#09090F] border-[#F5C75E]'
                        : 'bg-white dark:bg-[#131320] text-slate-600 dark:text-[#AAA8BB] border-slate-200 dark:border-white/10'
                    }`}
                  >
                    {grp.label}
                  </button>
                ))}
              </div>

              <GameModeGrid
                key={modeFilter}
                items={filteredModes}
                getLabel={(mode) => MODE_LABELS[mode][language]}
                onSelectMode={openMode}
              />
            </section>
          </div>
        )}

        <Suspense
          fallback={
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-8 text-sm text-slate-500 dark:text-[#AAA8BB]">
              A carregar módulo...
            </div>
          }
        >
          {tab === 'local' && (
            <LocalGameView
              initialMode={selectedLocalMode}
              language={language}
              user={user}
              defaultPlayerName={activePlayerName}
              coachPersonality={privateData?.coachPersonality}
              victoryFxId={profile?.victoryFx}
              onNotify={notify}
              onBackHome={() => setTab('home')}
              onOpenMusicArena={() => setShowMusicArena(true)}
            />
          )}

          {tab === 'multiplayer' && (
            <MultiplayerArena
              language={language}
              user={user}
              profile={profile}
              privateData={privateData}
              defaultPlayerName={activePlayerName}
              initialRoomCode={deepLinkRoom}
              initialMode={selectedMpMode}
              initialChallenge={pendingChallenge}
              onNotify={notify}
              onOpenMusicArena={() => setShowMusicArena(true)}
              onOpenBotMatch={() => openMode('training', 'bot')}
            />
          )}

          {tab === 'rankings' && (
            <RankingsAndSocialView
              user={user}
              profile={profile}
              privateData={privateData}
              language={language}
              onNotify={notify}
              onStartChallengeRoom={handleStartChallengeRoom}
              onJoinInvitedRoom={handleJoinRoomDirect}
              onRematchMode={(mode) =>
                openMode(mode, mode === 'local' ? 'local' : mode === 'training' ? 'training' : 'multiplayer')
              }
            />
          )}

          {tab === 'shop' && (
            <ShopView
              user={user}
              profile={profile}
              language={language}
              onThemeChange={setThemeId}
              onSignIn={() => void handleSignIn()}
              onProfileUpdated={() => user && void syncUserDocs(user)}
              onNotify={notify}
            />
          )}

          {tab === 'profile' && (
            <ProfileView
              user={user}
              profile={profile}
              privateData={privateData}
              language={language}
              isAdmin={isAdmin}
              themeId={themeId}
              colorScheme={colorScheme}
              compactUi={compactUi}
              soundPack={soundPack}
              onThemeChange={setThemeId}
              onColorSchemeChange={setColorScheme}
              onCompactChange={setCompactUi}
              onSoundPackChange={setActiveSoundPack}
              onOpenAdmin={() => setTab('admin')}
              onOpenShop={() => setTab('shop')}
              onChangeLanguage={(lang) => {
                setLanguage(lang);
                if (user) void updateUserSettings(user.uid, {}, { preferredLanguage: lang }).catch(() => {});
              }}
              onSignIn={() => void handleSignIn()}
              onSignOut={() => void handleSignOut()}
              onProfileUpdated={() => user && void syncUserDocs(user)}
              onRematchMode={(mode) =>
                openMode(mode, mode === 'local' ? 'local' : mode === 'training' ? 'training' : 'multiplayer')
              }
              onNotify={notify}
              onOpenMusicArena={() => setShowMusicArena(true)}
            />
          )}

          {tab === 'admin' && isAdmin && user && (
            <AdminPanelView
              user={user}
              actorRole={adminRole}
              actorPermissions={adminPermissions}
              onNotify={notify}
            />
          )}
        </Suspense>
      </main>

      {/* Footer */}
      <footer className="hidden md:block border-t border-slate-200 dark:border-white/10 py-6 text-center text-xs text-slate-500 dark:text-[#AAA8BB]">
        <div className="max-w-6xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4">
          <span>ULEVO STOP 6.10.0 — Titan Prime Release Candidate · Angola & Internacional</span>
          <div className="flex items-center gap-4">
            {(isAdmin || import.meta.env.DEV) && (
              <a href="/api/project-zip" className="hover:text-[#D97706] dark:hover:text-[#F5C75E] transition-colors">
                Descarregar Código (.zip)
              </a>
            )}
            <button
              onClick={() => openMode('local', 'local')}
              className="hover:text-[#D97706] dark:hover:text-[#F5C75E] transition-colors cursor-pointer"
            >
              Modo Local Offline
            </button>
          </div>
        </div>
      </footer>

      {/* Mobile Android Bottom Thumb Navigation (<= 56px + safe-area) */}
      <nav
        aria-label="Navegação mobile"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 min-h-14 pb-[env(safe-area-inset-bottom)] bg-white/95 dark:bg-[#09090F]/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10 grid grid-cols-5 items-center px-1"
      >
        <button
          onClick={() => setTab('home')}
          aria-current={tab === 'home' || tab === 'local' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium cursor-pointer ${
            tab === 'home' || tab === 'local'
              ? 'text-[#D97706] dark:text-[#F5C75E]'
              : 'text-slate-500 dark:text-[#AAA8BB]'
          }`}
        >
          <Gamepad2 className="w-4 h-4 mb-0.5" />
          <span>{copy.navPlay}</span>
        </button>
        <button
          onClick={() => setTab('multiplayer')}
          aria-current={tab === 'multiplayer' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium cursor-pointer ${
            tab === 'multiplayer'
              ? 'text-[#D97706] dark:text-[#F5C75E]'
              : 'text-slate-500 dark:text-[#AAA8BB]'
          }`}
        >
          <Timer className="w-4 h-4 mb-0.5" />
          <span>{copy.navRooms}</span>
        </button>
        <button
          onClick={() => setTab('rankings')}
          aria-current={tab === 'rankings' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium cursor-pointer ${
            tab === 'rankings'
              ? 'text-[#D97706] dark:text-[#F5C75E]'
              : 'text-slate-500 dark:text-[#AAA8BB]'
          }`}
        >
          <Trophy className="w-4 h-4 mb-0.5" />
          <span className="truncate max-w-full">{copy.navRankings}</span>
        </button>
        <button
          onClick={() => setTab('shop')}
          aria-current={tab === 'shop' ? 'page' : undefined}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium cursor-pointer ${
            tab === 'shop'
              ? 'text-[#D97706] dark:text-[#F5C75E]'
              : 'text-slate-500 dark:text-[#AAA8BB]'
          }`}
        >
          <ShoppingBag className="w-4 h-4 mb-0.5" />
          <span>{copy.navShop}</span>
        </button>
        <button
          onClick={() => setTab('profile')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium cursor-pointer ${
            tab === 'profile' || tab === 'admin'
              ? 'text-[#D97706] dark:text-[#F5C75E]'
              : 'text-slate-500 dark:text-[#AAA8BB]'
          }`}
        >
          {isAdmin ? <ShieldCheck className="w-4 h-4 mb-0.5" /> : <Users className="w-4 h-4 mb-0.5" />}
          <span>{copy.navProfile}</span>
        </button>
      </nav>

      <OfflineIndicator />

      <LevelUpToastBanner
        level={levelUpBanner}
        onDismiss={() => setLevelUpBanner(null)}
      />

      <TrophyMedalUnlockModal
        awards={unlockedAwardsModal}
        onClose={() => setUnlockedAwardsModal([])}
      />

      <TutorialModal
        open={showTutorial}
        onClose={handleCloseTutorial}
        onGoToMultiplayer={() => openMode('classic', 'multiplayer')}
        onGoToTraining={() => openMode('training', 'training')}
      />

      <MusicArenaModal
        open={showMusicArena}
        onClose={() => setShowMusicArena(false)}
      />

      <PlayerAssistantModal
        open={showAssistant}
        language={language}
        personality={privateData?.coachPersonality}
        modeContext={tab === 'multiplayer' ? selectedMpMode : undefined}
        onClose={() => setShowAssistant(false)}
        onLaunchMode={(m) => openMode(m, m === 'local' ? 'local' : m === 'training' ? 'training' : 'multiplayer')}
      />

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 md:bottom-6 right-4 z-50 max-w-sm rounded-xl bg-slate-900 dark:bg-[#F7F4EE] text-white dark:text-[#09090F] px-4 py-3 text-xs font-bold shadow-xl"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
