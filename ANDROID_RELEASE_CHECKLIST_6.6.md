# ULEVO STOP 6.6 — Protocolo de Teste Manual em Dispositivo Android Físico

**Estado:** `PENDENTE — NÃO EXECUTADO EM DISPOSITIVO FÍSICO`.
*(Os testes E2E em Playwright/Chromium cobrem responsividade `360px`/`390px`/`430px` e fluxos funcionais, mas **não** substituem a validação em telemóvel Android real.)*

## Dados do Teste
- **Dispositivo / Modelo:** ___________________________
- **Versão Android / Chrome:** _______________________
- **Versão da App:** `6.6.0`
- **Tipo de rede:** Wi-Fi / 4G / 3G fraco
- **Testado por / Data:** ____________________________

---

## 1. Login e Registo (Firebase Authentication)
- [ ] Abrir app em Chrome Android via HTTPS (URL publicado).
- [ ] Tocar em **Entrar** → autenticar com Google (`signInWithPopup`).
- [ ] Verificar que nome, avatar e perfil carregam sem erro de `auth/unauthorized-domain`.
- [ ] Fazer logout e voltar a entrar → confirmar preservação de XP, Moedas, inventário e histórico.

## 2. Instalação PWA & Layout Mobile
- [ ] Confirmar aviso / opção **Adicionar ao ecrã inicial** (manifest `standalone`, ícone maskable sem corte).
- [ ] Abrir app instalada em ecrã inteiro (verificar `safe-area` no topo e barra inferior).
- [ ] Validar `360px`, `390px` e `430px` (rotação/zoom desactivado): **zero scroll horizontal**, botões legíveis (`>= 44px`), teclado virtual não tapa o botão `STOP`.
- [ ] Testar temas claro e escuro (`Gold Ultra`, `Light Premium`, `Minimal Pro`).

## 3. Criação e Entrada em Salas
- [ ] Criar sala pública e sala privada; confirmar código gerado (ex.: `A7K9P2`).
- [ ] Entrar com segundo dispositivo pelo código e também pelo modo **Espectador**.
- [ ] Editar regras do lobby como anfitrião e confirmar sincronização imediata no segundo dispositivo.

## 4. Os 17 Modos de Jogo
Confirmar abertura, sorteio de letra, temporizador e pontuação em cada modo:
- [ ] Clássico (`classic`)
- [ ] Relâmpago (`lightning`)
- [ ] Sobrevivência (`survival`)
- [ ] Duelo (`duel`)
- [ ] Equipas (`team`)
- [ ] Torneio (`tournament`)
- [ ] Personalizado (`custom`)
- [ ] Treino Coach IA (`training`)
- [ ] Local / Passa & Joga (`local`)
- [ ] Campeonato Nacional (`national_championship`)
- [ ] Mundial (`world_cup`)
- [ ] Duelo Rápido (`quick_duel`)
- [ ] Desafio Diário (`daily_challenge`)
- [ ] Maratona (`marathon`)
- [ ] Mata-Mata (`knockout`)
- [ ] Sobrevivência Avançada (`advanced_survival`)
- [ ] Personalizado Avançado (`advanced_custom`)

## 5. Multiplayer, Microfone, Câmara & Reacções Sociais
- [ ] Iniciar partida com 2+ jogadores e 1 espectador.
- [ ] Testar ditado por voz e permissões de microfone/câmara (`camera=(self)`, `microphone=(self)`).
- [ ] Enviar reacções emoji (`🔥`, `👏`, `💡`, `👑` + painel expandido) e verificar animações suaves sem travamentos.
- [ ] Premir `STOP` (botão estável, sem saltar ao pulsar), votar na revisão e confirmar **Classificação Geral** + **Pedir Revanche**.

## 6. ULEVO Music Arena (Áudio Local)
- [ ] Abrir **Controlos de volume e vibração → Abrir ULEVO Music Arena**.
- [ ] Importar 1 ficheiro local (`MP3`, `WAV`, `OGG` ou `M4A`).
- [ ] Pré-visualizar faixa, ajustar volume e confirmar que a faixa continua em reprodução durante uma ronda sem quebrar os efeitos sonoros.
- [ ] Confirmar que o ficheiro permanece local (sem upload de rede).

## 7. Loja Prime & Economia Virtual
- [ ] Abrir **Loja Prime** e confirmar carregamento dos 12 artigos.
- [ ] Comprar item acessível com Moedas Ulevo ganhas (sem dinheiro real).
- [ ] Confirmar actualização imediata do **Inventário**, do saldo e do **Histórico de Transacções**.

## 8. Reconexão
- [ ] Durante uma ronda activa multiplayer, desligar Wi-Fi/dados por 5–10s e voltar a ligar.
- [ ] Confirmar reconexão automática à mesma sala preservando rascunho, letra e temporizador.
- [ ] Sair como anfitrião e confirmar transferência automática de anfitrião para outro jogador.

## 9. Rede Fraca (Throttling 3G / Latência Alta)
- [ ] Testar com dados móveis fracos / `Slow 3G`.
- [ ] Confirmar feedback visual de envio/reconexão sem duplicação de `STOP` nem perda de pontuação.
- [ ] Testar modo **Vs Bot IA** offline sem internet (fallback determinístico activo).

## 10. Encerramento, Reabertura & Memória
- [ ] Fechar completamente a app (swipe nas apps recentes) e reabrir.
- [ ] Confirmar persistência de tema, idioma, biblioteca local do Music Arena e sessão Firebase.
- [ ] Verificar em dispositivo Android de gama baixa (2–3 GB RAM) se o **modo leve / baixa energia** evita engasgos, aquecimento excessivo ou fecho inesperado (`OOM`).

## Evidências & Resultado
- **Bugs encontrados:** _________________________________
- **Capturas de ecrã anexadas:** Sim / Não
- **Aprovado em dispositivo físico?** Sim / Não
