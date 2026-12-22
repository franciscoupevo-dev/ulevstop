# SECURITY AUDIT — ULEVO STOP 6.9.1

**Data:** 2026-12-22  
**Super Admin oficial:** `franciscoupevo@gmail.com` (exclusivo; alinhado e publicado em `firestore.rules`)

## 1. Achados e Correções Aplicadas nesta Release (6.9.1)

| Severidade | Ficheiro | Causa Técnica | Impacto Real | Correção | Evidência |
|---|---|---|---|---|---|
| Média | `server.ts` | Ausência de error handler JSON explícito após `express.json({ limit: '512kb' })` | Corpos JSON malformados ou >512KB podiam devolver resposta HTML padrão do Express | Adicionado middleware devolvendo JSON `400`/`413` sem stack trace | `tests/serverApi.test.ts` + E2E Playwright (`400`, sem `SyntaxError:`/`JSON.parse`) |
| Baixa | `server.ts` | Ausência de probes separados de liveness/readiness ligados ao shutdown | Load balancers não conseguiam distinguir processo vivo de drenagem `SIGTERM` | Adicionados `/api/health/live` e `/api/health/ready` (`503 draining` via `markShuttingDown()`) | `tests/serverApi.test.ts` (`200` → `503 draining`) + live `curl` |

## 2. Controlos Críticos Confirmados (Herdados e Revalidados em 6.9.1)
- **Código-fonte protegido em produção:** `GET /api/project-zip` exige Super Admin (`roles:manage`) em produção (`403` para anónimos/jogadores comuns; `PROJECT_ZIP_DOWNLOADED` auditado).
- **Cabeçalhos HTTP:** `Content-Security-Policy`, `HSTS` (em HTTPS/produção), `X-Content-Type-Options: nosniff`, `Cross-Origin-Resource-Policy: same-origin`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `Referrer-Policy`, `Permissions-Policy`, `X-DNS-Prefetch-Control: off`, `X-Download-Options: noopen`, `X-Permitted-Cross-Domain-Policies: none`, `Origin-Agent-Cluster: ?1`, `X-XSS-Protection: 0`.
- **RBAC & Anti-Brute-Force:** verificação Firebase Admin no servidor + fallback com timeout `5s`, `email_verified == true`, delegação HMAC não-circular, limitadores adaptativos (`X-RateLimit-*` / `Retry-After`), bloqueio admin após 8 falhas/5 min (`429` por `60s`).
- **Economia & Anti-Cheat:** XP, moedas, reputação e compras da Loja Prime assinados com HMAC-SHA256 e claims imutáveis (`match_claims`, `mission_claims`, `shop_claims`); replay bloqueado (`409`).
- **Proteção contra Injeção:** bloqueio recursivo de `__proto__`/`constructor`/`prototype` (`400`), remoção de caracteres bidi/controlo e allowlist estrita de `Origin` CORS em HTTP e Socket.IO.
- **Orçamento IA:** `AI_MAX_CALLS_PER_MINUTE=90`, `AI_MAX_CALLS_PER_DAY=2500`; IA nunca altera XP, moedas, prémios nem permissões administrativas.
- **Dependências (`npm audit --omit=dev`):** 0 Critical, 0 High, 4 Moderate apenas em tooling de build (`vite-plugin-pwa` → `workbox-build` → `glob`/`minimatch`). Sem caminho de execução runtime.
- **Higiene de Segredos:** `0` ocorrências da password antiga exposta do Upstash; `.env*` (exceto `.env.example`), `.runtime-state/`, chaves e backups excluídos do ZIP e backups.

## 3. Pendências Externas de Segurança
1. Rodar a password do Upstash e atualizar `UPSTASH_REDIS_URL` para `rediss://default:<NOVA_PASSWORD>@witty-buzzard-161023.upstash.io:6379`.
2. Configurar `SESSION_SECRET` persistente (`>=32` bytes aleatórios) em produção.
3. Atualizar `ADMIN_EMAIL` no ambiente externo para `franciscoupevo@gmail.com`.
