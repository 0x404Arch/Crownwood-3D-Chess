import * as THREE from 'three';

export interface ProceduralTextureSet {
  walnutDark: THREE.CanvasTexture;
  mapleLight: THREE.CanvasTexture;
  ivoryPiece: THREE.CanvasTexture;
  walnutPiece: THREE.CanvasTexture;
  boardFrame: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose: () => void;
}

function createWoodGrainCanvas(
  baseHex: string,
  grainHex: string,
  highlightHex: string,
  size = 512,
  seed = 1,
  streaks = 85
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Deterministic pseudo-random helper
  let s = seed * 9301 + 49297;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  // Subtle organic bands
  for (let i = 0; i < streaks; i++) {
    const y = rand() * size;
    const thickness = 1 + rand() * 5.5;
    const amp = 2 + rand() * 7;
    const freq = 0.01 + rand() * 0.025;
    const phase = rand() * Math.PI * 2;
    ctx.strokeStyle = i % 3 === 0 ? highlightHex : grainHex;
    ctx.globalAlpha = 0.08 + rand() * 0.16;
    ctx.lineWidth = thickness;
    ctx.beginPath();
    for (let x = 0; x <= size; x += 16) {
      const py = y + Math.sin(x * freq + phase) * amp;
      if (x === 0) ctx.moveTo(x, py);
      else ctx.lineTo(x, py);
    }
    ctx.stroke();
  }

  // Fine pore lines
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = grainHex;
  for (let i = 0; i < 420; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 8 + rand() * 34;
    ctx.fillRect(x, y, w, 1);
  }

  ctx.globalAlpha = 1;
  return canvas;
}

function createIvoryCanvas(size = 256): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#f4ebd9');
  grad.addColorStop(0.5, '#ede0c9');
  grad.addColorStop(1, '#e7d7bc');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Subtle Schreger-like warm ivory striations
  let s = 1773;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };

  for (let i = 0; i < 45; i++) {
    ctx.strokeStyle = i % 2 === 0 ? '#dfcdae' : '#faf4e8';
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 1 + rand() * 2;
    const y = rand() * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      size * 0.33,
      y + (rand() - 0.5) * 14,
      size * 0.66,
      y + (rand() - 0.5) * 14,
      size,
      y + (rand() - 0.5) * 10
    );
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  return canvas;
}

function createContactShadowCanvas(size = 256): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, size * 0.15, half, half, half);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

export function createCoordinateLabelTexture(label: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, 64, 64);
  ctx.fillStyle = '#d4a853';
  ctx.font = '600 32px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 32, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createProceduralTextureSet(maxAnisotropy: number): ProceduralTextureSet {
  const makeColorTex = (canvas: HTMLCanvasElement, repeat = 1) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
    tex.anisotropy = maxAnisotropy;
    tex.needsUpdate = true;
    return tex;
  };

  const walnutDark = makeColorTex(
    createWoodGrainCanvas('#4a2d1b', '#2b170c', '#633f28', 512, 11, 95),
    1
  );
  const mapleLight = makeColorTex(
    createWoodGrainCanvas('#d9bc8c', '#bfa06f', '#ebd4aa', 512, 23, 75),
    1
  );
  const ivoryPiece = makeColorTex(createIvoryCanvas(256), 1);
  const walnutPiece = makeColorTex(
    createWoodGrainCanvas('#3c2214', '#211007', '#583521', 256, 47, 70),
    1
  );
  const boardFrame = makeColorTex(
    createWoodGrainCanvas('#2d1b10', '#180d06', '#462a19', 512, 83, 110),
    2
  );

  const contactShadow = new THREE.CanvasTexture(createContactShadowCanvas(256));
  contactShadow.needsUpdate = true;

  return {
    walnutDark,
    mapleLight,
    ivoryPiece,
    walnutPiece,
    boardFrame,
    contactShadow,
    dispose: () => {
      walnutDark.dispose();
      mapleLight.dispose();
      ivoryPiece.dispose();
      walnutPiece.dispose();
      boardFrame.dispose();
      contactShadow.dispose();
    },
  };
}
