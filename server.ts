import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import express from 'express';
import type { Request, Response } from 'express';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const EXPORT_ROOT = path.join(os.tmpdir(), 'aren-rig-exports');
const SESSION_TTL_MS = 15 * 60 * 1000;
const MAX_FRAMES = 7200;
const MAX_CONCURRENT_SESSIONS = 4;
const MAX_SESSION_BYTES = 300 * 1024 * 1024;
const MAX_TOTAL_EXPORT_BYTES = 900 * 1024 * 1024;
const FFMPEG_TIMEOUT_MS = 3 * 60 * 1000;
const MAX_JSON_DEPTH = 14;
const MAX_CONTEXT_PACKAGE_BYTES = 384 * 1024;
const MAX_RIG_SNAPSHOT_BYTES = 256 * 1024;
const ALLOWED_AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.webm']);

interface ExportSession {
  id: string;
  dir: string;
  fps: number;
  width: number;
  height: number;
  totalFrames: number;
  frameExt: 'jpg' | 'png';
  receivedFrameIndices: Set<number>;
  frameSizes: Map<number, number>;
  audioBytes: number;
  bytesWritten: number;
  audioPath: string | null;
  createdAt: number;
  busy: boolean;
}

const sessions = new Map<string, ExportSession>();

function getTotalExportBytes(): number {
  let total = 0;
  for (const s of sessions.values()) {
    total += s.bytesWritten;
  }
  return total;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

function createRateLimiter(opts: { windowMs: number; max: number; message: string }) {
  const buckets = new Map<string, RateBucket>();

  setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of buckets.entries()) {
      if (now >= bucket.resetAt) buckets.delete(key);
    }
  }, Math.max(30_000, opts.windowMs)).unref();

  return (req: Request, res: Response, next: () => void) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const existing = buckets.get(ip);
    if (!existing || now >= existing.resetAt) {
      buckets.set(ip, { count: 1, resetAt: now + opts.windowMs });
      next();
      return;
    }
    if (existing.count >= opts.max) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({ error: opts.message });
      return;
    }
    existing.count += 1;
    next();
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function exceedsMaxDepth(value: unknown, maxDepth: number, depth = 0): boolean {
  if (depth > maxDepth) return true;
  if (Array.isArray(value)) {
    for (const item of value) {
      if (exceedsMaxDepth(item, maxDepth, depth + 1)) return true;
    }
    return false;
  }
  if (isPlainObject(value)) {
    for (const key of Object.keys(value)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return true;
      if (exceedsMaxDepth(value[key], maxDepth, depth + 1)) return true;
    }
  }
  return false;
}

function validateJsonObjectPayload(
  value: unknown,
  maxBytes: number,
  maxDepth = MAX_JSON_DEPTH
): { ok: true; obj: Record<string, unknown> } | { ok: false; error: string } {
  if (!isPlainObject(value)) {
    return { ok: false, error: 'El payload debe ser un objeto JSON válido.' };
  }
  if (exceedsMaxDepth(value, maxDepth)) {
    return { ok: false, error: 'El payload contiene una estructura demasiado profunda o claves no permitidas.' };
  }
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, 'utf8') > maxBytes) {
    return { ok: false, error: 'El payload excede el tamaño máximo permitido.' };
  }
  return { ok: true, obj: value };
}

function sanitizeIdList(raw: unknown, maxItems = 200, fallback: string[] = []): string[] {
  if (!Array.isArray(raw)) return fallback;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    const candidate =
      typeof entry === 'string'
        ? entry
        : isPlainObject(entry) && typeof entry.id === 'string'
          ? entry.id
          : '';
    const trimmed = candidate.trim();
    if (!trimmed || trimmed.length > 120 || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= maxItems) break;
  }
  return out.length > 0 ? out : fallback;
}

function buildServerDirectionSchema(pkg: Record<string, unknown>): Record<string, unknown> {
  const caps = isPlainObject(pkg.rigCapabilities) ? pkg.rigCapabilities : {};
  const availableViews = sanitizeIdList(caps.availableViews, 16, ['q3', 'fr']).filter((v) =>
    ['fr', 'q3', 'profile', 'back34', 'back0'].includes(v)
  );
  const safeViews = availableViews.length > 0 ? availableViews : ['q3', 'fr'];
  const mouthCharts = sanitizeIdList(caps.mouthCharts, 80, ['Neutral']);
  const restingMouths = sanitizeIdList(caps.restingMouths, 120);
  const eyeStates = sanitizeIdList(caps.eyeStates, 120);
  const closedEyeStates = sanitizeIdList(caps.closedEyeStates, 40);
  const browStates = sanitizeIdList(caps.browStates, 80);
  const pupilTypes = sanitizeIdList(caps.pupilTypes, 40);
  const reactions = sanitizeIdList(caps.reactions, 16);
  const hasSeparatePupils = Boolean(caps.hasSeparatePupils) || pupilTypes.length > 0;
  const hasSmallTears = Boolean(caps.hasSmallTears);
  const hasBigTears = Boolean(caps.hasBigTears);
  const armRIds = sanitizeIdList(caps.armPosesRight, 160);
  const armLIds = sanitizeIdList(caps.armPosesLeft, 160);
  const handsRight = sanitizeIdList(caps.handsRight, 80);
  const handsLeft = sanitizeIdList(caps.handsLeft, 80);
  const safeGestureIds = sanitizeIdList(pkg.gestureCatalog, 240, ['escucha_neutro']);
  const bodyPoseIds = sanitizeIdList(pkg.bodyPosesCatalog, 80);
  const animatedGestureIds = sanitizeIdList(pkg.animatedGesturesCatalog, 120);
  const scene360Obj = isPlainObject(pkg.scene360) ? pkg.scene360 : null;
  const waypointIds = scene360Obj ? sanitizeIdList(scene360Obj.waypoints, 64) : [];

  const overridesProps: Record<string, unknown> = {
    mouthChart: { type: 'string', enum: mouthCharts },
  };
  if (restingMouths.length > 0) overridesProps.restMouth = { type: 'string', enum: restingMouths };
  if (eyeStates.length > 0) {
    overridesProps.eyeR = { type: 'string', enum: eyeStates };
    overridesProps.eyeL = { type: 'string', enum: eyeStates };
  }
  if (browStates.length > 0) {
    overridesProps.browR = { type: 'string', enum: browStates };
    overridesProps.browL = { type: 'string', enum: browStates };
  }
  overridesProps.browRy = { type: 'number' };
  overridesProps.browLy = { type: 'number' };
  overridesProps.browRr = { type: 'number' };
  overridesProps.browLr = { type: 'number' };
  overridesProps.gx = { type: 'number' };
  overridesProps.gy = { type: 'number' };
  if (hasSeparatePupils) {
    const pupilEnum = Array.from(
      new Set(['auto', ...(pupilTypes.length > 0 ? pupilTypes : ['Pupils', 'Thin-Pupils', 'Thin-Pupils-2'])])
    );
    overridesProps.pupR = { type: 'string', enum: pupilEnum };
    overridesProps.pupL = { type: 'string', enum: pupilEnum };
  }
  const tearEnum = [
    'none',
    ...(hasSmallTears ? ['small'] : []),
    ...(hasBigTears ? ['big'] : []),
  ];
  if (tearEnum.length > 1) {
    overridesProps.tears = { type: 'string', enum: tearEnum };
  }
  if (reactions.length > 0) {
    const reactionProps: Record<string, unknown> = {};
    for (const r of reactions) {
      reactionProps[r] = { type: 'boolean' };
    }
    overridesProps.reactions = { type: 'object', properties: reactionProps };
  }
  if (armRIds.length > 0) overridesProps.armR = { type: 'string', enum: armRIds };
  if (armLIds.length > 0) overridesProps.armL = { type: 'string', enum: armLIds };
  if (handsRight.length > 0) overridesProps.handR = { type: 'string', enum: handsRight };
  if (handsLeft.length > 0) overridesProps.handL = { type: 'string', enum: handsLeft };
  overridesProps.headYaw = { type: 'number' };
  overridesProps.headPitch = { type: 'number' };
  overridesProps.bodyTurn = { type: 'number' };
  overridesProps.bodyPitch = { type: 'number' };
  overridesProps.headRoll = { type: 'number' };
  overridesProps.bodyRoll = { type: 'number' };

  const gestureItemProps: Record<string, unknown> = {
    id: { type: 'string' },
    startSec: { type: 'number' },
    endSec: { type: 'number' },
    gestureId: { type: 'string', enum: safeGestureIds },
    entryDynamic: {
      type: 'string',
      enum: ['smooth', 'snap_squash', 'nod_accent', 'tilt_curious', 'impact_shake'],
    },
    cadence: {
      type: 'integer',
      enum: [1, 2, 3],
    },
    note: { type: 'string' },
    overrides: {
      type: 'object',
      properties: overridesProps,
    },
  };
  if (bodyPoseIds.length > 0) {
    gestureItemProps.bodyPoseId = { type: 'string', enum: bodyPoseIds };
  }

  const accentItemProps: Record<string, unknown> = {
    id: { type: 'string' },
    timeSec: { type: 'number' },
    kind: {
      type: 'string',
      enum: [
        'blink',
        'head_bob',
        'squash_pop',
        'impact_bw',
        'cam_shake',
        'cam_shake_heavy',
        'jump_pop',
        'cam_zoom_pop',
        'animated_gesture',
      ],
    },
    durationSec: { type: 'number' },
    gesturePresetId: {
      type: 'string',
      ...(animatedGestureIds.length > 0 ? { enum: animatedGestureIds } : {}),
    },
    repeatCount: { type: 'integer' },
  };
  if (closedEyeStates.length > 0) {
    accentItemProps.blinkEyeState = { type: 'string', enum: closedEyeStates };
  }

  return {
    type: 'object',
    properties: {
      schemaVersion: { type: 'string' },
      summary: { type: 'string' },
      viewBeats: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            startSec: { type: 'number' },
            endSec: { type: 'number' },
            ang: { type: 'string', enum: safeViews },
            flipX: { type: 'boolean' },
            framing: { type: 'string', enum: ['full', 'bust', 'face', 'head'] },
            transition: { type: 'string', enum: ['cut', 'anticipate_squash', 'smear_turn', 'soft_ease'] },
            transitionFrames: { type: 'integer' },
            cameraMotion: { type: 'string', enum: ['static', 'handheld', 'handheld_intense'] },
            zoomMode: { type: 'string', enum: ['none', 'slow_zoom_in', 'punch_in', 'slow_zoom_out'] },
            zoomAmount: { type: 'number' },
            stageFrom: {
              type: 'string',
              enum: ['center', 'left', 'right', 'corner_bl', 'corner_br', 'offscreen_l', 'offscreen_r', 'offscreen_t', 'offscreen_b', 'close_center'],
            },
            stageTo: {
              type: 'string',
              enum: ['center', 'left', 'right', 'corner_bl', 'corner_br', 'offscreen_l', 'offscreen_r', 'offscreen_t', 'offscreen_b', 'close_center'],
            },
            stageMoveStyle: { type: 'string', enum: ['static', 'slide', 'walk', 'hop', 'drop', 'pop'] },
            stageMoveDurationSec: { type: 'number' },
            bgParallax: { type: 'number' },
            pipMode: { type: 'string', enum: ['none', 'corner_bl', 'corner_br', 'corner_tl', 'corner_tr'] },
            pipShape: { type: 'string', enum: ['rounded', 'circle'] },
            ...(waypointIds.length > 0
              ? {
                  bg360: {
                    type: 'object',
                    properties: {
                      waypointFromId: { type: 'string', enum: waypointIds },
                      waypointToId: { type: 'string', enum: waypointIds },
                      cameraMode: { type: 'string', enum: ['follow', 'manual'] },
                      facingMode: { type: 'string', enum: ['camera', 'walk_dir', 'custom'] },
                      camYawDeg: { type: 'number' },
                      camPitchDeg: { type: 'number' },
                      fovDeg: { type: 'number' },
                      followYawOffsetDeg: { type: 'number' },
                    },
                  },
                }
              : {}),
          },
          required: ['id', 'startSec', 'endSec', 'ang', 'flipX', 'framing', 'transition', 'transitionFrames'],
        },
      },
      gestureBeats: {
        type: 'array',
        items: {
          type: 'object',
          properties: gestureItemProps,
          required: ['id', 'startSec', 'endSec', 'gestureId'],
        },
      },
      accents: {
        type: 'array',
        items: {
          type: 'object',
          properties: accentItemProps,
          required: ['id', 'timeSec', 'kind', 'durationSec'],
        },
      },
      suggestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            kind: {
              type: 'string',
              enum: ['view', 'gesture', 'mouthChart', 'arm', 'hand', 'reaction', 'other'],
            },
            title: { type: 'string' },
            reason: { type: 'string' },
            timeSec: { type: 'number' },
          },
          required: ['kind', 'title', 'reason'],
        },
      },
    },
    required: ['schemaVersion', 'summary', 'viewBeats', 'gestureBeats', 'accents', 'suggestions'],
  };
}

