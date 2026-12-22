# FIREBASE VALIDATION — ULEVO STOP 6.9.1

**Projeto:** `ai-studio-applet-webapp-cacfd`  
**Base Firestore:** `ai-studio-2806d6dd-b9b8-4158-81b5-50a9b33dd8a5`  
**Super Admin oficial:** `franciscoupevo@gmail.com`

## 1. Regras de Segurança (`firestore.rules`)
- Validadas com `npx eslint firestore.rules` (`0` erros, `0` avisos) e `tests/firestoreRules.test.ts` (incluídas em **62/62** `npm test`).
- **Default-deny global**, **17 coleções** do `firebase-blueprint.json` cobertas, RBAC não-circular com `email_verified == true`, isolamento de PII em `/users`, claims imutáveis (`match_claims`, `mission_claims`, `shop_claims`), proteção da Loja Prime (12 artigos), regras endurecidas de `friendships`, `tournaments` e `player_groups`.
- **Nenhuma alteração externa nem migração destrutiva** foi executada neste ciclo 6.9.1; as regras com `franciscoupevo@gmail.com` já haviam sido publicadas anteriormente.

## 2. Índices Compostos (`firestore.indexes.json`)
- **21 índices compostos** validados localmente cobrindo `public_profiles` (`xp`, `weeklyScore`, `monthlyScore`, `seasonXp` com `country` e `province`), `matches`, `private_chats`, `notifications`, `tournaments` e `shop_claims`.
- **Ação manual pendente (requer autorização externa):** executar `firebase deploy --only firestore:indexes` para ativar os 5 novos índices provinciais na cloud e eliminar leituras de fallback de 120 documentos.

## 3. Otimização de Leituras e Custos
- Cache em memória de `30s` com invalidação em escrita (`fetchOfficialCategories`, `fetchAppConfig`, `fetchSeasons`).
- Paginação/limites explícitos (`limit(20–50)`) em todas as queries de listagem e rankings.
