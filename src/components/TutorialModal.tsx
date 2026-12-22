import React, { useEffect, useState } from 'react';
import {
  Brain,
  ChevronLeft,
  ChevronRight,
  Crown,
  Gamepad2,
  HelpCircle,
  Palette,
  Sparkles,
  Square,
  Trophy,
  X,
} from 'lucide-react';

interface TutorialModalProps {
  open: boolean;
  onClose: () => void;
  onGoToMultiplayer?: () => void;
  onGoToTraining?: () => void;
}

const STEPS = [
  {
    icon: Gamepad2,
    tag: 'Passo 1 de 5 · Arena Completa',
    title: '17 Modos Competitivos + Modo Espectador',
    body: 'Explora os 9 modos clássicos (Clássico, Relâmpago, Sobrevivência, Duelo, Equipas, Torneio, Personalizado, Treino Solo e Passa & Joga) mais 8 formatos 2.0 (Campeonato Nacional, Mundial, Desafio Diário, Maratona, Eliminatória e mais). Podes também entrar em qualquer sala apenas para assistir e torcer ao vivo!',
    tip: 'Dica: Usa o código de sala na barra inicial para entrar como jogador ou espectador.',
  },
  {
    icon: Square,
    tag: 'Passo 2 de 5 · Velocidade & Unicidade',
    title: 'Sorteio da Letra & Botão STOP',
    body: 'Em cada ronda, uma letra é sorteada no servidor. Preenche o máximo de categorias com palavras válidas que comecem por essa letra. Respostas únicas valem mais pontos do que respostas repetidas pelos adversários.',
    tip: 'Quando tiveres as respostas mínimas preenchidas, carrega em STOP para congelar o cronómetro dos rivais.',
  },
  {
    icon: Brain,
    tag: 'Passo 3 de 5 · Justiça & Coach IA',
    title: 'Revisão por Votos & Treino Adaptativo',
    body: 'Na fase de revisão, os jogadores podem contestar e votar na validade das respostas em tempo real. No modo Treino Solo ou pós-partida, o Ultra Coach IA analisa os teus pontos fracos, sugere dicas e explica palavras.',
    tip: 'Todas as partidas verificadas são validadas pelo servidor antes de atribuir XP e troféus.',
  },
  {
    icon: Trophy,
    tag: 'Passo 4 de 5 · Angola & Internacional',
    title: 'Ligas Provinciais, Torneios, Clubes & Missões',
    body: 'Compete pela tua província de Angola ou país nos rankings globais, semanais, mensais e de temporada. Cria ou junta-te a torneios, clãs, adiciona amigos com chat privado e resgata missões diárias.',
    tip: 'Podes rever rondas anteriores no Histórico de Partidas e repetir o modo num só clique.',
  },
  {
    icon: Palette,
    tag: 'Passo 5 de 5 · Experiência Personalizada',
    title: '7 Temas Ultra, Áudio Central & Vibração',
    body: 'No ícone de som do topo ou no teu Perfil, ajusta separadamente o volume da música ambiente e dos efeitos, escolhe pacotes de som (incluindo Marimba AO), ativa vibração tátil, reduz animações e equipa molduras, avatares e títulos.',
    tip: 'Também funciona em modo local offline para jogar com amigos no mesmo telemóvel.',
  },
];

export const TUTORIAL_DISMISSED_KEY = 'ulevo_tutorial_dismissed';

export const TutorialModal: React.FC<TutorialModalProps> = ({
  open,
  onClose,
  onGoToMultiplayer,
  onGoToTraining,
}) => {
  const [stepIdx, setStepIdx] = useState(0);
  const [dontShowAgain, setDontShowAgain] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TUTORIAL_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (!open) return;
    setStepIdx(0);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const step = STEPS[stepIdx];
  const Icon = step.icon;

  const handleToggleDismiss = (checked: boolean) => {
    setDontShowAgain(checked);
    try {
      localStorage.setItem(TUTORIAL_DISMISSED_KEY, String(checked));
    } catch {
      // Ignore storage failures
    }
  };

  const handleFinish = () => {
    handleToggleDismiss(true);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tutorial-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2 text-xs font-bold text-[#D97706] dark:text-[#F5C75E]">
            <HelpCircle className="w-4 h-4" />
            <span>Tutorial Interactivo · ULEVO STOP 2.0</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar tutorial"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-[#AAA8BB] dark:hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step progress pills */}
        <div className="px-6 pt-4 flex items-center gap-1.5">
          {STEPS.map((s, idx) => (
            <button
              key={s.title}
              type="button"
              onClick={() => setStepIdx(idx)}
              aria-label={`Ir para passo ${idx + 1}`}
              className={`h-1.5 flex-1 rounded-full transition-colors cursor-pointer ${
                idx === stepIdx
                  ? 'bg-[#F5C75E]'
                  : idx < stepIdx
                    ? 'bg-[#7C5CFF]'
                    : 'bg-slate-200 dark:bg-white/10'
              }`}
            />
          ))}
        </div>

        {/* Body */}
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#F5C75E]/15 border border-[#F5C75E]/35 flex items-center justify-center shrink-0">
              <Icon className="w-6 h-6 text-[#D97706] dark:text-[#F5C75E]" />
            </div>
            <div>
              <p className="text-[11px] font-mono font-bold uppercase text-[#7C5CFF] dark:text-[#F5C75E]">
                {step.tag}
              </p>
              <h3
                id="tutorial-modal-title"
                className="text-lg font-extrabold text-slate-900 dark:text-[#F7F4EE]"
              >
                {step.title}
              </h3>
            </div>
          </div>

          <p className="text-sm text-slate-600 dark:text-[#AAA8BB] leading-relaxed">{step.body}</p>

          <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 p-3.5 text-xs text-slate-700 dark:text-[#F7F4EE] flex items-start gap-2">
            <Sparkles className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E] shrink-0 mt-0.5" />
            <span>{step.tip}</span>
          </div>

          {stepIdx === STEPS.length - 1 && (onGoToMultiplayer || onGoToTraining) && (
            <div className="grid sm:grid-cols-2 gap-2 pt-1">
              {onGoToMultiplayer && (
                <button
                  type="button"
                  onClick={() => {
                    handleFinish();
                    onGoToMultiplayer();
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-xs cursor-pointer"
                >
                  <Crown className="w-4 h-4" />
                  Abrir Salas Online
                </button>
              )}
              {onGoToTraining && (
                <button
                  type="button"
                  onClick={() => {
                    handleFinish();
                    onGoToTraining();
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#7C5CFF] text-white font-bold text-xs cursor-pointer"
                >
                  <Brain className="w-4 h-4" />
                  Treinar com Coach IA
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#09090F]/40 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#AAA8BB] cursor-pointer">
            <input
              type="checkbox"
              checked={dontShowAgain}
              onChange={(e) => handleToggleDismiss(e.target.checked)}
              className="accent-[#F5C75E]"
            />
            Não mostrar automaticamente
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={stepIdx === 0}
              onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-[#AAA8BB] disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Anterior
            </button>
            {stepIdx < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => setStepIdx((i) => Math.min(STEPS.length - 1, i + 1))}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[#F5C75E] text-[#09090F] text-xs font-bold cursor-pointer"
              >
                Seguinte
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleFinish}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-white text-xs font-bold cursor-pointer"
              >
                Começar a Jogar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
