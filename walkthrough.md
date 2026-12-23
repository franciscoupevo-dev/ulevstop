# Security Summary

## Endurecimento de Segurança ULEVO STOP 6.0 — Global Gaming Ecosystem

1. **Clubes Avançados (`player_groups`) — RBAC Hierárquico & Prevenção de Sequestro**
   - **`firestore.rules`**:
     - A promoção ou despromoção de capitães (`captainUids`) e a edição de identidade do clube (`name`, `tag`, `description`, `motto`, `emblemGlyph`, `isPublic`) ficam estritamente reservadas ao `ownerUid` ou a `isFullAdmin()`.
     - Capitães delegados (`request.auth.uid in existing().captainUids`) apenas podem gerir `memberUids`, `pendingInvites`, `rivalClubIds`, `clubWars` e `activeRoomCode`, sendo bloqueados de remover o `ownerUid` (`existing().ownerUid in incoming().memberUids`).
     - Membros comuns apenas podem sair voluntariamente (`!(request.auth.uid in incoming().memberUids)` com tamanho `existing - 1` e `request.auth.uid != existing().ownerUid`) ou entrar em clubes públicos (`existing().isPublic == true`, tamanho `existing + 1`).

2. **Amizades (`friendships`) — Bloqueio Contra Auto-Aceitação e Sobrescrita de Bloqueio**
   - **`firestore.rules`**:
     - Impede que um utilizador bloqueado reative uma amizade (`!(existing().status == 'blocked' && incoming().status == 'accepted')`).
     - Impede que o próprio autor do pedido aceite o seu pedido pendente em nome do destinatário (`!(existing().status == 'pending' && incoming().status == 'accepted' && request.auth.uid == existing().requesterUid)`).

3. **Campeonatos Globais (`tournaments`) — Limite de Lotação e Remoção Indevida**
   - **`firestore.rules`**:
     - Impede jogadores comuns de excederem `maxParticipants` ou removerem inscritos existentes ao entrar (`incoming().participantUids.size() <= existing().maxParticipants && incoming().participantUids.hasAll(existing().participantUids)`).
     - Apenas o anfitrião (`existing().hostUid == request.auth.uid`) ou `isFullAdmin()` podem avançar fases (`stage`), atualizar `groupStandings`, `schedule`, `bracketMatches` ou registar `championHistory`.

4. **Economia Virtual & Carreira (`shop_claims`, `match_claims`, `public_profiles`)**
   - Sem compras com dinheiro real; todas as aquisições usam apenas Moedas Ulevo ganhas em jogo.
   - `/api/shop/purchase` assina um recibo criptográfico HMAC-SHA256 único por item/utilizador e exige verificação atómica via `writeBatch` (`hasValidShopPurchaseProgression` + `isValidShopCatalogItem` para todos os 12 artigos).
   - O campo `reputation` em `public_profiles` começa em `100` e só pode evoluir através de atestados assinados pelo servidor (`match_claims`, incremento máximo limitado a `+25` por partida e teto de `5000`).
   - `/api/shop/history` exige token Firebase autenticado (`401` para anónimos) e isola o livro-razão por `uid`.

5. **Controlo Administrativo & Superfície HTTP/WS**
   - Delegação administrativa não-circular exclusiva de `fc1613246@gmail.com` (`/admins/{uid}`).
   - Allowlist estrita de `Origin` CORS em `/api/*` e Socket.IO, headers `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-Request-Id`, rate limiting por endpoint e exclusão total de `.env*`/chaves/artefactos em `/api/project-zip`.

## Auditoria de Prontidão para Lançamento — ULEVO STOP 6.3

