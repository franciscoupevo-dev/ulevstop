import React from 'react';
import { Award, CheckCircle2, Crown, Sparkles, Zap } from 'lucide-react';
import type { MatchAwardsSummary } from '../shared/gameTypes.ts';

interface MatchAwardsGridProps {
  awards: MatchAwardsSummary | null | undefined;
  title?: string;
}

export const MatchAwardsGrid: React.FC<MatchAwardsGridProps> = ({
  awards,
  title = 'Destaques da Partida',
}) => {
  if (!awards) return null;

  const cards = [
    awards.mvp
      ? {
          key: 'mvp',
          label: 'MVP da Partida',
          winner: awards.mvp.playerName,
          value: awards.mvp.valueLabel,
          detail: awards.mvp.detail,
          icon: Crown,
          accent: 'text-amber-600 dark:text-amber-400 bg-amber-500/12 border-amber-500/30',
        }
      : null,
    awards.bestAnswer
      ? {
          key: 'bestAnswer',
          label: 'Melhor resposta',
          winner: `"${awards.bestAnswer.word}"`,
          value: awards.bestAnswer.valueLabel,
          detail: `${awards.bestAnswer.playerName} · ${awards.bestAnswer.detail}`,
          icon: Sparkles,
          accent: 'text-violet-600 dark:text-violet-300 bg-violet-500/12 border-violet-500/30',
        }
      : null,
    awards.fastestPlayer
      ? {
          key: 'fastestPlayer',
          label: 'Jogador mais rápido',
          winner: awards.fastestPlayer.playerName,
          value: awards.fastestPlayer.valueLabel,
          detail: awards.fastestPlayer.detail,
          icon: Zap,
          accent: 'text-sky-600 dark:text-sky-300 bg-sky-500/12 border-sky-500/30',
        }
      : null,
    awards.mostConsistent
      ? {
          key: 'mostConsistent',
          label: 'Melhor consistência',
          winner: awards.mostConsistent.playerName,
          value: awards.mostConsistent.valueLabel,
          detail: awards.mostConsistent.detail,
          icon: CheckCircle2,
          accent: 'text-emerald-600 dark:text-emerald-300 bg-emerald-500/12 border-emerald-500/30',
        }
      : null,
    awards.bestOverall
      ? {
          key: 'bestOverall',
          label: 'Melhor desempenho global',
          winner: awards.bestOverall.playerName,
          value: awards.bestOverall.valueLabel,
          detail: awards.bestOverall.detail,
          icon: Award,
          accent: 'text-rose-600 dark:text-rose-300 bg-rose-500/12 border-rose-500/30',
        }
      : null,
  ].filter((c): c is NonNullable<typeof c> => c !== null);

  if (cards.length === 0) return null;

  return (
    <section aria-label={title} className="space-y-2.5 text-left">
      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-[#AAA8BB]">
        {title}
      </h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.key}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-white/[0.03] p-3 flex flex-col gap-1 min-w-0"
            >
              <div className="flex items-center justify-between gap-2 min-w-0">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-[#AAA8BB] min-w-0">
                  <span
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border ${card.accent}`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="truncate">{card.label}</span>
                </span>
                <span className="font-mono text-xs font-bold tabular-nums text-slate-900 dark:text-white shrink-0">
                  {card.value}
                </span>
              </div>
              <p className="font-display text-sm font-bold text-slate-900 dark:text-white truncate pt-0.5">
                {card.winner}
              </p>
              <p className="text-[11px] text-slate-600 dark:text-zinc-400 leading-snug">
                {card.detail}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
};
