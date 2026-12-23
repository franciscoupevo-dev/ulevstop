# DEPLOYMENT GUIDE — ULEVO STOP 6.10.0 (RENDER FREE — SINGLE INSTANCE)

**Arquitetura oficial 6.10.0:** **Opção A — Single Instance** (`plan: free` em `render.yaml`).

## Pré-requisitos Manuais (Secrets — nunca no repositório)
1. `SESSION_SECRET`: string aleatória >= 32 caracteres (persistente entre restarts).
2. `ADMIN_EMAIL`: `franciscoupevo@gmail.com`.
3. `GEMINI_API_KEY`: chave Gemini válida para recursos de IA (limites globais `AI_MAX_CALLS_PER_MINUTE=90`, `AI_MAX_CALLS_PER_DAY=2500`).
4. `ALLOWED_ORIGINS`: domínio HTTPS de produção.
5. `REDIS_PROVIDER=upstash` (opcional em Single Instance; obrigatório apenas para futura Opção B Multi-Instance com `UPSTASH_REDIS_URL=rediss://default:<PASSWORD_REAL>@witty-buzzard-161023.upstash.io:6379`).

## Comandos
- **Build:** `npm ci && npm run build`
- **Start:** `npm start` (`node server.ts`, respeita `PORT` dinâmica)
- **Health Checks:** `/api/health/live` (liveness), `/api/health/ready` (readiness, `503` em drain), `/api/health` (diagnóstico).

## Limitações Reais do Render Free
- **Sleep automático:** após ~15 minutos sem tráfego.
- **Cold start:** ~30–60 segundos no primeiro pedido após sleep.
- **Disco efémero & Single Instance:** não ativar `MULTI_INSTANCE=true` no plano Free. Para tráfego contínuo ou multi-instância, fazer upgrade para `starter+`, ativar `UPSTASH_REDIS_URL` (`rediss://`) e validar locking distribuído CAS.

## Firebase (Exige Autorização Explícita)
- Publicar `firestore.rules` (inclui fix de `hasValidShopPurchaseProgression`) e `firestore.indexes.json` (21 índices compostos) apenas após aprovação do proprietário.