**Reviewed Files**: 9 (`server.ts`, `src/server/adminSecurity.ts`, `src/server/progressionSecurity.ts`, `src/server/roomManager.ts`, `src/server/stateStore.ts`, `firestore.rules`, `src/App.tsx`, `src/components/MatchAwardsGrid.tsx`, `src/index.css`)
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Redacção de Erros do Servidor | `server.ts` | 75 | `recordServerError` guardava mensagens de erro sem passar pelo filtro de segredos ou tokens `Bearer`. | Medium | Fixed | Criada `sanitizeServerErrorMessage` que remove credenciais Redis, `SESSION_SECRET`, `GEMINI_API_KEY` e tokens `Bearer` antes de registar erros. |
| Validação Numérica nos Endpoints IA | `server.ts` | 677 | Campos numéricos (`count`, `recentAccuracy`, `score`, `roundCount`, `matchMemory`) podiam propagar `NaN` ou valores infinitos. | Low | Fixed | Adicionadas funções `clampInt` e `clampNum` com `Number.isFinite` em todos os endpoints IA afectados. |
| Cabeçalhos HTTP, CORS & Admin | `server.ts` | 232 | Faltavam `Permissions-Policy`, `Cross-Origin-Opener-Policy`, `X-Request-Id` no CORS, validação de formato do código de sala em `/api/admin/rooms/:code/close` e exclusão de `.tar.gz`/`.tgz`/credenciais JSON no ZIP. | Medium | Fixed | Adicionados cabeçalhos de isolamento/permissões compatíveis com popup Google e microfone/câmara, validação `/^[A-Z0-9]{3,12}$/` e limpeza de caracteres de controlo em auditoria. |
| Timeout no Fallback de Token Firebase | `src/server/adminSecurity.ts` | 100 | A chamada HTTP de fallback ao Identity Toolkit não tinha timeout explícito. | Medium | Fixed | Adicionado `AbortSignal.timeout(5000)`. |
| Abuso de Salas, Draft Spam & Race em Fim de Ronda | `src/server/roomManager.ts` | 155, 799, 2241, 2320 | Sem limite máximo de salas (`MAX_ROOMS`), sem throttling em `game:syncDraft` (persistência repetida) e sem rejeição de rascunhos/`STOP` tardios após `roundEndsAt + 500ms`. | Medium | Fixed | Aplicado tecto `MAX_ROOMS = 500`, throttling de `120ms` por socket com limpeza no `disconnect` e bloqueio de submissões após o fim da ronda. |
| Dependências Transitivas (`ws`, `glob`, `minimatch`) | `package.json` | — | `npm audit --omit=dev` assinalou `ws@8.21.3` (high, aninhado em `engine.io-client`) e `glob`/`minimatch` (moderate, cadeia `vite-plugin-pwa`/`workbox-build`). | Medium | Needs Follow-Up | O `ws` de topo já está em `8.23.2`. A actualização de `glob`/`minimatch` exigiria downgrade incompatível de `vite-plugin-pwa`, pelo que fica registada para revisão de manutenção futura. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Firebase Auth & Regras Firestore | `firestore.rules` | Default-deny global, RBAC não-circular, claims imutáveis anti-replay (`match_claims`, `mission_claims`, `shop_claims`) e limites estritos de esquema. |
| Economia Virtual & Créditos | `src/server/progressionSecurity.ts` | Apenas Moedas Ulevo ganhas em jogo; recibos HMAC-SHA256 verificados atomicamente via `writeBatch` nas regras do Firestore. Nota de auditoria: `reportedCoins` no pedido `/api/shop/purchase` depende do saldo real guardado em `public_profiles`, cujo débito é protegido pelas regras. |
| Credenciais Redis / Upstash | `src/server/appConfig.ts`, `src/server/stateStore.ts` | `REDIS_URL` legada da Aiven ignorada, `UPSTASH_REDIS_URL` obrigatória com TLS `rediss://`, URLs sempre redactadas; activação remota real permanece pendente da Secret. |
| Isolamento DOM & Ecrãs Pequenos | `src/App.tsx`, `src/index.css`, `src/components/MatchAwardsGrid.tsx` | Zero `innerHTML`/`dangerouslySetInnerHTML`/`eval`; `overflow-x: clip` global, formulário rápido responsivo em 360px/390px/430px e `aria-current` na navegação mobile. |

## Transformação Prime Production — ULEVO STOP 6.9

