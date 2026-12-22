import React, { useEffect } from 'react';
import { History, Play, Trophy, X } from 'lucide-react';
import type { GameMode, LanguageCode } from '../shared/gameTypes.ts';
import { MODE_LABELS } from '../shared/i18n.ts';
import type { MatchRoundPreview } from '../lib/firestoreService.ts';

export interface ReplayableMatchItem {
  id: string;
  mode: GameMode;
  roomCode: string;
  winnerName: string;
  standingsSummary: Array<{ name: string; score: number }>;
  categories: string[];
  roundCount: number;
  validatedXp?: number;
  roundsPreview?: MatchRoundPreview[];
}

interface MatchReplayModalProps {
  match: ReplayableMatchItem | null;
  language: LanguageCode;
  onClose: () => void;
  onRematchMode?: (mode: GameMode) => void;
}

export const MatchReplayModal: React.FC<MatchReplayModalProps> = ({
  match,
  language,
  onClose,
  onRematchMode,
}) => {
  useEffect(() => {
    if (!match) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [match, onClose]);

  if (!match) return null;

  const modeLabel = MODE_LABELS[match.mode]?.[language]?.name || match.mode;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="match-replay-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
            <h3
              id="match-replay-title"
              className="text-base font-bold text-slate-900 dark:text-[#F7F4EE]"
            >
              Resumo & Repetição · {modeLabel}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar resumo da partida"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#AAA8BB] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Summary header */}
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3 border border-slate-200 dark:border-white/10">
              <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">Sala / Código</p>
              <p className="text-sm font-mono font-bold text-[#D97706] dark:text-[#F5C75E]">
                {match.roomCode}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3 border border-slate-200 dark:border-white/10">
              <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">Vencedor</p>
              <p className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-1 truncate">
                <Trophy className="w-3.5 h-3.5 text-[#F5C75E] shrink-0" />
                {match.winnerName}
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3 border border-slate-200 dark:border-white/10">
              <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">Rondas & XP</p>
              <p className="text-sm font-mono font-bold text-slate-900 dark:text-[#F7F4EE]">
                {match.roundCount} rondas
                {typeof match.validatedXp === 'number' ? ` · +${match.validatedXp} XP` : ''}
              </p>
            </div>
          </div>

          {/* Final Standings */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAA8BB]">
              Classificação Final
            </h4>
            <div className="space-y-1.5">
              {match.standingsSummary.map((st, idx) => (
                <div
                  key={`${st.name}-${idx}`}
                  className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-3.5 py-2 text-xs"
                >
                  <span className="font-semibold text-slate-900 dark:text-[#F7F4EE]">
                    #{idx + 1} · {st.name}
                  </span>
                  <span className="font-mono font-bold text-[#D97706] dark:text-[#F5C75E]">
                    {st.score} pts
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Categories */}
          {match.categories.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAA8BB]">
                Categorias ({match.categories.length})
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {match.categories.map((cat) => (
                  <span
                    key={cat}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-[11px] text-slate-700 dark:text-[#F7F4EE]"
                  >
                    {cat}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Round-by-round breakdown */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-[#AAA8BB]">
              Detalhe por Ronda
            </h4>
            {!match.roundsPreview || match.roundsPreview.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#AAA8BB] rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                Esta partida foi registada apenas com o resumo final da classificação. Novas partidas
                concluídas guardam o detalhe de cada letra e respostas de destaque.
              </p>
            ) : (
              <div className="space-y-2">
                {match.roundsPreview.map((r) => (
                  <div
                    key={r.round}
                    className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] border border-slate-200/80 dark:border-white/10 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-900 dark:text-[#F7F4EE]">
                        Ronda {r.round} · Letra{' '}
                        <span className="font-mono text-[#D97706] dark:text-[#F5C75E]">
                          {r.letter}
                        </span>
                      </span>
                      <span className="text-slate-500 dark:text-[#AAA8BB]">
                        {r.stoppedByName ? `STOP: ${r.stoppedByName}` : ''}
                        {r.winnerName
                          ? `${r.stoppedByName ? ' · ' : ''}Destaque: ${r.winnerName} (${r.topScore ?? 0} pts)`
                          : ''}
                      </span>
                    </div>
                    {r.sampleEntries && r.sampleEntries.length > 0 && (
                      <div className="grid sm:grid-cols-2 gap-1.5">
                        {r.sampleEntries.map((entry, idx) => (
                          <div
                            key={`${r.round}-${idx}`}
                            className="rounded-lg bg-white dark:bg-[#09090F] px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2"
                          >
                            <span className="truncate text-slate-700 dark:text-[#F7F4EE]">
                              <strong className="text-[#D97706] dark:text-[#F5C75E]">
                                {entry.category}:
                              </strong>{' '}
                              {entry.answer}{' '}
                              <span className="text-slate-400">({entry.playerName})</span>
                            </span>
                            <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                              +{entry.points}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#09090F]/40 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-[#AAA8BB] cursor-pointer"
          >
            Fechar
          </button>
          {onRematchMode && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onRematchMode(match.mode);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F5C75E] text-[#09090F] text-xs font-bold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Repetir Modo
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
