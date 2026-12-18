export type CharacterView = 'q3' | 'fr' | 'profile' | 'back34' | 'back0';
export type HeadAngle = CharacterView;

export type PoseAxis = 'yaw' | 'pitch' | 'body';

export type KeyExtreme = 'minus1' | 'zero' | 'plus1';

export type ReactionFlag = 'blush' | 'foreheadShadow' | 'sweatDrop' | 'angerVein';

export type Pivot9 =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'middle-center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export type InterpCurve = 'linear' | 'smoothstep' | 'easeOut' | 'twoStage';

export type HeadSlotId =
  | 'backHair'
  | 'farEar'
  | 'headBase'
  | 'frontHair'
  | 'middleLock'
  | 'nearEar'
  | 'faceGroup'
  | 'nose'
  | 'farEye'
  | 'nearEye'
  | 'farBrow'
  | 'nearBrow'
  | 'neck';

export type BodySlotId =
  | 'torso'
  | 'torsoShadow'
  | 'armRight'
  | 'armLeft'
  | 'legs'
  | 'neckBody';

export type BuiltInSlotId = HeadSlotId | BodySlotId;

export type RigSlotId = BuiltInSlotId | (string & {});

export interface LayerKeyTransform {
  dx: number;
  dy: number;
  scaleX: number; // 1.0 = 100%
  scaleY: number; // 1.0 = 100%
  rotation: number; // degrees clockwise (Photoshop convention)
  pivot9: Pivot9;
  curve: InterpCurve;
  midRatio: number; // used when curve === 'twoStage' (value at 0.5 normalized as fraction of extreme, e.g. 0.5)
  note?: string;
}

export type HeadKeyMap = Record<HeadSlotId, LayerKeyTransform>;
export type BodyKeyMap = Record<BodySlotId, LayerKeyTransform>;

export interface HeadAxisKeySet {
  minus1: HeadKeyMap;
  zero?: HeadKeyMap;
  plus1: HeadKeyMap;
  custom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  };
}

export interface BodyPoseKeySet {
  minus1: BodyKeyMap;
  zero?: BodyKeyMap;
  plus1: BodyKeyMap;
  custom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  };
  torsoShadowBaseQ3: number;
  torsoShadowBaseFr: number;
  neckFollowHeadPos: number;
  neckFollowHeadRot: number;
}

export interface RigPoseProfile {
  name: string;
  updatedAt: string;
  head3qYaw: HeadAxisKeySet;
  head3qPitch: HeadAxisKeySet;
  headFrontYaw: HeadAxisKeySet;
  headFrontPitch: HeadAxisKeySet;
  headProfileYaw?: HeadAxisKeySet;
  headProfilePitch?: HeadAxisKeySet;
  headBack34Yaw?: HeadAxisKeySet;
  headBack34Pitch?: HeadAxisKeySet;
  headBack0Yaw?: HeadAxisKeySet;
  headBack0Pitch?: HeadAxisKeySet;
  bodyPose: BodyPoseKeySet;
  /** Per-view body calibration (overrides shared bodyPose for a specific view) */
  bodyPoseByView?: Partial<Record<CharacterView, BodyPoseKeySet>>;
  /** Manual Z-order overrides per view (stacking rank index, higher draws on top) */
  zOverrides?: Partial<Record<CharacterView, Partial<Record<string, number>>>>;
}

export type ArmPoseCode = string;

export type EyeState =
  | 'Open'
  | 'Neutral'
  | 'Lower-Lifted'
  | 'Upper-Closed'
  | 'Narrowed'
  | 'Thin-Narrowed'
  | 'Wide-Open'
  | 'Softly-Closed'
  | 'Tight-Closed'
  | 'Closed'
  | (string & {});

export type BrowState =
  | 'Neutral'
  | 'Raised'
  | 'Upward'
  | 'Downward'
  | 'Furrowed'
  | 'Furrowed-Frown'
  | (string & {});

export type PupilChoice = 'auto' | 'Pupils' | 'Thin-Pupils-2' | 'Thin-Pupils' | (string & {});

export type MouthLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

export type MouthChartId = 'Neutral' | 'Smirk' | 'Angry' | 'Disgust' | 'Clenched';

export type MouthMode = 'rest' | MouthChartId;

export type TearLevel = 'none' | 'small' | 'big';

export type CameraViewId = 'full' | 'bust' | 'face' | 'head';

export interface ArmMotionOverride {
  rotDeg?: number;
  scaleX?: number;
  scaleY?: number;
  ghostPose?: ArmPoseCode;
  ghostAlpha?: number;
  forearmRotDeg?: number;
  forearmScaleX?: number;
  forearmScaleY?: number;
  handPose?: string;
}

