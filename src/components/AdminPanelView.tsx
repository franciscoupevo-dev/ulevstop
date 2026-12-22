import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Ban,
  Bot,
  CheckCircle2,
  Crown,
  Database,
  DoorClosed,
  FolderPlus,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { CURRENT_SEASON } from '../shared/gameEngine.ts';
import type { AdminRoleInfo, AdminRoleTier, GameMode, LanguageCode } from '../shared/gameTypes.ts';
import { authFetch } from '../lib/firebase.ts';
import {
  type AdminAuditDoc,
  type AdminMemberDoc,
  type AppConfigDoc,
  type CategoryPackDoc,
  type MatchRecordDoc,
  type PublicProfileDoc,
  type ReportDoc,
  type SeasonDoc,
  type TournamentDoc,
  deleteCategoryPack,
  fetchAdminDashboardData,
  fetchAppConfig,
  recordAdminAuditLog,
  resolveModerationReport,
  saveAppConfig,
  saveCategoryPack,
  saveSeasonConfig,
  setAdminRole,
  setPlayerBanStatus,
  updateTournamentState,
} from '../lib/firestoreService.ts';

interface ServerMetrics {
  uptimeSeconds: number;
  memoryMb: number;
  totalRooms: number;
  activeMatches: number;
  onlinePlayers: number;
  connectedSockets: number;
  activeRooms?: Array<{
    code: string;
    title: string;
    mode: GameMode;
    phase: string;
    playerCount: number;
    spectatorCount: number;
    round: number;
  }>;
  aiTelemetry?: {
    totalRequests: number;
    cacheHits: number;
    dedupHits: number;
    upstreamCalls: number;
    fallbackCalls: number;
    errors429: number;
    errors503: number;
    otherErrors: number;
    lastLatencyMs: number;
    cacheSize: number;
  };
  httpTelemetry?: {
    totalApiRequests: number;
    errors4xx: number;
    errors5xx: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
  };
  securityEvents?: Array<{
    id: string;
    time: string;
    actor: string;
    action: string;
    detail: string;
  }>;
  storeBackend?: string;
  redisAdapterActive?: boolean;
  redis?: {
    configured: boolean;
    provider: string;
    selection: string;
    syncMode: 'upstash_remote' | 'redis_remote' | 'single_instance_fallback' | 'single_instance_local' | string;
    instanceId: string;
    activeInstances: number;
    tls: boolean;
    protocol: string | null;
    status: string;
    healthy: boolean;
    fallbackActive: boolean;
    adapterKey: string;
    redactedUrl: string | null;
    latencyMs: number | null;
    reconnectCount: number;
    consecutiveFailures: number;
    lastCheckedAt: string | null;
    lastError: string | null;
    verification: {
      pingOk: boolean;
      setGetDelOk: boolean;
      pubSubOk: boolean;
      adapterAttached: boolean;
      latencyMs: number | null;
      verifiedAt: string | null;
      error: string | null;
    };
  };
  wsTelemetry?: {
    totalConnections: number;
    totalReconnects: number;
    totalDisconnects: number;
    duplicateStopsRejected: number;
  };
  recentLogs?: Array<{
    id: string;
    time: string;
    level: 'info' | 'warn' | 'error';
    scope: string;
    message: string;
  }>;
  actorRole?: AdminRoleTier;
  adminAlignment?: {
    runtimeAdminEmail: string;
    firestoreRulesSuperAdminEmail: string;
    aligned: boolean;
    secondaryAdminCount: number;
    requiresOwnerConfirmation: boolean;
  };
  recentErrors: Array<{ id: string; time: string; route: string; message: string }>;
}

interface SystemHealthReport {
  ok: boolean;
  overallStatus: 'healthy' | 'degraded' | 'critical';
  checkedAt: string;
  uptimeSeconds: number;
  uptimeFormatted: string;
  memoryMb: number;
  heapUsedMb: number;
  environment: {
    nodeEnv: string;
    isProduction: boolean;
    multiInstance: boolean;
    appUrl: string;
    sessionSecretStatus: string;
    configReady: boolean;
    legacyAivenIgnored: boolean;
  };
  services: {
    redis: {
      status: string;
      healthy: boolean;
      syncMode: string;
      tls: boolean;
      latencyMs: number | null;
      activeInstances: number;
      reconnectCount: number;
    };
    firebase: {
      configured: boolean;
      superAdminAligned: boolean;
      firestoreRulesSuperAdminEmail: string;
      runtimeAdminEmail: string;
    };
    socketIo: {
      status: string;
      connectedSockets: number;
      onlinePlayers: number;
      totalRooms: number;
      activeMatches: number;
    };
    apis: {
      totalApiRequests: number;
      errors4xx: number;
      errors5xx: number;
      avgLatencyMs: number;
      p95LatencyMs: number;
    };
    ai: {
      configured: boolean;
      totalRequests: number;
      cacheHits: number;
    };
  };
  alerts: Array<{ severity: 'critical' | 'warn' | 'info'; scope: string; message: string }>;
  securitySummary: {
    totalEvents: number;
    criticalBlockedCount: number;
    errorCount: number;
  };
}

