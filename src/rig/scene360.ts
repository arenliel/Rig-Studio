import type { CameraViewId, HeadAngle } from '../types/rig';

export type Scene360Format = 'equirectangular' | 'cubemap';
export type CubemapFaceId = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';

export const CUBEMAP_FACE_ORDER: CubemapFaceId[] = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

export const CUBEMAP_FACE_META: Record<
  CubemapFaceId,
  { short: string; label: string; hint: string }
> = {
  px: { short: '+X', label: 'Derecha (+X)', hint: 'Pared derecha al mirar al frente' },
  nx: { short: '-X', label: 'Izquierda (-X)', hint: 'Pared izquierda al mirar al frente' },
  py: { short: '+Y', label: 'Arriba (+Y)', hint: 'Techo o cielo' },
  ny: { short: '-Y', label: 'Abajo (-Y)', hint: 'Suelo o piso' },
  pz: { short: '+Z', label: 'Atrás (+Z)', hint: 'Detrás de la cámara (o +Z)' },
  nz: { short: '-Z', label: 'Frente (-Z)', hint: 'Frente principal (o -Z)' },
};

export interface FloorWaypoint360 {
  id: string;
  label: string;
  /** World X coordinate on virtual floor Y = 0 (meters). */
  x: number;
  /** World Z coordinate on virtual floor Y = 0 (meters). Camera forward at yaw=0 is -Z. */
  z: number;
  /** Optional suggested body yaw angle (degrees, 0 = -Z, 180 = +Z). */
  defaultFacingDeg?: number;
}

export interface Scene360Config {
  format: Scene360Format;
  /** Camera height above virtual floor Y = 0 in meters (0.5..4.0). */
  floorHeightM: number;
  /** Default vertical field of view in degrees (35..100). */
  defaultFovDeg: number;
  /** Default camera horizontal yaw in degrees (-180..180, + = turn right). */
  defaultYawDeg: number;
  /** Default camera vertical pitch in degrees (-65..65, - = look down). */
  defaultPitchDeg: number;
  /** Named safe walkable waypoints placed on the 360° floor. */
  waypoints: FloorWaypoint360[];
  /** Stored original filenames when using 6-face cubemap format. */
  cubemapFaceNames?: Partial<Record<CubemapFaceId, string | null>>;
}

export type Scene360CameraMode = 'follow' | 'manual';
export type Scene360FacingMode = 'camera' | 'walk_dir' | 'custom';

export interface Beat360Config {
  waypointFromId?: string;
  waypointToId?: string;
  cameraMode?: Scene360CameraMode;
  /** Manual camera horizontal yaw (-180..180 deg) when cameraMode === 'manual'. */
  camYawDeg?: number;
  /** Manual camera pitch (-65..65 deg) when cameraMode === 'manual'. */
  camPitchDeg?: number;
  /** Per-beat vertical FOV (35..100 deg). */
  fovDeg?: number;
  /** Optional framing offset in 'follow' mode (-30..30 deg). */
  followYawOffsetDeg?: number;
  /** How character faces while standing/walking during this beat. */
  facingMode?: Scene360FacingMode;
  /** Custom world facing angle (deg) when facingMode === 'custom'. */
  facingYawDeg?: number;
}

export interface Evaluated360State {
  active: boolean;
  floorHeightM: number;
  /** Character ground position in meters on Y = 0. */
  charX: number;
  charZ: number;
  /** Character world facing angle in degrees (0 = -Z, +90 = +X, 180 = +Z). */
  charFacingDeg: number;
  /** True while walking from waypointFromId to waypointToId. */
  isWalking: boolean;
  /** Camera orientation & lens. */
  camYawDeg: number;
  camPitchDeg: number;
  camRollDeg: number;
  fovDeg: number;
  /** Projected feet position & character pixel height on output canvas. */
  visible: boolean;
  screenX: number;
  screenY: number;
  charPixelHeight: number;
  distanceM: number;
  depthM: number;
  /** Flattening factor for elliptical floor contact shadow (0.3..1.0). */
  shadowTiltFactor: number;
}

