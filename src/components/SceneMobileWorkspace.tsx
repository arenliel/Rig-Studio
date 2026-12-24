import {
  ArrowLeft,
  Copy,
  Download,
  FileAudio,
  FileJson,
  Film,
  Grid,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Mic,
  Music,
  Palette,
  Pause,
  Play,
  Redo2,
  Repeat,
  Scissors,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  Wand2,
  X,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import { formatMouthLabel, HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import type { SecondaryAudioConfig } from '../rig/sceneAudioMix';
import type {
  GestureAction,
  GestureBeat,
  SceneBackgroundMode,
  SceneProject,
  ViewBeat,
  ViewTransitionDynamic,
} from '../rig/sceneDirector';
import { resolveSceneFps, VALID_EXPORT_FPS } from '../rig/sceneExport';
import type { EasingPreset } from '../rig/sceneLocksAndEasing';
import type { CameraViewId, HeadAngle, MouthChartId } from '../types/rig';
import { EasingPresetPicker } from './EasingPresetPicker';
import { SceneHeaderOverflowMenu } from './SceneHeaderOverflowMenu';
import { SceneSecondaryAudioPanel } from './SceneSecondaryAudioPanel';

export type MobileDockTool =
  | null
  | 'medios'
  | 'planos'
  | 'lineas'
  | 'ia'
  | 'audio'
  | 'fondo';

export type MobileBlockTray = null | 'curva' | 'ia_bloque';

interface SceneMobileWorkspaceProps {
  scene: SceneProject;
  stageCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onionCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  outputWidth: number;
  outputHeight: number;
  outputPresetLabel: string;
  showSafeGuides: boolean;
  onToggleSafeGuides: () => void;
  onionSkinEnabled: boolean;
  onToggleOnionSkin: () => void;
  playing: boolean;
  onTogglePlay: () => void;
  timeSec: number;
  onSeek: (sec: number) => void;
  isLooped: boolean;
  onCycleLoop: () => void;
  waveformBars: number[];
  sequenceCount: number;
  onOpenSequencer: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  isDemoActive: boolean;
  hasCustomTranscript: boolean;
  onNewScene: () => void;
  onDiscardScene: () => void;
  onLoadJsonFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onLoadAudioFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClearAudio: () => void;
  onClearTranscript: () => void;
  onLoadDemo: () => void;
  onOpenShortcuts: () => void;
  hasLoadedAudio: boolean;
  hasTranscriptJson: boolean;
  onOpenLipSync: () => void;
  isAudioMuted: boolean;
  onToggleMute: () => void;
  playbackRate: number;
  onChangePlaybackRate: (rate: number) => void;
  hasSecondaryAudio: boolean;
  onUploadSecondaryAudio: (file: File) => void;
  onUpdateSecondaryAudio: (patch: Partial<SecondaryAudioConfig>) => void;
  onRemoveSecondaryAudio: () => void;
  onToggleAudioPeakMouthScale?: () => void;
  availableViews: HeadAngle[];
  mouthCharts: MouthChartId[];
  gestures: GestureAction[];
  activeViewBeat: ViewBeat | undefined;
  activeGestureBeat: GestureBeat | undefined;
  selectedBlockKind: null | 'view' | 'gesture';
  onSelectViewBeat: (id: string) => void;
  onSelectGestureBeat: (id: string) => void;
  onClearSelectedBlock: () => void;
  onUpdateViewBeat: (id: string, patch: Partial<ViewBeat>) => void;
  onUpdateGestureBeat: (id: string, patch: Partial<GestureBeat>) => void;
  onSplitAtPlayhead: (kind: 'view' | 'gesture') => void;
  onDuplicateBlock: (kind: 'view' | 'gesture', id: string) => void;
  onDeleteBlock: (kind: 'view' | 'gesture', id: string) => void;
  onToggleTrackLock: (track: 'views' | 'gestures' | 'accents') => void;
  onChangeFps: (fps: 12 | 24 | 25 | 30) => void;
  bgMode: SceneBackgroundMode;
  bgColor: string;
  onChangeBgMode: (mode: SceneBackgroundMode) => void;
  onChangeBgColor: (color: string) => void;
  onUploadBgImage: (e: React.ChangeEvent<HTMLInputElement>) => void;
  aiInstruction: string;
  onChangeAiInstruction: (v: string) => void;
  aiLoading: boolean;
  hasAiProposal: boolean;
  isSceneReadyForProduction: boolean;
  onRunAiDirector: () => void;
  onOpenAiDiff: () => void;
  onAutoDirectLocal: () => void;
  onRunScopedAi: (kind: 'view' | 'gesture', beatId: string, note: string) => void;
  scopedAiLoading: boolean;
  onExportWebm: () => void;
  onExportMp4: () => void;
  onExportPngZip: () => void;
  mp4Available: boolean;
  exportProgress: { active: boolean; label: string; done: number; total: number } | null;
  notice: string | null;
  onDismissNotice: () => void;
}

const FRAMING_OPTIONS: Array<{ id: CameraViewId; label: string }> = [
  { id: 'full', label: 'Entero' },
  { id: 'bust', label: 'Busto' },
  { id: 'face', label: 'Rostro' },
  { id: 'head', label: 'Cabeza' },
];

const TRANSITION_OPTIONS: Array<{ id: ViewTransitionDynamic; label: string }> = [
  { id: 'cut', label: 'Corte' },
  { id: 'anticipate_squash', label: 'Squash' },
  { id: 'smear_turn', label: 'Smear' },
  { id: 'soft_ease', label: 'Suave' },
];

function fmtTime(sec: number): string {
  const s = Math.max(0, sec);
  const mins = Math.floor(s / 60);
  const rem = (s - mins * 60).toFixed(1).padStart(4, '0');
  return `${String(mins).padStart(2, '0')}:${rem}`;
}

export const SceneMobileWorkspace: React.FC<SceneMobileWorkspaceProps> = ({
  scene,
  stageCanvasRef,
  onionCanvasRef,
  outputWidth,
  outputHeight,
  outputPresetLabel,
  showSafeGuides,
  onToggleSafeGuides,
  onionSkinEnabled,
  onToggleOnionSkin,
  playing,
  onTogglePlay,
  timeSec,
  onSeek,
  isLooped,
  onCycleLoop,
  waveformBars,
  sequenceCount,
  onOpenSequencer,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  isDemoActive,
  hasCustomTranscript,
  onNewScene,
  onDiscardScene,
  onLoadJsonFile,
  onLoadAudioFile,
  onClearAudio,
  onClearTranscript,
  onLoadDemo,
  onOpenShortcuts,
  hasLoadedAudio,
  hasTranscriptJson,
  onOpenLipSync,
  isAudioMuted,
  onToggleMute,
  playbackRate,
  onChangePlaybackRate,
  hasSecondaryAudio,
  onUploadSecondaryAudio,
  onUpdateSecondaryAudio,
  onRemoveSecondaryAudio,
  onToggleAudioPeakMouthScale,
  availableViews,
  mouthCharts,
  gestures,
  activeViewBeat,
  activeGestureBeat,
  selectedBlockKind,
  onSelectViewBeat,
  onSelectGestureBeat,
  onClearSelectedBlock,
  onUpdateViewBeat,
  onUpdateGestureBeat,
  onSplitAtPlayhead,
  onDuplicateBlock,
  onDeleteBlock,
  onToggleTrackLock,
  onChangeFps,
  bgMode,
  bgColor,
  onChangeBgMode,
  onChangeBgColor,
  onUploadBgImage,
  aiInstruction,
  onChangeAiInstruction,
  aiLoading,
  hasAiProposal,
  isSceneReadyForProduction,
  onRunAiDirector,
  onOpenAiDiff,
  onAutoDirectLocal,
  onRunScopedAi,
  scopedAiLoading,
  onExportWebm,
  onExportMp4,
  onExportPngZip,
  mp4Available,
  exportProgress,
  notice,
  onDismissNotice,
}) => {
  const [activeTool, setActiveTool] = useState<MobileDockTool>(null);
  const [blockTray, setBlockTray] = useState<MobileBlockTray>(null);
  const [scopedNote, setScopedNote] = useState('');
  const [showExportSheet, setShowExportSheet] = useState(false);
  const timelineRef = useRef<HTMLDivElement | null>(null);

  const missingMedia = !hasLoadedAudio || !hasTranscriptJson;
  const activeFps = resolveSceneFps(scene);
  const duration = Math.max(0.5, scene.durationSec || 12);
  const playheadPct = Math.max(0, Math.min(100, (timeSec / duration) * 100));

  const scrubTimeline = (clientX: number) => {
    const el = timelineRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(ratio * duration);
  };

  const toggleTool = (tool: MobileDockTool) => {
    onClearSelectedBlock();
    setBlockTray(null);
    setActiveTool((cur) => (cur === tool ? null : tool));
  };

  const currentBlockBeat =
    selectedBlockKind === 'view'
      ? activeViewBeat
      : selectedBlockKind === 'gesture'
        ? activeGestureBeat
        : undefined;

  const currentBlockLocked = Boolean(currentBlockBeat?.locked);
  const canDeleteCurrentBlock =
    selectedBlockKind === 'view'
      ? scene.viewBeats.length > 1
      : selectedBlockKind === 'gesture'
        ? scene.gestureBeats.length > 1
        : false;

  const handleToggleBlockLock = () => {
    if (!currentBlockBeat || !selectedBlockKind) return;
    if (selectedBlockKind === 'view') {
      onUpdateViewBeat(currentBlockBeat.id, { locked: !currentBlockBeat.locked });
    } else {
      onUpdateGestureBeat(currentBlockBeat.id, { locked: !currentBlockBeat.locked });
    }
  };

  const handleChangeBlockEasing = (easing: EasingPreset) => {
    if (!currentBlockBeat || !selectedBlockKind) return;
    if (selectedBlockKind === 'view') {
      onUpdateViewBeat(currentBlockBeat.id, { easing });
    } else {
      onUpdateGestureBeat(currentBlockBeat.id, { easing });
    }
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-52px)] w-full overflow-hidden bg-md-surface select-none">
      {/* 1. Minimal 1-row Top Bar (no duplicate controls) */}
      <div className="h-11 shrink-0 px-2.5 border-b border-md-outline-variant bg-md-surface-low flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={onOpenSequencer}
          className="px-2 py-1 text-[11px] font-medium rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface flex items-center gap-1 cursor-pointer shrink-0"
          title="Secuenciador de Escenas"
        >
          <Film className="w-3.5 h-3.5 text-md-primary" />
          <span>{sequenceCount}</span>
        </button>

        <div className="text-xs font-semibold text-md-on-surface truncate min-w-0 flex-1 px-1">
          {scene.name}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <SceneHeaderOverflowMenu
            isDemoActive={isDemoActive}
            hasCustomTranscript={hasCustomTranscript}
            onNewScene={onNewScene}
            onDiscardScene={onDiscardScene}
            onLoadJsonFile={onLoadJsonFile}
            onLoadDemo={onLoadDemo}
            onOpenShortcuts={onOpenShortcuts}
          />
          <button
            type="button"
            onClick={() => setShowExportSheet(true)}
            className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-md-primary text-md-on-primary flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exp</span>
          </button>
        </div>
      </div>

      {/* Transient slim notice */}
      {notice && (
        <div className="shrink-0 px-3 py-1 bg-md-secondary-container/70 border-b border-md-outline-variant text-[10px] text-md-on-secondary-container flex items-center justify-between gap-2">
          <span className="truncate">{notice}</span>
          <button type="button" onClick={onDismissNotice} className="cursor-pointer shrink-0">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* 2. Pinned Stage Canvas — Always visible at the top */}
      <div className="relative flex-1 min-h-[28dvh] bg-md-surface-lowest flex items-center justify-center overflow-hidden p-2">
        <div
          onClick={onTogglePlay}
          className="relative max-w-full max-h-full shadow-lg rounded-md overflow-hidden border border-md-outline-variant/60 cursor-pointer"
          style={{
            aspectRatio: `${outputWidth} / ${outputHeight}`,
            height: outputHeight >= outputWidth ? '100%' : 'auto',
            width: outputWidth > outputHeight ? '100%' : 'auto',
          }}
        >
          <canvas ref={stageCanvasRef} className="w-full h-full block touch-none" />
          <canvas
            ref={onionCanvasRef}
            className={`absolute inset-0 w-full h-full pointer-events-none ${
              onionSkinEnabled ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </div>

        {/* Minimal floating stage chips */}
        <div className="absolute top-2 left-2 text-[10px] font-mono px-1.5 py-0.5 rounded bg-md-surface-low/90 border border-md-outline-variant text-md-on-surface-variant pointer-events-none">
          {outputPresetLabel} · {activeFps}fps
        </div>
        <div className="absolute top-2 right-2 flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleSafeGuides}
            className={`px-1.5 py-1 text-[10px] rounded border flex items-center gap-1 cursor-pointer ${
              showSafeGuides
                ? 'border-sky-500/60 bg-sky-500/20 text-sky-900 dark:text-sky-100'
                : 'border-md-outline-variant bg-md-surface-low/90 text-md-on-surface'
            }`}
            title="Guías seguras"
          >
            <Grid className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onToggleOnionSkin}
            className={`px-1.5 py-1 text-[10px] rounded border flex items-center gap-1 cursor-pointer ${
              onionSkinEnabled
                ? 'border-amber-500/60 bg-amber-500/20 text-amber-900 dark:text-amber-100'
                : 'border-md-outline-variant bg-md-surface-low/90 text-md-on-surface'
            }`}
            title="Onion skin ±2"
          >
            <Layers className="w-3 h-3" />
            <span>±2</span>
          </button>
        </div>
      </div>

      {/* 3. Compact Transport + Touch Timeline */}
      <div className="shrink-0 border-t border-md-outline-variant bg-md-surface-low px-2.5 pt-1.5 pb-2 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePlay}
              className="w-7 h-7 rounded-full bg-md-primary text-md-on-primary flex items-center justify-center cursor-pointer"
              title={playing ? 'Pausar' : 'Reproducir'}
            >
              {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
            </button>
            <span className="text-[11px] font-mono tabular-nums text-md-on-surface">
              {fmtTime(timeSec)} <span className="text-md-on-surface-variant">/ {fmtTime(duration)}</span>
            </span>
          </div>
          <div className="flex items-center gap-1">
            <div className="flex items-center rounded border border-md-outline-variant bg-md-surface-lowest overflow-hidden mr-0.5">
              <button
                type="button"
                disabled={!canUndo}
                onClick={onUndo}
                className="p-1.5 text-md-on-surface disabled:opacity-30 disabled:pointer-events-none cursor-pointer border-r border-md-outline-variant"
                title="Deshacer"
                aria-label="Deshacer"
              >
                <Undo2 className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={onRedo}
                className="p-1.5 text-md-on-surface disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
                title="Rehacer"
                aria-label="Rehacer"
              >
                <Redo2 className="w-3 h-3" />
              </button>
            </div>
            <button
              type="button"
              onClick={onCycleLoop}
              className={`p-1.5 rounded border cursor-pointer ${
                isLooped
                  ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                  : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant'
              }`}
              title="Bucle"
            >
              <Repeat className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => onToggleTrackLock(selectedBlockKind === 'view' ? 'views' : 'gestures')}
              className={`p-1.5 rounded border cursor-pointer ${
                (selectedBlockKind === 'view' ? scene.trackLocks?.views : scene.trackLocks?.gestures)
                  ? 'border-amber-500/60 bg-amber-500/20 text-amber-800 dark:text-amber-200'
                  : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface-variant'
              }`}
              title="Bloquear pista activa"
            >
              {(selectedBlockKind === 'view' ? scene.trackLocks?.views : scene.trackLocks?.gestures) ? (
                <Lock className="w-3 h-3" />
              ) : (
                <Unlock className="w-3 h-3" />
              )}
            </button>
          </div>
        </div>

        {/* Scrubbable Multi-Track Timeline */}
        <div
          ref={timelineRef}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).closest('button')) return;
            scrubTimeline(e.clientX);
          }}
          onPointerMove={(e) => {
            if (e.buttons !== 1) return;
            if ((e.target as HTMLElement).closest('button')) return;
            scrubTimeline(e.clientX);
          }}
          className="relative space-y-1 touch-none"
        >
          {/* Waveform mini-strip */}
          <div className="h-5 w-full rounded bg-md-surface-container/60 border border-md-outline-variant/50 flex items-end gap-px px-0.5 overflow-hidden">
            {waveformBars.slice(0, 72).map((bar, idx) => (
              <div
                key={idx}
                className="flex-1 bg-md-primary/45 rounded-t-xs"
                style={{ height: `${Math.max(12, Math.round(bar * 100))}%` }}
              />
            ))}
          </div>

          {/* Planos track */}
          <div className="relative h-6 rounded bg-md-surface-container/60 border border-md-outline-variant/50 overflow-hidden">
            {scene.viewBeats.map((vb) => {
              const left = (vb.startSec / duration) * 100;
              const width = Math.max(4, ((vb.endSec - vb.startSec) / duration) * 100);
              const selected = selectedBlockKind === 'view' && activeViewBeat?.id === vb.id;
              return (
                <button
                  key={vb.id}
                  type="button"
                  onClick={() => {
                    onSelectViewBeat(vb.id);
                    setActiveTool(null);
                    setBlockTray(null);
                  }}
                  style={{ left: `${left}%`, width: `${width}%` }}
                  className={`absolute top-0.5 bottom-0.5 px-1 text-[9px] font-medium rounded border truncate flex items-center gap-0.5 cursor-pointer ${
                    selected
                      ? 'border-sky-500 bg-sky-500/25 text-sky-900 dark:text-sky-100'
                      : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                  }`}
                >
                  {vb.locked && <Lock className="w-2.5 h-2.5 shrink-0 text-amber-600" />}
                  <span className="truncate">{HEAD_ANGLE_LABELS[vb.ang]}</span>
                </button>
              );
            })}
          </div>

          {/* Líneas / Actuaciones track */}
          <div className="relative h-6 rounded bg-md-surface-container/60 border border-md-outline-variant/50 overflow-hidden">
            {scene.gestureBeats.map((gb) => {
              const left = (gb.startSec / duration) * 100;
              const width = Math.max(4, ((gb.endSec - gb.startSec) / duration) * 100);
              const selected = selectedBlockKind === 'gesture' && activeGestureBeat?.id === gb.id;
              const gName = gestures.find((g) => g.id === gb.gestureId)?.name ?? gb.gestureId;
              return (
                <button
                  key={gb.id}
                  type="button"
                  onClick={() => {
                    onSelectGestureBeat(gb.id);
                    setActiveTool(null);
                    setBlockTray(null);
                  }}
                  style={{ left: `${left}%`, width: `${width}%` }}
                  className={`absolute top-0.5 bottom-0.5 px-1 text-[9px] font-medium rounded border truncate flex items-center gap-0.5 cursor-pointer ${
                    selected
                      ? 'border-amber-500 bg-amber-500/25 text-amber-900 dark:text-amber-100'
                      : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                  }`}
                >
                  {gb.locked && <Lock className="w-2.5 h-2.5 shrink-0 text-amber-600" />}
                  <span className="truncate">{gName}</span>
                </button>
              );
            })}
          </div>

          {/* Playhead needle */}
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-md-primary pointer-events-none z-10"
            style={{ left: `${playheadPct}%` }}
          />
        </div>
      </div>

      {/* 4. Partial Collapsible Tray (max 33dvh — canvas stays visible above!) */}
      {(activeTool !== null || blockTray !== null) && (
        <div className="shrink-0 max-h-[33dvh] overflow-y-auto border-t border-md-outline-variant bg-md-surface px-3 py-2.5 space-y-2.5">
          {blockTray === 'curva' && currentBlockBeat && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-md-on-surface">
                  Curva · {selectedBlockKind === 'view' ? 'Plano' : 'Línea'}
                </span>
                <button type="button" onClick={() => setBlockTray(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5 text-md-on-surface-variant" />
                </button>
              </div>
              <EasingPresetPicker value={currentBlockBeat.easing} onChange={handleChangeBlockEasing} />
            </div>
          )}

          {blockTray === 'ia_bloque' && currentBlockBeat && selectedBlockKind && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-md-on-surface">
                  IA {selectedBlockKind === 'view' ? 'este plano' : 'esta línea'} ({fmtTime(currentBlockBeat.startSec)}–{fmtTime(currentBlockBeat.endSec)})
                </span>
                <button type="button" onClick={() => setBlockTray(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5 text-md-on-surface-variant" />
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={scopedNote}
                  onChange={(e) => setScopedNote(e.target.value)}
                  placeholder={selectedBlockKind === 'view' ? 'Ej. 3/4 más cerrado…' : 'Ej. más sorprendido…'}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface"
                />
                <button
                  type="button"
                  disabled={scopedAiLoading || !isSceneReadyForProduction || currentBlockLocked}
                  onClick={() => {
                    onRunScopedAi(selectedBlockKind, currentBlockBeat.id, scopedNote);
                    setScopedNote('');
                    setBlockTray(null);
                  }}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-md-primary text-md-on-primary cursor-pointer disabled:opacity-45"
                >
                  {scopedAiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Generar'}
                </button>
              </div>
            </div>
          )}

          {activeTool === 'medios' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-md-on-surface">Medios y FPS</span>
                <button type="button" onClick={() => setActiveTool(null)} className="cursor-pointer">
                  <X className="w-3.5 h-3.5 text-md-on-surface-variant" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {hasLoadedAudio ? (
                  <button
                    type="button"
                    onClick={onClearAudio}
                    className="px-2.5 py-2 text-[11px] rounded-lg border border-emerald-600/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-1 cursor-pointer"
                  >
                    <span className="truncate">{scene.audioName}</span>
                    <X className="w-3 h-3 shrink-0" />
                  </button>
                ) : (
                  <label className="px-2.5 py-2 text-[11px] rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface flex items-center justify-center gap-1.5 cursor-pointer">
                    <FileAudio className="w-3.5 h-3.5 text-md-primary" />
                    <span>Subir Audio</span>
                    <input type="file" accept="audio/*" onChange={onLoadAudioFile} className="hidden" />
                  </label>
                )}
                {hasTranscriptJson ? (
                  <button
                    type="button"
                    onClick={onClearTranscript}
                    className="px-2.5 py-2 text-[11px] rounded-lg border border-emerald-600/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-1 cursor-pointer"
                  >
                    <span className="truncate">{scene.transcriptName || 'JSON'}</span>
                    <X className="w-3 h-3 shrink-0" />
                  </button>
                ) : (
                  <label className="px-2.5 py-2 text-[11px] rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface flex items-center justify-center gap-1.5 cursor-pointer">
                    <FileJson className="w-3.5 h-3.5 text-md-primary" />
                    <span>Importar JSON</span>
                    <input type="file" accept=".json,application/json" onChange={onLoadJsonFile} className="hidden" />
                  </label>
                )}
              </div>
              {hasLoadedAudio && (
                <button
                  type="button"
                  onClick={onOpenLipSync}
                  className="w-full py-1.5 text-xs font-medium rounded-lg border border-md-primary/45 bg-md-secondary-container text-md-on-secondary-container flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>Sincronizar Boca (IA / Offline)</span>
                </button>
              )}
              <div className="grid grid-cols-4 gap-1.5">
                {VALID_EXPORT_FPS.map((fpsOpt) => (
                  <button
                    key={fpsOpt}
                    type="button"
                    onClick={() => onChangeFps(fpsOpt)}
                    className={`py-1 text-[10px] font-mono rounded border cursor-pointer ${
                      activeFps === fpsOpt
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                    }`}
                  >
                    {fpsOpt} fps
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTool === 'planos' && activeViewBeat && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-md-on-surface">
                  Plano activo ({fmtTime(activeViewBeat.startSec)}–{fmtTime(activeViewBeat.endSec)})
                </span>
                <button
                  type="button"
                  onClick={() => onSplitAtPlayhead('view')}
                  className="px-2 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface flex items-center gap-1 cursor-pointer"
                >
                  <Scissors className="w-3 h-3" />
                  Corte
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {availableViews.map((ang) => (
                  <button
                    key={ang}
                    type="button"
                    onClick={() => onUpdateViewBeat(activeViewBeat.id, { ang })}
                    className={`py-1.5 text-[10px] rounded border cursor-pointer ${
                      activeViewBeat.ang === ang
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                    }`}
                  >
                    {HEAD_ANGLE_LABELS[ang]}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1">
                {FRAMING_OPTIONS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onUpdateViewBeat(activeViewBeat.id, { framing: f.id })}
                    className={`py-1 text-[10px] rounded border cursor-pointer ${
                      activeViewBeat.framing === f.id
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {TRANSITION_OPTIONS.map((tr) => (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => onUpdateViewBeat(activeViewBeat.id, { transition: tr.id })}
                    className={`py-1 text-[10px] rounded border cursor-pointer ${
                      activeViewBeat.transition === tr.id
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                    }`}
                  >
                    {tr.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onUpdateViewBeat(activeViewBeat.id, { flipX: !activeViewBeat.flipX })}
                  className={`py-1 text-[10px] rounded border cursor-pointer ${
                    activeViewBeat.flipX
                      ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                      : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                  }`}
                >
                  Espejo
                </button>
              </div>
            </div>
          )}

          {activeTool === 'lineas' && activeGestureBeat && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-md-on-surface">
                  Línea ({fmtTime(activeGestureBeat.startSec)}–{fmtTime(activeGestureBeat.endSec)})
                </span>
                <button
                  type="button"
                  onClick={() => onSplitAtPlayhead('gesture')}
                  className="px-2 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface flex items-center gap-1 cursor-pointer"
                >
                  <Scissors className="w-3 h-3" />
                  Dividir
                </button>
              </div>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {gestures.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => onUpdateGestureBeat(activeGestureBeat.id, { gestureId: g.id })}
                    className={`px-2.5 py-1.5 text-[10px] rounded-lg border whitespace-nowrap cursor-pointer shrink-0 ${
                      activeGestureBeat.gestureId === g.id
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                    }`}
                  >
                    {g.name}
                  </button>
                ))}
              </div>
              {mouthCharts.length > 0 && (
                <div className="flex gap-1 overflow-x-auto">
                  {mouthCharts.map((mc) => (
                    <button
                      key={mc}
                      type="button"
                      onClick={() =>
                        onUpdateGestureBeat(activeGestureBeat.id, {
                          overrides: { ...(activeGestureBeat.overrides || {}), mouthChart: mc },
                        })
                      }
                      className={`px-2 py-1 text-[10px] rounded border whitespace-nowrap cursor-pointer shrink-0 ${
                        activeGestureBeat.overrides?.mouthChart === mc
                          ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                          : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                      }`}
                    >
                      {formatMouthLabel(mc)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTool === 'ia' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-md-on-surface">Dirección con IA</span>
                <button
                  type="button"
                  onClick={onAutoDirectLocal}
                  className="px-2 py-0.5 text-[10px] rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface flex items-center gap-1 cursor-pointer"
                >
                  <Wand2 className="w-3 h-3" />
                  Reglas locales
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={aiInstruction}
                  onChange={(e) => onChangeAiInstruction(e.target.value)}
                  placeholder="Ej. inicia serio en 3/4 y termina alegre…"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface"
                />
                <button
                  type="button"
                  disabled={aiLoading || !isSceneReadyForProduction}
                  onClick={onRunAiDirector}
                  className="px-3 py-1.5 text-xs font-medium rounded-lg bg-md-primary text-md-on-primary cursor-pointer disabled:opacity-45"
                >
                  {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Dirigir'}
                </button>
              </div>
              {hasAiProposal && (
                <button
                  type="button"
                  onClick={onOpenAiDiff}
                  className="w-full py-1.5 text-xs font-medium rounded-lg border border-md-primary/50 bg-md-secondary-container text-md-on-secondary-container cursor-pointer"
                >
                  Revisar diff de propuesta IA
                </button>
              )}
            </div>
          )}

          {activeTool === 'audio' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="px-2.5 py-1 text-[11px] rounded border border-md-outline-variant bg-md-surface-lowest text-md-on-surface flex items-center gap-1.5 cursor-pointer"
                >
                  {isAudioMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  <span>{isAudioMuted ? 'Silenciado' : 'Voz activa'}</span>
                </button>
                <div className="flex items-center gap-1">
                  {[0.75, 1, 1.25].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => onChangePlaybackRate(r)}
                      className={`px-2 py-1 text-[10px] font-mono rounded border cursor-pointer ${
                        playbackRate === r
                          ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                          : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                      }`}
                    >
                      {r}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between p-2 rounded-lg border border-md-outline-variant bg-md-surface-lowest text-xs">
                <div className="flex flex-col pr-2">
                  <span className="font-medium text-md-on-surface">Escala en picos de audio</span>
                  <span className="text-[10px] text-md-on-surface-variant">
                    {scene.enableAudioPeakMouthScale
                      ? 'Activo: la boca modula su escala ante picos fuertes.'
                      : 'Fijo: mantiene el tamaño natural 1:1 de los mouth charts.'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onToggleAudioPeakMouthScale}
                  className={`px-2.5 py-1 text-xs rounded-full border transition-colors cursor-pointer ${
                    scene.enableAudioPeakMouthScale
                      ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                      : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant'
                  }`}
                >
                  {scene.enableAudioPeakMouthScale ? 'Activo' : 'Desactivado'}
                </button>
              </div>
              <SceneSecondaryAudioPanel
                config={scene.secondaryAudio}
                durationSec={scene.durationSec}
                hasBlob={hasSecondaryAudio}
                onUploadFile={onUploadSecondaryAudio}
                onUpdateConfig={onUpdateSecondaryAudio}
                onRemove={onRemoveSecondaryAudio}
              />
            </div>
          )}

          {activeTool === 'fondo' && (
            <div className="space-y-2">
              <div className="grid grid-cols-4 gap-1.5">
                {(
                  [
                    ['transparent', 'Alfa'],
                    ['color', 'Color'],
                    ['image', 'Imagen'],
                    ['bg360', 'bg360'],
                  ] as const
                ).map(([mode, label]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onChangeBgMode(mode)}
                    className={`py-1.5 text-[11px] rounded-lg border cursor-pointer ${
                      bgMode === mode
                        ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container font-semibold'
                        : 'border-md-outline-variant bg-md-surface-lowest text-md-on-surface'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {bgMode === 'color' && (
                <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border border-md-outline-variant bg-md-surface-lowest text-xs text-md-on-surface">
                  <span>Color de fondo</span>
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => onChangeBgColor(e.target.value)}
                    className="w-8 h-6 rounded border-0 cursor-pointer"
                  />
                </label>
              )}
              {bgMode === 'image' && (
                <label className="w-full py-2 text-xs rounded-lg border border-md-outline-variant bg-md-surface-lowest text-md-on-surface flex items-center justify-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5 text-md-primary" />
                  <span>Subir imagen de fondo</span>
                  <input type="file" accept="image/*" onChange={onUploadBgImage} className="hidden" />
                </label>
              )}
              {bgMode === 'bg360' && (
                <p className="text-[11px] text-md-on-surface-variant">
                  Escenario 360° activo. Cambia a pantalla horizontal o escritorio para calibrar piso y puntos de cámara.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* 5. Single Bottom Dock (switches cleanly to Contextual Block Mode when a beat is selected) */}
      <div className="shrink-0 h-14 pb-safe border-t border-md-outline-variant bg-md-surface-container/95 backdrop-blur-md flex items-center justify-around px-1">
        {selectedBlockKind && currentBlockBeat ? (
          <>
            <button
              type="button"
              onClick={() => {
                onClearSelectedBlock();
                setBlockTray(null);
              }}
              className="flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] text-md-on-surface-variant cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Volver</span>
            </button>
            <button
              type="button"
              onClick={handleToggleBlockLock}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] cursor-pointer ${
                currentBlockLocked ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-md-on-surface'
              }`}
            >
              {currentBlockLocked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
              <span>{currentBlockLocked ? 'Fijo' : 'Candado'}</span>
            </button>
            <button
              type="button"
              disabled={currentBlockLocked}
              onClick={() => setBlockTray((t) => (t === 'ia_bloque' ? null : 'ia_bloque'))}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] cursor-pointer disabled:opacity-40 ${
                blockTray === 'ia_bloque' ? 'text-md-primary font-semibold' : 'text-md-on-surface'
              }`}
            >
              <Sparkles className="w-4 h-4" />
              <span>IA</span>
            </button>
            <button
              type="button"
              onClick={() => setBlockTray((t) => (t === 'curva' ? null : 'curva'))}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] cursor-pointer ${
                blockTray === 'curva' ? 'text-md-primary font-semibold' : 'text-md-on-surface'
              }`}
            >
              <Palette className="w-4 h-4" />
              <span>Curva</span>
            </button>
            <button
              type="button"
              onClick={() => onSplitAtPlayhead(selectedBlockKind)}
              className="flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] text-md-on-surface cursor-pointer"
            >
              <Scissors className="w-4 h-4" />
              <span>Dividir</span>
            </button>
            <button
              type="button"
              onClick={() => onDuplicateBlock(selectedBlockKind, currentBlockBeat.id)}
              className="flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] text-md-on-surface cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              <span>Copia</span>
            </button>
            <button
              type="button"
              disabled={!canDeleteCurrentBlock}
              onClick={() => {
                onDeleteBlock(selectedBlockKind, currentBlockBeat.id);
                onClearSelectedBlock();
                setBlockTray(null);
              }}
              className="flex flex-col items-center justify-center gap-0.5 px-2 py-1 text-[10px] text-rose-700 dark:text-rose-300 cursor-pointer disabled:opacity-35"
            >
              <Trash2 className="w-4 h-4" />
              <span>Borrar</span>
            </button>
          </>
        ) : (
          (
            [
              { id: 'medios' as const, label: 'Medios', Icon: Upload, dot: missingMedia },
              { id: 'planos' as const, label: 'Planos', Icon: Film, dot: false },
              { id: 'lineas' as const, label: 'Líneas', Icon: Layers, dot: false },
              { id: 'ia' as const, label: 'IA', Icon: Sparkles, dot: hasAiProposal },
              { id: 'audio' as const, label: 'Audio', Icon: Music, dot: false },
              { id: 'fondo' as const, label: 'Fondo', Icon: ImageIcon, dot: false },
            ] as const
          ).map(({ id, label, Icon, dot }) => {
            const active = activeTool === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => toggleTool(id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 flex-1 py-1 text-[10px] cursor-pointer transition-colors ${
                  active ? 'text-md-primary font-semibold' : 'text-md-on-surface-variant'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{label}</span>
                {dot && (
                  <span className="absolute top-1 right-1/4 w-1.5 h-1.5 rounded-full bg-amber-500" />
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Dedicated Export Modal Sheet (specific context only) */}
      {showExportSheet && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-black/55"
          onClick={() => {
            if (!exportProgress?.active) setShowExportSheet(false);
          }}
        >
          <div
            className="rounded-t-2xl border-t border-md-outline-variant bg-md-surface p-4 pb-safe space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-md-on-surface">
                Exportar · {activeFps} fps
              </h3>
              <button
                type="button"
                onClick={() => setShowExportSheet(false)}
                className="p-1 rounded border border-md-outline-variant cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {exportProgress?.active ? (
              <div className="space-y-1.5 py-2">
                <div className="text-xs text-md-on-surface">{exportProgress.label}</div>
                <div className="h-2 rounded-full bg-md-surface-container overflow-hidden">
                  <div
                    className="h-full bg-md-primary transition-all"
                    style={{
                      width: `${Math.min(
                        100,
                        Math.round((exportProgress.done / Math.max(1, exportProgress.total)) * 100)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={onExportWebm}
                  className="w-full py-2.5 px-3 text-xs font-medium rounded-xl bg-md-primary text-md-on-primary cursor-pointer"
                >
                  Exportar video WebM (con audio + BGM)
                </button>
                {mp4Available && (
                  <button
                    type="button"
                    onClick={onExportMp4}
                    className="w-full py-2.5 px-3 text-xs font-medium rounded-xl border border-md-outline-variant bg-md-surface-lowest text-md-on-surface cursor-pointer"
                  >
                    Exportar video MP4 (H.264 / AAC)
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExportPngZip}
                  className="w-full py-2.5 px-3 text-xs font-medium rounded-xl border border-md-outline-variant bg-md-surface-lowest text-md-on-surface cursor-pointer"
                >
                  Secuencia PNG + audio (ZIP)
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
