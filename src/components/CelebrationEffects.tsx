import React, { useEffect, useState } from 'react';
import { Award, ChevronRight, Crown, Lock, Sparkles, Square, Trophy, X, Zap } from 'lucide-react';
import { isReducedMotionActive, playAchievementSound } from '../lib/soundFx.ts';
import type { MatchMvpInfo } from '../shared/gameTypes.ts';

export interface AwardUnlockItem {
  id: string;
  kind: 'medal' | 'trophy';
  title: string;
  description: string;
  accentColor: string;
  secondaryColor: string;
  rarityLabel?: string;
  unlockDate?: string;
  xpReward?: number;
  isSecret?: boolean;
}

const CONFETTI_COLORS = ['#F5C75E', '#22D3EE', '#7C5CFF', '#FB7185', '#10B981', '#FACC15'];

const CONFETTI_PIECES = Array.from({ length: 22 }, (_, idx) => ({
  id: idx,
  left: `${4 + ((idx * 4.3) % 92)}%`,
  delay: `${(idx % 6) * 85}ms`,
  dur: `${1.8 + (idx % 5) * 0.22}s`,
  dx: `${idx % 2 === 0 ? 1 : -1}${(idx % 4) * 14 + 8}px`,
  rot: `${(idx % 2 === 0 ? 1 : -1) * (360 + idx * 35)}deg`,
  color: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
}));

export const ConfettiOverlay: React.FC<{ activeKey: string | number | null }> = ({
  activeKey,
}) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!activeKey || isReducedMotionActive()) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 2600);
    return () => clearTimeout(t);
  }, [activeKey]);

  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      {CONFETTI_PIECES.map((piece) => (
        <span
          key={`${activeKey}-${piece.id}`}
          className="absolute top-0 w-2.5 h-3.5 rounded-sm animate-confetti-fall"
          style={
            {
              left: piece.left,
              backgroundColor: piece.color,
              animationDelay: piece.delay,
              '--confetti-dur': piece.dur,
              '--confetti-dx': piece.dx,
              '--confetti-rot': piece.rot,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};

export const StopShockwaveOverlay: React.FC<{
  stopperName: string | null;
  triggerKey: string | number | null;
}> = ({ stopperName, triggerKey }) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!stopperName || !triggerKey) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const t = setTimeout(() => setVisible(false), 1450);
    return () => clearTimeout(t);
  }, [stopperName, triggerKey]);

  if (!visible || !stopperName) return null;

  return (
    <div
      role="status"
      aria-live="assertive"
      className="pointer-events-none fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 overflow-hidden"
    >
      <div
        key={`flash-${triggerKey}`}
        aria-hidden="true"
        className="absolute inset-0 bg-rose-600/35 animate-lightning-flash"
      />
      <div className="relative flex items-center justify-center">
        <span
          key={`ring1-${triggerKey}`}
          aria-hidden="true"
          className="absolute w-36 h-36 rounded-full border-4 border-rose-400/80 animate-shock-ring"
        />
        <span
          key={`ring2-${triggerKey}`}
          aria-hidden="true"
          className="absolute w-36 h-36 rounded-full border-2 border-[#F5C75E]/85 animate-shock-ring-delayed"
        />
        <div className="relative animate-stop-shockwave rounded-2xl bg-rose-600 text-white px-6 py-3.5 shadow-2xl border border-white/30 flex items-center gap-3">
          <Square className="w-5 h-5 fill-current shrink-0" />
          <div className="text-left">
            <p className="font-display text-base font-extrabold tracking-wide leading-tight">
              STOP CRÍTICO!
            </p>
            <p className="text-xs text-rose-100">{stopperName} encerrou a ronda</p>
          </div>
        </div>
      </div>
    </div>
  );
};

export const MvpSpotlightCard: React.FC<{ mvp: MatchMvpInfo }> = ({ mvp }) => {
  return (
    <div className="rounded-xl bg-gradient-to-r from-[#F5C75E]/20 via-[#7C5CFF]/15 to-transparent border border-[#F5C75E]/45 p-4 flex flex-wrap items-center justify-between gap-3 animate-mvp-shine">
      <div className="flex items-center gap-3 min-w-0">
        <span className="p-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] shrink-0 animate-medal-float">
          <Crown className="w-5 h-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-[#F5C75E] flex items-center gap-1">
            <Award className="w-3.5 h-3.5" />
            MVP da Partida
          </p>
          <p className="text-base font-extrabold text-slate-900 dark:text-[#F7F4EE] truncate">
            {mvp.playerName}
          </p>
          <p className="text-xs text-slate-600 dark:text-[#AAA8BB]">{mvp.reason}</p>
        </div>
      </div>
      <div className="flex items-center gap-3 font-mono text-xs shrink-0">
        <span className="px-2.5 py-1 rounded-lg bg-white/80 dark:bg-[#09090F]/80 text-amber-700 dark:text-[#F5C75E] font-bold">
          {mvp.score} pts
        </span>
        {mvp.uniqueAnswers > 0 && (
          <span className="text-slate-600 dark:text-[#AAA8BB]">
            {mvp.uniqueAnswers} únicas
          </span>
        )}
        {mvp.stopsTriggered > 0 && (
          <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-300 font-semibold">
            <Zap className="w-3 h-3" />
            {mvp.stopsTriggered} STOP
          </span>
        )}
      </div>
    </div>
  );
};

