# ULEVO_STOP_6.8_ANDROID_CHECKLIST

> **Estado Actual (Launch Engine 10.0 — 2026-12-22):**
> - **APK / AAB:** **NÃO CRIADO.** Este ambiente web não inclui Capacitor, Gradle nem Android SDK.
> - **ANDROID RELEASE READY:** **PENDENTE** (sem ficheiro APK/AAB assinado e sem execução em dispositivo físico Android).
> - **PWA Instalável:** **PRONTA NO BUILD** (`dist/manifest.webmanifest`, `dist/sw.js` sem intercepção de `googleapis.com`, ícones `ULEVO STOP` em `public/`, modo `standalone`, orientação `portrait`, splash/theme `#09090F`, botões de instalação na Home e Perfil).

## Como Gerar APK / AAB Fora Deste Ambiente (TWA ou Capacitor)
Para publicação na Google Play Store mantendo toda a lógica online + Socket.IO + PWA:
1. **Opção recomendada (TWA / Bubblewrap):** depois de publicar o URL HTTPS oficial e confirmar `assetlinks.json`, correr `npx @bubblewrap/cli init --manifest https://<URL_PUBLICO>/manifest.webmanifest` e `npx @bubblewrap/cli build` num computador com Android SDK / JDK 17.
2. **Opção alternativa (Capacitor):** num ambiente local com Android Studio/SDK, inicializar `npx cap init "ULEVO STOP" com.estudioulevo.stop --web-dir dist`, adicionar `npx cap add android`, configurar `server.url` para o URL HTTPS oficial e assinar o `.aab` para a Play Console.
3. Confirmar identidade visual: nome `ULEVO STOP`, ícones em `public/` sem corte, cor de fundo/splash `#09090F`, orientação `portrait`, modo `standalone`.

## Dados do Teste Físico
- **Dispositivo / Modelo:** ___________________
- **Versão Android / Chrome:** ___________________
- **Tipo de Rede (4G / 3G / Wi-Fi):** ___________________
- **Data / Testador:** ___________________
- **URL testado:** ___________________

## Checklist Passo a Passo
| # | Teste | Critério de Aprovação | Estado (Pass / Fail) |
| --- | --- | --- | --- |
| 1 | Splash & Carregamento inicial | Splash `ULEVO STOP` aparece de imediato sem ecrã preto prolongado; Home carrega em <= 5s em 4G/Wi-Fi. | [ ] |
| 2 | Instalação PWA (Home + Perfil) | Botão **Instalar App** na Home e cartão **Instalar Aplicativo no Telemóvel** no Perfil disparam o pedido nativo no Chrome ou abrem o guia Android/iOS com **Copiar Link da App**. | [ ] |
| 3 | Abertura em modo `standalone` | Abre sem barra de endereço do browser, ícone `ULEVO STOP` sem corte e os botões de instalação desaparecem automaticamente. | [ ] |
| 4 | Layout sem overflow (`360px`+) | Cabeçalho (incluindo atalho rápido Loja Prime), Painel da Arena, cards dos 17 modos e barra inferior sem scroll horizontal. | [ ] |
| 5 | Login, Registo & Logout Google | Popup/redirect concluem, perfil e saldo sincronizam com Firestore e logout limpa sessão. | [ ] |
| 6 | Firestore & Modo Offline | Online sem erros `code=unavailable` persistentes; desligar dados mostra aviso âmbar e permite jogar **Modo Local** e **Bot IA** sem erro. | [ ] |
| 7 | Os 17 Modos de Jogo | Abrir e validar arranque/regras dos 17 modos sem ecrã branco nem erro de consola. | [ ] |
| 8 | Kamba Bot & Loja Prime | Bot IA responde com personalidades e memória por partida; Loja Prime lista itens, inventário e histórico sem overflow. | [ ] |
| 9 | Criar e Entrar na Sala Multiplayer | Cria sala com código partilhável; 2º dispositivo entra pelo código e vê participantes em tempo real. | [ ] |
| 10 | Partida Completa + STOP | Ronda arranca, escrita fluida com teclado virtual aberto, botão **STOP** responde ao primeiro toque sem deslocar. | [ ] |
| 11 | Áudio, Vibração & Music Arena | Efeitos sonoros, controlos de volume e haptics funcionam; música local carrega via IndexedDB; emojis flutuantes animam sem travar. | [ ] |
| 12 | Pontuação & Resultados | Resultados coincidem em ambos os dispositivos; sem duplicação de XP/moedas. | [ ] |
| 13 | Reconexão após queda de rede | Alternar modo avião por 5–10s recupera a sala/estado automaticamente. | [ ] |
| 14 | Redis Remoto (quando activo) | Confirmar `/api/health/redis` HTTP `200` com `syncMode: "upstash_remote"` após configurar `UPSTASH_REDIS_URL` nos Secrets. | [ ] |
| 15 | Actualização segura de SW | Nova versão mostra banner de actualização e recarrega sem ficar presa em versão antiga. | [ ] |
| 16 | Memória & Bateria | 15 minutos de jogo sem crash, freeze ou aquecimento anormal. | [ ] |

## Decisão Final (Go / No-Go)
- [ ] **GO** — Todos os itens críticos (1–13) aprovados.
- [ ] **NO-GO** — Registar falhas encontradas e corrigir antes do anúncio público.
