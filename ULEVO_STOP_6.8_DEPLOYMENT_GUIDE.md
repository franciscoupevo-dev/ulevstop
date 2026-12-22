# ULEVO_STOP_6.8_DEPLOYMENT_GUIDE

## Plataforma Suportada
A arquitectura real do **ULEVO STOP** é **full-stack Node.js** (`Express 4` + `Socket.IO 4` + `Vite SPA` compilada em `dist/`).
- **Plataforma recomendada (suportada directamente):** **AI Studio Publish** (HTTPS gerido, Cloud Run com WebSockets e variável `APP_URL`).
- **Manifestos incluídos para hosting externo (prontos a usar):**
  - `render.yaml` — Blueprint para **Render** (Web Service Node.js, health check `/api/health`).
  - `railway.json` — Configuração para **Railway** (Nixpacks, health check `/api/health`, restart automático).
  - `Dockerfile` + `.dockerignore` — Container **Node 22 Alpine** (utilizador não-root `node`, `HEALTHCHECK` integrado, sem segredos na imagem).
- **Compatibilidade de encerramento:** `server.ts` trata `SIGTERM` e `SIGINT` com shutdown gracioso (fecha Socket.IO, servidor HTTP e `stateStore` com failsafe de `10s`).
- **Incompatível sem reestruturação:** Hosting puramente estático (ex.: Firebase Hosting sozinho sem backend Express/Socket.IO).

## Passo a Passo — Pré-Requisitos (Secrets Externos)
1. **Gerar `SESSION_SECRET` persistente (nunca reutilizar segredos de dev):**
   ```bash
   openssl rand -hex 32
   ```
   Guardar o valor nos Secrets do ambiente de produção (mínimo 32 caracteres aleatórios, sem placeholders).
2. **Confirmar `GEMINI_API_KEY`** nos Secrets (para rotas `/api/ai/*`; sem a chave, o Kamba Bot usa fallbacks determinísticos offline).
3. **Super Admin oficial confirmado:** `franciscoupevo@gmail.com`
   - `src/server/appConfig.ts` (`DEFAULT_ADMIN_EMAIL`) e `firestore.rules` (`isSuperAdmin()`) estão alinhados para `franciscoupevo@gmail.com`.
   - Confirmar que a variável de ambiente `ADMIN_EMAIL` nos Secrets externos também aponta para `franciscoupevo@gmail.com` (caso ainda esteja com `ulevoseg@gmail.com`, o painel administrativo alerta automaticamente).
4. **Activar Upstash Redis (obrigatório para multi-instância):**
   - Rodar a password na consola Upstash (nunca reutilizar credenciais antigas expostas).
   - Obter URI **TCP TLS** (`rediss://default:<NOVA_PASSWORD>@witty-buzzard-161023.upstash.io:6379`) — **não** usar `https://` nem o comando `redis-cli --tls -u`.
   - Definir `UPSTASH_REDIS_URL` nos Secrets (`REDIS_PROVIDER=upstash`, timeouts `10000` / `5000` / `60000`).
   - A `REDIS_URL` legada da Aiven é ignorada automaticamente e pode ser removida após confirmação real.
   - Só definir `MULTI_INSTANCE="true"` depois de `/api/health/redis` devolver `HTTP 200` e `syncMode: "upstash_remote"`.

## Build & Arranque (Produção)
```bash
npm ci --legacy-peer-deps
npm run lint
npm run build
NODE_ENV=production MULTI_INSTANCE=false SESSION_SECRET="<SEGREDO_REAL_>=32>" npm start
```
- O servidor escuta em `0.0.0.0:${PORT:-3000}`.
- Se `NODE_ENV=production` e `SESSION_SECRET` faltar, for curta, placeholder ou de baixa entropia, o arranque **falha fechado** (bloqueado intencionalmente).

## Opções de Publicação
### A. AI Studio Publish
1. Confirmar `SESSION_SECRET` e (opcional) `UPSTASH_REDIS_URL` em **Settings → Secrets**.
2. Clicar em **Publish** no painel do AI Studio.

### B. Render (`render.yaml`)
1. Ligar o repositório no painel Render e importar o Blueprint `render.yaml`.
2. Preencher as variáveis marcadas `sync: false` (`SESSION_SECRET`, `UPSTASH_REDIS_URL`, `GEMINI_API_KEY`, `ADMIN_EMAIL`, `APP_URL`).

### C. Railway (`railway.json`)
1. Criar projecto a partir do repositório (o `railway.json` aplica build/start/health check automaticamente).
2. Definir as mesmas variáveis de ambiente seguras no painel Railway.

### D. Docker / Cloud Run / VPS
```bash
docker build -t ulevo-stop:6.8.0 .
docker run -p 3000:3000 --env-file .env.production ulevo-stop:6.8.0
```

## Verificação Pós-Deploy
- `GET https://<URL_PUBLICO>/api/health` → `HTTP 200`, `version: "6.8.0"`, `ok: true`.
- `GET https://<URL_PUBLICO>/api/health/redis` → `HTTP 200` (`upstash_remote`) se Upstash estiver activo, ou `HTTP 503` (`single_instance_fallback`) se em instância única.
- `GET https://<URL_PUBLICO>/sw.js` e `/manifest.webmanifest` → `Cache-Control: no-cache, no-store, must-revalidate`.
- Cabeçalhos de segurança: `Strict-Transport-Security` (HTTPS), `X-Content-Type-Options: nosniff`, `X-DNS-Prefetch-Control: off`, `X-Download-Options: noopen`, `X-Permitted-Cross-Domain-Policies: none`, `Origin-Agent-Cluster: ?1`, `Cross-Origin-Resource-Policy: same-origin` (API), `Cross-Origin-Opener-Policy: same-origin-allow-popups`.
- Seguir `ULEVO_STOP_6.8_ANDROID_CHECKLIST.md` num telemóvel Android físico antes do anúncio público.

## Procedimento de Backup & Recuperação
Os backups completos (sem `node_modules`, `.env*`, `.runtime-state`, `dist`, `dev-dist` nem `.git`) ficam em `.runtime-state/*.tar.gz` acompanhados de checksum SHA-256.
1. **Validar integridade antes de restaurar:**
   ```bash
   sha256sum .runtime-state/backup-ulevo-<NOME>.tar.gz
   tar -tzf .runtime-state/backup-ulevo-<NOME>.tar.gz > /dev/null
   ```
2. **Restaurar para um diretório seguro (sem sobrescrever dados de utilizadores/Firestore):**
   ```bash
   mkdir -p /tmp/ulevo-restore && tar -xzf .runtime-state/backup-ulevo-<NOME>.tar.gz -C /tmp/ulevo-restore
   ```
3. **Reinstalar e validar antes de subir:** `npm ci --legacy-peer-deps && npm run lint && npm run build && npm test`.
4. **Secrets e dados reais:** os Secrets vivem fora dos backups (configurar no painel do host); os dados dos jogadores vivem no Cloud Firestore (`ai-studio-2806d6dd-b9b8-4158-81b5-50a9b33dd8a5`).

## Estado Actual do Deploy
- **Deploy externo:** Não executado automaticamente neste ambiente (requer Secrets de produção reais e acção manual no painel Publish / Render / Railway / Cloud Run).
- **URL público final:** Apenas preencher após publicação real verificada.
