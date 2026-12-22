import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Erro inesperado.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--ulevo-bg)] text-[var(--ulevo-text)] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[var(--ulevo-surface)] border border-[var(--ulevo-border)] p-6 space-y-4 shadow-xl">
            <h2 className="text-xl font-bold text-[var(--ulevo-accent)]">Recuperação de Sessão</h2>
            <p className="text-sm text-[var(--ulevo-muted)] break-words">
              Ocorreu uma falha isolada na vista actual: {this.state.message}
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-4 py-2.5 rounded-xl bg-[var(--ulevo-accent)] text-[var(--ulevo-accent-ink)] font-semibold text-sm cursor-pointer"
              >
                Tentar Recuperar
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2.5 rounded-xl bg-[var(--ulevo-surface-alt)] border border-[var(--ulevo-border)] text-[var(--ulevo-text)] font-semibold text-sm cursor-pointer"
              >
                Recarregar Aplicação
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
