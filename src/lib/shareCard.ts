import { getProvinceFlag } from '../shared/gameEngine.ts';

export interface ShareCardData {
  modeLabel: string;
  roomCode?: string;
  standings: Array<{ name: string; score: number }>;
  roundCount: number;
  inviteUrl: string;
  mvpName?: string;
  mvpReason?: string;
}

export interface PlayerProfileCardData {
  username: string;
  handle: string;
  country: string;
  province: string;
  level: number;
  xp: number;
  wins: number;
  gamesPlayed: number;
  bestScore: number;
  winStreak: number;
  medalsCount: number;
  avatarGlyph: string;
  titleLabel?: string;
  mvpCount?: number;
}

export function downloadShareResultCard(data: ShareCardData): void {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const bgGrad = ctx.createLinearGradient(0, 0, 1080, 1080);
  bgGrad.addColorStop(0, '#130E24');
  bgGrad.addColorStop(0.5, '#09090F');
  bgGrad.addColorStop(1, '#1A132C');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1080, 1080);

  ctx.strokeStyle = 'rgba(245, 199, 94, 0.35)';
  ctx.lineWidth = 4;
  ctx.strokeRect(48, 48, 984, 984);

  ctx.fillStyle = '#F5C75E';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText('ULEVO STOP · ULTRA PRIME 2.0', 96, 126);

  ctx.fillStyle = '#F7F4EE';
  ctx.font = 'bold 64px sans-serif';
  ctx.fillText('Classificação Oficial', 96, 206);

  ctx.fillStyle = '#AAA8BB';
  ctx.font = '500 28px sans-serif';
  const meta = `${data.modeLabel} · ${data.roundCount} rondas${data.roomCode ? ` · Sala ${data.roomCode}` : ''}`;
  ctx.fillText(meta, 96, 258);

  if (data.mvpName) {
    ctx.fillStyle = 'rgba(245, 199, 94, 0.16)';
    ctx.fillRect(96, 286, 888, 72);
    ctx.strokeStyle = 'rgba(245, 199, 94, 0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(96, 286, 888, 72);
    ctx.fillStyle = '#F5C75E';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(
      `MVP: ${data.mvpName.slice(0, 22)}${data.mvpReason ? ` · ${data.mvpReason.slice(0, 34)}` : ''}`,
      124,
      331,
    );
  }

  const startY = data.mvpName ? 386 : 330;
  const top = data.standings.slice(0, 5);
  top.forEach((p, idx) => {
    const y = startY + idx * 92;
    ctx.fillStyle = idx === 0 ? 'rgba(245, 199, 94, 0.14)' : 'rgba(255, 255, 255, 0.04)';
    ctx.fillRect(96, y, 888, 74);

    ctx.fillStyle = idx === 0 ? '#F5C75E' : '#F7F4EE';
    ctx.font = 'bold 32px sans-serif';
    ctx.fillText(`${idx + 1}. ${p.name.slice(0, 24)}`, 128, y + 47);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#F5C75E';
    ctx.font = 'bold 32px monospace';
    ctx.fillText(`${p.score} pts`, 952, y + 47);
    ctx.textAlign = 'left';
  });

  ctx.fillStyle = '#F5C75E';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('Pensa rápido. Responde certo. Domina o jogo.', 96, 948);

  ctx.fillStyle = '#AAA8BB';
  ctx.font = '24px monospace';
  ctx.fillText(data.inviteUrl.slice(0, 68), 96, 992);

  const link = document.createElement('a');
  link.download = `ulevo-stop-resultado-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export function downloadPlayerProfileCard(data: PlayerProfileCardData): void {
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const provFlag = getProvinceFlag(data.province);

  const bgGrad = ctx.createLinearGradient(0, 0, 1080, 1080);
  bgGrad.addColorStop(0, '#1B1136');
  bgGrad.addColorStop(0.55, '#09090F');
  bgGrad.addColorStop(1, '#261708');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1080, 1080);

  ctx.strokeStyle = '#F5C75E';
  ctx.lineWidth = 5;
  ctx.strokeRect(48, 48, 984, 984);

  ctx.fillStyle = '#F5C75E';
  ctx.font = 'bold 32px sans-serif';
  ctx.fillText('CARTÃO DE JOGADOR · ULEVO STOP 2.0', 96, 128);

  // Provincial dual-tone emblem pill on top-right
  ctx.fillStyle = provFlag.colors[0];
  ctx.fillRect(796, 96, 94, 48);
  ctx.fillStyle = provFlag.colors[1];
  ctx.fillRect(890, 96, 94, 48);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(provFlag.code, 814, 128);

  ctx.font = '110px sans-serif';
  ctx.fillText(data.avatarGlyph || '👑', 96, 285);

  ctx.fillStyle = '#F7F4EE';
  ctx.font = 'bold 60px sans-serif';
  ctx.fillText(data.username.slice(0, 18), 240, 238);

  if (data.titleLabel) {
    ctx.fillStyle = '#22D3EE';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText(data.titleLabel.slice(0, 32), 240, 282);
  }

  ctx.fillStyle = '#AAA8BB';
  ctx.font = '28px monospace';
  ctx.fillText(`${data.handle} · ${data.province} (${provFlag.code}), ${data.country}`, 240, 326);

  const stats = [
    { label: 'NÍVEL', val: `${data.level}` },
    { label: 'XP TOTAL', val: `${data.xp}` },
    { label: 'VITÓRIAS', val: `${data.wins}/${data.gamesPlayed}` },
    { label: 'MELHOR SCORE', val: `${data.bestScore} pts` },
    { label: 'PRÉMIOS MVP', val: `${data.mvpCount ?? 0}` },
    { label: 'MEDALHAS', val: `${data.medalsCount}` },
  ];

  stats.forEach((st, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 96 + col * 456;
    const y = 380 + row * 165;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(x, y, 432, 136);
    ctx.strokeStyle = 'rgba(245, 199, 94, 0.25)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 432, 136);

    ctx.fillStyle = '#AAA8BB';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(st.label, x + 28, y + 48);

    ctx.fillStyle = '#F5C75E';
    ctx.font = 'bold 44px monospace';
    ctx.fillText(st.val, x + 28, y + 106);
  });

  ctx.fillStyle = '#F7F4EE';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText('Pensa rápido. Responde certo. Domina o jogo.', 96, 955);

  const link = document.createElement('a');
  link.download = `ulevo-stop-perfil-${data.username.toLowerCase()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
