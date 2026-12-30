import JSZip from 'jszip';
import type {
  AnimatedGesturePreset,
  CharacterLibraryEntry,
  RigAssetBundle,
  RigDefinition,
  RigPoseProfile,
} from '../types/rig';
import { DEFAULT_ANIMATED_GESTURES } from './animatedGestures';
import {
  blobToImage,
  imageToPngBlob,
  loadCharacterIndex,
  loadStoredCharacterRecord,
  saveStoredCharacterRecord,
  setActiveCharacterId,
  type StoredCharacterRecord,
} from './characterStorage';
import { buildRigBundleFromRaw, type RawLayerEntry } from './rigLoader';
import { CUBEMAP_FACE_ORDER, type CubemapFaceId } from './scene360';
import { DEFAULT_GESTURES, type GestureAction, type SceneProject } from './sceneDirector';

export const PROJECT_ARCHIVE_FORMAT = 'rig-studio-2d-project';
export const PROJECT_ARCHIVE_VERSION = '2.0.0';
export const PROJECT_ARCHIVE_EXTENSION = '.rigproj.zip';
export const CHARACTER_ARCHIVE_FORMAT = 'rig-studio-2d-character';
export const CHARACTER_ARCHIVE_VERSION = '1.0.0';
export const CHARACTER_ARCHIVE_EXTENSION = '.rigchar.zip';
export const MAX_EMBEDDED_AUDIO_BYTES = 256 * 1024 * 1024;
export const MAX_ARCHIVE_INPUT_BYTES = 350 * 1024 * 1024;
export const MAX_ARCHIVE_UNCOMPRESSED_BYTES = 512 * 1024 * 1024;
export const MAX_ARCHIVE_SPRITE_COUNT = 2500;
const MAX_MANIFEST_JSON_BYTES = 10 * 1024 * 1024;
const MAX_MANIFEST_DEPTH = 24;

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isSafeObjectKey(key: string): boolean {
  return key.length > 0 && !FORBIDDEN_KEYS.has(key);
}

function isSafeZipPath(zipPath: string, allowedPrefix: string): boolean {
  if (!zipPath || !zipPath.startsWith(allowedPrefix)) return false;
  if (zipPath.includes('\\') || zipPath.includes('\0')) return false;
  const segments = zipPath.split('/');
  return segments.every((seg) => seg.length > 0 && seg !== '.' && seg !== '..');
}

function hasUnsafeObjectStructure(value: unknown, maxDepth: number, depth = 0): boolean {
  if (depth > maxDepth) return true;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (hasUnsafeObjectStructure(item, maxDepth, depth + 1)) return true;
    }
    return false;
  }
  if (isPlainObject(value)) {
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) return true;
      if (hasUnsafeObjectStructure(value[key], maxDepth, depth + 1)) return true;
    }
  }
  return false;
}

function sanitizeStudioGuides(
  raw: unknown
): ProjectArchiveStudioGuides | undefined {
  if (!isPlainObject(raw)) return undefined;
  const visible = typeof raw.visible === 'boolean' ? raw.visible : undefined;
  const overridesByView: Record<string, Record<string, number>> = {};

  if (isPlainObject(raw.overridesByView)) {
    for (const [viewKey, guideMap] of Object.entries(raw.overridesByView)) {
      if (!isSafeObjectKey(viewKey) || !isPlainObject(guideMap)) continue;
      const cleanedMap: Record<string, number> = {};
      for (const [guideId, val] of Object.entries(guideMap)) {
        if (!isSafeObjectKey(guideId)) continue;
        if (typeof val === 'number' && Number.isFinite(val)) {
          cleanedMap[guideId] = val;
        }
      }
      if (Object.keys(cleanedMap).length > 0) {
        overridesByView[viewKey] = cleanedMap;
      }
    }
  }

  const hasOverrides = Object.keys(overridesByView).length > 0;
  if (visible === undefined && !hasOverrides) return undefined;
  return {
    ...(visible !== undefined ? { visible } : {}),
    ...(hasOverrides ? { overridesByView } : {}),
  };
}

export interface ProjectArchiveCharacterManifest {
  id: string;
  name: string;
  sourceName: string;
  updatedAt: string;
  canvasWidth: number;
  canvasHeight: number;
  rawLayers: Record<string, RawLayerEntry>;
  spriteFiles: Record<string, string>;
  slotMap: Record<string, string>;
  rigDefinition: RigDefinition;
  profile: RigPoseProfile;
}

export interface ProjectArchiveMediaManifest {
  backgroundImageFile?: string | null;
  backgroundImageName?: string | null;
  backgroundImageMime?: string | null;
  cubemapFaceFiles?: Partial<Record<CubemapFaceId, string | null>>;
  cubemapFaceMimes?: Partial<Record<CubemapFaceId, string | null>>;
  audioFile?: string | null;
  audioName?: string | null;
  audioMime?: string | null;
  audioOmittedReason?: string | null;
  secondaryAudioFile?: string | null;
  secondaryAudioName?: string | null;
  secondaryAudioMime?: string | null;
  secondaryAudioOmittedReason?: string | null;
}

export interface ProjectArchiveStudioGuides {
  visible?: boolean;
  overridesByView?: Record<string, Record<string, number>>;
}

export interface ProjectArchiveManifest {
  format: typeof PROJECT_ARCHIVE_FORMAT;
  version: typeof PROJECT_ARCHIVE_VERSION;
  exportedAt: string;
  activeCharacterId: string | null;
  characters: ProjectArchiveCharacterManifest[];
  scene: SceneProject;
  expressionLibrary: GestureAction[];
  customAnimatedGestures?: AnimatedGesturePreset[];
  studioGuides?: ProjectArchiveStudioGuides;
  media?: ProjectArchiveMediaManifest;
}

export interface CharacterArchiveManifest {
  format: typeof CHARACTER_ARCHIVE_FORMAT;
  version: typeof CHARACTER_ARCHIVE_VERSION;
  exportedAt: string;
  character: ProjectArchiveCharacterManifest;
  studioGuides?: ProjectArchiveStudioGuides;
}

export interface ProjectArchiveBinaryEntry {
  data: Blob | Uint8Array;
  mimeType?: string;
}

export interface ArchiveCharacterInput {
  id: string;
  name: string;
  sourceName: string;
  updatedAt: string;
  canvasWidth: number;
  canvasHeight: number;
  rawLayers: Record<string, RawLayerEntry>;
  layerBlobs: Record<string, Blob | Uint8Array>;
  slotMap: Record<string, string>;
  rigDefinition: RigDefinition;
  profile: RigPoseProfile;
}

export interface BuildProjectArchiveInput {
  characters: ArchiveCharacterInput[];
  activeCharacterId?: string | null;
  scene: SceneProject;
  expressionLibrary: GestureAction[];
  customAnimatedGestures?: AnimatedGesturePreset[];
  studioGuides?: ProjectArchiveStudioGuides;
  backgroundImage?: ProjectArchiveBinaryEntry | null;
  cubemapFaces?: Partial<Record<CubemapFaceId, ProjectArchiveBinaryEntry | null>>;
  audio?: ProjectArchiveBinaryEntry | null;
  secondaryAudio?: ProjectArchiveBinaryEntry | null;
}

export interface BuildCharacterArchiveInput {
  character: ArchiveCharacterInput;
  studioGuides?: ProjectArchiveStudioGuides;
}

