import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Flame, Sparkles } from 'lucide-react';
import type { RoomCheerEvent, RoomHypeEffectId, VictoryFxId } from '../shared/gameTypes.ts';
import { isReducedMotionActive, playRouletteTickSound } from '../lib/soundFx.ts';
import { isLowPowerModeActive } from '../lib/userPrefs.ts';

const isMotionSuppressed = (): boolean => isReducedMotionActive() || isLowPowerModeActive();

export interface HypeReactionItem {
  emoji: string;
  effect: RoomHypeEffectId;
  label: string;
}

export const ACTIVE_ROUND_REACTIONS: HypeReactionItem[] = [
  { emoji: '🔥', effect: 'fire', label: 'Fogo' },
  { emoji: '👏', effect: 'clap', label: 'Aplausos' },
  { emoji: '💡', effect: 'idea', label: 'Ideia' },
  { emoji: '👑', effect: 'crown', label: 'Coroa' },
];

export const HYPE_REACTIONS: HypeReactionItem[] = [
  ...ACTIVE_ROUND_REACTIONS,
  { emoji: '😂', effect: 'laugh', label: 'Risos' },
  { emoji: '😎', effect: 'cool', label: 'Estilo' },
  { emoji: '🤯', effect: 'mindblown', label: 'Explodiu' },
  { emoji: '💯', effect: 'hundred', label: 'Cem' },
  { emoji: '❤️', effect: 'heart', label: 'Amor' },
  { emoji: '⚡', effect: 'thunder', label: 'Relâmpago' },
  { emoji: '🎉', effect: 'party', label: 'Festa' },
  { emoji: '😭', effect: 'cry', label: 'Choro' },
  { emoji: '😱', effect: 'panic', label: 'Tensão' },
  { emoji: '🥁', effect: 'drums', label: 'Tambores' },
  { emoji: '🎯', effect: 'target', label: 'Na mouche' },
  { emoji: '🇦🇴', effect: 'angola', label: 'Angola' },
];

