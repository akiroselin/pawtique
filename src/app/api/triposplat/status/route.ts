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
 * GET /api/triposplat/status?endpoint=https://xxx.trycloudflare.com
 */
export async function GET(req: NextRequest) {
  const endpoint = resolveEndpoint(req.nextUrl.searchParams.get('endpoint'));
  if (!endpoint) {
    return NextResponse.json({
      configured: false,
      reachable: false,
      endpoint: null,
      message: '请填写本地或隧道地址（如 http://127.0.0.1:8008 或 Cloudflare Tunnel URL）',
    });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${endpoint}/health`, {
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json({
        configured: true,
        reachable: false,
        endpoint,
        message: `TripoSplat 服务返回 HTTP ${res.status}`,
      });
    }

    const data = await res.json().catch(() => ({}));
    return NextResponse.json({
      configured: true,
      reachable: true,
      endpoint,
      device: data.device || 'unknown',
      modelLoaded: Boolean(data.model_loaded ?? true),
    });
  } catch (err) {
    return NextResponse.json({
      configured: true,
      reachable: false,
      endpoint,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? '连接本地 TripoSplat 超时（4s）'
          : '无法连接到 TripoSplat 服务，请确认 scripts/triposplat_server.py 已启动',
    });
  }
}
