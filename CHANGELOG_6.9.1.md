# CHANGELOG — ULEVO STOP 6.9.1 ULTRA PRIME RELEASE CANDIDATE

**Estúdio:** Estúdio Ulevo  
**Versão Base:** `6.9.0` (6.9 PRIME MASTER)  
**Versão Alvo:** `6.9.1` (ULTRA PRIME RELEASE CANDIDATE)  
**Data:** 2026-12-22

## Adicionado
- **Sondas operacionais de saúde (`server.ts`)**:
  - `GET /api/health/live` — liveness probe leve (`status: "alive"`, `version: "6.9.1"`, `uptimeSeconds`).
  - `GET /api/health/ready` — readiness probe com deteção de drenagem (`draining`, HTTP `503`) via `markShuttingDown()` acionado no `SIGTERM`/`SIGINT` e validação de Redis quando `MULTI_INSTANCE=true`.
- **Tratamento seguro de erros JSON / payload (`server.ts`)**: middleware dedicado devolve JSON limpo `400` (JSON malformado) e `413` (payload > `512KB`) sem expor `SyntaxError`, `JSON.parse` nem stack traces.
- **Benchmark progressivo ampliado (`tests/multiplayerScale6.test.ts`)**: adicionados estágios **10** e **25** clientes além de 50, 100 e 250, com cálculo real de latência **P99**.
- **Cobertura mobile extrema (`tests/e2e/ulevo-e2e.spec.ts`)**: adicionados viewports **`320x568`** (Android económico) e **`768x1024`** (tablet) ao teste de overflow horizontal, além de asserções para `/api/health/live`, `/api/health/ready` e JSON malformado `400`.
- **Novo teste unitário (`tests/serverApi.test.ts`)**: valida `/api/health/live`, `/api/health/ready` (`200` → `503 draining`) e rejeição limpa de JSON inválido (`400`).
- **Polimento visual no dashboard (`src/App.tsx`, `src/index.css`)**: animação subtil de flutuação e partículas luminosas GPU-friendly no badge hero, desativadas automaticamente sob `prefers-reduced-motion` e modo low-power.
- **Documentação Fase 10 (`*_6.9.1.md`)**: changelog, auditoria de segurança, relatório de testes, matriz de prontidão, guia de deploy, plano de rollback, validação Firebase e benchmark multiplayer.

## Alterado
- Versão alinhada para `6.9.1` em `package.json`, `server.ts`, `render.yaml`, `index.html`, `src/App.tsx`, `src/components/ProfileView.tsx`, `src/components/ShopView.tsx`, `src/components/LocalGameView.tsx`, `src/components/AudioHapticControl.tsx` e suites de teste.

## Preservado (100% intacto)
- Os 17 modos de jogo, Loja Prime (12 artigos), Kamba Bot, Firebase Auth/Firestore, Socket.IO, rankings nacionais/provinciais, XP/moedas, torneios, clubes, modo espectador, áudio/Music Arena/haptics, 7 temas, PWA e Super Admin oficial `franciscoupevo@gmail.com`.