**Reviewed Files**: `server.ts`, `package.json`, `render.yaml`, `index.html`, `src/App.tsx`, `src/components/ProfileView.tsx`, `src/components/ShopView.tsx`, `src/components/LocalGameView.tsx`, `src/components/AudioHapticControl.tsx`, `tests/securityAndScaling.test.ts`, `tests/serverApi.test.ts`, `tests/e2e/ulevo-e2e.spec.ts`
**Issues Resolved**: 3 (exposição do código-fonte em produção via `/api/project-zip`, ausência de `Content-Security-Policy`, versão/engine Node e manifesto Render incompletos)

### Issues Resolved (6.9)
| Area | File | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|
| Proteção do Código-Fonte em Produção | `server.ts`, `src/App.tsx`, `src/components/ProfileView.tsx` | `GET /api/project-zip` permitia descarga anónima do código-fonte mesmo com `NODE_ENV=production`, e os links estavam visíveis para todos os jogadores. | High | Fixed | Bloqueado em produção (`403`) salvo Super Admin autenticado (`roles:manage`) ou override explícito `ALLOW_PUBLIC_PROJECT_ZIP=true`; registado evento de auditoria `PROJECT_ZIP_DOWNLOADED`; links ocultos na UI para não-admins em produção. |
| Política de Segurança de Conteúdo (CSP) | `server.ts` | As respostas HTTP não enviavam cabeçalho `Content-Security-Policy`. | Medium | Fixed | Adicionado CSP seguro (`default-src 'self'; base-uri 'self'; object-src 'none'; ...`) compatível com Firebase Auth, Google Fonts, Socket.IO `wss:`, PWA e iframe de preview (sem `frame-ancestors 'none'`). |
| Manifesto de Deploy & Runtime Node | `package.json`, `render.yaml`, `index.html` | `package.json` mantinha versão `2.0.0` sem `engines.node`; `render.yaml` não declarava `NODE_VERSION` nem `ALLOW_PUBLIC_PROJECT_ZIP` nem aviso de suspensão do plano Free. | Low | Fixed | Versão alinhada para `6.9.0`, adicionado `"engines": { "node": ">=22.0.0" }`, `NODE_VERSION: "22.24.0"`, `ALLOW_PUBLIC_PROJECT_ZIP: "false"` e nota clara Free vs Starter no `render.yaml`. |
| Dependências Transitivas de Build | `package.json` | `npm audit --omit=dev` assinalou 4 avisos moderados transitivos (`glob`/`minimatch`) apenas na cadeia de build `vite-plugin-pwa` → `workbox-build`. | Low | Needs Follow-Up | Sem caminho de execução no servidor runtime; correção sugerida exigiria downgrade para `vite-plugin-pwa@1.1.0`, pelo que fica registada para atualização upstream futura. |

### Pending External Items (6.9)
- **`UPSTASH_REDIS_URL`**: o Secret externo ainda usa URL HTTP/REST (`https://`); substituir por `rediss://default:<NOVA_PASSWORD>@witty-buzzard-161023.upstash.io:6379` (sem reutilizar a password antiga exposta).
- **`SESSION_SECRET`**: definir segredo persistente (`>= 32` bytes aleatórios) nos Secrets de produção.
- **`ADMIN_EMAIL` (env)**: alinhar com o Super Admin oficial `franciscoupevo@gmail.com` já aplicado em `firestore.rules` e no fallback do servidor.

---

## PoC Verification

- **Análise Estática de Regras**: `npx eslint firestore.rules` valida sintaxe e conformidade com `@firebase/eslint-plugin-security-rules`.
- **Verificação Automatizada de Regras (`tests/firestoreRules.test.ts`)**: Confirma cobertura das coleções do `firebase-blueprint.json`, bloqueio global default-deny, anti-tamper de `match_claims` / `mission_claims` / `shop_claims`, limites de `reputation`, os 12 artigos da Loja Prime, regras endurecidas de `friendships`, `tournaments` e `player_groups`.
- **Provas de Conceito Anti-Cheat & API (`tests/serverApi.test.ts`, `tests/securityAndScaling.test.ts`)**:
  - Requisições anónimas para `/api/solo/start`, `/api/matches/attest`, `/api/shop/purchase` e `/api/shop/history` devolvem `401`.
  - Requisições sem privilégio administrativo para `/api/admin/*` devolvem `403`.
  - Tentativa de falsificar `rawScore: 999999` é rejeitada/normalizada pelo servidor com registo `CLIENT_SCORE_SPOOF_IGNORED` e reutilização de `matchId` devolve `409 Conflict`.
  - Compra na loja com saldo insuficiente é rejeitada antes de assinar e recibo assinado é rejeitado para outro `uid`.
