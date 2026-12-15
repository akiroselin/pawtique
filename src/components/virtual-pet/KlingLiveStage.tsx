'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { KlingLiveStateKey } from '@/lib/kling/types';
import {
  BACKDROP_OPTIONS,
  SPECIES_OPTIONS,
  type InteractionTool,
  type PetSpecies,
  type PetZone,
  type StageBackdrop,
} from '@/lib/virtual-pet/types';

export interface KlingLiveStageHandle {
  triggerAction: (kind: 'treat' | 'play') => void;
  exportCard: (meta: {
    name: string;
    levelTitle: string;
    level: number;
    petCount: number;
    moodLabel: string;
  }) => string | null;
}

interface KlingLiveStageProps {
  sourcePhoto: string;
  videos: Partial<Record<KlingLiveStateKey, string>>;
  species: PetSpecies;
  tool: InteractionTool;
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

const STATE_LABELS: Record<KlingLiveStateKey, string> = {
  idle: '呼吸眨眼',
  petted: '眯眼享受抚摸',
  treat: '开心吃零食',
};

function detectZone(nx: number, ny: number): PetZone {
  if (ny < 0.34) return 'head';
  if (ny < 0.56) return 'chin';
  if (ny > 0.72 && nx > 0.3 && nx < 0.7) return 'belly';
  return 'back';
}

function drawSoftHand(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  press: number,
  darkBackdrop: boolean,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle * 0.36 - 0.1 - press * 0.12);

  // Soft cast shadow on video
  ctx.save();
  ctx.translate(6 - press * 3, 14 - press * 6);
  ctx.scale(1.06, 0.7);
  const sg = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
  sg.addColorStop(0, darkBackdrop ? 'rgba(0,0,0,0.48)' : 'rgba(30,22,14,0.24)');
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

