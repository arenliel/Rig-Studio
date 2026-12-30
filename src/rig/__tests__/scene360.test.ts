import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { createNeutralPoseProfile } from '../defaultProfiles';
import {
  buildProjectArchiveBytes,
  parseProjectArchiveInput,
} from '../projectArchive';
import {
  buildRigBundleFromRaw,
  createFlexibleRigDefinition,
  type RawLayerEntry,
} from '../rigLoader';
import {
  CUBEMAP_FACE_ORDER,
  FRAME_360_PRESETS,
  computeLookAtAnglesForFloorPoint,
  evaluate360TrajectoryAtTime,
  matchCubemapFaceFromFilename,
  projectFloorPointToScreen,
  resolveAutoCharacterView360,
  resolveScene360Config,
  screenPointToFloorXZ,
  type CubemapFaceId,
} from '../scene360';
import {
  createDefaultSceneProject,
  DEFAULT_GESTURES,
  evaluateSceneFrame,
  type SceneProject,
} from '../sceneDirector';
import {
  buildAiContextPackage,
  normalizeDirectionForRig,
  validateSceneAgainstRig,
} from '../sceneSchema';

const fakeImage = {} as unknown as HTMLCanvasElement;

function makeLayer(path: string, x = 100, y = 100, w = 80, h = 120, zIndex = 1): RawLayerEntry {
  const name = path.split('/').pop() || path;
  return { path, name, x, y, w, h, zIndex };
}

function createTestBundle() {
  const rawPaths = [
    'View-Front/Head/Color',
    'View-3Q/Head/Color',
    'View-Profile/Head/Color',
    'View-Back3Q/Head/Color',
    'View-Back/Head/Color',
    'Shared/Torso/Color',
    'Shared/Legs/Color',
  ];
  const rawLayers: Record<string, RawLayerEntry> = {};
  const rawImages: Record<string, HTMLImageElement | HTMLCanvasElement> = {};
  rawPaths.forEach((p, i) => {
    rawLayers[p] = makeLayer(p, 200, 200, 120, 160, i + 1);
    rawImages[p] = fakeImage;
  });
  const rigDef = createFlexibleRigDefinition('char_360_test', 'Aren 360', {}, []);
  return buildRigBundleFromRaw(
    'aren360.psd',
    true,
    1200,
    1200,
    rawLayers,
    rawImages,
    {
      'Frt/Head-Base': 'View-Front/Head/Color',
      'Aren/Head-Base': 'View-3Q/Head/Color',
      'Profile/Head-Base': 'View-Profile/Head/Color',
      'Back34/Head-Base': 'View-Back3Q/Head/Color',
      'Back0/Head-Base': 'View-Back/Head/Color',
    },
    rigDef
  );
}

test('360° Raycast & Projection: screenPointToFloorXZ y projectFloorPointToScreen hacen round-trip exacto y rechazan cielo', () => {
  const outWidth = 1280;
  const outHeight = 720;
  const floorHeightM = 1.65;
  const camYawDeg = 28;
  const camPitchDeg = -10;
  const fovDeg = 64;

  const targetX = 1.4;
  const targetZ = -4.2;

  const proj = projectFloorPointToScreen({
    x: targetX,
    z: targetZ,
    floorHeightM,
    camYawDeg,
    camPitchDeg,
    fovDeg,
    outWidth,
    outHeight,
  });
  assert.equal(proj.visible, true);

  const hit = screenPointToFloorXZ({
    screenX: proj.screenX,
    screenY: proj.screenY,
    outWidth,
    outHeight,
    floorHeightM,
    camYawDeg,
    camPitchDeg,
    fovDeg,
  });
  assert.equal(hit.hit, true);
  assert.ok(Math.abs(hit.x - targetX) < 0.01, `X esperado ${targetX}, obtenido ${hit.x}`);
  assert.ok(Math.abs(hit.z - targetZ) < 0.01, `Z esperado ${targetZ}, obtenido ${hit.z}`);

  // Clicking near top (sky) must be rejected so character never floats in walls/sky
  const skyHit = screenPointToFloorXZ({
    screenX: outWidth * 0.5,
    screenY: 30,
    outWidth,
    outHeight,
    floorHeightM,
    camYawDeg,
    camPitchDeg: 0,
    fovDeg,
  });
  assert.equal(skyHit.hit, false);
});

