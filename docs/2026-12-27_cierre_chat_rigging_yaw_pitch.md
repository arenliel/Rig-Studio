# Cierre técnico — Rigging Yaw/Pitch, pivotes, escorzo y brazos en 3/4

**Fecha de cierre:** 2026-12-27  
**Verificación final de suite:** `compile_applet` OK · `lint_applet` (`tsc --noEmit`) OK · `npm test` **234/234** pruebas en verde.  
**Criterio de rigor:** Todo lo descrito abajo fue verificado directamente contra el estado actual de los archivos en disco. Los puntos provenientes de turnos previos que no pueden confirmarse de forma exacta en código se marcan como **`[NO VERIFICADO]`**.

---

## 1. Alcance y resumen ejecutivo

Este documento cierra el ciclo completo de revisión y unificación del rigging de cabeza y cuerpo en vistas frontal (`fr`) y 3/4 (`q3`):

1. **Diagnóstico de 6 puntos sobre edición unificada Yaw/Pitch** (grupos anatómicos, visibilidad por eje y controles en `UnifiedGroupsInspector` / `PoseInspector`).
2. **Auditoría contra guía de convenciones de rigging 2D** (pivote en borde opuesto al giro, compresiones de escorzo, jerarquía de `mole`/`sideHair`, pivotes neutros anatómicos, enmascarado de `foreheadShadow` y convención 3/4 = lado izquierdo del personaje).
3. **Importación `.psd` de brazos sin lado (`Arm-Under` / `Arm-Over`)** y regla de espejado en `3/4` y `back34` (**Opción A**: lado `far` siempre en `Behind`).
4. **Tareas 1–4 de cierre**:
   - **Tarea 1**: El escalado grupal de `headBase` ya no sobrescribe `pivot9`.
   - **Tarea 2**: Auditoría `grep` de `pivot9` en `studioGroups.ts`, `components/` y `studioEditHelpers.ts` sin otras sobrescrituras forzadas.
   - **Tarea 3**: Coherencia en auto-rig (`nearBrow` y `farBrow` amortiguadas al **`0.8`**; `nose` en Yaw unificada a `scaleX: 1` y `pivot9: 'top-center'`).
   - **Tarea 4**: Medición pura de Pitch (sin modificar coeficientes) para `headBase`, orejas, ojos y cejas en `fr` y `q3`.

---

## 2. Fixes aplicados (verificados en archivos actuales)

