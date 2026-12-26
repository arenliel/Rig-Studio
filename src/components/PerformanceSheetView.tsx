import { useState } from 'react';
import { RIG_CONSTANTS } from '../rig/defaultProfiles';
import type { GestureAction } from '../rig/sceneDirector';
import type {
  AnimatedGesturePreset,
  BodyPosePreset,
  ExpressionState,
  HeadAngle,
  RigAssetBundle,
  RigPoseProfile,
  VariantNoteCategory,
} from '../types/rig';
import { AnimationSimView } from './AnimationSimView';
import { ExpressionMatrixView, type GuideTabId } from './ExpressionMatrixView';
import { MouthActionView } from './MouthActionView';

export type PerformanceArea = 'workshop' | 'sheet';
export type WorkshopSubTab = 'gestures' | 'expressions' | 'poses' | 'speak';
export type SheetSubTab = Extract<GuideTabId, 'turnaround' | 'mouths' | 'eyes' | 'brows'>;

interface PerformanceSheetViewProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  currentExpr: ExpressionState;
  expressionLibrary: GestureAction[];
  animatedGestures: AnimatedGesturePreset[];
  initialArea?: PerformanceArea;
  area?: PerformanceArea;
  onAreaChange?: (area: PerformanceArea) => void;
  workshopTab?: WorkshopSubTab;
  onWorkshopTabChange?: (tab: WorkshopSubTab) => void;
  sheetTab?: SheetSubTab;
  onSheetTabChange?: (tab: SheetSubTab) => void;
  hideOuterHeader?: boolean;
  onChangeAngle: (ang: HeadAngle) => void;
  onSelectPatch: (patch: Partial<ExpressionState>) => void;
  onOpenLibraryItemInStudio: (item: GestureAction) => void;
  onUpsertLibraryItem: (item: GestureAction) => void;
  onDuplicateLibraryItem: (item: GestureAction) => void;
  onDeleteLibraryItem: (id: string) => void;
  onResetDefaultLibrary: () => void;
  onSaveBodyPose?: (pose: BodyPosePreset) => void;
  onDeleteBodyPose?: (poseId: string) => void;
  onUpsertAnimatedGesture?: (preset: AnimatedGesturePreset) => void;
  onDeleteAnimatedGesture?: (id: string) => void;
  onUpdateVariantAiNote?: (
    category: VariantNoteCategory,
    variantId: string,
    note: string
  ) => void;
  onOpenMontaje: () => void;
}

