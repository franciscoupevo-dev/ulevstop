import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  Brain,
  Check,
  CheckCircle2,
  Download,
  HelpCircle,
  LayoutGrid,
  Mic,
  Play,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Square,
  Table2,
  Trash2,
  Trophy,
  Users,
  Video,
  Wand2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  BOT_PERSONALITIES,
  CATEGORY_PACKS,
  computeMatchAwards,
  evaluateRoundEntries,
  explainWordDeterministically,
  generateDeterministicBotAnalysis,
  generateDeterministicBotAnswers,
  getBotDifficultyLabel,
  getBotPostMatchComment,
  getBotPreMatchComment,
  isPlausibleWord,
  pickRoundLetter,
  resolveDefaultBotPersonality,
  sanitizeChosenLetters,
  startsWithDrawnLetter,
} from '../shared/gameEngine.ts';
import type {
  AIAdaptiveDrill,
  AICoachHintResponse,
  AIMatchDebrief,
  AIValidationItem,
  AIWordExplanation,
  BotDifficulty,
  BotPerformanceAnalysis,
  BotPersonalityId,
  BotPlayStyle,
  BotRoundResponse,
  BotSpeedId,
  CoachPersonality,
  DifficultyMode,
  LanguageCode,
  LetterSelectionMode,
  RoomCheerEvent,
  RoomConfig,
  RoomHypeEffectId,
  RoomPlayer,
  RoundResult,
  VictoryFxId,
} from '../shared/gameTypes.ts';
import { authFetch } from '../lib/firebase.ts';
import {
  type LearningProfileDoc,
  type MatchRoundPreview,
  fetchLearningProfile,
  recordCompletedMatch,
  recordLearningOutcome,
  saveLocalReplayRecord,
} from '../lib/firestoreService.ts';
import { downloadShareResultCard } from '../lib/shareCard.ts';
import { ConfettiOverlay, StopShockwaveOverlay } from './CelebrationEffects.tsx';
import { RadialCountdownTimer } from './RadialTimer.tsx';
import { useRoomMedia } from '../hooks/useRoomMedia.ts';
import { useVoiceDictation } from '../hooks/useVoiceDictation.ts';
import { LiveMediaStage } from './LiveMediaStage.tsx';
import { MediaManagerModal } from './MediaManagerModal.tsx';
import {
  ScoreboardTable,
  type ScoreboardPlayer,
  type ScoreboardRound,
} from './ScoreboardTable.tsx';
import {
  CanvasFireworksOverlay,
  ComboMomentumCallout,
  FloatingHypeLayer,
  HypeReactionBar,
  LetterRouletteDisplay,
  RivalPressureBanner,
  TensionVignette,
} from './ArenaEffectsOverlay.tsx';
import { MiniMusicPlayerBar } from './MusicArenaModal.tsx';
import { MatchAwardsGrid } from './MatchAwardsGrid.tsx';
import { musicArena } from '../lib/musicArena.ts';
import {
  getBotStats,
  recordBotMatchResult,
  type BotStatsSummary,
} from '../lib/rivalryStore.ts';
import {
  playActionConfirmSound,
  playComboStreakSound,
  playCorrectAnswerSound,
  playDefeatSound,
  playDramaticStopSlamSound,
  playHeartbeatSound,
  playHypeReactionSound,
  playLastMinuteSound,
  playLetterDrawSound,
  playNewRoundSound,
  playOpponentFinishedSound,
  playPointsAwardedSound,
  playStartMatchSound,
  playStopSound,
  playStopUnlockedSound,
  playTickSound,
  playTieSound,
  playTimeAlertSound,
  playTypingTickSound,
  playVictorySound,
  playWarningSound,
  playWrongAnswerSound,
  startAmbientMusic,
  triggerHaptic,
} from '../lib/soundFx.ts';

interface LocalPlayer {
  name: string;
  score: number;
}

interface LocalRoundEntry {
  category: string;
  answer: string;
  points: number;
  isValid?: boolean;
  isDuplicate?: boolean;
  aiNote?: AIValidationItem;
}

interface LocalTurnSummary {
  name: string;
  gained: number;
  speedBonus?: number;
  accuracyBonus?: number;
  penaltyPoints?: number;
  details: LocalRoundEntry[];
}

interface LocalGameViewProps {
  initialMode: 'local' | 'training' | 'bot';
  language: LanguageCode;
  user: User | null;
  defaultPlayerName: string;
  coachPersonality?: CoachPersonality;
  victoryFxId?: VictoryFxId;
  onNotify: (msg: string) => void;
  onBackHome: () => void;
  onOpenMusicArena?: () => void;
}