export interface ExpressionState {
  ang: HeadAngle;
  view: CameraViewId;
  yaw: number; // -1..1
  pitch: number; // -1..1
  bodyTurn: number; // -1..1
  neck: number; // -1..1
  hairX: number; // -1..1
  hairY: number; // -1..1
  shadowFollow: boolean;
  eyeR: EyeState;
  eyeL: EyeState;
  pupR: PupilChoice;
  pupL: PupilChoice;
  gx: number;
  gy: number;
  clip: boolean;
  browR: BrowState;
  browL: BrowState;
  browRy: number;
  browLy: number;
  browRr: number;
  browLr: number;
  bpivot: 'center' | 'inner';
  mouthMode: MouthMode;
  rest: string;
  letter: string;
  tears: TearLevel;
  armR: ArmPoseCode;
  armL: ArmPoseCode;
  legsMode: 'auto' | 'front' | 'q3' | 'side' | 'back34' | 'back0';
  tsh: number | null;
  headDx: number;
  headDy: number;
  bodyDy: number;
  hairDy: number;
  flipX?: boolean;
  preserveMoleSide?: boolean;
  armOverrideR?: ArmMotionOverride;
  armOverrideL?: ArmMotionOverride;
  forearmRotR?: number;
  forearmRotL?: number;
  handR?: string;
  handL?: string;
  reactions?: Partial<Record<ReactionFlag, boolean>>;
  cloakX?: number;
  cloakY?: number;
  bodySquashX?: number;
  bodySquashY?: number;
  headSquashX?: number;
  headSquashY?: number;
  impactInvert?: boolean;
  impactFlash?: number;
  camShakeX?: number;
  camShakeY?: number;
}

export interface RawManifestNode {
  name: string;
  path: string;
  visible: boolean;
  type: 'group' | 'pixel';
  file?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  ox?: number;
  oy?: number;
  ow?: number;
  oh?: number;
  children?: RawManifestNode[];
}

export type RigRole =
  | 'headBase'
  | 'hair'
  | 'middleLock'
  | 'ear'
  | 'eye'
  | 'brow'
  | 'nose'
  | 'mouth'
  | 'neck'
  | 'shirt'
  | 'torso'
  | 'arm'
  | 'upperArm'
  | 'forearm'
  | 'hand'
  | 'legs'
  | 'reaction'
  | 'secondary'
  | 'custom';

export type RigSide = 'left' | 'right' | 'center' | 'side';

export type RigDepth = 'over' | 'under' | 'near' | 'far' | 'base' | 'shadow' | 'line';

export type RigLayerViewScope = 'shared' | HeadAngle;

export interface ParsedLayerTokens {
  role: RigRole;
  side?: RigSide;
  depth?: RigDepth;
  view: RigLayerViewScope;
  subRole?: string;
  confidence: 'exact' | 'inferred' | 'unclassified';
}

export type SlotProvenanceKind =
  | 'own'
  | 'shared'
  | 'mirrored'
  | 'png_custom'
  | 'legacy';

export interface ViewSlotOverride {
  sourceRawPath?: string;
  sharedFromView?: HeadAngle | 'shared';
  isPngSwap?: boolean;
  hidden?: boolean;
}

export interface RigLayerAsset {
  name: string;
  path: string;
  sourcePath: string;
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex: number;
  image: HTMLImageElement | HTMLCanvasElement;
  provenance?: SlotProvenanceKind;
  provenanceDetail?: string;
  isMirroredX?: boolean;
}

export interface DiscoveredArmPose {
  id: string;
  side: 'Left' | 'Right';
  pass: 'Behind' | 'Front';
  label: string;
  layerPaths: string[];
  isExtra: boolean;
}

export type CustomSlotParent =
  | 'headBase'
  | 'frontHair'
  | 'faceGroup'
  | 'neck'
  | 'torso'
  | 'legs'
  | 'armRight'
  | 'armLeft'
  | 'root';

export type CustomSlotDepth = 'backMost' | 'behindParent' | 'aboveParent' | 'frontMost';

export interface CustomRigSlotDef {
  id: string; // e.g. "custom_tail"
  label: string; // Human-readable name
  parentSlotId: CustomSlotParent;
  axisGroup: 'head' | 'body';
  zPosition: CustomSlotDepth;
  views: HeadAngle[] | 'all';
  defaultPivot9: Pivot9;
  sourcePaths: string[]; // One or more raw PSD paths (or expanded leaves of a PSD folder)
  viewOffsets?: Partial<Record<HeadAngle, { dx: number; dy: number; scale?: number }>>;
}

