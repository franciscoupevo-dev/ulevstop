# ULEVO_STOP_6.8_ROLLBACK_PLAN

## 1. Backup Disponível em Disco (Verificável)
Actualmente presente em `.runtime-state/`:
- `backup-ulevo-6.8-r2-pre-golive.tar.gz` (`10M`, `184` entradas, SHA-256: `1c41537d6c9aa5b4d43c4ba86ade3f4103c11341c4ac75e3883f2485df864d44`) — **snapshot completo da versão `6.8.0` (incluindo atalho Loja Prime e Painel da Arena com filtros temporais)**
*(Backups de sessões anteriores não constam no contentor efémero actual após reinício.)*

## 2. Gatilhos para Rollback
- Taxa anormal de erros `5xx` em `/api/health` ou falha de arranque em produção.
- Regressão crítica de login Firebase, multiplayer Socket.IO ou integridade de moedas/XP.
- Bloqueio de carregamento PWA após actualização do Service Worker.

## 3. Procedimento de Rollback Rápido (Código)
1. **Confirmar integridade do backup escolhido:**
   ```bash
   sha256sum .runtime-state/backup-ulevo-6.8-pre-golive.tar.gz
   ```
2. **Restaurar para uma directoria temporária para inspecção segura (nunca apagar `.runtime-state/`):**
   ```bash
   mkdir -p /tmp/ulevo-rollback
   tar -xzf .runtime-state/backup-ulevo-6.8-pre-golive.tar.gz -C /tmp/ulevo-rollback
   ```
3. **Aplicar os ficheiros restaurados** (preservando `.runtime-state/` e `node_modules/`), reconstruir e validar:
   ```bash
   npm run lint
   npm run build
   npm test
   ```
4. **Reiniciar o servidor** e confirmar `GET /api/health` (`HTTP 200`).

## 4. Rollback de Service Worker (Clientes em Cache)
- Como `server.ts` serve `sw.js`, `manifest.webmanifest` e `index.html` com `Cache-Control: no-cache, no-store, must-revalidate`, basta publicar o build anterior para que clientes com internet actualizem automaticamente via `skipWaiting()` + `cleanupOutdatedCaches()`.

## 5. Preservação de Dados
- Nenhum rollback de código altera documentos do Firestore ou ficheiros em `.runtime-state/server-state.json`.
- Em caso de alteração futura a `firestore.rules`, manter sempre uma cópia versionada antes de correr `DeployRules`.
