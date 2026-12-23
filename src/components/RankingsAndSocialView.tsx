import React, { useEffect, useState } from 'react';
import {
  Award,
  Ban,
  Bot,
  Calendar,
  Check,
  Crown,
  Flame,
  History,
  Lock,
  Medal,
  MessageSquare,
  Plus,
  Send,
  Shield,
  ShieldAlert,
  Sparkles,
  Star,
  Swords,
  Trophy,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  ACHIEVEMENTS,
  ANGOLAN_PROVINCES,
  ANGOLA_SCHOOL_PRESETS,
  AVATAR_CATALOG,
  FRAME_CATALOG,
  LEAGUE_DIVISIONS,
  TITLE_CATALOG,
  TOURNAMENT_SCOPES,
  TOURNAMENT_STAGES,
  calculateLevelFromXp,
  getCompetitiveRankTier,
  getPlayerLeagueDivision,
  getProvinceFlag,
} from '../shared/gameEngine.ts';
import { playNotificationCue } from '../lib/soundFx.ts';
import type {
  AIChallenge,
  GameMode,
  LanguageCode,
  TournamentScopeTier,
  TournamentStage,
} from '../shared/gameTypes.ts';
import { MODE_LABELS } from '../shared/i18n.ts';
import {
  type FriendshipDoc,
  type LocalReplayRecord,
  type MatchRecordDoc,
  type PlayerGroupDoc,
  type PrivateChatDoc,
  type PublicProfileDoc,
  type TournamentDoc,
  type UserPrivateDoc,
  advanceTournamentBracketMatch,
  createPlayerGroup,
  createTournament,
  declareClubRivalry,
  demoteClubCaptain,
  fetchFriendships,
  fetchLeaderboard,
  fetchModeLeaderboard,
  fetchPlayerGroups,
  fetchTournaments,
  fetchUserMatches,
  generateAndSaveTournamentBracket,
  inviteUserToClub,
  joinPlayerGroup,
  joinTournament,
  kickClubMember,
  leavePlayerGroup,
  loadLocalReplayRecords,
  promoteClubCaptain,
  recordChampionshipWinner,
  recordInterClubWarScore,
  removeFriendship,
  sendFriendRequest,
  sendNotification,
  sendPrivateMessage,
  setClubActiveRoom,
  startInterClubWar,
  submitReport,
  subscribePrivateMessages,
  updateFriendshipStatus,
  updateTournamentStageAndSchedule,
  updateTournamentState,
  updateUserSettings,
} from '../lib/firestoreService.ts';
import { MatchReplayModal, type ReplayableMatchItem } from './MatchReplayModal.tsx';
import { LeagueBadge } from './RadialTimer.tsx';
import {
  getBotStats,
  getRivalries,
  toggleRivalFlag,
  type BotStatsSummary,
  type HeadToHeadRecord,
} from '../lib/rivalryStore.ts';

interface RankingsAndSocialViewProps {
  user: User | null;
  profile: PublicProfileDoc | null;
  privateData?: UserPrivateDoc | null;
  language: LanguageCode;
  onNotify: (msg: string) => void;
  onStartChallengeRoom: (challenge: AIChallenge) => void;
  onJoinInvitedRoom?: (code: string, mode?: GameMode) => void;
  onRematchMode?: (mode: GameMode) => void;
}

type BoardTab = 'xp' | 'weeklyScore' | 'monthlyScore' | 'seasonXp' | 'provincial' | 'friends' | 'by_mode';

