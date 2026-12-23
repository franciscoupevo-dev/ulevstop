# ANDROID CHECKLIST — ULEVO STOP 6.10.0

Complementa `ULEVO_STOP_6.8_ANDROID_CHECKLIST.md` para foco em Android económico e internet fraca.

## Validado em Web/PWA (6.10.0)
- [x] Responsividade sem overflow horizontal (`320`, `360`, `390`, `430`, `768px` e desktop).
- [x] `prefers-reduced-motion` e guarda `data-low-power` para animações do hero badge e partículas.
- [x] Polling adaptativo para ligações fracas / `saveData` em `MultiplayerArena`.
- [x] Fallback determinístico do Kamba Bot quando offline ou sem chave Gemini.
- [x] Áudio/háptica com controlo independente de música, SFX e vibração.
- [x] Todos os 17 modos, Loja Prime (12 itens) e Music Arena funcionais em mobile.

## Pendente para ANDROID RELEASE READY (Requer Dispositivo Real / Assinatura)
- [ ] Build assinado Android (Capacitor/TWA ou APK/AAB) com keystore fora do repositório.
- [ ] Teste físico em Android económico (2–3 GB RAM, 3G/4G instável, background/resume).
- [ ] Verificação de WebView/Chrome real para notificações push, áudio contínuo e vibração.
- [ ] Submissão e revisão Google Play Store (ícones adaptativos, política de privacidade, data safety).
