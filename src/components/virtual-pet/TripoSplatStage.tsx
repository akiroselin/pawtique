'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import type { ParsedGaussianSplat } from '@/lib/virtual-pet/splatParser';
import {
  BACKDROP_OPTIONS,
  type InteractionTool,
  type PetZone,
  type StageBackdrop,
} from '@/lib/virtual-pet/types';

export interface TripoSplatStageHandle {
  triggerAction: (kind: 'treat' | 'play') => void;
  resetCamera: () => void;
  exportCard: (meta: {
    name: string;
    levelTitle: string;
    level: number;
    petCount: number;
    moodLabel: string;
  }) => string | null;
}

interface TripoSplatStageProps {
  splat: ParsedGaussianSplat | null;
  sourcePhoto: string;
  tool: InteractionTool;
  viewMode: 'pet' | 'orbit';
  backdrop: StageBackdrop;
  onStrokeStart: (zone: PetZone) => void;
  onStrokeTick: (zone: PetZone, intensity: number) => void;
  onStrokeEnd: () => void;
}

interface FxParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  symbol: string;
  color: string;
}

const SPLAT_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aColor;
  attribute float aOpacity;
  attribute float aSize;

  uniform float uPointScale;
  uniform float uBreath;
  uniform float uPetPress;
  uniform vec2 uPetPoint;
  uniform float uSquash;
  uniform float uHop;
  uniform float uTime;

  varying vec3 vColor;
  varying float vOpacity;

  void main() {
    vec3 pos = position;

    // Gentle organic breathing expansion
    float r = length(pos.xz);
    pos *= 1.0 + uBreath * 0.016 * (0.4 + 0.6 * smoothstep(1.2, 0.0, r));

    // Soft-body tactile depression under petting pointer
    vec4 mvBase = modelViewMatrix * vec4(pos, 1.0);
    vec4 projBase = projectionMatrix * mvBase;
    vec2 ndc = projBase.xy / max(0.001, projBase.w);
    float dPointer = length(ndc - uPetPoint);
    float sink = exp(-dPointer * dPointer * 12.0) * uPetPress;
    pos.z -= sink * 0.14;
    pos.y -= sink * 0.04;

    // Playful bounce & squash
    pos.x *= 1.0 + uSquash * 0.14;
    pos.y *= 1.0 - uSquash * 0.11;
    pos.y += uHop;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPos;

    float dist = max(0.35, -mvPos.z);
    gl_PointSize = clamp((aSize * uPointScale) / dist, 1.5, 48.0);

    vColor = aColor;
    vOpacity = aOpacity;
  }
`;

const SPLAT_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  uniform float uDarkMode;
  uniform vec3 uRimTint;

  varying vec3 vColor;
  varying float vOpacity;

  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 > 1.0) discard;

    // True Gaussian falloff so overlapping splats blend into soft volumetric fur
    float gauss = exp(-r2 * 3.1);
    float alpha = gauss * vOpacity;
    if (alpha < 0.025) discard;

    vec3 col = vColor;
    if (uDarkMode > 0.5) {
      col = col * 0.84 + uRimTint * (1.0 - gauss) * 0.14;
    }

    gl_FragColor = vec4(col, alpha);
  }
`;

function detectZone(nx: number, ny: number): PetZone {
  if (ny < 0.34) return 'head';
  if (ny < 0.56) return 'chin';
  if (ny > 0.72 && nx > 0.3 && nx < 0.7) return 'belly';
  return 'back';
}

function drawPettingHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  press: number,
  dark: boolean,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle * 0.36 - 0.1 - press * 0.12);

  ctx.save();
  ctx.translate(6 - press * 3, 14 - press * 6);
  ctx.scale(1.06, 0.7);
  const sg = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
  sg.addColorStop(0, dark ? 'rgba(0,0,0,0.48)' : 'rgba(30,22,14,0.22)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const skinGrad = ctx.createLinearGradient(-16, -24, 18, 22);
  skinGrad.addColorStop(0, '#fae0cb');
  skinGrad.addColorStop(0.55, '#efc4a4');
  skinGrad.addColorStop(1, '#d9a480');

  const curl = press * 5;
  const fingers = [
    { x: -12, y: -15 + curl, w: 6.2, h: 20 - curl * 0.6, rot: -0.18 },
    { x: -4.5, y: -20 + curl * 0.85, w: 6.6, h: 24 - curl * 0.7, rot: -0.05 },
    { x: 3.5, y: -19 + curl * 0.9, w: 6.4, h: 23 - curl * 0.65, rot: 0.06 },
    { x: 11, y: -14 + curl, w: 5.8, h: 19 - curl * 0.55, rot: 0.18 },
  ];

  ctx.fillStyle = skinGrad;
  ctx.strokeStyle = 'rgba(138, 86, 56, 0.32)';
  ctx.lineWidth = 1;
  for (const f of fingers) {
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    ctx.beginPath();
    ctx.roundRect(-f.w / 2, -f.h / 2, f.w, f.h, f.w / 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(-17, 1 + curl * 0.4);
  ctx.rotate(-0.62);
  ctx.beginPath();
  ctx.roundRect(-3.6, -9, 7.2, 16, 3.6);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.ellipse(0, 3, 16, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

const TripoSplatStage = forwardRef<TripoSplatStageHandle, TripoSplatStageProps>(
  function TripoSplatStage(
    { splat, sourcePhoto, tool, viewMode, backdrop, onStrokeStart, onStrokeTick, onStrokeEnd },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const glCanvasRef = useRef<HTMLCanvasElement>(null);
    const fxCanvasRef = useRef<HTMLCanvasElement>(null);
    const [isStroking, setIsStroking] = useState(false);

    const propsRef = useRef({
      tool,
      viewMode,
      backdrop,
      onStrokeStart,
      onStrokeTick,
      onStrokeEnd,
    });
    propsRef.current = { tool, viewMode, backdrop, onStrokeStart, onStrokeTick, onStrokeEnd };

    const stateRef = useRef({
      pointerInside: false,
      pointerDown: false,
      spacePetting: false,
      spacePhase: 0,
      px: 0.5,
      py: 0.45,
      lastPx: 0.5,
      lastPy: 0.45,
      handAngle: 0,
      handPress: 0,
      strokeAccum: 0,
      orbitYaw: 0,
      orbitPitch: 0.08,
      targetYaw: 0,
      targetPitch: 0.08,
      zoom: 3.1,
      leanX: 0,
      leanY: 0,
      bounceEnergy: 0,
      squashY: 0,
      particles: [] as FxParticle[],
    });

    const spawnParticles = (cx: number, cy: number, count: number, kind: 'heart' | 'gleam') => {
      const s = stateRef.current;
      for (let i = 0; i < count; i++) {
        const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 1.2;
        const speed = 24 + Math.random() * 40;
        s.particles.push({
          x: cx + (Math.random() - 0.5) * 28,
          y: cy + (Math.random() - 0.5) * 18,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 12,
          size: kind === 'heart' ? 13 + Math.random() * 6 : 10 + Math.random() * 5,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.4,
          symbol: kind === 'heart' ? '♥' : '✦',
          color: kind === 'heart' ? '#e38c84' : '#f3c669',
        });
      }
      if (s.particles.length > 48) {
        s.particles.splice(0, s.particles.length - 48);
      }
    };

    useImperativeHandle(ref, () => ({
      triggerAction(kind) {
        const s = stateRef.current;
        s.bounceEnergy = 1;
        s.squashY = 0.16;
        const box = containerRef.current?.getBoundingClientRect();
        if (box) {
          spawnParticles(box.width * 0.5, box.height * 0.45, 7, kind === 'treat' ? 'heart' : 'gleam');
        }
      },
      resetCamera() {
        const s = stateRef.current;
        s.targetYaw = 0;
        s.targetPitch = 0.08;
        s.zoom = 3.1;
      },
      exportCard(meta) {
        const glCanvas = glCanvasRef.current;
        if (!glCanvas) return null;
        const out = document.createElement('canvas');
        out.width = 760;
        out.height = 920;
        const ctx = out.getContext('2d');
        if (!ctx) return null;

        const bgInfo = BACKDROP_OPTIONS.find((b) => b.id === backdrop) ?? BACKDROP_OPTIONS[0];
        ctx.fillStyle = bgInfo.dark ? '#0f172a' : '#faf7f2';
        ctx.fillRect(0, 0, out.width, out.height);

        const pad = 48;
        const dw = out.width - pad * 2;
        const dh = 640;
        ctx.save();
        ctx.beginPath();
        ctx.roundRect(pad, 44, dw, dh, 28);
        ctx.clip();
        ctx.fillStyle = bgInfo.dark ? '#131d36' : '#f3ede3';
        ctx.fillRect(pad, 44, dw, dh);
        ctx.drawImage(glCanvas, pad, 44, dw, dh);
        ctx.restore();

        ctx.fillStyle = bgInfo.dark ? '#f1f5fb' : '#1f2922';
        ctx.font = '700 34px Lora, Georgia, serif';
        ctx.fillText(meta.name, 52, 756);

        ctx.fillStyle = bgInfo.dark ? '#a9b8d4' : '#4d594e';
        ctx.font = '500 20px Nunito, system-ui, sans-serif';
        ctx.fillText(
          `Lv.${meta.level} ${meta.levelTitle} · 已撸 ${meta.petCount} 次 · ${meta.moodLabel}`,
          52,
          796,
        );
        ctx.font = '600 16px Nunito, system-ui, sans-serif';
        ctx.fillText('PawTique · TripoSplat 3D Gaussian Twin', 52, 856);
        return out.toDataURL('image/png');
      },
    }));

    // Spacebar continuous petting
    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.code !== 'Space' || e.repeat) return;
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
        e.preventDefault();
        const s = stateRef.current;
        if (!s.spacePetting) {
          s.spacePetting = true;
          s.pointerInside = true;
          setIsStroking(true);
          propsRef.current.onStrokeStart('head');
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code !== 'Space') return;
        const s = stateRef.current;
        if (s.spacePetting) {
          s.spacePetting = false;
          setIsStroking(false);
          propsRef.current.onStrokeEnd();
        }
      };
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
      return () => {
        window.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keyup', onKeyUp);
      };
    }, []);

    // Three.js WebGL2 Gaussian Splat render loop
    useEffect(() => {
      const container = containerRef.current;
      const glCanvas = glCanvasRef.current;
      const fxCanvas = fxCanvasRef.current;
      if (!container || !glCanvas || !fxCanvas) return;

      let renderer: THREE.WebGLRenderer | null = null;
      let scene: THREE.Scene | null = null;
      let camera: THREE.PerspectiveCamera | null = null;
      let points: THREE.Points | null = null;
      let geo: THREE.BufferGeometry | null = null;
      let mat: THREE.ShaderMaterial | null = null;
      let indexBuf: Uint32Array | null = null;
      let depthKeys: Float32Array | null = null;
      let lastSortYaw = 999;
      let lastSortPitch = 999;

      if (splat && splat.count > 0) {
        try {
          renderer = new THREE.WebGLRenderer({
            canvas: glCanvas,
            alpha: true,
            antialias: false,
            preserveDrawingBuffer: true,
          });
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          renderer.outputColorSpace = THREE.SRGBColorSpace;

          scene = new THREE.Scene();
          camera = new THREE.PerspectiveCamera(38, 1, 0.05, 40);
          camera.position.set(0, 0.1, 3.1);

          geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(splat.positions, 3));
          geo.setAttribute('aColor', new THREE.BufferAttribute(splat.colors, 3));
          geo.setAttribute('aOpacity', new THREE.BufferAttribute(splat.opacities, 1));
          geo.setAttribute('aSize', new THREE.BufferAttribute(splat.sizes, 1));

          indexBuf = new Uint32Array(splat.count);
          depthKeys = new Float32Array(splat.count);
          for (let i = 0; i < splat.count; i++) indexBuf[i] = i;
          geo.setIndex(new THREE.BufferAttribute(indexBuf, 1));

          mat = new THREE.ShaderMaterial({
            vertexShader: SPLAT_VERTEX_SHADER,
            fragmentShader: SPLAT_FRAGMENT_SHADER,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            blending: THREE.NormalBlending,
            uniforms: {
              uPointScale: { value: 640 },
              uBreath: { value: 0 },
              uPetPress: { value: 0 },
              uPetPoint: { value: new THREE.Vector2(0, 0) },
              uSquash: { value: 0 },
              uHop: { value: 0 },
              uTime: { value: 0 },
              uDarkMode: { value: 0 },
              uRimTint: { value: new THREE.Color('#9ec0ff') },
            },
          });

          points = new THREE.Points(geo, mat);
          points.frustumCulled = false;
          scene.add(points);
        } catch {
          renderer = null;
        }
      }

      const sortSplatsForView = (yaw: number, pitch: number) => {
        if (!splat || !indexBuf || !depthKeys || !geo) return;
        // View direction vector in object local space
        const cp = Math.cos(pitch);
        const vx = Math.sin(yaw) * cp;
        const vy = -Math.sin(pitch);
        const vz = Math.cos(yaw) * cp;

        const pos = splat.positions;
        const n = splat.count;
        for (let i = 0; i < n; i++) {
          depthKeys[i] = pos[i * 3] * vx + pos[i * 3 + 1] * vy + pos[i * 3 + 2] * vz;
        }

        // Fast 16-bit counting sort (back-to-front: smallest dot first)
        let minD = Infinity;
        let maxD = -Infinity;
        for (let i = 0; i < n; i++) {
          const d = depthKeys[i];
          if (d < minD) minD = d;
          if (d > maxD) maxD = d;
        }
        const BUCKETS = 2048;
        const counts = new Uint32Array(BUCKETS);
        const span = Math.max(1e-5, maxD - minD);
        const invSpan = (BUCKETS - 1) / span;

        for (let i = 0; i < n; i++) {
          const b = Math.min(BUCKETS - 1, Math.max(0, ((depthKeys[i] - minD) * invSpan) | 0));
          counts[b]++;
        }
        let sum = 0;
        for (let b = 0; b < BUCKETS; b++) {
          const c = counts[b];
          counts[b] = sum;
          sum += c;
        }
        for (let i = 0; i < n; i++) {
          const b = Math.min(BUCKETS - 1, Math.max(0, ((depthKeys[i] - minD) * invSpan) | 0));
          indexBuf[counts[b]++] = i;
        }
        const attr = geo.getIndex();
        if (attr) attr.needsUpdate = true;
      };

      let rafId = 0;
      let last = performance.now();

      const loop = (now: number) => {
        rafId = requestAnimationFrame(loop);
        const dt = Math.min(0.033, Math.max(0.004, (now - last) / 1000));
        last = now;
        const t = now * 0.001;

        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        if (fxCanvas.width !== Math.round(w * dpr) || fxCanvas.height !== Math.round(h * dpr)) {
          fxCanvas.width = Math.round(w * dpr);
          fxCanvas.height = Math.round(h * dpr);
        }

        const s = stateRef.current;
        const p = propsRef.current;

        if (s.spacePetting && p.viewMode === 'pet') {
          s.spacePhase += dt * 3.1;
          const nextPx = 0.5 + Math.sin(s.spacePhase) * 0.14;
          const nextPy = 0.36 + Math.cos(s.spacePhase * 0.7) * 0.05;
          const dx = nextPx - s.px;
          s.px = nextPx;
          s.py = nextPy;
          s.handAngle = Math.max(-0.55, Math.min(0.55, dx * 20));
          s.strokeAccum += Math.abs(dx);
          if (s.strokeAccum > 0.12) {
            s.strokeAccum = 0;
            p.onStrokeTick('head', 0.75);
            spawnParticles(s.px * w, s.py * h, 1, 'heart');
          }
        }

        const targetPress = (s.pointerDown || s.spacePetting) && p.viewMode === 'pet' ? 1 : 0;
        s.handPress += (targetPress - s.handPress) * Math.min(1, dt * 14);
        s.bounceEnergy = Math.max(0, s.bounceEnergy - dt * 1.45);
        s.squashY *= Math.exp(-dt * 7.5);

        const goalLeanX = s.pointerInside && p.viewMode === 'pet' ? (s.px - 0.5) * (s.pointerDown ? 0.28 : 0.12) : 0;
        const goalLeanY = s.pointerInside && p.viewMode === 'pet' ? (s.py - 0.5) * (s.pointerDown ? 0.2 : 0.08) : 0;
        s.leanX += (goalLeanX - s.leanX) * Math.min(1, dt * 7);
        s.leanY += (goalLeanY - s.leanY) * Math.min(1, dt * 7);

        s.orbitYaw += (s.targetYaw - s.orbitYaw) * Math.min(1, dt * 9);
        s.orbitPitch += (s.targetPitch - s.orbitPitch) * Math.min(1, dt * 9);

        if (renderer && scene && camera && points && mat) {
          if (glCanvas.width !== Math.round(w * dpr) || glCanvas.height !== Math.round(h * dpr)) {
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
          }
          camera.position.z = s.zoom;

          const totalYaw = s.orbitYaw + s.leanX + Math.sin(t * 0.75) * 0.03;
          const totalPitch = s.orbitPitch + s.leanY * 0.75;
          points.rotation.y = totalYaw;
          points.rotation.x = totalPitch;
          points.position.x =
            (s.pointerDown || s.spacePetting) && p.viewMode === 'pet'
              ? Math.sin(t * 52) * 0.004
              : 0;

          if (
            Math.abs(totalYaw - lastSortYaw) > 0.08 ||
            Math.abs(totalPitch - lastSortPitch) > 0.08
          ) {
            lastSortYaw = totalYaw;
            lastSortPitch = totalPitch;
            sortSplatsForView(totalYaw, totalPitch);
          }

          const bgInfo = BACKDROP_OPTIONS.find((b) => b.id === p.backdrop) ?? BACKDROP_OPTIONS[0];
          const breath = Math.sin(t * 1.4);
          const hop = Math.sin(s.bounceEnergy * Math.PI * 2) * s.bounceEnergy * 0.2;

          mat.uniforms.uPointScale.value = h * dpr * 0.92;
          mat.uniforms.uBreath.value = breath;
          mat.uniforms.uPetPress.value = s.handPress;
          mat.uniforms.uPetPoint.value.set(s.px * 2 - 1, -(s.py * 2 - 1));
          mat.uniforms.uSquash.value = s.squashY + s.handPress * 0.03;
          mat.uniforms.uHop.value = hop;
          mat.uniforms.uTime.value = t;
          mat.uniforms.uDarkMode.value = bgInfo.dark ? 1.0 : 0.0;

          renderer.render(scene, camera);
        }

        // 2D overlay: hearts & petting hand
        const fctx = fxCanvas.getContext('2d');
        if (fctx) {
          fctx.save();
          fctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          fctx.clearRect(0, 0, w, h);

          for (let i = s.particles.length - 1; i >= 0; i--) {
            const pt = s.particles[i];
            pt.life += dt;
            if (pt.life >= pt.maxLife) {
              s.particles.splice(i, 1);
              continue;
            }
            pt.x += pt.vx * dt;
            pt.y += pt.vy * dt;
            const ratio = pt.life / pt.maxLife;
            const alpha = (ratio < 0.2 ? ratio / 0.2 : 1 - (ratio - 0.2) / 0.8) * 0.85;
            fctx.save();
            fctx.globalAlpha = Math.max(0, alpha);
            fctx.fillStyle = pt.color;
            fctx.font = `500 ${Math.round(pt.size)}px system-ui, sans-serif`;
            fctx.textAlign = 'center';
            fctx.textBaseline = 'middle';
            fctx.fillText(pt.symbol, pt.x, pt.y);
            fctx.restore();
          }

          const bgInfo = BACKDROP_OPTIONS.find((b) => b.id === p.backdrop) ?? BACKDROP_OPTIONS[0];
          if (
            splat &&
            p.viewMode === 'pet' &&
            (s.pointerInside || s.spacePetting) &&
            (p.tool === 'pet' || p.tool === 'brush')
          ) {
            drawPettingHand(fctx, s.px * w, s.py * h, s.handAngle, s.handPress, Boolean(bgInfo.dark));
          }
          fctx.restore();
        }
      };

      rafId = requestAnimationFrame(loop);
      return () => {
        cancelAnimationFrame(rafId);
        geo?.dispose();
        mat?.dispose();
        renderer?.dispose();
      };
    }, [splat]);

    const getRel = (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      return {
        x,
        y,
        nx: Math.max(0, Math.min(1, x / Math.max(1, rect.width))),
        ny: Math.max(0, Math.min(1, y / Math.max(1, rect.height))),
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!splat) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      const { x, y, nx, ny } = getRel(e);
      const s = stateRef.current;
      s.pointerInside = true;
      s.pointerDown = true;
      s.px = nx;
      s.py = ny;
      s.lastPx = nx;
      s.lastPy = ny;
      if (viewMode === 'pet') {
        setIsStroking(true);
        spawnParticles(x, y, 2, 'heart');
        onStrokeStart(detectZone(nx, ny));
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const { x, y, nx, ny } = getRel(e);
      const s = stateRef.current;
      const dx = nx - s.lastPx;
      const dy = ny - s.lastPy;
      const speed = Math.hypot(dx, dy);
      s.pointerInside = true;
      s.px = nx;
      s.py = ny;
      s.lastPx = nx;
      s.lastPy = ny;

      if (speed > 0.0015) {
        s.handAngle = Math.max(-0.7, Math.min(0.7, dx * 20));
      }
      if (!s.pointerDown || !splat) return;

      if (viewMode === 'orbit') {
        s.targetYaw += dx * 4.2;
        s.targetPitch = Math.max(-1.1, Math.min(1.1, s.targetPitch + dy * 2.4));
        return;
      }

      s.strokeAccum += speed;
      if (s.strokeAccum > 0.09) {
        s.strokeAccum = 0;
        spawnParticles(x, y, 1, tool === 'brush' ? 'gleam' : 'heart');
        onStrokeTick(detectZone(nx, ny), Math.min(1, speed * 14));
      }
    };

    const handlePointerUp = () => {
      const s = stateRef.current;
      if (!s.pointerDown) return;
      s.pointerDown = false;
      if (viewMode === 'pet') {
        setIsStroking(false);
        onStrokeEnd();
      }
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
      if (!splat) return;
      stateRef.current.zoom = Math.max(1.7, Math.min(5.2, stateRef.current.zoom + e.deltaY * 0.002));
    };

    const bgInfo = BACKDROP_OPTIONS.find((b) => b.id === backdrop) ?? BACKDROP_OPTIONS[0];

    return (
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
        onWheel={handleWheel}
        style={{ background: bgInfo.gradient }}
        className={`relative w-full h-[460px] sm:h-[520px] lg:h-[590px] rounded-[24px] overflow-hidden select-none touch-none ${
          !splat
            ? 'cursor-default'
            : viewMode === 'orbit'
              ? 'cursor-grab active:cursor-grabbing'
              : tool === 'pet' || tool === 'brush'
                ? 'cursor-none'
                : 'cursor-pointer'
        }`}
        aria-label="TripoSplat 3D 高斯宠物交互舞台"
      >
        {splat ? (
          <canvas ref={glCanvasRef} className="absolute inset-0 w-full h-full block" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
            <img
              src={sourcePhoto}
              alt="待生成 3D 高斯的宠物照片"
              className="w-36 h-36 rounded-3xl object-cover opacity-80 border shadow-sm mb-4"
              style={{ borderColor: 'var(--vp-border)' }}
            />
            <p className="vp-serif text-base sm:text-lg font-semibold">
              尚未载入 TripoSplat 3D 高斯模型
            </p>
            <p className="text-xs sm:text-sm mt-1.5 max-w-sm" style={{ color: 'var(--vp-ink-secondary)' }}>
              在右侧「3D 高斯」面板连接你本地的 TripoSplat 服务一键生成，或直接拖入本地导出的 .ply / .splat 文件即可 360° 撸宠。
            </p>
          </div>
        )}

        <canvas
          ref={fxCanvasRef}
          className="pointer-events-none absolute inset-0 w-full h-full block z-10"
        />

        {/* Top-center status pill */}
        <div
          className={`pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full text-xs font-medium backdrop-blur-md border whitespace-nowrap ${
            bgInfo.dark
              ? 'bg-[#0b1020]/65 text-[#dbe6ff] border-white/15'
              : 'bg-white/85 text-[#1f2922] border-[#e5dfd3]'
          }`}
        >
          {splat
            ? viewMode === 'orbit'
              ? `TripoSplat 3D 高斯 · ${(splat.count / 1000).toFixed(1)}K 点 · 拖动 360° 环视 / 滚轮缩放`
              : isStroking
                ? '正在抚摸 3D 高斯毛发 · 呼噜倾靠中'
                : `TripoSplat 3D 高斯 · ${(splat.count / 1000).toFixed(1)}K 点 · 滑动抚摸或点「3D 环视」`
            : 'TripoSplat 3D 高斯舞台 · 等待生成或载入 .ply / .splat'}
        </div>
      </div>
    );
  },
);

export default TripoSplatStage;