export const TensionVignette: React.FC<{
  secondsLeft: number | null;
  active: boolean;
}> = ({ secondsLeft, active }) => {
  if (!active || secondsLeft === null || secondsLeft > 10 || secondsLeft <= 0) return null;
  if (isMotionSuppressed()) return null;

  const isCritical = secondsLeft <= 5;
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-30 ${
        isCritical ? 'tension-vignette-critical' : 'tension-vignette-warm'
      }`}
    />
  );
};

export const RivalPressureBanner: React.FC<{
  rivalName: string;
  filled: number;
  total: number;
}> = ({ rivalName, filled, total }) => {
  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-lg bg-amber-50 dark:bg-rose-500/12 border border-amber-300 dark:border-rose-400/35 px-3 py-2 flex items-center justify-between gap-2 text-xs text-amber-950 dark:text-rose-100"
    >
      <span className="inline-flex items-center gap-2 font-semibold min-w-0">
        <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
        <span className="truncate">
          Atenção: <strong>{rivalName}</strong> está em{' '}
          <span className="font-mono tabular-nums font-bold">
            {filled}/{total}
          </span>{' '}
          — STOP iminente!
        </span>
      </span>
    </div>
  );
};

const ROULETTE_ALPHABET = 'ABCDEFGHIJLMNOPQRSTUVXZ';

export const LetterRouletteDisplay: React.FC<{
  letter: string;
  roundKey: string | number;
  className?: string;
  soundEnabled?: boolean;
}> = ({ letter, roundKey, className = '', soundEnabled = true }) => {
  const [shown, setShown] = useState(letter);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    const clean = (letter || '').toUpperCase();
    if (!clean || isMotionSuppressed()) {
      setShown(clean);
      setLocked(false);
      return;
    }

    let cancelled = false;
    const delays = [45, 50, 55, 65, 75, 90, 110, 140, 180];
    let step = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    setLocked(false);

    const tick = () => {
      if (cancelled) return;
      if (step < delays.length) {
        const idx = (clean.charCodeAt(0) + step * 5) % ROULETTE_ALPHABET.length;
        const candidate = ROULETTE_ALPHABET[idx] === clean ? ROULETTE_ALPHABET[(idx + 3) % ROULETTE_ALPHABET.length] : ROULETTE_ALPHABET[idx];
        setShown(candidate);
        if (soundEnabled && step % 2 === 0) {
          playRouletteTickSound(step);
        }
        const wait = delays[step];
        step += 1;
        timer = setTimeout(tick, wait);
      } else {
        setShown(clean);
        setLocked(true);
      }
    };

    tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [letter, roundKey, soundEnabled]);

  return (
    <span className={`relative inline-flex items-center justify-center ${className}`}>
      {locked && !isMotionSuppressed() && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-xl border-2 border-[#F5C75E]/80 animate-shock-ring"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-xl border-2 border-[#7C5CFF]/65 animate-shock-ring-delayed"
          />
        </>
      )}
      <span key={`${roundKey}-${locked ? 'final' : 'spin'}`} className={locked ? 'animate-letter-pop' : ''}>
        {shown || '—'}
      </span>
    </span>
  );
};

const HYPE_LANE_CLASSES = [
  'left-[12%] sm:left-[8%] [--hype-dx:16px] [--hype-rot:11deg]',
  'left-[84%] sm:left-[86%] [--hype-dx:-16px] [--hype-rot:-11deg]',
  'left-[22%] sm:left-[18%] [--hype-dx:-14px] [--hype-rot:-9deg]',
  'left-[74%] [--hype-dx:14px] [--hype-rot:10deg]',
  'left-[32%] sm:left-[30%] [--hype-dx:18px] [--hype-rot:8deg]',
  'left-[64%] [--hype-dx:-18px] [--hype-rot:-10deg]',
  'left-[44%] [--hype-dx:-12px] [--hype-rot:9deg]',
  'left-[54%] [--hype-dx:12px] [--hype-rot:-8deg]',
];

const HYPE_SPEED_CLASSES = [
  'animate-hype-float-fast',
  'animate-hype-float',
  'animate-hype-float-slow',
];

const HYPE_RING_COLORS: Record<RoomHypeEffectId, string> = {
  fire: 'border-orange-400/75',
  clap: 'border-emerald-400/75',
  idea: 'border-amber-300/85',
  crown: 'border-[#F5C75E]/85',
  thunder: 'border-sky-400/75',
  panic: 'border-rose-400/75',
  drums: 'border-violet-400/75',
  target: 'border-rose-500/75',
  angola: 'border-amber-400/75',
  laugh: 'border-yellow-400/80',
  cool: 'border-cyan-400/80',
  mindblown: 'border-fuchsia-400/80',
  hundred: 'border-red-500/80',
  heart: 'border-rose-400/85',
  party: 'border-amber-300/85',
  cry: 'border-sky-400/80',
};

function hashString(input: string): number {
  let h = 0;
  for (let i = 0; i < input.length; i += 1) {
    h = (h * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export const FloatingHypeLayer: React.FC<{
  events: RoomCheerEvent[];
  currentPlayerId?: string | null;
}> = ({ events, currentPlayerId }) => {
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const seenThunderRef = useRef<string | null>(null);
  const reduced = isMotionSuppressed();

  useEffect(() => {
    const latestThunder = [...events].reverse().find((e) => e.effect === 'thunder');
    if (latestThunder && latestThunder.id !== seenThunderRef.current) {
      seenThunderRef.current = latestThunder.id;
      if (!isMotionSuppressed()) {
        setFlashKey(latestThunder.id);
        const t = setTimeout(() => setFlashKey(null), 460);
        return () => clearTimeout(t);
      }
    }
    return undefined;
  }, [events]);

  if (events.length === 0 && !flashKey) return null;

  const visible = events.slice(-16);

  const layer = reduced ? (
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-20 right-4 z-[45] flex flex-col items-end gap-1.5"
      >
        {events.slice(-3).map((evt) => {
          const isOwn = Boolean(currentPlayerId && evt.playerId === currentPlayerId);
          const firstName = isOwn ? 'Tu' : (evt.senderName || '').split(' ')[0].slice(0, 14);
          return (
            <div
              key={evt.id}
              data-hype-item="true"
              data-emoji={evt.emoji}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/85 dark:bg-[#131320]/95 text-white text-xs font-semibold border shadow-sm ${
                isOwn ? 'border-[#F5C75E]/70' : 'border-white/15'
              }`}
            >
              <span className="text-base leading-none select-none">{evt.emoji}</span>
              {firstName && <span>{firstName}</span>}
            </div>
          );
        })}
      </div>
  ) : (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[45] overflow-hidden">
      {flashKey && (
        <div
          key={flashKey}
          className="absolute inset-0 bg-amber-200/70 dark:bg-sky-200/60 animate-lightning-flash"
        />
      )}
      {visible.map((evt) => {
        const hash = hashString(evt.id);
        const lane = HYPE_LANE_CLASSES[hash % HYPE_LANE_CLASSES.length];
        const speed = HYPE_SPEED_CLASSES[(hash >> 3) % HYPE_SPEED_CLASSES.length];
        const ringColor = (evt.effect && HYPE_RING_COLORS[evt.effect]) || 'border-[#F5C75E]/70';
        const isOwn = Boolean(currentPlayerId && evt.playerId === currentPlayerId);
        const firstName = isOwn ? 'Tu' : (evt.senderName || '').split(' ')[0].slice(0, 12);
        return (
          <div
            key={evt.id}
            data-hype-item="true"
            data-emoji={evt.emoji}
            className={`absolute bottom-20 -translate-x-1/2 flex flex-col items-center ${speed} ${lane}`}
          >
            <span className="relative inline-flex items-center justify-center">
              <span
                className={`absolute inset-[-6px] rounded-full border-2 animate-hype-burst ${ringColor}`}
              />
              <span className="relative text-3xl sm:text-4xl drop-shadow-md select-none leading-none">
                {evt.emoji}
              </span>
            </span>
            {firstName && (
              <span
                className={`mt-1 px-1.5 py-0.5 rounded-md bg-slate-900/85 dark:bg-[#131320]/90 text-[10px] font-semibold whitespace-nowrap border ${
                  isOwn ? 'border-[#F5C75E]/75 text-[#FDE68A]' : 'border-white/15 text-white'
                }`}
              >
                {firstName}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(layer, document.body) : layer;
};

export const HypeReactionBar: React.FC<{
  onSend: (emoji: string, effect: RoomHypeEffectId) => void;
  disabled?: boolean;
  compact?: boolean;
  activeRound?: boolean;
}> = ({ onSend, disabled = false, compact = false, activeRound = false }) => {
  const [expanded, setExpanded] = useState(false);
  const [poppedEffect, setPoppedEffect] = useState<RoomHypeEffectId | null>(null);
  const popTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (popTimerRef.current) clearTimeout(popTimerRef.current);
    };
  }, []);

  const items = activeRound && !expanded ? ACTIVE_ROUND_REACTIONS : HYPE_REACTIONS;
  const extraCount = HYPE_REACTIONS.length - ACTIVE_ROUND_REACTIONS.length;

  const handleTap = (item: HypeReactionItem) => {
    setPoppedEffect(item.effect);
    if (popTimerRef.current) clearTimeout(popTimerRef.current);
    popTimerRef.current = setTimeout(() => setPoppedEffect(null), 190);
    onSend(item.emoji, item.effect);
  };

  return (
    <div
      role="group"
      aria-label="Reacções rápidas da arena"
      className="flex items-center gap-1.5 flex-wrap py-0.5"
    >
      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mr-0.5 whitespace-nowrap shrink-0">
        Reacções:
      </span>
      {items.map((item) => {
        const isPopped = poppedEffect === item.effect;
        return (
          <button
            key={item.effect}
            type="button"
            disabled={disabled}
            onClick={() => handleTap(item)}
            title={item.label}
            aria-label={`Enviar reacção ${item.label} ${item.emoji}`}
            className={`inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-white/12 bg-slate-50 dark:bg-[#1B1B2E] hover:border-[#F5C75E]/60 hover:bg-amber-50 dark:hover:bg-white/10 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C75E] transition-colors cursor-pointer disabled:opacity-45 shrink-0 ${
              compact ? 'min-w-[40px] min-h-[40px] px-2 text-base' : 'min-w-[40px] min-h-[40px] px-2.5 text-base'
            } ${isPopped ? 'animate-hype-pop border-[#F5C75E]' : ''}`}
          >
            {item.emoji}
          </button>
        );
      })}
      {activeRound && extraCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-label={expanded ? 'Mostrar menos reacções' : `Mostrar mais ${extraCount} reacções`}
          title={expanded ? 'Menos reacções' : 'Mais reacções'}
          className="inline-flex items-center justify-center min-w-[36px] min-h-[40px] px-2 rounded-lg border border-slate-200 dark:border-white/10 bg-transparent hover:bg-slate-100 dark:hover:bg-white/10 text-xs font-semibold text-slate-600 dark:text-[#AAA8BB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C75E] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {expanded ? '−' : `+${extraCount}`}
        </button>
      )}
    </div>
  );
};

export const ComboMomentumCallout: React.FC<{ count: number; total: number }> = ({
  count,
  total,
}) => {
  if (count < 3) return null;
  const isFull = total > 0 && count >= total;
  const label = isFull
    ? 'Folha Completa!'
    : count >= 7
      ? `Imparável ${count}x`
      : count >= 5
        ? `Em chamas ${count}x`
        : `Sequência ${count}x`;

  return (
    <span
      key={label}
      className={`inline-flex items-center gap-1 text-xs font-extrabold whitespace-nowrap shrink-0 animate-combo-pop ${
        isFull
          ? 'text-emerald-700 dark:text-emerald-300'
          : count >= 5
            ? 'text-amber-700 dark:text-[#F5C75E]'
            : 'text-violet-700 dark:text-violet-300'
      }`}
    >
      {isFull ? <Sparkles className="w-3.5 h-3.5" /> : <Flame className="w-3.5 h-3.5" />}
      {label}
    </span>
  );
};

const FX_PALETTES: Record<VictoryFxId, string[]> = {
  angola_fireworks: ['#CE1126', '#F5C75E', '#FFFFFF', '#F97316'],
  crown_burst: ['#F5C75E', '#FDE68A', '#7C5CFF', '#FFFFFF'],
  solar_flare: ['#F59E0B', '#F97316', '#EF4444', '#FEF08A'],
  aurora_wave: ['#22D3EE', '#10B981', '#7C5CFF', '#A7F3D0'],
  kuduro_pulse: ['#EC4899', '#F5C75E', '#7C5CFF', '#22D3EE'],
  championship_confetti: ['#F5C75E', '#22D3EE', '#10B981', '#FB7185', '#7C5CFF'],
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  decay: number;
}

export const CanvasFireworksOverlay: React.FC<{
  activeKey: string | number | null;
  victoryFxId?: VictoryFxId;
}> = ({ activeKey, victoryFxId = 'crown_burst' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!activeKey || isMotionSuppressed() || typeof window === 'undefined') {
      setVisible(false);
      return;
    }
    setVisible(true);
  }, [activeKey]);

  useEffect(() => {
    if (!visible || !activeKey || isMotionSuppressed() || typeof window === 'undefined') {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(1.5, window.devicePixelRatio || 1);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const palette = FX_PALETTES[victoryFxId] || FX_PALETTES.crown_burst;
    const particles: Particle[] = [];

    const spawnBurst = (cx: number, cy: number, count: number) => {
      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.25;
        const speed = 2.2 + Math.random() * 5.4;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 1.2,
          size: 2.5 + Math.random() * 3.5,
          color: palette[i % palette.length],
          alpha: 1,
          decay: 0.011 + Math.random() * 0.01,
        });
      }
    };

    spawnBurst(width * 0.5, height * 0.34, 34);
    const t1 = setTimeout(() => spawnBurst(width * 0.26, height * 0.42, 26), 420);
    const t2 = setTimeout(() => spawnBurst(width * 0.74, height * 0.4, 26), 840);

    let rafId = 0;
    const startedAt = performance.now();

    const frame = (now: number) => {
      ctx.clearRect(0, 0, width, height);
      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy = p.vy * 0.985 + 0.095;
        p.alpha -= p.decay;
        if (p.alpha <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (now - startedAt < 3200 || particles.length > 0) {
        rafId = requestAnimationFrame(frame);
      } else {
        setVisible(false);
      }
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      cancelAnimationFrame(rafId);
    };
  }, [activeKey, victoryFxId, visible]);

  if (!visible) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 w-full h-full"
    />
  );
};
