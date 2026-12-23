# MULTIPLAYER BENCHMARK — ULEVO STOP 6.9.1

**Data:** 2026-12-22  
**Comando:** `npm test` (`tests/multiplayerScale6.test.ts`, servidor Express + Socket.IO local efémero em Linux, Node `v22.24.0`)

## Resultados Reais Progressivos (10 → 250 Clientes)

| Clientes | Salas | Operações | Média | P95 | P99 | Máx | RSS | Heap | CPU | Falhas | Reconexão |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 10 | 2 | 36 | `43.56ms` | `141.46ms` | `141.59ms` | `141.59ms` | `173.0MB` | `34.9MB` | `210ms` | `0` | `true` |
| 25 | 5 | 87 | `26.27ms` | `49.16ms` | `50.80ms` | `50.80ms` | `174.1MB` | `37.8MB` | `220ms` | `0` | `true` |
| 50 | 10 | 162 | `35.05ms` | `51.58ms` | `52.35ms` | `52.49ms` | `176.3MB` | `37.4MB` | `270ms` | `0` | `true` |
| 100 | 20 | 312 | `35.41ms` | `60.22ms` | `61.98ms` | `62.93ms` | `181.8MB` | `43.1MB` | `420ms` | `0` | `true` |
| 250 | 50 | 762 | `81.46ms` | `197.89ms` | `201.97ms` | `203.27ms` | `193.6MB` | `40.5MB` | `1160ms` | `0` | `true` |

## Notas de Engenharia e Limitações Honestas
- Também validados em `npm test`: tempestade simultânea de `STOP` em 12 salas / 24 clientes, persistência/recuperação após reinício, throttling de `120ms` em `game:syncDraft`, limite `MAX_ROOMS = 500`, rejeição de `STOP` tardio e teste TLS `rediss://` local entre 2 instâncias com Socket.IO Redis Adapter.
- **Limitação:** este benchmark foi executado em loopback local (`127.0.0.1`), **não** substitui testes distribuídos em produção com Upstash Redis remoto real (`rediss://`) e latência móvel de rede real.
