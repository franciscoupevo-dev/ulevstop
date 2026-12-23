import React, { useCallback, useEffect, useRef, useState } from 'react';

export const TITAN_INTRO_SESSION_KEY = 'ulevo_titan_intro_seen_v1';
export const TITAN_INTRO_DURATION_MS = 1750;
export const TITAN_INTRO_EXIT_START_MS = 1280;

export interface TitanIntroOverlayProps {
  /** Called once the intro begins revealing the homepage (at exit start or skip). */
  onRevealStart?: () => void;
  /** Called once the overlay finishes and unmounts. */
  onComplete?: () => void;
}

function shouldSkipIntro(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    if (window.sessionStorage.getItem(TITAN_INTRO_SESSION_KEY) === '1') {
      return true;
    }
  } catch {
    // Ignore storage access errors in restricted webviews
  }
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return true;
    }
  } catch {
    // Ignore matchMedia errors
  }
  const root = document.documentElement;
  if (
    root.dataset.reducedMotion === 'true' ||
    root.dataset.lowPower === 'true' ||
    root.dataset.entranceFx === 'none'
  ) {
    return true;
  }
  return false;
}

function markIntroSeen(): void {
  try {
    window.sessionStorage.setItem(TITAN_INTRO_SESSION_KEY, '1');
  } catch {
    // Ignore storage access errors
  }
}

export const TitanIntroOverlay: React.FC<TitanIntroOverlayProps> = ({
  onRevealStart,
  onComplete,
}) => {
  const [phase, setPhase] = useState<'playing' | 'exiting' | 'done'>(() =>
    shouldSkipIntro() ? 'done' : 'playing',
  );
  const doneRef = useRef(phase === 'done');
  const revealedRef = useRef(false);

  const dismiss = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    markIntroSeen();
    setPhase('done');
    if (!revealedRef.current) {
      revealedRef.current = true;
      onRevealStart?.();
    }
    onComplete?.();
  }, [onComplete, onRevealStart]);

  useEffect(() => {
    if (phase === 'done') {
      markIntroSeen();
      return;
    }

    markIntroSeen();

    const exitTimer = window.setTimeout(() => {
      if (doneRef.current) return;
      setPhase('exiting');
      if (!revealedRef.current) {
        revealedRef.current = true;
        onRevealStart?.();
      }
    }, TITAN_INTRO_EXIT_START_MS);

    const doneTimer = window.setTimeout(() => {
      if (doneRef.current) return;
      doneRef.current = true;
      setPhase('done');
      onComplete?.();
    }, TITAN_INTRO_DURATION_MS);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        dismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown, { passive: true });

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
    // Run only once on initial mount so tab changes never replay the intro
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      data-testid="titan-intro-overlay"
      data-phase={phase}
      role="presentation"
      className={`titan-intro-root fixed inset-0 z-[70] flex flex-col items-center justify-center px-6 select-none pointer-events-none ${
        phase === 'exiting' ? 'titan-intro-exit' : ''
      }`}
    >
      {/* Elegant subtle radial light atmosphere (CSS-only, zero external asset wait) */}
      <div className="titan-intro-atmosphere" aria-hidden="true" />

      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full">
        {/* Official brand logo with soft scale-in, halo, and sweeping gold sheen */}
        <div className="titan-intro-logo-wrap relative mb-5 sm:mb-6">
          <div className="titan-intro-logo-halo" aria-hidden="true" />
          <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-[22px] overflow-hidden ring-1 ring-[#F5C75E]/35 shadow-[0_18px_48px_rgba(0,0,0,0.65)] bg-[#09090F]">
            <img
              src="/icon.svg"
              alt="ULEVO STOP"
              width={96}
              height={96}
              decoding="async"
              draggable={false}
              className="w-full h-full object-contain"
            />
            <div className="titan-intro-logo-sheen" aria-hidden="true" />
          </div>
        </div>

        {/* Quiet studio label */}
        <span className="titan-intro-eyebrow text-[11px] font-medium tracking-[0.28em] uppercase text-[#AAA8BB] mb-2">
          Estúdio Ulevo
        </span>

        {/* Official wordmark with smooth compositor-only arrival */}
        <div className="titan-intro-wordmark font-display text-[clamp(1.85rem,7vw,2.85rem)] font-extrabold tracking-tight leading-none text-[#F7F4EE]">
          ULEVO <span className="text-[#F5C75E]">STOP</span>
        </div>

        {/* Discreet horizontal golden light line */}
        <div className="titan-intro-line-track mt-4 sm:mt-5 w-44 sm:w-56 h-px" aria-hidden="true">
          <div className="titan-intro-line" />
        </div>
      </div>

      {/* Non-blocking subtle skip control (only interactive hit area) */}
      <button
        type="button"
        onClick={dismiss}
        aria-label="Saltar animação de entrada"
        className="titan-intro-skip pointer-events-auto absolute bottom-6 sm:bottom-8 px-4 py-2 min-h-[40px] text-xs font-medium text-[#AAA8BB] hover:text-[#F7F4EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C75E]/70 rounded-lg transition-colors cursor-pointer"
      >
        Saltar
      </button>
    </div>
  );
};