export interface BuiltProjectArchiveResult {
  bytes: Uint8Array;
  filename: string;
  characterCount: number;
  spriteCount: number;
  includesBackground: boolean;
  includesAudio: boolean;
  includesCustomGuides: boolean;
  audioOmittedReason?: string;
}

export interface BuiltCharacterArchiveResult {
  bytes: Uint8Array;
  filename: string;
  spriteCount: number;
  includesCustomGuides: boolean;
}

export interface ParsedProjectArchiveSummary {
  exportedAt: string;
  characterCount: number;
  characterNames: string[];
  characterName: string | null;
  canvasWidth: number;
  canvasHeight: number;
  spriteCount: number;
  sceneName: string;
  durationSec: number;
  viewBeatCount: number;
  gestureBeatCount: number;
  accentCount: number;
  hasTranscript: boolean;
  transcriptWordCount: number;
  libraryCount: number;
  customExpressionCount: number;
  customAnimatedGestureCount: number;
  hasCustomGuides: boolean;
  hasBackgroundImage: boolean;
  hasAudio: boolean;
  audioOmittedReason?: string | null;
}

export interface ParsedProjectArchive {
  manifest: ProjectArchiveManifest;
  characterSpritesById: Record<string, Record<string, Uint8Array>>;
  backgroundImageData: Uint8Array | null;
  cubemapFaceData?: Partial<Record<CubemapFaceId, Uint8Array>>;
  audioData: Uint8Array | null;
  secondaryAudioData?: Uint8Array | null;
  summary: ParsedProjectArchiveSummary;
}

export interface ParsedCharacterArchiveSummary {
  exportedAt: string;
  characterName: string;
  canvasWidth: number;
  canvasHeight: number;
  spriteCount: number;
  hasCustomGuides: boolean;
}

export interface ParsedCharacterArchive {
  manifest: CharacterArchiveManifest;
  spriteData: Record<string, Uint8Array>;
  summary: ParsedCharacterArchiveSummary;
}

export interface LiveSceneMediaSnapshot {
  scene: SceneProject;
  backgroundImageBlob: Blob | null;
  cubemapFaceBlobs?: Partial<Record<CubemapFaceId, Blob | null>>;
  audioBlob: Blob | null;
  secondaryAudioBlob?: Blob | null;
}

export type ProjectImportConflictMode = 'create_copy' | 'update_current';
export type CharacterImportConflictMode = 'add_new' | 'replace_active';
export type ArchiveFormatKind = 'project' | 'character' | 'unknown';

function sanitizeZipSegment(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || 'sprite';
}

function sanitizeFileSlug(raw: string, fallback: string): string {
  const cleaned = sanitizeZipSegment(raw).replace(/^_+|_+$/g, '');
  return cleaned.slice(0, 48) || fallback;
}

function extensionForMime(mime: string | undefined, fallback: string): string {
  if (!mime) return fallback;
  const lower = mime.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('wav')) return 'wav';
  if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
  if (lower.includes('ogg')) return 'ogg';
  if (lower.includes('mp4') || lower.includes('m4a') || lower.includes('aac')) return 'm4a';
  return fallback;
}

function mimeForFilename(name: string | null | undefined, fallback: string): string {
  if (!name) return fallback;
  const lower = name.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.m4a') || lower.endsWith('.aac')) return 'audio/mp4';
  return fallback;
}

function toByteSize(data: Blob | Uint8Array): number {
  return data instanceof Uint8Array ? data.byteLength : data.size;
}

async function toZipInput(data: Blob | Uint8Array): Promise<Uint8Array> {
  if (data instanceof Uint8Array) return data;
  const ab = await data.arrayBuffer();
  return new Uint8Array(ab);
}

export function buildProjectArchiveFilename(
  characterName: string | null | undefined,
  sceneName: string | null | undefined,
  now = new Date()
): string {
  const charSlug = sanitizeFileSlug(characterName || 'Personaje', 'Personaje');
  const sceneSlug = sanitizeFileSlug(sceneName || 'Escena', 'Escena');
  const datePart = now.toISOString().slice(0, 10);
  return `${charSlug}_${sceneSlug}_${datePart}${PROJECT_ARCHIVE_EXTENSION}`;
}

export function buildCharacterArchiveFilename(
  characterName: string | null | undefined,
  now = new Date()
): string {
  const charSlug = sanitizeFileSlug(characterName || 'Personaje', 'Personaje');
  const datePart = now.toISOString().slice(0, 10);
  return `${charSlug}_${datePart}${CHARACTER_ARCHIVE_EXTENSION}`;
}