| Área | Archivo | Qué fallaba / riesgo | Solución final verificada en disco |
| :--- | :--- | :--- | :--- |
| Edición unificada Yaw/Pitch | `src/rig/studioGroups.ts` (`resolveStudioGroups`, `getVisibleControlsForAxis`, `FACE_REACTION_SLOTS`, `getGroupEditableSlots`) | Controles mezclaban ejes perpendiculares y reacciones faciales dentro de la compresión del grupo `face`. | Los 7 grupos canónicos resuelven controles visibles por eje/extremo. `FACE_REACTION_SLOTS` excluye reacciones de la edición grupal de `face`. |
| UI unificada de grupos | `src/components/UnifiedGroupsInspector.tsx`, `src/components/PoseInspector.tsx` | `[NO VERIFICADO]` detalle exacto de los 6 puntos previos del formulario `ask_question` que dio origen al overhaul; sí se verifica la integración actual de `resolveStudioGroups` y `getVisibleControlsForAxis`. | Ambos inspectores consumen `resolveStudioGroups`; `UnifiedGroupsInspector` filtra sliders visibles según eje y extremo (`getVisibleControlsForAxis`). |
| Protección facial en compresión grupal | `src/rig/studioGroups.ts` (líneas ~1245–1255) | Comprimir el grupo `face` podía deformar en exceso nariz/boca o subcomprimir el ojo lejano. | Pesos `faceScaleWeight`: `nose = 0.25`, `faceGroup = 0.35`, `farEye`/`farBrow` en Yaw = `1.25`, resto = `1.0`. La contracción posicional (`actualPosF`) respecto al ancla común sigue siendo uniforme. |
| Conservación de pivote en `headBase` (**Tarea 1**) | `src/rig/studioGroups.ts` (líneas ~1260–1278) | Al escalar el grupo `headBase`, se forzaba `updated.pivot9 = 'bottom-center'` tanto en Yaw como en Pitch, pisando pivotes calibrados. | Se eliminaron las asignaciones forzadas. Solo asigna pivote de respaldo si `!cur.pivot9` (`'middle-left'`/`'middle-right'`/`'bottom-center'` en Yaw; `'middle-center'` en Pitch). Verificado con test en `src/rig/__tests__/unifiedYawPitch.test.ts`. |
| Coherencia auto-rig de cejas y nariz (**Tarea 3**) | `src/rig/rigSuggestions.ts` (líneas ~871–885, ~952–969) | `farBrow` amortiguaba al `0.8` mientras `nearBrow` usaba `1.0`; la nariz en Yaw tenía comportamiento asimétrico/ensanchamiento en `q3 -1`. | `nose` en Yaw unificada a `scaleX: 1` y `pivot9: 'top-center'` en ambas vistas y extremos. Tanto `farBrow` como `nearBrow` usan `round2(1 + (eyeT.scaleX - 1) * 0.8)`. Verificado con test en `src/rig/__tests__/studioFixes.test.ts`. |
| Coeficientes de escorzo y desplazamiento | `src/rig/rigSuggestions.ts` | Desalineación entre desplazamientos y compresiones recomendadas para `backHair`, `headBase`, `middleLock`, `nearEar`, `mole`, sombras y mechones laterales. | `backHairCompressFactor: 0`, `headBaseCompressFactor: 0.75`, `middleLockCompressFactor: 0.65`, `nearEarCompressFactor: 0.95`, `torsoShadowShiftZ: 0.12`, `earCompressFactor: 0.9` en Pitch. `mole`: `0.52` (Yaw) / `0.48` (Pitch). `neckShadow` Pitch `scaleY` `0.88`/`1.08`; `foreheadShadow` Pitch `scaleY` `0.90`/`1.06`. `sideHairLeft`/`sideHairRight` en `q3`: `0.16`/`0.35` (izq./cercano) y `0.08`/`0.55` (der./lejano). |
| Jerarquía padre-hijo | `src/rig/parentHierarchy.ts` (líneas ~81–87, ~121–122) | `mole` heredaba de `faceGroup` en lugar de la estructura ósea facial. | `mole.parentSlotId = 'headBase'`; `sideHairRight` y `sideHairLeft` mantienen `parentSlotId = 'frontHair'`. |
| Pivotes neutros anatómicos | `src/rig/defaultProfiles.ts` (`neutralHeadMap`, `neutralBodyMap`, líneas ~195–230) | Pivotes neutros genéricos (`middle-center`) en piezas con borde de anclaje definido. | `headBase`, `neck`, `backHair`, `torso`, `torsoShadow`, `neckBody`, `shirtBack` = `bottom-center`; `frontHair`, `nose`, `foreheadShadow`, `neckShadow`, `legs` = `top-center`; `farEar` = `middle-right`; `nearEar` = `middle-left`; `armRight` = `top-right`; `armLeft` = `top-left`. |
| Enmascarado de `foreheadShadow` | `src/rig/renderer.ts` (línea ~2888) | `foreheadShadow` podía salirse del contorno craneal durante giros. | Integrado en `bundle.rigDefinition?.clipToHeadBase?.foreheadShadow ?? true` (por defecto activo). |
| Acoplamiento `.psd` de brazos sin lado + aviso UI | `src/rig/nomenclature.ts` (`inferredSideNotes`), `src/components/PsdImporterView.tsx` (líneas ~2126–2133) | `Arm-Under` / `Arm-Over` (y `Hands`) sin lado explícito podían tratarse de forma inconexa. | Se infiere un lado unificado y se reporta en `inferredSideNotes`, mostrado en `PsdImporterView.tsx` cuando hay notas. |
| Espejado de brazos en vistas anguladas (`q3` y `back34`) | `src/rig/rigLoader.ts` (`mirrorAngledViewArms`, líneas ~1869–2021) | En 3/4 faltaba el brazo opuesto cuando el `.psd` solo traía un lado en `/shared`. | `mirrorAngledViewArms('q3', 'Aren', 'Right')` y `mirrorAngledViewArms('back34', 'Back34', 'Left')`: **Opción A** fuerza todo brazo espejado hacia el lado `far` a quedar en `Behind` (`Under` torso), respetando `viewOverrides` y sin mutar `Body/` compartido. |
| Medición de Pitch (**Tarea 4**) | `src/rig/__tests__/studioFixes.test.ts` | Sin datos numéricos impresos para evaluar el deslizamiento de orejas y cejas en Pitch. | Test `Task 4 (measure only)` agregado sin modificar ningún coeficiente. |

