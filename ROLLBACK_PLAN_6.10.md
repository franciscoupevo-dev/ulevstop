# ROLLBACK PLAN — ULEVO STOP 6.10.0

## Backups Locais Preservados (`.runtime-state/`, excluídos do ZIP)
- **Pré-6.10:** `.runtime-state/backup-ulevo-pre-6.10.tar.gz`  
  SHA-256: `9864b733fd3fd3abe5ff510558ee1f28b71df4832edf840cd88643b92f9fc7a5`
- **Final 6.9.1:** `.runtime-state/backup-ulevo-6.9.1-final.tar.gz`  
  SHA-256: `de118a7ab0330682ebd30c9b9a2c439e63ba06044d17d53cb130fbb020c20cc5`

## Procedimento de Rollback Seguro
1. **Código da aplicação:** restaurar `backup-ulevo-pre-6.10.tar.gz` em diretório limpo, executar `npm ci && npm run build && npm test`, e só então substituir o serviço ativo.
2. **Deploy Render:** usar *Rollback to previous deploy* no painel Render (preserva variáveis de ambiente e não apaga dados no Firestore).
3. **Firestore Rules / Indexes:** nenhuma alteração foi publicada externamente na 6.10.0 sem autorização. Caso venham a ser publicadas e precisem de rollback, restaurar a versão anterior de `firestore.rules` a partir do histórico da consola Firebase.
4. **Dados de utilizadores:** zero migrações destrutivas na 6.10.0 — contas, XP, moedas, cosméticos e histórico permanecem integralmente compatíveis entre `6.9.1` e `6.10.0`.
