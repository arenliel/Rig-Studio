export type CharacterView = 'q3' | 'fr' | 'profile' | 'back34' | 'back0';
export type HeadAngle = CharacterView;

export type PoseAxis = 'yaw' | 'pitch' | 'body' | 'bodyPitch';

export type StudioAxis = 'yaw' | 'pitch';
export type StudioPreviewScope = 'both' | 'head' | 'body';
export type StudioInspectorMode = 'groups' | 'piece';
export type StudioGroupId =
  | 'headFace'
  | 'neckCollar'
  | 'bodyLegs'
  | 'arms';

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
  | 'mole'
  | 'faceHair'
  | 'nose'
  | 'farEye'
  | 'nearEye'
  | 'farBrow'
  | 'nearBrow'
  | 'sideHairRight'
  | 'sideHairLeft'
  | 'blush'
  | 'foreheadShadow'
  | 'sweatDrop'
  | 'angerVein'
  | 'neck'
  | 'neckShadow';

export type BodySlotId =
  | 'torso'
  | 'torsoShadow'
  | 'armRight'
  | 'armLeft'
  | 'legs'
  | 'legRight'
  | 'legLeft'
  | 'neckBody'
  | 'shirtBack'
  | 'cloak';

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
  editedManually?: boolean;
  note?: string;
}

export type HeadKeyMap = Record<HeadSlotId, LayerKeyTransform>;
export type BodyKeyMap = Record<BodySlotId, LayerKeyTransform>;

export interface FaceClusterDeformer {
  dx?: number;
  dy?: number;
  scaleX?: number;
  scaleY?: number;
}

export interface HeadAxisKeySet {
  minus1: HeadKeyMap;
  zero?: HeadKeyMap;
  plus1: HeadKeyMap;
  custom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  };
  /** Optional Live2D-style parent deformer for unified facial translation/foreshortening orthogonal to child parallax */
  faceCluster?: {
    minus1?: FaceClusterDeformer;
    plus1?: FaceClusterDeformer;
  };
}

export interface CervicalBodyYawAdjust {
  dx?: number;
  scaleX?: number;
  rotation?: number;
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
  /** Optional body-channel neck calibration for bodyTurn (Yaw) −1/+1 without clobbering Head neck keyframes */
  bodyNeckAdjust?: {
    minus1?: CervicalBodyYawAdjust;
    plus1?: CervicalBodyYawAdjust;
  };
}

export interface CervicalBodyPitchAdjust {
  dx?: number;
  dy?: number;
  scaleY?: number;
  rotation?: number;
}

