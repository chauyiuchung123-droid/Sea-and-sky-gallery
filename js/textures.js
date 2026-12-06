import * as THREE from '../vendor/three.module.min.js';

export function createWoodFloorTextures() {
  const size = 1024;
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');

  const cols = 8;
  const rows = 4;
  const plankW = size / cols;
  const plankH = size / rows;

  // Deterministic pseudo-random helper
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let c = 0; c < cols; c++) {
    const offset = (c % 2) * (plankH * 0.5);
    for (let r = -1; r <= rows; r++) {
      const x = c * plankW;
      const y = r * plankH + offset;

      // Warm museum oak palette
      const baseL = 56 + (rand() - 0.5) * 9;
      const baseS = 24 + (rand() - 0.5) * 6;
      const baseH = 31 + (rand() - 0.5) * 4;
      ctx.fillStyle = `hsl(${baseH}, ${baseS}%, ${baseL}%)`;
      ctx.fillRect(x, y, plankW, plankH);

      // Roughness variation per plank
      const roughVal = Math.floor(145 + (rand() - 0.5) * 35);
      rctx.fillStyle = `rgb(${roughVal},${roughVal},${roughVal})`;
      rctx.fillRect(x, y, plankW, plankH);

      // Fine wood grain lines
      for (let g = 0; g < 26; g++) {
        const gx = x + rand() * plankW;
        const alpha = 0.04 + rand() * 0.07;
        ctx.strokeStyle = rand() > 0.4
          ? `rgba(72, 46, 22, ${alpha})`
          : `rgba(245, 226, 196, ${alpha * 0.6})`;
        ctx.lineWidth = 0.8 + rand() * 1.8;
        ctx.beginPath();
        ctx.moveTo(gx, y);
        const drift = (rand() - 0.5) * 10;
        ctx.bezierCurveTo(
          gx + drift, y + plankH * 0.33,
          gx - drift, y + plankH * 0.66,
          gx + drift * 0.5, y + plankH
        );
        ctx.stroke();
      }

      // Plank seams
      ctx.strokeStyle = 'rgba(42, 28, 16, 0.34)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 0.5, y + 0.5, plankW - 1, plankH - 1);

      rctx.strokeStyle = 'rgb(235,235,235)';
      rctx.lineWidth = 2.5;
      rctx.strokeRect(x + 0.5, y + 0.5, plankW - 1, plankH - 1);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5.5, 4.5);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(5.5, 4.5);

  return { map, roughnessMap };
}

export function createPlasterBumpTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 120 + Math.floor((rand() - 0.5) * 28);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 3);
  return tex;
}

export function createSpotWashTexture(hexColor = '#fff5e4') {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  // Scalloped halogen museum wall-wash gradient
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.34, 18, w * 0.5, h * 0.44, w * 0.48);
  grad.addColorStop(0, hexColor);
  grad.addColorStop(0.32, hexColor + 'aa');
  grad.addColorStop(0.68, hexColor + '28');
  grad.addColorStop(1, hexColor + '00');

  ctx.save();
  ctx.scale(1.0, 1.18);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Helper for refined gallery letter-spacing (Sotheby's-inspired classical tracking)
function drawTrackedText(ctx, text, cx, y, trackingPx = 0) {
  if (!text) return;
  const chars = Array.from(text);
  if (trackingPx === 0 || chars.length <= 1) {
    ctx.textAlign = 'center';
    ctx.fillText(text, cx, y);
    return;
  }
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalW = widths.reduce((sum, w) => sum + w, 0) + trackingPx * (chars.length - 1);
  let cursor = cx - totalW / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursor, y);
    cursor += widths[i] + trackingPx;
  }
  ctx.textAlign = 'center';
}