export const DEFAULT_FLOOR_WAYPOINT_360: FloorWaypoint360 = {
  id: 'wp_centro',
  label: 'Centro',
  x: 0,
  z: -3.2,
};

export const DEFAULT_SCENE_360_CONFIG: Scene360Config = {
  format: 'equirectangular',
  floorHeightM: 1.55,
  defaultFovDeg: 62,
  defaultYawDeg: 0,
  defaultPitchDeg: -8,
  waypoints: [{ ...DEFAULT_FLOOR_WAYPOINT_360 }],
};

/** Assumed full standing character height in virtual meters for natural perspective scale. */
export const CHARACTER_HEIGHT_M = 1.65;
export const MAX_FLOOR_DISTANCE_M = 28;
export const MIN_FLOOR_HEIGHT_M = 0.5;
export const MAX_FLOOR_HEIGHT_M = 4.0;

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function normalizeDeg180(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d === -180) d = 180;
  return d;
}

export function lerpAngleDeg(a: number, b: number, t: number): number {
  const diff = normalizeDeg180(b - a);
  return normalizeDeg180(a + diff * t);
}

export function resolveScene360Config(raw?: Partial<Scene360Config> | null): Scene360Config {
  if (!raw) {
    return {
      ...DEFAULT_SCENE_360_CONFIG,
      waypoints: [{ ...DEFAULT_FLOOR_WAYPOINT_360 }],
    };
  }
  const format: Scene360Format = raw.format === 'cubemap' ? 'cubemap' : 'equirectangular';
  const floorHeightM =
    typeof raw.floorHeightM === 'number' && Number.isFinite(raw.floorHeightM)
      ? clamp(raw.floorHeightM, MIN_FLOOR_HEIGHT_M, MAX_FLOOR_HEIGHT_M)
      : DEFAULT_SCENE_360_CONFIG.floorHeightM;
  const defaultFovDeg =
    typeof raw.defaultFovDeg === 'number' && Number.isFinite(raw.defaultFovDeg)
      ? clamp(raw.defaultFovDeg, 35, 100)
      : DEFAULT_SCENE_360_CONFIG.defaultFovDeg;
  const defaultYawDeg =
    typeof raw.defaultYawDeg === 'number' && Number.isFinite(raw.defaultYawDeg)
      ? normalizeDeg180(raw.defaultYawDeg)
      : DEFAULT_SCENE_360_CONFIG.defaultYawDeg;
  const defaultPitchDeg =
    typeof raw.defaultPitchDeg === 'number' && Number.isFinite(raw.defaultPitchDeg)
      ? clamp(raw.defaultPitchDeg, -65, 65)
      : DEFAULT_SCENE_360_CONFIG.defaultPitchDeg;

  const rawWaypoints = Array.isArray(raw.waypoints) ? raw.waypoints : [];
  const waypoints: FloorWaypoint360[] = rawWaypoints
    .filter(
      (wp): wp is FloorWaypoint360 =>
        Boolean(wp) &&
        typeof wp.id === 'string' &&
        wp.id.trim().length > 0 &&
        typeof wp.x === 'number' &&
        Number.isFinite(wp.x) &&
        typeof wp.z === 'number' &&
        Number.isFinite(wp.z)
    )
    .slice(0, 32)
    .map((wp, idx) => ({
      id: wp.id.trim(),
      label:
        typeof wp.label === 'string' && wp.label.trim().length > 0
          ? wp.label.trim().slice(0, 36)
          : `P${idx + 1}`,
      x: clamp(Number(wp.x.toFixed(3)), -MAX_FLOOR_DISTANCE_M, MAX_FLOOR_DISTANCE_M),
      z: clamp(Number(wp.z.toFixed(3)), -MAX_FLOOR_DISTANCE_M, MAX_FLOOR_DISTANCE_M),
      ...(typeof wp.defaultFacingDeg === 'number' && Number.isFinite(wp.defaultFacingDeg)
        ? { defaultFacingDeg: normalizeDeg180(wp.defaultFacingDeg) }
        : {}),
    }));

  const safeWaypoints =
    waypoints.length > 0 ? waypoints : [{ ...DEFAULT_FLOOR_WAYPOINT_360 }];

  const cubemapFaceNames: Partial<Record<CubemapFaceId, string | null>> | undefined =
    raw.cubemapFaceNames && typeof raw.cubemapFaceNames === 'object'
      ? Object.fromEntries(
          CUBEMAP_FACE_ORDER.filter((f) => f in raw.cubemapFaceNames!).map((f) => [
            f,
            typeof raw.cubemapFaceNames![f] === 'string' ? raw.cubemapFaceNames![f] : null,
          ])
        )
      : undefined;

  return {
    format,
    floorHeightM,
    defaultFovDeg,
    defaultYawDeg,
    defaultPitchDeg,
    waypoints: safeWaypoints,
    ...(cubemapFaceNames ? { cubemapFaceNames } : {}),
  };
}

