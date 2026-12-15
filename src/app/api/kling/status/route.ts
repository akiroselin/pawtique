import { NextRequest, NextResponse } from 'next/server';
import {
  KlingNotConfiguredError,
  checkKlingStatus,
  isKlingConfigured,
} from '@/lib/kling/server';

export const runtime = 'nodejs';
export const maxDuration = 30;

/**
 * GET /api/kling/status?checkConfig=1
 * GET /api/kling/status?taskId=xxx
 */
export async function GET(req: NextRequest) {
  if (req.nextUrl.searchParams.get('checkConfig') === '1') {
    return NextResponse.json({ configured: isKlingConfigured() });
  }

  const taskId = req.nextUrl.searchParams.get('taskId');
  if (!taskId) {
    return NextResponse.json({ error: 'taskId required' }, { status: 400 });
  }

  try {
    const task = await checkKlingStatus(taskId);
    return NextResponse.json({ success: true, task });
  } catch (err) {
    if (err instanceof KlingNotConfiguredError) {
      return NextResponse.json(
        { success: false, code: 'KLING_NOT_CONFIGURED', error: err.message },
        { status: 503 },
      );
    }
    console.error('[kling/status] error:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 },
    );
  }
}
