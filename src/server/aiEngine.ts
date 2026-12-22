import crypto from 'node:crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AIAdaptiveDrill,
  AIChallenge,
  AICoachHintResponse,
  AIMatchDebrief,
  AIValidationItem,
  AIWordExplanation,
  BotDifficulty,
  BotMatchMemory,
  BotPerformanceAnalysis,
  BotPersonalityId,
  BotRoundResponse,
  CoachPersonality,
  GameMode,
  LanguageCode,
  PlayerAssistantResponse,
} from '../shared/gameTypes.ts';
import {
  MODE_PRESETS,
  generateDeterministicBotAnalysis,
  generateDeterministicBotAnswers,
  normalizeWord,
  resolveDefaultBotPersonality,
} from '../shared/gameEngine.ts';

export class AIConfigError extends Error {
  public readonly statusCode = 503;
  public readonly code = 'AI_KEY_MISSING';
  constructor(message = 'GEMINI_API_KEY não está configurada no servidor (Settings > Secrets).') {
    super(message);
    this.name = 'AIConfigError';
  }
}

export class AIUpstreamError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  constructor(message: string, statusCode = 503, code = 'AI_UNAVAILABLE') {
    super(message);
    this.name = 'AIUpstreamError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const MAX_CACHE_ENTRIES = 200;
const responseCache = new Map<string, CacheEntry>();
const inflightRequests = new Map<string, Promise<unknown>>();

const telemetry = {
  totalRequests: 0,
  cacheHits: 0,
  dedupHits: 0,
  upstreamCalls: 0,
  fallbackCalls: 0,
  budgetBlocked: 0,
  errors429: 0,
  errors503: 0,
  otherErrors: 0,
  lastLatencyMs: 0,
};

const minuteCallTimestamps: number[] = [];
let dayBucketKey = new Date().toISOString().slice(0, 10);
let dayCallCount = 0;

function getAiLimits() {
  const minuteEnv = Number(process.env.AI_MAX_CALLS_PER_MINUTE);
  const dayEnv = Number(process.env.AI_MAX_CALLS_PER_DAY);
  return {
    minuteLimit: Number.isFinite(minuteEnv) && minuteEnv > 0 ? Math.floor(minuteEnv) : 90,
    dayLimit: Number.isFinite(dayEnv) && dayEnv > 0 ? Math.floor(dayEnv) : 2500,
  };
}

function pruneAndSyncBudget(now: number): void {
  const cutoff = now - 60_000;
  while (minuteCallTimestamps.length > 0 && minuteCallTimestamps[0] < cutoff) {
    minuteCallTimestamps.shift();
  }
  const todayKey = new Date(now).toISOString().slice(0, 10);
  if (todayKey !== dayBucketKey) {
    dayBucketKey = todayKey;
    dayCallCount = 0;
  }
}

function consumeAiBudgetOrThrow(): void {
  const now = Date.now();
  pruneAndSyncBudget(now);
  const { minuteLimit, dayLimit } = getAiLimits();
  if (minuteCallTimestamps.length >= minuteLimit || dayCallCount >= dayLimit) {
    telemetry.budgetBlocked += 1;
    throw new AIUpstreamError(
      'Limite de consumo da IA temporariamente atingido. Os modos offline e cache continuam disponíveis.',
      429,
      'AI_BUDGET_REACHED',
    );
  }
  minuteCallTimestamps.push(now);
  dayCallCount += 1;
}

export function getAiTelemetry() {
  pruneAndSyncBudget(Date.now());
  const { minuteLimit, dayLimit } = getAiLimits();
  return {
    ...telemetry,
    cacheSize: responseCache.size,
    budget: {
      minuteUsed: minuteCallTimestamps.length,
      minuteLimit,
      dayUsed: dayCallCount,
      dayLimit,
    },
  };
}

function makeCacheKey(namespace: string, payload: unknown): string {
  const digest = crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex')
    .slice(0, 24);
  return `${namespace}:${digest}`;
}

function getCached<T>(key: string): T | null {
  const entry = responseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    responseCache.delete(key);
    return null;
  }
  // Refresh LRU ordering
  responseCache.delete(key);
  responseCache.set(key, entry);
  return entry.value as T;
}

function setCached(key: string, value: unknown, ttlMs: number): void {
  if (responseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = responseCache.keys().next().value;
    if (oldestKey) responseCache.delete(oldestKey);
  }
  responseCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

export function isAiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return false;
  const lower = apiKey.toLowerCase();
  if (lower.includes('my_gemini_api_key') || lower.includes('changeme') || /<[^>]+>/.test(apiKey)) {
    return false;
  }
  return true;
}