/**
 * Matches uploaded image filenames to cubemap faces (+X, -X, +Y, -Y, +Z, -Z).
 */
export function matchCubemapFaceFromFilename(filename: string): CubemapFaceId | null {
  const base = filename
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-z0-9+_-]+/g, '_');

  const rules: Array<[CubemapFaceId, RegExp]> = [
    ['px', /(^|[_-])(px|posx|\+x|right|east)([_-]|$)/],
    ['nx', /(^|[_-])(nx|negx|-x|left|west)([_-]|$)/],
    ['py', /(^|[_-])(py|posy|\+y|top|up|ceil|ceiling|sky)([_-]|$)/],
    ['ny', /(^|[_-])(ny|negy|-y|bottom|down|floor|ground)([_-]|$)/],
    ['pz', /(^|[_-])(pz|posz|\+z|back|south|rear)([_-]|$)/],
    ['nz', /(^|[_-])(nz|negz|-z|front|north)([_-]|$)/],
  ];

  for (const [face, rx] of rules) {
    if (rx.test(base)) return face;
  }

  // Fallback suffix letter (_r, _l, _u, _d, _f, _b)
  const suffixMatch = base.match(/(?:^|[_-])([rludfb])$/);
  if (suffixMatch) {
    switch (suffixMatch[1]) {
      case 'r':
        return 'px';
      case 'l':
        return 'nx';
      case 'u':
        return 'py';
      case 'd':
        return 'ny';
      case 'b':
        return 'pz';
      case 'f':
        return 'nz';
    }
  }

  return null;
}

export function getCameraBasis(yawDeg: number, pitchDeg: number, rollDeg = 0) {
  const yawRad = (yawDeg * Math.PI) / 180;
  const pitchRad = (clamp(pitchDeg, -85, 85) * Math.PI) / 180;
  const rollRad = (rollDeg * Math.PI) / 180;

  const cy = Math.cos(yawRad);
  const sy = Math.sin(yawRad);
  const cp = Math.cos(pitchRad);
  const sp = Math.sin(pitchRad);

  // Forward at yaw=0, pitch=0 is (0, 0, -1). +yaw turns right toward +X.
  const fwd = { x: sy * cp, y: sp, z: -cy * cp };
  const right0 = { x: cy, y: 0, z: sy };
  // up0 = cross(right0, fwd)
  const up0 = {
    x: right0.y * fwd.z - right0.z * fwd.y,
    y: right0.z * fwd.x - right0.x * fwd.z,
    z: right0.x * fwd.y - right0.y * fwd.x,
  };

  if (Math.abs(rollRad) <= 1e-6) {
    return { fwd, right: right0, up: up0 };
  }

  const cr = Math.cos(rollRad);
  const sr = Math.sin(rollRad);
  // Matches Three.js YXZ euler with rotation.z = rollRad
  const right = {
    x: cr * right0.x + sr * up0.x,
    y: cr * right0.y + sr * up0.y,
    z: cr * right0.z + sr * up0.z,
  };
  const up = {
    x: -sr * right0.x + cr * up0.x,
    y: -sr * right0.y + cr * up0.y,
    z: -sr * right0.z + cr * up0.z,
  };
  return { fwd, right, up };
}

