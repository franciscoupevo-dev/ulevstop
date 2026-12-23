import crypto from 'node:crypto';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };
import type { AdminRoleInfo, AdminRoleTier } from '../shared/gameTypes.ts';
import { DEFAULT_ADMIN_EMAIL } from './appConfig.ts';
import { getAttestationKey } from './progressionSecurity.ts';
import type { ServerStateStore } from './stateStore.ts';

export type AdminPermission =
  | 'metrics:read'
  | 'rooms:close'
  | 'reports:resolve'
  | 'users:ban'
  | 'config:write'
  | 'seasons:write'
  | 'categories:write'
  | 'roles:manage'
  | 'audit:read';

export const ROLE_PERMISSIONS: Record<AdminRoleTier, AdminPermission[]> = {
  super_admin: [
    'metrics:read',
    'rooms:close',
    'reports:resolve',
    'users:ban',
    'config:write',
    'seasons:write',
    'categories:write',
    'roles:manage',
    'audit:read',
  ],
  admin: [
    'metrics:read',
    'rooms:close',
    'reports:resolve',
    'users:ban',
    'config:write',
    'seasons:write',
    'categories:write',
    'audit:read',
  ],
  moderator: [
    'metrics:read',
    'rooms:close',
    'reports:resolve',
    'categories:write',
    'audit:read',
  ],
};

export interface VerifiedCaller {
  email: string;
  emailVerified: boolean;
  localId: string;
}

export type TokenVerifierFn = (authHeader: string | undefined) => Promise<VerifiedCaller | null>;

function getFirebaseAdminAuth() {
  const projectId = firebaseConfig.projectId;
  if (!projectId || projectId.startsWith('remixed-')) {
    return null;
  }
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

export async function verifyFirebaseTokenDefault(
  authHeader: string | undefined,
): Promise<VerifiedCaller | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken) return null;

  // Primary: Local cryptographic verification via firebase-admin/auth (works on any tier, no IAM required)
  try {
    const adminAuth = getFirebaseAdminAuth();
    if (adminAuth) {
      const decoded = await adminAuth.verifyIdToken(idToken);
      if (typeof decoded?.exp === 'number' && decoded.exp * 1000 <= Date.now()) {
        return null;
      }
      if (decoded?.uid && decoded?.email) {
        return {
          email: decoded.email,
          emailVerified: Boolean(decoded.email_verified),
          localId: decoded.uid,
        };
      }
    }
  } catch (err) {
    const code =
      err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
    if (
      code === 'auth/id-token-expired' ||
      code === 'auth/id-token-revoked' ||
      code === 'auth/user-disabled' ||
      code === 'auth/argument-error' ||
      code === 'auth/invalid-id-token'
    ) {
      return null;
    }
    // Fall through to Identity Toolkit lookup only if local JWKS fetch/cache fails
  }

  // Fallback: Identity Toolkit lookup (useful if local JWKS fetch fails or in non-JWT environments)
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${firebaseConfig.apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!resp.ok) return null;
    const data = (await resp.json()) as {
      users?: Array<{ email?: string; emailVerified?: boolean; localId?: string }>;
    };
    const user = data.users?.[0];
    if (!user?.email || !user.localId) return null;
    return {
      email: user.email,
      emailVerified: Boolean(user.emailVerified),
      localId: user.localId,
    };
  } catch {
    return null;
  }
}

export interface AdminAlignmentReport {
  runtimeAdminEmail: string;
  firestoreRulesSuperAdminEmail: string;
  aligned: boolean;
  secondaryAdminCount: number;
  requiresOwnerConfirmation: boolean;
}

