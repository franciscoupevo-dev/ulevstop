# RELEASE READINESS — ULEVO STOP 6.9.1

| Quality Gate | Estado | Motivo / Evidência |
|---|---|---|
| **PRIME BETA READY** | **SIM** | `vite build`, `tsc --noEmit`, ESLint (`0`/`0`), `62/62` `npm test` e `9/9` Playwright E2E (incl. `320px` e `768px`) aprovados. |
| **PRIME DEPLOY READY** | **SIM** | `render.yaml`, `railway.json`, `Dockerfile`, `engines.node >=22.0.0`, `/api/health`, `/api/health/live`, `/api/health/ready` e shutdown gracioso verificados. |
| **PRIME PRODUCTION READY** | **PENDENTE** | Faltam Secrets externos (`SESSION_SECRET`, `UPSTASH_REDIS_URL` em `rediss://`, `ADMIN_EMAIL=franciscoupevo@gmail.com`) e publicação num URL público real com smoke test externo. |
| **PRIME MULTIPLAYER READY** | **PENDENTE** | Benchmark local aprovado de 10 a 250 clientes (`failures=0`, `reconnect=true`), mas falta validação remota contra Upstash Redis (`syncMode: "upstash_remote"`). |
| **PRIME ANDROID READY** | **PENDENTE** | PWA responsivo sem overflow em `320px–768px`; falta empacotamento APK/AAB (TWA/Bubblewrap ou Capacitor) e teste físico. |
| **ULTRA PRIME RELEASE** | **NÃO (Aguarda pendências externas)** | Não é declarado enquanto existirem pendências externas de produção, Redis remoto e dispositivo físico Android. |

## Ações Manuais Necessárias para Atingir ULTRA PRIME RELEASE
1. Rodar password no Upstash e definir `UPSTASH_REDIS_URL` (`rediss://...`), validando HTTP `200` em `/api/health/redis`.
2. Definir `SESSION_SECRET` persistente (`>=32` bytes aleatórios) em produção.
3. Alinhar `ADMIN_EMAIL` no ambiente externo para `franciscoupevo@gmail.com`.
4. Publicar `firestore.indexes.json` (`firebase deploy --only firestore:indexes`), fazer push limpo ao GitHub e publicar no Render (**Starter** ou superior), validando URL público HTTPS.
5. Empacotar TWA/Capacitor e completar o checklist em Android físico.