export function getFocalPx(outHeight: number, fovDeg: number): number {
  const safeH = Math.max(2, outHeight);
  const halfFovRad = (clamp(fovDeg, 10, 120) * Math.PI) / 360;
  return (safeH * 0.5) / Math.max(1e-4, Math.tan(halfFovRad));
}

export interface GroundProjectionResult {
  visible: boolean;
  screenX: number;
  screenY: number;
  charPixelHeight: number;
  depthM: number;
  distanceM: number;
  focalPx: number;
  shadowTiltFactor: number;
}

/**
 * Projects a virtual ground-plane point (x, 0, z) onto screen coordinates
 * for a 360° camera located at (0, floorHeightM, 0).
 */
export function projectFloorPointToScreen(params: {
  x: number;
  z: number;
  floorHeightM: number;
  camYawDeg: number;
  camPitchDeg: number;
  camRollDeg?: number;
  fovDeg: number;
  outWidth: number;
  outHeight: number;
  charScale?: number;
}): GroundProjectionResult {
  const {
    x,
    z,
    floorHeightM,
    camYawDeg,
    camPitchDeg,
    camRollDeg = 0,
    fovDeg,
    outWidth,
    outHeight,
    charScale = 1,
  } = params;

  const { fwd, right, up } = getCameraBasis(camYawDeg, camPitchDeg, camRollDeg);
  const focalPx = getFocalPx(outHeight, fovDeg);
  const dx = x;
  const dy = -floorHeightM;
  const dz = z;

  const depthM = dx * fwd.x + dy * fwd.y + dz * fwd.z;
  const distanceM = Math.hypot(dx, dy, dz);
  const groundDist = Math.hypot(x, z);

  if (!Number.isFinite(depthM) || depthM <= 0.2) {
    return {
      visible: false,
      screenX: outWidth * 0.5,
      screenY: outHeight * 0.5,
      charPixelHeight: 0,
      depthM,
      distanceM,
      focalPx,
      shadowTiltFactor: 0.4,
    };
  }

  const xCam = dx * right.x + dy * right.y + dz * right.z;
  const yCam = dx * up.x + dy * up.y + dz * up.z;

  const screenX = outWidth * 0.5 + (xCam / depthM) * focalPx;
  const screenY = outHeight * 0.5 - (yCam / depthM) * focalPx;
  const charPixelHeight = (CHARACTER_HEIGHT_M / depthM) * focalPx * Math.max(0.25, charScale);

  const visible =
    screenX > -charPixelHeight * 1.4 &&
    screenX < outWidth + charPixelHeight * 1.4 &&
    screenY > -charPixelHeight * 0.5 &&
    screenY < outHeight + charPixelHeight * 1.65;

  const elevationAngle = Math.atan2(floorHeightM, Math.max(0.25, groundDist));
  const shadowTiltFactor = clamp(Math.sin(elevationAngle) * 1.35, 0.28, 1);

  return {
    visible,
    screenX,
    screenY,
    charPixelHeight,
    depthM,
    distanceM,
    focalPx,
    shadowTiltFactor,
  };
}

export interface ScreenToFloorHit {
  hit: boolean;
  x: number;
  z: number;
  distanceM: number;
  clampedByHorizon: boolean;
}

/**
 * Casts a camera ray through a screen pixel (screenX, screenY) onto the virtual floor Y = 0.
 * Rejects rays pointing above the horizon (sky / ceiling).
 */
