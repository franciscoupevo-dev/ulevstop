# SECURITY AUDIT — ULEVO STOP 6.10.0 TITAN PRIME RC

**Data:** 2026-12-22  
**Super Admin oficial:** `franciscoupevo@gmail.com`  
**Princípio:** Zero credenciais expostas, zero simulação de segurança.

## Achados Reais & Resolução
| ID | Severidade | Achado | Estado |
|---|---|---|---|
| ECO-01 | Crítica | `attestShopPurchase()` omitia `claimId` no topo do payload, quebrando compras na Loja Prime em `src/lib/firestoreService.ts` | **Corrigido** |
| ECO-02 | Crítica | `hasValidShopPurchaseProgression` em `firestore.rules` não exigia `hasAll()` nem crescimento `+1` em `unlockedCosmetics` (permitia mass-unlock com 1 compra) | **Corrigido localmente** (aguarda autorização do proprietário para deploy no Firebase) |
| ECO-03 | Média | Verificadores HMAC (`verify*Attestation`) sem expiração temporal (`issuedAt`) nem regex hex estrita antes de `timingSafeEqual` | **Corrigido** (`15 min` max age, `5 min` clock skew, `HEX_64_RE`/`HEX_24_RE`) |
| ECO-04 | Média (Arquitetural) | Firestore Rules não conseguem verificar HMAC-SHA256 criptograficamente (apenas regex hex de 64 chars) | **Documentado / Mitigação futura** (requer migração de writes críticos para `firebase-admin/firestore` no backend) |
| SEC-05 | Média (Segredos externos) | `UPSTASH_REDIS_URL` no ambiente externo continua em formato `https://` REST em vez de `rediss://` TCP TLS | **Pendente intervenção manual** em Settings → Secrets (nunca reutilizar password antiga exposta) |
| SEC-06 | Média (Segredos externos) | `SESSION_SECRET` efémero em dev e `ADMIN_EMAIL` divergente de `franciscoupevo@gmail.com` no ambiente local | **Pendente confirmação em produção** |

## Controles Verificados
- `POST /api/economy/verify-receipt`: exige token válido (`401`), valida `kind` (`400`), aplica `attestRateLimit`.
- `/api/project-zip`: protegido atrás de Super Admin em produção (`403` sem auth / `200` com Super Admin), exclui `.env*` (exceto `.env.example`), `.runtime-state/`, `node_modules/`, `dist/`, chaves e backups.
- `npm audit --omit=dev`: **0 Critical · 0 High · 4 Moderate · 0 Low** (dependências de build `vite-plugin-pwa`/`workbox-build`).
- `npx eslint . --max-warnings=0 && npx eslint firestore.rules`: **0 erros, 0 avisos**.
- Limitação do ambiente: `NO_JAVA` impede execução do Firebase Emulator Suite neste contentor.

## Ação Pendente que Exige Autorização
- Deploy externo de `firestore.rules` (fix ECO-02) e `firestore.indexes.json` (21 índices compostos).
