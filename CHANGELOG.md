# CHANGELOG — ULEVO STOP

**Estúdio:** Estúdio Ulevo  
**Princípio:** MELHORAR, NÃO SUBSTITUIR

## [6.9.0] — 2026-12-22 (PRIME MASTER)

### Adicionado
- **Limites globais de consumo Gemini (`src/server/aiEngine.ts`)**: tetos configuráveis `AI_MAX_CALLS_PER_MINUTE` (padrão `90`) e `AI_MAX_CALLS_PER_DAY` (padrão `2500`) aplicados apenas a chamadas novas ao upstream; cache LRU e deduplicação in-flight continuam gratuitos mesmo sob o limite. Telemetria `budget` e `budgetBlocked` exposta em `getAiTelemetry()`.
- **5 novos índices compostos Firestore (`firestore.indexes.json`)**: `public_profiles` com `(isPublic, province, weeklyScore)`, `(isPublic, province, monthlyScore)`, `(isPublic, country, province, weeklyScore)`, `(isPublic, country, province, monthlyScore)` e `(isPublic, country, province, seasonXp)`, elevando o total para **21 índices compostos** e eliminando leituras de fallback de 120 documentos.
- **Polling adaptativo para Android económico & internet fraca (`src/components/MultiplayerArena.tsx`)**: pausa `/api/rooms` quando o jogador já está numa sala ativa, ajusta o intervalo conforme `navigator.connection` (`saveData`/`2g`/`slow-2g` → `20s`, `3g` → `14s`, normal → `8s`) e reconecta/atualiza imediatamente no evento `online`.
- **Proteção do código-fonte em produção (`server.ts`, `src/App.tsx`, `src/components/ProfileView.tsx`)**: `GET /api/project-zip` exige Super Admin (`roles:manage`) em produção (devolve `403` para anónimos e jogadores comuns) com auditoria `PROJECT_ZIP_DOWNLOADED`; links de descarga ocultos na interface para não-admins em produção.
- **Cabeçalho `Content-Security-Policy` (`server.ts`)**: política segura compatível com Firebase Auth, Google Fonts, Socket.IO `wss:`, PWA e iframe de preview.
- **Testes automatizados adicionais**:
  - `tests/securityAndScaling.test.ts`: validação de produção `403`/`403`/`200` em `/api/project-zip` + CSP.
  - `tests/serverApi.test.ts`: validação de `getAiTelemetry().budget` e limites por variável de ambiente + cabeçalho CSP.
  - `tests/firestoreRules.test.ts`: asserção dos 21 índices compostos e Super Admin `franciscoupevo@gmail.com`.
  - `tests/e2e/ulevo-e2e.spec.ts`: validação real do bloqueio `403` em `/api/project-zip` sob `NODE_ENV=production`.
- **Documentação de entrega**: `CHANGELOG.md`, `SECURITY_AUDIT.md`, `TEST_REPORT.md`, `DEPLOYMENT_GUIDE.md` e `ROLLBACK_PLAN.md`.

### Alterado
- Versão alinhada para `6.9.0` em `package.json` (`engines.node: ">=22.0.0"`), `server.ts`, `index.html`, `render.yaml` (`NODE_VERSION: "22.24.0"`, `ALLOW_PUBLIC_PROJECT_ZIP: "false"`, aviso Free vs Starter), `src/App.tsx`, `src/components/ProfileView.tsx`, `src/components/ShopView.tsx`, `src/components/LocalGameView.tsx`, `src/components/AudioHapticControl.tsx`, `.env.example` e testes.
- Super Admin oficial confirmado (`franciscoupevo@gmail.com`) alinhado em `firestore.rules` (publicado no Firestore) e `DEFAULT_ADMIN_EMAIL`.

### Preservado (sem remoções)
- Todos os 17 modos competitivos, Loja Prime (12 artigos), Kamba Bot, Firebase Auth/Firestore, Socket.IO, PWA, áudio/haptics, 7 temas, rankings, XP/moedas, torneios, clubes, modo espectador e contas existentes.
