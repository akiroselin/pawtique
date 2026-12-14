'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import PetTwinCanvas, { type PetTwinCanvasHandle } from './PetTwinCanvas';
import { fileToResizedDataUrl, processPetPhoto } from '@/lib/virtual-pet/analyzer';
import { SAMPLE_PETS, type SamplePet } from '@/lib/virtual-pet/samples';
import { petSound } from '@/lib/virtual-pet/sound';
import {
  BACKDROP_OPTIONS,
  SPECIES_OPTIONS,
  getBondLevel,
  getMoodInfo,
  pickZoneReaction,
  type CutoutMode,
  type InteractionTool,
  type PetSpecies,
  type PetTwinProfile,
  type PetZone,
  type ProcessedPetTwin,
  type StageBackdrop,
} from '@/lib/virtual-pet/types';

const STORAGE_KEY = 'pawtique-virtual-pet-twins-v1';
const MAX_SAVED_TWINS = 5;

const BUILD_STEPS = [
  '正在识别宠物轮廓、毛色与五官清晰区…',
  '正在生成 28 层 GLSL 体积毛发与自然毛流…',
  '正在校准按压凹陷、顺毛分缕与呼噜音场…',
];

function loadSavedTwins(): PetTwinProfile[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => ({
      ...item,
      coatLength: typeof item.coatLength === 'number' ? item.coatLength : 0.6,
      bodyPlump: typeof item.bodyPlump === 'number' ? item.bodyPlump : 1.0,
      backdrop: item.backdrop === 'starlight' ? 'moonlight' : item.backdrop || 'sunroom',
    }));
  } catch {
    return [];
  }
}

function saveTwinsToStorage(list: PetTwinProfile[]) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, MAX_SAVED_TWINS)));
  } catch {
    // Quota exceeded: fall back to keeping only the newest 2 twins
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(0, 2)));
    } catch {
      // Ignore if storage is disabled
    }
  }
}