interface AdminPanelViewProps {
  user: User;
  actorRole: AdminRoleTier | null;
  actorPermissions: string[];
  onNotify: (msg: string) => void;
}

type AdminSection = 'overview' | 'rooms' | 'players' | 'events' | 'audit';

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  user,
  actorRole,
  actorPermissions,
  onNotify,
}) => {
  const [section, setSection] = useState<AdminSection>('overview');
  const [metrics, setMetrics] = useState<ServerMetrics | null>(null);
  const [systemHealth, setSystemHealth] = useState<SystemHealthReport | null>(null);
  const [profiles, setProfiles] = useState<PublicProfileDoc[]>([]);
  const [reports, setReports] = useState<ReportDoc[]>([]);
  const [matches, setMatches] = useState<MatchRecordDoc[]>([]);
  const [categories, setCategories] = useState<CategoryPackDoc[]>([]);
  const [tournaments, setTournaments] = useState<TournamentDoc[]>([]);
  const [seasons, setSeasons] = useState<SeasonDoc[]>([]);
  const [adminLogs, setAdminLogs] = useState<AdminAuditDoc[]>([]);
  const [admins, setAdmins] = useState<AdminMemberDoc[]>([]);
  const [serverRoles, setServerRoles] = useState<AdminRoleInfo[]>([]);
  const [playerQuery, setPlayerQuery] = useState('');

  // Super Admin delegation form
  const [delegateUid, setDelegateUid] = useState('');
  const [delegateEmail, setDelegateEmail] = useState('');
  const [delegateRole, setDelegateRole] = useState<'admin' | 'moderator'>('moderator');

  const [config, setConfig] = useState<AppConfigDoc>({
    maxPlayersPerRoom: 12,
    defaultRoundDuration: 90,
    maintenanceMode: false,
    featuredEventTitle: 'Temporada 1 · Ascensão de Luanda',
  });
  const [newPackName, setNewPackName] = useState('');
  const [newPackLang, setNewPackLang] = useState<LanguageCode>('pt-AO');
  const [newPackItems, setNewPackItems] = useState('');
  const [seasonTitle, setSeasonTitle] = useState(CURRENT_SEASON.name['pt-AO']);
  const [seasonTheme, setSeasonTheme] = useState('Cultura de Angola & Luanda Prime');
  const [logLevelFilter, setLogLevelFilter] = useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [loading, setLoading] = useState(true);
  const [verifyingRedis, setVerifyingRedis] = useState(false);

  const actor = { uid: user.uid, email: user.email || 'admin@ulevo.ao' };
  const effectiveRole = metrics?.actorRole || actorRole;
  const canManageRoles = effectiveRole === 'super_admin' || actorPermissions.includes('roles:manage');
  const canBanUsers = effectiveRole === 'super_admin' || actorPermissions.includes('users:ban');
  const canEditConfig = effectiveRole === 'super_admin' || actorPermissions.includes('config:write');
  const canEditSeasons = effectiveRole === 'super_admin' || actorPermissions.includes('seasons:write');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [metricsResp, healthResp, fsData, appCfg, rolesResp] = await Promise.all([
        authFetch('/api/admin/metrics'),
        authFetch('/api/admin/system-health').catch(() => null),
        fetchAdminDashboardData(),
        fetchAppConfig(true),
        canManageRoles ? authFetch('/api/admin/roles').catch(() => null) : Promise.resolve(null),
      ]);
      if (metricsResp.ok) {
        setMetrics((await metricsResp.json()) as ServerMetrics);
      }
      if (healthResp?.ok) {
        setSystemHealth((await healthResp.json()) as SystemHealthReport);
      }
      if (rolesResp?.ok) {
        const rJson = (await rolesResp.json()) as { roles?: AdminRoleInfo[] };
        setServerRoles(rJson.roles || []);
      }
      setProfiles(fsData.profiles);
      setReports(fsData.reports);
      setMatches(fsData.matches);
      setCategories(fsData.categories);
      setTournaments(fsData.tournaments);
      setSeasons(fsData.seasons);
      setAdminLogs(fsData.adminLogs);
      setAdmins(fsData.admins);
      if (appCfg) setConfig(appCfg);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao carregar painel admin.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleSaveConfig = async () => {
    try {
      await saveAppConfig(config);
      await recordAdminAuditLog({
        adminUid: actor.uid,
        adminEmail: actor.email,
        action: 'APP_CONFIG_SAVED',
        details: `Config global actualizada (evento: ${config.featuredEventTitle})`,
      });
      onNotify('Configurações globais actualizadas.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao guardar configurações.');
    }
  };

  const handleCloseRoom = async (code: string) => {
    try {
      const resp = await authFetch(`/api/admin/rooms/${encodeURIComponent(code)}/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Sala encerrada pela moderação ULEVO.' }),
      });
      if (!resp.ok) throw new Error('Falha ao encerrar sala.');
      await recordAdminAuditLog({
        adminUid: actor.uid,
        adminEmail: actor.email,
        action: 'ROOM_CLOSED',
        details: `Sala ${code} encerrada via painel admin`,
      });
      onNotify(`Sala ${code} encerrada.`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao encerrar sala.');
    }
  };

  const handleVerifyRedis = async () => {
    setVerifyingRedis(true);
    try {
      const resp = await authFetch('/api/admin/redis/verify', { method: 'POST' });
      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        redis?: ServerMetrics['redis'];
        error?: string;
      };
      if (!resp.ok) {
        throw new Error(data.error || 'Falha ao verificar Redis.');
      }
      if (data.redis) {
        setMetrics((prev) => (prev ? { ...prev, redis: data.redis } : prev));
      }
      onNotify(
        data.ok
          ? 'Verificação Redis concluída com sucesso (PING, SET/GET/DEL e Pub/Sub).'
          : 'Redis indisponível ou em modo de fallback de instância única.',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao verificar Redis.');
    } finally {
      setVerifyingRedis(false);
    }
  };

  const handleCreateOfficialPack = async () => {
    const items = newPackItems
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!newPackName.trim() || items.length === 0) {
      onNotify('Preenche o nome e as categorias.');
      return;
    }
    try {
      await saveCategoryPack({
        name: newPackName,
        language: newPackLang,
        items,
        isOfficial: true,
        createdBy: user.uid,
      });
      await recordAdminAuditLog({
        adminUid: actor.uid,
        adminEmail: actor.email,
        action: 'CATEGORY_PACK_CREATED',
        details: `Pacote oficial ${newPackName} (${newPackLang}) publicado`,
      });
      setNewPackName('');
      setNewPackItems('');
      onNotify('Pacote oficial publicado.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao publicar pacote.');
    }
  };

  const handlePublishSeason = async () => {
    try {
      await saveSeasonConfig({
        seasonId: CURRENT_SEASON.id,
        title: seasonTitle.trim() || CURRENT_SEASON.name['pt-AO'],
        theme: seasonTheme.trim() || 'Angola Prime',
        isActive: true,
        startsAt: new Date().toISOString().slice(0, 10),
      });
      await recordAdminAuditLog({
        adminUid: actor.uid,
        adminEmail: actor.email,
        action: 'SEASON_UPDATED',
        details: `Temporada ${CURRENT_SEASON.id} actualizada`,
      });
      onNotify('Temporada guardada no Firestore.');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao publicar temporada.');
    }
  };

  const handleDelegateRole = async () => {
    if (!canManageRoles) {
      onNotify('Apenas o Super Administrador principal pode delegar funções.');
      return;
    }
    if (!delegateUid.trim() || !delegateEmail.includes('@')) {
      onNotify('Insere o UID e o e-mail Google real do utilizador.');
      return;
    }
    try {
      await setAdminRole(delegateUid.trim(), delegateEmail.trim(), true, actor, delegateRole);
      onNotify(`Função ${delegateRole} atribuída a ${delegateEmail.trim()}.`);
      setDelegateUid('');
      setDelegateEmail('');
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao atribuir função.');
    }
  };

  const handleRevokeRole = async (targetUid: string, targetEmail: string) => {
    if (!canManageRoles) return;
    try {
      await setAdminRole(targetUid, targetEmail, false, actor);
      onNotify(`Função administrativa revogada para ${targetEmail || targetUid}.`);
      await loadAll();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Erro ao revogar função.');
    }
  };

  const adminUidSet = new Set([...admins.map((a) => a.uid), ...serverRoles.filter((r) => r.active).map((r) => r.uid)]);
  const filteredProfiles = profiles.filter((p) => {
    const q = playerQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.username.toLowerCase().includes(q) ||
      (p.handle || '').toLowerCase().includes(q) ||
      p.uid.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#D97706] dark:text-[#F5C75E] flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            Administração, Segurança & Telemetria 5.0 · Perfil: {effectiveRole || 'admin'}
            {metrics?.storeBackend ? ` · Store: ${metrics.storeBackend}` : ''}
          </p>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F7F4EE]">
            Painel Administrativo
          </h2>
        </div>

        <button
          onClick={() => void loadAll()}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 text-xs font-semibold text-slate-900 dark:text-[#F7F4EE] cursor-pointer min-h-[40px]"
        >
          <RefreshCw className={`w-4 h-4 text-[#D97706] dark:text-[#F5C75E] ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {metrics?.adminAlignment && !metrics.adminAlignment.aligned && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Divergência de identidade Super Admin pendente de confirmação
            </p>
            <p className="text-amber-800/90 dark:text-amber-100/80">
              Runtime <span className="font-mono font-semibold">ADMIN_EMAIL</span>:{' '}
              <span className="font-mono">{metrics.adminAlignment.runtimeAdminEmail}</span> ·{' '}
              <span className="font-mono font-semibold">firestore.rules</span>:{' '}
              <span className="font-mono">{metrics.adminAlignment.firestoreRulesSuperAdminEmail}</span>.
              Nenhuma conta é promovida ou removida automaticamente.
            </p>
          </div>
        </div>
      )}

      {/* Section navigation */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10">
        {(
          [
            { id: 'overview', label: 'Visão Geral & IA' },
            { id: 'rooms', label: `Salas Activas (${metrics?.totalRooms ?? 0})` },
            { id: 'players', label: `Jogadores (${profiles.length})` },
            { id: 'events', label: 'Temporadas, Torneios & Categorias' },
            { id: 'audit', label: `Denúncias & Auditoria (${reports.length})` },
          ] as const
        ).map((s) => (
          <button
            key={s.id}
            onClick={() => setSection(s.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
              section === s.id
                ? 'bg-[#F5C75E] text-[#09090F]'
                : 'text-slate-600 dark:text-[#AAA8BB] hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4">
          <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">Utilizadores Registados</p>
          <p className="text-2xl font-bold text-[#D97706] dark:text-[#F5C75E] tabular-nums mt-1">
            {profiles.length}
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4">
          <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">Jogadores Online</p>
          <p className="text-2xl font-bold text-emerald-500 tabular-nums mt-1">
            {metrics?.onlinePlayers ?? 0}
          </p>
          <p className="text-xs text-slate-500 dark:text-[#AAA8BB] tabular-nums">
            {metrics?.connectedSockets ?? 0} ligações WebSocket
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4">
          <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">Salas / Partidas</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-[#F7F4EE] tabular-nums mt-1">
            {metrics?.totalRooms ?? 0} / {metrics?.activeMatches ?? 0}
          </p>
          <p className="text-xs text-slate-500 dark:text-[#AAA8BB] tabular-nums">
            {matches.length} partidas guardadas
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-4">
          <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">Motor Gemini IA</p>
          <p className="text-2xl font-bold text-slate-900 dark:text-[#F7F4EE] tabular-nums mt-1">
            {metrics?.aiTelemetry?.cacheHits ?? 0} cache
          </p>
          <p className="text-xs text-slate-500 dark:text-[#AAA8BB] tabular-nums">
            {metrics?.aiTelemetry?.totalRequests ?? 0} pedidos · {metrics?.aiTelemetry?.errors429 ?? 0} limite 429
          </p>
        </div>
      </div>

      {section === 'overview' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
              <Settings className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
              Configurações Globais
            </h3>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 dark:text-[#AAA8BB] mb-1">
                  Máx. jogadores / sala
                </label>
                <input
                  type="number"
                  min={2}
                  max={24}
                  value={config.maxPlayersPerRoom}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, maxPlayersPerRoom: Number(e.target.value) }))
                  }
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 dark:text-[#AAA8BB] mb-1">
                  Tempo padrão (seg)
                </label>
                <input
                  type="number"
                  min={20}
                  max={300}
                  value={config.defaultRoundDuration}
                  onChange={(e) =>
                    setConfig((c) => ({ ...c, defaultRoundDuration: Number(e.target.value) }))
                  }
                  className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-slate-500 dark:text-[#AAA8BB] mb-1">
                Evento em destaque
              </label>
              <input
                value={config.featuredEventTitle}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, featuredEventTitle: e.target.value }))
                }
                className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white outline-none"
              />
            </div>
            <label className="flex items-center justify-between rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-4 py-3 text-sm cursor-pointer">
              <span className="text-slate-900 dark:text-[#F7F4EE]">Modo de manutenção</span>
              <input
                type="checkbox"
                checked={config.maintenanceMode}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, maintenanceMode: e.target.checked }))
                }
                className="accent-[#F5C75E]"
              />
            </label>
            {canEditConfig ? (
              <button
                onClick={() => void handleSaveConfig()}
                className="px-5 py-2.5 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-xs cursor-pointer"
              >
                Guardar Configurações
              </button>
            ) : (
              <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                Modo leitura: alterações globais reservadas a administradores principais.
              </p>
            )}
          </div>

          <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#7C5CFF]" />
              Telemetria do Motor IA & Servidor
            </h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Cache / Dedup</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.aiTelemetry?.cacheSize ?? 0} / {metrics?.aiTelemetry?.dedupHits ?? 0}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Chamadas / Fallbacks</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.aiTelemetry?.upstreamCalls ?? 0} / {metrics?.aiTelemetry?.fallbackCalls ?? 0}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Latência IA / Uptime</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.aiTelemetry?.lastLatencyMs ?? 0}ms · {metrics?.uptimeSeconds ?? 0}s
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Memória RSS</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.memoryMb ?? 0} MB
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Latência HTTP (Avg / P95)</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.httpTelemetry?.avgLatencyMs ?? 0} / {metrics?.httpTelemetry?.p95LatencyMs ?? 0}ms
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">API Pedidos / 5xx</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.httpTelemetry?.totalApiRequests ?? 0} / {metrics?.httpTelemetry?.errors5xx ?? 0}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">WS Ligações / Reconexões</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.wsTelemetry?.totalConnections ?? 0} / {metrics?.wsTelemetry?.totalReconnects ?? 0}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">STOPs Duplicados Bloq.</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.wsTelemetry?.duplicateStopsRejected ?? 0}
                </span>
              </div>
            </div>
            {(metrics?.aiTelemetry?.errors429 || metrics?.aiTelemetry?.errors503) ? (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-700 dark:text-amber-300">
                Alertas IA: {metrics.aiTelemetry.errors429} × HTTP 429 · {metrics.aiTelemetry.errors503} × HTTP 503
              </div>
            ) : null}
          </div>

          {systemHealth && (
            <div className="lg:col-span-12 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                    Saúde do Sistema & Produção
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                    Uptime {systemHealth.uptimeFormatted} · Heap {systemHealth.heapUsedMb} MB / RSS {systemHealth.memoryMb} MB · Ambiente: {systemHealth.environment.nodeEnv}
                  </p>
                </div>
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wide border ${
                    systemHealth.overallStatus === 'healthy'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : systemHealth.overallStatus === 'degraded'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
                  }`}
                >
                  {systemHealth.overallStatus === 'healthy'
                    ? 'OPERACIONAL'
                    : systemHealth.overallStatus === 'degraded'
                      ? 'DEGRADADO'
                      : 'ATENÇÃO CRÍTICA'}
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                  <span className="text-slate-500 dark:text-[#AAA8BB] block">Redis</span>
                  <span
                    className={`font-mono font-bold ${
                      systemHealth.services.redis.healthy
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-300'
                    }`}
                  >
                    {systemHealth.services.redis.healthy ? 'ONLINE' : systemHealth.services.redis.status.toUpperCase()}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-[#AAA8BB] mt-0.5">
                    {systemHealth.services.redis.syncMode}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                  <span className="text-slate-500 dark:text-[#AAA8BB] block">Firebase & RBAC</span>
                  <span
                    className={`font-mono font-bold ${
                      systemHealth.services.firebase.superAdminAligned
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-amber-600 dark:text-amber-300'
                    }`}
                  >
                    {systemHealth.services.firebase.superAdminAligned ? 'ALINHADO' : 'DIVERGENTE'}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-[#AAA8BB] mt-0.5 truncate">
                    {systemHealth.services.firebase.firestoreRulesSuperAdminEmail}
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                  <span className="text-slate-500 dark:text-[#AAA8BB] block">Socket.IO</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    ONLINE
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-[#AAA8BB] mt-0.5 tabular-nums">
                    {systemHealth.services.socketIo.connectedSockets} sockets · {systemHealth.services.socketIo.totalRooms} salas
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                  <span className="text-slate-500 dark:text-[#AAA8BB] block">APIs & Latência</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F7F4EE] tabular-nums">
                    {systemHealth.services.apis.p95LatencyMs}ms P95
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-[#AAA8BB] mt-0.5 tabular-nums">
                    {systemHealth.services.apis.errors5xx} erros 5xx · {systemHealth.services.apis.errors4xx} 4xx
                  </span>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                  <span className="text-slate-500 dark:text-[#AAA8BB] block">Segurança & Sessão</span>
                  <span className="font-mono font-bold text-slate-900 dark:text-[#F7F4EE]">
                    {systemHealth.environment.sessionSecretStatus === 'secret' ? 'SECRET OK' : 'DEV EFÉMERA'}
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-[#AAA8BB] mt-0.5 tabular-nums">
                    {systemHealth.securitySummary.criticalBlockedCount} bloq. · {systemHealth.securitySummary.errorCount} erros
                  </span>
                </div>
              </div>

              {systemHealth.alerts.length > 0 && (
                <div className="space-y-1.5">
                  {systemHealth.alerts.map((al, idx) => (
                    <div
                      key={`${al.scope}-${idx}`}
                      className={`rounded-xl px-3 py-2 text-xs border flex items-start gap-2 ${
                        al.severity === 'critical'
                          ? 'bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300'
                          : al.severity === 'warn'
                            ? 'bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-300'
                            : 'bg-slate-100 dark:bg-[#1B1B2E] border-slate-200 dark:border-white/10 text-slate-700 dark:text-[#AAA8BB]'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        <strong className="uppercase">{al.scope}:</strong> {al.message}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="lg:col-span-12 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#00D2A0]" />
                  Diagnóstico Redis & Multi-Instância
                </h3>
                <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                  Sincronização multiplayer em tempo real · Estado redactado sem credenciais expostas.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`px-3 py-1 rounded-full text-[11px] font-bold tracking-wide border ${
                    metrics?.redis?.healthy
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                  }`}
                >
                  {metrics?.redis?.healthy
                    ? 'CONNECTED'
                    : `DISCONNECTED (${metrics?.redis?.status || 'idle'})`}
                </span>
                <span className="px-3 py-1 rounded-full text-[11px] font-mono font-bold bg-slate-100 dark:bg-[#1B1B2E] text-slate-700 dark:text-[#F7F4EE] border border-slate-200 dark:border-white/10">
                  {metrics?.redis?.syncMode === 'upstash_remote'
                    ? 'UPSTASH REMOTE'
                    : metrics?.redis?.syncMode === 'redis_remote'
                      ? 'REDIS REMOTE'
                      : metrics?.redis?.syncMode === 'single_instance_fallback'
                        ? 'SINGLE INSTANCE FALLBACK'
                        : 'LOCAL ONLY'}
                </span>
                <button
                  onClick={() => void handleVerifyRedis()}
                  disabled={verifyingRedis}
                  className="px-4 py-1.5 rounded-xl bg-[#00D2A0]/15 hover:bg-[#00D2A0]/25 text-emerald-800 dark:text-[#00D2A0] border border-[#00D2A0]/30 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${verifyingRedis ? 'animate-spin' : ''}`} />
                  {verifyingRedis ? 'A verificar…' : 'Verificar Redis'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Adapter Socket.IO</span>
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.redis?.verification?.adapterAttached && metrics?.redis?.healthy
                    ? 'ADAPTER REDIS ACTIVO'
                    : 'INSTÂNCIA ÚNICA'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-[#AAA8BB] block mt-0.5">
                  {metrics?.connectedSockets ?? 0} sockets activos
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Instâncias Activas</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.redis?.activeInstances ?? 1}
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-[#AAA8BB] block mt-0.5">
                  ID: {metrics?.redis?.instanceId || '—'}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Latência Redis</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.redis?.latencyMs != null ? `${metrics.redis.latencyMs} ms` : '—'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-[#AAA8BB] block mt-0.5">
                  TLS: {metrics?.redis?.tls ? 'Activo' : 'Off'}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Último Healthcheck</span>
                <span className="font-mono text-sm font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.redis?.lastCheckedAt
                    ? new Date(metrics.redis.lastCheckedAt).toLocaleTimeString()
                    : '—'}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-[#AAA8BB] block mt-0.5">
                  Provider: {metrics?.redis?.provider || '—'}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Reconexões / Falhas</span>
                <span className="font-mono text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                  {metrics?.redis?.reconnectCount ?? 0} / {metrics?.redis?.consecutiveFailures ?? 0}
                </span>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3">
                <span className="text-slate-500 dark:text-[#AAA8BB] block">Endpoint Redactado</span>
                <span className="font-mono text-[11px] font-semibold text-slate-900 dark:text-[#F7F4EE] break-all block mt-0.5">
                  {metrics?.redis?.redactedUrl || 'Sem credencial activa'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {[
                { label: 'PING', ok: Boolean(metrics?.redis?.verification?.pingOk) },
                { label: 'SET/GET/DEL', ok: Boolean(metrics?.redis?.verification?.setGetDelOk) },
                { label: 'Pub/Sub', ok: Boolean(metrics?.redis?.verification?.pubSubOk) },
                { label: 'Adapter', ok: Boolean(metrics?.redis?.verification?.adapterAttached) },
              ].map((check) => (
                <span
                  key={check.label}
                  className={`px-3 py-1 rounded-lg font-mono font-semibold border ${
                    check.ok
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25'
                      : 'bg-slate-100 dark:bg-[#1B1B2E] text-slate-500 dark:text-[#AAA8BB] border-slate-200 dark:border-white/10'
                  }`}
                >
                  {check.ok ? '✓' : '—'} {check.label}
                </span>
              ))}
              {metrics?.redis?.verification?.verifiedAt ? (
                <span className="text-[11px] text-slate-500 dark:text-[#AAA8BB] ml-auto">
                  Última sonda: {new Date(metrics.redis.verification.verifiedAt).toLocaleTimeString()}
                  {metrics.redis.verification.latencyMs != null
                    ? ` · ${metrics.redis.verification.latencyMs} ms`
                    : ''}
                </span>
              ) : null}
            </div>

            {metrics?.redis?.lastError ? (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="break-words">{metrics.redis.lastError}</span>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {section === 'rooms' && (
        <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
            Salas em Curso no Servidor ({metrics?.activeRooms?.length || 0})
          </h3>
          {!(metrics?.activeRooms?.length) ? (
            <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
              Sem salas abertas neste momento.
            </p>
          ) : (
            <div className="space-y-2">
              {metrics.activeRooms.map((r) => (
                <div
                  key={r.code}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-4 py-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-900 dark:text-[#F7F4EE]">
                      [{r.code}] {r.title}
                    </p>
                    <p className="text-slate-500 dark:text-[#AAA8BB]">
                      Modo: {r.mode} · Fase: {r.phase} · Ronda {r.round} · {r.playerCount} jogadores ·{' '}
                      {r.spectatorCount} espectadores
                    </p>
                  </div>
                  <button
                    onClick={() => void handleCloseRoom(r.code)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-600 dark:text-rose-300 font-semibold cursor-pointer"
                  >
                    <DoorClosed className="w-3.5 h-3.5" />
                    Encerrar Sala
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {section === 'players' && (
        <div className="space-y-6">
          {canManageRoles && (
            <div className="rounded-2xl bg-white dark:bg-[#131320] border border-[#F5C75E]/35 p-6 space-y-4">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#F5C75E]" />
                Delegação RBAC Não-Circular (Super Admin)
              </h3>
              <div className="grid sm:grid-cols-4 gap-2.5">
                <input
                  value={delegateUid}
                  onChange={(e) => setDelegateUid(e.target.value)}
                  placeholder="UID do utilizador"
                  className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                />
                <input
                  value={delegateEmail}
                  onChange={(e) => setDelegateEmail(e.target.value)}
                  placeholder="E-mail Google verificado"
                  className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                />
                <select
                  value={delegateRole}
                  onChange={(e) => setDelegateRole(e.target.value as 'admin' | 'moderator')}
                  className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
                >
                  <option value="moderator">Moderador</option>
                  <option value="admin">Admin Secundário</option>
                </select>
                <button
                  onClick={() => void handleDelegateRole()}
                  className="px-4 py-2 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-xs cursor-pointer"
                >
                  Delegar Função
                </button>
              </div>
              {serverRoles.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  {serverRoles.map((r) => (
                    <div
                      key={r.uid}
                      className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-3.5 py-2 text-xs"
                    >
                      <span className="text-slate-900 dark:text-white truncate">
                        <strong>{r.role}</strong> · {r.email} ({r.uid})
                      </span>
                      <button
                        onClick={() => void handleRevokeRole(r.uid, r.email)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/20 text-rose-600 dark:text-rose-300 font-semibold cursor-pointer"
                      >
                        Revogar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE]">
                Gestão de Jogadores & Moderação
              </h3>
              <input
                value={playerQuery}
                onChange={(e) => setPlayerQuery(e.target.value)}
                placeholder="Pesquisar por nome, @handle ou UID..."
                className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs text-slate-900 dark:text-white outline-none min-w-[240px]"
              />
            </div>
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {filteredProfiles.map((p) => {
                const hasAdminDoc = adminUidSet.has(p.uid);
                return (
                  <div
                    key={p.uid}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-3.5 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {p.username} {p.handle ? `(${p.handle})` : ''} · Nível {p.level}
                      </p>
                      <p className="text-slate-500 dark:text-[#AAA8BB] tabular-nums truncate">
                        {p.xp} XP · {p.province || p.country} · {p.isBanned ? 'Banido' : 'Activo'}{' '}
                        {hasAdminDoc ? '· Delegado' : ''} · {p.uid}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {canManageRoles && (
                        <button
                          onClick={() => {
                            if (hasAdminDoc) {
                              void handleRevokeRole(p.uid, '');
                            } else {
                              setDelegateUid(p.uid);
                              onNotify('UID preenchido acima. Insere o e-mail Google real para delegar.');
                            }
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#7C5CFF]/20 text-[#7C5CFF] dark:text-[#F5C75E] font-semibold cursor-pointer"
                        >
                          <Shield className="w-3 h-3" />
                          {hasAdminDoc ? 'Revogar Função' : 'Selecionar UID'}
                        </button>
                      )}
                      {canBanUsers && (
                        <button
                          onClick={() =>
                            void setPlayerBanStatus(p.uid, !p.isBanned, actor).then(() => loadAll())
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold cursor-pointer ${
                            p.isBanned
                              ? 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-300'
                              : 'bg-rose-500/20 text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          <Ban className="w-3 h-3" />
                          {p.isBanned ? 'Desbanir' : 'Banir'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {section === 'events' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
              <Crown className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
              Temporada & Torneios ({seasons.length} temporadas · {tournaments.length} torneios)
            </h3>
            <div className="space-y-2">
              <input
                value={seasonTitle}
                onChange={(e) => setSeasonTitle(e.target.value)}
                placeholder="Título da temporada"
                className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
              />
              <input
                value={seasonTheme}
                onChange={(e) => setSeasonTheme(e.target.value)}
                placeholder="Tema oficial"
                className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-xs text-slate-900 dark:text-white outline-none"
              />
              {canEditSeasons && (
                <button
                  onClick={() => void handlePublishSeason()}
                  className="px-4 py-2 rounded-xl bg-[#F5C75E] text-[#09090F] font-bold text-xs cursor-pointer"
                >
                  Activar / Guardar Temporada {CURRENT_SEASON.id}
                </button>
              )}
            </div>
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-white/10">
              {tournaments.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-3 py-2 text-xs"
                >
                  <span className="truncate font-semibold text-slate-900 dark:text-white">
                    {t.title} ({t.status})
                  </span>
                  <button
                    onClick={() =>
                      void updateTournamentState(t.id, {
                        status: t.status === 'completed' ? 'open' : 'completed',
                      }).then(() => loadAll())
                    }
                    className="px-2.5 py-1 rounded-lg bg-[#7C5CFF]/20 text-[#7C5CFF] dark:text-[#F5C75E] font-semibold cursor-pointer"
                  >
                    {t.status === 'completed' ? 'Reabrir' : 'Encerrar'}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
              Gestão de Categorias Oficiais
            </h3>
            <div className="grid sm:grid-cols-3 gap-2">
              <input
                value={newPackName}
                onChange={(e) => setNewPackName(e.target.value)}
                placeholder="Nome do pacote"
                className="sm:col-span-2 rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white outline-none"
              />
              <select
                value={newPackLang}
                onChange={(e) => setNewPackLang(e.target.value as LanguageCode)}
                className="rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 px-3 py-2 text-sm text-slate-900 dark:text-white outline-none"
              >
                <option value="pt-AO">PT-AO</option>
                <option value="en">EN</option>
                <option value="fr">FR</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={newPackItems}
              onChange={(e) => setNewPackItems(e.target.value)}
              placeholder="Categorias separadas por vírgula..."
              className="w-full rounded-xl bg-slate-50 dark:bg-[#09090F] border border-slate-200 dark:border-white/15 p-3 text-sm text-slate-900 dark:text-white outline-none"
            />
            <button
              onClick={() => void handleCreateOfficialPack()}
              className="px-4 py-2.5 rounded-xl bg-[#7C5CFF] text-white font-semibold text-xs cursor-pointer"
            >
              Publicar Pacote Oficial
            </button>

            <div className="space-y-2 pt-2">
              {categories.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 dark:bg-[#1B1B2E] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">
                      {c.name} ({c.language})
                    </p>
                    <p className="text-slate-500 dark:text-[#AAA8BB] truncate">{c.items.join(', ')}</p>
                  </div>
                  <button
                    onClick={() => void deleteCategoryPack(c.id).then(() => loadAll())}
                    className="p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'audit' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
              Denúncias e Moderação ({reports.length})
            </h3>
            {reports.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">Sem denúncias pendentes.</p>
            ) : (
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {reports.map((r) => (
                  <div key={r.id} className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {r.reason} {r.targetName ? `· ${r.targetName}` : ''}
                      </span>
                      <span className="text-[#D97706] dark:text-[#F5C75E]">{r.status}</span>
                    </div>
                    <p className="text-slate-600 dark:text-[#AAA8BB]">{r.details}</p>
                    {r.status !== 'resolved' && (
                      <button
                        onClick={() =>
                          void resolveModerationReport(r.id, 'resolved', actor).then(() => loadAll())
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Resolver
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 rounded-2xl bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900 dark:text-[#F7F4EE] flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#D97706] dark:text-[#F5C75E]" />
                Auditoria, Logs & Alertas Anti-Cheat
              </h3>
              <div className="flex gap-1">
                {(['all', 'info', 'warn', 'error'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setLogLevelFilter(lvl)}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase cursor-pointer ${
                      logLevelFilter === lvl
                        ? 'bg-[#F5C75E] text-[#09090F]'
                        : 'bg-slate-100 dark:bg-[#1B1B2E] text-slate-600 dark:text-[#AAA8BB]'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {(metrics?.recentLogs || [])
                .filter((l) => logLevelFilter === 'all' || l.level === logLevelFilter)
                .slice(0, 30)
                .map((log) => (
                  <div
                    key={log.id}
                    className={`rounded-xl p-2.5 text-xs border ${
                      log.level === 'error'
                        ? 'bg-rose-500/10 border-rose-500/25'
                        : log.level === 'warn'
                          ? 'bg-amber-500/10 border-amber-500/25'
                          : 'bg-slate-50 dark:bg-[#1B1B2E] border-transparent'
                    }`}
                  >
                    <p className="font-mono font-semibold text-slate-900 dark:text-[#F7F4EE]">
                      [{log.level.toUpperCase()}] {log.scope} · {log.time.slice(11, 19)}
                    </p>
                    <p className="text-slate-600 dark:text-[#AAA8BB] mt-0.5">{log.message}</p>
                  </div>
                ))}
              {adminLogs.map((log) => (
                <div key={log.id} className="rounded-xl bg-slate-50 dark:bg-[#1B1B2E] p-3 text-xs">
                  <p className="font-mono font-semibold text-[#D97706] dark:text-[#F5C75E]">
                    {log.action} · {log.adminEmail}
                  </p>
                  <p className="text-slate-600 dark:text-[#AAA8BB] mt-0.5">{log.details}</p>
                </div>
              ))}
              {metrics?.securityEvents?.map((ev) => (
                <div key={ev.id} className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs">
                  <p className="font-mono font-semibold text-amber-600 dark:text-amber-300">
                    {ev.action} · {ev.actor}
                  </p>
                  <p className="text-slate-700 dark:text-[#AAA8BB] mt-0.5">{ev.detail}</p>
                </div>
              ))}
              {metrics?.recentErrors?.map((err) => (
                <div key={err.id} className="rounded-xl bg-rose-500/10 border border-rose-500/20 p-3 text-xs">
                  <p className="font-mono text-rose-600 dark:text-rose-300">
                    {err.route} · {err.time.slice(11, 19)}
                  </p>
                  <p className="text-slate-700 dark:text-[#AAA8BB] mt-0.5">{err.message}</p>
                </div>
              ))}
              {!adminLogs.length &&
                !metrics?.securityEvents?.length &&
                !metrics?.recentErrors?.length &&
                !metrics?.recentLogs?.length && (
                  <p className="text-xs text-slate-500 dark:text-[#AAA8BB]">
                    Nenhum evento ou erro registado.
                  </p>
                )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
