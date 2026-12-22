import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  RefreshCw,
  Share,
  Smartphone,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface NetworkInfoLike {
  effectiveType?: string;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface PWAInstallButtonProps {
  label?: string;
  variant?: 'button' | 'card';
  onNotify?: (msg: string) => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  label = 'Instalar App',
  variant = 'button',
  onNotify,
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [platformTab, setPlatformTab] = useState<'android' | 'ios'>(() =>
    isIOS ? 'ios' : 'android',
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isIOS) setPlatformTab('ios');
  }, [isIOS]);

  useEffect(() => {
    if (!showGuide) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showGuide]);

  if (isInstalled) return null;

  const handleAction = async () => {
    if (isInstallable) {
      const ok = await install();
      if (ok) {
        onNotify?.('ULEVO STOP instalado com sucesso!');
      }
      return;
    }
    setPlatformTab(isIOS ? 'ios' : 'android');
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.origin : '';
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      onNotify?.('Link copiado! Abre no Chrome ou Safari do telemóvel para instalar.');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      onNotify?.('Copia manualmente o endereço da barra do navegador.');
    }
  };

  const triggerNode =
    variant === 'card' ? (
      <div className="rounded-2xl bg-gradient-to-br from-[#F5C75E]/15 via-white to-[#7C5CFF]/10 dark:from-[#F5C75E]/15 dark:via-[#131320] dark:to-[#7C5CFF]/15 border border-[#F5C75E]/40 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[#F5C75E]/20 border border-[#F5C75E]/40 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5 text-[#D97706] dark:text-[#F5C75E]" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE]">
              Instalar Aplicativo no Telemóvel
            </h3>
            <p className="text-xs text-slate-600 dark:text-[#AAA8BB] mt-0.5">
              Adiciona o ULEVO STOP ao ecrã inicial para abrir em ecrã inteiro e jogar offline
              (Modo Local e Bot IA).
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleAction()}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] text-xs font-bold hover:bg-[#ffdf91] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
        >
          {isInstallable ? (
            <Download className="w-4 h-4 shrink-0" />
          ) : (
            <Smartphone className="w-4 h-4 shrink-0" />
          )}
          {label}
        </button>
      </div>
    ) : (
      <button
        type="button"
        onClick={() => void handleAction()}
        data-testid="pwa-install-btn"
        className="inline-flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-[#F5C75E]/45 text-xs font-semibold text-amber-700 dark:text-[#F5C75E] hover:bg-[#F5C75E]/15 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[48px]"
      >
        {isInstallable ? (
          <Download className="w-4 h-4 shrink-0" />
        ) : isIOS ? (
          <Share className="w-4 h-4 shrink-0" />
        ) : (
          <Smartphone className="w-4 h-4 shrink-0" />
        )}
        {label}
      </button>
    );

  return (
    <>
      {triggerNode}

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Instalar ULEVO STOP no telemóvel"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/15 p-5 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#F5C75E]/20 border border-[#F5C75E]/40 flex items-center justify-center shrink-0">
                  <Smartphone className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-[#F7F4EE]">
                    Instalar no Telemóvel
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-[#AAA8BB]">
                    Acesso rápido como aplicativo nativo
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Fechar guia de instalação"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer min-w-[36px] min-h-[36px] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/10">
              <button
                type="button"
                onClick={() => setPlatformTab('android')}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer min-h-[38px] ${
                  platformTab === 'android'
                    ? 'bg-[#F5C75E] text-[#09090F]'
                    : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Android
              </button>
              <button
                type="button"
                onClick={() => setPlatformTab('ios')}
                className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer min-h-[38px] ${
                  platformTab === 'ios'
                    ? 'bg-[#F5C75E] text-[#09090F]'
                    : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                iPhone / iPad
              </button>
            </div>

            {platformTab === 'android' ? (
              <ol className="text-xs text-slate-600 dark:text-[#AAA8BB] space-y-2.5 list-decimal list-inside leading-relaxed">
                <li>
                  Abre o link no <strong className="text-slate-900 dark:text-[#F7F4EE]">Chrome</strong>,{' '}
                  <strong className="text-slate-900 dark:text-[#F7F4EE]">Edge</strong> ou{' '}
                  <strong className="text-slate-900 dark:text-[#F7F4EE]">Samsung Internet</strong>.
                </li>
                <li>
                  Toca no menu <strong className="text-slate-900 dark:text-[#F7F4EE]">⋮</strong> (canto superior direito).
                </li>
                <li>
                  Escolhe <strong className="text-slate-900 dark:text-[#F7F4EE]">Instalar aplicativo</strong> ou{' '}
                  <strong className="text-slate-900 dark:text-[#F7F4EE]">Adicionar ao ecrã inicial</strong> e confirma.
                </li>
              </ol>
            ) : (
              <ol className="text-xs text-slate-600 dark:text-[#AAA8BB] space-y-2.5 list-decimal list-inside leading-relaxed">
                <li>
                  Abre o link no <strong className="text-slate-900 dark:text-[#F7F4EE]">Safari</strong> do iPhone ou iPad.
                </li>
                <li>
                  Toca no botão <strong className="text-slate-900 dark:text-[#F7F4EE]">Partilhar</strong>{' '}
                  (<Share className="inline w-3.5 h-3.5 -mt-0.5 text-[#D97706] dark:text-[#F5C75E]" />) na barra inferior.
                </li>
                <li>
                  Desliza e toca em{' '}
                  <strong className="text-slate-900 dark:text-[#F7F4EE]">Adicionar ao Ecrã Principal</strong>, depois em{' '}
                  <strong className="text-slate-900 dark:text-[#F7F4EE]">Adicionar</strong>.
                </li>
              </ol>
            )}

            {isInIframe && (
              <p className="text-[11px] text-amber-700 dark:text-[#F5C75E] bg-amber-50 dark:bg-[#F5C75E]/10 border border-amber-200 dark:border-[#F5C75E]/30 rounded-xl px-3 py-2">
                Estás numa pré-visualização. Copia o link e abre directamente no navegador do telemóvel para instalar.
              </p>
            )}

            <div className="flex flex-col gap-2 pt-1">
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-slate-100 dark:bg-[#1B1B2E] border border-slate-200 dark:border-white/15 text-slate-900 dark:text-[#F7F4EE] text-xs font-semibold hover:bg-slate-200 dark:hover:bg-white/10 cursor-pointer min-h-[42px]"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Link copiado!' : 'Copiar Link da App'}
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full py-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] text-xs font-bold hover:bg-[#ffdf91] cursor-pointer min-h-[42px]"
              >
                Percebi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

const ProdSWUpdateToast: React.FC = () => {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError() {
      // Fail gracefully in restricted WebViews without blocking gameplay
    },
  });

  if (!needRefresh) return null;

  return (
    <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[var(--ulevo-surface)] border border-[var(--ulevo-accent)]/40 text-[var(--ulevo-text)] text-xs font-semibold shadow-xl">
      <RefreshCw className="w-4 h-4 text-[var(--ulevo-accent)] shrink-0" />
      <span>Nova versão pronta</span>
      <button
        type="button"
        onClick={() => void updateServiceWorker(true)}
        className="px-2 py-1 rounded-lg bg-[var(--ulevo-accent)] text-[var(--ulevo-accent-ink)] font-bold cursor-pointer"
      >
        Atualizar
      </button>
      <button
        type="button"
        onClick={() => setNeedRefresh(false)}
        aria-label="Dispensar aviso de actualização"
        className="text-[var(--ulevo-muted)] hover:text-[var(--ulevo-text)] cursor-pointer"
      >
        ✕
      </button>
    </div>
  );
};

export const OfflineIndicator: React.FC = () => {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [isSlowNetwork, setIsSlowNetwork] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistrations()
        .then((regs) => {
          for (const reg of regs) {
            const url =
              reg.active?.scriptURL || reg.waiting?.scriptURL || reg.installing?.scriptURL || '';
            if (url.includes('dev-sw.js')) {
              void reg.unregister();
            }
          }
        })
        .catch(() => {});
    }

    const on = () => setOnline(true);
    const off = () => setOnline(false);

    const conn = (navigator as unknown as { connection?: NetworkInfoLike }).connection;
    const syncNetworkQuality = () => {
      if (!conn) {
        setIsSlowNetwork(false);
        return;
      }
      const slowType =
        conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g' || conn.effectiveType === '3g';
      setIsSlowNetwork(Boolean(conn.saveData || slowType));
    };
    syncNetworkQuality();
    conn?.addEventListener?.('change', syncNetworkQuality);

    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      conn?.removeEventListener?.('change', syncNetworkQuality);
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  if (online && !isSlowNetwork && !import.meta.env.PROD) return null;

  return (
    <div className="fixed bottom-16 md:bottom-4 left-4 z-50 flex flex-col gap-2 max-w-xs pointer-events-none">
      {!online && (
        <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/95 text-[#09090F] text-xs font-semibold shadow-lg">
          <WifiOff className="w-4 h-4 shrink-0" />
          Sem ligação: Modo Local e Bot IA offline disponíveis
        </div>
      )}
      {online && isSlowNetwork && (
        <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-cyan-950/90 border border-cyan-400/40 backdrop-blur-md text-cyan-100 text-xs font-semibold shadow-lg">
          <Wifi className="w-4 h-4 shrink-0 text-cyan-300" />
          Rede Móvel Lenta · Poupança & Reconexão Activas
        </div>
      )}
      {import.meta.env.PROD && <ProdSWUpdateToast />}
    </div>
  );
};
