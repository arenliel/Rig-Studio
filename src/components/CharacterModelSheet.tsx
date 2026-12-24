import { Check, Copy, Download, Ruler } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  bodyPoseToExpressionPatch,
  getAvailableAnglesFromCapabilities,
  resolveBrowForBundle,
  resolveEyeForBundle,
  resolveRestMouthForBundle,
} from '../rig/armResolver';
import {
  formatMouthLabel,
  HEAD_ANGLE_LABELS,
  RIG_CONSTANTS,
} from '../rig/defaultProfiles';
import {
  computeProportionGuides,
  computeTurnaroundCrop,
  extractCharacterPalette,
  findEyeDetailCrop,
  selectDistinctMouths,
  type ProportionGuide,
} from '../rig/modelSheet';
import { getCameraViewsForBundle, paintRigThumbnail } from '../rig/renderer';
import { gestureToExpressionPatch, type GestureAction } from '../rig/sceneDirector';
import type {
  BodyPosePreset,
  ExpressionState,
  EyeState,
  HeadAngle,
  RigAssetBundle,
  RigPoseProfile,
} from '../types/rig';

interface CharacterModelSheetProps {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  bodyPoses: BodyPosePreset[];
  expressionLibrary: GestureAction[];
  armRulesCount: number;
  neutralExpr: ExpressionState;
  onSelectPatch: (patch: Partial<ExpressionState>) => void;
  onOpenLibraryItemInStudio: (item: GestureAction) => void;
  onOpenMontaje?: () => void;
}

function MiniCanvas({
  bundle,
  profile,
  expr,
  crop,
  maxSize,
  guides,
  showGuideLabels,
  className,
}: {
  bundle: RigAssetBundle;
  profile: RigPoseProfile;
  expr: ExpressionState;
  crop: { x: number; y: number; w: number; h: number };
  maxSize: number;
  guides?: ProportionGuide[];
  showGuideLabels?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    paintRigThumbnail(cv, bundle, expr, profile, crop, maxSize);
    if (guides && guides.length > 0 && cv.width > 0 && cv.height > 0) {
      const ctx = cv.getContext('2d');
      if (ctx) {
        const dpr = Math.max(1, cv.width / Math.max(1, maxSize));
        ctx.save();
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.5)';
        ctx.lineWidth = Math.max(1, dpr * 0.9);
        ctx.setLineDash([4 * dpr, 4 * dpr]);
        ctx.font = `500 ${Math.round(9.5 * dpr)}px ui-monospace, SFMono-Regular, monospace`;
        let lastLabelBottom = -Infinity;
        const labelH = 11.5 * dpr;
        for (const g of guides) {
          const gy = Math.round(g.yNorm * cv.height) + 0.5;
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(cv.width, gy);
          ctx.stroke();
          if (showGuideLabels) {
            const label = g.label;
            const tw = ctx.measureText(label).width;
            let boxTop = gy - labelH - 1 * dpr;
            if (boxTop < 2 * dpr) boxTop = gy + 2 * dpr;
            if (boxTop < lastLabelBottom + 1.5 * dpr) {
              boxTop = lastLabelBottom + 1.5 * dpr;
            }
            ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
            ctx.fillRect(2 * dpr, boxTop, tw + 6 * dpr, labelH);
            ctx.fillStyle = 'rgba(186, 230, 253, 0.96)';
            ctx.fillText(label, 5 * dpr, boxTop + labelH - 2.8 * dpr);
            lastLabelBottom = boxTop + labelH;
          }
        }
        ctx.restore();
      }
    }
  }, [bundle, profile, expr, crop, maxSize, guides, showGuideLabels]);
  return <canvas ref={ref} className={className || 'max-w-full max-h-full object-contain'} />;
}

/**
 * Draws the character centered inside a white studio cell with crisp proportions,
 * returning the exact placed image rectangle `{ x, y, w, h }`.
 */
function renderCellOnWhite(
  bundle: RigAssetBundle,
  profile: RigPoseProfile,
  expr: ExpressionState,
  crop: { x: number; y: number; w: number; h: number },
  targetMaxW: number,
  targetMaxH: number
): HTMLCanvasElement {
  const aspect = crop.w / Math.max(1, crop.h);
  let outW = targetMaxW;
  if (outW / aspect > targetMaxH) {
    outW = Math.max(40, Math.round(targetMaxH * aspect));
  }
  const cv = document.createElement('canvas');
  paintRigThumbnail(cv, bundle, expr, profile, crop, outW);
  return cv;
}

