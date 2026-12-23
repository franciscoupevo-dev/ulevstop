# ULEVO STOP 6.7 — Checklist Final de Teste Físico em Dispositivo Android

**Estado:** `PENDENTE — NÃO EXECUTADO EM DISPOSITIVO FÍSICO`.
*(Validações automatizadas em Chromium/Playwright não substituem execução real em telemóvel Android.)*

> Substitui/complementa o `ANDROID_RELEASE_CHECKLIST_6.6.md` (mantido para histórico).

## Ficha do Dispositivo & Sessão
- **Marca / Modelo:** ____________________________
- **RAM / Chipset:** _____________________________ *(recomendado testar 1x gama baixa 2–3 GB RAM e 1x gama média/alta)*
- **Android / Versão Chrome:** ____________________
- **Versão do Servidor (`/api/health`):** `6.7.0`
- **Modo Servidor:** `single_instance_fallback` | `upstash_remote`
- **Rede Testada:** Wi-Fi / 4G / Slow 3G / Offline
- **Testador / Data:** ____________________________

---

## Critérios de Aprovação (Pass / Fail)
- **Zero crashes / fechos inesperados** (`OOM`, ecrã branco ou erro não tratado).
- **Zero overflow horizontal** em `360px`, `390px` e `430px`.
- **Zero perda de pontuação, moedas, XP ou rascunho** após reconexão.
- **Tempo de resposta perceptível** ao premir `STOP` e enviar reacções `< 500ms` em Wi-Fi/4G.

---

## Bloco 1 — Autenticação, Sessão & Permissões Admin
- [ ] Abrir URL HTTPS publicada no Chrome Android.
- [ ] Autenticar com Google (`signInWithPopup`) → perfil, XP, Moedas e Inventário carregam sem erro.
- [ ] Fazer logout e novo login → todos os dados persistem.
- [ ] Confirmar que conta normal **não** acede ao painel/endpoints Admin (`403`).
- [ ] Após decisão oficial sobre `super_admin`, confirmar acesso `200` apenas na conta aprovada.

## Bloco 2 — PWA, Ecrã & Teclado Virtual
- [ ] Instalar via **Adicionar ao ecrã inicial** (ícone `maskable` sem corte, modo `standalone`, cor de barra `#09090F`).
- [ ] Validar `safe-area` superior/inferior (sem sobreposição de notch ou gestos de navegação).
- [ ] Confirmar zero scroll horizontal em `360px`, `390px` e `430px`.
- [ ] Ao focar um campo de resposta com teclado virtual aberto: o input permanece visível e o botão `STOP` mantém-se acessível e estável (sem saltar).
- [ ] Alternar temas (`Gold Ultra`, `Light Premium`, `Minimal Pro`) e idiomas (`PT-AO`, `EN`, `FR`).

## Bloco 3 — Salas & Os 17 Modos Competitivos
- [ ] Criar sala pública e privada (código gerado), entrar com 2.º dispositivo e como **Espectador**.
- [ ] Editar regras do lobby e confirmar sincronização imediata.
- [ ] Confirmar arranque, sorteio de letra, temporizador e pontuação em todos os 17 modos:
  - [ ] Clássico · [ ] Relâmpago · [ ] Sobrevivência · [ ] Duelo · [ ] Equipas · [ ] Torneio
  - [ ] Personalizado · [ ] Treino Coach IA · [ ] Local (Passa & Joga) · [ ] Campeonato Nacional
  - [ ] Mundial · [ ] Duelo Rápido · [ ] Desafio Diário · [ ] Maratona · [ ] Mata-Mata
  - [ ] Sobrevivência Avançada · [ ] Personalizado Avançado

## Bloco 4 — Multiplayer em Tempo Real, Áudio/Vídeo & Reacções
- [ ] Partida completa com 2+ jogadores e 1 espectador: contagem → jogo → `STOP` → votação → classificação → **Pedir Revanche**.
- [ ] Testar ditado por voz, microfone e câmara (`Permissions-Policy: camera=(self), microphone=(self)`).
- [ ] Enviar reacções emoji (`🔥`, `👏`, `💡`, `👑` e barra expandida) sem travamentos.

## Bloco 5 — ULEVO Music Arena (Áudio Local)
- [ ] Abrir **Controlos de volume e vibração → Abrir ULEVO Music Arena**.
- [ ] Importar ficheiro local (`MP3`, `WAV`, `OGG` ou `M4A`), pré-visualizar e ajustar volume.
- [ ] Confirmar reprodução contínua durante uma ronda em coexistência com os efeitos sonoros e vibração.
- [ ] Confirmar que o ficheiro fica apenas local no dispositivo (IndexedDB).

## Bloco 6 — Loja Prime & Economia Virtual
- [ ] Confirmar 12 artigos visíveis na **Loja Prime**.
- [ ] Adquirir item com Moedas Ulevo (sem dinheiro real) e validar actualização de saldo, **Inventário** e **Histórico de Transacções**.

## Bloco 7 — Reconexão, Segundo Plano & Rede Fraca
- [ ] Durante uma ronda activa, desligar Wi-Fi/dados por 8–10s e religar → volta à mesma sala com letra, rascunho e temporizador.
- [ ] Minimizar a app por 15s (background tab) e regressar → interface e socket recuperam sem duplicar eventos.
- [ ] Sair como anfitrião → transferência automática de anfitrião para outro jogador.
- [ ] Testar em `Slow 3G` / sinal fraco → sem `STOP` duplicado nem perda de pontos.
- [ ] Testar **Vs Bot IA** em modo Avião (fallback determinístico offline).

## Bloco 8 — Memória, Bateria & Reabertura
- [ ] Forçar encerramento (swipe) e reabrir → sessão Firebase, tema, idioma e faixas do Music Arena mantidos.
- [ ] Em Android 2–3 GB RAM, activar modo leve/baixa energia e jogar 3 rondas seguidas sem aquecimento excessivo nem queda de FPS.

---

## Decisão Final (Go / No-Go Físico)
- **Bloqueios encontrados:** ____________________________
- **Capturas / vídeo anexados:** Sim / Não
- **Resultado:** `[ ] APROVADO`  |  `[ ] REPROVADO`  |  `[x] PENDENTE (sem dispositivo real)`
