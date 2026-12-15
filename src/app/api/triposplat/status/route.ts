import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 15;

function resolveEndpoint(raw?: string | null): string | null {
  const candidate = (raw || process.env.TRIPOSPLAT_API_URL || '').trim().replace(/\/+$/, '');
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

/**
 * GET /api/triposplat/status?endpoint=http://127.0.0.1:8188
 * Auto-detects either a local ComfyUI server (/system_stats) or the standalone FastAPI bridge (/health).
 */
export async function GET(req: NextRequest) {
  const endpoint = resolveEndpoint(req.nextUrl.searchParams.get('endpoint'));
  if (!endpoint) {
    return NextResponse.json({
      configured: false,
      reachable: false,
      backend: null,
      endpoint: null,
      message: '请填写 ComfyUI 地址（如 http://127.0.0.1:8188 或 Cloudflare Tunnel URL）',
    });
  }

  // 1) Try ComfyUI native /system_stats first
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${endpoint}/system_stats`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);

    if (res.ok) {
      const stats = await res.json().catch(() => ({}));
      const firstDevice = Array.isArray(stats?.devices) ? stats.devices[0] : null;
      const gpuName = firstDevice?.name || firstDevice?.type || 'GPU';
      const vramGb =
        typeof firstDevice?.vram_total === 'number'
          ? `${(firstDevice.vram_total / 1024 ** 3).toFixed(0)}GB`
          : '';
      return NextResponse.json({
        configured: true,
        reachable: true,
        backend: 'comfyui',
        endpoint,
        device: vramGb ? `${gpuName} (${vramGb})` : gpuName,
        modelLoaded: true,
      });
    }
  } catch {
    // Fall through to FastAPI /health check
  }

  // 2) Fallback: standalone FastAPI bridge (/health)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${endpoint}/health`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return NextResponse.json({
        configured: true,
        reachable: true,
        backend: 'fastapi',
        endpoint,
        device: data.device || 'GPU',
        modelLoaded: Boolean(data.model_loaded ?? true),
      });
    }

    return NextResponse.json({
      configured: true,
      reachable: false,
      backend: null,
      endpoint,
      message: `服务返回 HTTP ${res.status}`,
    });
  } catch (err) {
    return NextResponse.json({
      configured: true,
      reachable: false,
      backend: null,
      endpoint,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? '连接超时（3.5s），若在 Vercel 线上访问请填 Cloudflare Tunnel 公网地址'
          : '无法连接到 ComfyUI（请确认 ComfyUI 已启动；若在 Vercel 线上访问需填公网隧道地址）',
    });
  }
}
