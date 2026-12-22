import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Coins,
  Crown,
  Eye,
  Flame,
  Gamepad2,
  LayoutDashboard,
  Music,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { PublicProfileDoc } from '../lib/firestoreService.ts';
import { CURRENT_SEASON, calculateLevelFromXp } from '../shared/gameEngine.ts';
import type { LanguageCode } from '../shared/gameTypes.ts';

interface LiveArenaCounts {
  totalRooms: number;
  activeMatches: number;
  onlinePlayers: number;
  spectators: number;
}

type DashboardTimeframe = 'today' | 'week' | 'season';

interface ArenaDashboardPanelProps {
  user: User | null;
  profile: PublicProfileDoc | null;
  language: LanguageCode;
  isAdmin: boolean;
  onSignIn: () => void;
  onOpenMultiplayer: () => void;
  onOpenBotMatch: () => void;
  onOpenLocal: () => void;
  onOpenRankings: () => void;
  onOpenShop: () => void;
  onOpenMusicArena: () => void;
  onOpenProfile: () => void;
  onOpenAdmin: () => void;
}

const DASHBOARD_COPY: Record<
  LanguageCode,
  {
    title: string;
    refresh: string;
    rooms: string;
    matches: string;
    players: string;
    spectators: string;
    level: string;
    rp: string;
    coins: string;
    wins: string;
    streak: string;
    guestTitle: string;
    guestDesc: string;
    guestCta: string;
    seasonProgress: string;
    newRoom: string;
    botCoach: string;
    localMode: string;
    leagues: string;
    musicArena: string;
    shop: string;
    admin: string;
    offlineNote: string;
    filterLabel: string;
    rangeToday: string;
    rangeWeek: string;
    rangeSeason: string;
    gamesToday: string;
    dailyChallenge: string;
    done: string;
    pending: string;
    activeDays: string;
    weeklyScore: string;
    guestPeriodNote: Record<DashboardTimeframe, string>;
  }