export function getPrincipalAdminEmail(env: NodeJS.ProcessEnv = process.env): string {
  return (env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
}

export function getAdminAlignmentReport(env: NodeJS.ProcessEnv = process.env): AdminAlignmentReport {
  const runtimeAdminEmail = getPrincipalAdminEmail(env);
  const firestoreRulesSuperAdminEmail = DEFAULT_ADMIN_EMAIL.trim().toLowerCase();
  const aligned = runtimeAdminEmail === firestoreRulesSuperAdminEmail;
  return {
    runtimeAdminEmail,
    firestoreRulesSuperAdminEmail,
    aligned,
    secondaryAdminCount: getConfiguredSecondaryAdminEmails(env).size,
    requiresOwnerConfirmation: !aligned,
  };
}

export function getConfiguredSecondaryAdminEmails(env: NodeJS.ProcessEnv = process.env): Set<string> {
  const raw = env.SECONDARY_ADMIN_EMAILS || '';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function signAdminDelegation(params: {
  uid: string;
  email: string;
  role: 'admin' | 'moderator';
  grantedByUid: string;
  active: boolean;
  expiresAt?: number;
}): string {
  const base = `${params.uid}|${params.email.toLowerCase()}|${params.role}|${params.grantedByUid}|${params.active}`;
  const canonical =
    typeof params.expiresAt === 'number' && Number.isFinite(params.expiresAt)
      ? `${base}|${Math.floor(params.expiresAt)}`
      : base;
  return crypto.createHmac('sha256', getAttestationKey()).update(canonical).digest('hex');
}

export function verifyAdminDelegation(record: AdminRoleInfo, now = Date.now()): boolean {
  if (!record.grantSignature || !record.grantedByUid) return false;
  if (record.role !== 'admin' && record.role !== 'moderator') return false;
  if (typeof record.expiresAt === 'number') {
    if (!Number.isFinite(record.expiresAt) || record.expiresAt <= now) {
      return false;
    }
  }
  const expected = signAdminDelegation({
    uid: record.uid,
    email: record.email,
    role: record.role,
    grantedByUid: record.grantedByUid,
    active: record.active,
    expiresAt: record.expiresAt,
  });
  try {
    return crypto.timingSafeEqual(
      Buffer.from(record.grantSignature, 'hex'),
      Buffer.from(expected, 'hex'),
    );
  } catch {
    return false;
  }
}

export function resolveAdminRoleForCaller(
  caller: VerifiedCaller,
  store: ServerStateStore,
  env: NodeJS.ProcessEnv = process.env,
): AdminRoleInfo | null {
  if (!caller.emailVerified) return null;
  const normalizedEmail = caller.email.trim().toLowerCase();

  if (normalizedEmail === getPrincipalAdminEmail(env)) {
    return {
      uid: caller.localId,
      email: caller.email,
      role: 'super_admin',
      permissions: ROLE_PERMISSIONS.super_admin,
      active: true,
    };
  }

  // Secondary admins configured via environment variable
  const envSecondary = getConfiguredSecondaryAdminEmails(env);
  if (envSecondary.has(normalizedEmail)) {
    return {
      uid: caller.localId,
      email: caller.email,
      role: 'admin',
      permissions: ROLE_PERMISSIONS.admin,
      active: true,
      grantedByEmail: getPrincipalAdminEmail(env),
    };
  }

  // Server-persisted delegated role (non-circular, identity-bound, expiry-checked, HMAC-verified)
  const storedByUid = store.getAdminRoleByUid(caller.localId);
  const stored = storedByUid || store.getAdminRoleByEmail(normalizedEmail);
  if (stored && stored.active && (stored.role === 'admin' || stored.role === 'moderator')) {
    const storedEmail = String(stored.email || '').trim().toLowerCase();
    if (stored.uid !== caller.localId || storedEmail !== normalizedEmail) {
      store.appendSecurityEvent(
        caller.email,
        'ADMIN_IDENTITY_MISMATCH',
        `Rejected delegation identity mismatch for uid=${caller.localId}`,
      );
      return null;
    }
    if (typeof stored.expiresAt === 'number' && (!Number.isFinite(stored.expiresAt) || stored.expiresAt <= Date.now())) {
      store.appendSecurityEvent(
        caller.email,
        'ADMIN_DELEGATION_EXPIRED',
        `Rejected expired delegation record for uid=${caller.localId}`,
      );
      return null;
    }
    if (!verifyAdminDelegation(stored)) {
      store.appendSecurityEvent(
        caller.email,
        'ADMIN_SIGNATURE_INVALID',
        `Rejected unsigned or tampered delegation record for uid=${caller.localId}`,
      );
      return null;
    }
    return {
      ...stored,
      uid: caller.localId,
      email: caller.email,
      permissions: ROLE_PERMISSIONS[stored.role],
    };
  }

  return null;
}

export function hasAdminPermission(
  actor: AdminRoleInfo | null,
  permission: AdminPermission,
): boolean {
  if (!actor || !actor.active) return false;
  return actor.permissions.includes(permission);
}

export class AdminAuthError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 403) {
    super(message);
    this.name = 'AdminAuthError';
    this.statusCode = statusCode;
  }
}

