# ULEVO_STOP_6.8_SECURITY_REPORT

## 1. Resumo Executivo
A aplicação **ULEVO STOP 6.8.0** mantém salvaguardas server-side sólidas para autenticação, CORS, rate limiting, anti-cheat, proteção de segredos e cache seguro do Service Worker. Permanece **1 bloqueio administrativo externo** (conflito `ADMIN_EMAIL` vs `firestore.rules`) que aguarda decisão explícita do proprietário.

## 2. Controlos Verificados
| Área | Estado | Evidência / Detalhe |
| --- | --- | --- |
| `SESSION_SECRET` em produção | Verificado (fail-closed) | Bloqueia ausente, curta (`<32`), baixa entropia (`<8` chars únicos) e placeholders exactos/substring (`case-insensitive`) em single- e multi-instance. |
| Chaves privadas (`GEMINI_API_KEY`, Redis) | Verificado | Mantidas apenas no servidor (`process.env`). Nunca expostas no frontend, logs ou ZIP exportado. |
| Cabeçalhos HTTP | Verificado | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, `X-Request-Id`, e `Strict-Transport-Security` em produção/HTTPS. |
| CORS & WebSocket | Verificado | Allowlist estrita (`isOriginAllowed`) para `/api/*` e handshake Socket.IO; zero wildcard `*`. |
| Rate Limiting | Verificado | `/api/` `140/min`, `/api/ai/*` `20/min`, `/api/admin/*` `60/min`, economia/solo `25–45/min`, `/api/project-zip` `5/min`, reacções `room:hype` `6/8s`. |
| Admin RBAC | Verificado | `/api/admin/*` exige Bearer token Firebase verificado + `emailVerified` + permissão RBAC (`403` caso contrário). |
| Anti-Cheat | Verificado | Atestação HMAC server-side de partidas, loja e missões; bloqueio de replay, spoof de pontuação e STOP duplicado/tardio; `MAX_ROOMS = 500`, throttle `120ms` em `game:syncDraft`. |
| XSS & Execução Dinâmica | Verificado | Zero ocorrências de `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `document.write`, `eval(`, `new Function`. |
| Service Worker Cache | Verificado | `NetworkOnly` para `/api/*`, `/socket.io/*` e endpoints Firebase Auth/Firestore; zero cache de dados sensíveis. |
| Firestore Rules | Linted | `npx eslint firestore.rules` → `ESLINT_OK` (0 erros) + testes unitários em `tests/firestoreRules.test.ts` aprovados. |
| Dependências (`npm audit --omit=dev`) | Verificado | `0` críticas, `0` altas, `4` moderadas (apenas build tooling: `vite-plugin-pwa` → `workbox-build` → `glob` → `minimatch`). |

## 3. Riscos / Pendências Abertas (Honestidade Total)
1. **Conflito de Identidade Administrativa (BLOQUEIO DE DECISÃO):**
   - `ADMIN_EMAIL` no ambiente actual: `ulevoseg@gmail.com`
   - `isSuperAdmin()` em `firestore.rules`: `fc1613246@gmail.com`
   - **Acção aplicada:** Nenhuma alteração automática; aviso preservado no arranque e em `config-report.json`.
   - **Acção necessária:** Proprietário confirmar oficialmente qual conta será `super_admin` única; só depois alinhar `ADMIN_EMAIL` e `firestore.rules` e re-executar `npx eslint firestore.rules` + deploy das regras.
2. **`SESSION_SECRET` no ambiente de dev:**
   - Valor actual em dev é curto/placeholder/baixa entropia (seguro em dev via chave efémera 64-hex em memória). Em produção, o servidor bloqueia o arranque até ser definido um segredo real >= 32 caracteres.
3. **Redis Remoto Upstash:**
   - Não está conectado (`REDIS_URL` antiga da Aiven é ignorada automaticamente). Classificação mantida em **SINGLE-INSTANCE**.

## 4. Nota de Humildade sobre Regras Firestore
Recomenda-se que o proprietário reveja e valide manualmente `firestore.rules` antes de uma abertura pública em larga escala, especialmente após resolver o alinhamento de `isSuperAdmin()`.
