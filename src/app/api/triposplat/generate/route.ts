import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const maxDuration = 120;

interface ComfyNode {
  class_type?: string;
  inputs?: Record<string, unknown>;
}

type ComfyWorkflow = Record<string, ComfyNode>;

interface SplatFileRef {
  filename: string;
  subfolder: string;
  type: string;
}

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

function dataUrlToBuffer(dataUrl: string): { buffer: Buffer; mime: string; ext: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return {
      buffer: Buffer.from(dataUrl, 'base64'),
      mime: 'image/png',
      ext: 'png',
    };
  }
  const mime = match[1];
  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('webp') ? 'webp' : 'png';
  return { buffer: Buffer.from(match[2], 'base64'), mime, ext };
}

function isSplatFilename(name: unknown): name is string {
  if (typeof name !== 'string') return false;
  const lower = name.toLowerCase();
  return lower.endsWith('.splat') || lower.endsWith('.ply');
}

/**
 * Recursively scan ComfyUI `/history/{prompt_id}` outputs to locate any generated `.splat` or `.ply` file.
 */
function findSplatOutput(obj: unknown): SplatFileRef | null {
  if (!obj) return null;
  if (typeof obj === 'string') {
    if (isSplatFilename(obj)) {
      const normalized = obj.replace(/\\/g, '/');
      const parts = normalized.split('/');
      const filename = parts.pop() || normalized;
      const subfolder = parts.join('/');
      return { filename, subfolder, type: 'output' };
    }
    return null;
  }
  if (Array.isArray(obj)) {
    // Prefer .splat over .ply if both exist
    let plyFallback: SplatFileRef | null = null;
    for (const item of obj) {
      const found = findSplatOutput(item);
      if (found) {
        if (found.filename.toLowerCase().endsWith('.splat')) return found;
        if (!plyFallback) plyFallback = found;
      }
    }
    return plyFallback;
  }
  if (typeof obj === 'object') {
    const rec = obj as Record<string, unknown>;
    if (isSplatFilename(rec.filename)) {
      return {
        filename: rec.filename,
        subfolder: typeof rec.subfolder === 'string' ? rec.subfolder : '',
        type: typeof rec.type === 'string' ? rec.type : 'output',
      };
    }
    let plyFallback: SplatFileRef | null = null;
    for (const val of Object.values(rec)) {
      const found = findSplatOutput(val);
      if (found) {
        if (found.filename.toLowerCase().endsWith('.splat')) return found;
        if (!plyFallback) plyFallback = found;
      }
    }
    return plyFallback;
  }
  return null;
}

