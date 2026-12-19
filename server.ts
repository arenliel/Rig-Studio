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
const ALLOWED_AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac', '.webm']);

interface ExportSession {
  id: string;
  dir: string;
  fps: number;
  width: number;
  height: number;
  totalFrames: number;
  frameExt: 'jpg' | 'png';
  receivedFrames: number;
  audioPath: string | null;
  createdAt: number;
  busy: boolean;
}

const sessions = new Map<string, ExportSession>();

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

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      if (stderr.length < 4000) stderr += chunk.toString('utf8');
    });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`FFmpeg terminó con código ${code}: ${stderr.slice(-400)}`));
      }
    });
  });
}

const GEMINI_MODEL = 'gemini-4-hydrogen';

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
  const msg = err instanceof Error ? err.message : 'Error llamando a la API de Gemini.';
  const statusMatch =
    msg.includes('403') || msg.includes('PERMISSION_DENIED')
      ? 403
      : msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
        ? 429
        : 500;
  res.status(statusMatch).json({ error: msg });
}

async function startServer(): Promise<void> {
  ensureExportRoot();
  const app = express();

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

  app.post('/api/scene/direct', express.json({ limit: '512kb' }), async (req: Request, res: Response) => {
    const apiKey = getGeminiApiKeyOrRespond(
      res,
      'No se encontró GEMINI_API_KEY en el servidor. Configúrala en Settings > Secrets o usa "Copiar paquete para otra IA".'
    );
    if (!apiKey) return;

    const body = (req.body || {}) as {
      instruction?: unknown;
      contextPackage?: Record<string, unknown>;
      mode?: unknown;
    };

    const instruction = typeof body.instruction === 'string' ? body.instruction.trim() : '';
    if (!instruction || instruction.length > 2000) {
      res.status(400).json({
        error: 'Escribe una instrucción de dirección válida (entre 1 y 2000 caracteres).',
      });
      return;
    }

    const pkg = body.contextPackage;
    if (!pkg || typeof pkg !== 'object' || !pkg.outputJsonSchema || typeof pkg.outputJsonSchema !== 'object') {
      res.status(400).json({
        error: 'El paquete de contexto de la escena está incompleto o no incluye outputJsonSchema.',
      });
      return;
    }

    const mode = body.mode === 'refine' ? 'refine' : 'new';
    const systemInstruction = [
      'Eres un director profesional de animación 2D de personajes para Aren Rig Studio.',
      'Devuelve ÚNICAMENTE el objeto JSON que cumple el esquema proporcionado.',
      'Reglas obligatorias:',
      '1. Mantén separadas las pistas: viewBeats solo controla vista (ang), espejo (flipX), encuadre (framing) y transición; gestureBeats solo controla actuación reutilizable independiente de la vista.',
      '2. Trabaja ESTRICTAMENTE con los IDs exactos de rigCapabilities (availableViews, mouthCharts, restingMouths, armPosesRight, armPosesLeft, handsRight, handsLeft) y gestureCatalog. Los brazos ya vienen pre-resueltos como combinaciones finales en armPosesRight/armPosesLeft (IDs ext:*, split:* o custom_arm:*); nunca asumas códigos legacy (B.rest, F.palm, B.point, F.waist) si no están listados.',
      '3. Límites estrictos de la IA sobre brazos (armRigConfig): elige únicamente entre las combinaciones de brazo ya resueltas según la vista actual y armDepthRulesSummary, respetando Over/Under (profundidad Front/Behind con el torso) vs Near/Far (perspectiva de cámara). NUNCA elijas el ángulo del Upper-Arm por tu cuenta, NUNCA cambies el orden del codo (elbowOrder), NUNCA intercambies Over/Under respecto al torso ni muevas o rotes el antebrazo (Forearm). Usa handR/handL solo cuando exista en handsRight/handsLeft.',
      '4. Coherencia estricta de boca por beat: usa UN SOLO mouthChart y UN SOLO restMouth (mood en reposo) emocionalmente coherente por beat según el contexto de la escena (ej: Angry/Fury con Downturn-Pouting o Open-Jaw-Drop; Clenched con Nervous-Lips o Closed-Lower-Lip; Disgust con Downturned-Lips; Smirk con Smirk o Smile-Teeth; Neutral con Neutral). Aprovecha estratégicamente todos los mouthCharts disponibles en rigCapabilities según la curva emocional del diálogo, sin mezclarlos arbitrariamente ni combinar estados contradictorios.',
      '5. Nunca inventes IDs inexistentes en viewBeats ni gestureBeats. Si una vista, gesto, brazo, mano o reacción que falta mejoraría la actuación, añádela al arreglo suggestions con un título claro, motivo en español y timeSec aproximado.',
      '6. En vistas traseras (back34, back0) no uses expresiones que dependan de ojos, cejas o boca visibles.',
      '7. Cubre de forma continua desde 0 hasta durationSec sin huecos ni solapamientos en viewBeats y gestureBeats.',
      '8. Acompaña el ritmo de la transcripción cuando esté disponible (palabras, pausas, signos de exclamación/pregunta) y agrega acentos útiles (blink, head_bob, squash_pop, impact_bw) con criterio.',
      mode === 'refine'
        ? '9. Estás REFINANDO una escena ya creada por el usuario (currentScene): mejora lo que pide la instrucción conservando los buenos cortes y tiempos existentes.'
        : '9. Estás creando la PRIMERA VERSIÓN dirigida por IA de la escena para que el usuario luego la edite manualmente en la línea de tiempo.',
    ].join('\n');

    const promptContext = { ...pkg };
    delete promptContext.outputJsonSchema;

    const userPrompt = [
      `Modo: ${mode === 'refine' ? 'Refinar escena actual' : 'Dirigir escena desde cero'}`,
      `Instrucción del usuario: ${instruction}`,
      'Contexto de rig, catálogo y transcripción (JSON):',
      JSON.stringify(promptContext),
    ].join('\n\n');

    try {
      const parsed = await runStructuredGeminiJson({
        apiKey,
        systemInstruction,
        userPrompt,
        schema: pkg.outputJsonSchema as Record<string, unknown>,
      });
      res.json({ direction: parsed, model: GEMINI_MODEL });
    } catch (err) {
      sendGeminiError(res, err);
    }
  });

  app.post('/api/studio/ai-assist', express.json({ limit: '512kb' }), async (req: Request, res: Response) => {
    const apiKey = getGeminiApiKeyOrRespond(
      res,
      'No se encontró GEMINI_API_KEY en el servidor. Configúrala en Settings > Secrets para usar IA Estudio.'
    );
    if (!apiKey) return;

    const body = (req.body || {}) as {
      mode?: unknown;
      instruction?: unknown;
      rigSnapshot?: Record<string, unknown>;
    };

    const mode = body.mode === 'generate_expressions' ? 'generate_expressions' : 'audit';
    const rigSnapshot = body.rigSnapshot;
    if (!rigSnapshot || typeof rigSnapshot !== 'object') {
      res.status(400).json({ error: 'Falta el snapshot real del rig (rigSnapshot).' });
      return;
    }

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

  app.post('/api/export/mp4/session', express.json({ limit: '64kb' }), (req: Request, res: Response) => {
    if (!ffmpegCaps.available || !ffmpegCaps.hasLibx264) {
      res.status(503).json({
        error: 'FFmpeg con libx264 no está disponible en este servidor.',
      });
      return;
    }

    sweepExpiredSessions();
    const body = (req.body || {}) as {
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
      receivedFrames: 0,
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

      const fileName = `frame_${String(idx + 1).padStart(5, '0')}.${session.frameExt}`;
      const framePath = path.join(session.dir, 'frames', fileName);
      try {
        await fs.promises.writeFile(framePath, buf);
        session.receivedFrames += 1;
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

      const headerName = typeof req.headers['x-audio-filename'] === 'string'
        ? req.headers['x-audio-filename']
        : undefined;
      const ext = sanitizeAudioExt(headerName, req.headers['content-type']);
      const audioPath = path.join(session.dir, `audio_input${ext}`);
      try {
        await fs.promises.writeFile(audioPath, buf);
        session.audioPath = audioPath;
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

    session.busy = true;
    const outputPath = path.join(session.dir, 'output.mp4');
    const pattern = path.join(session.dir, 'frames', `frame_%05d.${session.frameExt}`);
    const body = (req.body || {}) as { filename?: unknown };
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
      removeSessionDir(session);
      const msg = err instanceof Error ? err.message : 'Fallo al codificar MP4 con FFmpeg.';
      res.status(500).json({ error: msg });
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