export interface BodyAxisKeySet {
  minus1: BodyKeyMap;
  zero?: BodyKeyMap;
  plus1: BodyKeyMap;
  custom?: {
    minus1?: Record<string, LayerKeyTransform>;
    zero?: Record<string, LayerKeyTransform>;
    plus1?: Record<string, LayerKeyTransform>;
  };
  /** Optional user calibration for neck + head offset/compression on bodyPitch −1/+1 */
  cervicalAdjust?: {
    minus1?: CervicalBodyPitchAdjust;
    plus1?: CervicalBodyPitchAdjust;
  };
  /** Optional vertical coverage offset (px) for split forearms under upper arm during bodyPitch −1/+1 */
  forearmPitchOverlap?: {
    minus1?: { right?: number; left?: number };
    plus1?: { right?: number; left?: number };
  };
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
  /** Optional vertical body pitch/lean (-1 back .. +1 forward) */
  bodyPitch?: BodyAxisKeySet;
  /** Per-view vertical body pitch calibration */
  bodyPitchByView?: Partial<Record<CharacterView, BodyAxisKeySet>>;
  /** Manual Z-order overrides per view (legacy stacking rank offsets, kept for backward compatibility) */
  zOverrides?: Partial<Record<CharacterView, Partial<Record<string, number>>>>;
  /** Unified global draw order per view (bottom-to-top / backmost-to-frontmost ZStackEntryId list) */
  zStackOrder?: Partial<Record<CharacterView, string[]>>;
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

export type PupilChoice = 'auto' | 'Pupils' | 'Narrow-Pupils' | 'Wide-Pupils' | (string & {});

export type MouthLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H';

export type MouthChartId =
  | 'Neutral'
  | 'Smirk'
  | 'Angry'
  | 'Disgust'
  | 'Clenched'
  | (string & {});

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
  bodyPitch?: number; // -1 (atrás) .. +1 (adelante)
  bodyPitchFollowHead?: boolean;
  headRoll?: number; // -1..1 lateral Z tilt around skull/neck joint (~±22°)
  bodyRoll?: number; // -1..1 lateral Z torso sway around waist, legs fixed (~±14°)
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
  mouthScale?: number;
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
  camZoom?: number;
  camRollDeg?: number;
  stageOffsetX?: number;
  stageOffsetY?: number;
  stageScale?: number;
  bgParallax?: number;
  pipMode?: 'none' | 'corner_bl' | 'corner_br' | 'corner_tl' | 'corner_tr';
  pipShape?: 'rounded' | 'circle';
  bg360?: {
    active: boolean;
    floorHeightM: number;
    charX: number;
    charZ: number;
    charFacingDeg: number;
    isWalking: boolean;
    camYawDeg: number;
    camPitchDeg: number;
    camRollDeg: number;
    fovDeg: number;
    jumpOffsetM?: number;
  };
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
  | 'mole'
  | 'faceHair'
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

export type RigSide = 'left' | 'right' | 'center' | 'side' | 'near' | 'far';

export type RigDepth = 'over' | 'under' | 'base' | 'shadow' | 'line';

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

export type StandardArmIntent = 'rest' | 'palm' | 'point' | 'waist';

export interface DiscoveredArmPose {
  id: string;
  side: 'Left' | 'Right';
  pass: 'Behind' | 'Front';
  label: string;
  layerPaths: string[];
  isExtra: boolean;
  isSplit?: boolean;
  upperArmPath?: string;
  forearmPath?: string;
  matchAngle?: string;
  /** Views where this exact arm pose actually exists (undefined = shared across all views). */
  availableViews?: CharacterView[];
  /** Standard semantic arm intent ('rest' | 'palm' | 'point' | 'waist') detected or edited by the user. */
  intent?: StandardArmIntent;
  /** Editable display label for the pose's intent (defaults to ARM_INTENT_LABELS[intent]). */
  intentLabel?: string;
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

/** Opciones granulares de qué componentes hereda un hijo de su capa padre */
export interface ParentInheritanceFlags {
  inheritPosition: boolean;
  inheritRotation: boolean;
  inheritScale: boolean;
}

/** Anclaje de unión (socket) en espacio normalizado del slot padre o automático */
export interface SocketAnchorConfig {
  mode: 'auto' | 'manual';
  /** Coordenadas normalizadas [0..1] relativas al bounding box del PADRE en Bind Pose */
  parentAnchorNorm?: { x: number; y: number };
}

/** Regla de emparentamiento configurable por slot */
export interface SlotParentRule {
  /** ID del slot padre o 'root' si es capa raíz independiente */
  parentSlotId: RigSlotId | 'root';
  inheritance: ParentInheritanceFlags;
  socket?: SocketAnchorConfig;
}

/** Modo de integración para evitar doble desplazamiento en rigs pre-calibrados */
export type HierarchyCompensationMode = 'additive_from_bind' | 'socket_deltas_only';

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

export type ArmSegmentPass = 'Behind' | 'Front' | 'auto_view';

export type ArmElbowOrder =
  | 'upper_over_forearm'
  | 'forearm_over_upper'
  | 'auto';

export interface ArmPoseSegmentRule {
  /** Qué dibujo va delante en la unión del codo cuando ambos segmentos comparten paso */
  elbowOrder: ArmElbowOrder;
  /** Paso respecto al torso (permite separar Upper-Arm detrás y Forearm delante) */
  upperPass?: ArmSegmentPass;
  forearmPass?: ArmSegmentPass;
  /** Límites físicos seguros del codo en grados */
  forearmRotMinDeg?: number;
  forearmRotMaxDeg?: number;
  /** Pivotes normalizados [0..1] sobre el sprite del segmento */
  shoulderPivotNorm?: { x: number; y: number };
  elbowPivotNorm?: { x: number; y: number };
  /** Bloquear inversión del antebrazo si su silueta es asimétrica */
  lockForearmFlip?: boolean;
}

export interface ArmForearmLinkRule {
  /** Ruta del Upper-Arm vinculado 1:1 con este Forearm, o 'none' si el antebrazo va solo */
  upperArmPath?: string;
  /** Qué segmento se dibuja encima en la unión del codo */
  elbowOrder?: Exclude<ArmElbowOrder, 'auto'>;
  /** Límites físicos seguros del codo en grados */
  forearmRotMinDeg?: number;
  forearmRotMaxDeg?: number;
  /** Pivotes normalizados [0..1] */
  shoulderPivotNorm?: { x: number; y: number };
  elbowPivotNorm?: { x: number; y: number };
  /** Transformación precisa del Forearm como HIJO del Upper-Arm (en píxeles / grados / escala) */
  offsetX?: number;
  offsetY?: number;
  rotDeg?: number;
  scaleX?: number;
  scaleY?: number;
}

export interface ArmRigConfig {
  /** Regla por defecto por vista (ej. back34 / back0) */
  defaultByView?: Partial<Record<CharacterView, ArmPoseSegmentRule>>;
  /** Regla disparada por clave de Forearm (ej. "Forearm-PalmUp") o ID de pose de brazo */
  byPoseOrForearm?: Record<string, ArmPoseSegmentRule>;
  /** Overrides específicos cuando una pose/forearm cambia de regla según la vista */
  byViewAndPose?: Partial<Record<CharacterView, Record<string, ArmPoseSegmentRule>>>;
  /** Vinculación 1:1 y orden del codo guardados UNA VEZ POR POSE (clave estable: `${side}:${poseId}`) */
  forearmLinks?: Record<string, ArmForearmLinkRule>;
  /** Ajustes finos del antebrazo por vista (offsetX/Y, rotDeg, scaleX/Y, pivotes; clave estable: `${side}:${poseId}`) */
  forearmTransformsByView?: Partial<Record<CharacterView, Record<string, ArmForearmLinkRule>>>;
  /** Legacy: overrides combinados por vista (solo lectura de respaldo para rigs guardados previos) */
  forearmLinksByView?: Partial<Record<CharacterView, Record<string, ArmForearmLinkRule>>>;
}

export interface CustomArmCombination {
  id: string;
  side: 'Right' | 'Left';
  pass: 'Behind' | 'Front';
  upperArmPath: string;
  forearmPath: string;
  label?: string;
  isPngCustom?: boolean;
}

export type BodyPoseCategory =
  | 'neutral'
  | 'open'
  | 'assertive'
  | 'defensive'
  | 'confident'
  | 'closed';

export interface BodyPoseViewOverride {
  armR?: ArmPoseCode;
  armL?: ArmPoseCode;
  forearmRotR?: number;
  forearmRotL?: number;
  handR?: string;
  handL?: string;
  bodyTurn?: number;
  bodyDy?: number;
  bodySquashX?: number;
  bodySquashY?: number;
  legsMode?: ExpressionState['legsMode'];
}

export interface BodyPosePreset {
  id: string;
  name: string;
  category: BodyPoseCategory;
  isBuiltIn?: boolean;
  armR: ArmPoseCode;
  armL: ArmPoseCode;
  forearmRotR?: number;
  forearmRotL?: number;
  handR?: string;
  handL?: string;
  bodyTurn?: number;
  bodyDy?: number;
  bodySquashX?: number;
  bodySquashY?: number;
  legsMode?: ExpressionState['legsMode'];
  /** Configuración independiente por vista (Frontal 0, 3/4, etc.) */
  byView?: Partial<Record<CharacterView, BodyPoseViewOverride>>;
  /** Vistas donde esta pose funciona anatómicamente sin romperse */
  allowedViews: CharacterView[];
  /** Descripción breve para que el Director IA entienda cuándo usarla */
  aiUsageHint: string;
}

export type CharacterGuideTab = 'turnaround' | 'body_poses' | 'expressions';

export type AnimationStyle = 'fluida' | 'limitada' | 'personalizada';

export type AnimationChannelId =
  | 'cuerpo'
  | 'cabeza'
  | 'cabello'
  | 'boca'
  | 'ojos'
  | 'camara';

export interface ChannelCadenceConfig {
  cadence: 1 | 2 | 3 | 4;
  phase: number;
}

export type AnimationCadenceTable = Record<AnimationChannelId, ChannelCadenceConfig>;

export interface BridgePoseConfig {
  /** auto deduces extreme turn; custom overrides yaw/bodyTurn/pitch/bodyPitch in -1..1; off cuts directly */
  mode: 'auto' | 'custom' | 'off';
  yaw?: number;
  bodyTurn?: number;
  /** Optional headPitch (-1..1) for this bridge pose; when omitted, preserves active scene pitch */
  pitch?: number;
  /** Optional bodyPitch (-1..1) for this bridge pose; when omitted, preserves active scene bodyPitch */
  bodyPitch?: number;
}

export type TurnCalibrationGroupId = 'hair' | 'ears' | 'faceFeatures' | 'eyes';

export interface TurnCalibrationProfile {
  version: 1;
  /** Multiplicador global de intensidad de giro de cabeza (0.4..1.6; 1.0 = base) */
  globalIntensity: number;
  /** Multiplicadores por grupo anatómico (0.4..1.6; 1.0 = base) */
  groups: Record<TurnCalibrationGroupId, number>;
  /** Nota breve opcional (por ej. justificación de una propuesta IA) */
  rationale?: string;
}

export type VariantNoteCategory = 'mouthCharts' | 'restingMouths' | 'eyeStates' | 'browStates';

export type VariantAiNotes = Partial<Record<VariantNoteCategory, Record<string, string>>>;

export interface FacialRigRules {
  /** Pivote geométrico de rotación para las cejas en todo el rig. */
  browPivot?: 'center' | 'inner';
  /** Recortar pupilas dentro de la esclerótica al mover la mirada. */
  clipPupils?: boolean;
}

export interface ShadowRigRules {
  /** Sombra del cuello sigue el movimiento de la cabeza. */
  neckShadowFollowHead?: boolean;
  /** Offset horizontal base opcional de la sombra del torso legado (fallback si no existe por vista). */
  torsoShadowOffsetX?: number | null;
  /** Offset horizontal base opcional de la sombra del torso separado por vista. */
  torsoShadowOffsetXByView?: Partial<Record<HeadAngle, number | null>>;
}

export interface RigViewPivots {
  headPivot: { x: number; y: number };
  neckPivot: { x: number; y: number };
  bodySquashPivot: { x: number; y: number };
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
  /** Pivotes anatómicos calculados o calibrados por vista (si una vista no define propios, usa los globales). */
  pivotsByView?: Partial<Record<CharacterView, RigViewPivots>>;
  variantFolders: VariantGroupAssignments;
  /** Optional per-view variant folder overrides (e.g. View-Side/Arm-Left-Over, View-3Q/Mouth) */
  viewVariantFolders?: Partial<Record<CharacterView, VariantGroupAssignments>>;
  customSlots: CustomRigSlotDef[];
  detectedViews?: CharacterView[];
  /** Per-view layer overrides (PNG swap, share from another view/layer, or hide) keyed by slot internal key */
  viewOverrides?: Partial<Record<CharacterView, Record<string, ViewSlotOverride>>>;
  /** Jerarquía Padre-Hijo configurable por el rigger en Estudio */
  parentHierarchy?: Partial<Record<RigSlotId, SlotParentRule>>;
  /** Overrides opcionales de padre por vista (ej. perfil vs 3/4) */
  parentHierarchyByView?: Partial<Record<HeadAngle, Partial<Record<RigSlotId, SlotParentRule>>>>;
  /** Modo de compensación para rigs legacy vs nuevos rigs jerárquicos */
  hierarchyCompensation?: HierarchyCompensationMode;
  /** Reglas de profundidad/codo por Forearm, Pose de Brazo y Vista */
  armRigConfig?: ArmRigConfig;
  /** Combinaciones personalizadas (Upper-Arm + Forearm/PNG) creadas en Estudio */
  customArmCombinations?: CustomArmCombination[];
  /** Elenco de poses corporales base configurado en Estudio */
  bodyPoses?: BodyPosePreset[];
  /** Etiquetas e intenciones estándar editables por pose de brazo (clave: `${side}:${poseId}`) */
  armPoseIntents?: Record<string, { intent?: StandardArmIntent; label?: string }>;
  /** Poses puente opcionales por par de vistas (ej. "q3->fr", "fr->q3") para animación limitada */
  bridgePoses?: Record<string, BridgePoseConfig>;
  /** Calibración relativa de giro por personaje (global y por grupo anatómico) */
  turnCalibrationProfile?: TurnCalibrationProfile;
  /** Máscara de recorte contra la silueta de headBase (por defecto faceHair: true, mole: false) */
  clipToHeadBase?: Partial<Record<'faceHair' | 'mole' | 'foreheadShadow', boolean>>;
  /** Reglas constructivas del rostro calibradas en Estudio (pivote de cejas y recorte de pupilas) */
  facialRigRules?: FacialRigRules;
  /** Reglas constructivas de sombras calibradas en Estudio */
  shadowRigRules?: ShadowRigRules;
  /** Desactiva el espejado automático bidireccional en Frontal (útil para personajes asimétricos). */
  disableFrontalAutoMirror?: boolean;
  /** Notas descriptivas editables en Ficha Visual para explicar al Director IA cuándo usar cada variante dibujada */
  variantAiNotes?: VariantAiNotes;
}

export interface DiscoveredUpperArm {
  key: string;
  path: string;
  pass: 'Behind' | 'Front';
  angle?: string;
}

export type RigImportWarningCode =
  | 'q3_missing_far_eye'
  | 'q3_missing_far_brow'
  | 'profile_inherited_shared_mouth'
  | 'profile_inherited_shared_eye'
  | 'profile_inherited_shared_brow'
  | 'view_pivot_misaligned';

export interface RigImportWarning {
  code: RigImportWarningCode;
  view: HeadAngle;
  message: string;
}

export interface RigCapabilities {
  hasQ3: boolean;
  hasFront: boolean;
  hasProfile: boolean;
  hasBack34: boolean;
  hasBack0: boolean;
  detectedViews?: CharacterView[];
  /** Puntaje de completitud anatómica por vista detectada (mayor = más completa). */
  viewCompleteness?: Partial<Record<CharacterView, number>>;
  /** Advertencias estructurales y de respaldo emitidas al construir el rig. */
  importWarnings?: RigImportWarning[];
  hasSplitArmsRight: boolean;
  hasSplitArmsLeft: boolean;
  handsRight: string[];
  handsLeft: string[];
  availableUpperArmsRight?: DiscoveredUpperArm[];
  availableUpperArmsLeft?: DiscoveredUpperArm[];
  reactions: ReactionFlag[];
  hasSideHair: boolean;
  hasCloak: boolean;
  hasNose: boolean;
  hasEars: boolean;
  hasBrows: boolean;
  hasSeparatePupils?: boolean;
  pupilTypes?: string[];
  hasSmallTears?: boolean;
  hasBigTears?: boolean;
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
  refAnchors?: Array<{ view: HeadAngle; target: string; rawPath: string; dx: number; dy: number }>;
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

// ---------------------------------------------------------------------------
// Taller de gestos: Data-driven Animated Gesture Presets
// ---------------------------------------------------------------------------

export type AnimatedGestureChannel =
  | 'headBody'
  | 'eyes'
  | 'brows'
  | 'mouth'
  | 'arms'
  | 'effects';

export type AnimatedGestureMouthMode = 'none' | 'silence_only' | 'override';

export type AnimatedGestureTransition = 'hold' | 'cut' | 'smear' | 'bounce';

export type AnimatedGestureExitMode = 'return_to_base' | 'hold';

export type AnimatedGestureCategory =
  | 'Reacción'
  | 'Cuerpo'
  | 'Muletilla'
  | 'Ciclo'
  | 'Expresión'
  | 'Personalizado';

export interface AnimatedGestureKeyframe {
  id: string;
  label: string;
  /** Duration held/animated in 24fps frames (1..48). */
  durationFrames: number;
  transition: AnimatedGestureTransition;
  // Relative continuous deltas (auto-mirrored on flipX where horizontal)
  headYawDelta?: number;
  headPitchDelta?: number;
  headDy?: number;
  bodyTurnDelta?: number;
  bodyPitchDelta?: number;
  headRollDelta?: number;
  bodyRollDelta?: number;
  bodyDy?: number;
  gxDelta?: number;
  gyDelta?: number;
  browRyDelta?: number;
  browLyDelta?: number;
  browRrDelta?: number;
  browLrDelta?: number;
  // Discrete semantic/state overrides (applied only when channel is active)
  eyeR?: EyeState;
  eyeL?: EyeState;
  pupR?: PupilChoice;
  pupL?: PupilChoice;
  tears?: TearLevel;
  reactions?: Partial<Record<ReactionFlag, boolean>>;
  browR?: BrowState;
  browL?: BrowState;
  mouthChart?: MouthChartId;
  restMouth?: string;
  armIntentR?: StandardArmIntent;
  armIntentL?: StandardArmIntent;
  // Effects
  headSquashX?: number;
  headSquashY?: number;
  bodySquashX?: number;
  bodySquashY?: number;
  impactInvert?: boolean;
  camShake?: number;
}

export interface AnimatedGestureRequirements {
  /** If true, gesture is hidden when the character does not have separate pupils from sclera. */
  requireSeparatePupils?: boolean;
  requireEyes?: boolean;
  requireBrows?: boolean;
  requireMouth?: boolean;
  requireArms?: boolean;
  /** If true, requires at least one 0° -> 45° -> 75° arm ladder on the same Over/Under pass. */
  requireArmSmear45?: boolean;
  requiredEyeStates?: string[];
  requiredMouthCharts?: string[];
  requiredRestMouths?: string[];
}

export interface AnimatedGesturePreset {
  id: string;
  name: string;
  category: AnimatedGestureCategory;
  description: string;
  isBuiltIn: boolean;
  channels: AnimatedGestureChannel[];
  mouthMode: AnimatedGestureMouthMode;
  exitMode: AnimatedGestureExitMode;
  loopable: boolean;
  defaultRepeats?: number;
  /** Preview-only hints; never lock runtime to a specific view. */
  defaultView?: HeadAngle;
  defaultFraming?: CameraViewId;
  requires?: AnimatedGestureRequirements;
  keyframes: AnimatedGestureKeyframe[];
}


