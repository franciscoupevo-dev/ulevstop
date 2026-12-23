# TEST REPORT — ULEVO STOP 6.9.1

**Data:** 2026-12-22  
**Ambiente:** Linux, Node.js `v22.24.0`, Chromium headless (`/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell`)

## 1. Testes Executados (Evidência Real)

| Comando / Suite | Resultado | Contagem | Duração / Notas |
|---|---|---|---|
| `compile_applet` (`vite build`) | APROVADO | Build limpo | Sem erros |
| `lint_applet` (`tsc --noEmit`) | APROVADO | `0` erros | TypeScript estrito OK |
| `npx eslint . --max-warnings=0 && npx eslint firestore.rules` | APROVADO | `0` erros, `0` avisos | Inclui regras Firestore |
| `npm test` (`tsx --test tests/*.test.ts`) | APROVADO | **62 / 62 / 0** | `75.2s`; 17 modos, RBAC, anti-cheat, Loja Prime, 21 índices Firestore, Redis TLS local, `/api/project-zip` 403/200, CSP, orçamento IA, probes live/ready draining e benchmark 10–250 com P99 |
| `npx playwright test --reporter=line` | APROVADO | **9 / 9 / 0** | `57.5s` em `NODE_ENV=production`; `320px`/`360px`/`390px`/`430px`/`768px` sem overflow, `/api/health/live` & `/api/health/ready` `200`, JSON malformado `400`, `/api/project-zip` `403`, Loja Prime `6.9.1`, multiplayer 3 contextos, IA e Music Arena |
| `GET /api/health/live` (live dev) | APROVADO | HTTP `200` | `status: "alive"`, `version: "6.9.1"` |
| `GET /api/health/ready` (live dev) | APROVADO | HTTP `200` | `status: "ready"`, `shuttingDown: false` |
| `GET /api/health/redis` (live dev) | PENDENTE EXTERNO | HTTP `503` | Secret externa ainda usa `https://` REST; `legacyAivenIgnored: true` |

## 2. Testes que Não Puderam Ser Executados
- **Upstash Redis remoto (`upstash_remote`) com 2 instâncias reais:** bloqueado pela Secret externa `UPSTASH_REDIS_URL` que ainda contém URL HTTP/REST (`https://`). Não se utilizou a password antiga exposta.
- **Smoke test num URL público de produção (Render):** ainda não publicado externamente.
- **Teste físico Android (APK/AAB/TWA):** requer empacotamento externo e dispositivo Android físico.
