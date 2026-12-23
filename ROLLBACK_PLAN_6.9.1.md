# ROLLBACK PLAN — ULEVO STOP 6.9.1

## 1. Backups Verificados (`.runtime-state/`)
- Pré-6.9.1: `.runtime-state/backup-ulevo-pre-6.9.1.tar.gz` (`5ea0f0a59ad48366f08b33513be290937f42f2f3da1a0a0345c2d812e77c25ca`)
- 6.9 PRIME MASTER final: `.runtime-state/backup-ulevo-6.9-master-final.tar.gz` (`07b205d3331831c665d9be69b024011a5d9dbd5d1df6eda00edd05b0ece7bf96`)
- Pré-6.9: `.runtime-state/backup-ulevo-pre-6.9.tar.gz` (`22d8b3d9ce8277d65cb3f5587468112e7cfcc4934f7cb06c5406dabead103aed`)
- Final 6.9.1: `.runtime-state/backup-ulevo-6.9.1-final.tar.gz` (SHA-256 reportado na entrega final)

## 2. Procedimento de Rollback Seguro
1. No Render / Railway / Cloud Run, reverter para o deploy anterior estável (zero perda de dados no Cloud Firestore).
2. Para restaurar localmente a partir do arquivo de backup:
   ```bash
   sha256sum .runtime-state/backup-ulevo-pre-6.9.1.tar.gz
   tar -tzf .runtime-state/backup-ulevo-pre-6.9.1.tar.gz > /dev/null
   mkdir -p /tmp/ulevo-rollback-691 && tar -xzf .runtime-state/backup-ulevo-pre-6.9.1.tar.gz -C /tmp/ulevo-rollback-691
   ```
3. Reinstalar e validar antes de subir:
   ```bash
   npm ci --legacy-peer-deps && npm run lint && npm run build && npm test
   ```
4. Os índices Firestore adicionados são estritamente aditivos e `firestore.rules` preserva integralmente as contas, XP, moedas e o Super Admin `franciscoupevo@gmail.com`.