async function runViaComfyUI(params: {
  endpoint: string;
  imageDataUrl: string;
  workflow: ComfyWorkflow;
  numGaussians: number;
}): Promise<{ bytes: ArrayBuffer; format: 'splat' | 'ply'; filename: string }> {
  const { endpoint, imageDataUrl, numGaussians } = params;

  // 1) Upload pet photo to ComfyUI /upload/image
  const { buffer, mime, ext } = dataUrlToBuffer(imageDataUrl);
  const uploadName = `pawtique_pet_${Date.now()}.${ext}`;
  const form = new FormData();
  form.append('image', new Blob([new Uint8Array(buffer)], { type: mime }), uploadName);
  form.append('overwrite', 'true');

  const uploadRes = await fetch(`${endpoint}/upload/image`, {
    method: 'POST',
    body: form,
  });
  if (!uploadRes.ok) {
    const txt = await uploadRes.text().catch(() => uploadRes.statusText);
    throw new Error(`上传图片到 ComfyUI 失败 (${uploadRes.status}): ${txt.slice(0, 160)}`);
  }
  const uploaded = (await uploadRes.json()) as { name?: string; subfolder?: string };
  const comfyImageName = uploaded.subfolder
    ? `${uploaded.subfolder}/${uploaded.name}`
    : uploaded.name || uploadName;

  // 2) Patch LoadImage & optional gaussian count in the API workflow
  const patched: ComfyWorkflow = JSON.parse(JSON.stringify(params.workflow));
  let patchedImage = false;
  for (const node of Object.values(patched)) {
    if (!node || typeof node !== 'object' || !node.inputs) continue;
    const cls = (node.class_type || '').toLowerCase();
    if (cls === 'loadimage' || cls.includes('loadimage') || cls.includes('load_image')) {
      if ('image' in node.inputs) {
        node.inputs.image = comfyImageName;
        patchedImage = true;
      }
    }
    if (typeof node.inputs.num_gaussians === 'number') {
      node.inputs.num_gaussians = numGaussians;
    } else if (typeof node.inputs.gaussian_count === 'number') {
      node.inputs.gaussian_count = numGaussians;
    }
  }
  if (!patchedImage) {
    // Fallback: patch first node that has a string `image` input
    for (const node of Object.values(patched)) {
      if (node?.inputs && typeof node.inputs.image === 'string') {
        node.inputs.image = comfyImageName;
        patchedImage = true;
        break;
      }
    }
  }
  if (!patchedImage) {
    throw new Error('工作流 JSON 中未找到 LoadImage 节点，请确认导出的是 ComfyUI API 格式（工作流 → 导出 API）');
  }

  // 3) Queue prompt in ComfyUI
  const clientId = `pawtique-${Date.now()}`;
  const promptRes = await fetch(`${endpoint}/prompt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt: patched, client_id: clientId }),
  });
  if (!promptRes.ok) {
    const txt = await promptRes.text().catch(() => promptRes.statusText);
    throw new Error(`提交 ComfyUI 队列失败 (${promptRes.status}): ${txt.slice(0, 220)}`);
  }
  const promptData = (await promptRes.json()) as { prompt_id?: string; error?: unknown };
  const promptId = promptData.prompt_id;
  if (!promptId) {
    throw new Error(`ComfyUI 未返回 prompt_id：${JSON.stringify(promptData.error || promptData).slice(0, 200)}`);
  }

  // 4) Poll /history/{promptId} until completed (max ~105s)
  const deadline = Date.now() + 105_000;
  let outputs: unknown = null;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 1500));
    const histRes = await fetch(`${endpoint}/history/${encodeURIComponent(promptId)}`, {
      cache: 'no-store',
    });
    if (!histRes.ok) continue;
    const histJson = (await histRes.json()) as Record<
      string,
      { status?: { status_str?: string; messages?: unknown[] }; outputs?: unknown }
    >;
    const entry = histJson[promptId];
    if (!entry) continue;

    if (entry.status?.status_str === 'error') {
      throw new Error('ComfyUI 执行 TripoSplat 工作流时报错，请在 ComfyUI 终端查看具体节点日志');
    }
    if (entry.outputs) {
      outputs = entry.outputs;
      break;
    }
  }

  if (!outputs) {
    throw new Error('等待 ComfyUI 生成超时（105秒），请检查 ComfyUI 队列是否正在运行');
  }

  // 5) Locate and download the generated .splat / .ply file via /view
  const ref = findSplatOutput(outputs);
  if (!ref) {
    throw new Error(
      'ComfyUI 工作流已执行完成，但未在输出中找到 .ply 或 .splat 文件。请确认工作流末尾包含保存/预览 .ply 或 .splat 的输出节点。',
    );
  }

  const viewUrl = new URL(`${endpoint}/view`);
  viewUrl.searchParams.set('filename', ref.filename);
  if (ref.subfolder) viewUrl.searchParams.set('subfolder', ref.subfolder);
  viewUrl.searchParams.set('type', ref.type || 'output');

  const fileRes = await fetch(viewUrl.toString(), { cache: 'no-store' });
  if (!fileRes.ok) {
    throw new Error(`从 ComfyUI 下载输出文件 ${ref.filename} 失败 (HTTP ${fileRes.status})`);
  }

  const bytes = await fileRes.arrayBuffer();
  const format = ref.filename.toLowerCase().endsWith('.ply') ? 'ply' : 'splat';
  return { bytes, format, filename: ref.filename };
}

/**
 * POST /api/triposplat/generate
 * Supports BOTH:
 *   1) Native ComfyUI API (when `comfyWorkflow` is passed or server is ComfyUI)
 *   2) Standalone FastAPI bridge (`scripts/triposplat_server.py`)
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      imageDataUrl?: string;
      numGaussians?: number;
      format?: 'splat' | 'ply';
      endpointUrl?: string;
      comfyWorkflow?: ComfyWorkflow | null;
    };

    if (!body.imageDataUrl) {
      return NextResponse.json({ error: 'imageDataUrl is required' }, { status: 400 });
    }

    const endpoint = resolveEndpoint(body.endpointUrl);
    if (!endpoint) {
      return NextResponse.json(
        {
          code: 'TRIPOSPLAT_NOT_CONFIGURED',
          error: '请填写本地 ComfyUI 地址（如 http://127.0.0.1:8188）或公网隧道地址。',
        },
        { status: 503 },
      );
    }

    const numGaussians = Math.max(32768, Math.min(262144, Number(body.numGaussians) || 65536));

    // Path 1: ComfyUI workflow mode
    if (body.comfyWorkflow && typeof body.comfyWorkflow === 'object') {
      const result = await runViaComfyUI({
        endpoint,
        imageDataUrl: body.imageDataUrl,
        workflow: body.comfyWorkflow,
        numGaussians,
      });

      return new NextResponse(result.bytes, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Disposition': `inline; filename="${result.filename}"`,
          'X-Splat-Format': result.format,
          'Cache-Control': 'no-store',
        },
      });
    }

    // Check if endpoint is ComfyUI but user forgot to import workflow_api.json
    try {
      const probe = await fetch(`${endpoint}/system_stats`, { cache: 'no-store' });
      if (probe.ok) {
        return NextResponse.json(
          {
            error:
              '检测到这是 ComfyUI 服务，请先在下方导入你的 TripoSplat API 工作流（在 ComfyUI 点「工作流 → 导出 (API)」保存的 .json 文件）。',
          },
          { status: 400 },
        );
      }
    } catch {
      // Not ComfyUI, proceed to FastAPI bridge
    }

    // Path 2: Standalone FastAPI bridge (`scripts/triposplat_server.py`)
    const format = body.format === 'ply' ? 'ply' : 'splat';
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
    const fileName = format === 'ply' ? 'pet-twin.ply' : 'pet-twin.splat';
    return new NextResponse(bytes, {
      status: 200,
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `inline; filename="${fileName}"`,
        'X-Splat-Format': format,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[triposplat/generate] error:', err);
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : '连接 ComfyUI / TripoSplat 服务失败',
      },
      { status: 502 },
    );
  }
}
