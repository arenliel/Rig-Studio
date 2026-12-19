# Handoff Técnico — Aren Rig Studio

Documento único de traspaso técnico para que cualquier agente o desarrollador pueda retomar el proyecto con contexto completo de los cambios implementados, el porqué de cada decisión, los bugs resueltos, las invariantes críticas y los pendientes prioritarios.

- **Proyecto:** `Aren Rig Studio` (`metadata.json` renombrado por el usuario desde `Remix Aren Rig Studio`)
- **Repositorio de referencia:** `https://github.com/arenliel/Rig-Studio`
- **Entorno / Stack:** React + Vite + TypeScript + Tailwind CSS, servidor Express + Vite en `server.ts` (puerto `3000`, `tsx server.ts`).
- **Commit sugerido para estos cambios:** `feat: deterministic arm rules, hierarchical Forearm editor, PSD discovery fixes, and Studio AI assistant`

---

## 1. Arquitectura y Reglas Deterministas Vigentes

### 1.1 Reglas deterministas de brazos por vista
Las poses por defecto (`buildDefaultBodyPoses` / `pose_idle_neutral` en `src/rig/armResolver.ts`) y el filtrado de poses (`filterArmPosesForView`) siguen tres reglas base:
1. **Vista Frontal (`fr`):** ambos brazos (`armR` y `armL`) arrancan en **`Under`** (detrás del torso).
2. **Vista 3/4 (`q3`):** brazo cercano (`armL`) en **`Over`** (delante del torso) y brazo lejano (`armR`) en **`Under`** (detrás del torso).
3. **Vista 3/4 Trasera (`back34`):** relación inversa respecto a `q3`.

### 1.2 Jerarquía de edición de brazos (`Upper-Arm` padre → `Forearm` hijo)
- En Studio, la configuración de **qué `Forearm` va sobre (`F>U`) o debajo (`U>F`) del `Upper-Arm`** vive en el Outliner bajo cada brazo (`armRight` / `armLeft`), agrupada por ángulo `Upper-Arm` → poses `Forearm`.
- La pestaña **Poses Clave** (`PoseInspector`) queda dedicada a edición precisa de transformaciones, con selector **`Upper-Arm (Padre)` | `Forearm (Hijo)`** cuando la pose es articulada (`isSplit`).
- Las transformaciones estáticas del `Forearm` se guardan por vista en:
  `rigDefinition.armRigConfig.forearmLinksByView[ang][foreKey]`
- En el renderer (`drawForearmSegment` en `src/rig/renderer.ts`), esas transformaciones se aplican dentro de `ctx.save()` **después** de la matriz del `Upper-Arm`, por lo que cualquier rotación/traslación/escala del padre arrastra al hijo en **Studio, Guías de Personaje, Simulaciones y Director de Escenas**.

---

## 2. Resumen de Cambios Implementados (y por qué)

### Descubrimiento PSD e importación
- **`src/rig/nomenclature.ts`** (`scanEyeFolder`):
  - Rescata sub-variantes anidadas dentro de carpetas contenedoras `Closed/` (ej. `Closed/Softly-Closed`, `Closed/Tight-Closed`) cuando el segmento hijo tiene `classifyEyeChildRole(subName) === 'other'`.
  - Ajustó el match directo plano para `layers[0].path.endsWith('/' + stateName)`.
  - Mantiene correcciones previas: exclusión de `Upper-Closed` de `isClosedEyeStateName()`, soporte `Fore-Arm`/`Upper-Arm` con guiones, agrupación `ext:` para evitar apilamiento de múltiples brazos hermanos y omisión de overlay `Body/*-Hand/*` si no existe `Hands/`.
- **`src/rig/psdImporter.ts`** (`compactMatch`):
  - Normaliza mayúsculas, guiones, guiones bajos y espacios al validar `expectedEyes` en el reporte de disponibilidad del PSD, evitando falsos negativos como `softly closed` / `tight closed`.
- **`src/types/rig.ts`**:
  - Amplió `ArmForearmLinkRule` con campos opcionales de transformación hija: `offsetX`, `offsetY`, `rotDeg`, `scaleX`, `scaleY`.
  - Añadió `availableViews?: CharacterView[]` a `DiscoveredArmPose`.
