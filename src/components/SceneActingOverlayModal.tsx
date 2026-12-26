import {
  BookmarkPlus,
  Check,
  Eye,
  FlipHorizontal2,
  Maximize2,
  Minimize2,
  RotateCcw,
  SlidersHorizontal,
  Smile,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getAvailableAnglesFromCapabilities,
  resolveArmPoseId,
} from '../rig/armResolver';
import {
  DEFAULT_EXPRESSION,
  HEAD_ANGLE_LABELS,
} from '../rig/defaultProfiles';
import { getCameraViewsForBundle, paintRigStage } from '../rig/renderer';
import {
  GESTURE_CATEGORIES,
  GESTURE_DYNAMIC_LABELS,
  captureExpressionAsGesture,
  gestureToExpressionPatch,
  type GestureAction,
  type GestureCategory,
  type GestureEntryDynamic,
} from '../rig/sceneDirector';
import type {
  BodyPosePreset,
  CameraViewId,
  ExpressionState,
  MouthChartId,
  RigAssetBundle,
  RigPoseProfile,
} from '../types/rig';
import { ExpressionControls } from './ExpressionControls';
import type { SceneGestureEditRequest } from './SceneDirectorView';

interface SceneActingOverlayModalProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  session: SceneGestureEditRequest;
  expressionLibrary: GestureAction[];
  clampExpression: (prev: ExpressionState, bundle: RigAssetBundle) => ExpressionState;
  onCommit: (
    mode: 'save_scene' | 'save_library',
    gesture: GestureAction,
    targetBeatId?: string,
    sourceSceneGestureId?: string
  ) => void;
  onRevert: (gesture: GestureAction, targetBeatId?: string) => void;
  onCancel: () => void;
  onSaveBodyPose?: (pose: BodyPosePreset) => void;
  onOpenShowcase: () => void;
}

type OverlayTab = 'expressions' | 'bodyPhysics' | 'ficha';
type MobileTab = 'canvas' | OverlayTab;

function buildInitialDraftExpr(
  bundle: RigAssetBundle,
  session: SceneGestureEditRequest,
  clampExpression: (prev: ExpressionState, bundle: RigAssetBundle) => ExpressionState
): ExpressionState {
  const patch = gestureToExpressionPatch(
    session.gesture,
    bundle.capabilities,
    session.previewAng,
    bundle.rigDefinition
  );
  return clampExpression(
    {
      ...DEFAULT_EXPRESSION,
      ...patch,
      ang: session.previewAng,
      flipX: session.previewFlipX,
      preserveMoleSide: true,
      view: session.previewFraming || 'bust',
    },
    bundle
  );
}

