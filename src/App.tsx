import {
  ArrowDown,
  ArrowUp,
  BookmarkPlus,
  Check,
  Crosshair,
  Eye,
  EyeOff,
  FileUp,
  Layers,
  Pause,
  Play,
  Redo2,
  RotateCcw,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimationSimView } from './components/AnimationSimView';
import { ExpressionControls } from './components/ExpressionControls';
import { ExpressionMatrixView } from './components/ExpressionMatrixView';
import { MouthActionView } from './components/MouthActionView';
import { PoseExportView } from './components/PoseExportView';
import { mirrorPivotX, PoseInspector } from './components/PoseInspector';
import { PsdImporterView } from './components/PsdImporterView';
import {
  SceneDirectorView,
  type SceneGestureCommitSignal,
  type SceneGestureEditRequest,
} from './components/SceneDirectorView';
import {
  BODY_SLOT_META,
  DEFAULT_EXPRESSION,
  DEFAULT_POSE_PROFILE,
  getHeadAxisKeys,
  getProfileMapKey,
  HEAD_ANGLE_LABELS,
  HEAD_SLOT_META,
  k,
  neutralHeadMap,
  RIG_CONSTANTS,
} from './rig/defaultProfiles';
import { evaluateBodySlot, evaluateHeadSlot } from './rig/interpolation';
import { type PsdImportResult } from './rig/psdImporter';
import {
  findSlotAtCssPoint,
  getEffectiveHeadZOrder,
  paintRigStage,
  type RenderResult,
} from './rig/renderer';
import { loadDefaultArenRig } from './rig/rigLoader';
import {
  suggestFullBodyPose,
  suggestFullHeadPose,
  suggestSingleSlotTransform,
} from './rig/rigSuggestions';
import {
  captureExpressionAsGesture,
  DEFAULT_GESTURES,
  GESTURE_CATEGORIES,
  GESTURE_DYNAMIC_LABELS,
  gestureToExpressionPatch,
  loadGestureLibrary,
  saveGestureLibrary,
  type GestureAction,
  type GestureCategory,
  type GestureEntryDynamic,
} from './rig/sceneDirector';
import type {
  BodySlotId,
  CameraViewId,
  ExpressionState,
  HeadAngle,
  HeadSlotId,
  KeyExtreme,
  LayerKeyTransform,
  MouthChartId,
  PoseAxis,
  RigAssetBundle,
  RigPoseProfile,
  RigSlotId,
} from './types/rig';

interface SceneGestureSession {
  gesture: GestureAction;
  sceneName: string;
  targetBeatId?: string;
  isNew: boolean;
  isMasterOverride: boolean;
}

type TopSection = 'studio' | 'matrix' | 'mouth' | 'sims' | 'scene' | 'psd' | 'export';
type InspectorTab = 'poses' | 'expressions' | 'bodyPhysics';

const PROFILE_STORAGE_KEY = 'aren-rig-studio-profile-v1';

const FACE_SUB_SLOTS: HeadSlotId[] = [
  'faceGroup',
  'nose',
  'farEye',
  'nearEye',
  'farBrow',
  'nearBrow',
];

const BODY_OUTLINER_SLOTS: BodySlotId[] = [
  'torso',
  'torsoShadow',
  'armRight',
  'armLeft',
  'legs',
  'neckBody',
];

function loadSavedProfile(): RigPoseProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_POSE_PROFILE;
    const parsed = JSON.parse(raw) as RigPoseProfile;
    if (parsed && parsed.head3qYaw && parsed.headFrontYaw && parsed.bodyPose) {
      return parsed;
    }
  } catch {
    // ignore corrupted storage
  }
  return DEFAULT_POSE_PROFILE;
}

