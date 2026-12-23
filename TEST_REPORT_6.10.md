# TEST REPORT — ULEVO STOP 6.10.0 TITAN PRIME RC

**Data:** 2026-12-22 · **Node:** `v22.24.0`

## Resumo de Verificação Real
| Suite / Comando | Resultado | Notas |
|---|---|---|
| `compile_applet` (`vite build`) | **PASS** | Compilação concluída sem erros |
| `lint_applet` (`tsc --noEmit`) | **PASS** | 0 erros TypeScript |
| `npx eslint . --max-warnings=0 && npx eslint firestore.rules` | **PASS** | 0 erros, 0 avisos |
| `npm test` | **63/63 PASS** | `duration_ms=70822.9`, `0 fail`, `0 skipped` |
| `npm audit --omit=dev` | **PASS (0 Crit/High)** | `0 critical`, `0 high`, `4 moderate`, `0 low` |
| Firebase Emulator Suite | **N/A (NO_JAVA)** | CLI presente em `/usr/local/bin/firebase`, sem JVM no contentor |

## Benchmark Progressivo Multiplayer (`tests/multiplayerScale6.test.ts` — `[SCALE-6.10.0]`)
| Clientes | Salas | Ops | Avg (ms) | P95 (ms) | P99 (ms) | Max (ms) | RSS (MB) | Falhas | Reconnect |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 10 | 2 | 36 | 26.21 | 70.61 | 70.76 | 70.76 | 168.0 | 0 | `true` |
| 25 | 5 | 87 | 29.77 | 62.67 | 68.94 | 68.94 | 168.7 | 0 | `true` |
| 50 | 10 | 162 | 32.58 | 52.27 | 56.96 | 57.03 | 171.6 | 0 | `true` |
| 100 | 20 | 312 | 39.75 | 78.91 | 81.48 | 82.25 | 177.0 | 0 | `true` |
| 250 | 50 | 762 | 67.71 | 166.19 | 172.50 | 173.81 | 190.2 | 0 | `true` |

## Probes HTTP Live (`127.0.0.1:3000`)
- `GET /api/health` → **HTTP 200** (`version: "6.10.0"`, `syncMode: "single_instance_fallback"`, `aiConfigured: true`)
- `GET /api/health/live` → **HTTP 200** (`status: "alive"`, `version: "6.10.0"`)
- `GET /api/health/ready` → **HTTP 200** (`status: "ready"`, `version: "6.10.0"`)
- `GET /api/health/redis` → **HTTP 503** (honesto: `mode: "misconfigured"`, URL HTTP/REST detectada, `legacyAivenIgnored: true`)

## E2E Playwright (`tests/e2e/ulevo-e2e.spec.ts`)
- Execução completa: **8/9 PASS** (apenas seletor desatualizado `/Loja Prime 6\.9/i` nas linhas 393 e 425).
- Após atualização para `/Loja Prime 6\.10/i`: **1/1 PASS** (`9.1s`) — **9/9 cenários verificados**.
