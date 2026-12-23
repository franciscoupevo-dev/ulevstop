import React, { useState } from 'react';
import { Bot, Play, Send, Sparkles, X } from 'lucide-react';
import { MODE_LABELS } from '../shared/i18n.ts';
import type { CoachPersonality, GameMode, LanguageCode, PlayerAssistantResponse } from '../shared/gameTypes.ts';
import { playActionConfirmSound, triggerHaptic } from '../lib/soundFx.ts';

interface PlayerAssistantModalProps {
  open: boolean;
  language: LanguageCode;
  personality?: CoachPersonality;
  modeContext?: GameMode;
  onClose: () => void;
  onLaunchMode?: (mode: GameMode) => void;
}

const QUICK_PROMPTS: Record<LanguageCode, string[]> = {
  'pt-AO': [
    'Como funciona a pontuação e desempate?',
    'Quais são as Ligas e Campeonatos?',
    'Dicas para letras difíceis (K, Q, X, Z)',
    'Como funciona o Modo Sobrevivência e Knockout?',
  ],
  en: [
    'How do scoring and tiebreakers work?',
    'How do Leagues & Championships work?',
    'Tips for rare letters (K, Q, X, Z)',
    'How do Survival & Knockout modes work?',
  ],
  fr: [
    'Comment fonctionnent les points et le départage ?',
    'Comment fonctionnent les Ligues et Championnats ?',
    'Astuces pour les lettres difficiles (K, Q, X, Z)',
    'Comment jouent Survie et Élimination ?',
  ],
};

export const PlayerAssistantModal: React.FC<PlayerAssistantModalProps> = ({
  open,
  language,
  personality = 'angolan_mentor',
  modeContext,
  onClose,
  onLaunchMode,
}) => {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [reply, setReply] = useState<PlayerAssistantResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const askAssistant = async (text: string) => {
    const clean = text.trim();
    if (clean.length < 2) return;
    setLoading(true);
    setError(null);
    playActionConfirmSound();
    triggerHaptic('tap');
    try {
      const resp = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: clean,
          language,
          personality,
          modeContext,
        }),
      });
      const data = (await resp.json()) as { assistant?: PlayerAssistantResponse; error?: string };
      if (!resp.ok || !data.assistant) {
        throw new Error(data.error || 'Assistente temporariamente indisponível.');
      }
      setReply(data.assistant);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Sem ligação ao servidor. Tenta novamente quando estiveres online.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Assistente ULEVO IA"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 p-5 sm:p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#7C5CFF]/15 border border-[#7C5CFF]/35 flex items-center justify-center">
              <Bot className="w-5 h-5 text-[#7C5CFF] dark:text-[#F5C75E]" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                Assistente Tático ULEVO IA
              </h2>
              <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                Regras dos 17 modos, estratégias, ligas e dicas em tempo real
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Assistente IA"
            className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quick Questions */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS[language].map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => {
                setQuestion(prompt);
                void askAssistant(prompt);
              }}
              className="text-left text-[11px] font-medium px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#D5D3E0] hover:border-[#F5C75E]/60 cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void askAssistant(question);
          }}
          className="flex items-center gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={300}
            placeholder={
              language === 'en'
                ? 'Ask about modes, scoring, leagues, or categories...'
                : 'Pergunta sobre modos, regras, ligas ou categorias...'
            }
            className="flex-1 rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white outline-none min-h-[44px]"
          />
          <button
            type="submit"
            disabled={loading || question.trim().length < 2}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-xs disabled:opacity-50 cursor-pointer min-h-[44px]"
          >
            <Send className="w-3.5 h-3.5" />
            {loading ? '...' : 'Perguntar'}
          </button>
        </form>

        {error && (
          <p className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-500">
            {error}
          </p>
        )}

        {reply && (
          <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#7C5CFF] dark:text-[#F5C75E]">
              <span className="inline-flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" />
                {reply.source === 'gemini' ? 'Gemini Ultra Prime' : 'Motor Tático ULEVO'}
              </span>
            </div>
            <p className="text-sm text-slate-800 dark:text-[#F7F4EE] leading-relaxed">
              {reply.answer}
            </p>
            {reply.quickTips.length > 0 && (
              <ul className="space-y-1 text-xs text-slate-600 dark:text-[#AAA8BB] list-disc pl-4">
                {reply.quickTips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            )}
            {reply.suggestedMode && onLaunchMode && MODE_LABELS[reply.suggestedMode] && (
              <button
                type="button"
                onClick={() => {
                  onLaunchMode(reply.suggestedMode!);
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#7C5CFF] text-white text-xs font-semibold cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Experimentar {MODE_LABELS[reply.suggestedMode][language].name}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
