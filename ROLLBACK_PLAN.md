# ROLLBACK PLAN — ULEVO STOP 6.9 PRIME MASTER

**Objetivo:** reverter rapidamente a aplicação para um estado anterior verificado sem perder dados de utilizadores no Cloud Firestore.

## 1. Backups Disponíveis (`.runtime-state/`)
- Pré-6.9 PRIME MASTER: `.runtime-state/backup-ulevo-pre-6.9-master.tar.gz` (`7b3d66e6507c4f99eb2852d6c68a830b9585d8c9cba473237ab57e5a51fdb862`)
- Pré-6.9: `.runtime-state/backup-ulevo-pre-6.9.tar.gz` (`22d8b3d9ce8277d65cb3f5587468112e7cfcc4934f7cb06c5406dabead103aed`)
- 6.9 final: `.runtime-state/backup-ulevo-6.9-final.tar.gz` (`62d9dd5c9cdbb9d91aa3bfb38a2d099f4d2e4138fe60624183eb0c563a90912e`)
- 6.9 PRIME MASTER final: `.runtime-state/backup-ulevo-6.9-master-final.tar.gz` (checksum registado na entrega)

*Nota:* nenhum backup inclui `.env*`, tokens, chaves privadas ou dados privados do Firestore.

## 2. Verificar Integridade Antes do Rollback
```bash
sha256sum .runtime-state/backup-ulevo-pre-6.9-master.tar.gz
tar -tzf .runtime-state/backup-ulevo-pre-6.9-master.tar.gz > /dev/null
```

## 3. Procedimento Seguro de Rollback
1. **No Render / Railway / Cloud Run:** usar a opção **Rollback / Redeploy** para o commit/imagem anterior estável.
2. **A partir do backup local (num diretório isolado primeiro):**
   ```bash
   mkdir -p /tmp/ulevo-rollback
   tar -xzf .runtime-state/backup-ulevo-pre-6.9-master.tar.gz -C /tmp/ulevo-rollback
   ```
3. Reinstalar e validar antes de substituir produção:
   ```bash
   npm ci --legacy-peer-deps && npm run lint && npm run build && npm test
   ```
4. **Regras & Índices Firestore:** os 5 novos índices em `firestore.indexes.json` são estritamente aditivos (não destrutivos) e podem permanecer ativos com segurança em caso de rollback de código. As regras `firestore.rules` mantêm `franciscoupevo@gmail.com` como Super Admin oficial.
5. **Confirmar recuperação:** verificar `GET /api/health` (`200`), login Google/Firebase, Loja Prime e entrada numa sala multiplayer.
