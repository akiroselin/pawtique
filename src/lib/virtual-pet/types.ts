export type PetSpecies = 'cat' | 'dog' | 'other';

export type CutoutMode = 'smart' | 'soft-circle' | 'original';

export type InteractionTool = 'pet' | 'brush' | 'treat' | 'play';

export type PetZone = 'head' | 'chin' | 'back' | 'belly';

export type StageBackdrop = 'sunroom' | 'moonlight' | 'studio' | 'meadow';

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
  coatLength: number;
  bodyPlump: number;
  backdrop: StageBackdrop;
  sourceDataUrl: string;
  thumbnailDataUrl: string;
  palette: PetPalette;
  petCount: number;
  affection: number;
  createdAt: number;
  /** Optional cached Kling live-state video URLs (idle / petted / treat) */
  klingVideos?: {
    idle?: string;
    petted?: string;
    treat?: string;
  };
}

export interface ProcessedPetTwin {
  cutoutDataUrl: string;
  thumbnailDataUrl: string;
  /** 64x64 RGBA texture: R=2.5D pillow depth, G=eye-safe fur length mask, B=natural grain angle, A=alpha */
  furMapData: Uint8Array;
  furMapSize: number;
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
  { id: 'cat', label: '猫咪', treatName: '小鱼干', treatIcon: '🐟', soundHint: '真实呼噜声' },
  { id: 'dog', label: '狗狗', treatName: '肉干骨头', treatIcon: '🦴', soundHint: '开心摇尾' },
  { id: 'other', label: '其他小宠', treatName: '甜甜浆果', treatIcon: '🍓', soundHint: '软萌轻吟' },
];

export const BACKDROP_OPTIONS: {
  id: StageBackdrop;
  label: string;
  gradient: string;
  canvasBg: string;
  rimColor: string;
  lightTint: string;
  dark?: boolean;
}[] = [
  {
    id: 'sunroom',
    label: '暖阳午后',
    gradient: 'radial-gradient(circle at 46% 32%, #fffcf4 0%, #f3ead8 56%, #dfd2bc 100%)',
    canvasBg: '#efe5d1',
    rimColor: '#ffe7b8',
    lightTint: '#fff8ec',
  },
  {
    id: 'moonlight',
    label: '月光夜晚',
    gradient: 'radial-gradient(circle at 52% 28%, #28334a 0%, #192030 58%, #101521 100%)',
    canvasBg: '#192030',
    rimColor: '#bcd6ff',
    lightTint: '#cad9f2',
    dark: true,
  },
  {
    id: 'studio',
    label: '奶油摄影棚',
    gradient: 'radial-gradient(circle at 50% 36%, #ffffff 0%, #f1f2ec 62%, #dfe2d8 100%)',
    canvasBg: '#eff0ea',
    rimColor: '#ffffff',
    lightTint: '#ffffff',
  },
  {
    id: 'meadow',
    label: '春日草地',
    gradient: 'radial-gradient(circle at 50% 30%, #f6faef 0%, #e1ecd4 60%, #c8d8b7 100%)',
    canvasBg: '#e1ecd4',
    rimColor: '#eef8d6',
    lightTint: '#f7fbf0',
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
    head: ['呼噜呼噜… 头顶的毛被你顺得好舒服', '耳朵轻轻抖了一下，把脑袋贴进你手心', '眯起眼睛享受头部按摩中…'],
    chin: ['下巴挠到呼噜开关了，喉咙震动加倍~', '脸颊蹭着你的指腹，毛茸茸地靠过来', '呼噜声越来越沉，完全放松啦'],
    back: ['顺着背脊摸过去，毛发像波浪一样伏贴下来', '软绵绵地陷进掌心里，像一团温热的云', '被顺毛顺得浑身暖洋洋的'],
    belly: ['肚皮软乎乎的！轻轻扭了扭身子', '露出一小片最柔软的绒毛让你揉', '微微颤了一下，又安心地摊开身体'],
  },
  dog: {
    head: ['把毛茸茸的脑袋顶进你的手心里~', '耳朵软软垂下来，尾巴已经开始摇啦', '最喜欢被你从眉心顺摸到耳后'],
    chin: ['蹭蹭你的手指，露出治愈的微笑', '下巴绒毛被挠得好舒服，整只靠了过来', '眼睛亮晶晶地看着你，呼吸轻快'],
    back: ['顺着背毛抚摸超解压，身体软绵绵地倾斜', '绒毛在光下泛着柔柔的光泽', '安心地贴在你手边不动了'],
    belly: ['软肚皮被揉得太舒服，忍不住扭来扭去', '小肚子暖烘烘的，完全信任你啦', '开心得轻轻哼唧了一声'],
  },
  other: {
    head: ['小耳朵轻轻颤了颤，乖乖让你顺毛', '绒毛在指尖分开又轻轻弹回来', '把小脑袋往你手心里拱了拱'],
    chin: ['颊边绒毛软绵绵的，眯眼享受中', '轻轻蹭着你的手指，暖呼呼的', '安静地伏在掌心下感受温度'],
    back: ['背上的细毛顺着你的动作泛起丝绒光泽', '软乎乎地陷下去一点点，又弹回来', '团成一团享受温柔的顺毛'],
    belly: ['软软的小肚皮微微起伏，好舒服', '轻轻扭了扭，露出蓬松的腹毛', '发出细细的满足声'],
  },
};

export function pickZoneReaction(species: PetSpecies, zone: PetZone): string {
  const pool = ZONE_REACTIONS[species][zone];
  return pool[Math.floor(Math.random() * pool.length)];
}

export function getMoodInfo(happiness: number, isPlaying: boolean): MoodInfo {
  if (isPlaying) {
    return { key: 'playful', label: '兴奋撒欢', badgeColor: '#b97128', breathSpeed: 2.5 };
  }
  if (happiness >= 82) {
    return { key: 'blissful', label: '呼噜融化中', badgeColor: '#8d5b34', breathSpeed: 1.35 };
  }
  if (happiness >= 58) {
    return { key: 'happy', label: '超级粘人', badgeColor: '#5c7849', breathSpeed: 1.75 };
  }
  if (happiness >= 30) {
    return { key: 'relaxed', label: '惬意放松', badgeColor: '#66735b', breathSpeed: 1.55 };
  }
  return { key: 'curious', label: '好奇贴贴', badgeColor: '#7b8075', breathSpeed: 1.7 };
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
  if (normY < 0.34) return 'head';
  if (normY < 0.56 && normX > 0.25 && normX < 0.75) return 'chin';
  if (normY >= 0.72) return 'belly';
  return 'back';
}