export const LevelUpToastBanner: React.FC<{
  level: number | null;
  subtitle?: string;
  onDismiss?: () => void;
}> = ({ level, subtitle, onDismiss }) => {
  if (!level) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      onClick={onDismiss}
      className="fixed top-20 left-1/2 -translate-x-1/2 z-50 max-w-sm w-[92vw] rounded-2xl bg-[#131320] text-[#F7F4EE] border-2 border-[#F5C75E] px-5 py-4 shadow-2xl flex items-center gap-3 cursor-pointer animate-level-up"
    >
      <span className="p-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] shrink-0">
        <Sparkles className="w-5 h-5" />
      </span>
      <div className="min-w-0">
        <p className="font-display text-sm font-extrabold text-[#F5C75E]">
          SUBISTE PARA O NÍVEL {level}!
        </p>
        <p className="text-xs text-[#AAA8BB]">
          {subtitle || 'Novos cosméticos e títulos disponíveis no teu perfil.'}
        </p>
      </div>
    </div>
  );
};

export const AwardEmblemBadge: React.FC<{
  kind: 'medal' | 'trophy';
  unlocked: boolean;
  accentColor?: string;
  secondaryColor?: string;
  size?: 'sm' | 'lg';
  isNew?: boolean;
}> = ({
  kind,
  unlocked,
  accentColor = '#F5C75E',
  secondaryColor = '#D97706',
  size = 'sm',
  isNew = false,
}) => {
  const dim = size === 'lg' ? 'w-24 h-24' : 'w-12 h-12';
  const iconSize = size === 'lg' ? 'w-11 h-11' : 'w-5 h-5';

  return (
    <div className={`relative ${dim} flex items-center justify-center shrink-0`}>
      {unlocked && (size === 'lg' || isNew) && (
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full animate-medal-halo pointer-events-none"
          style={{
            background: `radial-gradient(circle, ${accentColor}55 0%, ${secondaryColor}18 55%, transparent 75%)`,
          }}
        />
      )}
      {unlocked && size === 'lg' && (
        <span
          aria-hidden="true"
          className="absolute inset-1 rounded-full border-2 animate-spark-orbit pointer-events-none"
          style={{ borderColor: accentColor }}
        />
      )}
      <div
        className={`relative ${dim} rounded-2xl flex items-center justify-center overflow-hidden border transition-transform duration-200 ${
          unlocked ? 'shadow-md' : 'opacity-45 grayscale'
        } ${size === 'lg' ? 'animate-trophy-reveal' : ''}`}
        style={
          unlocked
            ? {
                background: `linear-gradient(145deg, ${accentColor}30 0%, ${secondaryColor}22 100%)`,
                borderColor: `${accentColor}88`,
                color: accentColor,
              }
            : {
                background: 'rgba(148, 163, 184, 0.12)',
                borderColor: 'rgba(148, 163, 184, 0.28)',
                color: '#94A3B8',
              }
        }
      >
        {unlocked && (size === 'lg' || isNew) && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent animate-trophy-sheen"
          />
        )}
        {!unlocked ? (
          <Lock className={size === 'lg' ? 'w-8 h-8' : 'w-4 h-4'} />
        ) : kind === 'medal' ? (
          <Award className={`${iconSize} relative z-10`} />
        ) : (
          <Trophy className={`${iconSize} relative z-10`} />
        )}
      </div>
    </div>
  );
};

export const TrophyMedalUnlockModal: React.FC<{
  awards: AwardUnlockItem[];
  onClose: () => void;
}> = ({ awards, onClose }) => {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
    if (awards.length > 0) {
      playAchievementSound();
    }
  }, [awards]);

  useEffect(() => {
    if (awards.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [awards.length, onClose]);

  const current = awards[index];
  if (!current) return null;

  const hasNext = index + 1 < awards.length;

  return (
    <>
      <ConfettiOverlay activeKey={`award-${current.id}-${index}`} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="award-unlock-heading"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-md rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 p-6 shadow-2xl text-center space-y-4 animate-trophy-reveal"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar celebração"
            className="absolute top-3 right-3 p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#AAA8BB] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex justify-center pt-2">
            <AwardEmblemBadge
              kind={current.kind}
              unlocked
              accentColor={current.accentColor}
              secondaryColor={current.secondaryColor}
              size="lg"
              isNew
            />
          </div>

          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-[#D97706] dark:text-[#F5C75E]">
              {current.kind === 'medal' ? 'Medalha Desbloqueada' : 'Troféu Conquistado'}
              {current.rarityLabel ? ` · ${current.rarityLabel}` : ''}
            </p>
            <h3
              id="award-unlock-heading"
              className="font-display text-xl font-extrabold text-slate-900 dark:text-[#F7F4EE]"
            >
              {current.title}
            </h3>
            <p className="text-sm text-slate-600 dark:text-[#AAA8BB] leading-relaxed">
              {current.description}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-[#AAA8BB]">
            {current.xpReward ? (
              <span className="font-bold text-[#D97706] dark:text-[#F5C75E]">
                +{current.xpReward} XP
              </span>
            ) : null}
            {current.xpReward && current.unlockDate ? <span aria-hidden="true">·</span> : null}
            {current.unlockDate ? <span>Obtido em {current.unlockDate}</span> : null}
          </div>

          <div className="pt-2 flex items-center justify-center gap-2">
            {hasNext ? (
              <button
                type="button"
                onClick={() => {
                  playAchievementSound();
                  setIndex((prev) => prev + 1);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] cursor-pointer min-h-[44px]"
              >
                Próximo ({index + 1}/{awards.length})
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="inline-flex items-center justify-center px-6 py-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-sm hover:bg-[#ffdf91] cursor-pointer min-h-[44px]"
              >
                Continuar
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
};
