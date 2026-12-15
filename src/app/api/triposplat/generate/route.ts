import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 120;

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
 * POST /api/triposplat/generate
 * Body: { imageDataUrl: string, numGaussians?: number, format?: 'splat' | 'ply', endpointUrl?: string }
 * Proxies the pet photo to the user's local/tunneled TripoSplat server and returns raw .splat / .ply bytes.
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      imageDataUrl?: string;
      numGaussians?: number;
      format?: 'splat' | 'ply';
      endpointUrl?: string;
    };

    if (!body.imageDataUrl) {
      return NextResponse.json({ error: 'imageDataUrl is required' }, { status: 400 });
    }

    const endpoint = resolveEndpoint(body.endpointUrl);
    if (!endpoint) {
      return NextResponse.json(
        {
          code: 'TRIPOSPLAT_NOT_CONFIGURED',
          error:
            '未配置本地 TripoSplat 地址。请先在本地显卡电脑运行 scripts/triposplat_server.py，再填入服务地址或隧道 URL。',
        },
        { status: 503 },
      );
    }

    const format = body.format === 'ply' ? 'ply' : 'splat';
    const numGaussians = Math.max(32768, Math.min(262144, Number(body.numGaussians) || 65536));

    const upstream = await fetch(`${endpoint}/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        image_base64: body.imageDataUrl,
        num_gaussians: numGaussians,
        output_format: format,
      }),
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => upstream.statusText);
      return NextResponse.json(
        { error: `TripoSplat 推理服务错误 (${upstream.status}): ${errText.slice(0, 240)}` },
        { status: upstream.status },
      );
    }

    const bytes = await upstream.arrayBuffer();
    const contentType =
      upstream.headers.get('content-type') || 'application/octet-stream';
    const fileName = format === 'ply' ? 'pet-twin.ply' : 'pet-twin.splat';

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `inline; filename="${fileName}"`,
        'X-Splat-Format': format,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[triposplat/generate] error:', err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? `连接 TripoSplat 服务失败：${err.message}`
            : '连接 TripoSplat 服务失败',
      },
      { status: 502 },
    );
  }
}