async function writeCharacterToZip(
  zip: JSZip,
  character: ArchiveCharacterInput,
  spritePrefix: string,
  exportedAt: string
): Promise<{ manifest: ProjectArchiveCharacterManifest; spriteCount: number }> {
  const spriteFiles: Record<string, string> = {};
  const orderedPaths = Object.keys(character.rawLayers).sort((a, b) => a.localeCompare(b));
  let idx = 1;
  let spriteCount = 0;
  for (const rawPath of orderedPaths) {
    const bin = character.layerBlobs[rawPath];
    if (!bin) continue;
    const safeName = sanitizeZipSegment(rawPath.replace(/\//g, '__'));
    const zipPath = `${spritePrefix}/${String(idx).padStart(4, '0')}_${safeName}.png`;
    idx += 1;
    spriteFiles[rawPath] = zipPath;
    zip.file(zipPath, await toZipInput(bin));
    spriteCount += 1;
  }

  return {
    manifest: {
      id: character.id,
      name: character.name,
      sourceName: character.sourceName,
      updatedAt: character.updatedAt || exportedAt,
      canvasWidth: character.canvasWidth,
      canvasHeight: character.canvasHeight,
      rawLayers: character.rawLayers,
      spriteFiles,
      slotMap: character.slotMap,
      rigDefinition: character.rigDefinition,
      profile: character.profile,
    },
    spriteCount,
  };
}

function validateCharacterManifest(
  raw: unknown,
  contextLabel: string
): asserts raw is ProjectArchiveCharacterManifest {
  if (
    !isPlainObject(raw) ||
    typeof raw.id !== 'string' ||
    !raw.id.trim() ||
    !isPlainObject(raw.rawLayers) ||
    !isPlainObject(raw.spriteFiles) ||
    !isPlainObject(raw.slotMap) ||
    !isPlainObject(raw.rigDefinition) ||
    !isPlainObject(raw.profile)
  ) {
    throw new Error(`Los datos del personaje dentro de "${contextLabel}" son inválidos o están incompletos.`);
  }
}

async function readCharacterSpritesFromZip(
  zip: JSZip,
  charManifest: ProjectArchiveCharacterManifest,
  addExtractedBytes: (count: number) => void,
  contextLabel: string,
  currentSpriteTotal: number
): Promise<Record<string, Uint8Array>> {
  const entries = Object.entries(charManifest.spriteFiles);
  if (currentSpriteTotal + entries.length > MAX_ARCHIVE_SPRITE_COUNT) {
    throw new Error(
      `El archivo incluye demasiadas capas (${currentSpriteTotal + entries.length}). El máximo permitido es ${MAX_ARCHIVE_SPRITE_COUNT}.`
    );
  }
  const spriteData: Record<string, Uint8Array> = {};
  for (const [rawPath, zipPath] of entries) {
    if (!isSafeObjectKey(rawPath) || typeof zipPath !== 'string' || !isSafeZipPath(zipPath, 'sprites/')) {
      throw new Error(`El archivo de ${contextLabel} contiene rutas de sprite no válidas.`);
    }
    const entry = zip.file(zipPath);
    if (!entry) {
      throw new Error(`Falta el sprite "${rawPath}" dentro del archivo de ${contextLabel}.`);
    }
    const data = await entry.async('uint8array');
    addExtractedBytes(data.byteLength);
    spriteData[rawPath] = data;
  }
  return spriteData;
}

function createBundleCharacterInput(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  characterId: string,
  characterName: string
): Promise<ArchiveCharacterInput> {
  return (async () => {
    const layerBlobs: Record<string, Blob> = {};
    const entries = Object.entries(bundle.rawImages);
    await Promise.all(
      entries.map(async ([path, img]) => {
        if (!bundle.rawLayers[path]) return;
        const blob = await imageToPngBlob(img);
        if (blob) layerBlobs[path] = blob;
      })
    );
    return {
      id: characterId || bundle.rigDefinition.id,
      name: characterName || bundle.rigDefinition.name || 'Personaje',
      sourceName: bundle.sourceName,
      updatedAt: new Date().toISOString(),
      canvasWidth: bundle.canvasWidth,
      canvasHeight: bundle.canvasHeight,
      rawLayers: bundle.rawLayers,
      layerBlobs,
      slotMap: bundle.slotMap,
      rigDefinition: bundle.rigDefinition,
      profile,
    };
  })();
}

function toZipBlob(bytes: Uint8Array): Blob {
  const arrayBufferCopy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(arrayBufferCopy).set(bytes);
  return new Blob([arrayBufferCopy], { type: 'application/zip' });
}

export async function buildCharacterArchiveBytes(
  input: BuildCharacterArchiveInput
): Promise<BuiltCharacterArchiveResult> {
  const zip = new JSZip();
  const exportedAt = new Date().toISOString();
  const { manifest: characterManifest, spriteCount } = await writeCharacterToZip(
    zip,
    input.character,
    'sprites',
    exportedAt
  );
  const sanitizedGuides = sanitizeStudioGuides(input.studioGuides);
  const includesCustomGuides = Boolean(
    sanitizedGuides?.overridesByView &&
      Object.keys(sanitizedGuides.overridesByView).length > 0
  );

  const manifest: CharacterArchiveManifest = {
    format: CHARACTER_ARCHIVE_FORMAT,
    version: CHARACTER_ARCHIVE_VERSION,
    exportedAt,
    character: characterManifest,
    ...(sanitizedGuides ? { studioGuides: sanitizedGuides } : {}),
  };

  zip.file('character.json', JSON.stringify(manifest, null, 2));

  const bytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    bytes,
    filename: buildCharacterArchiveFilename(input.character.name),
    spriteCount,
    includesCustomGuides,
  };
}

export async function exportCharacterToZipBlob(params: {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  characterId: string;
  characterName: string;
  studioGuides?: ProjectArchiveStudioGuides;
}): Promise<{
  blob: Blob;
  filename: string;
  spriteCount: number;
  includesCustomGuides: boolean;
}> {
  const characterPayload = await createBundleCharacterInput(
    params.bundle,
    params.profile,
    params.characterId,
    params.characterName
  );
  const built = await buildCharacterArchiveBytes({
    character: characterPayload,
    studioGuides: params.studioGuides,
  });
  return {
    blob: toZipBlob(built.bytes),
    filename: built.filename,
    spriteCount: built.spriteCount,
    includesCustomGuides: built.includesCustomGuides,
  };
}

export async function exportStoredCharacterToZipBlob(params: {
  characterId: string;
  studioGuides?: ProjectArchiveStudioGuides;
}): Promise<{
  blob: Blob;
  filename: string;
  spriteCount: number;
  includesCustomGuides: boolean;
  characterName: string;
}> {
  const record = await loadStoredCharacterRecord(params.characterId);
  if (!record) {
    throw new Error('No se encontró el personaje en la biblioteca local.');
  }
  const built = await buildCharacterArchiveBytes({
    character: {
      id: record.id,
      name: record.name,
      sourceName: record.sourceName,
      updatedAt: record.updatedAt,
      canvasWidth: record.canvasWidth,
      canvasHeight: record.canvasHeight,
      rawLayers: record.rawLayers,
      layerBlobs: record.layerBlobs,
      slotMap: record.slotMap,
      rigDefinition: record.rigDefinition,
      profile: record.profile,
    },
    studioGuides: params.studioGuides,
  });
  return {
    blob: toZipBlob(built.bytes),
    filename: built.filename,
    spriteCount: built.spriteCount,
    includesCustomGuides: built.includesCustomGuides,
    characterName: record.name,
  };
}

export async function buildProjectArchiveBytes(
  input: BuildProjectArchiveInput
): Promise<BuiltProjectArchiveResult> {
  const zip = new JSZip();
  const exportedAt = new Date().toISOString();

  const characterManifests: ProjectArchiveCharacterManifest[] = [];
  let spriteCount = 0;

  for (let i = 0; i < input.characters.length; i += 1) {
    const ch = input.characters[i];
    const folderSlug = sanitizeFileSlug(ch.name || ch.id, `char_${i + 1}`);
    const spritePrefix = `sprites/char_${String(i + 1).padStart(2, '0')}_${folderSlug}`;
    const res = await writeCharacterToZip(zip, ch, spritePrefix, exportedAt);
    characterManifests.push(res.manifest);
    spriteCount += res.spriteCount;
  }

  const activeCharacterId =
    input.activeCharacterId && characterManifests.some((c) => c.id === input.activeCharacterId)
      ? input.activeCharacterId
      : characterManifests[0]?.id ?? null;
  const activeCharManifest =
    characterManifests.find((c) => c.id === activeCharacterId) ?? null;

  const mediaManifest: ProjectArchiveMediaManifest = {};
  let includesBackground = false;
  let includesAudio = false;
  let audioOmittedReason: string | undefined;

  if (input.backgroundImage) {
    const mime =
      input.backgroundImage.mimeType ||
      mimeForFilename(input.scene.background?.imageName, 'image/png');
    const ext = extensionForMime(mime, 'png');
    const bgPath = `media/background.${ext}`;
    zip.file(bgPath, await toZipInput(input.backgroundImage.data));
    mediaManifest.backgroundImageFile = bgPath;
    mediaManifest.backgroundImageName = input.scene.background?.imageName || `background.${ext}`;
    mediaManifest.backgroundImageMime = mime;
    includesBackground = true;
  }

  if (input.cubemapFaces) {
    const faceFiles: Partial<Record<CubemapFaceId, string | null>> = {};
    const faceMimes: Partial<Record<CubemapFaceId, string | null>> = {};
    for (const face of CUBEMAP_FACE_ORDER) {
      const entry = input.cubemapFaces[face];
      if (!entry) continue;
      const storedName = input.scene.background?.bg360?.cubemapFaceNames?.[face];
      const mime = entry.mimeType || mimeForFilename(storedName, 'image/png');
      const ext = extensionForMime(mime, 'png');
      const facePath = `media/cubemap_${face}.${ext}`;
      zip.file(facePath, await toZipInput(entry.data));
      faceFiles[face] = facePath;
      faceMimes[face] = mime;
      includesBackground = true;
    }
    if (Object.keys(faceFiles).length > 0) {
      mediaManifest.cubemapFaceFiles = faceFiles;
      mediaManifest.cubemapFaceMimes = faceMimes;
    }
  }

  if (input.audio) {
    const size = toByteSize(input.audio.data);
    if (size <= MAX_EMBEDDED_AUDIO_BYTES) {
      const mime =
        input.audio.mimeType || mimeForFilename(input.scene.audioName, 'audio/mpeg');
      const ext = extensionForMime(mime, 'mp3');
      const audioPath = `media/audio.${ext}`;
      zip.file(audioPath, await toZipInput(input.audio.data));
      mediaManifest.audioFile = audioPath;
      mediaManifest.audioName = input.scene.audioName || `audio.${ext}`;
      mediaManifest.audioMime = mime;
      includesAudio = true;
    } else {
      const maxMb = Math.round(MAX_EMBEDDED_AUDIO_BYTES / (1024 * 1024));
      audioOmittedReason = `El audio superaba ${maxMb} MB y se omitió del paquete portátil.`;
      mediaManifest.audioName = input.scene.audioName || null;
      mediaManifest.audioOmittedReason = audioOmittedReason;
    }
  }

  if (input.secondaryAudio) {
    const size = toByteSize(input.secondaryAudio.data);
    if (size <= MAX_EMBEDDED_AUDIO_BYTES) {
      const mime =
        input.secondaryAudio.mimeType ||
        mimeForFilename(input.scene.secondaryAudio?.name, 'audio/mpeg');
      const ext = extensionForMime(mime, 'mp3');
      const secPath = `media/secondary_audio.${ext}`;
      zip.file(secPath, await toZipInput(input.secondaryAudio.data));
      mediaManifest.secondaryAudioFile = secPath;
      mediaManifest.secondaryAudioName =
        input.scene.secondaryAudio?.name || `secondary_audio.${ext}`;
      mediaManifest.secondaryAudioMime = mime;
    } else {
      const maxMb = Math.round(MAX_EMBEDDED_AUDIO_BYTES / (1024 * 1024));
      mediaManifest.secondaryAudioName = input.scene.secondaryAudio?.name || null;
      mediaManifest.secondaryAudioOmittedReason = `El audio secundario superaba ${maxMb} MB y se omitió del paquete portátil.`;
    }
  }

  const customAnimatedGestures = (input.customAnimatedGestures || []).filter(
    (g) => !g.isBuiltIn
  );

  const sanitizedGuides = sanitizeStudioGuides(input.studioGuides);
  const includesCustomGuides = Boolean(
    sanitizedGuides?.overridesByView &&
      Object.keys(sanitizedGuides.overridesByView).length > 0
  );

  const manifest: ProjectArchiveManifest = {
    format: PROJECT_ARCHIVE_FORMAT,
    version: PROJECT_ARCHIVE_VERSION,
    exportedAt,
    activeCharacterId,
    characters: characterManifests,
    scene: input.scene,
    expressionLibrary: input.expressionLibrary,
    customAnimatedGestures,
    ...(sanitizedGuides ? { studioGuides: sanitizedGuides } : {}),
    media: mediaManifest,
  };

  zip.file('project.json', JSON.stringify(manifest, null, 2));

  const bytes = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    bytes,
    filename: buildProjectArchiveFilename(activeCharManifest?.name, input.scene.name),
    characterCount: characterManifests.length,
    spriteCount,
    includesBackground,
    includesAudio,
    includesCustomGuides,
    audioOmittedReason,
  };
}

