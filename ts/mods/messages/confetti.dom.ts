// SPDX-License-Identifier: AGPL-3.0-only
// oxlint-disable signal-desktop/enforce-license-comments -- mod kodu Signal'e ait değil

// 246. Gönderimde yerel konfeti. Sadece bu pencerede çizilir, karşı tarafa
// hiçbir şey gitmez. Tıklamaları engellemez, ekran okuyucudan gizlidir.

const COLORS = ['#2c6bed', '#f5a623', '#e24c4b', '#3fbf74', '#ffffff'];
const COUNT = 90;
const DURATION_MS = 1400;

export const CONFETTI_ID = 'mods-confetti';

export function launchConfetti(): void {
  document.getElementById(CONFETTI_ID)?.remove();
  const canvas = document.createElement('canvas');
  canvas.id = CONFETTI_ID;
  canvas.className = 'ModsConfetti';
  canvas.setAttribute('aria-hidden', 'true');
  const ratio = window.devicePixelRatio || 1;
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return;
  }
  ctx.scale(ratio, ratio);
  document.body.append(canvas);

  // Gönder düğmesinin olduğu sağ alt köşeden yukarı-sola fışkırır.
  const particles = Array.from({ length: COUNT }, (_, index) => {
    const angle = Math.PI * (1.05 + Math.random() * 0.4);
    const speed = 9 + Math.random() * 9;
    return {
      x: width - 60,
      y: height - 40,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: 5 + Math.random() * 5,
      spin: Math.random() * Math.PI,
      color: COLORS[index % COLORS.length] ?? '#2c6bed',
    };
  });

  const start = performance.now();
  const frame = (now: number) => {
    const elapsed = now - start;
    if (elapsed > DURATION_MS || !canvas.isConnected) {
      canvas.remove();
      return;
    }
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = Math.min(1, (DURATION_MS - elapsed) / 400);
    for (const p of particles) {
      p.vy += 0.45;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.spin += 0.2;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size * Math.abs(Math.cos(p.spin)) + 1);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