---

## 3. Decisiones, filosofía y lógicas aplicadas

- **Convención Pitch conservada**: `-1` = cabeza arriba / atrás (`dy` negativo en `headBase` y ojos/cejas, positivo en orejas); `+1` = cabeza abajo / adelante.
- **Pivote en el borde opuesto al giro**: Cada elemento que gira mantiene su pivote anclado en el lado contrario hacia donde avanza, deformándose el borde opuesto para crear ilusión de escorzo. Las piezas centrales (`nose`, `foreheadShadow`, `neckShadow`) anclan en eje central (`top-center`).
- **El pivote pertenece al rig**: Ninguna herramienta de edición grupal sobrescribe en silencio un `pivot9` ya configurado.
- **Convención de 3/4**: Por defecto en `q3` se observa el **lado izquierdo anatómico** del personaje (`sideHairLeft` es cercano, `sideHairRight` es lejano; el lado `far` espejado es `Right`). En `back34`, el lado `far` espejado es `Left`.
- **Regla Opción A para brazos espejados**: `Arm-Under` y `Arm-Over` representan el mismo brazo; al espejar hacia el lado `far`, el brazo va siempre en `Behind` (detrás del torso).
- **Cejas y nariz simétricas en Yaw**: Amortiguación uniforme **`0.8`** para ambas cejas (`farBrow` y `nearBrow`) respecto al `scaleX` de su ojo; nariz centrada en `top-center` con `scaleX: 1` (sin ensanchamiento en `q3 -1`).
- **`backHair`**: Prioriza desplazamiento puro (`backHairCompressFactor: 0`), conservando soporte manual de compresión en caso de que el rigger desee ajustarla.
- **Orejas en Pitch**: Se mantiene la compresión existente (`earCompressFactor: 0.9`).
- **Capa (`cloak`)**: Comportamiento estándar/básico de contramovimiento suave (`cloakShiftFracW: 0.03` en Yaw; `dx = shoulderShiftX * 0.55`, `dy = shoulderDropY * 0.5`, `scaleY = 0.96/0.98`, `pivot9 = 'top-center'` en Pitch).
- **`faceHair` (barba al mentón)**: Se mantiene su lógica actual sin cambios adicionales `[NO VERIFICADO]` el detalle exacto de sus coeficientes específicos en esta auditoría final.
- **Nota histórica de Tarea 3**: La asimetría real de cejas en `rigSuggestions.ts` estaba **entre `farBrow` (`0.8`) y `nearBrow` (`1.0`)**, no entre `+1` y `-1`. Al fijar ambas en `0.8`, los dos extremos y ambas cejas quedan simétricos.

---

## 4. Auditoría `pivot9` (Tarea 2)

Resultado de `grep -rnIE 'pivot9\s*[:=]' src/rig/studioGroups.ts src/components/ src/rig/studioEditHelpers.ts`:

