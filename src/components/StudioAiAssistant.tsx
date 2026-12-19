import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Eye,
  Info,
  Loader2,
  Plus,
  SearchCheck,
  Sparkles,
  Wand2,
} from 'lucide-react';
import {
  extractForearmRuleKey,
  resolveArmPoseForIntent,
} from '../rig/armResolver';
import { HEAD_ANGLE_LABELS } from '../rig/defaultProfiles';
import type { GestureAction, GestureCategory } from '../rig/sceneDirector';
import type {
  ArmForearmLinkRule,
  ArmRigConfig,
  BrowState,
  ExpressionState,
  EyeState,
  MouthChartId,
  ReactionFlag,
  RigAssetBundle,
  TearLevel,
} from '../types/rig';

interface AuditWarning {
  title: string;
  detail: string;
  severity: 'info' | 'warning' | 'error';
}

interface ForearmSuggestion {
  side: 'Right' | 'Left';
  forearmKey: string;
  poseId: string;
  upperArmPath: string;
  elbowOrder: 'forearm_over_upper' | 'upper_over_forearm';
  reason: string;
}

interface RescuedFinding {
  label: string;
  pathHint: string;
  suggestion: string;
}

interface AuditResult {
  summary: string;
  warnings: AuditWarning[];
  forearmSuggestions: ForearmSuggestion[];
  rescuedFindings: RescuedFinding[];
}

interface GeneratedExpressionRaw {
  name: string;
  category: GestureCategory;
  description: string;
  eyeR: string;
  eyeL: string;
  browR: string;
  browL: string;
  rest: string;
  mouthChart: string;
  tears: number;
  reactions: string[];
  gx: number;
  gy: number;
  headRot: number;
  browDy: number;
  browRot: number;
}

interface GeneratedExpressionsResult {
  summary: string;
  expressions: GeneratedExpressionRaw[];
}

interface StudioAiAssistantProps {
  bundle: RigAssetBundle;
  expr: ExpressionState;
  onUpdateArmConfig: (armRigConfig: ArmRigConfig) => void;
  onPreviewExpression: (patch: Partial<ExpressionState>) => void;
  onSaveToLibrary: (item: GestureAction) => void;
}

const VALID_CATEGORIES = new Set<GestureCategory>([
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
]);

function clampNum(v: number, min: number, max: number, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v)
    ? Math.max(min, Math.min(max, v))
    : fallback;
}