export function CharacterModelSheet({
  bundle,
  profile,
  bodyPoses,
  expressionLibrary,
  armRulesCount,
  neutralExpr,
  onSelectPatch,
  onOpenLibraryItemInStudio,
  onOpenMontaje,
}: CharacterModelSheetProps) {
  const caps = bundle.capabilities;
  const availableAngles = useMemo<HeadAngle[]>(
    () => getAvailableAnglesFromCapabilities(caps),
    [caps]
  );

  const [poseId, setPoseId] = useState<string>('pose_idle_neutral');
  const [framing, setFraming] = useState<'full' | 'bust'>('full');
  const [showGuides, setShowGuides] = useState(true);
  const [eyeSide, setEyeSide] = useState<'Left' | 'Right'>('Left');
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  const primaryAng: HeadAngle = useMemo(() => {
    if (availableAngles.includes('fr')) return 'fr';
    if (availableAngles.includes('q3')) return 'q3';
    return availableAngles[0] || 'fr';
  }, [availableAngles]);

  const eyeOptions = useMemo<EyeState[]>(
    () =>
      caps.eyeStates.length > 0
        ? caps.eyeStates
        : bundle.rigDefinition.rigMode === 'aren_legacy'
          ? ([...RIG_CONSTANTS.eyes] as EyeState[])
          : (['Open'] as EyeState[]),
    [caps.eyeStates, bundle.rigDefinition.rigMode]
  );

  const [selectedEyeState, setSelectedEyeState] = useState<EyeState>(() =>
    resolveEyeForBundle(caps, 'Open')
  );

  useEffect(() => {
    if (eyeOptions.length > 0 && !eyeOptions.includes(selectedEyeState)) {
      setSelectedEyeState(resolveEyeForBundle(caps, 'Open'));
    }
  }, [eyeOptions, selectedEyeState, caps]);

  const selectedPose = useMemo(
    () => bodyPoses.find((p) => p.id === poseId) || bodyPoses[0],
    [bodyPoses, poseId]
  );

  const dynamicViews = useMemo(() => getCameraViewsForBundle(bundle), [bundle]);
  const isLegacy = bundle.rigDefinition.rigMode === 'aren_legacy';
  const shift = primaryAng === 'fr' ? 82 : 0;

  const turnCrop = useMemo(
    () => computeTurnaroundCrop(bundle, profile, availableAngles, framing),
    [bundle, profile, availableAngles, framing]
  );

  const mouthCrop = useMemo(
    () =>
      isLegacy
        ? { x: 418 + shift, y: 350, w: 124, h: 92 }
        : {
            x: Math.round(dynamicViews.face.x + dynamicViews.face.w * 0.24),
            y: Math.round(dynamicViews.face.y + dynamicViews.face.h * 0.56),
            w: Math.round(dynamicViews.face.w * 0.52),
            h: Math.round(dynamicViews.face.h * 0.34),
          },
    [isLegacy, shift, dynamicViews.face]
  );

  const eyeDetailCrop = useMemo(
    () => findEyeDetailCrop(bundle, primaryAng, eyeSide, selectedEyeState, profile),
    [bundle, primaryAng, eyeSide, selectedEyeState, profile]
  );

  const eyeStatesPreview = useMemo<EyeState[]>(() => {
    const preferred = [
      selectedEyeState,
      ...eyeOptions.filter((e) => /half|semi|upper|narrow/i.test(e)),
      ...eyeOptions.filter((e) => /clos|blink/i.test(e)),
      ...eyeOptions.filter((e) => /wide|surp|shock/i.test(e)),
      ...eyeOptions,
    ];
    return Array.from(new Set(preferred)).slice(0, 4);
  }, [selectedEyeState, eyeOptions]);

  const { guides, headUnits } = useMemo(
    () => computeProportionGuides(bundle, profile, primaryAng, turnCrop),
    [bundle, profile, primaryAng, turnCrop]
  );

  const palette = useMemo(
    () => extractCharacterPalette(bundle, profile, primaryAng, 8),
    [bundle, profile, primaryAng]
  );

  const restOptions = useMemo(
    () =>
      caps.restingMouths.length > 0
        ? caps.restingMouths
        : bundle.rigDefinition.rigMode === 'aren_legacy'
          ? [...RIG_CONSTANTS.restingMouths]
          : [],
    [caps.restingMouths, bundle.rigDefinition.rigMode]
  );

  const distinctMouths = useMemo(
    () => selectDistinctMouths(bundle, profile, primaryAng, restOptions, 6),
    [bundle, profile, primaryAng, restOptions]
  );

  const keyExpressions = useMemo(() => {
    if (expressionLibrary.length <= 6) return expressionLibrary;
    const seenCats = new Set<string>();
    const picked: GestureAction[] = [];
    for (const item of expressionLibrary) {
      if (picked.length >= 6) break;
      if (!seenCats.has(item.category)) {
        seenCats.add(item.category);
        picked.push(item);
      }
    }
    for (const item of expressionLibrary) {
      if (picked.length >= 6) break;
      if (!picked.some((p) => p.id === item.id)) picked.push(item);
    }
    return picked;
  }, [expressionLibrary]);

  const previewChart = caps.mouthCharts[0];
  const chartLetters = useMemo(
    () =>
      caps.mouthLetters.length > 0
        ? caps.mouthLetters.slice(0, 8)
        : previewChart
          ? [...RIG_CONSTANTS.letters]
          : [],
    [caps.mouthLetters, previewChart]
  );

  const safeBaseExpr = useMemo<ExpressionState>(
    () => ({
      ...neutralExpr,
      ang: primaryAng,
      yaw: 0,
      pitch: 0,
      bodyTurn: 0,
      eyeR: resolveEyeForBundle(caps, 'Open'),
      eyeL: resolveEyeForBundle(caps, 'Open'),
      browR: resolveBrowForBundle(caps, 'Neutral'),
      browL: resolveBrowForBundle(caps, 'Neutral'),
      rest: resolveRestMouthForBundle(caps, 'Neutral'),
      mouthMode: 'rest',
    }),
    [neutralExpr, primaryAng, caps]
  );

  const handleCopyHex = (hex: string) => {
    navigator.clipboard?.writeText(hex).catch(() => {});
    setCopiedHex(hex);
    window.setTimeout(() => setCopiedHex((cur) => (cur === hex ? null : cur)), 1400);
  };

  // Draws horizontal studio blue-pencil proportion lines matched strictly to the placed figure box
  const drawWhiteGuideLines = (
    ctx: CanvasRenderingContext2D,
    leftX: number,
    rightX: number,
    figureTopY: number,
    figureH: number,
    rulerLabelX: number
  ) => {
    ctx.save();
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.34)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.font = '600 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#0369A1';
    ctx.textBaseline = 'middle';

    let lastLabelY = -Infinity;
    for (const g of guides) {
      const gy = Math.round(figureTopY + g.yNorm * figureH) + 0.5;
      ctx.beginPath();
      ctx.moveTo(leftX, gy);
      ctx.lineTo(rightX, gy);
      ctx.stroke();

      // Solid short tick on left ruler
      ctx.save();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(2, 132, 199, 0.65)';
      ctx.beginPath();
      ctx.moveTo(leftX - 6, gy);
      ctx.lineTo(leftX, gy);
      ctx.stroke();
      ctx.restore();

      const labelY = Math.max(gy, lastLabelY + 14);
      ctx.fillText(g.label.toUpperCase(), rulerLabelX, labelY);
      lastLabelY = labelY;
    }
    ctx.restore();
  };

  // Export clean WHITE studio Turnaround PNG
  const handleExportTurnaroundPng = () => {
    const count = Math.max(1, availableAngles.length);
    const pad = 44;
    const rulerW = showGuides && framing === 'full' ? 96 : 0;
    const headerH = 96;
    const footerH = 44;
    const figAreaH = 520;
    const cellW = 300;
    const gap = 20;
    const sheetW = pad * 2 + rulerW + count * cellW + (count - 1) * gap;
    const sheetH = headerH + figAreaH + 46 + footerH;

    const sheet = document.createElement('canvas');
    sheet.width = sheetW;
    sheet.height = sheetH;
    const ctx = sheet.getContext('2d');
    if (!ctx) return;

    // Studio white paper
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, sheetW, sheetH);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.strokeRect(14, 14, sheetW - 28, sheetH - 28);

    // Header
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 28px system-ui, -apple-system, sans-serif';
    ctx.fillText(bundle.rigDefinition.name || 'Personaje', pad, 50);

    ctx.fillStyle = '#475569';
    ctx.font = '400 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `Turnaround · ${selectedPose?.name || 'Reposo Neutro'} · ${
        framing === 'bust' ? 'Busto' : `Cuerpo completo (~${headUnits} cabezas)`
      }`,
      pad,
      74
    );

    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, headerH);
    ctx.lineTo(sheetW - pad, headerH);
    ctx.stroke();

    const figTopY = headerH + 22;
    const cropAspect = turnCrop.w / Math.max(1, turnCrop.h);
    const maxDrawW = cellW - 12;
    const maxDrawH = figAreaH - 12;
    const drawH =
      maxDrawW / cropAspect <= maxDrawH ? maxDrawW / cropAspect : maxDrawH;
    const drawW = drawH * cropAspect;
    const drawStartY = figTopY + Math.round((figAreaH - drawH) / 2);

    const gridLeftX = pad + rulerW;
    const gridRightX = sheetW - pad;

    if (showGuides && framing === 'full') {
      drawWhiteGuideLines(ctx, gridLeftX, gridRightX, drawStartY, drawH, pad + 2);
    }

    availableAngles.forEach((v, idx) => {
      const x = gridLeftX + idx * (cellW + gap);
      const cellCv = document.createElement('canvas');
      const patch = selectedPose
        ? bodyPoseToExpressionPatch(selectedPose, caps, bundle.rigDefinition, v)
        : {};
      paintRigThumbnail(
        cellCv,
        bundle,
        { ...neutralExpr, ...patch, ang: v, yaw: 0, pitch: 0, bodyTurn: 0 },
        profile,
        turnCrop,
        Math.round(drawW)
      );
      ctx.drawImage(
        cellCv,
        x + Math.round((cellW - drawW) / 2),
        drawStartY,
        Math.round(drawW),
        Math.round(drawH)
      );

      ctx.fillStyle = '#0F172A';
      ctx.font = '600 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(HEAD_ANGLE_LABELS[v], x + cellW / 2, figTopY + figAreaH + 24);
      ctx.textAlign = 'left';
    });

    // Footer
    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(pad, sheetH - footerH);
    ctx.lineTo(sheetW - pad, sheetH - footerH);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = '400 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(
      `Rig Studio 2D · ${bundle.canvasWidth}×${bundle.canvasHeight}px · Reglas de brazos: ${armRulesCount}`,
      pad,
      sheetH - 18
    );

    const slug = (bundle.rigDefinition.name || 'personaje')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_');
    const a = document.createElement('a');
    a.download = `turnaround_${slug}.png`;
    a.href = sheet.toDataURL('image/png');
    a.click();
  };

  // Export clean WHITE studio full Model Sheet PNG
  const handleExportFullModelSheetPng = () => {
    const pad = 48;
    const sheetW = 1800;
    const innerW = sheetW - pad * 2;
    const headerH = 104;
    const turnH = 510;
    const midH = 290;
    const exprRowH = keyExpressions.length > 0 ? 225 : 0;
    const mouthRowH = distinctMouths.length > 0 ? 185 : 0;
    const chartRowH = previewChart && chartLetters.length > 0 ? 160 : 0;
    const footerH = 48;
    const sectionGap = 34;

    const sheetH =
      headerH +
      turnH +
      sectionGap +
      midH +
      (exprRowH ? sectionGap + exprRowH : 0) +
      (mouthRowH ? sectionGap + mouthRowH : 0) +
      (chartRowH ? sectionGap + chartRowH : 0) +
      footerH +
      24;

    const sheet = document.createElement('canvas');
    sheet.width = sheetW;
    sheet.height = sheetH;
    const ctx = sheet.getContext('2d');
    if (!ctx) return;

    // Pure white animation studio production sheet
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, sheetW, sheetH);

    // Outer hairline sheet border
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.strokeRect(16, 16, sheetW - 32, sheetH - 32);

    // Header
    ctx.fillStyle = '#0F172A';
    ctx.font = '800 34px system-ui, -apple-system, sans-serif';
    ctx.fillText(bundle.rigDefinition.name || 'Personaje', pad, 58);

    ctx.fillStyle = '#475569';
    ctx.font = '500 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `Canon ~${headUnits} cabezas · ${availableAngles.length} vistas · ${eyeOptions.length} ojos · ${restOptions.length} bocas en reposo`,
      pad,
      82
    );

    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('HOJA DE MODELO / MODEL SHEET', sheetW - pad, 50);
    ctx.fillStyle = '#64748B';
    ctx.font = '400 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(
      `${bundle.canvasWidth}×${bundle.canvasHeight}px · ${new Date().toLocaleDateString('es-ES')}`,
      sheetW - pad,
      72
    );
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, headerH - 6);
    ctx.lineTo(sheetW - pad, headerH - 6);
    ctx.stroke();

    // 1. Turnaround Row directly on white paper with exact blue-line proportion guides
    let curY = headerH + 14;
    const viewCount = Math.max(1, availableAngles.length);
    const rulerW = showGuides && framing === 'full' ? 104 : 0;
    const tGap = 16;
    const turnAreaW = innerW - rulerW;
    const tCellW = Math.floor((turnAreaW - (viewCount - 1) * tGap) / viewCount);

    const figAreaH = turnH - 46;
    const cropAspect = turnCrop.w / Math.max(1, turnCrop.h);
    const maxDrawW = tCellW - 12;
    const maxDrawH = figAreaH - 8;
    const drawH =
      maxDrawW / cropAspect <= maxDrawH ? maxDrawW / cropAspect : maxDrawH;
    const drawW = drawH * cropAspect;
    const drawStartY = curY + Math.round((figAreaH - drawH) / 2);

    const gridLeftX = pad + rulerW;
    const gridRightX = sheetW - pad;

    if (showGuides && framing === 'full') {
      drawWhiteGuideLines(ctx, gridLeftX, gridRightX, drawStartY, drawH, pad + 2);
    }

    availableAngles.forEach((v, idx) => {
      const x = gridLeftX + idx * (tCellW + tGap);
      const cv = document.createElement('canvas');
      const patch = selectedPose
        ? bodyPoseToExpressionPatch(selectedPose, caps, bundle.rigDefinition, v)
        : {};
      paintRigThumbnail(
        cv,
        bundle,
        { ...neutralExpr, ...patch, ang: v, yaw: 0, pitch: 0, bodyTurn: 0 },
        profile,
        turnCrop,
        Math.round(drawW)
      );
      ctx.drawImage(
        cv,
        x + Math.round((tCellW - drawW) / 2),
        drawStartY,
        Math.round(drawW),
        Math.round(drawH)
      );

      ctx.fillStyle = '#0F172A';
      ctx.font = '600 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(HEAD_ANGLE_LABELS[v], x + tCellW / 2, curY + turnH - 12);
      ctx.textAlign = 'left';
    });

    // Subtle baseline divider under turnaround
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, curY + turnH + 4);
    ctx.lineTo(sheetW - pad, curY + turnH + 4);
    ctx.stroke();

    curY += turnH + sectionGap;

    // 2. Middle 2-Column Studio Band: Eye Construction Detail + Simplified Color Squares
    const leftW = Math.round(innerW * 0.48);
    const rightX = pad + leftW + 32;
    const rightW = innerW - leftW - 32;

    // Left: Eye Detail
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `DETALLE DE OJO · ${eyeSide === 'Left' ? 'IZQUIERDO' : 'DERECHO'} (${selectedEyeState})`,
      pad,
      curY + 14
    );

    const eyeBoxY = curY + 26;
    const eyeBoxH = midH - 26;
    const eyeMainW = Math.round(leftW * 0.58);

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(pad, eyeBoxY, eyeMainW, eyeBoxH);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(pad, eyeBoxY, eyeMainW, eyeBoxH);

    // Subtle construction crosshair on white paper
    ctx.strokeStyle = 'rgba(2, 132, 199, 0.28)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad, eyeBoxY + eyeBoxH / 2);
    ctx.lineTo(pad + eyeMainW, eyeBoxY + eyeBoxH / 2);
    ctx.moveTo(pad + eyeMainW / 2, eyeBoxY);
    ctx.lineTo(pad + eyeMainW / 2, eyeBoxY + eyeBoxH);
    ctx.stroke();
    ctx.setLineDash([]);

    const eyeMainCv = renderCellOnWhite(
      bundle,
      profile,
      { ...safeBaseExpr, eyeR: selectedEyeState, eyeL: selectedEyeState },
      eyeDetailCrop,
      eyeMainW - 28,
      eyeBoxH - 28
    );
    ctx.drawImage(
      eyeMainCv,
      pad + Math.round((eyeMainW - eyeMainCv.width) / 2),
      eyeBoxY + Math.round((eyeBoxH - eyeMainCv.height) / 2)
    );

    // Eye state variations column
    const eyeMiniX = pad + eyeMainW + 14;
    const eyeMiniW = leftW - eyeMainW - 14;
    const eyeMiniGap = 8;
    const eyeMiniH = Math.floor(
      (eyeBoxH - (eyeStatesPreview.length - 1) * eyeMiniGap) /
        Math.max(1, eyeStatesPreview.length)
    );
    eyeStatesPreview.forEach((st, i) => {
      const sy = eyeBoxY + i * (eyeMiniH + eyeMiniGap);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(eyeMiniX, sy, eyeMiniW, eyeMiniH);
      ctx.strokeStyle = st === selectedEyeState ? '#0284C7' : '#CBD5E1';
      ctx.lineWidth = st === selectedEyeState ? 1.5 : 1;
      ctx.strokeRect(eyeMiniX, sy, eyeMiniW, eyeMiniH);

      const mcv = renderCellOnWhite(
        bundle,
        profile,
        { ...safeBaseExpr, eyeR: st, eyeL: st },
        eyeDetailCrop,
        84,
        eyeMiniH - 10
      );
      ctx.drawImage(mcv, eyeMiniX + 8, sy + Math.round((eyeMiniH - mcv.height) / 2));

      ctx.fillStyle = '#1E293B';
      ctx.font = '600 11px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        st.slice(0, 18),
        eyeMiniX + Math.min(mcv.width + 18, 98),
        sy + eyeMiniH / 2 + 4
      );
    });

    // Right: Simplified Color Palette Squares
    ctx.fillStyle = '#0F172A';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('PALETA DE COLOR', rightX, curY + 14);

    const palY = curY + 26;
    const cols = 4;
    const swGap = 16;
    const swW = Math.floor((rightW - (cols - 1) * swGap) / cols);
    const sqH = Math.min(76, Math.floor((eyeBoxH - 58) / 2));
    palette.slice(0, 8).forEach((sw, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const sx = rightX + col * (swW + swGap);
      const sy = palY + row * (sqH + 46);

      // Clean flat color square with hairline border so white tones remain crisp
      ctx.fillStyle = sw.hex;
      ctx.fillRect(sx, sy, swW, sqH);
      ctx.strokeStyle = '#94A3B8';
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 0.5, sy + 0.5, swW - 1, sqH - 1);

      ctx.fillStyle = '#0F172A';
      ctx.font = '700 12px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(sw.hex, sx, sy + sqH + 17);

      ctx.fillStyle = '#64748B';
      ctx.font = '400 11px system-ui, -apple-system, sans-serif';
      ctx.fillText(sw.label, sx, sy + sqH + 33);
    });

    curY += midH + sectionGap;

    // Helper for clean studio expression / mouth strips on white paper
    const drawWhiteCardStrip = (
      title: string,
      rowH: number,
      items: Array<{
        label: string;
        sub?: string;
        patch: Partial<ExpressionState>;
        crop: { x: number; y: number; w: number; h: number };
      }>
    ) => {
      ctx.fillStyle = '#0F172A';
      ctx.font = '700 13px system-ui, -apple-system, sans-serif';
      ctx.fillText(title.toUpperCase(), pad, curY + 14);

      const boxY = curY + 26;
      const boxH = rowH - 26;
      const gap = 14;
      const count = Math.max(1, items.length);
      const cw = Math.floor((innerW - (count - 1) * gap) / count);

      items.forEach((it, i) => {
        const x = pad + i * (cw + gap);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(x, boxY, cw, boxH);
        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, boxY, cw, boxH);

        const cv = renderCellOnWhite(
          bundle,
          profile,
          { ...safeBaseExpr, ...it.patch, yaw: 0, pitch: 0, bodyTurn: 0 },
          it.crop,
          cw - 16,
          boxH - 42
        );
        ctx.drawImage(
          cv,
          x + Math.round((cw - cv.width) / 2),
          boxY + Math.max(6, Math.round((boxH - 34 - cv.height) / 2))
        );

        ctx.fillStyle = '#0F172A';
        ctx.font = '600 11px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(
          it.label.slice(0, 22),
          x + cw / 2,
          boxY + boxH - (it.sub ? 18 : 10)
        );
        if (it.sub) {
          ctx.fillStyle = '#64748B';
          ctx.font = '400 10px ui-monospace, SFMono-Regular, monospace';
          ctx.fillText(it.sub.slice(0, 22), x + cw / 2, boxY + boxH - 5);
        }
        ctx.textAlign = 'left';
      });

      curY += rowH + sectionGap;
    };

    if (keyExpressions.length > 0) {
      drawWhiteCardStrip(
        'Expresiones básicas',
        exprRowH,
        keyExpressions.map((item) => ({
          label: item.name,
          sub: item.category,
          patch: {
            ...gestureToExpressionPatch(item, caps, primaryAng, bundle.rigDefinition),
            ang: primaryAng,
          },
          crop: dynamicViews.face,
        }))
      );
    }

    if (distinctMouths.length > 0) {
      drawWhiteCardStrip(
        'Bocas más distintas entre sí',
        mouthRowH,
        distinctMouths.map((m) => ({
          label: formatMouthLabel(m),
          patch: { ang: primaryAng, mouthMode: 'rest' as const, rest: m },
          crop: mouthCrop,
        }))
      );
    }

    if (previewChart && chartLetters.length > 0) {
      drawWhiteCardStrip(
        `Tabla fonética Lip-Sync · ${previewChart}`,
        chartRowH,
        chartLetters.map((letter) => ({
          label: letter,
          sub: (RIG_CONSTANTS.sounds[letter] || '').split(' ')[0],
          patch: { ang: primaryAng, mouthMode: previewChart, letter },
          crop: mouthCrop,
        }))
      );
    }

    // Footer
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, sheetH - footerH);
    ctx.lineTo(sheetW - pad, sheetH - footerH);
    ctx.stroke();

    ctx.fillStyle = '#64748B';
    ctx.font = '400 11px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(
      `Rig Studio 2D · ${bundle.canvasWidth}×${bundle.canvasHeight}px · ${caps.customSlots.length} custom slots · ${armRulesCount} reglas de brazo · ~${headUnits} cabezas`,
      pad,
      sheetH - 22
    );

    const slug = (bundle.rigDefinition.name || 'personaje')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_');
    const a = document.createElement('a');
    a.download = `ficha_modelo_${slug}.png`;
    a.href = sheet.toDataURL('image/png');
    a.click();
  };

  return (
    <div className="space-y-6">
      {/* Model Sheet Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-2 text-xs text-md-on-surface">
            <span className="text-md-on-surface-variant">Postura:</span>
            <select
              value={selectedPose?.id || 'pose_idle_neutral'}
              onChange={(e) => setPoseId(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-md-surface-container border border-md-outline-variant rounded-lg text-md-on-surface focus:outline-none focus:border-md-primary"
            >
              {bodyPoses.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-center gap-1 p-0.5 bg-md-surface-container border border-md-outline-variant rounded-lg">
            {(
              [
                ['full', 'Cuerpo completo'],
                ['bust', 'Busto'],
              ] as const
            ).map(([fId, fLbl]) => (
              <button
                key={fId}
                type="button"
                onClick={() => setFraming(fId)}
                className={`px-2.5 py-1 text-[11px] rounded-md cursor-pointer whitespace-nowrap ${
                  framing === fId
                    ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                    : 'text-md-on-surface-variant hover:text-md-on-surface'
                }`}
              >
                {fLbl}
              </button>
            ))}
          </div>

          {framing === 'full' && (
            <button
              type="button"
              onClick={() => setShowGuides((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] rounded-lg border cursor-pointer whitespace-nowrap transition-colors ${
                showGuides
                  ? 'border-sky-600/45 dark:border-sky-500/50 bg-sky-500/15 text-sky-900 dark:text-sky-200'
                  : 'border-md-outline-variant bg-md-surface-container text-md-on-surface-variant hover:text-md-on-surface'
              }`}
            >
              <Ruler className="w-3.5 h-3.5" />
              Guías (~{headUnits} cab.)
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportTurnaroundPng}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-md-outline-variant bg-md-surface-container hover:bg-md-surface-high text-md-on-surface flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Turnaround PNG
          </button>
          <button
            type="button"
            onClick={handleExportFullModelSheetPng}
            className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-md-primary hover:brightness-110 text-md-on-primary flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="Exporta una ficha de estudio en fondo blanco"
          >
            <Download className="w-3.5 h-3.5" />
            Ficha completa PNG
          </button>
        </div>
      </div>

      {/* 1. Turnaround Pose 0 with Pixel-Accurate Layer-Derived Guides */}
      <section className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-md-on-surface">
            Turnaround Pose 0
          </h2>
          <span className="text-[11px] text-md-on-surface-variant font-mono tabular-nums">
            {availableAngles.map((a) => HEAD_ANGLE_LABELS[a]).join(' · ')}
          </span>
        </div>

        <div className="rounded-xl border border-md-outline-variant bg-md-surface-container p-3 overflow-x-auto studio-scroll">
          <div
            className="grid gap-3 min-w-max sm:min-w-0"
            style={{
              gridTemplateColumns: `repeat(${Math.min(Math.max(availableAngles.length, 1), 5)}, minmax(140px, 1fr))`,
            }}
          >
            {availableAngles.map((angOpt, idx) => {
              const posePatch = selectedPose
                ? bodyPoseToExpressionPatch(selectedPose, caps, bundle.rigDefinition, angOpt)
                : {};
              const viewExpr: ExpressionState = {
                ...neutralExpr,
                ...posePatch,
                ang: angOpt,
                yaw: 0,
                pitch: 0,
                bodyTurn: 0,
              };
              return (
                <button
                  key={angOpt}
                  type="button"
                  onClick={() =>
                    onSelectPatch({
                      ...posePatch,
                      ang: angOpt,
                      yaw: 0,
                      pitch: 0,
                      bodyTurn: 0,
                    })
                  }
                  className="group flex flex-col items-stretch rounded-lg overflow-hidden hover:bg-md-surface-high transition-colors cursor-pointer text-left"
                  title="Abrir esta vista en Estudio"
                >
                  <div className="aspect-[3/4] w-full flex items-center justify-center p-2">
                    <MiniCanvas
                      bundle={bundle}
                      profile={profile}
                      expr={viewExpr}
                      crop={turnCrop}
                      maxSize={300}
                      guides={showGuides && framing === 'full' ? guides : undefined}
                      showGuideLabels={idx === 0}
                    />
                  </div>
                  <div className="px-2 py-1.5 text-center border-t border-md-outline-variant">
                    <span className="text-xs font-medium text-md-on-surface group-hover:text-md-primary">
                      {HEAD_ANGLE_LABELS[angOpt]}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. Eye Construction Detail + Extracted Character Palette */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Eye Detail Card */}
        <section className="lg:col-span-6 bg-md-surface-container border border-md-outline-variant rounded-xl p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-md-on-surface">
                Detalle de ojo
              </h2>
              <p className="text-[11px] text-md-on-surface-variant">
                Referencia de dibujo e iris/párpados ({HEAD_ANGLE_LABELS[primaryAng]}).
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <div className="flex items-center gap-0.5 p-0.5 bg-md-surface-lowest border border-md-outline-variant rounded-lg">
                {(['Left', 'Right'] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => setEyeSide(side)}
                    className={`px-2 py-1 text-[11px] rounded-md cursor-pointer whitespace-nowrap ${
                      eyeSide === side
                        ? 'bg-md-secondary-container text-md-on-secondary-container font-medium'
                        : 'text-md-on-surface-variant hover:text-md-on-surface'
                    }`}
                  >
                    {side === 'Left' ? 'Izquierdo' : 'Derecho'}
                  </button>
                ))}
              </div>
              <select
                value={selectedEyeState}
                onChange={(e) => setSelectedEyeState(e.target.value as EyeState)}
                className="px-2 py-1 text-[11px] bg-md-surface-lowest border border-md-outline-variant rounded-lg text-md-on-surface"
              >
                {eyeOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_150px] gap-3 flex-1">
            <div className="relative stage-checker rounded-lg border border-md-outline-variant flex items-center justify-center p-4 min-h-[180px]">
              <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-sky-500/25 dark:border-sky-400/20" />
              <div className="pointer-events-none absolute inset-y-0 left-1/2 border-l border-sky-500/25 dark:border-sky-400/20" />
              <MiniCanvas
                bundle={bundle}
                profile={profile}
                expr={{
                  ...safeBaseExpr,
                  eyeR: selectedEyeState,
                  eyeL: selectedEyeState,
                }}
                crop={eyeDetailCrop}
                maxSize={220}
              />
            </div>

            <div className="flex sm:flex-col gap-2">
              {eyeStatesPreview.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setSelectedEyeState(st)}
                  className={`flex-1 flex items-center gap-2 px-2 py-1.5 rounded-lg border text-left cursor-pointer transition-colors min-w-0 ${
                    selectedEyeState === st
                      ? 'border-md-primary bg-md-secondary-container text-md-on-secondary-container'
                      : 'border-md-outline-variant bg-md-surface-lowest hover:bg-md-surface-high text-md-on-surface'
                  }`}
                >
                  <div className="w-10 h-8 shrink-0 flex items-center justify-center overflow-hidden">
                    <MiniCanvas
                      bundle={bundle}
                      profile={profile}
                      expr={{ ...safeBaseExpr, eyeR: st, eyeL: st }}
                      crop={eyeDetailCrop}
                      maxSize={56}
                    />
                  </div>
                  <span className="text-[11px] truncate">{st}</span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Extracted Color Palette Card */}
        <section className="lg:col-span-6 bg-md-surface-container border border-md-outline-variant rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-md-on-surface">
                Paleta de color
              </h2>
              <p className="text-[11px] text-md-on-surface-variant">
                Extraída de {HEAD_ANGLE_LABELS[primaryAng]}. Clic en una muestra para copiar HEX.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 flex-1">
            {palette.map((sw) => {
              const copied = copiedHex === sw.hex;
              return (
                <button
                  key={sw.hex}
                  type="button"
                  onClick={() => handleCopyHex(sw.hex)}
                  className="group flex flex-col rounded-lg border border-md-outline-variant hover:border-md-outline bg-md-surface-lowest overflow-hidden text-left cursor-pointer transition-colors"
                >
                  <div
                    className="h-14 w-full border-b border-md-outline-variant"
                    style={{ backgroundColor: sw.hex }}
                  />
                  <div className="px-2 py-1.5 space-y-0.5">
                    <div className="flex items-center justify-between gap-1 text-[11px] font-mono tabular-nums text-md-on-surface">
                      <span>{sw.hex}</span>
                      {copied ? (
                        <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 text-md-on-surface-variant opacity-0 group-hover:opacity-100 shrink-0 transition-opacity" />
                      )}
                    </div>
                    <div className="text-[10px] text-md-on-surface-variant truncate tabular-nums">
                      {sw.label}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* 3. Basic Expressions Strip */}
      {keyExpressions.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-sm font-semibold text-md-on-surface">
            Expresiones básicas
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {keyExpressions.map((item) => {
              const exprPatch = gestureToExpressionPatch(
                item,
                caps,
                primaryAng,
                bundle.rigDefinition
              );
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpenLibraryItemInStudio(item)}
                  className="group flex flex-col bg-md-surface-container border border-md-outline-variant hover:border-md-primary/60 rounded-xl overflow-hidden text-left cursor-pointer transition-colors"
                >
                  <div className="stage-checker aspect-square flex items-center justify-center p-2">
                    <MiniCanvas
                      bundle={bundle}
                      profile={profile}
                      expr={{ ...safeBaseExpr, ...exprPatch, ang: primaryAng }}
                      crop={dynamicViews.face}
                      maxSize={150}
                    />
                  </div>
                  <div className="px-2.5 py-2 border-t border-md-outline-variant">
                    <div className="text-xs font-medium text-md-on-surface group-hover:text-md-primary truncate">
                      {item.name}
                    </div>
                    <div className="text-[10px] text-md-on-surface-variant truncate">{item.category}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* 4. Most Visually Distinct Mouths */}
      {distinctMouths.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-md-on-surface">
              Bocas más distintas entre sí
            </h2>
            <span className="text-[11px] text-md-on-surface-variant">
              Selección automática por mayor contraste visual
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {distinctMouths.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => onSelectPatch({ ang: primaryAng, mouthMode: 'rest', rest: m })}
                className="group flex flex-col bg-md-surface-container border border-md-outline-variant hover:border-md-primary/60 rounded-xl overflow-hidden text-left cursor-pointer transition-colors"
              >
                <div className="stage-checker aspect-[4/3] flex items-center justify-center p-1.5">
                  <MiniCanvas
                    bundle={bundle}
                    profile={profile}
                    expr={{ ...safeBaseExpr, mouthMode: 'rest', rest: m }}
                    crop={mouthCrop}
                    maxSize={150}
                  />
                </div>
                <div className="px-2.5 py-1.5 border-t border-md-outline-variant text-xs font-medium text-md-on-surface group-hover:text-md-primary truncate">
                  {formatMouthLabel(m)}
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Quiet Studio Footer */}
      <div className="pt-3 border-t border-md-outline-variant flex flex-wrap items-center justify-between gap-3 text-xs text-md-on-surface-variant">
        <span className="font-mono text-[11px] text-md-on-surface-variant tabular-nums">
          {bundle.canvasWidth}×{bundle.canvasHeight}px · {caps.customSlots.length} custom slots · {armRulesCount} reglas de brazo · ~{headUnits} cabezas
        </span>
        {onOpenMontaje && (
          <button
            type="button"
            onClick={onOpenMontaje}
            className="text-xs font-medium text-md-primary hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
          >
            Completar vistas o capas en Montaje →
          </button>
        )}
      </div>
    </div>
  );
}