export function screenPointToFloorXZ(params: {
  screenX: number;
  screenY: number;
  outWidth: number;
  outHeight: number;
  floorHeightM: number;
  camYawDeg: number;
  camPitchDeg: number;
  camRollDeg?: number;
  fovDeg: number;
  maxDistanceM?: number;
}): ScreenToFloorHit {
  const {
    screenX,
    screenY,
    outWidth,
    outHeight,
    floorHeightM,
    camYawDeg,
    camPitchDeg,
    camRollDeg = 0,
    fovDeg,
    maxDistanceM = MAX_FLOOR_DISTANCE_M,
  } = params;

  const { fwd, right, up } = getCameraBasis(camYawDeg, camPitchDeg, camRollDeg);
  const focalPx = getFocalPx(outHeight, fovDeg);
  const nx = (screenX - outWidth * 0.5) / focalPx;
  const ny = -(screenY - outHeight * 0.5) / focalPx;

  const dirX = fwd.x + nx * right.x + ny * up.x;
  const dirY = fwd.y + nx * right.y + ny * up.y;
  const dirZ = fwd.z + nx * right.z + ny * up.z;
  const len = Math.hypot(dirX, dirY, dirZ) || 1;
  const ux = dirX / len;
  const uy = dirY / len;
  const uz = dirZ / len;

  // Reject clicks above the horizon so the character never floats in sky/walls
  if (uy >= -0.025) {
    return {
      hit: false,
      x: 0,
      z: -3.2,
      distanceM: 0,
      clampedByHorizon: false,
    };
  }

  const rawT = floorHeightM / -uy;
  let x = ux * rawT;
  let z = uz * rawT;
  let dist = Math.hypot(x, z);
  let clampedByHorizon = false;
  if (dist > maxDistanceM) {
    const scale = maxDistanceM / dist;
    x *= scale;
    z *= scale;
    dist = maxDistanceM;
    clampedByHorizon = true;
  }

  return {
    hit: true,
    x: Number(x.toFixed(3)),
    z: Number(z.toFixed(3)),
    distanceM: Number(dist.toFixed(3)),
    clampedByHorizon,
  };
}

export const FRAME_360_PRESETS: Record<
  CameraViewId,
  { zoomFactor: number; heightRatio: number }
> = {
  full: { zoomFactor: 1.0, heightRatio: 0.48 },
  bust: { zoomFactor: 1.85, heightRatio: 0.7 },
  face: { zoomFactor: 2.75, heightRatio: 0.83 },
  head: { zoomFactor: 3.45, heightRatio: 0.86 },
};

/**
 * Computes natural camera yaw & pitch so the camera looks cleanly at a character
 * standing on floor point (x, z) at target height above Y = 0.
 */
export function computeLookAtAnglesForFloorPoint(
  x: number,
  z: number,
  floorHeightM: number,
  targetY = 0.79
): { yawDeg: number; pitchDeg: number } {
  const horizDist = Math.max(0.25, Math.hypot(x, z));
  // Note: yaw=0 looks at -Z; yaw=+90 looks at +X -> atan2(x, -z)
  const yawDeg = normalizeDeg180((Math.atan2(x, -z) * 180) / Math.PI);
  const dy = targetY - floorHeightM;
  const pitchDeg = clamp((Math.atan2(dy, horizDist) * 180) / Math.PI, -60, 45);
  return { yawDeg, pitchDeg };
}

/**
 * Resolves the character's discrete 2.5D view (fr, q3, profile, back34, back0) and flipX
 * from its world facing direction relative to the camera's sightline.
 */
