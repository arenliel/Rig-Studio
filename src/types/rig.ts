export type HeadAngle = 'q3' | 'fr' | 'profile' | 'back34' | 'back0';

export type PoseAxis = 'yaw' | 'pitch' | 'body';

export type KeyExtreme = 'minus1' | 'plus1';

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

export type RigSlotId = HeadSlotId | BodySlotId;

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

export interface RigPoseProfile {
  name: string;
  updatedAt: string;
  head3qYaw: {
    minus1: HeadKeyMap;
    plus1: HeadKeyMap;
  };
  head3qPitch: {
    minus1: HeadKeyMap;
    plus1: HeadKeyMap;
  };
  headFrontYaw: {
    minus1: HeadKeyMap;
    plus1: HeadKeyMap;
  };
  headFrontPitch: {
    minus1: HeadKeyMap;
    plus1: HeadKeyMap;
  };
  headProfileYaw?: {
    minus1: HeadKeyMap;
    plus1: HeadKeyMap;
  };
  headProfilePitch?: {
    minus1: HeadKeyMap;
    plus1: HeadKeyMap;
  };
  headBack34Yaw?: {
    minus1: HeadKeyMap;
    plus1: HeadKeyMap;
  };
  headBack34Pitch?: {
    minus1: HeadKeyMap;
    plus1: HeadKeyMap;
  };
  headBack0Yaw?: {
    minus1: HeadKeyMap;
    plus1: HeadKeyMap;
  };
  headBack0Pitch?: {
    minus1: HeadKeyMap;
    plus1: HeadKeyMap;
  };
  bodyPose: {
    minus1: BodyKeyMap;
    plus1: BodyKeyMap;
    torsoShadowBaseQ3: number;
    torsoShadowBaseFr: number;
    neckFollowHeadPos: number;
    neckFollowHeadRot: number;
  };
  /** Manual Z-order overrides per head angle (stacking rank index, higher draws on top) */
  zOverrides?: Partial<Record<HeadAngle, Partial<Record<RigSlotId, number>>>>;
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
  | 'Closed';

export type BrowState =
  | 'Neutral'
  | 'Raised'
  | 'Upward'
  | 'Downward'
  | 'Furrowed'
  | 'Furrowed-Frown';

export type PupilChoice = 'auto' | 'Pupils' | 'Thin-Pupils-2' | 'Thin-Pupils';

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
  legsMode: 'auto' | 'front' | 'side';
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
}

export interface DiscoveredArmPose {
  id: string;
  side: 'Left' | 'Right';
  pass: 'Behind' | 'Front';
  label: string;
  layerPaths: string[];
  isExtra: boolean;
}

export interface RigCapabilities {
  hasProfile: boolean;
  hasBack34: boolean;
  hasBack0: boolean;
  hasSplitArmsRight: boolean;
  hasSplitArmsLeft: boolean;
  handsRight: string[];
  handsLeft: string[];
  reactions: ReactionFlag[];
  hasSideHair: boolean;
  hasCloak: boolean;
  armPosesRight: DiscoveredArmPose[];
  armPosesLeft: DiscoveredArmPose[];
  mouthCharts: MouthChartId[];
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
  capabilities: RigCapabilities;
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
  exporter: 'Aren Rig Studio';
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