function hasJpegMagic(buf: Buffer): boolean {
  return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function hasPngMagic(buf: Buffer): boolean {
  return (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

function hasKnownAudioMagic(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  // ID3 tag (MP3)
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) return true;
  // MPEG ADTS / MP3 frame sync
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return true;
  // WAV (RIFF....WAVE)
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WAVE') {
    return true;
  }
  // OGG (OggS)
  if (buf.subarray(0, 4).toString('ascii') === 'OggS') return true;
  // FLAC (fLaC)
  if (buf.subarray(0, 4).toString('ascii') === 'fLaC') return true;
  // MP4 / M4A (....ftyp)
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') return true;
  // WebM / Matroska (EBML header)
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return true;
  return false;
}

class FfmpegTimeoutError extends Error {
  constructor() {
    super('La codificación de video excedió el tiempo máximo permitido.');
  }
}

function checkFfmpeg(): { available: boolean; hasLibx264: boolean; hasAac: boolean } {
  try {
    const versionRes = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', timeout: 3000 });
    if (versionRes.status !== 0) {
      return { available: false, hasLibx264: false, hasAac: false };
    }
    const encRes = spawnSync('ffmpeg', ['-encoders'], { encoding: 'utf8', timeout: 3000 });
    const out = `${encRes.stdout || ''}`;
    return {
      available: true,
      hasLibx264: out.includes('libx264'),
      hasAac: /\baac\b/.test(out),
    };
  } catch {
    return { available: false, hasLibx264: false, hasAac: false };
  }
}

const ffmpegCaps = checkFfmpeg();

function ensureExportRoot(): void {
  fs.mkdirSync(EXPORT_ROOT, { recursive: true });
}

function removeSessionDir(session: ExportSession): void {
  sessions.delete(session.id);
  try {
    fs.rmSync(session.dir, { recursive: true, force: true });
  } catch {
    // ignore cleanup failure
  }
}

function sweepExpiredSessions(): void {
  const now = Date.now();
  for (const session of Array.from(sessions.values())) {
    if (!session.busy && now - session.createdAt > SESSION_TTL_MS) {
      removeSessionDir(session);
    }
  }
}

setInterval(sweepExpiredSessions, 60_000).unref();

function clampEven(n: unknown, fallback: number): number {
  const num = typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : fallback;
  const clamped = Math.max(256, Math.min(3840, num));
  return clamped % 2 === 0 ? clamped : clamped - 1;
}

function getSafeSession(req: Request, res: Response): ExportSession | null {
  const rawId = req.params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) {
    res.status(400).json({ error: 'ID de sesión inválido.' });
    return null;
  }
  const session = sessions.get(id);
  if (!session) {
    res.status(404).json({ error: 'La sesión de exportación no existe o expiró.' });
    return null;
  }
  return session;
}

function sanitizeAudioExt(rawName: string | undefined, contentType: string | undefined): string {
  if (rawName) {
    const ext = path.extname(rawName).toLowerCase();
    if (ALLOWED_AUDIO_EXTS.has(ext)) return ext;
  }
  const ct = (contentType || '').toLowerCase();
  if (ct.includes('wav')) return '.wav';
  if (ct.includes('ogg')) return '.ogg';
  if (ct.includes('webm')) return '.webm';
  if (ct.includes('mp4') || ct.includes('m4a') || ct.includes('aac')) return '.m4a';
  if (ct.includes('flac')) return '.flac';
  return '.mp3';
}