- **Únicas sobrescrituras forzadas encontradas y corregidas (Tarea 1)**:
  - `src/rig/studioGroups.ts:1262` (Yaw `headBase`) — ahora dentro de `if (!cur.pivot9)`.
  - `src/rig/studioGroups.ts:1277` (Pitch `headBase`) — ahora dentro de `if (!cur.pivot9)`.
- **Respaldos neutros legítimos (sin cambios)**:
  - `src/rig/studioGroups.ts:778, 925, 1543, 1573, 1602, 1684, 1710, 1736`: fallback `customDef?.defaultPivot9 || 'middle-center'` para slots personalizados sin keyframe guardado.
  - `src/components/PoseInspector.tsx:457`: mismo fallback para slots personalizados.
- **Espejado horizontal explícito (sin cambios)**:
  - `src/rig/studioEditHelpers.ts:249, 303`: usa `mirrorPivotHorizontal(src.pivot9)` únicamente en operaciones de espejo sobre eje horizontal.

---

## 5. Medición de Pitch (Tarea 4 — sin cambios de coeficientes)

Coeficientes actuales sin modificar en `src/rig/rigSuggestions.ts`:
- `headBaseShiftZ: 0.14`
- `earShiftZ: 0.44`
- `eyeBrowShiftZ: 0.62`
- Cejas: `eyeBrowShiftZ * 1.12` (`0.6944`, +12%)

Valores exactos impresos por `Task 4 (measure only)` sobre `buildTestBundle()` (en px; `rel = slot.dy - headBase.dy`; `brow-eye = brow.dy - eye.dy`):

| Vista | Extremo | `headBase.dy` | `farEar.dy` (`rel`) | `nearEar.dy` (`rel`) | `farEye.dy` (`rel`) | `farBrow.dy` (`rel`, `brow-eye`) | `nearEye.dy` (`rel`) | `nearBrow.dy` (`rel`, `brow-eye`) |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `fr` | `minus1` | `-6.52` | `20.5` (`27.02`) | `20.5` (`27.02`) | `-28.88` (`-22.36`) | `-32.35` (`-25.83`, `-3.47`) | `-28.88` (`-22.36`) | `-32.35` (`-25.83`, `-3.47`) |
| `fr` | `zero` | `0` | `0` (`0`) | `0` (`0`) | `0` (`0`) | `0` (`0`, `0`) | `0` (`0`) | `0` (`0`, `0`) |
| `fr` | `plus1` | `6.52` | `-20.5` (`-27.02`) | `-20.5` (`-27.02`) | `28.88` (`22.36`) | `32.35` (`25.83`, `3.47`) | `28.88` (`22.36`) | `32.35` (`25.83`, `3.47`) |
| `q3` | `minus1` | `-7.11` | `22.35` (`29.46`) | `22.35` (`29.46`) | `-31.49` (`-24.38`) | `-35.27` (`-28.16`, `-3.78`) | `-31.49` (`-24.38`) | `-35.27` (`-28.16`, `-3.78`) |
| `q3` | `zero` | `0` | `0` (`0`) | `0` (`0`) | `0` (`0`) | `0` (`0`, `0`) | `0` (`0`) | `0` (`0`, `0`) |
| `q3` | `plus1` | `7.11` | `-22.35` (`-29.46`) | `-22.35` (`-29.46`) | `31.49` (`24.38`) | `35.27` (`28.16`, `3.78`) | `31.49` (`24.38`) | `35.27` (`28.16`, `3.78`) |

---

## 6. Estado actual de persistencia, historial y contratos clave

