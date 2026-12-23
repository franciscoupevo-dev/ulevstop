import crypto from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import {
  CATEGORY_PACKS,
  MODE_PRESETS,
  computeMatchAwards,
  computeMatchMvp,
  evaluateRoundEntries,
  getDailyChallengeSeed,
  getRoundDurationForState,
  pickRoundLetter,
  resolveCompetitiveTiebreaker,
  sanitizeChosenLetters,
  startsWithDrawnLetter,
} from '../shared/gameEngine.ts';
import type {
  AvatarId,
  CameraFilterId,
  ChatMessage,
  FrameId,
  GameMode,
  LanguageCode,
  MatchPresetId,
  PlayerTeam,
  PlayerTitleId,
  PublicRoomListing,
  RoomCheerEvent,
  RoomConfig,
  RoomHypeEffectId,
  RoomMediaCommandEvent,
  RoomMediaModerationAction,
  RoomMediaPeerState,
  RoomMediaPolicy,
  RoomMusicSyncState,
  RoomPlayer,
  RoomState,
  RtcSignalKind,
  SpectatorStageMode,
  VideoQualityId,
} from '../shared/gameTypes.ts';
import { aiValidateRound } from './aiEngine.ts';
import {
  type CompletedMatchRecord,
  type MatchParticipantOutcome,
  type PersistedRoomSnapshot,
  type RemoteRoomSyncEvent,
  ServerStateStore,
} from './stateStore.ts';

interface InternalRoom {
  state: RoomState;
  usedLetters: string[];
  submissions: Map<string, Record<string, string>>;
  submissionTimes: Map<string, number>;
  allSubmitTimes: Map<string, number[]>;
  overrides: Map<string, { isValid?: boolean; contestedBy?: string[]; approvedBy?: string[] }>;
  rematchVotes: Set<string>;
  passcodeSalt?: string;
  passcodeHash?: string;
  stoppedByPlayerId: string | null;
  phaseTimeout: ReturnType<typeof setTimeout> | null;
  graceTimeout: ReturnType<typeof setTimeout> | null;
  lastActivityAt: number;
  lastAiAssistAt: number;
  stateVersion: number;
}

export interface OnlineUserPresence {
  uid: string;
  username: string;
  socketIds: Set<string>;
  roomCode?: string;
  lastSeenAt: number;
}

