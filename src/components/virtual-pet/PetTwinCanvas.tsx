'use client';

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import {
  BACKDROP_OPTIONS,
  SPECIES_OPTIONS,
  ZONE_LABELS,
  detectZone,
  type InteractionTool,
  type PetSpecies,
  type PetZone,
  type ProcessedPetTwin,
  type StageBackdrop,
} from '@/lib/virtual-pet/types';

export interface PetTwinCanvasHandle {
  triggerAction: (kind: 'treat' | 'play') => void;
  exportCard: (meta: {
    name: string;
    levelTitle: string;
    level: number;
    petCount: number;
    moodLabel: string;
  }) => string | null;
}

interface PetTwinCanvasProps {
  twin: ProcessedPetTwin;
  species: PetSpecies;
  tool: InteractionTool;
  viewMode: 'pet' | 'orbit';
  plushDepth: number;
  coatLength: number;
  bodyPlump: number;
  backdrop: StageBackdrop;
  showZones: boolean;
  breathSpeed: number;
  onStrokeStart: (zone: PetZone) => void;
  onStrokeTick: (zone: PetZone, intensity: number) => void;
  onStrokeEnd: () => void;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  symbol: string;
  color: string;
  rotation: number;
  vr: number;
}

interface FlyingTreat {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  symbol: string;
}

const SHELL_LAYERS = 36;
const MESH_SEG = 40;
const FIELD_SIZE = 64;

