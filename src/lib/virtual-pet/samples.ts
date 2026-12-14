import type { PetSpecies } from './types';

export interface SamplePet {
  id: string;
  name: string;
  species: PetSpecies;
  tagline: string;
  renderDataUrl: () => string;
}

/**
 * Generates clean, studio-lit illustrated pet portraits on a uniform light background
 * so users can test the full upload -> smart cutout -> 2.5D petting workflow immediately.
 */
function renderSampleCat(): string {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Transparent studio canvas so sample pets have crisp fur silhouettes on every backdrop
  ctx.clearRect(0, 0, 512, 512);

  // Soft shadow under body
  ctx.save();
  ctx.fillStyle = 'rgba(130, 95, 65, 0.08)';
  ctx.beginPath();
  ctx.ellipse(256, 444, 128, 22, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Tail curled behind right side
  ctx.save();
  ctx.strokeStyle = '#e59a4a';
  ctx.lineWidth = 34;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(335, 405);
  ctx.bezierCurveTo(430, 398, 438, 305, 385, 290);
  ctx.stroke();
  ctx.strokeStyle = '#c8732a';
  ctx.lineWidth = 10;
  ctx.setLineDash([12, 22]);
  ctx.stroke();
  ctx.restore();

  // Body (plush sitting orange tabby)
  const bodyGrad = ctx.createRadialGradient(236, 325, 30, 256, 355, 160);
  bodyGrad.addColorStop(0, '#f8be75');
  bodyGrad.addColorStop(0.65, '#e89b49');
  bodyGrad.addColorStop(1, '#cf7d31');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(256, 356, 122, 108, 0, 0, Math.PI * 2);
  ctx.fill();

  // Cream chest & belly patch
  const bellyGrad = ctx.createRadialGradient(256, 350, 12, 256, 362, 82);
  bellyGrad.addColorStop(0, '#fffaf0');
  bellyGrad.addColorStop(0.75, '#f9ebd4');
  bellyGrad.addColorStop(1, 'rgba(249,235,212,0)');
  ctx.fillStyle = bellyGrad;
  ctx.beginPath();
  ctx.ellipse(256, 364, 72, 78, 0, 0, Math.PI * 2);
  ctx.fill();

  // Front paws
  for (const x of [214, 298]) {
    ctx.fillStyle = '#fff8ec';
    ctx.beginPath();
    ctx.ellipse(x, 432, 30, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e5cca9';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x - 9, 430);
    ctx.lineTo(x - 9, 446);
    ctx.moveTo(x + 9, 430);
    ctx.lineTo(x + 9, 446);
    ctx.stroke();
  }

  // Ears
  const drawEar = (sign: -1 | 1) => {
    ctx.save();
    ctx.fillStyle = '#e49644';
    ctx.beginPath();
    ctx.moveTo(256 + sign * 42, 140);
    ctx.quadraticCurveTo(256 + sign * 110, 62, 256 + sign * 124, 178);
    ctx.quadraticCurveTo(256 + sign * 80, 186, 256 + sign * 42, 140);
    ctx.fill();
    ctx.fillStyle = '#f5b8b0';
    ctx.beginPath();
    ctx.moveTo(256 + sign * 56, 140);
    ctx.quadraticCurveTo(256 + sign * 96, 92, 256 + sign * 106, 166);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  drawEar(-1);
  drawEar(1);

  // Head
  const headGrad = ctx.createRadialGradient(236, 184, 20, 256, 212, 128);
  headGrad.addColorStop(0, '#fac882');
  headGrad.addColorStop(0.68, '#ea9e4d');
  headGrad.addColorStop(1, '#d17f32');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.ellipse(256, 214, 114, 98, 0, 0, Math.PI * 2);
  ctx.fill();

  // Tabby forehead stripes
  ctx.strokeStyle = '#b96420';
  ctx.lineCap = 'round';
  ctx.lineWidth = 8;
  for (const [x1, y1, x2, y2] of [
    [256, 126, 256, 158],
    [232, 132, 238, 162],
    [280, 132, 274, 162],
  ]) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  // White muzzle cheeks
  ctx.fillStyle = '#fff9ee';
  ctx.beginPath();
  ctx.ellipse(234, 246, 32, 24, 0, 0, Math.PI * 2);
  ctx.ellipse(278, 246, 32, 24, 0, 0, Math.PI * 2);
  ctx.ellipse(256, 260, 26, 18, 0, 0, Math.PI * 2);
  ctx.fill();

  // Soft cheek blush
  ctx.fillStyle = 'rgba(244, 144, 138, 0.34)';
  ctx.beginPath();
  ctx.ellipse(186, 242, 20, 12, 0, 0, Math.PI * 2);
  ctx.ellipse(326, 242, 20, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes (bright amber-brown with catchlights)
  for (const ex of [214, 298]) {
    ctx.fillStyle = '#33241c';
    ctx.beginPath();
    ctx.ellipse(ex, 210, 17, 19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8b5a2b';
    ctx.beginPath();
    ctx.arc(ex, 214, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1f1611';
    ctx.beginPath();
    ctx.arc(ex, 211, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 5, 204, 5.2, 0, Math.PI * 2);
    ctx.arc(ex + 5, 217, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Pink nose & smile
  ctx.fillStyle = '#e78784';
  ctx.beginPath();
  ctx.moveTo(246, 234);
  ctx.lineTo(266, 234);
  ctx.lineTo(256, 245);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = '#684431';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 245);
  ctx.quadraticCurveTo(248, 258, 236, 252);
  ctx.moveTo(256, 245);
  ctx.quadraticCurveTo(264, 258, 276, 252);
  ctx.stroke();

  // Whiskers
  ctx.strokeStyle = 'rgba(120, 82, 54, 0.55)';
  ctx.lineWidth = 2.2;
  for (const sign of [-1, 1] as const) {
    for (const dy of [-8, 2, 12]) {
      ctx.beginPath();
      ctx.moveTo(256 + sign * 48, 244 + dy * 0.5);
      ctx.lineTo(256 + sign * 116, 240 + dy * 1.4);
      ctx.stroke();
    }
  }

  // Collar + little gold bell
  ctx.strokeStyle = '#6b7d5e';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(256, 252, 74, 0.28 * Math.PI, 0.72 * Math.PI);
  ctx.stroke();
  ctx.fillStyle = '#f2c96b';
  ctx.beginPath();
  ctx.arc(256, 330, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#b9882f';
  ctx.lineWidth = 2;
  ctx.stroke();

  return c.toDataURL('image/png');
}

function renderSampleCorgi(): string {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, 512, 512);

  // Body
  const bodyGrad = ctx.createRadialGradient(242, 332, 24, 256, 360, 155);
  bodyGrad.addColorStop(0, '#efc083');
  bodyGrad.addColorStop(0.65, '#da974f');
  bodyGrad.addColorStop(1, '#bd7934');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.ellipse(256, 360, 128, 102, 0, 0, Math.PI * 2);
  ctx.fill();

  // Fluffy white chest ruff
  ctx.fillStyle = '#fffdf8';
  ctx.beginPath();
  ctx.ellipse(256, 355, 84, 86, 0, 0, Math.PI * 2);
  ctx.fill();

  // Short stubby paws
  for (const x of [205, 307]) {
    ctx.fillStyle = '#fffaf0';
    ctx.beginPath();
    ctx.ellipse(x, 434, 34, 22, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Big corgi ears
  for (const sign of [-1, 1] as const) {
    ctx.save();
    ctx.fillStyle = '#d79248';
    ctx.beginPath();
    ctx.moveTo(256 + sign * 48, 148);
    ctx.bezierCurveTo(256 + sign * 112, 42, 256 + sign * 164, 92, 256 + sign * 116, 198);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f4c0b8';
    ctx.beginPath();
    ctx.moveTo(256 + sign * 64, 150);
    ctx.bezierCurveTo(256 + sign * 106, 78, 256 + sign * 138, 112, 256 + sign * 106, 184);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Head
  const headGrad = ctx.createRadialGradient(244, 196, 18, 256, 218, 120);
  headGrad.addColorStop(0, '#f3c68c');
  headGrad.addColorStop(0.7, '#dc984d');
  headGrad.addColorStop(1, '#c07a34');
  ctx.fillStyle = headGrad;
  ctx.beginPath();
  ctx.ellipse(256, 218, 108, 92, 0, 0, Math.PI * 2);
  ctx.fill();

  // Corgi white blaze down nose & wide muzzle
  ctx.fillStyle = '#fffdf8';
  ctx.beginPath();
  ctx.ellipse(256, 186, 22, 46, 0, 0, Math.PI * 2);
  ctx.ellipse(256, 252, 74, 46, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes
  for (const ex of [212, 300]) {
    ctx.fillStyle = '#2c2119';
    ctx.beginPath();
    ctx.arc(ex, 210, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 4.5, 204, 4.8, 0, Math.PI * 2);
    ctx.arc(ex + 4, 215, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Happy dog nose & tongue
  ctx.fillStyle = '#2d231d';
  ctx.beginPath();
  ctx.ellipse(256, 236, 16, 12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.ellipse(251, 232, 5, 3, -0.3, 0, Math.PI * 2);
  ctx.fill();

  // Tongue
  ctx.fillStyle = '#f28b92';
  ctx.beginPath();
  ctx.ellipse(256, 266, 14, 17, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c85f67';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(256, 255);
  ctx.lineTo(256, 274);
  ctx.stroke();

  // Smile
  ctx.strokeStyle = '#503727';
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(256, 248);
  ctx.quadraticCurveTo(244, 264, 226, 254);
  ctx.moveTo(256, 248);
  ctx.quadraticCurveTo(268, 264, 286, 254);
  ctx.stroke();

  // Blush
  ctx.fillStyle = 'rgba(242, 139, 146, 0.34)';
  ctx.beginPath();
  ctx.ellipse(184, 242, 19, 11, 0, 0, Math.PI * 2);
  ctx.ellipse(328, 242, 19, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm sage bandana
  ctx.fillStyle = '#738764';
  ctx.beginPath();
  ctx.moveTo(192, 304);
  ctx.quadraticCurveTo(256, 324, 320, 304);
  ctx.lineTo(256, 368);
  ctx.closePath();
  ctx.fill();

  return c.toDataURL('image/png');
}

function renderSampleSamoyed(): string {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  ctx.clearRect(0, 0, 512, 512);

  // Fluffy cloud silhouette (overlapping cream puffs)
  const cloudPuffs: [number, number, number][] = [
    [256, 358, 116],
    [186, 368, 66],
    [326, 368, 66],
    [256, 226, 108],
    [172, 224, 58],
    [340, 224, 58],
    [256, 152, 68],
  ];
  for (const [x, y, r] of cloudPuffs) {
    const g = ctx.createRadialGradient(x - r * 0.15, y - r * 0.2, r * 0.1, x, y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.75, '#faf7f0');
    g.addColorStop(1, '#ebe4d8');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ears
  for (const sign of [-1, 1] as const) {
    ctx.fillStyle = '#f8f4ec';
    ctx.beginPath();
    ctx.moveTo(256 + sign * 48, 134);
    ctx.quadraticCurveTo(256 + sign * 96, 62, 256 + sign * 116, 162);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f0cbc5';
    ctx.beginPath();
    ctx.moveTo(256 + sign * 60, 134);
    ctx.quadraticCurveTo(256 + sign * 90, 92, 256 + sign * 100, 152);
    ctx.closePath();
    ctx.fill();
  }

  // Paws
  for (const x of [212, 300]) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x, 434, 31, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#dfd8ca';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Eyes (smiling dark almond eyes)
  for (const ex of [214, 298]) {
    ctx.fillStyle = '#25201c';
    ctx.beginPath();
    ctx.ellipse(ex, 212, 14, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 4, 206, 4.6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Samoyed smile + nose
  ctx.fillStyle = '#2b2420';
  ctx.beginPath();
  ctx.ellipse(256, 238, 16, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = '#3b312c';
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(222, 250);
  ctx.quadraticCurveTo(256, 276, 290, 250);
  ctx.stroke();

  // Warm rosy cheeks
  ctx.fillStyle = 'rgba(244, 160, 164, 0.35)';
  ctx.beginPath();
  ctx.ellipse(184, 238, 20, 12, 0, 0, Math.PI * 2);
  ctx.ellipse(328, 238, 20, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ribbon collar
  ctx.strokeStyle = '#d48a7a';
  ctx.lineWidth = 11;
  ctx.beginPath();
  ctx.arc(256, 254, 78, 0.3 * Math.PI, 0.7 * Math.PI);
  ctx.stroke();

  return c.toDataURL('image/png');
}

export const SAMPLE_PETS: SamplePet[] = [
  {
    id: 'sample-orange-cat',
    name: '橘宝',
    species: 'cat',
    tagline: '爱呼噜的圆脸大橘',
    renderDataUrl: renderSampleCat,
  },
  {
    id: 'sample-corgi',
    name: '团子',
    species: 'dog',
    tagline: '摇尾飞快的微笑柯基',
    renderDataUrl: renderSampleCorgi,
  },
  {
    id: 'sample-samoyed',
    name: '糯米',
    species: 'dog',
    tagline: '软乎乎的云朵萨摩耶',
    renderDataUrl: renderSampleSamoyed,
  },
];