function getAiClient(): GoogleGenAI {
  if (!isAiConfigured()) {
    throw new AIConfigError();
  }
  const apiKey = process.env.GEMINI_API_KEY!.trim();
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      timeout: 15_000,
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function runCachedAiCall<T>(
  namespace: string,
  payload: unknown,
  ttlMs: number,
  runner: (ai: GoogleGenAI) => Promise<T>,
  fallbackRunner?: (ai: GoogleGenAI) => Promise<T>,
): Promise<T> {
  telemetry.totalRequests += 1;
  // Validate key before checking cache so missing-key environments still deterministically report AIConfigError
  const ai = getAiClient();

  const key = makeCacheKey(namespace, payload);
  const cached = getCached<T>(key);
  if (cached !== null) {
    telemetry.cacheHits += 1;
    return cached;
  }

  const inflight = inflightRequests.get(key);
  if (inflight) {
    telemetry.dedupHits += 1;
    return inflight as Promise<T>;
  }

  // Enforce global per-minute/per-day budget only for new upstream calls (cache & dedup remain free)
  consumeAiBudgetOrThrow();

  const promise = (async () => {
    const start = Date.now();
    try {
      const result = await withAiRetry(() => runner(ai), fallbackRunner ? () => fallbackRunner(ai) : undefined);
      telemetry.lastLatencyMs = Date.now() - start;
      setCached(key, result, ttlMs);
      return result;
    } finally {
      inflightRequests.delete(key);
    }
  })();

  inflightRequests.set(key, promise);
  return promise;
}

async function withAiRetry<T>(
  fn: () => Promise<T>,
  liteFallbackFn?: () => Promise<T>,
): Promise<T> {
  const baseDelays = [350, 950];
  let lastError: unknown;
  for (let attempt = 0; attempt <= baseDelays.length; attempt++) {
    try {
      telemetry.upstreamCalls += 1;
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isDailyQuota = msg.includes('PerDay') || msg.includes('FreeTier');
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED');
      if (isDailyQuota || !isTransient || attempt === baseDelays.length) break;
      const jitter = Math.floor(Math.random() * 180);
      await new Promise((r) => setTimeout(r, baseDelays[attempt] + jitter));
    }
  }

  const rawMsg = lastError instanceof Error ? lastError.message : String(lastError);
  if (
    liteFallbackFn &&
    (rawMsg.includes('503') ||
      rawMsg.includes('UNAVAILABLE') ||
      rawMsg.includes('429') ||
      rawMsg.includes('RESOURCE_EXHAUSTED'))
  ) {
    try {
      telemetry.fallbackCalls += 1;
      return await liteFallbackFn();
    } catch (fallbackErr) {
      lastError = fallbackErr;
    }
  }

  const raw = lastError instanceof Error ? lastError.message : String(lastError);
  if (raw.includes('503') || raw.includes('UNAVAILABLE')) {
    telemetry.errors503 += 1;
    throw new AIUpstreamError(
      'O motor de IA está temporariamente sobrecarregado. Tenta novamente em alguns segundos.',
      503,
      'AI_OVERLOADED',
    );
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    telemetry.errors429 += 1;
    throw new AIUpstreamError(
      'Limite temporário de pedidos à IA atingido. Aguarda alguns segundos.',
      429,
      'AI_RATE_LIMITED',
    );
  }
  if (
    raw.includes('504') ||
    raw.includes('DEADLINE_EXCEEDED') ||
    raw.toLowerCase().includes('timeout') ||
    raw.toLowerCase().includes('abort')
  ) {
    telemetry.otherErrors += 1;
    throw new AIUpstreamError(
      'Tempo limite excedido ao contactar o motor de IA. O jogo continua disponível sem IA.',
      504,
      'AI_TIMEOUT',
    );
  }
  telemetry.otherErrors += 1;
  throw lastError instanceof Error ? lastError : new Error(raw);
}

const LANG_NAMES: Record<LanguageCode, string> = {
  'pt-AO': 'Portuguese (with Angolan cultural context prioritized)',
  en: 'English',
  fr: 'French',
};

const PERSONALITY_PROMPTS: Record<CoachPersonality, string> = {
  encouraging: 'Be warm, encouraging, and motivating like an elite word-game coach.',
  strict: 'Be concise, demanding, and focused on competitive precision and edge cases.',
  angolan_mentor: 'Adopt a friendly, proud Angolan cultural mentor tone using clear Portuguese/international references.',
};

export async function aiSuggestCategories(params: {
  theme: string;
  language: LanguageCode;
  count?: number;
}): Promise<string[]> {
  const count = Math.min(12, Math.max(4, params.count ?? 8));
  return runCachedAiCall(
    'suggest_categories',
    { theme: params.theme.toLowerCase(), language: params.language, count },
    10 * 60_000,
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Generate ${count} creative, clear, single-line STOP/Scattergories game categories for the theme "${params.theme}" in ${LANG_NAMES[params.language]}. Keep each category concise (1 to 4 words).`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              categories: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['categories'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as { categories?: string[] };
      return Array.isArray(parsed.categories) ? parsed.categories.slice(0, count) : [];
    },
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `Generate ${count} clear STOP word game categories for "${params.theme}" in ${LANG_NAMES[params.language]}.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              categories: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: ['categories'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as { categories?: string[] };
      return Array.isArray(parsed.categories) ? parsed.categories.slice(0, count) : [];
    },
  );
}

export async function aiValidateRound(params: {
  letter: string;
  language: LanguageCode;
  entries: Array<{ category: string; answer: string }>;
}): Promise<AIValidationItem[]> {
  const filtered = params.entries.filter((e) => e.answer.trim().length > 0).slice(0, 48);
  if (filtered.length === 0) return [];

  return runCachedAiCall(
    'validate_round',
    { letter: params.letter.toUpperCase(), language: params.language, entries: filtered },
    5 * 60_000,
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are the AI Game Engine assistant for ULEVO STOP (${LANG_NAMES[params.language]}). Evaluate whether each player answer is a plausible, real-world fit for its category AND starts with the letter "${params.letter}". Accept Angolan provinces, municipalities, dishes (like Funje, Muamba, Mufete, Calulu), musicians, slang, and international terms accurately. Flag gibberish, random keyboard mashing, or off-letter answers as suspicious. Keep explanations brief (max 14 words) in ${LANG_NAMES[params.language]}.\nEntries: ${JSON.stringify(filtered)}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              evaluations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    answer: { type: Type.STRING },
                    isValid: { type: Type.BOOLEAN },
                    suspicious: { type: Type.BOOLEAN },
                    confidence: { type: Type.NUMBER },
                    explanation: { type: Type.STRING },
                  },
                  required: ['category', 'answer', 'isValid', 'suspicious', 'confidence', 'explanation'],
                },
              },
            },
            required: ['evaluations'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        evaluations?: AIValidationItem[];
      };
      return Array.isArray(parsed.evaluations) ? parsed.evaluations : [];
    },
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `Validate STOP game answers starting with "${params.letter}" in ${LANG_NAMES[params.language]}. Flag gibberish/off-letter as suspicious. Entries: ${JSON.stringify(filtered)}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              evaluations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    answer: { type: Type.STRING },
                    isValid: { type: Type.BOOLEAN },
                    suspicious: { type: Type.BOOLEAN },
                    confidence: { type: Type.NUMBER },
                    explanation: { type: Type.STRING },
                  },
                  required: ['category', 'answer', 'isValid', 'suspicious', 'confidence', 'explanation'],
                },
              },
            },
            required: ['evaluations'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        evaluations?: AIValidationItem[];
      };
      return Array.isArray(parsed.evaluations) ? parsed.evaluations : [];
    },
  );
}

export async function aiGenerateChallenge(params: {
  language: LanguageCode;
  focus?: string;
}): Promise<AIChallenge> {
  const focus = params.focus || 'Cultura de Angola e Conhecimento Geral';
  return runCachedAiCall(
    'generate_challenge',
    { language: params.language, focus: focus.toLowerCase() },
    15 * 60_000,
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Create a themed daily STOP word game challenge in ${LANG_NAMES[params.language]} focused on "${focus}". Provide a catchy title, short subtitle, theme label, 8 concise categories, recommendedDuration (45, 60, or 90), and an optional suggestedLetter (A-V).`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subtitle: { type: Type.STRING },
              theme: { type: Type.STRING },
              categories: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              recommendedDuration: { type: Type.INTEGER },
              suggestedLetter: { type: Type.STRING },
            },
            required: ['title', 'subtitle', 'theme', 'categories', 'recommendedDuration'],
          },
        },
      });
      return JSON.parse((response.text ?? '{}').trim()) as AIChallenge;
    },
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `Create a themed STOP word game challenge in ${LANG_NAMES[params.language]} focused on "${focus}" with title, subtitle, theme, 8 categories, recommendedDuration (60), suggestedLetter.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              subtitle: { type: Type.STRING },
              theme: { type: Type.STRING },
              categories: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendedDuration: { type: Type.INTEGER },
              suggestedLetter: { type: Type.STRING },
            },
            required: ['title', 'subtitle', 'theme', 'categories', 'recommendedDuration'],
          },
        },
      });
      return JSON.parse((response.text ?? '{}').trim()) as AIChallenge;
    },
  );
}

export async function aiModerateText(text: string): Promise<{
  allowed: boolean;
  reason: string;
}> {
  return runCachedAiCall(
    'moderate_text',
    { text: text.slice(0, 300).toLowerCase() },
    10 * 60_000,
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Check if this player chat message or custom category contains severe hate speech, slurs, harassment, or explicit abuse. Normal friendly banter or sports rivalry is allowed. Text: "${text.slice(0, 300)}"`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              allowed: { type: Type.BOOLEAN },
              reason: { type: Type.STRING },
            },
            required: ['allowed', 'reason'],
          },
        },
      });
      return JSON.parse((response.text ?? '{"allowed":true,"reason":"ok"}').trim()) as {
        allowed: boolean;
        reason: string;
      };
    },
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `Check if this STOP game text contains severe hate speech, slurs, harassment, or explicit abuse: "${text.slice(0, 300)}"`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              allowed: { type: Type.BOOLEAN },
              reason: { type: Type.STRING },
            },
            required: ['allowed', 'reason'],
          },
        },
      });
      return JSON.parse((response.text ?? '{"allowed":true,"reason":"ok"}').trim()) as {
        allowed: boolean;
        reason: string;
      };
    },
  );
}