export function StudioAiAssistant({
  bundle,
  expr,
  onUpdateArmConfig,
  onPreviewExpression,
  onSaveToLibrary,
}: StudioAiAssistantProps) {
  const [subTab, setSubTab] = useState<'audit' | 'create'>('audit');
  const [auditFocus, setAuditFocus] = useState('');
  const [exprPrompt, setExprPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [auditResult, setAuditResult] = useState<AuditResult | null>(null);
  const [appliedKeys, setAppliedKeys] = useState<Record<string, boolean>>({});
  const [genResult, setGenResult] = useState<GeneratedExpressionsResult | null>(null);
  const [savedNames, setSavedNames] = useState<Record<string, boolean>>({});

  const caps = bundle.capabilities;

  const hasTears = useMemo(
    () => Object.keys(bundle.nodes).some((k) => /\/tears?\b|\/tear[-_]/i.test(k)),
    [bundle.nodes]
  );

  const availableReactionFlags = useMemo(() => {
    const flags = new Set<string>(caps.reactions || []);
    const rawKeys = Object.keys(bundle.nodes);
    for (const k of rawKeys) {
      const m = k.match(/\/Reaction\/([^/]+)/i) || k.match(/\/FX\/([^/]+)/i);
      if (m?.[1]) flags.add(m[1]);
    }
    return Array.from(flags);
  }, [bundle.nodes, caps.reactions]);

  const buildRigSnapshot = () => {
    const allArmR = caps.armPosesRight.map((p) => ({
      id: p.id,
      label: p.label,
      pass: p.pass,
      isSplit: Boolean(p.isSplit),
      upperArmPath: p.upperArmPath || null,
      forearmPath: p.forearmPath || null,
      forearmKey: extractForearmRuleKey(p.forearmPath, p.id),
    }));
    const allArmL = caps.armPosesLeft.map((p) => ({
      id: p.id,
      label: p.label,
      pass: p.pass,
      isSplit: Boolean(p.isSplit),
      upperArmPath: p.upperArmPath || null,
      forearmPath: p.forearmPath || null,
      forearmKey: extractForearmRuleKey(p.forearmPath, p.id),
    }));

    return {
      characterName: bundle.rigDefinition.name,
      currentView: expr.ang,
      currentViewLabel: HEAD_ANGLE_LABELS[expr.ang],
      eyeStates: caps.eyeStates,
      closedEyeStates: caps.closedEyeStates,
      browStates: caps.browStates,
      restingMouths: caps.restingMouths,
      mouthCharts: caps.mouthCharts,
      hasTears,
      reactions: availableReactionFlags,
      handsRight: caps.handsRight,
      handsLeft: caps.handsLeft,
      armPosesRight: allArmR,
      armPosesLeft: allArmL,
      availableUpperArmsRight: (caps.availableUpperArmsRight || []).map((u) => ({
        key: u.key,
        path: u.path,
        pass: u.pass,
      })),
      availableUpperArmsLeft: (caps.availableUpperArmsLeft || []).map((u) => ({
        key: u.key,
        path: u.path,
        pass: u.pass,
      })),
      currentArmRigConfig: bundle.rigDefinition.armRigConfig || {},
    };
  };

  const handleRunAudit = async () => {
    setLoading(true);
    setErrorMsg(null);
    setAppliedKeys({});
    try {
      const res = await fetch('/api/studio/ai-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'audit',
          instruction: auditFocus.trim(),
          rigSnapshot: buildRigSnapshot(),
        }),
      });
      const data = (await res.json()) as { result?: AuditResult; error?: string };
      if (!res.ok || !data.result) {
        throw new Error(data.error || `Error del servidor (${res.status}).`);
      }
      // Validate forearmSuggestions defensively against real rig assets and canonicalize scoped forearmKey
      const upperPathsR = new Set((caps.availableUpperArmsRight || []).map((u) => u.path));
      const upperPathsL = new Set((caps.availableUpperArmsLeft || []).map((u) => u.path));
      const validSuggestions = (data.result.forearmSuggestions || [])
        .map((s) => {
          const posePool = s.side === 'Left' ? caps.armPosesLeft : caps.armPosesRight;
          const matchedPose = posePool.find((p) => p.id === s.poseId);
          const canonicalKey = matchedPose
            ? extractForearmRuleKey(matchedPose.forearmPath, matchedPose.id)
            : null;
          return canonicalKey ? { ...s, forearmKey: canonicalKey } : s;
        })
        .filter((s) => {
          const pool = s.side === 'Left' ? upperPathsL : upperPathsR;
          return pool.size === 0 || s.upperArmPath === 'none' || pool.has(s.upperArmPath);
        });
      setAuditResult({
        summary: data.result.summary || 'Auditoría completada.',
        warnings: data.result.warnings || [],
        forearmSuggestions: validSuggestions,
        rescuedFindings: data.result.rescuedFindings || [],
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo completar la auditoría.');
    } finally {
      setLoading(false);
    }
  };

  const applyForearmSuggestions = (items: ForearmSuggestion[]) => {
    if (items.length === 0) return;
    const cfg = bundle.rigDefinition.armRigConfig || {};
    const nextByView = { ...(cfg.forearmLinksByView || {}) };
    const viewMap: Record<string, ArmForearmLinkRule> = { ...(nextByView[expr.ang] || {}) };
    const nextApplied = { ...appliedKeys };

    for (const s of items) {
      const existing = viewMap[s.forearmKey] || {};
      viewMap[s.forearmKey] = {
        ...existing,
        upperArmPath: s.upperArmPath,
        elbowOrder: s.elbowOrder,
      };
      nextApplied[`${s.side}:${s.forearmKey}`] = true;
    }

    nextByView[expr.ang] = viewMap;
    onUpdateArmConfig({
      ...cfg,
      forearmLinksByView: nextByView,
    });
    setAppliedKeys(nextApplied);
  };

  const sanitizeExpression = (raw: GeneratedExpressionRaw) => {
    const validEyeR = caps.eyeStates.includes(raw.eyeR)
      ? raw.eyeR
      : caps.eyeStates[0] || 'Open';
    const validEyeL = caps.eyeStates.includes(raw.eyeL)
      ? raw.eyeL
      : caps.eyeStates[0] || 'Open';
    const validBrowR = caps.browStates.includes(raw.browR)
      ? raw.browR
      : caps.browStates[0] || 'Neutral';
    const validBrowL = caps.browStates.includes(raw.browL)
      ? raw.browL
      : caps.browStates[0] || 'Neutral';
    const validRest =
      caps.restingMouths.length > 0
        ? caps.restingMouths.includes(raw.rest)
          ? raw.rest
          : caps.restingMouths[0]
        : '';
    const validChart: MouthChartId =
      raw.mouthChart === 'rest' || caps.mouthCharts.includes(raw.mouthChart as MouthChartId)
        ? (raw.mouthChart as MouthChartId)
        : caps.restingMouths.length > 0
          ? 'rest'
          : caps.mouthCharts[0] || 'rest';
    const tearsNum = hasTears ? Math.round(clampNum(raw.tears, 0, 2, 0)) : 0;
    const tearsLevel: TearLevel = tearsNum >= 2 ? 'big' : tearsNum === 1 ? 'small' : 'none';
    const validCategory: GestureCategory = VALID_CATEGORIES.has(raw.category)
      ? raw.category
      : 'Personalizado';
    const reactionsMap: Partial<Record<ReactionFlag, boolean>> = {};
    for (const r of raw.reactions || []) {
      const clean = r.trim() as ReactionFlag;
      if (clean && availableReactionFlags.some((f) => f.toLowerCase() === clean.toLowerCase())) {
        reactionsMap[clean] = true;
      }
    }

    return {
      name: (raw.name || 'Expresión IA').trim(),
      category: validCategory,
      description: (raw.description || '').trim(),
      eyeR: validEyeR as EyeState,
      eyeL: validEyeL as EyeState,
      browR: validBrowR as BrowState,
      browL: validBrowL as BrowState,
      rest: validRest,
      mouthChart: validChart,
      tears: tearsLevel,
      reactions: reactionsMap,
      gx: clampNum(raw.gx, -1, 1, 0),
      gy: clampNum(raw.gy, -1, 1, 0),
      headRot: clampNum(raw.headRot, -15, 15, 0),
      browDy: clampNum(raw.browDy, -12, 12, 0),
      browRot: clampNum(raw.browRot, -15, 15, 0),
    };
  };

  const handleGenerateExpressions = async () => {
    if (!exprPrompt.trim()) {
      setErrorMsg('Describe qué expresiones quieres crear.');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setSavedNames({});
    try {
      const res = await fetch('/api/studio/ai-assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'generate_expressions',
          instruction: exprPrompt.trim(),
          rigSnapshot: buildRigSnapshot(),
        }),
      });
      const data = (await res.json()) as {
        result?: GeneratedExpressionsResult;
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error || `Error del servidor (${res.status}).`);
      }
      setGenResult({
        summary: data.result.summary || 'Variantes generadas con assets reales.',
        expressions: data.result.expressions || [],
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudieron generar las variantes.'
      );
    } finally {
      setLoading(false);
    }
  };

  const toExpressionPatch = (raw: GeneratedExpressionRaw): Partial<ExpressionState> => {
    const s = sanitizeExpression(raw);
    return {
      eyeR: s.eyeR,
      eyeL: s.eyeL,
      browR: s.browR,
      browL: s.browL,
      mouthMode: s.mouthChart,
      ...(s.rest ? { rest: s.rest } : {}),
      tears: s.tears,
      gx: s.gx,
      gy: s.gy,
      browRy: s.browDy,
      browLy: s.browDy,
      browRr: s.browRot,
      browLr: -s.browRot,
      reactions: s.reactions,
    };
  };

  const saveExpressionToLibrary = (raw: GeneratedExpressionRaw) => {
    const s = sanitizeExpression(raw);
    const id = `ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const gesture: GestureAction = {
      id,
      name: s.name,
      category: s.category,
      description: s.description || `Generada con IA para ${bundle.rigDefinition.name}`,
      isBuiltIn: false,
      entryDynamic: 'smooth',
      entryFrames: 6,
      patch: {
        eyeR: s.eyeR,
        eyeL: s.eyeL,
        pupR: 'default',
        pupL: 'default',
        gx: s.gx,
        gy: s.gy,
        browR: s.browR,
        browL: s.browL,
        browRy: s.browDy,
        browLy: s.browDy,
        browRr: s.browRot,
        browLr: -s.browRot,
        mouthChart: s.mouthChart,
        restMouth: s.rest || 'Neutral',
        tears: s.tears,
        armR: expr.armR || resolveArmPoseForIntent(caps, 'Right', 'rest'),
        armL: expr.armL || resolveArmPoseForIntent(caps, 'Left', 'rest'),
        forearmRotR: expr.forearmRotR ?? 0,
        forearmRotL: expr.forearmRotL ?? 0,
        reactions: s.reactions,
        headYaw: expr.yaw,
        headPitch: expr.pitch,
        headDx: 0,
        headDy: 0,
        bodyTurn: expr.bodyTurn,
      },
    };
    onSaveToLibrary(gesture);
    setSavedNames((prev) => ({ ...prev, [raw.name]: true }));
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
            <Sparkles className="w-4 h-4 text-blue-400" />
            <span>IA Estudio</span>
          </div>
          <span className="px-1.5 py-0.5 rounded bg-blue-500/15 border border-blue-500/35 text-[10px] font-mono text-blue-300">
            {HEAD_ANGLE_LABELS[expr.ang]}
          </span>
        </div>
        <p className="text-[11px] text-slate-400 leading-relaxed">
          Audita discrepancias del rig respetando las reglas fijas o crea nuevas variantes de
          expresión usando únicamente las capas reales de tu PSD.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-1 p-1 bg-[#0F172A] border border-slate-800 rounded-md">
        <button
          type="button"
          onClick={() => {
            setSubTab('audit');
            setErrorMsg(null);
          }}
          className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'audit'
              ? 'bg-blue-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <SearchCheck className="w-3.5 h-3.5" />
          Auditar Rig
        </button>
        <button
          type="button"
          onClick={() => {
            setSubTab('create');
            setErrorMsg(null);
          }}
          className={`flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'create'
              ? 'bg-blue-600 text-white'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Wand2 className="w-3.5 h-3.5" />
          Crear Expresiones
        </button>
      </div>

      {errorMsg && (
        <div className="p-2.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <span className="leading-relaxed">{errorMsg}</span>
        </div>
      )}

      {subTab === 'audit' ? (
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-[11px] text-slate-300 block">
              Enfoque opcional (ej. revisar manos en cintura o variantes Closed)
            </span>
            <textarea
              rows={2}
              value={auditFocus}
              onChange={(e) => setAuditFocus(e.target.value)}
              placeholder="Déjalo vacío para una revisión completa de reglas y assets…"
              className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700/80 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 resize-none"
            />
          </label>

          <button
            type="button"
            disabled={loading}
            onClick={handleRunAudit}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white transition-colors cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Analizando assets y reglas…
              </>
            ) : (
              <>
                <SearchCheck className="w-3.5 h-3.5" />
                Analizar assets y reglas
              </>
            )}
          </button>

          {auditResult && (
            <div className="space-y-3 pt-2 border-t border-slate-800/80">
              <div className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 text-xs text-slate-200 leading-relaxed">
                {auditResult.summary}
              </div>

              {auditResult.forearmSuggestions.length > 0 && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-200">
                      Vínculos Forearm → Upper-Arm ({auditResult.forearmSuggestions.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => applyForearmSuggestions(auditResult.forearmSuggestions)}
                      className="text-[10px] font-medium text-blue-300 hover:text-blue-200 cursor-pointer whitespace-nowrap"
                    >
                      Aplicar todas
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {auditResult.forearmSuggestions.map((s) => {
                      const key = `${s.side}:${s.forearmKey}`;
                      const isApplied = Boolean(appliedKeys[key]);
                      return (
                        <div
                          key={key}
                          className="p-2 rounded-md bg-[#0F172A]/90 border border-slate-800 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-[11px] font-medium text-slate-100 truncate">
                                {s.side === 'Left' ? 'Izq' : 'Der'} ·{' '}
                                {s.forearmKey.split('/').pop() || s.forearmKey}
                              </div>
                              <div className="text-[10px] text-cyan-300/90 font-mono truncate">
                                → {s.upperArmPath.split('/').pop()} ·{' '}
                                {s.elbowOrder === 'forearm_over_upper' ? 'F>U' : 'U>F'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => applyForearmSuggestions([s])}
                              className={`px-2 py-1 rounded text-[10px] font-medium shrink-0 transition-colors cursor-pointer ${
                                isApplied
                                  ? 'bg-emerald-600/25 border border-emerald-500/40 text-emerald-300'
                                  : 'bg-blue-600/25 hover:bg-blue-600/40 border border-blue-500/40 text-blue-200'
                              }`}
                            >
                              {isApplied ? (
                                <span className="flex items-center gap-1">
                                  <Check className="w-3 h-3" /> Aplicado
                                </span>
                              ) : (
                                'Aplicar'
                              )}
                            </button>
                          </div>
                          <p className="text-[10px] text-slate-400 leading-relaxed">{s.reason}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {auditResult.warnings.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-slate-200 block">
                    Observaciones ({auditResult.warnings.length})
                  </span>
                  {auditResult.warnings.map((w, idx) => (
                    <div
                      key={`${w.title}-${idx}`}
                      className={`p-2 rounded-md border text-[11px] space-y-0.5 ${
                        w.severity === 'error'
                          ? 'bg-red-500/10 border-red-500/35 text-red-200'
                          : w.severity === 'warning'
                            ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
                            : 'bg-[#0F172A] border-slate-800 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-medium">
                        {w.severity === 'info' ? (
                          <Info className="w-3 h-3 text-blue-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                        )}
                        <span>{w.title}</span>
                      </div>
                      <p className="text-[10px] opacity-85 leading-relaxed">{w.detail}</p>
                    </div>
                  ))}
                </div>
              )}

              {auditResult.rescuedFindings.length > 0 && (
                <div className="space-y-1.5">
                  <span className="text-[11px] font-semibold text-emerald-300 block">
                    Assets rescatables detectados ({auditResult.rescuedFindings.length})
                  </span>
                  {auditResult.rescuedFindings.map((f, idx) => (
                    <div
                      key={`${f.label}-${idx}`}
                      className="p-2 rounded-md bg-emerald-500/10 border border-emerald-500/30 space-y-0.5"
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-medium text-emerald-200">
                        <CheckCircle2 className="w-3 h-3 shrink-0" />
                        <span>{f.label}</span>
                      </div>
                      <div className="text-[10px] font-mono text-emerald-300/80 truncate">
                        {f.pathHint}
                      </div>
                      <p className="text-[10px] text-slate-300 leading-relaxed">{f.suggestion}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="text-[10px] text-slate-400 bg-[#0F172A] border border-slate-800 rounded p-2 leading-relaxed">
            Assets reales: <span className="text-slate-200">{caps.eyeStates.length} ojos</span>,{' '}
            <span className="text-slate-200">{caps.browStates.length} cejas</span>,{' '}
            <span className="text-slate-200">{caps.restingMouths.length} bocas reposo</span>,{' '}
            <span className="text-slate-200">{caps.mouthCharts.length} charts</span>.
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] text-slate-300 block">
              ¿Qué variantes de expresión quieres crear?
            </span>
            <textarea
              rows={3}
              value={exprPrompt}
              onChange={(e) => setExprPrompt(e.target.value)}
              placeholder="Ej: 4 expresiones sarcásticas, cansadas y de sospecha aprovechando los ojos cerrados y asimetría de cejas…"
              className="w-full px-2.5 py-1.5 text-xs bg-[#0F172A] border border-slate-700/80 rounded text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 resize-none"
            />
          </label>

          <button
            type="button"
            disabled={loading}
            onClick={handleGenerateExpressions}
            className="w-full flex items-center justify-center gap-2 py-2 px-3 text-xs font-medium rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white transition-colors cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Creando variantes…
              </>
            ) : (
              <>
                <Wand2 className="w-3.5 h-3.5" />
                Generar variantes
              </>
            )}
          </button>

          {genResult && (
            <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] text-slate-300 leading-relaxed">{genResult.summary}</p>
                {genResult.expressions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => genResult.expressions.forEach(saveExpressionToLibrary)}
                    className="text-[10px] font-medium text-emerald-300 hover:text-emerald-200 shrink-0 cursor-pointer whitespace-nowrap"
                  >
                    Agregar todas
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {genResult.expressions.map((raw, idx) => {
                  const s = sanitizeExpression(raw);
                  const isSaved = Boolean(savedNames[raw.name]);
                  return (
                    <div
                      key={`${raw.name}-${idx}`}
                      className="p-2.5 rounded-lg bg-[#0F172A] border border-slate-800 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-100 truncate">
                            {s.name}
                          </div>
                          <div className="text-[10px] text-slate-400">{s.category}</div>
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-300 leading-relaxed">
                        {s.description}
                      </p>
                      <div className="text-[10px] font-mono text-slate-400 leading-snug">
                        Ojos: {s.eyeR}/{s.eyeL} · Cejas: {s.browR}/{s.browL} · Boca:{' '}
                        {s.mouthChart === 'rest' ? s.rest || 'rest' : s.mouthChart}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onPreviewExpression(toExpressionPatch(raw))}
                          className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-slate-200 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          Probar en lienzo
                        </button>
                        <button
                          type="button"
                          onClick={() => saveExpressionToLibrary(raw)}
                          className={`flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                            isSaved
                              ? 'bg-emerald-600/25 border border-emerald-500/40 text-emerald-300'
                              : 'bg-blue-600/25 hover:bg-blue-600/40 border border-blue-500/40 text-blue-200'
                          }`}
                        >
                          {isSaved ? (
                            <>
                              <Check className="w-3 h-3" /> Guardada
                            </>
                          ) : (
                            <>
                              <Plus className="w-3 h-3" /> Biblioteca
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