export async function exportProjectToZipBlob(params: {
  bundle: RigAssetBundle | null;
  profile: RigPoseProfile;
  characterId: string;
  characterName: string;
  additionalCharacters?: ArchiveCharacterInput[];
  scene: SceneProject;
  expressionLibrary: GestureAction[];
  customAnimatedGestures?: AnimatedGesturePreset[];
  studioGuides?: ProjectArchiveStudioGuides;
  backgroundImageBlob?: Blob | null;
  cubemapFaceBlobs?: Partial<Record<CubemapFaceId, Blob | null>>;
  audioBlob?: Blob | null;
  secondaryAudioBlob?: Blob | null;
}): Promise<{
  blob: Blob;
  filename: string;
  characterCount: number;
  spriteCount: number;
  includesBackground: boolean;
  includesAudio: boolean;
  includesCustomGuides: boolean;
  audioOmittedReason?: string;
}> {
  const characters: ArchiveCharacterInput[] = [];
  const seenIds = new Set<string>();

  if (params.bundle) {
    const activePayload = await createBundleCharacterInput(
      params.bundle,
      params.profile,
      params.characterId,
      params.characterName
    );
    characters.push(activePayload);
    seenIds.add(activePayload.id);
  }

  for (const extra of params.additionalCharacters || []) {
    if (seenIds.has(extra.id)) continue;
    characters.push(extra);
    seenIds.add(extra.id);
  }

  const cubemapFacesPayload: Partial<Record<CubemapFaceId, ProjectArchiveBinaryEntry | null>> = {};
  if (params.cubemapFaceBlobs) {
    for (const face of CUBEMAP_FACE_ORDER) {
      const b = params.cubemapFaceBlobs[face];
      if (b) {
        cubemapFacesPayload[face] = { data: b, mimeType: b.type };
      }
    }
  }

  const built = await buildProjectArchiveBytes({
    characters,
    activeCharacterId: params.characterId || characters[0]?.id || null,
    scene: params.scene,
    expressionLibrary: params.expressionLibrary,
    customAnimatedGestures: params.customAnimatedGestures,
    studioGuides: params.studioGuides,
    backgroundImage: params.backgroundImageBlob
      ? { data: params.backgroundImageBlob, mimeType: params.backgroundImageBlob.type }
      : null,
    ...(Object.keys(cubemapFacesPayload).length > 0
      ? { cubemapFaces: cubemapFacesPayload }
      : {}),
    audio: params.audioBlob
      ? { data: params.audioBlob, mimeType: params.audioBlob.type }
      : null,
    ...(params.secondaryAudioBlob
      ? {
          secondaryAudio: {
            data: params.secondaryAudioBlob,
            mimeType: params.secondaryAudioBlob.type,
          },
        }
      : {}),
  });

  return {
    blob: toZipBlob(built.bytes),
    filename: built.filename,
    characterCount: built.characterCount,
    spriteCount: built.spriteCount,
    includesBackground: built.includesBackground,
    includesAudio: built.includesAudio,
    includesCustomGuides: built.includesCustomGuides,
    audioOmittedReason: built.audioOmittedReason,
  };
}