export async function aiCoachHint(params: {
  category: string;
  letter: string;
  language: LanguageCode;
  personality?: CoachPersonality;
}): Promise<AICoachHintResponse> {
  const personality = params.personality || 'angolan_mentor';
  return runCachedAiCall(
    'coach_hint',
    {
      category: params.category.toLowerCase(),
      letter: params.letter.toUpperCase(),
      language: params.language,
      personality,
    },
    20 * 60_000,
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are the ULEVO STOP Ultra Coach (${LANG_NAMES[params.language]}). ${PERSONALITY_PROMPTS[personality]} Give a subtle, educational clue for category "${params.category}" starting with letter "${params.letter}". CRITICAL RULE: NEVER reveal or write the actual target answer word directly in the clue! Give a thinking angle or context instead (max 22 words per field).`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              clue: { type: Type.STRING },
              strategyTip: { type: Type.STRING },
              exampleAngle: { type: Type.STRING },
            },
            required: ['clue', 'strategyTip', 'exampleAngle'],
          },
        },
      });
      return JSON.parse((response.text ?? '{}').trim()) as AICoachHintResponse;
    },
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `ULEVO STOP Coach (${LANG_NAMES[params.language]}). Give a non-spoiler educational clue for category "${params.category}" and letter "${params.letter}" without revealing the answer.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              clue: { type: Type.STRING },
              strategyTip: { type: Type.STRING },
              exampleAngle: { type: Type.STRING },
            },
            required: ['clue', 'strategyTip', 'exampleAngle'],
          },
        },
      });
      return JSON.parse((response.text ?? '{}').trim()) as AICoachHintResponse;
    },
  );
}

