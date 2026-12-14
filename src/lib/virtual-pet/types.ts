export type PetSpecies = 'cat' | 'dog' | 'other';

export type CutoutMode = 'smart' | 'soft-circle' | 'original';

export type InteractionTool = 'pet' | 'brush' | 'treat' | 'play';

export type PetZone = 'head' | 'chin' | 'back' | 'belly';

export type StageBackdrop = 'sunroom' | 'studio' | 'meadow' | 'starlight';

export type PetMoodKey = 'curious' | 'relaxed' | 'happy' | 'blissful' | 'playful';

export interface PetPalette {
  primary: string;
  secondary: string;
  glow: string;
}

export interface PetTwinProfile {
  id: string;
  name: string;
  species: PetSpecies;
  cutoutMode: CutoutMode;
  tolerance: number;
  plushDepth: number;
  backdrop: StageBackdrop;
  sourceDataUrl: string;
  thumbnailDataUrl: string;
  palette: PetPalette;
  petCount: number;
  affection: number;
  createdAt: number;
}

export interface ProcessedPetTwin {
  cutoutDataUrl: string;
  thumbnailDataUrl: string;
  depthMap: Float32Array;
  depthSize: number;
  aspect: number;
  palette: PetPalette;
  usedServerCutout: boolean;
}

export interface MoodInfo {
  key: PetMoodKey;
  label: string;
  badgeColor: string;
  breathSpeed: number;
}

export interface BondLevel {
  level: number;
  title: string;
  current: number;
  nextThreshold: number;
  progress: number;
}

export const SPECIES_OPTIONS: {
  id: PetSpecies;
  label: string;
  treatName: string;
  treatIcon: string;
  soundHint: string;
}[] = [
  { id: 'cat', label: '猫咪', treatName: '小鱼干', treatIcon: '🐟', soundHint: '呼噜咕噜' },
  { id: 'dog', label: '狗狗', treatName: '肉干骨头', treatIcon: '🦴', soundHint: '开心摇尾' },
  { id: 'other', label: '其他小宠', treatName: '甜甜浆果', treatIcon: '🍓', soundHint: '软萌啾啾' },
];

export const BACKDROP_OPTIONS: {
  id: StageBackdrop;
  label: string;
  gradient: string;
  canvasBg: string;
  accent: string;
  dark?: boolean;
}[] = [
  {
    id: 'sunroom',
    label: '暖阳客厅',
    gradient: 'radial-gradient(circle at 50% 35%, #fffdf7 0%, #f7f0e2 58%, #ece2cf 100%)',
    canvasBg: '#f6efe1',
    accent: '#c9a66b',
  },
  {
    id: 'studio',
    label: '奶油摄影棚',
    gradient: 'radial-gradient(circle at 50% 38%, #ffffff 0%, #f4f5f0 64%, #e7eae2 100%)',
    canvasBg: '#f3f4ef',
    accent: '#7a876c',
  },
  {
    id: 'meadow',
    label: '春日草地',
    gradient: 'radial-gradient(circle at 50% 32%, #f8fbf2 0%, #e7f1dc 60%, #d4e3c5 100%)',
    canvasBg: '#e7f0dc',
    accent: '#637f52',
  },
  {
    id: 'starlight',
    label: '星空梦境',
    gradient: 'radial-gradient(circle at 50% 35%, #2e3448 0%, #1f2433 65%, #161a26 100%)',
    canvasBg: '#222738',
    accent: '#f2d084',
    dark: true,
  },
];

export const ZONE_LABELS: Record<PetZone, string> = {
  head: '头顶 / 耳朵',
  chin: '脸颊 / 下巴',
  back: '背部绒毛',
  belly: '软软肚皮',
};

