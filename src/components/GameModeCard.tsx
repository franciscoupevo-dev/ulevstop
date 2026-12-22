import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isReducedMotionActive, subscribeAudioHapticSettings } from '../lib/soundFx.ts';
import type { GameMode } from '../shared/gameTypes.ts';

export interface GameModeCardItem {
  mode: GameMode;
  icon: React.FC<{ className?: string }>;
  target: 'multiplayer' | 'local' | 'training';
  badge?: string;
}

interface GameModeCardProps {
  item: GameModeCardItem;
  index: number;
  title: string;
  description: string;
  targetLabel: string;
  reducedMotion: boolean;
  onSelect: () => void;
  registerWrap: (index: number, el: HTMLDivElement | null) => void;
}

const MAX_TILT_DEG = 7;
const STAGGER_STEP_MS = 48;
const MAX_STAGGER_SLOTS = 6;

function supportsFineHover(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function resetCardTilt(el: HTMLButtonElement): void {
  delete el.dataset.tilting;
  el.style.removeProperty('--tilt-rx');
  el.style.removeProperty('--tilt-ry');
  el.style.removeProperty('--tilt-gx');
  el.style.removeProperty('--tilt-gy');
}

export const GameModeCard: React.FC<GameModeCardProps> = ({
  item,
  index,
  title,
  description,
  targetLabel,
  reducedMotion,
  onSelect,
  registerWrap,
}) => {
  const { mode, icon: Icon, badge } = item;
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const pendingCoordsRef = useRef<{ x: number; y: number } | null>(null);

  const setWrapNode = useCallback(
    (node: HTMLDivElement | null) => {
      wrapRef.current = node;
      registerWrap(index, node);
    },
    [index, registerWrap],
  );

  const cancelPendingFrame = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    pendingCoordsRef.current = null;
  }, []);

  useEffect(() => {
    if (reducedMotion && btnRef.current) {
      cancelPendingFrame();
      resetCardTilt(btnRef.current);
    }
  }, [reducedMotion, cancelPendingFrame]);

  useEffect(() => cancelPendingFrame, [cancelPendingFrame]);

  const flushTilt = useCallback(() => {
    rafRef.current = null;
    const el = btnRef.current;
    const coords = pendingCoordsRef.current;
    if (!el || !coords) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const px = clamp((coords.x - rect.left) / rect.width, 0, 1);
    const py = clamp((coords.y - rect.top) / rect.height, 0, 1);
    const nx = px - 0.5;
    const ny = py - 0.5;

    // Tilt the hovered corner gently toward the viewer, matching the radial sheen.
    const rotateX = ny * 2 * MAX_TILT_DEG;
    const rotateY = -nx * 2 * MAX_TILT_DEG;

    el.dataset.tilting = 'true';
    el.style.setProperty('--tilt-rx', `${rotateX.toFixed(2)}deg`);
    el.style.setProperty('--tilt-ry', `${rotateY.toFixed(2)}deg`);
    el.style.setProperty('--tilt-gx', `${(px * 100).toFixed(1)}%`);
    el.style.setProperty('--tilt-gy', `${(py * 100).toFixed(1)}%`);
  }, []);

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>) => {
      if (reducedMotion || e.pointerType !== 'mouse' || !supportsFineHover()) return;
      pendingCoordsRef.current = { x: e.clientX, y: e.clientY };
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(flushTilt);
      }
    },
    [reducedMotion, flushTilt],
  );

  const handlePointerLeave = useCallback(() => {
    cancelPendingFrame();
    if (btnRef.current) {
      resetCardTilt(btnRef.current);
    }
  }, [cancelPendingFrame]);

  const handleFocus = useCallback(() => {
    const wrap = wrapRef.current;
    if (wrap && wrap.dataset.revealed !== 'true') {
      wrap.style.setProperty('--mode-enter-delay', '0ms');
      wrap.dataset.revealed = 'true';
    }
  }, []);

  const handleAnimationEnd = useCallback((e: React.AnimationEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget && e.animationName === 'modeCardEnter') {
      e.currentTarget.dataset.instant = 'true';
    }
  }, []);

  return (
    <div
      ref={setWrapNode}
      data-card-index={index}
      onAnimationEnd={handleAnimationEnd}
      className="mode-card-enter"
    >
      <button
        ref={btnRef}
        type="button"
        data-mode-card={mode}
        onClick={onSelect}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerCancel={handlePointerLeave}
        onFocus={handleFocus}
        className="mode-card-surface group w-full h-full flex flex-col text-left rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 hover:border-[var(--ulevo-accent)] p-5 space-y-2.5 cursor-pointer shadow-sm dark:shadow-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ulevo-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ulevo-bg)]"
      >
        <span aria-hidden="true" className="mode-card-glare" />
        <div className="relative z-10 flex items-center justify-between gap-2 w-full">
          <span className="mode-card-icon p-2.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] text-[#D97706] dark:text-[#F5C75E] group-hover:bg-[#F5C75E] group-hover:text-[#09090F]">
            <Icon className="w-5 h-5" />
          </span>
          <div className="flex items-center gap-1.5">
            {badge && (
              <span className="px-2 py-0.5 rounded bg-[#7C5CFF]/15 text-[#7C5CFF] dark:text-[#F5C75E] font-mono text-[10px] font-bold">
                {badge}
              </span>
            )}
            <span className="text-xs font-medium text-slate-500 dark:text-[#AAA8BB]">
              {targetLabel}
            </span>
          </div>
        </div>
        <h3 className="relative z-10 text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
          {title}
        </h3>
        <p className="relative z-10 text-xs text-slate-600 dark:text-[#AAA8BB] leading-relaxed">
          {description}
        </p>
      </button>
    </div>
  );
};