- **`src/rig/rigLoader.ts`** (`discoverUnifiedArmPoses`):
  - Importó `CharacterView`.
  - Rastrea las raíces por vista (`Body`=`shared`, `Frt/Body`=`fr`, `Aren/Body`=`q3`, `Prof/Body`=`profile`, `Back34/Body`=`back34`, `Back0/Body`=`back0`) para emitir `availableViews` en poses exclusivas de vista.
  - Descarta nodos sin dimensiones reales (`asset.w <= 0 || asset.h <= 0`).

### Resolución de brazos y renderizado
- **`src/rig/armResolver.ts`**:
  - **`extractForearmRuleKey`**: corregida la colisión crítica entre lados/pases. Antes quitaba `Left-`/`Right-` y la ruta padre (colisionando `Left-Over`, `Left-Under`, `Right-Over`, `Right-Under` en la clave `'Resting-Down'`). Ahora conserva la ruta normalizada quitando únicamente el prefijo de vista (`Q3|FR|Front|Profile|Back34|Back0|Shared|Body-Shared`), o `split:${passToken}|${cleanFore}` cuando falta `forearmPath`.
  - **`filterArmPosesForView`**: filtra por `pose.availableViews` **y** por el pase determinista de la vista (`passFilter`).
  - **`resolveForearmLinkRule`**: devuelve también `offsetX`, `offsetY`, `rotDeg`, `scaleX`, `scaleY` (defaults `0, 0, 0, 1, 1`).
  - **`buildDefaultBodyPoses`**: `pose_idle_neutral` aplica `fr` = ambos `Under`; `q3` = `armR` `Under` / `armL` `Over`.
- **`src/rig/renderer.ts`** (`drawForearmSegment`):
  - Aplica `linkTransform.offsetX/offsetY`, `linkTransform.rotDeg`, `linkTransform.scaleX/scaleY` y `linkTransform.elbowPivotNorm` como hijo real del `Upper-Arm`.
  - Separa la calibración estática `linkTransform.rotDeg` del clamp dinámico del codo (`elbowRot = linkTransform.rotDeg + clampForearmRotation(dynamicElbowRot, armRule)`) para que los sliders estáticos cubran `-180°..+180°` sin afectar los límites de animación.

### Studio UI (Outliner, Inspector y Pose Neutral)
- **`src/App.tsx`**:
  - Añadió `applyNeutralPoseForView(prev, targetBundle, targetAng?)` y la conectó en restauración inicial, cambio de personaje, `onImportComplete`, `onUpdateBundleAndDef` y botones principales de cambio de vista en Studio (deliberadamente **no** en `applyViewOverrideAndRebuild`, para no resetear la pose activa al editar reglas).
  - Añadió árbol jerárquico de brazos en el Outliner (`expandedArms`, `expandedUpperAngles`, `armEditTarget`):
    - Nivel 1: ángulos `Upper-Arm` agrupados por `upperArmPath`.
    - Nivel 2: poses `Forearm` (al hacer clic selecciona `armEditTarget: 'forearm'` y activa la pose en lienzo) + toggle **`F>U` ⇄ `U>F`** que escribe `forearmLinksByView[expr.ang][foreKey].elbowOrder`.
  - Añadió pestaña **`IA Estudio`** (`InspectorTab = 'ai'`, grid de 4 columnas cuando no está activo `sceneGestureSession`) que monta `<StudioAiAssistant />`.
  - Pasa `armEditTarget` y `onArmEditTargetChange` a `<PoseInspector />`.
  - Mantiene las sombras separadas (`torsoShadow`, `neckShadow`, `foreheadShadow`) anidadas bajo su componente padre (`expandedShadows`).
- **`src/components/PoseInspector.tsx`**:
  - Props opcionales `armEditTarget?: 'upper' | 'forearm'` y `onArmEditTargetChange`.
  - Selector segmentado **`Upper-Arm (Padre)` | `Forearm (Hijo)`** visible cuando `activeArmPoseInfo?.isSplit`.
  - Controles por vista para `Forearm (Hijo)` guardados en `forearmLinksByView[ang][triggerKey]`: `ΔX (-200..200 px)`, `ΔY (-200..200 px)`, `Rotación (-180..180°)`, `Escala Horizontal/Vertical (50..150%)`, `Pivote Codo X%/Y%` y botón `Restaurar Forearm`.
  - Oculta `Pivot9` y sliders de `Upper-Arm` mientras `armEditTarget === 'forearm'` para evitar ambigüedad.

