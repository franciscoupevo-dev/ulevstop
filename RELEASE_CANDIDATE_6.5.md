# ULEVO STOP 6.5 — Release Candidate & Deployment Readiness

## 1. Activação do Upstash Redis Remoto (Obrigatório apenas para Multi-Instância)

Estado actual no ambiente de desenvolvimento: **PENDENTE DE CONFIGURAÇÃO** (`single_instance_fallback`, HTTP `503` em `/api/health/redis`).

- A variável `REDIS_URL` existente aponta para o servidor legado da Aiven e é **ignorada automaticamente** por política de isolamento.
- Nenhuma credencial Upstash foi inventada ou simulada.

### Passos exactos para activar externamente

1. No painel **Upstash Console** da base de dados `witty-buzzard-161023.upstash.io`, copia o **endpoint TCP TLS (`rediss://`)** — **não** copies o URL HTTP REST (`https://...`) nem o token `READONLY`.
2. Nas **Secrets / Variáveis de Ambiente** da plataforma, configura:
   - `UPSTASH_REDIS_URL` = `rediss://default:<PASSWORD_REAL>@witty-buzzard-161023.upstash.io:6379`
     - *Alternativa:* define apenas `UPSTASH_REDIS_PASSWORD` = `<PASSWORD_REAL>` (o host/porta `witty-buzzard-161023.upstash.io:6379` e TLS `rediss://` são montados automaticamente).
   - `REDIS_PROVIDER` = `upstash`
   - `SESSION_SECRET` = segredo aleatório persistente com **>= 32 caracteres** (`openssl rand -hex 32`), obrigatório para consistência HMAC entre reinícios e réplicas.
3. Reinicia o servidor e valida:
   - `GET /api/health/redis` → deve devolver **HTTP `200`**, `ok: true`, `syncMode: "upstash_remote"`, `redis.tls: true`, `redis.protocol: "rediss:"` e `redis.redactedUrl` sem password.
   - No Painel Admin → **Diagnóstico Redis & Multi-Instância** → clicar em verificar ligação (`POST /api/admin/redis/verify`) para confirmar `pingOk: true`, `setGetDelOk: true`, `pubSubOk: true` e `adapterAttached: true`.
4. **Apenas depois** da validação acima com HTTP `200`, define `MULTI_INSTANCE=true` e escala para 2+ réplicas. Confirma em `/api/health` que `activeInstances >= 2` e que uma sala criada na réplica A aparece imediatamente na réplica B.

---

## 2. Variáveis de Ambiente

| Variável | Tipo | Estado / Origem | Descrição |
| --- | --- | --- | --- |
| `UPSTASH_REDIS_URL` | Secret | Manual (pendente) | URI TCP TLS (`rediss://`) principal do Upstash |
| `UPSTASH_REDIS_PASSWORD` | Secret | Alternativa manual | Password do Upstash (monta URI automaticamente) |
| `SESSION_SECRET` | Secret | Auto-gerada em instância única; **obrigatória >= 32 chars** em produção/multi-instância | Assinaturas HMAC de partidas, missões, loja e delegações admin |
| `GEMINI_API_KEY` | Secret | Configurada | Coach IA, Assistente IA e Kamba Bot IA |
| `APP_URL` | Config | Configurada | Domínio público HTTPS da aplicação |
| `ALLOWED_ORIGIN` / `ALLOWED_ORIGINS` | Config | Auto-derivada de `APP_URL` | Allowlist CORS para HTTP `/api/*` e Socket.IO |
| `REDIS_PROVIDER` | Config | Padrão `upstash` | Bloqueia mistura com Aiven legada |
| `REDIS_TLS_REJECT_UNAUTHORIZED` | Config | Forçado `true` para cloud | Verificação estrita de certificados TLS |
| `REDIS_CONNECT_TIMEOUT_MS` | Config | Padrão `10000` | Timeout de ligação TCP TLS |
| `REDIS_COMMAND_TIMEOUT_MS` | Config | Padrão `5000` | Timeout por comando Redis |
| `REDIS_HEALTH_CHECK_INTERVAL_MS` | Config | Padrão `60000` | Intervalo de verificação de saúde e heartbeat |
| `REDIS_KEEPALIVE_MS` | Config | Padrão `15000` | Keep-alive TCP |
| `REDIS_MAX_RECONNECT_DELAY_MS` | Config | Padrão `5000` | Backoff máximo de reconexão |
| `MULTI_INSTANCE` | Config | Padrão `false` | Fail-closed: exige Redis + `SESSION_SECRET` quando `true` |
| `ADMIN_EMAIL` / `SECONDARY_ADMIN_EMAILS` | Config | Configuradas | Nota: `ADMIN_EMAIL` actual no runtime é `ulevoseg@gmail.com`; nas regras do Firestore (`firestore.rules`), `isSuperAdmin()` verifica `fc1613246@gmail.com`. Confirmar alinhamento desejado antes do lançamento público. |