- **Teste de Carga Progressiva Multiplayer (`tests/multiplayerScale6.test.ts`)**:
  - Executa estágios sequenciais de **50**, **100** e **250** clientes Socket.IO simultâneos com criação de salas, entrada de jogadores, chat, partidas reais e recuperação por token de reconexão (`failures=0`, `reconnect=true`).

### Redacção de Erros & Cabeçalhos de Segurança (6.3)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Redacção de segredos em logs de erro e cabeçalhos HTTP |
| Impact | Medium |
| Affected File | `server.ts:75`, `server.ts:232` |
| Test Scenario | `GET /api/health` e erro contendo token `Bearer` / URI `rediss://` |

#### How It Was Fixed
Qualquer erro capturado por `recordServerError` passa por `sanitizeServerErrorMessage` (removendo variáveis sensíveis e tokens `Bearer`), e todas as respostas incluem `Permissions-Policy` e `Cross-Origin-Opener-Policy`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Requisição chega ao middleware global em `server.ts:227` | Define cabeçalhos `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` e `Cross-Origin-Opener-Policy` |
| 2 | Erro interno chega a `recordServerError` em `server.ts:105` | Passa por `sanitizeRedisErrorMessage` e regex de redacção `Bearer` |
| 3 | Resultado exposto em `/api/admin/metrics` | **Handled Safely** — sem credenciais nem tokens expostos |

#### Conclusion
**Fix Verified** - Validado em `tests/serverApi.test.ts` (asserts dos novos cabeçalhos) e na resposta live de `GET /api/health`.

### Limite de Salas, Throttling de Rascunhos e Submissões Tardias (6.3)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Exaustão de recursos / race condition em fim de ronda |
| Impact | Medium |
| Affected File | `src/server/roomManager.ts:155,799,2241,2320` |
| Test Scenario | Flood de `game:syncDraft` (<120ms), criação >500 salas ou `game:stop` >500ms após `roundEndsAt` |

#### How It Was Fixed
O servidor aplica `MAX_ROOMS = 500`, limita `game:syncDraft` a ~8 actualizaçōes/s por socket (limpo no `disconnect`) e rejeita rascunhos/`STOP` após o fim da ronda.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Cliente envia `room:create` | Verifica `this.rooms.size >= 500` antes de alocar nova sala |
| 2 | Cliente envia `game:syncDraft` repetido | Rejeita se `now > roundEndsAt + 500` ou se intervalo `< 120ms` |
| 3 | Cliente envia `game:stop` tardio | Rejeita com erro antes de alterar `stoppedByPlayerId` |

#### Conclusion
**Fix Verified** - Validado com 56/56 testes aprovados, incluindo carga de 250 clientes simultâneos sem falhas.

## Resolução de Bloqueios de Lançamento — ULEVO STOP 6.4

- **Backup Verificável**: `.runtime-state/backup-ulevo-6.4-pre-blockers.tar.gz` (`10M`, preservando também backups `6.1`, `6.2` e `6.3`).
- **Dependências (`npm audit --omit=dev`)**:
  - **Resolvidos (2 High → 0 High)**: Actualização segura `engine.io-client` `6.6.8` → `6.6.9` (via `npm update engine.io-client --legacy-peer-deps`), eliminando o `ws@8.21.3` aninhado e deduplicando para o `ws@8.23.2` corrigido. Sem alterações em `vite@8.4.2`, `vite-plugin-pwa@2.0.0` ou `package.json`.
  - **Remanescentes Upstream (4 Moderate, 0 High, 0 Critical)**: `glob@11.1.0` e `minimatch` (dentro da cadeia de build `vite-plugin-pwa@2.0.0` → `workbox-build@7.4.1`, ambos nas versões mais recentes). Não afectam execução runtime do servidor Express; resolução limpa aguarda actualização upstream de `workbox-build` para `glob >=14.1` (sem overrides cegos nem downgrade para `vite-plugin-pwa@1.1.0`).