test('360° Paridad Three.js: PerspectiveCamera.project() coincide al subpíxel con projectFloorPointToScreen', () => {
  const outWidth = 1920;
  const outHeight = 1080;
  const floorHeightM = 1.55;
  const camYawDeg = -42;
  const camPitchDeg = -12;
  const camRollDeg = 1.5;
  const fovDeg = 60;

  const cam = new THREE.PerspectiveCamera(fovDeg, outWidth / outHeight, 0.1, 100);
  cam.position.set(0, floorHeightM, 0);
  cam.rotation.order = 'YXZ';
  cam.rotation.set(
    THREE.MathUtils.degToRad(camPitchDeg),
    THREE.MathUtils.degToRad(-camYawDeg),
    THREE.MathUtils.degToRad(camRollDeg)
  );
  cam.updateMatrixWorld();

  const worldPt = new THREE.Vector3(-2.3, 0, -3.7);
  const ndc = worldPt.clone().project(cam);
  const threeX = (ndc.x * 0.5 + 0.5) * outWidth;
  const threeY = (-ndc.y * 0.5 + 0.5) * outHeight;

  const proj = projectFloorPointToScreen({
    x: worldPt.x,
    z: worldPt.z,
    floorHeightM,
    camYawDeg,
    camPitchDeg,
    camRollDeg,
    fovDeg,
    outWidth,
    outHeight,
  });

  assert.ok(Math.abs(proj.screenX - threeX) < 0.25, `screenX ${proj.screenX} vs three ${threeX}`);
  assert.ok(Math.abs(proj.screenY - threeY) < 0.25, `screenY ${proj.screenY} vs three ${threeY}`);
});

test('360° Cubemap: matchCubemapFaceFromFilename reconoce convenciones estándar px/right/front/_u', () => {
  assert.equal(matchCubemapFaceFromFilename('studio_px.png'), 'px');
  assert.equal(matchCubemapFaceFromFilename('room-left.jpg'), 'nx');
  assert.equal(matchCubemapFaceFromFilename('skybox_top.webp'), 'py');
  assert.equal(matchCubemapFaceFromFilename('floor_ny.png'), 'ny');
  assert.equal(matchCubemapFaceFromFilename('scene_back.png'), 'pz');
  assert.equal(matchCubemapFaceFromFilename('scene_front.png'), 'nz');
  assert.equal(matchCubemapFaceFromFilename('env_r.jpg'), 'px');
  assert.equal(matchCubemapFaceFromFilename('env_d.jpg'), 'ny');
  assert.equal(matchCubemapFaceFromFilename('random_photo.png'), null);
});

test('360° Vista automática: resolveAutoCharacterView360 orienta vista 2.5D y flipX respecto a cámara', () => {
  const allViews = ['fr', 'q3', 'profile', 'back34', 'back0'] as const;
  // Character at (0, -4) looking at +Z (180 deg) => looking directly at camera at origin
  const front = resolveAutoCharacterView360({
    charX: 0,
    charZ: -4,
    charFacingDeg: 180,
    availableViews: [...allViews],
  });
  assert.equal(front.ang, 'fr');
  assert.equal(front.flipX, false);

  // Character at (0, -4) looking at +X (90 deg) => profile facing screen-right (flipX = true)
  const rightProfile = resolveAutoCharacterView360({
    charX: 0,
    charZ: -4,
    charFacingDeg: 90,
    availableViews: [...allViews],
  });
  assert.equal(rightProfile.ang, 'profile');
  assert.equal(rightProfile.flipX, true);

  // Character at (0, -4) looking at -X (-90 deg) => profile facing screen-left (flipX = false)
  const leftProfile = resolveAutoCharacterView360({
    charX: 0,
    charZ: -4,
    charFacingDeg: -90,
    availableViews: [...allViews],
  });
  assert.equal(leftProfile.ang, 'profile');
  assert.equal(leftProfile.flipX, false);

  // Walking away into depth (-Z = 0 deg) => back0
  const back = resolveAutoCharacterView360({
    charX: 0,
    charZ: -4,
    charFacingDeg: 0,
    availableViews: [...allViews],
  });
  assert.equal(back.ang, 'back0');
});