export const LocalGameView: React.FC<LocalGameViewProps> = ({
  initialMode,
  language,
  user,
  defaultPlayerName,
  coachPersonality = 'angolan_mentor',
  victoryFxId,
  onNotify,
  onBackHome,
  onOpenMusicArena,
}) => {
  const [subMode, setSubMode] = useState<'local' | 'training' | 'bot'>(initialMode);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('standard');
  const [botPersonality, setBotPersonality] = useState<BotPersonalityId>('luanda_tactician');
  const [botSpeed, setBotSpeed] = useState<BotSpeedId>('balanced');
  const [botPlayStyle, setBotPlayStyle] = useState<BotPlayStyle>('challenge');
  const [botStats, setBotStats] = useState<BotStatsSummary>(() => getBotStats());
  const [botMemoryWords, setBotMemoryWords] = useState<string[]>([]);
  const [botAnalysis, setBotAnalysis] = useState<BotPerformanceAnalysis | null>(null);
  const [botAnalysisLoading, setBotAnalysisLoading] = useState(false);
  const [screen, setScreen] = useState<'setup' | 'play' | 'results' | 'final'>('setup');
  const [players, setPlayers] = useState<LocalPlayer[]>(() =>
    defaultPlayerName ? [{ name: defaultPlayerName, score: 0 }] : [],
  );
  const [newPlayerName, setNewPlayerName] = useState('');
  const [roundLimit, setRoundLimit] = useState<number>(initialMode === 'training' ? 5 : 10);
  const [duration, setDuration] = useState<number>(initialMode === 'training' ? 75 : 90);
  const [difficulty, setDifficulty] = useState<DifficultyMode>('standard');
  const [extendedAlphabet, setExtendedAlphabet] = useState(false);
  const [letterMode, setLetterMode] = useState<LetterSelectionMode>('random');
  const [chosenLettersInput, setChosenLettersInput] = useState('');
  const [allowStop, setAllowStop] = useState(true);
  const [allowDuplicates, setAllowDuplicates] = useState(true);
  const [invalidPenalty, setInvalidPenalty] = useState(0);
  const [emptyPenalty, setEmptyPenalty] = useState(0);
  const [speedBonusEnabled, setSpeedBonusEnabled] = useState(false);
  const [accuracyBonusEnabled, setAccuracyBonusEnabled] = useState(false);
  const [engineRoundResults, setEngineRoundResults] = useState<RoundResult[]>([]);
  const [categoriesText, setCategoriesText] = useState(
    CATEGORY_PACKS[0].items[language].join(', '),
  );

  // Ultra Coach state
  const [personality, setPersonality] = useState<CoachPersonality>(coachPersonality);
  const [learningProfile, setLearningProfile] = useState<LearningProfileDoc | null>(null);
  const [adaptiveDrill, setAdaptiveDrill] = useState<AIAdaptiveDrill | null>(null);
  const [activeHint, setActiveHint] = useState<{ category: string; hint: AICoachHintResponse } | null>(null);
  const [wordExplanation, setWordExplanation] = useState<AIWordExplanation | null>(null);

  const [round, setRound] = useState(1);
  const [turn, setTurn] = useState(0);
  const [letter, setLetter] = useState('A');
  const [forcedLetter, setForcedLetter] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(90);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [roundScores, setRoundScores] = useState<LocalTurnSummary[]>([]);
  const [matchHistory, setMatchHistory] = useState<
    Array<{ round: number; letter: string; turns: LocalTurnSummary[] }>
  >([]);
  const [matchDebrief, setMatchDebrief] = useState<AIMatchDebrief | null>(null);
  const [debriefLoading, setDebriefLoading] = useState(false);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiTheme, setAiTheme] = useState('Angola & Cultura');
  const [stopShockwave, setStopShockwave] = useState<{ key: number; name: string } | null>(null);
  const [confettiKey, setConfettiKey] = useState<string | null>(null);
  const [latestBotRound, setLatestBotRound] = useState<BotRoundResponse | null>(null);
  const [sheetMode, setSheetMode] = useState<'grid' | 'table'>('grid');
  const [showStudio, setShowStudio] = useState(false);
  const [showMediaManager, setShowMediaManager] = useState(false);
  const [arenaShaking, setArenaShaking] = useState(false);
  const [localHypeEvents, setLocalHypeEvents] = useState<RoomCheerEvent[]>([]);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const soloMatchIdRef = useRef<string | null>(null);
  const soloRoundsCompletedRef = useRef<number>(0);
  const nextServerLetterRef = useRef<string | null>(null);
  const usedLettersRef = useRef<string[]>([]);
  const roundStartedAtRef = useRef<number>(Date.now());
  const botFinishCueRoundRef = useRef<number>(-1);
  const botMatchRecordedRef = useRef<boolean>(false);
  const stopUnlockedPrevRef = useRef<boolean>(false);
  const validCountPrevRef = useRef<number>(0);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const fxTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);

  const studioMedia = useRoomMedia({
    socket: null,
    roomCode: null,
    myPlayerId: null,
    enabled: true,
    onNotify,
  });
  const voice = useVoiceDictation(language, onNotify);
  const activeCategories = useMemo(
    () =>
      categoriesText
        .split(',')
        .map((c) => c.trim())
        .filter(Boolean)
        .slice(0, 16),
    [categoriesText],
  );

  useEffect(() => {
    setSubMode(initialMode);
    if ((initialMode === 'training' || initialMode === 'bot') && players.length === 0) {
      setPlayers([{ name: defaultPlayerName || 'Jogador', score: 0 }]);
    }
  }, [initialMode, defaultPlayerName]);

  useEffect(() => {
    if (user) {
      void fetchLearningProfile(user.uid).then((lp) => {
        if (lp) setLearningProfile(lp);
      });
    }
  }, [user?.uid]);

  useEffect(() => {
    startAmbientMusic(screen === 'play' ? 'match' : 'menu');
    if (screen === 'play') {
      void musicArena.enterMatch(true);
    } else if (screen === 'setup') {
      musicArena.leaveMatch();
    }
  }, [screen]);

  useEffect(() => {
    if (subMode === 'bot') {
      setBotStats(getBotStats());
    }
  }, [subMode]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      for (const t of fxTimersRef.current) clearTimeout(t);
      fxTimersRef.current = [];
      musicArena.leaveMatch();
    };
  }, []);

  useEffect(() => {
    if (screen !== 'play') {
      voice.stopListening();
    }
  }, [screen, voice.stopListening]);

  const addPlayer = () => {
    const trimmed = newPlayerName.trim().slice(0, 22);
    if (!trimmed) {
      onNotify('Escreve o nome do jogador.');
      return;
    }
    if (players.some((p) => p.name.toLowerCase() === trimmed.toLowerCase())) {
      onNotify('Esse nome já está na partida.');
      return;
    }
    if (players.length >= 12) {
      onNotify('Máximo de 12 jogadores.');
      return;
    }
    setPlayers((prev) => [...prev, { name: trimmed, score: 0 }]);
    setNewPlayerName('');
  };

  const handleSuggestCategories = async () => {
    setAiLoading(true);
    try {
      const resp = await fetch('/api/ai/suggest-categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ theme: aiTheme, language, count: 8 }),
      });
      const data = (await resp.json()) as { categories?: string[]; error?: string };
      if (!resp.ok || !data.categories?.length) {
        throw new Error(data.error || 'Não foi possível gerar categorias.');
      }
      setCategoriesText(data.categories.join(', '));
      onNotify('Categorias sugeridas pela IA aplicadas.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'IA indisponível no momento.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleGenerateAdaptiveDrill = async () => {
    setAiLoading(true);
    try {
      const acc =
        learningProfile && learningProfile.totalAnswered > 0
          ? Math.round((learningProfile.totalCorrect / learningProfile.totalAnswered) * 100)
          : 60;
      const resp = await fetch('/api/ai/adaptive-training', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weakCategories:
            learningProfile?.weakCategories?.length
              ? learningProfile.weakCategories
              : activeCategories.slice(0, 4),
          recentAccuracy: acc,
          language,
          personality,
        }),
      });
      const data = (await resp.json()) as { drill?: AIAdaptiveDrill; error?: string };
      if (!resp.ok || !data.drill) {
        throw new Error(data.error || 'Não foi possível gerar treino adaptativo.');
      }
      setAdaptiveDrill(data.drill);
      setCategoriesText(data.drill.categories.join(', '));
      setDifficulty(data.drill.recommendedDifficulty);
      if (data.drill.targetLetter) {
        setForcedLetter(data.drill.targetLetter.toUpperCase().slice(0, 1));
      }
      onNotify(`Treino adaptativo aplicado: ${data.drill.focusLabel}`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Coach IA indisponível.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleRequestHint = async (category: string) => {
    setAiLoading(true);
    try {
      const resp = await fetch('/api/ai/coach-hint', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category,
          letter,
          language,
          personality,
        }),
      });
      const data = (await resp.json()) as { hint?: AICoachHintResponse; error?: string };
      if (!resp.ok || !data.hint) {
        throw new Error(data.error || 'Pista indisponível no momento.');
      }
      setActiveHint({ category, hint: data.hint });
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Não foi possível obter pista.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleExplainWord = async (category: string, word: string) => {
    if (!word.trim()) return;
    setAiLoading(true);
    try {
      const resp = await fetch('/api/ai/explain-word', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          word,
          category,
          letter,
          language,
          personality,
        }),
      });
      const data = (await resp.json()) as { explanation?: AIWordExplanation; error?: string };
      if (!resp.ok || !data.explanation) {
        throw new Error(data.error || 'Explicação indisponível no momento.');
      }
      setWordExplanation(data.explanation);
    } catch {
      const fits = startsWithDrawnLetter(word, letter) && isPlausibleWord(word, difficulty);
      setWordExplanation({
        word,
        category,
        fitsCategory: fits,
        meaning: explainWordDeterministically({
          word,
          category,
          letter,
          isValid: fits,
          isDuplicate: false,
        }),
        culturalNote: 'Explicação gerada pelo motor determinístico offline.',
        learningTip: `Guarda 2 alternativas menos óbvias com a letra ${letter} para ${category}.`,
      });
    } finally {
      setAiLoading(false);
    }
  };

  const startTurn = (
    nextTurnIdx: number,
    nextRound: number,
    currentPlayers: LocalPlayer[],
    serverLetterOverride?: string,
  ) => {
    if (timerRef.current) clearInterval(timerRef.current);
    const chosenLetters =
      letterMode === 'chosen' ? sanitizeChosenLetters(chosenLettersInput) : [];
    const drawn =
      serverLetterOverride ||
      (nextRound === 1 && forcedLetter
        ? forcedLetter
        : pickRoundLetter(
            usedLettersRef.current,
            nextRound,
            subMode === 'training' ? 'training' : 'local',
            extendedAlphabet,
            undefined,
            {
              letterMode: chosenLetters.length > 0 ? 'chosen' : 'random',
              chosenLetters: chosenLetters.length > 0 ? chosenLetters : undefined,
            },
          ));
    if (nextTurnIdx === 0 && !usedLettersRef.current.includes(drawn)) {
      usedLettersRef.current = [...usedLettersRef.current, drawn];
    }
    setForcedLetter(null);
    setLetter(drawn);
    setRound(nextRound);
    setTurn(nextTurnIdx);
    setSeconds(duration);
    roundStartedAtRef.current = Date.now();
    botFinishCueRoundRef.current = -1;
    setAnswers({});
    setActiveHint(null);
    setWordExplanation(null);
    setLatestBotRound(null);
    setScreen('play');
    if (nextRound > 1 && nextTurnIdx === 0) {
      playNewRoundSound();
    }
    playStartMatchSound();
    playLetterDrawSound();
    triggerHaptic('letter_draw');

    timerRef.current = setInterval(() => {
      setSeconds((prev) => {
        if (prev <= 1) {
          if (timerRef.current) clearInterval(timerRef.current);
          return 0;
        }
        if (duration > 60 && prev === 61) {
          playLastMinuteSound();
        }
        if (duration > 20 && prev === 16) {
          playTimeAlertSound();
        }
        if (prev <= 6) {
          playTickSound();
          if (prev <= 4) triggerHaptic('countdown_tick');
        }
        return prev - 1;
      });
    }, 1000);

    if (currentPlayers.length === 0) return;
  };

  useEffect(() => {
    if (screen === 'play' && seconds === 0) {
      void finishTurn();
      return;
    }
    if (screen === 'play' && seconds > 0 && seconds <= 10) {
      if (seconds <= 5) {
        playHeartbeatSound('critical');
        triggerHaptic('heartbeat');
      } else {
        playHeartbeatSound('warm');
      }
    }
    if (screen === 'play' && subMode === 'bot' && botFinishCueRoundRef.current !== round) {
      const elapsed = Math.max(0, duration - seconds);
      const diffBase =
        botDifficulty === 'expert'
          ? 2.45
          : botDifficulty === 'pro'
            ? 2.1
            : botDifficulty === 'standard'
              ? 1.55
              : 1.05;
      const spdMult =
        botSpeed === 'turbo' ? 1.6 : botSpeed === 'fast' ? 1.25 : botSpeed === 'slow' ? 0.72 : 1;
      const pct = Math.round((elapsed / Math.max(15, duration / (diffBase * spdMult))) * 100);
      if (pct >= 95) {
        botFinishCueRoundRef.current = round;
        playOpponentFinishedSound();
      }
    }
  }, [seconds, screen, subMode, round, duration, botDifficulty, botSpeed]);

  const beginGame = async () => {
    const humanName = players[0]?.name || defaultPlayerName || 'Jogador';
    const persona = resolveDefaultBotPersonality(botDifficulty, botPersonality);
    const diffSuffix = getBotDifficultyLabel(botDifficulty);
    const botLabel = `Kamba Bot · ${persona.name} · ${diffSuffix}`;
    const activePlayers =
      subMode === 'training'
        ? [{ name: humanName, score: 0 }]
        : subMode === 'bot'
          ? [
              { name: humanName, score: 0 },
              { name: botLabel, score: 0 },
            ]
          : players.map((p) => ({ ...p, score: 0 }));

    if (activePlayers.length === 0) {
      playWarningSound();
      triggerHaptic('elimination_warning');
      onNotify('Adiciona pelo menos um jogador.');
      return;
    }
    if (activeCategories.length === 0) {
      playWarningSound();
      triggerHaptic('elimination_warning');
      onNotify('Adiciona pelo menos uma categoria.');
      return;
    }
    playActionConfirmSound();
    triggerHaptic('tap');

    soloMatchIdRef.current = null;
    soloRoundsCompletedRef.current = 0;
    nextServerLetterRef.current = null;
    let firstServerLetter: string | undefined;

    if (user) {
      try {
        const resp = await authFetch('/api/solo/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode: subMode === 'training' ? 'training' : 'local',
            categories: activeCategories,
            difficulty,
            extendedAlphabet,
            roundLimit,
          }),
        });
        if (resp.ok) {
          const data = (await resp.json()) as { matchId?: string; letter?: string };
          if (data.matchId) soloMatchIdRef.current = data.matchId;
          if (data.letter) firstServerLetter = data.letter;
        }
      } catch {
        // Offline / fallback mode continues locally without server XP attestation
      }
    }

    setPlayers(activePlayers);
    setRoundScores([]);
    setMatchHistory([]);
    setEngineRoundResults([]);
    setMatchDebrief(null);
    setBotMemoryWords([]);
    setBotAnalysis(null);
    usedLettersRef.current = [];
    botMatchRecordedRef.current = false;
    startTurn(0, 1, activePlayers, firstServerLetter);
  };

  const finishTurn = async () => {
    if (screen !== 'play') return;
    if (timerRef.current) clearInterval(timerRef.current);
    playStopSound();
    playDramaticStopSlamSound();
    triggerHaptic('stop_critical');
    setStopShockwave({ key: Date.now(), name: players[turn]?.name || 'Jogador' });
    setArenaShaking(true);
    const shakeTimer = setTimeout(() => setArenaShaking(false), 360);
    fxTimersRef.current.push(shakeTimer);

    const details: LocalRoundEntry[] = activeCategories.map((cat) => {
      const ans = (answers[cat] || '').trim();
      const valid = Boolean(
        ans && startsWithDrawnLetter(ans, letter) && isPlausibleWord(ans, difficulty),
      );
      return {
        category: cat,
        answer: ans,
        points: valid ? 10 : 0,
      };
    });

    if (user && soloMatchIdRef.current && turn === 0) {
      try {
        const soloResp = await authFetch('/api/solo/turn', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            matchId: soloMatchIdRef.current,
            round,
            answers,
          }),
        });
        if (soloResp.ok) {
          const soloData = (await soloResp.json()) as {
            roundsCompleted?: number;
            nextLetter?: string | null;
            categoryResults?: Array<{ category: string; points: number }>;
          };
          if (typeof soloData.roundsCompleted === 'number') {
            soloRoundsCompletedRef.current = soloData.roundsCompleted;
          }
          nextServerLetterRef.current = soloData.nextLetter || null;
          if (Array.isArray(soloData.categoryResults)) {
            for (const item of details) {
              const matched = soloData.categoryResults.find((r) => r.category === item.category);
              if (matched) item.points = matched.points;
            }
          }
        }
      } catch {
        soloMatchIdRef.current = null;
      }
    }

    if (subMode === 'training') {
      const nonEmpty = details.filter((d) => d.answer.length > 0);
      if (nonEmpty.length > 0) {
        setAiLoading(true);
        try {
          const resp = await fetch('/api/ai/validate-round', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              letter,
              language,
              entries: nonEmpty.map((d) => ({ category: d.category, answer: d.answer })),
            }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as { evaluations?: AIValidationItem[] };
            for (const item of details) {
              const found = data.evaluations?.find(
                (ev) =>
                  ev.category === item.category &&
                  ev.answer.trim().toLowerCase() === item.answer.trim().toLowerCase(),
              );
              if (found) {
                item.aiNote = found;
              }
            }
          } else {
            onNotify('Validação determinística por letra aplicada (IA ocupada).');
          }
        } catch {
          onNotify('Modo offline: validação local por letra aplicada.');
        } finally {
          setAiLoading(false);
        }
      }
    }

    if (subMode === 'bot') {
      setAiLoading(true);
      let botRound: BotRoundResponse;
      const matchMemoryPayload = {
        round,
        previousBotWords: botMemoryWords.slice(-30),
        botScore: players[1]?.score || 0,
        playerScore: players[0]?.score || 0,
      };
      const abortCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timeoutHandle = abortCtrl ? setTimeout(() => abortCtrl.abort(), 4000) : null;
      try {
        const botResp = await fetch('/api/ai/bot-round', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: abortCtrl?.signal,
          body: JSON.stringify({
            letter,
            categories: activeCategories,
            language,
            botDifficulty,
            botPersonality,
            matchMemory: matchMemoryPayload,
          }),
        });
        if (botResp.ok) {
          const data = (await botResp.json()) as { botRound?: BotRoundResponse };
          botRound =
            data.botRound ||
            generateDeterministicBotAnswers({
              letter,
              categories: activeCategories,
              language,
              botDifficulty,
              botPersonality,
              botSpeed,
              botPlayStyle,
              mode: 'training',
              matchMemory: matchMemoryPayload,
            });
        } else {
          botRound = generateDeterministicBotAnswers({
            letter,
            categories: activeCategories,
            language,
            botDifficulty,
            botPersonality,
            botSpeed,
            botPlayStyle,
            mode: 'training',
            matchMemory: matchMemoryPayload,
          });
        }
      } catch {
        botRound = generateDeterministicBotAnswers({
          letter,
          categories: activeCategories,
          language,
          botDifficulty,
          botPersonality,
          botSpeed,
          botPlayStyle,
          mode: 'training',
          matchMemory: matchMemoryPayload,
        });
      } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
        setAiLoading(false);
      }

      const newlyUsedWords = Object.values(botRound.answers)
        .map((w) => String(w || '').trim())
        .filter((w) => w.length >= 2);
      if (newlyUsedWords.length > 0) {
        setBotMemoryWords((prev) => Array.from(new Set([...prev, ...newlyUsedWords])).slice(-40));
      }

      const humanName = players[0]?.name || 'Jogador';
      const botName = players[1]?.name || botRound.botName;
      const now = Date.now();
      const evalConfig: RoomConfig = {
        mode: 'local',
        visibility: 'private',
        language,
        difficulty,
        roundLimit,
        durationSeconds: duration,
        categories: activeCategories,
        maxPlayers: 2,
        extendedAlphabet,
        uniquePoints: 10,
        duplicatePoints: allowDuplicates ? 5 : 0,
        aiAssistEnabled: false,
        allowStop,
        allowDuplicates,
        invalidPenalty,
        emptyPenalty,
        speedBonusEnabled,
        accuracyBonusEnabled,
      };
      const makeEvalPlayer = (id: string, name: string, score: number): RoomPlayer => ({
        id,
        token: id,
        uid: null,
        name,
        country: 'AO',
        score,
        lives: 3,
        team: null,
        isHost: id === 'human',
        isConnected: true,
        isReady: true,
        isEliminated: false,
        hasSubmitted: true,
        lastActiveAt: now,
      });
      const evalPlayers = [
        makeEvalPlayer('human', humanName, players[0]?.score || 0),
        makeEvalPlayer('bot', botName, players[1]?.score || 0),
      ];
      const submissions = new Map<string, Record<string, string>>([
        ['human', answers],
        ['bot', botRound.answers],
      ]);
      const botDelayMs = Math.max(
        3000,
        Math.round(botRound.estimatedDelayMs || duration * 720),
      );
      const submissionTimes = new Map<string, number>([
        ['human', now],
        ['bot', roundStartedAtRef.current + botDelayMs],
      ]);
      const { result } = evaluateRoundEntries({
        round,
        letter,
        config: evalConfig,
        players: evalPlayers,
        submissions,
        stoppedByPlayerId: allowStop && seconds > 0 ? 'human' : null,
        roundStartedAt: roundStartedAtRef.current,
        submissionTimes,
      });
      setEngineRoundResults((prev) => [...prev, result]);

      const hSummary = result.playerSummaries.find((s) => s.playerId === 'human');
      const bSummary = result.playerSummaries.find((s) => s.playerId === 'bot');
      const humanDetails: LocalRoundEntry[] = (hSummary?.entries || []).map((e) => ({
        category: e.category,
        answer: e.answer,
        points: e.points,
        isValid: e.isValid,
        isDuplicate: e.isDuplicate,
      }));
      const botDetails: LocalRoundEntry[] = (bSummary?.entries || []).map((e) => ({
        category: e.category,
        answer: e.answer,
        points: e.points,
        isValid: e.isValid,
        isDuplicate: e.isDuplicate,
      }));
      const humanGained = hSummary?.gained || 0;
      const botGained = bSummary?.gained || 0;
      const stopBonus = hSummary?.stopBonus || 0;

      setTimeout(() => {
        playPointsAwardedSound(humanGained);
        if (humanGained >= botGained && humanGained > 0) {
          playCorrectAnswerSound();
        } else {
          playWrongAnswerSound();
        }
      }, 260);

      const updatedPlayers = [
        { name: humanName, score: (players[0]?.score || 0) + humanGained },
        { name: botName, score: (players[1]?.score || 0) + botGained },
      ];
      setPlayers(updatedPlayers);
      setLatestBotRound(botRound);
      const turns: LocalTurnSummary[] = [
        {
          name: `${humanName}${stopBonus > 0 ? ` (+${stopBonus} STOP)` : ''}`,
          gained: humanGained,
          speedBonus: hSummary?.speedBonus,
          accuracyBonus: hSummary?.accuracyBonus,
          penaltyPoints: hSummary?.penaltyPoints,
          details: humanDetails,
        },
        {
          name: botName,
          gained: botGained,
          speedBonus: bSummary?.speedBonus,
          accuracyBonus: bSummary?.accuracyBonus,
          penaltyPoints: bSummary?.penaltyPoints,
          details: botDetails,
        },
      ];
      setRoundScores(turns);
      setMatchHistory((prev) => [...prev, { round, letter, turns }]);
      setTurn(updatedPlayers.length - 1);
      setScreen('results');
      return;
    }

    const baseGained = details.reduce((acc, d) => acc + d.points, 0);
    const hitCount = details.filter((d) => d.points > 0).length;
    const emptyCount = details.filter((d) => !d.answer).length;
    const invalidCount = details.filter((d) => Boolean(d.answer) && d.points === 0).length;
    const elapsedMs = Date.now() - roundStartedAtRef.current;
    const speedBonus =
      speedBonusEnabled &&
      elapsedMs <= duration * 500 &&
      details.length > 0 &&
      hitCount / details.length >= 0.6
        ? 3
        : 0;
    const accuracyBonus =
      accuracyBonusEnabled && details.length >= 4 && hitCount === details.length ? 3 : 0;
    const penaltyPoints = invalidCount * invalidPenalty + emptyCount * emptyPenalty;
    const gained = Math.max(0, baseGained + speedBonus + accuracyBonus - penaltyPoints);
    for (const d of details) {
      d.isValid = d.points > 0;
    }
    setTimeout(() => {
      playPointsAwardedSound(gained);
      if (hitCount > 0) {
        playCorrectAnswerSound();
      } else {
        playWrongAnswerSound();
      }
    }, 260);
    const currentPlayer = players[turn];
    const updatedPlayers = players.map((p, idx) =>
      idx === turn ? { ...p, score: p.score + gained } : p,
    );
    setPlayers(updatedPlayers);
    const nextTurnSummary: LocalTurnSummary = {
      name: currentPlayer.name,
      gained,
      speedBonus,
      accuracyBonus,
      penaltyPoints,
      details,
    };
    setRoundScores((prev) => [...prev, nextTurnSummary]);
    setMatchHistory((prev) => {
      const existing = prev.find((h) => h.round === round);
      if (existing) {
        return prev.map((h) =>
          h.round === round ? { ...h, turns: [...h.turns, nextTurnSummary] } : h,
        );
      }
      return [...prev, { round, letter, turns: [nextTurnSummary] }];
    });
    setScreen('results');

    // Update Ultra Coach learning log
    if (subMode === 'training' && user) {
      const correctCount = details.filter((d) => d.points > 0).length;
      const weakCats = details.filter((d) => d.points === 0).map((d) => d.category).slice(0, 4);
      void recordLearningOutcome({
        uid: user.uid,
        answeredCount: details.length,
        correctCount,
        weakCategories: weakCats,
        letter,
        score: gained,
      })
        .then(setLearningProfile)
        .catch(() => {});
    }
  };

  const handleNextStep = async () => {
    playActionConfirmSound();
    triggerHaptic('tap');
    const nextTurn = subMode === 'bot' ? players.length : turn + 1;
    if (nextTurn < players.length) {
      startTurn(nextTurn, round, players);
      return;
    }
    if (roundLimit > 0 && round >= roundLimit) {
      await finishMatch();
      return;
    }
    setRoundScores([]);
    const nextLetter = nextServerLetterRef.current || undefined;
    nextServerLetterRef.current = null;
    startTurn(0, round + 1, players, nextLetter);
  };

  const handleRequestMatchDebrief = async () => {
    setDebriefLoading(true);
    try {
      const sorted = [...players].sort((a, b) => b.score - a.score);
      const myScore = players[0]?.score ?? 0;
      const didWin = sorted[0]?.name === players[0]?.name;
      const allEntries = matchHistory.flatMap((h) => h.turns.flatMap((t) => t.details));
      const catStats = new Map<string, { hit: number; total: number }>();
      for (const e of allEntries) {
        const prev = catStats.get(e.category) || { hit: 0, total: 0 };
        prev.total += 1;
        if (e.points > 0) prev.hit += 1;
        catStats.set(e.category, prev);
      }
      const rankedCats = Array.from(catStats.entries()).map(([cat, s]) => ({
        cat,
        ratio: s.total > 0 ? s.hit / s.total : 0,
      }));
      const strongCategories = rankedCats.filter((c) => c.ratio >= 0.6).map((c) => c.cat).slice(0, 4);
      const weakCategories = rankedCats.filter((c) => c.ratio < 0.6).map((c) => c.cat).slice(0, 4);

      const resp = await fetch('/api/ai/match-debrief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: subMode,
          score: myScore,
          roundCount: Math.max(1, matchHistory.length || round),
          strongCategories,
          weakCategories,
          didWin,
          language,
          personality,
        }),
      });
      const data = (await resp.json()) as { debrief?: AIMatchDebrief; error?: string };
      if (!resp.ok || !data.debrief) {
        throw new Error(data.error || 'Análise pós-partida indisponível.');
      }
      setMatchDebrief(data.debrief);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Coach IA indisponível neste momento.');
    } finally {
      setDebriefLoading(false);
    }
  };

  const runBotComparisonAnalysis = async () => {
    setBotAnalysisLoading(true);
    const pScore = players[0]?.score ?? 0;
    const bScore = players[1]?.score ?? 0;
    const roundsPlayed = Math.max(1, matchHistory.length || round);
    const humanEntries = matchHistory.flatMap((h) => h.turns[0]?.details || []);
    const catMap = new Map<string, { hit: number; total: number }>();
    for (const e of humanEntries) {
      const prev = catMap.get(e.category) || { hit: 0, total: 0 };
      prev.total += 1;
      if (e.points > 0) prev.hit += 1;
      catMap.set(e.category, prev);
    }
    const ranked = Array.from(catMap.entries()).map(([cat, s]) => ({
      cat,
      ratio: s.total > 0 ? s.hit / s.total : 0,
    }));
    const strongCategories = ranked.filter((c) => c.ratio >= 0.6).map((c) => c.cat).slice(0, 4);
    const weakCategories = ranked.filter((c) => c.ratio < 0.6).map((c) => c.cat).slice(0, 4);

    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const tOut = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
      const resp = await fetch('/api/ai/bot-analysis', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl?.signal,
        body: JSON.stringify({
          language,
          botDifficulty,
          botPersonality,
          playerScore: pScore,
          botScore: bScore,
          roundsPlayed,
          strongCategories,
          weakCategories,
        }),
      });
      if (tOut) clearTimeout(tOut);
      if (resp.ok) {
        const data = (await resp.json()) as { analysis?: BotPerformanceAnalysis };
        if (data.analysis) {
          setBotAnalysis(data.analysis);
          return;
        }
      }
      setBotAnalysis(
        generateDeterministicBotAnalysis({
          language,
          botDifficulty,
          botPersonality,
          playerScore: pScore,
          botScore: bScore,
          roundsPlayed,
          strongCategories,
          weakCategories,
        }),
      );
    } catch {
      setBotAnalysis(
        generateDeterministicBotAnalysis({
          language,
          botDifficulty,
          botPersonality,
          playerScore: pScore,
          botScore: bScore,
          roundsPlayed,
          strongCategories,
          weakCategories,
        }),
      );
    } finally {
      setBotAnalysisLoading(false);
    }
  };

  const finishMatch = async () => {
    if (timerRef.current) clearInterval(timerRef.current);
    setScreen('final');
    const sorted = [...players].sort((a, b) => b.score - a.score);
    const topScore = sorted[0]?.score ?? 0;
    const isTie = sorted.length > 1 && sorted[1]?.score === topScore;
    const primaryWon = (players[0]?.score ?? 0) === topScore && topScore > 0;
    if (isTie && primaryWon) {
      playTieSound();
      setConfettiKey(`local-tie-${Date.now()}`);
    } else if (primaryWon || players.length === 1) {
      if (topScore > 0) {
        playVictorySound();
        triggerHaptic('victory');
        setConfettiKey(`local-win-${Date.now()}`);
      } else {
        playDefeatSound();
      }
    } else {
      playDefeatSound();
    }

    if (subMode === 'bot') {
      if (!botMatchRecordedRef.current) {
        botMatchRecordedRef.current = true;
        const nextStats = recordBotMatchResult({
          difficulty: botDifficulty,
          personality: botPersonality,
          botDisplayName: players[1]?.name || 'Kamba Bot',
          playerScore: players[0]?.score ?? 0,
          botScore: players[1]?.score ?? 0,
          mode: 'bot',
        });
        setBotStats(nextStats);
      }
      void runBotComparisonAnalysis();
    }

    const activeMatchId = soloMatchIdRef.current;
    const completedRounds = soloRoundsCompletedRef.current;
    soloMatchIdRef.current = null;

    const roundsPreview: MatchRoundPreview[] = matchHistory.slice(-15).map((h) => {
      const topTurn = [...h.turns].sort((a, b) => b.gained - a.gained)[0];
      const sampleEntries = h.turns
        .flatMap((t) =>
          t.details
            .filter((d) => d.points > 0 && d.answer)
            .slice(0, 3)
            .map((d) => ({
              playerName: t.name,
              category: d.category,
              answer: d.answer,
              points: d.points,
            })),
        )
        .slice(0, 6);
      return {
        round: h.round,
        letter: h.letter,
        winnerName: topTurn?.name,
        topScore: topTurn?.gained,
        sampleEntries,
      };
    });

    const roomLabel =
      subMode === 'training' ? 'TREINO-COACH' : subMode === 'bot' ? 'VS-BOT-IA' : 'LOCAL';
    saveLocalReplayRecord({
      id: activeMatchId || `local_${Date.now()}`,
      mode: subMode === 'training' ? 'training' : 'local',
      roomCode: roomLabel,
      winnerName: sorted[0]?.name || players[0]?.name || 'Jogador',
      standingsSummary: sorted.map((p) => ({ name: p.name, score: p.score })),
      categories: activeCategories,
      roundCount: Math.max(1, matchHistory.length || round),
      roundsPreview,
      playedAt: new Date().toISOString(),
    });

    if (user && activeMatchId && completedRounds >= 1) {
      const myScore = players[0]?.score ?? 0;
      const didWin = sorted[0]?.name === players[0]?.name;
      try {
        const finResp = await authFetch('/api/solo/finish', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            matchId: activeMatchId,
            playerName: players[0]?.name || defaultPlayerName || 'Jogador',
          }),
        });
        if (finResp.ok) {
          await recordCompletedMatch({
            user,
            matchId: activeMatchId,
            roomCode: roomLabel,
            mode: subMode === 'training' ? 'training' : 'local',
            categories: activeCategories,
            roundCount: completedRounds,
            standings: sorted.map((p, idx) => ({
              uid: idx === 0 ? user.uid : null,
              name: p.name,
              score: p.score,
            })),
            userScore: myScore,
            didWin,
            isOnlineMultiplayer: false,
            roundsPreview,
          });
        }
      } catch {
        // Non-blocking stats save
      }
    }
  };

  const sortedFinal = useMemo(() => [...players].sort((a, b) => b.score - a.score), [players]);

  const localPlayingStats = useMemo(() => {
    const total = activeCategories.length;
    const validFilled = activeCategories.filter((cat) =>
      startsWithDrawnLetter(answers[cat] || '', letter),
    ).length;
    const minReq = Math.max(1, Math.ceil(total * 0.4));
    const pct = total ? Math.round((validFilled / total) * 100) : 0;
    return { total, validFilled, minReq, pct, stopReady: validFilled >= minReq };
  }, [activeCategories, answers, letter]);

  useEffect(() => {
    if (screen !== 'play') {
      stopUnlockedPrevRef.current = false;
      validCountPrevRef.current = 0;
      return;
    }
    if (localPlayingStats.stopReady && !stopUnlockedPrevRef.current) {
      stopUnlockedPrevRef.current = true;
      playStopUnlockedSound();
      triggerHaptic('tap');
    } else if (!localPlayingStats.stopReady) {
      stopUnlockedPrevRef.current = false;
    }
    const prev = validCountPrevRef.current;
    const curr = localPlayingStats.validFilled;
    if (curr > prev) {
      const hitMilestone =
        curr === 3 || curr === 5 || curr === 7 || (localPlayingStats.total > 0 && curr === localPlayingStats.total);
      if (hitMilestone) {
        playComboStreakSound(curr);
        triggerHaptic('combo');
      }
    }
    validCountPrevRef.current = curr;
  }, [
    localPlayingStats.stopReady,
    localPlayingStats.total,
    localPlayingStats.validFilled,
    round,
    screen,
    turn,
  ]);

  const localScoreboardPlayers = useMemo<ScoreboardPlayer[]>(
    () =>
      players.map((p, idx) => ({
        id: p.name,
        name: p.name,
        isMe: idx === 0,
        isBot: subMode === 'bot' && idx === 1,
        totalScore: p.score,
      })),
    [players, subMode],
  );

  const localScoreboardRounds = useMemo<ScoreboardRound[]>(() => {
    const runningTotals = new Map<string, number>();
    return matchHistory.map((h) => {
      const playersMap: ScoreboardRound['players'] = {};
      let stoppedByPlayerId: string | null = null;
      let stoppedByName: string | null = null;
      for (const t of h.turns) {
        const stopMatch = t.name.match(/\s*\(\+(\d+)\s+STOP\)$/);
        const baseName = stopMatch ? t.name.replace(/\s*\(\+\d+\s+STOP\)$/, '') : t.name;
        const bonus = stopMatch ? Number(stopMatch[1]) || 0 : 0;
        if (bonus > 0) {
          stoppedByPlayerId = baseName;
          stoppedByName = baseName;
        }
        const nextTotal = (runningTotals.get(baseName) || 0) + t.gained;
        runningTotals.set(baseName, nextTotal);
        playersMap[baseName] = {
          playerId: baseName,
          gained: t.gained,
          bonus,
          totalAfter: nextTotal,
          entries: t.details.map((d) => ({
            category: d.category,
            answer: d.answer,
            isValid: d.points > 0,
            isDuplicate: d.points > 0 && d.points === 5,
            points: d.points,
          })),
        };
      }
      return {
        round: h.round,
        letter: h.letter,
        stoppedByPlayerId,
        stoppedByName,
        players: playersMap,
      };
    });
  }, [matchHistory]);

  const handleLocalHype = (emoji: string, effect: RoomHypeEffectId) => {
    const evt: RoomCheerEvent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      senderName: players[turn]?.name || defaultPlayerName || 'Tu',
      emoji,
      effect,
      timestamp: Date.now(),
    };
    setLocalHypeEvents((prev) => [...prev, evt].slice(-16));
    playHypeReactionSound(effect);
    triggerHaptic('tap');
    const prune = setTimeout(() => {
      setLocalHypeEvents((prev) => prev.filter((item) => item.id !== evt.id));
    }, 2600);
    fxTimersRef.current.push(prune);
  };

  const focusNextLocalInput = (currentIdx: number) => {
    for (let offset = 1; offset <= activeCategories.length; offset += 1) {
      const nextCat = activeCategories[(currentIdx + offset) % activeCategories.length];
      if (!answers[nextCat]?.trim()) {
        inputRefs.current[nextCat]?.focus();
        return;
      }
    }
    const fallback = activeCategories[(currentIdx + 1) % activeCategories.length];
    inputRefs.current[fallback]?.focus();
  };

  const inviteUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(
    `Acabei de jogar ULEVO STOP (${subMode === 'training' ? 'Coach IA' : subMode === 'bot' ? 'Vs Adversário IA' : 'Modo Local'})! 1º lugar: ${sortedFinal[0]?.name || ''} com ${sortedFinal[0]?.score || 0} pts. Desafia-me aqui: ${inviteUrl}`,
  )}`;

  const learningAccuracy =
    learningProfile && learningProfile.totalAnswered > 0
      ? Math.round((learningProfile.totalCorrect / learningProfile.totalAnswered) * 100)
      : null;

  return (
    <div className={`space-y-6 animate-room-enter ${arenaShaking ? 'animate-arena-shake' : ''}`}>
      <ConfettiOverlay activeKey={confettiKey} />
      <CanvasFireworksOverlay
        activeKey={screen === 'final' ? confettiKey || `local-final-${round}` : null}
        victoryFxId={victoryFxId}
      />
      <TensionVignette secondsLeft={seconds} active={screen === 'play'} />
      <FloatingHypeLayer events={localHypeEvents} />
      <StopShockwaveOverlay
        stopperName={stopShockwave?.name || null}
        triggerKey={stopShockwave?.key || null}
      />
      {/* Header sub-mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-amber-600 dark:text-[#F5C75E]">
            {subMode === 'training'
              ? 'Coach IA Ultra · Treino Adaptativo'
              : subMode === 'bot'
                ? 'Duelo Solo vs Kamba Bot IA · Online & Offline'
                : 'Modo Local · Mesmo Dispositivo'}
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F7F4EE]">
            {subMode === 'training'
              ? 'Treina com o Gemini Ultra Coach'
              : subMode === 'bot'
                ? 'Desafia o Adversário IA em tempo real'
                : 'Joga com amigos ao teu lado'}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10">
          <button
            onClick={() => {
              setSubMode('local');
              setScreen('setup');
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subMode === 'local'
                ? 'bg-[#F5C75E] text-[#09090F]'
                : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Passa & Joga
          </button>
          <button
            onClick={() => {
              setSubMode('bot');
              setScreen('setup');
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
              subMode === 'bot'
                ? 'bg-[#F5C75E] text-[#09090F]'
                : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            Vs Adversário IA
          </button>
          <button
            onClick={() => {
              setSubMode('training');
              setScreen('setup');
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subMode === 'training'
                ? 'bg-[#F5C75E] text-[#09090F]'
                : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Coach IA Ultra
          </button>
          <button
            type="button"
            onClick={() => setShowStudio((v) => !v)}
            aria-pressed={showStudio}
            className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
              showStudio || studioMedia.micOn || studioMedia.camOn
                ? 'bg-[#7C5CFF] text-white'
                : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            Estúdio
          </button>
        </div>
      </div>

      {onOpenMusicArena && (
        <MiniMusicPlayerBar onOpenLibrary={onOpenMusicArena} />
      )}

      <div className={showStudio ? '' : 'hidden'}>
        <LiveMediaStage
          media={studioMedia}
          myName={players[turn]?.name || defaultPlayerName || 'Jogador'}
          localOnly
          compact={screen === 'play'}
          title="Estúdio: Mic & Câmara"
          onOpenManager={() => setShowMediaManager(true)}
        />
      </div>

      {screen === 'setup' && (
        <div className="grid lg:grid-cols-5 gap-6">
          <div className="lg:col-span-2 min-w-0 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4 sm:p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#F5C75E]" />
                {subMode === 'training' ? 'Perfil do Treino' : `Participantes (${players.length}/12)`}
              </h3>
            </div>

            {subMode === 'local' && (
              <div className="flex gap-2">
                <input
                  value={newPlayerName}
                  onChange={(e) => setNewPlayerName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addPlayer()}
                  maxLength={22}
                  placeholder="Nome do jogador"
                  className="flex-1 min-w-0 rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                />
                <button
                  onClick={addPlayer}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer min-h-[44px] whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4 text-[#F5C75E]" />
                  Adicionar
                </button>
              </div>
            )}

            <div className="space-y-2">
              {players.length === 0 ? (
                <p className="text-sm text-slate-600 dark:text-[#AAA8BB] py-4">
                  Adiciona o primeiro jogador para começar a partida local.
                </p>
              ) : (
                players.map((p, idx) => (
                  <div
                    key={p.name}
                    className="flex items-center justify-between gap-3 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] px-3.5 py-2.5"
                  >
                    <span className="text-sm font-medium text-slate-900 dark:text-[#F7F4EE] truncate">
                      {idx + 1}. {p.name}
                    </span>
                    {subMode === 'local' && (
                      <button
                        onClick={() => setPlayers((prev) => prev.filter((_, i) => i !== idx))}
                        aria-label="Remover jogador"
                        className="p-2 rounded-lg text-slate-500 dark:text-[#AAA8BB] hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            {subMode === 'bot' && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#D97706] dark:text-[#F5C75E] flex items-center gap-1.5">
                    <Bot className="w-4 h-4" />
                    Kamba Bot Prime 6.10.0
                  </span>
                  {botStats.matches > 0 && (
                    <span className="font-mono text-[10px] text-slate-600 dark:text-[#AAA8BB] tabular-nums">
                      {botStats.wins}V-{botStats.losses}D-{botStats.draws}E · Máx {botStats.bestPlayerScore}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {(['casual', 'standard', 'pro', 'expert'] as BotDifficulty[]).map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => {
                        setBotDifficulty(lvl);
                        setBotPersonality(resolveDefaultBotPersonality(lvl).id);
                      }}
                      className={`py-2 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                        botDifficulty === lvl
                          ? 'bg-[#F5C75E] text-[#09090F] border-[#F5C75E]'
                          : 'bg-white dark:bg-[#131320] text-slate-700 dark:text-[#AAA8BB] border-slate-200 dark:border-white/10'
                      }`}
                    >
                      {getBotDifficultyLabel(lvl)}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB] mb-1">
                      Velocidade do Bot
                    </label>
                    <select
                      value={botSpeed}
                      onChange={(e) => setBotSpeed(e.target.value as BotSpeedId)}
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="slow">Lenta</option>
                      <option value="balanced">Equilibrada</option>
                      <option value="fast">Rápida</option>
                      <option value="turbo">Turbo</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB] mb-1">
                      Estilo de jogo
                    </label>
                    <select
                      value={botPlayStyle}
                      onChange={(e) => setBotPlayStyle(e.target.value as BotPlayStyle)}
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                    >
                      <option value="challenge">Desafio</option>
                      <option value="training">Treino</option>
                      <option value="explain">Explicação</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB] block">
                    Personalidade & Memória Contextual de Partida
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {BOT_PERSONALITIES.map((bp) => {
                      const active = botPersonality === bp.id;
                      return (
                        <button
                          key={bp.id}
                          type="button"
                          onClick={() => setBotPersonality(bp.id)}
                          className={`p-2 rounded-lg border text-left text-[11px] cursor-pointer transition-colors ${
                            active
                              ? 'border-[#F5C75E] bg-[#F5C75E]/15 text-slate-900 dark:text-white'
                              : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#131320] text-slate-600 dark:text-[#AAA8BB]'
                          }`}
                        >
                          <span className="font-bold block truncate">
                            {bp.glyph} {bp.name}
                          </span>
                          <span className="text-[10px] opacity-80 line-clamp-1">
                            {bp.tagline[language]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-lg border border-amber-500/25 bg-amber-500/8 px-3 py-2 text-[11px] text-slate-800 dark:text-amber-100 leading-snug">
                  “
                  {getBotPreMatchComment({
                    botPersonality,
                    botDifficulty,
                    playStyle: botPlayStyle,
                    mode: 'training',
                  })}
                  ”
                </div>

                <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">
                  Jogo justo: o Kamba Bot nunca vê as tuas respostas da ronda actual. No estilo Explicação, detalha cada escolha no fim da ronda.
                </p>
              </div>
            )}

            {subMode === 'training' && (
              <div className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#7C5CFF] dark:text-[#A78BFA] flex items-center gap-1.5">
                    <Brain className="w-4 h-4" />
                    Personalidade do Coach
                  </span>
                  {learningAccuracy !== null && (
                    <span className="text-xs font-mono text-[#F5C75E]">
                      Precisão: {learningAccuracy}%
                    </span>
                  )}
                </div>

                <select
                  value={personality}
                  onChange={(e) => setPersonality(e.target.value as CoachPersonality)}
                  className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none min-h-[40px]"
                >
                  <option value="angolan_mentor">Mentor Cultural Angolano</option>
                  <option value="encouraging">Treinador Motivador</option>
                  <option value="strict">Árbitro Competitivo Rigoroso</option>
                </select>

                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() => void handleGenerateAdaptiveDrill()}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#7C5CFF] text-white text-xs font-semibold hover:bg-[#8d70ff] disabled:opacity-50 cursor-pointer min-h-[42px]"
                >
                  <Wand2 className="w-4 h-4" />
                  {aiLoading ? 'A preparar...' : 'Gerar Treino Adaptativo IA'}
                </button>

                {adaptiveDrill && (
                  <div className="text-xs space-y-1 pt-1 text-slate-600 dark:text-[#AAA8BB]">
                    <p className="font-semibold text-slate-900 dark:text-[#F7F4EE]">
                      {adaptiveDrill.focusLabel} · Letra {adaptiveDrill.targetLetter}
                    </p>
                    <p>{adaptiveDrill.coachNote}</p>
                  </div>
                )}

                {learningProfile?.weakCategories && learningProfile.weakCategories.length > 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">
                    Foco sugerido: {learningProfile.weakCategories.slice(0, 3).join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="lg:col-span-3 min-w-0 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4 sm:p-6 space-y-5">
            <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
              Regras e Categorias
            </h3>

            <div className="grid sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1.5">
                  Rondas
                </label>
                <select
                  value={roundLimit}
                  onChange={(e) => setRoundLimit(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                >
                  <option value={5}>5 rondas</option>
                  <option value={10}>10 rondas</option>
                  <option value={15}>15 rondas</option>
                  <option value={0}>Ilimitadas</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1.5">
                  Tempo / ronda
                </label>
                <select
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                >
                  <option value={45}>45s</option>
                  <option value={60}>60s</option>
                  <option value={90}>90s</option>
                  <option value={120}>120s</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1.5">
                  Dificuldade
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as DifficultyMode)}
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                >
                  <option value="casual">Casual</option>
                  <option value="standard">Padrão</option>
                  <option value="pro">Pro</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-[#AAA8BB] mb-1.5">
                  Alfabeto
                </label>
                <select
                  value={extendedAlphabet ? 'full' : 'standard'}
                  onChange={(e) => setExtendedAlphabet(e.target.value === 'full')}
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none min-h-[44px]"
                >
                  <option value="standard">Padrão (A–V)</option>
                  <option value="full">Completo (+K,Q,X,Z)</option>
                </select>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/10 p-3.5 space-y-2.5 text-xs">
              <div className="grid sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-[#AAA8BB] mb-1">
                    Letras
                  </label>
                  <select
                    value={letterMode}
                    onChange={(e) => setLetterMode(e.target.value as LetterSelectionMode)}
                    className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  >
                    <option value="random">Aleatórias</option>
                    <option value="chosen">Escolhidas</option>
                  </select>
                </div>
                {letterMode === 'chosen' && (
                  <div>
                    <label className="block text-[11px] text-slate-500 dark:text-[#AAA8BB] mb-1">
                      Sequência
                    </label>
                    <input
                      value={chosenLettersInput}
                      onChange={(e) => setChosenLettersInput(e.target.value.toUpperCase())}
                      placeholder="M, L, A, B"
                      className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-xs font-mono uppercase text-slate-900 dark:text-white"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-[#AAA8BB] mb-1">
                    Pen. inválida
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={invalidPenalty}
                    onChange={(e) => setInvalidPenalty(Math.max(0, Math.min(15, Number(e.target.value) || 0)))}
                    className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-[#AAA8BB] mb-1">
                    Pen. vazia
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={emptyPenalty}
                    onChange={(e) => setEmptyPenalty(Math.max(0, Math.min(10, Number(e.target.value) || 0)))}
                    className="w-full rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 px-2.5 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-slate-800 dark:text-[#F7F4EE]">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowStop}
                    onChange={(e) => setAllowStop(e.target.checked)}
                    className="accent-[#F5C75E]"
                  />
                  Permitir STOP
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDuplicates}
                    onChange={(e) => setAllowDuplicates(e.target.checked)}
                    className="accent-[#F5C75E]"
                  />
                  Permitir repetidas
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={speedBonusEnabled}
                    onChange={(e) => setSpeedBonusEnabled(e.target.checked)}
                    className="accent-[#F5C75E]"
                  />
                  Bónus velocidade (+3)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accuracyBonusEnabled}
                    onChange={(e) => setAccuracyBonusEnabled(e.target.checked)}
                    className="accent-[#F5C75E]"
                  />
                  Bónus precisão (+3)
                </label>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                  Pacotes Rápidos
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {CATEGORY_PACKS.map((pack) => (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => setCategoriesText(pack.items[language].join(', '))}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-xs font-medium text-slate-900 dark:text-[#F7F4EE] hover:border-[#F5C75E]/50 cursor-pointer"
                    >
                      {pack.name[language]}
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={3}
                value={categoriesText}
                onChange={(e) => setCategoriesText(e.target.value)}
                className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 p-3.5 text-sm text-slate-900 dark:text-white focus:border-[#F5C75E] outline-none"
              />
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <input
                value={aiTheme}
                onChange={(e) => setAiTheme(e.target.value)}
                placeholder="Tema para IA (ex: Girabola, Música, Luanda)"
                className="flex-1 min-w-0 rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:border-[#7C5CFF] outline-none min-h-[44px]"
              />
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleSuggestCategories()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#7C5CFF]/15 dark:bg-[#7C5CFF]/20 border border-[#7C5CFF]/40 text-xs font-semibold text-slate-900 dark:text-white hover:bg-[#7C5CFF]/25 disabled:opacity-50 cursor-pointer min-h-[44px] whitespace-nowrap shrink-0"
              >
                <Sparkles className="w-4 h-4 text-[#F5C75E]" />
                {aiLoading ? 'A gerar...' : 'Sugerir com IA'}
              </button>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <button
                onClick={() => void beginGame()}
                className="flex-1 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] transition-colors cursor-pointer min-h-[48px]"
              >
                <Play className="w-4 h-4 fill-current" />
                Começar Jogo
              </button>
              <button
                onClick={onBackHome}
                className="px-5 py-3.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] text-slate-700 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white text-sm font-semibold cursor-pointer min-h-[48px]"
              >
                Voltar
              </button>
            </div>
          </div>
        </div>
      )}

      {screen === 'play' && (
        <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-6">
          <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
            <div>
              <p className="text-xs font-medium text-slate-600 dark:text-[#AAA8BB]">
                Ronda {round}{roundLimit > 0 ? ` de ${roundLimit}` : ''} · Vez de{' '}
                <span className="text-slate-900 dark:text-[#F7F4EE] font-semibold">
                  {players[turn]?.name}
                </span>
              </p>
              <h3 className="text-lg font-bold text-slate-900 dark:text-[#F7F4EE] mt-0.5">
                {subMode === 'bot' ? `Duelo contra ${players[1]?.name || 'Kamba Bot'}` : 'Preenche as categorias'}
              </h3>
            </div>
            <RadialCountdownTimer seconds={seconds} totalSeconds={duration} />
          </div>

          <div className="rounded-2xl bg-slate-50 dark:bg-[#09090F] border border-[#F5C75E]/35 py-5 px-4 text-center">
            <span className="text-xs tracking-wider text-slate-500 dark:text-[#AAA8BB]">
              LETRA SORTEADA
            </span>
            <div className="font-display text-6xl sm:text-7xl font-extrabold text-amber-600 dark:text-[#F5C75E] my-1 flex justify-center">
              <LetterRouletteDisplay
                letter={letter}
                roundKey={`${round}-${turn}-${letter}`}
                className="w-24 h-24 sm:w-28 sm:h-28"
              />
            </div>
            <span className="text-xs text-slate-500 dark:text-[#AAA8BB]">
              Todas as respostas devem começar por {letter}
            </span>
          </div>

          <HypeReactionBar onSend={handleLocalHype} compact />

          {subMode === 'bot' && (() => {
            const elapsed = Math.max(0, duration - seconds);
            const diffBase =
              botDifficulty === 'expert'
                ? 2.45
                : botDifficulty === 'pro'
                  ? 2.1
                  : botDifficulty === 'standard'
                    ? 1.55
                    : 1.05;
            const spdMult =
              botSpeed === 'turbo' ? 1.6 : botSpeed === 'fast' ? 1.25 : botSpeed === 'slow' ? 0.72 : 1;
            const botPct = Math.min(
              98,
              Math.round((elapsed / Math.max(15, duration / (diffBase * spdMult))) * 100),
            );
            const botAlert = botPct >= 82;
            const botEstimatedFilled = Math.min(
              activeCategories.length,
              Math.round((botPct / 100) * activeCategories.length),
            );
            return (
              <div className="space-y-2">
                {botPct >= 75 && activeCategories.length > 0 && (
                  <RivalPressureBanner
                    rivalName={players[1]?.name || 'Kamba Bot'}
                    filled={botEstimatedFilled}
                    total={activeCategories.length}
                  />
                )}
                <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E]/70 border border-slate-200 dark:border-white/10 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800 dark:text-[#F7F4EE] inline-flex items-center gap-1.5">
                      <Bot className="w-3.5 h-3.5 text-[#D97706] dark:text-[#F5C75E]" />
                      {players[1]?.name || 'Kamba Bot'} ·{' '}
                      {botAlert ? 'Quase pronto para STOP!' : 'A preencher categorias...'}
                    </span>
                    <span className="font-mono text-[11px] font-bold tabular-nums text-[#D97706] dark:text-[#F5C75E]">
                      {botPct}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${botAlert ? 'bg-rose-500' : 'bg-[#7C5CFF]'}`}
                      style={{ width: `${botPct}%` }}
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          {activeHint && (
            <div className="rounded-xl bg-[#7C5CFF]/10 border border-[#7C5CFF]/35 p-4 space-y-1 text-xs">
              <p className="font-bold text-[#7C5CFF] dark:text-[#A78BFA] flex items-center gap-1.5">
                <Brain className="w-4 h-4" />
                Pista do Coach ({activeHint.category})
              </p>
              <p className="text-slate-900 dark:text-white font-medium">{activeHint.hint.clue}</p>
              <p className="text-slate-600 dark:text-[#AAA8BB]">
                Estratégia: {activeHint.hint.strategyTip} · Ângulo: {activeHint.hint.exampleAngle}
              </p>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void finishTurn();
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void finishTurn();
              }
            }}
            className="space-y-5"
          >
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-[#AAA8BB]">
                <div className="flex flex-wrap items-center gap-2">
                  <span>
                    Progresso da ronda:{' '}
                    <strong className="font-mono tabular-nums text-slate-900 dark:text-[#F7F4EE]">
                      {localPlayingStats.validFilled}/{localPlayingStats.total}
                    </strong>{' '}
                    válidas com {letter}
                  </span>
                  <ComboMomentumCallout
                    count={localPlayingStats.validFilled}
                    total={localPlayingStats.total}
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
                    localPlayingStats.stopReady ? 'bg-emerald-500' : 'bg-[#F5C75E]'
                  }`}
                  style={{ width: `${localPlayingStats.pct}%` }}
                />
              </div>
            </div>

            {sheetMode === 'grid' ? (
              <div className="grid sm:grid-cols-2 gap-3.5">
                {activeCategories.map((cat, idx) => {
                  const val = answers[cat] || '';
                  const validStart = val.trim() ? startsWithDrawnLetter(val, letter) : null;
                  const isListening = voice.listeningKey === cat;
                  return (
                    <div key={cat} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor={`local-cat-${idx}`}
                          className="text-xs font-semibold text-slate-600 dark:text-[#AAA8BB] inline-flex items-center gap-1.5"
                        >
                          <span>{cat}</span>
                          {validStart === true && <Check className="w-3.5 h-3.5 text-emerald-500" aria-label="Letra correcta" />}
                          {validStart === false && <X className="w-3.5 h-3.5 text-rose-500" aria-label="Letra errada" />}
                        </label>
                        {subMode === 'training' && (
                          <button
                            type="button"
                            disabled={aiLoading}
                            onClick={() => void handleRequestHint(cat)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7C5CFF] hover:underline cursor-pointer min-h-[28px] px-1.5"
                          >
                            <HelpCircle className="w-3 h-3" />
                            Pista
                          </button>
                        )}
                      </div>
                      <div className="relative flex items-center">
                        <input
                          id={`local-cat-${idx}`}
                          ref={(el) => {
                            inputRefs.current[cat] = el;
                          }}
                          value={val}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            if (nextVal.length > val.length) playTypingTickSound();
                            setAnswers((prev) => ({ ...prev, [cat]: nextVal }));
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                              e.preventDefault();
                              focusNextLocalInput(idx);
                            }
                          }}
                          maxLength={60}
                          placeholder={`Começa por ${letter}...`}
                          className={`w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border pl-3.5 pr-11 py-3 text-sm text-slate-900 dark:text-white outline-none min-h-[46px] transition-colors ${
                            validStart === true
                              ? 'border-emerald-500/60 focus:border-emerald-400'
                              : validStart === false
                                ? 'border-rose-500/60 focus:border-rose-400'
                                : 'border-slate-200 dark:border-white/15 focus:border-[#F5C75E]'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() =>
                            voice.toggleListening(cat, (text) =>
                              setAnswers((prev) => ({ ...prev, [cat]: text })),
                            )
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
                    {activeCategories.map((cat, idx) => {
                      const val = answers[cat] || '';
                      const validStart = val.trim() ? startsWithDrawnLetter(val, letter) : null;
                      const isListening = voice.listeningKey === cat;
                      return (
                        <tr key={cat}>
                          <td className="hidden sm:table-cell py-1.5 pl-3 pr-2 font-mono tabular-nums text-slate-400">
                            {idx + 1}
                          </td>
                          <td className="py-1.5 pl-2.5 pr-1.5 sm:px-2 font-semibold text-[11px] sm:text-xs text-slate-800 dark:text-slate-100 leading-tight">
                            <div className="flex items-center justify-between gap-1">
                              <span>{cat}</span>
                              {subMode === 'training' && (
                                <button
                                  type="button"
                                  disabled={aiLoading}
                                  onClick={() => void handleRequestHint(cat)}
                                  title={`Pedir pista para ${cat}`}
                                  aria-label={`Pedir pista para ${cat}`}
                                  className="text-[#7C5CFF] hover:opacity-80 cursor-pointer shrink-0"
                                >
                                  <HelpCircle className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-1 sm:px-2">
                            <input
                              ref={(el) => {
                                inputRefs.current[cat] = el;
                              }}
                              value={val}
                              onChange={(e) => {
                                const nextVal = e.target.value;
                                if (nextVal.length > val.length) playTypingTickSound();
                                setAnswers((prev) => ({ ...prev, [cat]: nextVal }));
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                                  e.preventDefault();
                                  focusNextLocalInput(idx);
                                }
                              }}
                              aria-label={cat}
                              maxLength={60}
                              placeholder={`Letra ${letter}...`}
                              className={`w-full min-w-0 rounded-lg bg-slate-50 dark:bg-[#09090F] border px-2 sm:px-2.5 py-2 text-sm text-slate-900 dark:text-white outline-none ${
                                validStart === true
                                  ? 'border-emerald-500/60'
                                  : validStart === false
                                    ? 'border-rose-500/60'
                                    : 'border-slate-200 dark:border-white/15 focus:border-[#F5C75E]'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 px-1 sm:px-2 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                voice.toggleListening(cat, (text) =>
                                  setAnswers((prev) => ({ ...prev, [cat]: text })),
                                )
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
                            {validStart === true ? (
                              <Check className="w-4 h-4 text-emerald-500 inline" aria-label="Válida" />
                            ) : validStart === false ? (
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

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="submit"
                disabled={aiLoading}
                className="flex-1 inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] cursor-pointer min-h-[48px]"
              >
                <CheckCircle2 className="w-4 h-4" />
                {aiLoading ? 'A avaliar com Coach IA...' : 'Guardar Respostas'}
              </button>
              <button
                type="button"
                disabled={!allowStop}
                onClick={() => void finishTurn()}
                className={`inline-flex items-center justify-center gap-2 py-3.5 px-5 rounded-xl font-bold text-sm min-h-[48px] ${
                  !allowStop
                    ? 'bg-slate-200 dark:bg-white/10 text-slate-500 dark:text-zinc-400 cursor-not-allowed'
                    : `bg-rose-600 text-white hover:bg-rose-500 cursor-pointer ${
                        localPlayingStats.stopReady ? 'animate-stop-ready' : ''
                      }`
                }`}
              >
                <Square className="w-4 h-4 fill-current" />
                {allowStop ? 'STOP' : 'STOP desactivado'}
              </button>
            </div>
          </form>
        </div>
      )}

      {screen === 'results' && (
        <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-5">
          <div>
            <p className="text-xs font-medium text-amber-600 dark:text-[#F5C75E]">
              Ronda {round} · Letra {letter}
            </p>
            <h3 className="text-2xl font-bold text-slate-900 dark:text-[#F7F4EE]">
              Resultados da Ronda
            </h3>
          </div>

          {subMode === 'bot' && latestBotRound && (
            <div className="rounded-xl bg-[#7C5CFF]/10 border border-[#7C5CFF]/30 px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-0.5">
                <p className="font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5">
                  <Bot className="w-3.5 h-3.5 text-[#7C5CFF] dark:text-[#F5C75E]" />
                  {latestBotRound.personaTag || latestBotRound.botName}
                </p>
                {latestBotRound.roundQuip && (
                  <p className="text-slate-600 dark:text-[#AAA8BB]">{latestBotRound.roundQuip}</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {botMemoryWords.length > 0 && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    Memória: {botMemoryWords.length} termos{latestBotRound.memoryAvoidedCount ? ` · ${latestBotRound.memoryAvoidedCount} evitada(s)` : ''}
                  </span>
                )}
                <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-slate-200/70 dark:bg-[#09090F] text-slate-700 dark:text-[#F5C75E]">
                  {latestBotRound.source === 'gemini' ? 'Motor Gemini IA' : 'Lexicon Offline'}
                </span>
              </div>
            </div>
          )}

          {wordExplanation && (
            <div className="rounded-xl bg-[#7C5CFF]/10 border border-[#7C5CFF]/35 p-4 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <p className="font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1.5">
                  <BookOpen className="w-4 h-4 text-[#7C5CFF]" />
                  Explicação do Coach: {wordExplanation.word} ({wordExplanation.category})
                </p>
                <span className={wordExplanation.fitsCategory ? 'text-emerald-500 font-bold' : 'text-rose-400 font-bold'}>
                  {wordExplanation.fitsCategory ? 'Válida' : 'Inadequada'}
                </span>
              </div>
              <p className="text-slate-800 dark:text-white">{wordExplanation.meaning}</p>
              <p className="text-slate-600 dark:text-[#AAA8BB]">
                Nota cultural: {wordExplanation.culturalNote} · Dica: {wordExplanation.learningTip}
              </p>
            </div>
          )}

          {turn + 1 < players.length ? (
            <div className="rounded-xl bg-slate-100 dark:bg-[#1B1B2E] p-4 space-y-2">
              <p className="text-sm text-slate-900 dark:text-[#F7F4EE]">
                <strong>{players[turn]?.name}</strong> somou{' '}
                <strong className="text-amber-600 dark:text-[#F5C75E] tabular-nums">
                  +{roundScores[roundScores.length - 1]?.gained || 0} pts
                </strong>
                . Passa o dispositivo para{' '}
                <strong className="text-amber-600 dark:text-[#F5C75E]">{players[turn + 1]?.name}</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {roundScores.map((r) => (
                <div
                  key={r.name}
                  className="rounded-xl bg-slate-100 dark:bg-[#1B1B2E] p-4 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900 dark:text-[#F7F4EE]">
                      {r.name}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-amber-600 dark:text-[#F5C75E]">
                      +{r.gained} pts
                    </span>
                  </div>
                  {(subMode === 'training' || subMode === 'bot') && (
                    <div className="grid sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200 dark:border-white/10">
                      {r.details.map((d) => (
                        <div key={d.category} className="text-xs space-y-1 rounded-lg bg-white/70 dark:bg-[#131320] p-2.5">
                          <div className="flex justify-between text-slate-500 dark:text-[#AAA8BB]">
                            <span>{d.category}</span>
                            <span className="font-mono text-amber-600 dark:text-[#F5C75E]">
                              +{d.points} ·{' '}
                              {!d.answer
                                ? 'Vazia'
                                : d.isValid === false || (d.points === 0 && !d.isDuplicate)
                                  ? 'Inválida'
                                  : d.isDuplicate
                                    ? 'Repetida'
                                    : 'Única'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-900 dark:text-white font-medium">
                              {d.answer || '—'}
                            </span>
                            {d.answer && (
                              <button
                                type="button"
                                disabled={aiLoading}
                                onClick={() => void handleExplainWord(d.category, d.answer)}
                                className="text-[11px] font-semibold text-[#7C5CFF] hover:underline cursor-pointer shrink-0"
                              >
                                Explicar
                              </button>
                            )}
                          </div>
                          {subMode === 'bot' && botPlayStyle === 'explain' && (
                            <p className="text-[11px] text-slate-600 dark:text-[#AAA8BB] leading-snug pt-0.5">
                              {explainWordDeterministically({
                                word: d.answer,
                                category: d.category,
                                letter,
                                isValid: Boolean(d.isValid),
                                isDuplicate: Boolean(d.isDuplicate),
                              })}
                            </p>
                          )}
                          {d.aiNote && (
                            <div className="text-slate-600 dark:text-[#AAA8BB] flex items-start gap-1">
                              <Brain className="w-3.5 h-3.5 text-[#7C5CFF] shrink-0 mt-0.5" />
                              <span>{d.aiNote.explanation}</span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <ScoreboardTable
            players={localScoreboardPlayers}
            rounds={localScoreboardRounds}
            categories={activeCategories}
            exportId={subMode}
            compact
          />

          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => void handleNextStep()}
              className="flex-1 py-3.5 px-5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] cursor-pointer min-h-[48px]"
            >
              {turn + 1 < players.length
                ? `Vez de ${players[turn + 1]?.name}`
                : roundLimit === 0 || round < roundLimit
                  ? 'Próxima Ronda'
                  : 'Ver Classificação Final'}
            </button>
            <button
              onClick={() => void finishMatch()}
              className="px-5 py-3.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white text-sm font-semibold cursor-pointer min-h-[48px]"
            >
              Terminar Partida
            </button>
          </div>
        </div>
      )}

      {screen === 'final' && (
        <div className="rounded-2xl bg-white dark:bg-[#131320] border border-[#F5C75E]/35 p-6 space-y-6 animate-victory-burst">
          <div className="flex items-center gap-3">
            <Trophy className="w-7 h-7 text-[#F5C75E]" />
            <div>
              <p className="text-xs font-medium text-amber-600 dark:text-[#F5C75E]">Fim da Partida</p>
              <h3 className="text-2xl font-bold text-slate-900 dark:text-[#F7F4EE]">
                Classificação Final
              </h3>
            </div>
          </div>

          <div className="space-y-2.5">
            {sortedFinal.map((p, idx) => (
              <div
                key={p.name}
                className={`flex items-center justify-between px-4 py-3.5 rounded-xl ${
                  idx === 0
                    ? 'bg-[#F5C75E]/15 border border-[#F5C75E]/40'
                    : 'bg-slate-100 dark:bg-[#1B1B2E]'
                }`}
              >
                <span className="font-semibold text-slate-900 dark:text-[#F7F4EE]">
                  {idx + 1}. {p.name}
                </span>
                <span className="font-mono tabular-nums font-bold text-amber-700 dark:text-[#F5C75E]">
                  {p.score} pts
                </span>
              </div>
            ))}
          </div>

          {subMode === 'bot' && (() => {
            const pScore = players[0]?.score ?? 0;
            const bScore = players[1]?.score ?? 0;
            const pEntries = matchHistory.flatMap((h) => h.turns[0]?.details || []);
            const bEntries = matchHistory.flatMap((h) => h.turns[1]?.details || []);
            const pValid = pEntries.filter((e) => e.isValid || e.points > 0).length;
            const bValid = bEntries.filter((e) => e.isValid || e.points > 0).length;
            const pUnique = pEntries.filter((e) => (e.isValid || e.points > 0) && !e.isDuplicate).length;
            const bUnique = bEntries.filter((e) => (e.isValid || e.points > 0) && !e.isDuplicate).length;
            const dups = pEntries.filter((e) => e.isDuplicate).length;
            const delta = pScore - bScore;
            return (
              <div className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-slate-900 dark:text-white">
                    Comparação Directa · {getBotDifficultyLabel(botDifficulty)}
                  </span>
                  <span className="font-mono font-bold text-amber-600 dark:text-[#F5C75E]">
                    {delta > 0 ? `+${delta} pts para ti` : delta < 0 ? `${delta} pts` : 'Empate'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-3 space-y-1">
                    <p className="font-bold text-slate-900 dark:text-white truncate">{players[0]?.name || 'Tu'}</p>
                    <p className="font-mono text-lg font-extrabold text-amber-600 dark:text-[#F5C75E] tabular-nums">
                      {pScore} pts
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-[#AAA8BB] tabular-nums">
                      {pValid} válidas · {pUnique} únicas · {dups} repetidas
                    </p>
                  </div>
                  <div className="rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-3 space-y-1">
                    <p className="font-bold text-slate-900 dark:text-white truncate">{players[1]?.name || 'Kamba Bot'}</p>
                    <p className="font-mono text-lg font-extrabold text-[#7C5CFF] dark:text-[#C4B5FD] tabular-nums">
                      {bScore} pts
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-[#AAA8BB] tabular-nums">
                      {bValid} válidas · {bUnique} únicas · {dups} repetidas
                    </p>
                  </div>
                </div>
                <p className="text-xs text-slate-700 dark:text-amber-100 leading-snug">
                  “
                  {getBotPostMatchComment({
                    botPersonality,
                    botDifficulty,
                    playerScore: pScore,
                    botScore: bScore,
                  })}
                  ”
                </p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-[#AAA8BB]">
                  Histórico vs Kamba Bot: {botStats.wins}V · {botStats.losses}D · {botStats.draws}E · Melhor série {botStats.bestWinStreak}
                </p>
              </div>
            );
          })()}

          {engineRoundResults.length > 0 && (
            <MatchAwardsGrid
              awards={computeMatchAwards(
                players.map((p, idx) => ({
                  id: subMode === 'bot' ? (idx === 0 ? 'human' : 'bot') : `p-${idx}`,
                  token: `p-${idx}`,
                  uid: null,
                  name: p.name,
                  country: 'AO',
                  score: p.score,
                  lives: 3,
                  team: null,
                  isHost: idx === 0,
                  isConnected: true,
                  isReady: true,
                  isEliminated: false,
                  hasSubmitted: true,
                  lastActiveAt: Date.now(),
                })),
                engineRoundResults,
              )}
            />
          )}

          {subMode === 'bot' && (botAnalysis || botAnalysisLoading) && (
            <div className="rounded-xl bg-[#7C5CFF]/10 border border-[#7C5CFF]/35 p-4 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-[#7C5CFF] dark:text-[#C4B5FD] flex items-center gap-1.5">
                  <Bot className="w-4 h-4" />
                  Análise Comparativa IA vs Jogador
                </span>
                {botAnalysis && (
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white/70 dark:bg-[#09090F] text-[#D97706] dark:text-[#F5C75E]">
                    {botAnalysis.difficultyRating} · {botAnalysis.source === 'gemini' ? 'Gemini' : 'Motor Táctico'}
                  </span>
                )}
              </div>
              {botAnalysisLoading && !botAnalysis ? (
                <p className="text-slate-600 dark:text-[#AAA8BB]">A comparar desempenho contra o Bot...</p>
              ) : botAnalysis ? (
                <div className="space-y-1.5">
                  <p className="font-bold text-slate-900 dark:text-white">{botAnalysis.headline}</p>
                  <p className="text-slate-700 dark:text-[#F7F4EE] leading-relaxed">
                    {botAnalysis.comparisonSummary}
                  </p>
                  <p className="text-slate-600 dark:text-[#AAA8BB]">{botAnalysis.botAdaptation}</p>
                  <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                    Dica táctica: {botAnalysis.tacticalTip}
                  </p>
                </div>
              ) : null}
            </div>
          )}

          {matchDebrief && (
            <div className="rounded-xl bg-[#7C5CFF]/10 border border-[#7C5CFF]/35 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#7C5CFF] dark:text-[#A78BFA] flex items-center gap-1.5">
                  <Brain className="w-4 h-4" />
                  {matchDebrief.headline}
                </span>
                <span className="font-mono text-[11px] text-amber-600 dark:text-[#F5C75E]">
                  Próximo foco: {matchDebrief.focusArea}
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

          <ScoreboardTable
            players={localScoreboardPlayers}
            rounds={localScoreboardRounds}
            categories={activeCategories}
            exportId={subMode}
            title="Tabelado Final da Partida"
          />

          {matchHistory.length > 0 && (
            <details className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/10 p-4 text-xs">
              <summary className="cursor-pointer font-bold text-slate-900 dark:text-[#F7F4EE]">
                Histórico de Rondas da Partida ({matchHistory.length})
              </summary>
              <div className="mt-3 space-y-2 max-h-56 overflow-y-auto pr-1">
                {matchHistory.map((h) => (
                  <div
                    key={h.round}
                    className="rounded-lg bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-2.5 flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="font-semibold text-slate-900 dark:text-[#F7F4EE]">
                      Ronda {h.round} · Letra <span className="text-[#D97706] dark:text-[#F5C75E]">{h.letter}</span>
                    </span>
                    <span className="font-mono text-slate-600 dark:text-[#AAA8BB]">
                      {h.turns.map((t) => `${t.name}: +${t.gained}`).join(' | ')}
                    </span>
                  </div>
                ))}
              </div>
            </details>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={debriefLoading}
              onClick={() => void handleRequestMatchDebrief()}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#7C5CFF]/15 border border-[#7C5CFF]/40 text-xs font-semibold text-slate-900 dark:text-white hover:bg-[#7C5CFF]/25 disabled:opacity-50 cursor-pointer min-h-[44px]"
            >
              <Brain className="w-4 h-4 text-[#7C5CFF]" />
              {debriefLoading ? 'A analisar partida...' : 'Análise Pós-Partida IA'}
            </button>
            <button
              onClick={() =>
                downloadShareResultCard({
                  modeLabel: subMode === 'training' ? 'Coach IA Ultra' : 'Modo Local',
                  standings: sortedFinal,
                  roundCount: round,
                  inviteUrl,
                  mvpName: sortedFinal[0]?.name,
                  mvpReason: `${sortedFinal[0]?.score ?? 0} pts em ${round} ronda(s)`,
                })
              }
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/15 text-xs font-semibold text-slate-900 dark:text-white hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer min-h-[44px]"
            >
              <Download className="w-4 h-4 text-[#F5C75E]" />
              Descarregar Cartão
            </button>
            <a
              href={whatsappShareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 min-h-[44px]"
            >
              <Share2 className="w-4 h-4" />
              Partilhar no WhatsApp
            </a>
            <button
              onClick={() => setScreen('setup')}
              className="ml-auto inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] cursor-pointer min-h-[44px]"
            >
              <RotateCcw className="w-4 h-4" />
              Nova Partida
            </button>
          </div>
        </div>
      )}

      <MediaManagerModal
        open={showMediaManager}
        onClose={() => setShowMediaManager(false)}
        media={studioMedia}
        myName={players[turn]?.name || defaultPlayerName || 'Jogador'}
        localOnly
        title="Gestor do Estúdio Local"
      />
    </div>
  );
};
