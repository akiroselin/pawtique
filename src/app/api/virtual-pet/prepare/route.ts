import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const MAX_DATA_URL_LENGTH = 6 * 1024 * 1024; // ~4.5MB raw image

/**
 * Optional server-side cutout enhancement endpoint.
 * When REMOVE_BG_API_KEY is configured, upgrades the pet cutout via remove.bg.
 * Otherwise responds cleanly so the browser uses its built-in smart cutout engine.
 */
export async function POST(req: Request) {
  const apiKey = process.env.REMOVE_BG_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json({ enhanced: false, mode: 'local' });
  }

  const body = (await req.json().catch(() => null)) as { imageDataUrl?: unknown } | null;
  const imageDataUrl = typeof body?.imageDataUrl === 'string' ? body.imageDataUrl : '';
  if (!imageDataUrl.startsWith('data:image/') || imageDataUrl.length > MAX_DATA_URL_LENGTH) {
    return NextResponse.json({ error: '无效的图片数据' }, { status: 400 });
  }

  const base64 = imageDataUrl.split(',')[1];
  if (!base64) {
    return NextResponse.json({ error: '图片格式错误' }, { status: 400 });
  }

  try {
    const form = new FormData();
    form.append('image_file_b64', base64);
    form.append('size', 'auto');
    form.append('type', 'animal');

    const res = await fetch('https://api.remove.bg/v1.0/removebg', {
      method: 'POST',
      headers: { 'X-Api-Key': apiKey },
      body: form,
    });

    if (!res.ok) {
      return NextResponse.json({ enhanced: false, mode: 'local' });
    }

    const buf = Buffer.from(await res.arrayBuffer());
    return NextResponse.json({
      enhanced: true,
      mode: 'remove.bg',
      cutoutDataUrl: `data:image/png;base64,${buf.toString('base64')}`,
    });
  } catch {
    return NextResponse.json({ enhanced: false, mode: 'local' });
  }
}