interface GameModeGridProps {
  items: GameModeCardItem[];
  getLabel: (mode: GameMode) => { name: string; desc: string };
  onSelectMode: (mode: GameMode, target: 'multiplayer' | 'local' | 'training') => void;
}

export const GameModeGrid: React.FC<GameModeGridProps> = ({ items, getLabel, onSelectMode }) => {
  const wrapsRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => isReducedMotionActive());
  const itemsKey = items.map((item) => item.mode).join(',');

  useEffect(() => {
    const sync = () => setReducedMotion(isReducedMotionActive());
    const unsubSettings = subscribeAudioHapticSettings(sync);
    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    mq?.addEventListener?.('change', sync);
    return () => {
      unsubSettings();
      mq?.removeEventListener?.('change', sync);
    };
  }, []);

  const registerWrap = useCallback((index: number, el: HTMLDivElement | null) => {
    if (el) {
      wrapsRef.current.set(index, el);
    } else {
      wrapsRef.current.delete(index);
    }
  }, []);

  useEffect(() => {
    const nodes = Array.from(wrapsRef.current.entries())
      .sort(([a], [b]) => a - b)
      .map(([, el]) => el);

    if (nodes.length === 0) return;

    if (reducedMotion || typeof IntersectionObserver === 'undefined') {
      for (const el of nodes) {
        el.dataset.revealed = 'true';
        el.dataset.instant = 'true';
        el.style.removeProperty('--mode-enter-delay');
      }
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .map((entry) => entry.target as HTMLDivElement)
          .filter((el) => el.dataset.revealed !== 'true')
          .sort(
            (a, b) => Number(a.dataset.cardIndex || 0) - Number(b.dataset.cardIndex || 0),
          );

        visible.forEach((el, batchIndex) => {
          const delayMs = Math.min(batchIndex, MAX_STAGGER_SLOTS) * STAGGER_STEP_MS;
          el.style.setProperty('--mode-enter-delay', `${delayMs}ms`);
          el.dataset.revealed = 'true';
          observer.unobserve(el);
        });
      },
      {
        threshold: 0.04,
      },
    );

    for (const el of nodes) {
      if (el.dataset.revealed !== 'true') {
        observer.observe(el);
      }
    }

    return () => observer.disconnect();
  }, [itemsKey, reducedMotion]);

  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {items.map((item, index) => {
        const { name, desc } = getLabel(item.mode);
        const targetLabel =
          item.target === 'multiplayer'
            ? 'Online'
            : item.target === 'training'
              ? 'Coach IA'
              : 'Mesmo Dispositivo';
        return (
          <GameModeCard
            key={item.mode}
            item={item}
            index={index}
            title={name}
            description={desc}
            targetLabel={targetLabel}
            reducedMotion={reducedMotion}
            onSelect={() => onSelectMode(item.mode, item.target)}
            registerWrap={registerWrap}
          />
        );
      })}
    </div>
  );
};