### IA de Estudio y Contexto de IA para Escenas
- **`server.ts`**:
  - Nuevo endpoint **`POST /api/studio/ai-assist`** que reutiliza el mismo SDK `@google/genai`, variable `GEMINI_API_KEY`, modelo **`gemini-4-hydrogen`**, `store: false` y `generation_config: { thinking_level: 'low' }` que **`POST /api/scene/direct`**. Están separados únicamente para aislar sus esquemas JSON (no hay duplicación de credenciales ni de modelo).
  - Dos modos con salida JSON estricta:
    - `audit`: valida contra assets reales (`armPoses*`, `availableUpperArms*`, `hands*`) respetando las 3 reglas deterministas de brazos y devuelve `{ summary, warnings, forearmSuggestions, rescuedFindings }`.
    - `generate_expressions`: combina únicamente `eyeStates`, `browStates`, `restingMouths`, `mouthCharts` y `reactions` reales en 3–6 expresiones.
  - Propaga errores HTTP reales (`503`, `403`, `429`, `500`) sin fallbacks falsos.
- **`src/components/StudioAiAssistant.tsx`** (archivo nuevo):
  - Pestañas **Auditar Rig** y **Crear Expresiones**.
  - Canoniza `forearmKey` de las sugerencias usando `extractForearmRuleKey(matchedPose.forearmPath, matchedPose.id)` y verifica `upperArmPath` contra las listas reales antes de permitir aplicar (**Aplicar** / **Aplicar todas**).
  - Permite **Probar en lienzo** y añadir expresiones a **Biblioteca** / **Agregar todas**.
  - Usa los tipos reales de `RigCapabilities` (`caps.reactions`, `caps.handsRight/Left: string[]`, detección de lágrimas escaneando claves de `bundle.nodes`, mapeo `0|1|2` → `TearLevel`).
- **`src/rig/sceneSchema.ts`** (`buildAiContextPackage`):
  - Exporta `forearmLinksByView` / `forearmLinks` dentro de `armDepthRulesSummary` (incluyendo `upperArmPath`, `elbowOrder` y transformaciones hijas no-default).
  - Incluye `availableViews` en las poses de brazo sanitizadas.
  - Documenta explícitamente las 3 reglas deterministas en `rules`.
- **`metadata.json`**:

---

## 3. Bugs Diagnosticados y Resueltos

| Síntoma | Causa raíz | Solución |
| --- | --- | --- |
| `Softly-Closed` / `Tight-Closed` reportados como faltantes al importar `.PSD` | Estaban anidados dentro de `Closed/` y el reporte comparaba nombres de forma rígida | `scanEyeFolder` rescata sub-variantes dentro de `Closed/`; `compactMatch` normaliza en `psdImporter.ts` |
| Vista `Frontal 0` iniciaba con brazo izquierdo en `Over` | No se aplicaba la pose neutral por vista en importación, restauración ni cambio de vista | `applyNeutralPoseForView` conectado a los puntos de entrada de vista/rig |
| Cambiar `Resting-Down` en brazo cercano (`3/4` o `Frontal 0`) afectaba/desaparecía el lado opuesto | `extractForearmRuleKey` eliminaba `Left-`/`Right-` y el pase (`Over`/`Under`), colisionando claves en `forearmLinksByView` | Clave completa normalizada sin prefijo de vista + canonización en `StudioAiAssistant` |
| `Pieza completa (Over)` mostraba poses de otras vistas (ej. `90°`/`135°`) | `discoverUnifiedArmPoses` no registraba `availableViews` ni filtraba capas con `w/h <= 0` | Emisión de `availableViews`, descarte de capas vacías y filtro en `filterArmPosesForView` (nota: `PRO_ARM_LABELS` no inventa capas; si aún aparecen tras reimportar, existen físicamente en `Shared/Arm-*-Over/` del `.PSD`) |
| Auditoría de colisiones en otros componentes | Verificación completa de ojos, cejas, lágrimas, manos, bocas, sombras, `parentHierarchyByView` y `zOverrides` | **Sin colisión:** todos ya están separados por vista y/o lado. Solo `extractForearmRuleKey` tenía el bug |

---

## 4. Estado de Verificación y Repositorio