test('360° Trayectoria y evaluateSceneFrame: caminar entre puntos reduce escala en perspectiva y activa caminar_ciclo', () => {
  const cfg = resolveScene360Config({
    format: 'equirectangular',
    floorHeightM: 1.55,
    waypoints: [
      { id: 'wp_near', label: 'Cerca', x: -0.5, z: -2.2 },
      { id: 'wp_far', label: 'Lejos', x: 3.5, z: -7.5 },
    ],
  });

  const beats = [
    {
      id: 'vb_0',
      startSec: 0,
      endSec: 5,
      stageMoveDurationSec: 3,
      bg360: {
        waypointFromId: 'wp_near',
        waypointToId: 'wp_far',
        cameraMode: 'follow' as const,
        facingMode: 'walk_dir' as const,
      },
    },
  ];

  const startState = evaluate360TrajectoryAtTime({
    beats,
    tSec: 0.1,
    cfg,
    outWidth: 1280,
    outHeight: 720,
  });
  const endState = evaluate360TrajectoryAtTime({
    beats,
    tSec: 3.6,
    cfg,
    outWidth: 1280,
    outHeight: 720,
  });

  assert.equal(startState.isWalking, true);
  assert.equal(endState.isWalking, false);
  assert.ok(
    startState.charPixelHeight > endState.charPixelHeight * 1.6,
    'Al alejarse en el plano 360° debe verse más pequeño en perspectiva'
  );
  // Camera follow should smoothly pan toward +X waypoint direction (yaw > 0)
  const expectedLook = computeLookAtAnglesForFloorPoint(3.5, -7.5, 1.55);
  assert.ok(Math.abs(endState.camYawDeg - expectedLook.yawDeg) < 4);

  // Full evaluateSceneFrame integration
  const bundle = createTestBundle();
  const scene: SceneProject = {
    ...createDefaultSceneProject(),
    durationSec: 5,
    background: {
      mode: 'bg360',
      color: '#0F172A',
      imageName: 'salon360.jpg',
      imageFit: 'cover',
      imageOpacity: 1,
      imageBlurPx: 0,
      imageScale: 1,
      imageOffsetX: 0,
      imageOffsetY: 0,
      bg360: cfg,
    },
    viewBeats: [
      {
        id: 'vb_0',
        startSec: 0,
        endSec: 5,
        ang: 'q3',
        flipX: false,
        framing: 'full',
        transition: 'cut',
        transitionFrames: 0,
        stageMoveDurationSec: 3,
        bg360: beats[0].bg360,
      },
    ],
  };

  const walkingFrame = evaluateSceneFrame(
    scene,
    1.2,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  assert.equal(walkingFrame.expr.bg360?.active, true);
  assert.equal(walkingFrame.expr.bg360?.isWalking, true);
  assert.equal(walkingFrame.expr.flipX, true);
  assert.ok(['profile', 'back34', 'back0'].includes(walkingFrame.expr.ang));
  assert.ok(
    Math.abs(walkingFrame.expr.bodyDy) > 0 || Math.abs(walkingFrame.expr.bodyRoll ?? 0) > 0,
    'El ciclo caminar_ciclo debe animar bounce/balanceo mientras camina'
  );
});

test('360° Archivo .rigproj.zip & Schema IA: conserva cubemap 6 caras y waypoints en exportar/importar y validador', async () => {
  const bundle = createTestBundle();
  const profile = createNeutralPoseProfile('Aren 360');
  const fakePng = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]);

  const cfg = resolveScene360Config({
    format: 'cubemap',
    floorHeightM: 1.75,
    waypoints: [
      { id: 'wp_sofa', label: 'Sofá', x: -1.2, z: -3.5 },
      { id: 'wp_puerta', label: 'Puerta', x: 2.8, z: -4.1 },
    ],
    cubemapFaceNames: {
      px: 'right.png',
      nx: 'left.png',
      py: 'top.png',
      ny: 'bottom.png',
      pz: 'back.png',
      nz: 'front.png',
    },
  });

  const scene: SceneProject = {
    ...createDefaultSceneProject(),
    durationSec: 6,
    background: {
      mode: 'bg360',
      color: '#0F172A',
      imageName: null,
      imageFit: 'cover',
      imageOpacity: 1,
      imageBlurPx: 0,
      imageScale: 1,
      imageOffsetX: 0,
      imageOffsetY: 0,
      bg360: cfg,
    },
    viewBeats: [
      {
        id: 'vb_0',
        startSec: 0,
        endSec: 6,
        ang: 'q3',
        flipX: false,
        framing: 'full',
        transition: 'cut',
        transitionFrames: 0,
        bg360: {
          waypointFromId: 'wp_sofa',
          waypointToId: 'wp_puerta',
          cameraMode: 'follow',
          facingMode: 'walk_dir',
        },
      },
    ],
  };

  // Validate AI context & scene normalization with 360 waypoints
  const pkg = buildAiContextPackage(scene, bundle, DEFAULT_GESTURES, true);
  assert.equal(pkg.scene360?.format, 'cubemap');
  assert.equal(pkg.scene360?.waypoints.length, 2);

  const report = validateSceneAgainstRig(scene, bundle, DEFAULT_GESTURES);
  assert.equal(report.valid, true);

  const normalized = normalizeDirectionForRig(
    {
      viewBeats: scene.viewBeats,
      gestureBeats: scene.gestureBeats,
      accents: [],
    },
    bundle,
    DEFAULT_GESTURES,
    6
  );
  assert.equal(normalized.viewBeats[0]?.bg360?.waypointToId, 'wp_puerta');

  // Round-trip cubemap in .rigproj.zip
  const cubemapFaces: Partial<Record<CubemapFaceId, { data: Uint8Array; mimeType: string }>> = {};
  for (const face of CUBEMAP_FACE_ORDER) {
    cubemapFaces[face] = { data: fakePng, mimeType: 'image/png' };
  }

  const built = await buildProjectArchiveBytes({
    characters: [
      {
        id: 'char_360',
        name: 'Aren 360',
        sourceName: 'aren360.psd',
        updatedAt: '2026-12-22T00:00:00.000Z',
        canvasWidth: 1200,
        canvasHeight: 1200,
        rawLayers: {},
        layerBlobs: {},
        slotMap: {},
        rigDefinition: bundle.rigDefinition,
        profile,
      },
    ],
    activeCharacterId: 'char_360',
    scene,
    expressionLibrary: DEFAULT_GESTURES,
    cubemapFaces,
  });

  const parsed = await parseProjectArchiveInput(built.bytes);
  assert.equal(parsed.manifest.scene.background?.mode, 'bg360');
  assert.equal(parsed.manifest.scene.background?.bg360?.floorHeightM, 1.75);
  assert.equal(parsed.manifest.scene.background?.bg360?.waypoints.length, 2);
  for (const face of CUBEMAP_FACE_ORDER) {
    assert.ok(parsed.cubemapFaceData?.[face], `Cara cubemap ${face} debe restaurarse`);
  }
});