export default function VirtualPetStudio() {
  const [savedTwins, setSavedTwins] = useState<PetTwinProfile[]>([]);
  const [sampleThumbs, setSampleThumbs] = useState<Record<string, string>>({});

  // Creator form state
  const [draftPhoto, setDraftPhoto] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftSpecies, setDraftSpecies] = useState<PetSpecies>('cat');
  const [draftCutout, setDraftCutout] = useState<CutoutMode>('smart');
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Generation state
  const [generating, setGenerating] = useState(false);
  const [buildStep, setBuildStep] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // Active petting studio state
  const [activeProfile, setActiveProfile] = useState<PetTwinProfile | null>(null);
  const [activeTwin, setActiveTwin] = useState<ProcessedPetTwin | null>(null);
  const [tool, setTool] = useState<InteractionTool>('pet');
  const [viewMode, setViewMode] = useState<'pet' | 'orbit'>('pet');
  const [showZones, setShowZones] = useState(false);
  const [muted, setMuted] = useState(false);
  const [happiness, setHappiness] = useState(42);
  const [isPlayingBurst, setIsPlayingBurst] = useState(false);
  const [speech, setSpeech] = useState('轻轻摸摸我的头顶或下巴试试看~');
  const [toast, setToast] = useState<string | null>(null);
  const [reprocessing, setReprocessing] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<PetTwinCanvasHandle>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reprocessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  }, []);

  // Hydrate saved twins and render crisp sample thumbnails client-side
  useEffect(() => {
    setSavedTwins(loadSavedTwins());
    const thumbs: Record<string, string> = {};
    for (const s of SAMPLE_PETS) {
      thumbs[s.id] = s.renderDataUrl();
    }
    setSampleThumbs(thumbs);
  }, []);

  // Gentle happiness decay over time so the pet keeps inviting gentle strokes
  useEffect(() => {
    if (!activeProfile) return;
    const id = setInterval(() => {
      setHappiness((h) => Math.max(24, h - 1));
    }, 3500);
    return () => clearInterval(id);
  }, [activeProfile]);

  // Clipboard image paste support on the upload screen
  useEffect(() => {
    if (activeProfile) return;
    const onPaste = async (e: ClipboardEvent) => {
      const item = Array.from(e.clipboardData?.items ?? []).find((it) =>
        it.type.startsWith('image/'),
      );
      if (!item) return;
      const file = item.getAsFile();
      if (!file) return;
      try {
        const dataUrl = await fileToResizedDataUrl(file);
        setDraftPhoto(dataUrl);
        setError(null);
        showToast('已从剪贴板读取宠物照片');
      } catch (err) {
        setError(err instanceof Error ? err.message : '无法读取剪贴板图片');
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [activeProfile, showToast]);

  useEffect(() => {
    return () => {
      petSound.stopPurr();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (playTimerRef.current) clearTimeout(playTimerRef.current);
      if (reprocessTimerRef.current) clearTimeout(reprocessTimerRef.current);
    };
  }, []);

  const persistProfileUpdate = useCallback((updated: PetTwinProfile) => {
    setActiveProfile(updated);
    setSavedTwins((prev) => {
      const next = [updated, ...prev.filter((item) => item.id !== updated.id)].slice(
        0,
        MAX_SAVED_TWINS,
      );
      saveTwinsToStorage(next);
      return next;
    });
  }, []);

  const handleFilePicked = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('请选择 JPG、PNG 或 WebP 格式的宠物图片');
      return;
    }
    setError(null);
    try {
      const dataUrl = await fileToResizedDataUrl(file);
      setDraftPhoto(dataUrl);
      if (!draftName.trim()) {
        const baseName = file.name.replace(/\.[^.]+$/, '').slice(0, 12);
        if (baseName && !/^img|^pxl|^dsc|^\d+$/i.test(baseName)) {
          setDraftName(baseName);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '图片读取失败，请重试');
    }
  };

  const generateTwinFromSource = async (params: {
    sourceDataUrl: string;
    name: string;
    species: PetSpecies;
    cutoutMode: CutoutMode;
    tolerance?: number;
    existingProfile?: PetTwinProfile;
  }) => {
    setGenerating(true);
    setBuildStep(0);
    setError(null);

    const step1 = setTimeout(() => setBuildStep(1), 260);
    const step2 = setTimeout(() => setBuildStep(2), 560);

    try {
      const tolerance = params.tolerance ?? 22;
      const [processed] = await Promise.all([
        processPetPhoto(params.sourceDataUrl, {
          mode: params.cutoutMode,
          tolerance,
          tryServerCutout: !params.existingProfile,
        }),
        new Promise((r) => setTimeout(r, 820)),
      ]);

      const profile: PetTwinProfile = params.existingProfile
        ? {
            ...params.existingProfile,
            thumbnailDataUrl: processed.thumbnailDataUrl,
            palette: processed.palette,
          }
        : {
            id: `twin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: params.name.trim() || (params.species === 'cat' ? '小橘' : params.species === 'dog' ? '毛球' : '小宝'),
            species: params.species,
            cutoutMode: params.cutoutMode,
            tolerance,
            plushDepth: 0.68,
            coatLength: 0.6,
            bodyPlump: 1.0,
            backdrop: 'sunroom',
            sourceDataUrl: params.sourceDataUrl,
            thumbnailDataUrl: processed.thumbnailDataUrl,
            palette: processed.palette,
            petCount: 0,
            affection: 0,
            createdAt: Date.now(),
          };

      setActiveTwin(processed);
      persistProfileUpdate(profile);
      setTool('pet');
      setViewMode('pet');
      setHappiness(46);
      setSpeech(`嗨！我是${profile.name}的虚拟孪生，快来摸摸我的头顶或下巴~`);
    } catch (err) {
      setError(err instanceof Error ? err.message : '生成虚拟宠物孪生失败，请换一张图片试试');
    } finally {
      clearTimeout(step1);
      clearTimeout(step2);
      setGenerating(false);
    }
  };

  const handleSampleClick = (sample: SamplePet) => {
    const src = sampleThumbs[sample.id] || sample.renderDataUrl();
    setDraftPhoto(src);
    setDraftName(sample.name);
    setDraftSpecies(sample.species);
    setDraftCutout('smart');
    void generateTwinFromSource({
      sourceDataUrl: src,
      name: sample.name,
      species: sample.species,
      cutoutMode: 'smart',
    });
  };

  const handleOpenSavedTwin = (profile: PetTwinProfile) => {
    void generateTwinFromSource({
      sourceDataUrl: profile.sourceDataUrl,
      name: profile.name,
      species: profile.species,
      cutoutMode: profile.cutoutMode,
      tolerance: profile.tolerance,
      existingProfile: profile,
    });
  };

  const handleDeleteSavedTwin = (id: string) => {
    setSavedTwins((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveTwinsToStorage(next);
      return next;
    });
    if (activeProfile?.id === id) {
      setActiveProfile(null);
      setActiveTwin(null);
    }
    showToast('已移除该宠物孪生档案');
  };

  const reprocessActiveTwin = (nextMode: CutoutMode, nextTolerance: number) => {
    if (!activeProfile) return;
    const updated: PetTwinProfile = {
      ...activeProfile,
      cutoutMode: nextMode,
      tolerance: nextTolerance,
    };
    persistProfileUpdate(updated);

    if (reprocessTimerRef.current) clearTimeout(reprocessTimerRef.current);
    reprocessTimerRef.current = setTimeout(async () => {
      setReprocessing(true);
      try {
        const processed = await processPetPhoto(updated.sourceDataUrl, {
          mode: nextMode,
          tolerance: nextTolerance,
          tryServerCutout: false,
        });
        setActiveTwin(processed);
        persistProfileUpdate({
          ...updated,
          thumbnailDataUrl: processed.thumbnailDataUrl,
          palette: processed.palette,
        });
      } finally {
        setReprocessing(false);
      }
    }, 120);
  };

  const addAffection = useCallback(
    (deltaCount: number, deltaAffection: number, deltaHappiness: number, nextSpeech?: string) => {
      setHappiness((h) => Math.min(100, h + deltaHappiness));
      if (nextSpeech) setSpeech(nextSpeech);
      setActiveProfile((prev) => {
        if (!prev) return prev;
        const next: PetTwinProfile = {
          ...prev,
          petCount: prev.petCount + deltaCount,
          affection: prev.affection + deltaAffection,
        };
        setSavedTwins((list) => {
          const merged = [next, ...list.filter((item) => item.id !== next.id)].slice(
            0,
            MAX_SAVED_TWINS,
          );
          saveTwinsToStorage(merged);
          return merged;
        });
        return next;
      });
    },
    [],
  );

  const handleStrokeStart = useCallback(
    (zone: PetZone) => {
      if (!activeProfile) return;
      if (tool === 'treat') {
        petSound.playTreatSound(activeProfile.species);
        const spec = SPECIES_OPTIONS.find((s) => s.id === activeProfile.species);
        addAffection(1, 5, 16, `啊呜！${spec?.treatName ?? '零食'}好好吃，幸福感爆棚~`);
        return;
      }
      if (tool === 'play') {
        petSound.playPlayBounce();
        setIsPlayingBurst(true);
        if (playTimerRef.current) clearTimeout(playTimerRef.current);
        playTimerRef.current = setTimeout(() => setIsPlayingBurst(false), 1800);
        addAffection(1, 4, 14, '耶！蹦跶起来和你玩最开心啦~');
        return;
      }
      petSound.startPurr(activeProfile.species);
      petSound.playZoneChime(zone, activeProfile.species);
      addAffection(1, tool === 'brush' ? 3 : 2, 6, pickZoneReaction(activeProfile.species, zone));
    },
    [activeProfile, addAffection, tool],
  );

  const handleStrokeTick = useCallback(
    (zone: PetZone, intensity: number) => {
      if (!activeProfile) return;
      petSound.updatePurrIntensity(0.65 + intensity * 0.65);
      petSound.playZoneChime(zone, activeProfile.species);
      addAffection(
        1,
        tool === 'brush' ? 2 : 1,
        4,
        Math.random() < 0.35 ? pickZoneReaction(activeProfile.species, zone) : undefined,
      );
    },
    [activeProfile, addAffection, tool],
  );

  const handleStrokeEnd = useCallback(() => {
    petSound.stopPurr();
  }, []);

  const handleTriggerQuickAction = (kind: 'treat' | 'play') => {
    if (!activeProfile) return;
    setViewMode('pet');
    stageRef.current?.triggerAction(kind);
    if (kind === 'treat') {
      petSound.playTreatSound(activeProfile.species);
      const spec = SPECIES_OPTIONS.find((s) => s.id === activeProfile.species);
      addAffection(1, 5, 18, `一口接住${spec?.treatName ?? '零食'}！开心得原地转圈~`);
    } else {
      petSound.playPlayBounce();
      setIsPlayingBurst(true);
      if (playTimerRef.current) clearTimeout(playTimerRef.current);
      playTimerRef.current = setTimeout(() => setIsPlayingBurst(false), 1800);
      addAffection(1, 4, 15, '哇！和你玩抛接球超级开心~');
    }
  };

  const handleDownloadCard = () => {
    if (!activeProfile || !stageRef.current) return;
    const bond = getBondLevel(activeProfile.affection);
    const mood = getMoodInfo(happiness, isPlayingBurst);
    const dataUrl = stageRef.current.exportCard({
      name: activeProfile.name,
      levelTitle: bond.title,
      level: bond.level,
      petCount: activeProfile.petCount,
      moodLabel: mood.label,
    });
    if (!dataUrl) {
      showToast('生成纪念卡失败，请稍后重试');
      return;
    }
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `pawtique-twin-${activeProfile.name || 'pet'}.png`;
    a.click();
    showToast('已保存宠物孪生纪念卡 PNG');
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    petSound.setMuted(next);
    showToast(next ? '已静音互动音效' : '已开启温柔互动音效');
  };

  const moodInfo = getMoodInfo(happiness, isPlayingBurst);
  const bond = getBondLevel(activeProfile?.affection ?? 0);
  const activeSpec =
    SPECIES_OPTIONS.find((s) => s.id === (activeProfile?.species ?? draftSpecies)) ??
    SPECIES_OPTIONS[0];

  return (
    <div className="min-h-screen bg-[#fafaf7] text-[#27332e]">
      {/* Top navigation bar harmonized with Choice / PawTique */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-[#e8ebe6]">
        <div className="max-w-7xl mx-auto px-5 md:px-10 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <a
              href="/choice/index.html"
              className="font-doodle text-3xl font-bold leading-none text-[#27332e] flex items-center gap-1.5"
            >
              choice<span className="text-[#7b876c] text-xl font-sans">✳</span>
            </a>
            <span className="text-[#d2d8cb]">/</span>
            <span className="text-sm font-medium tracking-wide truncate">
              虚拟宠物孪生 · 撸宠室
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {activeProfile && (
              <button
                type="button"
                onClick={() => {
                  petSound.stopPurr();
                  setActiveProfile(null);
                  setActiveTwin(null);
                }}
                className="px-3.5 py-1.5 text-xs rounded-md border border-[#dfe5d8] text-[#55644a] hover:bg-[#f2f5ec] transition"
              >
                + 上传新宠物
              </button>
            )}
            <button
              type="button"
              onClick={toggleMute}
              aria-pressed={muted}
              className="px-3 py-1.5 text-xs rounded-md border border-[#dfe5d8] text-[#55644a] hover:bg-[#f2f5ec] transition"
            >
              {muted ? '🔇 音效关' : '🔊 音效开'}
            </button>
            <a
              href="/choice/index.html"
              className="px-3.5 py-1.5 text-xs rounded-md bg-[#27332e] text-white hover:bg-[#384741] transition"
            >
              返回商店 ↗
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-5 md:px-10 py-8 md:py-10">
        {/* Generation Loading Overlay */}
        {generating && (
          <section className="max-w-xl mx-auto my-12 bg-white border border-[#e5e9e0] rounded-2xl p-10 text-center shadow-sm">
            <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-[#f2f6eb] border border-[#dce4d1] flex items-center justify-center text-3xl animate-bounce">
              🐾
            </div>
            <p className="text-[11px] tracking-[0.2em] text-[#7b876c] uppercase mb-2">
              BUILDING VIRTUAL PET TWIN
            </p>
            <h2 className="text-2xl font-medium mb-3">正在唤醒你的虚拟宠物孪生</h2>
            <p className="text-sm text-[#6b7665] mb-6">{BUILD_STEPS[buildStep]}</p>
            <div className="w-full h-2 bg-[#edf0e8] rounded-full overflow-hidden mb-5">
              <div
                className="h-full bg-[#66735b] transition-all duration-300"
                style={{ width: `${(buildStep + 1) * 33}%` }}
              />
            </div>
            <div className="flex justify-center gap-4 text-[11px] text-[#8d9685]">
              {['轮廓提取', '2.5D 柔体网格', '触控区校准'].map((label, idx) => (
                <span key={label} className={idx <= buildStep ? 'text-[#27332e] font-medium' : ''}>
                  {idx <= buildStep ? '✓ ' : '○ '}
                  {label}
                </span>
              ))}
            </div>
          </section>
        )}

        {/* VIEW 1: Upload & Create Virtual Pet Twin */}
        {!generating && (!activeProfile || !activeTwin) && (
          <div className="space-y-10">
            <div className="max-w-2xl">
              <p className="text-[11px] tracking-[0.22em] text-[#727d6a] uppercase flex items-center gap-2 mb-3">
                <span className="w-1.5 h-1.5 rounded-full bg-[#738166]" />
                PAWTIQUE · INTERACTIVE PET TWIN
              </p>
              <h1 className="text-3xl md:text-5xl font-medium tracking-tight leading-tight mb-3">
                上传一张照片，
                <br />
                生成可以<span className="font-doodle text-4xl md:text-6xl text-[#6c7b5d] ml-2">虚拟撸撸</span>的宠物孪生
              </h1>
              <p className="text-sm md:text-base text-[#7b8476] leading-relaxed">
                智能识别毛孩轮廓与五官清晰区，自动包裹 36 层实时 GLSL 立体体积毛发与自然毛流。手指滑过时毛发真实分缕、凹陷并缓慢回弹，搭配柔光月夜与呼吸呼噜声。
              </p>
            </div>

            <div className="grid lg:grid-cols-[1.25fr_0.95fr] gap-8 items-start">
              {/* Left: Photo dropzone */}
              <div className="bg-white border border-[#e5e9e0] rounded-2xl p-6 md:p-8 shadow-sm">
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    const file = e.dataTransfer.files[0];
                    if (file) void handleFilePicked(file);
                  }}
                  className={`relative rounded-xl border-2 border-dashed p-8 md:p-10 text-center transition cursor-pointer ${
                    isDraggingFile
                      ? 'border-[#66735b] bg-[#f3f6ee]'
                      : 'border-[#d6ddd0] bg-[#fafbf8] hover:border-[#8c9b7e]'
                  }`}
                >
                  {draftPhoto ? (
                    <div className="space-y-4">
                      <div className="relative w-56 h-56 mx-auto rounded-2xl overflow-hidden bg-white border border-[#e6eae1] shadow-sm">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={draftPhoto}
                          alt="已选择的宠物照片"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <p className="text-xs text-[#6e7966]">点击或拖拽新的图片即可更换</p>
                    </div>
                  ) : (
                    <div className="py-6">
                      <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[#edf2e6] flex items-center justify-center text-3xl">
                        📸
                      </div>
                      <h2 className="text-lg font-medium mb-1.5">点击上传或拖入宠物照片</h2>
                      <p className="text-xs text-[#86907e] leading-relaxed max-w-sm mx-auto">
                        支持 JPG / PNG / WebP，也支持直接 <kbd className="px-1.5 py-0.5 bg-white border border-[#dce2d5] rounded text-[11px]">Ctrl/⌘+V</kbd> 粘贴图片。
                        <br />
                        建议正面、光线自然、主体清晰的照片，撸起来最立体。
                      </p>
                    </div>
                  )}

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleFilePicked(f);
                    }}
                  />
                </div>

                {/* Quick sample pets */}
                <div className="mt-6 pt-6 border-t border-[#edf0e8]">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-medium text-[#5c6854]">
                      手边没照片？先选一只示例毛孩试试撸宠手感
                    </span>
                    <span className="font-doodle text-lg text-[#8c9a7d]">try a twin</span>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    {SAMPLE_PETS.map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => handleSampleClick(sample)}
                        className="group text-left rounded-xl border border-[#e6eae1] bg-[#fafbf8] hover:border-[#889979] hover:bg-white p-2.5 transition"
                      >
                        <div className="aspect-square rounded-lg overflow-hidden bg-[#f2f3ee] mb-2">
                          {sampleThumbs[sample.id] && (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={sampleThumbs[sample.id]}
                              alt={sample.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                          )}
                        </div>
                        <div className="text-xs font-medium text-[#27332e]">{sample.name}</div>
                        <div className="text-[11px] text-[#8a9482] truncate">{sample.tagline}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Right: Twin settings & CTA */}
              <div className="bg-white border border-[#e5e9e0] rounded-2xl p-6 md:p-8 shadow-sm space-y-6">
                <div>
                  <p className="text-[11px] tracking-[0.18em] text-[#7c8870] uppercase mb-1">
                    TWIN PROFILE
                  </p>
                  <h2 className="text-xl font-medium">设定它的孪生档案</h2>
                </div>

                <div>
                  <label className="block text-xs text-[#64705b] mb-2" htmlFor="petNameInput">
                    宠物昵称
                  </label>
                  <input
                    id="petNameInput"
                    type="text"
                    maxLength={16}
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="例如：麻薯、橘宝、豆包…"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-[#dce2d6] bg-[#fcfdf9] text-sm focus:outline-none focus:border-[#66735b]"
                  />
                </div>

                <div>
                  <span className="block text-xs text-[#64705b] mb-2">物种与互动音效</span>
                  <div className="grid grid-cols-3 gap-2">
                    {SPECIES_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setDraftSpecies(opt.id)}
                        className={`p-3 rounded-xl border text-left transition ${
                          draftSpecies === opt.id
                            ? 'border-[#5e714f] bg-[#f1f5ea] text-[#27332e]'
                            : 'border-[#e5e9e0] bg-white text-[#697461] hover:bg-[#fafbf8]'
                        }`}
                      >
                        <div className="text-base mb-0.5">{opt.treatIcon}</div>
                        <div className="text-xs font-medium">{opt.label}</div>
                        <div className="text-[10px] text-[#8b9484]">{opt.soundHint}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="block text-xs text-[#64705b] mb-2">抠图方式（生成后仍可随时切换）</span>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'smart', label: '智能抠图', desc: '自动去纯色背景' },
                        { id: 'soft-circle', label: '柔和圆框', desc: '适合复杂户外照' },
                        { id: 'original', label: '保留原图', desc: '圆角立体卡片' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setDraftCutout(m.id)}
                        className={`p-2.5 rounded-xl border text-left transition ${
                          draftCutout === m.id
                            ? 'border-[#5e714f] bg-[#f1f5ea] text-[#27332e]'
                            : 'border-[#e5e9e0] bg-white text-[#697461] hover:bg-[#fafbf8]'
                        }`}
                      >
                        <div className="text-xs font-medium">{m.label}</div>
                        <div className="text-[10px] text-[#8b9484] mt-0.5">{m.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {error && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                    {error}
                  </p>
                )}

                <button
                  type="button"
                  disabled={!draftPhoto}
                  onClick={() => {
                    if (!draftPhoto) return;
                    void generateTwinFromSource({
                      sourceDataUrl: draftPhoto,
                      name: draftName,
                      species: draftSpecies,
                      cutoutMode: draftCutout,
                    });
                  }}
                  className="w-full py-3.5 px-5 rounded-lg bg-[#27332e] text-white text-sm font-medium flex items-center justify-between hover:bg-[#384841] disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <span>生成可撸虚拟宠物孪生</span>
                  <span>↗</span>
                </button>

                <ul className="text-[11px] text-[#838d7c] space-y-1.5 pt-2 border-t border-[#eef1ea]">
                  <li>• 照片仅在本地浏览器处理（如配置去背服务则仅做抠图），不会外泄</li>
                  <li>• 支持 2.5D 柔体按压回弹、分区域撸宠反应、喂零食与保存纪念卡</li>
                </ul>
              </div>
            </div>

            {/* Saved Twins Gallery */}
            {savedTwins.length > 0 && (
              <section className="pt-4">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-medium">
                    我保存的宠物孪生 <span className="font-doodle text-xl text-[#8b987d] ml-2">saved twins</span>
                  </h2>
                  <span className="text-xs text-[#8d9686]">点击继续撸宠</span>
                </div>
                <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-4">
                  {savedTwins.map((item) => {
                    const itemBond = getBondLevel(item.affection);
                    return (
                      <div
                        key={item.id}
                        className="bg-white border border-[#e5e9e0] rounded-xl p-4 flex items-center gap-3.5 hover:border-[#94a485] transition"
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenSavedTwin(item)}
                          className="flex items-center gap-3.5 flex-1 min-w-0 text-left"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.thumbnailDataUrl}
                            alt={item.name}
                            className="w-14 h-14 rounded-xl object-contain bg-[#f4f6f0] border border-[#e8ece2] shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-medium truncate">{item.name}</div>
                            <div className="text-[11px] text-[#7a8670]">
                              Lv.{itemBond.level} {itemBond.title}
                            </div>
                            <div className="text-[10px] text-[#9aa392]">已撸 {item.petCount} 次</div>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSavedTwin(item.id)}
                          aria-label={`删除 ${item.name}`}
                          className="text-xs text-[#a1aa99] hover:text-red-600 px-1.5 py-1"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* VIEW 2: Live Interactive Petting Studio */}
        {!generating && activeProfile && activeTwin && (
          <div className="grid lg:grid-cols-[1.45fr_0.9fr] gap-7 items-start">
            {/* Left: Living Twin Stage */}
            <div className="space-y-4">
              {/* Top HUD Strip */}
              <div className="bg-white border border-[#e5e9e0] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <span
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium text-white"
                    style={{ backgroundColor: moodInfo.badgeColor }}
                  >
                    <span>●</span>
                    {moodInfo.label}
                  </span>
                  <div className="text-xs">
                    <span className="font-medium text-[#27332e]">
                      Lv.{bond.level} {bond.title}
                    </span>
                    <span className="text-[#8e9887] ml-2">已撸 {activeProfile.petCount} 次</span>
                  </div>
                  <div className="w-24 h-1.5 bg-[#edf0e8] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#66735b] transition-all duration-300"
                      style={{ width: `${Math.round(bond.progress * 100)}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('pet')}
                    className={`px-3 py-1 text-xs rounded-md transition ${
                      viewMode === 'pet'
                        ? 'bg-[#27332e] text-white'
                        : 'text-[#6c7863] hover:bg-[#f2f5ec]'
                    }`}
                  >
                    🤚 撸撸互动
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('orbit')}
                    className={`px-3 py-1 text-xs rounded-md transition ${
                      viewMode === 'orbit'
                        ? 'bg-[#27332e] text-white'
                        : 'text-[#6c7863] hover:bg-[#f2f5ec]'
                    }`}
                  >
                    ⬡ 3D 环视
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      persistProfileUpdate({
                        ...activeProfile,
                        backdrop: activeProfile.backdrop === 'moonlight' ? 'sunroom' : 'moonlight',
                      })
                    }
                    className={`px-2.5 py-1 text-xs rounded-md border transition ${
                      activeProfile.backdrop === 'moonlight'
                        ? 'border-[#3e4c68] bg-[#1e2638] text-[#dbe8ff]'
                        : 'border-[#e4e8df] text-[#6d7866] hover:bg-[#f6f8f2]'
                    }`}
                  >
                    {activeProfile.backdrop === 'moonlight' ? '☀️ 暖阳' : '🌙 月光夜'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowZones((z) => !z)}
                    aria-pressed={showZones}
                    className={`px-2.5 py-1 text-xs rounded-md border transition ${
                      showZones
                        ? 'border-[#66735b] bg-[#eef3e7] text-[#27332e]'
                        : 'border-[#e4e8df] text-[#7a8572] hover:bg-[#f6f8f2]'
                    }`}
                  >
                    分区提示
                  </button>
                </div>
              </div>

              {/* Pet Speech Bubble */}
              <div className="bg-white border border-[#e5e9e0] rounded-2xl px-5 py-3 flex items-center gap-3 shadow-sm">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: activeProfile.palette.primary }}
                />
                <p className="text-sm text-[#39453e] flex-1">
                  <strong className="font-medium text-[#27332e] mr-1.5">
                    {activeProfile.name}：
                  </strong>
                  「{speech}」
                </p>
                {reprocessing && (
                  <span className="text-[11px] text-[#88947d]">更新抠图中…</span>
                )}
              </div>

              {/* Interactive 28-Layer Volumetric Fur Soft-Body Pet Canvas */}
              <PetTwinCanvas
                ref={stageRef}
                twin={activeTwin}
                species={activeProfile.species}
                tool={tool}
                viewMode={viewMode}
                plushDepth={activeProfile.plushDepth}
                coatLength={activeProfile.coatLength}
                bodyPlump={activeProfile.bodyPlump}
                backdrop={activeProfile.backdrop}
                showZones={showZones}
                breathSpeed={moodInfo.breathSpeed}
                onStrokeStart={handleStrokeStart}
                onStrokeTick={handleStrokeTick}
                onStrokeEnd={handleStrokeEnd}
              />

              {/* Bottom Interaction Dock */}
              <div className="bg-white border border-[#e5e9e0] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('pet');
                      setTool('pet');
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-medium transition ${
                      tool === 'pet' && viewMode === 'pet'
                        ? 'bg-[#27332e] text-white'
                        : 'bg-[#f4f6f0] text-[#495742] hover:bg-[#e9eee2]'
                    }`}
                  >
                    🤚 抚摸撸撸
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setViewMode('pet');
                      setTool('brush');
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-medium transition ${
                      tool === 'brush' && viewMode === 'pet'
                        ? 'bg-[#27332e] text-white'
                        : 'bg-[#f4f6f0] text-[#495742] hover:bg-[#e9eee2]'
                    }`}
                  >
                    🪮 温柔梳毛
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerQuickAction('treat')}
                    className="px-4 py-2 rounded-xl text-xs font-medium bg-[#f7f2e4] text-[#6d5227] hover:bg-[#efe6ce] transition"
                  >
                    {activeSpec.treatIcon} 喂{activeSpec.treatName}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerQuickAction('play')}
                    className="px-4 py-2 rounded-xl text-xs font-medium bg-[#eef4e7] text-[#445c36] hover:bg-[#e1ebd6] transition"
                  >
                    🎾 逗逗玩耍
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadCard}
                  className="px-4 py-2 rounded-xl text-xs font-medium border border-[#d9e0d1] text-[#3a4835] hover:bg-[#f4f7ef] transition"
                >
                  📸 保存纪念卡
                </button>
              </div>
            </div>

            {/* Right: Twin Identity & Fine-Tuning Panel */}
            <aside className="space-y-5">
              {/* Twin Identity Card */}
              <section className="bg-white border border-[#e5e9e0] rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] tracking-[0.2em] text-[#838e79] uppercase">
                      TWIN DOSSIER
                    </p>
                    <h2 className="text-base font-medium mt-0.5">毛孩孪生档案</h2>
                  </div>
                  <div className="flex items-center gap-1.5" title="自动提取的毛色色板">
                    {[
                      activeProfile.palette.primary,
                      activeProfile.palette.secondary,
                      activeProfile.palette.glow,
                    ].map((hex, i) => (
                      <span
                        key={i}
                        className="w-4 h-4 rounded-full border border-black/10"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-[1fr_auto] gap-2.5 items-end">
                  <div>
                    <label className="block text-[11px] text-[#7a8572] mb-1" htmlFor="editName">
                      昵称
                    </label>
                    <input
                      id="editName"
                      type="text"
                      maxLength={16}
                      value={activeProfile.name}
                      onChange={(e) =>
                        persistProfileUpdate({ ...activeProfile, name: e.target.value })
                      }
                      className="w-full px-3 py-1.5 text-sm rounded-lg border border-[#e0e5da] bg-[#fcfdf9] focus:outline-none focus:border-[#66735b]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#7a8572] mb-1" htmlFor="editSpecies">
                      物种
                    </label>
                    <select
                      id="editSpecies"
                      value={activeProfile.species}
                      onChange={(e) =>
                        persistProfileUpdate({
                          ...activeProfile,
                          species: e.target.value as PetSpecies,
                        })
                      }
                      className="px-2.5 py-1.5 text-sm rounded-lg border border-[#e0e5da] bg-white focus:outline-none"
                    >
                      {SPECIES_OPTIONS.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[#eef1ea] text-center">
                  <div className="bg-[#fafbf8] rounded-xl py-2.5">
                    <div className="text-base font-medium">{activeProfile.petCount}</div>
                    <div className="text-[10px] text-[#87917f]">累计撸宠</div>
                  </div>
                  <div className="bg-[#fafbf8] rounded-xl py-2.5">
                    <div className="text-base font-medium">{happiness}%</div>
                    <div className="text-[10px] text-[#87917f]">当前开心值</div>
                  </div>
                  <div className="bg-[#fafbf8] rounded-xl py-2.5">
                    <div className="text-base font-medium">Lv.{bond.level}</div>
                    <div className="text-[10px] text-[#87917f]">{bond.title}</div>
                  </div>
                </div>
              </section>

              {/* Cutout & Real Fur Feel Controls */}
              <section className="bg-white border border-[#e5e9e0] rounded-2xl p-5 space-y-4">
                <h3 className="text-sm font-medium">真实毛发与体型手感</h3>

                <label className="block text-[11px] text-[#7a8572]">
                  <div className="flex justify-between mb-1">
                    <span>毛发长度（短毛 ↔ 长毛蓬松）</span>
                    <span className="text-[#27332e] font-medium">
                      {activeProfile.coatLength < 0.35
                        ? '短毛绒感'
                        : activeProfile.coatLength < 0.72
                          ? '中长柔毛'
                          : '长毛蓬松'}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={activeProfile.coatLength}
                    onChange={(e) =>
                      persistProfileUpdate({
                        ...activeProfile,
                        coatLength: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#66735b]"
                  />
                </label>

                <label className="block text-[11px] text-[#7a8572]">
                  <div className="flex justify-between mb-1">
                    <span>体型胖瘦（苗条 ↔ 圆润软绵）</span>
                    <span className="text-[#27332e] font-medium">
                      {Math.round(activeProfile.bodyPlump * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.85}
                    max={1.25}
                    step={0.02}
                    value={activeProfile.bodyPlump}
                    onChange={(e) =>
                      persistProfileUpdate({
                        ...activeProfile,
                        bodyPlump: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#66735b]"
                  />
                </label>

                <label className="block text-[11px] text-[#7a8572]">
                  <div className="flex justify-between mb-1">
                    <span>立体饱满度</span>
                    <span className="text-[#27332e] font-medium">
                      {Math.round(activeProfile.plushDepth * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={activeProfile.plushDepth}
                    onChange={(e) =>
                      persistProfileUpdate({
                        ...activeProfile,
                        plushDepth: Number(e.target.value),
                      })
                    }
                    className="w-full accent-[#66735b]"
                  />
                </label>

                <div className="pt-2 border-t border-[#eef1ea]">
                  <span className="block text-[11px] text-[#7a8572] mb-1.5">背景抠图方式</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'smart', label: '智能抠图' },
                        { id: 'soft-circle', label: '柔和圆框' },
                        { id: 'original', label: '保留原图' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => reprocessActiveTwin(m.id, activeProfile.tolerance)}
                        className={`py-1.5 text-xs rounded-lg border transition ${
                          activeProfile.cutoutMode === m.id
                            ? 'border-[#5e714f] bg-[#f1f5ea] text-[#27332e] font-medium'
                            : 'border-[#e5e9e0] text-[#6d7866] hover:bg-[#fafbf8]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                {activeProfile.cutoutMode === 'smart' && !activeTwin.usedServerCutout && (
                  <label className="block text-[11px] text-[#7a8572]">
                    <div className="flex justify-between mb-1">
                      <span>智能抠图容差（边缘有白边时调大）</span>
                      <span className="text-[#27332e] font-medium">{activeProfile.tolerance}</span>
                    </div>
                    <input
                      type="range"
                      min={8}
                      max={64}
                      step={2}
                      value={activeProfile.tolerance}
                      onChange={(e) =>
                        reprocessActiveTwin('smart', Number(e.target.value))
                      }
                      className="w-full accent-[#66735b]"
                    />
                  </label>
                )}

                <div>
                  <span className="block text-[11px] text-[#7a8572] mb-1.5">互动场景</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {BACKDROP_OPTIONS.map((bg) => (
                      <button
                        key={bg.id}
                        type="button"
                        onClick={() =>
                          persistProfileUpdate({
                            ...activeProfile,
                            backdrop: bg.id as StageBackdrop,
                          })
                        }
                        className={`px-2.5 py-2 rounded-lg border text-xs flex items-center gap-2 transition ${
                          activeProfile.backdrop === bg.id
                            ? 'border-[#5e714f] bg-[#f1f5ea] text-[#27332e] font-medium'
                            : 'border-[#e5e9e0] text-[#6d7866] hover:bg-[#fafbf8]'
                        }`}
                      >
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                          style={{ background: bg.canvasBg }}
                        />
                        {bg.label}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* Saved twins quick switch */}
              {savedTwins.length > 1 && (
                <section className="bg-white border border-[#e5e9e0] rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-medium">切换宠物孪生</h3>
                    <span className="text-[11px] text-[#8d9685]">{savedTwins.length} 只</span>
                  </div>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {savedTwins.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleOpenSavedTwin(item)}
                        className={`shrink-0 flex items-center gap-2 px-2.5 py-1.5 rounded-xl border text-xs transition ${
                          item.id === activeProfile.id
                            ? 'border-[#5e714f] bg-[#f1f5ea] font-medium'
                            : 'border-[#e5e9e0] hover:bg-[#fafbf8]'
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.thumbnailDataUrl}
                          alt={item.name}
                          className="w-7 h-7 rounded-lg object-contain bg-white"
                        />
                        <span>{item.name}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {/* Storefront bridge */}
              <section className="bg-[#f3f5ee] border border-[#e2e8d9] rounded-2xl p-5">
                <p className="text-[10px] tracking-[0.2em] text-[#6f7e60] uppercase mb-1">
                  MAKE IT TANGIBLE
                </p>
                <h3 className="text-sm font-medium mb-1.5">
                  想把「{activeProfile.name}」做成实体纪念品？
                </h3>
                <p className="text-xs text-[#75816b] leading-relaxed mb-3.5">
                  把这份专属毛色与轮廓带进商店，定制项链、羊毛毡摆件或手工肖像好物。
                </p>
                <Link
                  href="/choice/index.html"
                  className="inline-flex items-center gap-2 text-xs font-medium text-[#27332e] border-b border-[#869477] pb-0.5 hover:opacity-75"
                >
                  去商店挑一件定制好物 ↗
                </Link>
              </section>
            </aside>
          </div>
        )}
      </main>

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-lg bg-[#27332e] text-white text-xs shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