function runFfmpeg(args: string[], timeoutMs = FFMPEG_TIMEOUT_MS): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    let settled = false;
    let killTimer: NodeJS.Timeout | null = null;

    const clearTimers = () => {
      clearTimeout(timeoutTimer);
      if (killTimer) clearTimeout(killTimer);
    };

    const timeoutTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      killTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, 3000);
      killTimer.unref();
      reject(new FfmpegTimeoutError());
    }, timeoutMs);
    timeoutTimer.unref();

    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 4000) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimers();
      reject(err);
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimers();
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg exit code ${code}: ${stderr.slice(-400)}`));
      }
    });
  });
}

const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';

class EmptyGeminiOutputError extends Error {
  constructor() {
    super('El modelo devolvió una respuesta vacía.');
  }
}

function getGeminiApiKeyOrRespond(res: Response, missingMsg: string): string | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    res.status(503).json({ error: missingMsg });
    return null;
  }
  return apiKey;
}

async function runStructuredGeminiJson(opts: {
  apiKey: string;
  systemInstruction: string;
  userPrompt: string;
  schema: Record<string, unknown>;
}): Promise<Record<string, unknown>> {
  const ai = new GoogleGenAI({
    apiKey: opts.apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: opts.userPrompt,
    system_instruction: opts.systemInstruction,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: opts.schema,
    },
    store: false,
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new EmptyGeminiOutputError();
  }

  return JSON.parse(rawText) as Record<string, unknown>;
}

function sendGeminiError(res: Response, err: unknown): void {
  if (err instanceof EmptyGeminiOutputError) {
    res.status(502).json({ error: err.message });
    return;
  }
  console.error('[AI endpoint error]', err);
  const rawMsg = err instanceof Error ? err.message : '';
  if (rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED')) {
    res.status(403).json({ error: 'Acceso denegado por el servicio de IA. Revisa la configuración del servidor.' });
    return;
  }
  if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    res.status(429).json({ error: 'Se alcanzó el límite temporal del servicio de IA. Intenta de nuevo en unos segundos.' });
    return;
  }
  if (
    rawMsg.includes('404') ||
    rawMsg.includes('NOT_FOUND') ||
    /model.*(not found|invalid|unsupported|does not exist|deprecated)/i.test(rawMsg)
  ) {
    res.status(400).json({
      error: `El modelo de IA configurado ("${GEMINI_MODEL}") no está disponible o no es válido en tu cuenta. Revisa la variable de entorno GEMINI_MODEL.`,
    });
    return;
  }
  res.status(500).json({ error: 'No se pudo completar la solicitud de IA en este momento.' });
}

async function startServer(): Promise<void> {
  ensureExportRoot();
  const app = express();
  const aiRateLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 15,
    message: 'Demasiadas solicitudes de IA en poco tiempo. Espera un minuto antes de reintentar.',
  });
  const audioLipsyncRateLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 45,
    message: 'Demasiados tramos de audio enviados a IA en poco tiempo. Espera un momento antes de reintentar.',
  });
  const exportSessionRateLimiter = createRateLimiter({
    windowMs: 60_000,
    max: 8,
    message: 'Demasiadas sesiones de exportación iniciadas en poco tiempo. Espera un momento.',
  });

  app.get('/api/export/capabilities', (_req: Request, res: Response) => {
    res.json({
      mp4Available: ffmpegCaps.available && ffmpegCaps.hasLibx264,
      aacAvailable: ffmpegCaps.hasAac,
      ffmpeg: ffmpegCaps.available,
    });
  });

  app.get('/api/scene/ai-status', (_req: Request, res: Response) => {
    res.json({
      configured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0),
      model: GEMINI_MODEL,
    });
  });

  const MAX_AUDIO_BASE64_CHARS = 28 * 1024 * 1024; // ~20 MB binary audio

  function normalizeAudioMimeType(rawMime: unknown): string {
    const clean = typeof rawMime === 'string' ? rawMime.split(';')[0].trim().toLowerCase() : '';
    const aliases: Record<string, string> = {
      'audio/mp3': 'audio/mp3',
      'audio/mpeg': 'audio/mpeg',
      'audio/wav': 'audio/wav',
      'audio/x-wav': 'audio/wav',
      'audio/wave': 'audio/wav',
      'audio/vnd.wave': 'audio/wav',
      'audio/mp4': 'audio/mp4',
      'audio/m4a': 'audio/mp4',
      'audio/x-m4a': 'audio/mp4',
      'audio/aac': 'audio/aac',
      'audio/ogg': 'audio/ogg',
      'audio/opus': 'audio/ogg',
      'audio/webm': 'audio/webm',
      'video/webm': 'audio/webm',
      'audio/flac': 'audio/flac',
      'audio/x-flac': 'audio/flac',
    };
    return aliases[clean] ?? 'audio/mp3';
  }

  function sanitizeAudioLipSyncPayload(
    raw: unknown,
    maxDurationSec?: number
  ): {
    language_code: string;
    segments: Array<{
      text: string;
      start_time: number;
      end_time: number;
      words: Array<{ text: string; start_time: number; end_time: number }>;
    }>;
  } {
    const obj = isPlainObject(raw) ? raw : {};
    const rawLang = typeof obj.language_code === 'string' ? obj.language_code.trim().toLowerCase() : 'spa';
    const language_code = /^en(g)?\b/.test(rawLang) ? 'eng' : 'spa';
    const rawSegs = Array.isArray(obj.segments) ? obj.segments : [];
    const safeMaxDur =
      typeof maxDurationSec === 'number' && Number.isFinite(maxDurationSec) && maxDurationSec > 0.1
        ? maxDurationSec
        : undefined;
    const segments: Array<{
      text: string;
      start_time: number;
      end_time: number;
      words: Array<{ text: string; start_time: number; end_time: number }>;
    }> = [];

    for (const seg of rawSegs) {
      if (!isPlainObject(seg)) continue;
      const rawWords = Array.isArray(seg.words) ? seg.words : [];
      const words: Array<{ text: string; start_time: number; end_time: number }> = [];

      for (const rw of rawWords) {
        if (!isPlainObject(rw)) continue;
        const text = typeof rw.text === 'string' ? rw.text.trim() : '';
        if (!text) continue;
        const rawStartNum = Number(rw.start_time);
        const rawEndNum = Number(rw.end_time);
        let start_time = Number.isFinite(rawStartNum) ? Math.max(0, rawStartNum) : 0;
        let end_time = Number.isFinite(rawEndNum)
          ? Math.max(start_time + 0.02, rawEndNum)
          : start_time + 0.12;

        if (safeMaxDur !== undefined) {
          if (start_time >= safeMaxDur - 0.01) continue;
          end_time = Math.min(safeMaxDur, end_time);
          if (end_time <= start_time + 0.01) continue;
        }

        const prevWord = words[words.length - 1];
        if (prevWord && start_time < prevWord.end_time) {
          // Avoid letting one inflated previous word end_time push all following words forward:
          // trim previous tail toward raw start_time when possible, keeping minimum 40 ms on prevWord.
          const trimmedPrevEnd = Math.max(prevWord.start_time + 0.04, start_time);
          if (trimmedPrevEnd < prevWord.end_time) {
            prevWord.end_time = Number(trimmedPrevEnd.toFixed(3));
          }
          start_time = Math.max(start_time, prevWord.end_time);
          end_time = Math.max(start_time + 0.02, end_time);
          if (safeMaxDur !== undefined) {
            end_time = Math.min(safeMaxDur, end_time);
            if (end_time <= start_time + 0.01) continue;
          }
        }

        words.push({
          text,
          start_time: Number(start_time.toFixed(3)),
          end_time: Number(end_time.toFixed(3)),
        });
      }

      if (words.length === 0) continue;
      const segStartRaw = Number(seg.start_time);
      const segEndRaw = Number(seg.end_time);
      const start_time = Number.isFinite(segStartRaw)
        ? Math.max(0, Math.min(segStartRaw, words[0].start_time))
        : words[0].start_time;
      const lastWordEnd = words[words.length - 1].end_time;
      let end_time = Number.isFinite(segEndRaw) ? Math.max(lastWordEnd, segEndRaw) : lastWordEnd;
      if (safeMaxDur !== undefined) end_time = Math.min(safeMaxDur, Math.max(lastWordEnd, end_time));
      const text = typeof seg.text === 'string' && seg.text.trim() ? seg.text.trim() : words.map((w) => w.text).join(' ');

      const VALID_EMOTIONS = new Set([
        'calm', 'happy', 'playful', 'curious', 'surprise', 'shock',
        'angry', 'cold_angry', 'shout', 'tense', 'disgust', 'sad',
        'skeptical', 'ironic', 'smirk', 'bored', 'ok_resigned',
        'relieved', 'effort', 'cringe',
      ]);
      const VALID_PACES = new Set(['slow', 'normal', 'fast']);
      const rawEmotion = typeof seg.emotion_hint === 'string' ? seg.emotion_hint.trim().toLowerCase() : '';
      const rawPace = typeof seg.pace_hint === 'string' ? seg.pace_hint.trim().toLowerCase() : '';
      const emotion_hint = VALID_EMOTIONS.has(rawEmotion) ? rawEmotion : undefined;
      const pace_hint = VALID_PACES.has(rawPace) ? rawPace : undefined;

      segments.push({
        text,
        start_time,
        end_time,
        words,
        ...(emotion_hint ? { emotion_hint } : {}),
        ...(pace_hint ? { pace_hint } : {}),
      });
    }

    return { language_code, segments };
  }

  app.post('/api/audio/lipsync', audioLipsyncRateLimiter, express.json({ limit: '32mb' }), async (req: Request, res: Response) => {
    const apiKey = getGeminiApiKeyOrRespond(
      res,
      'No se encontró GEMINI_API_KEY en el servidor. Configúrala en Settings > Secrets para usar la sincronización por IA, o usa el modo Offline.'
    );
    if (!apiKey) return;

    const body = (isPlainObject(req.body) ? req.body : {}) as {
      audioBase64?: unknown;
      mimeType?: unknown;
      durationSec?: unknown;
    };

    if (typeof body.audioBase64 !== 'string' || !body.audioBase64.trim()) {
      res.status(400).json({ error: 'Falta el audio en formato Base64.' });
      return;
    }

    // Strip optional data-URI prefix and whitespace
    const cleanedBase64 = body.audioBase64
      .trim()
      .replace(/^data:[^;]+;base64,/i, '')
      .replace(/\s+/g, '');
    if (cleanedBase64.length === 0) {
      res.status(400).json({ error: 'El audio enviado está vacío.' });
      return;
    }
    if (!/^[A-Za-z0-9+/=]+$/.test(cleanedBase64)) {
      res.status(400).json({ error: 'La cadena Base64 del audio no es válida.' });
      return;
    }
    if (cleanedBase64.length > MAX_AUDIO_BASE64_CHARS) {
      res.status(413).json({
        error: 'El archivo de audio supera el límite para IA online (~20 MB). Usa el modo Local (Offline).',
      });
      return;
    }

    const mimeType = normalizeAudioMimeType(body.mimeType);

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        input: [
          {
            type: 'audio',
            data: cleanedBase64,
            mime_type: mimeType,
          },
          {
            type: 'text',
            text: [
              'Transcribe the spoken performance in this audio clip accurately in its original language (Spanish or English, set language_code to "spa" or "eng").',
              'Return EVERY spoken word individually with tight acoustic start_time and end_time in seconds (millisecond precision), keeping contractions/attached punctuation intact.',
              'Split segments[] naturally at dramatic phrase boundaries, pauses (>= 0.30 s), punctuation shifts (., !, ?, ...), or changes in vocal emotion/energy — never dump a long monologue into a single flat segment.',
              'Preserve expressive punctuation matching the real voice performance (¡!, ¿?, ..., caps on shouted emphasis) and include audible non-verbal vocal tags inside words[] like [risa], [carcajada], [suspiro], [jadeo], [gruñido], or [llanto] with their exact time span.',
              'For each segment, listen directly to vocal pitch, loudness, sarcasm, tremor, breath, and cadence to set emotion_hint and pace_hint ("slow" | "normal" | "fast").',
              'Return strictly valid JSON adhering to the schema.',
            ].join(' '),
          },
        ],
        system_instruction: [
          'You are an elite acoustic speech-to-text alignment and vocal acting analysis engine for 2D character animation.',
          'Listen directly to voice acoustics as well as words: detect genuine tone (e.g., sarcastic praise -> "ironic", raised voice -> "shout" or "angry", deadpan -> "bored" or "ok_resigned", trembling/soft -> "sad", excited -> "happy" or "playful", rapid chatter -> pace_hint "fast").',
          'Never invent speech if silent. Output strictly valid JSON matching the schema.',
        ].join(' '),
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              language_code: { type: 'string', description: 'ISO code: spa or eng' },
              segments: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    text: { type: 'string' },
                    start_time: { type: 'number' },
                    end_time: { type: 'number' },
                    emotion_hint: {
                      type: 'string',
                      enum: [
                        'calm', 'happy', 'playful', 'curious', 'surprise', 'shock',
                        'angry', 'cold_angry', 'shout', 'tense', 'disgust', 'sad',
                        'skeptical', 'ironic', 'smirk', 'bored', 'ok_resigned',
                        'relieved', 'effort', 'cringe',
                      ],
                    },
                    pace_hint: {
                      type: 'string',
                      enum: ['slow', 'normal', 'fast'],
                    },
                    words: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          text: { type: 'string' },
                          start_time: { type: 'number' },
                          end_time: { type: 'number' },
                        },
                        required: ['text', 'start_time', 'end_time'],
                      },
                    },
                  },
                  required: ['text', 'start_time', 'end_time', 'words'],
                },
              },
            },
            required: ['language_code', 'segments'],
          },
        },
        store: false,
      });

      const rawText = interaction.output_text
        ?.trim()
        .replace(/^```json\s*/i, '')
        .replace(/```$/, '')
        .trim();
      if (!rawText) {
        throw new EmptyGeminiOutputError();
      }

      let parsedRaw: unknown;
      try {
        parsedRaw = JSON.parse(rawText);
      } catch {
        throw new EmptyGeminiOutputError();
      }
      const clientDurationSec =
        typeof body.durationSec === 'number' && Number.isFinite(body.durationSec) && body.durationSec > 0
          ? body.durationSec
          : undefined;
      const sanitized = sanitizeAudioLipSyncPayload(parsedRaw, clientDurationSec);
      if (sanitized.segments.length === 0) {
        res.status(422).json({
          error: 'La IA no detectó diálogo hablado claro en este clip de audio. Prueba el modo Local (Offline) para sincronizar por energía acústica.',
        });
        return;
      }

      res.json(sanitized);
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  app.post('/api/scene/direct', aiRateLimiter, express.json({ limit: '512kb' }), async (req: Request, res: Response) => {
    const apiKey = getGeminiApiKeyOrRespond(
      res,
      'No se encontró GEMINI_API_KEY en el servidor. Configúrala en Settings > Secrets o usa "Copiar paquete para otra IA".'
    );
    if (!apiKey) return;

    const body = (isPlainObject(req.body) ? req.body : {}) as {
      instruction?: unknown;
      contextPackage?: unknown;
      mode?: unknown;
    };

    if (body.mode !== undefined && body.mode !== 'new' && body.mode !== 'refine') {
      res.status(400).json({ error: 'Modo de dirección inválido (usa "new" o "refine").' });
      return;
    }
    const mode = body.mode === 'refine' ? 'refine' : 'new';

    const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
    if (!instruction || instruction.length > 2000) {
      res.status(400).json({
        error: 'Escribe una instrucción de dirección válida (entre 1 y 2000 caracteres).',
      });
      return;
    }

    const pkgCheck = validateJsonObjectPayload(body.contextPackage, MAX_CONTEXT_PACKAGE_BYTES);
    if (!pkgCheck.ok) {
      res.status(400).json({
        error: `Paquete de contexto inválido: ${pkgCheck.error}`,
      });
      return;
    }
    const pkg = pkgCheck.obj;
    const rawDirectives = (body as { explicitDirectives?: unknown }).explicitDirectives;
    const explicitDirectives = Array.isArray(rawDirectives)
      ? rawDirectives
          .filter((d): d is Record<string, unknown> => isPlainObject(d) && typeof d.token === 'string')
          .slice(0, 32)
      : [];
    const serverSchema = buildServerDirectionSchema(pkg);
    const systemInstruction = [
      'Eres un director profesional de animación 2D de personajes para Aren Rig Studio.',
      'Devuelve ÚNICAMENTE el objeto JSON que cumple el esquema proporcionado.',
      'Reglas obligatorias:',
      '1. Mantén separadas las pistas: viewBeats solo controla vista (ang), espejo (flipX), encuadre (framing) y transición; gestureBeats solo controla actuación reutilizable independiente de la vista.',
      '2. Trabaja ESTRICTAMENTE con los IDs exactos de rigCapabilities (availableViews, mouthCharts, restingMouths, armPosesRight, armPosesLeft, handsRight, handsLeft) y gestureCatalog. Los brazos ya vienen pre-resueltos como combinaciones finales en armPosesRight/armPosesLeft (IDs ext:*, split:* o custom_arm:*); nunca asumas códigos legacy si no están listados.',
      '3. Límites estrictos de la IA sobre brazos (armRigConfig): elige únicamente entre las combinaciones de brazo ya resueltas según la vista actual y armDepthRulesSummary, respetando Over/Under (profundidad Front/Behind con el torso) vs Near/Far (perspectiva de cámara). NUNCA elijas el ángulo del Upper-Arm por tu cuenta, NUNCA cambies el orden del codo (elbowOrder), NUNCA intercambies Over/Under respecto al torso ni muevas o rotes el antebrazo (Forearm). Usa handR/handL solo cuando exista en handsRight/handsLeft.',
      '4. Morfología versátil y entropía expresiva equilibrada (morphologyGuidance): SIEMPRE declara overrides.mouthChart y overrides.restMouth explícitamente en tus gestureBeats usando TODAS las variantes reales en rigCapabilities.mouthCharts sin sesgarte por un solo nombre ni repetir en cadena el mismo mouthChart cuando cambia el subtexto. Interpreta cada variante (incluidas variantes nuevas o personalizadas) según su forma descrita en morphologyGuidance; si una variante incluye customNote, prioriza esa nota del artista.',
      '4b. Mirada dinámica, pupilas, ojos cerrados expresivos y lágrimas: dirige la mirada con overrides.gx (-14..14 px) y overrides.gy (-10..10 px), alternando desvíos pensativos/laterales con contacto visual directo a cámara (gx: 0, gy: 0) en remates y líneas clave. Usa overrides.{ pupR, pupL } usando únicamente rigCapabilities.pupilTypes (o "auto"), elige variantes de ojos desde rigCapabilities.eyeStates y aprovecha las distintas variantes de rigCapabilities.closedEyeStates (siguiendo morphologyGuidance.closedEyeBlinkNuances) tanto en beats como en accents[].blinkEyeState; y usa overrides.tears ("none" | "small" | "big") u overrides.reactions cuando existan en rigCapabilities.',
      '5. Nunca inventes IDs inexistentes en viewBeats ni gestureBeats. Si una vista, gesto, brazo, mano o reacción que falta mejoraría la actuación, añádela al arreglo suggestions con un título claro, motivo en español y timeSec aproximado.',
      '6. En vistas traseras (back34, back0) no uses expresiones que dependan de ojos, cejas o boca visibles.',
      '7. Cubre de forma continua desde 0 hasta durationSec sin huecos ni solapamientos en viewBeats y gestureBeats.',
      '8. Acompaña el ritmo de la transcripción y los picos reales de audio cuando estén disponibles: si el contexto incluye audioDynamics, sitúa acentos (blink, head_bob, squash_pop, impact_bw, cam_shake, cam_shake_heavy, jump_pop, cam_zoom_pop y animated_gesture del Taller) y golpes de acting sobre audioDynamics.peaks (usando peakSec para impact_spike como golpes/explosiones y timeSec..endSec para loud_burst o palabras con emphasis="loud"), y aprovecha audioDynamics.quietSpans para pausas o salidas/entradas.',
      '9. Lenguaje de cámara: alterna ocasionalmente framing "face" (primer plano), zoomMode ("slow_zoom_in", "punch_in", "slow_zoom_out" con zoomAmount 1.04–1.35) y cámara inquieta estilo documental/reality show (cameraMotion: "static" | "handheld" | "handheld_intense") en momentos clave sin abusar.',
      mode === 'refine'
        ? '10. Estás REFINANDO una escena ya creada por el usuario (currentScene): mejora lo que pide la instrucción conservando los buenos cortes y tiempos existentes.'
        : '10. Estás creando la PRIMERA VERSIÓN dirigida por IA de la escena para que el usuario luego la edite manualmente en la línea de tiempo.',
      '11. Animación limitada: puedes asignar cadence (3=reposo, 2=gesto normal, 1=golpe/impacto) en gestureBeats usando los presets y tablas del contexto (animationStyle, channelCadence, bridgePoses, armAngleLadder, actionTimingTables). NUNCA inventes fórmulas ni cadencias fuera de 1..3.',
      '12. Movimiento expresivo de torso, cabeza y gestos del Taller: aprovecha activamente según el subtexto los ejes continuos headYaw (-1..1), headPitch (-1 arriba..+1 abajo), headRoll (-1 izq. personaje..+1 der. personaje, ideal en dudas, énfasis y preguntas), bodyTurn (-1..1), bodyPitch (-1 atrás..0 neutro..+1 adelante/reverencia, útil en énfasis, sospecha, risa, sobresalto o desánimo) y bodyRoll (-1 izq. personaje..+1 der. personaje desde la cintura, manteniendo piernas fijas). Además dispara gestos de animatedGesturesCatalog (kind: "animated_gesture", gesturePresetId exacto, repeatCount 1..6) cuando el diálogo o la acción lo pidan.',
      ...(isPlainObject(pkg.scene360)
        ? [
            '13. Escenario 360° activo (scene360): usa EXCLUSIVAMENTE los IDs reales de scene360.waypoints en viewBeats[].bg360.{ waypointFromId, waypointToId } guiándote por sus nombres (label) y coordenadas (x, z) sobre el suelo para mover o situar al personaje sin atravesar obstáculos. Usa cameraMode: "follow" para seguimiento suave o "manual" (camYawDeg, camPitchDeg, fovDeg) para planos abiertos, y stageMoveDurationSec cuando camine entre dos puntos distintos.',
          ]
        : []),
      ...(explicitDirectives.length > 0
        ? [
            '14. Directivas explícitas (@comandos) del usuario: el arreglo explicitDirectives contiene comandos exactos seleccionados por el usuario (movimientos de Estudio, gestos del Taller, expresiones o variantes). Respétalos e intégralos fielmente en los beats o acentos correspondientes usando sus IDs/ejes indicados.',
          ]
        : []),
    ].join('\n');

    const promptContext = { ...pkg };
    delete promptContext.outputJsonSchema;

    const userPrompt = [
      `Modo: ${mode === 'refine' ? 'Refinar escena actual' : 'Dirigir escena desde cero'}`,
      `Instrucción del usuario: ${instruction}`,
      ...(explicitDirectives.length > 0
        ? ['Directivas explícitas (@comandos) resueltas (JSON):', JSON.stringify(explicitDirectives)]
        : []),
      'Contexto de rig, catálogo y transcripción (JSON):',
      JSON.stringify(promptContext),
    ].join('\n\n');

    try {
      const parsed = await runStructuredGeminiJson({
        apiKey,
        systemInstruction,
        userPrompt,
        schema: serverSchema,
      });
      res.json({ direction: parsed, model: GEMINI_MODEL });
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  app.post('/api/studio/ai-assist', aiRateLimiter, express.json({ limit: '512kb' }), async (req: Request, res: Response) => {
    const apiKey = getGeminiApiKeyOrRespond(
      res,
      'No se encontró GEMINI_API_KEY en el servidor. Configúrala en Settings > Secrets para usar IA Estudio.'
    );
    if (!apiKey) return;

    const body = (isPlainObject(req.body) ? req.body : {}) as {
      mode?: unknown;
      instruction?: unknown;
      rigSnapshot?: unknown;
    };

    if (body.mode !== undefined && body.mode !== 'audit' && body.mode !== 'generate_expressions') {
      res.status(400).json({ error: 'Modo de asistencia inválido (usa "audit" o "generate_expressions").' });
      return;
    }
    const mode = body.mode === 'generate_expressions' ? 'generate_expressions' : 'audit';

    const snapCheck = validateJsonObjectPayload(body.rigSnapshot, MAX_RIG_SNAPSHOT_BYTES);
    if (!snapCheck.ok) {
      res.status(400).json({ error: `Snapshot del rig inválido: ${snapCheck.error}` });
      return;
    }
    const rigSnapshot = snapCheck.obj;

    const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
    if (mode === 'generate_expressions' && (!instruction || instruction.length > 1500)) {
      res.status(400).json({
        error: 'Escribe qué variantes de expresión deseas crear (entre 1 y 1500 caracteres).',
      });
      return;
    }

    const auditSchema = {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        warnings: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              detail: { type: 'string' },
              severity: { type: 'string', enum: ['info', 'warning', 'error'] },
            },
            required: ['title', 'detail', 'severity'],
          },
        },
        rescuedFindings: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              pathHint: { type: 'string' },
              suggestion: { type: 'string' },
            },
            required: ['label', 'pathHint', 'suggestion'],
          },
        },
      },
      required: ['summary', 'warnings', 'rescuedFindings'],
    };

    const expressionsSchema = {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        expressions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              category: {
                type: 'string',
                enum: [
                  'Escucha',
                  'Alegria',
                  'Saludo',
                  'Enojo',
                  'Reclamo',
                  'Tension',
                  'Pregunta',
                  'Pensar',
                  'Tristeza',
                  'Sorpresa',
                  'Enfasis',
                  'Personalizado',
                ],
              },
              description: { type: 'string' },
              eyeR: { type: 'string' },
              eyeL: { type: 'string' },
              browR: { type: 'string' },
              browL: { type: 'string' },
              rest: { type: 'string' },
              mouthChart: { type: 'string' },
              tears: { type: 'number' },
              reactions: {
                type: 'array',
                items: { type: 'string' },
              },
              gx: { type: 'number' },
              gy: { type: 'number' },
              headRot: { type: 'number' },
              browDy: { type: 'number' },
              browRot: { type: 'number' },
            },
            required: [
              'name',
              'category',
              'description',
              'eyeR',
              'eyeL',
              'browR',
              'browL',
              'rest',
              'mouthChart',
              'tears',
              'reactions',
              'gx',
              'gy',
              'headRot',
              'browDy',
              'browRot',
            ],
          },
        },
      },
      required: ['summary', 'expressions'],
    };

    const systemInstruction =
      mode === 'audit'
        ? [
            'Eres un supervisor técnico de rigging 2D para Aren Rig Studio.',
            'Analiza el rig real proporcionado en rigSnapshot y devuelve ÚNICAMENTE JSON válido según el esquema.',
            'Límites estrictos (solo lectura sobre brazos):',
            '1. Las combinaciones de brazos (armPosesRight, armPosesLeft, incluidas custom_arm:*) y las reglas guardadas en armRigConfigReadOnly son FIJAS y fueron definidas por el usuario en Estudio.',
            '2. NUNCA elijas ángulos de Upper-Arm por tu cuenta, NUNCA propongas cambiar el orden del codo (elbowOrder), NUNCA intercambies Over/Under respecto al torso ni sugieras mover o rotar el antebrazo (Forearm).',
            '3. Respeta que Over/Under es profundidad respecto al torso (Front/Behind) y Near/Far es perspectiva de cámara en 3/4 (Left=Near/Over, Right=Far/Under en q3; inverso en back34).',
            'Si handsRight/handsLeft están vacíos, asume correctamente que las manos vienen pegadas al Forearm (no pidas crear carpetas de manos si no son necesarias).',
            'En warnings: reporta únicamente inconsistencias de nomenclatura, vistas o piezas faltantes (sin sugerir cambios a combinaciones de brazos, codos, Over/Under o posición de antebrazos).',
            'En rescuedFindings: señala variantes reales de ojos (como Softly-Closed, Tight-Closed, Upper-Closed), cejas, bocas o capas atípicas presentes en rigSnapshot que puedan aprovecharse mejor.',
            'Responde siempre en español claro y conciso.',
          ].join('\n')
        : [
            'Eres un director creativo de expresiones 2D para Aren Rig Studio.',
            'Tu trabajo es crear variantes expresivas ricas y creativas combinando ESTRICTAMENTE los assets reales disponibles en rigSnapshot.',
            'Reglas obligatorias:',
            '1. eyeR y eyeL DEBEN existir exactamente en rigSnapshot.eyeStates.',
            '2. browR y browL DEBEN existir exactamente en rigSnapshot.browStates.',
            '3. rest DEBE existir exactamente en rigSnapshot.restingMouths (o "" si está vacío).',
            '4. Usa UN SOLO mouthChart y UN SOLO rest (mood en reposo) emocionalmente coherentes por expresión según la intención solicitada: mouthChart DEBE ser un ID exacto en rigSnapshot.mouthCharts (o "rest" solo si no se va a hablar) y rest debe pertenecer al mismo estado emocional sin mezclar moods contradictorios.',
            '5. reactions solo puede contener IDs exactos de rigSnapshot.reactions (por ejemplo: blush, sweat, anger, gloomy, shock, etc. si están presentes).',
            '6. tears debe ser un entero entre 0 y 2 (0 si no hay lágrimas).',
            '7. gx y gy están en rango -1 a 1; headRot entre -15 y 15 grados; browDy entre -12 y 12 px; browRot entre -15 y 15 grados.',
            '8. Aprovecha asimetrías sutiles (ej: ceja izquierda distinta a derecha, mirada lateral, rotación de cabeza, ojos distintos) para generar entre 3 y 6 variantes memorables.',
            '9. NUNCA inventes nombres de estados que no estén en rigSnapshot. Responde siempre en español.',
          ].join('\n');

    const userPrompt =
      mode === 'audit'
        ? [
            instruction ? `Enfoque solicitado: ${instruction}` : 'Audita completamente la estructura del rig y las reglas de brazos en la vista actual.',
            'Snapshot real del rig (JSON):',
            JSON.stringify(rigSnapshot),
          ].join('\n\n')
        : [
            `Solicitud creativa del usuario: ${instruction}`,
            'Assets reales disponibles en el personaje (JSON):',
            JSON.stringify(rigSnapshot),
          ].join('\n\n');

    try {
      const parsed = await runStructuredGeminiJson({
        apiKey,
        systemInstruction,
        userPrompt,
        schema: (mode === 'audit' ? auditSchema : expressionsSchema) as Record<string, unknown>,
      });
      res.json({ mode, result: parsed, model: GEMINI_MODEL });
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  app.post('/api/studio/suggest-gesture', aiRateLimiter, express.json({ limit: '512kb' }), async (req: Request, res: Response) => {
    const apiKey = getGeminiApiKeyOrRespond(
      res,
      'No se encontró GEMINI_API_KEY en el servidor. Configúrala en Settings > Secrets para crear gestos con IA.'
    );
    if (!apiKey) return;

    const body = (isPlainObject(req.body) ? req.body : {}) as {
      instruction?: unknown;
      rigSnapshot?: unknown;
    };

    const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
    if (!instruction || instruction.length > 1000) {
      res.status(400).json({
        error: 'Describe el gesto o animación que deseas crear (entre 1 y 1000 caracteres).',
      });
      return;
    }

    const snapCheck = validateJsonObjectPayload(body.rigSnapshot, MAX_RIG_SNAPSHOT_BYTES);
    if (!snapCheck.ok) {
      res.status(400).json({ error: `Snapshot del rig inválido: ${snapCheck.error}` });
      return;
    }

    const snapObj = snapCheck.obj;
    const snapPupilTypes = sanitizeIdList(snapObj.pupilTypes, 40);
    const snapClosedEyes = sanitizeIdList(snapObj.closedEyeStates, 40);
    const snapReactions = sanitizeIdList(snapObj.reactions, 16);
    const snapHasSmallTears = Boolean(snapObj.hasSmallTears);
    const snapHasBigTears = Boolean(snapObj.hasBigTears);
    const snapPupilEnum = Array.from(
      new Set([
        'auto',
        ...(snapPupilTypes.length > 0 ? snapPupilTypes : ['Pupils', 'Thin-Pupils', 'Thin-Pupils-2']),
      ])
    );
    const snapTearEnum = [
      'none',
      ...(snapHasSmallTears ? ['small'] : []),
      ...(snapHasBigTears ? ['big'] : []),
    ];

    const keyframeProps: Record<string, unknown> = {
      label: { type: 'string' },
      durationFrames: { type: 'integer' },
      transition: { type: 'string', enum: ['hold', 'cut', 'smear', 'bounce'] },
      headYawDelta: { type: 'number' },
      headPitchDelta: { type: 'number' },
      headRollDelta: { type: 'number' },
      headDy: { type: 'number' },
      bodyTurnDelta: { type: 'number' },
      bodyPitchDelta: { type: 'number' },
      bodyRollDelta: { type: 'number' },
      bodyDy: { type: 'number' },
      gxDelta: { type: 'number' },
      gyDelta: { type: 'number' },
      browRyDelta: { type: 'number' },
      browLyDelta: { type: 'number' },
      browRrDelta: { type: 'number' },
      browLrDelta: { type: 'number' },
      eyeR: { type: 'string' },
      eyeL: { type: 'string' },
      pupR: { type: 'string', enum: snapPupilEnum },
      pupL: { type: 'string', enum: snapPupilEnum },
      browR: { type: 'string' },
      browL: { type: 'string' },
      mouthChart: { type: 'string' },
      restMouth: { type: 'string' },
      armIntentR: { type: 'string', enum: ['rest', 'palm', 'point', 'waist'] },
      armIntentL: { type: 'string', enum: ['rest', 'palm', 'point', 'waist'] },
      headSquashX: { type: 'number' },
      headSquashY: { type: 'number' },
      bodySquashX: { type: 'number' },
      bodySquashY: { type: 'number' },
      impactInvert: { type: 'boolean' },
      camShake: { type: 'number' },
    };
    if (snapTearEnum.length > 1) {
      keyframeProps.tears = { type: 'string', enum: snapTearEnum };
    }
    if (snapReactions.length > 0) {
      const reactionProps: Record<string, unknown> = {};
      for (const r of snapReactions) reactionProps[r] = { type: 'boolean' };
      keyframeProps.reactions = { type: 'object', properties: reactionProps };
    }

    const gestureSchema = {
      type: 'object',
      properties: {
        name: { type: 'string' },
        category: {
          type: 'string',
          enum: ['Reacción', 'Cuerpo', 'Muletilla', 'Ciclo', 'Expresión', 'Personalizado'],
        },
        description: { type: 'string' },
        channels: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['headBody', 'eyes', 'brows', 'mouth', 'arms', 'effects'],
          },
        },
        mouthMode: { type: 'string', enum: ['none', 'silence_only', 'override'] },
        exitMode: { type: 'string', enum: ['return_to_base', 'hold'] },
        loopable: { type: 'boolean' },
        defaultRepeats: { type: 'integer' },
        keyframes: {
          type: 'array',
          items: {
            type: 'object',
            properties: keyframeProps,
            required: ['label', 'durationFrames', 'transition'],
          },
        },
      },
      required: ['name', 'category', 'description', 'channels', 'mouthMode', 'exitMode', 'loopable', 'keyframes'],
    };

    const systemInstruction = [
      'Eres un animador 2D y rigger senior especializado en animación limitada (24 fps, en 2s/3s).',
      'Propón UN preset de gesto animado (2 a 6 poses clave, máximo 8) usando SOLO las capacidades reales del personaje indicadas en el snapshot.',
      'Reglas estrictas:',
      '1. Declara únicamente los canales que este gesto realmente controla (ej. risa: headBody, eyes, mouth, effects; saludo: arms, headBody).',
      '2. Para la boca usa mouthMode: "none" si no la necesita, "silence_only" para muletillas en pausa, o "override" si pisa el habla (ej. carcajada).',
      '3. Todos los valores continuos son deltas relativos (headYawDelta/headPitchDelta/headRollDelta/bodyTurnDelta/bodyPitchDelta/bodyRollDelta entre -1 y 1; en bodyPitchDelta: -1 inclina el torso atrás y +1 adelante/reverencia; en headRollDelta/bodyRollDelta: rotación lateral rígida, -1 izquierda del personaje y +1 derecha del personaje espejado con flipX, con piernas fijas; headDy/bodyDy en px; browRyDelta/browLyDelta en -16..16 px y browRrDelta/browLrDelta en -28..28°; gxDelta/gyDelta/pupR/pupL solo si hasSeparatePupils=true y usando únicamente los pupilTypes del snapshot).',
      '4. Para brazos usa SOLO intenciones semánticas ("rest", "palm", "point", "waist"), nunca nombres de capas ni códigos de vista.',
      '5. Si es un gesto repetible como risa o respiración, marca loopable=true y defaultRepeats=2.',
      '6. Usa SOLO nombres exactos de eyeStates, closedEyeStates, browStates, mouthCharts y restingMouths que aparezcan en el snapshot. Interpreta cada variante con morphologyGuidance y prioriza cualquier customNote/variantAiNotes del artista.',
      `7. Variación morfológica y matices expresivos: evita repetir mecánicamente la misma boca u ojo en todas las poses clave si el gesto tiene progresión (ej. anticipación -> clímax -> reposo). Si existen múltiples opciones en closedEyeStates (${snapClosedEyes.length > 0 ? snapClosedEyes.join(', ') : 'ninguna'}), elige la que corresponda al esfuerzo o suavidad del gesto según morphologyGuidance.closedEyeBlinkNuances.`,
      '8. Puedes usar tears ("none" | "small" | "big") en keyframes de ojos y reactions booleanas en keyframes de efectos SOLO cuando estén disponibles en el snapshot.',
      '9. Responde en español claro y conciso.',
    ].join('\n');

    const userPrompt = [
      `Gesto solicitado: ${instruction}`,
      'Capacidades reales del personaje (JSON):',
      JSON.stringify(snapObj),
    ].join('\n\n');

    try {
      const parsed = await runStructuredGeminiJson({
        apiKey,
        systemInstruction,
        userPrompt,
        schema: gestureSchema as Record<string, unknown>,
      });
      res.json({ result: parsed, model: GEMINI_MODEL });
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  app.post('/api/studio/suggest-turn-calibration', aiRateLimiter, express.json({ limit: '128kb' }), async (req: Request, res: Response) => {
    const apiKey = getGeminiApiKeyOrRespond(
      res,
      'No se encontró GEMINI_API_KEY en el servidor. Configúrala en Settings > Secrets para proponer calibración de giro con IA.'
    );
    if (!apiKey) return;

    const body = (isPlainObject(req.body) ? req.body : {}) as {
      characterName?: unknown;
      view?: unknown;
      proportions?: unknown;
      auditReport?: unknown;
      currentProfile?: unknown;
    };

    const allowedViews = new Set(['fr', 'q3', 'profile', 'back34', 'back0']);
    const view = typeof body.view === 'string' && allowedViews.has(body.view) ? body.view : 'q3';
    const characterName =
      typeof body.characterName === 'string' ? body.characterName.trim().slice(0, 80) : 'Personaje';

    const propCheck = validateJsonObjectPayload(body.proportions, 32 * 1024);
    if (!propCheck.ok) {
      res.status(400).json({ error: `Proporciones inválidas: ${propCheck.error}` });
      return;
    }

    const auditObj = isPlainObject(body.auditReport) ? body.auditReport : {};
    const curObj = isPlainObject(body.currentProfile) ? body.currentProfile : {};

    const calibrationSchema = {
      type: 'object',
      properties: {
        globalIntensity: { type: 'number' },
        groups: {
          type: 'object',
          properties: {
            hair: { type: 'number' },
            ears: { type: 'number' },
            faceFeatures: { type: 'number' },
            eyes: { type: 'number' },
          },
          required: ['hair', 'ears', 'faceFeatures', 'eyes'],
        },
        rationale: { type: 'string' },
      },
      required: ['globalIntensity', 'groups', 'rationale'],
    };

    const systemInstruction = [
      'Eres un supervisor senior de rigging 2D para Aren Rig Studio.',
      'Recibes las proporciones geométricas reales de un personaje (cabeza, torso, relación aspecto, piezas medidas vs medidas de reserva) y debes proponer ÚNICAMENTE multiplicadores relativos de intensidad de giro de cabeza.',
      'Reglas estrictas:',
      '1. globalIntensity y cada grupo (hair, ears, faceFeatures, eyes) deben estar entre 0.4 y 1.6 (1.0 = base estándar).',
      '2. Cabezas anchas suelen beneficiarse de menor hair/ears y eyes moderado (0.85–1.0) para no salirse del contorno; cabezas altas o estilizadas toleran algo más de hair/faceFeatures (1.0–1.2).',
      '3. Si varias piezas usan medidas de reserva (fallbackCount > 0), sé conservador (cerca de 0.85–1.05).',
      '4. NUNCA devuelvas desplazamientos en píxeles ni ángulos absolutos.',
      '5. rationale: 1 frase concisa en español explicando la razón geométrica.',
    ].join('\n');

    const userPrompt = JSON.stringify({
      characterName,
      view,
      proportions: propCheck.obj,
      auditSummary: {
        measuredCount: typeof auditObj.measuredCount === 'number' ? auditObj.measuredCount : 0,
        fallbackCount: typeof auditObj.fallbackCount === 'number' ? auditObj.fallbackCount : 0,
        usesFallbacks: Boolean(auditObj.usesFallbacks),
      },
      currentProfile: curObj,
    });

    const clampMult = (v: unknown): number => {
      if (typeof v !== 'number' || !Number.isFinite(v)) return 1;
      return Math.round(Math.max(0.4, Math.min(1.6, v)) * 100) / 100;
    };

    try {
      const parsed = (await runStructuredGeminiJson({
        apiKey,
        systemInstruction,
        userPrompt,
        schema: calibrationSchema as Record<string, unknown>,
      })) as Record<string, unknown>;
      const rawGroups = isPlainObject(parsed.groups) ? parsed.groups : {};
      const rationale =
        typeof parsed.rationale === 'string'
          ? parsed.rationale.trim().slice(0, 240)
          : '';
      res.json({
        result: {
          version: 1,
          globalIntensity: clampMult(parsed.globalIntensity),
          groups: {
            hair: clampMult(rawGroups.hair),
            ears: clampMult(rawGroups.ears),
            faceFeatures: clampMult(rawGroups.faceFeatures),
            eyes: clampMult(rawGroups.eyes),
          },
          ...(rationale ? { rationale } : {}),
        },
        model: GEMINI_MODEL,
      });
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  app.post('/api/export/mp4/session', exportSessionRateLimiter, express.json({ limit: '64kb' }), (req: Request, res: Response) => {
    if (!ffmpegCaps.available || !ffmpegCaps.hasLibx264) {
      res.status(503).json({
        error: 'FFmpeg con libx264 no está disponible en este servidor.',
      });
      return;
    }

    sweepExpiredSessions();
    if (sessions.size >= MAX_CONCURRENT_SESSIONS) {
      res.status(503).json({
        error: 'Hay demasiadas exportaciones de video en curso. Espera a que termine una e inténtalo de nuevo.',
      });
      return;
    }
    const body = (isPlainObject(req.body) ? req.body : {}) as {
      fps?: unknown;
      width?: unknown;
      height?: unknown;
      totalFrames?: unknown;
      frameFormat?: unknown;
    };

    const fpsRaw = typeof body.fps === 'number' && Number.isFinite(body.fps) ? body.fps : 24;
    const fps = Math.max(1, Math.min(60, Math.round(fpsRaw)));
    const width = clampEven(body.width, 1920);
    const height = clampEven(body.height, 1080);
    const totalFramesRaw =
      typeof body.totalFrames === 'number' && Number.isFinite(body.totalFrames)
        ? Math.round(body.totalFrames)
        : 0;

    if (totalFramesRaw < 1 || totalFramesRaw > MAX_FRAMES) {
      res.status(400).json({
        error: `Cantidad de frames inválida (debe estar entre 1 y ${MAX_FRAMES}).`,
      });
      return;
    }

    const frameExt: 'jpg' | 'png' = body.frameFormat === 'png' ? 'png' : 'jpg';
    const id = crypto.randomUUID();
    const dir = path.join(EXPORT_ROOT, id);
    const framesDir = path.join(dir, 'frames');
    fs.mkdirSync(framesDir, { recursive: true });

    const session: ExportSession = {
      id,
      dir,
      fps,
      width,
      height,
      totalFrames: totalFramesRaw,
      frameExt,
      receivedFrameIndices: new Set<number>(),
      frameSizes: new Map<number, number>(),
      audioBytes: 0,
      bytesWritten: 0,
      audioPath: null,
      createdAt: Date.now(),
      busy: false,
    };
    sessions.set(id, session);

    res.status(201).json({
      sessionId: id,
      width,
      height,
      fps,
      frameExt,
    });
  });

  app.post(
    '/api/export/mp4/session/:id/frame/:index',
    express.raw({
      type: ['image/jpeg', 'image/png', 'application/octet-stream'],
      limit: '15mb',
    }),
    async (req: Request, res: Response) => {
      const session = getSafeSession(req, res);
      if (!session) return;
      if (session.busy) {
        res.status(409).json({ error: 'La sesión ya está codificando el video.' });
        return;
      }

      const rawIdx = req.params.index;
      const idxStr = Array.isArray(rawIdx) ? rawIdx[0] : rawIdx;
      const idx = Number(idxStr);
      if (!Number.isInteger(idx) || idx < 0 || idx >= session.totalFrames) {
        res.status(400).json({ error: 'Índice de frame fuera de rango.' });
        return;
      }

      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length < 32) {
        res.status(400).json({ error: 'Frame vacío o inválido.' });
        return;
      }

      const validMagic = session.frameExt === 'png' ? hasPngMagic(buf) : hasJpegMagic(buf);
      if (!validMagic) {
        res.status(400).json({
          error: `El archivo de frame no coincide con el formato esperado (${session.frameExt.toUpperCase()}).`,
        });
        return;
      }

      const prevSize = session.frameSizes.get(idx) || 0;
      const deltaBytes = buf.length - prevSize;
      if (
        session.bytesWritten + deltaBytes > MAX_SESSION_BYTES ||
        getTotalExportBytes() + deltaBytes > MAX_TOTAL_EXPORT_BYTES
      ) {
        res.status(413).json({
          error: 'La exportación excedió el límite temporal de almacenamiento del servidor.',
        });
        return;
      }

      const fileName = `frame_${String(idx + 1).padStart(5, '0')}.${session.frameExt}`;
      const framePath = path.join(session.dir, 'frames', fileName);
      try {
        await fs.promises.writeFile(framePath, buf);
        session.receivedFrameIndices.add(idx);
        session.frameSizes.set(idx, buf.length);
        session.bytesWritten += deltaBytes;
        res.json({ ok: true, index: idx });
      } catch {
        res.status(500).json({ error: 'No se pudo guardar el frame temporal.' });
      }
    }
  );

  app.post(
    '/api/export/mp4/session/:id/audio',
    express.raw({
      type: ['audio/*', 'application/octet-stream', 'video/webm'],
      limit: '80mb',
    }),
    async (req: Request, res: Response) => {
      const session = getSafeSession(req, res);
      if (!session) return;
      if (session.busy) {
        res.status(409).json({ error: 'La sesión ya está codificando el video.' });
        return;
      }

      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length < 16) {
        res.status(400).json({ error: 'Archivo de audio vacío o inválido.' });
        return;
      }

      if (!hasKnownAudioMagic(buf)) {
        res.status(400).json({ error: 'El archivo subido no parece ser un audio válido.' });
        return;
      }

      const deltaBytes = buf.length - session.audioBytes;
      if (
        session.bytesWritten + deltaBytes > MAX_SESSION_BYTES ||
        getTotalExportBytes() + deltaBytes > MAX_TOTAL_EXPORT_BYTES
      ) {
        res.status(413).json({
          error: 'La pista de audio excede el límite temporal de almacenamiento del servidor.',
        });
        return;
      }

      const headerName = typeof req.headers['x-audio-filename'] === 'string'
        ? req.headers['x-audio-filename']
        : undefined;
      const ext = sanitizeAudioExt(headerName, req.headers['content-type']);
      const audioPath = path.join(session.dir, `audio_input${ext}`);
      try {
        if (session.audioPath && session.audioPath !== audioPath && fs.existsSync(session.audioPath)) {
          await fs.promises.unlink(session.audioPath).catch(() => {});
        }
        await fs.promises.writeFile(audioPath, buf);
        session.audioPath = audioPath;
        session.bytesWritten += deltaBytes;
        session.audioBytes = buf.length;
        res.json({ ok: true });
      } catch {
        res.status(500).json({ error: 'No se pudo guardar la pista de audio.' });
      }
    }
  );

  app.post('/api/export/mp4/session/:id/finalize', express.json({ limit: '16kb' }), async (req: Request, res: Response) => {
    const session = getSafeSession(req, res);
    if (!session) return;
    if (session.busy) {
      res.status(409).json({ error: 'La sesión ya está codificando el video.' });
      return;
    }

    if (session.receivedFrameIndices.size < session.totalFrames) {
      res.status(400).json({
        error: `Faltan fotogramas por subir (${session.receivedFrameIndices.size}/${session.totalFrames}).`,
      });
      return;
    }

    session.busy = true;
    const outputPath = path.join(session.dir, 'output.mp4');
    const pattern = path.join(session.dir, 'frames', `frame_%05d.${session.frameExt}`);
    const body = (isPlainObject(req.body) ? req.body : {}) as { filename?: unknown };
    const safeNameBase =
      typeof body.filename === 'string'
        ? body.filename.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64)
        : 'escena';
    const downloadName = `${safeNameBase || 'escena'}_${session.width}x${session.height}.mp4`;

    const args: string[] = [
      '-y',
      '-framerate',
      String(session.fps),
      '-start_number',
      '1',
      '-i',
      pattern,
    ];

    if (session.audioPath && fs.existsSync(session.audioPath)) {
      args.push('-i', session.audioPath);
    }

    // Ensure exact even dimensions, H.264 High/Main compatible yuv420p, and web/mobile faststart moov atom
    args.push(
      '-vf',
      `scale=trunc(iw/2)*2:trunc(ih/2)*2`,
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-r',
      String(session.fps),
      '-movflags',
      '+faststart'
    );

    if (session.audioPath && fs.existsSync(session.audioPath)) {
      if (ffmpegCaps.hasAac) {
        args.push('-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest');
      } else {
        args.push('-map', '0:v:0', '-map', '1:a:0', '-c:a', 'copy', '-shortest');
      }
    }

    args.push(outputPath);

    try {
      await runFfmpeg(args);
      const stat = await fs.promises.stat(outputPath);
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);

      const stream = fs.createReadStream(outputPath);
      stream.on('close', () => removeSessionDir(session));
      stream.on('error', () => {
        removeSessionDir(session);
        if (!res.headersSent) res.status(500).end();
      });
      stream.pipe(res);
    } catch (err) {
      console.error('[MP4 export error]', err);
      removeSessionDir(session);
      if (err instanceof FfmpegTimeoutError) {
        res.status(504).json({ error: err.message });
      } else {
        res.status(500).json({
          error: 'No se pudo codificar el video MP4. Verifica el audio y la duración e inténtalo de nuevo.',
        });
      }
    }
  });

  app.delete('/api/export/mp4/session/:id', (req: Request, res: Response) => {
    const session = getSafeSession(req, res);
    if (!session) return;
    if (!session.busy) {
      removeSessionDir(session);
    }
    res.json({ ok: true });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Aren Rig Studio server running on http://0.0.0.0:${PORT} (ffmpeg=${ffmpegCaps.available ? 'ok' : 'missing'}, libx264=${ffmpegCaps.hasLibx264})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