const ZONE_REACTIONS: Record<PetSpecies, Record<PetZone, string[]>> = {
  cat: {
    head: ['咕噜咕噜… 再顺着头顶摸摸~', '耳朵微微动了一下，超喜欢你摸头！', '咪呜~ 头部按摩太舒服了'],
    chin: ['下巴挠到灵魂开关了，眯起眼睛享受中…', '呼噜声越来越大啦，别停~', '脸颊蹭蹭你的手心'],
    back: ['顺毛中… 背上的绒毛蓬松闪亮 +1', '拱起背蹭了蹭你的掌心~', '咕噜咕噜，像晒了太阳一样暖'],
    belly: ['哎呀肚皮好痒！轻轻抱住你的手~', '翻出软软的小肚皮让你揉一下下', '哈哈好痒，尾巴尖轻轻拍了拍'],
  },
  dog: {
    head: ['尾巴已经摇成小螺旋桨啦！', '仰起小脑袋把头顶贴进你手心~', '汪呜~ 最喜欢被你夸夸摸头'],
    chin: ['蹭蹭你的手指，露出超治愈的微笑~', '下巴好舒服，整只狗都靠过来了', '开心得轻轻喘气，眼睛亮晶晶'],
    back: ['顺背毛超级解压，靠在你腿边不想走~', '毛发顺滑度 UP！它往你怀里拱了拱', '好安心的感觉，紧紧贴着你'],
    belly: ['瞬间四脚朝天求揉肚肚！', '小后腿忍不住跟着空气蹬蹬蹬~', '肚皮揉得太舒服啦，汪！'],
  },
  other: {
    head: ['小耳朵轻轻抖了抖，超乖地让你摸~', '把脑袋凑进你手心里贴贴', '软乎乎的绒毛暖到心里啦'],
    chin: ['圆溜溜的眼睛半眯起来，好享受~', '轻轻蹭着你的指尖，发出软软的声音', '颊边泛起一点点害羞的暖光'],
    back: ['顺着小背脊轻轻抚摸，团成一团好安心', '绒毛蓬松得像一小朵云~', '乖乖伏在手边享受顺毛'],
    belly: ['好痒好痒，开心地扭了扭小身子！', '露出软软的小肚皮打了个滚~', '轻轻啾了一声，好喜欢和你贴贴'],
  },
};

export function pickZoneReaction(species: PetSpecies, zone: PetZone): string {
  const pool = ZONE_REACTIONS[species][zone];
  return pool[Math.floor(Math.random() * pool.length)];
}

export function getMoodInfo(happiness: number, isPlaying: boolean): MoodInfo {
  if (isPlaying) {
    return { key: 'playful', label: '兴奋撒欢', badgeColor: '#d97706', breathSpeed: 2.8 };
  }
  if (happiness >= 82) {
    return { key: 'blissful', label: '咕噜融化中', badgeColor: '#b45309', breathSpeed: 1.5 };
  }
  if (happiness >= 58) {
    return { key: 'happy', label: '超级粘人', badgeColor: '#5c7c48', breathSpeed: 1.9 };
  }
  if (happiness >= 30) {
    return { key: 'relaxed', label: '惬意放松', badgeColor: '#66735b', breathSpeed: 1.65 };
  }
  return { key: 'curious', label: '好奇歪头', badgeColor: '#7b8075', breathSpeed: 1.8 };
}

const BOND_LEVELS = [
  { level: 1, title: '初次见面', min: 0, next: 30 },
  { level: 2, title: '熟悉气味', min: 30, next: 90 },
  { level: 3, title: '贴贴搭子', min: 90, next: 200 },
  { level: 4, title: '专属小跟班', min: 200, next: 380 },
  { level: 5, title: '灵魂孪生', min: 380, next: 600 },
];

export function getBondLevel(affection: number): BondLevel {
  for (let i = BOND_LEVELS.length - 1; i >= 0; i--) {
    const tier = BOND_LEVELS[i];
    if (affection >= tier.min) {
      const span = Math.max(1, tier.next - tier.min);
      const progress = Math.min(1, (affection - tier.min) / span);
      return {
        level: tier.level,
        title: tier.title,
        current: affection,
        nextThreshold: tier.next,
        progress,
      };
    }
  }
  return { level: 1, title: '初次见面', current: 0, nextThreshold: 30, progress: 0 };
}

export function detectZone(normX: number, normY: number): PetZone {
  // normY: 0 is top of pet, 1 is bottom of pet; normX: 0..1 left to right
  if (normY < 0.34) return 'head';
  if (normY < 0.56 && normX > 0.25 && normX < 0.75) return 'chin';
  if (normY >= 0.72) return 'belly';
  return 'back';
}
