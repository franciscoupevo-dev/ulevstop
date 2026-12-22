# ULEVO STOP 2.0 — Security Specification & Invariants

## Data, Anti-Cheat & RBAC Invariants
1. **PII Isolation**: User email, privacy toggles, blocked UIDs, favorite rooms, and session tokens in `/users/{userId}` and AI learning logs in `/learning_logs/{userId}` are restricted to the owning user (`request.auth.uid == userId`) or `isFullAdmin()`.
2. **Server-Authoritative Progression & Anti-Tamper XP**:
   - Multiplayer match outcomes (`mp_{code}_{uuid}`) and authenticated solo/training outcomes (`solo_{uuid}` via `/api/solo/start`, `/api/solo/turn`, `/api/solo/finish`) are scored exclusively on the server and persisted in `ServerStateStore`.
   - `POST /api/matches/attest` ignores client-supplied `rawScore`, `didWin`, `roundCount`, and `isOnlineMultiplayer`, verifies real non-spectator participation (`403` otherwise, `404` if unfinished), rejects replays (`409`), logs `CLIENT_SCORE_SPOOF_IGNORED` on tamper attempts, and signs an HMAC-SHA256 claim (`SESSION_SECRET` required in production >= 32 chars).
   - `firestore.rules` enforces atomic `writeBatch` binding (`existsAfter` + `getAfter`) between `/match_claims/{matchId}_{uid}` and `/public_profiles/{uid}` progression fields (`xp`, `wins`, `gamesPlayed`, `bestScore`, `weeklyScore`, `monthlyScore`), rejecting direct client XP inflation.
3. **Non-Circular Tiered Admin RBAC**:
   - Tiers: `super_admin` (`ADMIN_EMAIL`), `admin`, and `moderator`.
   - Backend checks `/api/admin/me`, `/api/admin/metrics`, `/api/admin/roles`, `/api/admin/rooms/:code/close`, and `/api/admin/audit` verify Firebase ID tokens cryptographically and enforce per-action permissions.
   - Secondary role delegation/revocation on both backend (`/api/admin/roles`) and Firestore (`/admins/{userId}`) is restricted solely to `isSuperAdmin()` (`request.auth.token.email == 'fc1613246@gmail.com'`). Self-elevation and principal-account modification are blocked.
4. **Strict CORS & Socket.IO Handshake Control**:
   - Express `/api/*` and Socket.IO `allowRequest`/`cors.origin` reject unauthorized `Origin` headers with `403` / handshake denial and log `CORS_BLOCKED` / `WS_CORS_BLOCKED`.
5. **Durable Multiplayer & Multi-Instance Guard**:
   - Rooms, round timers, drafts, and completed matches survive restarts via atomic disk snapshot persistence (`.runtime-state/server-state.json`) or `REDIS_URL` (`@socket.io/redis-adapter`).
   - Startup fails loudly when `MULTI_INSTANCE=true` or `WEB_CONCURRENCY > 1` without `REDIS_URL`.

## Dirty Dozen Adversarial Payloads
1. **Direct Firestore XP Inflation**: Updating `/public_profiles/{uid}` with `xp: existing.xp + 500` without an atomic `/match_claims/{matchId}_{uid}` document -> Rejected (`hasValidAttestedMatchProgression`).
2. **Client Score / Win Spoofing on Attest**: Sending `rawScore: 99999, didWin: true` to `POST /api/matches/attest` -> Ignored (`CLIENT_SCORE_SPOOF_IGNORED`); server returns authoritative score/win.
3. **Replay Attack on Match Claim**: Calling `POST /api/matches/attest` twice for `(matchId, uid)` -> HTTP `409 Conflict`; reusing `lastAttestedMatchId` in Firestore -> Rejected (`!exists(/match_claims/...)`).
4. **Foreign / Spectator Match Attestation**: Requesting attestation for a match the caller did not play (or joined as spectator) -> HTTP `403 Forbidden`.
5. **Missing Production `SESSION_SECRET`**: Booting server with `NODE_ENV=production` and empty/weak `SESSION_SECRET` -> Throws fatal configuration error.
6. **Unauthorized / Secondary Admin Role Escalation**: Moderator or standard admin calling `POST /api/admin/roles` or writing `/admins/{uid}` -> HTTP `403` / Firestore denied.
7. **Unauthorized Origin CORS Attack**: Calling `/api/*` or Socket.IO handshake with `Origin: https://evil.example` -> HTTP `403` / WebSocket refused.
8. **Duplicate STOP / Post-Submit Draft Tampering**: Calling `game:stop` twice or `game:syncDraft` after submission -> Rejected on `RoomManager`.
9. **Private DM Snooping**: Listing `/private_chats` as non-participant -> Rejected.
10. **Notification Spoofing**: Creating notification with `fromUid != request.auth.uid` or `read == true` -> Rejected.
11. **Immutable Audit Log Tampering**: Updating or deleting `/admin_logs/{id}` -> Rejected (`if false`).
12. **Unsafe Multi-Instance Boot**: Starting with `MULTI_INSTANCE=true` and no `REDIS_URL` -> Aborts startup with explicit configuration error.
