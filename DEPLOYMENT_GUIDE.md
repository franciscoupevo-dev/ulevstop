# DEPLOYMENT GUIDE — ULEVO STOP 6.9 PRIME MASTER

**Super Admin oficial:** `franciscoupevo@gmail.com`  
**Runtime:** Node.js `>=22.0.0` (testado em `v22.24.0`), Express 4 + Socket.IO 4 + Vite SPA (`dist/`).

## 1. Secrets Obrigatórios (Nunca colocar no código ou Git)
- `SESSION_SECRET`: string aleatória persistente com pelo menos 32 bytes (ex.: `openssl rand -hex 32`).
- `UPSTASH_REDIS_URL`: URI **TCP TLS** (`rediss://default:<NOVA_PASSWORD>@witty-buzzard-161023.upstash.io:6379`). Não usar `https://` nem reutilizar a password antiga exposta.
- `GEMINI_API_KEY`: chave Gemini API para Coach/Kamba Bot (opcional — sem chave usa fallback offline).
- `ADMIN_EMAIL`: `franciscoupevo@gmail.com`.
- `APP_URL`: URL HTTPS público real da aplicação.

## 2. Variáveis Opcionais Recomendadas
- `NODE_VERSION=22.24.0`
- `ALLOW_PUBLIC_PROJECT_ZIP=false` (mantém `/api/project-zip` restrito ao Super Admin em produção)
- `AI_MAX_CALLS_PER_MINUTE=90`
- `AI_MAX_CALLS_PER_DAY=2500`
- `REDIS_PROVIDER=upstash`
- `REDIS_CONNECT_TIMEOUT_MS=10000`
- `REDIS_COMMAND_TIMEOUT_MS=5000`
- `REDIS_HEALTH_CHECK_INTERVAL_MS=60000`
- `MULTI_INSTANCE=false` (alterar para `true` apenas após `/api/health/redis` devolver `200` + `upstash_remote`)

## 3. Deploy no Render (`render.yaml`)
1. Enviar o repositório limpo para o GitHub (sem `.env`, `.runtime-state/`, `node_modules/` ou `dist/`).
2. No Render, criar **Web Service** via Blueprint (`render.yaml`).
3. **Plano:** o plano **Free** suspende por inatividade (cold start) e não é indicado para produção contínua nem multiplayer estável. Recomenda-se **Starter** ou superior.
4. Build Command: `npm ci --legacy-peer-deps && npm run build`
5. Start Command: `npm start`
6. Health Check Path: `/api/health`
7. Preencher as variáveis marcadas `sync: false` no painel do Render.
8. Opcional: publicar também os novos índices compostos em `firestore.indexes.json` via Firebase CLI (`firebase deploy --only firestore:indexes`).

## 4. Alternativas Incluídas
- **AI Studio Publish:** suportado nativamente com HTTPS e WebSockets.
- **Railway:** manifesto `railway.json` pronto.
- **Docker / Cloud Run:** `Dockerfile` e `.dockerignore` prontos (`node:22-alpine`, utilizador não-root `node`).

## 5. Verificação Pós-Deploy
- `GET https://<URL>/api/health` → HTTP `200`, `version: "6.9.0"`, cabeçalho `Content-Security-Policy`.
- `GET https://<URL>/api/health/redis` → HTTP `200` (`syncMode: "upstash_remote"`).
- `GET https://<URL>/api/project-zip` (sem auth) → HTTP `403`.
- Testar PWA e multiplayer num dispositivo Android físico conforme `ULEVO_STOP_6.8_ANDROID_CHECKLIST.md`.