- **Playwright E2E (`npx playwright test`)**: **9/9 aprovados** em Chromium headless (`/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell`, `1.2m`), cobrindo: 17 modos/filtros/3 idiomas/7 temas, Assistant IA, Vs Bot IA (+ fallback offline + personalidade `Professor Mukanda`), Social & Ligas/Clubes/Campeonatos, Multiplayer Socket.IO real com 3 contextos (criar, entrar, espectador, reacção `Enviar reacção Fogo 🔥`, regras, countdown, jogar, STOP, revisão/voto, classificação, reconexão por reload, transferência de host), guarda de endpoints (`401`/`403` em `/api/matches/attest`, `/api/admin/metrics`, `/api/admin/roles`, `/api/admin/redis/verify`), `/api/health` (`6.4.0`), `/api/health/redis` (sem segredos), ZIP limpo, Loja Prime (12 artigos), Music Arena (modal e controlos locais) e **zero overflow horizontal em `360px`, `390px` e `430px`**.

### Proteção de `/api/project-zip` & Cabeçalho CSP (6.9)

#### Summary
| Field | Value |
|---|---|
| Issue Type | Exposição de código-fonte em produção & cabeçalho CSP em falta |
| Impact | High |
| Affected File | `server.ts`, `src/App.tsx`, `src/components/ProfileView.tsx` |
| Test Scenario | `GET /api/project-zip` em `NODE_ENV=production` sem sessão, como jogador comum e como Super Admin; cabeçalho `Content-Security-Policy` em `/api/health` |

#### How It Was Fixed
Quando `appConfig.isProduction && process.env.ALLOW_PUBLIC_PROJECT_ZIP !== 'true'`, a rota `/api/project-zip` exige `requireAdmin(req, res, 'roles:manage')` e audita `PROJECT_ZIP_DOWNLOADED`. Os links de descarga ficam ocultos na UI para utilizadores não-admin em produção. O middleware global envia agora `Content-Security-Policy` restritivo sem bloquear o iframe de preview nem popups Firebase.

#### Conclusion
**Fix Verified** — Confirmado por `tests/securityAndScaling.test.ts` (teste dedicado 6.9: `403` anónimo, `403` jogador comum, `200` Super Admin com auditoria), `tests/serverApi.test.ts` (CSP), **60/60** testes em `npm test`, **9/9** Playwright E2E em `NODE_ENV=production` (bloqueando `/api/project-zip` com `403`), `curl` em dev (`200`, `122` ficheiros, `ZERO_SENSITIVE_FILES`) e `ZERO_EXPOSED_PASSWORD_MATCHES`.
- **Correção Real de Estabilidade Visual (`src/index.css`)**: Removido `transform: scale` do `@keyframes stopReadyPulse`, mantendo apenas o brilho pulsante em `box-shadow` para que o botão `STOP` permaneça um alvo de toque estável no mobile e E2E.
- **Testes Unitários & Regras**: `57/57` `npm test` aprovados (incluindo novo teste dedicado para `MAX_ROOMS = 500`, throttling de `120ms` em `game:syncDraft` e rejeição de `STOP` tardio após `roundEndsAt + 500ms`), `tsc --noEmit` limpo, `npm run build` aprovado e `npx eslint firestore.rules` sem erros.
- **Estado Redis Remoto Upstash**: **PENDENTE DE CONFIGURAÇÃO** (`UPSTASH_REDIS_URL` / `UPSTASH_REDIS_PASSWORD` ausentes; `REDIS_URL` legada Aiven ignorada; fallback seguro de instância única activo em HTTP `503`).

