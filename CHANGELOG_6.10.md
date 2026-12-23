# CHANGELOG — ULEVO STOP 6.10.0 TITAN PRIME RELEASE CANDIDATE

**Data:** 2026-12-22  
**Base:** `6.9.1` (Ultra Prime RC) → **Alvo:** `6.10.0` (Titan Prime RC)  
**Princípio:** MELHORAR, NÃO SUBSTITUIR — todos os 17 modos, Loja Prime (12 itens), Kamba Bot, rankings, XP, moedas, torneios, multiplayer, espectador, Music Arena, áudio/háptica, 7 temas, social, Firebase Auth/Firestore e Super Admin oficial (`franciscoupevo@gmail.com`) preservados.

## Correções Críticas & Segurança (TITAN Economy)
- **Bug crítico corrigido (`src/server/progressionSecurity.ts`, `src/lib/firestoreService.ts`):** `attestShopPurchase()` não devolvia `claimId` no topo do payload (apenas dentro de `attestation`), provocando erro em compras da Loja Prime. Agora devolve `claimId` no topo e o cliente aceita `payload.claimId || payload.attestation?.claimId`.
- **Exploit crítico corrigido localmente (`firestore.rules` — não publicado externamente sem autorização):** `hasValidShopPurchaseProgression(userId)` passa a exigir `hasAll()` sobre `unlockedCosmetics`, crescimento exato de `+1`, bloqueio de recompra do mesmo `cosmeticId` e validação de `'eco_collector'` quando `achievements` cresce `+1`.
- **Endurecimento HMAC-SHA256 (`src/server/progressionSecurity.ts`):** regex estrita hex (`HEX_64_RE`, `HEX_24_RE`), verificação explícita de comprimento antes de `crypto.timingSafeEqual`, janela de expiração `DEFAULT_RECEIPT_MAX_AGE_MS = 15 min` com tolerância de clock skew (`5 min`), sanitização de `unlockedCosmetics` (`.slice(0, 60)` e trim `<= 64`).
- **Novo endpoint autenticado (`server.ts`):** `POST /api/economy/verify-receipt` (rate-limited, valida `kind` em `match | mission | shop`, verifica assinatura/validade via `verifyEconomyReceipt`).

## Arquitetura, Deploy & Versionamento
- **Multiplayer (Opção A — Single Instance oficial em 6.10.0):** documentada explicitamente até que Upstash Redis `rediss://` remoto e locking distribuído CAS entre instâncias reais sejam validados.
- **Render Free Blueprint (`render.yaml`):** configurado com `plan: free` como prioridade inicial, com limitações reais de sleep (~15 min), cold start (30–60s) e single-instance documentadas.
- **Bump de versão `6.9.1` → `6.10.0`:** `package.json`, `index.html`, `server.ts` (`/api/health`, `/api/health/live`, `/api/health/ready`), UI (`App.tsx`, `ShopView.tsx`, `ProfileView.tsx`, `LocalGameView.tsx`, `AudioHapticControl.tsx`) e suites de teste.

## Testes Adicionados
- `tests/serverApi.test.ts`: asserções de `claimId` no topo, rejeição de assinatura/nonce não-hex, rejeição de recibo expirado e teste end-to-end de `POST /api/economy/verify-receipt` (`401`/`400`/`200`).
- `tests/firestoreRules.test.ts`: asserções estáticas para o bloqueio de mass-unlock em `unlockedCosmetics` e validação de `'eco_collector'`.