- **Persistencia de personajes (IndexedDB)**: `src/rig/characterStorage.ts` usa la base `aren_rig_studio_characters_db` (store `characters`), reutilizando `layerBlobs` cuando no cambian las imágenes. Índice y personaje activo en `localStorage` (`rig_studio_character_index_v1`, `rig_studio_active_character_v1`).
- **Persistencia de medios de escena (IndexedDB)**: `src/rig/sceneMediaStorage.ts` usa `aren_rig_studio_scene_media_db` (store `scene_media`) para audio principal/secundario, fondo y caras de cubemap.
- **Estado ligero en `localStorage`**: tema (`rigstudio_theme_mode`), guías de referencia (`studio_ref_guides_on`, `studio_ref_guide_world_v2`), escena/gestos/secuenciador (`sceneDirector.ts`, `animatedGestures.ts`, `sceneSequencer.ts`).
- **Historial Undo/Redo de Studio**: `src/App.tsx` mantiene pilas en memoria (`historyPast` / `historyFuture`, hasta 60 entradas via `.slice(-59)` / `.slice(0, 59)`).
- **Historial Undo/Redo de Scene Director**: `src/rig/sceneHistory.ts` implementa pila acotada (`MAX_SCENE_HISTORY_STEPS = 40`, coalescing `SCENE_HISTORY_COALESCE_MS = 450`) con `undoSceneHistory` / `redoSceneHistory` y reconciliación de selección tras deshacer/rehacer.
- **Contratos clave verificados**:
  - `FACE_REACTION_SLOTS` y `getGroupEditableSlots` en `src/rig/studioGroups.ts`.
  - `enableAudioPeakMouthScale` opcional en `sceneDirector.ts` (default `false`), propagado en `sceneExport.ts`, `SceneDirectorView.tsx` y `SceneMobileWorkspace.tsx`.
  - `clipToHeadBase` (incluyendo `foreheadShadow` por defecto `true`) en `src/rig/renderer.ts`, `psdImporter.ts` y `rigLoader.ts`.
  - `inferredSideNotes` en `src/rig/nomenclature.ts` → `src/components/PsdImporterView.tsx`.
  - `mirrorAngledViewArms('q3', 'Aren', 'Right')` y `mirrorAngledViewArms('back34', 'Back34', 'Left')` en `src/rig/rigLoader.ts`.

---

## 7. Pendientes y riesgos abiertos

1. **Calibración visual de Pitch (con datos de Tarea 4)**: Las orejas tienen una excursión relativa de **`±27.02 px` (`fr`)** / **`±29.46 px` (`q3`)** respecto a `headBase` y las cejas se separan **`±3.47 px` (`fr`)** / **`±3.78 px` (`q3`)** respecto a los ojos. Conviene validar visualmente en un personaje real antes de decidir si bajar `earShiftZ` (`0.44`) o el multiplicador `1.12` de cejas.
2. **Prueba con `.psd` real del usuario**: Confirmar visualmente en navegador que los brazos sin lado (`Arm-Under` / `Arm-Over`) y las notas `inferredSideNotes` quedan correctamente posicionados en `fr` y `q3` (especialmente el brazo `far` en `Behind`).
3. **`back34` y poses exclusivas**: `mirrorAngledViewArms` ya aplica la Opción A en `back34`, pero si el personaje usa poses de brazo dibujadas exclusivamente para vista trasera, conviene revisar el resultado sobre un `.psd` con `View-Back34`.
4. **`cloak` definitivo**: Actualmente usa una regla estándar básica; si aparece un personaje con capa compleja/larga, requerirá revisión dedicada.
5. **Puntos previos no verificables sin historial completo**:
   - `[NO VERIFICADO]` Redacción literal de cada uno de los 6 puntos originales del cuestionario `ask_question` sobre edición unificada Yaw/Pitch (aunque los mecanismos resultantes `resolveStudioGroups`, `getVisibleControlsForAxis` y `UnifiedGroupsInspector` sí están verificados en disco).
   - `[NO VERIFICADO]` Auditoría detallada de los coeficientes específicos de `faceHair` frente a la barba pegada al mentón en `rigSuggestions.ts`.
   - `[NO VERIFICADO]` Detalles de cambios de UI móvil Material 3 anteriores a este cierre (no inspeccionados en esta ronda salvo la presencia de `SceneMobileWorkspace.tsx` y `enableAudioPeakMouthScale`).
