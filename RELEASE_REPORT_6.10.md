# RELEASE REPORT — ULEVO STOP 6.10.0 TITAN PRIME RELEASE CANDIDATE

**Estúdio:** Estúdio Ulevo · **Idioma:** PT-AO · **Super Admin oficial:** `franciscoupevo@gmail.com`  
**Data:** 2026-12-22 · **Arquitetura Multiplayer Oficial:** **Opção A — Single Instance**

## Selos de Release Gate (Avaliação Honesta)
| Selo | Estado | Razão |
|---|---|---|
| `BETA READY` | **SIM** | 63/63 testes unit/integração, 9/9 cenários E2E, `tsc`, ESLint e `vite build` aprovados |
| `DEPLOY READY (Render Free)` | **SIM** | `render.yaml` configurado em `plan: free` (Single Instance, sleep ~15m, cold start 30–60s) |
| `PRODUCTION READY` | **NÃO** | Aguarda deploy autorizado de `firestore.rules`/`firestore.indexes.json`, `SESSION_SECRET` persistente e alinhamento `ADMIN_EMAIL` em produção |
| `MULTI-INSTANCE READY` | **NÃO** | `UPSTASH_REDIS_URL` ainda usa `https://` (`503` em `/api/health/redis`) e não há locking distribuído CAS testado entre réplicas reais |
| `ANDROID RELEASE READY` | **NÃO** | Requer build APK/AAB assinado e teste em dispositivo Android físico económico |
| `TITAN PRIME RELEASE` | **NÃO** | Requer fecho dos bloqueadores acima (regras publicadas, writes críticos via Admin SDK, Redis `rediss://`, validação Android real) |

## Principais Entregas 6.10.0
1. Bug crítico da Loja Prime corrigido (`attestShopPurchase` agora devolve `claimId` no topo + fallback seguro no cliente).
2. Exploit crítico `unlockedCosmetics` mass-unlock fechado localmente em `firestore.rules` (aguarda autorização para deploy).
3. Verificação HMAC endurecida (hex estrito, `timingSafeEqual` com checagem de comprimento, expiração `15 min` + skew `5 min`) e endpoint `POST /api/economy/verify-receipt`.
4. Render Free blueprint pronto (`render.yaml`) com documentação transparente de limites.
5. Suite de documentação 6.10 criada: `CHANGELOG_6.10.md`, `SECURITY_AUDIT_6.10.md`, `TEST_REPORT_6.10.md`, `DEPLOYMENT_GUIDE_6.10.md`, `ANDROID_CHECKLIST_6.10.md`, `ROLLBACK_PLAN_6.10.md`, `RELEASE_REPORT_6.10.md`.

## Decisões que Exigem Autorização do Proprietário
- Publicação de `firestore.rules` e `firestore.indexes.json` (21 índices compostos).
- Deploy externo no Render e atualização manual de `UPSTASH_REDIS_URL` (`rediss://...`), `SESSION_SECRET` e `ADMIN_EMAIL=franciscoupevo@gmail.com`.