export async function aiExplainWord(params: {
  word: string;
  category: string;
  letter: string;
  language: LanguageCode;
  personality?: CoachPersonality;
}): Promise<AIWordExplanation> {
  const personality = params.personality || 'angolan_mentor';
  return runCachedAiCall(
    'explain_word',
    {
      word: params.word.toLowerCase(),
      category: params.category.toLowerCase(),
      letter: params.letter.toUpperCase(),
      language: params.language,
      personality,
    },
    30 * 60_000,
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are the ULEVO STOP Ultra Coach (${LANG_NAMES[params.language]}). ${PERSONALITY_PROMPTS[personality]} Explain the answer "${params.word}" for category "${params.category}" and drawn letter "${params.letter}". Include a concise definition, whether it validly fits, any Angolan/international cultural note, and a vocabulary tip.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              word: { type: Type.STRING },
              category: { type: Type.STRING },
              fitsCategory: { type: Type.BOOLEAN },
              meaning: { type: Type.STRING },
              culturalNote: { type: Type.STRING },
              learningTip: { type: Type.STRING },
            },
            required: ['word', 'category', 'fitsCategory', 'meaning', 'culturalNote', 'learningTip'],
          },
        },
      });
      return JSON.parse((response.text ?? '{}').trim()) as AIWordExplanation;
    },
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `ULEVO STOP Coach (${LANG_NAMES[params.language]}). Briefly explain "${params.word}" for category "${params.category}" and letter "${params.letter}".`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              word: { type: Type.STRING },
              category: { type: Type.STRING },
              fitsCategory: { type: Type.BOOLEAN },
              meaning: { type: Type.STRING },
              culturalNote: { type: Type.STRING },
              learningTip: { type: Type.STRING },
            },
            required: ['word', 'category', 'fitsCategory', 'meaning', 'culturalNote', 'learningTip'],
          },
        },
      });
      return JSON.parse((response.text ?? '{}').trim()) as AIWordExplanation;
    },
  );
}

