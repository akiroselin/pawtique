'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Box,
  Camera,
  Cat,
  Check,
  Cookie,
  Crosshair,
  Dog,
  Film,
  Gamepad2,
  Hand,
  Heart,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Loader2,
  Moon,
  Orbit,
  PawPrint,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import PetTwinCanvas, { type PetTwinCanvasHandle } from './PetTwinCanvas';
import KlingLiveStage, { type KlingLiveStageHandle } from './KlingLiveStage';
import TripoSplatStage, { type TripoSplatStageHandle } from './TripoSplatStage';
import {
  parseGaussianFile,
  type ParsedGaussianSplat,
} from '@/lib/virtual-pet/splatParser';
import { KLING_LIVE_STATE_PRESETS, type KlingLiveStateKey } from '@/lib/kling/types';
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
  '正在生成 36 层 GLSL 立体体积毛发与自然毛流…',
  '正在校准手指拨毛分缕、柔体凹陷与呼吸呼噜声…',
];

const CUTOUT_OPTIONS: Array<{ id: CutoutMode; label: string; desc: string }> = [
  { id: 'smart', label: '智能去背', desc: '自动分离纯色背景，边缘更自然' },
  { id: 'soft-circle', label: '柔边画框', desc: '复杂背景时保留温暖圆润轮廓' },
  { id: 'original', label: '保留原图', desc: '完整保留照片环境与构图' },
];