export function createTitleWallTexture({ title, subtitle, curatorNote, theme }) {
  const w = 1536;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const displaySerif = '"Bodoni Moda", "Didot", "Bodoni 72", "Noto Serif TC", "Songti TC", "STSong", Georgia, serif';
  const refinedSub = '"Montserrat", "Noto Serif TC", "Songti TC", "Helvetica Neue", sans-serif';

  ctx.fillStyle = theme.titleWallBg;
  ctx.fillRect(0, 0, w, h);

  // Delicate architectural double-hairline museum border
  ctx.strokeStyle = theme.titleWallAccent;
  ctx.globalAlpha = 0.26;
  ctx.lineWidth = 1.5;
  ctx.strokeRect(68, 68, w - 136, h - 136);
  ctx.globalAlpha = 0.12;
  ctx.lineWidth = 1;
  ctx.strokeRect(80, 80, w - 160, h - 160);
  ctx.globalAlpha = 1;

  // Sotheby's-style wide-tracked gallery eyebrow header
  ctx.fillStyle = theme.titleWallAccent;
  ctx.textBaseline = 'middle';
  ctx.font = `400 20px ${refinedSub}`;
  drawTrackedText(ctx, 'SOLO EXHIBITION  ·  GALLERY I', w / 2, 266, 7.5);

  // High-contrast classical auction-house Display Serif main title (Didot / Bodoni / fine Songti)
  ctx.fillStyle = theme.titleWallInk;
  const titleText = (title || 'LUMIÈRE').trim();
  const hasCjk = /[\u4e00-\u9fff]/.test(titleText);
  const titleSize =
    titleText.length > 14 ? 72 :
    titleText.length > 10 ? 92 :
    titleText.length > 6 ? 112 : 132;
  const titleTracking = hasCjk ? titleSize * 0.16 : titleSize * 0.11;
  ctx.font = `400 ${titleSize}px ${displaySerif}`;
  drawTrackedText(ctx, titleText, w / 2, 422, titleTracking);

  // Classical fine architectural hairline rule
  ctx.fillStyle = theme.titleWallAccent;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(w / 2 - 76, 514, 152, 1.5);
  ctx.globalAlpha = 1;

  // Refined wide-tracked Sotheby's exhibition subtitle
  ctx.fillStyle = theme.titleWallInk;
  ctx.globalAlpha = 0.82;
  const subText = (subtitle || '光影個人攝影展 · PERSONAL PHOTOGRAPHY EXHIBITION').trim();
  const subSize = subText.length > 34 ? 22 : 25;
  ctx.font = `300 ${subSize}px ${refinedSub}`;
  drawTrackedText(ctx, subText, w / 2, 578, 5.2);

  // Quiet editorial serif curator statement
  ctx.globalAlpha = 0.58;
  ctx.font = `300 23px ${displaySerif}`;
  const note = (curatorNote || '漫步於空間之中，凝視每一格定格的瞬間。').trim();
  drawTrackedText(ctx, note, w / 2, 650, 2.2);

  // Subtle architectural gallery entrance cue at bottom
  ctx.globalAlpha = 0.4;
  ctx.font = `300 17px ${refinedSub}`;
  drawTrackedText(ctx, '←  從左側或右側步入展廳  →', w / 2, 814, 4.5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createPlaqueTexture({ index, title, date, location, theme }) {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const displaySerif = '"Bodoni Moda", "Didot", "Noto Serif TC", "Songti TC", Georgia, serif';
  const refinedSub = '"Montserrat", "Noto Serif TC", "Helvetica Neue", sans-serif';

  ctx.fillStyle = theme.plaqueBg;
  ctx.fillRect(0, 0, w, h);

  // Fine border
  ctx.strokeStyle = 'rgba(128,128,128,0.22)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  // Index number
  ctx.fillStyle = theme.titleWallAccent;
  ctx.font = `500 22px ${refinedSub}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`NO. ${String(index).padStart(2, '0')}`, 36, 34);

  // Artwork title
  ctx.fillStyle = theme.plaqueInk;
  ctx.font = `400 38px ${displaySerif}`;
  const safeTitle = (title || '無題作品').slice(0, 14);
  ctx.fillText(safeTitle, 36, 84);

  // Metadata line
  ctx.globalAlpha = 0.65;
  ctx.font = `300 22px ${refinedSub}`;
  const meta = [date, location].filter(Boolean).join(' · ') || '攝影作品';
  ctx.fillText(meta.slice(0, 30), 36, 152);

  // Hairline accent bar
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = theme.titleWallAccent;
  ctx.fillRect(36, 204, 46, 2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createEmptySlotTexture(index, label) {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(230, 224, 214, 0.92)';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(130, 115, 95, 0.55)';
  ctx.setLineDash([12, 10]);
  ctx.lineWidth = 4;
  ctx.strokeRect(20, 20, w - 40, h - 40);
  ctx.setLineDash([]);

  ctx.fillStyle = '#6f5f4b';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '300 68px sans-serif';
  ctx.fillText('+', w / 2, h / 2 - 36);

  ctx.font = '600 26px "Noto Sans TC", sans-serif';
  ctx.fillText(`展位 #${String(index).padStart(2, '0')} · ${label}`, w / 2, h / 2 + 34);

  ctx.font = '400 20px "Noto Sans TC", sans-serif';
  ctx.fillStyle = 'rgba(111, 95, 75, 0.75)';
  ctx.fillText('點擊或拖放相片至此處', w / 2, h / 2 + 78);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(15, 12, 10, 0.42)');
  grad.addColorStop(0.55, 'rgba(15, 12, 10, 0.16)');
  grad.addColorStop(1, 'rgba(15, 12, 10, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}
