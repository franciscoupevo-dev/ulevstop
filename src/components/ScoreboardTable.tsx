import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  Download,
  Equal,
  LayoutGrid,
  Minus,
  Square,
  Table2,
  TrendingUp,
  X,
} from 'lucide-react';

export interface ScoreboardPlayer {
  id: string;
  name: string;
  isMe?: boolean;
  isBot?: boolean;
  team?: 'gold' | 'purple' | null;
  totalScore?: number;
}

export interface ScoreboardCell {
  category: string;
  answer: string;
  isValid: boolean;
  isDuplicate: boolean;
  points: number;
}

export interface ScoreboardRoundPlayerRow {
  playerId: string;
  gained: number;
  bonus?: number;
  totalAfter: number;
  entries?: ScoreboardCell[];
}

export interface ScoreboardRound {
  round: number;
  letter: string;
  stoppedByPlayerId?: string | null;
  stoppedByName?: string | null;
  players: Record<string, ScoreboardRoundPlayerRow>;
}

export interface ScoreboardTableProps {
  players: ScoreboardPlayer[];
  rounds: ScoreboardRound[];
  categories: string[];
  exportId?: string;
  title?: string;
  compact?: boolean;
}

type TabId = 'rounds' | 'matrix' | 'evolution';
type SortKey = 'total' | 'best' | 'avg' | 'accuracy';

const SERIES_COLORS = [
  '#D97706',
  '#7C5CFF',
  '#059669',
  '#E11D48',
  '#0284C7',
  '#EA580C',
  '#4F46E5',
  '#0D9488',
];

const SERIES_DASHES = ['', '6 3', '2 3', '8 3 2 3', '4 4', '10 2', '3 2 1 2', ''];

const SWATCH_CLASSES = [
  'bg-amber-600',
  'bg-violet-500',
  'bg-emerald-600',
  'bg-rose-600',
  'bg-sky-600',
  'bg-orange-600',
  'bg-indigo-600',
  'bg-teal-600',
];

