# ULEVO STOP — Viral Ultra Prime 2.0

> **Pensa rápido. Responde certo. Domina o jogo.**

Plataforma competitiva de palavras multiplayer nascida em Angola para o mundo, evoluída directamente a partir do projecto original `ULEVO_STOP_ULTRA_PRIME.html` e da capa oficial da marca (preservados em `/public/assets/aistudio/`).

## Arquitectura Técnica 2.0
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 (Tema Claro & Escuro, 4 paletas visuais: Obsidiana & Ouro, Luz Marfim, Baía de Luanda e Púrpura Imperial, Modo Compacto) + Lucide Icons + `React.lazy`.
- **Backend & Multiplayer em Tempo Real**: Node.js + Express + Socket.IO (`RoomManager` autoritativo com 15 modos online, Modo Espectador, persistência de salas e recuperação de temporizadores entre reinícios via `ServerStateStore` em disco ou `REDIS_URL`, adaptador `@socket.io/redis-adapter` opcional e bloqueio explícito de arranque multi-instância inseguro sem Redis).
- **Motor Anti-Cheat & Integridade**:
  - Partidas multiplayer e sessões solo/treino autenticadas (`/api/solo/start`, `/api/solo/turn`, `/api/solo/finish`) têm pontuação e vencedor calculados exclusivamente no servidor.
  - `POST /api/matches/attest` exige `matchId` válido e participante real não-espectador, ignora quaisquer pontuações/vitórias forjadas pelo cliente, impede repetição (`HTTP 409`) e assina o atestado com `SESSION_SECRET` persistente (obrigatória em produção >= 32 chars).
  - Na Cloud Firestore, `firestore.rules` exige escrita atómica (`writeBatch`) de `/match_claims/{matchId}_{uid}` em simultâneo com `/public_profiles/{uid}` (`existsAfter`/`getAfter`), bloqueando inflação arbitrária de XP ou vitórias.
- **RBAC Administrativo Não-Circular**:
  - Níveis estritos: `super_admin` (`ADMIN_EMAIL`), `admin` e `moderator`, verificados por JWT Firebase no servidor (`firebase-admin/auth` + `Identity Toolkit`) via `/api/admin/me` e `/api/admin/roles`.
  - Delegação e revogação de funções secundárias no backend e em `/admins/{uid}` reservadas exclusivamente ao `super_admin`.
- **Gemini Ultra Coach IA (`/api/ai/*`)**: `@google/genai` exclusivamente no backend (`src/server/aiEngine.ts`) com cache LRU+TTL (`200` entradas), deduplicação de pedidos concorrentes, backoff exponencial + fallback automático (`gemini-3.5-flash-lite`) contra 429/503.
- **Segurança HTTP / CORS / Exportação**: Política CORS restrita a origens autorizadas (`HTTP 403` fora da lista), cabeçalhos base de segurança compatíveis com iframe e `/api/project-zip` limpo sem `.env*`, `.runtime-state/` ou chaves.
- **Firebase & PWA**: 17 colecções documentadas em `firebase-blueprint.json`, `firebase.json`, `.firebaserc`, `firestore.indexes.json`, manifesto PWA e ícones Android.

## Os 17 Modos Funcionais + Espectador
### 9 Modos Originais Preservados
1. **Clássico** · 2. **Relâmpago** · 3. **Sobrevivência** · 4. **Duelo 1v1** · 5. **Equipas** · 6. **Torneio** · 7. **Personalizado** · 8. **Treino Solo IA** · 9. **Local (Mesmo Telemóvel)**

### 8 Novos Modos 2.0 + Espectador
10. **Campeonato Nacional** · 11. **Mundial** · 12. **Duelo Rápido** · 13. **Desafio Diário** · 14. **Maratona** · 15. **Eliminatória (Knockout)** · 16. **Sobrevivência Avançada** · 17. **Personalizado Avançado** + **Modo Espectador**

## Configurar Secrets & Publicação
1. Em **Settings > Secrets** no ambiente publicado do AI Studio, define:
   - `GEMINI_API_KEY`: chave válida da API Google Gemini.
   - `APP_URL`: endereço público HTTPS da aplicação publicada.
   - `SESSION_SECRET`: segredo aleatório persistente com pelo menos 32 caracteres (obrigatório quando `NODE_ENV=production`).
   - Opcional para escala horizontal: `REDIS_URL` (necessário se `MULTI_INSTANCE=true` ou `WEB_CONCURRENCY > 1`).
2. **Índices Firestore**: as `firestore.rules` foram publicadas via `DeployRules`. Para publicar todos os índices compostos na nuvem:
   ```bash
   firebase deploy --only firestore:indexes
   ```

## Scripts & Verificação
```bash
npm run dev                  # Express + Socket.IO + Vite na porta 3000
npm run lint                 # TypeScript (tsc --noEmit)
npm run test                 # Testes API, anti-cheat, CORS, RBAC, multiplayer e regras Firestore
npx eslint firestore.rules   # Validação estática das regras Firestore
npm run build                # Build de produção Vite + PWA
```
