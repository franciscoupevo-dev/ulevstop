# TEST REPORT — ULEVO STOP 6.9 PRIME MASTER

**Data:** 2026-12-22  
**Ambiente:** Linux, Node.js `v22.24.0`, Chromium headless (`/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell`)

| Suite / Comando | Resultado Real | Total / Passou / Falhou | Notas |
|---|---|---|---|
| `compile_applet` (`vite build`) | APROVADO | Build limpo | Sem erros |
| `lint_applet` (`tsc --noEmit`) | APROVADO | `0` erros | Tipagem estrita OK |
| `npx eslint . --max-warnings=0 && npx eslint firestore.rules` | APROVADO | `0` erros, `0` avisos | Inclui lint de regras Firestore |
| `npm test` (`tsx --test tests/*.test.ts`) | APROVADO | **61 / 61 / 0** | `64.4s`; inclui 17 modos, RBAC, anti-cheat, Loja Prime, Redis TLS local, 21 índices Firestore, proteção 6.9 `/api/project-zip`, CSP e orçamento IA |
| `npx playwright test --reporter=line` | APROVADO | **9 / 9 / 0** | `59.8s` contra servidor real em `NODE_ENV=production`; confirma `403` em `/api/project-zip`, Loja Prime 6.9, 17 modos, multiplayer 3 contextos, IA, Music Arena e 0 overflow em `360px`/`390px`/`430px` |
| `GET /api/health` (live dev) | APROVADO | HTTP `200` | `version: "6.9.0"`, CSP presente, `aiConfigured: true` |
| `GET /api/health/redis` (live dev) | PENDENTE EXTERNO | HTTP `503` (honesto) | Secret externa ainda usa `https://` REST; `legacyAivenIgnored: true` |
| `GET /api/project-zip` (live dev) | APROVADO | HTTP `200` | `unzip -tq` sem erros, `ZERO_SENSITIVE_FILES` |
| Varredura da password antiga exposta | APROVADO | `0` ocorrências | `ZERO_EXPOSED_PASSWORD_MATCHES` |

## Benchmark Progressivo Socket.IO (`tests/multiplayerScale6.test.ts`)

- **50 clientes (`10` salas):** `ops=162`, média `49.32ms`, p95 `88.1ms`, máx `108.09ms`, RSS `171.7MB`, heap `38MB`, `failures=0`, `reconnect=true`.
- **100 clientes (`20` salas):** `ops=312`, média `35.95ms`, p95 `64.29ms`, máx `67.94ms`, RSS `178.3MB`, heap `42.1MB`, `failures=0`, `reconnect=true`.
- **250 clientes (`50` salas):** `ops=762`, média `85.76ms`, p95 `218.17ms`, máx `221.71ms`, RSS `191.3MB`, heap `40.4MB`, `failures=0`, `reconnect=true`.

*Nota:* testes remotos contra o Upstash de produção e publicação externa num URL público não foram executados por dependerem de Secrets/ambiente externos.