/**
 * Neutralizes spreadsheet formula injection (leading =, +, -, @, tab, CR)
 * and applies RFC 4180 CSV quoting.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const trimmedLeading = raw.replace(/^[\s]+/, '');
  const startsDangerous =
    /^[=+\-@\t\r]/.test(raw) || (trimmedLeading.length > 0 && /^[=+\-@]/.test(trimmedLeading));
  const safe = startsDangerous ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

interface ComputedPlayerStats {
  player: ScoreboardPlayer;
  colorIndex: number;
  total: number;
  bonusTotal: number;
  bestRound: number;
  avgRound: number;
  validCount: number;
  uniqueCount: number;
  attemptCount: number;
  accuracyPct: number;
  stops: number;
  rank: number;
  rankDelta: number | null;
  cumulative: number[];
}

export const ScoreboardTable: React.FC<ScoreboardTableProps> = ({
  players,
  rounds,
  categories,
  exportId = 'local',
  title = 'Tabelado da Partida',
  compact = false,
}) => {
  const [activeTab, setActiveTab] = useState<TabId>('rounds');
  const [sortKey, setSortKey] = useState<SortKey>('total');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [selectedRound, setSelectedRound] = useState<number>(() =>
    rounds.length > 0 ? rounds[rounds.length - 1].round : 1,
  );

  useEffect(() => {
    if (rounds.length > 0) {
      const exists = rounds.some((r) => r.round === selectedRound);
      if (!exists) {
        setSelectedRound(rounds[rounds.length - 1].round);
      }
    }
  }, [rounds, selectedRound]);

  const orderedRounds = useMemo(
    () => [...rounds].sort((a, b) => a.round - b.round),
    [rounds],
  );

  const playerStats = useMemo<ComputedPlayerStats[]>(() => {
    const base = players.map((player, idx) => {
      let running = 0;
      let bonusTotal = 0;
      let bestRound = 0;
      let validCount = 0;
      let uniqueCount = 0;
      let attemptCount = 0;
      let stops = 0;
      const cumulative: number[] = [];

      for (const r of orderedRounds) {
        const row = r.players[player.id];
        if (row) {
          running = row.totalAfter;
          bonusTotal += row.bonus || 0;
          if (row.gained > bestRound) bestRound = row.gained;
          if (row.entries) {
            for (const cell of row.entries) {
              attemptCount += 1;
              if (cell.isValid) {
                validCount += 1;
                if (!cell.isDuplicate) uniqueCount += 1;
              }
            }
          }
        }
        if (r.stoppedByPlayerId && r.stoppedByPlayerId === player.id) {
          stops += 1;
        }
        cumulative.push(running);
      }

      const total = orderedRounds.length > 0 ? running : (player.totalScore ?? 0);
      const avgRound = orderedRounds.length > 0 ? Math.round((total / orderedRounds.length) * 10) / 10 : 0;
      const accuracyPct = attemptCount > 0 ? Math.round((validCount / attemptCount) * 100) : 0;

      return {
        player,
        colorIndex: idx % SERIES_COLORS.length,
        total,
        bonusTotal,
        bestRound,
        avgRound,
        validCount,
        uniqueCount,
        attemptCount,
        accuracyPct,
        stops,
        rank: 1,
        rankDelta: null as number | null,
        cumulative,
      };
    });

    const currentOrder = [...base].sort((a, b) => b.total - a.total || b.uniqueCount - a.uniqueCount);
    currentOrder.forEach((item, i) => {
      item.rank = i + 1;
    });

    if (orderedRounds.length >= 2) {
      const prevIdx = orderedRounds.length - 2;
      const prevOrder = [...base].sort(
        (a, b) => (b.cumulative[prevIdx] ?? 0) - (a.cumulative[prevIdx] ?? 0),
      );
      const prevRankMap = new Map<string, number>();
      prevOrder.forEach((item, i) => prevRankMap.set(item.player.id, i + 1));
      for (const item of base) {
        const prevRank = prevRankMap.get(item.player.id);
        item.rankDelta = prevRank !== undefined ? prevRank - item.rank : null;
      }
    }

    return base;
  }, [orderedRounds, players]);

  const sortedStats = useMemo(() => {
    const mult = sortDir === 'desc' ? -1 : 1;
    return [...playerStats].sort((a, b) => {
      const av =
        sortKey === 'total'
          ? a.total
          : sortKey === 'best'
            ? a.bestRound
            : sortKey === 'avg'
              ? a.avgRound
              : a.accuracyPct;
      const bv =
        sortKey === 'total'
          ? b.total
          : sortKey === 'best'
            ? b.bestRound
            : sortKey === 'avg'
              ? b.avgRound
              : b.accuracyPct;
      if (av !== bv) return (av - bv) * mult;
      return a.rank - b.rank;
    });
  }, [playerStats, sortDir, sortKey]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const matrixRound = useMemo(
    () => orderedRounds.find((r) => r.round === selectedRound) || orderedRounds[orderedRounds.length - 1],
    [orderedRounds, selectedRound],
  );

  const matrixCategories = useMemo(() => {
    if (categories.length > 0) return categories;
    if (!matrixRound) return [];
    const seen = new Set<string>();
    for (const row of Object.values(matrixRound.players)) {
      for (const entry of row.entries || []) {
        seen.add(entry.category);
      }
    }
    return Array.from(seen);
  }, [categories, matrixRound]);

  const handleExportCsv = () => {
    if (orderedRounds.length === 0) return;
    const headers = [
      'Posição',
      'Jogador',
      ...orderedRounds.map((r) => `R${r.round} (${r.letter})`),
      'Bónus',
      'Total',
      'Melhor Ronda',
      'Média',
      'Precisão %',
      'Únicas',
      'STOPs',
    ];
    const lines = [headers.map(escapeCsvCell).join(',')];

    for (const st of [...playerStats].sort((a, b) => a.rank - b.rank)) {
      const roundCols = orderedRounds.map((r) => r.players[st.player.id]?.gained ?? 0);
      lines.push(
        [
          st.rank,
          st.player.name,
          ...roundCols,
          st.bonusTotal,
          st.total,
          st.bestRound,
          st.avgRound,
          st.accuracyPct,
          st.uniqueCount,
          st.stops,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }

    lines.push('');
    lines.push(['Ronda', 'Letra', 'Categoria', 'Jogador', 'Resposta', 'Estado', 'Pontos'].map(escapeCsvCell).join(','));
    for (const r of orderedRounds) {
      for (const p of players) {
        const entries = r.players[p.id]?.entries || [];
        for (const e of entries) {
          const status = !e.answer.trim()
            ? 'Vazia'
            : e.isValid
              ? e.isDuplicate
                ? 'Repetida'
                : 'Única'
              : 'Inválida';
          lines.push(
            [r.round, r.letter, e.category, p.name, e.answer || '-', status, e.points]
              .map(escapeCsvCell)
              .join(','),
          );
        }
      }
    }

    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const safeId = exportId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'local';
    link.href = url;
    link.download = `ulevo-tabelado-${safeId}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const chartMax = useMemo(() => {
    let peak = 20;
    for (const st of playerStats) {
      for (const val of st.cumulative) {
        if (val > peak) peak = val;
      }
    }
    return Math.ceil(peak / 20) * 20;
  }, [playerStats]);

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-45 shrink-0" />;
    return sortDir === 'desc' ? (
      <ArrowDown className="w-3 h-3 text-amber-600 dark:text-[#F5C75E] shrink-0" />
    ) : (
      <ArrowUp className="w-3 h-3 text-amber-600 dark:text-[#F5C75E] shrink-0" />
    );
  };

  return (
    <section className="rounded-xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
            <Table2 className="w-4 h-4 text-amber-600 dark:text-[#F5C75E] shrink-0" />
            <span className="truncate">{title}</span>
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {orderedRounds.length} {orderedRounds.length === 1 ? 'ronda' : 'rondas'} · {players.length}{' '}
            {players.length === 1 ? 'jogador' : 'jogadores'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Vistas do tabelado"
            className="inline-flex rounded-lg bg-slate-100 dark:bg-[#0D0D16] p-0.5 border border-slate-200 dark:border-white/10"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'rounds'}
              onClick={() => setActiveTab('rounds')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'rounds'
                  ? 'bg-white dark:bg-[#1B1B2E] text-slate-900 dark:text-[#F7F4EE] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Por Rondas
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'matrix'}
              onClick={() => setActiveTab('matrix')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'matrix'
                  ? 'bg-white dark:bg-[#1B1B2E] text-slate-900 dark:text-[#F7F4EE] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Matriz
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'evolution'}
              onClick={() => setActiveTab('evolution')}
              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'evolution'
                  ? 'bg-white dark:bg-[#1B1B2E] text-slate-900 dark:text-[#F7F4EE] shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Evolução
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={orderedRounds.length === 0}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-white/15 bg-white dark:bg-[#0D0D16] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/5 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Exportar CSV
          </button>
        </div>
      </div>

      {orderedRounds.length === 0 ? (
        <div className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
          O tabelado será preenchido assim que a primeira ronda terminar.
        </div>
      ) : activeTab === 'rounds' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-[#0D0D16]/80 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pl-4 pr-2 font-semibold w-10">#</th>
                <th className="py-2.5 px-3 font-semibold sticky left-0 z-10 bg-slate-50 dark:bg-[#0D0D16] min-w-[140px]">
                  Jogador
                </th>
                {orderedRounds.map((r) => (
                  <th key={r.round} className="py-2.5 px-2.5 font-semibold text-right whitespace-nowrap">
                    R{r.round}{' '}
                    <span className="font-mono text-amber-700 dark:text-[#F5C75E]">({r.letter})</span>
                  </th>
                ))}
                <th className="py-2.5 px-2.5 font-semibold text-right whitespace-nowrap">Bónus</th>
                <th className="py-2.5 px-2.5 font-semibold text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('best')}
                    className="inline-flex items-center gap-1 uppercase hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Melhor {sortIcon('best')}
                  </button>
                </th>
                {!compact && (
                  <th className="py-2.5 px-2.5 font-semibold text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleSort('avg')}
                      className="inline-flex items-center gap-1 uppercase hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      Média {sortIcon('avg')}
                    </button>
                  </th>
                )}
                <th className="py-2.5 px-2.5 font-semibold text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('accuracy')}
                    className="inline-flex items-center gap-1 uppercase hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Precisão {sortIcon('accuracy')}
                  </button>
                </th>
                <th className="py-2.5 px-2.5 font-semibold text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => handleSort('total')}
                    className="inline-flex items-center gap-1 uppercase hover:text-slate-900 dark:hover:text-white cursor-pointer"
                  >
                    Total {sortIcon('total')}
                  </button>
                </th>
                <th className="py-2.5 pl-2 pr-4 font-semibold text-center whitespace-nowrap" title="Variação de posição">
                  Δ
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-white/8">
              {sortedStats.map((st) => (
                <tr
                  key={st.player.id}
                  className={
                    st.player.isMe
                      ? 'bg-amber-50/70 dark:bg-[#F5C75E]/8'
                      : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.025]'
                  }
                >
                  <td className="py-2.5 pl-4 pr-2 font-mono tabular-nums font-bold text-slate-600 dark:text-slate-300">
                    {st.rank}º
                  </td>
                  <td
                    className={`py-2.5 px-3 sticky left-0 z-10 font-semibold text-slate-900 dark:text-[#F7F4EE] ${
                      st.player.isMe
                        ? 'bg-amber-50 dark:bg-[#1E1A18]'
                        : 'bg-white dark:bg-[#131320]'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${SWATCH_CLASSES[st.colorIndex]}`} aria-hidden="true" />
                      <span className="truncate max-w-[140px]">{st.player.name}</span>
                      {st.player.isMe && (
                        <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-[#F5C75E] shrink-0">
                          Tu
                        </span>
                      )}
                    </div>
                  </td>
                  {orderedRounds.map((r) => {
                    const row = r.players[st.player.id];
                    const calledStop = r.stoppedByPlayerId === st.player.id;
                    return (
                      <td
                        key={r.round}
                        className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          {calledStop && (
                            <span
                              title="Fez STOP nesta ronda"
                              className="inline-flex items-center text-rose-600 dark:text-rose-400"
                            >
                              <Square className="w-2.5 h-2.5 fill-current" />
                            </span>
                          )}
                          <span>{row ? (row.gained > 0 ? `+${row.gained}` : row.gained) : '—'}</span>
                        </span>
                      </td>
                    );
                  })}
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-violet-700 dark:text-violet-300">
                    {st.bonusTotal > 0 ? `+${st.bonusTotal}` : '0'}
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {st.bestRound}
                  </td>
                  {!compact && (
                    <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {st.avgRound.toFixed(1)}
                    </td>
                  )}
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200">
                    {st.accuracyPct}%
                  </td>
                  <td className="py-2.5 px-2.5 text-right font-mono tabular-nums font-extrabold text-slate-900 dark:text-[#F5C75E]">
                    {st.total}
                  </td>
                  <td className="py-2.5 pl-2 pr-4 text-center font-mono tabular-nums">
                    {st.rankDelta === null || st.rankDelta === 0 ? (
                      <span className="inline-flex items-center justify-center text-slate-400" aria-label="Sem variação">
                        <Minus className="w-3 h-3" />
                      </span>
                    ) : st.rankDelta > 0 ? (
                      <span className="inline-flex items-center gap-0.5 font-bold text-emerald-600 dark:text-emerald-400">
                        <ArrowUp className="w-3 h-3" />
                        {st.rankDelta}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-0.5 font-bold text-rose-600 dark:text-rose-400">
                        <ArrowDown className="w-3 h-3" />
                        {Math.abs(st.rankDelta)}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : activeTab === 'matrix' && matrixRound ? (
        <div>
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0D0D16]/60 flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <span>Ronda:</span>
              <select
                value={matrixRound.round}
                onChange={(e) => setSelectedRound(Number(e.target.value))}
                className="rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#151526] px-2.5 py-1 text-xs font-semibold text-slate-900 dark:text-[#F7F4EE] focus:outline-none focus:ring-2 focus:ring-[#7C5CFF]/50"
              >
                {orderedRounds.map((r) => (
                  <option key={r.round} value={r.round}>
                    Ronda {r.round} — Letra {r.letter}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400">
              {matrixRound.stoppedByName && (
                <span>STOP: <strong className="text-rose-600 dark:text-rose-400">{matrixRound.stoppedByName}</strong></span>
              )}
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <Check className="w-3 h-3" /> Única
              </span>
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300">
                <Equal className="w-3 h-3" /> Repetida
              </span>
              <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                <X className="w-3 h-3" /> Inválida
              </span>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-[#0D0D16]/80 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 px-4 font-semibold sticky left-0 z-10 bg-slate-50 dark:bg-[#0D0D16] min-w-[140px]">
                    Categoria
                  </th>
                  {players.map((p) => (
                    <th key={p.id} className="py-2.5 px-3 font-semibold min-w-[145px] whitespace-nowrap">
                      {p.name}
                      {p.isMe ? ' (Tu)' : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/8">
                {matrixCategories.map((cat) => (
                  <tr key={cat}>
                    <td className="py-2 px-4 font-semibold text-slate-800 dark:text-slate-100 sticky left-0 z-10 bg-white dark:bg-[#131320]">
                      {cat}
                    </td>
                    {players.map((p) => {
                      const entry = matrixRound.players[p.id]?.entries?.find((e) => e.category === cat);
                      if (!entry || !entry.answer.trim()) {
                        return (
                          <td key={p.id} className="py-2 px-3 text-slate-400 dark:text-slate-500 font-mono">
                            — <span className="text-[10px]">0</span>
                          </td>
                        );
                      }
                      const stateIcon = entry.isValid ? (
                        entry.isDuplicate ? (
                          <Equal className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300 shrink-0" aria-label="Repetida" />
                        ) : (
                          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-label="Única" />
                        )
                      ) : (
                        <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" aria-label="Inválida" />
                      );
                      const cellBg = entry.isValid
                        ? entry.isDuplicate
                          ? 'bg-amber-50/70 dark:bg-amber-500/8'
                          : 'bg-emerald-50/70 dark:bg-emerald-500/8'
                        : 'bg-rose-50/60 dark:bg-rose-500/8';
                      return (
                        <td key={p.id} className={`py-2 px-3 ${cellBg}`}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              {stateIcon}
                              <span
                                className={`truncate max-w-[110px] font-medium ${
                                  entry.isValid
                                    ? 'text-slate-900 dark:text-slate-100'
                                    : 'line-through text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {entry.answer}
                              </span>
                            </span>
                            <span className="font-mono tabular-nums text-[11px] font-bold text-slate-700 dark:text-slate-200 shrink-0">
                              {entry.points > 0 ? `+${entry.points}` : entry.points}
                            </span>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="p-4 space-y-4">
          <div className="rounded-lg bg-slate-50/80 dark:bg-[#0D0D16] border border-slate-200 dark:border-white/10 p-3">
            <svg
              viewBox="0 0 640 220"
              role="img"
              aria-label="Gráfico de evolução acumulada de pontuação por ronda"
              className="w-full max-w-4xl mx-auto h-auto max-h-64 overflow-visible block"
            >
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = 185 - ratio * 160;
                const val = Math.round(chartMax * ratio);
                return (
                  <g key={ratio}>
                    <line
                      x1="44"
                      x2="616"
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-200 dark:text-white/10"
                      strokeWidth="1"
                    />
                    <text
                      x="38"
                      y={y + 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="currentColor"
                      className="text-slate-500 dark:text-slate-400 font-mono"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {orderedRounds.map((r, idx) => {
                const x =
                  orderedRounds.length === 1
                    ? 330
                    : 52 + (idx / (orderedRounds.length - 1)) * 556;
                return (
                  <text
                    key={r.round}
                    x={x}
                    y="206"
                    textAnchor="middle"
                    fontSize="10"
                    fill="currentColor"
                    className="text-slate-500 dark:text-slate-400 font-mono"
                  >
                    R{r.round} ({r.letter})
                  </text>
                );
              })}

              {playerStats.map((st) => {
                const color = SERIES_COLORS[st.colorIndex];
                const dash = SERIES_DASHES[st.colorIndex];
                const pts = st.cumulative.map((val, idx) => {
                  const x =
                    orderedRounds.length === 1
                      ? 330
                      : 52 + (idx / (orderedRounds.length - 1)) * 556;
                  const y = 185 - (Math.max(0, val) / chartMax) * 160;
                  return { x, y, val };
                });
                const polylinePoints = pts.map((pt) => `${pt.x},${pt.y}`).join(' ');
                return (
                  <g key={st.player.id}>
                    {pts.length > 1 && (
                      <polyline
                        fill="none"
                        stroke={color}
                        strokeWidth={st.player.isMe ? 3 : 2.2}
                        strokeDasharray={dash || undefined}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        points={polylinePoints}
                      />
                    )}
                    {pts.map((pt, i) => (
                      <circle
                        key={i}
                        cx={pt.x}
                        cy={pt.y}
                        r={st.player.isMe ? 4.2 : 3.4}
                        fill={color}
                      />
                    ))}
                  </g>
                );
              })}
            </svg>

            <div className="mt-2 pt-2 border-t border-slate-200 dark:border-white/10 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
              {[...playerStats]
                .sort((a, b) => a.rank - b.rank)
                .map((st) => (
                  <span key={st.player.id} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                    <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${SWATCH_CLASSES[st.colorIndex]}`} aria-hidden="true" />
                    <span className="font-semibold">{st.player.name}</span>
                    <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {st.total} pts
                    </span>
                  </span>
                ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-2 px-3 font-semibold">Jogador</th>
                  <th className="py-2 px-3 font-semibold text-right">Precisão</th>
                  <th className="py-2 px-3 font-semibold text-right">Únicas</th>
                  <th className="py-2 px-3 font-semibold text-right">STOPs</th>
                  <th className="py-2 px-3 font-semibold text-right">Melhor Ronda</th>
                  <th className="py-2 px-3 font-semibold text-right">Média</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/80 dark:divide-white/8">
                {[...playerStats]
                  .sort((a, b) => a.rank - b.rank)
                  .map((st) => (
                    <tr key={st.player.id}>
                      <td className="py-2 px-3 font-semibold text-slate-900 dark:text-[#F7F4EE]">
                        {st.player.name}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{st.accuracyPct}%</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                        {st.uniqueCount}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400 font-semibold">
                        {st.stops}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{st.bestRound}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{st.avgRound.toFixed(1)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
};

export interface ScoreboardModalProps extends ScoreboardTableProps {
  open: boolean;
  onClose: () => void;
}

export const ScoreboardModal: React.FC<ScoreboardModalProps> = ({ open, onClose, ...tableProps }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={tableProps.title || 'Tabelado da Partida'}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-5xl max-h-[88vh] flex flex-col rounded-2xl bg-slate-50 dark:bg-[#0D0D16] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-[#F7F4EE]">
            {tableProps.title || 'Tabelado da Partida'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar tabelado"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-white/10 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3 sm:p-4 overflow-y-auto">
          <ScoreboardTable {...tableProps} title="Classificação & Histórico" />
        </div>
      </div>
    </div>
  );
};
