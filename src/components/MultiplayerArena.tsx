import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Download,
  Eye,
  Flag,
  Flame,
  Hand,
  Heart,
  LayoutGrid,
  Lock,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  Music2,
  Play,
  RotateCcw,
  Send,
  Settings2,
  Share2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Table2,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  UserPlus,
  Users,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { io, type Socket } from 'socket.io-client';
import {
  AVATAR_CATALOG,
  CATEGORY_PACKS,
  MODE_PRESETS,
  QUICK_CHAT_PRESETS,
  TITLE_CATALOG,
  getProvinceFlag,
  sanitizeChosenLetters,
  startsWithDrawnLetter,
  summarizeRoundPerformance,
} from '../shared/gameEngine.ts';
import type {
  AIMatchDebrief,
  AvatarId,
  ChatMessage,
  DifficultyMode,
  FrameId,
  GameMode,
  LanguageCode,
  LetterSelectionMode,
  MatchPresetId,
  PlayerTitleId,
  PublicRoomListing,
  RoomCheerEvent,
  RoomHypeEffectId,
  RoomState,
  RoomVisibility,
} from '../shared/gameTypes.ts';
import { MODE_LABELS } from '../shared/i18n.ts';
import {
  type FriendshipDoc,
  type MatchRoundPreview,
  type PublicProfileDoc,
  type UserPrivateDoc,
  fetchFriendships,
  recordCompletedMatch,
  saveLocalReplayRecord,
  sendNotification,
  submitReport,
  updateUserSettings,
} from '../lib/firestoreService.ts';
import { downloadShareResultCard } from '../lib/shareCard.ts';
import { RadialCountdownTimer } from './RadialTimer.tsx';
import { ConfettiOverlay, MvpSpotlightCard, StopShockwaveOverlay } from './CelebrationEffects.tsx';
import { useRoomMedia } from '../hooks/useRoomMedia.ts';
import { useVoiceDictation } from '../hooks/useVoiceDictation.ts';
import { LiveMediaStage } from './LiveMediaStage.tsx';
import { MediaManagerModal, type MediaManagerTab } from './MediaManagerModal.tsx';
import { SpectatorBroadcastStage } from './SpectatorBroadcastStage.tsx';
import {
  ScoreboardModal,
  ScoreboardTable,
  type ScoreboardPlayer,
  type ScoreboardRound,
} from './ScoreboardTable.tsx';
import {
  CanvasFireworksOverlay,
  ComboMomentumCallout,
  FloatingHypeLayer,
  HYPE_REACTIONS,
  HypeReactionBar,
  LetterRouletteDisplay,
  RivalPressureBanner,
  TensionVignette,
} from './ArenaEffectsOverlay.tsx';
import { MiniMusicPlayerBar, useMusicArenaState } from './MusicArenaModal.tsx';
import { MatchAwardsGrid } from './MatchAwardsGrid.tsx';
import { MATCH_PRESETS, type MatchPresetDefinition } from './MatchCreationPresets.tsx';
import { musicArena } from '../lib/musicArena.ts';
import { recordMatchConfrontation } from '../lib/rivalryStore.ts';
import {
  DEFAULT_FAVORITE_EMOTES,
  getExperiencePrefs,
  subscribeExperiencePrefs,
} from '../lib/userPrefs.ts';
import {
  applyAudioProfile,
  getAudioHapticSettings,
  playActionConfirmSound,
  playComboStreakSound,
  playCountdownCue,
  playDefeatSound,
  playDramaticStopSlamSound,
  playHeartbeatSound,
  playHypeReactionSound,
  playInviteChime,
  playLastMinuteSound,
  playLetterDrawSound,
  playNewRoundSound,
  playOpponentFinishedSound,
  playPlayerJoinedSound,
  playPlayerLeftSound,
  playPointsAwardedSound,
  playRoomEnterSound,
  playStartMatchSound,
  playStopSound,
  playStopUnlockedSound,
  playTickSound,
  playTieSound,
  playTimeAlertSound,
  playTournamentFanfareSound,
  playTypingTickSound,
  playVictorySound,
  playVoteSound,
  playWarningSound,
  playWordValidateSound,
  startAmbientMusic,
  triggerHaptic,
  updateAudioHapticSettings,
} from '../lib/soundFx.ts';

interface MultiplayerArenaProps {
  language: LanguageCode;
  user: User | null;
  profile?: PublicProfileDoc | null;
  privateData?: UserPrivateDoc | null;
  defaultPlayerName: string;
  initialRoomCode?: string;
  initialMode?: GameMode;
  initialChallenge?: {
    title: string;
    categories: string[];
    recommendedDuration?: number;
    key: number;
  } | null;
  onNotify: (msg: string) => void;
  onOpenMusicArena?: () => void;
  onOpenBotMatch?: () => void;
}

const ROUND_PROGRESS_WIDTHS = [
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
];

function getRoundProgressWidth(round: number, limit: number): string {
  if (!limit || limit <= 0) return 'w-1/2';
  const ratio = Math.max(0, Math.min(1, round / limit));
  return ROUND_PROGRESS_WIDTHS[Math.round(ratio * 20)] || 'w-full';
}

const ONLINE_MODES: GameMode[] = [
  'classic',
  'lightning',
  'survival',
  'duel',
  'team',
  'tournament',
  'custom',
  'national_championship',
  'world_cup',
  'quick_duel',
  'daily_challenge',
  'marathon',
  'knockout',
  'advanced_survival',
  'advanced_custom',
];