export function resolveAutoCharacterView360(params: {
  charX: number;
  charZ: number;
  charFacingDeg: number;
  availableViews: HeadAngle[];
}): { ang: HeadAngle; flipX: boolean } {
  const { charX, charZ, charFacingDeg, availableViews } = params;
  const avail = new Set(availableViews);

  // Sightline from character toward camera (0, 0)
  const len = Math.hypot(charX, charZ);
  const toCamX = len > 1e-4 ? -charX / len : 0;
  const toCamZ = len > 1e-4 ? -charZ / len : 1;

  // Camera's horizontal view direction and screen-right axis toward character
  const viewFwdX = -toCamX;
  const viewFwdZ = -toCamZ;
  // cross(viewFwd, Up(0,1,0)) = (-viewFwdZ, 0, viewFwdX)
  const screenRightX = -viewFwdZ;
  const screenRightZ = viewFwdX;

  // Character facing vector: 0 deg = -Z, +90 deg = +X, 180 deg = +Z
  const rad = (charFacingDeg * Math.PI) / 180;
  const charFwdX = Math.sin(rad);
  const charFwdZ = -Math.cos(rad);

  const towardCam = charFwdX * toCamX + charFwdZ * toCamZ; // +1 = facing camera, -1 = back
  const angleFromCamDeg = (Math.acos(clamp(towardCam, -1, 1)) * 180) / Math.PI;
  const screenSide = charFwdX * screenRightX + charFwdZ * screenRightZ;
  // Rig base unflipped poses face screen-left; flipX mirrors them to face screen-right.
  const flipX = screenSide > 0.04;

  const pickBest = (candidates: HeadAngle[]): HeadAngle => {
    for (const c of candidates) {
      if (avail.has(c)) return c;
    }
    return availableViews[0] ?? 'q3';
  };

  if (angleFromCamDeg < 20) {
    return { ang: pickBest(['fr', 'q3']), flipX: false };
  }
  if (angleFromCamDeg < 68) {
    return { ang: pickBest(['q3', 'fr', 'profile']), flipX };
  }
  if (angleFromCamDeg < 112) {
    return { ang: pickBest(['profile', 'q3', 'back34']), flipX };
  }
  if (angleFromCamDeg < 158) {
    return { ang: pickBest(['back34', 'profile', 'back0', 'q3']), flipX };
  }
  return { ang: pickBest(['back0', 'back34', 'q3']), flipX: false };
}

export interface MinimalBeat360Input {
  id: string;
  startSec: number;
  endSec: number;
  framing?: CameraViewId;
  transition?: string;
  stageMoveDurationSec?: number;
  camRollDeg?: number;
  bg360?: Beat360Config;
}

/**
 * Evaluates character ground position, walking flag, and smoothed camera orientation
 * deterministically at any time `tSec` so preview and PNG/WebM/MP4 exports match identically.
 */