export type TokenVerifier = (
  authHeader: string | undefined,
) => Promise<{ email: string; emailVerified: boolean; localId: string } | null>;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(existing: Map<string, InternalRoom>): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!existing.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function sanitizeText(raw: string, maxLen: number): string {
  return String(raw || '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

const BLOCKED_CHAT_PATTERNS = [/https?:\/\/\S+/i, /\b(fuck|shit|caralho|puta|merda)\b/i];

function isChatSafe(text: string): boolean {
  return !BLOCKED_CHAT_PATTERNS.some((re) => re.test(text));
}

const VALID_PRESET_IDS = new Set<MatchPresetId>([
  'quick',
  'custom',
  'private',
  'competitive',
  'casual',
  'friends',
  'bot',
  'custom_music',
  'silent',
  'custom_rules',
  'invite',
  'spectator',
  'tournament',
]);

function hashPasscode(raw: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(raw, salt, 32).toString('hex');
  return { salt, hash };
}

function verifyPasscode(raw: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(raw, salt, 32);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export class RoomManager {
  private io: Server;
  private verifyToken?: TokenVerifier;
  private stateStore: ServerStateStore;
  private rooms = new Map<string, InternalRoom>();
  private socketToRoom = new Map<string, { code: string; playerId: string }>();
  private playerToSocket = new Map<string, string>();
  private roomMediaStates = new Map<string, Map<string, RoomMediaPeerState>>();
  private roomMediaPolicies = new Map<string, RoomMediaPolicy>();
  private socketChatTimestamps = new Map<string, number[]>();
  private socketInviteTimestamps = new Map<string, number[]>();
  private socketCheerTimestamps = new Map<string, number[]>();
  private playerCheerTimestamps = new Map<string, number[]>();
  private socketMediaTimestamps = new Map<string, number[]>();
  private socketModerationTimestamps = new Map<string, number[]>();
  private static readonly MAX_ROOMS = 500;
  private socketRtcTimestamps = new Map<string, number[]>();
  private socketMusicTimestamps = new Map<string, number[]>();
  private socketDraftTimestamps = new Map<string, number>();
  private onlineUsers = new Map<string, OnlineUserPresence>();
  private socketToUid = new Map<string, string>();
  private cleanupInterval: ReturnType<typeof setInterval>;
  private unsubscribeRoomSync: (() => void) | null = null;
  private totalConnections = 0;
  private totalReconnects = 0;
  private totalDisconnects = 0;
  private duplicateStopsRejected = 0;

  constructor(io: Server, verifyToken?: TokenVerifier, stateStore?: ServerStateStore) {
    this.io = io;
    this.verifyToken = verifyToken;
    this.stateStore = stateStore || new ServerStateStore({ ephemeral: true });
    this.restoreFromStore();
    this.unsubscribeRoomSync = this.stateStore.onRemoteRoomSync((event) => {
      this.applyRemoteRoomSync(event);
    });
    this.cleanupInterval = setInterval(() => this.cleanupStaleRooms(), 60_000);
    if (typeof this.cleanupInterval.unref === 'function') {
      this.cleanupInterval.unref();
    }
  }

  public getStateStore(): ServerStateStore {
    return this.stateStore;
  }

  public getCompletedMatch(matchId: string): CompletedMatchRecord | null {
    return this.stateStore.getCompletedMatch(matchId);
  }

  private persistRoom(room: InternalRoom): void {
    room.stateVersion = (room.stateVersion || 0) + 1;
    const snapshot: PersistedRoomSnapshot = {
      state: room.state,
      usedLetters: room.usedLetters,
      submissions: Object.fromEntries(room.submissions.entries()),
      overrides: Object.fromEntries(room.overrides.entries()),
      stoppedByPlayerId: room.stoppedByPlayerId,
      lastActivityAt: room.lastActivityAt,
      stateVersion: room.stateVersion,
    };
    this.stateStore.saveRoomSnapshot(snapshot);
  }

  private restoreFromStore(): void {
    const snapshots = this.stateStore.getAllRoomSnapshots();
    const now = Date.now();
    for (const snap of snapshots) {
      if (!snap?.state?.code) continue;
      // Drop abandoned stale rooms older than 45 min
      if (now - snap.lastActivityAt > 45 * 60_000) {
        this.stateStore.deleteRoomSnapshot(snap.state.code);
        continue;
      }

      const restoredState: RoomState = {
        ...snap.state,
        players: snap.state.players.map((p) => ({ ...p, isConnected: false })),
      };

      const room: InternalRoom = {
        state: restoredState,
        usedLetters: Array.isArray(snap.usedLetters) ? snap.usedLetters : [],
        submissions: new Map(Object.entries(snap.submissions || {})),
        submissionTimes: new Map(),
        allSubmitTimes: new Map(),
        overrides: new Map(Object.entries(snap.overrides || {})),
        rematchVotes: new Set(Array.isArray(restoredState.rematchVotes) ? restoredState.rematchVotes : []),
        stoppedByPlayerId: snap.stoppedByPlayerId || null,
        phaseTimeout: null,
        graceTimeout: null,
        lastActivityAt: snap.lastActivityAt || now,
        lastAiAssistAt: 0,
        stateVersion: snap.stateVersion || 1,
      };
      this.rooms.set(restoredState.code, room);

      // Recover active phase timers cleanly after restart
      if (room.state.phase === 'countdown') {
        room.phaseTimeout = setTimeout(() => {
          this.beginPlayingPhase(room);
        }, 1200);
      } else if (room.state.phase === 'playing') {
        const remaining = (room.state.roundEndsAt ?? now) - now;
        if (remaining > 500) {
          room.phaseTimeout = setTimeout(() => {
            this.closeRoundAndEnterReview(room, room.stoppedByPlayerId);
          }, remaining);
        } else {
          this.closeRoundAndEnterReview(room, room.stoppedByPlayerId);
        }
      } else if (room.state.phase === 'review') {
        const remaining = (room.state.reviewEndsAt ?? now) - now;
        if (remaining > 500) {
          room.phaseTimeout = setTimeout(() => {
            this.finalizeReview(room);
          }, remaining);
        } else {
          this.finalizeReview(room);
        }
      }
    }
  }

  private applyRemoteRoomSync(event: RemoteRoomSyncEvent): void {
    const code = String(event?.code || '').trim().toUpperCase();
    if (!code) return;

    if (event.type === 'delete') {
      const existing = this.rooms.get(code);
      if (existing) {
        this.clearTimers(existing);
        this.rooms.delete(code);
      }
      return;
    }

    if (event.type === 'upsert' && event.snapshot?.state?.code) {
      const existing = this.rooms.get(code);
      const incomingVersion = event.snapshot.stateVersion ?? 0;
      if (existing && incomingVersion > 0 && incomingVersion <= existing.stateVersion) {
        return;
      }
      if (
        existing &&
        (existing.state.phase !== event.snapshot.state.phase ||
          existing.state.round !== event.snapshot.state.round)
      ) {
        this.clearTimers(existing);
      }

      const room: InternalRoom = {
        state: structuredClone(event.snapshot.state),
        usedLetters: Array.isArray(event.snapshot.usedLetters)
          ? [...event.snapshot.usedLetters]
          : [],
        submissions: new Map(Object.entries(event.snapshot.submissions || {})),
        submissionTimes: existing?.submissionTimes ?? new Map(),
        allSubmitTimes: existing?.allSubmitTimes ?? new Map(),
        overrides: new Map(Object.entries(event.snapshot.overrides || {})),
        rematchVotes: new Set(
          Array.isArray(event.snapshot.state.rematchVotes)
            ? event.snapshot.state.rematchVotes
            : [],
        ),
        passcodeSalt: existing?.passcodeSalt,
        passcodeHash: existing?.passcodeHash,
        stoppedByPlayerId: event.snapshot.stoppedByPlayerId || null,
        phaseTimeout: existing?.phaseTimeout ?? null,
        graceTimeout: existing?.graceTimeout ?? null,
        lastActivityAt: event.snapshot.lastActivityAt || Date.now(),
        lastAiAssistAt: existing?.lastAiAssistAt || 0,
        stateVersion: Math.max(incomingVersion, existing?.stateVersion || 1),
      };
      this.rooms.set(code, room);
    }
  }

  public dispose(): void {
    clearInterval(this.cleanupInterval);
    if (this.unsubscribeRoomSync) {
      this.unsubscribeRoomSync();
      this.unsubscribeRoomSync = null;
    }
    for (const room of this.rooms.values()) {
      this.persistRoom(room);
      if (room.phaseTimeout) clearTimeout(room.phaseTimeout);
      if (room.graceTimeout) clearTimeout(room.graceTimeout);
    }
    this.stateStore.flushSync();
    this.rooms.clear();
    this.playerCheerTimestamps.clear();
    this.onlineUsers.clear();
  }

  public getPublicRooms(): PublicRoomListing[] {
    const listings: PublicRoomListing[] = [];
    for (const { state } of this.rooms.values()) {
      if (state.config.visibility !== 'public' || state.config.inviteOnly) continue;
      if (state.phase === 'match_over') continue;
      const host = state.players.find((p) => p.isHost) || state.players[0];
      listings.push({
        code: state.code,
        title: state.title,
        mode: state.config.mode,
        language: state.config.language,
        phase: state.phase,
        playerCount: state.players.filter((p) => p.isConnected && !p.isSpectator).length,
        maxPlayers: state.config.maxPlayers,
        spectatorCount: state.players.filter((p) => p.isConnected && p.isSpectator).length,
        allowSpectators: state.config.allowSpectators !== false,
        hasPasscode: Boolean(state.config.hasPasscode),
        round: state.round,
        roundLimit: state.config.roundLimit,
        hostName: host?.name || 'Anfitrião',
      });
    }
    return listings.sort((a, b) => b.playerCount - a.playerCount);
  }

  public getAdminRoomsSnapshot() {
    return Array.from(this.rooms.values()).map(({ state }) => {
      const host = state.players.find((p) => p.isHost) || state.players[0];
      return {
        code: state.code,
        title: state.title,
        mode: state.config.mode,
        visibility: state.config.visibility,
        phase: state.phase,
        round: state.round,
        roundLimit: state.config.roundLimit,
        playerCount: state.players.filter((p) => p.isConnected && !p.isSpectator).length,
        spectatorCount: state.players.filter((p) => p.isConnected && p.isSpectator).length,
        hostName: host?.name || 'Anfitrião',
        createdAt: state.createdAt,
      };
    });
  }

  public forceCloseRoom(code: string, reason = 'Sala encerrada pela moderação.'): boolean {
    const normalizedCode = code.trim().toUpperCase();
    const room = this.rooms.get(normalizedCode);
    if (!room) return false;
    this.io.to(normalizedCode).emit('room:closed', { code: normalizedCode, reason });
    for (const [sockId, ref] of this.socketToRoom.entries()) {
      if (ref.code === normalizedCode) {
        this.socketToRoom.delete(sockId);
      }
    }
    this.destroyRoom(normalizedCode);
    return true;
  }

  public getOnlinePlayersList(): Array<{ uid: string; username: string; roomCode?: string }> {
    return Array.from(this.onlineUsers.values()).map((u) => ({
      uid: u.uid,
      username: u.username,
      roomCode: u.roomCode,
    }));
  }

  public getMetrics() {
    let onlinePlayers = 0;
    let activeMatches = 0;
    let spectators = 0;
    for (const { state } of this.rooms.values()) {
      onlinePlayers += state.players.filter((p) => p.isConnected && !p.isSpectator).length;
      spectators += state.players.filter((p) => p.isConnected && p.isSpectator).length;
      if (state.phase === 'playing' || state.phase === 'review' || state.phase === 'countdown') {
        activeMatches++;
      }
    }
    return {
      totalRooms: this.rooms.size,
      activeMatches,
      onlinePlayers,
      spectators,
      connectedSockets: this.io.sockets.sockets.size,
      registeredOnlineUsers: this.onlineUsers.size,
      persistenceBackend: this.stateStore.getBackendMode(),
      wsTelemetry: {
        totalConnections: this.totalConnections,
        totalReconnects: this.totalReconnects,
        totalDisconnects: this.totalDisconnects,
        duplicateStopsRejected: this.duplicateStopsRejected,
      },
    };
  }

  public attachSocket(socket: Socket): void {
    this.totalConnections += 1;
    socket.on('presence:register', async (payload, cb) => {
      try {
        const verifiedUid = await this.resolveVerifiedUid(payload || {});
        if (!verifiedUid) {
          cb?.({ ok: false, error: 'Autenticação necessária para presença online.' });
          return;
        }
        const username = sanitizeText(String(payload?.username || 'Jogador'), 24) || 'Jogador';
        const existing = this.onlineUsers.get(verifiedUid);
        if (existing) {
          existing.username = username;
          existing.socketIds.add(socket.id);
          existing.lastSeenAt = Date.now();
        } else {
          this.onlineUsers.set(verifiedUid, {
            uid: verifiedUid,
            username,
            socketIds: new Set([socket.id]),
            lastSeenAt: Date.now(),
          });
        }
        this.socketToUid.set(socket.id, verifiedUid);
        void socket.join(`user:${verifiedUid}`);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro de presença.' });
      }
    });

    socket.on('invite:send', async (payload, cb) => {
      try {
        const fromUid = await this.resolveVerifiedUid(payload || {});
        if (!fromUid) throw new Error('Inicia sessão para enviar convites directos.');

        const now = Date.now();
        const hits = (this.socketInviteTimestamps.get(socket.id) || []).filter((t) => now - t < 60_000);
        if (hits.length >= 6) {
          throw new Error('Limite de convites por minuto atingido.');
        }
        hits.push(now);
        this.socketInviteTimestamps.set(socket.id, hits);

        const toUid = sanitizeText(String(payload?.toUid || ''), 128);
        if (!toUid || toUid === fromUid) {
          throw new Error('Destinatário do convite inválido.');
        }
        const roomCode = sanitizeText(String(payload?.roomCode || ''), 12).toUpperCase();
        const fromName = sanitizeText(String(payload?.fromName || 'Amigo'), 24);
        const mode = String(payload?.mode || 'classic') as GameMode;
        const room = this.rooms.get(roomCode);
        if (!room) throw new Error('Sala não encontrada para convite.');

        const targetPresence = this.onlineUsers.get(toUid);
        // Emit via user:<uid> channel so Redis Adapter delivers invites across all server instances
        this.io.to(`user:${toUid}`).emit('invite:received', {
          id: crypto.randomUUID(),
          fromUid,
          fromName,
          toUid,
          roomCode,
          mode,
          createdAt: now,
        });
        cb?.({
          ok: true,
          deliveredOnline:
            Boolean(targetPresence) ||
            this.stateStore.getRedisDiagnostics().verification.adapterAttached,
        });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro ao enviar convite.' });
      }
    });

    socket.on('room:create', async (payload, cb) => {
      try {
        const res = await this.handleCreateRoom(socket, payload);
        cb?.({ ok: true, ...res });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro ao criar sala.' });
      }
    });

    socket.on('room:join', async (payload, cb) => {
      try {
        const res = await this.handleJoinRoom(socket, payload);
        cb?.({ ok: true, ...res });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro ao entrar na sala.' });
      }
    });

    socket.on('room:leave', (_, cb) => {
      this.handleLeave(socket, true);
      cb?.({ ok: true });
    });

    socket.on('room:updateConfig', (payload, cb) => {
      try {
        this.handleUpdateConfig(socket, payload);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro ao actualizar regras.' });
      }
    });

    socket.on('room:switchTeam', (payload, cb) => {
      try {
        this.handleSwitchTeam(socket, payload?.team);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro ao mudar de equipa.' });
      }
    });

    socket.on('room:toggleReady', (_, cb) => {
      try {
        this.handleToggleReady(socket);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro ao actualizar estado.' });
      }
    });

    socket.on('spectator:cheer', (payload, cb) => {
      try {
        this.handleCheer(socket, payload);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Aguarda antes de enviar outra reacção.' });
      }
    });

    socket.on('room:hype', (payload, cb) => {
      try {
        this.handleCheer(socket, payload);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Aguarda antes de enviar outra reacção.' });
      }
    });

    socket.on('media:state', (payload, cb) => {
      try {
        const result = this.handleMediaState(socket, payload);
        if (result.rejectedReason) {
          cb?.({ ok: false, error: result.rejectedReason, state: result.peerState });
        } else {
          cb?.({ ok: true, state: result.peerState });
        }
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Não foi possível actualizar o estado de áudio/vídeo.' });
      }
    });

    socket.on('media:sync', (_, cb) => {
      try {
        const { peers, policy } = this.handleMediaSync(socket);
        cb?.({ ok: true, peers, policy });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Sala não encontrada.', peers: [] });
      }
    });

    socket.on('media:policy', (payload, cb) => {
      try {
        const policy = this.handleUpdateMediaPolicy(socket, payload);
        cb?.({ ok: true, policy });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Não foi possível actualizar as regras de áudio/vídeo.' });
      }
    });

    socket.on('media:moderate', (payload, cb) => {
      try {
        const policy = this.handleModerateMedia(socket, payload);
        cb?.({ ok: true, policy });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Acção de moderação recusada.' });
      }
    });

    socket.on('media:spotlight', (payload, cb) => {
      try {
        const policy = this.handleSetMediaSpotlight(socket, payload);
        cb?.({ ok: true, policy });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Não foi possível definir o destaque.' });
      }
    });

    socket.on('media:stageRequest', (payload, cb) => {
      try {
        const policy = this.handleStageRequest(socket, payload);
        cb?.({ ok: true, policy });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Não foi possível actualizar o pedido de palco.' });
      }
    });

    socket.on('rtc:signal', (payload, cb) => {
      try {
        this.handleRtcSignal(socket, payload);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Sinalização rejeitada.' });
      }
    });

    socket.on('game:start', (_, cb) => {
      try {
        this.handleStartGame(socket);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro ao iniciar partida.' });
      }
    });

    socket.on('game:syncDraft', (payload) => {
      this.handleSyncDraft(socket, payload?.answers);
    });

    socket.on('game:stop', (payload, cb) => {
      try {
        this.handleTriggerStop(socket, payload?.answers);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Não foi possível fazer STOP.' });
      }
    });

    socket.on('game:finishSheet', (payload, cb) => {
      try {
        this.handleFinishSheet(socket, payload?.answers);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Não foi possível terminar a folha.' });
      }
    });

    socket.on('review:vote', (payload, cb) => {
      try {
        this.handleReviewVote(socket, payload);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro na votação.' });
      }
    });

    socket.on('review:aiAssist', async (_, cb) => {
      try {
        await this.handleAiReview(socket);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'IA indisponível neste momento.' });
      }
    });

    socket.on('review:finish', (_, cb) => {
      try {
        const ref = this.socketToRoom.get(socket.id);
        if (!ref) throw new Error('Sala não encontrada.');
        const room = this.rooms.get(ref.code);
        if (!room) throw new Error('Sala não encontrada.');
        const player = room.state.players.find((p) => p.id === ref.playerId);
        if (!player?.isHost) throw new Error('Apenas o anfitrião pode avançar.');
        if (room.state.phase !== 'review') throw new Error('Revisão já concluída.');
        this.finalizeReview(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro ao concluir revisão.' });
      }
    });

    socket.on('game:nextRound', (_, cb) => {
      try {
        const ref = this.socketToRoom.get(socket.id);
        if (!ref) throw new Error('Sala não encontrada.');
        const room = this.rooms.get(ref.code);
        if (!room) throw new Error('Sala não encontrada.');
        const player = room.state.players.find((p) => p.id === ref.playerId);
        if (!player?.isHost) throw new Error('Apenas o anfitrião pode iniciar a ronda seguinte.');
        if (room.state.phase !== 'round_results') {
          throw new Error('A ronda actual ainda não terminou.');
        }
        this.startNextRound(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro ao avançar ronda.' });
      }
    });

    socket.on('game:restart', (_, cb) => {
      try {
        const ref = this.socketToRoom.get(socket.id);
        if (!ref) throw new Error('Sala não encontrada.');
        const room = this.rooms.get(ref.code);
        if (!room) throw new Error('Sala não encontrada.');
        const player = room.state.players.find((p) => p.id === ref.playerId);
        if (!player?.isHost) throw new Error('Apenas o anfitrião pode reiniciar.');
        if (room.state.phase !== 'match_over' && room.state.phase !== 'round_results') {
          throw new Error('Só podes reiniciar após concluir a partida.');
        }
        this.resetRoomToLobby(room);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro ao reiniciar sala.' });
      }
    });

    socket.on('game:rematch', (_, cb) => {
      try {
        const res = this.handleRematch(socket);
        cb?.({ ok: true, ...res });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Não foi possível iniciar revanche.' });
      }
    });

    socket.on('music:syncState', (payload, cb) => {
      try {
        const musicSync = this.handleMusicSyncState(socket, payload);
        cb?.({ ok: true, musicSync });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Sincronização de música recusada.' });
      }
    });

    socket.on('chat:send', (payload, cb) => {
      try {
        this.handleChat(socket, payload);
        cb?.({ ok: true });
      } catch (err) {
        cb?.({ ok: false, error: err instanceof Error ? err.message : 'Erro no chat.' });
      }
    });

    socket.on('disconnect', () => {
      this.totalDisconnects += 1;
      this.socketChatTimestamps.delete(socket.id);
      this.socketInviteTimestamps.delete(socket.id);
      this.socketCheerTimestamps.delete(socket.id);
      this.socketMediaTimestamps.delete(socket.id);
      this.socketModerationTimestamps.delete(socket.id);
      this.socketRtcTimestamps.delete(socket.id);
      this.socketMusicTimestamps.delete(socket.id);
      this.socketDraftTimestamps.delete(socket.id);
      const uid = this.socketToUid.get(socket.id);
      if (uid) {
        this.socketToUid.delete(socket.id);
        const p = this.onlineUsers.get(uid);
        if (p) {
          p.socketIds.delete(socket.id);
          if (p.socketIds.size === 0) this.onlineUsers.delete(uid);
        }
      }
      this.handleLeave(socket, false);
    });
  }

  private async resolveVerifiedUid(payload: Record<string, unknown>): Promise<string | null> {
    if (typeof payload?.idToken === 'string' && payload.idToken && this.verifyToken) {
      const verified = await this.verifyToken(`Bearer ${payload.idToken}`);
      return verified?.localId ?? null;
    }
    return null;
  }

  private getInitialLives(mode: GameMode): number {
    if (mode === 'survival') return 3;
    if (mode === 'advanced_survival') return 2;
    return 0;
  }

  private async handleCreateRoom(socket: Socket, payload: Record<string, unknown>) {
    if (this.rooms.size >= RoomManager.MAX_ROOMS) {
      throw new Error('Servidor temporariamente cheio. Tenta novamente dentro de instantes.');
    }
    this.handleLeave(socket, true);
    const playerName = sanitizeText(String(payload?.playerName || ''), 24);
    if (!playerName) throw new Error('Indica o teu nome de jogador.');

    const verifiedUid = await this.resolveVerifiedUid(payload);

    const rawMode = String(payload?.mode || 'classic') as GameMode;
    const mode = MODE_PRESETS[rawMode]?.isOnlineCompatible ? rawMode : 'classic';
    const preset = MODE_PRESETS[mode] || MODE_PRESETS.classic;
    const language = (['pt-AO', 'en', 'fr'].includes(String(payload?.language))
      ? String(payload?.language)
      : 'pt-AO') as LanguageCode;

    const dailySeed = mode === 'daily_challenge' ? getDailyChallengeSeed() : null;
    const defaultPack =
      CATEGORY_PACKS[dailySeed ? dailySeed.packIndex : preset.categoryPackIndex] || CATEGORY_PACKS[0];

    const rawCategories =
      mode === 'daily_challenge'
        ? defaultPack.items[language]
        : Array.isArray(payload?.categories)
          ? payload.categories.map((c) => sanitizeText(String(c), 40)).filter(Boolean).slice(0, 16)
          : defaultPack.items[language];

    const isDuelMode = mode === 'duel' || mode === 'quick_duel';
    const isDaily = mode === 'daily_challenge';
    const isCustomScoring = mode === 'custom' || mode === 'advanced_custom';
    const rawPasscode = typeof payload?.passcode === 'string' ? payload.passcode.trim().slice(0, 24) : '';
    if (rawPasscode.length > 0 && rawPasscode.length < 3) {
      throw new Error('A palavra-passe da sala deve ter pelo menos 3 caracteres.');
    }
    const inviteOnly = Boolean(payload?.inviteOnly);
    const visibility: RoomConfig['visibility'] =
      payload?.visibility === 'private' || inviteOnly || rawPasscode.length >= 3
        ? 'private'
        : 'public';
    const passcodeDigest = rawPasscode.length >= 3 ? hashPasscode(rawPasscode) : null;
    const chosenLetters =
      !isDaily && payload?.letterMode === 'chosen'
        ? sanitizeChosenLetters(payload?.chosenLetters)
        : [];
    const letterMode: RoomConfig['letterMode'] =
      !isDaily && payload?.letterMode === 'chosen' && chosenLetters.length > 0
        ? 'chosen'
        : 'random';
    const rawPreset = String(payload?.presetId || '') as MatchPresetId;
    const presetId = VALID_PRESET_IDS.has(rawPreset) ? rawPreset : undefined;

    const config: RoomConfig = {
      mode,
      visibility,
      language,
      difficulty: (['casual', 'standard', 'pro'].includes(String(payload?.difficulty))
        ? String(payload?.difficulty)
        : mode === 'advanced_survival'
          ? 'pro'
          : 'standard') as RoomConfig['difficulty'],
      roundLimit:
        typeof payload?.roundLimit === 'number' && Number.isFinite(payload.roundLimit)
          ? Math.max(0, Math.min(25, Math.floor(payload.roundLimit)))
          : preset.roundLimit,
      durationSeconds:
        typeof payload?.durationSeconds === 'number' && Number.isFinite(payload.durationSeconds)
          ? Math.max(20, Math.min(240, Math.floor(payload.durationSeconds)))
          : preset.durationSeconds,
      categories: rawCategories.length > 0 ? rawCategories : defaultPack.items[language],
      maxPlayers: isDuelMode
        ? 2
        : Math.max(
            2,
            Math.min(
              12,
              Number.isFinite(Number(payload?.maxPlayers)) && Number(payload?.maxPlayers) > 0
                ? Math.floor(Number(payload?.maxPlayers))
                : preset.maxPlayers,
            ),
          ),
      extendedAlphabet: Boolean(payload?.extendedAlphabet ?? preset.extendedAlphabet),
      duplicatePoints:
        isCustomScoring &&
        typeof payload?.duplicatePoints === 'number' &&
        Number.isFinite(payload.duplicatePoints)
          ? Math.max(0, Math.min(25, Math.floor(payload.duplicatePoints)))
          : preset.duplicatePoints,
      uniquePoints:
        isCustomScoring &&
        typeof payload?.uniquePoints === 'number' &&
        Number.isFinite(payload.uniquePoints)
          ? Math.max(5, Math.min(40, Math.floor(payload.uniquePoints)))
          : preset.uniquePoints,
      aiAssistEnabled: payload?.aiAssistEnabled !== false,
      allowSpectators: payload?.allowSpectators !== false && (preset.allowSpectatorsDefault || payload?.allowSpectators === true),
      minWordLength:
        isCustomScoring &&
        typeof payload?.minWordLength === 'number' &&
        Number.isFinite(payload.minWordLength)
          ? Math.max(2, Math.min(6, Math.floor(payload.minWordLength)))
          : undefined,
      streakMultiplier:
        mode === 'marathon' || (!isDaily && Boolean(payload?.streakMultiplier)),
      letterMode,
      chosenLetters: letterMode === 'chosen' ? chosenLetters : undefined,
      allowStop: isDaily ? true : payload?.allowStop !== false,
      allowDuplicates: isDaily ? true : payload?.allowDuplicates !== false,
      invalidPenalty:
        !isDaily &&
        typeof payload?.invalidPenalty === 'number' &&
        Number.isFinite(payload.invalidPenalty)
          ? Math.max(0, Math.min(15, Math.floor(payload.invalidPenalty)))
          : 0,
      emptyPenalty:
        !isDaily &&
        typeof payload?.emptyPenalty === 'number' &&
        Number.isFinite(payload.emptyPenalty)
          ? Math.max(0, Math.min(10, Math.floor(payload.emptyPenalty)))
          : 0,
      speedBonusEnabled: !isDaily && Boolean(payload?.speedBonusEnabled),
      accuracyBonusEnabled: !isDaily && Boolean(payload?.accuracyBonusEnabled),
      inviteOnly,
      allowRoomMusicSync: visibility === 'private' && Boolean(payload?.allowRoomMusicSync),
      hasPasscode: Boolean(passcodeDigest),
      presetId,
    };

    const code = generateRoomCode(this.rooms);
    const playerId = crypto.randomUUID();
    const token = sanitizeText(String(payload?.token || crypto.randomUUID()), 64) || crypto.randomUUID();
    const title = sanitizeText(String(payload?.title || `Sala de ${playerName}`), 48);

    const player: RoomPlayer = {
      id: playerId,
      token,
      uid: verifiedUid,
      name: playerName,
      avatarUrl: payload?.avatarUrl ? sanitizeText(String(payload.avatarUrl), 400) : undefined,
      avatarId: payload?.avatarId as AvatarId | undefined,
      frameId: payload?.frameId as FrameId | undefined,
      titleId: payload?.titleId as PlayerTitleId | undefined,
      country: sanitizeText(String(payload?.country || 'AO'), 6) || 'AO',
      province: payload?.province ? sanitizeText(String(payload.province), 32) : undefined,
      score: 0,
      lives: this.getInitialLives(mode),
      streakCount: 0,
      team: mode === 'team' ? 'gold' : null,
      isHost: true,
      isConnected: true,
      isReady: true,
      isEliminated: false,
      isSpectator: false,
      hasSubmitted: false,
      answeredCount: 0,
      lastActiveAt: Date.now(),
    };

    const roomState: RoomState = {
      code,
      title,
      phase: 'lobby',
      config,
      round: 0,
      currentLetter: '',
      roundStartedAt: null,
      roundEndsAt: null,
      reviewEndsAt: null,
      countdownSeconds: 0,
      players: [player],
      currentReviewEntries: [],
      roundHistory: [],
      chat: [
        {
          id: crypto.randomUUID(),
          senderId: 'system',
          senderName: 'ULEVO STOP',
          text: `${playerName} criou a sala ${code}.`,
          isSystem: true,
          timestamp: Date.now(),
        },
      ],
      tournamentStage: mode === 'tournament' ? 'qualifier' : undefined,
      dailySeedDate: dailySeed?.dateIso,
      winnerIds: [],
      mvp: null,
      awards: null,
      musicSync: null,
      rematchVotes: [],
      matchNumber: 1,
      createdAt: Date.now(),
    };

    const room: InternalRoom = {
      state: roomState,
      usedLetters: [],
      submissions: new Map(),
      submissionTimes: new Map(),
      allSubmitTimes: new Map(),
      overrides: new Map(),
      rematchVotes: new Set(),
      passcodeSalt: passcodeDigest?.salt,
      passcodeHash: passcodeDigest?.hash,
      stoppedByPlayerId: null,
      phaseTimeout: null,
      graceTimeout: null,
      lastActivityAt: Date.now(),
      lastAiAssistAt: 0,
      stateVersion: 0,
    };

    this.rooms.set(code, room);
    this.bindSocketToRoom(socket.id, code, playerId);
    if (verifiedUid) {
      const p = this.onlineUsers.get(verifiedUid);
      if (p) p.roomCode = code;
    }
    socket.join(code);
    this.broadcastRoom(room);

    return { code, playerId, token, state: roomState };
  }

  private async handleJoinRoom(socket: Socket, payload: Record<string, unknown>) {
    const code = sanitizeText(String(payload?.code || ''), 12).toUpperCase();
    let room = this.rooms.get(code);
    if (!room && this.stateStore.isRedisConfigured()) {
      const remoteSnap = await this.stateStore.fetchRoomSnapshotFromRedis(code);
      if (remoteSnap) {
        this.applyRemoteRoomSync({
          originInstanceId: 'redis-on-demand',
          type: 'upsert',
          code,
          snapshot: remoteSnap,
          sentAt: Date.now(),
        });
        room = this.rooms.get(code);
      }
    }
    if (!room) throw new Error('Sala não encontrada. Verifica o código.');

    const incomingToken = sanitizeText(String(payload?.token || ''), 64);
    const verifiedUid = await this.resolveVerifiedUid(payload);
    const existingByToken = incomingToken
      ? room.state.players.find((p) => p.token === incomingToken)
      : undefined;

    if (existingByToken) {
      this.totalReconnects += 1;
      this.handleLeave(socket, false);
      existingByToken.isConnected = true;
      existingByToken.lastActiveAt = Date.now();
      if (verifiedUid && !existingByToken.uid) {
        existingByToken.uid = verifiedUid;
      }
      // Restore host automatically if room has no connected non-spectator host
      if (
        !existingByToken.isSpectator &&
        !room.state.players.some((p) => p.isHost && p.isConnected && !p.isSpectator)
      ) {
        for (const p of room.state.players) p.isHost = false;
        existingByToken.isHost = true;
      }
      this.bindSocketToRoom(socket.id, code, existingByToken.id);
      socket.join(code);
      this.pushSystemChat(room, `${existingByToken.name} reconectou-se à sala.`);
      this.broadcastRoom(room);
      return {
        code,
        playerId: existingByToken.id,
        token: existingByToken.token,
        state: room.state,
        draftAnswers: room.submissions.get(existingByToken.id) || {},
      };
    }

    if (room.passcodeHash && room.passcodeSalt) {
      const provided = typeof payload?.passcode === 'string' ? payload.passcode.trim().slice(0, 24) : '';
      if (!provided) {
        throw new Error('Esta sala privada exige palavra-passe.');
      }
      if (!verifyPasscode(provided, room.passcodeSalt, room.passcodeHash)) {
        throw new Error('Palavra-passe incorrecta para esta sala privada.');
      }
    }

    this.handleLeave(socket, true);

    const playerName = sanitizeText(String(payload?.playerName || ''), 24);
    if (!playerName) throw new Error('Indica o teu nome de jogador.');

    const wantsSpectate = Boolean(payload?.spectate);
    if (wantsSpectate) {
      if (room.state.config.allowSpectators === false) {
        throw new Error('Esta sala não permite espectadores.');
      }
      const spectatorCount = room.state.players.filter((p) => p.isConnected && p.isSpectator).length;
      if (spectatorCount >= 15) {
        throw new Error('Limite de espectadores atingido nesta sala.');
      }
    } else {
      const connectedPlayers = room.state.players.filter((p) => p.isConnected && !p.isSpectator).length;
      if (connectedPlayers >= room.state.config.maxPlayers) {
        throw new Error(`Esta sala atingiu o limite de ${room.state.config.maxPlayers} jogadores.`);
      }
    }

    if (room.state.players.some((p) => p.name.toLowerCase() === playerName.toLowerCase())) {
      throw new Error('Já existe um participante com esse nome nesta sala.');
    }

    const playerId = crypto.randomUUID();
    const token = incomingToken || crypto.randomUUID();
    let team: PlayerTeam = null;
    if (room.state.config.mode === 'team' && !wantsSpectate) {
      const goldCount = room.state.players.filter((p) => !p.isSpectator && p.team === 'gold').length;
      const purpleCount = room.state.players.filter((p) => !p.isSpectator && p.team === 'purple').length;
      team = goldCount <= purpleCount ? 'gold' : 'purple';
    }

    const hasActiveHost = room.state.players.some((p) => p.isHost && !p.isSpectator);
    const isSurvivalVariant =
      room.state.config.mode === 'survival' ||
      room.state.config.mode === 'advanced_survival' ||
      room.state.config.mode === 'knockout';

    const player: RoomPlayer = {
      id: playerId,
      token,
      uid: verifiedUid,
      name: playerName,
      avatarUrl: payload?.avatarUrl ? sanitizeText(String(payload.avatarUrl), 400) : undefined,
      avatarId: payload?.avatarId as AvatarId | undefined,
      frameId: payload?.frameId as FrameId | undefined,
      titleId: payload?.titleId as PlayerTitleId | undefined,
      country: sanitizeText(String(payload?.country || 'AO'), 6) || 'AO',
      province: payload?.province ? sanitizeText(String(payload.province), 32) : undefined,
      score: 0,
      lives: wantsSpectate ? 0 : this.getInitialLives(room.state.config.mode),
      streakCount: 0,
      team,
      isHost: !wantsSpectate && !hasActiveHost,
      isConnected: true,
      isReady: true,
      isEliminated: wantsSpectate ? true : room.state.phase !== 'lobby' && isSurvivalVariant,
      isSpectator: wantsSpectate,
      hasSubmitted: false,
      answeredCount: 0,
      lastActiveAt: Date.now(),
    };

    room.state.players.push(player);
    room.lastActivityAt = Date.now();
    this.bindSocketToRoom(socket.id, code, playerId);
    if (verifiedUid) {
      const p = this.onlineUsers.get(verifiedUid);
      if (p) p.roomCode = code;
    }
    socket.join(code);
    this.pushSystemChat(
      room,
      wantsSpectate ? `👁️ ${playerName} entrou como espectador.` : `${playerName} entrou na sala.`,
    );
    this.broadcastRoom(room);

    return {
      code,
      playerId,
      token,
      state: room.state,
      draftAnswers: {},
    };
  }

  private handleLeave(socket: Socket, explicit: boolean): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) return;
    this.socketToRoom.delete(socket.id);
    const playerKey = `${ref.code}:${ref.playerId}`;
    const wasActiveSocket = this.playerToSocket.get(playerKey) === socket.id;
    if (wasActiveSocket) {
      this.playerToSocket.delete(playerKey);
    }
    socket.leave(ref.code);

    if (wasActiveSocket) {
      const mediaMap = this.roomMediaStates.get(ref.code);
      if (mediaMap) {
        mediaMap.delete(ref.playerId);
        if (mediaMap.size === 0) this.roomMediaStates.delete(ref.code);
      }
      this.io.to(ref.code).emit('media:peerLeft', { playerId: ref.playerId });
    }

    const uid = this.socketToUid.get(socket.id);
    if (uid) {
      const p = this.onlineUsers.get(uid);
      if (p && p.roomCode === ref.code) p.roomCode = undefined;
    }

    const room = this.rooms.get(ref.code);
    if (!room) return;
    const idx = room.state.players.findIndex((p) => p.id === ref.playerId);
    if (idx === -1) return;

    const player = room.state.players[idx];
    const removedFromRoom = Boolean(player.isSpectator || (explicit && room.state.phase === 'lobby'));
    if (removedFromRoom) {
      room.state.players.splice(idx, 1);
      this.pushSystemChat(
        room,
        player.isSpectator
          ? `${player.name} deixou de assistir.`
          : `${player.name} saiu da sala.`,
      );
    } else {
      player.isConnected = false;
      this.pushSystemChat(room, `${player.name} ficou ausente / desconectado.`);
    }

    if (wasActiveSocket) {
      this.prunePlayerFromMediaPolicy(ref.code, ref.playerId, removedFromRoom);
    }

    if (player.isHost) {
      player.isHost = false;
      const nextHost =
        room.state.players.find((p) => p.isConnected && !p.isSpectator) ||
        room.state.players.find((p) => !p.isSpectator);
      if (nextHost) {
        nextHost.isHost = true;
        this.pushSystemChat(room, `${nextHost.name} é agora o anfitrião da sala.`);
      }
    }

    if (room.state.players.every((p) => !p.isConnected) && room.state.players.length === 0) {
      this.destroyRoom(ref.code);
      return;
    }

    this.broadcastRoom(room);
  }

  private handleUpdateConfig(socket: Socket, payload: Record<string, unknown>): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player?.isHost) throw new Error('Apenas o anfitrião pode editar as regras.');
    if (room.state.phase !== 'lobby') throw new Error('Só podes alterar as regras no lobby.');

    const cfg = room.state.config;
    if (Array.isArray(payload?.categories)) {
      const cats = payload.categories
        .map((c) => sanitizeText(String(c), 40))
        .filter(Boolean)
        .slice(0, 16);
      if (cats.length >= 1) cfg.categories = cats;
    }
    if (typeof payload?.durationSeconds === 'number' && Number.isFinite(payload.durationSeconds)) {
      cfg.durationSeconds = Math.max(20, Math.min(240, Math.floor(payload.durationSeconds)));
    }
    if (typeof payload?.roundLimit === 'number' && Number.isFinite(payload.roundLimit)) {
      cfg.roundLimit = Math.max(0, Math.min(25, Math.floor(payload.roundLimit)));
    }
    if (typeof payload?.extendedAlphabet === 'boolean') {
      cfg.extendedAlphabet = payload.extendedAlphabet;
    }
    if (['casual', 'standard', 'pro'].includes(String(payload?.difficulty))) {
      cfg.difficulty = String(payload.difficulty) as RoomConfig['difficulty'];
    }
    if (typeof payload?.aiAssistEnabled === 'boolean') {
      cfg.aiAssistEnabled = payload.aiAssistEnabled;
    }
    if (typeof payload?.allowSpectators === 'boolean') {
      cfg.allowSpectators = payload.allowSpectators;
    }
    if (typeof payload?.minWordLength === 'number' && Number.isFinite(payload.minWordLength)) {
      cfg.minWordLength = Math.max(2, Math.min(6, Math.floor(payload.minWordLength)));
    }
    if (typeof payload?.uniquePoints === 'number' && Number.isFinite(payload.uniquePoints)) {
      cfg.uniquePoints = Math.max(5, Math.min(40, Math.floor(payload.uniquePoints)));
    }
    if (typeof payload?.duplicatePoints === 'number' && Number.isFinite(payload.duplicatePoints)) {
      cfg.duplicatePoints = Math.max(0, Math.min(25, Math.floor(payload.duplicatePoints)));
    }
    if (typeof payload?.streakMultiplier === 'boolean') {
      cfg.streakMultiplier = payload.streakMultiplier;
    }
    const isDaily = cfg.mode === 'daily_challenge';
    const isDuel = cfg.mode === 'duel' || cfg.mode === 'quick_duel';
    if (!isDuel && typeof payload?.maxPlayers === 'number' && Number.isFinite(payload.maxPlayers)) {
      cfg.maxPlayers = Math.max(2, Math.min(12, Math.floor(payload.maxPlayers)));
    }
    if (!isDaily && typeof payload?.allowStop === 'boolean') {
      cfg.allowStop = payload.allowStop;
    }
    if (!isDaily && typeof payload?.allowDuplicates === 'boolean') {
      cfg.allowDuplicates = payload.allowDuplicates;
    }
    if (!isDaily && typeof payload?.invalidPenalty === 'number' && Number.isFinite(payload.invalidPenalty)) {
      cfg.invalidPenalty = Math.max(0, Math.min(15, Math.floor(payload.invalidPenalty)));
    }
    if (!isDaily && typeof payload?.emptyPenalty === 'number' && Number.isFinite(payload.emptyPenalty)) {
      cfg.emptyPenalty = Math.max(0, Math.min(10, Math.floor(payload.emptyPenalty)));
    }
    if (!isDaily && typeof payload?.speedBonusEnabled === 'boolean') {
      cfg.speedBonusEnabled = payload.speedBonusEnabled;
    }
    if (!isDaily && typeof payload?.accuracyBonusEnabled === 'boolean') {
      cfg.accuracyBonusEnabled = payload.accuracyBonusEnabled;
    }
    if (!isDaily && (payload?.letterMode === 'random' || payload?.letterMode === 'chosen')) {
      if (payload.letterMode === 'chosen') {
        const clean = sanitizeChosenLetters(payload?.chosenLetters ?? cfg.chosenLetters);
        cfg.letterMode = clean.length > 0 ? 'chosen' : 'random';
        cfg.chosenLetters = clean.length > 0 ? clean : undefined;
      } else {
        cfg.letterMode = 'random';
        cfg.chosenLetters = undefined;
      }
    }
    if (typeof payload?.inviteOnly === 'boolean') {
      cfg.inviteOnly = payload.inviteOnly;
      if (payload.inviteOnly) cfg.visibility = 'private';
    }
    if (typeof payload?.allowRoomMusicSync === 'boolean') {
      cfg.allowRoomMusicSync = cfg.visibility === 'private' && payload.allowRoomMusicSync;
      if (!cfg.allowRoomMusicSync) room.state.musicSync = null;
    }
    if (typeof payload?.passcode === 'string' && cfg.visibility === 'private') {
      const nextPass = payload.passcode.trim().slice(0, 24);
      if (nextPass.length === 0) {
        room.passcodeSalt = undefined;
        room.passcodeHash = undefined;
        cfg.hasPasscode = false;
      } else if (nextPass.length >= 3) {
        const digest = hashPasscode(nextPass);
        room.passcodeSalt = digest.salt;
        room.passcodeHash = digest.hash;
        cfg.hasPasscode = true;
      }
    }
    room.lastActivityAt = Date.now();
    this.broadcastRoom(room);
  }

  private handleSwitchTeam(socket: Socket, team: PlayerTeam): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    if (room.state.config.mode !== 'team') throw new Error('Modo de equipas não activo.');
    if (room.state.phase !== 'lobby') throw new Error('Não podes trocar de equipa durante a ronda.');
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player || player.isSpectator) throw new Error('Apenas jogadores activos podem escolher equipa.');
    player.team = team === 'purple' ? 'purple' : 'gold';
    this.broadcastRoom(room);
  }

  private handleToggleReady(socket: Socket): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    if (room.state.phase !== 'lobby') throw new Error('Só podes alterar prontidão no lobby.');
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player || player.isSpectator) throw new Error('Espectadores não precisam de prontidão.');
    player.isReady = !player.isReady;
    player.lastActiveAt = Date.now();
    this.broadcastRoom(room);
  }

  private bindSocketToRoom(socketId: string, code: string, playerId: string): void {
    this.socketToRoom.set(socketId, { code, playerId });
    this.playerToSocket.set(`${code}:${playerId}`, socketId);
  }

  private getMediaPolicy(code: string): RoomMediaPolicy {
    let policy = this.roomMediaPolicies.get(code);
    if (!policy) {
      policy = {
        allowPlayersMic: true,
        allowPlayersCam: true,
        spectatorStageMode: 'request_approval',
        spectatorsCanCam: false,
        spotlightPlayerId: null,
        approvedSpectatorIds: [],
        stageRequestIds: [],
        mutedByHostIds: [],
        camBlockedByHostIds: [],
      };
      this.roomMediaPolicies.set(code, policy);
    }
    return policy;
  }

  private cloneMediaPolicy(policy: RoomMediaPolicy): RoomMediaPolicy {
    return {
      ...policy,
      approvedSpectatorIds: [...policy.approvedSpectatorIds],
      stageRequestIds: [...policy.stageRequestIds],
      mutedByHostIds: [...policy.mutedByHostIds],
      camBlockedByHostIds: [...policy.camBlockedByHostIds],
    };
  }

  private broadcastMediaPolicy(code: string, policy: RoomMediaPolicy): RoomMediaPolicy {
    const snapshot = this.cloneMediaPolicy(policy);
    this.io.to(code).emit('media:policyState', snapshot);
    return snapshot;
  }

  private emitMediaCommand(code: string, playerId: string, cmd: RoomMediaCommandEvent): void {
    const targetSocketId = this.playerToSocket.get(`${code}:${playerId}`);
    if (!targetSocketId) return;
    this.io.to(targetSocketId).emit('media:command', cmd);
  }

  private canPlayerBroadcast(player: RoomPlayer, policy: RoomMediaPolicy): {
    canMic: boolean;
    canCam: boolean;
    onStage: boolean;
    mutedByHost: boolean;
    camBlockedByHost: boolean;
    micReason: string | null;
    camReason: string | null;
  } {
    const mutedByHost = !player.isHost && policy.mutedByHostIds.includes(player.id);
    const camBlockedByHost = !player.isHost && policy.camBlockedByHostIds.includes(player.id);

    if (player.isSpectator) {
      const onStage =
        policy.spectatorStageMode === 'open' ||
        (policy.spectatorStageMode === 'request_approval' &&
          policy.approvedSpectatorIds.includes(player.id));
      let canMic = onStage && !mutedByHost;
      let micReason: string | null = null;
      if (mutedByHost) {
        canMic = false;
        micReason = 'O anfitrião silenciou o teu microfone nesta sala.';
      } else if (policy.spectatorStageMode === 'listen_only') {
        canMic = false;
        micReason = 'Esta transmissão está em modo só de escuta para espectadores.';
      } else if (!onStage) {
        canMic = false;
        micReason = 'Pede acesso ao palco ao anfitrião para ligar o microfone.';
      }

      let canCam = onStage && policy.spectatorsCanCam && !camBlockedByHost;
      let camReason: string | null = null;
      if (camBlockedByHost) {
        canCam = false;
        camReason = 'O anfitrião bloqueou a tua câmara nesta sala.';
      } else if (policy.spectatorStageMode === 'listen_only') {
        canCam = false;
        camReason = 'Esta transmissão está em modo só de escuta para espectadores.';
      } else if (!onStage) {
        canCam = false;
        camReason = 'Pede acesso ao palco ao anfitrião para usar a câmara.';
      } else if (!policy.spectatorsCanCam) {
        canCam = false;
        camReason = 'O anfitrião desactivou a câmara para espectadores no palco.';
      }

      return { canMic, canCam, onStage, mutedByHost, camBlockedByHost, micReason, camReason };
    }

    let canMic = (player.isHost || policy.allowPlayersMic) && !mutedByHost;
    let micReason: string | null = null;
    if (mutedByHost) {
      canMic = false;
      micReason = 'O anfitrião silenciou o teu microfone nesta sala.';
    } else if (!player.isHost && !policy.allowPlayersMic) {
      canMic = false;
      micReason = 'O anfitrião desactivou os microfones dos jogadores.';
    }

    let canCam = (player.isHost || policy.allowPlayersCam) && !camBlockedByHost;
    let camReason: string | null = null;
    if (camBlockedByHost) {
      canCam = false;
      camReason = 'O anfitrião bloqueou a tua câmara nesta sala.';
    } else if (!player.isHost && !policy.allowPlayersCam) {
      canCam = false;
      camReason = 'O anfitrião desactivou as câmaras dos jogadores.';
    }

    return { canMic, canCam, onStage: true, mutedByHost, camBlockedByHost, micReason, camReason };
  }

  private enforceMediaPolicyForRoom(room: InternalRoom, byName: string): void {
    const code = room.state.code;
    const policy = this.getMediaPolicy(code);
    const mediaMap = this.roomMediaStates.get(code);
    if (!mediaMap) return;

    for (const [playerId, state] of Array.from(mediaMap.entries())) {
      const player = room.state.players.find((p) => p.id === playerId);
      if (!player) continue;
      const perms = this.canPlayerBroadcast(player, policy);
      const cutMic = state.micOn && !perms.canMic;
      const cutCam = state.camOn && !perms.canCam;
      if (
        !cutMic &&
        !cutCam &&
        state.onStage === perms.onStage &&
        state.mutedByHost === perms.mutedByHost &&
        state.camBlockedByHost === perms.camBlockedByHost
      ) {
        continue;
      }

      const updated: RoomMediaPeerState = {
        ...state,
        micOn: cutMic ? false : state.micOn,
        camOn: cutCam ? false : state.camOn,
        speaking: cutMic ? false : state.speaking,
        onStage: perms.onStage,
        mutedByHost: perms.mutedByHost,
        camBlockedByHost: perms.camBlockedByHost,
      };
      if (!updated.micOn && !updated.camOn && !updated.raisedHand && updated.filter === 'none') {
        mediaMap.delete(playerId);
      } else {
        mediaMap.set(playerId, updated);
      }
      this.io.to(code).emit('media:peerState', updated);
      if (cutMic) {
        this.emitMediaCommand(code, playerId, {
          action: 'mute',
          byName,
          reason: perms.micReason || undefined,
        });
      }
      if (cutCam) {
        this.emitMediaCommand(code, playerId, {
          action: 'cam_off',
          byName,
          reason: perms.camReason || undefined,
        });
      }
    }
    if (mediaMap.size === 0) {
      this.roomMediaStates.delete(code);
    }
  }

  private prunePlayerFromMediaPolicy(code: string, playerId: string, clearLocks: boolean): void {
    const policy = this.roomMediaPolicies.get(code);
    if (!policy) return;
    let changed = false;

    const removeId = (list: string[]): string[] => {
      if (!list.includes(playerId)) return list;
      changed = true;
      return list.filter((id) => id !== playerId);
    };

    policy.stageRequestIds = removeId(policy.stageRequestIds);
    if (policy.spotlightPlayerId === playerId) {
      policy.spotlightPlayerId = null;
      changed = true;
    }
    if (clearLocks) {
      policy.approvedSpectatorIds = removeId(policy.approvedSpectatorIds);
      policy.mutedByHostIds = removeId(policy.mutedByHostIds);
      policy.camBlockedByHostIds = removeId(policy.camBlockedByHostIds);
    }
    if (changed) {
      this.broadcastMediaPolicy(code, policy);
    }
  }

  private assertModerationRateLimit(socketId: string): void {
    const now = Date.now();
    const hits = (this.socketModerationTimestamps.get(socketId) || []).filter((t) => now - t < 10_000);
    if (hits.length >= 15) {
      throw new Error('Demasiadas acções de moderação. Aguarda alguns segundos.');
    }
    hits.push(now);
    this.socketModerationTimestamps.set(socketId, hits);
  }

  private handleMediaState(
    socket: Socket,
    payload:
      | {
          micOn?: unknown;
          camOn?: unknown;
          speaking?: unknown;
          filter?: unknown;
          raisedHand?: unknown;
          quality?: unknown;
        }
      | undefined,
  ): { peerState: RoomMediaPeerState; rejectedReason: string | null } {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player) throw new Error('Participante não encontrado.');

    const now = Date.now();
    const hits = (this.socketMediaTimestamps.get(socket.id) || []).filter((t) => now - t < 5000);
    if (hits.length >= 30) {
      throw new Error('Demasiadas actualizações de áudio/vídeo.');
    }
    hits.push(now);
    this.socketMediaTimestamps.set(socket.id, hits);

    const policy = this.getMediaPolicy(ref.code);
    const perms = this.canPlayerBroadcast(player, policy);

    const allowedFilters: readonly CameraFilterId[] = [
      'none',
      'studio_gold',
      'cinema',
      'noir',
      'vivid',
      'warm_studio',
    ];
    const rawFilter = typeof payload?.filter === 'string' ? (payload.filter as CameraFilterId) : 'none';
    const filter: CameraFilterId = allowedFilters.includes(rawFilter) ? rawFilter : 'none';

    const allowedQualities: readonly VideoQualityId[] = ['eco', 'standard', 'hd'];
    const rawQuality = typeof payload?.quality === 'string' ? (payload.quality as VideoQualityId) : undefined;
    const quality: VideoQualityId | undefined =
      rawQuality && allowedQualities.includes(rawQuality) ? rawQuality : undefined;

    const requestedMic = Boolean(payload?.micOn);
    const requestedCam = Boolean(payload?.camOn);
    let rejectedReason: string | null = null;
    if (requestedMic && !perms.canMic) {
      rejectedReason = perms.micReason;
    } else if (requestedCam && !perms.canCam) {
      rejectedReason = perms.camReason;
    }

    const micOn = requestedMic && perms.canMic;
    const camOn = requestedCam && perms.canCam;
    const speaking = micOn && Boolean(payload?.speaking);
    const raisedHand = Boolean(payload?.raisedHand);

    const peerState: RoomMediaPeerState = {
      playerId: player.id,
      playerName: player.name,
      isSpectator: Boolean(player.isSpectator),
      micOn,
      camOn,
      speaking,
      filter,
      raisedHand,
      ...(quality ? { quality } : {}),
      onStage: perms.onStage,
      mutedByHost: perms.mutedByHost,
      camBlockedByHost: perms.camBlockedByHost,
    };

    let mediaMap = this.roomMediaStates.get(ref.code);
    if (!micOn && !camOn && !raisedHand && filter === 'none') {
      if (mediaMap) {
        mediaMap.delete(player.id);
        if (mediaMap.size === 0) this.roomMediaStates.delete(ref.code);
      }
    } else {
      if (!mediaMap) {
        mediaMap = new Map<string, RoomMediaPeerState>();
        this.roomMediaStates.set(ref.code, mediaMap);
      }
      mediaMap.set(player.id, peerState);
    }

    room.lastActivityAt = now;
    this.io.to(ref.code).emit('media:peerState', peerState);
    return { peerState, rejectedReason };
  }

  private handleMediaSync(socket: Socket): { peers: RoomMediaPeerState[]; policy: RoomMediaPolicy } {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const mediaMap = this.roomMediaStates.get(ref.code);
    const policy = this.cloneMediaPolicy(this.getMediaPolicy(ref.code));
    return {
      peers: mediaMap ? Array.from(mediaMap.values()) : [],
      policy,
    };
  }

  private handleUpdateMediaPolicy(
    socket: Socket,
    payload:
      | {
          allowPlayersMic?: unknown;
          allowPlayersCam?: unknown;
          spectatorStageMode?: unknown;
          spectatorsCanCam?: unknown;
        }
      | undefined,
  ): RoomMediaPolicy {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const actor = room.state.players.find((p) => p.id === ref.playerId);
    if (!actor?.isHost) throw new Error('Apenas o anfitrião pode gerir áudio e vídeo da sala.');
    this.assertModerationRateLimit(socket.id);

    const policy = this.getMediaPolicy(ref.code);
    if (typeof payload?.allowPlayersMic === 'boolean') {
      policy.allowPlayersMic = payload.allowPlayersMic;
    }
    if (typeof payload?.allowPlayersCam === 'boolean') {
      policy.allowPlayersCam = payload.allowPlayersCam;
    }
    if (typeof payload?.spectatorsCanCam === 'boolean') {
      policy.spectatorsCanCam = payload.spectatorsCanCam;
    }
    const rawStageMode = payload?.spectatorStageMode;
    if (
      rawStageMode === 'listen_only' ||
      rawStageMode === 'request_approval' ||
      rawStageMode === 'open'
    ) {
      policy.spectatorStageMode = rawStageMode as SpectatorStageMode;
      if (rawStageMode === 'listen_only') {
        policy.stageRequestIds = [];
        policy.approvedSpectatorIds = [];
      } else if (rawStageMode === 'open') {
        policy.stageRequestIds = [];
      }
    }

    room.lastActivityAt = Date.now();
    this.enforceMediaPolicyForRoom(room, actor.name);
    return this.broadcastMediaPolicy(ref.code, policy);
  }

  private handleModerateMedia(
    socket: Socket,
    payload:
      | {
          action?: unknown;
          targetPlayerId?: unknown;
          lock?: unknown;
        }
      | undefined,
  ): RoomMediaPolicy {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const actor = room.state.players.find((p) => p.id === ref.playerId);
    if (!actor?.isHost) throw new Error('Apenas o anfitrião pode moderar áudio e vídeo.');
    this.assertModerationRateLimit(socket.id);

    const action = payload?.action as RoomMediaModerationAction;
    const validActions: readonly RoomMediaModerationAction[] = [
      'mute',
      'unmute_lock',
      'cam_off',
      'cam_unlock',
      'mute_all',
      'approve_stage',
      'revoke_stage',
      'decline_stage',
    ];
    if (!validActions.includes(action)) {
      throw new Error('Acção de moderação inválida.');
    }

    const policy = this.getMediaPolicy(ref.code);

    if (action === 'mute_all') {
      const mediaMap = this.roomMediaStates.get(ref.code);
      if (mediaMap) {
        for (const [pid, state] of Array.from(mediaMap.entries())) {
          if (pid === actor.id || !state.micOn) continue;
          const updated: RoomMediaPeerState = { ...state, micOn: false, speaking: false };
          if (!updated.camOn && !updated.raisedHand && updated.filter === 'none') {
            mediaMap.delete(pid);
          } else {
            mediaMap.set(pid, updated);
          }
          this.io.to(ref.code).emit('media:peerState', updated);
        }
        if (mediaMap.size === 0) this.roomMediaStates.delete(ref.code);
      }
      for (const p of room.state.players) {
        if (p.id !== actor.id && p.isConnected) {
          this.emitMediaCommand(ref.code, p.id, { action: 'mute_all', byName: actor.name });
        }
      }
      this.pushSystemChat(room, `${actor.name} silenciou todos os microfones da sala.`);
      this.broadcastRoom(room);
      return this.broadcastMediaPolicy(ref.code, policy);
    }

    const targetPlayerId =
      typeof payload?.targetPlayerId === 'string' ? payload.targetPlayerId.trim() : '';
    if (!targetPlayerId || targetPlayerId.length > 80 || targetPlayerId === actor.id) {
      throw new Error('Participante alvo inválido.');
    }
    const target = room.state.players.find((p) => p.id === targetPlayerId);
    if (!target) {
      throw new Error('Participante não encontrado nesta sala.');
    }

    const lock = payload?.lock !== false;

    if (action === 'mute') {
      if (lock && !policy.mutedByHostIds.includes(target.id)) {
        policy.mutedByHostIds.push(target.id);
      }
      const mediaMap = this.roomMediaStates.get(ref.code);
      const existing = mediaMap?.get(target.id);
      if (existing) {
        const updated: RoomMediaPeerState = {
          ...existing,
          micOn: false,
          speaking: false,
          mutedByHost: policy.mutedByHostIds.includes(target.id),
        };
        if (!updated.camOn && !updated.raisedHand && updated.filter === 'none') {
          mediaMap?.delete(target.id);
        } else {
          mediaMap?.set(target.id, updated);
        }
        this.io.to(ref.code).emit('media:peerState', updated);
      }
      this.emitMediaCommand(ref.code, target.id, {
        action: 'mute',
        byName: actor.name,
        reason: lock ? 'O anfitrião silenciou e bloqueou o teu microfone.' : undefined,
      });
    } else if (action === 'unmute_lock') {
      policy.mutedByHostIds = policy.mutedByHostIds.filter((id) => id !== target.id);
      const existing = this.roomMediaStates.get(ref.code)?.get(target.id);
      if (existing) {
        existing.mutedByHost = false;
        this.io.to(ref.code).emit('media:peerState', existing);
      }
      this.emitMediaCommand(ref.code, target.id, { action: 'unmute_lock', byName: actor.name });
    } else if (action === 'cam_off') {
      if (lock && !policy.camBlockedByHostIds.includes(target.id)) {
        policy.camBlockedByHostIds.push(target.id);
      }
      const mediaMap = this.roomMediaStates.get(ref.code);
      const existing = mediaMap?.get(target.id);
      if (existing) {
        const updated: RoomMediaPeerState = {
          ...existing,
          camOn: false,
          camBlockedByHost: policy.camBlockedByHostIds.includes(target.id),
        };
        if (!updated.micOn && !updated.raisedHand && updated.filter === 'none') {
          mediaMap?.delete(target.id);
        } else {
          mediaMap?.set(target.id, updated);
        }
        this.io.to(ref.code).emit('media:peerState', updated);
      }
      this.emitMediaCommand(ref.code, target.id, {
        action: 'cam_off',
        byName: actor.name,
        reason: lock ? 'O anfitrião desactivou e bloqueou a tua câmara.' : undefined,
      });
    } else if (action === 'cam_unlock') {
      policy.camBlockedByHostIds = policy.camBlockedByHostIds.filter((id) => id !== target.id);
      const existing = this.roomMediaStates.get(ref.code)?.get(target.id);
      if (existing) {
        existing.camBlockedByHost = false;
        this.io.to(ref.code).emit('media:peerState', existing);
      }
      this.emitMediaCommand(ref.code, target.id, { action: 'cam_unlock', byName: actor.name });
    } else if (action === 'approve_stage') {
      if (!target.isSpectator) {
        throw new Error('Apenas espectadores precisam de aprovação para o palco.');
      }
      if (policy.approvedSpectatorIds.length >= 6 && !policy.approvedSpectatorIds.includes(target.id)) {
        throw new Error('Limite de 6 espectadores convidados no palco atingido.');
      }
      if (policy.spectatorStageMode === 'listen_only') {
        policy.spectatorStageMode = 'request_approval';
      }
      if (!policy.approvedSpectatorIds.includes(target.id)) {
        policy.approvedSpectatorIds.push(target.id);
      }
      policy.stageRequestIds = policy.stageRequestIds.filter((id) => id !== target.id);
      const existing = this.roomMediaStates.get(ref.code)?.get(target.id);
      if (existing) {
        existing.onStage = true;
        this.io.to(ref.code).emit('media:peerState', existing);
      }
      this.emitMediaCommand(ref.code, target.id, { action: 'approve_stage', byName: actor.name });
      this.pushSystemChat(room, `${target.name} recebeu acesso ao palco de comentários.`);
      this.broadcastRoom(room);
    } else if (action === 'revoke_stage') {
      policy.approvedSpectatorIds = policy.approvedSpectatorIds.filter((id) => id !== target.id);
      policy.stageRequestIds = policy.stageRequestIds.filter((id) => id !== target.id);
      if (policy.spotlightPlayerId === target.id) {
        policy.spotlightPlayerId = null;
      }
      this.enforceMediaPolicyForRoom(room, actor.name);
      this.emitMediaCommand(ref.code, target.id, { action: 'revoke_stage', byName: actor.name });
    } else if (action === 'decline_stage') {
      policy.stageRequestIds = policy.stageRequestIds.filter((id) => id !== target.id);
      this.emitMediaCommand(ref.code, target.id, { action: 'decline_stage', byName: actor.name });
    }

    room.lastActivityAt = Date.now();
    return this.broadcastMediaPolicy(ref.code, policy);
  }

  private handleSetMediaSpotlight(
    socket: Socket,
    payload: { targetPlayerId?: unknown } | undefined,
  ): RoomMediaPolicy {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const actor = room.state.players.find((p) => p.id === ref.playerId);
    if (!actor?.isHost) throw new Error('Apenas o anfitrião pode definir a câmara em destaque.');
    this.assertModerationRateLimit(socket.id);

    const policy = this.getMediaPolicy(ref.code);
    const rawTarget = payload?.targetPlayerId;
    if (rawTarget === null || rawTarget === undefined || rawTarget === '') {
      policy.spotlightPlayerId = null;
    } else {
      const targetId = typeof rawTarget === 'string' ? rawTarget.trim() : '';
      if (!targetId || targetId.length > 80 || !room.state.players.some((p) => p.id === targetId)) {
        throw new Error('Participante não encontrado nesta sala.');
      }
      policy.spotlightPlayerId = targetId;
    }

    room.lastActivityAt = Date.now();
    return this.broadcastMediaPolicy(ref.code, policy);
  }

  private handleStageRequest(
    socket: Socket,
    payload: { request?: unknown } | undefined,
  ): RoomMediaPolicy {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player) throw new Error('Participante não encontrado.');
    if (!player.isSpectator) throw new Error('Os jogadores já têm acesso ao palco da sala.');
    this.assertModerationRateLimit(socket.id);

    const policy = this.getMediaPolicy(ref.code);
    const wantsRequest = Boolean(payload?.request);

    if (wantsRequest) {
      if (policy.spectatorStageMode === 'listen_only') {
        throw new Error('O palco está fechado para espectadores nesta transmissão.');
      }
      if (policy.spectatorStageMode === 'open' || policy.approvedSpectatorIds.includes(player.id)) {
        return this.cloneMediaPolicy(policy);
      }
      if (!policy.stageRequestIds.includes(player.id)) {
        if (policy.stageRequestIds.length >= 24) {
          throw new Error('Fila de pedidos de palco cheia neste momento.');
        }
        policy.stageRequestIds.push(player.id);
      }
    } else {
      policy.stageRequestIds = policy.stageRequestIds.filter((id) => id !== player.id);
    }

    room.lastActivityAt = Date.now();
    return this.broadcastMediaPolicy(ref.code, policy);
  }

  private handleRtcSignal(
    socket: Socket,
    payload:
      | {
          targetPlayerId?: unknown;
          kind?: unknown;
          data?: unknown;
        }
      | undefined,
  ): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');

    const now = Date.now();
    const hits = (this.socketRtcTimestamps.get(socket.id) || []).filter((t) => now - t < 5000);
    if (hits.length >= 80) {
      throw new Error('Limite de sinalização WebRTC atingido.');
    }
    hits.push(now);
    this.socketRtcTimestamps.set(socket.id, hits);

    const targetPlayerId = typeof payload?.targetPlayerId === 'string' ? payload.targetPlayerId.trim() : '';
    if (!targetPlayerId || targetPlayerId.length > 80 || targetPlayerId === ref.playerId) {
      throw new Error('Destinatário inválido.');
    }

    const kind = payload?.kind;
    if (kind !== 'offer' && kind !== 'answer' && kind !== 'ice') {
      throw new Error('Tipo de sinal inválido.');
    }

    const targetSocketId = this.playerToSocket.get(`${ref.code}:${targetPlayerId}`);
    if (!targetSocketId) {
      throw new Error('Participante não disponível nesta sala.');
    }
    const targetRef = this.socketToRoom.get(targetSocketId);
    if (!targetRef || targetRef.code !== ref.code || targetRef.playerId !== targetPlayerId) {
      throw new Error('Participante fora da sala.');
    }

    const rawData = payload?.data;
    if (!rawData || typeof rawData !== 'object' || Array.isArray(rawData)) {
      throw new Error('Dados de sinalização inválidos.');
    }
    const record = rawData as Record<string, unknown>;
    let sanitizedData: Record<string, unknown>;

    if (kind === 'offer' || kind === 'answer') {
      const sdp = record.sdp;
      if (record.type !== kind || typeof sdp !== 'string' || sdp.length === 0 || sdp.length > 32768) {
        throw new Error('SDP inválido ou demasiado grande.');
      }
      sanitizedData = { type: kind, sdp };
    } else {
      const candidate = record.candidate;
      if (typeof candidate !== 'string' || candidate.length > 1500) {
        throw new Error('Candidato ICE inválido ou demasiado grande.');
      }
      const sdpMid =
        record.sdpMid === null || record.sdpMid === undefined
          ? null
          : typeof record.sdpMid === 'string' && record.sdpMid.length <= 64
            ? record.sdpMid
            : null;
      const sdpMLineIndex =
        typeof record.sdpMLineIndex === 'number' &&
        Number.isInteger(record.sdpMLineIndex) &&
        record.sdpMLineIndex >= 0 &&
        record.sdpMLineIndex <= 32
          ? record.sdpMLineIndex
          : null;
      sanitizedData = { candidate, sdpMid, sdpMLineIndex };
      if (JSON.stringify(sanitizedData).length > 2048) {
        throw new Error('Candidato ICE excede o limite permitido.');
      }
    }

    this.io.to(targetSocketId).emit('rtc:signal', {
      fromPlayerId: ref.playerId,
      kind: kind as RtcSignalKind,
      data: sanitizedData,
    });
  }

  private handleCheer(
    socket: Socket,
    payload: { emoji?: string; effect?: string; message?: string } | undefined,
  ): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player) throw new Error('Participante não encontrado.');

    const now = Date.now();
    const socketHits = (this.socketCheerTimestamps.get(socket.id) || []).filter((t) => now - t < 8000);
    const playerHits = (this.playerCheerTimestamps.get(player.id) || []).filter((t) => now - t < 8000);
    if (socketHits.length >= 6 || playerHits.length >= 6) {
      throw new Error('Aguarda alguns segundos antes de enviar mais reacções.');
    }
    socketHits.push(now);
    playerHits.push(now);
    this.socketCheerTimestamps.set(socket.id, socketHits);
    this.playerCheerTimestamps.set(player.id, playerHits);
    if (this.playerCheerTimestamps.size > 500) {
      for (const [pid, list] of this.playerCheerTimestamps.entries()) {
        if (!list.length || now - list[list.length - 1] >= 8000) {
          this.playerCheerTimestamps.delete(pid);
        }
      }
    }

    const emojiToEffect: Record<string, RoomHypeEffectId> = {
      '🔥': 'fire',
      '👏': 'clap',
      '💡': 'idea',
      '⚡': 'thunder',
      '👑': 'crown',
      '🇦🇴': 'angola',
      '🎯': 'target',
      '😱': 'panic',
      '🥁': 'drums',
      '😂': 'laugh',
      '😎': 'cool',
      '🤯': 'mindblown',
      '💯': 'hundred',
      '❤️': 'heart',
      '🎉': 'party',
      '😭': 'cry',
    };
    const allowedEffects = new Set<RoomHypeEffectId>(Object.values(emojiToEffect));
    const sanitizedEmoji = sanitizeText(String(payload?.emoji || '🔥'), 6);
    const rawEmoji = sanitizedEmoji === '❤' ? '❤️' : sanitizedEmoji;
    const emoji = rawEmoji in emojiToEffect ? rawEmoji : '🔥';
    const rawEffect = typeof payload?.effect === 'string' ? (payload.effect as RoomHypeEffectId) : undefined;
    const effect: RoomHypeEffectId =
      rawEffect && allowedEffects.has(rawEffect) ? rawEffect : emojiToEffect[emoji];
    const message = payload?.message ? sanitizeText(String(payload.message), 40) : undefined;
    if (message && !isChatSafe(message)) {
      throw new Error('Reacção bloqueada pelo filtro de segurança.');
    }

    const evt: RoomCheerEvent = {
      id: crypto.randomUUID(),
      playerId: player.id,
      senderName: player.isSpectator ? `${player.name} (Espectador)` : player.name,
      emoji,
      effect,
      message: message || undefined,
      timestamp: now,
    };
    room.lastActivityAt = now;
    this.io.to(room.state.code).emit('room:cheer', evt);
  }

  private handleStartGame(socket: Socket): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player?.isHost) throw new Error('Apenas o anfitrião pode iniciar o jogo.');
    if (room.state.phase !== 'lobby') throw new Error('A partida já começou.');

    const activeConnected = room.state.players.filter((p) => p.isConnected && !p.isSpectator).length;
    if (
      (room.state.config.mode === 'duel' || room.state.config.mode === 'quick_duel') &&
      activeConnected < 2
    ) {
      throw new Error('O Modo Duelo precisa de 2 jogadores na sala.');
    }

    room.state.matchId = `mp_${room.state.code}_${crypto.randomUUID()}`;
    room.state.round = 0;
    room.usedLetters = [];
    room.allSubmitTimes.clear();
    room.rematchVotes.clear();
    room.state.rematchVotes = [];
    room.state.roundHistory = [];
    room.state.winnerIds = [];
    room.state.mvp = null;
    room.state.awards = null;
    for (const p of room.state.players) {
      p.score = 0;
      p.streakCount = 0;
      p.lives = p.isSpectator ? 0 : this.getInitialLives(room.state.config.mode);
      p.isEliminated = Boolean(p.isSpectator);
      p.hasSubmitted = false;
      p.submittedAt = undefined;
    }

    this.startNextRound(room);
  }

  private startNextRound(room: InternalRoom): void {
    this.clearTimers(room);
    room.state.round += 1;
    room.submissions.clear();
    room.submissionTimes.clear();
    room.overrides.clear();
    room.stoppedByPlayerId = null;
    room.state.currentReviewEntries = [];
    room.state.roundStartedAt = null;

    for (const p of room.state.players) {
      p.hasSubmitted = false;
      p.answeredCount = 0;
      p.submittedAt = undefined;
    }

    if (room.state.config.mode === 'tournament') {
      const limit = room.state.config.roundLimit || 6;
      if (room.state.round >= limit) room.state.tournamentStage = 'final';
      else if (room.state.round >= Math.ceil(limit * 0.6)) room.state.tournamentStage = 'semifinal';
      else room.state.tournamentStage = 'qualifier';
    }

    const letter = pickRoundLetter(
      room.usedLetters,
      room.state.round,
      room.state.config.mode,
      room.state.config.extendedAlphabet,
      room.state.dailySeedDate,
      {
        letterMode: room.state.config.letterMode,
        chosenLetters: room.state.config.chosenLetters,
      },
    );
    room.usedLetters.push(letter);
    room.state.currentLetter = letter;
    room.state.phase = 'countdown';
    room.state.countdownSeconds = 3;
    room.lastActivityAt = Date.now();
    this.broadcastRoom(room);

    room.phaseTimeout = setTimeout(() => {
      this.beginPlayingPhase(room);
    }, 2800);
  }

  private beginPlayingPhase(room: InternalRoom): void {
    this.clearTimers(room);
    const duration = getRoundDurationForState(room.state.config, room.state.round);
    const now = Date.now();
    room.state.phase = 'playing';
    room.state.countdownSeconds = 0;
    room.state.roundStartedAt = now;
    room.state.roundEndsAt = now + duration * 1000;
    room.lastActivityAt = now;
    this.broadcastRoom(room);

    room.phaseTimeout = setTimeout(() => {
      this.closeRoundAndEnterReview(room, null);
    }, duration * 1000);
  }

  private handleSyncDraft(socket: Socket, answers: Record<string, string> | undefined): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref || !answers || typeof answers !== 'object') return;
    const room = this.rooms.get(ref.code);
    if (!room || room.state.phase !== 'playing') return;
    const now = Date.now();
    if (room.state.roundEndsAt && now > room.state.roundEndsAt + 500) return;
    const lastDraftAt = this.socketDraftTimestamps.get(socket.id) || 0;
    if (now - lastDraftAt < 120) return;
    this.socketDraftTimestamps.set(socket.id, now);
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player || player.isSpectator || player.isEliminated || player.hasSubmitted) return;

    const sanitized: Record<string, string> = {};
    let validCount = 0;
    for (const cat of room.state.config.categories) {
      const clean = sanitizeText(String(answers[cat] || ''), 60);
      sanitized[cat] = clean;
      if (startsWithDrawnLetter(clean, room.state.currentLetter)) {
        validCount += 1;
      }
    }
    room.submissions.set(ref.playerId, sanitized);
    const prevCount = player.answeredCount || 0;
    if (prevCount !== validCount) {
      player.answeredCount = validCount;
      this.io.to(room.state.code).emit('room:progress', {
        playerId: player.id,
        answeredCount: validCount,
      });
      if (prevCount < room.state.config.categories.length && validCount === room.state.config.categories.length) {
        this.io.to(room.state.code).emit('game:playerFinished', {
          playerId: player.id,
          playerName: player.name,
          reason: 'sheet_full',
        });
      }
    }
    this.persistRoom(room);
  }

  private handleFinishSheet(socket: Socket, answers: Record<string, string> | undefined): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    if (room.state.phase !== 'playing') throw new Error('A ronda não está activa.');

    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player || player.isEliminated || player.isSpectator) {
      throw new Error('Apenas jogadores activos podem submeter a folha.');
    }
    if (player.hasSubmitted) return;

    if (answers && typeof answers === 'object') {
      const sanitized: Record<string, string> = {};
      for (const cat of room.state.config.categories) {
        sanitized[cat] = sanitizeText(String(answers[cat] || ''), 60);
      }
      room.submissions.set(ref.playerId, sanitized);
    }

    const now = Date.now();
    player.hasSubmitted = true;
    player.submittedAt = now;
    room.submissionTimes.set(ref.playerId, now);
    room.lastActivityAt = now;
    this.io.to(room.state.code).emit('game:playerFinished', {
      playerId: player.id,
      playerName: player.name,
      reason: 'submitted',
    });

    const active = room.state.players.filter((p) => p.isConnected && !p.isEliminated && !p.isSpectator);
    if (active.length > 0 && active.every((p) => p.hasSubmitted)) {
      this.closeRoundAndEnterReview(room, room.stoppedByPlayerId);
      return;
    }
    this.broadcastRoom(room);
  }

  private handleTriggerStop(socket: Socket, answers: Record<string, string> | undefined): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    if (room.state.phase !== 'playing') throw new Error('A ronda não está activa.');
    if (room.state.roundEndsAt && Date.now() > room.state.roundEndsAt + 500) {
      throw new Error('O tempo desta ronda já terminou.');
    }
    if (room.state.config.allowStop === false) {
      throw new Error('STOP está desactivado nas regras desta sala. Usa Terminar folha.');
    }

    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player || player.isEliminated || player.isSpectator) {
      throw new Error('Apenas jogadores activos podem fazer STOP.');
    }
    if (room.stoppedByPlayerId) {
      this.duplicateStopsRejected += 1;
      throw new Error('Outro jogador já accionou STOP nesta ronda.');
    }

    if (answers && typeof answers === 'object' && !player.hasSubmitted) {
      const sanitized: Record<string, string> = {};
      for (const cat of room.state.config.categories) {
        sanitized[cat] = sanitizeText(String(answers[cat] || ''), 60);
      }
      room.submissions.set(ref.playerId, sanitized);
    }

    const currentMap = room.submissions.get(ref.playerId) || {};
    const validCount = room.state.config.categories.filter((cat) =>
      startsWithDrawnLetter(currentMap[cat] || '', room.state.currentLetter),
    ).length;

    const minRequired = Math.max(1, Math.ceil(room.state.config.categories.length * 0.4));
    if (validCount < minRequired) {
      throw new Error(`Preenche pelo menos ${minRequired} categorias com a letra ${room.state.currentLetter} para fazer STOP!`);
    }

    const now = Date.now();
    room.stoppedByPlayerId = ref.playerId;
    player.hasSubmitted = true;
    player.submittedAt = now;
    room.submissionTimes.set(ref.playerId, now);
    this.pushSystemChat(room, `⚡ ${player.name} gritou STOP!`);
    this.io.to(room.state.code).emit('game:stopped', {
      stoppedByPlayerId: player.id,
      stoppedByName: player.name,
    });
    this.persistRoom(room);

    if (room.graceTimeout) clearTimeout(room.graceTimeout);
    room.graceTimeout = setTimeout(() => {
      this.closeRoundAndEnterReview(room, ref.playerId);
    }, 1500);
  }

  private closeRoundAndEnterReview(room: InternalRoom, stoppedByPlayerId: string | null): void {
    if (room.state.phase !== 'playing') return;
    this.clearTimers(room);

    const { entries } = evaluateRoundEntries({
      round: room.state.round,
      letter: room.state.currentLetter,
      config: room.state.config,
      players: room.state.players,
      submissions: room.submissions,
      existingOverrides: room.overrides,
      stoppedByPlayerId: room.stoppedByPlayerId ?? stoppedByPlayerId,
      roundStartedAt: room.state.roundStartedAt,
      submissionTimes: room.submissionTimes,
    });

    room.state.phase = 'review';
    room.state.roundEndsAt = null;
    room.state.reviewEndsAt = Date.now() + 25_000;
    room.state.currentReviewEntries = entries;
    room.lastActivityAt = Date.now();
    this.broadcastRoom(room);

    room.phaseTimeout = setTimeout(() => {
      this.finalizeReview(room);
    }, 25_000);
  }

  private handleReviewVote(
    socket: Socket,
    payload: { targetPlayerId: string; category: string; vote: 'contest' | 'approve' },
  ): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room || room.state.phase !== 'review') throw new Error('Revisão encerrada.');
    const voter = room.state.players.find((p) => p.id === ref.playerId);
    if (!voter || voter.isSpectator) {
      throw new Error('Espectadores não podem votar.');
    }
    if (payload?.vote !== 'contest' && payload?.vote !== 'approve') {
      throw new Error('Tipo de voto inválido.');
    }
    if (payload.targetPlayerId === ref.playerId) {
      throw new Error('Não podes votar na tua própria resposta.');
    }
    const target = room.state.players.find((p) => p.id === payload.targetPlayerId && !p.isSpectator);
    if (!target) {
      throw new Error('Jogador alvo não encontrado.');
    }
    if (!room.state.config.categories.includes(payload.category)) {
      throw new Error('Categoria inválida para votação.');
    }

    const key = `${payload.targetPlayerId}::${payload.category}`;
    const existing = room.overrides.get(key) || { contestedBy: [], approvedBy: [] };
    existing.contestedBy = (existing.contestedBy || []).filter((id) => id !== ref.playerId);
    existing.approvedBy = (existing.approvedBy || []).filter((id) => id !== ref.playerId);

    if (payload.vote === 'contest') {
      existing.contestedBy.push(ref.playerId);
    } else {
      existing.approvedBy.push(ref.playerId);
    }
    room.overrides.set(key, existing);

    const { entries } = evaluateRoundEntries({
      round: room.state.round,
      letter: room.state.currentLetter,
      config: room.state.config,
      players: room.state.players,
      submissions: room.submissions,
      existingOverrides: room.overrides,
      stoppedByPlayerId: room.stoppedByPlayerId,
      roundStartedAt: room.state.roundStartedAt,
      submissionTimes: room.submissionTimes,
    });

    const prevMap = new Map(
      room.state.currentReviewEntries.map((e) => [`${e.playerId}::${e.category}`, e.aiVerdict]),
    );
    for (const e of entries) {
      const verdict = prevMap.get(`${e.playerId}::${e.category}`);
      if (verdict) e.aiVerdict = verdict;
    }

    room.state.currentReviewEntries = entries;
    this.broadcastRoom(room);
  }

  private async handleAiReview(socket: Socket): Promise<void> {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room || room.state.phase !== 'review') throw new Error('Revisão não está activa.');

    if (Date.now() - room.lastAiAssistAt < 10_000) {
      throw new Error('Aguarda alguns segundos antes de pedir outra Análise IA.');
    }
    room.lastAiAssistAt = Date.now();

    const uniquePairs: Array<{ category: string; answer: string }> = [];
    const seen = new Set<string>();
    for (const e of room.state.currentReviewEntries) {
      if (!e.answer.trim()) continue;
      const k = `${e.category}::${e.normalized}`;
      if (!seen.has(k)) {
        seen.add(k);
        uniquePairs.push({ category: e.category, answer: e.answer });
      }
    }

    const evaluations = await aiValidateRound({
      letter: room.state.currentLetter,
      language: room.state.config.language,
      entries: uniquePairs,
    });

    for (const entry of room.state.currentReviewEntries) {
      const match = evaluations.find(
        (ev) =>
          ev.category === entry.category &&
          ev.answer.trim().toLowerCase() === entry.answer.trim().toLowerCase(),
      );
      if (match) {
        entry.aiVerdict = {
          isValid: match.isValid,
          suspicious: match.suspicious,
          explanation: match.explanation,
          confidence: match.confidence,
        };
      }
    }

    this.pushSystemChat(room, 'A Análise IA adicionou sugestões explicativas para revisão.');
    this.broadcastRoom(room);
  }

  private recordAuthoritativeCompletedMatch(room: InternalRoom): void {
    const matchId = room.state.matchId || `mp_${room.state.code}_${room.state.createdAt}`;
    room.state.matchId = matchId;
    const competitors = room.state.players.filter((p) => !p.isSpectator);
    const sorted = [...competitors].sort((a, b) => b.score - a.score);
    const mvp = room.state.mvp ?? computeMatchMvp(room.state.players, room.state.roundHistory);
    room.state.mvp = mvp;
    const participants: Record<string, MatchParticipantOutcome> = {};

    const perPlayerStats = new Map<
      string,
      { validWords: number; uniqueWords: number; stopsTriggered: number; bestRoundScore: number }
    >();
    for (const p of competitors) {
      perPlayerStats.set(p.id, {
        validWords: 0,
        uniqueWords: 0,
        stopsTriggered: 0,
        bestRoundScore: 0,
      });
    }
    for (const round of room.state.roundHistory) {
      if (round.stoppedByPlayerId && perPlayerStats.has(round.stoppedByPlayerId)) {
        perPlayerStats.get(round.stoppedByPlayerId)!.stopsTriggered += 1;
      }
      for (const sum of round.playerSummaries) {
        const st = perPlayerStats.get(sum.playerId);
        if (!st) continue;
        st.bestRoundScore = Math.max(st.bestRoundScore, sum.gained || 0);
        for (const entry of sum.entries) {
          if (entry.isValid) {
            st.validWords += 1;
            if (!entry.isDuplicate) st.uniqueWords += 1;
          }
        }
      }
    }

    for (const p of competitors) {
      if (!p.uid) continue;
      const st = perPlayerStats.get(p.id);
      participants[p.uid] = {
        uid: p.uid,
        playerId: p.id,
        name: p.name,
        score: Math.max(0, Math.round(p.score)),
        didWin: room.state.winnerIds.includes(p.id),
        isSpectator: false,
        isMvp: mvp?.playerId === p.id,
        validWords: st?.validWords ?? 0,
        uniqueWords: st?.uniqueWords ?? 0,
        stopsTriggered: st?.stopsTriggered ?? 0,
        bestRoundScore: st?.bestRoundScore ?? 0,
      };
    }

    const winnerPlayers = competitors.filter((p) => room.state.winnerIds.includes(p.id));
    const hostPlayer = competitors.find((p) => p.isHost) || competitors[0];
    const record: CompletedMatchRecord = {
      matchId,
      roomCode: room.state.code,
      mode: room.state.config.mode,
      roundCount: Math.max(1, room.state.round),
      categoryCount: Math.max(1, room.state.config.categories.length),
      categories: room.state.config.categories.slice(0, 20),
      isOnlineMultiplayer: true,
      endedAt: Date.now(),
      hostUid: hostPlayer?.uid || null,
      winnerUids: winnerPlayers.map((w) => w.uid).filter((id): id is string => Boolean(id)),
      winnerName: (winnerPlayers[0]?.name || sorted[0]?.name || 'Vencedor').slice(0, 32),
      mvp,
      standingsSummary: sorted.slice(0, 12).map((p) => ({
        uid: p.uid,
        name: p.name.slice(0, 24),
        score: Math.max(0, Math.round(p.score)),
      })),
      participants,
    };
    this.stateStore.saveCompletedMatch(record);
  }

  private finalizeReview(room: InternalRoom): void {
    if (room.state.phase !== 'review') return;
    this.clearTimers(room);

    const { result } = evaluateRoundEntries({
      round: room.state.round,
      letter: room.state.currentLetter,
      config: room.state.config,
      players: room.state.players,
      submissions: room.submissions,
      existingOverrides: room.overrides,
      stoppedByPlayerId: room.stoppedByPlayerId,
      roundStartedAt: room.state.roundStartedAt,
      submissionTimes: room.submissionTimes,
    });

    if (room.state.roundStartedAt) {
      for (const [pid, ts] of room.submissionTimes.entries()) {
        if (ts >= room.state.roundStartedAt) {
          const arr = room.allSubmitTimes.get(pid) || [];
          arr.push(ts - room.state.roundStartedAt);
          room.allSubmitTimes.set(pid, arr);
        }
      }
    }

    for (const summary of result.playerSummaries) {
      const player = room.state.players.find((p) => p.id === summary.playerId);
      if (player) {
        player.score = summary.totalScore;
        player.lives = summary.livesRemaining;
        const validCount = summary.entries.filter((e) => e.isValid).length;
        if (validCount >= Math.max(1, Math.ceil(room.state.config.categories.length * 0.5))) {
          player.streakCount = (player.streakCount || 0) + 1;
        } else {
          player.streakCount = 0;
        }
        if (summary.eliminatedThisRound) {
          player.isEliminated = true;
          this.pushSystemChat(room, `${player.name} foi eliminado nesta ronda.`);
        }
      }
    }

    room.state.roundHistory.push(result);
    room.state.reviewEndsAt = null;

    const competitors = room.state.players.filter((p) => !p.isSpectator);
    const alivePlayers = competitors.filter((p) => !p.isEliminated);
    const limitReached =
      room.state.config.roundLimit > 0 && room.state.round >= room.state.config.roundLimit;

    const isEliminationMode =
      room.state.config.mode === 'survival' ||
      room.state.config.mode === 'advanced_survival' ||
      room.state.config.mode === 'knockout';
    const eliminationEnded =
      isEliminationMode && competitors.length > 1 && alivePlayers.length <= 1;

    const sorted = [...competitors].sort((a, b) => b.score - a.score);
    const maxSuddenDeathRound = room.state.config.roundLimit + 2;
    const duelTied =
      (room.state.config.mode === 'duel' || room.state.config.mode === 'quick_duel') &&
      limitReached &&
      room.state.round < maxSuddenDeathRound &&
      sorted.length >= 2 &&
      sorted[0].score === sorted[1].score;

    if (duelTied) {
      this.pushSystemChat(room, 'Empate no Duelo! Ronda extra de desempate.');
      room.state.phase = 'round_results';
    } else if (limitReached || eliminationEnded) {
      room.state.phase = 'match_over';
      if (room.state.config.mode === 'knockout' && alivePlayers.length === 1) {
        room.state.winnerIds = [alivePlayers[0].id];
      } else if (room.state.config.mode === 'team') {
        const teamGold = competitors.filter((p) => (p.team || 'gold') === 'gold');
        const teamPurple = competitors.filter((p) => p.team === 'purple');
        const scoreGold = teamGold.reduce((acc, p) => acc + p.score, 0);
        const scorePurple = teamPurple.reduce((acc, p) => acc + p.score, 0);
        if (scoreGold > scorePurple && teamGold.length > 0) {
          room.state.winnerIds = teamGold.map((p) => p.id);
        } else if (scorePurple > scoreGold && teamPurple.length > 0) {
          room.state.winnerIds = teamPurple.map((p) => p.id);
        } else {
          room.state.winnerIds = competitors.map((p) => p.id);
        }
      } else {
        const tieRes = resolveCompetitiveTiebreaker(competitors, room.state.roundHistory);
        room.state.winnerIds = tieRes.winnerIds;
        if (tieRes.tieBrokenByMetric && tieRes.ordered[0]) {
          this.pushSystemChat(
            room,
            `Desempate técnico aplicado: ${tieRes.ordered[0].playerName} venceu por respostas únicas/válidas (${tieRes.ordered[0].uniqueWords} únicas).`,
          );
        }
      }
      room.state.mvp = computeMatchMvp(room.state.players, room.state.roundHistory);
      const avgSubmitMs = new Map<string, number>();
      for (const [pid, list] of room.allSubmitTimes.entries()) {
        if (list.length > 0) {
          avgSubmitMs.set(pid, Math.round(list.reduce((a, b) => a + b, 0) / list.length));
        }
      }
      room.state.awards = computeMatchAwards(room.state.players, room.state.roundHistory, avgSubmitMs);
      this.recordAuthoritativeCompletedMatch(room);
    } else {
      room.state.phase = 'round_results';
    }

    room.lastActivityAt = Date.now();
    this.broadcastRoom(room);
  }

  private resetRoomToLobby(room: InternalRoom): void {
    this.clearTimers(room);
    room.state.phase = 'lobby';
    room.state.matchId = undefined;
    room.state.round = 0;
    room.state.currentLetter = '';
    room.state.roundStartedAt = null;
    room.state.roundEndsAt = null;
    room.state.reviewEndsAt = null;
    room.state.currentReviewEntries = [];
    room.state.roundHistory = [];
    room.state.winnerIds = [];
    room.state.mvp = null;
    room.state.awards = null;
    room.state.rematchVotes = [];
    room.usedLetters = [];
    room.submissions.clear();
    room.submissionTimes.clear();
    room.allSubmitTimes.clear();
    room.overrides.clear();
    room.rematchVotes.clear();
    for (const p of room.state.players) {
      p.score = 0;
      p.streakCount = 0;
      p.lives = p.isSpectator ? 0 : this.getInitialLives(room.state.config.mode);
      p.isEliminated = Boolean(p.isSpectator);
      p.hasSubmitted = false;
      p.answeredCount = 0;
      p.submittedAt = undefined;
      p.isReady = p.isHost || Boolean(p.isSpectator);
    }
    this.broadcastRoom(room);
  }

  private handleRematch(socket: Socket): { started: boolean; votes: number; matchNumber?: number } {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player || player.isSpectator) {
      throw new Error('Apenas jogadores activos podem pedir revanche.');
    }
    if (room.state.phase !== 'match_over' && room.state.phase !== 'round_results') {
      throw new Error('A revanche só está disponível após concluir a partida.');
    }

    if (!player.isHost) {
      if (!room.rematchVotes.has(player.id)) {
        room.rematchVotes.add(player.id);
        room.state.rematchVotes = Array.from(room.rematchVotes);
        this.pushSystemChat(room, `${player.name} pediu revanche imediata!`);
        this.broadcastRoom(room);
      }
      return { started: false, votes: room.rematchVotes.size };
    }

    const activeConnected = room.state.players.filter((p) => p.isConnected && !p.isSpectator).length;
    if (
      (room.state.config.mode === 'duel' || room.state.config.mode === 'quick_duel') &&
      activeConnected < 2
    ) {
      throw new Error('O Modo Duelo precisa de 2 jogadores na sala.');
    }

    this.clearTimers(room);
    room.state.matchNumber = (room.state.matchNumber || 1) + 1;
    room.state.matchId = `mp_${room.state.code}_${crypto.randomUUID()}`;
    room.state.round = 0;
    room.usedLetters = [];
    room.submissions.clear();
    room.submissionTimes.clear();
    room.allSubmitTimes.clear();
    room.overrides.clear();
    room.rematchVotes.clear();
    room.state.rematchVotes = [];
    room.state.roundHistory = [];
    room.state.winnerIds = [];
    room.state.mvp = null;
    room.state.awards = null;
    for (const p of room.state.players) {
      p.score = 0;
      p.streakCount = 0;
      p.lives = p.isSpectator ? 0 : this.getInitialLives(room.state.config.mode);
      p.isEliminated = Boolean(p.isSpectator);
      p.hasSubmitted = false;
      p.answeredCount = 0;
      p.submittedAt = undefined;
      p.isReady = true;
    }
    this.pushSystemChat(room, `Revanche #${room.state.matchNumber} iniciada por ${player.name}!`);
    this.startNextRound(room);
    return { started: true, votes: 0, matchNumber: room.state.matchNumber };
  }

  private handleMusicSyncState(
    socket: Socket,
    payload: Record<string, unknown> | undefined,
  ): RoomMusicSyncState | null {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player?.isHost) {
      throw new Error('Apenas o anfitrião pode sincronizar o estado da música.');
    }
    if (room.state.config.visibility !== 'private' || !room.state.config.allowRoomMusicSync) {
      throw new Error('A sincronização de música requer sala privada autorizada nas regras.');
    }

    const now = Date.now();
    const recent = (this.socketMusicTimestamps.get(socket.id) || []).filter((t) => now - t < 10_000);
    if (recent.length >= 12) {
      throw new Error('Demasiadas actualizações de estado musical. Aguarda um instante.');
    }
    recent.push(now);
    this.socketMusicTimestamps.set(socket.id, recent);

    if (!payload || typeof payload !== 'object' || payload.clear === true || payload.authorized === false) {
      room.state.musicSync = null;
      this.broadcastRoom(room);
      return null;
    }

    // Strict privacy invariant: reject any payload attempting to carry audio bytes or data URIs
    const forbiddenKeys = ['blob', 'buffer', 'audio', 'data', 'dataUrl', 'bytes', 'file', 'chunk', 'base64'];
    for (const key of Object.keys(payload)) {
      if (forbiddenKeys.includes(key)) {
        throw new Error('Apenas metadados de estado musical são permitidos; ficheiros de áudio são bloqueados.');
      }
      if (typeof payload[key] === 'string' && String(payload[key]).length > 160) {
        throw new Error('Campo de estado musical excede o limite permitido.');
      }
    }
    const rawTitle = String(payload.trackTitle || '').trim();
    if (/^data:/i.test(rawTitle)) {
      throw new Error('Conteúdo de áudio embutido não é permitido.');
    }
    const trackTitle = sanitizeText(rawTitle, 80);
    if (!trackTitle) {
      room.state.musicSync = null;
      this.broadcastRoom(room);
      return null;
    }

    const duration = Math.max(0, Math.min(36000, Number(payload.duration) || 0));
    const currentTime = Math.max(0, Math.min(duration || 36000, Number(payload.currentTime) || 0));
    const sync: RoomMusicSyncState = {
      authorized: true,
      hostPlayerId: player.id,
      hostName: player.name,
      trackTitle,
      playing: Boolean(payload.playing),
      currentTime: Math.round(currentTime * 10) / 10,
      duration: Math.round(duration * 10) / 10,
      updatedAt: now,
    };
    room.state.musicSync = sync;
    room.lastActivityAt = now;
    this.broadcastRoom(room);
    return sync;
  }

  private handleChat(socket: Socket, payload: { text?: string; emoji?: string }): void {
    const ref = this.socketToRoom.get(socket.id);
    if (!ref) throw new Error('Sala não encontrada.');
    const room = this.rooms.get(ref.code);
    if (!room) throw new Error('Sala não encontrada.');
    const player = room.state.players.find((p) => p.id === ref.playerId);
    if (!player) throw new Error('Jogador não encontrado.');

    const now = Date.now();
    const history = (this.socketChatTimestamps.get(socket.id) || []).filter((t) => now - t < 5000);
    if (history.length >= 5) {
      throw new Error('Estás a enviar mensagens depressa demais. Aguarda um momento.');
    }
    history.push(now);
    this.socketChatTimestamps.set(socket.id, history);

    const text = sanitizeText(String(payload?.text || ''), 200);
    const emoji = sanitizeText(String(payload?.emoji || ''), 8);
    if (!text && !emoji) return;

    if (text && !isChatSafe(text)) {
      throw new Error('Mensagem bloqueada pelo filtro de segurança do chat.');
    }

    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      senderId: player.id,
      senderName: player.isSpectator ? `${player.name} (Espectador)` : player.name,
      text,
      emoji: emoji || undefined,
      timestamp: now,
    };

    room.state.chat.push(msg);
    if (room.state.chat.length > 60) {
      room.state.chat = room.state.chat.slice(-60);
    }
    room.lastActivityAt = now;
    this.persistRoom(room);
    this.io.to(room.state.code).emit('chat:message', msg);
  }

  private pushSystemChat(room: InternalRoom, text: string): void {
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      senderId: 'system',
      senderName: 'ULEVO STOP',
      text,
      isSystem: true,
      timestamp: Date.now(),
    };
    room.state.chat.push(msg);
    if (room.state.chat.length > 60) {
      room.state.chat = room.state.chat.slice(-60);
    }
  }

  private broadcastRoom(room: InternalRoom): void {
    this.persistRoom(room);
    this.io.to(room.state.code).emit('room:state', room.state);
  }

  private clearTimers(room: InternalRoom): void {
    if (room.phaseTimeout) {
      clearTimeout(room.phaseTimeout);
      room.phaseTimeout = null;
    }
    if (room.graceTimeout) {
      clearTimeout(room.graceTimeout);
      room.graceTimeout = null;
    }
  }

  private destroyRoom(code: string): void {
    const room = this.rooms.get(code);
    if (!room) return;
    this.clearTimers(room);
    this.rooms.delete(code);
    this.roomMediaStates.delete(code);
    this.roomMediaPolicies.delete(code);
    const prefix = `${code}:`;
    for (const key of Array.from(this.playerToSocket.keys())) {
      if (key.startsWith(prefix)) {
        this.playerToSocket.delete(key);
      }
    }
    this.stateStore.deleteRoomSnapshot(code);
  }

  private cleanupStaleRooms(): void {
    const now = Date.now();
    for (const [code, room] of this.rooms.entries()) {
      const anyConnected = room.state.players.some((p) => p.isConnected);
      const staleMs = anyConnected ? 45 * 60_000 : 10 * 60_000;
      if (now - room.lastActivityAt > staleMs) {
        this.destroyRoom(code);
      }
    }
  }
}
