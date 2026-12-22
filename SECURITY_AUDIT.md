# SECURITY AUDIT — ULEVO STOP 6.9 PRIME MASTER

**Data:** 2026-12-22  
**Super Admin oficial:** `franciscoupevo@gmail.com`  
**Base Firestore:** `ai-studio-2806d6dd-b9b8-4158-81b5-50a9b33dd8a5` (`firestore.rules` publicadas)

## 1. Resumo de Riscos e Correções Aplicadas

| Gravidade | Área | Ficheiro(s) | Causa & Impacto | Estado | Correção Aplicada |
|---|---|---|---|---|---|
| Alta | Exposição de código-fonte em produção | `server.ts`, `src/App.tsx`, `src/components/ProfileView.tsx` | `GET /api/project-zip` servia o ZIP completo sem autenticação em produção. | Corrigido | Bloqueado com HTTP `403` em produção salvo Super Admin (`roles:manage`) ou `ALLOW_PUBLIC_PROJECT_ZIP=true`; auditoria `PROJECT_ZIP_DOWNLOADED`; links ocultos na UI para não-admins em produção. |
| Média | Cabeçalho CSP em falta | `server.ts` | Ausência de `Content-Security-Policy` nas respostas HTTP. | Corrigido | Adicionado CSP (`default-src 'self'; base-uri 'self'; object-src 'none'; ...`) compatível com Firebase Auth, Fonts, Socket.IO `wss:` e iframe. |
| Média | Consumo descontrolado de IA | `src/server/aiEngine.ts` | Sob CGNAT móvel/múltiplos IPs, pedidos únicos podiam exceder orçamento Gemini. | Corrigido | Limites globais `AI_MAX_CALLS_PER_MINUTE` (`90`) e `AI_MAX_CALLS_PER_DAY` (`2500`) apenas em chamadas novas ao upstream; cache e dedup permanecem gratuitos. |
| Média | Divergência anterior de Super Admin | `firestore.rules`, `src/server/appConfig.ts` | Divergência entre `fc1613246@gmail.com` e `ulevoseg@gmail.com`. | Corrigido no código e regras | Alinhado e publicado para `franciscoupevo@gmail.com`; falta apenas atualizar a variável externa `ADMIN_EMAIL` no ambiente. |
| Baixa | Dependências transitivas de build | `package.json` | `npm audit --omit=dev`: 4 moderadas (`glob`/`minimatch` via `vite-plugin-pwa` → `workbox-build`). | Acompanhamento | Sem caminho de execução runtime; não aplicar `npm audit fix --force` (faria downgrade de `vite-plugin-pwa`). |

## 2. Controlos Já Ativos e Verificados
- **Autenticação & RBAC**: verificação criptográfica Firebase Admin + fallback com timeout `5s`, validação `email_verified == true`, delegação HMAC não-circular, proteção contra escalada de privilégios e expiração assinada.
- **Anti-Brute-Force & Rate Limiting**: limitadores por rota com `X-RateLimit-Limit`, `X-RateLimit-Remaining`, `Retry-After` e bloqueio de 8 falhas admin / 5 min → `429` por `60s`.
- **Anti-Injeção & CORS**: bloqueio recursivo de `__proto__`/`constructor`/`prototype` (`400`), strip de caracteres bidi/controlo, allowlist estrita de `Origin` em HTTP e Socket.IO, `CORP: same-origin`, `COOP: same-origin-allow-popups`, `HSTS` em HTTPS.
- **Anti-Cheat & Economia Virtual**: `/api/matches/attest` e `/api/shop/purchase` validam exclusivamente no servidor com HMAC-SHA256, `match_claims`/`mission_claims`/`shop_claims` imutáveis no Firestore, anti-replay (`409`) e bloqueio de manipulação de `rawScore`/`reputation`/moedas.
- **Firestore Rules**: default-deny global, 17 coleções do blueprint cobertas, isolamento PII em `/users`, RBAC de clubes (`player_groups`), bloqueio de auto-aceitação em `friendships` e lotação em `tournaments`.
- **Higiene de Segredos**: `0` ocorrências da password antiga exposta do Upstash no repositório; `.env*` (exceto `.env.example`), `.runtime-state/`, chaves `.pem`/`.key` e backups excluídos do ZIP e backups.

## 3. Pendências Externas de Segurança
1. Rodar a password no Upstash e substituir `UPSTASH_REDIS_URL` (atual `https://` REST) por `rediss://default:<NOVA_PASSWORD>@witty-buzzard-161023.upstash.io:6379`.
2. Definir `SESSION_SECRET` persistente (`>=32` bytes aleatórios) em produção.
3. Atualizar `ADMIN_EMAIL` no ambiente externo para `franciscoupevo@gmail.com`.