> = {
  'pt-AO': {
    title: 'Painel da Arena',
    refresh: 'Atualizar',
    rooms: 'Salas Ativas',
    matches: 'Partidas ao Vivo',
    players: 'Jogadores Online',
    spectators: 'Espectadores',
    level: 'Nível',
    rp: 'Rating RP',
    coins: 'Moedas',
    wins: 'Vitórias',
    streak: 'Sequência',
    guestTitle: 'Modo Convidado',
    guestDesc: 'Entra com Google para guardar Nível, RP, Moedas e progresso da temporada.',
    guestCta: 'Entrar com Google',
    seasonProgress: 'Progresso da Temporada',
    newRoom: 'Nova Sala',
    botCoach: 'Coach IA',
    localMode: 'Modo Local',
    leagues: 'Ligas & Social',
    musicArena: 'Music Arena',
    shop: 'Loja Prime',
    admin: 'Admin',
    offlineNote: 'Sem ligação — estatísticas ao vivo indisponíveis.',
    filterLabel: 'Filtrar período do painel',
    rangeToday: 'Hoje',
    rangeWeek: 'Esta Semana',
    rangeSeason: 'Esta Temporada',
    gamesToday: 'Jogos Hoje',
    dailyChallenge: 'Desafio Diário',
    done: 'Concluído',
    pending: 'Pendente',
    activeDays: 'Dias Seguidos',
    weeklyScore: 'Pontos Semana',
    guestPeriodNote: {
      today: 'Entra com Google para acompanhar os teus jogos e desafio diário de hoje.',
      week: 'Entra com Google para acompanhar a tua pontuação e sequência desta semana.',
      season: 'Entra com Google para guardar Nível, RP, Moedas e progresso da temporada.',
    },
  },
  en: {
    title: 'Arena Dashboard',
    refresh: 'Refresh',
    rooms: 'Active Rooms',
    matches: 'Live Matches',
    players: 'Online Players',
    spectators: 'Spectators',
    level: 'Level',
    rp: 'RP Rating',
    coins: 'Coins',
    wins: 'Wins',
    streak: 'Streak',
    guestTitle: 'Guest Mode',
    guestDesc: 'Sign in with Google to save Level, RP, Coins, and season progress.',
    guestCta: 'Sign In with Google',
    seasonProgress: 'Season Progress',
    newRoom: 'New Room',
    botCoach: 'AI Coach',
    localMode: 'Local Mode',
    leagues: 'Leagues & Social',
    musicArena: 'Music Arena',
    shop: 'Prime Shop',
    admin: 'Admin',
    offlineNote: 'Offline — live arena stats unavailable.',
    filterLabel: 'Filter dashboard timeframe',
    rangeToday: 'Today',
    rangeWeek: 'This Week',
    rangeSeason: 'This Season',
    gamesToday: 'Games Today',
    dailyChallenge: 'Daily Challenge',
    done: 'Done',
    pending: 'Pending',
    activeDays: 'Day Streak',
    weeklyScore: 'Weekly Score',
    guestPeriodNote: {
      today: 'Sign in with Google to track your games and daily challenge today.',
      week: 'Sign in with Google to track your weekly score and streak.',
      season: 'Sign in with Google to save Level, RP, Coins, and season progress.',
    },
  },
  fr: {
    title: 'Tableau de Bord',
    refresh: 'Actualiser',
    rooms: 'Salles Actives',
    matches: 'Matchs en Direct',
    players: 'Joueurs en Ligne',
    spectators: 'Spectateurs',
    level: 'Niveau',
    rp: 'Classement RP',
    coins: 'Pièces',
    wins: 'Victoires',
    streak: 'Série',
    guestTitle: 'Mode Invité',
    guestDesc: 'Connecte-toi avec Google pour sauvegarder Niveau, RP, Pièces et saison.',
    guestCta: 'Connexion Google',
    seasonProgress: 'Progression Saison',
    newRoom: 'Nouvelle Salle',
    botCoach: 'Coach IA',
    localMode: 'Mode Local',
    leagues: 'Ligues & Social',
    musicArena: 'Music Arena',
    shop: 'Boutique Prime',
    admin: 'Admin',
    offlineNote: 'Hors ligne — statistiques en direct indisponibles.',
    filterLabel: 'Filtrer la période du tableau de bord',
    rangeToday: "Aujourd'hui",
    rangeWeek: 'Cette Semaine',
    rangeSeason: 'Cette Saison',
    gamesToday: "Matchs du Jour",
    dailyChallenge: 'Défi du Jour',
    done: 'Terminé',
    pending: 'En attente',
    activeDays: 'Jours Actifs',
    weeklyScore: 'Score Semaine',
    guestPeriodNote: {
      today: "Connecte-toi avec Google pour suivre tes matchs et ton défi du jour.",
      week: 'Connecte-toi avec Google pour suivre ton score et ta série de la semaine.',
      season: 'Connecte-toi avec Google pour sauvegarder Niveau, RP, Pièces et saison.',
    },
  },
};

