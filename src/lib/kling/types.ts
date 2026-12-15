/**
 * Kling AI Types - 客户端/服务端共享类型
 */

export type KlingMotionMode =
  | 'standard'
  | 'expressive'
  | 'creative';

export type KlingLiveStateKey = 'idle' | 'petted' | 'treat';

export interface KlingLiveStatePreset {
  key: KlingLiveStateKey;
  label: string;
  shortDesc: string;
  prompt: string;
}

export const KLING_LIVE_STATE_PRESETS: KlingLiveStatePreset[] = [
  {
    key: 'idle',
    label: '呼吸眨眼',
    shortDesc: '待机自然呼吸、温柔眨眼与耳尖轻动',
    prompt:
      'Fixed locked camera, static studio framing, photorealistic pet portrait. The pet breathes gently with subtle chest movement, blinks softly and naturally, tiny relaxed ear twitch, warm calm gaze directly at the viewer, seamless gentle loop, no camera movement.',
  },
  {
    key: 'petted',
    label: '眯眼享受抚摸',
    shortDesc: '抚摸时触发：眯起眼睛、脸颊前倾贴贴呼噜',
    prompt:
      'Fixed locked camera, static studio framing, photorealistic pet portrait. The pet blissfully squints and slowly half-closes its eyes in pure comfort as if being gently stroked on the head and cheek, tilts head slightly forward leaning into the affection, relaxed happy expression, soft breathing, no camera movement.',
  },
  {
    key: 'treat',
    label: '开心吃零食',
    shortDesc: '喂食时触发：竖起耳朵、开心咀嚼舔嘴',
    prompt:
      'Fixed locked camera, static studio framing, photorealistic pet portrait. The pet perks its ears up excitedly with bright sparkling eyes, happily opens mouth slightly to nibble a delicious treat and gives a cute gentle lick of the lips, joyful expression, no camera movement.',
  },
];

export interface KlingRequest {
  imageUrl: string;
  prompt?: string;
  motionMode?: KlingMotionMode;
  duration?: 5 | 10;
  aspectRatio?: '16:9' | '9:16' | '1:1';
  modelVersion?: 'kling-v1' | 'kling-v1-5' | 'kling-v2';
}

export interface KlingTask {
  taskId: string;
  status: 'pending' | 'processing' | 'succeed' | 'failed';
  videoUrl?: string;
  thumbnailUrl?: string;
  errorMessage?: string;
  createdAt: number;
  completedAt?: number;
}

export const PET_MOTION_PROMPTS: Record<string, { label: string; prompt: string; emoji: string }> = {
  gentle_blink: {
    label: '温柔眨眼',
    emoji: '👁️',
    prompt: '宠物轻轻眨眼，耳朵微微动，眼神温柔看向镜头',
  },
  head_turn: {
    label: '转头回眸',
    emoji: '🔄',
    prompt: '宠物缓缓转头看向一侧，然后转回看镜头，尾巴轻微摇摆',
  },
  breathing: {
    label: '安静呼吸',
    emoji: '💨',
    prompt: '宠物安静地趴着或坐着，胸口随呼吸轻微起伏，眨眼',
  },
  smile: {
    label: '开心微笑',
    emoji: '😊',
    prompt: '宠物微微张嘴像在微笑，舌头轻轻一舔，尾巴轻摇',
  },
  stretch: {
    label: '伸懒腰',
    emoji: '🤸',
    prompt: '宠物伸懒腰打哈欠，伸完懒腰后看向镜头',
  },
  standing_walk: {
    label: '缓步走来',
    emoji: '🚶',
    prompt: '宠物缓慢向镜头走来，背景轻微变化，像在散步',
  },
  sleep_dream: {
    label: '安静沉睡',
    emoji: '😴',
    prompt: '宠物闭眼安静沉睡，呼吸起伏，梦中爪子轻微抽动',
  },
  custom: {
    label: '自定义动作',
    emoji: '✨',
    prompt: '',
  },
};