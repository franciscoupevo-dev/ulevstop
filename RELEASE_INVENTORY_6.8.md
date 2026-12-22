# RELEASE_INVENTORY_6.8 — ULEVO STOP

## 1. Arquitectura Geral
- **Frontend:** React 19 + Vite 8 + Tailwind CSS 4 + TypeScript (`src/App.tsx`, `src/components/*` incluindo `ArenaDashboardPanel.tsx` com filtros temporais `Hoje`/`Esta Semana`/`Esta Temporada` e atalho rápido para `Loja Prime` no cabeçalho, `src/lib/*`, `src/shared/*`).
- **Backend:** Express 4 + Socket.IO 4 + `@socket.io/redis-adapter` + `tsx server.ts` (`server.ts`, `src/server/*`).
- **Persistência:**
  - **Firebase Firestore** (base dedicada: `ai-studio-2806d6dd-b9b8-4158-81b5-50a9b33dd8a5`, projecto: `ai-studio-applet-webapp-cacfd`).
  - **Estado de Servidor:** `ServerStateStore` (`.runtime-state/server-state.json` em fallback de instância única; Redis/Upstash `rediss://` quando configurado).
  - **Áudio/Música Local:** IndexedDB (`src/lib/musicArena.ts`).
- **IA:** Gemini server-side via `/api/ai/*` (`src/server/aiEngine.ts`), sem exposição de chave no browser.

## 2. Scripts (`package.json`)
| Script | Comando | Finalidade |
| --- | --- | --- |
| `dev` | `tsx server.ts` | Desenvolvimento local / preview na porta `3000` |
| `start` | `tsx server.ts` | Execução em servidor Node.js |
| `build` | `vite build` | Build de produção (`dist/`, `dist/sw.js`, `dist/manifest.webmanifest`) |
| `preview` | `vite preview` | Preview estático local |
| `lint` | `tsc --noEmit` | Verificação de tipos TypeScript |
| `test` | `tsx --test tests/*.test.ts` | Suite unitária, integração, segurança, carga e regras |

## 3. Configuração Firebase
- **Project ID:** `ai-studio-applet-webapp-cacfd`
- **Firestore Database ID:** `ai-studio-2806d6dd-b9b8-4158-81b5-50a9b33dd8a5`
- **Regras:** `firestore.rules` (validada com `npx eslint firestore.rules` → `ESLINT_OK`).
- **Índices:** `firestore.indexes.json`.
- **Blueprint:** `firebase-blueprint.json`.
- **Hosting:** Não há secção `hosting` em `firebase.json`; a aplicação é full-stack (Express + Socket.IO + Vite SPA) e deve correr num runtime Node.js com HTTPS.

## 4. PWA & Activos (`public/` → `dist/`)
- **Manifest:** `dist/manifest.webmanifest` (`1.1K`) — `id: "/"`, `start_url: "/"`, `scope: "/"`, `display: "standalone"`, `orientation: "portrait"`, `short_name: "ULEVO STOP"`.
- **Service Worker:** `dist/sw.js` (`3.8K`) — `skipWaiting()`, `clientsClaim()`, `cleanupOutdatedCaches()`, `assets/aistudio/**` excluído do precache (poupa ~2.1 MB no primeiro carregamento).
- **Ícones verificados:**
  - `public/icon.svg` (`1018B`, SVG)
  - `public/apple-touch-icon.png` (`4.7K`, `180x180` PNG)
  - `public/pwa-192x192.png` (`5.4K`, `192x192` PNG, `purpose: any`)
  - `public/pwa-512x512.png` (`17K`, `512x512` PNG, `purpose: any`)
  - `public/pwa-maskable-512x512.png` (`18K`, `512x512` PNG, `purpose: maskable`)
- **Splash / Loading Screen:** Inline HTML/CSS em `index.html` (`#root`) + `<noscript>` fallback.
- **Instalação in-app:** `PWAInstallButton` (Android/Chromium `beforeinstallprompt`, esconde em `standalone`, guia guiado para iOS Safari).

## 5. Rotas de API Principais & Socket.IO
- **Saúde:** `GET /api/health` (`200`, `version: "6.8.0"`), `GET /api/health/redis` (`503` em fallback single-instance).
- **IA:** `/api/ai/*` (rate limit `20/min`, chave server-side).
- **Economia / Anti-Cheat / Solo:** `/api/economy/*`, `/api/solo/*`, `/api/match/*` (rate limits `25/min` e `45/min`, assinatura HMAC server-side).
- **Admin:** `/api/admin/*` (rate limit `60/min`, verificação de token + `emailVerified` + RBAC; devolve `403` sem autorização).
- **Export:** `GET /api/project-zip` (rate limit `5/min`, exclui `.env*`, `.runtime-state`, chaves e credenciais).
- **Socket.IO:** CORS estrito por origem, `pingInterval: 15000`, `pingTimeout: 20000`, limite `MAX_ROOMS = 500`, throttle de `120ms` em `game:syncDraft`, suporte a reconexão, espectadores e reacções em tempo real com rate limit.

## 6. Variáveis de Ambiente (Nomes Apenas — Zero Segredos)
- **Definidas no ambiente actual:** `NODE_ENV` (`development`), `PORT` (`3000`), `APP_URL`, `MULTI_INSTANCE` (`false`), `ADMIN_EMAIL` (`ulevoseg@gmail.com`), `SECONDARY_ADMIN_EMAILS` (`1`), `GEMINI_API_KEY` (presente).
- **Com aviso / pendentes:**
  - `SESSION_SECRET`: curta/placeholder/baixa entropia em dev (efémera 64-hex gerada em memória apenas em dev; produção falha fechada).
  - `UPSTASH_REDIS_URL`: ausente (`REDIS_URL` antiga da Aiven ignorada automaticamente).
  - `ADMIN_EMAIL` (`ulevoseg@gmail.com`) vs `firestore.rules` `isSuperAdmin()` (`fc1613246@gmail.com`).

## 7. Domínios & HTTPS Conhecidos (AI Studio)
- **Dev Preview:** `https://ais-dev-fstwz4s77kgcgcc4wtukoe-935480862452.europe-west2.run.app`
- **Shared URL:** `https://ais-pre-fstwz4s77kgcgcc4wtukoe-935480862452.europe-west2.run.app`
- **Domínio público customizado:** Não configurado no repositório (nenhum inventado).

## 8. Dependências & Auditoria (`npm audit --omit=dev`)
- **Críticas:** `0`
- **Altas:** `0`
- **Moderadas:** `4` (`vite-plugin-pwa` → `workbox-build` → `glob` → `minimatch`, tooling de build apenas — não executadas em runtime).
- **Aviso técnico:** `package.json` lista `vite-plugin-pwa@2.0.0` (compatível com Vite 8). Não foi efectuado downgrade incompatível.
- **Código obsoleto/pesado identificado (preservado):** `public/assets/aistudio/` (`2.1 MB` PNG de OG card + HTML estático legado) — agora excluído do precache do Service Worker.