  // Thumb
  ctx.save();
  ctx.translate(-17, 1 + curl * 0.4);
  ctx.rotate(-0.62);
  ctx.beginPath();
  ctx.roundRect(-3.6, -9, 7.2, 16, 3.6);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Palm
  ctx.beginPath();
  ctx.ellipse(0, 3, 16, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

const KlingLiveStage = forwardRef<KlingLiveStageHandle, KlingLiveStageProps>(
  function KlingLiveStage(
    { sourcePhoto, videos, species, tool, backdrop, onStrokeStart, onStrokeTick, onStrokeEnd },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement>(null);
    const fxCanvasRef = useRef<HTMLCanvasElement>(null);
    const idleVideoRef = useRef<HTMLVideoElement>(null);
    const pettedVideoRef = useRef<HTMLVideoElement>(null);
    const treatVideoRef = useRef<HTMLVideoElement>(null);

    const [activeState, setActiveState] = useState<KlingLiveStateKey>('idle');
    const [isStroking, setIsStroking] = useState(false);

    const treatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const propsRef = useRef({ tool, backdrop, species, onStrokeStart, onStrokeTick, onStrokeEnd });
    propsRef.current = { tool, backdrop, species, onStrokeStart, onStrokeTick, onStrokeEnd };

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

    const resolveDisplayedState = (): KlingLiveStateKey => {
      if (activeState === 'treat' && videos.treat) return 'treat';
      if (activeState === 'petted' && videos.petted) return 'petted';
      if (videos.idle) return 'idle';
      if (videos.petted) return 'petted';
      if (videos.treat) return 'treat';
      return 'idle';
    };

    const displayedState = resolveDisplayedState();

    useImperativeHandle(ref, () => ({
      triggerAction(kind) {
        const box = containerRef.current?.getBoundingClientRect();
        if (box) {
          spawnParticles(box.width * 0.5, box.height * 0.44, 6, kind === 'treat' ? 'heart' : 'gleam');
        }
        if (kind === 'treat') {
          setActiveState('treat');
          if (treatVideoRef.current) {
            treatVideoRef.current.currentTime = 0;
            void treatVideoRef.current.play().catch(() => {});
          }
          if (treatTimerRef.current) clearTimeout(treatTimerRef.current);
          treatTimerRef.current = setTimeout(() => {
            setActiveState('idle');
          }, 4600);
        }
      },
      exportCard(meta) {
        const out = document.createElement('canvas');
        out.width = 760;
        out.height = 920;
        const ctx = out.getContext('2d');
        if (!ctx) return null;

        const bgInfo = BACKDROP_OPTIONS.find((b) => b.id === backdrop) ?? BACKDROP_OPTIONS[0];
        ctx.fillStyle = bgInfo.dark ? '#0f172a' : '#faf7f2';
        ctx.fillRect(0, 0, out.width, out.height);

        const activeVid =
          displayedState === 'treat'
            ? treatVideoRef.current
            : displayedState === 'petted'
              ? pettedVideoRef.current
              : idleVideoRef.current;

        if (activeVid && activeVid.videoWidth > 0) {
          const pad = 48;
          const dw = out.width - pad * 2;
          const dh = 640;
          const vRatio = activeVid.videoWidth / activeVid.videoHeight;
          const dRatio = dw / dh;
          let sx = 0;
          let sy = 0;
          let sw = activeVid.videoWidth;
          let sh = activeVid.videoHeight;
          if (vRatio > dRatio) {
            sw = activeVid.videoHeight * dRatio;
            sx = (activeVid.videoWidth - sw) / 2;
          } else {
            sh = activeVid.videoWidth / dRatio;
            sy = (activeVid.videoHeight - sh) / 2;
          }
          ctx.save();
          ctx.beginPath();
          ctx.roundRect(pad, 44, dw, dh, 28);
          ctx.clip();
          ctx.drawImage(activeVid, sx, sy, sw, sh, pad, 44, dw, dh);
          ctx.restore();
        }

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
        ctx.fillText('PawTique · Kling Live Pet Twin', 52, 856);
        return out.toDataURL('image/png');
      },
    }));

    // Spacebar continuous petting support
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
          setActiveState('petted');
          propsRef.current.onStrokeStart('head');
        }
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.code !== 'Space') return;
        const s = stateRef.current;
        if (s.spacePetting) {
          s.spacePetting = false;
          setIsStroking(false);
          setActiveState('idle');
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

    useEffect(() => {
      return () => {
        if (treatTimerRef.current) clearTimeout(treatTimerRef.current);
      };
    }, []);

    // Overlay FX + articulated petting hand loop
    useEffect(() => {
      const container = containerRef.current;
      const fxCanvas = fxCanvasRef.current;
      if (!container || !fxCanvas) return;

      let rafId = 0;
      let last = performance.now();

      const loop = (now: number) => {
        rafId = requestAnimationFrame(loop);
        const dt = Math.min(0.033, Math.max(0.004, (now - last) / 1000));
        last = now;

        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        if (fxCanvas.width !== Math.round(w * dpr) || fxCanvas.height !== Math.round(h * dpr)) {
          fxCanvas.width = Math.round(w * dpr);
          fxCanvas.height = Math.round(h * dpr);
        }

        const s = stateRef.current;
        const p = propsRef.current;

        if (s.spacePetting) {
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

        const targetPress = s.pointerDown || s.spacePetting ? 1 : 0;
        s.handPress += (targetPress - s.handPress) * Math.min(1, dt * 14);

        const fctx = fxCanvas.getContext('2d');
        if (!fctx) return;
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
        if ((s.pointerInside || s.spacePetting) && (p.tool === 'pet' || p.tool === 'brush')) {
          drawSoftHand(fctx, s.px * w, s.py * h, s.handAngle, s.handPress, Boolean(bgInfo.dark));
        }

        fctx.restore();
      };

      rafId = requestAnimationFrame(loop);
      return () => cancelAnimationFrame(rafId);
    }, []);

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
      e.currentTarget.setPointerCapture(e.pointerId);
      const { x, y, nx, ny } = getRel(e);
      const s = stateRef.current;
      s.pointerInside = true;
      s.pointerDown = true;
      s.px = nx;
      s.py = ny;
      s.lastPx = nx;
      s.lastPy = ny;
      setIsStroking(true);
      if (treatTimerRef.current) clearTimeout(treatTimerRef.current);
      setActiveState('petted');
      spawnParticles(x, y, 2, 'heart');
      onStrokeStart(detectZone(nx, ny));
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
      if (!s.pointerDown) return;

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
      setIsStroking(false);
      setActiveState('idle');
      onStrokeEnd();
    };

    const bgInfo = BACKDROP_OPTIONS.find((b) => b.id === backdrop) ?? BACKDROP_OPTIONS[0];
    const hasAnyVideo = Boolean(videos.idle || videos.petted || videos.treat);
    const activeSpec = SPECIES_OPTIONS.find((s) => s.id === species) ?? SPECIES_OPTIONS[0];

    return (
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerUp}
        style={{ background: bgInfo.gradient }}
        className={`relative w-full h-[460px] sm:h-[520px] lg:h-[590px] rounded-[24px] overflow-hidden select-none touch-none ${
          tool === 'pet' || tool === 'brush' ? 'cursor-none' : 'cursor-pointer'
        }`}
        aria-label="Kling 写实动态虚拟宠物舞台，可滑动抚摸触发眯眼与呼噜"
      >
        {/* High-res base photo fallback */}
        <img
          src={sourcePhoto}
          alt="宠物基础画面"
          className="absolute inset-0 w-full h-full object-cover transition-transform duration-700"
          style={{
            transform: isStroking ? 'scale(1.03)' : 'scale(1.0)',
          }}
        />

        {/* Stacked multi-state Kling videos with seamless 350ms opacity cross-fade */}
        {videos.idle && (
          <video
            ref={idleVideoRef}
            src={videos.idle}
            autoPlay
            loop
            muted
            playsInline
            crossOrigin="anonymous"
            className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
            style={{ opacity: displayedState === 'idle' ? 1 : 0 }}
          />
        )}

        {videos.petted && (
          <video
            ref={pettedVideoRef}
            src={videos.petted}
            autoPlay
            loop
            muted
            playsInline
            crossOrigin="anonymous"
            className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
            style={{ opacity: displayedState === 'petted' ? 1 : 0 }}
          />
        )}

        {videos.treat && (
          <video
            ref={treatVideoRef}
            src={videos.treat}
            autoPlay
            loop
            muted
            playsInline
            crossOrigin="anonymous"
            className="absolute inset-0 w-full h-full object-cover transition-opacity duration-300"
            style={{ opacity: displayedState === 'treat' ? 1 : 0 }}
          />
        )}

        {/* Articulated petting hand & heart particle overlay */}
        <canvas
          ref={fxCanvasRef}
          className="pointer-events-none absolute inset-0 w-full h-full block z-10"
        />

        {/* Top-center Live State Pill */}
        <div
          className={`pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 rounded-full text-xs font-medium backdrop-blur-md border whitespace-nowrap ${
            bgInfo.dark
              ? 'bg-[#0b1020]/65 text-[#dbe6ff] border-white/15'
              : 'bg-white/85 text-[#1f2922] border-[#e5dfd3]'
          }`}
        >
          {hasAnyVideo
            ? `Kling 写实动态 · ${STATE_LABELS[displayedState]}`
            : `尚未生成动态视频 · 在右侧「写实动态」面板一键生成${activeSpec.label}眨眼与眯眼态`}
        </div>
      </div>
    );
  },
);

export default KlingLiveStage;