export function PerformanceSheetView({
  bundle,
  profile,
  currentExpr,
  expressionLibrary,
  animatedGestures,
  initialArea = 'workshop',
  area: controlledArea,
  onAreaChange,
  workshopTab: controlledWorkshopTab,
  onWorkshopTabChange,
  sheetTab: controlledSheetTab,
  onSheetTabChange,
  hideOuterHeader = false,
  onChangeAngle,
  onSelectPatch,
  onOpenLibraryItemInStudio,
  onUpsertLibraryItem,
  onDuplicateLibraryItem,
  onDeleteLibraryItem,
  onResetDefaultLibrary,
  onSaveBodyPose,
  onDeleteBodyPose,
  onUpsertAnimatedGesture,
  onDeleteAnimatedGesture,
  onUpdateVariantAiNote,
  onOpenMontaje,
}: PerformanceSheetViewProps) {
  const [internalArea, setInternalArea] = useState<PerformanceArea>(initialArea);
  const area = controlledArea ?? internalArea;
  const setArea = (next: PerformanceArea) => {
    setInternalArea(next);
    onAreaChange?.(next);
  };
  const [internalWorkshopTab, setInternalWorkshopTab] = useState<WorkshopSubTab>('gestures');
  const [internalSheetTab, setInternalSheetTab] = useState<SheetSubTab>('turnaround');
  const workshopTab = controlledWorkshopTab ?? internalWorkshopTab;
  const setWorkshopTab = (next: WorkshopSubTab) => {
    setInternalWorkshopTab(next);
    onWorkshopTabChange?.(next);
  };
  const sheetTab = controlledSheetTab ?? internalSheetTab;
  const setSheetTab = (next: SheetSubTab) => {
    setInternalSheetTab(next);
    onSheetTabChange?.(next);
  };

  const caps = bundle.capabilities;
  const hasEyes =
    caps.eyeStates.length > 0 || bundle.rigDefinition.rigMode === 'aren_legacy';
  const hasBrows =
    caps.browStates.length > 0 || bundle.rigDefinition.rigMode === 'aren_legacy';
  const eyeCount =
    caps.eyeStates.length > 0
      ? caps.eyeStates.length
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? RIG_CONSTANTS.eyes.length
        : 0;
  const browCount =
    caps.browStates.length > 0
      ? caps.browStates.length
      : bundle.rigDefinition.rigMode === 'aren_legacy'
        ? RIG_CONSTANTS.brows.length
        : 0;

  return (
    <div className="max-w-[1400px] mx-auto px-4 lg:px-6 py-4 lg:py-5 space-y-4 lg:space-y-5">
      {/* Unified Header (hidden when parent already shows Actuación y Ficha strip) */}
      {!hideOuterHeader && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-md-outline-variant pb-4">
          <div className="min-w-0">
            <h1 className="text-xl font-semibold text-md-on-surface truncate">
              Actuación y Ficha · {bundle.rigDefinition.name || 'Personaje'}
            </h1>
            <p className="text-xs text-md-on-surface-variant mt-1">
              Biblioteca de gestos, prueba rápida de habla y ficha visual exportable.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="flex items-center gap-0.5 p-1 bg-md-surface-container border border-md-outline-variant rounded-lg">
              <button
                type="button"
                onClick={() => setArea('workshop')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  area === 'workshop'
                    ? 'bg-md-secondary-container text-md-on-secondary-container'
                    : 'text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                Biblioteca y Taller
              </button>
              <button
                type="button"
                onClick={() => setArea('sheet')}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  area === 'sheet'
                    ? 'bg-md-secondary-container text-md-on-secondary-container'
                    : 'text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                Ficha Visual
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contextual Sub-navigation Strip */}
      {area === 'workshop' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 border-b border-md-outline-variant pb-2">
            {(
              [
                ['gestures', 'Gestos animados'],
                ['expressions', `Expresiones (${expressionLibrary.length})`],
                ['poses', 'Poses corporales'],
                ['speak', 'Probar hablando'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setWorkshopTab(id)}
                className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  workshopTab === id
                    ? 'border-md-primary text-md-on-surface'
                    : 'border-transparent text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {workshopTab === 'gestures' && (
            <AnimationSimView
              embedded
              bundle={bundle}
              profile={profile}
              baseExpr={currentExpr}
              animatedGestures={animatedGestures}
              onUpsertAnimatedGesture={onUpsertAnimatedGesture}
              onDeleteAnimatedGesture={onDeleteAnimatedGesture}
            />
          )}

          {workshopTab === 'expressions' && (
            <ExpressionMatrixView
              embeddedTab="library"
              bundle={bundle}
              profile={profile}
              currentExpr={currentExpr}
              expressionLibrary={expressionLibrary}
              onSelectPatch={onSelectPatch}
              onOpenLibraryItemInStudio={onOpenLibraryItemInStudio}
              onUpsertLibraryItem={onUpsertLibraryItem}
              onDuplicateLibraryItem={onDuplicateLibraryItem}
              onDeleteLibraryItem={onDeleteLibraryItem}
              onResetDefaultLibrary={onResetDefaultLibrary}
              onSaveBodyPose={onSaveBodyPose}
              onDeleteBodyPose={onDeleteBodyPose}
              onUpdateVariantAiNote={onUpdateVariantAiNote}
              onOpenMontaje={onOpenMontaje}
            />
          )}

          {workshopTab === 'poses' && (
            <ExpressionMatrixView
              embeddedTab="body_poses"
              bundle={bundle}
              profile={profile}
              currentExpr={currentExpr}
              expressionLibrary={expressionLibrary}
              onSelectPatch={onSelectPatch}
              onOpenLibraryItemInStudio={onOpenLibraryItemInStudio}
              onUpsertLibraryItem={onUpsertLibraryItem}
              onDuplicateLibraryItem={onDuplicateLibraryItem}
              onDeleteLibraryItem={onDeleteLibraryItem}
              onResetDefaultLibrary={onResetDefaultLibrary}
              onSaveBodyPose={onSaveBodyPose}
              onDeleteBodyPose={onDeleteBodyPose}
              onUpdateVariantAiNote={onUpdateVariantAiNote}
              onOpenMontaje={onOpenMontaje}
            />
          )}

          {workshopTab === 'speak' && (
            <MouthActionView
              embedded
              bundle={bundle}
              profile={profile}
              ang={currentExpr.ang}
              onChangeAngle={onChangeAngle}
            />
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-md-outline-variant pb-2">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['turnaround', 'Turnaround y Hoja'],
                  ['mouths', 'Bocas y Fonemas'],
                  ...(hasEyes ? ([['eyes', `Ojos (${eyeCount})`]] as const) : []),
                  ...(hasBrows ? ([['brows', `Cejas (${browCount})`]] as const) : []),
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSheetTab(id)}
                  className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    sheetTab === id
                      ? 'border-md-primary text-md-on-surface'
                      : 'border-transparent text-md-on-surface-variant hover:text-md-on-surface'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenMontaje}
              className="text-xs font-medium text-md-on-surface-variant hover:text-md-on-surface underline underline-offset-2 cursor-pointer whitespace-nowrap"
            >
              Auditoría y capas faltantes en Montaje →
            </button>
          </div>

          <ExpressionMatrixView
            embeddedTab={sheetTab}
            bundle={bundle}
            profile={profile}
            currentExpr={currentExpr}
            expressionLibrary={expressionLibrary}
            onSelectPatch={onSelectPatch}
            onOpenLibraryItemInStudio={onOpenLibraryItemInStudio}
            onUpsertLibraryItem={onUpsertLibraryItem}
            onDuplicateLibraryItem={onDuplicateLibraryItem}
            onDeleteLibraryItem={onDeleteLibraryItem}
            onResetDefaultLibrary={onResetDefaultLibrary}
            onSaveBodyPose={onSaveBodyPose}
            onDeleteBodyPose={onDeleteBodyPose}
            onUpdateVariantAiNote={onUpdateVariantAiNote}
            onOpenMontaje={onOpenMontaje}
          />
        </div>
      )}
    </div>
  );
}
