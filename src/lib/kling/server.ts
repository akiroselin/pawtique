/**
 * Kling AI Server-only Client
 * Supports either:
 *   1) KLING_API_KEY (direct Bearer token), or
 *   2) KLING_ACCESS_KEY + KLING_SECRET_KEY (official Kling HS256 JWT auth)
 */

import 'server-only';
import crypto from 'crypto';
import type { KlingRequest, KlingTask } from './types';

export type { KlingRequest, KlingTask, KlingMotionMode, KlingLiveStateKey } from './types';
export { PET_MOTION_PROMPTS, KLING_LIVE_STATE_PRESETS } from './types';

const KLING_API_BASE = process.env.KLING_API_BASE || 'https://api.klingai.com';

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function mintKlingJwt(accessKey: string, secretKey: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: accessKey,
      exp: now + 1800,
      nbf: now - 5,
    }),
  );
  const signature = crypto
    .createHmac('sha256', secretKey)
    .update(`${header}.${payload}`)
    .digest();
  return `${header}.${payload}.${base64UrlEncode(signature)}`;
}

export function isKlingConfigured(): boolean {
  if (process.env.KLING_API_KEY?.trim()) return true;
  if (process.env.KLING_ACCESS_KEY?.trim() && process.env.KLING_SECRET_KEY?.trim()) {
    return true;
  }
  return false;
}

function getKlingBearerToken(): string | null {
  const direct = process.env.KLING_API_KEY?.trim();
  if (direct) return direct;

  const ak = process.env.KLING_ACCESS_KEY?.trim();
  const sk = process.env.KLING_SECRET_KEY?.trim();
  if (ak && sk) return mintKlingJwt(ak, sk);

  return null;
}

/**
 * Kling image2video accepts either an https:// URL or raw base64 WITHOUT the data URI prefix.
 */
function normalizeKlingImageInput(imageUrl: string): string {
  const trimmed = imageUrl.trim();
  if (trimmed.startsWith('data:')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx !== -1) {
      return trimmed.slice(commaIdx + 1);
    }
  }
  return trimmed;
}

export class KlingNotConfiguredError extends Error {
  constructor() {
    super(
      '尚未配置 Kling AI 密钥（请在 Vercel 环境变量中添加 KLING_API_KEY，或 KLING_ACCESS_KEY + KLING_SECRET_KEY）',
    );
    this.name = 'KlingNotConfiguredError';
  }
}

export async function submitKlingTask(req: KlingRequest): Promise<KlingTask> {
  const token = getKlingBearerToken();
  if (!token) {
    throw new KlingNotConfiguredError();
  }

  const url = `${KLING_API_BASE}/v1/videos/image2video`;
  const body = {
    model_name: req.modelVersion || 'kling-v1-5',
    mode: req.motionMode === 'creative' ? 'pro' : 'std',
    image: normalizeKlingImageInput(req.imageUrl),
    prompt: req.prompt || '宠物轻轻转头，眨眼',
    duration: String(req.duration || 5),
    aspect_ratio: req.aspectRatio || '1:1',
  };

  const r = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });

  const data = await r.json();
  if (!r.ok || data.code !== 0) {
    throw new Error(`Kling API error: ${data.message || r.statusText}`);
  }

  return {
    taskId: data.data.task_id,
    status: 'pending',
    createdAt: Date.now(),
  };
}

export async function checkKlingStatus(taskId: string): Promise<KlingTask> {
  const token = getKlingBearerToken();
  if (!token) {
    throw new KlingNotConfiguredError();
  }

  const r = await fetch(`${KLING_API_BASE}/v1/videos/image2video/${encodeURIComponent(taskId)}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });

  const data = await r.json();
  if (!r.ok || data.code !== 0 || !data.data) {
    throw new Error(`Kling status error: ${data.message || r.statusText}`);
  }

  const task = data.data;
  const statusMap: Record<string, KlingTask['status']> = {
    submitted: 'pending',
    processing: 'processing',
    succeed: 'succeed',
    failed: 'failed',
  };

  return {
    taskId,
    status: statusMap[task.task_status] || 'pending',
    videoUrl: task.task_result?.videos?.[0]?.url,
    thumbnailUrl: task.task_result?.videos?.[0]?.thumbnail_url,
    errorMessage: task.task_status_msg,
    createdAt: task.created_at || Date.now(),
    completedAt: task.updated_at,
  };
}