const FUR_VERTEX_SHADER = /* glsl */ `
  attribute float aLayer;

  uniform sampler2D uFurMap;
  uniform sampler2D uCombField;
  uniform float uPlushDepth;
  uniform float uFurLength;
  uniform float uBodyPlump;
  uniform float uTime;
  uniform float uBreath;
  uniform float uWiggle;
  uniform float uSquash;
  uniform float uHop;

  varying vec2 vUv;
  varying float vLayer;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec2 vComb;
  varying float vSink;
  varying float vSheen;
  varying float vFurMask;
  varying vec2 vGrainDir;

  void main() {
    vUv = uv;
    vLayer = aLayer;

    vec4 furData = texture2D(uFurMap, uv);
    float depth = furData.r;
    float furMask = furData.g;
    float grainAngle = (furData.b * 2.0 - 1.0) * 3.14159265;
    vec2 grainDir = vec2(cos(grainAngle), sin(grainAngle));

    vec4 combData = texture2D(uCombField, uv);
    vec2 comb = combData.rg * 2.0 - 1.0;
    float sink = combData.b;
    float sheen = combData.a;

    vComb = comb;
    vSink = sink;
    vSheen = sheen;
    vFurMask = furMask;
    vGrainDir = grainDir;

    // Estimate smooth curved surface normal from depth gradient so shell extrusion fans out organically
    float eps = 1.0 / 64.0;
    float dL = texture2D(uFurMap, uv - vec2(eps, 0.0)).r;
    float dR = texture2D(uFurMap, uv + vec2(eps, 0.0)).r;
    float dD = texture2D(uFurMap, uv - vec2(0.0, eps)).r;
    float dU = texture2D(uFurMap, uv + vec2(0.0, eps)).r;
    float slope = (0.35 + uPlushDepth * 0.9);
    vec3 surfNormal = normalize(vec3((dL - dR) * slope * 2.8, (dD - dU) * slope * 2.8, 1.0));

    vec3 pos = position;
    // Plumpness widens the torso subtly while keeping the head balanced
    float torsoWeight = smoothstep(0.75, 0.15, uv.y);
    pos.x *= mix(1.0, uBodyPlump, 0.35 + 0.65 * torsoWeight);

    // Liquid-soft body volume + breathing expansion + palm depression
    float baseZ = depth * (0.12 + uPlushDepth * 0.42) * (1.0 + uBreath * 0.032);
    float depressedZ = baseZ - sink * 0.24 * (0.5 + 0.5 * depth);
    pos.z += depressedZ;

    // Volumetric shell extrusion along curved normal
    float h = aLayer;
    float h2 = h * h;
    float layerReach = h * uFurLength * furMask;
    pos += surfNormal * layerReach;

    // Natural fur grain flow + gentle gravity droop + tactile hand combing bend (quadratic so roots stay anchored)
    vec2 naturalFlow = grainDir * (0.022 * uFurLength) + vec2(0.0, -0.014 * uFurLength);
    vec2 handBend = comb * (0.58 * uFurLength + 0.085) * furMask;
    // Subtle organic breathing & purr micro-shiver at fur tips
    vec2 sway = vec2(
      sin(uTime * 2.1 + uv.y * 7.0 + uv.x * 4.0),
      cos(uTime * 1.7 + uv.x * 6.0)
    ) * (0.0035 * uFurLength);

    pos.xy += (naturalFlow + handBend + sway) * h2;
    // When fur is combed flat, tips also lie closer to the body surface
    float combMag = clamp(length(comb), 0.0, 1.0);
    pos.z -= combMag * 0.36 * layerReach * h;

    // Playful squash-stretch & wiggle
    pos.x *= 1.0 + uSquash * 0.18;
    pos.y *= 1.0 - uSquash * 0.14;
    pos.x += sin(uv.y * 5.0 + uTime * 26.0) * uWiggle * 0.04;
    pos.y += uHop;

    vec4 worldPos = modelMatrix * vec4(pos, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * surfNormal);
    vViewDir = normalize(cameraPosition - worldPos.xyz);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const FUR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform sampler2D uPhoto;
  uniform sampler2D uFurMap;
  uniform vec3 uLightDir;
  uniform vec3 uLightTint;
  uniform vec3 uRimColor;
  uniform float uDarkMode;
  uniform float uFurLength;

  varying vec2 vUv;
  varying float vLayer;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec2 vComb;
  varying float vSink;
  varying float vSheen;
  varying float vFurMask;
  varying vec2 vGrainDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  // Oriented elongated hair-strand field aligned with local fur grain + hand comb direction
  float furStrandDensity(vec2 uv, vec2 flowDir, float layer) {
    vec2 dir = normalize(flowDir + vec2(0.0001, -0.0001));
    vec2 perp = vec2(-dir.y, dir.x);
    // Project UV onto (across-hair, along-hair) so hairs are fine across and silky along
    float uAcross = dot(uv, perp);
    float uAlong = dot(uv, dir);

    // Fine velvety guard hairs (soft aspect ratio avoids synthetic comb stripes)
    float fine = valueNoise(vec2(uAcross * 240.0, uAlong * 96.0 - layer * 1.15));
    // Soft clumped undercoat tufts
    float tufts = valueNoise(vec2(uAcross * 112.0, uAlong * 54.0 - layer * 0.7));
    // Micro-strand plush shimmer
    float micro = hash21(floor(vec2(uAcross * 360.0, uAlong * 150.0)));

    return fine * 0.50 + tufts * 0.36 + micro * 0.14;
  }

  void main() {
    // Shift photo sample along comb vector on outer layers so coat markings sweep visibly with the hand
    vec2 sampleUv = clamp(vUv - vComb * (0.032 * vLayer * vFurMask), vec2(0.001), vec2(0.999));
    vec4 photo = texture2D(uPhoto, sampleUv);

    if (photo.a < 0.04) discard;

    vec3 N = normalize(vNormalW);
    vec3 V = normalize(vViewDir);
    vec3 L = normalize(uLightDir);

    float ndl = max(dot(N, L), 0.0);
    float halfLambert = ndl * 0.5 + 0.5;
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.1);

    // Base skin/undercoat shell: keeps eyes, nose & photo markings razor sharp & luminous
    if (vLayer < 0.005) {
      float sinkShade = 1.0 - vSink * 0.24;
      float baseLight = mix(0.88, 1.08, halfLambert) * sinkShade;
      vec3 baseCol = photo.rgb * baseLight * uLightTint;
      if (uDarkMode > 0.5) {
        baseCol *= 0.76;
        baseCol += uRimColor * fresnel * 0.26;
      }
      gl_FragColor = vec4(baseCol, photo.a);
      return;
    }

    // Skip tall fur shells over sharp facial details (eyes / nose) so gaze stays crystal clear
    if (vFurMask < 0.24 && vLayer > 0.24) discard;

    vec2 activeFlow = vGrainDir + vComb * 3.4;
    float density = furStrandDensity(vUv, activeFlow, vLayer);

    // Taper strands cleanly toward tips; outer silhouette edges stay dense & velvety
    float taper = mix(0.24, 0.91, pow(vLayer, 0.8));
    float coverage = smoothstep(taper - 0.12, taper + 0.08, density);
    if (coverage < 0.05) discard;

    // Warm root-to-tip AO (keeps white/cream coats luminous) + visible parting crease along stroked trail
    float combMag = clamp(length(vComb), 0.0, 1.0);
    float rootAO = mix(0.72, 1.12, pow(vLayer, 0.58));
    float partShade = 1.0 - combMag * (1.0 - vLayer * 0.6) * 0.42;
    float sinkShade = 1.0 - vSink * (1.0 - vLayer * 0.45) * 0.28;

    // Subtle per-strand color variation so coat feels rich and natural
    float strandTint = 0.94 + 0.14 * density;
    vec3 furCol = photo.rgb * strandTint * rootAO * partShade * sinkShade;

    // Kajiya-Kay inspired anisotropic silk sheen along stroked fur direction
    vec3 T = normalize(vec3(activeFlow.x, activeFlow.y, 0.25));
    vec3 H = normalize(L + V);
    float tdh = dot(T, H);
    float sinTH = sqrt(max(0.0, 1.0 - tdh * tdh));
    float silkSpec = pow(sinTH, 14.0) * (0.14 + vSheen * 0.44) * vLayer;

    // Bright natural diffuse + soft subsurface glow + luminous rim highlight (silvery in moonlight)
    float lit = mix(0.84, 1.12, halfLambert);
    vec3 col = furCol * lit * uLightTint;
    // Soft light scattering through upper fur tips keeps bright coats airy instead of grey
    col += photo.rgb * (0.09 * vLayer) * uLightTint;
    col += (photo.rgb * 0.3 + vec3(0.7)) * silkSpec * uLightTint;

    if (uDarkMode > 0.5) {
      col *= 0.74;
      // Crisp silvery moonlight rim & tip specular
      float moonRim = pow(fresnel, 1.45) * (0.48 + 0.88 * vLayer);
      col += uRimColor * moonRim;
      col += uRimColor * silkSpec * 0.65;
    } else {
      col += uRimColor * fresnel * (0.24 + 0.36 * vLayer);
    }

    // Soft tip feathering so overlapping shells blend into realistic velvet volume
    float tipFade = 1.0 - smoothstep(0.84, 1.0, vLayer) * 0.34;
    float outAlpha = photo.a * coverage * tipFade * mix(0.86, 0.98, 1.0 - vLayer * 0.35);

    gl_FragColor = vec4(col, outAlpha);
  }
`;

/**
 * Paints a soft, natural articulated 5-finger petting hand directly on the 2D overlay
 * with cast fur shadow, finger curl on press, and directional tilt.
 */
function drawRealisticHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  press: number,
  tool: InteractionTool,
  darkBackdrop: boolean,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle * 0.42 - 0.12 - press * 0.14);

  if (tool === 'brush') {
    // Sleek wooden grooming brush with soft bristles
    ctx.save();
    ctx.translate(12, 14);
    ctx.rotate(-0.35);
    ctx.shadowColor = darkBackdrop ? 'rgba(0,0,0,0.55)' : 'rgba(42,35,28,0.26)';
    ctx.shadowBlur = 16 - press * 6;
    ctx.shadowOffsetY = 10 - press * 6;

    // Handle
    const handleGrad = ctx.createLinearGradient(-8, 10, 8, 56);
    handleGrad.addColorStop(0, '#c79b6b');
    handleGrad.addColorStop(1, '#9c6f43');
    ctx.fillStyle = handleGrad;
    ctx.beginPath();
    ctx.roundRect(-8, 14, 16, 48, 8);
    ctx.fill();

    // Oval wooden back
    const headGrad = ctx.createRadialGradient(-6, -12, 4, 0, -6, 30);
    headGrad.addColorStop(0, '#dcb485');
    headGrad.addColorStop(1, '#a97b4c');
    ctx.fillStyle = headGrad;
    ctx.beginPath();
    ctx.ellipse(0, -6, 22, 27, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft highlight rim
    ctx.strokeStyle = 'rgba(255,245,228,0.45)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    ctx.restore();
    return;
  }

  // Hover lift vs pressed-into-fur scale
  const scale = 1.04 - press * 0.1;
  ctx.scale(scale, scale);

  // Soft cast shadow onto the pet's fur right beneath palm & fingertips
  ctx.save();
  ctx.translate(4, 16 - press * 10);
  const shGrad = ctx.createRadialGradient(0, 12, 6, 0, 14, 42);
  shGrad.addColorStop(0, darkBackdrop ? 'rgba(4,8,18,0.45)' : 'rgba(46,34,24,0.22)');
  shGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shGrad;
  ctx.beginPath();
  ctx.ellipse(4, 12, 34, 24, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const skinBase = ctx.createLinearGradient(-22, -24, 28, 42);
  skinBase.addColorStop(0, '#f8dcc8');
  skinBase.addColorStop(0.55, '#ecc0a4');
  skinBase.addColorStop(1, '#d7a184');

  const fingerEdge = 'rgba(150, 96, 72, 0.28)';

  // 4 gently curved fingers reaching forward onto the fur (curl slightly when pressed)
  const fingers = [
    { x: -16, y: -4, len: 29 - press * 4, w: 9.5, rot: -0.14 },
    { x: -5, y: -11, len: 35 - press * 5, w: 10.2, rot: -0.05 },
    { x: 7, y: -9, len: 33 - press * 4.5, w: 10, rot: 0.04 },
    { x: 18, y: -1, len: 26 - press * 3.5, w: 9, rot: 0.15 },
  ];

  for (const f of fingers) {
    ctx.save();
    ctx.translate(f.x, f.y + 18);
    ctx.rotate(f.rot);
    ctx.fillStyle = skinBase;
    ctx.strokeStyle = fingerEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(-f.w / 2, -f.len, f.w, f.len + 6, f.w * 0.5);
    ctx.fill();
    ctx.stroke();

    // Subtle soft fingernail tip
    ctx.fillStyle = 'rgba(255, 244, 238, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, -f.len + 4.5, f.w * 0.3, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Thumb on left side
  ctx.save();
  ctx.translate(-22, 24);
  ctx.rotate(-0.62 - press * 0.08);
  ctx.fillStyle = skinBase;
  ctx.strokeStyle = fingerEdge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(-5, -20, 10.5, 25, 5.2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Back of palm + wrist taper
  ctx.fillStyle = skinBase;
  ctx.strokeStyle = fingerEdge;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(-22, 16);
  ctx.quadraticCurveTo(-24, 38, -14, 52);
  ctx.lineTo(18, 52);
  ctx.quadraticCurveTo(26, 36, 24, 16);
  ctx.quadraticCurveTo(2, 6, -22, 16);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Soft knuckle warmth highlight
  const hl = ctx.createRadialGradient(-2, 16, 2, 0, 20, 22);
  hl.addColorStop(0, 'rgba(255, 246, 238, 0.36)');
  hl.addColorStop(1, 'rgba(255, 246, 238, 0)');
  ctx.fillStyle = hl;
  ctx.beginPath();
  ctx.ellipse(0, 18, 20, 14, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

const PetTwinCanvas = forwardRef<PetTwinCanvasHandle, PetTwinCanvasProps>(function PetTwinCanvas(
  {
    twin,
    species,
    tool,
    viewMode,
    plushDepth,
    coatLength,
    bodyPlump,
    backdrop,
    showZones,
    breathSpeed,
    onStrokeStart,
    onStrokeTick,
    onStrokeEnd,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const glCanvasRef = useRef<HTMLCanvasElement>(null);
  const fxCanvasRef = useRef<HTMLCanvasElement>(null);
  const [webglFallback, setWebglFallback] = useState(false);
  const [activeZone, setActiveZone] = useState<PetZone | null>(null);
  const [isStroking, setIsStroking] = useState(false);

  const propsRef = useRef({
    species,
    tool,
    viewMode,
    plushDepth,
    coatLength,
    bodyPlump,
    backdrop,
    breathSpeed,
    onStrokeStart,
    onStrokeTick,
    onStrokeEnd,
  });
  propsRef.current = {
    species,
    tool,
    viewMode,
    plushDepth,
    coatLength,
    bodyPlump,
    backdrop,
    breathSpeed,
    onStrokeStart,
    onStrokeTick,
    onStrokeEnd,
  };

  // Persistent 64x64 fur-combing & soft-body sinking field
  const combX = useRef(new Float32Array(FIELD_SIZE * FIELD_SIZE));
  const combY = useRef(new Float32Array(FIELD_SIZE * FIELD_SIZE));
  const sinkF = useRef(new Float32Array(FIELD_SIZE * FIELD_SIZE));
  const sheenF = useRef(new Float32Array(FIELD_SIZE * FIELD_SIZE));
  const combBytes = useRef(new Uint8Array(FIELD_SIZE * FIELD_SIZE * 4));

  const stateRef = useRef({
    pointerDown: false,
    pointerInside: false,
    px: 0.5,
    py: 0.5,
    lastPx: 0.5,
    lastPy: 0.5,
    handPress: 0,
    strokeAccum: 0,
    lastZone: 'head' as PetZone,
    orbitYaw: 0,
    orbitPitch: 0,
    targetOrbitYaw: 0,
    targetOrbitPitch: 0,
    leanX: 0,
    leanY: 0,
    bounceEnergy: 0,
    wiggleEnergy: 0,
    squashY: 0,
    handAngle: 0,
    spacePetting: false,
    spacePhase: 0,
    particles: [] as Particle[],
    treats: [] as FlyingTreat[],
    fallbackImg: null as HTMLImageElement | null,
  });

  const paintCombField = (
    nx: number,
    ny: number,
    dx: number,
    dy: number,
    pressure: number,
    radiusNorm: number,
  ) => {
    const cx = combX.current;
    const cy = combY.current;
    const sk = sinkF.current;
    const sh = sheenF.current;

    // UV space: u = nx, v = 1 - ny
    const u0 = nx;
    const v0 = 1 - ny;
    const rPx = Math.ceil(radiusNorm * FIELD_SIZE);
    const gx0 = Math.round(u0 * (FIELD_SIZE - 1));
    const gy0 = Math.round(v0 * (FIELD_SIZE - 1));

    const minX = Math.max(0, gx0 - rPx);
    const maxX = Math.min(FIELD_SIZE - 1, gx0 + rPx);
    const minY = Math.max(0, gy0 - rPx);
    const maxY = Math.min(FIELD_SIZE - 1, gy0 + rPx);

    const invR2 = 1 / Math.max(0.0001, radiusNorm * radiusNorm);
    // Convert screen delta (dy down) into UV comb vector (dv up)
    const dirX = Math.max(-1, Math.min(1, dx * 38));
    const dirY = Math.max(-1, Math.min(1, -dy * 38));

    for (let gy = minY; gy <= maxY; gy++) {
      const v = gy / (FIELD_SIZE - 1);
      const dv = v - v0;
      for (let gx = minX; gx <= maxX; gx++) {
        const u = gx / (FIELD_SIZE - 1);
        const du = u - u0;
        const d2 = du * du + dv * dv;
        const w = Math.exp(-d2 * invR2 * 2.2);
        if (w < 0.02) continue;

        const idx = gy * FIELD_SIZE + gx;
        cx[idx] = Math.max(-1, Math.min(1, cx[idx] * (1 - w * 0.42) + dirX * w * 0.95));
        cy[idx] = Math.max(-1, Math.min(1, cy[idx] * (1 - w * 0.42) + dirY * w * 0.95));
        sk[idx] = Math.min(1, Math.max(sk[idx], w * pressure));
        sh[idx] = Math.min(1, sh[idx] + w * 0.72);
      }
    }
  };

  const spawnSubtleParticles = (
    cx: number,
    cy: number,
    count: number,
    kind: 'gleam' | 'heart' | 'star',
  ) => {
    const s = stateRef.current;
    const palette = twin.palette;
    const cfg =
      kind === 'gleam'
        ? { symbols: ['·', '✦', '✧'], colors: [palette.glow, '#fff4dc', '#e9c889'] }
        : kind === 'heart'
          ? { symbols: ['♥', '·'], colors: ['#e38c84', palette.glow, '#f2b1a8'] }
          : { symbols: ['✦', '★'], colors: ['#f2c265', palette.glow, '#a5bd8a'] };

    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.3;
      const speed = 22 + Math.random() * 44;
      s.particles.push({
        x: cx + (Math.random() - 0.5) * 30,
        y: cy + (Math.random() - 0.5) * 20,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 12,
        size: kind === 'gleam' ? 9 + Math.random() * 6 : 12 + Math.random() * 8,
        life: 0,
        maxLife: 0.7 + Math.random() * 0.5,
        symbol: cfg.symbols[Math.floor(Math.random() * cfg.symbols.length)],
        color: cfg.colors[Math.floor(Math.random() * cfg.colors.length)],
        rotation: (Math.random() - 0.5) * 0.4,
        vr: (Math.random() - 0.5) * 1.1,
      });
    }
    if (s.particles.length > 60) {
      s.particles.splice(0, s.particles.length - 60);
    }
  };

  useImperativeHandle(ref, () => ({
    triggerAction(kind: 'treat' | 'play') {
      const s = stateRef.current;
      const el = containerRef.current;
      const w = el?.clientWidth || 520;
      const h = el?.clientHeight || 500;
      if (kind === 'treat') {
        const spec = SPECIES_OPTIONS.find((o) => o.id === propsRef.current.species);
        s.treats.push({
          startX: w * (0.22 + Math.random() * 0.56),
          startY: h * 0.92,
          targetX: w * 0.5,
          targetY: h * 0.44,
          progress: 0,
          symbol: spec?.treatIcon || '🐟',
        });
      } else {
        s.bounceEnergy = 1;
        s.wiggleEnergy = 0.9;
        s.squashY = 0.16;
        paintCombField(0.5, 0.5, 0.05, -0.05, 0.65, 0.22);
        spawnSubtleParticles(w * 0.5, h * 0.42, 8, 'star');
      }
    },
    exportCard(meta) {
      const glCanvas = glCanvasRef.current;
      if (!glCanvas) return null;
      const card = document.createElement('canvas');
      card.width = 900;
      card.height = 1080;
      const ctx = card.getContext('2d');
      if (!ctx) return null;

      const bgInfo =
        BACKDROP_OPTIONS.find((b) => b.id === propsRef.current.backdrop) ?? BACKDROP_OPTIONS[0];

      ctx.fillStyle = '#fffdf9';
      ctx.fillRect(0, 0, card.width, card.height);

      const pad = 54;
      const photoW = card.width - pad * 2;
      const photoH = 770;
      const grad = ctx.createRadialGradient(
        card.width / 2,
        pad + photoH * 0.4,
        40,
        card.width / 2,
        pad + photoH * 0.5,
        photoW * 0.72,
      );
      grad.addColorStop(0, bgInfo.dark ? '#2b364d' : '#ffffff');
      grad.addColorStop(1, bgInfo.canvasBg);
      ctx.fillStyle = grad;
      ctx.fillRect(pad, pad, photoW, photoH);

      const srcW = glCanvas.width || 600;
      const srcH = glCanvas.height || 600;
      const scale = Math.min(photoW / srcW, photoH / srcH);
      const drawW = srcW * scale;
      const drawH = srcH * scale;
      ctx.drawImage(
        glCanvas,
        pad + (photoW - drawW) / 2,
        pad + (photoH - drawH) / 2,
        drawW,
        drawH,
      );

      ctx.strokeStyle = 'rgba(39, 51, 46, 0.08)';
      ctx.lineWidth = 2;
      ctx.strokeRect(pad, pad, photoW, photoH);

      ctx.fillStyle = '#27332e';
      ctx.font = '600 42px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText(meta.name || '我的小可爱', pad, pad + photoH + 88);

      ctx.fillStyle = '#66735b';
      ctx.font = '500 24px "Noto Sans SC", system-ui, sans-serif';
      ctx.fillText(
        `Lv.${meta.level} ${meta.levelTitle}  ·  已撸 ${meta.petCount} 次  ·  ${meta.moodLabel}`,
        pad,
        pad + photoH + 138,
      );

      ctx.fillStyle = '#9aa392';
      ctx.font = '500 20px "Noto Sans SC", system-ui, sans-serif';
      const today = new Date().toISOString().slice(0, 10);
      ctx.fillText(`PAWTIQUE · 虚拟宠物孪生档案 · ${today}`, pad, pad + photoH + 186);

      return card.toDataURL('image/png');
    },
  }));

  // Spacebar shortcut: continuous gentle petting across head & back
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.code !== 'Space' ||
        e.repeat ||
        (e.target instanceof HTMLElement &&
          (e.target.tagName === 'INPUT' ||
            e.target.tagName === 'TEXTAREA' ||
            e.target.tagName === 'SELECT'))
      ) {
        return;
      }
      e.preventDefault();
      stateRef.current.spacePetting = true;
      stateRef.current.pointerInside = true;
      setIsStroking(true);
      propsRef.current.onStrokeStart('head');
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !stateRef.current.spacePetting) return;
      stateRef.current.spacePetting = false;
      setIsStroking(false);
      setActiveZone(null);
      propsRef.current.onStrokeEnd();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useEffect(() => {
    const img = new Image();
    img.src = twin.cutoutDataUrl;
    img.onload = () => {
      stateRef.current.fallbackImg = img;
    };
  }, [twin.cutoutDataUrl]);

  // Main Three.js 28-Layer Volumetric GLSL Shell Fur + 2D Hand Overlay Loop
  useEffect(() => {
    const container = containerRef.current;
    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!container || !glCanvas || !fxCanvas) return;

    // Reset comb field cleanly on new twin
    combX.current.fill(0);
    combY.current.fill(0);
    sinkF.current.fill(0);
    sheenF.current.fill(0);

    const clampedAspect = Math.max(0.65, Math.min(1.55, twin.aspect || 1));
    const meshH = clampedAspect >= 1 ? 2.2 / clampedAspect : 2.2;
    const meshW = meshH * clampedAspect;

    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let camera: THREE.PerspectiveCamera | null = null;
    let furInstanced: THREE.InstancedMesh | null = null;
    let shadowMesh: THREE.Mesh | null = null;
    let photoTex: THREE.Texture | null = null;
    let furMapTex: THREE.DataTexture | null = null;
    let combTex: THREE.DataTexture | null = null;
    let geo: THREE.PlaneGeometry | null = null;
    let mat: THREE.ShaderMaterial | null = null;
    let use2dFallback = false;

    try {
      renderer = new THREE.WebGLRenderer({
        canvas: glCanvas,
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
      camera.position.set(0, 0.04, 4.35);

      // Soft contact shadow under pet on sofa/cushion
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = 128;
      shadowCanvas.height = 128;
      const sctx = shadowCanvas.getContext('2d')!;
      const sg = sctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      sg.addColorStop(0, 'rgba(26, 30, 34, 0.3)');
      sg.addColorStop(0.55, 'rgba(26, 30, 34, 0.11)');
      sg.addColorStop(1, 'rgba(26, 30, 34, 0)');
      sctx.fillStyle = sg;
      sctx.fillRect(0, 0, 128, 128);
      const shadowTex = new THREE.CanvasTexture(shadowCanvas);
      shadowMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(meshW * 0.96, meshW * 0.34),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
      );
      shadowMesh.position.set(0, -meshH * 0.49, -0.25);
      scene.add(shadowMesh);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = twin.cutoutDataUrl;
      photoTex = new THREE.Texture(img);
      photoTex.colorSpace = THREE.SRGBColorSpace;
      photoTex.minFilter = THREE.LinearFilter;
      photoTex.magFilter = THREE.LinearFilter;
      img.onload = () => {
        if (photoTex) photoTex.needsUpdate = true;
      };

      furMapTex = new THREE.DataTexture(
        twin.furMapData,
        twin.furMapSize,
        twin.furMapSize,
        THREE.RGBAFormat,
      );
      furMapTex.minFilter = THREE.LinearFilter;
      furMapTex.magFilter = THREE.LinearFilter;
      furMapTex.needsUpdate = true;

      // Initialize neutral comb texture (0.5 = zero vector, 0 = zero sink/sheen)
      const cb = combBytes.current;
      for (let i = 0; i < FIELD_SIZE * FIELD_SIZE; i++) {
        cb[i * 4] = 128;
        cb[i * 4 + 1] = 128;
        cb[i * 4 + 2] = 0;
        cb[i * 4 + 3] = 0;
      }
      combTex = new THREE.DataTexture(cb, FIELD_SIZE, FIELD_SIZE, THREE.RGBAFormat);
      combTex.minFilter = THREE.LinearFilter;
      combTex.magFilter = THREE.LinearFilter;
      combTex.needsUpdate = true;

      geo = new THREE.PlaneGeometry(meshW, meshH, MESH_SEG, MESH_SEG);
      const layers = new Float32Array(SHELL_LAYERS);
      for (let i = 0; i < SHELL_LAYERS; i++) {
        layers[i] = i / (SHELL_LAYERS - 1);
      }
      geo.setAttribute('aLayer', new THREE.InstancedBufferAttribute(layers, 1));

      mat = new THREE.ShaderMaterial({
        vertexShader: FUR_VERTEX_SHADER,
        fragmentShader: FUR_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: true,
        side: THREE.DoubleSide,
        uniforms: {
          uPhoto: { value: photoTex },
          uFurMap: { value: furMapTex },
          uCombField: { value: combTex },
          uPlushDepth: { value: propsRef.current.plushDepth },
          uFurLength: { value: 0.05 + propsRef.current.coatLength * 0.17 },
          uBodyPlump: { value: propsRef.current.bodyPlump },
          uTime: { value: 0 },
          uBreath: { value: 0 },
          uWiggle: { value: 0 },
          uSquash: { value: 0 },
          uHop: { value: 0 },
          uLightDir: { value: new THREE.Vector3(0.45, 0.7, 0.85).normalize() },
          uLightTint: { value: new THREE.Color('#fff8ec') },
          uRimColor: { value: new THREE.Color('#ffe7b8') },
          uDarkMode: { value: 0 },
        },
      });

      furInstanced = new THREE.InstancedMesh(geo, mat, SHELL_LAYERS);
      const identity = new THREE.Matrix4();
      for (let i = 0; i < SHELL_LAYERS; i++) {
        furInstanced.setMatrixAt(i, identity);
      }
      furInstanced.instanceMatrix.needsUpdate = true;
      furInstanced.frustumCulled = false;
      scene.add(furInstanced);
      setWebglFallback(false);
    } catch {
      use2dFallback = true;
      setWebglFallback(true);
    }

    let rafId = 0;
    let lastTime = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.033, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const t = now * 0.001;
      const p = propsRef.current;
      const s = stateRef.current;

      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (fxCanvas.width !== Math.round(w * dpr) || fxCanvas.height !== Math.round(h * dpr)) {
        fxCanvas.width = Math.round(w * dpr);
        fxCanvas.height = Math.round(h * dpr);
      }
      if (renderer && camera) {
        if (glCanvas.width !== Math.round(w * dpr) || glCanvas.height !== Math.round(h * dpr)) {
          renderer.setSize(w, h, false);
          camera.aspect = w / h;
          camera.updateProjectionMatrix();
        }
      } else if (use2dFallback) {
        if (glCanvas.width !== Math.round(w * dpr) || glCanvas.height !== Math.round(h * dpr)) {
          glCanvas.width = Math.round(w * dpr);
          glCanvas.height = Math.round(h * dpr);
        }
      }

      // Spacebar auto-petting motion along head & back
      if (s.spacePetting && p.viewMode === 'pet') {
        s.spacePhase += dt * 2.1;
        const prevX = s.px;
        const prevY = s.py;
        s.px = 0.5 + Math.sin(s.spacePhase * 0.7) * 0.07;
        s.py = 0.34 + Math.sin(s.spacePhase) * 0.16;
        const dx = s.px - prevX;
        const dy = s.py - prevY;
        s.handAngle = Math.max(-0.5, Math.min(0.5, dx * 20));
        paintCombField(s.px, s.py, dx, dy, 0.85, 0.16);
        s.strokeAccum += Math.hypot(dx, dy);
        if (s.strokeAccum > 0.11) {
          s.strokeAccum = 0;
          const z = detectZone(s.px, s.py);
          setActiveZone(z);
          p.onStrokeTick(z, 0.75);
          spawnSubtleParticles(s.px * w, s.py * h, 1, 'gleam');
        }
      }

      // Smooth hand press depth
      const targetPress = (s.pointerDown || s.spacePetting) && p.viewMode === 'pet' ? 1 : 0;
      s.handPress += (targetPress - s.handPress) * Math.min(1, dt * 14);

      // Decay persistent fur-comb field organically (fur slowly springs back over ~3.5s, sink rebounds faster)
      const cx = combX.current;
      const cy = combY.current;
      const sk = sinkF.current;
      const sh = sheenF.current;
      const cb = combBytes.current;

      const combDecay = Math.exp(-dt * 0.28);
      const sinkDecay = Math.exp(-dt * 3.8);
      const sheenDecay = Math.exp(-dt * 0.45);

      for (let i = 0; i < FIELD_SIZE * FIELD_SIZE; i++) {
        cx[i] *= combDecay;
        cy[i] *= combDecay;
        sk[i] *= sinkDecay;
        sh[i] *= sheenDecay;

        const o = i * 4;
        cb[o] = Math.round((cx[i] * 0.5 + 0.5) * 255);
        cb[o + 1] = Math.round((cy[i] * 0.5 + 0.5) * 255);
        cb[o + 2] = Math.round(sk[i] * 255);
        cb[o + 3] = Math.round(sh[i] * 255);
      }
      if (combTex) combTex.needsUpdate = true;

      // Body emotion dynamics
      s.bounceEnergy = Math.max(0, s.bounceEnergy - dt * 1.45);
      s.wiggleEnergy = Math.max(0, s.wiggleEnergy - dt * 1.55);
      s.squashY *= Math.exp(-dt * 7.5);

      const goalLeanX = s.pointerInside ? (s.px - 0.5) * (s.pointerDown ? 0.3 : 0.14) : 0;
      const goalLeanY = s.pointerInside ? (s.py - 0.5) * (s.pointerDown ? 0.22 : 0.1) : 0;
      s.leanX += (goalLeanX - s.leanX) * Math.min(1, dt * 7);
      s.leanY += (goalLeanY - s.leanY) * Math.min(1, dt * 7);

      if (p.viewMode === 'pet') {
        s.targetOrbitYaw *= Math.exp(-dt * 5);
        s.targetOrbitPitch *= Math.exp(-dt * 5);
      }
      s.orbitYaw += (s.targetOrbitYaw - s.orbitYaw) * Math.min(1, dt * 8);
      s.orbitPitch += (s.targetOrbitPitch - s.orbitPitch) * Math.min(1, dt * 8);

      const breath = Math.sin(t * p.breathSpeed * Math.PI);
      const hopOffset = Math.sin(s.bounceEnergy * Math.PI * 2) * s.bounceEnergy * 0.22;
      const purrShiver =
        (s.pointerDown || s.spacePetting) && p.viewMode === 'pet'
          ? Math.sin(t * 54) * 0.003
          : 0;

      if (renderer && scene && camera && furInstanced && mat) {
        const bgInfo = BACKDROP_OPTIONS.find((b) => b.id === p.backdrop) ?? BACKDROP_OPTIONS[0];
        mat.uniforms.uPlushDepth.value = p.plushDepth;
        mat.uniforms.uFurLength.value = 0.042 + p.coatLength * 0.115;
        mat.uniforms.uBodyPlump.value = p.bodyPlump;
        mat.uniforms.uTime.value = t;
        mat.uniforms.uBreath.value = breath;
        mat.uniforms.uWiggle.value = s.wiggleEnergy;
        mat.uniforms.uSquash.value =
          s.squashY + ((s.pointerDown || s.spacePetting) && p.viewMode === 'pet' ? 0.035 : 0);
        mat.uniforms.uHop.value = hopOffset + breath * 0.018;
        mat.uniforms.uLightTint.value.set(bgInfo.lightTint);
        mat.uniforms.uRimColor.value.set(bgInfo.rimColor);
        mat.uniforms.uDarkMode.value = bgInfo.dark ? 1.0 : 0.0;

        const idleSway = Math.sin(t * 0.85) * 0.028;
        furInstanced.rotation.y = s.orbitYaw + s.leanX + idleSway;
        furInstanced.rotation.x = s.orbitPitch + s.leanY * 0.78;
        furInstanced.rotation.z = -s.leanX * 0.14;
        furInstanced.position.set(purrShiver, 0, 0);

        if (shadowMesh) {
          const shadowScale = Math.max(0.68, 1 - hopOffset * 0.85) * (0.92 + p.bodyPlump * 0.08);
          shadowMesh.scale.set(shadowScale, shadowScale, 1);
        }

        renderer.render(scene, camera);
      } else if (use2dFallback && s.fallbackImg) {
        const ctx2 = glCanvas.getContext('2d');
        if (ctx2) {
          ctx2.save();
          ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx2.clearRect(0, 0, w, h);
          const scale = Math.min((w * 0.72) / s.fallbackImg.width, (h * 0.72) / s.fallbackImg.height);
          const dw = s.fallbackImg.width * scale * p.bodyPlump;
          const dh = s.fallbackImg.height * scale;
          ctx2.translate(w / 2 + purrShiver * 120, h / 2 - hopOffset * 180 + breath * 3);
          ctx2.rotate(s.leanX * 0.16);
          ctx2.drawImage(s.fallbackImg, -dw / 2, -dh / 2, dw, dh);
          ctx2.restore();
        }
      }

      // Render 2D overlay (subtle gleams, flying treats, and realistic articulated hand)
      const fctx = fxCanvas.getContext('2d');
      if (fctx) {
        const bgInfo = BACKDROP_OPTIONS.find((b) => b.id === p.backdrop) ?? BACKDROP_OPTIONS[0];
        fctx.save();
        fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        fctx.clearRect(0, 0, w, h);

        // Flying treats arc
        for (let i = s.treats.length - 1; i >= 0; i--) {
          const tr = s.treats[i];
          tr.progress += dt * 1.65;
          if (tr.progress >= 1) {
            s.treats.splice(i, 1);
            s.bounceEnergy = 0.82;
            s.squashY = 0.14;
            paintCombField(0.5, 0.45, 0, 0.04, 0.7, 0.18);
            spawnSubtleParticles(tr.targetX, tr.targetY, 7, 'heart');
            continue;
          }
          const k = tr.progress;
          const tx = tr.startX + (tr.targetX - tr.startX) * k;
          const ty = tr.startY + (tr.targetY - tr.startY) * k - Math.sin(k * Math.PI) * 115;
          const sc = 1.2 - k * 0.45;
          fctx.save();
          fctx.translate(tx, ty);
          fctx.rotate(k * Math.PI * 1.3);
          fctx.font = `${Math.round(32 * sc)}px system-ui, sans-serif`;
          fctx.textAlign = 'center';
          fctx.textBaseline = 'middle';
          fctx.fillText(tr.symbol, 0, 0);
          fctx.restore();
        }

        // Subtle atmospheric gleam/heart particles
        for (let i = s.particles.length - 1; i >= 0; i--) {
          const pt = s.particles[i];
          pt.life += dt;
          if (pt.life >= pt.maxLife) {
            s.particles.splice(i, 1);
            continue;
          }
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 18 * dt;
          pt.rotation += pt.vr * dt;
          const ratio = pt.life / pt.maxLife;
          const alpha = (ratio < 0.2 ? ratio / 0.2 : 1 - (ratio - 0.2) / 0.8) * 0.82;

          fctx.save();
          fctx.globalAlpha = Math.max(0, alpha);
          fctx.translate(pt.x, pt.y);
          fctx.rotate(pt.rotation);
          fctx.fillStyle = pt.color;
          fctx.font = `500 ${Math.round(pt.size)}px system-ui, sans-serif`;
          fctx.textAlign = 'center';
          fctx.textBaseline = 'middle';
          fctx.fillText(pt.symbol, 0, 0);
          fctx.restore();
        }

        // Realistic articulated petting hand or grooming brush
        if (
          (s.pointerInside || s.spacePetting) &&
          p.viewMode === 'pet' &&
          (p.tool === 'pet' || p.tool === 'brush')
        ) {
          drawRealisticHand(
            fctx,
            s.px * w,
            s.py * h,
            s.handAngle,
            s.handPress,
            p.tool,
            Boolean(bgInfo.dark),
          );
        }

        fctx.restore();
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      geo?.dispose();
      mat?.dispose();
      photoTex?.dispose();
      furMapTex?.dispose();
      combTex?.dispose();
      renderer?.dispose();
    };
  }, [twin]);

  const getRelativePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { nx: 0.5, ny: 0.5, x: 0, y: 0 };
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    return {
      nx: Math.max(0, Math.min(1, x / rect.width)),
      ny: Math.max(0, Math.min(1, y / rect.height)),
      x,
      y,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = stateRef.current;
    const { nx, ny, x, y } = getRelativePointer(e);
    e.currentTarget.setPointerCapture(e.pointerId);

    s.pointerDown = true;
    s.pointerInside = true;
    s.px = nx;
    s.py = ny;
    s.lastPx = nx;
    s.lastPy = ny;
    s.strokeAccum = 0;

    if (viewMode === 'orbit') return;

    if (tool === 'treat') {
      const spec = SPECIES_OPTIONS.find((o) => o.id === species);
      const h = containerRef.current?.clientHeight || 500;
      s.treats.push({
        startX: x,
        startY: Math.max(y, h * 0.78),
        targetX: (containerRef.current?.clientWidth || 500) * 0.5,
        targetY: h * 0.44,
        progress: 0,
        symbol: spec?.treatIcon || '🐟',
      });
      onStrokeStart('chin');
      return;
    }

    if (tool === 'play') {
      s.bounceEnergy = 1;
      s.wiggleEnergy = 0.9;
      s.squashY = 0.15;
      paintCombField(nx, ny, 0.04, -0.05, 0.8, 0.18);
      spawnSubtleParticles(x, y, 6, 'star');
      onStrokeStart(detectZone(nx, ny));
      return;
    }

    const zone = detectZone(nx, ny);
    s.lastZone = zone;
    setActiveZone(zone);
    setIsStroking(true);
    paintCombField(nx, ny, 0, 0, 0.75, tool === 'brush' ? 0.18 : 0.15);
    onStrokeStart(zone);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = stateRef.current;
    const { nx, ny, x, y } = getRelativePointer(e);
    const dx = nx - s.lastPx;
    const dy = ny - s.lastPy;
    const speed = Math.hypot(dx, dy);

    s.pointerInside = true;
    s.px = nx;
    s.py = ny;
    s.lastPx = nx;
    s.lastPy = ny;

    if (speed > 0.0015) {
      s.handAngle = Math.max(-0.75, Math.min(0.75, dx * 22));
    }

    if (!s.pointerDown) return;

    if (viewMode === 'orbit') {
      s.targetOrbitYaw = Math.max(-0.95, Math.min(0.95, s.targetOrbitYaw + dx * 2.8));
      s.targetOrbitPitch = Math.max(-0.48, Math.min(0.48, s.targetOrbitPitch + dy * 1.9));
      return;
    }

    if (tool !== 'pet' && tool !== 'brush') return;

    const zone = detectZone(nx, ny);
    if (zone !== s.lastZone) {
      s.lastZone = zone;
      setActiveZone(zone);
    }

    const pressure = Math.min(1, 0.65 + speed * 14);
    paintCombField(nx, ny, dx, dy, pressure, tool === 'brush' ? 0.19 : 0.155);

    if (zone === 'belly') {
      s.wiggleEnergy = Math.min(0.75, s.wiggleEnergy + speed * 3.8);
    }

    s.strokeAccum += speed;
    if (s.strokeAccum > 0.09) {
      s.strokeAccum = 0;
      spawnSubtleParticles(x, y, 1, tool === 'brush' ? 'gleam' : 'heart');
      onStrokeTick(zone, Math.min(1, speed * 14));
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(7);
        } catch {
          // ignore unsupported platforms
        }
      }
    }
  };

  const handlePointerUp = () => {
    const s = stateRef.current;
    if (!s.pointerDown) return;
    s.pointerDown = false;
    setIsStroking(false);
    setActiveZone(null);
    onStrokeEnd();
  };

  const handlePointerLeave = () => {
    const s = stateRef.current;
    s.pointerInside = false;
    if (s.pointerDown) {
      s.pointerDown = false;
      setIsStroking(false);
      setActiveZone(null);
      onStrokeEnd();
    }
  };

  const bgInfo = BACKDROP_OPTIONS.find((b) => b.id === backdrop) ?? BACKDROP_OPTIONS[0];

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      style={{ background: bgInfo.gradient }}
      className={`relative w-full h-[460px] sm:h-[520px] lg:h-[590px] rounded-[24px] overflow-hidden select-none touch-none transition-colors duration-300 ${
        viewMode === 'orbit'
          ? 'cursor-grab active:cursor-grabbing'
          : tool === 'pet' || tool === 'brush'
            ? 'cursor-none'
            : 'cursor-pointer'
      }`}
      aria-label="真实毛发虚拟宠物孪生互动舞台，可滑动抚摸宠物"
    >
      {/* Subtle atmospheric light halo */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background: bgInfo.dark
            ? `radial-gradient(circle at 50% 42%, rgba(188,214,255,${isStroking ? '0.16' : '0.09'}) 0%, transparent 62%)`
            : `radial-gradient(circle at 50% 46%, ${twin.palette.glow}${isStroking ? '45' : '24'} 0%, transparent 62%)`,
        }}
      />

      {/* 36-Layer GLSL Volumetric Shell Fur Canvas */}
      <canvas ref={glCanvasRef} className="absolute inset-0 w-full h-full block" />

      {/* Articulated Hand + Subtle FX Overlay */}
      <canvas ref={fxCanvasRef} className="pointer-events-none absolute inset-0 w-full h-full block" />

      {/* Optional Touch Zone Guide */}
      {showZones && viewMode === 'pet' && (
        <div className="pointer-events-none absolute inset-x-[18%] inset-y-[13%] flex flex-col justify-between text-xs font-medium">
          {(
            [
              { key: 'head', label: '头顶 / 耳朵 · 歪头贴贴', h: 'h-[26%]' },
              { key: 'chin', label: '脸颊 / 下巴 · 呼噜开关', h: 'h-[22%]' },
              { key: 'back', label: '背部绒毛 · 顺毛分缕', h: 'h-[24%]' },
              { key: 'belly', label: '软软肚皮 · 怕痒轻扭', h: 'h-[22%]' },
            ] as const
          ).map((z) => (
            <div
              key={z.key}
              className={`${z.h} rounded-2xl border border-dashed flex items-center justify-center transition-colors duration-200 ${
                activeZone === z.key
                  ? 'border-[#b86535] bg-[#f7eae0]/80 text-[#1f2922]'
                  : bgInfo.dark
                    ? 'border-white/30 bg-white/5 text-white/85'
                    : 'border-[#4d594e]/40 bg-white/45 text-[#1f2922]'
              }`}
            >
              {z.label}
            </div>
          ))}
        </div>
      )}

      {/* Subtle stage whisper (positioned above the floating dock) */}
      <div
        className={`pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded-full text-xs font-medium backdrop-blur-md border whitespace-nowrap transition-opacity duration-200 ${
          bgInfo.dark
            ? 'bg-[#0b1020]/60 text-[#dbe6ff] border-white/15'
            : 'bg-white/80 text-[#3c483d] border-[#e5dfd3]'
        }`}
      >
        {viewMode === 'orbit'
          ? '拖动 3D 环视 36 层立体毛发'
          : activeZone
            ? `正在抚摸：${ZONE_LABELS[activeZone]}`
            : webglFallback
              ? '按住滑动或按住空格键抚摸'
              : '按住滑动拨动毛流 · 或按住 Space 持续撸毛'}
      </div>
    </div>
  );
});

export default PetTwinCanvas;