export async function aiAdaptiveTraining(params: {
  weakCategories: string[];
  recentAccuracy: number;
  language: LanguageCode;
  personality?: CoachPersonality;
}): Promise<AIAdaptiveDrill> {
  const personality = params.personality || 'angolan_mentor';
  const bucketAccuracy = Math.round(params.recentAccuracy / 10) * 10;
  return runCachedAiCall(
    'adaptive_training',
    {
      weakCategories: params.weakCategories.slice(0, 6),
      bucketAccuracy,
      language: params.language,
      personality,
    },
    10 * 60_000,
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are the ULEVO STOP Ultra Coach (${LANG_NAMES[params.language]}). ${PERSONALITY_PROMPTS[personality]} Design an adaptive solo drill for a player whose recent accuracy is ${params.recentAccuracy}% and whose weaker categories are: ${JSON.stringify(params.weakCategories.slice(0, 6))}. Choose recommendedDifficulty ("casual", "standard", or "pro"), 6 tailored categories, 1 fair targetLetter (A-V), and a short motivating coachNote.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              focusLabel: { type: Type.STRING },
              recommendedDifficulty: { type: Type.STRING },
              categories: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              targetLetter: { type: Type.STRING },
              coachNote: { type: Type.STRING },
            },
            required: ['focusLabel', 'recommendedDifficulty', 'categories', 'targetLetter', 'coachNote'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as AIAdaptiveDrill;
      if (!['casual', 'standard', 'pro'].includes(parsed.recommendedDifficulty)) {
        parsed.recommendedDifficulty = params.recentAccuracy >= 75 ? 'pro' : 'standard';
      }
      return parsed;
    },
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `ULEVO STOP Coach (${LANG_NAMES[params.language]}). Design an adaptive solo drill (recommendedDifficulty: casual|standard|pro, 6 categories, 1 targetLetter A-V, coachNote) for accuracy ${params.recentAccuracy}% and categories ${JSON.stringify(params.weakCategories.slice(0, 6))}.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              focusLabel: { type: Type.STRING },
              recommendedDifficulty: { type: Type.STRING },
              categories: { type: Type.ARRAY, items: { type: Type.STRING } },
              targetLetter: { type: Type.STRING },
              coachNote: { type: Type.STRING },
            },
            required: ['focusLabel', 'recommendedDifficulty', 'categories', 'targetLetter', 'coachNote'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as AIAdaptiveDrill;
      if (!['casual', 'standard', 'pro'].includes(parsed.recommendedDifficulty)) {
        parsed.recommendedDifficulty = params.recentAccuracy >= 75 ? 'pro' : 'standard';
      }
      return parsed;
    },
  );
}

const SAFE_RECOMMENDED_MODES: GameMode[] = [
  'classic',
  'lightning',
  'survival',
  'duel',
  'quick_duel',
  'daily_challenge',
  'marathon',
  'national_championship',
  'world_cup',
  'training',
];

export async function aiMatchDebrief(params: {
  mode: GameMode;
  score: number;
  roundCount: number;
  strongCategories: string[];
  weakCategories: string[];
  didWin: boolean;
  language: LanguageCode;
  personality?: CoachPersonality;
}): Promise<AIMatchDebrief> {
  const personality = params.personality || 'angolan_mentor';
  const scoreBucket = Math.round(Math.max(0, params.score) / 25) * 25;
  return runCachedAiCall(
    'match_debrief',
    {
      mode: params.mode,
      scoreBucket,
      roundCount: Math.max(1, params.roundCount),
      strongCategories: params.strongCategories.slice(0, 4),
      weakCategories: params.weakCategories.slice(0, 4),
      didWin: params.didWin,
      language: params.language,
      personality,
    },
    10 * 60_000,
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are the ULEVO STOP Ultra Coach (${LANG_NAMES[params.language]}). ${PERSONALITY_PROMPTS[personality]} Summarize a completed STOP match: mode="${params.mode}", score=${params.score}, rounds=${params.roundCount}, won=${params.didWin}, strongCategories=${JSON.stringify(params.strongCategories.slice(0, 4))}, weakCategories=${JSON.stringify(params.weakCategories.slice(0, 4))}. Return a crisp motivating headline (max 9 words), 2 concrete strengths, 1 focusArea to improve, 1 recommendedMode from ${JSON.stringify(SAFE_RECOMMENDED_MODES)}, and a short actionable coachSummary (max 35 words).`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              focusArea: { type: Type.STRING },
              recommendedMode: { type: Type.STRING },
              coachSummary: { type: Type.STRING },
            },
            required: ['headline', 'strengths', 'focusArea', 'recommendedMode', 'coachSummary'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as AIMatchDebrief;
      if (!SAFE_RECOMMENDED_MODES.includes(parsed.recommendedMode)) {
        parsed.recommendedMode = params.didWin ? 'national_championship' : 'training';
      }
      parsed.strengths = Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 3) : [];
      return parsed;
    },
    async (ai) => {
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: `ULEVO STOP Coach (${LANG_NAMES[params.language]}). Give a concise post-match debrief for mode "${params.mode}", score ${params.score}, rounds ${params.roundCount}, won=${params.didWin}.`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING },
              strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
              focusArea: { type: Type.STRING },
              recommendedMode: { type: Type.STRING },
              coachSummary: { type: Type.STRING },
            },
            required: ['headline', 'strengths', 'focusArea', 'recommendedMode', 'coachSummary'],
          },
        },
      });
      const parsed = JSON.parse((response.text ?? '{}').trim()) as AIMatchDebrief;
      if (!SAFE_RECOMMENDED_MODES.includes(parsed.recommendedMode)) {
        parsed.recommendedMode = params.didWin ? 'national_championship' : 'training';
      }
      parsed.strengths = Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 3) : [];
      return parsed;
    },
  );
}

