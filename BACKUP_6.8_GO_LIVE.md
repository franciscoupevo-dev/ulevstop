# BACKUP_6.8_GO_LIVE — ULEVO STOP

- **Data/Hora (UTC):** 2026-12-19
- **Estúdio:** ESTÚDIO ULEVO
- **Versão actual:** `6.8.0` (FINAL GO-LIVE — Classificação: `B. READY FOR SINGLE-INSTANCE RELEASE`)

## Backup Verificado Actual (Incluindo Loja Prime Shortcut + Painel da Arena)
- **Ficheiro:** `.runtime-state/backup-ulevo-6.8-r2-pre-golive.tar.gz`
- **Tamanho:** `10M`
- **Entradas no arquivo:** `184` ficheiros
- **SHA-256:** `1c41537d6c9aa5b4d43c4ba86ade3f4103c11341c4ac75e3883f2485df864d44`
- **Exclusões aplicadas:** `node_modules`, `.git`, `dist`, `test-results`, `.runtime-state` (evita recursão e ficheiros efémeros).

## Nota Honesta sobre Backups Anteriores
- Após reinício do contentor efémero em `2026-12-19`, os arquivos anteriores em `.runtime-state/` (`6.5`, `6.6`, `6.7`, `6.8`) não estavam presentes no disco actual. Apenas `backup-ulevo-6.8-r2-pre-golive.tar.gz` reside actualmente em `.runtime-state/` e foi verificado agora.

## Como Verificar a Integridade
```bash
sha256sum .runtime-state/backup-ulevo-6.8-r2-pre-golive.tar.gz
tar -tzf .runtime-state/backup-ulevo-6.8-r2-pre-golive.tar.gz | wc -l
```

## Dados e Ficheiros Não Alterados
- `firestore.rules` (preservado — conflito de `ADMIN_EMAIL` aguarda confirmação explícita do proprietário)
- `firebase-applet-config.json` / `.firebaserc` / `firebase.json`
- `metadata.json`
- `package.json` (zero downgrades ou alterações de dependências)