export const RankingsAndSocialView: React.FC<RankingsAndSocialViewProps> = ({
  user,
  profile,
  privateData,
  language,
  onNotify,
  onStartChallengeRoom,
  onJoinInvitedRoom,
  onRematchMode,
}) => {
  const [boardType, setBoardType] = useState<BoardTab>('xp');
  const [countryFilter, setCountryFilter] = useState<string>('');
  const [provinceFilter, setProvinceFilter] = useState<string>('');
  const [modeFilter, setModeFilter] = useState<GameMode>('classic');
  const [leaders, setLeaders] = useState<PublicProfileDoc[]>([]);
  const [modeLeaders, setModeLeaders] = useState<Array<{ name: string; bestScore: number; wins: number }>>([]);
  const [matches, setMatches] = useState<MatchRecordDoc[]>([]);
  const [localReplays, setLocalReplays] = useState<LocalReplayRecord[]>([]);
  const [rivalries, setRivalries] = useState<HeadToHeadRecord[]>(() => getRivalries());
  const [botStats, setBotStats] = useState<BotStatsSummary>(() => getBotStats());
  const [replayMatch, setReplayMatch] = useState<ReplayableMatchItem | null>(null);
  const [friends, setFriends] = useState<FriendshipDoc[]>([]);
  const [tournaments, setTournaments] = useState<TournamentDoc[]>([]);
  const [groups, setGroups] = useState<PlayerGroupDoc[]>([]);

  useEffect(() => {
    setRivalries(getRivalries());
    setBotStats(getBotStats());
  }, [matches.length, localReplays.length]);
  const [onlineUids, setOnlineUids] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);

  const [challenge, setChallenge] = useState<AIChallenge | null>(null);
  const [challengeLoading, setChallengeLoading] = useState(false);

  // Direct Message Drawer
  const [activeDmFriend, setActiveDmFriend] = useState<{ uid: string; name: string } | null>(null);
  const [dmMessages, setDmMessages] = useState<PrivateChatDoc[]>([]);
  const [dmInput, setDmInput] = useState('');

  // Create Tournament form
  const [showCreateTournament, setShowCreateTournament] = useState(false);
  const [trnTitle, setTrnTitle] = useState('');
  const [trnMode, setTrnMode] = useState<GameMode>('tournament');
  const [trnScopeTier, setTrnScopeTier] = useState<TournamentScopeTier>('provincial');
  const [trnInstitution, setTrnInstitution] = useState('');
  const [trnScopeFilter, setTrnScopeFilter] = useState<TournamentScopeTier | 'all'>('all');
  const [trnVisibility, setTrnVisibility] = useState<'public' | 'private'>('public');
  const [trnMax, setTrnMax] = useState(8);

  // Create Group & Club Management 6.0
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [grpName, setGrpName] = useState('');
  const [grpTag, setGrpTag] = useState('');
  const [grpDesc, setGrpDesc] = useState('');
  const [grpEmblem, setGrpEmblem] = useState('🛡️');
  const [grpMotto, setGrpMotto] = useState('');
  const [expandedBracketId, setExpandedBracketId] = useState<string | null>(null);
  const [expandedClubId, setExpandedClubId] = useState<string | null>(null);
  const [clubInviteTargetUid, setClubInviteTargetUid] = useState<Record<string, string>>({});
  const [clubRivalTargetId, setClubRivalTargetId] = useState<Record<string, string>>({});
  const [warScores, setWarScores] = useState<Record<string, { club: number; opp: number }>>({});
  const [champWinnerInput, setChampWinnerInput] = useState<Record<string, string>>({});

  const loadPresence = async () => {
    try {
      const resp = await fetch('/api/presence/online');
      if (resp.ok) {
        const data = (await resp.json()) as { users?: Array<{ uid: string }> };
        setOnlineUids(new Set((data.users || []).map((u) => u.uid)));
      }
    } catch {
      // Ignore transient presence error
    }
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [tList, gList] = await Promise.all([
        fetchTournaments(user?.uid).catch(() => []),
        fetchPlayerGroups().catch(() => []),
      ]);
      setTournaments(tList);
      setGroups(gList);

      if (boardType === 'by_mode') {
        const mBoard = await fetchModeLeaderboard(modeFilter);
        setModeLeaders(mBoard);
      } else if (boardType === 'provincial') {
        const activeProvince = provinceFilter || profile?.province || 'Luanda';
        const board = await fetchLeaderboard('xp', {
          country: countryFilter || 'AO',
          province: activeProvince,
        });
        setLeaders(board);
      } else {
        const sortField =
          boardType === 'weeklyScore' || boardType === 'monthlyScore' || boardType === 'seasonXp'
            ? boardType
            : 'xp';
        const board = await fetchLeaderboard(sortField, {
          country: countryFilter || undefined,
          province: provinceFilter || undefined,
        });
        setLeaders(board);
      }

      setLocalReplays(loadLocalReplayRecords());
      if (user) {
        const [mList, fList] = await Promise.all([
          fetchUserMatches(user.uid),
          fetchFriendships(user.uid),
        ]);
        setMatches(mList);
        setFriends(fList);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao carregar dados sociais.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    void loadPresence();
  }, [boardType, countryFilter, provinceFilter, modeFilter, user?.uid]);

  useEffect(() => {
    if (!user || !activeDmFriend) {
      setDmMessages([]);
      return;
    }
    const unsub = subscribePrivateMessages(
      user.uid,
      activeDmFriend.uid,
      setDmMessages,
      (err) => onNotify(err instanceof Error ? err.message : 'Erro no chat privado.'),
    );
    return unsub;
  }, [user?.uid, activeDmFriend?.uid]);

  const handleGenerateChallenge = async () => {
    setChallengeLoading(true);
    try {
      const resp = await fetch('/api/ai/generate-challenge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          language,
          focus: 'Cultura de Angola, Música e Geografia',
        }),
      });
      const data = (await resp.json()) as { challenge?: AIChallenge; error?: string };
      if (!resp.ok || !data.challenge) throw new Error(data.error || 'Erro ao gerar desafio.');
      setChallenge(data.challenge);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'IA indisponível.');
    } finally {
      setChallengeLoading(false);
    }
  };

  const handleAddFriend = async (target: PublicProfileDoc) => {
    if (!user || !profile) {
      onNotify('Inicia sessão com Google para adicionar amigos.');
      return;
    }
    try {
      await sendFriendRequest({
        fromUid: user.uid,
        fromName: profile.username,
        toUid: target.uid,
        toName: target.username,
      });
      playNotificationCue();
      onNotify(`Pedido de amizade enviado para ${target.username}.`);
      setFriends(await fetchFriendships(user.uid));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao enviar pedido.');
    }
  };

  const handleBlockUser = async (targetUid: string, targetName: string) => {
    if (!user) return;
    try {
      const prev = privateData?.blockedUids || [];
      if (!prev.includes(targetUid)) {
        await updateUserSettings(user.uid, {}, { blockedUids: [...prev, targetUid] });
      }
      if (activeDmFriend?.uid === targetUid) setActiveDmFriend(null);
      onNotify(`${targetName} foi bloqueado.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao bloquear jogador.');
    }
  };

  const handleReportUser = async (targetUid: string, targetName: string) => {
    if (!user) return;
    try {
      await submitReport({
        reporterUid: user.uid,
        targetUid,
        targetName,
        reason: 'Comportamento / Chat',
        details: `Denúncia submetida a partir do hub social contra ${targetName}`,
      });
      onNotify(`Denúncia contra ${targetName} enviada para moderação.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao enviar denúncia.');
    }
  };

  const handleSendDm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile || !activeDmFriend || !dmInput.trim()) return;
    if ((privateData?.blockedUids || []).includes(activeDmFriend.uid)) {
      onNotify('Desbloqueia este utilizador antes de enviar mensagens.');
      return;
    }
    try {
      await sendPrivateMessage({
        senderUid: user.uid,
        senderName: profile.username,
        recipientUid: activeDmFriend.uid,
        text: dmInput,
      });
      setDmInput('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao enviar mensagem.');
    }
  };

  const handleCreateTournament = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) {
      onNotify('Inicia sessão para criar torneios.');
      return;
    }
    if (trnTitle.trim().length < 3) {
      onNotify('Título do torneio deve ter pelo menos 3 caracteres.');
      return;
    }
    try {
      await createTournament({
        title: trnTitle,
        mode: trnMode,
        visibility: trnVisibility,
        scopeTier: trnScopeTier,
        institution: trnInstitution,
        province: profile.province || 'Luanda',
        maxParticipants: trnMax,
        hostUid: user.uid,
        hostName: profile.username,
      });
      setTrnTitle('');
      setTrnInstitution('');
      setShowCreateTournament(false);
      onNotify('Torneio criado com sucesso!');
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar torneio.');
    }
  };

  const handleLaunchTournamentRoom = async (t: TournamentDoc) => {
    const code = t.roomCode || `TRN${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    if (user && t.hostUid === user.uid && !t.roomCode) {
      await updateTournamentState(t.id, { status: 'active', roomCode: code }).catch(() => {});
      for (const participantUid of t.participantUids) {
        if (participantUid !== user.uid) {
          await sendNotification({
            toUid: participantUid,
            fromUid: user.uid,
            fromName: profile?.username || 'Anfitrião',
            type: 'invite',
            title: `Torneio: ${t.title}`,
            body: `A sala ${code} do torneio começou! Entra agora.`,
            roomCode: code,
          }).catch(() => {});
        }
      }
    }
    if (onJoinInvitedRoom) {
      onJoinInvitedRoom(code, t.mode);
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !profile) {
      onNotify('Inicia sessão para criar um grupo.');
      return;
    }
    if (grpName.trim().length < 2 || grpTag.trim().length < 2) {
      onNotify('Preenche nome e sigla (TAG) do grupo.');
      return;
    }
    try {
      await createPlayerGroup({
        name: grpName,
        tag: grpTag,
        description: grpDesc || 'Grupo competitivo de ULEVO STOP',
        province: profile.province || 'Luanda',
        emblemGlyph: grpEmblem,
        motto: grpMotto || 'Unidos pela velocidade das palavras.',
        ownerUid: user.uid,
      });
      setGrpName('');
      setGrpTag('');
      setGrpDesc('');
      setGrpMotto('');
      setShowCreateGroup(false);
      onNotify('Grupo criado e publicado!');
      await loadData();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao criar grupo.');
    }
  };

  const handleLaunchClubChallenge = async (group: PlayerGroupDoc) => {
    if (!user || !profile) return;
    const code = group.activeRoomCode || `CLB${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    try {
      await setClubActiveRoom(group.id, code);
      for (const mUid of group.memberUids) {
        if (mUid !== user.uid) {
          await sendNotification({
            toUid: mUid,
            fromUid: user.uid,
            fromName: profile.username,
            type: 'invite',
            title: `Desafio do Clube [${group.tag}]`,
            body: `${profile.username} abriu a sala ${code} para o clube ${group.name}!`,
            roomCode: code,
          }).catch(() => {});
        }
      }
      onNotify(`Sala do clube ${code} pronta e convites enviados!`);
      onJoinInvitedRoom?.(code, 'team');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao lançar desafio do clube.');
    }
  };

  const handleInviteFriendToRoom = async (friendUid: string, friendName: string) => {
    if (!user || !profile) return;
    const code = `DUO${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    try {
      await sendNotification({
        toUid: friendUid,
        fromUid: user.uid,
        fromName: profile.username,
        type: 'invite',
        title: `Convite de Duelo · ${profile.username}`,
        body: `Entra na sala ${code} para jogar ULEVO STOP comigo!`,
        roomCode: code,
      });
      playNotificationCue();
      onNotify(`Convite enviado a ${friendName} para a sala ${code}!`);
      onJoinInvitedRoom?.(code, 'duel');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao enviar convite.');
    }
  };

  const blockedSet = new Set(privateData?.blockedUids || []);
  const acceptedFriendUids = new Set(
    friends
      .filter((f) => f.status === 'accepted')
      .map((f) => (f.userA === user?.uid ? f.userB : f.userA)),
  );
  const displayedLeaders =
    boardType === 'friends'
      ? leaders.filter((entry) => entry.uid === user?.uid || acceptedFriendUids.has(entry.uid))
      : leaders;

  const levelInfo = profile ? calculateLevelFromXp(profile.xp) : null;
  const winRate =
    profile && profile.gamesPlayed > 0
      ? Math.round((profile.wins / profile.gamesPlayed) * 100)
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#D97706] dark:text-[#F5C75E]">
            Competição Nacional, Ligas, Torneios & Comunidade
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F7F4EE]">
            Rankings, Torneios e Social
          </h2>
        </div>

        <button
          disabled={challengeLoading}
          onClick={() => void handleGenerateChallenge()}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#7C5CFF]/20 border border-[#7C5CFF]/40 text-xs font-semibold text-slate-900 dark:text-white hover:bg-[#7C5CFF]/30 cursor-pointer min-h-[42px]"
        >
          <Sparkles className="w-4 h-4 text-[#7C5CFF] dark:text-[#F5C75E]" />
          {challengeLoading ? 'A gerar desafio...' : 'Desafio Temático IA'}
        </button>
      </div>

      {challenge && (
        <div className="rounded-2xl bg-white dark:bg-[#131320] border border-[#7C5CFF]/40 p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <p className="text-xs font-semibold text-[#D97706] dark:text-[#F5C75E]">
              {challenge.theme}
            </p>
            <h3 className="text-lg font-bold text-slate-900 dark:text-[#F7F4EE]">
              {challenge.title}
            </h3>
            <p className="text-sm text-slate-600 dark:text-[#AAA8BB]">{challenge.subtitle}</p>
            <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
              Categorias: {challenge.categories.join(' · ')}
            </p>
          </div>
          <button
            onClick={() => onStartChallengeRoom(challenge)}
            className="px-5 py-3 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-xs cursor-pointer min-h-[44px] whitespace-nowrap shrink-0"
          >
            Jogar este Desafio
          </button>
        </div>
      )}

      {/* Progression summary when signed in */}
      {profile && levelInfo && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4 space-y-2">
            <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">Nível & Experiência</p>
            <p className="text-2xl font-bold text-[#D97706] dark:text-[#F5C75E] tabular-nums">
              Nível {levelInfo.level}
            </p>
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#F5C75E]"
                style={{ width: `${levelInfo.progressPct}%` }}
              />
            </div>
            <p className="text-xs font-mono text-slate-500 dark:text-[#AAA8BB] tabular-nums">
              {profile.xp} XP · {profile.seasonXp || 0} SXP
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">Taxa de Vitórias</p>
            <p className="text-2xl font-bold text-slate-900 dark:text-[#F7F4EE] tabular-nums">
              {winRate}%
            </p>
            <p className="text-xs text-slate-500 dark:text-[#AAA8BB] tabular-nums">
              {profile.wins} vitórias em {profile.gamesPlayed} partidas
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4 space-y-1">
            <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">Melhor Pontuação & MVP</p>
            <p className="text-2xl font-bold text-[#D97706] dark:text-[#F5C75E] tabular-nums">
              {profile.bestScore} pts
            </p>
            <p className="text-xs text-slate-500 dark:text-[#AAA8BB] flex items-center gap-1.5">
              <span>{getProvinceFlag(profile.province).glyph} {profile.province || 'Luanda'}</span>
              <span>·</span>
              <span className="font-mono font-semibold text-[#D97706] dark:text-[#F5C75E]">
                {profile.personalRecords?.mvpCount || 0} MVP
              </span>
            </p>
          </div>

          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4 space-y-1">
            {(() => {
              const rp = profile.competitiveRating ?? 1000;
              const tier = getCompetitiveRankTier(rp);
              return (
                <>
                  <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">Rank Competitivo & Sequência</p>
                  <p className="text-2xl font-bold tabular-nums flex items-center gap-1.5" style={{ color: tier.accentHex }}>
                    <Flame className="w-5 h-5 text-[#D97706] dark:text-[#F5C75E]" />
                    {rp} RP
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#AAA8BB] tabular-nums">
                    {tier.label[language]} · {profile.winStreak}V seguidas · {profile.activeDaysStreak}d
                  </p>
                </>
              );
            })()}
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Leaderboard + Filters + Tournaments */}
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                Classificação
              </h3>
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#09090F] border border-slate-200 dark:border-white/10">
                {(
                  [
                    { id: 'xp', label: 'Global' },
                    { id: 'seasonXp', label: 'Temporada' },
                    { id: 'provincial', label: 'Provincial' },
                    { id: 'weeklyScore', label: 'Semanal' },
                    { id: 'monthlyScore', label: 'Mensal' },
                    { id: 'friends', label: 'Amigos' },
                    { id: 'by_mode', label: 'Por Modo' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => {
                      setBoardType(tab.id);
                      if (tab.id === 'provincial' && !provinceFilter) {
                        setProvinceFilter(profile?.province || 'Luanda');
                      }
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      boardType === tab.id
                        ? 'bg-[#F5C75E] text-[#09090F]'
                        : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {boardType === 'provincial' && (() => {
              const flag = getProvinceFlag(provinceFilter || profile?.province || 'Luanda');
              return (
                <div
                  className="rounded-xl p-3 text-white flex items-center justify-between gap-3"
                  style={{
                    background: `linear-gradient(110deg, ${flag.colors[0]}, ${flag.colors[1]})`,
                  }}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-2xl">{flag.glyph}</span>
                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-wider">
                        Liga Provincial · {flag.province} ({flag.code})
                      </p>
                      <p className="text-[11px] opacity-90">{flag.tagline}</p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold bg-black/25 px-2.5 py-1 rounded-lg">
                    {displayedLeaders.length} atletas
                  </span>
                </div>
              );
            })()}

            {/* Filters bar */}
            {boardType === 'by_mode' ? (
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                  Modo:
                </label>
                <select
                  value={modeFilter}
                  onChange={(e) => setModeFilter(e.target.value as GameMode)}
                  className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                >
                  {(Object.keys(MODE_LABELS) as GameMode[]).map((m) => (
                    <option key={m} value={m}>
                      {MODE_LABELS[m][language].name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-2">
                <select
                  value={countryFilter}
                  onChange={(e) => setCountryFilter(e.target.value)}
                  className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                >
                  <option value="">Todos os Países</option>
                  <option value="AO">Angola (AO)</option>
                  <option value="PT">Portugal (PT)</option>
                  <option value="BR">Brasil (BR)</option>
                  <option value="MZ">Moçambique (MZ)</option>
                  <option value="CV">Cabo Verde (CV)</option>
                </select>
                <select
                  value={provinceFilter}
                  onChange={(e) => setProvinceFilter(e.target.value)}
                  className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                >
                  <option value="">Todas as Províncias</option>
                  {ANGOLAN_PROVINCES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {loading ? (
              <p className="text-sm text-slate-500 dark:text-[#AAA8BB] py-6">
                A carregar classificação...
              </p>
            ) : boardType === 'by_mode' ? (
              modeLeaders.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-[#AAA8BB] py-6">
                  Sem partidas públicas registadas ainda para este modo.
                </p>
              ) : (
                <div className="space-y-2">
                  {modeLeaders.map((entry, idx) => (
                    <div
                      key={entry.name}
                      className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-sm font-bold text-[#D97706] dark:text-[#F5C75E]">
                          #{idx + 1}
                        </span>
                        <span className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE]">
                          {entry.name}
                        </span>
                      </div>
                      <span className="font-mono text-xs font-bold text-[#D97706] dark:text-[#F5C75E]">
                        {entry.bestScore} pts · {entry.wins}V
                      </span>
                    </div>
                  ))}
                </div>
              )
            ) : displayedLeaders.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-[#AAA8BB] py-6">
                Sem jogadores encontrados para este filtro. Experimenta outro filtro ou joga uma
                partida!
              </p>
            ) : (
              <div className="space-y-2">
                {displayedLeaders.map((entry, idx) => {
                  const metric =
                    boardType === 'weeklyScore'
                      ? `${entry.weeklyScore} pts`
                      : boardType === 'monthlyScore'
                        ? `${entry.monthlyScore} pts`
                        : boardType === 'seasonXp'
                          ? `${entry.seasonXp || 0} SXP`
                          : `${entry.xp} XP`;
                  const alreadyFriend = friends.some(
                    (f) => f.userA === entry.uid || f.userB === entry.uid,
                  );
                  const av = AVATAR_CATALOG.find((a) => a.id === entry.avatarId);
                  const fr = FRAME_CATALOG.find((f) => f.id === entry.frameId) || FRAME_CATALOG[0];
                  const titleDef = TITLE_CATALOG.find((t) => t.id === entry.titleId);
                  const flag = getProvinceFlag(entry.province);
                  const isOnline = onlineUids.has(entry.uid);
                  const mvpCount = entry.personalRecords?.mvpCount || 0;
                  return (
                    <div
                      key={entry.uid}
                      className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-4 py-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`font-mono tabular-nums text-sm font-bold w-6 ${
                            idx < 3 ? 'text-[#D97706] dark:text-[#F5C75E]' : 'text-slate-500 dark:text-[#AAA8BB]'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                        <span
                          className={`w-9 h-9 rounded-xl bg-white dark:bg-[#09090F] border-2 ${fr.borderClass} flex items-center justify-center text-base shrink-0`}
                          aria-hidden="true"
                        >
                          {av?.glyph || '👑'}
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE] truncate flex items-center gap-1.5">
                            {idx === 0 && <Crown className="w-3.5 h-3.5 text-[#F5C75E] shrink-0" />}
                            <span className="truncate">{entry.username}</span>
                            <span
                              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[9px] font-bold text-white shrink-0"
                              style={{
                                background: `linear-gradient(90deg, ${flag.colors[0]}, ${flag.colors[1]})`,
                              }}
                              title={flag.province}
                            >
                              {flag.code}
                            </span>
                            {isOnline && (
                              <span
                                title="Online agora"
                                className="w-2 h-2 rounded-full bg-emerald-500 inline-block shrink-0"
                              />
                            )}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-[#AAA8BB] truncate flex flex-wrap items-center gap-1.5 mt-0.5">
                            <LeagueBadge xp={entry.xp} language={language} />
                            <span className="font-mono text-[10px] font-bold text-cyan-600 dark:text-cyan-300">
                              {entry.competitiveRating ?? 1000} RP
                            </span>
                            <span>
                              {titleDef ? `${titleDef.badgeGlyph} ${titleDef.label[language]} · ` : ''}
                              Nível {entry.level} · {entry.wins}V
                              {mvpCount > 0 ? ` · ${mvpCount} MVP` : ''}
                            </span>
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono tabular-nums text-xs font-bold text-[#D97706] dark:text-[#F5C75E]">
                          {metric}
                        </span>
                        {user && entry.uid !== user.uid && !alreadyFriend && !blockedSet.has(entry.uid) && (
                          <button
                            onClick={() => void handleAddFriend(entry)}
                            title="Adicionar amigo"
                            className="p-2 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#AAA8BB] hover:text-[#F5C75E] cursor-pointer"
                          >
                            <UserPlus className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Public & Private Tournaments */}
          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                <Crown className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                Torneios Públicos & Privados ({tournaments.length})
              </h3>
              {user && (
                <button
                  onClick={() => setShowCreateTournament((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F5C75E] text-[#09090F] text-xs font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Criar Torneio
                </button>
              )}
            </div>

            {showCreateTournament && (
              <form
                onSubmit={(e) => void handleCreateTournament(e)}
                className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-4 space-y-3 border border-slate-200 dark:border-white/10"
              >
                <div className="grid sm:grid-cols-2 gap-2">
                  <input
                    value={trnTitle}
                    onChange={(e) => setTrnTitle(e.target.value)}
                    placeholder="Nome do campeonato (ex: Copa Escolar Luanda)"
                    className="rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                  />
                  <select
                    value={trnMode}
                    onChange={(e) => setTrnMode(e.target.value as GameMode)}
                    className="rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                  >
                    <option value="tournament">Torneio Clássico</option>
                    <option value="national_championship">Campeonato Nacional</option>
                    <option value="world_cup">Copa do Mundo</option>
                    <option value="knockout">Eliminatória</option>
                  </select>
                </div>
                <div className="grid sm:grid-cols-2 gap-2">
                  <select
                    value={trnScopeTier}
                    onChange={(e) => setTrnScopeTier(e.target.value as TournamentScopeTier)}
                    className="rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                  >
                    {TOURNAMENT_SCOPES.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.label[language]}
                      </option>
                    ))}
                  </select>
                  <input
                    value={trnInstitution}
                    onChange={(e) => setTrnInstitution(e.target.value)}
                    maxLength={80}
                    placeholder="Escola / Universidade / Clube (opcional)"
                    className="rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#AAA8BB]">
                    Predefinições Escolares & Universitárias de Angola
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {ANGOLA_SCHOOL_PRESETS.slice(0, 6).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setTrnScopeTier('escolar');
                          setTrnInstitution(preset.name);
                          if (!trnTitle.trim()) {
                            setTrnTitle(`Copa ${preset.name.split('—')[0].trim()}`);
                          }
                        }}
                        className="px-2 py-1 rounded-md bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/10 text-[10px] font-medium text-slate-700 dark:text-[#AAA8BB] hover:border-[#F5C75E] cursor-pointer"
                      >
                        {preset.name.split('—')[0].trim()} ({preset.province})
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid sm:grid-cols-3 gap-2">
                  <select
                    value={trnVisibility}
                    onChange={(e) => setTrnVisibility(e.target.value as 'public' | 'private')}
                    className="rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                  >
                    <option value="public">Público</option>
                    <option value="private">Privado</option>
                  </select>
                  <input
                    type="number"
                    min={2}
                    max={32}
                    value={trnMax}
                    onChange={(e) => setTrnMax(Number(e.target.value))}
                    className="rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-lg bg-[#F5C75E] text-[#09090F] font-bold text-xs px-3 py-2 cursor-pointer"
                  >
                    Publicar Torneio
                  </button>
                </div>
              </form>
            )}

            {/* League / Scope Filter */}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setTrnScopeFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                  trnScopeFilter === 'all'
                    ? 'bg-[#F5C75E] text-[#09090F]'
                    : 'bg-slate-100 dark:bg-[#1B1B2E] text-slate-600 dark:text-[#AAA8BB]'
                }`}
              >
                Todos ({tournaments.length})
              </button>
              {TOURNAMENT_SCOPES.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setTrnScopeFilter(sc.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    trnScopeFilter === sc.id
                      ? 'bg-[#F5C75E] text-[#09090F]'
                      : 'bg-slate-100 dark:bg-[#1B1B2E] text-slate-600 dark:text-[#AAA8BB]'
                  }`}
                >
                  {sc.label[language].split(' ')[0]}
                </button>
              ))}
            </div>

            {tournaments.filter((t) => trnScopeFilter === 'all' || (t.scopeTier || 'provincial') === trnScopeFilter).length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                Nenhum campeonato aberto neste escalão. Cria o próximo torneio escolar, provincial, africano ou mundial!
              </p>
            ) : (
              <div className="space-y-2">
                {tournaments
                  .filter((t) => trnScopeFilter === 'all' || (t.scopeTier || 'provincial') === trnScopeFilter)
                  .map((t) => {
                  const joined = Boolean(user && t.participantUids.includes(user.uid));
                  const isHost = Boolean(user && t.hostUid === user.uid);
                  const scopeMeta = TOURNAMENT_SCOPES.find((s) => s.id === (t.scopeTier || 'provincial'));
                  const currentStageMeta =
                    TOURNAMENT_STAGES.find((st) => st.id === (t.stage || 'qualifiers')) ||
                    TOURNAMENT_STAGES[0];
                  const isDetailsOpen = expandedBracketId === t.id;
                  return (
                    <div
                      key={t.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-4 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-[#F7F4EE] flex flex-wrap items-center gap-1.5">
                          <span>{t.title}</span>
                          <span>·</span>
                          <span className="text-[#D97706] dark:text-[#F5C75E]">
                            {MODE_LABELS[t.mode]?.[language]?.name || t.mode}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-[#7C5CFF]/15 text-[#7C5CFF] dark:text-[#C4B5FD] text-[10px] font-semibold">
                            {currentStageMeta.label[language]}
                          </span>
                        </p>
                        <p className="text-slate-500 dark:text-[#AAA8BB]">
                          {scopeMeta?.label[language] || 'Provincial'}
                          {t.institution ? ` (${t.institution})` : ''} · {t.participantUids.length}/{t.maxParticipants} inscritos ·{' '}
                          {t.province || 'Angola'} · Anfitrião: {t.hostName}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {user && !joined && t.status === 'open' && (
                          <button
                            onClick={() =>
                              void joinTournament(t, user.uid, profile?.username || 'Jogador')
                                .then(() => {
                                  onNotify('Inscrito no torneio!');
                                  return loadData();
                                })
                                .catch((e) => onNotify(e.message))
                            }
                            className="px-3 py-1.5 rounded-lg bg-[#7C5CFF] text-white font-semibold cursor-pointer"
                          >
                            Inscrever
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (!t.bracketMatches?.length && isHost && !isDetailsOpen) {
                              void generateAndSaveTournamentBracket(t)
                                .then(() => {
                                  setExpandedBracketId(t.id);
                                  onNotify('Chaveamento e grupos gerados!');
                                  return loadData();
                                })
                                .catch((e) => {
                                  setExpandedBracketId(t.id);
                                  onNotify(e.message);
                                });
                            } else {
                              setExpandedBracketId((prev) => (prev === t.id ? null : t.id));
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F5C75E] font-semibold cursor-pointer"
                        >
                          {t.bracketMatches?.length ? (isDetailsOpen ? 'Ocultar' : 'Chaveamento & Fases') : isHost ? 'Gerar Chave' : 'Ver Fases'}
                        </button>
                        {(joined || t.roomCode) && (
                          <button
                            onClick={() => void handleLaunchTournamentRoom(t)}
                            className="px-3 py-1.5 rounded-lg bg-[#F5C75E] text-[#09090F] font-bold cursor-pointer"
                          >
                            {t.roomCode
                              ? `Entrar (${t.roomCode})`
                              : isHost
                                ? 'Abrir Sala'
                                : 'Inscrito'}
                          </button>
                        )}
                      </div>
                      {isDetailsOpen && (
                        <div className="w-full pt-3 mt-1 border-t border-slate-200 dark:border-white/10 space-y-3">
                          {/* Championship Stages Bar */}
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold text-slate-700 dark:text-[#F5C75E]">
                              <span>Fases do Campeonato Global</span>
                              {(t.championName || t.winnerName) && (
                                <span className="text-emerald-600 dark:text-emerald-400">
                                  Campeão: {t.championName || t.winnerName}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {TOURNAMENT_STAGES.map((st) => {
                                const active = (t.stage || 'qualifiers') === st.id;
                                return (
                                  <button
                                    key={st.id}
                                    type="button"
                                    disabled={!isHost}
                                    onClick={() =>
                                      void updateTournamentStageAndSchedule(t, st.id as TournamentStage)
                                        .then(() => {
                                          onNotify(`Fase actualizada: ${st.label[language]}`);
                                          return loadData();
                                        })
                                        .catch((e) => onNotify(e.message))
                                    }
                                    className={`px-2 py-1 rounded text-[10px] font-semibold border ${
                                      active
                                        ? 'bg-[#F5C75E] text-[#09090F] border-[#F5C75E]'
                                        : 'bg-white dark:bg-[#09090F] text-slate-600 dark:text-[#AAA8BB] border-slate-200 dark:border-white/10'
                                    } ${isHost ? 'cursor-pointer hover:border-[#F5C75E]' : 'cursor-default'}`}
                                  >
                                    {st.label[language]}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Group Stage Standings */}
                          {t.groupStandings && t.groupStandings.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="text-[11px] font-bold text-slate-700 dark:text-[#F7F4EE] block">
                                Fase de Grupos ({t.groupStandings.length} equipas/jogadores)
                              </span>
                              <div className="grid sm:grid-cols-2 gap-1.5">
                                {t.groupStandings.map((gs, idx) => (
                                  <div
                                    key={`${gs.groupName}-${gs.participantName}-${idx}`}
                                    className="flex items-center justify-between rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-[11px]"
                                  >
                                    <span className="truncate font-medium text-slate-800 dark:text-white">
                                      <strong className="text-[#D97706] dark:text-[#F5C75E]">{gs.groupName}</strong> · {gs.participantName}
                                    </span>
                                    <span className="font-mono text-[10px] text-slate-500 dark:text-[#AAA8BB] shrink-0">
                                      {gs.wins}V · {gs.points} pts
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Championship Calendar / Schedule */}
                          {t.schedule && t.schedule.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="text-[11px] font-bold text-slate-700 dark:text-[#F7F4EE] flex items-center gap-1">
                                <Calendar className="w-3.5 h-3.5 text-[#7C5CFF]" />
                                Calendário Oficial
                              </span>
                              <div className="space-y-1">
                                {t.schedule.map((sc) => (
                                  <div
                                    key={sc.id}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-[11px]"
                                  >
                                    <span className="font-semibold text-slate-800 dark:text-white">
                                      {sc.roundLabel}: {sc.matchup}
                                    </span>
                                    <span className="font-mono text-[10px] text-[#D97706] dark:text-[#F5C75E]">
                                      {sc.scheduledAt}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Knockout Bracket */}
                          {t.bracketMatches && t.bracketMatches.length > 0 && (
                            <div className="space-y-1.5">
                              <span className="text-[11px] font-bold text-slate-700 dark:text-[#F5C75E] block">
                                Quadro Eliminatório & Meias-Finais / Final
                              </span>
                              <div className="grid sm:grid-cols-2 gap-2">
                                {t.bracketMatches.map((m) => (
                                  <div
                                    key={m.id}
                                    className="rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/10 p-2 space-y-1 text-[11px]"
                                  >
                                    <span className="text-[10px] font-mono text-slate-400 block">
                                      {m.stageLabel}
                                    </span>
                                    <div className="flex items-center justify-between gap-1">
                                      <span className={m.winnerName === m.playerA ? 'font-bold text-emerald-500' : 'text-slate-800 dark:text-white'}>
                                        {m.playerA}
                                      </span>
                                      {isHost && m.status === 'pending' && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void advanceTournamentBracketMatch(t, m.id, m.playerA).then(() => loadData())
                                          }
                                          className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-500 text-[10px] font-bold cursor-pointer"
                                        >
                                          Venceu
                                        </button>
                                      )}
                                    </div>
                                    <div className="flex items-center justify-between gap-1">
                                      <span className={m.winnerName === m.playerB ? 'font-bold text-emerald-500' : 'text-slate-800 dark:text-white'}>
                                        {m.playerB}
                                      </span>
                                      {isHost && m.status === 'pending' && !m.playerB.startsWith('BYE') && !m.playerB.startsWith('Vaga') && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void advanceTournamentBracketMatch(t, m.id, m.playerB).then(() => loadData())
                                          }
                                          className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-500 text-[10px] font-bold cursor-pointer"
                                        >
                                          Venceu
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Hall of Champions + Host Winner Declaration */}
                          <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-white/10">
                            <span className="text-[11px] font-bold text-slate-700 dark:text-[#F5C75E] flex items-center gap-1">
                              <Trophy className="w-3.5 h-3.5" />
                              Galeria de Campeões ({(t.championHistory || []).length})
                            </span>
                            {t.championHistory && t.championHistory.length > 0 ? (
                              <div className="space-y-1">
                                {t.championHistory.map((ch, idx) => (
                                  <div
                                    key={`${ch.championName}-${idx}`}
                                    className="flex items-center justify-between rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-1.5 text-[11px]"
                                  >
                                    <span className="font-bold text-slate-900 dark:text-white">
                                      🏆 {ch.championName} ({ch.province || 'Angola'})
                                    </span>
                                    <span className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                                      {ch.wonAt}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-[10px] text-slate-500 dark:text-[#AAA8BB]">
                                Ainda sem campeão coroado nesta edição.
                              </p>
                            )}
                            {isHost && (
                              <div className="flex gap-1.5 pt-1">
                                <input
                                  value={champWinnerInput[t.id] || ''}
                                  onChange={(e) =>
                                    setChampWinnerInput((prev) => ({ ...prev, [t.id]: e.target.value }))
                                  }
                                  placeholder="Nome do campeão da Final..."
                                  className="flex-1 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-2.5 py-1 text-[11px] text-slate-900 dark:text-white outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const candidate = (champWinnerInput[t.id] || '').trim();
                                    if (!candidate) {
                                      onNotify('Indica o nome do campeão.');
                                      return;
                                    }
                                    void recordChampionshipWinner(t, candidate, t.province)
                                      .then(() => {
                                        setChampWinnerInput((prev) => ({ ...prev, [t.id]: '' }));
                                        onNotify(`Campeão ${candidate} registado no histórico!`);
                                        return loadData();
                                      })
                                      .catch((e) => onNotify(e.message));
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#F5C75E] text-[#09090F] font-bold text-[10px] cursor-pointer"
                                >
                                  Coroar Campeão
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right: Friends + Private Chat + Groups + Achievements + History */}
        <div className="lg:col-span-5 space-y-5">
          {/* Head-to-Head Rivalries & Kamba Bot Stats */}
          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                <Swords className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                Confrontos & Rivais ({rivalries.length})
              </h3>
              {rivalries.some((r) => r.isRival) && (
                <span className="text-[11px] font-semibold text-amber-600 dark:text-[#F5C75E]">
                  {rivalries.filter((r) => r.isRival).length} rival(is)
                </span>
              )}
            </div>

            {botStats.matches > 0 && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/10 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-[#F7F4EE] inline-flex items-center gap-1.5">
                  <Bot className="w-3.5 h-3.5 text-[#7C5CFF]" />
                  Kamba Bot Prime
                </span>
                <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-[#AAA8BB]">
                  {botStats.wins}V-{botStats.losses}D-{botStats.draws}E · Máx {botStats.bestPlayerScore} pts · Seq. {botStats.bestWinStreak}
                </span>
              </div>
            )}

            {rivalries.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                Ainda sem confrontos registados. Completa partidas multiplayer ou contra o Kamba Bot para acompanhar vitórias, derrotas e marcar rivais.
              </p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {rivalries.slice(0, 12).map((r) => (
                  <div
                    key={r.opponentKey}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 border ${
                      r.isRival
                        ? 'bg-amber-500/10 border-amber-500/35'
                        : 'bg-slate-50 dark:bg-[#1B1B2E] border-transparent'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE] truncate flex items-center gap-1.5">
                        {r.isBot && <Bot className="w-3 h-3 text-[#7C5CFF] shrink-0" />}
                        <span className="truncate">{r.opponentName}</span>
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-[#AAA8BB]">
                        {r.wins}V · {r.losses}D · {r.draws}E · Máx {r.myBestScore} vs {r.opponentBestScore}
                        {r.currentStreak !== 0
                          ? ` · ${r.currentStreak > 0 ? `+${r.currentStreak}V` : `${r.currentStreak}D`}`
                          : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRivalries(toggleRivalFlag(r.opponentKey))}
                      aria-label={r.isRival ? `Remover ${r.opponentName} dos rivais` : `Marcar ${r.opponentName} como rival`}
                      aria-pressed={r.isRival}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer shrink-0 ${
                        r.isRival
                          ? 'bg-[#F5C75E] text-[#09090F] border-[#F5C75E]'
                          : 'bg-white dark:bg-[#09090F] text-slate-600 dark:text-[#AAA8BB] border-slate-200 dark:border-white/10 hover:border-[#F5C75E]/50'
                      }`}
                    >
                      <Star className={`w-3 h-3 ${r.isRival ? 'fill-current' : ''}`} />
                      Rival
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Friends & Direct Chat */}
          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
              Amigos & Mensagens Privadas ({friends.filter((f) => f.status === 'accepted').length})
            </h3>
            {!user ? (
              <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                Inicia sessão para gerir amigos, conversar em privado e enviar convites directos.
              </p>
            ) : friends.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                Ainda não tens amigos adicionados. Usa o botão + no ranking!
              </p>
            ) : (
              <div className="space-y-2">
                {friends.map((f) => {
                  const otherUid = f.userA === user.uid ? f.userB : f.userA;
                  const otherName =
                    f.requesterUid === user.uid
                      ? f.targetName || otherUid
                      : f.requesterName || otherUid;
                  const isIncomingPending =
                    f.status === 'pending' && f.requesterUid !== user.uid;
                  const isOnline = onlineUids.has(otherUid);
                  return (
                    <div
                      key={f.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-[#F7F4EE] truncate flex items-center gap-1.5">
                          {otherName}
                          {isOnline && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                          {blockedSet.has(otherUid)
                            ? 'Bloqueado por ti'
                            : f.status === 'accepted'
                              ? 'Amigo confirmado'
                              : isIncomingPending
                                ? 'Pedido recebido'
                                : 'Pedido pendente'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {isIncomingPending && !blockedSet.has(otherUid) && (
                          <button
                            onClick={() =>
                              void updateFriendshipStatus(f.id, 'accepted').then(() => loadData())
                            }
                            className="min-h-[44px] sm:min-h-[30px] min-w-[44px] sm:min-w-[30px] inline-flex items-center justify-center p-1.5 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 cursor-pointer"
                            title="Aceitar"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {f.status === 'accepted' && !blockedSet.has(otherUid) && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleInviteFriendToRoom(otherUid, otherName)}
                              className="min-h-[44px] sm:min-h-[30px] px-2 rounded-lg bg-[#F5C75E]/20 text-[#92400E] dark:text-[#F5C75E] text-[10px] font-bold cursor-pointer"
                              title="Convidar para Sala"
                            >
                              Convidar
                            </button>
                            <button
                              onClick={() => setActiveDmFriend({ uid: otherUid, name: otherName })}
                              className="min-h-[44px] sm:min-h-[30px] min-w-[44px] sm:min-w-[30px] inline-flex items-center justify-center p-1.5 rounded-lg bg-[#7C5CFF]/20 text-[#7C5CFF] dark:text-[#F5C75E] cursor-pointer"
                              title="Conversar"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                            <UserCheck className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F5C75E] mx-0.5 hidden sm:inline" />
                          </>
                        )}
                        <button
                          onClick={() => void handleBlockUser(otherUid, otherName)}
                          className="min-h-[44px] sm:min-h-[30px] min-w-[44px] sm:min-w-[30px] inline-flex items-center justify-center p-1.5 rounded-lg bg-white dark:bg-[#09090F] text-slate-500 hover:text-amber-500 cursor-pointer"
                          title="Bloquear"
                        >
                          <Ban className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => void handleReportUser(otherUid, otherName)}
                          className="min-h-[44px] sm:min-h-[30px] min-w-[44px] sm:min-w-[30px] inline-flex items-center justify-center p-1.5 rounded-lg bg-white dark:bg-[#09090F] text-slate-500 hover:text-rose-500 cursor-pointer"
                          title="Denunciar"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => void removeFriendship(f.id).then(() => loadData())}
                          className="min-h-[44px] sm:min-h-[30px] min-w-[44px] sm:min-w-[30px] inline-flex items-center justify-center p-1.5 rounded-lg bg-white dark:bg-[#09090F] text-slate-500 hover:text-rose-500 cursor-pointer"
                          title="Remover"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Inline Private DM Chat */}
            {activeDmFriend && user && (
              <div className="mt-3 rounded-xl bg-slate-100 dark:bg-[#09090F] border border-slate-200 dark:border-white/10 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs font-bold">
                  <span className="text-slate-900 dark:text-[#F7F4EE]">
                    Chat Privado · {activeDmFriend.name}
                  </span>
                  <button
                    onClick={() => setActiveDmFriend(null)}
                    className="text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="h-36 overflow-y-auto space-y-1.5 pr-1">
                  {dmMessages.filter((msg) => !blockedSet.has(msg.senderUid)).length === 0 ? (
                    <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">
                      Ainda sem mensagens. Diz olá!
                    </p>
                  ) : (
                    dmMessages
                      .filter((msg) => !blockedSet.has(msg.senderUid))
                      .map((msg) => (
                      <div
                        key={msg.id}
                        className={`rounded-lg px-2.5 py-1.5 text-xs ${
                          msg.senderUid === user.uid
                            ? 'bg-[#F5C75E]/20 text-slate-900 dark:text-[#F7F4EE] ml-6'
                            : 'bg-white dark:bg-[#1B1B2E] text-slate-800 dark:text-[#AAA8BB] mr-6'
                        }`}
                      >
                        <span className="font-bold mr-1">{msg.senderName}:</span>
                        <span>{msg.text}</span>
                      </div>
                    ))
                  )}
                </div>
                <form onSubmit={(e) => void handleSendDm(e)} className="flex gap-1.5">
                  <input
                    value={dmInput}
                    onChange={(e) => setDmInput(e.target.value)}
                    placeholder="Escreve uma mensagem..."
                    className="flex-1 rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 rounded-lg bg-[#F5C75E] text-[#09090F] font-bold text-xs cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </form>
              </div>
            )}
          </div>

          {/* Player Groups & Communities */}
          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#7C5CFF]" />
                Grupos & Clãs ({groups.length})
              </h3>
              {user && (
                <button
                  onClick={() => setShowCreateGroup((v) => !v)}
                  className="text-xs font-semibold text-[#D97706] dark:text-[#F5C75E] cursor-pointer"
                >
                  + Criar
                </button>
              )}
            </div>

            {showCreateGroup && (
              <form
                onSubmit={(e) => void handleCreateGroup(e)}
                className="space-y-2 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3"
              >
                <div className="grid grid-cols-3 gap-2">
                  <input
                    value={grpName}
                    onChange={(e) => setGrpName(e.target.value)}
                    placeholder="Nome do grupo"
                    className="col-span-2 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none"
                  />
                  <input
                    value={grpTag}
                    onChange={(e) => setGrpTag(e.target.value)}
                    placeholder="TAG"
                    maxLength={6}
                    className="rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-2.5 py-1.5 text-xs font-mono uppercase text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <div className="grid grid-cols-4 gap-2">
                  <select
                    value={grpEmblem}
                    onChange={(e) => setGrpEmblem(e.target.value)}
                    className="rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-2 py-1.5 text-xs text-slate-900 dark:text-white outline-none"
                  >
                    <option value="🛡️">🛡️ Escudo</option>
                    <option value="🦁">🦁 Leão</option>
                    <option value="🦌">🦌 Palanca</option>
                    <option value="⚡">⚡ Raio</option>
                    <option value="👑">👑 Coroa</option>
                  </select>
                  <input
                    value={grpMotto}
                    onChange={(e) => setGrpMotto(e.target.value)}
                    placeholder="Lema do clube..."
                    className="col-span-3 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none"
                  />
                </div>
                <input
                  value={grpDesc}
                  onChange={(e) => setGrpDesc(e.target.value)}
                  placeholder="Descrição curta..."
                  className="w-full rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white outline-none"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-[#7C5CFF] text-white text-xs font-bold cursor-pointer"
                >
                  Guardar Grupo
                </button>
              </form>
            )}

            {groups.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                Sem grupos públicos ainda. Cria um clã para a tua província ou universidade!
              </p>
            ) : (
              <div className="space-y-2">
                {[...groups]
                  .map((g) => {
                    const clubXp = g.memberUids.reduce((acc, mUid) => {
                      const prof = leaders.find((l) => l.uid === mUid);
                      return acc + (prof?.xp || 0);
                    }, g.totalXp || 0);
                    return { group: g, clubXp };
                  })
                  .sort((a, b) => b.clubXp - a.clubXp || b.group.memberUids.length - a.group.memberUids.length)
                  .slice(0, 6)
                  .map(({ group: g, clubXp }, gIdx) => {
                  const member = Boolean(user && g.memberUids.includes(user.uid));
                  const isOwner = Boolean(user && g.ownerUid === user.uid);
                  const isCaptain = Boolean(user && (g.captainUids || []).includes(user.uid));
                  const canManageClub = isOwner || isCaptain;
                  const isClubExpanded = expandedClubId === g.id;
                  const inviteOptions = leaders.filter(
                    (l) => !g.memberUids.includes(l.uid) && l.uid !== user?.uid,
                  );
                  const otherClubs = groups.filter((og) => og.id !== g.id);
                  return (
                    <div
                      key={g.id}
                      className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-3.5 py-2.5 text-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-[#F7F4EE] truncate">
                            {g.emblemGlyph || '🛡️'} #{gIdx + 1} [{g.tag}] {g.name}
                          </p>
                          <p className="text-slate-500 dark:text-[#AAA8BB] truncate tabular-nums">
                            {g.memberUids.length} membros · {clubXp} XP · {g.wins || 0}V · {g.province || 'Angola'}
                          </p>
                          {g.motto && (
                            <p className="text-[10px] italic text-slate-400 dark:text-[#AAA8BB] truncate">
                              “{g.motto}”
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {user && !member ? (
                            <button
                              onClick={() =>
                                void joinPlayerGroup(g, user.uid)
                                  .then(() => {
                                    onNotify(`Entraste no grupo ${g.name}!`);
                                    return loadData();
                                  })
                                  .catch((e) => onNotify(e.message))
                              }
                              className="px-2.5 py-1 rounded-lg bg-[#F5C75E] text-[#09090F] font-bold cursor-pointer"
                            >
                              Entrar
                            </button>
                          ) : member ? (
                            <>
                              <button
                                type="button"
                                onClick={() => void handleLaunchClubChallenge(g)}
                                className="px-2 py-1 rounded-lg bg-[#7C5CFF]/20 text-[#7C5CFF] dark:text-[#F5C75E] font-bold cursor-pointer"
                              >
                                {g.activeRoomCode ? `Sala ${g.activeRoomCode}` : 'Desafio Clube'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setExpandedClubId((prev) => (prev === g.id ? null : g.id))}
                                className="px-2 py-1 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#F7F4EE] font-semibold cursor-pointer"
                              >
                                {isClubExpanded ? 'Fechar' : 'Gerir & Guerras'}
                              </button>
                              {!isOwner && user && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void leavePlayerGroup(g, user.uid)
                                      .then(() => {
                                        onNotify(`Saíste do clube ${g.name}.`);
                                        return loadData();
                                      })
                                      .catch((e) => onNotify(e.message))
                                  }
                                  className="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-500 font-semibold cursor-pointer"
                                >
                                  Sair
                                </button>
                              )}
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setExpandedClubId((prev) => (prev === g.id ? null : g.id))}
                              className="px-2 py-1 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#AAA8BB] font-semibold cursor-pointer"
                            >
                              {isClubExpanded ? 'Fechar' : 'Plantel & Guerras'}
                            </button>
                          )}
                        </div>
                      </div>

                      {isClubExpanded && (
                        <div className="pt-2.5 border-t border-slate-200 dark:border-white/10 space-y-3">
                          {/* Roster & Roles */}
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-bold text-slate-800 dark:text-[#F7F4EE] flex items-center gap-1.5">
                              <Shield className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F5C75E]" />
                              Plantel & Hierarquia ({g.memberUids.length})
                            </p>
                            <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                              {g.memberUids.map((mUid) => {
                                const mProfile = leaders.find((l) => l.uid === mUid);
                                const mName = mProfile?.username || (mUid === user?.uid ? profile?.username : undefined) || `Jogador (${mUid.slice(0, 6)})`;
                                const mIsOwner = mUid === g.ownerUid;
                                const mIsCaptain = (g.captainUids || []).includes(mUid);
                                return (
                                  <div
                                    key={mUid}
                                    className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/10 px-2.5 py-1.5 text-[11px]"
                                  >
                                    <span className="truncate text-slate-900 dark:text-white">
                                      <strong>{mName}</strong>{' '}
                                      <span className="text-[10px] font-mono text-[#D97706] dark:text-[#F5C75E]">
                                        {mIsOwner ? '· Líder' : mIsCaptain ? '· Capitão' : '· Membro'}
                                      </span>
                                    </span>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {isOwner && !mIsOwner && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void (mIsCaptain ? demoteClubCaptain(g, mUid) : promoteClubCaptain(g, mUid))
                                              .then(() => {
                                                onNotify(mIsCaptain ? 'Capitão despromovido.' : 'Promovido a Capitão!');
                                                return loadData();
                                              })
                                              .catch((e) => onNotify(e.message))
                                          }
                                          className="px-1.5 py-0.5 rounded bg-[#7C5CFF]/15 text-[#7C5CFF] dark:text-[#C4B5FD] text-[10px] font-semibold cursor-pointer"
                                        >
                                          {mIsCaptain ? 'Despromover' : 'Capitão'}
                                        </button>
                                      )}
                                      {canManageClub && !mIsOwner && mUid !== user?.uid && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void kickClubMember(g, mUid)
                                              .then(() => {
                                                onNotify(`${mName} removido do clube.`);
                                                return loadData();
                                              })
                                              .catch((e) => onNotify(e.message))
                                          }
                                          className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500 text-[10px] font-semibold cursor-pointer"
                                        >
                                          Expulsar
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>

                          {/* Direct Club Invites */}
                          {canManageClub && user && profile && inviteOptions.length > 0 && (
                            <div className="flex gap-1.5">
                              <select
                                value={clubInviteTargetUid[g.id] || ''}
                                onChange={(e) =>
                                  setClubInviteTargetUid((prev) => ({ ...prev, [g.id]: e.target.value }))
                                }
                                className="flex-1 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-2 py-1 text-[11px] text-slate-900 dark:text-white outline-none"
                              >
                                <option value="">Convidar jogador do ranking...</option>
                                {inviteOptions.slice(0, 15).map((opt) => (
                                  <option key={opt.uid} value={opt.uid}>
                                    {opt.username} ({opt.province || 'Angola'})
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => {
                                  const targetUid = clubInviteTargetUid[g.id];
                                  const target = inviteOptions.find((o) => o.uid === targetUid);
                                  if (!target) return;
                                  void inviteUserToClub({
                                    group: g,
                                    fromUid: user.uid,
                                    fromName: profile.username,
                                    toUid: target.uid,
                                    toUsername: target.username,
                                  })
                                    .then(() => {
                                      setClubInviteTargetUid((prev) => ({ ...prev, [g.id]: '' }));
                                      onNotify(`Convite do clube enviado a ${target.username}!`);
                                      return loadData();
                                    })
                                    .catch((e) => onNotify(e.message));
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#7C5CFF] text-white font-bold text-[10px] cursor-pointer"
                              >
                                Convidar
                              </button>
                            </div>
                          )}

                          {/* Club Rivalries & Inter-Club Wars */}
                          <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-white/10">
                            <p className="text-[11px] font-bold text-slate-800 dark:text-[#F5C75E] flex items-center gap-1.5">
                              <Swords className="w-3.5 h-3.5" />
                              Rivalidades ({(g.rivalClubIds || []).length}) & Guerras Inter-Clubes ({(g.clubWars || []).length})
                            </p>

                            {canManageClub && user && profile && otherClubs.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                <select
                                  value={clubRivalTargetId[g.id] || ''}
                                  onChange={(e) =>
                                    setClubRivalTargetId((prev) => ({ ...prev, [g.id]: e.target.value }))
                                  }
                                  className="flex-1 rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-2 py-1 text-[11px] text-slate-900 dark:text-white outline-none"
                                >
                                  <option value="">Escolher clube adversário...</option>
                                  {otherClubs.map((oc) => (
                                    <option key={oc.id} value={oc.id}>
                                      [{oc.tag}] {oc.name}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const rival = otherClubs.find((oc) => oc.id === clubRivalTargetId[g.id]);
                                    if (!rival) return;
                                    void declareClubRivalry({
                                      group: g,
                                      rivalGroup: rival,
                                      actorUid: user.uid,
                                      actorName: profile.username,
                                    })
                                      .then(() => {
                                        onNotify(`Rivalidade oficial declarada contra [${rival.tag}]!`);
                                        return loadData();
                                      })
                                      .catch((e) => onNotify(e.message));
                                  }}
                                  className="px-2 py-1 rounded-lg bg-amber-500/20 text-[#92400E] dark:text-[#F5C75E] font-bold text-[10px] cursor-pointer"
                                >
                                  Rivalidade
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const rival = otherClubs.find((oc) => oc.id === clubRivalTargetId[g.id]);
                                    if (!rival) return;
                                    void startInterClubWar({
                                      group: g,
                                      rivalGroup: rival,
                                      roomCode: g.activeRoomCode,
                                    })
                                      .then(() => {
                                        onNotify(`Guerra inter-clubes lançada contra [${rival.tag}]!`);
                                        return loadData();
                                      })
                                      .catch((e) => onNotify(e.message));
                                  }}
                                  className="px-2 py-1 rounded-lg bg-rose-500 text-white font-bold text-[10px] cursor-pointer"
                                >
                                  Lançar Guerra
                                </button>
                              </div>
                            )}

                            {(g.clubWars || []).length > 0 && (
                              <div className="space-y-1.5">
                                {(g.clubWars || []).slice(0, 4).map((w) => {
                                  const draft = warScores[w.id] || { club: w.clubScore, opp: w.opponentScore };
                                  return (
                                    <div
                                      key={w.id}
                                      className="rounded-lg bg-white dark:bg-[#09090F] border border-slate-200 dark:border-white/10 p-2 space-y-1 text-[11px]"
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <span className="font-bold text-slate-900 dark:text-white">
                                          [{g.tag}] vs [{w.opponentTag}] {w.opponentClubName}
                                        </span>
                                        <span className="font-mono text-[10px] text-[#D97706] dark:text-[#F5C75E]">
                                          {w.status === 'completed'
                                            ? `${w.clubScore} - ${w.opponentScore}`
                                            : 'Agendada'}
                                        </span>
                                      </div>
                                      {canManageClub && w.status !== 'completed' && (
                                        <div className="flex items-center gap-1.5 pt-0.5">
                                          <input
                                            type="number"
                                            min={0}
                                            value={draft.club}
                                            onChange={(e) =>
                                              setWarScores((prev) => ({
                                                ...prev,
                                                [w.id]: { club: Number(e.target.value), opp: draft.opp },
                                              }))
                                            }
                                            aria-label="Pontuação do clube"
                                            className="w-16 rounded bg-slate-50 dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-1.5 py-0.5 text-[10px] font-mono text-slate-900 dark:text-white"
                                          />
                                          <span className="text-[10px] text-slate-400">vs</span>
                                          <input
                                            type="number"
                                            min={0}
                                            value={draft.opp}
                                            onChange={(e) =>
                                              setWarScores((prev) => ({
                                                ...prev,
                                                [w.id]: { club: draft.club, opp: Number(e.target.value) },
                                              }))
                                            }
                                            aria-label="Pontuação do adversário"
                                            className="w-16 rounded bg-slate-50 dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-1.5 py-0.5 text-[10px] font-mono text-slate-900 dark:text-white"
                                          />
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void recordInterClubWarScore({
                                                group: g,
                                                warId: w.id,
                                                clubScore: draft.club,
                                                opponentScore: draft.opp,
                                              })
                                                .then(() => {
                                                  onNotify('Placar da guerra inter-clubes registado!');
                                                  return loadData();
                                                })
                                                .catch((e) => onNotify(e.message))
                                            }
                                            className="px-2 py-0.5 rounded bg-emerald-500 text-white font-bold text-[10px] cursor-pointer"
                                          >
                                            Registar Placar
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Competitive League Tiers Overview */}
            <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAA8BB]">
                Divisões Oficiais (XP)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {LEAGUE_DIVISIONS.map((tier) => {
                  const isMine = profile ? getPlayerLeagueDivision(profile.xp).id === tier.id : false;
                  return (
                    <div
                      key={tier.id}
                      className={`rounded-lg px-2 py-1.5 text-[11px] border ${
                        isMine
                          ? 'bg-[#F5C75E]/15 border-[#F5C75E]'
                          : 'bg-slate-50 dark:bg-[#09090F] border-slate-200 dark:border-white/10'
                      }`}
                    >
                      <p className="font-bold truncate" style={{ color: tier.accentHex }}>
                        {tier.label[language]}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-[#AAA8BB] tabular-nums">
                        {tier.minXp}+ XP
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Achievements including Secret ones */}
          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
              <Award className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
              Conquistas & Medalhas ({ACHIEVEMENTS.length})
            </h3>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {ACHIEVEMENTS.map((ach) => {
                const unlocked = profile?.achievements?.includes(ach.id);
                const unlockDate = profile?.achievementDates?.[ach.id];
                const hideSecret = Boolean(ach.isSecret && !unlocked);
                return (
                  <div
                    key={ach.id}
                    className={`flex items-start justify-between gap-3 rounded-xl px-3.5 py-2.5 ${
                      unlocked
                        ? 'bg-[#F5C75E]/15 border border-[#F5C75E]/40'
                        : 'bg-slate-50 dark:bg-[#1B1B2E]'
                    }`}
                  >
                    <div>
                      <p className="text-xs font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5">
                        {hideSecret ? (
                          <Lock className="w-3.5 h-3.5 text-slate-400" />
                        ) : (
                          <Medal
                            className={`w-3.5 h-3.5 ${
                              unlocked ? 'text-[#D97706] dark:text-[#F5C75E]' : 'text-slate-400 dark:text-[#AAA8BB]'
                            }`}
                          />
                        )}
                        {hideSecret ? 'Conquista Secreta' : ach.title[language]}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                        {hideSecret
                          ? 'Continua a competir para desbloquear este segredo.'
                          : ach.description[language]}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#D97706] dark:text-[#F5C75E] shrink-0 text-right">
                      +{ach.xpReward} XP
                      {unlocked && unlockDate && (
                        <span className="block text-[10px] text-emerald-600 dark:text-emerald-400">
                          {unlockDate}
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Match History & Round Replay */}
          {(matches.length > 0 || localReplays.length > 0) && (
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                  <History className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                  Partidas Recentes & Repetição
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">
                  Toca para rever rondas
                </span>
              </div>
              <div className="space-y-2">
                {(matches.length > 0 ? matches : localReplays).slice(0, 5).map((m) => {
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
                      className="w-full text-left flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] hover:border-[#F5C75E] border border-transparent px-3.5 py-2.5 text-xs cursor-pointer transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-[#F7F4EE] truncate">
                          {MODE_LABELS[m.mode]?.[language]?.name || m.mode} · Sala {m.roomCode}
                        </p>
                        <p className="text-slate-500 dark:text-[#AAA8BB] truncate">
                          Vencedor: {m.winnerName} · {m.roundCount} rondas
                        </p>
                      </div>
                      <span className="font-mono text-[#D97706] dark:text-[#F5C75E] shrink-0">
                        {m.standingsSummary[0]?.score ?? 0} pts · Ver
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <MatchReplayModal
        match={replayMatch}
        language={language}
        onClose={() => setReplayMatch(null)}
        onRematchMode={onRematchMode}
      />
    </div>
  );
};