export async function aiGenerateBotRound(params: {
  letter: string;
  categories: string[];
  language: LanguageCode;
  botDifficulty: BotDifficulty;
  botPersonality?: BotPersonalityId;
  matchMemory?: BotMatchMemory;
}): Promise<BotRoundResponse> {
  const baseline = generateDeterministicBotAnswers(params);
  const letter = baseline.letter;
  const normalizedLetter = normalizeWord(letter);
  const personaMeta = resolveDefaultBotPersonality(params.botDifficulty, params.botPersonality);
  const avoidWords = (params.matchMemory?.previousBotWords || []).slice(-30);
  const avoidSet = new Set(avoidWords.map((w) => normalizeWord(w)).filter(Boolean));
  const scoreDiff = (params.matchMemory?.playerScore || 0) - (params.matchMemory?.botScore || 0);

  // If Gemini is not configured, seamlessly return the deterministic lexicon bot
  if (!isAiConfigured()) {
    return baseline;
  }

  try {
    const geminiResult = await runCachedAiCall(
      'bot_round',
      {
        letter,
        categories: params.categories.slice(0, 12),
        language: params.language,
        botDifficulty: params.botDifficulty,
        botPersonality: personaMeta.id,
        round: params.matchMemory?.round || 1,
        avoidHash: avoidWords.slice(0, 12).join(','),
      },
      10 * 60_000,
      async (ai) => {
        const fillRule =
          params.botDifficulty === 'casual'
            ? 'Leave 35-45% of answers empty ("") and pick simple common words.'
            : params.botDifficulty === 'standard'
              ? 'Leave 15-25% of answers empty ("") and pick solid accurate words.'
              : 'Fill 95-100% of answers with clever, rare, accurate high-scoring words.';
        const personaFlavor =
          personaMeta.id === 'professor_angola'
            ? 'Favor Angolan, Lusophone, or authentic global geographical/cultural answers where natural.'
            : personaMeta.id === 'palanca_grandmaster'
              ? 'Favor rare, competitive answers unlikely to collide with human picks.'
              : personaMeta.id === 'luanda_tactician'
                ? 'Balance speed and reliable accuracy.'
                : 'Keep answers friendly and straightforward.';
        const avoidClause =
          avoidWords.length > 0
            ? `Do NOT repeat any word from this match memory list: ${JSON.stringify(avoidWords)}.`
            : '';
        const pacingClause =
          scoreDiff > 15
            ? 'You are trailing in match score, so prioritize strong unique scoring answers.'
            : '';
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `You are playing STOP / Adedonha in ${LANG_NAMES[params.language]} as "${personaMeta.name}" (${params.botDifficulty}). Letter="${letter}". Categories=${JSON.stringify(params.categories.slice(0, 12))}. ${fillRule} ${personaFlavor} ${avoidClause} ${pacingClause} Every non-empty answer MUST start with "${letter}" (or its accented equivalent) and genuinely fit the category. Return JSON with array items: { category, answer }.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: { type: Type.STRING },
                      answer: { type: Type.STRING },
                    },
                    required: ['category', 'answer'],
                  },
                },
              },
              required: ['items'],
            },
          },
        });
        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          items?: Array<{ category: string; answer: string }>;
        };
        const outAnswers: Record<string, string> = {};
        for (const cat of params.categories) {
          const match = (parsed.items || []).find(
            (i) => normalizeWord(i.category) === normalizeWord(cat),
          );
          const candidate = (match?.answer || '').trim();
          if (
            candidate &&
            normalizeWord(candidate).startsWith(normalizedLetter) &&
            !avoidSet.has(normalizeWord(candidate))
          ) {
            outAnswers[cat] = candidate.slice(0, 48);
          } else {
            outAnswers[cat] = baseline.answers[cat] || '';
          }
        }
        return {
          ...baseline,
          answers: outAnswers,
          source: 'gemini' as const,
        };
      },
      async (ai) => {
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: `STOP game opponent "${personaMeta.name}" (${params.botDifficulty}) in ${LANG_NAMES[params.language]}. Letter="${letter}". Categories=${JSON.stringify(params.categories.slice(0, 12))}. Return JSON items [{category, answer}]. Non-empty answers must start with "${letter}".`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                items: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: { type: Type.STRING },
                      answer: { type: Type.STRING },
                    },
                    required: ['category', 'answer'],
                  },
                },
              },
              required: ['items'],
            },
          },
        });
        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          items?: Array<{ category: string; answer: string }>;
        };
        const outAnswers: Record<string, string> = {};
        for (const cat of params.categories) {
          const match = (parsed.items || []).find(
            (i) => normalizeWord(i.category) === normalizeWord(cat),
          );
          const candidate = (match?.answer || '').trim();
          if (
            candidate &&
            normalizeWord(candidate).startsWith(normalizedLetter) &&
            !avoidSet.has(normalizeWord(candidate))
          ) {
            outAnswers[cat] = candidate.slice(0, 48);
          } else {
            outAnswers[cat] = baseline.answers[cat] || '';
          }
        }
        return {
          ...baseline,
          answers: outAnswers,
          source: 'gemini' as const,
        };
      },
    );
    return geminiResult;
  } catch {
    return baseline;
  }
}

export async function aiAnalyzeBotMatch(params: {
  language: LanguageCode;
  botDifficulty: BotDifficulty;
  botPersonality: BotPersonalityId;
  playerScore: number;
  botScore: number;
  roundsPlayed: number;
  strongCategories: string[];
  weakCategories: string[];
}): Promise<BotPerformanceAnalysis> {
  const baseline = generateDeterministicBotAnalysis(params);
  if (!isAiConfigured()) {
    return baseline;
  }
  const persona = resolveDefaultBotPersonality(params.botDifficulty, params.botPersonality);
  try {
    return await runCachedAiCall(
      'bot_analysis',
      {
        language: params.language,
        botDifficulty: params.botDifficulty,
        botPersonality: persona.id,
        playerScore: params.playerScore,
        botScore: params.botScore,
        roundsPlayed: params.roundsPlayed,
      },
      10 * 60_000,
      async (ai) => {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Analyze a finished ULEVO STOP duel against AI bot "${persona.name}" (${params.botDifficulty}) in ${LANG_NAMES[params.language]}. Human score=${params.playerScore}, Bot score=${params.botScore}, Rounds=${params.roundsPlayed}, Strong categories=${JSON.stringify(params.strongCategories)}, Weak categories=${JSON.stringify(params.weakCategories)}. Return concise competitive JSON { headline, comparisonSummary, botAdaptation, playerStrengths, tacticalTip, difficultyRating }.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                headline: { type: Type.STRING },
                comparisonSummary: { type: Type.STRING },
                botAdaptation: { type: Type.STRING },
                playerStrengths: { type: Type.ARRAY, items: { type: Type.STRING } },
                tacticalTip: { type: Type.STRING },
                difficultyRating: { type: Type.STRING },
              },
              required: [
                'headline',
                'comparisonSummary',
                'botAdaptation',
                'playerStrengths',
                'tacticalTip',
                'difficultyRating',
              ],
            },
          },
        });
        const parsed = JSON.parse((response.text ?? '{}').trim()) as Partial<BotPerformanceAnalysis>;
        return {
          headline: (parsed.headline || baseline.headline).trim(),
          comparisonSummary: (parsed.comparisonSummary || baseline.comparisonSummary).trim(),
          botAdaptation: (parsed.botAdaptation || baseline.botAdaptation).trim(),
          playerStrengths:
            Array.isArray(parsed.playerStrengths) && parsed.playerStrengths.length > 0
              ? parsed.playerStrengths.slice(0, 4)
              : baseline.playerStrengths,
          tacticalTip: (parsed.tacticalTip || baseline.tacticalTip).trim(),
          difficultyRating: (parsed.difficultyRating || baseline.difficultyRating).trim(),
          source: 'gemini' as const,
        };
      },
    );
  } catch {
    return baseline;
  }
}

function deterministicAssistantFallback(params: {
  question: string;
  language: LanguageCode;
  modeContext?: GameMode;
}): PlayerAssistantResponse {
  const q = normalizeWord(params.question);
  const lang = params.language || 'pt-AO';

  const modeSummary = params.modeContext ? MODE_PRESETS[params.modeContext] : null;
  if (/ponto|pontuac|score|regra|rule|stop|como joga|how to play/.test(q)) {
    return {
      answer:
        lang === 'en'
          ? 'Unique valid answers score +10 pts, duplicate valid answers score +5 pts, and triggering STOP with valid answers grants +3 bonus pts. Competitive ties break by unique words, total valid words, and STOPs.'
          : lang === 'fr'
            ? 'Une réponse valide unique rapporte +10 pts, un doublon +5 pts, et déclencher STOP avec des réponses valides ajoute +3 pts. Les égalités se départagent par mots uniques.'
            : 'Cada resposta válida única vale +10 pts, resposta repetida vale +5 pts e gritar STOP com respostas válidas dá +3 pts de bónus. Em empates competitivos contam palavras únicas, válidas e STOPs.',
      quickTips: [
        lang === 'en' ? 'Prioritize uncommon valid words for +10 pts.' : 'Procura palavras válidas menos óbvias para garantir +10 pts.',
        lang === 'en' ? 'Review contestations fairly during the review phase.' : 'Vota nas contestações durante a revisão para manter justiça.',
      ],
      suggestedMode: params.modeContext || 'classic',
      source: 'deterministic',
    };
  }

  if (/liga|divis|ranking|campeonat|torneio|angola|escolar|africa/.test(q)) {
    return {
      answer:
        lang === 'en'
          ? 'ULEVO STOP features 6 Competitive Leagues (Bronze to Ultra Prime) and championships across School, Provincial (21 Angolan provinces), National, African, and World Cup tiers.'
          : lang === 'fr'
            ? 'ULEVO STOP propose 6 ligues compétitives (Bronze à Ultra Prime) et des championnats Scolaires, Provinciaux, Nationaux, Africains et Coupe du Monde.'
            : 'O ULEVO STOP tem 6 Divisões (Bronze a Ultra Prime) e campeonatos Escolar, Provincial (21 províncias de Angola), Nacional, Africano e Copa do Mundo.',
      quickTips: [
        lang === 'en' ? 'Play Daily Challenge and Championships for faster Season XP.' : 'Joga o Desafio Diário e Campeonatos para subir de Liga rapidamente.',
        lang === 'en' ? 'Join a Club to combine points with your community.' : 'Entra num Clube para somar pontos com a tua equipa ou escola.',
      ],
      suggestedMode: 'national_championship',
      source: 'deterministic',
    };
  }

  if (modeSummary) {
    return {
      answer:
        lang === 'en'
          ? `Mode "${modeSummary.mode}": ${modeSummary.roundLimit || 'unlimited'} rounds, ${modeSummary.durationSeconds}s per round (${modeSummary.uniquePoints} pts unique, ${modeSummary.duplicatePoints} pts duplicate).`
          : lang === 'fr'
            ? `Mode "${modeSummary.mode}" : ${modeSummary.roundLimit || 'illimité'} manches, ${modeSummary.durationSeconds}s par manche (${modeSummary.uniquePoints} pts unique, ${modeSummary.duplicatePoints} pts doublon).`
            : `Modo "${modeSummary.mode}": ${modeSummary.roundLimit || 'ilimitadas'} rondas de ${modeSummary.durationSeconds}s (${modeSummary.uniquePoints} pts resposta única, ${modeSummary.duplicatePoints} pts repetida).`,
      quickTips: [
        lang === 'en' ? 'Fill faster categories first, then tackle tricky ones.' : 'Preenche primeiro as categorias fáceis e deixa as difíceis para o fim.',
        lang === 'en' ? 'Press STOP early only when key answers are filled.' : 'Clica STOP apenas quando tiveres respostas sólidas para ganhar o bónus.',
      ],
      suggestedMode: modeSummary.mode,
      source: 'deterministic',
    };
  }

  return {
    answer:
      lang === 'en'
        ? 'Focus on fast recall across all 17 modes: start with familiar categories, avoid blank slots in Survival/Knockout, and use Coach IA or Vs Bot to sharpen rare letters like K, Q, X, and Z.'
        : lang === 'fr'
          ? 'Commence par tes catégories fortes, évite les cases vides en Survie/Élimination et entraîne-toi contre le Bot IA sur les lettres rares.'
          : 'Começa pelas categorias mais fáceis, evita deixar espaços em branco nos modos Sobrevivência/Knockout e pratica letras difíceis (K, Q, X, Z) no modo Vs Adversário IA ou Coach IA.',
    quickTips: [
      lang === 'en' ? 'Practice rare letters in Solo vs Bot Pro.' : 'Treina letras difíceis contra o Kamba Bot Pro.',
      lang === 'en' ? 'Check provincial packs for Angolan categories.' : 'Usa categorias angolanas para dominar a Liga Nacional.',
    ],
    suggestedMode: 'training',
    source: 'deterministic',
  };
}

export async function aiPlayerAssistant(params: {
  question: string;
  language: LanguageCode;
  personality?: CoachPersonality;
  modeContext?: GameMode;
}): Promise<PlayerAssistantResponse> {
  const question = (params.question || '').trim().slice(0, 300);
  if (question.length < 2) {
    throw new AIUpstreamError('Escreve uma pergunta válida para o Assistente.', 400, 'INVALID_QUESTION');
  }
  const fallback = deterministicAssistantFallback({
    question,
    language: params.language,
    modeContext: params.modeContext,
  });

  if (!isAiConfigured()) {
    return fallback;
  }

  const personality = params.personality || 'angolan_mentor';
  try {
    return await runCachedAiCall(
      'player_assistant',
      {
        questionNormalized: normalizeWord(question).slice(0, 140),
        language: params.language,
        personality,
        modeContext: params.modeContext || 'none',
      },
      10 * 60_000,
      async (ai) => {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `You are the ULEVO STOP Official Game Assistant (${LANG_NAMES[params.language]}). ${PERSONALITY_PROMPTS[personality]} Context mode: ${params.modeContext || 'general'}. Rules: 17 game modes, unique answer=10pts, duplicate=5pts, STOP trigger bonus=+3pts, 6 Leagues (Bronze to Ultra Prime), Championships (School, Provincial 21 provinces of Angola, National, African, World Cup). Player asks: "${question}". Answer accurately and practically in <= 70 words, include 2 short quickTips, and optionally suggest 1 mode id from ${JSON.stringify(SAFE_RECOMMENDED_MODES)}.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                answer: { type: Type.STRING },
                quickTips: { type: Type.ARRAY, items: { type: Type.STRING } },
                suggestedMode: { type: Type.STRING },
              },
              required: ['answer', 'quickTips'],
            },
          },
        });
        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          answer?: string;
          quickTips?: string[];
          suggestedMode?: GameMode;
        };
        return {
          answer: (parsed.answer || fallback.answer).trim(),
          quickTips: Array.isArray(parsed.quickTips) && parsed.quickTips.length > 0
            ? parsed.quickTips.slice(0, 3)
            : fallback.quickTips,
          suggestedMode:
            parsed.suggestedMode && SAFE_RECOMMENDED_MODES.includes(parsed.suggestedMode)
              ? parsed.suggestedMode
              : fallback.suggestedMode,
          source: 'gemini' as const,
        };
      },
      async (ai) => {
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash-lite',
          contents: `ULEVO STOP Assistant (${LANG_NAMES[params.language]}). Player asks: "${question}". Reply in <= 70 words JSON { answer, quickTips }.`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                answer: { type: Type.STRING },
                quickTips: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['answer', 'quickTips'],
            },
          },
        });
        const parsed = JSON.parse((response.text ?? '{}').trim()) as {
          answer?: string;
          quickTips?: string[];
        };
        return {
          answer: (parsed.answer || fallback.answer).trim(),
          quickTips: Array.isArray(parsed.quickTips) && parsed.quickTips.length > 0
            ? parsed.quickTips.slice(0, 3)
            : fallback.quickTips,
          suggestedMode: fallback.suggestedMode,
          source: 'gemini' as const,
        };
      },
    );
  } catch {
    return fallback;
  }
}