test('360° Planos ópticos, transiciones (cut vs soft_ease), zoom y sacudida proporcional', () => {
  const bundle = createTestBundle();
  const cfg = resolveScene360Config({
    format: 'equirectangular',
    floorHeightM: 1.6,
    defaultFovDeg: 62,
    waypoints: [{ id: 'wp_centro', label: 'Centro', x: 0, z: -3.2 }],
  });

  // 1. Optical framing presets narrow FOV and pitch toward upper body / face / head
  const fullState = evaluate360TrajectoryAtTime({
    beats: [
      {
        id: 'vb_full',
        startSec: 0,
        endSec: 2,
        framing: 'full',
        transition: 'cut',
        bg360: { waypointToId: 'wp_centro', cameraMode: 'follow' },
      },
    ],
    tSec: 0.5,
    cfg,
    outWidth: 1280,
    outHeight: 720,
  });

  const faceState = evaluate360TrajectoryAtTime({
    beats: [
      {
        id: 'vb_face',
        startSec: 0,
        endSec: 2,
        framing: 'face',
        transition: 'cut',
        bg360: { waypointToId: 'wp_centro', cameraMode: 'follow' },
      },
    ],
    tSec: 0.5,
    cfg,
    outWidth: 1280,
    outHeight: 720,
  });

  const headZoomedState = evaluate360TrajectoryAtTime({
    beats: [
      {
        id: 'vb_head',
        startSec: 0,
        endSec: 2,
        framing: 'head',
        transition: 'cut',
        bg360: { waypointToId: 'wp_centro', cameraMode: 'follow' },
      },
    ],
    tSec: 0.5,
    cfg,
    camZoom: 1.2,
    outWidth: 1280,
    outHeight: 720,
  });

  assert.ok(Math.abs(fullState.fovDeg - 62) < 0.05);
  assert.ok(
    Math.abs(faceState.fovDeg - 62 / FRAME_360_PRESETS.face.zoomFactor) < 0.1,
    `face fov ${faceState.fovDeg} esperado ~${62 / FRAME_360_PRESETS.face.zoomFactor}`
  );
  assert.ok(
    faceState.camPitchDeg > fullState.camPitchDeg + 5,
    'El plano rostro debe inclinar la cámara más arriba hacia la cara'
  );
  assert.ok(
    faceState.charPixelHeight > fullState.charPixelHeight * 2.2,
    'El plano rostro debe agrandar ópticamente al personaje junto con el fondo 360°'
  );
  assert.ok(
    headZoomedState.fovDeg < faceState.fovDeg && headZoomedState.fovDeg >= 10,
    'Cabeza + zoom del plano deben apilarse limpiamente manteniendo FOV >= 10°'
  );

  // 2. Cut transition snaps immediately on beat boundary, while soft_ease glides
  const cutTransitionState = evaluate360TrajectoryAtTime({
    beats: [
      {
        id: 'vb_0',
        startSec: 0,
        endSec: 1,
        framing: 'full',
        transition: 'cut',
        bg360: { waypointToId: 'wp_centro', cameraMode: 'follow' },
      },
      {
        id: 'vb_1',
        startSec: 1,
        endSec: 2,
        framing: 'face',
        transition: 'cut',
        bg360: { waypointToId: 'wp_centro', cameraMode: 'follow' },
      },
    ],
    tSec: 1.02,
    cfg,
    outWidth: 1280,
    outHeight: 720,
  });
  assert.ok(
    Math.abs(cutTransitionState.fovDeg - faceState.fovDeg) < 0.2,
    'En transición cut el nuevo plano debe entrar de inmediato sin arrastre'
  );

  const smoothTransitionState = evaluate360TrajectoryAtTime({
    beats: [
      {
        id: 'vb_0',
        startSec: 0,
        endSec: 1,
        framing: 'full',
        transition: 'cut',
        bg360: { waypointToId: 'wp_centro', cameraMode: 'follow' },
      },
      {
        id: 'vb_1',
        startSec: 1,
        endSec: 2,
        framing: 'face',
        transition: 'soft_ease',
        bg360: { waypointToId: 'wp_centro', cameraMode: 'follow' },
      },
    ],
    tSec: 1.05,
    cfg,
    outWidth: 1280,
    outHeight: 720,
  });
  assert.ok(
    smoothTransitionState.fovDeg > faceState.fovDeg + 15 &&
      smoothTransitionState.fovDeg < fullState.fovDeg - 2,
    'En transición suave la lente 360° debe deslizarse progresivamente entre planos'
  );

  // 3. Full evaluateSceneFrame integration: framing + slow_zoom_in + handheld + cam_shake_heavy
  const baseScene: SceneProject = {
    ...createDefaultSceneProject(),
    durationSec: 4,
    background: {
      mode: 'bg360',
      color: '#0F172A',
      imageName: 'salon360.jpg',
      imageFit: 'cover',
      imageOpacity: 1,
      imageBlurPx: 0,
      imageScale: 1,
      imageOffsetX: 0,
      imageOffsetY: 0,
      bg360: cfg,
    },
    viewBeats: [
      {
        id: 'vb_0',
        startSec: 0,
        endSec: 4,
        ang: 'fr',
        flipX: false,
        framing: 'bust',
        transition: 'cut',
        transitionFrames: 0,
        cameraMotion: 'handheld',
        zoomMode: 'slow_zoom_in',
        zoomAmount: 1.25,
        bg360: {
          waypointToId: 'wp_centro',
          cameraMode: 'follow',
          facingMode: 'camera',
        },
      },
    ],
    accents: [
      {
        id: 'acc_shake',
        kind: 'cam_shake_heavy',
        timeSec: 1.0,
        durationSec: 0.4,
      },
    ],
  };

  const earlyZoom = evaluateSceneFrame(
    baseScene,
    0.1,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  const lateZoomDuringShake = evaluateSceneFrame(
    baseScene,
    1.08,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );

  assert.ok(earlyZoom.expr.bg360 && lateZoomDuringShake.expr.bg360);
  assert.ok(
    lateZoomDuringShake.expr.bg360.fovDeg < earlyZoom.expr.bg360.fovDeg,
    'slow_zoom_in debe cerrar gradualmente el lente en 360° incluso sobre plano medio'
  );
  assert.ok(
    Math.abs(lateZoomDuringShake.expr.camRollDeg ?? 0) > 0,
    'handheld / cam_shake_heavy debe mantener inclinación y sacudida en 360°'
  );
});

test('360° Acercarse y alejarse en línea recta hacia/desde la cámara usa vista frontal/espalda y escala perspectiva', () => {
  const bundle = createTestBundle();
  const cfg = resolveScene360Config({
    format: 'equirectangular',
    floorHeightM: 1.6,
    waypoints: [
      { id: 'wp_far', label: 'Fondo', x: 0, z: -6.0 },
      { id: 'wp_near', label: 'Cerca', x: 0, z: -2.0 },
    ],
  });

  // 0..2s: walk toward camera (far -> near); 2..4s: walk away into depth (near -> far)
  const scene: SceneProject = {
    ...createDefaultSceneProject(),
    durationSec: 4,
    background: {
      mode: 'bg360',
      color: '#0F172A',
      imageName: 'salon360.jpg',
      imageFit: 'cover',
      imageOpacity: 1,
      imageBlurPx: 0,
      imageScale: 1,
      imageOffsetX: 0,
      imageOffsetY: 0,
      bg360: cfg,
    },
    viewBeats: [
      {
        id: 'vb_approach',
        startSec: 0,
        endSec: 2,
        ang: 'fr',
        flipX: false,
        framing: 'full',
        transition: 'cut',
        transitionFrames: 0,
        stageMoveDurationSec: 1.8,
        bg360: {
          waypointFromId: 'wp_far',
          waypointToId: 'wp_near',
          cameraMode: 'follow',
          facingMode: 'walk_dir',
        },
      },
      {
        id: 'vb_retreat',
        startSec: 2,
        endSec: 4,
        ang: 'fr',
        flipX: false,
        framing: 'full',
        transition: 'cut',
        transitionFrames: 0,
        stageMoveDurationSec: 1.8,
        bg360: {
          waypointFromId: 'wp_near',
          waypointToId: 'wp_far',
          cameraMode: 'follow',
          facingMode: 'walk_dir',
        },
      },
    ],
  };

  const approachStart = evaluateSceneFrame(
    scene,
    0.1,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  const approachEnd = evaluateSceneFrame(
    scene,
    1.7,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );
  const retreatMid = evaluateSceneFrame(
    scene,
    2.6,
    DEFAULT_GESTURES,
    bundle.capabilities,
    bundle.rigDefinition
  );

  const measurePxH = (f: ReturnType<typeof evaluateSceneFrame>) => {
    const b = f.expr.bg360!;
    return projectFloorPointToScreen({
      x: b.charX,
      z: b.charZ,
      floorHeightM: b.floorHeightM,
      camYawDeg: b.camYawDeg,
      camPitchDeg: b.camPitchDeg,
      camRollDeg: b.camRollDeg,
      fovDeg: b.fovDeg,
      outWidth: 1280,
      outHeight: 720,
    }).charPixelHeight;
  };

  assert.equal(approachStart.expr.ang, 'fr');
  assert.ok(
    measurePxH(approachEnd) > measurePxH(approachStart) * 2.1,
    'Al caminar hacia la cámara debe agrandarse en perspectiva'
  );
  assert.equal(retreatMid.expr.ang, 'back0');
  assert.ok(
    measurePxH(retreatMid) < measurePxH(approachEnd),
    'Al alejarse hacia el fondo debe girar de espalda y achicarse en perspectiva'
  );
});