export default function App() {
  const [section, setSection] = useState<TopSection>('studio');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('poses');

  const [bundle, setBundle] = useState<RigAssetBundle | null>(null);
  const [defaultBundle, setDefaultBundle] = useState<RigAssetBundle | null>(null);
  const [loadProgress, setLoadProgress] = useState({ loaded: 0, total: 181 });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastPsdImport, setLastPsdImport] = useState<PsdImportResult | null>(null);

  const [profile, setProfile] = useState<RigPoseProfile>(() => loadSavedProfile());
  const [expressionLibrary, setExpressionLibrary] = useState<GestureAction[]>(loadGestureLibrary);
  const [historyPast, setHistoryPast] = useState<RigPoseProfile[]>([]);
  const [historyFuture, setHistoryFuture] = useState<RigPoseProfile[]>([]);
  const lastCoalesceRef = useRef<{ key: string; ts: number }>({ key: '', ts: 0 });
  const [expr, setExpr] = useState<ExpressionState>(DEFAULT_EXPRESSION);

  // Keyframe editing state
  const [editAxis, setEditAxis] = useState<PoseAxis>('yaw');
  const [editExtreme, setEditExtreme] = useState<KeyExtreme>('plus1');
  const [selectedSlot, setSelectedSlot] = useState<RigSlotId>('frontHair');

  // Stage visual aids
  const [onionSkinZero, setOnionSkinZero] = useState(true);
  const [showGizmo, setShowGizmo] = useState(true);
  const [hideHair, setHideHair] = useState(false);
  const [autoBlink, setAutoBlink] = useState(false);
  const [blinkClosed, setBlinkClosed] = useState(false);
  const [turntablePlaying, setTurntablePlaying] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });

  // Unified Scene-Gesture Editing Session inside Estudio (isolated from ±1 rig keyposes)
  const [sceneGestureSession, setSceneGestureSession] =
    useState<SceneGestureSession | null>(null);
  const [sceneCommitSignal, setSceneCommitSignal] =
    useState<SceneGestureCommitSignal | null>(null);
  const savedStudioSnapshotRef = useRef<{
    expr: ExpressionState;
    inspectorTab: InspectorTab;
  } | null>(null);

  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastRenderRef = useRef<RenderResult>({ slotBoxes: {}, hitOrder: [] });
  const panDragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number } | null>(null);

  // Boot default Aren rig
  useEffect(() => {
    let cancelled = false;
    loadDefaultArenRig((loaded, total) => {
      if (!cancelled) setLoadProgress({ loaded, total });
    })
      .then((loadedBundle) => {
        if (cancelled) return;
        setDefaultBundle(loadedBundle);
        setBundle(loadedBundle);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Error cargando el rig base.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist profile edits locally
  useEffect(() => {
    try {
      localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // ignore quota errors
    }
  }, [profile]);

  // Persist shared Master Expression Library
  useEffect(() => {
    saveGestureLibrary(expressionLibrary);
  }, [expressionLibrary]);

  const handleUpsertLibraryItem = useCallback((item: GestureAction) => {
    setExpressionLibrary((prev) => {
      const exists = prev.some((g) => g.id === item.id);
      return exists ? prev.map((g) => (g.id === item.id ? item : g)) : [...prev, item];
    });
  }, []);

  const handleDuplicateLibraryItem = useCallback((item: GestureAction) => {
    const copy: GestureAction = {
      ...item,
      id: `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: `${item.name} (variante)`,
      isBuiltIn: false,
      patch: {
        ...item.patch,
        reactions: item.patch.reactions ? { ...item.patch.reactions } : undefined,
      },
    };
    setExpressionLibrary((prev) => [...prev, copy]);
    return copy;
  }, []);

  const handleDeleteLibraryItem = useCallback((id: string) => {
    setExpressionLibrary((prev) => prev.filter((g) => g.id !== id || g.isBuiltIn));
  }, []);

  const handleResetDefaultLibrary = useCallback(() => {
    setExpressionLibrary((prev) => {
      const customs = prev.filter((g) => !g.isBuiltIn);
      return [...DEFAULT_GESTURES, ...customs];
    });
  }, []);

  // Random natural blink timer
  useEffect(() => {
    if (!autoBlink) {
      setBlinkClosed(false);
      return;
    }
    let timerId = 0;
    let openTimerId = 0;
    const schedule = () => {
      const waitMs = 2400 + Math.random() * 2600;
      timerId = window.setTimeout(() => {
        setBlinkClosed(true);
        openTimerId = window.setTimeout(() => {
          setBlinkClosed(false);
          schedule();
        }, 120);
      }, waitMs);
    };
    schedule();
    return () => {
      window.clearTimeout(timerId);
      window.clearTimeout(openTimerId);
    };
  }, [autoBlink]);

  // Turntable playback loop (-1 -> 0 -> +1)
  useEffect(() => {
    if (!turntablePlaying) return;
    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = (now - start) / 1000;
      const wave = Math.sin(t * 1.45);
      setExpr((prev) => {
        if (editAxis === 'pitch') return { ...prev, pitch: Number(wave.toFixed(3)) };
        if (editAxis === 'body') return { ...prev, bodyTurn: Number(wave.toFixed(3)) };
        return { ...prev, yaw: Number(wave.toFixed(3)) };
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [turntablePlaying, editAxis]);

  const effectiveExpr = useMemo<ExpressionState>(() => {
    if (!blinkClosed) return expr;
    return { ...expr, eyeR: 'Closed', eyeL: 'Closed' };
  }, [expr, blinkClosed]);

  // Paint canvas whenever state/profile/view updates
  const redrawStage = useCallback(() => {
    const cv = stageCanvasRef.current;
    if (!cv || !bundle) return;
    lastRenderRef.current = paintRigStage(cv, bundle, effectiveExpr, profile, {
      view: effectiveExpr.view,
      zoomMultiplier: zoom,
      panX: pan.x,
      panY: pan.y,
      onionSkinZero: sceneGestureSession ? false : onionSkinZero,
      showGizmo: sceneGestureSession ? false : showGizmo,
      selectedSlot: sceneGestureSession ? undefined : selectedSlot,
      hideHair,
    });
  }, [
    bundle,
    effectiveExpr,
    profile,
    zoom,
    pan,
    onionSkinZero,
    showGizmo,
    selectedSlot,
    hideHair,
    sceneGestureSession,
  ]);

  useEffect(() => {
    if (section !== 'studio') return;
    redrawStage();
  }, [section, redrawStage]);

  // ResizeObserver for crisp stage rendering
  useEffect(() => {
    const cv = stageCanvasRef.current;
    if (!cv || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => redrawStage());
    obs.observe(cv);
    return () => obs.disconnect();
  }, [redrawStage]);

  const commitProfileChange = useCallback(
    (updater: (prev: RigPoseProfile) => RigPoseProfile, coalesceKey?: string) => {
      const now = Date.now();
      const shouldCoalesce =
        Boolean(coalesceKey) &&
        lastCoalesceRef.current.key === coalesceKey &&
        now - lastCoalesceRef.current.ts < 450;

      lastCoalesceRef.current = { key: coalesceKey || '', ts: now };

      setProfile((prev) => {
        const next = updater(prev);
        if (!shouldCoalesce) {
          setHistoryPast((past) => [...past.slice(-59), prev]);
          setHistoryFuture([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setHistoryPast((past) => {
      if (past.length === 0) return past;
      const previous = past[past.length - 1];
      setProfile((cur) => {
        setHistoryFuture((fut) => [cur, ...fut.slice(0, 59)]);
        return previous;
      });
      lastCoalesceRef.current = { key: '', ts: 0 };
      return past.slice(0, -1);
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryFuture((fut) => {
      if (fut.length === 0) return fut;
      const next = fut[0];
      setProfile((cur) => {
        setHistoryPast((past) => [...past.slice(-59), cur]);
        return next;
      });
      lastCoalesceRef.current = { key: '', ts: 0 };
      return fut.slice(1);
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        const inputType = (target as HTMLInputElement).type;
        if (inputType !== 'range') return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const updateExpr = useCallback((patch: Partial<ExpressionState>) => {
    setExpr((prev) => ({ ...prev, ...patch }));
    if (patch.mouthMode && patch.mouthMode !== 'rest') {
      const chosenChart = patch.mouthMode;
      setSceneGestureSession((prev) =>
        prev
          ? {
              ...prev,
              gesture: {
                ...prev.gesture,
                patch: { ...prev.gesture.patch, mouthChart: chosenChart },
              },
            }
          : null
      );
    }
  }, []);

  const restoreStudioAfterSceneEdit = useCallback(() => {
    setTurntablePlaying(false);
    const snap = savedStudioSnapshotRef.current;
    if (snap) {
      setExpr(snap.expr);
      setInspectorTab(snap.inspectorTab);
      savedStudioSnapshotRef.current = null;
    }
    setSceneGestureSession(null);
  }, []);

  const navigateSection = useCallback(
    (nextSection: TopSection) => {
      if (sceneGestureSession && nextSection !== 'studio') {
        restoreStudioAfterSceneEdit();
      }
      setSection(nextSection);
    },
    [sceneGestureSession, restoreStudioAfterSceneEdit]
  );

  const handleStartSceneGestureEdit = useCallback(
    (req: SceneGestureEditRequest) => {
      setTurntablePlaying(false);
      if (!savedStudioSnapshotRef.current) {
        savedStudioSnapshotRef.current = { expr, inspectorTab };
      }
      const patch = gestureToExpressionPatch(req.gesture, bundle?.capabilities);
      setExpr({
        ...DEFAULT_EXPRESSION,
        ...patch,
        ang: req.previewAng,
        flipX: req.previewFlipX,
        preserveMoleSide: true,
        view: req.previewFraming || 'bust',
      });
      setSceneGestureSession({
        gesture: req.gesture,
        sceneName: req.sceneName,
        targetBeatId: req.targetBeatId,
        isNew: req.isNew,
        isMasterOverride: req.isMasterOverride,
      });
      setInspectorTab((cur) => (cur === 'bodyPhysics' ? 'bodyPhysics' : 'expressions'));
      setSection('studio');
    },
    [expr, inspectorTab, bundle?.capabilities]
  );

  const handleCancelSceneGestureEdit = useCallback(() => {
    restoreStudioAfterSceneEdit();
    setSection('scene');
  }, [restoreStudioAfterSceneEdit]);

  const handleCommitSceneGestureEdit = useCallback(
    (mode: 'save_scene' | 'save_library') => {
      if (!sceneGestureSession) return;
      const g = sceneGestureSession.gesture;
      const finalMouthChart =
        expr.mouthMode !== 'rest' ? expr.mouthMode : g.patch.mouthChart;
      const finalId =
        mode === 'save_library' && g.id.startsWith('scene_')
          ? `custom_${Date.now()}`
          : g.id;
      const savedGesture = captureExpressionAsGesture(expr, g.name, g.category, {
        id: finalId,
        isBuiltIn: mode === 'save_library' ? g.isBuiltIn : false,
        description: g.description,
        entryDynamic: g.entryDynamic,
        entryFrames: g.entryFrames,
        mouthChart: finalMouthChart,
      });
      if (mode === 'save_library') {
        handleUpsertLibraryItem(savedGesture);
      }
      setSceneCommitSignal({
        nonce: Date.now(),
        action: mode,
        gesture: savedGesture,
        targetBeatId: sceneGestureSession.targetBeatId,
      });
      restoreStudioAfterSceneEdit();
      setSection('scene');
    },
    [sceneGestureSession, expr, handleUpsertLibraryItem, restoreStudioAfterSceneEdit]
  );

  const handleRevertSceneGestureEdit = useCallback(() => {
    if (!sceneGestureSession) return;
    setSceneCommitSignal({
      nonce: Date.now(),
      action: 'revert',
      gesture: sceneGestureSession.gesture,
      targetBeatId: sceneGestureSession.targetBeatId,
    });
    restoreStudioAfterSceneEdit();
    setSection('scene');
  }, [sceneGestureSession, restoreStudioAfterSceneEdit]);

  const handleAxisChange = (nextAxis: PoseAxis) => {
    setEditAxis(nextAxis);
    if (nextAxis === 'body' && !(selectedSlot in BODY_SLOT_META)) {
      setSelectedSlot('torso');
    } else if (nextAxis !== 'body' && !(selectedSlot in HEAD_SLOT_META)) {
      setSelectedSlot('frontHair');
    }
  };

  const snapToKeyExtreme = (axis: PoseAxis, extreme: KeyExtreme) => {
    setTurntablePlaying(false);
    setEditAxis(axis);
    setEditExtreme(extreme);
    const val = extreme === 'plus1' ? 1 : -1;
    if (axis === 'yaw') updateExpr({ yaw: val });
    else if (axis === 'pitch') updateExpr({ pitch: val });
    else updateExpr({ bodyTurn: val });
  };

  const handleSelectSlot = (slot: RigSlotId) => {
    setSelectedSlot(slot);
    if (slot in BODY_SLOT_META) {
      setEditAxis('body');
    } else if (editAxis === 'body') {
      setEditAxis('yaw');
    }
  };

  const handleUpdateTransform = (
    axis: PoseAxis,
    extreme: KeyExtreme,
    slot: RigSlotId,
    patch: Partial<LayerKeyTransform>,
    coalesce = true
  ) => {
    // Snap preview to the edited extreme if currently near 0 so user sees live sculpting immediately
    const curAxisVal =
      axis === 'yaw' ? expr.yaw : axis === 'pitch' ? expr.pitch : expr.bodyTurn;
    const targetSign = extreme === 'plus1' ? 1 : -1;
    if (Math.abs(curAxisVal) < 0.05 || Math.sign(curAxisVal) !== targetSign) {
      setTurntablePlaying(false);
      if (axis === 'yaw') updateExpr({ yaw: targetSign });
      else if (axis === 'pitch') updateExpr({ pitch: targetSign });
      else updateExpr({ bodyTurn: targetSign });
    }

    const coalesceKey = coalesce ? `${expr.ang}:${axis}:${extreme}:${slot}` : undefined;

    commitProfileChange((prev) => {
      const next = { ...prev, updatedAt: new Date().toISOString() };
      if (axis === 'body') {
        const bSlot = slot as BodySlotId;
        next.bodyPose = {
          ...prev.bodyPose,
          [extreme]: {
            ...prev.bodyPose[extreme],
            [bSlot]: { ...prev.bodyPose[extreme][bSlot], ...patch },
          },
        };
        return next;
      }

      const hSlot = slot as HeadSlotId;
      const mapKey = getProfileMapKey(expr.ang, axis);
      const curMap = prev[mapKey] || {
        minus1: neutralHeadMap(),
        plus1: neutralHeadMap(),
      };

      next[mapKey] = {
        ...curMap,
        [extreme]: {
          ...curMap[extreme],
          [hSlot]: { ...curMap[extreme][hSlot], ...patch },
        },
      };
      return next;
    }, coalesceKey);
  };

  const handleMirrorToOpposite = (
    axis: PoseAxis,
    fromExtreme: KeyExtreme,
    slot: RigSlotId
  ) => {
    const toExtreme: KeyExtreme = fromExtreme === 'plus1' ? 'minus1' : 'plus1';
    commitProfileChange((prev) => {
      const next = { ...prev, updatedAt: new Date().toISOString() };
      if (axis === 'body') {
        const src = prev.bodyPose[fromExtreme][slot as BodySlotId];
        next.bodyPose = {
          ...prev.bodyPose,
          [toExtreme]: {
            ...prev.bodyPose[toExtreme],
            [slot]: {
              ...src,
              dx: -src.dx,
              rotation: -src.rotation,
              pivot9: mirrorPivotX(src.pivot9),
            },
          },
        };
        return next;
      }

      const mapKey = getProfileMapKey(expr.ang, axis);
      const curMap = prev[mapKey] || {
        minus1: neutralHeadMap(),
        plus1: neutralHeadMap(),
      };
      const src = curMap[fromExtreme][slot as HeadSlotId];
      next[mapKey] = {
        ...curMap,
        [toExtreme]: {
          ...curMap[toExtreme],
          [slot]: {
            ...src,
            dx: axis === 'yaw' ? -src.dx : src.dx,
            dy: axis === 'pitch' ? -src.dy : src.dy,
            rotation: axis === 'yaw' ? -src.rotation : src.rotation,
            pivot9: axis === 'yaw' ? mirrorPivotX(src.pivot9) : src.pivot9,
          },
        },
      };
      return next;
    });
  };

  const handleSuggestLayer = (axis: PoseAxis, extreme: KeyExtreme, slot: RigSlotId) => {
    if (!bundle) return;
    const suggested = suggestSingleSlotTransform(bundle, expr.ang, axis, extreme, slot);
    handleUpdateTransform(axis, extreme, slot, suggested, false);
  };

  const handleSuggestFullPose = (axis: PoseAxis, extreme: KeyExtreme) => {
    if (!bundle) return;
    snapToKeyExtreme(axis, extreme);
    commitProfileChange((prev) => {
      const next = { ...prev, updatedAt: new Date().toISOString() };
      if (axis === 'body') {
        next.bodyPose = {
          ...prev.bodyPose,
          [extreme]: suggestFullBodyPose(bundle, extreme),
        };
        return next;
      }
      const mapKey = getProfileMapKey(expr.ang, axis);
      const curMap = prev[mapKey] || {
        minus1: neutralHeadMap(),
        plus1: neutralHeadMap(),
      };
      next[mapKey] = {
        ...curMap,
        [extreme]: suggestFullHeadPose(bundle, expr.ang, axis, extreme),
      };
      return next;
    });
  };

  const handleResetSlot = (axis: PoseAxis, extreme: KeyExtreme, slot: RigSlotId) => {
    handleUpdateTransform(axis, extreme, slot, k(0, 0), false);
  };

  const handleNudgeLayerZ = (slot: RigSlotId, delta: number) => {
    commitProfileChange((prev) => {
      const curAngMap = prev.zOverrides?.[expr.ang] || {};
      const curVal = curAngMap[slot] ?? 0;
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        zOverrides: {
          ...prev.zOverrides,
          [expr.ang]: {
            ...curAngMap,
            [slot]: curVal + delta,
          },
        },
      };
    });
  };

  const handleResetZOverrides = () => {
    commitProfileChange((prev) => {
      const nextOverrides = { ...(prev.zOverrides || {}) };
      delete nextOverrides[expr.ang];
      return {
        ...prev,
        updatedAt: new Date().toISOString(),
        zOverrides: nextOverrides,
      };
    });
  };

  const availableAngles = useMemo<HeadAngle[]>(() => {
    const list: HeadAngle[] = ['q3', 'fr'];
    if (bundle?.capabilities.hasProfile) list.push('profile');
    if (bundle?.capabilities.hasBack34) list.push('back34');
    if (bundle?.capabilities.hasBack0) list.push('back0');
    return list;
  }, [bundle]);

  const effectiveHeadStackTopFirst = useMemo(() => {
    if (!bundle) return [];
    return [...getEffectiveHeadZOrder(bundle, profile, expr.ang)].reverse();
  }, [bundle, profile, expr.ang]);

  const hasZOverridesForAng = useMemo(
    () =>
      Object.values(profile.zOverrides?.[expr.ang] || {}).some((v) => v !== undefined && v !== 0),
    [profile.zOverrides, expr.ang]
  );

  const handleRandomizeExpr = () => {
    const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
    const armsR = bundle?.capabilities.armPosesRight.map((a) => a.id) ?? [
      'B.rest',
      'B.palm',
      'B.point',
      'F.rest',
      'F.palm',
      'F.waist',
    ];
    const armsL = bundle?.capabilities.armPosesLeft.map((a) => a.id) ?? [
      'B.rest',
      'B.palm',
      'B.point',
      'F.rest',
      'F.palm',
      'F.waist',
    ];
    const useRest = Math.random() < 0.5;
    updateExpr({
      eyeR: pick(RIG_CONSTANTS.eyes),
      eyeL: pick(RIG_CONSTANTS.eyes),
      browR: pick(RIG_CONSTANTS.brows),
      browL: pick(RIG_CONSTANTS.brows),
      browRy: Math.round(Math.random() * 14 - 7),
      browLy: Math.round(Math.random() * 14 - 7),
      browRr: Math.round(Math.random() * 24 - 12),
      browLr: Math.round(Math.random() * 24 - 12),
      gx: Math.round(Math.random() * 10 - 5),
      gy: Math.round(Math.random() * 6 - 3),
      tears: pick(['none', 'none', 'none', 'small', 'big']),
      armR: pick(armsR),
      armL: pick(armsL),
      mouthMode: useRest ? 'rest' : pick(['Neutral', 'Smirk']),
      rest: pick(RIG_CONSTANTS.restingMouths),
      letter: pick(RIG_CONSTANTS.letters),
    });
  };

  // Current active layer summary for outliner & stage bar
  const activeSlotInfo = useMemo(() => {
    if (selectedSlot in BODY_SLOT_META) {
      const ev = evaluateBodySlot(
        selectedSlot as BodySlotId,
        expr.bodyTurn,
        profile.bodyPose
      );
      return {
        label: BODY_SLOT_META[selectedSlot as BodySlotId].label,
        ...ev,
      };
    }
    const yawKeys = getHeadAxisKeys(profile, expr.ang, 'yaw');
    const pitchKeys = getHeadAxisKeys(profile, expr.ang, 'pitch');
    const ev = evaluateHeadSlot(
      selectedSlot as HeadSlotId,
      expr.yaw,
      expr.pitch,
      yawKeys,
      pitchKeys
    );
    return {
      label: HEAD_SLOT_META[selectedSlot as HeadSlotId].label,
      ...ev,
    };
  }, [selectedSlot, expr.ang, expr.yaw, expr.pitch, expr.bodyTurn, profile]);

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (e.button === 1 || e.shiftKey || e.altKey) {
      panDragRef.current = {
        active: true,
        startX: e.clientX,
        startY: e.clientY,
        origX: pan.x,
        origY: pan.y,
      };
      return;
    }
    if (sceneGestureSession) return;
    const cv = stageCanvasRef.current;
    if (!cv) return;
    const hit = findSlotAtCssPoint(
      cv,
      e.clientX,
      e.clientY,
      lastRenderRef.current,
      expr.view,
      zoom,
      pan.x,
      pan.y
    );
    if (hit) {
      handleSelectSlot(hit);
    }
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!panDragRef.current?.active) return;
    const dx = e.clientX - panDragRef.current.startX;
    const dy = e.clientY - panDragRef.current.startY;
    setPan({
      x: panDragRef.current.origX + dx / zoom,
      y: panDragRef.current.origY + dy / zoom,
    });
  };

  const handleCanvasMouseUp = () => {
    if (panDragRef.current) panDragRef.current.active = false;
  };

  const handleCanvasWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.12 : 0.9;
    setZoom((z) => Math.max(0.5, Math.min(4, Number((z * factor).toFixed(2)))));
  };

  return (
    <div className="min-h-screen h-screen flex flex-col bg-[#0F172A] text-slate-100 overflow-hidden">
      {/* Top Navigation Bar — Strict 3-Zone Contract */}
      <header className="h-14 shrink-0 px-6 border-b border-slate-800/90 bg-[#0F172A] flex items-center justify-between gap-8">
        <button
          type="button"
          onClick={() => navigateSection('studio')}
          className="font-display text-base font-bold tracking-tight text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          Aren Rig Studio
        </button>

        <nav className="hidden md:flex items-center gap-6 text-xs font-medium">
          {(
            [
              ['studio', 'Estudio'],
              ['matrix', 'Expresiones'],
              ['mouth', 'Boca en Acción'],
              ['sims', 'Simulaciones'],
              ['scene', 'Escenas'],
              ['psd', 'Importar PSD'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => navigateSection(id)}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                section === id
                  ? 'text-white border-blue-500'
                  : 'text-slate-400 hover:text-slate-100 border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => navigateSection('export')}
            className="px-4 py-2 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Exportar Pose JSON
          </button>
        </div>
      </header>

      {bundle && (
        <main className={section === 'scene' ? 'flex-1 overflow-y-auto studio-scroll' : 'hidden'}>
          <SceneDirectorView
            bundle={bundle}
            profile={profile}
            studioExpr={expr}
            library={expressionLibrary}
            onEditGestureInStudio={handleStartSceneGestureEdit}
            pendingGestureCommit={sceneCommitSignal}
          />
        </main>
      )}

      {!bundle ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          {loadError ? (
            <div className="max-w-md space-y-2">
              <p className="text-sm font-medium text-red-300">{loadError}</p>
            </div>
          ) : (
            <div className="w-72 space-y-3">
              <div className="text-sm font-medium text-slate-200">
                Cargando capas del rig Aren…
              </div>
              <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-500 transition-all duration-150"
                  style={{
                    width: `${Math.round(
                      (loadProgress.loaded / Math.max(1, loadProgress.total)) * 100
                    )}%`,
                  }}
                />
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-400">
                {loadProgress.loaded} / {loadProgress.total} recursos
              </div>
            </div>
          )}
        </div>
      ) : section === 'scene' ? null : section === 'matrix' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <ExpressionMatrixView
            bundle={bundle}
            profile={profile}
            currentExpr={expr}
            expressionLibrary={expressionLibrary}
            onSelectPatch={(patch) => {
              updateExpr(patch);
              setSection('studio');
            }}
            onOpenLibraryItemInStudio={(item) => {
              updateExpr(gestureToExpressionPatch(item, bundle.capabilities));
              setSection('studio');
              setInspectorTab('expressions');
            }}
            onUpsertLibraryItem={handleUpsertLibraryItem}
            onDuplicateLibraryItem={handleDuplicateLibraryItem}
            onDeleteLibraryItem={handleDeleteLibraryItem}
            onResetDefaultLibrary={handleResetDefaultLibrary}
          />
        </main>
      ) : section === 'mouth' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <MouthActionView
            bundle={bundle}
            profile={profile}
            ang={expr.ang}
            onChangeAngle={(ang) => updateExpr({ ang })}
          />
        </main>
      ) : section === 'sims' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <AnimationSimView bundle={bundle} profile={profile} baseExpr={expr} />
        </main>
      ) : section === 'psd' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <PsdImporterView
            bundle={bundle}
            defaultBundle={defaultBundle}
            lastImport={lastPsdImport}
            onImportComplete={(res) => {
              setBundle(res.bundle);
              setLastPsdImport(res);
              setExpr((prev) => {
                const caps = res.bundle.capabilities;
                const angOk =
                  prev.ang === 'q3' ||
                  prev.ang === 'fr' ||
                  (prev.ang === 'profile' && caps.hasProfile) ||
                  (prev.ang === 'back34' && caps.hasBack34) ||
                  (prev.ang === 'back0' && caps.hasBack0);
                const armROk = caps.armPosesRight.some((a) => a.id === prev.armR);
                const armLOk = caps.armPosesLeft.some((a) => a.id === prev.armL);
                return {
                  ...prev,
                  ang: angOk ? prev.ang : 'q3',
                  armR: armROk ? prev.armR : 'B.point',
                  armL: armLOk ? prev.armL : 'F.palm',
                };
              });
            }}
            onUpdateSlotMap={(rebuilt) => setBundle(rebuilt)}
            onRestoreDefaultAren={() => {
              if (defaultBundle) {
                setBundle(defaultBundle);
                setLastPsdImport(null);
                setExpr((prev) => ({
                  ...prev,
                  ang: prev.ang === 'fr' ? 'fr' : 'q3',
                }));
              }
            }}
            onReturnToStudio={() => setSection('studio')}
          />
        </main>
      ) : section === 'export' ? (
        <main className="flex-1 overflow-y-auto studio-scroll">
          <PoseExportView
            bundle={bundle}
            profile={profile}
            expr={expr}
            onImportProfileJson={(imported) => {
              commitProfileChange(() => imported);
              setSection('studio');
            }}
          />
        </main>
      ) : (
        /* 3-Column Rig Studio Workspace */
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left Outliner */}
          <aside className="w-[272px] shrink-0 bg-[#141C2B] border-r border-slate-800/90 flex flex-col min-h-0">
            {sceneGestureSession ? (
              <div className="flex-1 overflow-y-auto studio-scroll p-3.5 space-y-4">
                <div className="pb-3 border-b border-slate-800/80 space-y-1">
                  <div className="text-[11px] font-medium text-blue-300">
                    Apartado de Actuación en Escena
                  </div>
                  <div className="text-sm font-semibold text-slate-100 truncate">
                    {sceneGestureSession.gesture.name || 'Actuación sin título'}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Escena: {sceneGestureSession.sceneName} · Poses clave ±1 protegidas
                  </div>
                </div>

                <div className="space-y-3">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Nombre de la Actuación</span>
                    <input
                      type="text"
                      value={sceneGestureSession.gesture.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSceneGestureSession((prev) =>
                          prev
                            ? { ...prev, gesture: { ...prev.gesture, name: val } }
                            : null
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Categoría</span>
                    <select
                      value={sceneGestureSession.gesture.category}
                      onChange={(e) => {
                        const val = e.target.value as GestureCategory;
                        setSceneGestureSession((prev) =>
                          prev
                            ? { ...prev, gesture: { ...prev.gesture, category: val } }
                            : null
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {GESTURE_CATEGORIES.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Dinámica de entrada</span>
                    <select
                      value={sceneGestureSession.gesture.entryDynamic}
                      onChange={(e) => {
                        const val = e.target.value as GestureEntryDynamic;
                        setSceneGestureSession((prev) =>
                          prev
                            ? { ...prev, gesture: { ...prev.gesture, entryDynamic: val } }
                            : null
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {(Object.keys(GESTURE_DYNAMIC_LABELS) as GestureEntryDynamic[]).map(
                        (d) => (
                          <option key={d} value={d}>
                            {GESTURE_DYNAMIC_LABELS[d]}
                          </option>
                        )
                      )}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Mouth Chart al hablar</span>
                    <select
                      value={sceneGestureSession.gesture.patch.mouthChart}
                      onChange={(e) => {
                        const val = e.target.value as MouthChartId;
                        setSceneGestureSession((prev) =>
                          prev
                            ? {
                                ...prev,
                                gesture: {
                                  ...prev.gesture,
                                  patch: { ...prev.gesture.patch, mouthChart: val },
                                },
                              }
                            : null
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100"
                    >
                      {bundle.capabilities.mouthCharts.map((mc) => (
                        <option key={mc} value={mc}>
                          {mc}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-400">Notas del gesto</span>
                    <textarea
                      rows={2}
                      value={sceneGestureSession.gesture.description}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSceneGestureSession((prev) =>
                          prev
                            ? { ...prev, gesture: { ...prev.gesture, description: val } }
                            : null
                        );
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700 rounded text-slate-100 resize-none"
                    />
                  </label>
                </div>

                <div className="pt-3 border-t border-slate-800/80 space-y-2">
                  <div className="text-[11px] text-slate-400">
                    Vista de Previsualización (el gesto es independiente de la vista)
                  </div>
                  <div
                    className={`grid gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-md ${
                      availableAngles.length <= 2 ? 'grid-cols-2' : 'grid-cols-3'
                    }`}
                  >
                    {availableAngles.map((angOption) => (
                      <button
                        key={angOption}
                        type="button"
                        onClick={() => updateExpr({ ang: angOption })}
                        className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer truncate ${
                          expr.ang === angOption
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {HEAD_ANGLE_LABELS[angOption]}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-slate-800 bg-[#0F172A] text-xs text-slate-300 cursor-pointer">
                    <span>Espejo Horizontal (3/4 Inv.)</span>
                    <input
                      type="checkbox"
                      checked={Boolean(expr.flipX)}
                      onChange={(e) => updateExpr({ flipX: e.target.checked })}
                      className="accent-blue-500"
                    />
                  </label>
                </div>

                {sceneGestureSession.isMasterOverride && (
                  <button
                    type="button"
                    onClick={handleRevertSceneGestureEdit}
                    className="w-full py-1.5 px-2.5 text-xs rounded border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 cursor-pointer"
                  >
                    Restaurar original de Biblioteca
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="p-3 border-b border-slate-800/80 space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>Vista de Cabeza</span>
                    <span className="font-mono tabular-nums text-[11px] text-slate-500">
                      {bundle.isPsd ? 'PSD' : 'Aren Base'}
                    </span>
                  </div>
                  <div
                    className={`grid gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-md ${
                      availableAngles.length <= 2 ? 'grid-cols-2' : 'grid-cols-3'
                    }`}
                  >
                    {availableAngles.map((angOption) => (
                      <button
                        key={angOption}
                        type="button"
                        onClick={() =>
                          updateExpr({
                            ang: angOption,
                            yaw: 0,
                            tsh: null,
                            ...(angOption === 'fr'
                              ? { armR: 'B.rest', armL: 'B.rest' }
                              : angOption === 'q3'
                                ? { armR: 'B.point', armL: 'F.palm' }
                                : {}),
                          })
                        }
                        className={`py-1.5 px-1 text-[11px] font-medium rounded transition-colors cursor-pointer truncate ${
                          expr.ang === angOption
                            ? 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {HEAD_ANGLE_LABELS[angOption]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-4">
                  <div className="space-y-1">
                    <div className="px-2 flex items-center justify-between text-[11px] font-medium text-slate-400">
                      <span>Jerarquía Z · Cabeza</span>
                      {hasZOverridesForAng ? (
                        <button
                          type="button"
                          onClick={handleResetZOverrides}
                          className="text-[10px] text-amber-400 hover:text-amber-300 cursor-pointer"
                          title="Restaurar orden natural del PSD"
                        >
                          Z Auto
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-500">Orden PSD</span>
                      )}
                    </div>

                {effectiveHeadStackTopFirst.map((dSlot) => {
                  const yawKeys = getHeadAxisKeys(profile, expr.ang, 'yaw');
                  const pitchKeys = getHeadAxisKeys(profile, expr.ang, 'pitch');

                  if (dSlot === 'faceBlock') {
                    return (
                      <div key="faceBlock" className="pt-1 pb-1 space-y-0.5">
                        <div className="px-2 py-0.5 text-[10px] font-medium text-slate-500">
                          Rasgos Faciales
                        </div>
                        {FACE_SUB_SLOTS.map((slot) => {
                          const isSel = selectedSlot === slot;
                          const ev = evaluateHeadSlot(
                            slot,
                            expr.yaw,
                            expr.pitch,
                            yawKeys,
                            pitchKeys
                          );
                          const changed =
                            Math.abs(ev.dx) > 0.2 ||
                            Math.abs(ev.dy) > 0.2 ||
                            Math.abs(ev.scaleX - 1) > 0.004;

                          return (
                            <button
                              key={slot}
                              type="button"
                              onClick={() => {
                                handleSelectSlot(slot);
                                setInspectorTab('poses');
                              }}
                              className={`w-full flex items-center justify-between gap-2 pl-3 pr-2 py-1 rounded text-xs transition-colors cursor-pointer ${
                                isSel
                                  ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                                  : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <span className="truncate">
                                {HEAD_SLOT_META[slot].label.split(' (')[0]}
                              </span>
                              {changed && (
                                <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                                  {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                                  {Math.abs(ev.scaleX - 1) > 0.004
                                    ? ` · ${Math.round(ev.scaleX * 100)}%`
                                    : ''}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    );
                  }

                  const slot = dSlot as HeadSlotId;
                  const isSel = selectedSlot === slot;
                  const ev = evaluateHeadSlot(slot, expr.yaw, expr.pitch, yawKeys, pitchKeys);
                  const changed =
                    Math.abs(ev.dx) > 0.2 ||
                    Math.abs(ev.dy) > 0.2 ||
                    Math.abs(ev.scaleX - 1) > 0.004;
                  const zOffset = profile.zOverrides?.[expr.ang]?.[slot] ?? 0;

                  return (
                    <div
                      key={slot}
                      className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded text-xs transition-colors ${
                        isSel
                          ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                          : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectSlot(slot);
                          setInspectorTab('poses');
                        }}
                        className="flex-1 min-w-0 flex items-center justify-between gap-1 text-left cursor-pointer"
                      >
                        <span className="truncate">
                          {HEAD_SLOT_META[slot].label.split(' (')[0]}
                        </span>
                        <span className="flex items-center gap-1 shrink-0">
                          {zOffset !== 0 && (
                            <span className="text-[10px] font-mono tabular-nums text-amber-400">
                              Z{zOffset > 0 ? `+${zOffset}` : zOffset}
                            </span>
                          )}
                          {changed && (
                            <span className="text-[10px] font-mono tabular-nums text-slate-400">
                              {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                              {Math.abs(ev.scaleX - 1) > 0.004
                                ? ` · ${Math.round(ev.scaleX * 100)}%`
                                : ''}
                            </span>
                          )}
                        </span>
                      </button>
                      <div className="flex items-center gap-0.5 opacity-60 group-hover:opacity-100 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleNudgeLayerZ(slot, 1)}
                          title="Subir capa en Z (más al frente)"
                          aria-label={`Subir Z de ${HEAD_SLOT_META[slot].label}`}
                          className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleNudgeLayerZ(slot, -1)}
                          title="Bajar capa en Z (más atrás)"
                          aria-label={`Bajar Z de ${HEAD_SLOT_META[slot].label}`}
                          className="p-0.5 rounded hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1 pt-2 border-t border-slate-800/80">
                <div className="px-2 text-[11px] font-medium text-slate-400">Cuerpo</div>
                {BODY_OUTLINER_SLOTS.map((slot) => {
                  const isSel = selectedSlot === slot;
                  const ev = evaluateBodySlot(slot, expr.bodyTurn, profile.bodyPose);
                  const changed =
                    Math.abs(ev.dx) > 0.2 ||
                    Math.abs(ev.dy) > 0.2 ||
                    Math.abs(ev.scaleX - 1) > 0.004;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => {
                        handleSelectSlot(slot);
                        setInspectorTab('poses');
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-xs transition-colors cursor-pointer ${
                        isSel
                          ? 'bg-blue-600/20 text-blue-200 border border-blue-500/40'
                          : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                      }`}
                    >
                      <span className="truncate">
                        {BODY_SLOT_META[slot].label.split(' (')[0]}
                      </span>
                      {changed && (
                        <span className="text-[10px] font-mono tabular-nums text-slate-400 shrink-0">
                          {ev.dx !== 0 ? `${ev.dx > 0 ? '+' : ''}${Math.round(ev.dx)}` : ''}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
                </div>
              </>
            )}
          </aside>

          {/* Center Viewport Stage */}
          <main className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0F172A]">
            {sceneGestureSession && (
              <div className="px-4 py-2 border-b border-blue-500/40 bg-blue-950/45 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-100 truncate">
                    Actuación de Escena: {sceneGestureSession.gesture.name || 'Sin título'}
                  </div>
                  <div className="text-[11px] text-blue-200/80 truncate">
                    Editando solo para «{sceneGestureSession.sceneName}» · Las poses clave ±1 del Estudio no se alteran
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCancelSceneGestureEdit}
                    className="px-2.5 py-1.5 text-xs rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-300 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <X className="w-3.5 h-3.5" />
                    Cancelar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCommitSceneGestureEdit('save_library')}
                    className="px-2.5 py-1.5 text-xs font-medium rounded border border-emerald-500/45 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-100 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <BookmarkPlus className="w-3.5 h-3.5" />
                    Guardar en Biblioteca y Volver
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCommitSceneGestureEdit('save_scene')}
                    className="px-3 py-1.5 text-xs font-medium rounded bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Guardar en Escena y Volver
                  </button>
                </div>
              </div>
            )}

            {/* Workspace Stage Toolbar */}
            <div className="px-4 py-2 border-b border-slate-800/90 bg-[#141C2B]/70 flex flex-wrap items-center justify-between gap-3">
              {/* Camera Encuadre */}
              <div className="flex items-center gap-1 p-0.5 bg-[#0F172A] border border-slate-800 rounded-md">
                {(Object.keys(RIG_CONSTANTS.views) as CameraViewId[]).map((vId) => (
                  <button
                    key={vId}
                    type="button"
                    onClick={() => {
                      updateExpr({ view: vId });
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                    className={`px-2.5 py-1 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                      expr.view === vId
                        ? 'bg-slate-800 text-white font-medium'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {RIG_CONSTANTS.views[vId].label}
                  </button>
                ))}
              </div>

              {/* Overlays & Zoom */}
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOnionSkinZero((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    onionSkinZero
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      : 'border-slate-700/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                  Cebolla 0
                </button>

                <button
                  type="button"
                  onClick={() => setShowGizmo((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    showGizmo
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-slate-700/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  Pivote
                </button>

                <button
                  type="button"
                  onClick={() => setHideHair((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    hideHair
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-slate-700/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {hideHair ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  Sin pelo
                </button>

                <button
                  type="button"
                  onClick={() => setAutoBlink((v) => !v)}
                  className={`px-2.5 py-1 text-xs rounded border transition-colors cursor-pointer whitespace-nowrap ${
                    autoBlink
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-300'
                      : 'border-slate-700/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Parpadeo
                </button>

                <div className="flex items-center gap-0.5 pl-1 ml-1 border-l border-slate-800">
                  <button
                    type="button"
                    disabled={historyPast.length === 0}
                    onClick={handleUndo}
                    title="Deshacer (Ctrl+Z)"
                    aria-label="Deshacer"
                    className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={historyFuture.length === 0}
                    onClick={handleRedo}
                    title="Rehacer (Ctrl+Shift+Z)"
                    aria-label="Rehacer"
                    className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1 pl-1 ml-1 border-l border-slate-800">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                    aria-label="Alejar"
                    className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[11px] font-mono tabular-nums text-slate-300 w-10 text-center">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoom((z) => Math.min(4, Number((z + 0.15).toFixed(2))))}
                    aria-label="Acercar"
                    className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setZoom(1);
                        setPan({ x: 0, y: 0 });
                      }}
                      title="Restablecer cámara"
                      className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSection('psd')}
                  className="flex items-center gap-1.5 px-2.5 py-1 text-xs rounded border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-slate-200 transition-colors cursor-pointer whitespace-nowrap ml-1"
                >
                  <FileUp className="w-3.5 h-3.5 text-blue-400" />
                  Actualizar PSD
                </button>
              </div>
            </div>

            {/* Canvas Stage */}
            <div className="relative flex-1 min-h-0 stage-checker overflow-hidden">
              <canvas
                ref={stageCanvasRef}
                onMouseDown={handleCanvasMouseDown}
                onMouseMove={handleCanvasMouseMove}
                onMouseUp={handleCanvasMouseUp}
                onMouseLeave={handleCanvasMouseUp}
                onWheel={handleCanvasWheel}
                className="w-full h-full block cursor-crosshair"
              />

              {/* Quiet Unboxed Active Layer Readout */}
              {!sceneGestureSession ? (
                <div className="pointer-events-none absolute top-3 left-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-300 bg-[#0F172A]/80 backdrop-blur-sm px-2.5 py-1 rounded border border-slate-800/80">
                  <span className="font-medium text-slate-100">{activeSlotInfo.label}</span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-300">
                    Pivote: {activeSlotInfo.pivot9}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-blue-300">
                    ΔX {activeSlotInfo.dx >= 0 ? `+${activeSlotInfo.dx.toFixed(1)}` : activeSlotInfo.dx.toFixed(1)}px
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-blue-300">
                    W {(activeSlotInfo.scaleX * 100).toFixed(1)}%
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="font-mono tabular-nums text-slate-300">
                    {activeSlotInfo.rotation.toFixed(1)}°
                  </span>
                </div>
              ) : (
                <div className="pointer-events-none absolute top-3 left-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-200 bg-[#0F172A]/85 backdrop-blur-sm px-2.5 py-1 rounded border border-blue-500/40">
                  <span className="font-medium text-blue-200">
                    {sceneGestureSession.gesture.name || 'Actuación'}
                  </span>
                  <span aria-hidden="true" className="text-slate-600">
                    ·
                  </span>
                  <span className="text-slate-300">
                    Previsualizando {HEAD_ANGLE_LABELS[expr.ang]}
                    {expr.flipX ? ' Inv.' : ''}
                  </span>
                </div>
              )}

              <div className="pointer-events-none absolute bottom-2.5 right-3 text-[11px] text-slate-500">
                {sceneGestureSession
                  ? 'Rueda para zoom · Shift + Arrastrar para encuadrar · Ajusta expresión y lenguaje corporal a la derecha'
                  : 'Clic en el personaje para seleccionar capa · Rueda para zoom · Shift + Arrastrar para mover vista'}
              </div>
            </div>

            {/* Bottom Key-Pose Scrubbing & Turntable Bar */}
            <div className="px-4 py-3 border-t border-slate-800/90 bg-[#141C2B] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-xs text-slate-300">
                  <span className="font-medium">
                    {sceneGestureSession
                      ? 'Lenguaje Corporal de la Actuación (Inclinación y Giro del Gesto)'
                      : 'Probador de Interpolación (−1 ↔ 0 ↔ +1)'}
                  </span>
                  <span className="text-slate-500 hidden sm:inline">·</span>
                  <span className="text-[11px] text-slate-400 hidden sm:inline">
                    {HEAD_ANGLE_LABELS[expr.ang]}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTurntablePlaying(false);
                      updateExpr({ yaw: 0, pitch: 0, bodyTurn: 0 });
                    }}
                    className="px-2.5 py-1 text-[11px] rounded border border-slate-700 text-slate-300 hover:bg-slate-800 cursor-pointer"
                  >
                    Todo a 0
                  </button>
                  {!sceneGestureSession && (
                    <button
                      type="button"
                      onClick={() => setTurntablePlaying((p) => !p)}
                      className={`flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                        turntablePlaying
                          ? 'bg-amber-600 text-white'
                          : 'bg-blue-600 hover:bg-blue-500 text-white'
                      }`}
                    >
                      {turntablePlaying ? (
                        <>
                          <Pause className="w-3.5 h-3.5" />
                          Pausar Giro
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5" />
                          Probar Giro Continuo
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Yaw Scrubber */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Yaw Horizontal</span>
                    <div className="flex items-center gap-1 font-mono tabular-nums text-[11px]">
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('yaw', 'minus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-amber-600/80 text-slate-300 hover:text-white cursor-pointer"
                        >
                          −1
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setTurntablePlaying(false);
                          updateExpr({ yaw: 0 });
                        }}
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        0
                      </button>
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('yaw', 'plus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white cursor-pointer"
                        >
                          +1
                        </button>
                      )}
                      <span className="w-11 text-right text-blue-300">
                        {expr.yaw >= 0 ? `+${expr.yaw.toFixed(2)}` : expr.yaw.toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={expr.yaw}
                    onChange={(e) => {
                      setTurntablePlaying(false);
                      updateExpr({ yaw: parseFloat(e.target.value) });
                    }}
                    className="studio-slider"
                  />
                </div>

                {/* Pitch Scrubber */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Pitch Vertical</span>
                    <div className="flex items-center gap-1 font-mono tabular-nums text-[11px]">
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('pitch', 'minus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-amber-600/80 text-slate-300 hover:text-white cursor-pointer"
                        >
                          −1
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setTurntablePlaying(false);
                          updateExpr({ pitch: 0 });
                        }}
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        0
                      </button>
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('pitch', 'plus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white cursor-pointer"
                        >
                          +1
                        </button>
                      )}
                      <span className="w-11 text-right text-blue-300">
                        {expr.pitch >= 0 ? `+${expr.pitch.toFixed(2)}` : expr.pitch.toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={expr.pitch}
                    onChange={(e) => {
                      setTurntablePlaying(false);
                      updateExpr({ pitch: parseFloat(e.target.value) });
                    }}
                    className="studio-slider"
                  />
                </div>

                {/* Body Turn Scrubber */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Giro Corporal</span>
                    <div className="flex items-center gap-1 font-mono tabular-nums text-[11px]">
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('body', 'minus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-amber-600/80 text-slate-300 hover:text-white cursor-pointer"
                        >
                          −1
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setTurntablePlaying(false);
                          updateExpr({ bodyTurn: 0 });
                        }}
                        className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                      >
                        0
                      </button>
                      {!sceneGestureSession && (
                        <button
                          type="button"
                          onClick={() => snapToKeyExtreme('body', 'plus1')}
                          className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-blue-600 text-slate-300 hover:text-white cursor-pointer"
                        >
                          +1
                        </button>
                      )}
                      <span className="w-11 text-right text-blue-300">
                        {expr.bodyTurn >= 0
                          ? `+${expr.bodyTurn.toFixed(2)}`
                          : expr.bodyTurn.toFixed(2)}
                      </span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.02}
                    value={expr.bodyTurn}
                    onChange={(e) => {
                      setTurntablePlaying(false);
                      updateExpr({ bodyTurn: parseFloat(e.target.value) });
                    }}
                    className="studio-slider"
                  />
                </div>
              </div>
            </div>
          </main>

          {/* Right Inspector */}
          <aside className="w-[356px] shrink-0 bg-[#141C2B] border-l border-slate-800/90 flex flex-col min-h-0">
            <div className="p-2.5 border-b border-slate-800/80">
              <div
                className={`grid gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-md ${
                  sceneGestureSession ? 'grid-cols-2' : 'grid-cols-3'
                }`}
              >
                {(
                  (sceneGestureSession
                    ? [
                        ['expressions', 'Expresiones'],
                        ['bodyPhysics', 'Brazos / Física'],
                      ]
                    : [
                        ['poses', 'Poses Clave'],
                        ['expressions', 'Expresiones'],
                        ['bodyPhysics', 'Brazos / Física'],
                      ]) as readonly [InspectorTab, string][]
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setInspectorTab(id)}
                    className={`py-1.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      inspectorTab === id
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto studio-scroll p-4">
              {inspectorTab === 'poses' && !sceneGestureSession ? (
                <PoseInspector
                  ang={expr.ang}
                  axis={editAxis}
                  extreme={editExtreme}
                  selectedSlot={selectedSlot}
                  profile={profile}
                  onAxisChange={handleAxisChange}
                  onExtremeChange={(ext) => snapToKeyExtreme(editAxis, ext)}
                  onSelectSlot={handleSelectSlot}
                  onUpdateTransform={handleUpdateTransform}
                  onMirrorToOpposite={handleMirrorToOpposite}
                  onSuggestLayer={handleSuggestLayer}
                  onSuggestFullPose={handleSuggestFullPose}
                  onResetSlot={handleResetSlot}
                  onResetProfileToDefault={() => {
                    localStorage.removeItem(PROFILE_STORAGE_KEY);
                    commitProfileChange(() => DEFAULT_POSE_PROFILE);
                  }}
                />
              ) : (
                <ExpressionControls
                  bundle={bundle}
                  expr={expr}
                  mode={inspectorTab === 'poses' ? 'expressions' : inspectorTab}
                  expressionLibrary={expressionLibrary}
                  onChange={updateExpr}
                  onApplyPreset={(patch) => setExpr((prev) => ({ ...prev, ...patch }))}
                  onSaveToLibrary={handleUpsertLibraryItem}
                  onOpenShowcase={() => navigateSection('matrix')}
                  onRandomize={handleRandomizeExpr}
                  onResetExpression={() =>
                    setExpr((prev) => ({
                      ...DEFAULT_EXPRESSION,
                      ...(sceneGestureSession
                        ? {
                            ang: prev.ang,
                            view: prev.view,
                            flipX: prev.flipX,
                            preserveMoleSide: prev.preserveMoleSide,
                          }
                        : {}),
                    }))
                  }
                  hideLibrarySaver={Boolean(sceneGestureSession)}
                />
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