export function SceneActingOverlayModal({
  bundle,
  profile,
  session,
  expressionLibrary,
  clampExpression,
  onCommit,
  onRevert,
  onCancel,
  onSaveBodyPose,
  onOpenShowcase,
}: SceneActingOverlayModalProps) {
  const [draftGesture, setDraftGesture] = useState<GestureAction>(session.gesture);
  const [draftExpr, setDraftExpr] = useState<ExpressionState>(() =>
    buildInitialDraftExpr(bundle, session, clampExpression)
  );
  const [activeTab, setActiveTab] = useState<OverlayTab>('expressions');
  const [mobileTab, setMobileTab] = useState<MobileTab>('canvas');
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [autoBlink, setAutoBlink] = useState(false);
  const [blinkClosed, setBlinkClosed] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const panDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const touchGestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch_pan';
    startDist: number;
    startZoom: number;
    startMidX: number;
    startMidY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const availableAngles = useMemo(
    () => getAvailableAnglesFromCapabilities(bundle.capabilities),
    [bundle.capabilities]
  );
  const cameraViewEntries = useMemo(() => {
    const views = getCameraViewsForBundle(bundle);
    return (Object.keys(views) as CameraViewId[]).map((id) => ({
      id,
      label: views[id].label,
    }));
  }, [bundle]);

  const serializeDraftSnapshot = (g: GestureAction, e: ExpressionState): string =>
    JSON.stringify({
      name: g.name,
      category: g.category,
      description: g.description,
      entryDynamic: g.entryDynamic,
      entryFrames: g.entryFrames,
      mouthChart: g.patch.mouthChart,
      eyeR: e.eyeR,
      eyeL: e.eyeL,
      pupR: e.pupR,
      pupL: e.pupL,
      gx: e.gx,
      gy: e.gy,
      browR: e.browR,
      browL: e.browL,
      browRy: e.browRy,
      browLy: e.browLy,
      browRr: e.browRr,
      browLr: e.browLr,
      mouthMode: e.mouthMode,
      rest: e.rest,
      tears: e.tears,
      armR: e.armR,
      armL: e.armL,
      handR: e.handR,
      handL: e.handL,
      forearmRotR: e.forearmRotR,
      forearmRotL: e.forearmRotL,
      yaw: e.yaw,
      pitch: e.pitch,
      headDx: e.headDx,
      headDy: e.headDy,
      bodyTurn: e.bodyTurn,
      bodyPitch: e.bodyPitch,
      headRoll: e.headRoll,
      bodyRoll: e.bodyRoll,
      reactions: e.reactions || {},
    });

  const initializedSessionRef = useRef<SceneGestureEditRequest>(session);
  const initialSnapshotRef = useRef<string>(
    serializeDraftSnapshot(session.gesture, draftExpr)
  );
  const latestBundleRef = useRef(bundle);
  const latestClampRef = useRef(clampExpression);
  latestBundleRef.current = bundle;
  latestClampRef.current = clampExpression;

  // Re-initialize only if a different session is opened (preserve drafts across bundle updates like saving a Body Pose)
  useEffect(() => {
    if (initializedSessionRef.current === session) return;
    initializedSessionRef.current = session;
    const nextDraftExpr = buildInitialDraftExpr(
      latestBundleRef.current,
      session,
      latestClampRef.current
    );
    initialSnapshotRef.current = serializeDraftSnapshot(session.gesture, nextDraftExpr);
    setDraftGesture(session.gesture);
    setDraftExpr(nextDraftExpr);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setActiveTab('expressions');
    setMobileTab('canvas');
    setMobileExpanded(false);
    setShowDiscardConfirm(false);
  }, [session]);

  const isDirty = useMemo(
    () => serializeDraftSnapshot(draftGesture, draftExpr) !== initialSnapshotRef.current,
    [draftGesture, draftExpr]
  );

  const requestClose = useCallback(() => {
    if (isDirty) {
      setShowDiscardConfirm(true);
    } else {
      onCancel();
    }
  }, [isDirty, onCancel]);

  // Close on Escape (confirm only when there are unsaved changes; second Escape keeps editing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (showDiscardConfirm) {
          setShowDiscardConfirm(false);
        } else if (isDirty) {
          setShowDiscardConfirm(true);
        } else {
          onCancel();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showDiscardConfirm, isDirty, onCancel]);

  // Optional auto-blink preview
  useEffect(() => {
    if (!autoBlink || bundle.capabilities.eyeStates.length === 0) {
      setBlinkClosed(false);
      return;
    }
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const schedule = (closed: boolean) => {
      timeoutId = setTimeout(
        () => {
          setBlinkClosed(!closed);
          schedule(!closed);
        },
        closed ? 140 : 2800 + Math.random() * 1800
      );
    };
    schedule(false);
    return () => {
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [autoBlink, bundle.capabilities.eyeStates.length]);

  const effectiveExpr = useMemo<ExpressionState>(() => {
    if (!blinkClosed || bundle.capabilities.eyeStates.length === 0) return draftExpr;
    const closedEye = bundle.capabilities.closedEyeStates[0] || 'Closed';
    return { ...draftExpr, eyeR: closedEye, eyeL: closedEye };
  }, [draftExpr, blinkClosed, bundle.capabilities]);

  const redraw = useCallback(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    paintRigStage(cv, bundle, effectiveExpr, profile, {
      view: effectiveExpr.view,
      zoomMultiplier: zoom,
      panX: pan.x,
      panY: pan.y,
      onionSkinZero: false,
      showGizmo: false,
      pickingElbowPivot: false,
      hideHair: false,
    });
  }, [bundle, effectiveExpr, profile, zoom, pan]);

  useEffect(() => {
    redraw();
  }, [redraw]);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => redraw());
    obs.observe(cv);
    return () => obs.disconnect();
  }, [redraw]);

  const updateDraftExpr = useCallback((patch: Partial<ExpressionState>) => {
    setDraftExpr((prev) => ({ ...prev, ...patch }));
    if (patch.mouthMode && patch.mouthMode !== 'rest') {
      const chosenChart = patch.mouthMode;
      setDraftGesture((prev) => ({
        ...prev,
        patch: { ...prev.patch, mouthChart: chosenChart },
      }));
    }
  }, []);

  const handleResetDraftExpr = useCallback(() => {
    setDraftExpr((prev) => {
      const nextBase: ExpressionState = {
        ...DEFAULT_EXPRESSION,
        armR: resolveArmPoseId(
          bundle.capabilities,
          'Right',
          DEFAULT_EXPRESSION.armR,
          prev.ang
        ),
        armL: resolveArmPoseId(
          bundle.capabilities,
          'Left',
          DEFAULT_EXPRESSION.armL,
          prev.ang
        ),
        ang: prev.ang,
        view: prev.view,
        flipX: prev.flipX,
        preserveMoleSide: prev.preserveMoleSide,
      };
      return clampExpression(nextBase, bundle);
    });
  }, [bundle, clampExpression]);

  const handleRandomize = useCallback(() => {
    const caps = bundle.capabilities;
    const pick = <T,>(arr: T[], fallback: T): T =>
      arr.length > 0 ? arr[Math.floor(Math.random() * arr.length)] : fallback;
    setDraftExpr((prev) => {
      const eye = pick(caps.eyeStates, prev.eyeR);
      const brow = pick(caps.browStates, prev.browR);
      return clampExpression(
        {
          ...prev,
          eyeR: eye,
          eyeL: eye,
          browR: brow,
          browL: brow,
          headRoll: Math.round((Math.random() * 14 - 7) * 2) / 2,
          yaw: Math.round((Math.random() * 0.8 - 0.4) * 20) / 20,
          pitch: Math.round((Math.random() * 0.6 - 0.3) * 20) / 20,
        },
        bundle
      );
    });
  }, [bundle, clampExpression]);

  const handleCommit = (mode: 'save_scene' | 'save_library') => {
    const finalMouthChart =
      draftExpr.mouthMode !== 'rest' ? draftExpr.mouthMode : draftGesture.patch.mouthChart;
    const isPromotingSceneGesture =
      mode === 'save_library' && draftGesture.id.startsWith('scene_');
    const sourceSceneGestureId = isPromotingSceneGesture ? draftGesture.id : undefined;
    const finalId = isPromotingSceneGesture
      ? `custom_${Date.now()}`
      : draftGesture.id;
    const savedGesture = captureExpressionAsGesture(
      draftExpr,
      draftGesture.name,
      draftGesture.category,
      {
        id: finalId,
        isBuiltIn: mode === 'save_library' ? draftGesture.isBuiltIn : false,
        description: draftGesture.description,
        entryDynamic: draftGesture.entryDynamic,
        entryFrames: draftGesture.entryFrames,
        mouthChart: finalMouthChart,
      }
    );
    onCommit(mode, savedGesture, session.targetBeatId, sourceSceneGestureId);
  };

  const renderFichaForm = () => (
    <div className="space-y-4">
      <div className="pb-3 border-b border-md-outline-variant space-y-1">
        <div className="text-[11px] font-medium text-md-primary">
          Ficha de Actuación en Escena
        </div>
        <div className="text-sm font-semibold text-md-on-surface truncate">
          {draftGesture.name || 'Actuación sin título'}
        </div>
        <div className="text-[11px] text-md-on-surface-variant">
          Escena: {session.sceneName} · Poses clave ±1 protegidas
        </div>
      </div>

      <div className="space-y-3">
        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-md-on-surface-variant">
            Nombre del gesto
          </span>
          <input
            type="text"
            value={draftGesture.name}
            onChange={(e) => setDraftGesture((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="Ej. Sonrisa pícara"
            className="w-full px-2.5 py-2 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface focus:outline-none focus:border-md-primary"
          />
        </label>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-md-on-surface-variant">
              Categoría
            </span>
            <select
              value={draftGesture.category}
              onChange={(e) =>
                setDraftGesture((prev) => ({
                  ...prev,
                  category: e.target.value as GestureCategory,
                }))
              }
              className="w-full px-2 py-2 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface cursor-pointer"
            >
              {GESTURE_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium text-md-on-surface-variant">
              Entrada
            </span>
            <select
              value={draftGesture.entryDynamic}
              onChange={(e) =>
                setDraftGesture((prev) => ({
                  ...prev,
                  entryDynamic: e.target.value as GestureEntryDynamic,
                }))
              }
              className="w-full px-2 py-2 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface cursor-pointer"
            >
              {(Object.keys(GESTURE_DYNAMIC_LABELS) as GestureEntryDynamic[]).map((d) => (
                <option key={d} value={d}>
                  {GESTURE_DYNAMIC_LABELS[d]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-md-on-surface-variant">
            Emoción de boca (lip-sync)
          </span>
          <select
            value={draftGesture.patch.mouthChart}
            onChange={(e) => {
              const nextChart = e.target.value as MouthChartId;
              setDraftGesture((prev) => ({
                ...prev,
                patch: { ...prev.patch, mouthChart: nextChart },
              }));
              setDraftExpr((prev) =>
                prev.mouthMode !== 'rest' ? { ...prev, mouthMode: 'rest' } : prev
              );
            }}
            className="w-full px-2.5 py-2 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface cursor-pointer"
          >
            {bundle.capabilities.mouthCharts.map((mc) => (
              <option key={mc} value={mc}>
                {mc}
              </option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-[11px] font-medium text-md-on-surface-variant">
            Descripción / intención escénica
          </span>
          <textarea
            rows={3}
            value={draftGesture.description}
            onChange={(e) =>
              setDraftGesture((prev) => ({ ...prev, description: e.target.value }))
            }
            placeholder="Cuándo usar este gesto en el plano…"
            className="w-full px-2.5 py-2 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface resize-none focus:outline-none focus:border-md-primary"
          />
        </label>

        <div className="pt-2 border-t border-md-outline-variant space-y-2">
          <div className="text-[11px] font-medium text-md-on-surface-variant">
            Vista previa de encuadre
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {availableAngles.map((ang) => (
              <button
                key={ang}
                type="button"
                onClick={() => updateDraftExpr({ ang })}
                className={`px-2.5 py-1.5 text-[11px] font-medium rounded-lg border cursor-pointer transition-colors ${
                  draftExpr.ang === ang
                    ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                    : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                {HEAD_ANGLE_LABELS[ang]}
              </button>
            ))}
            <button
              type="button"
              onClick={() => updateDraftExpr({ flipX: !draftExpr.flipX })}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border cursor-pointer transition-colors ${
                draftExpr.flipX
                  ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                  : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              Espejo
            </button>
          </div>
        </div>
      </div>

      {session.isMasterOverride && (
        <button
          type="button"
          onClick={() => onRevert(draftGesture, session.targetBeatId)}
          className="w-full min-h-[40px] py-2 px-3 text-xs font-medium rounded-lg border border-amber-600/35 dark:border-amber-500/40 bg-amber-500/15 dark:bg-amber-500/10 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 cursor-pointer"
        >
          Restaurar original de Biblioteca
        </button>
      )}
    </div>
  );

  const showCanvasOnMobile = mobileTab === 'canvas' || !mobileExpanded;
  const showInspectorOnMobile = mobileTab !== 'canvas';

  return (
    <div
      className="fixed inset-0 z-50 bg-md-scrim backdrop-blur-xs flex items-stretch lg:items-center justify-center lg:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Editor de Actuación en Escena"
    >
      <div className="w-full lg:max-w-[1220px] h-dvh lg:h-[min(92dvh,860px)] lg:rounded-2xl bg-md-surface lg:bg-md-surface-low lg:border lg:border-md-outline-variant shadow-2xl overflow-hidden flex flex-col">
        {/* Compact Top Bar (1-row on Mobile & Desktop) */}
        <header className="shrink-0 h-[52px] lg:h-14 px-2.5 sm:px-4 pt-safe border-b border-md-outline-variant bg-md-surface-low flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={requestClose}
              aria-label="Cancelar"
              className="min-h-[38px] min-w-[38px] lg:min-w-0 lg:px-2.5 lg:py-1.5 inline-flex items-center justify-center gap-1 rounded-lg border border-md-outline-variant bg-md-surface-container hover:bg-md-surface-high text-xs font-medium text-md-on-surface cursor-pointer whitespace-nowrap shrink-0"
            >
              <X className="w-4 h-4 lg:w-3.5 lg:h-3.5" />
              <span className="hidden sm:inline">Cancelar</span>
            </button>
            <div className="min-w-0">
              <div className="text-xs sm:text-sm font-semibold text-md-on-surface truncate">
                {draftGesture.name || 'Actuación sin título'}
              </div>
              <div className="hidden sm:block text-[11px] text-md-on-surface-variant truncate">
                Escena «{session.sceneName}» · Poses clave ±1 protegidas
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => handleCommit('save_library')}
              className="min-h-[38px] lg:min-h-0 px-2.5 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg border border-emerald-600/35 dark:border-emerald-500/45 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-100 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Biblioteca</span>
              <span className="hidden sm:inline">Guardar en Biblioteca</span>
            </button>
            <button
              type="button"
              onClick={() => handleCommit('save_scene')}
              className="min-h-[38px] lg:min-h-0 px-3 py-1.5 text-[11px] sm:text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Guardar</span>
              <span className="hidden sm:inline">Guardar en Escena</span>
            </button>
          </div>
        </header>

        {/* Body: 2-Column on Desktop, Stacked/Sheet on Mobile */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Live Stage Preview */}
          <div
            className={`${
              !showCanvasOnMobile
                ? 'hidden'
                : mobileTab === 'canvas'
                  ? 'flex flex-1'
                  : 'flex h-[40dvh] min-h-[200px] shrink-0'
            } lg:flex lg:flex-1 lg:h-auto lg:min-h-0 flex-col bg-md-surface-lowest min-w-0 relative`}
          >
            <div className="flex-1 min-h-0 relative overflow-hidden">
              <canvas
                ref={canvasRef}
                onMouseDown={(e) => {
                  panDragRef.current = {
                    active: true,
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pan.x,
                    origY: pan.y,
                  };
                }}
                onMouseMove={(e) => {
                  if (!panDragRef.current?.active) return;
                  const dx = e.clientX - panDragRef.current.startX;
                  const dy = e.clientY - panDragRef.current.startY;
                  setPan({
                    x: panDragRef.current.origX + dx / zoom,
                    y: panDragRef.current.origY + dy / zoom,
                  });
                }}
                onMouseUp={() => {
                  if (panDragRef.current) panDragRef.current.active = false;
                }}
                onMouseLeave={() => {
                  if (panDragRef.current) panDragRef.current.active = false;
                }}
                onWheel={(e) => {
                  e.preventDefault();
                  const delta = e.deltaY < 0 ? 1.1 : 0.9;
                  setZoom((z) => Math.max(0.45, Math.min(3.5, Math.round(z * delta * 100) / 100)));
                }}
                onTouchStart={(e) => {
                  if (e.touches.length >= 2) {
                    const t0 = e.touches[0];
                    const t1 = e.touches[1];
                    const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
                    touchGestureRef.current = {
                      mode: 'pinch_pan',
                      startDist: Math.max(10, dist),
                      startZoom: zoom,
                      startMidX: (t0.clientX + t1.clientX) * 0.5,
                      startMidY: (t0.clientY + t1.clientY) * 0.5,
                      origPanX: pan.x,
                      origPanY: pan.y,
                    };
                    return;
                  }
                  if (e.touches.length === 1) {
                    const t = e.touches[0];
                    touchGestureRef.current = {
                      mode: 'pan',
                      startDist: 0,
                      startZoom: zoom,
                      startMidX: t.clientX,
                      startMidY: t.clientY,
                      origPanX: pan.x,
                      origPanY: pan.y,
                    };
                  }
                }}
                onTouchMove={(e) => {
                  const g = touchGestureRef.current;
                  if (!g) return;
                  if (e.touches.length >= 2 && g.mode === 'pinch_pan') {
                    const t0 = e.touches[0];
                    const t1 = e.touches[1];
                    const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
                    const nextZoom = Math.max(
                      0.45,
                      Math.min(3.5, Math.round(g.startZoom * (dist / g.startDist) * 100) / 100)
                    );
                    const midX = (t0.clientX + t1.clientX) * 0.5;
                    const midY = (t0.clientY + t1.clientY) * 0.5;
                    setZoom(nextZoom);
                    setPan({
                      x: g.origPanX + (midX - g.startMidX) / nextZoom,
                      y: g.origPanY + (midY - g.startMidY) / nextZoom,
                    });
                    return;
                  }
                  if (e.touches.length === 1 && g.mode === 'pan') {
                    const t = e.touches[0];
                    setPan({
                      x: g.origPanX + (t.clientX - g.startMidX) / zoom,
                      y: g.origPanY + (t.clientY - g.startMidY) / zoom,
                    });
                  }
                }}
                onTouchEnd={(e) => {
                  if (e.touches.length === 1) {
                    const t = e.touches[0];
                    touchGestureRef.current = {
                      mode: 'pan',
                      startDist: 0,
                      startZoom: zoom,
                      startMidX: t.clientX,
                      startMidY: t.clientY,
                      origPanX: pan.x,
                      origPanY: pan.y,
                    };
                    return;
                  }
                  touchGestureRef.current = null;
                }}
                onTouchCancel={() => {
                  touchGestureRef.current = null;
                }}
                className="w-full h-full block cursor-grab active:cursor-grabbing touch-none"
              />

              <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-md-outline-variant bg-md-surface-container/90 backdrop-blur-sm text-[11px] text-md-on-surface-variant">
                <span className="font-medium text-md-on-surface">
                  {HEAD_ANGLE_LABELS[draftExpr.ang]}
                  {draftExpr.flipX ? ' Inv.' : ''}
                </span>
                <span aria-hidden="true" className="text-md-outline">
                  ·
                </span>
                <span className="tabular-nums">{Math.round(zoom * 100)}%</span>
              </div>
            </div>

            {/* Compact Stage Controls */}
            <div className="shrink-0 px-2.5 sm:px-3 py-1.5 border-t border-md-outline-variant bg-md-surface-low flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1 shrink-0">
                {cameraViewEntries.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => updateDraftExpr({ view: v.id })}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      draftExpr.view === v.id
                        ? 'bg-md-secondary-container text-md-on-secondary-container'
                        : 'text-md-on-surface-variant hover:text-md-on-surface hover:bg-md-surface-high'
                    }`}
                  >
                    {v.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => updateDraftExpr({ flipX: !draftExpr.flipX })}
                  title="Espejo horizontal"
                  aria-pressed={draftExpr.flipX}
                  className={`p-1.5 rounded-lg border cursor-pointer ${
                    draftExpr.flipX
                      ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                      : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                </button>
                {bundle.capabilities.eyeStates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAutoBlink((v) => !v)}
                    title="Vista previa de parpadeo"
                    aria-pressed={autoBlink}
                    className={`p-1.5 rounded-lg border cursor-pointer ${
                      autoBlink
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                        : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.45, Math.round((z - 0.15) * 100) / 100))}
                  aria-label="Alejar"
                  className="p-1.5 rounded-lg border border-md-outline-variant bg-md-surface-container text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3.5, Math.round((z + 0.15) * 100) / 100))}
                  aria-label="Acercar"
                  className="p-1.5 rounded-lg border border-md-outline-variant bg-md-surface-container text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  aria-label="Restablecer encuadre"
                  className="p-1.5 rounded-lg border border-md-outline-variant bg-md-surface-container text-md-on-surface hover:bg-md-surface-high cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Inspector (Desktop w-[380px], Mobile sheet below canvas) */}
          <aside
            className={`${
              showInspectorOnMobile
                ? 'flex flex-1 min-h-0 w-full rounded-t-2xl border-t border-md-outline-variant'
                : 'hidden'
            } lg:flex lg:w-[380px] lg:rounded-none lg:border-t-0 lg:border-l lg:border-md-outline-variant shrink-0 bg-md-surface-low flex-col min-h-0`}
          >
            {/* Mobile Sheet Header */}
            <div className="lg:hidden shrink-0 px-2.5 py-2 border-b border-md-outline-variant flex items-center justify-between gap-1.5">
              <div className="flex-1 min-w-0 grid grid-cols-3 gap-1 p-0.5 bg-md-surface-container border border-md-outline-variant rounded-lg">
                {(
                  [
                    ['expressions', 'Expresiones'],
                    ['bodyPhysics', 'Posturas'],
                    ['ficha', 'Ficha'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setActiveTab(id);
                      setMobileTab(id);
                    }}
                    className={`min-h-[34px] px-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                      mobileTab === id
                        ? 'bg-md-secondary-container text-md-on-secondary-container'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setMobileExpanded((v) => !v)}
                aria-label={mobileExpanded ? 'Ver personaje' : 'Expandir panel'}
                className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-lg border border-md-outline-variant bg-md-surface-container text-md-on-surface cursor-pointer shrink-0"
              >
                {mobileExpanded ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileExpanded(false);
                  setMobileTab('canvas');
                }}
                className="min-h-[38px] px-2.5 text-[11px] font-medium rounded-lg bg-md-primary text-md-on-primary cursor-pointer whitespace-nowrap shrink-0"
              >
                Lienzo
              </button>
            </div>

            {/* Desktop Segmented Tabs */}
            <div className="hidden lg:block p-2.5 border-b border-md-outline-variant shrink-0">
              <div className="grid grid-cols-3 gap-1 p-1 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                {(
                  [
                    ['expressions', 'Expresiones'],
                    ['bodyPhysics', 'Posturas'],
                    ['ficha', 'Ficha'],
                  ] as const
                ).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                      activeTab === id
                        ? 'bg-md-secondary-container text-md-on-secondary-container'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto studio-scroll p-3 lg:p-4">
              {activeTab === 'ficha' ? (
                renderFichaForm()
              ) : (
                <ExpressionControls
                  bundle={bundle}
                  expr={draftExpr}
                  mode={activeTab === 'bodyPhysics' ? 'bodyPhysics' : 'expressions'}
                  expressionLibrary={expressionLibrary}
                  onChange={updateDraftExpr}
                  onApplyPreset={(patch) =>
                    setDraftExpr((prev) => clampExpression({ ...prev, ...patch }, bundle))
                  }
                  onSaveToLibrary={() => handleCommit('save_library')}
                  onSaveBodyPose={onSaveBodyPose}
                  onOpenShowcase={onOpenShowcase}
                  onRandomize={handleRandomize}
                  onResetExpression={handleResetDraftExpr}
                  hideLibrarySaver
                />
              )}
            </div>
          </aside>
        </div>

        {/* Fixed Mobile Bottom 4-Tab Bar (visible on Lienzo) */}
        <nav
          aria-label="Navegación de Actuación en Escena"
          className={`${
            mobileTab === 'canvas' ? 'block' : 'hidden'
          } lg:hidden shrink-0 bg-md-surface-container/95 backdrop-blur-md border-t border-md-outline-variant pb-safe`}
        >
          <div className="grid grid-cols-4 h-15">
            {(
              [
                { id: 'canvas' as const, label: 'Lienzo', Icon: Maximize2 },
                { id: 'expressions' as const, label: 'Expresiones', Icon: Smile },
                { id: 'bodyPhysics' as const, label: 'Posturas', Icon: User },
                { id: 'ficha' as const, label: 'Ficha', Icon: SlidersHorizontal },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = mobileTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setMobileExpanded(false);
                    setMobileTab(id);
                    if (id !== 'canvas') setActiveTab(id);
                  }}
                  className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                    active ? 'text-md-on-surface font-semibold' : 'text-md-on-surface-variant'
                  }`}
                >
                  <span
                    className={`px-3 py-0.5 rounded-full transition-colors ${
                      active ? 'bg-md-secondary-container text-md-on-secondary-container' : ''
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="truncate max-w-full px-1">{label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {showDiscardConfirm && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirmar descarte de cambios"
            className="absolute inset-0 z-10 bg-md-scrim backdrop-blur-xs flex items-center justify-center p-4"
          >
            <div className="w-full max-w-sm rounded-2xl border border-md-outline-variant bg-md-surface-container-high shadow-2xl p-4 space-y-3">
              <div className="space-y-1">
                <h2 className="text-sm font-semibold text-md-on-surface">
                  ¿Descartar los cambios sin guardar?
                </h2>
                <p className="text-xs text-md-on-surface-variant leading-relaxed">
                  Tienes ajustes sin guardar en esta actuación. Si cierras ahora se perderán.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  autoFocus
                  onClick={() => setShowDiscardConfirm(false)}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary cursor-pointer"
                >
                  Seguir editando
                </button>
                <button
                  type="button"
                  onClick={onCancel}
                  className="min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg border border-red-600/35 dark:border-red-400/40 bg-red-500/15 hover:bg-red-500/25 text-red-800 dark:text-red-200 cursor-pointer"
                >
                  Descartar cambios
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
