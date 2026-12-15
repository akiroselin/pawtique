import { NextRequest, NextResponse } from 'next/server';
import {
  KlingNotConfiguredError,
  submitKlingTask,
  type KlingRequest,
} from '@/lib/kling/server';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * POST /api/kling/generate
 * Body: { imageUrl: string, prompt?: string, motionMode?: string, duration?: number, aspectRatio?: string }
 */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as KlingRequest;

    if (!body.imageUrl) {
      return NextResponse.json({ error: 'imageUrl is required' }, { status: 400 });
    }

    const task = await submitKlingTask({
      imageUrl: body.imageUrl,
      prompt: body.prompt || '宠物轻轻转头，眨眼',
      motionMode: body.motionMode || 'expressive',
      duration: body.duration || 5,
      aspectRatio: body.aspectRatio || '1:1',
      modelVersion: body.modelVersion || 'kling-v1-5',
    });

    return NextResponse.json({ success: true, task });
  } catch (err) {
    if (err instanceof KlingNotConfiguredError) {
      return NextResponse.json(
        { success: false, code: 'KLING_NOT_CONFIGURED', error: err.message },
        { status: 503 },
      );
    }
    console.error('[kling/generate] error:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