export const MultiplayerArena: React.FC<MultiplayerArenaProps> = ({
  language,
  user,
  profile,
  privateData,
  defaultPlayerName,
  initialRoomCode,
  initialMode = 'classic',
  initialChallenge = null,
  onNotify,
  onOpenMusicArena,
  onOpenBotMatch,
}) => {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [playerName, setPlayerName] = useState(defaultPlayerName || 'JogadorAO');
  const [joinCode, setJoinCode] = useState(initialRoomCode || '');
  const [joinPasscode, setJoinPasscode] = useState('');
  const [publicRooms, setPublicRooms] = useState<PublicRoomListing[]>([]);
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [friends, setFriends] = useState<FriendshipDoc[]>([]);

  // Create room form state
  const [activePreset, setActivePreset] = useState<MatchPresetId | null>(null);
  const [createMode, setCreateMode] = useState<GameMode>(
    initialMode === 'local' || initialMode === 'training' ? 'classic' : initialMode,
  );
  const [createVisibility, setCreateVisibility] = useState<RoomVisibility>('public');
  const [createTitle, setCreateTitle] = useState('');
  const [createDifficulty, setCreateDifficulty] = useState<DifficultyMode>('standard');
  const [createAllowSpectators, setCreateAllowSpectators] = useState(true);
  const [createMaxPlayers, setCreateMaxPlayers] = useState<number | null>(null);
  const [createRoundLimit, setCreateRoundLimit] = useState<number | null>(null);
  const [createLetterMode, setCreateLetterMode] = useState<LetterSelectionMode>('random');
  const [createChosenLettersInput, setCreateChosenLettersInput] = useState('');
  const [createAllowStop, setCreateAllowStop] = useState(true);
  const [createAllowDuplicates, setCreateAllowDuplicates] = useState(true);
  const [createInvalidPenalty, setCreateInvalidPenalty] = useState(0);
  const [createEmptyPenalty, setCreateEmptyPenalty] = useState(0);
  const [createSpeedBonus, setCreateSpeedBonus] = useState(false);
  const [createAccuracyBonus, setCreateAccuracyBonus] = useState(false);
  const [createInviteOnly, setCreateInviteOnly] = useState(false);
  const [createAllowRoomMusicSync, setCreateAllowRoomMusicSync] = useState(false);
  const [createPasscode, setCreatePasscode] = useState('');
  const [showAdvancedRules, setShowAdvancedRules] = useState(false);
  const [localMusicEnabledForMatch, setLocalMusicEnabledForMatch] = useState(true);
  const [localSfxEnabledForMatch, setLocalSfxEnabledForMatch] = useState(
    () => !getAudioHapticSettings().muted,
  );
  const [favoriteEmotes, setFavoriteEmotes] = useState<string[]>(() => {
    const saved = getExperiencePrefs().favoriteEmotes;
    return saved.length ? saved : DEFAULT_FAVORITE_EMOTES;
  });
  const [createUniquePts, setCreateUniquePts] = useState(12);
  const [createDupPts, setCreateDupPts] = useState(6);
  const [createMinLen, setCreateMinLen] = useState(2);
  const [createStreakMult, setCreateStreakMult] = useState(true);
  const [createCustomDuration, setCreateCustomDuration] = useState<number | null>(null);
  const [createCategories, setCreateCategories] = useState(
    CATEGORY_PACKS[0].items[language].join(', '),
  );
  const [aiBusy, setAiBusy] = useState(false);
  const musicState = useMusicArenaState();

  // Gameplay state
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [reviewLeft, setReviewLeft] = useState(0);
  const [chatInput, setChatInput] = useState('');
  const [reportTarget, setReportTarget] = useState<{ uid: string | null; name: string } | null>(null);
  const [reportReason, setReportReason] = useState('Comportamento impróprio');
  const [reportDetails, setReportDetails] = useState('');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [liveCheers, setLiveCheers] = useState<RoomCheerEvent[]>([]);
  const [matchDebrief, setMatchDebrief] = useState<AIMatchDebrief | null>(null);
  const [debriefLoading, setDebriefLoading] = useState(false);
  const [stopShockwave, setStopShockwave] = useState<{ key: number; name: string } | null>(null);
  const [confettiKey, setConfettiKey] = useState<string | null>(null);
  const [countdownDisplay, setCountdownDisplay] = useState<number>(3);
  const [sheetMode, setSheetMode] = useState<'grid' | 'table'>('grid');
  const [focusMode, setFocusMode] = useState(false);
  const [showScoreboardModal, setShowScoreboardModal] = useState(false);
  const [showMediaManager, setShowMediaManager] = useState(false);
  const [mediaManagerTab, setMediaManagerTab] = useState<MediaManagerTab>('devices');
  const [arenaShaking, setArenaShaking] = useState(false);
  const [hypeEvents, setHypeEvents] = useState<RoomCheerEvent[]>([]);
  const [hypeCooldown, setHypeCooldown] = useState(false);
  const recordedMatchIdRef = useRef<string | null>(null);
  const lastTickSecondRef = useRef<number>(-1);
  const lastHeartbeatSecRef = useRef<number>(-1);
  const lastMinuteCueRoundRef = useRef<number>(-1);
  const timeAlertCueRoundRef = useRef<number>(-1);
  const lastMusicSyncKeyRef = useRef<string>('');
  const joinPasscodeInputRef = useRef<HTMLInputElement | null>(null);
  const stopUnlockedPrevRef = useRef<boolean>(false);
  const validCountPrevRef = useRef<number>(0);
  const isActivePlayerRef = useRef<boolean>(false);
  const prevLivesRef = useRef<number | null>(null);
  const prevEliminatedRef = useRef<boolean>(false);
  const userRef = useRef<User | null>(user);
  const myPlayerIdRef = useRef<string | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const fxTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  // Host lobby rules editor state
  const [showLobbyConfig, setShowLobbyConfig] = useState(false);
  const [editDuration, setEditDuration] = useState(90);
  const [editRounds, setEditRounds] = useState(10);
  const [editDifficulty, setEditDifficulty] = useState<DifficultyMode>('standard');
  const [editExtended, setEditExtended] = useState(false);
  const [editAiAssist, setEditAiAssist] = useState(true);
  const [editAllowSpectators, setEditAllowSpectators] = useState(true);
  const [editAllowStop, setEditAllowStop] = useState(true);
  const [editAllowDuplicates, setEditAllowDuplicates] = useState(true);
  const [editAllowRoomMusicSync, setEditAllowRoomMusicSync] = useState(false);
  const [editCategories, setEditCategories] = useState('');

  useEffect(() => {
    return subscribeExperiencePrefs((prefs) => {
      setFavoriteEmotes(prefs.favoriteEmotes.length ? prefs.favoriteEmotes : DEFAULT_FAVORITE_EMOTES);
    });
  }, []);

  useEffect(() => {
    userRef.current = user;
    if (user) {
      void fetchFriendships(user.uid).then(setFriends).catch(() => {});
    } else {
      setFriends([]);
    }
  }, [user]);

  useEffect(() => {
    if (defaultPlayerName && !roomState) {
      setPlayerName(defaultPlayerName);
    }
  }, [defaultPlayerName, roomState]);

  useEffect(() => {
    if (initialChallenge) {
      setCreateMode('advanced_custom');
      setCreateTitle(initialChallenge.title.slice(0, 48));
      setCreateCategories(initialChallenge.categories.slice(0, 12).join(', '));
      setCreateCustomDuration(initialChallenge.recommendedDuration || null);
      return;
    }
    if (initialMode && initialMode !== 'local' && initialMode !== 'training') {
      setCreateMode(initialMode);
      setCreateCustomDuration(null);
      const packIdx = MODE_PRESETS[initialMode]?.categoryPackIndex ?? 0;
      const pack = CATEGORY_PACKS[packIdx] || CATEGORY_PACKS[0];
      setCreateCategories(pack.items[language].join(', '));
    }
  }, [initialMode, initialChallenge?.key, language]);

  useEffect(() => {
    if (initialRoomCode) {
      setJoinCode(initialRoomCode);
    }
  }, [initialRoomCode]);

  useEffect(() => {
    if (roomState?.phase === 'lobby') {
      setEditDuration(roomState.config.durationSeconds);
      setEditRounds(roomState.config.roundLimit);
      setEditDifficulty(roomState.config.difficulty);
      setEditExtended(roomState.config.extendedAlphabet);
      setEditAiAssist(roomState.config.aiAssistEnabled);
      setEditAllowSpectators(roomState.config.allowSpectators !== false);
      setEditAllowStop(roomState.config.allowStop !== false);
      setEditAllowDuplicates(roomState.config.allowDuplicates !== false);
      setEditAllowRoomMusicSync(Boolean(roomState.config.allowRoomMusicSync));
      setEditCategories(roomState.config.categories.join(', '));
      if (roomState.config.mode === 'custom' || roomState.config.mode === 'advanced_custom') {
        setShowLobbyConfig(true);
      }
    }
  }, [roomState?.code, roomState?.phase]);

  const loadPublicRooms = async () => {
    try {
      const resp = await fetch('/api/rooms');
      if (resp.ok) {
        const data = (await resp.json()) as { rooms?: PublicRoomListing[] };
        setPublicRooms(data.rooms || []);
      }
    } catch {
      // Ignore transient network errors
    }
  };

  const inActiveRoom = Boolean(roomState?.code);

  useEffect(() => {
    if (inActiveRoom) return undefined;
    void loadPublicRooms();
    const conn = (
      navigator as Navigator & {
        connection?: { saveData?: boolean; effectiveType?: string };
      }
    ).connection;
    const pollIntervalMs =
      conn?.saveData || conn?.effectiveType === '2g' || conn?.effectiveType === 'slow-2g'
        ? 20_000
        : conn?.effectiveType === '3g'
          ? 14_000
          : 8_000;
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void loadPublicRooms();
      }
    }, pollIntervalMs);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadPublicRooms();
      }
    };
    const onOnline = () => {
      void loadPublicRooms();
      if (socketRef.current && !socketRef.current.connected) {
        socketRef.current.connect();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [inActiveRoom]);

  useEffect(() => {
    const socket = io({
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 12,
      reconnectionDelay: 800,
      reconnectionDelayMax: 8000,
      randomizationFactor: 0.4,
      timeout: 10000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      if (userRef.current) {
        void userRef.current
          .getIdToken()
          .then((idToken) => {
            socket.emit('presence:register', {
              idToken,
              username: profile?.username || defaultPlayerName,
            });
          })
          .catch(() => {});
      }
      const savedCode = sessionStorage.getItem('ulevo_room_code');
      const savedToken = sessionStorage.getItem('ulevo_player_token');
      if (savedCode && savedToken) {
        void (async () => {
          const idToken = userRef.current
            ? await userRef.current.getIdToken().catch(() => undefined)
            : undefined;
          socket.emit(
            'room:join',
            { code: savedCode, token: savedToken, playerName, idToken },
            (res: {
              ok: boolean;
              code?: string;
              playerId?: string;
              token?: string;
              state?: RoomState;
              draftAnswers?: Record<string, string>;
            }) => {
              if (res?.ok && res.state) {
                setRoomState(res.state);
                setMyPlayerId(res.playerId || null);
                if (res.draftAnswers) setAnswers(res.draftAnswers);
              } else {
                sessionStorage.removeItem('ulevo_room_code');
              }
            },
          );
        })();
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('room:state', (next: RoomState) => {
      setRoomState((prev) => {
        if (prev && prev.code === next.code) {
          if (next.players.length > prev.players.length) {
            playPlayerJoinedSound();
          } else if (next.players.length < prev.players.length) {
            playPlayerLeftSound();
          }
        }
        if (prev?.phase !== 'countdown' && next.phase === 'countdown') {
          const isTourney =
            next.config.mode === 'tournament' ||
            next.config.mode === 'national_championship' ||
            next.config.mode === 'world_cup';
          if (next.round > 1) {
            playNewRoundSound();
          }
          if (isTourney && (next.round === 1 || next.tournamentStage === 'final')) {
            playTournamentFanfareSound();
          } else {
            playLetterDrawSound();
          }
          triggerHaptic('letter_draw');
        } else if (prev?.phase !== 'playing' && next.phase === 'playing') {
          setAnswers({});
          lastTickSecondRef.current = -1;
          lastMinuteCueRoundRef.current = -1;
          timeAlertCueRoundRef.current = -1;
          playStartMatchSound();
          triggerHaptic(prev?.phase !== 'countdown' ? 'letter_draw' : 'tap');
        } else if (prev?.phase !== 'round_results' && next.phase === 'round_results') {
          const myId = myPlayerIdRef.current;
          const latest = next.roundHistory[next.roundHistory.length - 1];
          const mySummary = latest?.playerSummaries.find((s) => s.playerId === myId);
          playPointsAwardedSound(mySummary?.gained || 0);
        }
        if (prev?.phase !== 'match_over' && next.phase === 'match_over') {
          const myId = myPlayerIdRef.current;
          const myParticipant = next.players.find((p) => p.id === myId);
          const didWin = Boolean(myId && next.winnerIds.includes(myId));
          const isTie = next.winnerIds.length > 1 && didWin;
          const isMvp = Boolean(myId && next.mvp?.playerId === myId);
          if (myParticipant?.isSpectator || didWin || isMvp) {
            if (isTie) playTieSound();
            else playVictorySound();
            triggerHaptic('victory');
            setConfettiKey(next.matchId || `${next.code}-${next.round}-${Date.now()}`);
          } else {
            playDefeatSound();
          }
        }
        return next;
      });
    });

    socket.on('room:closed', (info: { reason?: string }) => {
      sessionStorage.removeItem('ulevo_room_code');
      setRoomState(null);
      setMyPlayerId(null);
      playWarningSound();
      triggerHaptic('elimination_warning');
      onNotify(info?.reason || 'A sala foi encerrada.');
      void loadPublicRooms();
    });

    socket.on('invite:received', (inv: { fromName: string; roomCode: string }) => {
      playInviteChime();
      triggerHaptic('invite');
      setJoinCode(inv.roomCode);
      onNotify(`Convite ao vivo de ${inv.fromName} para a sala ${inv.roomCode}!`);
    });

    socket.on('game:stopped', (info: { stoppedByName: string }) => {
      playStopSound();
      playDramaticStopSlamSound();
      triggerHaptic('stop_critical');
      setStopShockwave({ key: Date.now(), name: info.stoppedByName });
      setArenaShaking(true);
      const shakeTimer = setTimeout(() => setArenaShaking(false), 360);
      fxTimersRef.current.push(shakeTimer);
      onNotify(`${info.stoppedByName} gritou STOP!`);
    });

    socket.on('game:playerFinished', (info: { playerId: string; playerName: string; reason?: string }) => {
      if (info.playerId && info.playerId !== myPlayerIdRef.current) {
        playOpponentFinishedSound();
        if (info.reason === 'submitted') {
          onNotify(`${info.playerName} terminou e submeteu a folha.`);
        }
      }
    });

    socket.on('chat:message', (msg: ChatMessage) => {
      setRoomState((prev) =>
        prev
          ? {
              ...prev,
              chat: [...prev.chat.filter((c) => c.id !== msg.id), msg].slice(-60),
            }
          : prev,
      );
    });

    socket.on('room:progress', (info: { playerId: string; answeredCount: number }) => {
      setRoomState((prev) =>
        prev
          ? {
              ...prev,
              players: prev.players.map((p) =>
                p.id === info.playerId ? { ...p, answeredCount: info.answeredCount } : p,
              ),
            }
          : prev,
      );
    });

    socket.on('room:cheer', (evt: RoomCheerEvent) => {
      if (!evt?.id) return;
      setLiveCheers((prev) =>
        prev.some((item) => item.id === evt.id) ? prev : [evt, ...prev].slice(0, 4),
      );
      setHypeEvents((prev) =>
        prev.some((item) => item.id === evt.id) ? prev : [...prev, evt].slice(-16),
      );
      playHypeReactionSound(evt.effect);
      const pruneTimer = setTimeout(() => {
        setHypeEvents((prev) => prev.filter((item) => item.id !== evt.id));
        fxTimersRef.current = fxTimersRef.current.filter((t) => t !== pruneTimer);
      }, 2950);
      fxTimersRef.current.push(pruneTimer);
    });

    return () => {
      for (const t of fxTimersRef.current) clearTimeout(t);
      fxTimersRef.current = [];
      musicArena.leaveMatch();
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    if (!showInviteModal && !reportTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowInviteModal(false);
        setReportTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showInviteModal, reportTarget]);

  useEffect(() => {
    myPlayerIdRef.current = myPlayerId;
  }, [myPlayerId]);

  // Ambient music context synced with room phase + ULEVO Music Arena arbitration
  useEffect(() => {
    if (!roomState || roomState.phase === 'lobby' || roomState.phase === 'match_over') {
      startAmbientMusic('menu');
      if (!roomState) {
        musicArena.leaveMatch();
      }
      return;
    }
    const isTourney =
      roomState.config.mode === 'tournament' ||
      roomState.config.mode === 'national_championship' ||
      roomState.config.mode === 'world_cup';
    startAmbientMusic(isTourney ? 'tournament' : 'match');
    if (roomState.phase === 'countdown' || roomState.phase === 'playing') {
      void musicArena.enterMatch(localMusicEnabledForMatch);
    }
  }, [roomState?.code, roomState?.phase, roomState?.config.mode, localMusicEnabledForMatch]);

  // Animated 3-2-1 countdown during countdown phase
  useEffect(() => {
    if (roomState?.phase !== 'countdown') return;
    setCountdownDisplay(3);
    playCountdownCue(false);
    const t1 = setTimeout(() => {
      setCountdownDisplay(2);
      playCountdownCue(false);
    }, 900);
    const t2 = setTimeout(() => {
      setCountdownDisplay(1);
      playCountdownCue(true);
    }, 1800);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [roomState?.phase, roomState?.round]);

  useEffect(() => {
    if (!roomState?.code) {
      setHypeEvents([]);
      setLiveCheers([]);
      setHypeCooldown(false);
    }
  }, [roomState?.code]);

  useEffect(() => {
    if (roomState?.phase === 'lobby') {
      setMatchDebrief(null);
      setLiveCheers([]);
      setConfettiKey(null);
    }
  }, [roomState?.phase]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (roomState?.phase === 'playing' && roomState.roundEndsAt) {
        const nextSec = Math.max(0, Math.ceil((roomState.roundEndsAt - Date.now()) / 1000));
        setSecondsLeft(nextSec);
        const totalDur = roomState.config.durationSeconds || 90;
        if (
          totalDur > 60 &&
          nextSec === 60 &&
          lastMinuteCueRoundRef.current !== roomState.round
        ) {
          lastMinuteCueRoundRef.current = roomState.round;
          playLastMinuteSound();
        }
        if (
          totalDur > 20 &&
          nextSec === 15 &&
          timeAlertCueRoundRef.current !== roomState.round
        ) {
          timeAlertCueRoundRef.current = roomState.round;
          playTimeAlertSound();
        }
        if (nextSec > 0 && nextSec <= 5 && nextSec !== lastTickSecondRef.current) {
          lastTickSecondRef.current = nextSec;
          playTickSound();
          if (nextSec <= 4) triggerHaptic('countdown_tick');
        }
        if (
          isActivePlayerRef.current &&
          nextSec > 0 &&
          nextSec <= 10 &&
          nextSec !== lastHeartbeatSecRef.current
        ) {
          lastHeartbeatSecRef.current = nextSec;
          if (nextSec <= 5) {
            playHeartbeatSound('critical');
            triggerHaptic('heartbeat');
          } else {
            playHeartbeatSound('warm');
          }
        }
      } else {
        setSecondsLeft(0);
        lastTickSecondRef.current = -1;
        lastHeartbeatSecRef.current = -1;
      }
      if (roomState?.phase === 'review' && roomState.reviewEndsAt) {
        setReviewLeft(Math.max(0, Math.ceil((roomState.reviewEndsAt - Date.now()) / 1000)));
      } else {
        setReviewLeft(0);
      }
    }, 250);
    return () => clearInterval(timer);
  }, [roomState?.phase, roomState?.roundEndsAt, roomState?.reviewEndsAt]);

  const myPlayer = useMemo(
    () => roomState?.players.find((p) => p.id === myPlayerId) || null,
    [roomState, myPlayerId],
  );

  // Opt-in private-room metadata-only music sync (host only — never transmits audio bytes)
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !connected || !roomState || !myPlayer?.isHost) return;
    const canSync =
      roomState.config.visibility === 'private' &&
      Boolean(roomState.config.allowRoomMusicSync) &&
      musicState.shareMode === 'private_room_sync';
    if (!canSync) {
      if (roomState.musicSync) {
        lastMusicSyncKeyRef.current = '';
        socket.emit('music:syncState', { clear: true });
      }
      return;
    }
    const selected = musicState.tracks.find((t) => t.id === musicState.selectedTrackId) || null;
    if (!selected) {
      if (roomState.musicSync) {
        lastMusicSyncKeyRef.current = '';
        socket.emit('music:syncState', { clear: true });
      }
      return;
    }
    const syncKey = `${roomState.code}|${selected.id}|${musicState.isPlaying ? '1' : '0'}`;
    if (syncKey === lastMusicSyncKeyRef.current) return;
    lastMusicSyncKeyRef.current = syncKey;
    socket.emit('music:syncState', {
      trackTitle: selected.title,
      playing: musicState.isPlaying,
      currentTime: musicState.currentTime,
      duration: musicState.duration || selected.duration,
    });
  }, [
    connected,
    myPlayer?.isHost,
    roomState?.code,
    roomState?.config.visibility,
    roomState?.config.allowRoomMusicSync,
    roomState?.musicSync,
    musicState.shareMode,
    musicState.selectedTrackId,
    musicState.isPlaying,
    musicState.tracks,
  ]);

  const openMediaManager = (tab: MediaManagerTab = 'devices') => {
    setMediaManagerTab(tab);
    setShowMediaManager(true);
  };

  useEffect(() => {
    if (!roomState) {
      setShowMediaManager(false);
    }
  }, [roomState]);

  const media = useRoomMedia({
    socket: socketRef.current,
    roomCode: roomState?.code ?? null,
    myPlayerId,
    enabled: Boolean(roomState && myPlayerId),
    isHost: Boolean(myPlayer?.isHost),
    isSpectator: Boolean(myPlayer?.isSpectator),
    onNotify,
  });

  const voice = useVoiceDictation(language, onNotify);

  useEffect(() => {
    isActivePlayerRef.current = Boolean(myPlayer && !myPlayer.isSpectator && !myPlayer.isEliminated);
  }, [myPlayer]);

  useEffect(() => {
    if (roomState?.phase !== 'playing') {
      voice.stopListening();
      setFocusMode(false);
    }
  }, [roomState?.phase, voice.stopListening]);

  const mpPlayingStats = useMemo(() => {
    if (!roomState) return { totalCats: 0, validCount: 0, minReq: 1, pct: 0, stopUnlocked: false };
    const totalCats = roomState.config.categories.length;
    const validCount = roomState.config.categories.filter((cat) =>
      startsWithDrawnLetter(answers[cat] || '', roomState.currentLetter),
    ).length;
    const minReq = Math.max(1, Math.ceil(totalCats * 0.4));
    const pct = totalCats ? Math.round((validCount / totalCats) * 100) : 0;
    return { totalCats, validCount, minReq, pct, stopUnlocked: validCount >= minReq };
  }, [answers, roomState]);

  useEffect(() => {
    if (roomState?.phase !== 'playing' || !isActivePlayerRef.current) {
      stopUnlockedPrevRef.current = false;
      validCountPrevRef.current = 0;
      return;
    }
    if (mpPlayingStats.stopUnlocked && !stopUnlockedPrevRef.current) {
      stopUnlockedPrevRef.current = true;
      playStopUnlockedSound();
      triggerHaptic('tap');
    } else if (!mpPlayingStats.stopUnlocked) {
      stopUnlockedPrevRef.current = false;
    }
    const prev = validCountPrevRef.current;
    const curr = mpPlayingStats.validCount;
    if (curr > prev) {
      const hitMilestone =
        curr === 3 || curr === 5 || curr === 7 || (mpPlayingStats.totalCats > 0 && curr === mpPlayingStats.totalCats);
      if (hitMilestone) {
        playComboStreakSound(curr);
        triggerHaptic('combo');
      }
    }
    validCountPrevRef.current = curr;
  }, [
    mpPlayingStats.stopUnlocked,
    mpPlayingStats.totalCats,
    mpPlayingStats.validCount,
    roomState?.phase,
    roomState?.round,
  ]);

  const rivalPressure = useMemo(() => {
    if (!roomState || roomState.phase !== 'playing' || !myPlayer || myPlayer.isSpectator || myPlayer.isEliminated) {
      return null;
    }
    const total = roomState.config.categories.length;
    if (total === 0) return null;
    const threshold = Math.max(2, Math.ceil(total * 0.75));
    let top: { rivalName: string; filled: number; total: number } | null = null;
    for (const p of roomState.players) {
      if (p.id === myPlayer.id || p.isSpectator || p.isEliminated || !p.isConnected) continue;
      const filled = p.answeredCount ?? 0;
      if (filled >= threshold && (!top || filled > top.filled)) {
        top = { rivalName: p.name, filled, total };
      }
    }
    return top;
  }, [myPlayer, roomState]);

  const scoreboardPlayers = useMemo<ScoreboardPlayer[]>(() => {
    if (!roomState) return [];
    return roomState.players
      .filter((p) => !p.isSpectator)
      .map((p) => ({
        id: p.id,
        name: p.name,
        isMe: p.id === myPlayerId,
        team: p.team,
        totalScore: p.score,
      }));
  }, [myPlayerId, roomState]);

  const scoreboardRounds = useMemo<ScoreboardRound[]>(() => {
    if (!roomState) return [];
    return roomState.roundHistory.map((r) => {
      const playersMap: ScoreboardRound['players'] = {};
      for (const s of r.playerSummaries) {
        playersMap[s.playerId] = {
          playerId: s.playerId,
          gained: s.gained,
          bonus: (s.stopBonus || 0) + (s.synergyBonus || 0) + (s.streakBonus || 0),
          totalAfter: s.totalScore,
          entries: s.entries.map((e) => ({
            category: e.category,
            answer: e.answer,
            isValid: e.isValid,
            isDuplicate: e.isDuplicate,
            points: e.points,
          })),
        };
      }
      return {
        round: r.round,
        letter: r.letter,
        stoppedByPlayerId: r.stoppedByPlayerId,
        stoppedByName: r.stoppedByName,
        players: playersMap,
      };
    });
  }, [roomState]);

  // Tactile + warning cue when player loses a life or is eliminated in Survival / Knockout
  useEffect(() => {
    if (!myPlayer || myPlayer.isSpectator || roomState?.phase === 'lobby') {
      prevLivesRef.current = null;
      prevEliminatedRef.current = false;
      return;
    }
    if (
      (prevLivesRef.current !== null && myPlayer.lives < prevLivesRef.current) ||
      (!prevEliminatedRef.current && myPlayer.isEliminated)
    ) {
      playWarningSound();
      triggerHaptic('elimination_warning');
    }
    prevLivesRef.current = myPlayer.lives;
    prevEliminatedRef.current = myPlayer.isEliminated;
  }, [myPlayer?.lives, myPlayer?.isEliminated, myPlayer?.isSpectator, roomState?.phase]);

  // Persist completed multiplayer match (exclude spectators)
  useEffect(() => {
    if (!roomState || roomState.phase !== 'match_over' || myPlayer?.isSpectator) return;
    if (!roomState.matchId) return;
    const matchKey = `${roomState.matchId}-${roomState.matchNumber || 1}`;
    if (recordedMatchIdRef.current === matchKey) return;
    recordedMatchIdRef.current = matchKey;

    const competitors = roomState.players.filter((p) => !p.isSpectator);
    const sorted = [...competitors].sort((a, b) => b.score - a.score);
    const didWin = Boolean(myPlayer && roomState.winnerIds.includes(myPlayer.id));

    if (myPlayer) {
      for (const opp of competitors) {
        if (opp.id === myPlayer.id) continue;
        recordMatchConfrontation({
          opponentName: opp.name,
          opponentUid: opp.uid,
          myScore: myPlayer.score,
          opponentScore: opp.score,
          mode: roomState.config.mode,
        });
      }
    }

    const roundsPreview: MatchRoundPreview[] = (roomState.roundHistory || []).slice(-15).map((r) => {
      const topSummary = [...r.playerSummaries].sort((a, b) => b.gained - a.gained)[0];
      const sampleEntries = r.playerSummaries
        .flatMap((s) =>
          s.entries
            .filter((e) => e.isValid && e.answer)
            .slice(0, 2)
            .map((e) => ({
              playerName: s.playerName,
              category: e.category,
              answer: e.answer,
              points: e.points,
            })),
        )
        .slice(0, 6);
      return {
        round: r.round,
        letter: r.letter,
        winnerName: topSummary?.playerName,
        topScore: topSummary?.gained,
        stoppedByName: r.stoppedByName || undefined,
        sampleEntries,
      };
    });

    saveLocalReplayRecord({
      id: roomState.matchId,
      mode: roomState.config.mode,
      roomCode: roomState.code,
      winnerName: sorted[0]?.name || 'Vencedor',
      standingsSummary: sorted.map((p) => ({ name: p.name, score: p.score })),
      categories: roomState.config.categories,
      roundCount: roomState.round,
      roundsPreview,
      playedAt: new Date().toISOString(),
    });

    if (!user) return;
    void recordCompletedMatch({
      user,
      matchId: roomState.matchId,
      roomCode: roomState.code,
      mode: roomState.config.mode,
      categories: roomState.config.categories,
      roundCount: roomState.round,
      standings: sorted.map((p) => ({ uid: p.uid, name: p.name, score: p.score })),
      userScore: myPlayer?.score ?? 0,
      didWin,
      isOnlineMultiplayer: true,
      roundsPreview,
    }).catch(() => {});
  }, [roomState, user, myPlayer]);

  const handleSelectCreateMode = (m: GameMode) => {
    setActivePreset(null);
    setCreateMode(m);
    setCreateCustomDuration(null);
    setCreateMaxPlayers(null);
    setCreateRoundLimit(null);
    const packIdx = MODE_PRESETS[m]?.categoryPackIndex ?? 0;
    const pack = CATEGORY_PACKS[packIdx] || CATEGORY_PACKS[0];
    setCreateCategories(pack.items[language].join(', '));
  };

  const applyPreset = (preset: MatchPresetDefinition) => {
    triggerHaptic('tap');
    if (preset.action === 'bot') {
      if (onOpenBotMatch) {
        onOpenBotMatch();
      } else {
        onNotify('Abre o modo "Vs Bot IA" no ecrã inicial para desafiar o Kamba Bot.');
      }
      return;
    }
    setActivePreset(preset.id);
    if (preset.mode !== 'training' && preset.mode !== 'local') {
      setCreateMode(preset.mode);
      const packIdx = MODE_PRESETS[preset.mode]?.categoryPackIndex ?? 0;
      const pack = CATEGORY_PACKS[packIdx] || CATEGORY_PACKS[0];
      setCreateCategories(pack.items[language].join(', '));
    }
    setCreateVisibility(preset.visibility ?? 'public');
    setCreateMaxPlayers(preset.maxPlayers ?? null);
    setCreateRoundLimit(preset.roundLimit ?? null);
    setCreateCustomDuration(preset.durationSeconds ?? null);
    if (preset.difficulty) setCreateDifficulty(preset.difficulty);
    setCreateAllowStop(preset.allowStop ?? true);
    setCreateAllowDuplicates(preset.allowDuplicates ?? true);
    if (preset.allowSpectators !== undefined) setCreateAllowSpectators(preset.allowSpectators);
    setCreateInviteOnly(Boolean(preset.inviteOnly));
    setCreateAllowRoomMusicSync(Boolean(preset.allowRoomMusicSync) && (preset.visibility ?? 'public') === 'private');
    setCreateSpeedBonus(Boolean(preset.speedBonusEnabled));
    setCreateAccuracyBonus(Boolean(preset.accuracyBonusEnabled));
    if (preset.streakMultiplier !== undefined) setCreateStreakMult(preset.streakMultiplier);
    setCreateInvalidPenalty(preset.invalidPenalty ?? 0);
    setCreateEmptyPenalty(preset.emptyPenalty ?? 0);
    if (preset.openRulesPanel) setShowAdvancedRules(true);
    if (preset.action === 'music') {
      setLocalMusicEnabledForMatch(true);
      onOpenMusicArena?.();
    } else if (preset.action === 'silent') {
      applyAudioProfile('silent');
      setLocalMusicEnabledForMatch(false);
      setLocalSfxEnabledForMatch(false);
      onNotify('Perfil silencioso activado para esta partida.');
    }
  };

  const handleCreateRoom = async () => {
    const socket = socketRef.current;
    if (!socket || !connected) {
      onNotify('A ligar ao servidor multiplayer...');
      return;
    }
    const preset = MODE_PRESETS[createMode];
    const cats = createCategories
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 16);
    const chosenLetters =
      createLetterMode === 'chosen' ? sanitizeChosenLetters(createChosenLettersInput) : [];
    const trimmedPasscode = createVisibility === 'private' ? createPasscode.trim() : '';
    if (trimmedPasscode.length > 0 && trimmedPasscode.length < 3) {
      onNotify('A palavra-passe da sala deve ter pelo menos 3 caracteres (ou ficar vazia).');
      return;
    }

    const token = sessionStorage.getItem('ulevo_player_token') || crypto.randomUUID();
    sessionStorage.setItem('ulevo_player_token', token);
    const idToken = user ? await user.getIdToken().catch(() => undefined) : undefined;

    socket.emit(
      'room:create',
      {
        playerName: playerName.trim(),
        idToken,
        avatarUrl: profile?.photoUrl || user?.photoURL || undefined,
        avatarId: profile?.avatarId as AvatarId | undefined,
        frameId: profile?.frameId as FrameId | undefined,
        titleId: profile?.titleId as PlayerTitleId | undefined,
        country: profile?.country || 'AO',
        province: profile?.province,
        token,
        title: createTitle.trim() || undefined,
        mode: createMode,
        visibility: createVisibility,
        language,
        difficulty: createDifficulty,
        roundLimit: createRoundLimit ?? preset.roundLimit,
        durationSeconds: createCustomDuration || preset.durationSeconds,
        categories: cats.length ? cats : CATEGORY_PACKS[0].items[language],
        maxPlayers: createMaxPlayers ?? preset.maxPlayers,
        extendedAlphabet: preset.extendedAlphabet,
        allowSpectators: createAllowSpectators,
        letterMode: chosenLetters.length > 0 ? 'chosen' : 'random',
        chosenLetters: chosenLetters.length > 0 ? chosenLetters : undefined,
        allowStop: createAllowStop,
        allowDuplicates: createAllowDuplicates,
        invalidPenalty: createInvalidPenalty,
        emptyPenalty: createEmptyPenalty,
        speedBonusEnabled: createSpeedBonus,
        accuracyBonusEnabled: createAccuracyBonus,
        streakMultiplier: createStreakMult,
        inviteOnly: createInviteOnly,
        allowRoomMusicSync: createVisibility === 'private' && createAllowRoomMusicSync,
        passcode: trimmedPasscode || undefined,
        presetId: activePreset || undefined,
        ...(createMode === 'advanced_custom' || createMode === 'custom'
          ? {
              uniquePoints: createUniquePts,
              duplicatePoints: createDupPts,
              minWordLength: createMinLen,
            }
          : {}),
      },
      (res: { ok: boolean; error?: string; code?: string; playerId?: string; token?: string; state?: RoomState }) => {
        if (!res.ok || !res.state) {
          playWarningSound();
          triggerHaptic('elimination_warning');
          onNotify(res.error || 'Erro ao criar sala.');
          return;
        }
        playRoomEnterSound();
        triggerHaptic('tap');
        sessionStorage.setItem('ulevo_room_code', res.code || '');
        if (res.token) sessionStorage.setItem('ulevo_player_token', res.token);
        setRoomState(res.state);
        setMyPlayerId(res.playerId || null);
        onNotify(`Sala ${res.code} criada!`);
      },
    );
  };

  const handleJoinRoom = async (targetCode?: string, spectate = false) => {
    const code = (targetCode ?? joinCode).trim().toUpperCase();
    if (!code) {
      playWarningSound();
      triggerHaptic('elimination_warning');
      onNotify('Insere o código da sala.');
      return;
    }
    const socket = socketRef.current;
    if (!socket || !connected) {
      onNotify('A aguardar ligação ao servidor...');
      return;
    }

    const token = sessionStorage.getItem('ulevo_player_token') || crypto.randomUUID();
    sessionStorage.setItem('ulevo_player_token', token);
    const idToken = user ? await user.getIdToken().catch(() => undefined) : undefined;

    socket.emit(
      'room:join',
      {
        code,
        playerName: playerName.trim(),
        idToken,
        avatarUrl: profile?.photoUrl || user?.photoURL || undefined,
        avatarId: profile?.avatarId,
        frameId: profile?.frameId,
        titleId: profile?.titleId,
        country: profile?.country || 'AO',
        province: profile?.province,
        spectate,
        token,
        passcode: joinPasscode.trim() || undefined,
      },
      (res: {
        ok: boolean;
        error?: string;
        code?: string;
        playerId?: string;
        token?: string;
        state?: RoomState;
        draftAnswers?: Record<string, string>;
      }) => {
        if (!res.ok || !res.state) {
          playWarningSound();
          triggerHaptic('elimination_warning');
          const msg = res.error || 'Não foi possível entrar na sala.';
          onNotify(msg);
          if (/palavra-passe|senha/i.test(msg)) {
            joinPasscodeInputRef.current?.focus();
          }
          return;
        }
        playRoomEnterSound();
        triggerHaptic('tap');
        sessionStorage.setItem('ulevo_room_code', res.code || '');
        if (res.token) sessionStorage.setItem('ulevo_player_token', res.token);
        setRoomState(res.state);
        setMyPlayerId(res.playerId || null);
        if (res.draftAnswers) setAnswers(res.draftAnswers);
      },
    );
  };

  const handleSaveLobbyConfig = () => {
    const cats = editCategories
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 16);
    socketRef.current?.emit(
      'room:updateConfig',
      {
        durationSeconds: editDuration,
        roundLimit: editRounds,
        difficulty: editDifficulty,
        extendedAlphabet: editExtended,
        aiAssistEnabled: editAiAssist,
        allowSpectators: editAllowSpectators,
        allowStop: editAllowStop,
        allowDuplicates: editAllowDuplicates,
        allowRoomMusicSync: roomState?.config.visibility === 'private' ? editAllowRoomMusicSync : false,
        categories: cats.length ? cats : undefined,
      },
      (res: { ok: boolean; error?: string }) => {
        if (!res?.ok) {
          onNotify(res?.error || 'Erro ao actualizar regras.');
        } else {
          onNotify('Regras da sala actualizadas!');
          setShowLobbyConfig(false);
        }
      },
    );
  };

  const handleLeaveRoom = () => {
    socketRef.current?.emit('room:leave', {}, () => {
      sessionStorage.removeItem('ulevo_room_code');
      setRoomState(null);
      setMyPlayerId(null);
      setAnswers({});
      void loadPublicRooms();
    });
  };

  const handleAnswerChange = (cat: string, value: string) => {
    const next = { ...answers, [cat]: value };
    setAnswers(next);
    if (value.length > (answers[cat] || '').length) {
      playTypingTickSound();
    }
    socketRef.current?.emit('game:syncDraft', { answers: next });
  };

  const handleFinishSheet = () => {
    triggerHaptic('tap');
    socketRef.current?.emit('game:finishSheet', { answers }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) {
        playWarningSound();
        onNotify(res?.error || 'Não foi possível submeter a folha.');
      } else {
        playActionConfirmSound();
        onNotify('Folha submetida! A aguardar os outros jogadores.');
      }
    });
  };

  const handleTriggerStop = () => {
    if (roomState?.config.allowStop === false) {
      onNotify('O botão STOP está desactivado nas regras desta sala. Usa "Terminar folha".');
      return;
    }
    triggerHaptic('stop_critical');
    socketRef.current?.emit('game:stop', { answers }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok) {
        playWarningSound();
        triggerHaptic('elimination_warning');
        onNotify(res?.error || 'Preenche mais categorias antes do STOP.');
      }
    });
  };

  const handleRematch = () => {
    triggerHaptic('tap');
    socketRef.current?.emit(
      'game:rematch',
      {},
      (res: { ok: boolean; started?: boolean; votes?: number; error?: string }) => {
        if (!res?.ok) {
          playWarningSound();
          onNotify(res?.error || 'Não foi possível iniciar revanche.');
          return;
        }
        playActionConfirmSound();
        if (!res.started) {
          onNotify(`Pedido de revanche registado (${res.votes || 1}). A aguardar o anfitrião.`);
        }
      },
    );
  };

  const handleAiCategoriesForCreate = async () => {
    setAiBusy(true);
    try {
      const resp = await fetch('/api/ai/suggest-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: 'Angola, Música, Gastronomia e Mundo', language, count: 8 }),
      });
      const data = (await resp.json()) as { categories?: string[]; error?: string };
      if (!resp.ok || !data.categories?.length) throw new Error(data.error || 'Erro IA');
      setCreateCategories(data.categories.join(', '));
      onNotify('Categorias geradas com IA.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'IA ocupada no momento.');
    } finally {
      setAiBusy(false);
    }
  };

  const handleAiReviewAssist = () => {
    setAiBusy(true);
    socketRef.current?.emit('review:aiAssist', {}, (res: { ok: boolean; error?: string }) => {
      setAiBusy(false);
      if (!res?.ok) onNotify(res?.error || 'IA indisponível.');
    });
  };

  const handleSendChat = (emoji?: string, presetText?: string) => {
    const text = presetText !== undefined ? presetText : emoji ? '' : chatInput.trim();
    if (!text && !emoji) return;
    socketRef.current?.emit('chat:send', { text, emoji }, (res: { ok: boolean; error?: string }) => {
      if (res?.ok && !emoji && presetText === undefined) setChatInput('');
      else if (res?.error) onNotify(res.error);
    });
  };

  const handleSendHype = (emoji: string, effect: RoomHypeEffectId) => {
    triggerHaptic('tap');
    socketRef.current?.emit('room:hype', { emoji, effect }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) {
        onNotify(res.error);
        setHypeCooldown(true);
        const cdTimer = setTimeout(() => {
          setHypeCooldown(false);
          fxTimersRef.current = fxTimersRef.current.filter((t) => t !== cdTimer);
        }, 1800);
        fxTimersRef.current.push(cdTimer);
      }
    });
  };

  const focusNextCategoryInput = (categories: string[], currentIdx: number) => {
    for (let offset = 1; offset <= categories.length; offset += 1) {
      const nextCat = categories[(currentIdx + offset) % categories.length];
      if (!answers[nextCat]?.trim()) {
        inputRefs.current[nextCat]?.focus();
        return;
      }
    }
    const fallback = categories[(currentIdx + 1) % categories.length];
    inputRefs.current[fallback]?.focus();
  };

  const handleToggleReady = () => {
    triggerHaptic('tap');
    socketRef.current?.emit('room:toggleReady', {}, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) onNotify(res.error);
    });
  };

  const handleRequestMpDebrief = async () => {
    if (!roomState || !myPlayer) return;
    setDebriefLoading(true);
    try {
      const catStats = new Map<string, { hit: number; total: number }>();
      for (const r of roomState.roundHistory) {
        const mySum = r.playerSummaries.find((s) => s.playerId === myPlayer.id);
        if (!mySum) continue;
        for (const e of mySum.entries) {
          const prev = catStats.get(e.category) || { hit: 0, total: 0 };
          prev.total += 1;
          if (e.isValid) prev.hit += 1;
          catStats.set(e.category, prev);
        }
      }
      const ranked = Array.from(catStats.entries()).map(([cat, st]) => ({
        cat,
        ratio: st.total > 0 ? st.hit / st.total : 0,
      }));
      const strongCategories = ranked.filter((c) => c.ratio >= 0.6).map((c) => c.cat).slice(0, 4);
      const weakCategories = ranked.filter((c) => c.ratio < 0.6).map((c) => c.cat).slice(0, 4);

      const resp = await fetch('/api/ai/match-debrief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: roomState.config.mode,
          score: myPlayer.score,
          roundCount: Math.max(1, roomState.round),
          strongCategories,
          weakCategories,
          didWin: roomState.winnerIds.includes(myPlayer.id),
          language,
          personality: privateData?.coachPersonality || 'angolan_mentor',
        }),
      });
      const data = (await resp.json()) as { debrief?: AIMatchDebrief; error?: string };
      if (!resp.ok || !data.debrief) throw new Error(data.error || 'Análise indisponível.');
      setMatchDebrief(data.debrief);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Análise IA indisponível.');
    } finally {
      setDebriefLoading(false);
    }
  };

  const toggleFavoriteRoom = async (code: string) => {
    if (!user || !privateData) {
      onNotify('Inicia sessão para guardar salas favoritas.');
      return;
    }
    const prev = privateData.favoriteRooms || [];
    const next = prev.includes(code)
      ? prev.filter((c) => c !== code)
      : [code, ...prev].slice(0, 20);
    await updateUserSettings(user.uid, {}, { favoriteRooms: next });
    onNotify(prev.includes(code) ? 'Sala removida das favoritas.' : `Sala ${code} guardada nas favoritas.`);
  };

  const sendDirectFriendInvite = async (friendUid: string, friendName: string) => {
    if (!user || !roomState) return;
    const idToken = await user.getIdToken().catch(() => undefined);
    socketRef.current?.emit(
      'invite:send',
      {
        idToken,
        toUid: friendUid,
        fromName: profile?.username || playerName,
        roomCode: roomState.code,
        mode: roomState.config.mode,
      },
      (res: { ok: boolean; error?: string }) => {
        if (!res?.ok) {
          onNotify(res?.error || 'Não foi possível enviar convite.');
        }
      },
    );
    await sendNotification({
      toUid: friendUid,
      fromUid: user.uid,
      fromName: profile?.username || playerName,
      type: 'invite',
      title: `Convite para Sala ${roomState.code}`,
      body: `${profile?.username || playerName} convidou-te para ${MODE_LABELS[roomState.config.mode][language].name}.`,
      roomCode: roomState.code,
    }).catch(() => {});
    onNotify(`Convite enviado para ${friendName}!`);
  };

  const inviteUrl =
    roomState && typeof window !== 'undefined'
      ? `${window.location.origin}/?room=${roomState.code}`
      : '';

  const copyInvite = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      onNotify('Link da sala copiado!');
    } catch {
      onNotify(inviteUrl);
    }
  };

  const nativeShare = async () => {
    if (!roomState || !inviteUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `ULEVO STOP — Sala ${roomState.code}`,
          text: `Entra na minha sala de ULEVO STOP! Código: ${roomState.code}`,
          url: inviteUrl,
        });
      } catch {
        // User cancelled share
      }
    } else {
      await copyInvite();
    }
  };

  const submitPlayerReport = async () => {
    if (!user || !reportTarget) {
      onNotify('Inicia sessão para enviar denúncias.');
      return;
    }
    try {
      await submitReport({
        reporterUid: user.uid,
        targetUid: reportTarget.uid || undefined,
        targetName: reportTarget.name,
        reason: reportReason,
        details: reportDetails || 'Comportamento inadequado na sala.',
        roomCode: roomState?.code,
      });
      setReportTarget(null);
      setReportDetails('');
      onNotify('Denúncia registada para moderação.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao enviar denúncia.');
    }
  };

  if (!roomState) {
    const favoriteCodes = privateData?.favoriteRooms || [];
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-amber-600 dark:text-[#F5C75E]">
              Multiplayer em Tempo Real · {connected ? 'Ligado ao servidor' : 'A ligar...'}
            </p>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F7F4EE]">
              Salas Online & Modo Espectador
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <input
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={22}
              placeholder="Teu apelido"
              className="w-40 rounded-xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[42px]"
            />
          </div>
        </div>

        {initialRoomCode && (
          <div className="rounded-2xl bg-amber-50 dark:bg-[#1B1B2E] border border-[#F5C75E]/50 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-amber-700 dark:text-[#F5C75E]">
                Convite Directo Recebido
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE]">
                Foste convidado para entrar na Sala{' '}
                <span className="font-mono text-amber-600 dark:text-[#F5C75E]">{initialRoomCode}</span>
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => void handleJoinRoom(initialRoomCode, false)}
                className="px-5 py-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-xs hover:bg-[#ffdf91] cursor-pointer min-h-[44px] whitespace-nowrap shrink-0"
              >
                Jogar na Sala {initialRoomCode}
              </button>
              <button
                onClick={() => void handleJoinRoom(initialRoomCode, true)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer min-h-[44px]"
              >
                <Eye className="w-3.5 h-3.5 text-[#F5C75E]" />
                Assistir
              </button>
            </div>
          </div>
        )}

        <div className="grid lg:grid-cols-12 gap-6">
          {/* Create Room Panel */}
          <div className="lg:col-span-7 min-w-0 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4 sm:p-6 space-y-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
              Criar Nova Sala (15 Modos Online)
            </h3>

            {/* 13 Quick Match Presets */}
            <div className="space-y-1.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#AAA8BB]">
                Modelos rápidos de partida ({MATCH_PRESETS.length})
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {MATCH_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`min-w-0 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                      activePreset === preset.id
                        ? 'border-[#F5C75E] bg-[#F5C75E]/15 text-slate-900 dark:text-white'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#09090F]/70 text-slate-800 dark:text-[#F7F4EE] hover:border-[#F5C75E]/40'
                    }`}
                  >
                    <p className="text-[11px] font-bold leading-tight truncate">{preset.label}</p>
                    <p className="text-[10px] text-slate-500 dark:text-[#AAA8BB] truncate mt-0.5">
                      {preset.hint}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
              {ONLINE_MODES.map((m) => (
                <button
                  key={m}
                  onClick={() => handleSelectCreateMode(m)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-semibold text-left border transition-colors cursor-pointer ${
                    createMode === m
                      ? 'bg-[#F5C75E] text-[#09090F] border-[#F5C75E]'
                      : 'bg-slate-50 dark:bg-[#1B1B2E] text-slate-900 dark:text-[#F7F4EE] border-slate-200 dark:border-white/10 hover:border-[#F5C75E]/50'
                  }`}
                >
                  {MODE_LABELS[m][language].name}
                </button>
              ))}
            </div>
            <p className="text-xs text-slate-600 dark:text-[#AAA8BB]">
              {MODE_LABELS[createMode][language].desc}
            </p>

            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1">
                  Nome da sala
                </label>
                <input
                  value={createTitle}
                  onChange={(e) => setCreateTitle(e.target.value)}
                  maxLength={40}
                  placeholder={`Sala de ${playerName || 'Angola'}`}
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1">
                  Visibilidade
                </label>
                <select
                  value={createVisibility}
                  onChange={(e) => setCreateVisibility(e.target.value as RoomVisibility)}
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                >
                  <option value="public">Pública (listada)</option>
                  <option value="private">Privada (código)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1">
                  Dificuldade
                </label>
                <select
                  value={createDifficulty}
                  onChange={(e) => setCreateDifficulty(e.target.value as DifficultyMode)}
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                >
                  <option value="casual">Casual</option>
                  <option value="standard">Padrão</option>
                  <option value="pro">Pro (rigoroso)</option>
                </select>
              </div>
            </div>

            {(createMode === 'advanced_custom' || createMode === 'custom') && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-[#F5C75E]/30 p-3.5 grid sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">Pts Únicos</label>
                  <input
                    type="number"
                    min={5}
                    max={40}
                    value={createUniquePts}
                    onChange={(e) => setCreateUniquePts(Number(e.target.value))}
                    className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">Pts Duplicados</label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    value={createDupPts}
                    onChange={(e) => setCreateDupPts(Number(e.target.value))}
                    className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">Letras Mín.</label>
                  <input
                    type="number"
                    min={2}
                    max={6}
                    value={createMinLen}
                    onChange={(e) => setCreateMinLen(Number(e.target.value))}
                    className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-slate-900 dark:text-white"
                  />
                </div>
                <label className="flex items-center gap-2 cursor-pointer pt-4">
                  <input
                    type="checkbox"
                    checked={createStreakMult}
                    onChange={(e) => setCreateStreakMult(e.target.checked)}
                    className="accent-[#F5C75E]"
                  />
                  <span>Combo Sequência</span>
                </label>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-[#F7F4EE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={createAllowSpectators}
                  onChange={(e) => setCreateAllowSpectators(e.target.checked)}
                  className="accent-[#F5C75E]"
                />
                <span>Permitir espectadores ao vivo</span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                {onOpenMusicArena && (
                  <button
                    type="button"
                    onClick={onOpenMusicArena}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs font-semibold text-amber-800 dark:text-[#F5C75E] hover:bg-amber-500/20 cursor-pointer"
                  >
                    <Music2 className="w-3.5 h-3.5" />
                    Music Arena
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAdvancedRules((v) => !v)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/15 bg-slate-100 dark:bg-[#1B1B2E] text-xs font-semibold text-slate-800 dark:text-[#F7F4EE] hover:border-[#F5C75E]/40 cursor-pointer"
                >
                  <Settings2 className="w-3.5 h-3.5" />
                  Regras avançadas & Privacidade
                  {showAdvancedRules ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {showAdvancedRules && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/10 p-4 space-y-3 text-xs">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">
                      Máx. jogadores
                    </label>
                    <input
                      type="number"
                      min={2}
                      max={12}
                      value={createMaxPlayers ?? MODE_PRESETS[createMode].maxPlayers}
                      onChange={(e) => setCreateMaxPlayers(Number(e.target.value))}
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">
                      Rondas (0 = ∞)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={25}
                      value={createRoundLimit ?? MODE_PRESETS[createMode].roundLimit}
                      onChange={(e) => setCreateRoundLimit(Number(e.target.value))}
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">
                      Tempo / ronda (s)
                    </label>
                    <input
                      type="number"
                      min={20}
                      max={240}
                      value={createCustomDuration ?? MODE_PRESETS[createMode].durationSeconds}
                      onChange={(e) => setCreateCustomDuration(Number(e.target.value))}
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">
                      Selecção de letras
                    </label>
                    <select
                      value={createLetterMode}
                      onChange={(e) => setCreateLetterMode(e.target.value as LetterSelectionMode)}
                      disabled={createMode === 'daily_challenge'}
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-slate-900 dark:text-white disabled:opacity-60"
                    >
                      <option value="random">Aleatórias</option>
                      <option value="chosen">Escolhidas pelo anfitrião</option>
                    </select>
                  </div>
                  {createLetterMode === 'chosen' && (
                    <div>
                      <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">
                        Letras (ex: A, L, M, S)
                      </label>
                      <input
                        value={createChosenLettersInput}
                        onChange={(e) => setCreateChosenLettersInput(e.target.value.toUpperCase())}
                        placeholder="M, L, A, B, C"
                        className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 font-mono uppercase text-slate-900 dark:text-white"
                      />
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">
                      Penalização inválida (0-15)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={15}
                      value={createInvalidPenalty}
                      onChange={(e) => setCreateInvalidPenalty(Number(e.target.value))}
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-slate-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">
                      Penalização vazia (0-10)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={createEmptyPenalty}
                      onChange={(e) => setCreateEmptyPenalty(Number(e.target.value))}
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-slate-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 text-slate-800 dark:text-[#F7F4EE]">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createAllowStop}
                      onChange={(e) => setCreateAllowStop(e.target.checked)}
                      className="accent-[#F5C75E]"
                    />
                    Permitir STOP
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createAllowDuplicates}
                      onChange={(e) => setCreateAllowDuplicates(e.target.checked)}
                      className="accent-[#F5C75E]"
                    />
                    Permitir repetidas
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createSpeedBonus}
                      onChange={(e) => setCreateSpeedBonus(e.target.checked)}
                      className="accent-[#F5C75E]"
                    />
                    Bónus velocidade (+3)
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createAccuracyBonus}
                      onChange={(e) => setCreateAccuracyBonus(e.target.checked)}
                      className="accent-[#F5C75E]"
                    />
                    Bónus precisão (+3)
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createStreakMult}
                      onChange={(e) => setCreateStreakMult(e.target.checked)}
                      className="accent-[#F5C75E]"
                    />
                    Multiplicador sequência
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createInviteOnly}
                      onChange={(e) => setCreateInviteOnly(e.target.checked)}
                      className="accent-[#F5C75E]"
                    />
                    Apenas por convite
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localMusicEnabledForMatch}
                      onChange={(e) => {
                        setLocalMusicEnabledForMatch(e.target.checked);
                        updateAudioHapticSettings({ musicEnabled: e.target.checked });
                      }}
                      className="accent-[#F5C75E]"
                    />
                    Música local activa
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={localSfxEnabledForMatch}
                      onChange={(e) => {
                        setLocalSfxEnabledForMatch(e.target.checked);
                        updateAudioHapticSettings({ muted: !e.target.checked });
                      }}
                      className="accent-[#F5C75E]"
                    />
                    Efeitos sonoros activos
                  </label>
                </div>

                {createVisibility === 'private' && (
                  <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                    <div>
                      <label className="block text-slate-500 dark:text-[#AAA8BB] mb-1">
                        Palavra-passe da sala privada (opcional, mín. 3 caracteres)
                      </label>
                      <input
                        type="password"
                        value={createPasscode}
                        onChange={(e) => setCreatePasscode(e.target.value)}
                        maxLength={24}
                        placeholder="Deixa vazio para entrada só por código"
                        className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-slate-900 dark:text-white"
                      />
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer text-slate-800 dark:text-[#F7F4EE]">
                      <input
                        type="checkbox"
                        checked={createAllowRoomMusicSync}
                        onChange={(e) => setCreateAllowRoomMusicSync(e.target.checked)}
                        className="accent-[#F5C75E]"
                      />
                      Autorizar sincronização de música (apenas título e estado, nunca envia áudio)
                    </label>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                  Categorias
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORY_PACKS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setCreateCategories(p.items[language].join(', '))}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-[#F7F4EE] hover:border-[#F5C75E]/40 cursor-pointer"
                    >
                      {p.name[language]}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={aiBusy}
                    onClick={() => void handleAiCategoriesForCreate()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7C5CFF]/20 border border-[#7C5CFF]/40 text-xs text-slate-900 dark:text-white cursor-pointer"
                  >
                    <Sparkles className="w-3 h-3 text-[#F5C75E]" />
                    {aiBusy ? 'IA...' : 'IA'}
                  </button>
                </div>
              </div>
              <textarea
                rows={2}
                value={createCategories}
                onChange={(e) => setCreateCategories(e.target.value)}
                disabled={createMode === 'daily_challenge'}
                className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 p-3 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none disabled:opacity-60"
              />
            </div>

            <button
              onClick={() => void handleCreateRoom()}
              className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] cursor-pointer min-h-[48px]"
            >
              <Play className="w-4 h-4 fill-current" />
              Criar Sala e Obter Código
            </button>
          </div>

          {/* Join by Code + Favorites + Public Rooms */}
          <div className="lg:col-span-5 min-w-0 space-y-5">
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                Entrar ou Assistir por Código
              </h3>
              <div className="flex gap-2">
                <input
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  maxLength={10}
                  placeholder="EX: A7K9P2"
                  className="flex-1 min-w-0 font-mono uppercase tracking-widest rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3.5 py-2.5 text-sm text-amber-600 dark:text-[#F5C75E] focus:border-[#F5C75E] outline-none min-h-[46px]"
                />
                <button
                  onClick={() => void handleJoinRoom(undefined, false)}
                  className="px-4 py-2.5 rounded-xl bg-[#7C5CFF] text-white font-semibold text-sm hover:bg-[#8d70ff] cursor-pointer min-h-[46px] whitespace-nowrap shrink-0"
                >
                  Jogar
                </button>
                <button
                  onClick={() => void handleJoinRoom(undefined, true)}
                  title="Assistir como espectador"
                  className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer min-h-[46px]"
                >
                  <Eye className="w-4 h-4 text-[#F5C75E]" />
                </button>
              </div>
              <input
                ref={joinPasscodeInputRef}
                type="password"
                value={joinPasscode}
                onChange={(e) => setJoinPasscode(e.target.value)}
                maxLength={24}
                placeholder="Palavra-passe (se a sala for privada)"
                className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[40px]"
              />

              {favoriteCodes.length > 0 && (
                <div className="pt-2 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-[#AAA8BB]">
                    Salas Favoritas
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {favoriteCodes.map((fc) => (
                      <button
                        key={fc}
                        onClick={() => void handleJoinRoom(fc, false)}
                        className="px-2.5 py-1 rounded-lg bg-[#F5C75E]/15 border border-[#F5C75E]/35 font-mono text-xs font-bold text-amber-700 dark:text-[#F5C75E] cursor-pointer"
                      >
                        {fc}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  Salas Públicas Activas
                </h3>
                <button
                  onClick={() => void loadPublicRooms()}
                  className="text-xs font-semibold text-amber-600 dark:text-[#F5C75E] hover:underline cursor-pointer"
                >
                  Actualizar
                </button>
              </div>

              {publicRooms.length === 0 ? (
                <p className="text-sm text-slate-600 dark:text-[#AAA8BB] py-4">
                  Nenhuma sala pública aberta neste momento. Cria a primeira e convida os amigos!
                </p>
              ) : (
                <div className="space-y-2.5 max-h-80 overflow-y-auto">
                  {publicRooms.map((r) => (
                    <div
                      key={r.code}
                      className="flex items-center justify-between gap-3 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] p-3.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE] truncate flex items-center gap-1.5">
                          {r.hasPasscode && (
                            <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-[#F5C75E] shrink-0" aria-label="Protegida por palavra-passe" />
                          )}
                          <span className="truncate">{r.title}</span>
                        </p>
                        <p className="text-xs text-slate-600 dark:text-[#AAA8BB] truncate">
                          {MODE_LABELS[r.mode][language].name} · {r.playerCount}/{r.maxPlayers} ·{' '}
                          <span className="font-mono text-amber-600 dark:text-[#F5C75E]">{r.code}</span>
                          {r.spectatorCount > 0 ? ` · 👁️ ${r.spectatorCount}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {r.allowSpectators && (
                          <button
                            onClick={() => void handleJoinRoom(r.code, true)}
                            title="Assistir"
                            className="p-2 rounded-lg bg-white dark:bg-[#131320] text-slate-600 dark:text-[#AAA8BB] hover:text-[#F5C75E] cursor-pointer min-h-[38px]"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          onClick={() => void handleJoinRoom(r.code, false)}
                          className="px-3.5 py-2 rounded-lg bg-[#F5C75E] text-[#09090F] text-xs font-bold cursor-pointer whitespace-nowrap min-h-[38px]"
                        >
                          Jogar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Active Room View
  const competitors = roomState.players.filter((p) => !p.isSpectator);
  const spectators = roomState.players.filter((p) => p.isSpectator);
  const sortedPlayers = [...competitors].sort((a, b) => b.score - a.score);
  const isFavorited = (privateData?.favoriteRooms || []).includes(roomState.code);
  const acceptedFriends = friends.filter((f) => f.status === 'accepted');

  const whatsappInvite = `https://wa.me/?text=${encodeURIComponent(
    `Vem jogar ULEVO STOP comigo! Entra na sala ${roomState.code} aqui: ${inviteUrl}`,
  )}`;

  return (
    <div
      key={roomState.code}
      className={`space-y-5 animate-room-enter ${arenaShaking ? 'animate-arena-shake' : ''}`}
    >
      <ConfettiOverlay activeKey={confettiKey} />
      <CanvasFireworksOverlay
        activeKey={roomState.phase === 'match_over' ? confettiKey : null}
        victoryFxId={profile?.victoryFx}
      />
      <TensionVignette
        secondsLeft={secondsLeft}
        active={roomState.phase === 'playing' && !myPlayer?.isSpectator && !myPlayer?.isEliminated}
      />
      <FloatingHypeLayer events={hypeEvents} currentPlayerId={myPlayerId} />
      <StopShockwaveOverlay
        stopperName={stopShockwave?.name || null}
        triggerKey={stopShockwave?.key || null}
      />
      {/* Room Top Strip */}
      <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-[#AAA8BB]">
            <span className="font-mono font-bold text-amber-600 dark:text-[#F5C75E]">
              SALA {roomState.code}
            </span>
            <span>·</span>
            <span>{MODE_LABELS[roomState.config.mode][language].name}</span>
            {roomState.tournamentStage && (
              <>
                <span>·</span>
                <span className="text-amber-600 dark:text-[#F5C75E] capitalize">
                  {roomState.tournamentStage}
                </span>
              </>
            )}
            {roomState.dailySeedDate && (
              <>
                <span>·</span>
                <span>Desafio {roomState.dailySeedDate}</span>
              </>
            )}
            {myPlayer?.isSpectator && (
              <>
                <span>·</span>
                <span className="font-bold text-[#7C5CFF]">ESPECTADOR</span>
              </>
            )}
            <span>·</span>
            <span>
              {competitors.filter((p) => p.isConnected).length}/{roomState.config.maxPlayers} online
              {spectators.length > 0 ? ` · ${spectators.length} a assistir` : ''}
            </span>
          </div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-[#F7F4EE]">
            {roomState.title}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowScoreboardModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 border border-[#F5C75E]/40 text-xs font-semibold text-amber-800 dark:text-[#F5C75E] cursor-pointer min-h-[40px] whitespace-nowrap shrink-0"
          >
            <Table2 className="w-3.5 h-3.5" />
            Tabelado{roomState.roundHistory.length > 0 ? ` (${roomState.roundHistory.length})` : ''}
          </button>
          {roomState.phase === 'playing' && !myPlayer?.isSpectator && !myPlayer?.isEliminated && (
            <button
              type="button"
              onClick={() => setFocusMode((v) => !v)}
              aria-pressed={focusMode}
              title={focusMode ? 'Mostrar barra lateral' : 'Modo foco sem distracções'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer min-h-[40px] whitespace-nowrap shrink-0 ${
                focusMode
                  ? 'bg-[#7C5CFF] text-white border-[#7C5CFF]'
                  : 'bg-slate-100 dark:bg-[#1B1B2E] border-slate-200 dark:border-white/10 text-slate-900 dark:text-white'
              }`}
            >
              {focusMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              Foco
            </button>
          )}
          <button
            onClick={() => void toggleFavoriteRoom(roomState.code)}
            title="Guardar sala favorita"
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer min-h-[40px]"
          >
            <Star className={`w-3.5 h-3.5 ${isFavorited ? 'fill-[#F5C75E] text-[#F5C75E]' : 'text-[#AAA8BB]'}`} />
          </button>
          <button
            onClick={() => void copyInvite()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer min-h-[40px]"
          >
            <Copy className="w-3.5 h-3.5 text-[#F5C75E]" />
            Link
          </button>
          <a
            href={whatsappInvite}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-semibold text-emerald-700 dark:text-emerald-300 min-h-[40px]"
          >
            <Share2 className="w-3.5 h-3.5" />
            WhatsApp
          </a>
          {user && acceptedFriends.length > 0 && (
            <button
              onClick={() => setShowInviteModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#7C5CFF]/15 border border-[#7C5CFF]/40 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer min-h-[40px]"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#7C5CFF]" />
              Convidar Amigo
            </button>
          )}
          <button
            onClick={() => void nativeShare()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer min-h-[40px]"
          >
            Partilhar
          </button>
          <button
            onClick={handleLeaveRoom}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs font-semibold text-rose-600 dark:text-rose-300 cursor-pointer min-h-[40px]"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sair
          </button>
        </div>
      </div>

      {!connected && (
        <div className="rounded-xl bg-amber-500/15 border border-[#F5C75E]/40 px-4 py-3 text-xs font-semibold text-amber-700 dark:text-[#F5C75E]">
          Ligação instável — a tentar reconectar automaticamente à sala {roomState.code}...
        </div>
      )}

      {myPlayer?.isSpectator && (
        <div className="rounded-xl bg-[#7C5CFF]/12 border border-[#7C5CFF]/35 px-4 py-2.5 text-xs text-slate-900 dark:text-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="w-4 h-4 text-[#7C5CFF] shrink-0" />
            <span className="font-semibold">
              Modo Espectador
              <span aria-hidden="true"> · </span>
              {media.isOnStage
                ? media.canUseCam
                  ? 'No palco como comentador (podes ligar microfone e câmara)'
                  : 'No palco como comentador (podes ligar o microfone)'
                : media.hasRequestedStage
                  ? 'Pedido de palco enviado ao anfitrião'
                  : media.policy.spectatorStageMode === 'listen_only'
                    ? 'Transmissão só de escuta'
                    : 'Assistes ao vivo sem pontuar'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!media.isOnStage && media.policy.spectatorStageMode === 'request_approval' && (
              <button
                type="button"
                onClick={media.toggleStageRequest}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                  media.hasRequestedStage
                    ? 'bg-amber-400 text-slate-950'
                    : 'bg-[#7C5CFF] text-white hover:bg-[#6B48F5]'
                }`}
              >
                <Hand className="w-3.5 h-3.5" />
                {media.hasRequestedStage ? 'Cancelar pedido' : 'Pedir palco'}
              </button>
            )}
            <button
              type="button"
              onClick={() => openMediaManager('stage')}
              className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#7C5CFF]/40 bg-white/80 dark:bg-[#131320] text-slate-900 dark:text-white hover:bg-white dark:hover:bg-[#1B1B2E] cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Gerir transmissão
            </button>
          </div>
        </div>
      )}

      {onOpenMusicArena && (
        <MiniMusicPlayerBar
          onOpenLibrary={onOpenMusicArena}
          remoteSync={roomState.musicSync}
          isHost={Boolean(myPlayer?.isHost)}
        />
      )}

      {(roomState.phase !== 'playing' || focusMode) && (
        <div className="rounded-xl bg-white/90 dark:bg-[#131320] border border-slate-200 dark:border-white/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          {roomState.phase !== 'playing' ? (
            <HypeReactionBar onSend={handleSendHype} disabled={hypeCooldown} />
          ) : (
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Modo Foco activo
            </span>
          )}
          <div className="flex items-center gap-2 ml-auto">
            {focusMode && roomState.phase === 'playing' && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void media.toggleMic()}
                  disabled={media.busy === 'mic' || (!media.micOn && !media.canUseMic)}
                  aria-pressed={media.micOn}
                  aria-label={media.micOn ? 'Desligar microfone' : 'Ligar microfone'}
                  className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-50 ${
                    media.micOn
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-slate-100 dark:bg-[#1B1B2E] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10'
                  }`}
                >
                  {media.micOn ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => void media.toggleCam()}
                  disabled={media.busy === 'cam' || (!media.camOn && !media.canUseCam)}
                  aria-pressed={media.camOn}
                  aria-label={media.camOn ? 'Desligar câmara' : 'Ligar câmara'}
                  className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-50 ${
                    media.camOn
                      ? 'bg-[#7C5CFF] text-white border-[#7C5CFF]'
                      : 'bg-slate-100 dark:bg-[#1B1B2E] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10'
                  }`}
                >
                  {media.camOn ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                </button>
                <button
                  type="button"
                  onClick={() => openMediaManager('devices')}
                  aria-label="Abrir gestor de microfone e câmara"
                  className="p-1.5 rounded-lg border bg-slate-100 dark:bg-[#1B1B2E] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {roomState.phase !== 'playing' && liveCheers.length > 0 && (
              <span className="text-[11px] text-slate-600 dark:text-slate-300 truncate max-w-[220px]">
                Última: {liveCheers[0].emoji} {liveCheers[0].senderName}
              </span>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className={`${focusMode && roomState.phase === 'playing' ? 'lg:col-span-12' : 'lg:col-span-8'} min-w-0 space-y-6`}>
          {myPlayer?.isSpectator && (
            <SpectatorBroadcastStage
              media={media}
              myName={myPlayer.name || playerName}
              myPlayerId={myPlayerId}
              players={roomState.players}
              phase={roomState.phase}
              currentLetter={roomState.currentLetter}
              totalCategories={roomState.config.categories.length}
              spectatorCount={spectators.length}
              isSpectator
              onOpenManager={openMediaManager}
            />
          )}
          {roomState.phase === 'lobby' && (
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-lg font-bold text-slate-900 dark:text-[#F7F4EE]">
                  Sala de Espera
                </h3>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-600 dark:text-[#AAA8BB]">
                    {roomState.config.roundLimit > 0
                      ? `${roomState.config.roundLimit} rondas · ${roomState.config.durationSeconds}s`
                      : `Ilimitadas · ${roomState.config.durationSeconds}s`}
                  </span>
                  {myPlayer?.isHost && (
                    <button
                      onClick={() => setShowLobbyConfig((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-xs font-semibold text-amber-600 dark:text-[#F5C75E] cursor-pointer min-h-[36px]"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      {showLobbyConfig ? 'Fechar Regras' : 'Editar Regras'}
                    </button>
                  )}
                </div>
              </div>

              {myPlayer?.isHost && showLobbyConfig && (
                <div className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/10 p-4 space-y-4">
                  <p className="text-xs font-bold text-amber-600 dark:text-[#F5C75E]">
                    Personalização da Partida (Anfitrião)
                  </p>
                  <div className="grid sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-[#AAA8BB] mb-1">
                        Tempo / ronda (seg)
                      </label>
                      <input
                        type="number"
                        min={20}
                        max={240}
                        value={editDuration}
                        onChange={(e) => setEditDuration(Number(e.target.value))}
                        className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white outline-none min-h-[40px]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-[#AAA8BB] mb-1">
                        Nº de rondas (0 = ∞)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={25}
                        value={editRounds}
                        onChange={(e) => setEditRounds(Number(e.target.value))}
                        className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white outline-none min-h-[40px]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-slate-500 dark:text-[#AAA8BB] mb-1">
                        Dificuldade
                      </label>
                      <select
                        value={editDifficulty}
                        onChange={(e) => setEditDifficulty(e.target.value as DifficultyMode)}
                        className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white outline-none min-h-[40px]"
                      >
                        <option value="casual">Casual</option>
                        <option value="standard">Padrão</option>
                        <option value="pro">Pro</option>
                      </select>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4 text-xs text-slate-900 dark:text-[#F7F4EE]">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editExtended}
                        onChange={(e) => setEditExtended(e.target.checked)}
                        className="accent-[#F5C75E]"
                      />
                      Alfabeto estendido (K, Q, X, Z)
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editAiAssist}
                        onChange={(e) => setEditAiAssist(e.target.checked)}
                        className="accent-[#F5C75E]"
                      />
                      Análise IA na revisão
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editAllowSpectators}
                        onChange={(e) => setEditAllowSpectators(e.target.checked)}
                        className="accent-[#F5C75E]"
                      />
                      Permitir espectadores
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editAllowStop}
                        onChange={(e) => setEditAllowStop(e.target.checked)}
                        className="accent-[#F5C75E]"
                      />
                      Permitir STOP
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editAllowDuplicates}
                        onChange={(e) => setEditAllowDuplicates(e.target.checked)}
                        className="accent-[#F5C75E]"
                      />
                      Permitir repetidas
                    </label>
                    {roomState.config.visibility === 'private' && (
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editAllowRoomMusicSync}
                          onChange={(e) => setEditAllowRoomMusicSync(e.target.checked)}
                          className="accent-[#F5C75E]"
                        />
                        Sincronizar música (só título/estado)
                      </label>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 dark:text-[#AAA8BB] mb-1">
                      Categorias
                    </label>
                    <textarea
                      rows={2}
                      value={editCategories}
                      onChange={(e) => setEditCategories(e.target.value)}
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 p-2.5 text-xs text-slate-900 dark:text-white outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleSaveLobbyConfig}
                    className="px-4 py-2 rounded-xl bg-[#7C5CFF] text-white font-semibold text-xs hover:bg-[#8d70ff] cursor-pointer min-h-[40px]"
                  >
                    Aplicar Regras à Sala
                  </button>
                </div>
              )}

              {roomState.config.mode === 'team' && !myPlayer?.isSpectator && (
                <div className="flex flex-wrap items-center gap-3 p-3.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E]">
                  <span className="text-xs font-semibold text-slate-600 dark:text-[#AAA8BB]">
                    Escolher equipa:
                  </span>
                  <button
                    onClick={() => socketRef.current?.emit('room:switchTeam', { team: 'gold' })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer min-h-[36px] ${
                      myPlayer?.team === 'gold'
                        ? 'bg-[#F5C75E] text-[#09090F]'
                        : 'bg-white dark:bg-[#09090F] text-amber-600 dark:text-[#F5C75E]'
                    }`}
                  >
                    Equipa Ouro
                  </button>
                  <button
                    onClick={() => socketRef.current?.emit('room:switchTeam', { team: 'purple' })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer min-h-[36px] ${
                      myPlayer?.team === 'purple'
                        ? 'bg-[#7C5CFF] text-white'
                        : 'bg-white dark:bg-[#09090F] text-[#7C5CFF]'
                    }`}
                  >
                    Equipa Púrpura
                  </button>
                </div>
              )}

              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-2">
                  Categorias desta partida
                </p>
                <p className="text-sm text-slate-900 dark:text-[#F7F4EE] leading-relaxed">
                  {roomState.config.categories.join(' · ')}
                </p>
              </div>

              {myPlayer?.isHost ? (
                <button
                  onClick={() => {
                    playActionConfirmSound();
                    triggerHaptic('tap');
                    socketRef.current?.emit('game:start', {}, (res: { ok: boolean; error?: string }) => {
                      if (!res?.ok) {
                        playWarningSound();
                        triggerHaptic('elimination_warning');
                        onNotify(res?.error || 'Não foi possível iniciar.');
                      }
                    });
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-4 px-6 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] cursor-pointer min-h-[50px]"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Iniciar Partida Agora
                </button>
              ) : !myPlayer?.isSpectator ? (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-sm text-slate-600 dark:text-[#AAA8BB]">
                    A aguardar que o anfitrião inicie a partida...
                  </p>
                  <button
                    type="button"
                    onClick={handleToggleReady}
                    className={`px-4 py-2.5 rounded-xl text-xs font-bold border cursor-pointer min-h-[44px] ${
                      myPlayer?.isReady
                        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-300'
                        : 'bg-slate-100 dark:bg-[#1B1B2E] border-slate-200 dark:border-white/15 text-slate-700 dark:text-[#AAA8BB]'
                    }`}
                  >
                    {myPlayer?.isReady ? '✓ Estou Pronto' : 'Marcar como Pronto'}
                  </button>
                </div>
              ) : (
                <p className="text-sm text-slate-600 dark:text-[#AAA8BB] py-2">
                  A aguardar que o anfitrião inicie a partida...
                </p>
              )}
            </div>
          )}

          {roomState.phase === 'countdown' && (
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-[#F5C75E]/40 p-10 text-center space-y-4">
              <p className="text-xs font-semibold tracking-wider text-amber-600 dark:text-[#F5C75E]">
                RONDA {roomState.round} A COMEÇAR · T-{countdownDisplay}
              </p>
              <div
                key={`cd-${roomState.round}-${countdownDisplay}`}
                className="font-mono text-2xl font-extrabold text-[#7C5CFF] animate-countdown-pulse"
              >
                {countdownDisplay}...
              </div>
              <div className="font-display text-7xl sm:text-8xl font-extrabold text-amber-600 dark:text-[#F5C75E] flex justify-center">
                <LetterRouletteDisplay
                  letter={roomState.currentLetter}
                  roundKey={`${roomState.code}-${roomState.round}`}
                  className="w-28 h-28 sm:w-32 sm:h-32"
                />
              </div>
              <p className="text-sm text-slate-600 dark:text-[#AAA8BB]">
                Prepara os dedos! A letra foi sorteada.
              </p>
            </div>
          )}

          {roomState.phase === 'playing' && (
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4 sm:p-6 space-y-4 sm:space-y-5">
              <div className="space-y-3 border-b border-slate-200 dark:border-white/10 pb-3.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs text-slate-600 dark:text-[#AAA8BB]">
                      Ronda {roomState.round}
                      {roomState.config.roundLimit ? ` de ${roomState.config.roundLimit}` : ''}
                      {' · '}
                      {competitors.filter((p) => p.isConnected && !p.isEliminated).length} activos
                      {roomState.config.streakMultiplier && myPlayer?.streakCount
                        ? ` · Combo x${myPlayer.streakCount}`
                        : ''}
                    </p>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-[#F7F4EE]">
                      Letra{' '}
                      <span className="text-amber-600 dark:text-[#F5C75E] text-2xl ml-1">
                        {roomState.currentLetter}
                      </span>
                    </h3>
                  </div>
                  <RadialCountdownTimer
                    seconds={secondsLeft}
                    totalSeconds={Math.max(15, roomState.config.durationSeconds || 90)}
                  />
                </div>
                {roomState.config.roundLimit > 0 && (
                  <div
                    className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden"
                    aria-label={`Progresso: ronda ${roomState.round} de ${roomState.config.roundLimit}`}
                  >
                    <div
                      className={`h-full bg-amber-500 transition-all duration-300 ${getRoundProgressWidth(
                        roomState.round,
                        roomState.config.roundLimit,
                      )}`}
                    />
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <HypeReactionBar
                    onSend={handleSendHype}
                    disabled={hypeCooldown}
                    activeRound
                    compact
                  />
                  {liveCheers.length > 0 && (
                    <span className="text-[11px] text-slate-500 dark:text-[#AAA8BB] truncate max-w-[200px]">
                      {liveCheers[0].emoji} {liveCheers[0].senderName}
                    </span>
                  )}
                </div>
              </div>

              {myPlayer?.isSpectator ? (
                <div className="rounded-xl bg-[#7C5CFF]/10 border border-[#7C5CFF]/30 p-5 text-sm text-slate-800 dark:text-[#F7F4EE]">
                  Os jogadores estão a responder com a letra{' '}
                  <strong>{roomState.currentLetter}</strong>! Acompanha a contagem decrescente e comenta no chat ao vivo.
                </div>
              ) : myPlayer?.isEliminated ? (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-5 text-sm text-rose-600 dark:text-rose-200">
                  Foste eliminado nesta partida ({MODE_LABELS[roomState.config.mode][language].name}). Podes continuar a assistir e torcer no chat!
                </div>
              ) : (
                <div
                  onKeyDown={(e) => {
                    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleTriggerStop();
                    }
                  }}
                  className="space-y-4"
                >
                  {rivalPressure && (
                    <RivalPressureBanner
                      rivalName={rivalPressure.rivalName}
                      filled={rivalPressure.filled}
                      total={rivalPressure.total}
                    />
                  )}

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-[#AAA8BB]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>
                          Preenchidas com <strong>{roomState.currentLetter}</strong>:{' '}
                          <strong className="font-mono tabular-nums text-slate-900 dark:text-[#F7F4EE]">
                            {mpPlayingStats.validCount}/{mpPlayingStats.totalCats}
                          </strong>{' '}
                          {mpPlayingStats.stopUnlocked ? (
                            <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                              · STOP desbloqueado!
                            </span>
                          ) : (
                            <span>· mínimo {mpPlayingStats.minReq} para STOP</span>
                          )}
                        </span>
                        <ComboMomentumCallout
                          count={mpPlayingStats.validCount}
                          total={mpPlayingStats.totalCats}
                        />
                      </div>

                      <div className="flex items-center gap-2">
                        <div
                          role="group"
                          aria-label="Formato da folha"
                          className="inline-flex rounded-lg bg-slate-100 dark:bg-[#09090F] p-0.5 border border-slate-200 dark:border-white/10"
                        >
                          <button
                            type="button"
                            onClick={() => setSheetMode('grid')}
                            aria-pressed={sheetMode === 'grid'}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                              sheetMode === 'grid'
                                ? 'bg-white dark:bg-[#1B1B2E] text-slate-900 dark:text-white shadow-sm'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            <LayoutGrid className="w-3 h-3" />
                            Grelha
                          </button>
                          <button
                            type="button"
                            onClick={() => setSheetMode('table')}
                            aria-pressed={sheetMode === 'table'}
                            className={`px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                              sheetMode === 'table'
                                ? 'bg-white dark:bg-[#1B1B2E] text-slate-900 dark:text-white shadow-sm'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            <Table2 className="w-3 h-3" />
                            Tabelado
                          </button>
                        </div>
                        <span className="hidden sm:inline font-mono text-[11px] text-slate-400 whitespace-nowrap">
                          Ctrl+Enter = STOP
                        </span>
                      </div>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-[#09090F] overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-200 ${
                          mpPlayingStats.stopUnlocked ? 'bg-emerald-500' : 'bg-[#F5C75E]'
                        }`}
                        style={{ width: `${mpPlayingStats.pct}%` }}
                      />
                    </div>
                  </div>

                  {sheetMode === 'grid' ? (
                    <div className="grid sm:grid-cols-2 gap-3.5">
                      {roomState.config.categories.map((cat, idx) => {
                        const val = answers[cat] || '';
                        const ok = val.trim()
                          ? startsWithDrawnLetter(val, roomState.currentLetter)
                          : null;
                        const isListening = voice.listeningKey === cat;
                        return (
                          <div key={cat} className="space-y-1.5">
                            <label
                              htmlFor={`mp-cat-${idx}`}
                              className="text-xs font-semibold text-slate-600 dark:text-[#AAA8BB] flex items-center justify-between"
                            >
                              <span>{cat}</span>
                              {ok === true && <Check className="w-3.5 h-3.5 text-emerald-500" aria-label="Letra correcta" />}
                              {ok === false && <X className="w-3.5 h-3.5 text-rose-500" aria-label="Letra errada" />}
                            </label>
                            <div className="relative flex items-center">
                              <input
                                id={`mp-cat-${idx}`}
                                ref={(el) => {
                                  inputRefs.current[cat] = el;
                                }}
                                value={val}
                                onChange={(e) => handleAnswerChange(cat, e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                                    e.preventDefault();
                                    focusNextCategoryInput(roomState.config.categories, idx);
                                  }
                                }}
                                maxLength={60}
                                placeholder={`Começa por ${roomState.currentLetter}...`}
                                className={`w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border pl-3.5 pr-11 py-3 text-sm text-slate-900 dark:text-white outline-none min-h-[46px] ${
                                  ok === true
                                    ? 'border-emerald-500/50'
                                    : ok === false
                                      ? 'border-rose-500/50'
                                      : 'border-slate-200 dark:border-white/15 focus:border-[#F5C75E]'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  voice.toggleListening(cat, (text) => handleAnswerChange(cat, text))
                                }
                                aria-pressed={isListening}
                                aria-label={isListening ? `Parar ditado para ${cat}` : `Ditar resposta para ${cat}`}
                                title={voice.isSupported ? 'Ditar por voz' : 'Ditado por voz indisponível'}
                                className={`absolute right-1.5 p-2 rounded-lg transition-colors cursor-pointer ${
                                  isListening
                                    ? 'bg-rose-600 text-white'
                                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10'
                                }`}
                              >
                                <Mic className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-[#09090F] border-b border-slate-200 dark:border-white/10 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            <th className="hidden sm:table-cell py-2 pl-3 pr-2 w-8">#</th>
                            <th className="py-2 pl-2.5 pr-1.5 sm:px-2 w-[34%] sm:w-auto sm:min-w-[140px]">Categoria</th>
                            <th className="py-2 px-1 sm:px-2">Resposta</th>
                            <th className="py-2 px-1 sm:px-2 text-center w-9 sm:w-12">Voz</th>
                            <th className="py-2 pl-1 pr-2 sm:pl-2 sm:pr-3 text-center w-8 sm:w-12">
                              <span className="hidden sm:inline">Estado</span>
                              <span className="sm:hidden">Ok</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/80 dark:divide-white/8">
                          {roomState.config.categories.map((cat, idx) => {
                            const val = answers[cat] || '';
                            const ok = val.trim()
                              ? startsWithDrawnLetter(val, roomState.currentLetter)
                              : null;
                            const isListening = voice.listeningKey === cat;
                            return (
                              <tr key={cat}>
                                <td className="hidden sm:table-cell py-1.5 pl-3 pr-2 font-mono tabular-nums text-slate-400">
                                  {idx + 1}
                                </td>
                                <td className="py-1.5 pl-2.5 pr-1.5 sm:px-2 font-semibold text-[11px] sm:text-xs text-slate-800 dark:text-slate-100 leading-tight">
                                  {cat}
                                </td>
                                <td className="py-1.5 px-1 sm:px-2">
                                  <input
                                    ref={(el) => {
                                      inputRefs.current[cat] = el;
                                    }}
                                    value={val}
                                    onChange={(e) => handleAnswerChange(cat, e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                                        e.preventDefault();
                                        focusNextCategoryInput(roomState.config.categories, idx);
                                      }
                                    }}
                                    aria-label={cat}
                                    maxLength={60}
                                    placeholder={`Letra ${roomState.currentLetter}...`}
                                    className={`w-full min-w-0 rounded-lg bg-slate-50 dark:bg-[#09090F] border px-2 sm:px-2.5 py-2 text-sm text-slate-900 dark:text-white outline-none ${
                                      ok === true
                                        ? 'border-emerald-500/50'
                                        : ok === false
                                          ? 'border-rose-500/50'
                                          : 'border-slate-200 dark:border-white/15 focus:border-[#F5C75E]'
                                    }`}
                                  />
                                </td>
                                <td className="py-1.5 px-1 sm:px-2 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      voice.toggleListening(cat, (text) => handleAnswerChange(cat, text))
                                    }
                                    aria-pressed={isListening}
                                    aria-label={isListening ? `Parar ditado para ${cat}` : `Ditar resposta para ${cat}`}
                                    className={`p-1.5 rounded-lg inline-flex items-center justify-center cursor-pointer ${
                                      isListening
                                        ? 'bg-rose-600 text-white'
                                        : 'text-slate-400 hover:text-slate-800 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10'
                                    }`}
                                  >
                                    <Mic className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                                <td className="py-1.5 pl-1 pr-2 sm:pl-2 sm:pr-3 text-center">
                                  {ok === true ? (
                                    <Check className="w-4 h-4 text-emerald-500 inline" aria-label="Válida" />
                                  ) : ok === false ? (
                                    <X className="w-4 h-4 text-rose-500 inline" aria-label="Letra errada" />
                                  ) : (
                                    <span className="text-slate-400 font-mono">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {myPlayer?.hasSubmitted && (
                    <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
                      <Check className="w-4 h-4 shrink-0" />
                      Folha submetida! A aguardar os restantes jogadores terminarem ou o tempo esgotar.
                    </div>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <button
                      type="button"
                      disabled={Boolean(myPlayer?.hasSubmitted)}
                      onClick={handleFinishSheet}
                      className="sm:w-1/3 inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl border border-emerald-500/40 bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-500 disabled:opacity-50 cursor-pointer min-h-[50px]"
                    >
                      <Check className="w-4 h-4" />
                      {myPlayer?.hasSubmitted ? 'Folha Enviada' : 'Terminar folha'}
                    </button>
                    <button
                      type="button"
                      disabled={roomState.config.allowStop === false}
                      onClick={handleTriggerStop}
                      className={`sm:flex-1 inline-flex items-center justify-center gap-2 py-3.5 px-6 rounded-xl font-bold text-sm min-h-[50px] ${
                        roomState.config.allowStop === false
                          ? 'bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-zinc-400 cursor-not-allowed'
                          : `bg-rose-600 text-white hover:bg-rose-500 cursor-pointer ${
                              mpPlayingStats.stopUnlocked ? 'animate-stop-ready' : ''
                            }`
                      }`}
                    >
                      <Square className="w-4 h-4 fill-current" />
                      {roomState.config.allowStop === false
                        ? 'STOP desactivado nesta sala'
                        : 'STOP! Terminar Ronda Agora'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {roomState.phase === 'review' && (
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-4">
                <div>
                  <p className="text-xs text-amber-600 dark:text-[#F5C75E]">
                    Revisão e Contestação · Letra {roomState.currentLetter}
                  </p>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-[#F7F4EE]">
                    Valida ou contesta respostas duvidosas ({reviewLeft}s)
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  {roomState.config.aiAssistEnabled && !myPlayer?.isSpectator && (
                    <button
                      disabled={aiBusy}
                      onClick={handleAiReviewAssist}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#7C5CFF]/20 border border-[#7C5CFF]/40 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer min-h-[40px]"
                    >
                      <Brain className="w-4 h-4 text-[#F5C75E]" />
                      {aiBusy ? 'A analisar...' : 'Análise IA'}
                    </button>
                  )}
                  {myPlayer?.isHost && (
                    <button
                      onClick={() => {
                        playActionConfirmSound();
                        triggerHaptic('tap');
                        socketRef.current?.emit('review:finish');
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F5C75E] text-[#09090F] text-xs font-bold cursor-pointer min-h-[40px]"
                    >
                      <Check className="w-4 h-4" />
                      Confirmar Ronda
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-4 max-h-[520px] overflow-y-auto pr-1">
                {roomState.config.categories.map((cat) => {
                  const items = roomState.currentReviewEntries.filter((e) => e.category === cat);
                  return (
                    <div key={cat} className="space-y-2">
                      <h4 className="text-xs font-bold tracking-wide text-amber-600 dark:text-[#F5C75E]">
                        {cat}
                      </h4>
                      <div className="grid sm:grid-cols-2 gap-2">
                        {items.map((entry) => (
                          <div
                            key={`${entry.playerId}-${entry.category}`}
                            className="rounded-xl bg-slate-100 dark:bg-[#1B1B2E] p-3 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs text-slate-600 dark:text-[#AAA8BB] truncate">
                                {entry.playerName}
                              </span>
                              <span className="font-mono tabular-nums text-xs font-bold text-amber-600 dark:text-[#F5C75E]">
                                +{entry.points} pts ·{' '}
                                {!entry.answer
                                  ? 'Vazia'
                                  : !entry.isValid
                                    ? 'Inválida'
                                    : entry.isDuplicate
                                      ? 'Repetida'
                                      : 'Única'}
                              </span>
                            </div>
                            <p
                              className={`text-sm font-semibold ${
                                entry.isValid
                                  ? 'text-slate-900 dark:text-white'
                                  : 'text-rose-500 dark:text-rose-300 line-through'
                              }`}
                            >
                              {entry.answer || '—'}
                            </p>
                            {entry.aiVerdict && (
                              <p className="text-xs text-slate-600 dark:text-[#AAA8BB] flex items-start gap-1">
                                <Sparkles className="w-3.5 h-3.5 text-[#7C5CFF] shrink-0 mt-0.5" />
                                <span>{entry.aiVerdict.explanation}</span>
                              </p>
                            )}
                            {entry.answer && entry.playerId !== myPlayerId && !myPlayer?.isSpectator && (
                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  onClick={() => {
                                    playVoteSound('approve');
                                    playWordValidateSound(true);
                                    triggerHaptic('tap');
                                    socketRef.current?.emit('review:vote', {
                                      targetPlayerId: entry.playerId,
                                      category: entry.category,
                                      vote: 'approve',
                                    });
                                  }}
                                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs cursor-pointer min-h-[44px] sm:min-h-[34px] min-w-[44px] ${
                                    entry.approvedBy.includes(myPlayerId || '')
                                      ? 'bg-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-white dark:bg-[#09090F] text-slate-600 dark:text-[#AAA8BB]'
                                  }`}
                                >
                                  <ThumbsUp className="w-3.5 h-3.5" />
                                  {entry.approvedBy.length}
                                </button>
                                <button
                                  onClick={() => {
                                    playVoteSound('contest');
                                    playWordValidateSound(false);
                                    triggerHaptic('vote_contest');
                                    socketRef.current?.emit('review:vote', {
                                      targetPlayerId: entry.playerId,
                                      category: entry.category,
                                      vote: 'contest',
                                    });
                                  }}
                                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs cursor-pointer min-h-[44px] sm:min-h-[34px] min-w-[44px] ${
                                    entry.contestedBy.includes(myPlayerId || '')
                                      ? 'bg-rose-500/25 text-rose-600 dark:text-rose-300'
                                      : 'bg-white dark:bg-[#09090F] text-slate-600 dark:text-[#AAA8BB]'
                                  }`}
                                >
                                  <ThumbsDown className="w-3.5 h-3.5" />
                                  {entry.contestedBy.length}
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {roomState.phase === 'round_results' && (() => {
            const latestRound = roomState.roundHistory[roomState.roundHistory.length - 1];
            const isDuelTiebreaker =
              (roomState.config.mode === 'duel' || roomState.config.mode === 'quick_duel') &&
              roomState.config.roundLimit > 0 &&
              roomState.round >= roomState.config.roundLimit;
            return (
              <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-5">
                <div>
                  <p className="text-xs font-medium text-amber-600 dark:text-[#F5C75E]">
                    Fim da Ronda {roomState.round} · Letra {roomState.currentLetter}
                  </p>
                  <h3 className="text-2xl font-bold text-slate-900 dark:text-[#F7F4EE]">
                    Classificação Geral
                  </h3>
                </div>

                {isDuelTiebreaker && (
                  <div className="rounded-xl bg-amber-500/15 border border-[#F5C75E]/40 px-4 py-3 text-xs font-semibold text-amber-700 dark:text-[#F5C75E]">
                    Empate no Duelo! Próxima ronda será Morte Súbita de desempate.
                  </div>
                )}

                {roomState.config.mode === 'team' && latestRound?.teamTotals && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-[#F5C75E]/15 border border-[#F5C75E]/40 p-4">
                      <p className="text-xs font-bold text-amber-700 dark:text-[#F5C75E]">
                        Equipa Ouro
                      </p>
                      <p className="font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-[#F7F4EE] mt-1">
                        {latestRound.teamTotals.gold} pts
                      </p>
                    </div>
                    <div className="rounded-xl bg-[#7C5CFF]/15 border border-[#7C5CFF]/40 p-4">
                      <p className="text-xs font-bold text-[#7C5CFF]">Equipa Púrpura</p>
                      <p className="font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-[#F7F4EE] mt-1">
                        {latestRound.teamTotals.purple} pts
                      </p>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {sortedPlayers.map((p, idx) => {
                    const summary = latestRound?.playerSummaries.find((s) => s.playerId === p.id);
                    return (
                      <div
                        key={p.id}
                        className="flex items-center justify-between px-4 py-3 rounded-xl bg-slate-100 dark:bg-[#1B1B2E]"
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span className="text-sm font-semibold text-slate-900 dark:text-[#F7F4EE] truncate">
                            {idx + 1}. {p.name}
                          </span>
                          {p.isEliminated && (
                            <span className="text-[10px] font-bold text-rose-500">ELIMINADO</span>
                          )}
                          {summary && (summary.speedBonus ?? 0) > 0 && (
                            <span className="text-[11px] text-sky-600 dark:text-sky-300 font-medium">
                              +{summary.speedBonus} vel.
                            </span>
                          )}
                          {summary && (summary.accuracyBonus ?? 0) > 0 && (
                            <span className="text-[11px] text-violet-600 dark:text-violet-300 font-medium">
                              +{summary.accuracyBonus} prec.
                            </span>
                          )}
                          {summary && (summary.streakBonus ?? 0) > 0 && (
                            <span className="text-[11px] text-amber-600 dark:text-[#F5C75E] font-medium flex items-center gap-0.5">
                              <Flame className="w-3 h-3" />+{summary.streakBonus} combo
                            </span>
                          )}
                          {summary && summary.synergyBonus > 0 && (
                            <span className="text-[11px] text-emerald-600 dark:text-emerald-300 font-medium">
                              +{summary.synergyBonus} sinergia
                            </span>
                          )}
                          {summary && (summary.penaltyPoints ?? 0) > 0 && (
                            <span className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
                              -{summary.penaltyPoints} pen.
                            </span>
                          )}
                        </div>
                        <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-[#F5C75E] shrink-0">
                          {p.score} pts
                        </span>
                      </div>
                    );
                  })}
                </div>

                <ScoreboardTable
                  players={scoreboardPlayers}
                  rounds={scoreboardRounds}
                  categories={roomState.config.categories}
                  exportId={roomState.code}
                  compact
                />

                {myPlayer?.isHost ? (
                  <button
                    onClick={() => {
                      playActionConfirmSound();
                      triggerHaptic('tap');
                      socketRef.current?.emit('game:nextRound');
                    }}
                    className="w-full py-3.5 px-6 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] cursor-pointer min-h-[48px]"
                  >
                    Iniciar Ronda {roomState.round + 1}
                  </button>
                ) : (
                  <p className="text-sm text-slate-600 dark:text-[#AAA8BB]">
                    A aguardar o anfitrião iniciar a próxima ronda...
                  </p>
                )}
              </div>
            );
          })()}

          {roomState.phase === 'match_over' && (() => {
            const latestRound = roomState.roundHistory[roomState.roundHistory.length - 1];
            return (
              <div className="rounded-2xl bg-white dark:bg-[#131320] border border-[#F5C75E]/40 p-6 space-y-5 animate-victory-burst">
                <div className="flex items-center gap-3">
                  <Trophy className="w-7 h-7 text-[#F5C75E]" />
                  <div>
                    <p className="text-xs font-medium text-amber-600 dark:text-[#F5C75E]">
                      Partida Concluída
                    </p>
                    <h3 className="text-2xl font-bold text-slate-900 dark:text-[#F7F4EE]">
                      Pódio Oficial
                    </h3>
                  </div>
                </div>

                {roomState.config.mode === 'team' && latestRound?.teamTotals && (
                  <div className="grid grid-cols-2 gap-3">
                    <div
                      className={`rounded-xl p-4 border ${
                        latestRound.teamTotals.gold >= latestRound.teamTotals.purple
                          ? 'bg-[#F5C75E]/20 border-[#F5C75E]'
                          : 'bg-slate-100 dark:bg-[#1B1B2E] border-transparent'
                      }`}
                    >
                      <p className="text-xs font-bold text-amber-700 dark:text-[#F5C75E]">
                        Equipa Ouro
                      </p>
                      <p className="font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-[#F7F4EE] mt-1">
                        {latestRound.teamTotals.gold} pts
                      </p>
                    </div>
                    <div
                      className={`rounded-xl p-4 border ${
                        latestRound.teamTotals.purple > latestRound.teamTotals.gold
                          ? 'bg-[#7C5CFF]/25 border-[#7C5CFF]'
                          : 'bg-slate-100 dark:bg-[#1B1B2E] border-transparent'
                      }`}
                    >
                      <p className="text-xs font-bold text-[#7C5CFF]">Equipa Púrpura</p>
                      <p className="font-mono tabular-nums text-2xl font-extrabold text-slate-900 dark:text-[#F7F4EE] mt-1">
                        {latestRound.teamTotals.purple} pts
                      </p>
                    </div>
                  </div>
                )}

                {roomState.mvp && <MvpSpotlightCard mvp={roomState.mvp} />}

                <MatchAwardsGrid awards={roomState.awards} />

                <div className="space-y-2.5">
                  {(() => {
                    const perfList = summarizeRoundPerformance(roomState.players, roomState.roundHistory);
                    return sortedPlayers.map((p, idx) => {
                      const isMvp = roomState.mvp?.playerId === p.id;
                      const provMeta = p.province ? getProvinceFlag(p.province) : null;
                      const perf = perfList.find((x) => x.playerId === p.id);
                      return (
                        <div
                          key={p.id}
                          className={`flex items-center justify-between px-4 py-3.5 rounded-xl gap-3 ${
                            roomState.winnerIds.includes(p.id)
                              ? 'bg-[#F5C75E]/15 border border-[#F5C75E]/40'
                              : 'bg-slate-100 dark:bg-[#1B1B2E]'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span className="font-semibold text-slate-900 dark:text-[#F7F4EE] truncate">
                              {idx + 1}. {p.name}
                            </span>
                            {provMeta && (
                              <span
                                className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded text-white shrink-0"
                                style={{ backgroundColor: provMeta.colors[0] }}
                              >
                                {provMeta.code}
                              </span>
                            )}
                            {isMvp && (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F5C75E] text-[#09090F] shrink-0">
                                MVP
                              </span>
                            )}
                            {perf && (
                              <span className="text-[11px] font-mono text-slate-500 dark:text-[#AAA8BB]">
                                {perf.uniqueWords} ún. · {perf.validWords} vál. ({perf.accuracyPct}%)
                              </span>
                            )}
                          </div>
                          <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-[#F5C75E] shrink-0">
                            {p.score} pts
                          </span>
                        </div>
                      );
                    });
                  })()}
                </div>

                <ScoreboardTable
                  players={scoreboardPlayers}
                  rounds={scoreboardRounds}
                  categories={roomState.config.categories}
                  exportId={roomState.code}
                  title="Tabelado Final da Partida"
                />

                {matchDebrief && (
                  <div className="rounded-xl bg-[#7C5CFF]/10 border border-[#7C5CFF]/35 p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#7C5CFF] dark:text-[#A78BFA] flex items-center gap-1.5">
                        <Brain className="w-4 h-4" />
                        {matchDebrief.headline}
                      </span>
                      <span className="font-mono text-[11px] text-amber-600 dark:text-[#F5C75E]">
                        Foco: {matchDebrief.focusArea}
                      </span>
                    </div>
                    <p className="text-slate-800 dark:text-[#F7F4EE] leading-relaxed">
                      {matchDebrief.coachSummary}
                    </p>
                    {matchDebrief.strengths.length > 0 && (
                      <p className="text-slate-600 dark:text-[#AAA8BB]">
                        Pontos fortes: {matchDebrief.strengths.join(' · ')}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap gap-3">
                  {!myPlayer?.isSpectator && (
                    <button
                      type="button"
                      disabled={debriefLoading}
                      onClick={() => void handleRequestMpDebrief()}
                      className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#7C5CFF]/15 border border-[#7C5CFF]/40 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer min-h-[44px]"
                    >
                      <Brain className="w-4 h-4 text-[#7C5CFF]" />
                      {debriefLoading ? 'A analisar...' : 'Análise Pós-Partida IA'}
                    </button>
                  )}
                  <button
                    onClick={() =>
                      downloadShareResultCard({
                        modeLabel: MODE_LABELS[roomState.config.mode][language].name,
                        roomCode: roomState.code,
                        standings: sortedPlayers.map((p) => ({ name: p.name, score: p.score })),
                        roundCount: roomState.round,
                        inviteUrl,
                        mvpName: roomState.mvp?.playerName,
                        mvpReason: roomState.mvp?.reason,
                      })
                    }
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer min-h-[44px]"
                  >
                    <Download className="w-4 h-4 text-[#F5C75E]" />
                    Cartão Partilhável
                  </button>
                  <div className="ml-auto flex flex-wrap items-center gap-2">
                    {!myPlayer?.isSpectator && (
                      <button
                        type="button"
                        onClick={handleRematch}
                        className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] cursor-pointer min-h-[44px]"
                      >
                        <RotateCcw className="w-4 h-4" />
                        {myPlayer?.isHost
                          ? 'Revanche Imediata'
                          : `Pedir Revanche${
                              roomState.rematchVotes?.length
                                ? ` (${roomState.rematchVotes.length})`
                                : ''
                            }`}
                      </button>
                    )}
                    {myPlayer?.isHost && (
                      <button
                        type="button"
                        onClick={() => {
                          playActionConfirmSound();
                          triggerHaptic('tap');
                          socketRef.current?.emit('game:restart');
                        }}
                        className="px-4 py-3 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-white cursor-pointer min-h-[44px]"
                      >
                        Voltar ao Lobby
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Players & Live Chat Sidebar */}
        <div
          className={`lg:col-span-4 min-w-0 space-y-5 ${
            focusMode && roomState.phase === 'playing' ? 'hidden' : ''
          }`}
        >
          <LiveMediaStage
            media={media}
            myName={myPlayer?.name || playerName}
            myPlayerId={myPlayerId}
            compact={roomState.phase === 'playing' || Boolean(myPlayer?.isSpectator)}
            hideRemoteVideos={Boolean(myPlayer?.isSpectator)}
            onOpenManager={openMediaManager}
          />

          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#F5C75E]" />
              Participantes ({competitors.length})
              {spectators.length > 0 ? ` · ${spectators.length} 👁️` : ''}
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {sortedPlayers.map((p) => {
                const avatarMeta = AVATAR_CATALOG.find((a) => a.id === p.avatarId);
                const titleMeta = p.titleId
                  ? TITLE_CATALOG.find((t) => t.id === p.titleId)
                  : undefined;
                const provMeta = p.province ? getProvinceFlag(p.province) : null;
                const pMedia =
                  p.id === myPlayerId
                    ? {
                        micOn: media.micOn,
                        camOn: media.camOn,
                        speaking: media.speaking,
                        raisedHand: media.raisedHand,
                      }
                    : media.peerStates[p.id];
                return (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {avatarMeta && <span className="text-xs shrink-0">{avatarMeta.glyph}</span>}
                      {p.isHost && <Crown className="w-3.5 h-3.5 text-[#F5C75E] shrink-0" />}
                      <span
                        className={`text-sm font-medium truncate ${
                          p.isConnected
                            ? 'text-slate-900 dark:text-[#F7F4EE]'
                            : 'text-slate-400 dark:text-[#AAA8BB] line-through'
                        }`}
                      >
                        {p.name}
                      </span>
                      {provMeta && (
                        <span
                          className="text-[9px] font-mono font-bold px-1 py-0.5 rounded text-white shrink-0"
                          style={{ backgroundColor: provMeta.colors[0] }}
                          title={provMeta.province}
                        >
                          {provMeta.code}
                        </span>
                      )}
                      {p.team && (
                        <span
                          className={`text-[10px] font-bold ${
                            p.team === 'gold' ? 'text-[#F5C75E]' : 'text-[#7C5CFF]'
                          }`}
                        >
                          {p.team === 'gold' ? 'OURO' : 'PÚRPURA'}
                        </span>
                      )}
                      {media.policy.mutedByHostIds.includes(p.id) ? (
                        <MicOff
                          className="w-3 h-3 shrink-0 text-rose-500"
                          aria-label="Microfone bloqueado pelo anfitrião"
                        />
                      ) : pMedia?.micOn ? (
                        <Mic
                          className={`w-3 h-3 shrink-0 ${
                            pMedia.speaking ? 'text-emerald-500' : 'text-slate-400'
                          }`}
                          aria-label={pMedia.speaking ? 'A falar' : 'Microfone activo'}
                        />
                      ) : null}
                      {pMedia?.camOn && (
                        <Video className="w-3 h-3 shrink-0 text-[#7C5CFF]" aria-label="Câmara activa" />
                      )}
                      {pMedia?.raisedHand && (
                        <Hand className="w-3 h-3 shrink-0 text-amber-500" aria-label="Mão levantada" />
                      )}
                    </div>
                    {titleMeta && (
                      <p className="text-[10px] text-amber-700 dark:text-[#F5C75E] truncate">
                        {titleMeta.badgeGlyph} {titleMeta.label[language]}
                      </p>
                    )}
                    {(roomState.config.mode === 'survival' ||
                      roomState.config.mode === 'advanced_survival') && (
                      <div className="flex items-center gap-1 text-xs text-rose-500 dark:text-rose-400">
                        <Heart className="w-3 h-3 fill-current" />
                        <span>{p.lives} vidas</span>
                      </div>
                    )}
                    {roomState.phase === 'lobby' && !p.isHost && (
                      <span
                        className={`text-[10px] font-semibold ${
                          p.isReady ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400'
                        }`}
                      >
                        {p.isReady ? 'Pronto' : 'A preparar'}
                      </span>
                    )}
                    {roomState.phase === 'playing' && !p.isEliminated && (
                      <span className="text-[10px] font-mono text-slate-500 dark:text-[#AAA8BB]">
                        {p.answeredCount ?? 0}/{roomState.config.categories.length} resp. ·{' '}
                        {!p.isConnected
                          ? 'Desligado'
                          : p.hasSubmitted
                            ? 'Concluiu'
                            : 'A escrever'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono tabular-nums text-xs font-bold text-amber-700 dark:text-[#F5C75E]">
                      {p.score}
                    </span>
                    {p.id !== myPlayerId && user && (
                      <button
                        onClick={() => setReportTarget({ uid: p.uid, name: p.name })}
                        title="Denunciar jogador"
                        className="min-h-[44px] sm:min-h-[28px] min-w-[44px] sm:min-w-[28px] inline-flex items-center justify-center text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
            {spectators.length > 0 && (
              <div className="pt-2.5 border-t border-slate-200/80 dark:border-white/10 space-y-1.5">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB]">
                  Espectadores ({spectators.length})
                </p>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {spectators.map((spec) => {
                    const onStage =
                      media.policy.spectatorStageMode === 'open' ||
                      media.policy.approvedSpectatorIds.includes(spec.id);
                    const requested = media.policy.stageRequestIds.includes(spec.id);
                    return (
                      <div
                        key={spec.id}
                        className="flex items-center justify-between gap-2 text-xs px-2 py-1 rounded-lg bg-slate-50 dark:bg-[#0D0D16]"
                      >
                        <span className="truncate text-slate-800 dark:text-slate-200">
                          {spec.name}
                          {spec.id === myPlayerId ? ' (Tu)' : ''}
                        </span>
                        <span
                          className={`text-[11px] shrink-0 ${
                            onStage
                              ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                              : requested
                                ? 'text-amber-700 dark:text-[#F5C75E] font-semibold'
                                : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {onStage ? 'No palco' : requested ? 'Pediu palco' : 'A assistir'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Live Room Chat */}
          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#F5C75E]" />
              Chat da Sala
            </h3>

            <div className="h-56 overflow-y-auto space-y-2 pr-1">
              {roomState.chat
                .filter((c) => {
                  if (c.isSystem) return true;
                  const blocked = privateData?.blockedUids || [];
                  if (blocked.length === 0) return true;
                  const senderPlayer = roomState.players.find((p) => p.id === c.senderId);
                  return !(senderPlayer?.uid && blocked.includes(senderPlayer.uid));
                })
                .map((c) => (
                <div
                  key={c.id}
                  className={`text-xs leading-relaxed ${
                    c.isSystem
                      ? 'text-amber-600 dark:text-[#F5C75E]'
                      : 'text-slate-900 dark:text-[#F7F4EE]'
                  }`}
                >
                  {!c.isSystem && (
                    <span className="font-semibold text-slate-500 dark:text-[#AAA8BB] mr-1.5">
                      {c.senderName}:
                    </span>
                  )}
                  <span>
                    {c.emoji ? `${c.emoji} ` : ''}
                    {c.text}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {favoriteEmotes.map((em) => (
                <button
                  key={em}
                  onClick={() => {
                    handleSendChat(em);
                    const reaction = HYPE_REACTIONS.find((r) => r.emoji === em);
                    if (reaction && !myPlayer?.isSpectator) {
                      handleSendHype(reaction.emoji, reaction.effect);
                    }
                  }}
                  className="min-h-[44px] sm:min-h-[32px] min-w-[44px] sm:min-w-[34px] px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#1B1B2E] hover:bg-slate-200 dark:hover:bg-white/10 text-sm cursor-pointer"
                >
                  {em}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {QUICK_CHAT_PRESETS.map((msg) => (
                <button
                  key={msg}
                  type="button"
                  onClick={() => handleSendChat(undefined, msg)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#09090F] text-[11px] font-medium text-slate-700 dark:text-[#F7F4EE] hover:border-[#F5C75E]/50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {msg}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                maxLength={180}
                placeholder="Escreve uma mensagem..."
                className="flex-1 min-w-0 rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[40px]"
              />
              <button
                onClick={() => handleSendChat()}
                aria-label="Enviar mensagem"
                className="px-3 py-2 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold cursor-pointer min-h-[40px]"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Invite Friend Modal */}
      {showInviteModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Convidar Amigos"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-[#F7F4EE]">
              Convidar Amigos para Sala {roomState.code}
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {acceptedFriends
                .filter((f) => {
                  const otherUid = f.userA === user?.uid ? f.userB : f.userA;
                  return !(privateData?.blockedUids || []).includes(otherUid);
                })
                .map((f) => {
                const otherUid = f.userA === user?.uid ? f.userB : f.userA;
                const otherName =
                  f.requesterUid === user?.uid
                    ? f.targetName || f.userB
                    : f.requesterName || f.userA;
                return (
                  <div
                    key={f.id}
                    className="flex items-center justify-between rounded-xl bg-slate-100 dark:bg-[#1B1B2E] px-3.5 py-2.5"
                  >
                    <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {otherName}
                    </span>
                    <button
                      onClick={() => void sendDirectFriendInvite(otherUid, otherName)}
                      className="px-3 py-1.5 rounded-lg bg-[#F5C75E] text-[#09090F] text-xs font-bold cursor-pointer"
                    >
                      Convidar
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              onClick={() => setShowInviteModal(false)}
              className="w-full py-2.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] text-xs font-semibold text-slate-700 dark:text-[#AAA8BB] cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Denunciar ${reportTarget.name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <div className="flex items-center gap-2 text-rose-500">
              <ShieldAlert className="w-5 h-5" />
              <h3 className="text-lg font-bold text-slate-900 dark:text-[#F7F4EE]">
                Denunciar {reportTarget.name}
              </h3>
            </div>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2.5 text-sm text-slate-900 dark:text-white outline-none"
            >
              <option>Comportamento impróprio</option>
              <option>Linguagem ofensiva</option>
              <option>Batota ou abuso</option>
            </select>
            <textarea
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Descreve o ocorrido..."
              className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 p-3 text-sm text-slate-900 dark:text-white outline-none"
            />
            <div className="flex gap-3">
              <button
                onClick={() => void submitPlayerReport()}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white font-semibold text-sm cursor-pointer"
              >
                Enviar Denúncia
              </button>
              <button
                onClick={() => setReportTarget(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] text-slate-600 dark:text-[#AAA8BB] text-sm cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
      <ScoreboardModal
        open={showScoreboardModal}
        onClose={() => setShowScoreboardModal(false)}
        players={scoreboardPlayers}
        rounds={scoreboardRounds}
        categories={roomState.config.categories}
        exportId={roomState.code}
        title={`Tabelado · Sala ${roomState.code}`}
      />
      <MediaManagerModal
        open={showMediaManager}
        onClose={() => setShowMediaManager(false)}
        media={media}
        myName={myPlayer?.name || playerName}
        myPlayerId={myPlayerId}
        players={roomState.players}
        initialTab={mediaManagerTab}
        title={`Gestor de Média · Sala ${roomState.code}`}
      />
    </div>
  );
};