- **Compilación y tipos:** `compile_applet` y `lint_applet` (`tsc --noEmit`) finalizaron ambos en **EXIT 0**, sin errores pendientes.
- **Git local:** no hay carpeta `.git` en el workspace. `.gitignore` excluye `node_modules/`, `build/`, `dist/`, `coverage/`, `.DS_Store`, `*.log`, `.env*` (`!.env.example`).
- **Nota de exportación ZIP a GitHub:** al descomprimir sobre el repositorio original (`https://github.com/arenliel/Rig-Studio`), revisar si se desea excluir la carpeta interna `.aistudio/` y adjuntos temporales en `public/assets/aistudio/` antes del `git push`.
- **Variables de entorno:** no hay claves embebidas; los endpoints de IA requieren `GEMINI_API_KEY` en el entorno del servidor (ver `.env.example`).

---

## 5. Pendientes Prioritarios (Próximos Pasos)

1. **Explotar todos los `mouthCharts` descubiertos al generar Escenas (diagnóstico ya confirmado):**
   - *Por qué hoy solo usa unos pocos:*
     1. Los `DEFAULT_GESTURES` en `src/rig/sceneDirector.ts` fijan únicamente 5 charts (`Neutral`, `Smirk`, `Angry`, `Disgust`, `Clenched`).
     2. `buildAiContextPackage` (`src/rig/sceneSchema.ts`) pasa `rigCapabilities.mouthCharts` y permite `overrides.mouthChart`, pero `gestureCatalog` **no expone** el `defaultMouthChart` de cada gesto y ni `rules` ni el system prompt de `POST /api/scene/direct` (`server.ts`) instruyen a la IA a diversificar usando todos los charts disponibles.
     3. `autoDirectSceneFromTranscript` (`src/rig/sceneDirector.ts`) solo elige entre pocos `gestureId` fijos y nunca asigna `overrides.mouthChart`.
     4. *Recordatorio de runtime:* `evaluateSceneFrame()` renderiza `Resting-Mouth` cuando el fonema es `X` (silencio), así que `mouthCharts` solo se ven durante fonemas activos `A–H`.
   - *Qué tocar:* `src/rig/sceneSchema.ts` (exponer `defaultMouthChart` en `gestureCatalog` y añadir regla explícita), `server.ts` (instruir uso de `overrides.mouthChart` en `/api/scene/direct`) y `src/rig/sceneDirector.ts` (asignar `overrides.mouthChart` real según emoción/intensidad en el autodirector).
2. **QA manual en vivo con el `.PSD` real del usuario:**
   - Reimportar el `.PSD` y confirmar que `Softly-Closed` y `Tight-Closed` ya aparecen descubiertos y sin falsas alertas.
   - Confirmar que `Frontal 0` arranca con ambos brazos `Under` y `3/4` con cercano `Over` / lejano `Under`.
   - Verificar árbol jerárquico `Upper-Arm → Forearm`, toggles `F>U`/`U>F` y sliders `Forearm (Hijo)` en Studio, Guías de Personaje, Simulaciones y Escenas.
   - Si tras reimportar siguen saliendo `90°`/`135°` en `Frontal 0`, inspeccionar `Shared/Arm-*-Over/` dentro del `.PSD`.
   - Probar `IA Estudio` (`Auditar Rig` y `Crear Expresiones`) con `GEMINI_API_KEY` configurada.
3. **Refactor menor opcional en `server.ts`:**
   - Extraer un helper compartido para instanciar `GoogleGenAI` y mapear errores HTTP entre `/api/scene/direct` y `/api/studio/ai-assist` (actualmente ya comparten key, SDK y modelo `gemini-4-hydrogen`).

---

## 6. Invariantes que un Agente Futuro NO Debe Romper

- **No** quitar `Left-`/`Right-` ni el pase (`Over`/`Under`) de `extractForearmRuleKey`.
- **No** llamar `applyNeutralPoseForView` dentro de `applyViewOverrideAndRebuild` (sobrescribiría la pose que el usuario está editando).
- **No** aplicar el clamp dinámico de codo encima de la calibración estática `linkTransform.rotDeg` de forma que bloquee el rango `-180°..+180°`.
- **No** exponer API keys ni llamar modelos LLM desde el frontend; mantener las llamadas tras rutas `/api/*`.
- **No** mezclar poses entre vistas: preservar el filtrado por `availableViews` y mantener compatibilidad con rigs `aren_legacy` y `flexible_standard`.