export interface VariantGroupAssignments {
  mouthFolder?: string;
  eyesLeftFolder?: string;
  eyesRightFolder?: string;
  browsLeftFolder?: string;
  browsRightFolder?: string;
  armsLeftBehindFolder?: string;
  armsLeftFrontFolder?: string;
  armsRightBehindFolder?: string;
  armsRightFrontFolder?: string;
  handsLeftFolder?: string;
  handsRightFolder?: string;
}

export interface RigViewAnchors {
  centerOffsetX: number;
  q3MouthOffsetX: number;
  q3NearEyeOffsetX: number;
  q3FarEarOffsetX: number;
}

export interface RigDefinition {
  id: string;
  name: string;
  isSystemDefault?: boolean;
  rigMode: 'aren_legacy' | 'flexible_standard';
  viewAnchors: RigViewAnchors;
  headPivot: { x: number; y: number };
  neckPivot: { x: number; y: number };
  bodySquashPivot: { x: number; y: number };
  variantFolders: VariantGroupAssignments;
  /** Optional per-view variant folder overrides (e.g. View-Side/Arm-Left-Over, View-3Q/Mouth) */
  viewVariantFolders?: Partial<Record<CharacterView, VariantGroupAssignments>>;
  customSlots: CustomRigSlotDef[];
  detectedViews?: CharacterView[];
  /** Per-view layer overrides (PNG swap, share from another view/layer, or hide) keyed by slot internal key */
  viewOverrides?: Partial<Record<CharacterView, Record<string, ViewSlotOverride>>>;
}

export interface RigCapabilities {
  hasQ3: boolean;
  hasFront: boolean;
  hasProfile: boolean;
  hasBack34: boolean;
  hasBack0: boolean;
  detectedViews?: CharacterView[];
  hasSplitArmsRight: boolean;
  hasSplitArmsLeft: boolean;
  handsRight: string[];
  handsLeft: string[];
  reactions: ReactionFlag[];
  hasSideHair: boolean;
  hasCloak: boolean;
  hasNose: boolean;
  hasEars: boolean;
  hasBrows: boolean;
  hasLegsFront?: boolean;
  hasLegsQ3?: boolean;
  hasLegsSide?: boolean;
  tripletNodesCount?: number;
  eyeStates: string[];
  closedEyeStates: string[];
  browStates: string[];
  restingMouths: string[];
  mouthCharts: MouthChartId[];
  mouthLetters: string[];
  armPosesRight: DiscoveredArmPose[];
  armPosesLeft: DiscoveredArmPose[];
  availableHeadSlots: HeadSlotId[];
  availableBodySlots: BodySlotId[];
  customSlots: CustomRigSlotDef[];
}

export interface RigAssetBundle {
  sourceName: string;
  isPsd: boolean;
  canvasWidth: number;
  canvasHeight: number;
  centerOffsetX: number;
  rawLayers: Record<
    string,
    { path: string; name: string; x: number; y: number; w: number; h: number; zIndex: number }
  >;
  rawImages: Record<string, HTMLImageElement | HTMLCanvasElement>;
  nodes: Record<string, RigLayerAsset>;
  slotMap: Record<string, string>; // internal alias path -> raw PSD/manifest path
  rigDefinition: RigDefinition;
  capabilities: RigCapabilities;
}

export interface CharacterLibraryEntry {
  id: string;
  name: string;
  sourceName: string;
  isSystemDefault?: boolean;
  updatedAt: string;
  canvasWidth: number;
  canvasHeight: number;
}

export interface LayerBounds {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface PhotoshopTransformEntry {
  slotId: string;
  label: string;
  layerPath: string;
  psdSourcePath: string | null;
  zOrder: number;
  sourceBounds: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
    centerX: number;
    centerY: number;
  };
  photoshopFreeTransform: {
    referencePoint9Grid: Pivot9;
    referencePointLabel: string;
    referencePointCanvasPx: { x: number; y: number };
    referencePointLocalPct: { x: number; y: number };
    deltaX_px: number;
    deltaY_px: number;
    scaleX_pct: number;
    scaleY_pct: number;
    rotation_deg: number;
  };
  targetBoundsAfterTransform: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
  interpolation: {
    curve: InterpCurve;
    midRatioAtHalf: number;
  };
  riggingNote: string;
}

export interface PhotoshopPoseExport {
  schemaVersion: '1.0.0';
  exporter: string;
  exportedAt: string;
  poseId: string;
  poseTitle: string;
  characterView: string;
  axis: PoseAxis;
  targetValue: number;
  psdCanvas: {
    width: number;
    height: number;
    units: 'px';
    rigCenterOffsetX: number;
  };
  coordinateNotes: string;
  layers: PhotoshopTransformEntry[];
}