export const ArenaDashboardPanel: React.FC<ArenaDashboardPanelProps> = ({
  user,
  profile,
  language,
  isAdmin,
  onSignIn,
  onOpenMultiplayer,
  onOpenBotMatch,
  onOpenLocal,
  onOpenRankings,
  onOpenShop,
  onOpenMusicArena,
  onOpenProfile,
  onOpenAdmin,
}) => {
  const t = DASHBOARD_COPY[language];
  const [timeframe, setTimeframe] = useState<DashboardTimeframe>('season');
  const [counts, setCounts] = useState<LiveArenaCounts | null>(null);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine === false : false,
  );

  const loadCounts = useCallback(async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setOffline(true);
      setCounts(null);
      return;
    }
    setOffline(false);
    setLoading(true);
    try {
      const resp = await fetch('/api/health', { cache: 'no-store' });
      if (!resp.ok) {
        setCounts(null);
        return;
      }
      const data = (await resp.json()) as Partial<LiveArenaCounts>;
      setCounts({
        totalRooms: typeof data.totalRooms === 'number' ? data.totalRooms : 0,
        activeMatches: typeof data.activeMatches === 'number' ? data.activeMatches : 0,
        onlinePlayers: typeof data.onlinePlayers === 'number' ? data.onlinePlayers : 0,
        spectators: typeof data.spectators === 'number' ? data.spectators : 0,
      });
    } catch {
      setCounts(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCounts();
    const handleOnline = () => {
      setOffline(false);
      void loadCounts();
    };
    const handleOffline = () => {
      setOffline(true);
      setCounts(null);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadCounts]);

  const xp = profile?.xp ?? 0;
  const levelInfo = calculateLevelFromXp(xp);
  const xpPct = Math.max(0, Math.min(100, Math.round(levelInfo.progressPct)));
  const seasonXp = profile?.seasonXp ?? 0;
  const maxSeasonXp =
    CURRENT_SEASON.tiers[CURRENT_SEASON.tiers.length - 1]?.requiredSeasonXp ?? 1500;
  const seasonPct = Math.max(0, Math.min(100, Math.round((seasonXp / maxSeasonXp) * 100)));

  const statItems = [
    { label: t.rooms, value: counts ? String(counts.totalRooms) : '—', icon: Swords },
    { label: t.matches, value: counts ? String(counts.activeMatches) : '—', icon: Flame },
    { label: t.players, value: counts ? String(counts.onlinePlayers) : '—', icon: Users },
    { label: t.spectators, value: counts ? String(counts.spectators) : '—', icon: Eye },
  ];

  const shortcuts = [
    { label: t.newRoom, icon: Swords, onClick: onOpenMultiplayer, accent: true },
    { label: t.botCoach, icon: Bot, onClick: onOpenBotMatch, accent: false },
    { label: t.localMode, icon: Gamepad2, onClick: onOpenLocal, accent: false },
    { label: t.leagues, icon: Trophy, onClick: onOpenRankings, accent: false },
    { label: t.musicArena, icon: Music, onClick: onOpenMusicArena, accent: false },
    { label: t.shop, icon: ShoppingBag, onClick: onOpenShop, accent: false },
  ];

  return (
    <section
      aria-label={t.title}
      className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4 sm:p-6 space-y-5 shadow-sm"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
            <LayoutDashboard className="w-5 h-5 text-[#D97706] dark:text-[#F5C75E]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-[#F7F4EE] truncate">
              {t.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-[#AAA8BB] truncate">
              {CURRENT_SEASON.name[language]} ·{' '}
              {timeframe === 'today'
                ? t.rangeToday
                : timeframe === 'week'
                  ? t.rangeWeek
                  : t.rangeSeason}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end">
          <div
            role="group"
            aria-label={t.filterLabel}
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/10"
          >
            {(
              [
                { id: 'today', label: t.rangeToday },
                { id: 'week', label: t.rangeWeek },
                { id: 'season', label: t.rangeSeason },
              ] as const
            ).map((opt) => {
              const active = timeframe === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTimeframe(opt.id)}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap min-h-[32px] ${
                    active
                      ? 'bg-[#F5C75E] text-[#09090F] shadow-sm'
                      : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0 ml-auto sm:ml-0">
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#7C5CFF]/15 border border-[#7C5CFF]/35 text-xs font-semibold text-[#7C5CFF] dark:text-[#C4B5FD] hover:bg-[#7C5CFF]/25 transition-colors cursor-pointer min-h-[36px]"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{t.admin}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadCounts()}
              disabled={loading}
              aria-label={t.refresh}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-[#F7F4EE] hover:border-[#F5C75E]/50 transition-colors cursor-pointer disabled:opacity-60 min-h-[36px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t.refresh}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Live Arena Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statItems.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-xl bg-slate-50 dark:bg-[#0B0B14] border border-slate-200/80 dark:border-white/10 p-3.5 flex items-center justify-between gap-2 min-w-0"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 dark:text-[#AAA8BB] truncate">
                  {item.label}
                </p>
                <p className="mt-1 text-xl sm:text-2xl font-display font-extrabold text-slate-900 dark:text-[#F7F4EE] tabular-nums">
                  {item.value}
                </p>
              </div>
              <div className="w-9 h-9 rounded-lg bg-white dark:bg-[#131320] border border-slate-200/80 dark:border-white/10 flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
              </div>
            </div>
          );
        })}
      </div>

      {offline && (
        <p className="text-xs font-medium text-amber-700 dark:text-[#F5C75E]">{t.offlineNote}</p>
      )}

      {/* Player Progress / Guest CTA */}
      {user && profile ? (
        <div className="rounded-xl bg-slate-50 dark:bg-[#0B0B14] border border-slate-200/80 dark:border-white/10 p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
          <button
            type="button"
            onClick={onOpenProfile}
            className="lg:col-span-5 text-left space-y-2 cursor-pointer group min-w-0"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Crown className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E] shrink-0" />
                <span className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] group-hover:text-[#D97706] dark:group-hover:text-[#F5C75E] transition-colors truncate">
                  {profile.username || user.displayName || 'Jogador'}
                </span>
              </div>
              <span className="text-xs font-mono font-bold text-[#7C5CFF] shrink-0">
                {t.level} {levelInfo.level}
              </span>
            </div>
            <div className="space-y-1">
              <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#7C5CFF] to-[#F5C75E] transition-all"
                  style={{ width: `${xpPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#AAA8BB] tabular-nums">
                <span>
                  {levelInfo.currentLevelXp} / {levelInfo.nextLevelXp} XP
                </span>
                <span>
                  {t.seasonProgress}: {seasonPct}%
                </span>
              </div>
            </div>
          </button>

          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center sm:text-left">
            {timeframe === 'today' ? (
              <>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">{t.gamesToday}</p>
                  <p className="text-sm font-mono font-bold text-slate-900 dark:text-[#F7F4EE] tabular-nums">
                    {profile.dailyGamesToday ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">{t.dailyChallenge}</p>
                  <p
                    className={`text-sm font-semibold ${
                      profile.dailyChallengeDone
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-[#D97706] dark:text-[#F5C75E]'
                    }`}
                  >
                    {profile.dailyChallengeDone ? t.done : t.pending}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">{t.activeDays}</p>
                  <p className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {profile.activeDaysStreak ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB] flex items-center justify-center sm:justify-start gap-1">
                    <Coins className="w-3 h-3 text-[#D97706] dark:text-[#F5C75E]" />
                    {t.coins}
                  </p>
                  <p className="text-sm font-mono font-bold text-[#D97706] dark:text-[#F5C75E] tabular-nums">
                    {profile.coins ?? 0}
                  </p>
                </div>
              </>
            ) : timeframe === 'week' ? (
              <>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">{t.weeklyScore}</p>
                  <p className="text-sm font-mono font-bold text-slate-900 dark:text-[#F7F4EE] tabular-nums">
                    {profile.weeklyScore ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">{t.rp}</p>
                  <p className="text-sm font-mono font-bold text-slate-900 dark:text-[#F7F4EE] tabular-nums">
                    {profile.competitiveRating ?? 1000}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB] flex items-center justify-center sm:justify-start gap-1">
                    <Coins className="w-3 h-3 text-[#D97706] dark:text-[#F5C75E]" />
                    {t.coins}
                  </p>
                  <p className="text-sm font-mono font-bold text-[#D97706] dark:text-[#F5C75E] tabular-nums">
                    {profile.coins ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">{t.streak}</p>
                  <p className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {profile.winStreak ?? 0}
                  </p>
                </div>
              </>
            ) : (
              <>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">{t.rp}</p>
                  <p className="text-sm font-mono font-bold text-slate-900 dark:text-[#F7F4EE] tabular-nums">
                    {profile.competitiveRating ?? 1000}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB] flex items-center justify-center sm:justify-start gap-1">
                    <Coins className="w-3 h-3 text-[#D97706] dark:text-[#F5C75E]" />
                    {t.coins}
                  </p>
                  <p className="text-sm font-mono font-bold text-[#D97706] dark:text-[#F5C75E] tabular-nums">
                    {profile.coins ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">{t.wins}</p>
                  <p className="text-sm font-mono font-bold text-slate-900 dark:text-[#F7F4EE] tabular-nums">
                    {profile.wins ?? 0} / {profile.gamesPlayed ?? 0}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">{t.streak}</p>
                  <p className="text-sm font-mono font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {profile.winStreak ?? 0}
                  </p>
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-slate-50 dark:bg-[#0B0B14] border border-slate-200/80 dark:border-white/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE]">{t.guestTitle}</p>
            <p className="text-xs text-slate-600 dark:text-[#AAA8BB]">
              {t.guestPeriodNote[timeframe]}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignIn}
            className="px-4 py-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] text-xs font-bold hover:bg-[#ffdf91] transition-colors cursor-pointer whitespace-nowrap shrink-0 min-h-[40px]"
          >
            {t.guestCta}
          </button>
        </div>
      )}

      {/* Quick Action Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {shortcuts.map((action) => {
          const Icon = action.icon;
          return (
            <button
              key={action.label}
              type="button"
              onClick={action.onClick}
              className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer min-h-[42px] ${
                action.accent
                  ? 'bg-amber-500/15 border-amber-500/40 text-[#B45309] dark:text-[#F5C75E] hover:bg-amber-500/25'
                  : 'bg-slate-50 dark:bg-[#1B1B2E] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F7F4EE] hover:border-[#F5C75E]/40'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{action.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
