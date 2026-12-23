# ULEVO_STOP_6.8_RELEASE_REPORT

- **Versão:** `6.8.0`
- **Data:** 2026-12-19 (revalidação completa após adição do Painel da Arena e filtros temporais)
- **Classificação Final:** **B. READY FOR SINGLE-INSTANCE RELEASE**
  *(Aplicação pronta para produção numa única instância com HTTPS e `SESSION_SECRET` persistente real; sincronização multi-instância via Upstash Redis, alinhamento de identidade administrativa e teste físico Android permanecem pendentes.)*

## 1. Resumo das Melhorias Consolidadas na 6.8
- **PWA Ultra Prime (`vite.config.ts`, `src/components/PWAControls.tsx`, `index.html`):**
  - Excluído `assets/aistudio/**` do precache e do cache de runtime (~2.1 MB poupados no primeiro carregamento mobile).
  - Regras `NetworkOnly` explícitas para `/api/*`, `/socket.io/*`, `identitytoolkit.googleapis.com`, `securetoken.googleapis.com`, `firestore.googleapis.com` e `firebaseinstallations.googleapis.com`.
  - `navigateFallbackDenylist` ampliada com `/__/auth/` e `/__/firebase/`.
  - `cleanupOutdatedCaches: true`, splash/loading screen inline em `index.html`, `PWAInstallButton` com detecção `standalone` + guia iOS Safari e `onRegisterError` resiliente.
- **Segurança & Cache HTTP (`server.ts`, `src/server/appConfig.ts`, `src/server/progressionSecurity.ts`):**
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains` em produção ou HTTPS.
  - `Cache-Control: no-cache, no-store, must-revalidate` em `sw.js`, `manifest.webmanifest`, `index.html` e fallback SPA; `immutable` em `/assets/*`.
  - Validação fail-closed de `SESSION_SECRET` rejeitando ausente, curta (`<32`), baixa entropia (`<8` chars únicos) e placeholders exactos/substring (`case-insensitive`).
  - `/api/health` em `version: "6.8.0"`.
- **Evoluções de UX Validadas:**
  - Atalho rápido **Loja Prime** no cabeçalho superior (desktop e mobile, zero overflow em `360px`/`390px`/`430px`).
  - **Painel da Arena** (`src/components/ArenaDashboardPanel.tsx`) na página inicial com métricas ao vivo (`/api/health`), progresso real do jogador, atalhos rápidos e filtros temporais no cabeçalho (**Hoje**, **Esta Semana**, **Esta Temporada**) em `PT-AO`, `EN` e `FR`.

## 2. Separação Clara de Estados
### Concluído
- Backup verificável `.runtime-state/backup-ulevo-6.8-r2-pre-golive.tar.gz` criado (`10M`, `184` ficheiros, SHA-256 `1c41537d6c9aa5b4d43c4ba86ade3f4103c11341c4ac75e3883f2485df864d44`).
- Melhorias PWA, HSTS, `Cache-Control`, validação reforçada de `SESSION_SECRET`, atalho Loja Prime e Painel da Arena com filtros temporais concluídos.
- Todos os 8 documentos de release 6.8 presentes e actualizados.

### Testado (Execução Real `2026-12-19`)
- `npm run build` (`compile_applet`): **Aprovado** (`dist/sw.js` `3.8K`, `dist/manifest.webmanifest` `1.1K`, `dist/index.html` `5.5K`).
- `tsc --noEmit` (`lint_applet`): **Aprovado** (0 erros).
- `npx eslint firestore.rules`: **Aprovado (`ESLINT_OK`, 0 erros)**.
- `npm test`: **58/58 aprovados** (`0` falhados, `83337ms`), incluindo 17 modos, multiplayer, anti-cheat, regras Firestore e benchmark `50/100/250` clientes (`failures=0`, `reconnect=true`).
- `npx playwright test --reporter=line`: **9/9 aprovados** (`1.4m`), incluindo `Painel da Arena` + filtros `Hoje`/`Esta Semana`/`Esta Temporada` + atalho rápido Loja Prime + zero overflow mobile.
- `npm audit --omit=dev`: **0 críticas, 0 altas, 4 moderadas** (`vite-plugin-pwa`/`workbox-build`/`glob`/`minimatch`).
- Live `GET /api/health`: HTTP `200`, `version: "6.8.0"`, `aiConfigured: true`, `syncMode: "single_instance_fallback"`.
- Live `GET /api/health/redis`: HTTP `503`, `legacyAivenIgnored: true`, zero segredos expostos.

### Preparado
- Guia de deployment (`ULEVO_STOP_6.8_DEPLOYMENT_GUIDE.md`), template de ambiente (`ULEVO_STOP_6.8_ENV_TEMPLATE.md`), checklist físico Android (`ULEVO_STOP_6.8_ANDROID_CHECKLIST.md`) e plano de rollback (`ULEVO_STOP_6.8_ROLLBACK_PLAN.md`).

### Pendente (Externo)
- Definição de `SESSION_SECRET` real persistente (`>= 32` chars aleatórios, ex.: `openssl rand -hex 32`) nos Secrets de produção.
- Definição de `UPSTASH_REDIS_URL` (ou `UPSTASH_REDIS_PASSWORD`) caso pretenda activar escala multi-instância (`MULTI_INSTANCE=true`).
- Publicação efectiva (Publish) para obter URL público final e validar em HTTPS real.
- Execução manual da checklist num dispositivo físico Android com Chrome.

### Bloqueado (Decisão do Proprietário Necessária)
- **Conflito de Identidade Administrativa:** `ADMIN_EMAIL` (`ulevoseg@gmail.com`) difere de `isSuperAdmin()` em `firestore.rules` (`fc1613246@gmail.com`). **Nenhuma alteração automática foi feita.** É necessária confirmação explícita do proprietário antes de alinhar os dois lados.

## 3. URL Público
- **Não foi executado deploy externo automático.** Nenhum URL público adicional foi inventado.
- URLs conhecidos do ambiente AI Studio:
  - Preview: `https://ais-dev-fstwz4s77kgcgcc4wtukoe-935480862452.europe-west2.run.app`
  - Shared: `https://ais-pre-fstwz4s77kgcgcc4wtukoe-935480862452.europe-west2.run.app`