export async function detectArchiveFormat(
  input: ArrayBuffer | Uint8Array | Blob
): Promise<ArchiveFormatKind> {
  try {
    const payload = input instanceof Blob ? await input.arrayBuffer() : input;
    const zip = await JSZip.loadAsync(payload);
    if (zip.file('character.json')) return 'character';
    if (zip.file('project.json')) return 'project';
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

export async function parseCharacterArchiveInput(
  input: ArrayBuffer | Uint8Array | Blob
): Promise<ParsedCharacterArchive> {
  const inputSize = input instanceof Blob ? input.size : input.byteLength;
  if (inputSize > MAX_ARCHIVE_INPUT_BYTES) {
    throw new Error(
      `El archivo de personaje supera el límite máximo permitido (${Math.round(MAX_ARCHIVE_INPUT_BYTES / (1024 * 1024))} MB).`
    );
  }

  let zip: JSZip;
  try {
    const payload = input instanceof Blob ? await input.arrayBuffer() : input;
    zip = await JSZip.loadAsync(payload);
  } catch {
    throw new Error('El archivo seleccionado no es un paquete ZIP válido de Rig Studio 2D.');
  }

  const manifestFile = zip.file('character.json');
  if (!manifestFile) {
    throw new Error(
      'El archivo ZIP no contiene "character.json". Asegúrate de elegir un personaje exportado (.rigchar.zip) desde Rig Studio 2D.'
    );
  }

  let manifest: CharacterArchiveManifest;
  try {
    const rawBytes = await manifestFile.async('uint8array');
    if (rawBytes.byteLength > MAX_MANIFEST_JSON_BYTES) {
      throw new Error('manifest_too_large');
    }
    manifest = JSON.parse(new TextDecoder('utf-8').decode(rawBytes)) as CharacterArchiveManifest;
  } catch (err) {
    if (err instanceof Error && err.message === 'manifest_too_large') {
      throw new Error('El manifiesto "character.json" supera el tamaño máximo permitido.');
    }
    throw new Error('El manifiesto "character.json" del personaje está dañado o ilegible.');
  }

  if (!isPlainObject(manifest) || manifest.format !== CHARACTER_ARCHIVE_FORMAT) {
    throw new Error('Formato de personaje incompatible. Este archivo no pertenece a Rig Studio 2D.');
  }

  if (hasUnsafeObjectStructure(manifest, MAX_MANIFEST_DEPTH)) {
    throw new Error(
      'El manifiesto "character.json" contiene claves no permitidas o una estructura demasiado profunda.'
    );
  }

  validateCharacterManifest(manifest.character, 'character.json');

  let totalExtractedBytes = 0;
  const addExtractedBytes = (count: number) => {
    totalExtractedBytes += count;
    if (totalExtractedBytes > MAX_ARCHIVE_UNCOMPRESSED_BYTES) {
      throw new Error(
        `El personaje descomprimido supera el límite de memoria seguro (${Math.round(MAX_ARCHIVE_UNCOMPRESSED_BYTES / (1024 * 1024))} MB).`
      );
    }
  };

  const spriteData = await readCharacterSpritesFromZip(
    zip,
    manifest.character,
    addExtractedBytes,
    'personaje',
    0
  );

  const studioGuides = sanitizeStudioGuides(manifest.studioGuides);
  const hasCustomGuides = Boolean(
    studioGuides?.overridesByView && Object.keys(studioGuides.overridesByView).length > 0
  );

  return {
    manifest: {
      ...manifest,
      ...(studioGuides ? { studioGuides } : {}),
    },
    spriteData,
    summary: {
      exportedAt: manifest.exportedAt || new Date().toISOString(),
      characterName: manifest.character.name || manifest.character.rigDefinition.name || 'Personaje',
      canvasWidth: manifest.character.canvasWidth || 0,
      canvasHeight: manifest.character.canvasHeight || 0,
      spriteCount: Object.keys(spriteData).length,
      hasCustomGuides,
    },
  };
}

export async function parseProjectArchiveInput(
  input: ArrayBuffer | Uint8Array | Blob
): Promise<ParsedProjectArchive> {
  const inputSize = input instanceof Blob ? input.size : input.byteLength;
  if (inputSize > MAX_ARCHIVE_INPUT_BYTES) {
    throw new Error(
      `El archivo de proyecto supera el límite máximo permitido (${Math.round(MAX_ARCHIVE_INPUT_BYTES / (1024 * 1024))} MB).`
    );
  }

  let zip: JSZip;
  try {
    const payload = input instanceof Blob ? await input.arrayBuffer() : input;
    zip = await JSZip.loadAsync(payload);
  } catch {
    throw new Error(
      'El archivo seleccionado no es un paquete ZIP válido de Rig Studio 2D.'
    );
  }

  const manifestFile = zip.file('project.json');
  if (!manifestFile) {
    throw new Error(
      'El archivo ZIP no contiene "project.json". Asegúrate de elegir un proyecto exportado desde Rig Studio 2D.'
    );
  }

  let manifest: ProjectArchiveManifest;
  try {
    const rawBytes = await manifestFile.async('uint8array');
    if (rawBytes.byteLength > MAX_MANIFEST_JSON_BYTES) {
      throw new Error('manifest_too_large');
    }
    const rawText = new TextDecoder('utf-8').decode(rawBytes);
    manifest = JSON.parse(rawText) as ProjectArchiveManifest;
  } catch (err) {
    if (err instanceof Error && err.message === 'manifest_too_large') {
      throw new Error('El manifiesto "project.json" supera el tamaño máximo permitido.');
    }
    throw new Error('El manifiesto "project.json" del proyecto está dañado o ilegible.');
  }

  if (!isPlainObject(manifest) || manifest.format !== PROJECT_ARCHIVE_FORMAT) {
    throw new Error(
      'Formato de proyecto incompatible. Este archivo no pertenece a Rig Studio 2D.'
    );
  }

  if (hasUnsafeObjectStructure(manifest, MAX_MANIFEST_DEPTH)) {
    throw new Error(
      'El manifiesto "project.json" contiene claves no permitidas o una estructura demasiado profunda.'
    );
  }

  if (
    !isPlainObject(manifest.scene) ||
    !Array.isArray(manifest.scene.viewBeats) ||
    !Array.isArray(manifest.scene.gestureBeats)
  ) {
    throw new Error('La escena incluida en el archivo de proyecto es inválida o está incompleta.');
  }

  if (!Array.isArray(manifest.characters)) {
    throw new Error('Los datos de personajes dentro de "project.json" son inválidos o están incompletos.');
  }

  let totalExtractedBytes = 0;
  const addExtractedBytes = (count: number) => {
    totalExtractedBytes += count;
    if (totalExtractedBytes > MAX_ARCHIVE_UNCOMPRESSED_BYTES) {
      throw new Error(
        `El proyecto descomprimido supera el límite de memoria seguro (${Math.round(MAX_ARCHIVE_UNCOMPRESSED_BYTES / (1024 * 1024))} MB).`
      );
    }
  };

  const characterSpritesById: Record<string, Record<string, Uint8Array>> = {};
  let totalSpriteCount = 0;
  const seenCharIds = new Set<string>();
  for (const ch of manifest.characters) {
    validateCharacterManifest(ch, 'project.json');
    if (seenCharIds.has(ch.id)) {
      throw new Error(`El proyecto contiene un identificador de personaje duplicado ("${ch.id}").`);
    }
    seenCharIds.add(ch.id);
    const sprites = await readCharacterSpritesFromZip(
      zip,
      ch,
      addExtractedBytes,
      'proyecto',
      totalSpriteCount
    );
    characterSpritesById[ch.id] = sprites;
    totalSpriteCount += Object.keys(sprites).length;
  }

  let backgroundImageData: Uint8Array | null = null;
  if (manifest.media?.backgroundImageFile) {
    const bgPath = manifest.media.backgroundImageFile;
    if (typeof bgPath !== 'string' || !isSafeZipPath(bgPath, 'media/')) {
      throw new Error('La ruta de imagen de fondo dentro del proyecto no es válida.');
    }
    const bgEntry = zip.file(bgPath);
    if (bgEntry) {
      const data = await bgEntry.async('uint8array');
      addExtractedBytes(data.byteLength);
      backgroundImageData = data;
    }
  }

  const cubemapFaceData: Partial<Record<CubemapFaceId, Uint8Array>> = {};
  if (manifest.media?.cubemapFaceFiles && isPlainObject(manifest.media.cubemapFaceFiles)) {
    for (const face of CUBEMAP_FACE_ORDER) {
      const facePath = manifest.media.cubemapFaceFiles[face];
      if (!facePath) continue;
      if (typeof facePath !== 'string' || !isSafeZipPath(facePath, 'media/')) {
        throw new Error(`La ruta de cara cubemap "${face}" dentro del proyecto no es válida.`);
      }
      const faceEntry = zip.file(facePath);
      if (faceEntry) {
        const data = await faceEntry.async('uint8array');
        addExtractedBytes(data.byteLength);
        cubemapFaceData[face] = data;
      }
    }
  }

  let audioData: Uint8Array | null = null;
  if (manifest.media?.audioFile) {
    const audioPath = manifest.media.audioFile;
    if (typeof audioPath !== 'string' || !isSafeZipPath(audioPath, 'media/')) {
      throw new Error('La ruta de audio dentro del proyecto no es válida.');
    }
    const audioEntry = zip.file(audioPath);
    if (audioEntry) {
      const data = await audioEntry.async('uint8array');
      addExtractedBytes(data.byteLength);
      audioData = data;
    }
  }

  let secondaryAudioData: Uint8Array | null = null;
  if (manifest.media?.secondaryAudioFile) {
    const secPath = manifest.media.secondaryAudioFile;
    if (typeof secPath !== 'string' || !isSafeZipPath(secPath, 'media/')) {
      throw new Error('La ruta de audio secundario dentro del proyecto no es válida.');
    }
    const secEntry = zip.file(secPath);
    if (secEntry) {
      const data = await secEntry.async('uint8array');
      addExtractedBytes(data.byteLength);
      secondaryAudioData = data;
    }
  }

  const expressionLibrary = Array.isArray(manifest.expressionLibrary)
    ? manifest.expressionLibrary
    : [];
  const builtInAnimatedIds = new Set(DEFAULT_ANIMATED_GESTURES.map((g) => g.id));
  const customAnimatedGestures = Array.isArray(manifest.customAnimatedGestures)
    ? manifest.customAnimatedGestures.filter(
        (g): g is AnimatedGesturePreset =>
          isPlainObject(g) &&
          typeof g.id === 'string' &&
          g.id.length > 0 &&
          !builtInAnimatedIds.has(g.id) &&
          Array.isArray(g.keyframes) &&
          g.keyframes.length > 0
      )
    : [];

  const studioGuides = sanitizeStudioGuides(manifest.studioGuides);
  const hasCustomGuides = Boolean(
    studioGuides?.overridesByView && Object.keys(studioGuides.overridesByView).length > 0
  );

  const activeChar =
    manifest.characters.find((c) => c.id === manifest.activeCharacterId) ??
    manifest.characters[0] ??
    null;

  const summary: ParsedProjectArchiveSummary = {
    exportedAt: manifest.exportedAt || new Date().toISOString(),
    characterCount: manifest.characters.length,
    characterNames: manifest.characters.map((c) => c.name || c.rigDefinition.name || 'Personaje'),
    characterName: activeChar?.name || null,
    canvasWidth: activeChar?.canvasWidth || 0,
    canvasHeight: activeChar?.canvasHeight || 0,
    spriteCount: totalSpriteCount,
    sceneName: manifest.scene.name || 'Escena 01',
    durationSec: Number(manifest.scene.durationSec) || 0,
    viewBeatCount: manifest.scene.viewBeats.length,
    gestureBeatCount: manifest.scene.gestureBeats.length,
    accentCount: Array.isArray(manifest.scene.accents) ? manifest.scene.accents.length : 0,
    hasTranscript: Boolean(manifest.scene.transcript),
    transcriptWordCount: manifest.scene.transcript?.words?.length || 0,
    libraryCount: expressionLibrary.length,
    customExpressionCount: expressionLibrary.filter((g) => !g.isBuiltIn).length,
    customAnimatedGestureCount: customAnimatedGestures.length,
    hasCustomGuides,
    hasBackgroundImage:
      Boolean(backgroundImageData) || Object.keys(cubemapFaceData).length > 0,
    hasAudio: Boolean(audioData),
    audioOmittedReason: manifest.media?.audioOmittedReason || null,
  };

  return {
    manifest: {
      ...manifest,
      activeCharacterId: activeChar?.id ?? null,
      expressionLibrary,
      ...(Array.isArray(manifest.customAnimatedGestures) ? { customAnimatedGestures } : {}),
      ...(studioGuides ? { studioGuides } : {}),
    },
    characterSpritesById,
    backgroundImageData,
    ...(Object.keys(cubemapFaceData).length > 0 ? { cubemapFaceData } : {}),
    audioData,
    ...(secondaryAudioData ? { secondaryAudioData } : {}),
    summary,
  };
}

export function mergeExpressionLibrariesForCopy(
  existingLibrary: GestureAction[],
  incomingLibrary: GestureAction[],
  scene: SceneProject
): {
  mergedLibrary: GestureAction[];
  updatedScene: SceneProject;
  addedCount: number;
} {
  const existingById = new Map(existingLibrary.map((g) => [g.id, g]));
  const merged = [...existingLibrary];
  const remappedIds = new Map<string, string>();
  let addedCount = 0;

  for (const item of incomingLibrary) {
    const existing = existingById.get(item.id);
    if (!existing) {
      merged.push(item);
      existingById.set(item.id, item);
      addedCount += 1;
      continue;
    }

    // Never overwrite existing custom expressions when creating a copy; if content differs, keep both under a unique ID
    const sameContent =
      existing.name === item.name &&
      JSON.stringify(existing.patch) === JSON.stringify(item.patch);
    if (!sameContent && !item.isBuiltIn) {
      let candidateId = `${item.id}_imp`;
      let n = 2;
      while (existingById.has(candidateId)) {
        candidateId = `${item.id}_imp_${n++}`;
      }
      const cloned: GestureAction = {
        ...item,
        id: candidateId,
        name: `${item.name} (importada)`,
        isBuiltIn: false,
      };
      merged.push(cloned);
      existingById.set(candidateId, cloned);
      remappedIds.set(item.id, candidateId);
      addedCount += 1;
    }
  }

  if (remappedIds.size === 0) {
    return { mergedLibrary: merged, updatedScene: scene, addedCount };
  }

  const updatedScene: SceneProject = {
    ...scene,
    gestureBeats: scene.gestureBeats.map((gb) => ({
      ...gb,
      gestureId: remappedIds.get(gb.gestureId) || gb.gestureId,
    })),
    pinnedCastIds: scene.pinnedCastIds?.map((id) => remappedIds.get(id) || id),
    sceneGestures: scene.sceneGestures?.map((sg) => ({
      ...sg,
      id: remappedIds.get(sg.id) || sg.id,
    })),
  };

  return { mergedLibrary: merged, updatedScene, addedCount };
}

export function resolveLibraryForImportMode(
  mode: ProjectImportConflictMode,
  existingLibrary: GestureAction[],
  incomingLibrary: GestureAction[],
  scene: SceneProject
): {
  nextLibrary: GestureAction[];
  nextScene: SceneProject;
} {
  if (mode === 'create_copy') {
    const merged = mergeExpressionLibrariesForCopy(
      existingLibrary,
      incomingLibrary,
      scene
    );
    return { nextLibrary: merged.mergedLibrary, nextScene: merged.updatedScene };
  }

  // 'update_current': keep built-ins guaranteed + apply imported library faithfully
  if (incomingLibrary.length === 0) {
    return { nextLibrary: existingLibrary.length > 0 ? existingLibrary : [...DEFAULT_GESTURES], nextScene: scene };
  }

  const incomingIds = new Set(incomingLibrary.map((g) => g.id));
  const missingBuiltIns = DEFAULT_GESTURES.filter((bg) => !incomingIds.has(bg.id));
  return {
    nextLibrary: [...incomingLibrary, ...missingBuiltIns],
    nextScene: scene,
  };
}

export function mergeAnimatedGesturesForCopy(
  existingLibrary: AnimatedGesturePreset[],
  incomingCustom: AnimatedGesturePreset[],
  scene: SceneProject
): {
  mergedLibrary: AnimatedGesturePreset[];
  updatedScene: SceneProject;
  addedCount: number;
} {
  const builtInIds = new Set(DEFAULT_ANIMATED_GESTURES.map((g) => g.id));
  const existingCustom = existingLibrary.filter((g) => !g.isBuiltIn && !builtInIds.has(g.id));
  const existingById = new Map<string, AnimatedGesturePreset>(
    [...DEFAULT_ANIMATED_GESTURES, ...existingCustom].map((g) => [g.id, g])
  );
  const merged = [...DEFAULT_ANIMATED_GESTURES, ...existingCustom];
  const remappedIds = new Map<string, string>();
  let addedCount = 0;

  for (const item of incomingCustom) {
    if (builtInIds.has(item.id)) continue;
    const normalizedItem: AnimatedGesturePreset = { ...item, isBuiltIn: false };
    const existing = existingById.get(normalizedItem.id);
    if (!existing) {
      merged.push(normalizedItem);
      existingById.set(normalizedItem.id, normalizedItem);
      addedCount += 1;
      continue;
    }

    const sameContent =
      existing.name === normalizedItem.name &&
      JSON.stringify(existing.keyframes) === JSON.stringify(normalizedItem.keyframes) &&
      JSON.stringify(existing.channels) === JSON.stringify(normalizedItem.channels);
    if (!sameContent) {
      let candidateId = `${normalizedItem.id}_imp`;
      let n = 2;
      while (existingById.has(candidateId)) {
        candidateId = `${normalizedItem.id}_imp_${n++}`;
      }
      const cloned: AnimatedGesturePreset = {
        ...normalizedItem,
        id: candidateId,
        name: `${normalizedItem.name} (importado)`,
        isBuiltIn: false,
      };
      merged.push(cloned);
      existingById.set(candidateId, cloned);
      remappedIds.set(normalizedItem.id, candidateId);
      addedCount += 1;
    }
  }

  if (remappedIds.size === 0) {
    return { mergedLibrary: merged, updatedScene: scene, addedCount };
  }

  const updatedScene: SceneProject = {
    ...scene,
    accents: (scene.accents || []).map((ac) =>
      ac.kind === 'animated_gesture' && ac.gesturePresetId && remappedIds.has(ac.gesturePresetId)
        ? { ...ac, gesturePresetId: remappedIds.get(ac.gesturePresetId) }
        : ac
    ),
    ...(scene.sceneAnimatedGestures
      ? {
          sceneAnimatedGestures: scene.sceneAnimatedGestures.map((ag) => ({
            ...ag,
            id: remappedIds.get(ag.id) || ag.id,
          })),
        }
      : {}),
  };

  return { mergedLibrary: merged, updatedScene, addedCount };
}

export function resolveAnimatedGesturesForImportMode(
  mode: ProjectImportConflictMode,
  existingLibrary: AnimatedGesturePreset[],
  incomingCustom: AnimatedGesturePreset[] | undefined,
  scene: SceneProject
): {
  nextAnimatedLibrary: AnimatedGesturePreset[];
  nextScene: SceneProject;
} {
  const builtInIds = new Set(DEFAULT_ANIMATED_GESTURES.map((g) => g.id));
  if (mode === 'create_copy') {
    const merged = mergeAnimatedGesturesForCopy(
      existingLibrary,
      incomingCustom || [],
      scene
    );
    return { nextAnimatedLibrary: merged.mergedLibrary, nextScene: merged.updatedScene };
  }

  // 'update_current': preserve legacy archives (undefined field) if they predate customAnimatedGestures
  if (incomingCustom === undefined) {
    const existingCustom = existingLibrary.filter((g) => !g.isBuiltIn && !builtInIds.has(g.id));
    return {
      nextAnimatedLibrary: [...DEFAULT_ANIMATED_GESTURES, ...existingCustom],
      nextScene: scene,
    };
  }

  const cleanedCustom = incomingCustom
    .filter((g) => !builtInIds.has(g.id))
    .map((g) => ({ ...g, isBuiltIn: false }));
  return {
    nextAnimatedLibrary: [...DEFAULT_ANIMATED_GESTURES, ...cleanedCustom],
    nextScene: scene,
  };
}

function uint8ToBlob(data: Uint8Array, mime: string): Blob {
  const copy = new ArrayBuffer(data.byteLength);
  new Uint8Array(copy).set(data);
  return new Blob([copy], { type: mime });
}

export function detectImageMime(bytes: Uint8Array, filename?: string): string {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return mimeForFilename(filename, 'image/png');
}

export function generateImportedCharacterId(): string {
  const randomPart =
    typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `char_${Date.now()}_${randomPart}`;
}

export function resolveImportedCopyName(baseName: string, existingNames: string[]): string {
  const existingSet = new Set(existingNames);
  if (!existingSet.has(baseName)) return baseName;
  const firstCopy = `${baseName} (Copia)`;
  if (!existingSet.has(firstCopy)) return firstCopy;
  let n = 2;
  while (existingSet.has(`${baseName} (Copia ${n})`)) {
    n += 1;
  }
  return `${baseName} (Copia ${n})`;
}

async function hydrateCharacterFromArchive(params: {
  charManifest: ProjectArchiveCharacterManifest;
  spriteData: Record<string, Uint8Array>;
  targetCharId: string;
  finalName: string;
  fallbackSourceName: string;
  activate?: boolean;
}): Promise<{ bundle: RigAssetBundle; profile: RigPoseProfile }> {
  const { charManifest, spriteData, targetCharId, finalName, fallbackSourceName, activate = false } = params;
  const layerBlobs: Record<string, Blob> = {};
  const rawImages: Record<string, HTMLImageElement> = {};

  await Promise.all(
    Object.entries(spriteData).map(async ([rawPath, bytes]) => {
      const zipPath = charManifest.spriteFiles?.[rawPath];
      const mime = detectImageMime(bytes, zipPath || rawPath);
      const blob = uint8ToBlob(bytes, mime);
      layerBlobs[rawPath] = blob;
      rawImages[rawPath] = await blobToImage(blob);
    })
  );

  const now = new Date().toISOString();
  const updatedRigDef: RigDefinition = {
    ...charManifest.rigDefinition,
    id: targetCharId,
    name: finalName,
    isSystemDefault: false,
  };
  const updatedProfile: RigPoseProfile = {
    ...charManifest.profile,
    name: finalName,
    updatedAt: now,
  };

  const record: StoredCharacterRecord = {
    id: targetCharId,
    name: finalName,
    sourceName: charManifest.sourceName || fallbackSourceName,
    updatedAt: now,
    canvasWidth: charManifest.canvasWidth,
    canvasHeight: charManifest.canvasHeight,
    rawLayers: charManifest.rawLayers,
    layerBlobs,
    slotMap: charManifest.slotMap,
    rigDefinition: updatedRigDef,
    profile: updatedProfile,
  };

  await saveStoredCharacterRecord(record);
  if (activate) {
    setActiveCharacterId(targetCharId);
  }

  const bundle = buildRigBundleFromRaw(
    record.sourceName,
    true,
    record.canvasWidth,
    record.canvasHeight,
    record.rawLayers,
    rawImages,
    record.slotMap,
    record.rigDefinition
  );
  return { bundle, profile: updatedProfile };
}

export interface HydratedCharacterImportResult {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  characterId: string;
  characterName: string;
  characterList: CharacterLibraryEntry[];
  studioGuides?: ProjectArchiveStudioGuides;
}

export async function applyParsedCharacterArchive(params: {
  parsed: ParsedCharacterArchive;
  mode: CharacterImportConflictMode;
  currentActiveCharacterId: string;
}): Promise<HydratedCharacterImportResult> {
  const { parsed, mode, currentActiveCharacterId } = params;
  const { manifest, spriteData } = parsed;
  const existingList = loadCharacterIndex();
  const hasCurrentActive = Boolean(
    currentActiveCharacterId && existingList.some((c) => c.id === currentActiveCharacterId)
  );
  const targetCharId =
    mode === 'replace_active' && hasCurrentActive
      ? currentActiveCharacterId
      : generateImportedCharacterId();
  const baseName = manifest.character.name || manifest.character.rigDefinition.name || 'Personaje';
  const finalName =
    mode === 'add_new'
      ? resolveImportedCopyName(baseName, existingList.map((c) => c.name))
      : baseName;

  const { bundle, profile } = await hydrateCharacterFromArchive({
    charManifest: manifest.character,
    spriteData,
    targetCharId,
    finalName,
    fallbackSourceName: 'personaje.rigchar.zip',
    activate: true,
  });

  return {
    bundle,
    profile,
    characterId: targetCharId,
    characterName: finalName,
    characterList: loadCharacterIndex(),
    ...(manifest.studioGuides ? { studioGuides: manifest.studioGuides } : {}),
  };
}

export interface HydratedProjectImportResult {
  bundle: RigAssetBundle | null;
  profile: RigPoseProfile | null;
  characterId: string;
  characterList: CharacterLibraryEntry[];
  scene: SceneProject;
  expressionLibrary: GestureAction[];
  animatedGestures: AnimatedGesturePreset[];
  studioGuides?: ProjectArchiveStudioGuides;
  backgroundImageBlob: Blob | null;
  cubemapFaceBlobs?: Partial<Record<CubemapFaceId, Blob | null>>;
  audioBlob: Blob | null;
  secondaryAudioBlob?: Blob | null;
}

export async function applyParsedProjectArchive(params: {
  parsed: ParsedProjectArchive;
  mode: ProjectImportConflictMode;
  currentActiveCharacterId: string;
  existingLibrary: GestureAction[];
  existingAnimatedLibrary?: AnimatedGesturePreset[];
}): Promise<HydratedProjectImportResult> {
  const {
    parsed,
    mode,
    currentActiveCharacterId,
    existingLibrary,
    existingAnimatedLibrary = [...DEFAULT_ANIMATED_GESTURES],
  } = params;
  const { manifest, characterSpritesById, backgroundImageData, audioData } = parsed;

  const { nextLibrary, nextScene: sceneAfterExpr } = resolveLibraryForImportMode(
    mode,
    existingLibrary,
    manifest.expressionLibrary,
    manifest.scene
  );
  const { nextAnimatedLibrary, nextScene } = resolveAnimatedGesturesForImportMode(
    mode,
    existingAnimatedLibrary,
    manifest.customAnimatedGestures,
    sceneAfterExpr
  );

  let hydratedBundle: RigAssetBundle | null = null;
  let hydratedProfile: RigPoseProfile | null = null;
  let targetActiveCharId = currentActiveCharacterId;

  if (manifest.characters.length > 0) {
    const existingList = loadCharacterIndex();
    const usedNames = existingList.map((c) => c.name);
    const hasCurrentActive = Boolean(
      currentActiveCharacterId && existingList.some((c) => c.id === currentActiveCharacterId)
    );
    const archiveActiveId =
      manifest.activeCharacterId &&
      manifest.characters.some((c) => c.id === manifest.activeCharacterId)
        ? manifest.activeCharacterId
        : manifest.characters[0].id;

    for (const ch of manifest.characters) {
      const isArchiveActive = ch.id === archiveActiveId;
      const sprites = characterSpritesById[ch.id] || {};
      const baseName = ch.name || ch.rigDefinition.name || 'Personaje';

      let targetCharId: string;
      let finalName: string;
      if (mode === 'update_current') {
        if (isArchiveActive && hasCurrentActive) {
          targetCharId = currentActiveCharacterId;
        } else {
          targetCharId = ch.id;
        }
        finalName = baseName;
      } else {
        targetCharId = generateImportedCharacterId();
        finalName = resolveImportedCopyName(baseName, usedNames);
        usedNames.push(finalName);
      }

      const hydrated = await hydrateCharacterFromArchive({
        charManifest: ch,
        spriteData: sprites,
        targetCharId,
        finalName,
        fallbackSourceName: 'proyecto.rigproj.zip',
        activate: isArchiveActive,
      });

      if (isArchiveActive) {
        targetActiveCharId = targetCharId;
        hydratedBundle = hydrated.bundle;
        hydratedProfile = hydrated.profile;
      }
    }
  }

  const backgroundImageBlob = backgroundImageData
    ? uint8ToBlob(
        backgroundImageData,
        manifest.media?.backgroundImageMime || 'image/png'
      )
    : null;

  const cubemapFaceBlobs: Partial<Record<CubemapFaceId, Blob | null>> = {};
  if (parsed.cubemapFaceData) {
    for (const face of CUBEMAP_FACE_ORDER) {
      const bytes = parsed.cubemapFaceData[face];
      if (!bytes) continue;
      const mime = manifest.media?.cubemapFaceMimes?.[face] || detectImageMime(bytes);
      cubemapFaceBlobs[face] = uint8ToBlob(bytes, mime);
    }
  }

  const audioBlob = audioData
    ? uint8ToBlob(audioData, manifest.media?.audioMime || 'audio/mpeg')
    : null;

  const secondaryAudioBlob = parsed.secondaryAudioData
    ? uint8ToBlob(
        parsed.secondaryAudioData,
        manifest.media?.secondaryAudioMime || 'audio/mpeg'
      )
    : null;

  return {
    bundle: hydratedBundle,
    profile: hydratedProfile,
    characterId: targetActiveCharId,
    characterList: loadCharacterIndex(),
    scene: nextScene,
    expressionLibrary: nextLibrary,
    animatedGestures: nextAnimatedLibrary,
    ...(manifest.studioGuides ? { studioGuides: manifest.studioGuides } : {}),
    backgroundImageBlob,
    ...(Object.keys(cubemapFaceBlobs).length > 0 ? { cubemapFaceBlobs } : {}),
    audioBlob,
    ...(secondaryAudioBlob ? { secondaryAudioBlob } : {}),
  };
}