---

## 3. Healthchecks & Logs Seguros

- **`GET /api/health`** → HTTP `200`, devolve `version: "6.5.0"`, `socketIoStatus`, `activeInstances`, `syncMode`, métricas HTTP, memória RSS e telemetria WebSocket.
- **`GET /api/health/redis`** → HTTP `200` apenas com Redis remoto saudável (`syncMode: "upstash_remote"`); HTTP `503` em `single_instance_fallback`.
- **Segurança de logs:** `sanitizeServerErrorMessage`, `redactRedisUrl` e `scrubKnownSecrets` removem passwords, tokens `Bearer`, `SESSION_SECRET`, `GEMINI_API_KEY` e credenciais `rediss://` antes de gravar ou devolver qualquer resposta. `.runtime-state/config-report.json` é escrito com permissão `0o600`.

---

## 4. Domínio, HTTPS & Cabeçalhos

- Em produção, usar sempre **HTTPS** com terminação TLS válida e `APP_URL` igual ao domínio final.
- Atualizar `ALLOWED_ORIGINS` (se houver domínio personalizado adicional além de `ais-dev-*` / `ais-pre-*`) e adicionar o domínio aos **Authorized Domains** do Firebase Authentication.
- Cabeçalhos activos no servidor (`server.ts`):
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`
  - `Cross-Origin-Opener-Policy: same-origin-allow-popups`
- CORS permite e expõe `X-Request-Id`.

---

## 5. Instruções de Deployment (Sem Execução Externa Automática)

Nenhum deployment externo foi executado sem autorização explícita.

### Modo Instância Única (Pronto agora)
1. Confirmar `MULTI_INSTANCE=false` e definir `SESSION_SECRET` persistente (>= 32 caracteres).
2. Executar `npm run build`.
3. Iniciar com `NODE_ENV=production npm start` (`tsx server.ts`) na porta `3000` (ou `PORT` da plataforma).
4. Confirmar `GET /api/health` → HTTP `200` e `version: "6.5.0"`.

### Modo Multi-Instância (Após activar Upstash)
1. Concluir a secção 1 (`UPSTASH_REDIS_URL` + `SESSION_SECRET`).
2. Confirmar `GET /api/health/redis` → HTTP `200` e `syncMode: "upstash_remote"`.
3. Activar `MULTI_INSTANCE=true`, lançar 2+ réplicas e validar `activeInstances >= 2`.
4. Confirmar que **todas** as réplicas partilham a mesma `SESSION_SECRET` e a mesma base Firestore (`ai-studio-2806d6dd-b9b8-4158-81b5-50a9b33dd8a5`).

---

## 6. Plano de Rollback

1. **Rollback rápido de multi-instância:** definir `MULTI_INSTANCE=false` e reduzir para 1 réplica (o servidor volta a `single_instance_fallback` sem perder dados no Firestore).
2. **Rollback de credencial Redis:** remover `UPSTASH_REDIS_URL` / `UPSTASH_REDIS_PASSWORD` e reiniciar o servidor (não reactivar Aiven legada).
3. **Rollback de código:** restaurar o backup verificável `.runtime-state/backup-ulevo-6.5-pre-rc.tar.gz`, correr `npm run build` e reiniciar.
4. **Rollback de regras Firestore:** manter versão anterior de `firestore.rules` controlada em Git antes de qualquer publicação de regras.

---

## 7. Checklist Android / PWA

- [x] `manifest.webmanifest` gerado pelo `vite-plugin-pwa` (`standalone`, `portrait`, `pt-AO`, `theme_color: #09090F`, shortcuts `Coach IA` e `Local`).
- [x] Ícones presentes em `/public`: `icon.svg`, `apple-touch-icon.png`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`.
- [x] Workbox com `navigateFallbackDenylist` e `NetworkOnly` para `/api/*` e `/socket.io/*` (nunca cacheia partidas ao vivo ou APIs).
- [x] `Permissions-Policy` habilita `camera=(self)` e `microphone=(self)` para comunicação multiplayer/espectador.
- [x] Zero overflow horizontal validado em Playwright nos ecrãs `360×800`, `390×844` e `430×932`.
- [x] Botão `STOP` sem jitter de `transform: scale` durante pulso de estado pronto.
- [ ] **Verificação manual recomendada em dispositivo físico Android:** testar instalação PWA ("Adicionar ao ecrã inicial"), permissão de microfone/câmara e reprodução de áudio local no **ULEVO Music Arena** em Chrome Android.