function SpeciesIcon({ species, className = 'w-4 h-4' }: { species: PetSpecies; className?: string }) {
  switch (species) {
    case 'cat':
      return <Cat className={className} strokeWidth={1.75} aria-hidden="true" />;
    case 'dog':
      return <Dog className={className} strokeWidth={1.75} aria-hidden="true" />;
    default:
      return <Sparkles className={className} strokeWidth={1.75} aria-hidden="true" />;
  }
}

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
  const [happiness, setHappiness] = useState(46);
  const [isPlayingBurst, setIsPlayingBurst] = useState(false);
  const [speech, setSpeech] = useState('轻轻摸摸我的头顶或下巴试试看~');
  const [toast, setToast] = useState<string | null>(null);
  const [reprocessing, setReprocessing] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'coat' | 'splat' | 'cutout'>('coat');
  const [stageEngine, setStageEngine] = useState<'fur' | 'splat' | 'kling'>('fur');
  const [klingConfigured, setKlingConfigured] = useState<boolean | null>(null);
  const [klingJobs, setKlingJobs] = useState<
    Partial<Record<KlingLiveStateKey, { status: 'submitting' | 'pending' | 'processing' | 'failed'; error?: string }>>
  >({});

  // Local ComfyUI / TripoSplat 3D Gaussian state
  const [tripoEndpoint, setTripoEndpoint] = useState('http://127.0.0.1:8188');
  const [tripoStatus, setTripoStatus] = useState<'idle' | 'checking' | 'online' | 'offline'>('idle');
  const [tripoStatusMsg, setTripoStatusMsg] = useState<string | null>(null);
  const [tripoNumGaussians, setTripoNumGaussians] = useState<65536 | 131072 | 262144>(65536);
  const [tripoGenerating, setTripoGenerating] = useState(false);
  const [comfyWorkflow, setComfyWorkflow] = useState<Record<string, unknown> | null>(null);
  const [comfyWorkflowName, setComfyWorkflowName] = useState<string | null>(null);
  const [splatFlipY, setSplatFlipY] = useState(true);
  const [rawSplatAsset, setRawSplatAsset] = useState<{ buffer: ArrayBuffer; name: string } | null>(null);
  const [activeSplat, setActiveSplat] = useState<ParsedGaussianSplat | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<PetTwinCanvasHandle>(null);
  const klingStageRef = useRef<KlingLiveStageHandle>(null);
  const splatStageRef = useRef<TripoSplatStageHandle>(null);
  const pollTimersRef = useRef<Partial<Record<KlingLiveStateKey, ReturnType<typeof setTimeout>>>>({});
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reprocessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    setSavedTwins(loadSavedTwins());
    const thumbs: Record<string, string> = {};
    for (const s of SAMPLE_PETS) {
      thumbs[s.id] = s.renderDataUrl();
    }
    setSampleThumbs(thumbs);

    // Check whether Kling AI credentials are configured on the server
    fetch('/api/kling/status?checkConfig=1')
      .then((r) => r.json())
      .then((data) => setKlingConfigured(Boolean(data?.configured)))
      .catch(() => setKlingConfigured(false));

    try {
      const savedEndpoint = localStorage.getItem('pawtique-triposplat-endpoint');
      if (savedEndpoint) setTripoEndpoint(savedEndpoint);
      const savedWf = localStorage.getItem('pawtique-comfy-triposplat-workflow');
      const savedWfName = localStorage.getItem('pawtique-comfy-triposplat-workflow-name');
      if (savedWf) {
        setComfyWorkflow(JSON.parse(savedWf));
        setComfyWorkflowName(savedWfName || 'workflow_api.json');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!activeProfile) return;
    const id = setInterval(() => {
      setHappiness((h) => Math.max(24, h - 1));
    }, 3500);
    return () => clearInterval(id);
  }, [activeProfile]);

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
    const timers = pollTimersRef.current;
    return () => {
      petSound.stopPurr();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (playTimerRef.current) clearTimeout(playTimerRef.current);
      if (reprocessTimerRef.current) clearTimeout(reprocessTimerRef.current);
      for (const k of Object.keys(timers) as KlingLiveStateKey[]) {
        const t = timers[k];
        if (t) clearTimeout(t);
      }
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
      // If user uploads directly from active studio, immediately generate the new twin
      if (activeProfile) {
        void generateTwinFromSource({
          sourceDataUrl: dataUrl,
          name: draftName.trim() || '新毛孩',
          species: draftSpecies,
          cutoutMode: 'smart',
        });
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

    const step1 = setTimeout(() => setBuildStep(1), 240);
    const step2 = setTimeout(() => setBuildStep(2), 520);

    try {
      const tolerance = params.tolerance ?? 22;
      const [processed] = await Promise.all([
        processPetPhoto(params.sourceDataUrl, {
          mode: params.cutoutMode,
          tolerance,
          tryServerCutout: !params.existingProfile,
        }),
        new Promise((r) => setTimeout(r, 760)),
      ]);

      const profile: PetTwinProfile = params.existingProfile
        ? {
            ...params.existingProfile,
            thumbnailDataUrl: processed.thumbnailDataUrl,
            palette: processed.palette,
          }
        : {
            id: `twin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name:
              params.name.trim() ||
              (params.species === 'cat' ? '小橘' : params.species === 'dog' ? '毛球' : '小宝'),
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
    if (stageEngine === 'kling') {
      klingStageRef.current?.triggerAction(kind);
    } else if (stageEngine === 'splat') {
      splatStageRef.current?.triggerAction(kind);
    } else {
      stageRef.current?.triggerAction(kind);
    }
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
    if (!activeProfile) return;
    const activeHandle =
      stageEngine === 'kling'
        ? klingStageRef.current
        : stageEngine === 'splat'
          ? splatStageRef.current
          : stageRef.current;
    if (!activeHandle) return;
    const bond = getBondLevel(activeProfile.affection);
    const mood = getMoodInfo(happiness, isPlayingBurst);
    const dataUrl = activeHandle.exportCard({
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

  const saveKlingVideoForState = useCallback(
    (stateKey: KlingLiveStateKey, videoUrl: string) => {
      setActiveProfile((prev) => {
        if (!prev) return prev;
        const next: PetTwinProfile = {
          ...prev,
          klingVideos: {
            ...(prev.klingVideos ?? {}),
            [stateKey]: videoUrl,
          },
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

  const generateKlingState = useCallback(
    async (stateKey: KlingLiveStateKey) => {
      if (!activeProfile) return;
      const preset = KLING_LIVE_STATE_PRESETS.find((p) => p.key === stateKey);
      if (!preset) return;

      if (pollTimersRef.current[stateKey]) {
        clearTimeout(pollTimersRef.current[stateKey]);
      }

      setKlingJobs((prev) => ({ ...prev, [stateKey]: { status: 'submitting' } }));

      try {
        const res = await fetch('/api/kling/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageUrl: activeProfile.sourceDataUrl,
            prompt: preset.prompt,
            motionMode: 'expressive',
            duration: 5,
            aspectRatio: '1:1',
          }),
        });
        const data = await res.json();
        if (!res.ok || !data?.success || !data?.task?.taskId) {
          if (data?.code === 'KLING_NOT_CONFIGURED') {
            setKlingConfigured(false);
          }
          throw new Error(data?.error || '提交 Kling 任务失败');
        }

        const taskId: string = data.task.taskId;
        setKlingJobs((prev) => ({ ...prev, [stateKey]: { status: 'pending' } }));
        showToast(`已提交「${preset.label}」动态生成任务`);

        let attempts = 0;
        const poll = async () => {
          attempts += 1;
          try {
            const sr = await fetch(`/api/kling/status?taskId=${encodeURIComponent(taskId)}`);
            const sd = await sr.json();
            const task = sd?.task;
            if (!sr.ok || !task) {
              throw new Error(sd?.error || '查询任务状态失败');
            }
            if (task.status === 'succeed' && task.videoUrl) {
              saveKlingVideoForState(stateKey, task.videoUrl);
              setKlingJobs((prev) => {
                const copy = { ...prev };
                delete copy[stateKey];
                return copy;
              });
              setStageEngine('kling');
              showToast(`「${preset.label}」动态已生成，已自动切换至写实动态舞台`);
              return;
            }
            if (task.status === 'failed') {
              throw new Error(task.errorMessage || 'Kling 视频生成失败');
            }
            setKlingJobs((prev) => ({
              ...prev,
              [stateKey]: { status: task.status === 'processing' ? 'processing' : 'pending' },
            }));
            if (attempts < 48) {
              pollTimersRef.current[stateKey] = setTimeout(() => void poll(), 3500);
            } else {
              throw new Error('生成超时，请稍后重试');
            }
          } catch (err) {
            setKlingJobs((prev) => ({
              ...prev,
              [stateKey]: {
                status: 'failed',
                error: err instanceof Error ? err.message : '轮询失败',
              },
            }));
          }
        };

        pollTimersRef.current[stateKey] = setTimeout(() => void poll(), 3000);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '提交失败';
        setKlingJobs((prev) => ({ ...prev, [stateKey]: { status: 'failed', error: msg } }));
        showToast(msg);
      }
    },
    [activeProfile, saveKlingVideoForState, showToast],
  );

  const handleGenerateAllKlingStates = () => {
    void generateKlingState('idle');
    setTimeout(() => void generateKlingState('petted'), 400);
    setTimeout(() => void generateKlingState('treat'), 800);
  };

  const handleAttachLocalVideo = (stateKey: KlingLiveStateKey, file: File) => {
    if (!file.type.startsWith('video/')) {
      showToast('请选择 MP4 / WebM 视频文件');
      return;
    }
    const url = URL.createObjectURL(file);
    saveKlingVideoForState(stateKey, url);
    setStageEngine('kling');
    const label = KLING_LIVE_STATE_PRESETS.find((p) => p.key === stateKey)?.label ?? stateKey;
    showToast(`已载入「${label}」动态视频并切换至写实动态舞台`);
  };

  const handleLoadSplatBuffer = useCallback(
    (buffer: ArrayBuffer, fileName: string, flipY: boolean) => {
      try {
        const parsed = parseGaussianFile(buffer, fileName, flipY);
        setRawSplatAsset({ buffer, name: fileName });
        setActiveSplat(parsed);
        setStageEngine('splat');
        showToast(`已载入 3D 高斯模型（${(parsed.count / 1000).toFixed(1)}K 个毛发高斯点）`);
      } catch (err) {
        showToast(err instanceof Error ? err.message : '解析 .ply / .splat 文件失败');
      }
    },
    [showToast],
  );

  const handleSplatFilePicked = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      handleLoadSplatBuffer(buf, file.name, splatFlipY);
    } catch {
      showToast('读取 .ply / .splat 文件失败');
    }
  };

  const handleToggleSplatFlipY = () => {
    const nextFlip = !splatFlipY;
    setSplatFlipY(nextFlip);
    if (rawSplatAsset) {
      handleLoadSplatBuffer(rawSplatAsset.buffer, rawSplatAsset.name, nextFlip);
    }
  };

  const handleImportComfyWorkflow = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('JSON 格式无效');
      }
      // Detect UI-format workflow (has top-level `nodes` array) vs API-format workflow
      if (Array.isArray((parsed as { nodes?: unknown }).nodes)) {
        showToast('这是 ComfyUI 普通画布格式，请点「工作流 → 导出 (API)」重新导出 JSON');
        return;
      }
      setComfyWorkflow(parsed as Record<string, unknown>);
      setComfyWorkflowName(file.name);
      try {
        localStorage.setItem('pawtique-comfy-triposplat-workflow', text);
        localStorage.setItem('pawtique-comfy-triposplat-workflow-name', file.name);
      } catch {
        // ignore quota errors
      }
      showToast(`已导入 ComfyUI 工作流：${file.name}`);
    } catch {
      showToast('无法解析工作流 JSON，请确认导出了正确的 ComfyUI API JSON');
    }
  };

  const handleCheckTripoSplat = async () => {
    const clean = tripoEndpoint.trim().replace(/\/+$/, '');
    try {
      localStorage.setItem('pawtique-triposplat-endpoint', clean);
    } catch {
      // ignore
    }
    setTripoStatus('checking');
    setTripoStatusMsg(null);
    try {
      const res = await fetch(`/api/triposplat/status?endpoint=${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (data?.reachable) {
        setTripoStatus('online');
        const label = data.backend === 'comfyui' ? 'ComfyUI' : 'TripoSplat';
        setTripoStatusMsg(`已连接本地 ${label}（${data.device || 'GPU'}）`);
        showToast(`本地 ${label} 连接成功`);
      } else {
        setTripoStatus('offline');
        setTripoStatusMsg(data?.message || '无法连接 ComfyUI / TripoSplat 服务');
      }
    } catch {
      setTripoStatus('offline');
      setTripoStatusMsg('网络错误：请确认 ComfyUI 已启动，或线上访问时已填入隧道地址');
    }
  };

  const handleGenerateTripoSplat = async () => {
    if (!activeProfile) return;
    const clean = tripoEndpoint.trim().replace(/\/+$/, '');
    try {
      localStorage.setItem('pawtique-triposplat-endpoint', clean);
    } catch {
      // ignore
    }
    setTripoGenerating(true);
    setTripoStatusMsg('正在上传宠物照片到 ComfyUI 并运行 TripoSplat 工作流（约 20–40 秒）…');
    try {
      const res = await fetch('/api/triposplat/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageDataUrl: activeProfile.sourceDataUrl,
          numGaussians: tripoNumGaussians,
          format: 'splat',
          endpointUrl: clean,
          comfyWorkflow,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || `生成失败 (HTTP ${res.status})`);
      }
      const fmt = res.headers.get('x-splat-format') === 'ply' ? 'ply' : 'splat';
      const buffer = await res.arrayBuffer();
      setTripoStatus('online');
      setTripoStatusMsg('ComfyUI 3D 高斯生成完成，已载入舞台！');
      handleLoadSplatBuffer(buffer, `triposplat-${activeProfile.name}.${fmt}`, splatFlipY);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '生成失败';
      setTripoStatus('offline');
      setTripoStatusMsg(msg);
      showToast(msg);
    } finally {
      setTripoGenerating(false);
    }
  };

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    petSound.setMuted(next);
    showToast(next ? '已静音互动音效' : '已开启温柔呼噜与互动音效');
  };

  const isDarkTheme = activeProfile?.backdrop === 'moonlight';
  const moodInfo = getMoodInfo(happiness, isPlayingBurst);
  const bond = getBondLevel(activeProfile?.affection ?? 0);
  const activeSpec =
    SPECIES_OPTIONS.find((s) => s.id === (activeProfile?.species ?? draftSpecies)) ??
    SPECIES_OPTIONS[0];

  const focusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vp-ring)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--vp-bg)]';

  return (
    <div
      data-theme={isDarkTheme ? 'dark' : 'light'}
      className="vp-atelier min-h-screen flex flex-col overflow-x-hidden"
    >
      {/* Hidden shared file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        aria-label="选择宠物照片"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleFilePicked(f);
          e.target.value = '';
        }}
      />

      {/* Sticky Editorial Top Navigation */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md transition-colors duration-300"
        style={{
          backgroundColor: 'var(--vp-surface-glass)',
          borderColor: 'var(--vp-border)',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <a
              href="/choice/index.html"
              className={`inline-flex items-center gap-2 min-h-[44px] px-2 -ml-2 rounded-xl transition-opacity hover:opacity-80 cursor-pointer ${focusRing}`}
              aria-label="返回 PawTique CHOICE 首页"
            >
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--vp-accent-soft)',
                  color: 'var(--vp-accent)',
                }}
              >
                <PawPrint className="w-4 h-4" strokeWidth={1.85} aria-hidden="true" />
              </span>
              <span className="vp-serif text-lg sm:text-xl font-semibold tracking-tight truncate">
                PawTique
              </span>
            </a>

            <span
              className="hidden sm:inline-block h-4 w-px"
              style={{ backgroundColor: 'var(--vp-border-strong)' }}
              aria-hidden="true"
            />
            <span
              className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium tracking-wide"
              style={{ color: 'var(--vp-ink-secondary)' }}
            >
              <span>虚拟宠物孪生工坊</span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            {activeProfile && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    petSound.stopPurr();
                    setActiveProfile(null);
                    setActiveTwin(null);
                  }}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full text-xs sm:text-sm font-medium border transition-colors duration-200 cursor-pointer hover:opacity-90 ${focusRing}`}
                  style={{
                    backgroundColor: 'var(--vp-surface)',
                    borderColor: 'var(--vp-border)',
                    color: 'var(--vp-ink)',
                  }}
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  <span className="hidden sm:inline">更换毛孩</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const nextBackdrop: StageBackdrop =
                      activeProfile.backdrop === 'moonlight' ? 'sunroom' : 'moonlight';
                    persistProfileUpdate({ ...activeProfile, backdrop: nextBackdrop });
                  }}
                  aria-label={isDarkTheme ? '切换到暖阳白昼模式' : '切换到月光夜晚模式'}
                  aria-pressed={isDarkTheme}
                  className={`inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-3 rounded-full text-xs sm:text-sm font-medium border transition-colors duration-200 cursor-pointer ${focusRing}`}
                  style={{
                    backgroundColor: isDarkTheme ? 'var(--vp-accent-soft)' : 'var(--vp-surface)',
                    borderColor: isDarkTheme ? 'var(--vp-accent)' : 'var(--vp-border)',
                    color: isDarkTheme ? 'var(--vp-accent)' : 'var(--vp-ink)',
                  }}
                >
                  {isDarkTheme ? (
                    <Sun className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Moon className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                  <span className="hidden md:inline">{isDarkTheme ? '暖阳' : '月光夜'}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={muted ? '开启呼噜与互动音效' : '静音互动音效'}
                  aria-pressed={muted}
                  className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full border transition-colors duration-200 cursor-pointer ${focusRing}`}
                  style={{
                    backgroundColor: 'var(--vp-surface)',
                    borderColor: 'var(--vp-border)',
                    color: muted ? 'var(--vp-ink-secondary)' : 'var(--vp-ink)',
                  }}
                >
                  {muted ? (
                    <VolumeX className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleDownloadCard}
                  className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full text-xs sm:text-sm font-semibold transition-colors duration-200 cursor-pointer ${focusRing}`}
                  style={{
                    backgroundColor: 'var(--vp-accent)',
                    color: 'var(--vp-accent-ink)',
                  }}
                >
                  <Camera className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                  <span className="hidden sm:inline">保存纪念卡</span>
                </button>
              </>
            )}

            {!activeProfile && (
              <Link
                href="/choice/index.html"
                className={`inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-full text-xs sm:text-sm font-medium border transition-colors duration-200 cursor-pointer ${focusRing}`}
                style={{
                  backgroundColor: 'var(--vp-surface)',
                  borderColor: 'var(--vp-border)',
                  color: 'var(--vp-ink)',
                }}
              >
                <ArrowLeft className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                <span>返回选品首页</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 lg:py-10">
        {!activeProfile || !activeTwin ? (
          /* ═══════════════════════ UPLOAD & CURATED ONBOARDING ═══════════════════════ */
          <div className="space-y-8">
            {/* Centered Editorial Hero */}
            <section className="max-w-2xl mx-auto text-center space-y-3">
              <div
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold tracking-wide border"
                style={{
                  backgroundColor: 'var(--vp-surface)',
                  borderColor: 'var(--vp-border)',
                  color: 'var(--vp-accent)',
                }}
              >
                <Layers className="w-3.5 h-3.5" strokeWidth={1.85} aria-hidden="true" />
                <span>36 层实时 GLSL 体积毛发引擎</span>
              </div>
              <h1 className="vp-serif text-3xl sm:text-4xl lg:text-[42px] font-semibold leading-[1.2] tracking-tight">
                上传一张照片，生成可以伸手撸的立体宠物孪生
              </h1>
              <p
                className="text-sm sm:text-base leading-relaxed max-w-xl mx-auto"
                style={{ color: 'var(--vp-ink-secondary)' }}
              >
                自动识别轮廓与五官清晰区，包裹 36 层实时立体毛发。手指滑过时毛发真实分缕、凹陷并缓慢回弹，伴随呼吸节律呼噜声。
              </p>
            </section>

            {/* Two-Column Atelier Bento */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Photo Upload & Configuration Card (7 cols) */}
              <section
                className="lg:col-span-7 rounded-[28px] border p-5 sm:p-7 space-y-6"
                style={{
                  backgroundColor: 'var(--vp-surface)',
                  borderColor: 'var(--vp-border)',
                  boxShadow: 'var(--vp-shadow-md)',
                }}
                aria-label="上传宠物照片并生成孪生"
              >
                {/* Dropzone */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(true);
                  }}
                  onDragLeave={() => setIsDraggingFile(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingFile(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handleFilePicked(file);
                  }}
                  className={`relative rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-colors duration-200 cursor-pointer ${focusRing}`}
                  style={{
                    borderColor: isDraggingFile ? 'var(--vp-accent)' : 'var(--vp-border-strong)',
                    backgroundColor: isDraggingFile ? 'var(--vp-accent-soft)' : 'var(--vp-bg)',
                  }}
                >
                  {draftPhoto ? (
                    <div className="flex flex-col sm:flex-row items-center gap-5 text-left">
                      <img
                        src={draftPhoto}
                        alt="已选择的宠物照片预览"
                        className="w-28 h-28 sm:w-32 sm:h-32 rounded-2xl object-cover border shrink-0"
                        style={{ borderColor: 'var(--vp-border)' }}
                      />
                      <div className="space-y-2 min-w-0">
                        <span
                          className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full"
                          style={{
                            backgroundColor: 'var(--vp-sage-soft)',
                            color: 'var(--vp-sage)',
                          }}
                        >
                          <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                          照片已就绪
                        </span>
                        <p className="text-sm font-semibold">
                          点击或拖拽新图片即可随时更换
                        </p>
                        <p className="text-xs leading-relaxed" style={{ color: 'var(--vp-ink-secondary)' }}>
                          建议正面或半身清晰照片，系统会自动保留眼睛与鼻头的精致光泽，其余部位包裹立体体积毛发。
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="py-4 space-y-3">
                      <div
                        className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center"
                        style={{
                          backgroundColor: 'var(--vp-surface)',
                          color: 'var(--vp-accent)',
                          boxShadow: 'var(--vp-shadow-sm)',
                        }}
                      >
                        <Upload className="w-6 h-6" strokeWidth={1.75} aria-hidden="true" />
                      </div>
                      <div className="space-y-1">
                        <p className="text-base font-semibold">
                          点击上传、拖拽图片，或按 Ctrl/⌘ + V 粘贴照片
                        </p>
                        <p className="text-xs sm:text-sm" style={{ color: 'var(--vp-ink-secondary)' }}>
                          支持 JPG、PNG、WebP · 全程浏览器本地实时处理，保护隐私
                        </p>
                      </div>
                    </div>
                  )}
                </div>

                {/* Form Fields: Name & Species */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <label
                      htmlFor="vp-pet-name"
                      className="block text-xs font-semibold tracking-wide uppercase"
                      style={{ color: 'var(--vp-ink-secondary)' }}
                    >
                      毛孩昵称
                    </label>
                    <input
                      id="vp-pet-name"
                      type="text"
                      maxLength={14}
                      value={draftName}
                      onChange={(e) => setDraftName(e.target.value)}
                      placeholder="例如：橘宝、小糯、团子"
                      className={`w-full min-h-[44px] px-4 rounded-xl border text-sm font-medium transition-colors ${focusRing}`}
                      style={{
                        backgroundColor: 'var(--vp-bg)',
                        borderColor: 'var(--vp-border)',
                        color: 'var(--vp-ink)',
                      }}
                    />
                  </div>

                  <div className="space-y-2">
                    <span
                      className="block text-xs font-semibold tracking-wide uppercase"
                      style={{ color: 'var(--vp-ink-secondary)' }}
                    >
                      宠物品种（决定呼噜与互动音效）
                    </span>
                    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="宠物品种">
                      {SPECIES_OPTIONS.map((sp) => {
                        const selected = draftSpecies === sp.id;
                        return (
                          <button
                            key={sp.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            onClick={() => setDraftSpecies(sp.id)}
                            className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold border transition-colors duration-200 cursor-pointer ${focusRing}`}
                            style={{
                              backgroundColor: selected ? 'var(--vp-accent-soft)' : 'var(--vp-bg)',
                              borderColor: selected ? 'var(--vp-accent)' : 'var(--vp-border)',
                              color: selected ? 'var(--vp-accent)' : 'var(--vp-ink)',
                            }}
                          >
                            <SpeciesIcon species={sp.id} className="w-4 h-4" />
                            <span>{sp.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Cutout Mode Selector */}
                <div className="space-y-2">
                  <span
                    className="block text-xs font-semibold tracking-wide uppercase"
                    style={{ color: 'var(--vp-ink-secondary)' }}
                  >
                    抠图方式
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5" role="radiogroup" aria-label="抠图方式">
                    {CUTOUT_OPTIONS.map((opt) => {
                      const selected = draftCutout === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          onClick={() => setDraftCutout(opt.id)}
                          className={`text-left min-h-[44px] px-3.5 py-2.5 rounded-xl border transition-colors duration-200 cursor-pointer ${focusRing}`}
                          style={{
                            backgroundColor: selected ? 'var(--vp-accent-soft)' : 'var(--vp-bg)',
                            borderColor: selected ? 'var(--vp-accent)' : 'var(--vp-border)',
                          }}
                        >
                          <div
                            className="text-xs font-semibold"
                            style={{ color: selected ? 'var(--vp-accent)' : 'var(--vp-ink)' }}
                          >
                            {opt.label}
                          </div>
                          <div
                            className="text-[11px] mt-0.5 leading-snug"
                            style={{ color: 'var(--vp-ink-secondary)' }}
                          >
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="px-4 py-3 rounded-xl text-xs sm:text-sm font-medium border"
                    style={{
                      backgroundColor: '#FEF2F2',
                      borderColor: '#FECACA',
                      color: '#B91C1C',
                    }}
                  >
                    {error}
                  </div>
                )}

                {/* Primary CTA */}
                <button
                  type="button"
                  disabled={!draftPhoto || generating}
                  onClick={() => {
                    if (!draftPhoto) return;
                    void generateTwinFromSource({
                      sourceDataUrl: draftPhoto,
                      name: draftName,
                      species: draftSpecies,
                      cutoutMode: draftCutout,
                    });
                  }}
                  className={`w-full min-h-[52px] px-6 rounded-2xl text-sm sm:text-base font-semibold inline-flex items-center justify-center gap-2 transition-opacity duration-200 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${focusRing}`}
                  style={{
                    backgroundColor: 'var(--vp-accent)',
                    color: 'var(--vp-accent-ink)',
                  }}
                >
                  {generating ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      <span>{BUILD_STEPS[buildStep]}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />
                      <span>生成 36 层立体毛发虚拟孪生</span>
                    </>
                  )}
                </button>
              </section>

              {/* Right: Curated Sample Pets & Saved Vault (5 cols) */}
              <aside className="lg:col-span-5 space-y-6">
                {/* Curated Samples */}
                <section
                  className="rounded-[28px] border p-5 sm:p-6 space-y-4"
                  style={{
                    backgroundColor: 'var(--vp-surface)',
                    borderColor: 'var(--vp-border)',
                    boxShadow: 'var(--vp-shadow-sm)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="vp-serif text-lg font-semibold">先选一只示例毛孩试试手</h2>
                      <p className="text-xs mt-0.5" style={{ color: 'var(--vp-ink-secondary)' }}>
                        一键进入 36 层立体毛发撸宠舞台
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {SAMPLE_PETS.map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        disabled={generating}
                        onClick={() => handleSampleClick(sample)}
                        className={`w-full flex items-center gap-3.5 p-3 rounded-2xl border text-left transition-colors duration-200 cursor-pointer hover:border-[var(--vp-accent)] disabled:opacity-50 ${focusRing}`}
                        style={{
                          backgroundColor: 'var(--vp-bg)',
                          borderColor: 'var(--vp-border)',
                        }}
                      >
                        <div
                          className="w-16 h-16 rounded-xl overflow-hidden shrink-0 flex items-center justify-center border"
                          style={{
                            backgroundColor: 'var(--vp-surface)',
                            borderColor: 'var(--vp-border)',
                          }}
                        >
                          {sampleThumbs[sample.id] ? (
                            <img
                              src={sampleThumbs[sample.id]}
                              alt={`${sample.name}示例预览`}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <ImageIcon className="w-5 h-5 opacity-40" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold">{sample.name}</span>
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium"
                              style={{
                                backgroundColor: 'var(--vp-surface)',
                                color: 'var(--vp-ink-secondary)',
                              }}
                            >
                              <SpeciesIcon species={sample.species} className="w-3 h-3" />
                              {sample.tagline}
                            </span>
                          </div>
                          <p
                            className="text-xs mt-1 truncate"
                            style={{ color: 'var(--vp-ink-secondary)' }}
                          >
                            点击立即体验立体毛发分缕与呼吸呼噜声
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                </section>

                {/* Saved Twins Vault */}
                {savedTwins.length > 0 && (
                  <section
                    className="rounded-[28px] border p-5 sm:p-6 space-y-4"
                    style={{
                      backgroundColor: 'var(--vp-surface)',
                      borderColor: 'var(--vp-border)',
                      boxShadow: 'var(--vp-shadow-sm)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="vp-serif text-lg font-semibold">已保存的毛孩档案</h2>
                      <span
                        className="text-xs font-medium tabular-nums"
                        style={{ color: 'var(--vp-ink-secondary)' }}
                      >
                        {savedTwins.length} / {MAX_SAVED_TWINS}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {savedTwins.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center gap-3 p-2.5 rounded-2xl border"
                          style={{
                            backgroundColor: 'var(--vp-bg)',
                            borderColor: 'var(--vp-border)',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() => handleOpenSavedTwin(item)}
                            className={`flex-1 min-w-0 flex items-center gap-3 text-left min-h-[44px] rounded-xl cursor-pointer ${focusRing}`}
                          >
                            <img
                              src={item.thumbnailDataUrl}
                              alt={`${item.name}缩略图`}
                              className="w-11 h-11 rounded-xl object-contain shrink-0 border"
                              style={{
                                backgroundColor: 'var(--vp-surface)',
                                borderColor: 'var(--vp-border)',
                              }}
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold truncate">{item.name}</div>
                              <div
                                className="text-xs tabular-nums"
                                style={{ color: 'var(--vp-ink-secondary)' }}
                              >
                                已撸 {item.petCount} 次 · Lv.{getBondLevel(item.affection).level}
                              </div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteSavedTwin(item.id)}
                            aria-label={`删除 ${item.name} 档案`}
                            className={`min-w-[44px] min-h-[44px] rounded-xl inline-flex items-center justify-center transition-colors duration-150 cursor-pointer hover:text-red-600 ${focusRing}`}
                            style={{ color: 'var(--vp-ink-secondary)' }}
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </aside>
            </div>
          </div>
        ) : (
          /* ═══════════════════════ ACTIVE IMMERSIVE PETTING STUDIO ═══════════════════════ */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left / Center: Hero Stage + Floating Tactile Dock (8 cols) */}
            <section className="lg:col-span-8 space-y-4" aria-label="虚拟宠物互动舞台">
              <div
                className="relative rounded-[28px] border p-2 sm:p-2.5 transition-colors duration-300"
                style={{
                  backgroundColor: 'var(--vp-surface)',
                  borderColor: 'var(--vp-border)',
                  boxShadow: 'var(--vp-shadow-md)',
                }}
              >
                {/* Top-Left Minimal Identity & Bond Pill */}
                <div
                  className="pointer-events-none absolute top-5 left-5 z-20 hidden sm:flex items-center gap-2.5 px-3.5 py-2 rounded-full backdrop-blur-md border"
                  style={{
                    backgroundColor: 'var(--vp-surface-glass)',
                    borderColor: 'var(--vp-border)',
                  }}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: moodInfo.badgeColor }}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold">{activeProfile.name}</span>
                  <span
                    className="text-xs tabular-nums"
                    style={{ color: 'var(--vp-ink-secondary)' }}
                  >
                    Lv.{bond.level} · {moodInfo.label}
                  </span>
                </div>

                {/* Top-Right Compact Stats Pill */}
                <div
                  className="pointer-events-none absolute top-5 right-5 z-20 hidden sm:flex items-center gap-3 px-3.5 py-2 rounded-full backdrop-blur-md border text-xs font-medium tabular-nums"
                  style={{
                    backgroundColor: 'var(--vp-surface-glass)',
                    borderColor: 'var(--vp-border)',
                    color: 'var(--vp-ink)',
                  }}
                >
                  <span className="inline-flex items-center gap-1">
                    <Heart
                      className="w-3.5 h-3.5"
                      style={{ color: 'var(--vp-accent)' }}
                      strokeWidth={2}
                      aria-hidden="true"
                    />
                    已撸 {activeProfile.petCount} 次
                  </span>
                  <span
                    className="h-3 w-px"
                    style={{ backgroundColor: 'var(--vp-border-strong)' }}
                    aria-hidden="true"
                  />
                  <span>愉悦 {happiness}%</span>
                </div>

                {/* Multi-Engine Petting Stage: 36-Layer Fur | TripoSplat 3D Gaussian | Kling Live Video */}
                {stageEngine === 'splat' ? (
                  <TripoSplatStage
                    ref={splatStageRef}
                    splat={activeSplat}
                    sourcePhoto={activeProfile.sourceDataUrl}
                    tool={tool}
                    viewMode={viewMode}
                    backdrop={activeProfile.backdrop}
                    onStrokeStart={handleStrokeStart}
                    onStrokeTick={handleStrokeTick}
                    onStrokeEnd={handleStrokeEnd}
                  />
                ) : stageEngine === 'kling' ? (
                  <KlingLiveStage
                    ref={klingStageRef}
                    sourcePhoto={activeProfile.sourceDataUrl}
                    videos={activeProfile.klingVideos ?? {}}
                    species={activeProfile.species}
                    tool={tool}
                    backdrop={activeProfile.backdrop}
                    onStrokeStart={handleStrokeStart}
                    onStrokeTick={handleStrokeTick}
                    onStrokeEnd={handleStrokeEnd}
                  />
                ) : (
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
                    breathSpeed={happiness > 75 ? 0.58 : 0.42}
                    onStrokeStart={handleStrokeStart}
                    onStrokeTick={handleStrokeTick}
                    onStrokeEnd={handleStrokeEnd}
                  />
                )}

                {/* Bottom-Center Floating Tactile Glass Dock */}
                <div className="absolute bottom-3.5 sm:bottom-5 left-1/2 -translate-x-1/2 z-20 max-w-[calc(100%-16px)]">
                  <div
                    role="toolbar"
                    aria-label="抚摸与互动工具栏"
                    className="flex items-center gap-1 sm:gap-2 px-1.5 sm:px-2.5 py-1.5 sm:py-2 rounded-full border backdrop-blur-xl"
                    style={{
                      backgroundColor: 'var(--vp-surface-glass)',
                      borderColor: 'var(--vp-border)',
                      boxShadow: 'var(--vp-shadow-dock)',
                    }}
                  >
                    {(
                      [
                        { id: 'pet', label: '抚摸', Icon: Hand },
                        { id: 'brush', label: '顺毛', Icon: Sparkles },
                      ] as const
                    ).map(({ id, label, Icon }) => {
                      const active = viewMode === 'pet' && tool === id;
                      return (
                        <button
                          key={id}
                          type="button"
                          aria-label={label}
                          aria-pressed={active}
                          onClick={() => {
                            setViewMode('pet');
                            setTool(id);
                          }}
                          className={`inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 sm:px-4 rounded-full text-xs sm:text-sm font-semibold transition-colors duration-200 whitespace-nowrap cursor-pointer ${focusRing}`}
                          style={{
                            backgroundColor: active ? 'var(--vp-accent)' : 'transparent',
                            color: active ? 'var(--vp-accent-ink)' : 'var(--vp-ink)',
                          }}
                        >
                          <Icon className="w-4 h-4 shrink-0" strokeWidth={1.8} aria-hidden="true" />
                          <span className="hidden xs:inline sm:inline">{label}</span>
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      aria-label={`喂${activeSpec.treatName}`}
                      onClick={() => handleTriggerQuickAction('treat')}
                      className={`inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 sm:px-3.5 rounded-full text-xs sm:text-sm font-medium transition-colors duration-200 whitespace-nowrap cursor-pointer hover:bg-[var(--vp-accent-soft)] ${focusRing}`}
                      style={{ color: 'var(--vp-ink)' }}
                    >
                      <Cookie className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span className="hidden sm:inline">喂{activeSpec.treatName}</span>
                    </button>

                    <button
                      type="button"
                      aria-label="互动玩耍"
                      onClick={() => handleTriggerQuickAction('play')}
                      className={`inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 sm:px-3.5 rounded-full text-xs sm:text-sm font-medium transition-colors duration-200 whitespace-nowrap cursor-pointer hover:bg-[var(--vp-accent-soft)] ${focusRing}`}
                      style={{ color: 'var(--vp-ink)' }}
                    >
                      <Gamepad2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span className="hidden sm:inline">玩耍</span>
                    </button>

                    <span
                      className="h-5 sm:h-6 w-px shrink-0"
                      style={{ backgroundColor: 'var(--vp-border-strong)' }}
                      aria-hidden="true"
                    />

                    <button
                      type="button"
                      aria-label={viewMode === 'orbit' ? '切换回抚摸模式' : '切换 3D 环视毛发'}
                      aria-pressed={viewMode === 'orbit'}
                      onClick={() => setViewMode((m) => (m === 'orbit' ? 'pet' : 'orbit'))}
                      className={`inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] px-2.5 sm:px-3 rounded-full text-xs font-medium transition-colors duration-200 whitespace-nowrap cursor-pointer ${focusRing}`}
                      style={{
                        backgroundColor:
                          viewMode === 'orbit' ? 'var(--vp-accent-soft)' : 'transparent',
                        color: viewMode === 'orbit' ? 'var(--vp-accent)' : 'var(--vp-ink)',
                      }}
                    >
                      <Orbit className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span className="hidden md:inline">3D 环视</span>
                    </button>

                    <button
                      type="button"
                      aria-label={showZones ? '隐藏敏感区指引' : '显示敏感区指引'}
                      aria-pressed={showZones}
                      onClick={() => setShowZones((z) => !z)}
                      className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-full transition-colors duration-200 cursor-pointer ${focusRing}`}
                      style={{
                        backgroundColor: showZones ? 'var(--vp-accent-soft)' : 'transparent',
                        color: showZones ? 'var(--vp-accent)' : 'var(--vp-ink-secondary)',
                      }}
                    >
                      <Crosshair className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Editorial Whisper Bar below Stage */}
              <div
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 rounded-2xl border"
                style={{
                  backgroundColor: 'var(--vp-surface)',
                  borderColor: 'var(--vp-border)',
                }}
              >
                <p className="vp-serif text-sm sm:text-base italic leading-relaxed">
                  「{speech}」
                </p>
                <div
                  className="inline-flex items-center gap-1.5 text-xs font-medium shrink-0"
                  style={{ color: 'var(--vp-ink-secondary)' }}
                >
                  <Keyboard className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  <span>按住 Space 持续撸毛</span>
                </div>
              </div>
            </section>

            {/* Right: Atelier Inspector Panel (4 cols) */}
            <aside className="lg:col-span-4 space-y-4">
              {/* Bond & Happiness Summary Card */}
              <section
                className="rounded-[24px] border p-5 space-y-4"
                style={{
                  backgroundColor: 'var(--vp-surface)',
                  borderColor: 'var(--vp-border)',
                  boxShadow: 'var(--vp-shadow-sm)',
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="vp-serif text-xl font-semibold truncate">
                        {activeProfile.name}
                      </h2>
                      <span
                        className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--vp-accent-soft)',
                          color: 'var(--vp-accent)',
                        }}
                      >
                        Lv.{bond.level} {bond.title}
                      </span>
                    </div>
                    <p className="text-xs mt-1" style={{ color: 'var(--vp-ink-secondary)' }}>
                      当前心情：{moodInfo.label} · 累计互动 {activeProfile.petCount} 次
                    </p>
                  </div>
                  <div
                    className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 border"
                    style={{
                      backgroundColor: 'var(--vp-bg)',
                      borderColor: 'var(--vp-border)',
                      color: 'var(--vp-accent)',
                    }}
                  >
                    <SpeciesIcon species={activeProfile.species} className="w-5 h-5" />
                  </div>
                </div>

                {/* Accessible Happiness Meter */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-medium">
                    <span style={{ color: 'var(--vp-ink-secondary)' }}>愉悦与呼噜指数</span>
                    <span className="tabular-nums font-semibold">{happiness}%</span>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="宠物愉悦指数"
                    aria-valuenow={happiness}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="h-2 rounded-full overflow-hidden"
                    style={{ backgroundColor: 'var(--vp-bg-subtle)' }}
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${happiness}%`,
                        backgroundColor: 'var(--vp-accent)',
                      }}
                    />
                  </div>
                </div>
              </section>

              {/* Tabbed Progressive-Disclosure Inspector */}
              <section
                className="rounded-[24px] border p-5 space-y-5"
                style={{
                  backgroundColor: 'var(--vp-surface)',
                  borderColor: 'var(--vp-border)',
                  boxShadow: 'var(--vp-shadow-sm)',
                }}
              >
                {/* Segmented Tabs (3-tab progressive disclosure) */}
                <div
                  role="tablist"
                  aria-label="工坊参数面板"
                  className="grid grid-cols-3 gap-1 p-1 rounded-2xl border"
                  style={{
                    backgroundColor: 'var(--vp-bg)',
                    borderColor: 'var(--vp-border)',
                  }}
                >
                  {(
                    [
                      { id: 'coat', label: '毛发光影', Icon: SlidersHorizontal },
                      { id: 'splat', label: '3D 高斯', Icon: Box },
                      { id: 'cutout', label: '抠图档案', Icon: Scissors },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const selected = inspectorTab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setInspectorTab(id)}
                        className={`inline-flex items-center justify-center gap-1 min-h-[44px] px-1.5 rounded-xl text-xs font-semibold transition-colors duration-200 cursor-pointer whitespace-nowrap ${focusRing}`}
                        style={{
                          backgroundColor: selected ? 'var(--vp-surface)' : 'transparent',
                          color: selected ? 'var(--vp-ink)' : 'var(--vp-ink-secondary)',
                          boxShadow: selected ? 'var(--vp-shadow-sm)' : 'none',
                        }}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>

                {inspectorTab === 'splat' ? (
                  <div className="space-y-4">
                    {/* Engine Mode Switcher */}
                    <div className="space-y-2">
                      <span className="block text-xs font-semibold">当前舞台引擎</span>
                      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="切换舞台渲染模式">
                        <button
                          type="button"
                          role="radio"
                          aria-checked={stageEngine === 'fur'}
                          onClick={() => setStageEngine('fur')}
                          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${focusRing}`}
                          style={{
                            backgroundColor:
                              stageEngine === 'fur' ? 'var(--vp-accent-soft)' : 'var(--vp-bg)',
                            borderColor:
                              stageEngine === 'fur' ? 'var(--vp-accent)' : 'var(--vp-border)',
                            color: stageEngine === 'fur' ? 'var(--vp-accent)' : 'var(--vp-ink)',
                          }}
                        >
                          <Layers className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>36 层毛发</span>
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={stageEngine === 'splat'}
                          onClick={() => setStageEngine('splat')}
                          className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${focusRing}`}
                          style={{
                            backgroundColor:
                              stageEngine === 'splat' ? 'var(--vp-accent-soft)' : 'var(--vp-bg)',
                            borderColor:
                              stageEngine === 'splat' ? 'var(--vp-accent)' : 'var(--vp-border)',
                            color: stageEngine === 'splat' ? 'var(--vp-accent)' : 'var(--vp-ink)',
                          }}
                        >
                          <Box className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          <span>TripoSplat 3D</span>
                        </button>
                      </div>
                    </div>

                    {/* Method A: Direct Offline .ply / .splat Upload */}
                    <div
                      className="p-3.5 rounded-2xl border space-y-2.5"
                      style={{
                        backgroundColor: 'var(--vp-bg)',
                        borderColor: activeSplat ? 'var(--vp-accent)' : 'var(--vp-border)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">方式一：直接载入本地 .ply / .splat</span>
                        {activeSplat && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold tabular-nums"
                            style={{
                              backgroundColor: 'var(--vp-sage-soft)',
                              color: 'var(--vp-sage)',
                            }}
                          >
                            <Check className="w-3 h-3" strokeWidth={2} aria-hidden="true" />
                            {(activeSplat.count / 1000).toFixed(1)}K 点
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] leading-relaxed" style={{ color: 'var(--vp-ink-secondary)' }}>
                        用本地 TripoSplat（Gradio / ComfyUI）跑出文件后直接选入，无需内网穿透，浏览器 60fps 真 360° 撸宠。
                      </p>
                      <div className="flex items-center gap-2">
                        <label
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 rounded-xl text-xs font-semibold border cursor-pointer transition-colors hover:border-[var(--vp-accent)] ${focusRing}`}
                          style={{
                            backgroundColor: 'var(--vp-surface)',
                            borderColor: 'var(--vp-border)',
                            color: 'var(--vp-ink)',
                          }}
                        >
                          <Upload className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          <span>{activeSplat ? '更换 .ply / .splat' : '选择 .ply / .splat 文件'}</span>
                          <input
                            type="file"
                            accept=".ply,.splat,application/octet-stream"
                            className="hidden"
                            aria-label="选择本地 TripoSplat 导出的 .ply 或 .splat 文件"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleSplatFilePicked(f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {activeSplat && (
                          <button
                            type="button"
                            onClick={handleToggleSplatFlipY}
                            aria-label="上下翻转 3D 高斯朝向"
                            className={`inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl border cursor-pointer transition-colors ${focusRing}`}
                            style={{
                              backgroundColor: 'var(--vp-surface)',
                              borderColor: 'var(--vp-border)',
                              color: 'var(--vp-ink)',
                            }}
                            title="如果模型倒置，点击翻转 Y 轴"
                          >
                            <RefreshCw className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Method B: Direct Local ComfyUI TripoSplat Workflow */}
                    <div
                      className="p-3.5 rounded-2xl border space-y-3"
                      style={{
                        backgroundColor: 'var(--vp-bg)',
                        borderColor: 'var(--vp-border)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">方式二：直连本地 ComfyUI 工作流</span>
                        {tripoStatus === 'online' && (
                          <span
                            className="text-[11px] font-semibold"
                            style={{ color: 'var(--vp-sage)' }}
                          >
                            已连接
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="url"
                          value={tripoEndpoint}
                          onChange={(e) => setTripoEndpoint(e.target.value)}
                          placeholder="http://127.0.0.1:8188 或 https://*.trycloudflare.com"
                          aria-label="本地 ComfyUI 服务地址"
                          className={`flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border text-xs font-mono ${focusRing}`}
                          style={{
                            backgroundColor: 'var(--vp-surface)',
                            borderColor: 'var(--vp-border)',
                            color: 'var(--vp-ink)',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => void handleCheckTripoSplat()}
                          disabled={tripoStatus === 'checking'}
                          className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold border cursor-pointer shrink-0 ${focusRing}`}
                          style={{
                            backgroundColor: 'var(--vp-surface)',
                            borderColor: 'var(--vp-border)',
                            color: 'var(--vp-ink)',
                          }}
                        >
                          {tripoStatus === 'checking' ? '检测中' : '测速'}
                        </button>
                      </div>

                      {/* ComfyUI API Workflow JSON Importer */}
                      <div className="flex items-center gap-2">
                        <label
                          className={`flex-1 inline-flex items-center justify-between gap-2 min-h-[44px] px-3 rounded-xl text-xs font-medium border cursor-pointer transition-colors hover:border-[var(--vp-accent)] ${focusRing}`}
                          style={{
                            backgroundColor: 'var(--vp-surface)',
                            borderColor: comfyWorkflow ? 'var(--vp-accent)' : 'var(--vp-border)',
                            color: 'var(--vp-ink)',
                          }}
                        >
                          <span className="truncate">
                            {comfyWorkflow
                              ? `已载入：${comfyWorkflowName || 'workflow_api.json'}`
                              : '导入 ComfyUI 工作流（导出 API JSON）'}
                          </span>
                          <span
                            className="text-[11px] font-semibold shrink-0"
                            style={{ color: 'var(--vp-accent)' }}
                          >
                            {comfyWorkflow ? '更换' : '选择'}
                          </span>
                          <input
                            type="file"
                            accept=".json,application/json"
                            className="hidden"
                            aria-label="导入 ComfyUI API 格式的 TripoSplat 工作流 JSON"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) void handleImportComfyWorkflow(f);
                              e.target.value = '';
                            }}
                          />
                        </label>
                      </div>

                      {/* Gaussian density selector */}
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { v: 65536, label: '65K 快速' },
                            { v: 131072, label: '131K 均衡' },
                            { v: 262144, label: '262K 极致' },
                          ] as const
                        ).map((opt) => {
                          const selected = tripoNumGaussians === opt.v;
                          return (
                            <button
                              key={opt.v}
                              type="button"
                              onClick={() => setTripoNumGaussians(opt.v)}
                              className={`min-h-[38px] px-2 rounded-lg text-[11px] font-semibold border cursor-pointer ${focusRing}`}
                              style={{
                                backgroundColor: selected
                                  ? 'var(--vp-accent-soft)'
                                  : 'var(--vp-surface)',
                                borderColor: selected ? 'var(--vp-accent)' : 'var(--vp-border)',
                                color: selected ? 'var(--vp-accent)' : 'var(--vp-ink)',
                              }}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        disabled={tripoGenerating}
                        onClick={() => void handleGenerateTripoSplat()}
                        className={`w-full min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-opacity cursor-pointer disabled:opacity-50 ${focusRing}`}
                        style={{
                          backgroundColor: 'var(--vp-accent)',
                          color: 'var(--vp-accent-ink)',
                        }}
                      >
                        {tripoGenerating ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            <span>ComfyUI 正在生成 3D 高斯…</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                            <span>用本地 ComfyUI 一键生成 3D 高斯</span>
                          </>
                        )}
                      </button>

                      {tripoStatusMsg && (
                        <p
                          className="text-[11px] leading-relaxed"
                          style={{
                            color:
                              tripoStatus === 'online'
                                ? 'var(--vp-sage)'
                                : 'var(--vp-ink-secondary)',
                          }}
                        >
                          {tripoStatusMsg}
                        </p>
                      )}

                      <p
                        className="text-[11px] leading-relaxed pt-1 border-t"
                        style={{
                          borderColor: 'var(--vp-border)',
                          color: 'var(--vp-ink-secondary)',
                        }}
                      >
                        在 ComfyUI 点「工作流 → 导出 (API)」导入一次即可自动记住。若通过线上 Vercel 预览页调用本地 ComfyUI，本地运行 <code className="font-mono">cloudflared tunnel --url http://127.0.0.1:8188</code> 填入生成的公网地址即可。
                      </p>
                    </div>

                    {/* Optional Secondary Section: Local Video / Kling Multi-State */}
                    <details
                      className="rounded-2xl border p-3"
                      style={{
                        backgroundColor: 'var(--vp-bg)',
                        borderColor: 'var(--vp-border)',
                      }}
                    >
                      <summary className="text-xs font-semibold cursor-pointer flex items-center justify-between list-none">
                        <span className="inline-flex items-center gap-1.5">
                          <Film className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                          动态视频模式（本地 MP4 / Kling）
                        </span>
                        <span style={{ color: 'var(--vp-ink-secondary)' }}>展开</span>
                      </summary>
                      <div className="mt-3 space-y-2">
                        {klingConfigured && (
                          <button
                            type="button"
                            onClick={handleGenerateAllKlingStates}
                            className={`w-full min-h-[40px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${focusRing}`}
                            style={{
                              backgroundColor: 'var(--vp-accent-soft)',
                              color: 'var(--vp-accent)',
                            }}
                          >
                            一键生成 Kling 三态视频
                          </button>
                        )}
                        {KLING_LIVE_STATE_PRESETS.map((preset) => {
                          const videoUrl = activeProfile.klingVideos?.[preset.key];
                          const job = klingJobs[preset.key];
                          const isBusy =
                            job?.status === 'submitting' ||
                            job?.status === 'pending' ||
                            job?.status === 'processing';
                          return (
                            <div
                              key={preset.key}
                              className="flex items-center justify-between gap-2 p-2 rounded-xl border"
                              style={{
                                backgroundColor: 'var(--vp-surface)',
                                borderColor: 'var(--vp-border)',
                              }}
                            >
                              <span className="text-xs font-medium">{preset.label}</span>
                              <div className="flex items-center gap-1.5">
                                {klingConfigured && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void generateKlingState(preset.key)}
                                    className="min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer"
                                    style={{ borderColor: 'var(--vp-border)' }}
                                  >
                                    {isBusy ? '生成中' : videoUrl ? '重生成' : '生成'}
                                  </button>
                                )}
                                <label
                                  className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold border cursor-pointer"
                                  style={{ borderColor: 'var(--vp-border)' }}
                                >
                                  <Play className="w-3 h-3" aria-hidden="true" />
                                  <span>{videoUrl ? '更换 MP4' : '载入 MP4'}</span>
                                  <input
                                    type="file"
                                    accept="video/mp4,video/webm"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleAttachLocalVideo(preset.key, f);
                                      e.target.value = '';
                                    }}
                                  />
                                </label>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </details>
                  </div>
                ) : inspectorTab === 'coat' ? (
                  <div className="space-y-5">
                    {/* Coat Length Slider */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <label htmlFor="slider-coat-length">毛发长度</label>
                        <span
                          className="tabular-nums"
                          style={{ color: 'var(--vp-accent)' }}
                        >
                          {activeProfile.coatLength < 0.35
                            ? '短毛丝绒'
                            : activeProfile.coatLength < 0.72
                              ? '自然中长毛'
                              : '长毛蓬松'}{' '}
                          ({Math.round(activeProfile.coatLength * 100)}%)
                        </span>
                      </div>
                      <input
                        id="slider-coat-length"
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
                        className="vp-slider"
                      />
                    </div>

                    {/* Body Plumpness Slider */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <label htmlFor="slider-body-plump">体型胖瘦</label>
                        <span
                          className="tabular-nums"
                          style={{ color: 'var(--vp-accent)' }}
                        >
                          {Math.round(activeProfile.bodyPlump * 100)}%
                        </span>
                      </div>
                      <input
                        id="slider-body-plump"
                        type="range"
                        min={0.85}
                        max={1.3}
                        step={0.05}
                        value={activeProfile.bodyPlump}
                        onChange={(e) =>
                          persistProfileUpdate({
                            ...activeProfile,
                            bodyPlump: Number(e.target.value),
                          })
                        }
                        className="vp-slider"
                      />
                    </div>

                    {/* Plush 2.5D Depth Slider */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-semibold">
                        <label htmlFor="slider-plush-depth">立体蓬松浮雕</label>
                        <span
                          className="tabular-nums"
                          style={{ color: 'var(--vp-accent)' }}
                        >
                          {Math.round(activeProfile.plushDepth * 100)}%
                        </span>
                      </div>
                      <input
                        id="slider-plush-depth"
                        type="range"
                        min={0.25}
                        max={1}
                        step={0.05}
                        value={activeProfile.plushDepth}
                        onChange={(e) =>
                          persistProfileUpdate({
                            ...activeProfile,
                            plushDepth: Number(e.target.value),
                          })
                        }
                        className="vp-slider"
                      />
                    </div>

                    {/* Scene Lighting Swatches */}
                    <div className="space-y-2.5 pt-1">
                      <span className="block text-xs font-semibold">场景光影</span>
                      <div className="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="场景光影">
                        {BACKDROP_OPTIONS.map((bg) => {
                          const selected = activeProfile.backdrop === bg.id;
                          return (
                            <button
                              key={bg.id}
                              type="button"
                              role="radio"
                              aria-checked={selected}
                              onClick={() =>
                                persistProfileUpdate({ ...activeProfile, backdrop: bg.id })
                              }
                              className={`flex items-center gap-2.5 min-h-[44px] px-3 py-2 rounded-xl border text-left transition-colors duration-200 cursor-pointer ${focusRing}`}
                              style={{
                                backgroundColor: selected
                                  ? 'var(--vp-accent-soft)'
                                  : 'var(--vp-bg)',
                                borderColor: selected ? 'var(--vp-accent)' : 'var(--vp-border)',
                              }}
                            >
                              <span
                                className="w-5 h-5 rounded-full shrink-0 border border-black/15"
                                style={{ background: bg.gradient }}
                                aria-hidden="true"
                              />
                              <span className="text-xs font-semibold truncate">{bg.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {/* Cutout Reprocessing */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">抠图模式</span>
                        {reprocessing && (
                          <span
                            className="inline-flex items-center gap-1 text-xs"
                            style={{ color: 'var(--vp-accent)' }}
                          >
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            重算中…
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {CUTOUT_OPTIONS.map((opt) => {
                          const selected = activeProfile.cutoutMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                reprocessActiveTwin(opt.id, activeProfile.tolerance)
                              }
                              className={`min-h-[44px] px-2 rounded-xl text-xs font-semibold border transition-colors duration-200 cursor-pointer ${focusRing}`}
                              style={{
                                backgroundColor: selected
                                  ? 'var(--vp-accent-soft)'
                                  : 'var(--vp-bg)',
                                borderColor: selected ? 'var(--vp-accent)' : 'var(--vp-border)',
                                color: selected ? 'var(--vp-accent)' : 'var(--vp-ink)',
                              }}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {activeProfile.cutoutMode === 'smart' && (
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between text-xs font-semibold">
                          <label htmlFor="slider-tolerance">背景去除容差</label>
                          <span className="tabular-nums" style={{ color: 'var(--vp-accent)' }}>
                            {activeProfile.tolerance}
                          </span>
                        </div>
                        <input
                          id="slider-tolerance"
                          type="range"
                          min={10}
                          max={48}
                          step={2}
                          value={activeProfile.tolerance}
                          onChange={(e) =>
                            reprocessActiveTwin('smart', Number(e.target.value))
                          }
                          className="vp-slider"
                        />
                      </div>
                    )}

                    {/* Quick Twin Switcher */}
                    <div className="space-y-2.5 pt-2 border-t" style={{ borderColor: 'var(--vp-border)' }}>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold">切换毛孩</span>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className={`inline-flex items-center gap-1 min-h-[36px] px-3 rounded-full text-xs font-semibold cursor-pointer ${focusRing}`}
                          style={{
                            backgroundColor: 'var(--vp-accent-soft)',
                            color: 'var(--vp-accent)',
                          }}
                        >
                          <Plus className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                          上传新照片
                        </button>
                      </div>

                      <div className="space-y-2">
                        {savedTwins.map((item) => {
                          const isCurrent = item.id === activeProfile.id;
                          return (
                            <div
                              key={item.id}
                              className="flex items-center gap-2.5 p-2 rounded-xl border"
                              style={{
                                backgroundColor: isCurrent
                                  ? 'var(--vp-accent-soft)'
                                  : 'var(--vp-bg)',
                                borderColor: isCurrent ? 'var(--vp-accent)' : 'var(--vp-border)',
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => handleOpenSavedTwin(item)}
                                className={`flex-1 min-w-0 flex items-center gap-2.5 text-left min-h-[44px] rounded-lg cursor-pointer ${focusRing}`}
                              >
                                <img
                                  src={item.thumbnailDataUrl}
                                  alt={item.name}
                                  className="w-10 h-10 rounded-lg object-contain shrink-0 border"
                                  style={{
                                    backgroundColor: 'var(--vp-surface)',
                                    borderColor: 'var(--vp-border)',
                                  }}
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold truncate">{item.name}</div>
                                  <div
                                    className="text-[11px] tabular-nums"
                                    style={{ color: 'var(--vp-ink-secondary)' }}
                                  >
                                    已撸 {item.petCount} 次
                                  </div>
                                </div>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteSavedTwin(item.id)}
                                aria-label={`删除 ${item.name}`}
                                className={`min-w-[44px] min-h-[44px] rounded-lg inline-flex items-center justify-center cursor-pointer hover:text-red-600 ${focusRing}`}
                                style={{ color: 'var(--vp-ink-secondary)' }}
                              >
                                <Trash2 className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </section>
            </aside>
          </div>
        )}
      </main>

      {/* Accessible Live Toast */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-full text-xs sm:text-sm font-medium border backdrop-blur-md"
          style={{
            backgroundColor: 'var(--vp-ink)',
            color: 'var(--vp-bg)',
            borderColor: 'var(--vp-border-strong)',
            boxShadow: 'var(--vp-shadow-dock)',
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
