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
  alpha: number;
  life: number;
  maxLife: number;
  symbol: string;
  color: string;
  rotation: number;
  vr: number;
}

interface TrailPoint {
  x: number;
  y: number;
  age: number;
}

interface FlyingTreat {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  progress: number;
  symbol: string;
}

const GRID_SEG = 28;
const GRID_VERTS = (GRID_SEG + 1) * (GRID_SEG + 1);

function sampleDepth(depthMap: Float32Array, size: number, u: number, v: number): number {
  const x = Math.max(0, Math.min(size - 1, u * (size - 1)));
  const y = Math.max(0, Math.min(size - 1, (1 - v) * (size - 1)));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(size - 1, x0 + 1);
  const y1 = Math.min(size - 1, y0 + 1);
  const fx = x - x0;
  const fy = y - y0;
  const d00 = depthMap[y0 * size + x0];
  const d10 = depthMap[y0 * size + x1];
  const d01 = depthMap[y1 * size + x0];
  const d11 = depthMap[y1 * size + x1];
  return (d00 * (1 - fx) + d10 * fx) * (1 - fy) + (d01 * (1 - fx) + d11 * fx) * fy;
}

const PetTwinCanvas = forwardRef<PetTwinCanvasHandle, PetTwinCanvasProps>(function PetTwinCanvas(
  {
    twin,
    species,
    tool,
    viewMode,
    plushDepth,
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

  // Latest props in refs so the 60fps animation loop stays steady without rebuilding WebGL
  const propsRef = useRef({
    species,
    tool,
    viewMode,
    plushDepth,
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
    backdrop,
    breathSpeed,
    onStrokeStart,
    onStrokeTick,
    onStrokeEnd,
  };

  // Interactive runtime state shared across pointer events and RAF
  const stateRef = useRef({
    pointerDown: false,
    pointerInside: false,
    px: 0.5,
    py: 0.5,
    lastPx: 0.5,
    lastPy: 0.5,
    strokeAccum: 0,
    lastZone: 'head' as PetZone,
    orbitYaw: 0,
    orbitPitch: 0,
    targetOrbitYaw: 0,
    targetOrbitPitch: 0,
    leanX: 0,
    leanY: 0,
    blush: 0,
    bounceEnergy: 0,
    wiggleEnergy: 0,
    squashY: 0,
    handAngle: 0,
    particles: [] as Particle[],
    trail: [] as TrailPoint[],
    treats: [] as FlyingTreat[],
    // Per-vertex soft-body spring buffers
    basePos: new Float32Array(GRID_VERTS * 3),
    offset: new Float32Array(GRID_VERTS * 3),
    vel: new Float32Array(GRID_VERTS * 3),
    meshWidth: 2.1,
    meshHeight: 2.1,
    fallbackImg: null as HTMLImageElement | null,
  });

  const spawnParticles = (
    cx: number,
    cy: number,
    count: number,
    kind: 'heart' | 'sparkle' | 'brush' | 'note' | 'star',
  ) => {
    const s = stateRef.current;
    const palette = twin.palette;
    const map: Record<typeof kind, { symbols: string[]; colors: string[] }> = {
      heart: { symbols: ['♥', '♡'], colors: ['#e87a7a', '#f29b91', palette.primary] },
      sparkle: { symbols: ['✦', '✧', '·'], colors: ['#e5b857', palette.glow, '#ffffff'] },
      brush: { symbols: ['✧', '〜', '✦'], colors: [palette.glow, '#f3d08a', '#9eb587'] },
      note: { symbols: ['♪', '♫'], colors: ['#7b8f68', '#d49a5a', '#e88b82'] },
      star: { symbols: ['★', '✦', '♥'], colors: ['#f2b749', '#eb7f79', '#88a66e'] },
    };
    const cfg = map[kind];
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.45;
      const speed = 35 + Math.random() * 68;
      s.particles.push({
        x: cx + (Math.random() - 0.5) * 28,
        y: cy + (Math.random() - 0.5) * 22,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        size: 13 + Math.random() * 11,
        alpha: 1,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.55,
        symbol: cfg.symbols[Math.floor(Math.random() * cfg.symbols.length)],
        color: cfg.colors[Math.floor(Math.random() * cfg.colors.length)],
        rotation: (Math.random() - 0.5) * 0.5,
        vr: (Math.random() - 0.5) * 1.6,
      });
    }
    if (s.particles.length > 90) {
      s.particles.splice(0, s.particles.length - 90);
    }
  };

  const applySoftImpulse = (normX: number, normY: number, dx: number, dy: number, strength = 1) => {
    const s = stateRef.current;
    const hitX = (normX - 0.5) * s.meshWidth;
    const hitY = (0.5 - normY) * s.meshHeight;
    const radius = 0.58;
    const r2 = radius * radius;

    for (let i = 0; i < GRID_VERTS; i++) {
      const i3 = i * 3;
      const bx = s.basePos[i3];
      const by = s.basePos[i3 + 1];
      const ddx = bx - hitX;
      const ddy = by - hitY;
      const dist2 = ddx * ddx + ddy * ddy;
      if (dist2 > r2) continue;

      const falloff = Math.exp(-dist2 / (r2 * 0.36));
      // Plush push inward along Z + silky fur drag along pointer velocity
      s.vel[i3] += dx * 2.4 * falloff * strength;
      s.vel[i3 + 1] -= dy * 2.4 * falloff * strength;
      s.vel[i3 + 2] -= 0.95 * falloff * strength;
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
          startX: w * (0.2 + Math.random() * 0.6),
          startY: h * 0.92,
          targetX: w * 0.5,
          targetY: h * 0.44,
          progress: 0,
          symbol: spec?.treatIcon || '🐟',
        });
      } else {
        s.bounceEnergy = 1;
        s.wiggleEnergy = 0.95;
        s.squashY = 0.16;
        s.blush = Math.min(1, s.blush + 0.6);
        applySoftImpulse(0.5, 0.5, 0.08, -0.1, 1.35);
        spawnParticles(w * 0.5, h * 0.42, 10, 'star');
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

      // Polaroid paper frame
      ctx.fillStyle = '#fffdf9';
      ctx.fillRect(0, 0, card.width, card.height);

      // Inner photo backdrop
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
      grad.addColorStop(0, bgInfo.dark ? '#313850' : '#ffffff');
      grad.addColorStop(1, bgInfo.canvasBg);
      ctx.fillStyle = grad;
      ctx.fillRect(pad, pad, photoW, photoH);

      // Draw live pet canvas centered inside frame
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

      // Subtle inner border
      ctx.strokeStyle = 'rgba(39, 51, 46, 0.08)';
      ctx.lineWidth = 2;
      ctx.strokeRect(pad, pad, photoW, photoH);

      // Caption footer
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

  // Load fallback image reference in case WebGL is unavailable
  useEffect(() => {
    const img = new Image();
    img.src = twin.cutoutDataUrl;
    img.onload = () => {
      stateRef.current.fallbackImg = img;
    };
  }, [twin.cutoutDataUrl]);

  // Main Three.js + FX Canvas animation loop
  useEffect(() => {
    const container = containerRef.current;
    const glCanvas = glCanvasRef.current;
    const fxCanvas = fxCanvasRef.current;
    if (!container || !glCanvas || !fxCanvas) return;

    const s = stateRef.current;
    s.offset.fill(0);
    s.vel.fill(0);

    // Compute normalized mesh aspect fitting cleanly in view
    const clampedAspect = Math.max(0.65, Math.min(1.55, twin.aspect || 1));
    const meshH = clampedAspect >= 1 ? 2.15 / clampedAspect : 2.15;
    const meshW = meshH * clampedAspect;
    s.meshWidth = meshW;
    s.meshHeight = meshH;

    let renderer: THREE.WebGLRenderer | null = null;
    let scene: THREE.Scene | null = null;
    let camera: THREE.PerspectiveCamera | null = null;
    let mesh: THREE.Mesh | null = null;
    let shadowMesh: THREE.Mesh | null = null;
    let texture: THREE.Texture | null = null;
    let geo: THREE.PlaneGeometry | null = null;
    let mat: THREE.MeshStandardMaterial | null = null;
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
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.04;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(34, 1, 0.1, 30);
      camera.position.set(0, 0.05, 4.35);

      const hemi = new THREE.HemisphereLight(0xfffaf2, 0xd8d3c8, 1.38);
      scene.add(hemi);

      const keyLight = new THREE.DirectionalLight(0xffffff, 1.25);
      keyLight.position.set(2.2, 3.2, 3.6);
      scene.add(keyLight);

      const rimLight = new THREE.DirectionalLight(new THREE.Color(twin.palette.glow), 0.72);
      rimLight.position.set(-2.8, 1.4, -1.6);
      scene.add(rimLight);

      // Soft contact shadow ellipse underneath the pet twin
      const shadowCanvas = document.createElement('canvas');
      shadowCanvas.width = 128;
      shadowCanvas.height = 128;
      const sctx = shadowCanvas.getContext('2d')!;
      const sg = sctx.createRadialGradient(64, 64, 6, 64, 64, 60);
      sg.addColorStop(0, 'rgba(38, 46, 40, 0.24)');
      sg.addColorStop(0.55, 'rgba(38, 46, 40, 0.09)');
      sg.addColorStop(1, 'rgba(38, 46, 40, 0)');
      sctx.fillStyle = sg;
      sctx.fillRect(0, 0, 128, 128);
      const shadowTex = new THREE.CanvasTexture(shadowCanvas);
      shadowMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(meshW * 0.92, meshW * 0.3),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
      );
      shadowMesh.position.set(0, -meshH * 0.51, -0.25);
      scene.add(shadowMesh);

      geo = new THREE.PlaneGeometry(meshW, meshH, GRID_SEG, GRID_SEG);
      const posAttr = geo.attributes.position as THREE.BufferAttribute;
      const uvAttr = geo.attributes.uv as THREE.BufferAttribute;

      for (let i = 0; i < GRID_VERTS; i++) {
        const u = uvAttr.getX(i);
        const v = uvAttr.getY(i);
        const d = sampleDepth(twin.depthMap, twin.depthSize, u, v);
        const i3 = i * 3;
        s.basePos[i3] = posAttr.getX(i);
        s.basePos[i3 + 1] = posAttr.getY(i);
        s.basePos[i3 + 2] = d; // normalized 0..1 depth stored here; scaled live by plushDepth
      }

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = twin.cutoutDataUrl;
      texture = new THREE.Texture(img);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearFilter;
      texture.magFilter = THREE.LinearFilter;
      img.onload = () => {
        if (texture) texture.needsUpdate = true;
      };

      mat = new THREE.MeshStandardMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.04,
        roughness: 0.82,
        metalness: 0.02,
        side: THREE.DoubleSide,
      });

      mesh = new THREE.Mesh(geo, mat);
      scene.add(mesh);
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

      // Resize canvases cleanly to container
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      if (fxCanvas.width !== Math.round(w * dpr) || fxCanvas.height !== Math.round(h * dpr)) {
        fxCanvas.width = Math.round(w * dpr);
        fxCanvas.height = Math.round(h * dpr);
      }

      if (renderer && camera) {
        if (
          glCanvas.width !== Math.round(w * dpr) ||
          glCanvas.height !== Math.round(h * dpr)
        ) {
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

      // Update emotion & physical energies
      s.bounceEnergy = Math.max(0, s.bounceEnergy - dt * 1.45);
      s.wiggleEnergy = Math.max(0, s.wiggleEnergy - dt * 1.6);
      s.squashY *= Math.exp(-dt * 8);
      if (!s.pointerDown) {
        s.blush = Math.max(0, s.blush - dt * 0.35);
      }

      // Lean toward pointer smoothly
      const goalLeanX = s.pointerInside ? (s.px - 0.5) * (s.pointerDown ? 0.34 : 0.16) : 0;
      const goalLeanY = s.pointerInside ? (s.py - 0.5) * (s.pointerDown ? 0.26 : 0.12) : 0;
      s.leanX += (goalLeanX - s.leanX) * Math.min(1, dt * 8);
      s.leanY += (goalLeanY - s.leanY) * Math.min(1, dt * 8);

      // Orbit view smoothing
      if (p.viewMode === 'pet') {
        s.targetOrbitYaw *= Math.exp(-dt * 5);
        s.targetOrbitPitch *= Math.exp(-dt * 5);
      }
      s.orbitYaw += (s.targetOrbitYaw - s.orbitYaw) * Math.min(1, dt * 8);
      s.orbitPitch += (s.targetOrbitPitch - s.orbitPitch) * Math.min(1, dt * 8);

      const breath = Math.sin(t * p.breathSpeed * Math.PI);
      const hopOffset = Math.sin(s.bounceEnergy * Math.PI * 2) * s.bounceEnergy * 0.24;
      const wiggleRot = Math.sin(t * 28) * s.wiggleEnergy * 0.085;
      const purrVib =
        s.pointerDown && p.viewMode === 'pet' ? Math.sin(t * 58) * 0.0045 : 0;

      // Update soft-body springs + Three.js mesh vertices
      if (renderer && scene && camera && mesh && geo) {
        const posAttr = geo.attributes.position as THREE.BufferAttribute;
        const stiffness = 135;
        const damping = 13.5;
        const depthScale = 0.08 + p.plushDepth * 0.44;

        for (let i = 0; i < GRID_VERTS; i++) {
          const i3 = i * 3;
          // Spring acceleration back to zero offset
          const ax = -stiffness * s.offset[i3] - damping * s.vel[i3];
          const ay = -stiffness * s.offset[i3 + 1] - damping * s.vel[i3 + 1];
          const az = -stiffness * s.offset[i3 + 2] - damping * s.vel[i3 + 2];

          s.vel[i3] += ax * dt;
          s.vel[i3 + 1] += ay * dt;
          s.vel[i3 + 2] += az * dt;

          s.offset[i3] = Math.max(-0.24, Math.min(0.24, s.offset[i3] + s.vel[i3] * dt));
          s.offset[i3 + 1] = Math.max(-0.24, Math.min(0.24, s.offset[i3 + 1] + s.vel[i3 + 1] * dt));
          s.offset[i3 + 2] = Math.max(-0.28, Math.min(0.22, s.offset[i3 + 2] + s.vel[i3 + 2] * dt));

          const dNorm = s.basePos[i3 + 2];
          const breathZ = dNorm * breath * 0.028;

          posAttr.setXYZ(
            i,
            s.basePos[i3] + s.offset[i3],
            s.basePos[i3 + 1] + s.offset[i3 + 1],
            dNorm * depthScale + breathZ + s.offset[i3 + 2],
          );
        }
        posAttr.needsUpdate = true;
        geo.computeVertexNormals();

        const idleSway = Math.sin(t * 0.9) * 0.035;
        mesh.rotation.y = s.orbitYaw + s.leanX + idleSway;
        mesh.rotation.x = s.orbitPitch + s.leanY * 0.85;
        mesh.rotation.z = wiggleRot - s.leanX * 0.16;

        const squash = s.squashY + (s.pointerDown && p.viewMode === 'pet' ? 0.025 : 0);
        mesh.scale.set(
          1 + breath * 0.018 + squash * 0.45,
          1 + breath * 0.014 - squash * 0.4,
          1,
        );
        mesh.position.set(purrVib, hopOffset + breath * 0.022, 0);

        if (shadowMesh) {
          const shadowScale = Math.max(0.65, 1 - hopOffset * 0.9);
          shadowMesh.scale.set(shadowScale, shadowScale, 1);
        }

        renderer.render(scene, camera);
      } else if (use2dFallback && s.fallbackImg) {
        // Smooth 2D soft-body fallback
        const ctx2 = glCanvas.getContext('2d');
        if (ctx2) {
          ctx2.save();
          ctx2.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx2.clearRect(0, 0, w, h);
          const scale = Math.min((w * 0.72) / s.fallbackImg.width, (h * 0.72) / s.fallbackImg.height);
          const dw = s.fallbackImg.width * scale;
          const dh = s.fallbackImg.height * scale;
          ctx2.translate(w / 2 + purrVib * 120, h / 2 - hopOffset * 180 + breath * 4);
          ctx2.rotate(wiggleRot + s.leanX * 0.18);
          ctx2.scale(1 + breath * 0.02 + s.squashY * 0.4, 1 + breath * 0.015 - s.squashY * 0.35);
          ctx2.drawImage(s.fallbackImg, -dw / 2, -dh / 2, dw, dh);
          ctx2.restore();
        }
      }

      // Render 2D FX Overlay (glowing fur trail, blush aura, flying treats, particles, hand icon)
      const fctx = fxCanvas.getContext('2d');
      if (fctx) {
        fctx.save();
        fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        fctx.clearRect(0, 0, w, h);

        // Warm cheek/aura blush when pet is enjoying strokes
        if (s.blush > 0.03) {
          const rg = fctx.createRadialGradient(
            w * 0.5,
            h * 0.46,
            w * 0.04,
            w * 0.5,
            h * 0.46,
            w * 0.32,
          );
          rg.addColorStop(0, `rgba(246, 168, 152, ${0.2 * s.blush})`);
          rg.addColorStop(1, 'rgba(246, 168, 152, 0)');
          fctx.fillStyle = rg;
          fctx.fillRect(0, 0, w, h);
        }

        // Fur-stroke glowing ribbon trail
        for (let i = s.trail.length - 1; i >= 0; i--) {
          s.trail[i].age += dt;
          if (s.trail[i].age > 0.42) s.trail.splice(i, 1);
        }
        if (s.trail.length > 1) {
          fctx.lineCap = 'round';
          fctx.lineJoin = 'round';
          for (let i = 1; i < s.trail.length; i++) {
            const prev = s.trail[i - 1];
            const curr = s.trail[i];
            const alpha = Math.max(0, 1 - curr.age / 0.42);
            fctx.strokeStyle =
              p.tool === 'brush'
                ? `rgba(242, 206, 126, ${alpha * 0.55})`
                : `rgba(255, 224, 178, ${alpha * 0.52})`;
            fctx.lineWidth = (p.tool === 'brush' ? 16 : 12) * alpha;
            fctx.beginPath();
            fctx.moveTo(prev.x, prev.y);
            fctx.lineTo(curr.x, curr.y);
            fctx.stroke();
          }
        }

        // Flying treats arc
        for (let i = s.treats.length - 1; i >= 0; i--) {
          const tr = s.treats[i];
          tr.progress += dt * 1.65;
          if (tr.progress >= 1) {
            s.treats.splice(i, 1);
            s.bounceEnergy = 0.85;
            s.squashY = 0.14;
            s.blush = Math.min(1, s.blush + 0.7);
            applySoftImpulse(0.5, 0.46, 0, 0.08, 1.25);
            spawnParticles(tr.targetX, tr.targetY, 12, 'heart');
            continue;
          }
          const k = tr.progress;
          const tx = tr.startX + (tr.targetX - tr.startX) * k;
          const ty =
            tr.startY + (tr.targetY - tr.startY) * k - Math.sin(k * Math.PI) * 115;
          const sc = 1.25 - k * 0.45;
          fctx.save();
          fctx.translate(tx, ty);
          fctx.rotate(k * Math.PI * 1.4);
          fctx.font = `${Math.round(34 * sc)}px system-ui, sans-serif`;
          fctx.textAlign = 'center';
          fctx.textBaseline = 'middle';
          fctx.fillText(tr.symbol, 0, 0);
          fctx.restore();
        }

        // Floating emotion particles
        for (let i = s.particles.length - 1; i >= 0; i--) {
          const pt = s.particles[i];
          pt.life += dt;
          if (pt.life >= pt.maxLife) {
            s.particles.splice(i, 1);
            continue;
          }
          pt.x += pt.vx * dt;
          pt.y += pt.vy * dt;
          pt.vy += 22 * dt; // gentle float drag
          pt.rotation += pt.vr * dt;
          const ratio = pt.life / pt.maxLife;
          const alpha = ratio < 0.2 ? ratio / 0.2 : 1 - (ratio - 0.2) / 0.8;

          fctx.save();
          fctx.globalAlpha = Math.max(0, alpha);
          fctx.translate(pt.x, pt.y);
          fctx.rotate(pt.rotation);
          fctx.fillStyle = pt.color;
          fctx.font = `600 ${Math.round(pt.size)}px system-ui, sans-serif`;
          fctx.textAlign = 'center';
          fctx.textBaseline = 'middle';
          fctx.fillText(pt.symbol, 0, 0);
          fctx.restore();
        }

        // Tactile petting hand / brush cursor inside stage
        if (s.pointerInside && p.viewMode === 'pet' && (p.tool === 'pet' || p.tool === 'brush')) {
          const hx = s.px * w;
          const hy = s.py * h;
          fctx.save();
          fctx.translate(hx, hy);
          fctx.rotate(s.handAngle * 0.35 + (s.pointerDown ? -0.18 : 0));
          const scale = s.pointerDown ? 0.9 : 1.05;
          fctx.scale(scale, scale);

          // Soft halo behind hand when pressing
          if (s.pointerDown) {
            const hg = fctx.createRadialGradient(0, 0, 4, 0, 0, 34);
            hg.addColorStop(0, 'rgba(255, 226, 168, 0.45)');
            hg.addColorStop(1, 'rgba(255, 226, 168, 0)');
            fctx.fillStyle = hg;
            fctx.beginPath();
            fctx.arc(0, 0, 34, 0, Math.PI * 2);
            fctx.fill();
          }

          fctx.font = '30px system-ui, sans-serif';
          fctx.textAlign = 'center';
          fctx.textBaseline = 'middle';
          fctx.fillText(p.tool === 'brush' ? '🪮' : '🤚', 0, 0);
          fctx.restore();
        }

        fctx.restore();
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      geo?.dispose();
      mat?.dispose();
      texture?.dispose();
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
      s.blush = Math.min(1, s.blush + 0.55);
      applySoftImpulse(nx, ny, 0.06, -0.09, 1.3);
      spawnParticles(x, y, 8, 'star');
      onStrokeStart(detectZone(nx, ny));
      return;
    }

    const zone = detectZone(nx, ny);
    s.lastZone = zone;
    setActiveZone(zone);
    setIsStroking(true);
    s.blush = Math.min(1, s.blush + 0.3);
    s.trail.push({ x, y, age: 0 });
    applySoftImpulse(nx, ny, 0, 0, 0.7);
    spawnParticles(x, y, 2, tool === 'brush' ? 'brush' : 'heart');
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

    if (speed > 0.002) {
      s.handAngle = Math.max(-0.8, Math.min(0.8, dx * 18));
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

    s.trail.push({ x, y, age: 0 });
    if (s.trail.length > 26) s.trail.shift();

    const brushBoost = tool === 'brush' ? 1.25 : 1;
    applySoftImpulse(nx, ny, dx * 16, dy * 16, Math.min(1.6, 0.45 + speed * 26) * brushBoost);
    s.blush = Math.min(1, s.blush + speed * 2.2);

    if (zone === 'belly') {
      s.wiggleEnergy = Math.min(0.85, s.wiggleEnergy + speed * 4.5);
    }

    s.strokeAccum += speed;
    if (s.strokeAccum > 0.085) {
      s.strokeAccum = 0;
      const particleKind =
        tool === 'brush'
          ? 'brush'
          : zone === 'chin'
            ? 'note'
            : zone === 'belly'
              ? 'star'
              : 'heart';
      spawnParticles(x, y, tool === 'brush' ? 3 : 2, particleKind);
      onStrokeTick(zone, Math.min(1, speed * 14));
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(8);
        } catch {
          // ignore on unsupported platforms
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
      className={`relative w-full h-[460px] md:h-[540px] rounded-2xl overflow-hidden select-none touch-none border border-[#e5e8df] transition-colors ${
        viewMode === 'orbit'
          ? 'cursor-grab active:cursor-grabbing'
          : tool === 'pet' || tool === 'brush'
            ? 'cursor-none'
            : 'cursor-pointer'
      }`}
      aria-label="虚拟宠物孪生互动舞台，可滑动抚摸宠物"
    >
      {/* Subtle coat-color ambient halo behind pet */}
      <div
        className="pointer-events-none absolute inset-0 transition-opacity duration-500"
        style={{
          background: `radial-gradient(circle at 50% 48%, ${twin.palette.glow}${isStroking ? '55' : '2c'} 0%, transparent 62%)`,
        }}
      />

      {/* Three.js 2.5D Plush Soft-Body Canvas (or 2D Fallback) */}
      <canvas ref={glCanvasRef} className="absolute inset-0 w-full h-full block" />

      {/* 2D Particle / Trail / Hand Overlay Canvas */}
      <canvas ref={fxCanvasRef} className="pointer-events-none absolute inset-0 w-full h-full block" />

      {/* Optional Touch Zone Guide */}
      {showZones && viewMode === 'pet' && (
        <div className="pointer-events-none absolute inset-x-[18%] inset-y-[12%] flex flex-col justify-between text-[11px] font-medium">
          {(
            [
              { key: 'head', label: '头顶 / 耳朵 · 歪头贴贴', h: 'h-[26%]' },
              { key: 'chin', label: '脸颊 / 下巴 · 呼噜开关', h: 'h-[22%]' },
              { key: 'back', label: '背部绒毛 · 顺毛闪亮', h: 'h-[24%]' },
              { key: 'belly', label: '软软肚皮 · 怕痒打滚', h: 'h-[22%]' },
            ] as const
          ).map((z) => (
            <div
              key={z.key}
              className={`${z.h} rounded-xl border border-dashed flex items-center justify-center transition ${
                activeZone === z.key
                  ? 'border-[#5f7848] bg-[#edf3e6]/65 text-[#27332e]'
                  : bgInfo.dark
                    ? 'border-white/30 bg-white/5 text-white/80'
                    : 'border-[#96a488]/60 bg-white/35 text-[#495742]'
              }`}
            >
              {z.label}
            </div>
          ))}
        </div>
      )}

      {/* Bottom subtle stage hint */}
      <div
        className={`pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 px-3.5 py-1 rounded-full text-[11px] backdrop-blur-sm border ${
          bgInfo.dark
            ? 'bg-black/35 text-white/80 border-white/15'
            : 'bg-white/75 text-[#5b6654] border-[#e5e8df]'
        }`}
      >
        {viewMode === 'orbit'
          ? '拖动 3D 环视宠物立体浮雕 · 切回「撸撸互动」继续抚摸'
          : activeZone
            ? `正在抚摸：${ZONE_LABELS[activeZone]}`
            : webglFallback
              ? '按住并在宠物身上来回滑动，即可虚拟撸宠'
              : '按住并在宠物身上来回滑动，感受 2.5D 柔体撸宠'}
      </div>
    </div>
  );
});

export default PetTwinCanvas;
