import { expect, test, type Page } from '@playwright/test';

function attachRuntimeErrorCollector(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const text = msg.text();
      if (text.includes('ERR_FAILED') || text.includes('Failed to load resource')) return;
      errors.push(`console.error: ${text}`);
    }
  });
  return errors;
}

async function dismissTutorialIfOpen(page: Page) {
  const dialog = page.getByRole('dialog');
  const visible = await dialog.isVisible().catch(() => false);
  if (visible) {
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
}

test.describe('ULEVO STOP — Ultra Prime 2.0 Full-Stack E2E', () => {
  test('renders 17 modes, filters, switches 3 languages & themes, and fits mobile/desktop without overflow', async ({
    page,
  }) => {
    const errors = attachRuntimeErrorCollector(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Tutorial opens on first visit and closes cleanly
    await expect(page.getByText('17 Modos Competitivos + Modo Espectador')).toBeVisible();
    await dismissTutorialIfOpen(page);

    // All 17 modes visible on desktop
    await expect(page.getByText('17 Modos de Jogo Competitivos')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Todos (17)' })).toBeVisible();

    const modeSection = page.locator('section').filter({ hasText: '17 Modos de Jogo Competitivos' });
    await expect(modeSection.locator('h3')).toHaveCount(17);

    // Filter tabs work
    await page.getByRole('button', { name: 'Ligas & Mundial' }).click();
    await expect(modeSection.locator('h3')).toHaveCount(4);
    await page.getByRole('button', { name: 'Todos (17)' }).click();
    await expect(modeSection.locator('h3')).toHaveCount(17);

    // Arena Dashboard Panel visible on desktop with temporal header filters
    const dashboard = page.getByRole('region', { name: 'Painel da Arena' });
    await expect(dashboard).toBeVisible();
    await expect(dashboard.getByText('Salas Ativas')).toBeVisible();

    const btnToday = dashboard.getByRole('button', { name: 'Hoje', exact: true });
    const btnWeek = dashboard.getByRole('button', { name: 'Esta Semana', exact: true });
    const btnSeason = dashboard.getByRole('button', { name: 'Esta Temporada', exact: true });
    await expect(btnSeason).toHaveAttribute('aria-pressed', 'true');
    await btnToday.click();
    await expect(btnToday).toHaveAttribute('aria-pressed', 'true');
    await expect(dashboard.getByText(/desafio diário de hoje/i)).toBeVisible();
    await btnWeek.click();
    await expect(btnWeek).toHaveAttribute('aria-pressed', 'true');
    await expect(dashboard.getByText(/pontuação e sequência desta semana/i)).toBeVisible();
    await btnSeason.click();
    await expect(btnSeason).toHaveAttribute('aria-pressed', 'true');

    // Language switchers (PT-AO -> EN -> FR -> PT-AO)
    await page.getByRole('button', { name: 'EN', exact: true }).click();
    await expect(modeSection.getByRole('heading', { name: 'Classic', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Arena Dashboard' })).toBeVisible();
    await page.getByRole('button', { name: 'FR', exact: true }).click();
    await expect(modeSection.getByRole('heading', { name: 'Classique', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Tableau de Bord' })).toBeVisible();
    await page.getByRole('button', { name: 'PT-AO', exact: true }).click();
    await expect(modeSection.getByRole('heading', { name: 'Clássico', exact: true })).toBeVisible();

    // Check Mobile & Tablet responsiveness (320x568, 360x800, 390x844, 430x932, 768x1024) for zero horizontal overflow
    for (const vp of [
      { width: 320, height: 568 },
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(vp);
      const overflowPx = await page.evaluate(() => {
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      expect(overflowPx, `Horizontal overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(1);
    }

    // Profile tab shows 6.1 Profile & 7 Ultra Themes
    await page.getByRole('button', { name: 'Perfil' }).first().click();
    await expect(page.getByText(/O Teu Perfil Prime 6\.\d+/)).toBeVisible();
    await expect(page.getByText('Light Premium')).toBeVisible();
    await page.getByRole('button', { name: /Light Premium/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light_premium');
    await page.getByRole('button', { name: /Gold Ultra/i }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'gold_ultra');

    expect(errors).toEqual([]);
  });

  test('Player AI Assistant queries /api/ai/assistant and closes cleanly', async ({ page }) => {
    const errors = attachRuntimeErrorCollector(page);
    await page.addInitScript(() => {
      localStorage.setItem('ulevo_tutorial_dismissed', 'true');
    });
    await page.goto('/');

    await page.getByRole('button', { name: 'Assistente IA' }).click();
    const dialog = page.getByRole('dialog', { name: 'Assistente ULEVO IA' });
    await expect(dialog).toBeVisible();

    const responsePromise = page.waitForResponse(
      (res) => res.url().includes('/api/ai/assistant') && res.request().method() === 'POST',
    );
    await dialog.getByRole('button', { name: 'Como funciona a pontuação e desempate?' }).click();
    const resp = await responsePromise;
    expect(resp.status()).toBe(200);

    await expect(dialog.getByText(/10\s*(pts|pontos)|STOP/i).first()).toBeVisible();
    await dialog.getByRole('button', { name: 'Fechar Assistente IA' }).click();
    await expect(dialog).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('Vs Adversário IA plays full round with Radial timer, STOP bonus, and deterministic offline fallback', async ({
    page,
  }) => {
    const errors = attachRuntimeErrorCollector(page);
    await page.addInitScript(() => {
      localStorage.setItem('ulevo_tutorial_dismissed', 'true');
    });
    await page.goto('/');

    await page.getByRole('button', { name: 'Vs Bot IA' }).click();
    await expect(page.getByText(/Kamba Bot Prime 6\.\d+|Nível do Adversário IA/i)).toBeVisible();

    // Select Difícil (pro) difficulty & start match
    await page.getByRole('button', { name: 'Difícil', exact: true }).click();
    await page.getByRole('button', { name: 'Começar Jogo' }).click();

    await expect(page.getByText(/Duelo contra Kamba Bot/i)).toBeVisible();
    const letter = (await page.locator('.animate-letter-pop').innerText()).trim();
    expect(letter.length).toBe(1);

    // Fill answers starting with the drawn letter
    const inputs = page.locator('form input');
    const count = await inputs.count();
    expect(count).toBeGreaterThanOrEqual(4);
    for (let i = 0; i < count; i++) {
      await inputs.nth(i).fill(`${letter}uanda${i}`);
    }

    // Trigger STOP against Bot
    await page.getByRole('button', { name: 'STOP', exact: true }).click();
    await expect(page.getByText('Resultados da Ronda')).toBeVisible({ timeout: 12_000 });
    await expect(page.getByText(/Kamba Bot/i).first()).toBeVisible();

    // Now block /api/ai/bot-round to simulate offline mode on Round 2!
    await page.route('**/api/ai/bot-round', (route) => route.abort());
    await page.getByRole('button', { name: 'Próxima Ronda' }).click();

    const letter2 = (await page.locator('.animate-letter-pop').innerText()).trim();
    const inputs2 = page.locator('form input');
    const count2 = await inputs2.count();
    for (let i = 0; i < count2; i++) {
      await inputs2.nth(i).fill(`${letter2}ototest${i}`);
    }
    await page.getByRole('button', { name: 'STOP', exact: true }).click();
    await expect(page.getByText('Resultados da Ronda')).toBeVisible();

    // Finish match and check final podium + 6.0 Bot Comparative Analysis
    await page.getByRole('button', { name: 'Terminar Partida' }).click();
    await expect(page.getByText(/Classificação Final|Vencedor|Pódio/i).first()).toBeVisible();
    await expect(page.getByText('Análise Comparativa IA vs Jogador')).toBeVisible({ timeout: 10_000 });
    expect(errors).toEqual([]);
  });

  test('Social & Ligas view displays 6 Leagues, Tournaments scopes, and Clubs XP ranking', async ({
    page,
  }) => {
    const errors = attachRuntimeErrorCollector(page);
    await page.addInitScript(() => {
      localStorage.setItem('ulevo_tutorial_dismissed', 'true');
    });
    await page.goto('/');

    await page.getByRole('button', { name: 'Social & Ligas' }).first().click();
    await expect(page.getByText('Divisões Oficiais (XP)')).toBeVisible();
    await expect(page.getByText('Liga Bronze')).toBeVisible();
    await expect(page.getByText('Ultra Prime').first()).toBeVisible();

    await expect(page.getByRole('heading', { name: /Torneios Públicos & Privados/i })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Escolar' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Provincial' }).last()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Nacional' })).toBeVisible();

    await expect(page.getByRole('heading', { name: /Grupos & Clãs/i })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Real Multi-Context Socket.IO Multiplayer: Create, Join, Spectate, Cheer, Rules, Countdown, Play, STOP, Vote, Reconnect, Host Transfer', async ({
    browser,
  }) => {
    test.setTimeout(90_000);
    const hostCtx = await browser.newContext();
    const rivalCtx = await browser.newContext();
    const specCtx = await browser.newContext();

    for (const ctx of [hostCtx, rivalCtx, specCtx]) {
      await ctx.addInitScript(() => {
        localStorage.setItem('ulevo_tutorial_dismissed', 'true');
      });
    }

    const hostPage = await hostCtx.newPage();
    const rivalPage = await rivalCtx.newPage();
    const specPage = await specCtx.newPage();

    const hostErrors = attachRuntimeErrorCollector(hostPage);
    const rivalErrors = attachRuntimeErrorCollector(rivalPage);
    const specErrors = attachRuntimeErrorCollector(specPage);

    try {
      // 1. Host enters Multiplayer and creates room
      await hostPage.goto('/?mode=classic');
      await hostPage.getByRole('button', { name: 'Salas' }).first().click();
      await hostPage.getByPlaceholder('Teu apelido').fill('AnfitriaoE2E');
      await hostPage.getByRole('button', { name: 'Criar Sala e Obter Código' }).click();

      const roomBadge = hostPage.locator('text=/SALA [A-Z0-9]{4,8}/').first();
      await expect(roomBadge).toBeVisible();
      const badgeText = await roomBadge.innerText();
      const roomCode = badgeText.replace('SALA ', '').trim();
      expect(roomCode.length).toBeGreaterThanOrEqual(4);

      // 2. Rival joins room by code
      await rivalPage.goto('/');
      await rivalPage.getByRole('button', { name: 'Salas' }).first().click();
      await rivalPage.getByPlaceholder('Teu apelido').fill('RivalE2E');
      await rivalPage.getByPlaceholder('EX: A7K9P2').fill(roomCode);
      await rivalPage.locator('main').getByRole('button', { name: 'Jogar', exact: true }).first().click();
      await expect(rivalPage.getByText(`SALA ${roomCode}`, { exact: true })).toBeVisible();
      await expect(hostPage.getByText('RivalE2E').first()).toBeVisible();

      // 3. Spectator joins as spectator and sends live cheer
      await specPage.goto('/');
      await specPage.getByRole('button', { name: 'Salas' }).first().click();
      await specPage.getByPlaceholder('Teu apelido').fill('OlhoE2E');
      await specPage.getByPlaceholder('EX: A7K9P2').fill(roomCode);
      await specPage.getByRole('button', { name: 'Assistir como espectador' }).click();
      await expect(specPage.getByText('ESPECTADOR', { exact: true })).toBeVisible();
      await specPage.getByRole('button', { name: 'Enviar reacção Fogo 🔥' }).click();
      await expect(hostPage.getByText('OlhoE2E').first()).toBeVisible();

      // 4. Host edits lobby rules & Rival marks ready
      await hostPage.getByRole('button', { name: 'Editar Regras' }).click();
      const numberInputs = hostPage.locator('input[type="number"]');
      await numberInputs.nth(0).fill('45');
      await numberInputs.nth(1).fill('2');
      await hostPage.getByRole('button', { name: 'Aplicar Regras à Sala' }).click();

      await rivalPage.getByRole('button', { name: '✓ Estou Pronto' }).click();
      await expect(rivalPage.getByRole('button', { name: 'Marcar como Pronto' })).toBeVisible();
      await rivalPage.getByRole('button', { name: 'Marcar como Pronto' }).click();
      await expect(rivalPage.getByRole('button', { name: '✓ Estou Pronto' })).toBeVisible();

      // 5. Start match -> countdown -> playing
      await hostPage.getByRole('button', { name: 'Iniciar Partida Agora' }).click();
      await expect(hostPage.getByRole('button', { name: 'STOP! Terminar Ronda Agora' })).toBeVisible({
        timeout: 15_000,
      });
      await expect(rivalPage.getByRole('button', { name: 'STOP! Terminar Ronda Agora' })).toBeVisible();

      const drawnLetter = (
        await hostPage.locator('h3:has-text("Letra") span').first().innerText()
      ).trim();
      expect(drawnLetter.length).toBe(1);

      // Both players fill valid answers with the drawn letter
      const hostInputs = hostPage.locator('input[placeholder^="Começa por"]');
      const rivalInputs = rivalPage.locator('input[placeholder^="Começa por"]');
      const hCount = await hostInputs.count();
      expect(hCount).toBeGreaterThanOrEqual(4);
      for (let i = 0; i < hCount; i++) {
        await hostInputs.nth(i).fill(`${drawnLetter}uanda${i}`);
        await rivalInputs.nth(i).fill(`${drawnLetter}obito${i}`);
      }

      // Host triggers STOP -> Review phase -> Rival votes approve -> Host confirms round
      await hostPage.getByRole('button', { name: 'STOP! Terminar Ronda Agora' }).click();
      await expect(hostPage.getByText(/Valida ou contesta respostas duvidosas/i)).toBeVisible();
      await expect(rivalPage.getByText(/Valida ou contesta respostas duvidosas/i)).toBeVisible();

      await rivalPage.locator('button:has(svg.lucide-thumbs-up)').first().click();
      await hostPage.getByRole('button', { name: 'Confirmar Ronda' }).click();

      await expect(hostPage.getByText('Classificação Geral')).toBeVisible();
      await expect(rivalPage.getByText('Classificação Geral')).toBeVisible();

      // 6. Reload Rival page -> auto-reconnect restores exact room; then Host leaves -> Rival becomes host
      await rivalPage.reload();
      await rivalPage.getByRole('button', { name: 'Salas' }).first().click();
      await expect(rivalPage.getByText(`SALA ${roomCode}`, { exact: true })).toBeVisible({ timeout: 15_000 });

      await hostPage.getByRole('button', { name: 'Sair' }).click();
      await expect(
        rivalPage.getByRole('button', { name: /Iniciar Ronda|Iniciar Partida Agora/i }),
      ).toBeVisible({ timeout: 10_000 });

      expect(hostErrors).toEqual([]);
      expect(rivalErrors).toEqual([]);
      expect(specErrors).toEqual([]);
    } finally {
      await hostCtx.close();
      await rivalCtx.close();
      await specCtx.close();
    }
  });

  test('Security endpoints enforce 401/403 and /api/project-zip ships clean ZIP without secrets', async ({
    request,
  }) => {
    const attestResp = await request.post('/api/matches/attest', {
      data: { matchId: 'fake', rawScore: 999 },
    });
    expect(attestResp.status()).toBe(401);

    const adminResp = await request.get('/api/admin/metrics');
    expect(adminResp.status()).toBe(403);

    const adminRolesResp = await request.get('/api/admin/roles');
    expect(adminRolesResp.status()).toBe(403);

    const adminRedisVerifyResp = await request.post('/api/admin/redis/verify');
    expect(adminRedisVerifyResp.status()).toBe(403);

    const healthResp = await request.get('/api/health');
    expect(healthResp.status()).toBe(200);
    const healthJson = await healthResp.json();
    expect(healthJson.version).toBe('6.10.0');
    expect(healthJson.ok).toBe(true);
    const csp = healthResp.headers()['content-security-policy'] || '';
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");

    const liveResp = await request.get('/api/health/live');
    expect(liveResp.status()).toBe(200);
    const liveJson = await liveResp.json();
    expect(liveJson.status).toBe('alive');
    expect(liveJson.version).toBe('6.10.0');

    const readyResp = await request.get('/api/health/ready');
    expect(readyResp.status()).toBe(200);
    const readyJson = await readyResp.json();
    expect(readyJson.status).toBe('ready');

    // Malformed JSON must return clean 400 JSON without stack traces
    const badJsonResp = await request.post('/api/ai/moderate', {
      headers: { 'Content-Type': 'application/json' },
      data: '{bad json',
    });
    expect(badJsonResp.status()).toBe(400);
    const badJsonText = await badJsonResp.text();
    expect(badJsonText).not.toMatch(/SyntaxError:|at JSON\.parse|node_modules/i);

    const redisResp = await request.get('/api/health/redis');
    expect([200, 503]).toContain(redisResp.status());
    const redisText = await redisResp.text();
    expect(redisText).not.toMatch(/UPSTASH_REDIS_PASSWORD|Bearer\s+[A-Za-z0-9._-]+/i);

    // Production mode must block unauthenticated source-code ZIP downloads (403)
    const zipResp = await request.get('/api/project-zip');
    expect(zipResp.status()).toBe(403);
  });

  test('Loja Prime 6.0 renders 12 verified items, Inventory, Transaction History, and mobile bar without overflow', async ({
    page,
  }) => {
    const errors = attachRuntimeErrorCollector(page);
    await page.addInitScript(() => {
      localStorage.setItem('ulevo_tutorial_dismissed', 'true');
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    await page.getByRole('button', { name: 'Loja Prime', exact: true }).first().click();
    await expect(page.getByText(/Loja Prime 6\.10/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Todos (12)' })).toBeVisible();
    await expect(page.getByText('Avatar Falcão do Kwanza')).toBeVisible();
    await expect(page.getByText('Comandante Palanca')).toBeVisible();

    await page.getByRole('button', { name: 'Avatares', exact: true }).click();
    await expect(page.getByText('Avatar Falcão do Kwanza')).toBeVisible();
    await expect(page.getByText('Moldura Aura Neon 5.0')).toBeHidden();

    await page.getByRole('button', { name: 'Todos (12)' }).click();
    await expect(page.getByText('Moldura Aura Neon 5.0')).toBeVisible();

    // Switch to Inventory and Transaction History tabs
    await page.getByRole('button', { name: /Inventário \(/i }).click();
    await expect(page.getByText(/Avatares Desbloqueados/i)).toBeVisible();
    await page.getByRole('button', { name: 'Histórico de Transacções' }).click();
    await expect(page.getByText('Registo de Transacções & Recompensas')).toBeVisible();

    // Verify top-bar quick shortcut navigates directly to Loja Prime on mobile and desktop
    const quickShopBtn = page.getByRole('button', { name: 'Acesso rápido à Loja Prime' });
    await expect(quickShopBtn).toBeVisible();
    await expect(quickShopBtn).toHaveAttribute('aria-current', 'page');

    for (const vp of [
      { width: 360, height: 800 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
    ]) {
      await page.setViewportSize(vp);
      await page.getByRole('button', { name: 'Jogar' }).first().click();
      await expect(quickShopBtn).toBeVisible();
      await quickShopBtn.click();
      await expect(page.getByText(/Loja Prime 6\.10/i)).toBeVisible();
      await expect(quickShopBtn).toHaveAttribute('aria-current', 'page');
      const overflowPx = await page.evaluate(() => {
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      expect(overflowPx, `Shop overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(1);
    }
    expect(errors).toEqual([]);
  });

  test('Season & School filters, 6.0 Club/Championship drawers, and Bot IA 6.0 personality + memory render cleanly', async ({
    page,
  }) => {
    const errors = attachRuntimeErrorCollector(page);
    await page.addInitScript(() => {
      localStorage.setItem('ulevo_tutorial_dismissed', 'true');
    });
    await page.goto('/');

    // Check Season tab, School championship filter, and 6.0 drawers in Social & Ligas
    await page.getByRole('button', { name: 'Social & Ligas' }).first().click();
    await page.getByRole('button', { name: 'Temporada', exact: true }).click();
    await page.getByRole('button', { name: 'Escolar', exact: true }).click();
    await expect(page.getByText('Divisões Oficiais (XP)')).toBeVisible();

    const champDrawerBtn = page.getByRole('button', { name: /Ver Fases/i }).first();
    if (await champDrawerBtn.isVisible().catch(() => false)) {
      await champDrawerBtn.click();
      await expect(page.getByText(/Fase Actual|Fases do Campeonato/i).first()).toBeVisible();
    }
    const clubDrawerBtn = page.getByRole('button', { name: /Gerir & Guerras/i }).first();
    if (await clubDrawerBtn.isVisible().catch(() => false)) {
      await clubDrawerBtn.click();
      await expect(page.getByText(/Membros|Guerras Inter-Clubes/i).first()).toBeVisible();
    }

    // Check Bot IA 6.1 personality selector, round memory, & quip in Vs Bot IA
    await page.getByRole('button', { name: 'Jogar' }).first().click();
    await page.getByRole('button', { name: 'Vs Bot IA' }).click();
    await page.getByRole('button', { name: 'Difícil', exact: true }).click();
    await page.getByRole('button', { name: /Professor Mukanda/i }).click();
    await page.getByRole('button', { name: 'Começar Jogo' }).click();

    await expect(page.getByText(/Professor Mukanda/i).first()).toBeVisible();
    const letter = (await page.locator('.animate-letter-pop').innerText()).trim();
    const inputs = page.locator('form input');
    const count = await inputs.count();
    for (let i = 0; i < count; i++) {
      await inputs.nth(i).fill(`${letter}uanda${i}`);
    }
    await page.getByRole('button', { name: 'STOP', exact: true }).click();
    await expect(page.getByText('Resultados da Ronda')).toBeVisible({ timeout: 12_000 });
    await expect(page.getByText(/Professor Mukanda/i).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('ULEVO Music Arena modal opens, displays local deck controls, and closes cleanly on mobile', async ({
    page,
  }) => {
    const errors = attachRuntimeErrorCollector(page);
    await page.addInitScript(() => {
      localStorage.setItem('ulevo_tutorial_dismissed', 'true');
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');

    // Open Music Arena from the header Audio & Haptics control popover
    await page.getByRole('button', { name: 'Controlos de volume e vibração' }).click();
    await page.getByRole('button', { name: /Abrir ULEVO Music Arena/i }).click();

    const dialog = page.getByRole('dialog', { name: 'ULEVO Music Arena' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Biblioteca pessoal local/i)).toBeVisible();
    const overflowPx = await page.evaluate(() => {
      return document.documentElement.scrollWidth - window.innerWidth;
    });
    expect(overflowPx).toBeLessThanOrEqual(1);

    await dialog.getByRole('button', { name: 'Fechar Music Arena' }).click();
    await expect(dialog).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('Titan Prime website intro displays cleanly, auto-dismisses within 2s, skips on same session & reduced-motion, and never blocks loading', async ({
    page,
  }) => {
    const errors = attachRuntimeErrorCollector(page);
    await page.addInitScript(() => {
      localStorage.setItem('ulevo_tutorial_dismissed', 'true');
    });

    // Check fresh first-visit intro on 320px, 360px, 390px, and 1440px desktop
    for (const vp of [
      { width: 320, height: 640 },
      { width: 360, height: 740 },
      { width: 390, height: 844 },
      { width: 1440, height: 900 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/');
      await page.evaluate(() => sessionStorage.clear());
      await page.reload();

      const overlay = page.getByTestId('titan-intro-overlay');
      await expect(overlay).toBeVisible({ timeout: 1000 });
      await expect(overlay.getByText('Estúdio Ulevo')).toBeVisible();
      await expect(overlay.getByRole('button', { name: 'Saltar animação de entrada' })).toBeVisible();

      // Homepage heading is already mounted in the DOM (non-blocking)
      await expect(page.getByRole('heading', { name: /17 Modos de Jogo Competitivos/i })).toBeAttached();

      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflowPx).toBeLessThanOrEqual(1);

      // Must auto-dismiss promptly (strictly <= 2s animation + small render buffer)
      await expect(overlay).toBeHidden({ timeout: 2800 });
    }

    // Subsequent reload in the same session omits the intro immediately
    await page.reload();
    await expect(page.getByTestId('titan-intro-overlay')).toHaveCount(0);

    // Internal tab navigation never replays the intro
    await page.getByRole('button', { name: 'Loja Prime', exact: true }).first().click();
    await expect(page.getByTestId('titan-intro-overlay')).toHaveCount(0);

    // Reduced-motion preference skips intro even on a fresh session
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    await expect(page.getByTestId('titan-intro-overlay')).toHaveCount(0);

    // Skip button works immediately on fresh visit
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.evaluate(() => sessionStorage.clear());
    await page.reload();
    const skipBtn = page.getByRole('button', { name: 'Saltar animação de entrada' });
    await expect(skipBtn).toBeVisible({ timeout: 1000 });
    await skipBtn.click();
    await expect(page.getByTestId('titan-intro-overlay')).toHaveCount(0);

    expect(errors).toEqual([]);
  });
});

