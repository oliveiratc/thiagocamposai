/**
 * Gerador local de cartão PNG compartilhável (HTML5 Canvas — 1200×630).
 * Zero serviços externos, zero custo, zero envio de dados.
 * Nunca exibe nome da empresa, processo, categoria, custo/hora, salários ou e-mail.
 */
(function (root) {
  'use strict';

  const CARD_WIDTH = 1200;
  const CARD_HEIGHT = 630;

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function wrapText(ctx, text, maxWidth) {
    const words = String(text || '').split(/\s+/);
    const lines = [];
    let current = '';

    for (let i = 0; i < words.length; i += 1) {
      const candidate = current ? `${current} ${words[i]}` : words[i];
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = words[i];
      }
    }
    if (current) lines.push(current);
    return lines;
  }

  function loadLogo(src) {
    return new Promise((resolve) => {
      if (!src || typeof Image === 'undefined') {
        resolve(null);
        return;
      }
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }

  async function renderShareCard(canvas, model, options) {
    if (!canvas || !canvas.getContext) {
      throw new Error('Canvas indisponível neste navegador.');
    }
    const ctx = canvas.getContext('2d');
    canvas.width = CARD_WIDTH;
    canvas.height = CARD_HEIGHT;

    // 1. Fundo institucional TCAI Corp (Dark Sapphire)
    const bg = ctx.createLinearGradient(0, 0, CARD_WIDTH, CARD_HEIGHT);
    bg.addColorStop(0, '#090d16');
    bg.addColorStop(0.55, '#0f172a');
    bg.addColorStop(1, '#1e3a8a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

    // Glows sutis
    const glowA = ctx.createRadialGradient(980, 120, 20, 980, 120, 360);
    glowA.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
    glowA.addColorStop(1, 'rgba(56, 189, 248, 0)');
    ctx.fillStyle = glowA;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

    const glowB = ctx.createRadialGradient(180, 560, 20, 180, 560, 380);
    glowB.addColorStop(0, 'rgba(37, 99, 235, 0.28)');
    glowB.addColorStop(1, 'rgba(37, 99, 235, 0)');
    ctx.fillStyle = glowB;
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);

    // Grade geométrica discreta
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = 60; gx < CARD_WIDTH; gx += 60) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, CARD_HEIGHT);
      ctx.stroke();
    }
    for (let gy = 60; gy < CARD_HEIGHT; gy += 60) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(CARD_WIDTH, gy);
      ctx.stroke();
    }

    // 2. Cartão principal com borda sutil
    drawRoundedRect(ctx, 48, 44, CARD_WIDTH - 96, CARD_HEIGHT - 88, 30);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Linha de destaque superior
    const accent = ctx.createLinearGradient(80, 44, CARD_WIDTH - 80, 44);
    accent.addColorStop(0, '#2563eb');
    accent.addColorStop(0.5, '#38bdf8');
    accent.addColorStop(1, '#2563eb');
    ctx.fillStyle = accent;
    drawRoundedRect(ctx, 84, 44, CARD_WIDTH - 168, 5, 3);
    ctx.fill();

    // 3. Logotipo TCAI Corp (ou fallback textual nítido)
    const logoSrc = (options && options.logoSrc) || '/logo-tcai-corp-dark.png';
    const logoImg = await loadLogo(logoSrc);
    if (logoImg) {
      const targetH = 54;
      const ratio = logoImg.width / Math.max(1, logoImg.height);
      const targetW = Math.min(270, targetH * ratio);
      ctx.drawImage(logoImg, 96, 86, targetW, targetH);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 34px Outfit, "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText('TCAI Corp', 96, 126);
    }

    // Badge da ferramenta à direita
    const badgeText = 'RAIO-X DO RETRABALHO';
    ctx.font = '700 17px "Plus Jakarta Sans", system-ui, sans-serif';
    const badgeW = ctx.measureText(badgeText).width + 44;
    const badgeX = CARD_WIDTH - 96 - badgeW;
    drawRoundedRect(ctx, badgeX, 92, badgeW, 42, 21);
    ctx.fillStyle = 'rgba(37, 99, 235, 0.24)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#bfdbfe';
    ctx.fillText(badgeText, badgeX + 22, 119);

    // 4. Headline principal compartilhável
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 44px Outfit, "Plus Jakarta Sans", system-ui, sans-serif';
    const headlineLines = wrapText(ctx, model.headline, CARD_WIDTH - 192);
    let y = 216;
    const maxHeadlineLines = 3;
    headlineLines.slice(0, maxHeadlineLines).forEach((line) => {
      ctx.fillText(line, 96, y);
      y += 56;
    });

    // 5. Bloco de indicadores (respeitando toggle de exibir ou ocultar valores em R$)
    const boxY = Math.max(336, y + 18);
    const boxH = 128;
    const gap = 22;

    if (model.showValues && model.monthlyValueText && model.annualValueText) {
      const cardW = (CARD_WIDTH - 192 - gap * 2) / 3;
      const cards = [
        { label: 'CAPACIDADE LIBERADA / MÊS', value: model.hoursText, sub: `Cenário de ${model.reductionText}`, color: '#38bdf8' },
        { label: 'EQUIVALENTE MENSAL', value: model.monthlyValueText, sub: 'Estimativa hipotética', color: '#93c5fd' },
        { label: 'EQUIVALENTE ANUAL', value: model.annualValueText, sub: 'Capacidade liberada (12 meses)', color: '#6ee7b7' }
      ];
      cards.forEach((item, idx) => {
        const cx = 96 + idx * (cardW + gap);
        drawRoundedRect(ctx, cx, boxY, cardW, boxH, 18);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(item.label, cx + 22, boxY + 34);

        ctx.fillStyle = item.color;
        const valFontSize = item.value.length > 11 ? 30 : 36;
        ctx.font = `800 ${valFontSize}px Outfit, "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.fillText(item.value, cx + 22, boxY + 80);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 14px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(item.sub, cx + 22, boxY + 108);
      });
    } else {
      const cardW = (CARD_WIDTH - 192 - gap) / 2;
      const cards = [
        { label: 'CAPACIDADE POTENCIALMENTE LIBERADA', value: `${model.hoursText}/mês`, sub: 'Tempo recuperável estimado', color: '#38bdf8' },
        { label: 'CENÁRIO DE AUTOMAÇÃO SIMULADO', value: model.reductionText, sub: 'Valores em R$ ocultados por privacidade', color: '#6ee7b7' }
      ];
      cards.forEach((item, idx) => {
        const cx = 96 + idx * (cardW + gap);
        drawRoundedRect(ctx, cx, boxY, cardW, boxH, 18);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '700 13px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(item.label, cx + 26, boxY + 34);

        ctx.fillStyle = item.color;
        ctx.font = '800 40px Outfit, "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(item.value, cx + 26, boxY + 82);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText(item.sub, cx + 26, boxY + 109);
      });
    }

    // 6. Rodapé com disclaimer e URL limpa (sem dados preenchidos)
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(96, 512);
    ctx.lineTo(CARD_WIDTH - 96, 512);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(model.disclaimer, 96, 546);

    ctx.fillStyle = '#60a5fa';
    ctx.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.fillText(model.urlDisplay, 96, 574);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
    const ctaText = 'Faça sua simulação gratuita';
    const ctaW = ctx.measureText(ctaText).width;
    ctx.fillText(ctaText, CARD_WIDTH - 96 - ctaW, 573);

    return canvas;
  }

  function canvasToPngBlob(canvas) {
    return new Promise((resolve, reject) => {
      if (typeof canvas.toBlob === 'function') {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Não foi possível gerar o arquivo PNG.'));
        }, 'image/png');
        return;
      }
      try {
        const dataUrl = canvas.toDataURL('image/png');
        const parts = dataUrl.split(',');
        const byteString = atob(parts[1]);
        const bytes = new Uint8Array(byteString.length);
        for (let i = 0; i < byteString.length; i += 1) {
          bytes[i] = byteString.charCodeAt(i);
        }
        resolve(new Blob([bytes], { type: 'image/png' }));
      } catch (err) {
        reject(err);
      }
    });
  }

  root.RaioXShareCard = {
    CARD_WIDTH,
    CARD_HEIGHT,
    renderShareCard,
    canvasToPngBlob
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