export function assignSecondaryAdminRole(params: {
  actor: AdminRoleInfo;
  store: ServerStateStore;
  targetUid: string;
  targetEmail: string;
  role: 'admin' | 'moderator';
  expiresAt?: number;
  env?: NodeJS.ProcessEnv;
}): AdminRoleInfo {
  if (params.actor.role !== 'super_admin') {
    throw new AdminAuthError('Apenas o administrador principal pode gerir funções.', 403);
  }

  const targetUid = String(params.targetUid || '').trim();
  const targetEmail = String(params.targetEmail || '').trim().toLowerCase();
  if (!/^[a-zA-Z0-9_-]{3,128}$/.test(targetUid)) {
    throw new AdminAuthError('UID do utilizador alvo inválido.', 400);
  }
  if (!targetEmail || !targetEmail.includes('@') || targetEmail.length > 200) {
    throw new AdminAuthError('E-mail válido do utilizador alvo é obrigatório.', 400);
  }
  if (params.role !== 'admin' && params.role !== 'moderator') {
    throw new AdminAuthError('Função permitida: apenas admin ou moderator.', 400);
  }
  if (
    targetUid === params.actor.uid ||
    targetEmail === getPrincipalAdminEmail(params.env) ||
    targetEmail === DEFAULT_ADMIN_EMAIL.trim().toLowerCase()
  ) {
    throw new AdminAuthError(
      'Não é permitido alterar ou auto-atribuir privilégios na conta principal.',
      400,
    );
  }

  let normalizedExpiresAt: number | undefined;
  if (params.expiresAt !== undefined) {
    if (!Number.isFinite(params.expiresAt) || params.expiresAt <= Date.now()) {
      throw new AdminAuthError('Data de expiração da delegação inválida.', 400);
    }
    normalizedExpiresAt = Math.floor(params.expiresAt);
  }

  const grantSignature = signAdminDelegation({
    uid: targetUid,
    email: targetEmail,
    role: params.role,
    grantedByUid: params.actor.uid,
    active: true,
    expiresAt: normalizedExpiresAt,
  });

  const record: AdminRoleInfo = {
    uid: targetUid,
    email: targetEmail,
    role: params.role,
    permissions: ROLE_PERMISSIONS[params.role],
    active: true,
    grantedByUid: params.actor.uid,
    grantedByEmail: params.actor.email,
    grantSignature,
    createdAt: Date.now(),
    ...(normalizedExpiresAt !== undefined ? { expiresAt: normalizedExpiresAt } : {}),
  };

  params.store.setAdminRoleRecord(record);
  params.store.appendSecurityEvent(
    params.actor.email,
    'ADMIN_ROLE_GRANTED',
    `Granted ${params.role} to ${targetEmail} (${targetUid})`,
  );

  return record;
}

export function revokeSecondaryAdminRole(params: {
  actor: AdminRoleInfo;
  store: ServerStateStore;
  targetUid: string;
}): boolean {
  if (params.actor.role !== 'super_admin') {
    throw new AdminAuthError('Apenas o administrador principal pode revogar funções.', 403);
  }
  const targetUid = String(params.targetUid || '').trim();
  if (!targetUid || targetUid === params.actor.uid) {
    throw new AdminAuthError('Não é possível revogar a conta principal.', 400);
  }
  const existing = params.store.getAdminRoleByUid(targetUid);
  const removed = params.store.deleteAdminRoleRecord(targetUid);
  if (removed) {
    params.store.appendSecurityEvent(
      params.actor.email,
      'ADMIN_ROLE_REVOKED',
      `Revoked ${existing?.role || 'admin'} from ${existing?.email || targetUid}`,
    );
  }
  return removed;
}
