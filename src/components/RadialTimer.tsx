import React from 'react';
import { Award, Shield } from 'lucide-react';
import { getPlayerLeagueDivision } from '../shared/gameEngine.ts';
import type { LanguageCode } from '../shared/gameTypes.ts';
import { isReducedMotionActive } from '../lib/soundFx.ts';

interface RadialCountdownTimerProps {
  seconds: number;
  totalSeconds: number;
  size?: 'sm' | 'md';
  label?: string;
}

export const RadialCountdownTimer: React.FC<RadialCountdownTimerProps> = ({
  seconds,
  totalSeconds,
  size = 'md',
  label,
}) => {
  const safeTotal = Math.max(1, totalSeconds);
  const safeSec = Math.max(0, seconds);
  const ratio = Math.max(0, Math.min(1, safeSec / safeTotal));
  const isCritical = safeSec <= 5;
  const isWarning = !isCritical && safeSec <= 15;

  const reducedMotion = isReducedMotionActive();
  const dim = size === 'sm' ? 56 : 74;
  const strokeWidth = size === 'sm' ? 4.5 : 5.5;
  const radius = (dim - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  const mins = Math.floor(safeSec / 60);
  const secs = safeSec % 60;
  const formatted = `${mins}:${String(secs).padStart(2, '0')}`;

  const strokeColor = isCritical ? '#EF4444' : isWarning ? '#F59E0B' : '#10B981';

  return (
    <div
      className={`inline-flex items-center gap-2.5 ${
        isCritical && !reducedMotion ? 'animate-pulse' : ''
      }`}
      aria-label={label ? `${label}: ${formatted}` : `Tempo restante: ${formatted}`}
    >
      <div className="relative inline-flex items-center justify-center" style={{ width: dim, height: dim }}>
        <svg width={dim} height={dim} viewBox={`0 0 ${dim} ${dim}`} className="-rotate-90">
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth={strokeWidth}
            className="text-slate-200 dark:text-white/10"
          />
          <circle
            cx={dim / 2}
            cy={dim / 2}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            style={{
              transition: reducedMotion ? 'none' : 'stroke-dashoffset 0.4s linear, stroke 0.25s ease',
            }}
          />
        </svg>
        <span
          className={`absolute font-mono font-extrabold tabular-nums ${
            size === 'sm' ? 'text-xs' : 'text-sm sm:text-base'
          } ${
            isCritical
              ? 'text-red-500'
              : isWarning
                ? 'text-amber-500 dark:text-[#F5C75E]'
                : 'text-slate-900 dark:text-[#F7F4EE]'
          }`}
        >
          {formatted}
        </span>
      </div>
      {label && (
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#AAA8BB]">
          {label}
        </span>
      )}
    </div>
  );
};

interface LeagueBadgeProps {
  xp: number;
  language: LanguageCode;
  showProgress?: boolean;
}

export const LeagueBadge: React.FC<LeagueBadgeProps> = ({
  xp,
  language,
  showProgress = false,
}) => {
  const div = getPlayerLeagueDivision(xp);
  return (
    <div className="inline-flex flex-col gap-1">
      <span
        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-0.5 text-[11px] font-bold border"
        style={{
          borderColor: `${div.accentHex}55`,
          backgroundColor: `${div.accentHex}18`,
          color: div.accentHex,
        }}
      >
        {div.id === 'ultra_prime' || div.id === 'diamond' ? (
          <Award className="w-3 h-3 shrink-0" />
        ) : (
          <Shield className="w-3 h-3 shrink-0" />
        )}
        <span>{div.label[language]}</span>
      </span>
      {showProgress && div.nextDivisionLabel && (
        <div className="space-y-0.5 min-w-[140px]">
          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${div.progressPct}%`, backgroundColor: div.accentHex }}
            />
          </div>
          <p className="text-[10px] text-slate-500 dark:text-[#AAA8BB] tabular-nums">
            Faltam {div.xpToNext} XP para {div.nextDivisionLabel[language]}
          </p>
        </div>
      )}
    </div>
  );
};