export function evaluate360TrajectoryAtTime(params: {
  beats: MinimalBeat360Input[];
  tSec: number;
  cfg: Scene360Config;
  charScale?: number;
  camZoom?: number;
  camRollDeg?: number;
  outWidth: number;
  outHeight: number;
}): Evaluated360State {
  const {
    beats,
    tSec,
    cfg,
    charScale = 1,
    camZoom = 1,
    camRollDeg = 0,
    outWidth,
    outHeight,
  } = params;

  const waypoints = cfg.waypoints.length > 0 ? cfg.waypoints : [DEFAULT_FLOOR_WAYPOINT_360];
  const findWp = (id?: string) =>
    (id ? waypoints.find((w) => w.id === id) : undefined) ?? waypoints[0];
  const safeCharScale = clamp(charScale, 0.35, 2.5);

  const evaluateBeatCharPos = (
    beat: MinimalBeat360Input | undefined,
    timeSec: number,
    fallbackWp: FloorWaypoint360
  ): {
    x: number;
    z: number;
    facingDeg: number;
    isWalking: boolean;
    camYawTarget: number;
    camPitchTarget: number;
    fov: number;
    mode: Scene360CameraMode;
    framing: CameraViewId;
  } => {
    const b360 = beat?.bg360;
    const toWp = findWp(b360?.waypointToId ?? fallbackWp.id);
    const fromWp = b360?.waypointFromId ? findWp(b360.waypointFromId) : toWp;

    let x = toWp.x;
    let z = toWp.z;
    let isWalking = false;
    const dist = Math.hypot(toWp.x - fromWp.x, toWp.z - fromWp.z);
    if (beat && dist > 0.05) {
      const vbDur = Math.max(0.1, beat.endSec - beat.startSec);
      const defaultWalkDur = clamp(dist * 0.85, 0.45, Math.min(vbDur, 4.5));
      const moveDur = clamp(beat.stageMoveDurationSec ?? defaultWalkDur, 0.2, vbDur);
      const u = clamp((timeSec - beat.startSec) / moveDur, 0, 1);
      x = fromWp.x + (toWp.x - fromWp.x) * u;
      z = fromWp.z + (toWp.z - fromWp.z) * u;
      isWalking = u < 0.995;
    }

    const toCamDeg = normalizeDeg180((Math.atan2(-x, -z) * 180) / Math.PI);
    let facingDeg = toCamDeg;
    const facingMode: Scene360FacingMode =
      b360?.facingMode ?? (isWalking ? 'walk_dir' : 'camera');

    if (facingMode === 'custom' && typeof b360?.facingYawDeg === 'number') {
      facingDeg = normalizeDeg180(b360.facingYawDeg);
    } else if (facingMode === 'walk_dir' && dist > 0.05) {
      facingDeg = normalizeDeg180((Math.atan2(toWp.x - fromWp.x, -(toWp.z - fromWp.z)) * 180) / Math.PI);
    } else if (facingMode === 'camera') {
      facingDeg = toCamDeg;
    }

    const framing: CameraViewId = beat?.framing && beat.framing in FRAME_360_PRESETS ? beat.framing : 'full';
    const framePreset = FRAME_360_PRESETS[framing];
    const aimHeightM = CHARACTER_HEIGHT_M * safeCharScale * framePreset.heightRatio;
    const lookAt = computeLookAtAnglesForFloorPoint(x, z, cfg.floorHeightM, aimHeightM);

    const mode: Scene360CameraMode = b360?.cameraMode ?? 'follow';
    const followOffset =
      typeof b360?.followYawOffsetDeg === 'number' && Number.isFinite(b360.followYawOffsetDeg)
        ? clamp(b360.followYawOffsetDeg, -35, 35)
        : 0;

    const camYawTarget =
      mode === 'manual' && typeof b360?.camYawDeg === 'number'
        ? normalizeDeg180(b360.camYawDeg)
        : mode === 'manual'
          ? cfg.defaultYawDeg
          : normalizeDeg180(lookAt.yawDeg + followOffset);

    const camPitchTarget =
      mode === 'manual' && typeof b360?.camPitchDeg === 'number'
        ? clamp(b360.camPitchDeg, -65, 65)
        : mode === 'manual'
          ? cfg.defaultPitchDeg
          : lookAt.pitchDeg;

    const baseFov =
      typeof b360?.fovDeg === 'number' && Number.isFinite(b360.fovDeg)
        ? clamp(b360.fovDeg, 35, 100)
        : cfg.defaultFovDeg;
    const fov = clamp(baseFov / framePreset.zoomFactor, 12, 100);

    return {
      x,
      z,
      facingDeg,
      isWalking,
      camYawTarget,
      camPitchTarget,
      fov,
      mode,
      framing,
    };
  };

  if (beats.length === 0) {
    const wp = waypoints[0];
    const look = computeLookAtAnglesForFloorPoint(wp.x, wp.z, cfg.floorHeightM);
    const fovDeg = clamp(cfg.defaultFovDeg / Math.max(0.75, camZoom), 10, 105);
    const proj = projectFloorPointToScreen({
      x: wp.x,
      z: wp.z,
      floorHeightM: cfg.floorHeightM,
      camYawDeg: look.yawDeg,
      camPitchDeg: look.pitchDeg,
      camRollDeg,
      fovDeg,
      outWidth,
      outHeight,
      charScale: safeCharScale,
    });
    return {
      active: true,
      floorHeightM: cfg.floorHeightM,
      charX: wp.x,
      charZ: wp.z,
      charFacingDeg: normalizeDeg180((Math.atan2(-wp.x, -wp.z) * 180) / Math.PI),
      isWalking: false,
      camYawDeg: look.yawDeg,
      camPitchDeg: look.pitchDeg,
      camRollDeg,
      fovDeg,
      ...proj,
    };
  }

  const ordered = [...beats].sort((a, b) => a.startSec - b.startSec);
  const clampedT = Math.max(0, tSec);

  // Simulate exponential damping deterministically at 24 Hz from t = 0..clampedT
  const initState = evaluateBeatCharPos(ordered[0], 0, waypoints[0]);
  let simYaw = initState.camYawTarget;
  let simPitch = initState.camPitchTarget;
  let simFov = initState.fov;

  const dt = 1 / 24;
  const totalSteps = Math.min(12000, Math.floor(clampedT / dt));
  const followAlpha = 1 - Math.exp(-5.2 * dt); // smooth follow damping
  const manualBlendAlpha = 1 - Math.exp(-7.5 * dt);

  let beatCursor = 0;
  let prevFallbackWp = findWp(ordered[0]?.bg360?.waypointToId);

  const advanceBeatCursorTo = (curTime: number) => {
    let jumpedCut = false;
    while (beatCursor + 1 < ordered.length && curTime >= ordered[beatCursor + 1].startSec) {
      prevFallbackWp = findWp(ordered[beatCursor]?.bg360?.waypointToId ?? prevFallbackWp.id);
      beatCursor += 1;
      if ((ordered[beatCursor]?.transition ?? 'cut') === 'cut') {
        jumpedCut = true;
      }
    }
    return jumpedCut;
  };

  for (let step = 1; step <= totalSteps; step++) {
    const curT = step * dt;
    const jumpedCut = advanceBeatCursorTo(curT);
    const st = evaluateBeatCharPos(ordered[beatCursor], curT, prevFallbackWp);
    if (jumpedCut) {
      simYaw = st.camYawTarget;
      simPitch = st.camPitchTarget;
      simFov = st.fov;
    } else {
      const alpha = st.mode === 'follow' ? followAlpha : manualBlendAlpha;
      simYaw = lerpAngleDeg(simYaw, st.camYawTarget, alpha);
      simPitch = simPitch + (st.camPitchTarget - simPitch) * alpha;
      simFov = simFov + (st.fov - simFov) * alpha;
    }
  }

  // Fractional remainder to exact clampedT
  const remDt = Math.max(0, clampedT - totalSteps * dt);
  const jumpedCutFinal = advanceBeatCursorTo(clampedT);
  const finalState = evaluateBeatCharPos(ordered[beatCursor], clampedT, prevFallbackWp);
  if (jumpedCutFinal) {
    simYaw = finalState.camYawTarget;
    simPitch = finalState.camPitchTarget;
    simFov = finalState.fov;
  } else if (remDt > 1e-5) {
    const rate = finalState.mode === 'follow' ? 5.2 : 7.5;
    const remAlpha = 1 - Math.exp(-rate * remDt);
    simYaw = lerpAngleDeg(simYaw, finalState.camYawTarget, remAlpha);
    simPitch = simPitch + (finalState.camPitchTarget - simPitch) * remAlpha;
    simFov = simFov + (finalState.fov - simFov) * remAlpha;
  }

  // Apply scene zoom multiplier smoothly onto FOV
  const effectiveFov = clamp(simFov / Math.max(0.75, camZoom), 10, 105);

  const proj = projectFloorPointToScreen({
    x: finalState.x,
    z: finalState.z,
    floorHeightM: cfg.floorHeightM,
    camYawDeg: simYaw,
    camPitchDeg: simPitch,
    camRollDeg,
    fovDeg: effectiveFov,
    outWidth,
    outHeight,
    charScale: safeCharScale,
  });

  return {
    active: true,
    floorHeightM: cfg.floorHeightM,
    charX: finalState.x,
    charZ: finalState.z,
    charFacingDeg: finalState.facingDeg,
    isWalking: finalState.isWalking,
    camYawDeg: simYaw,
    camPitchDeg: simPitch,
    camRollDeg,
    fovDeg: effectiveFov,
    ...proj,
  };
}
