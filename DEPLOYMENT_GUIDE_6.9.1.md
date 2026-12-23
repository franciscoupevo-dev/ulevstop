# DEPLOYMENT GUIDE — ULEVO STOP 6.9.1

**Super Admin oficial:** `franciscoupevo@gmail.com`  
**Runtime:** Node.js `>=22.0.0` (testado em `v22.24.0`), Express 4 + Socket.IO 4 + Vite SPA (`dist/`).

## 1. Secrets Obrigatórios (Configurar no Painel do Host)
- `SESSION_SECRET`: mínimo 32 bytes aleatórios (`openssl rand -hex 32`).
- `UPSTASH_REDIS_URL`: `rediss://default:<NOVA_PASSWORD>@witty-buzzard-161023.upstash.io:6379` (TCP TLS, nunca `https://`).
- `GEMINI_API_KEY`: chave Gemini API (opcional — sem chave o jogo usa fallbacks offline).
- `ADMIN_EMAIL`: `franciscoupevo@gmail.com`.
- `APP_URL`: URL HTTPS público real do serviço.

## 2. Variáveis Recomendadas
- `NODE_ENV=production`
- `NODE_VERSION=22.24.0`
- `ALLOW_PUBLIC_PROJECT_ZIP=false`
- `AI_MAX_CALLS_PER_MINUTE=90`
- `AI_MAX_CALLS_PER_DAY=2500`
- `REDIS_PROVIDER=upstash`
- `MULTI_INSTANCE=false` (ativar `true` apenas após `/api/health/redis` devolver `200` + `upstash_remote`)

## 3. Deploy no Render (`render.yaml`)
- **Plano:** o plano **Free** suspende por inatividade e não garante disponibilidade contínua nem multiplayer estável. Utilize **Starter** ou superior em produção.
- Build Command: `npm ci --legacy-peer-deps && npm run build`
- Start Command: `npm start`
- Health Check Path: `/api/health` (ou `/api/health/ready` para draining automático)
- Liveness Probe: `/api/health/live`

## 4. Smoke Tests Pós-Deploy
1. `GET https://<URL>/api/health` → `200`, `version: "6.9.1"`, CSP presente.
2. `GET https://<URL>/api/health/live` → `200`, `status: "alive"`.
3. `GET https://<URL>/api/health/ready` → `200`, `status: "ready"`.
4. `GET https://<URL>/api/health/redis` → `200`, `syncMode: "upstash_remote"`.
5. `GET https://<URL>/api/project-zip` (sem auth) → `403`.
6. Publicar índices (quando autorizado): `firebase deploy --only firestore:indexes`.
