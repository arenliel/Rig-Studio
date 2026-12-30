# Constancia Arquitectónica, UX y Snapshot Técnico — Deformador Facial Live2D, Anclaje Real del Lunar, Cuello Unificado y Undo/Redo Contextual

- **Fecha del registro:** `2026-12-29`
- **Proyecto:** `Aren Rig Studio` (`Rig Studio 2D`)
- **Stack verificado:** React + Vite + TypeScript + Tailwind CSS (`server.ts` Express + Vite en puerto `3000`)
- **Estado técnico al cierre de este registro:**
  - `npx tsx --test src/rig/__tests__/*.test.ts`: **280 / 280 pruebas aprobadas**
  - `npm run lint` (`tsc --noEmit`): **OK (0 errores)**
  - `npm run build` (`vite build`): **OK**
- **Referencia previa enlazada:** [`2026-12-29_constancia_depuracion_estudio_jerarquia_y_autorig.md`](./2026-12-29_constancia_depuracion_estudio_jerarquia_y_autorig.md)

---

## 1. Propósito del Documento y Filosofía de Diseño

Este registro consolida las 6 fases ejecutadas tras la auditoría de **Estudio general** para eliminar dobles deformaciones ocultas, controles redundantes y saltos de contexto al editar múltiples vistas y extremos.

### 1.1 Principios rectores (sin caprichos ni parches ad-hoc)

1. **Ortogonalidad estricta entre canales:** cada slider de un bloque (**Posición**, **Paralaje**, **Escorzo**) actúa sobre un único canal independiente sin alterar los números de los demás.
2. **Pertenencia única en jerarquía:** ninguna capa se duplica en dos grupos distintos (por ejemplo, `middleLock` vive exclusivamente en `Cabello` con mayor peso frontal en Z).
3. **Anatomía real sobre cajas extendidas:** los sockets hijo (`mole → faceGroup`) se anclan al bounding box anatómico de la boca activa, sin heredar escala que deforme o despegue el lunar.
4. **Continuidad visual del historial:** deshacer o rehacer (`Undo/Redo`) restaura además la vista, el eje, el extremo y el preview activo para validar cada cambio de inmediato.

---

## 2. Estándares de Industria Adoptados y Validación

| Decisión en Aren Rig Studio | Referencia en la Industria | Cómo se materializa en código |
| :--- | :--- | :--- |
| **Deformador padre facial (`faceCluster`)** | **Live2D Cubism (Warp Deformer)** | `src/types/rig.ts` (`FaceClusterDeformer`), `src/rig/defaultProfiles.ts` (`getFaceClusterDeformer`), `src/rig/renderer.ts` (`buildFaceClusterMat`) |
| **Control único de altura cervical (`Alto`)** | **Spine 2D / Toon Boom Harmony** | `src/rig/rigSuggestions.ts` (`cervicalDropFracH: 0`, `cervicalScaleYDelta: 0`, `neck.dy: 0`), `src/components/UnifiedGroupsInspector.tsx` (`min={0.55}`, `max={1.35}`) |
| **Pertenencia única + 3 planos Z en cabello** | **Live2D Cubism / Spine 2D** | `src/rig/studioGroups.ts` (`middleLock +0.65`, `frontHair +0.45`, `backHair -0.5`) |
| **Anclaje rígido de `mole` a boca real** | **Spine 2D (Bone Transform Inheritance)** | `src/rig/parentHierarchy.ts` (`mole.inheritance.inheritScale = false`), `src/rig/renderer.ts` (`activeMouthNode` → `faceBounds`), `src/rig/defaultProfiles.ts` (`sanitizeStaleMoleOffsetsInProfile`) |
| **Espejado global de rotación en `Pitch`/`bodyPitch`** | **Spine 2D / Toon Boom Harmony** | `src/rig/studioEditHelpers.ts` (`mirrorTransformForAxis`), `src/rig/studioGroups.ts` (`cervicalAdjust.rotation` negado) |
| **Undo/Redo con restauración de vista/extremo** | **Editores de keyframes (Live2D / Harmony / Blender)** | `src/App.tsx` (`HistoryViewContext`, `restoreHistorySnapshot`) |

---

## 3. Registro de Decisiones y Snapshot Técnico por Bloque de Trabajo

### Bloque I · Espejado global de rotación y `middleLock` en `Cabello`

**Problema que resolvía:** al espejar `Pitch` o `bodyPitch` la rotación conservaba el mismo signo en lugar de invertirse, y el mechón central (`middleLock`) no se movía con el paralaje del grupo `Cabello`.

**Implementación verificada (`src/rig/studioEditHelpers.ts`, `src/rig/studioGroups.ts`, `src/components/UnifiedGroupsInspector.tsx`):**
- `mirrorTransformForAxis` invierte el signo de `rotation` en todos los ejes (evitando `-0`), y `mirrorStudioGroupInProfile` invierte también `cervicalAdjust.rotation` en `Pitch`.
- `middleLock` pasa a `headFace.frontSlots` y al `frontSet` de `hair` con reparto diferenciado: `middleLock: +0.65`, `frontHair: +0.45` y `backHair: -0.5` (manteniendo `sideHair*` excluidos por herencia de `frontHair`).
- El inspector refleja el paralaje de `Cabello` de forma invertible (`(frontHair - backHair) / 0.95` o `(middleLock - backHair) / 1.15` si falta `frontHair`).

### Bloque II · Unificación de la altura del cuello (`Alto` único)

**Problema que resolvía:** `headPitch` (`+4%` + `dy`) y `bodyPitch` (`+8.5%` + subida extra de `cervicalDropFracH`) multiplicaban silenciosamente el estiramiento del cuello, obligando a compensar llevando el slider a `~60%`.

**Implementación verificada (`src/rig/rigSuggestions.ts`, `src/components/UnifiedGroupsInspector.tsx`):**
- `getBodyPitchPerspectiveParams` fija `cervicalDropFracH: 0` y `cervicalScaleYDelta: 0` en todas las vistas (preservando `cervicalRotRad`).
- En `suggestHeadLayerTransformBase` (`Pitch`), `neck` usa `dy: 0` y `scaleY: up ? 1 : 0.94` con `pivot9: 'bottom-center'`.
- Estudio general (`Cuello` en `Pitch`) elimina `Posición Y` (disponible en *Modo Pieza*) y conserva únicamente **`Alto`** en rango `55%–135%`.

### Bloque III · Deformador padre `faceCluster` estilo Live2D y etiqueta `Escorzo`

**Problema que resolvía:** la compresión facial escalaba cada hijo individualmente y desplazaba sus pivotes, alterando los valores de `Posición` y `Paralaje` al mover el slider.

**Implementación verificada (`src/types/rig.ts`, `src/rig/defaultProfiles.ts`, `src/rig/studioGroups.ts`, `src/rig/renderer.ts`, `src/components/UnifiedGroupsInspector.tsx`):**
- Nuevo campo opcional `faceCluster?: { minus1?: FaceClusterDeformer; plus1?: FaceClusterDeformer }` en `HeadAxisKeySet` (100% retrocompatible con perfiles previos).
- `buildFaceClusterMat` interpola con `smoothstep` el deformador padre con pivote sesgado hacia la mejilla que se aleja en `Yaw` (`0.3`/`0.7`) y centrado en `Pitch`, aplicándose como `globalExtraMatrix` sobre `faceGroup`, `nose`, `farEye`, `nearEye`, `farBrow`, `nearBrow` y `faceHair` (nunca directamente sobre `mole`).
- `applyGroupDeltaToProfile` enruta `dispDelta` y `scaleFactor` de `targetSubGroup === 'face'` exclusivamente a `faceCluster`, dejando `parallaxDelta` en los hijos. Incluye soporte completo de espejado y reset en `mirrorStudioGroupInProfile` y `resetStudioGroupInProfile`.
- La etiqueta `Compresión` pasa a **`Escorzo`** en el inspector, conectada a `faceClusterT`.

### Bloque IV · Anclaje del lunar (`mole`) a la boca real y limpieza de offsets antiguos

**Problema que resolvía:** `faceGroup` calculaba su caja sobre `boca + nariz + ojos`, por lo que escalar o mover `faceGroup` en `3/4 Pitch` empujaba el socket del lunar hacia la nariz; además, perfiles previos conservaban offsets duplicados de `mole`.

**Implementación verificada (`src/rig/parentHierarchy.ts`, `src/rig/renderer.ts`, `src/rig/defaultProfiles.ts`, `src/App.tsx`):**
- `faceBounds` de `faceGroup` usa el bounding box de la boca activa (`activeMouthNode`), reservando `faceClusterBounds` únicamente para el pivote del deformador padre.
- `DEFAULT_PARENT_HIERARCHY.mole.inheritance.inheritScale` pasa a `false` para que el lunar siga rígidamente el borde del labio sin estirarse ni despegarse.
- `sanitizeStaleMoleOffsetsInProfile` limpia offsets `mole` no manuales heredados del Auto-Rig anterior o duplicados respecto a `faceGroup`, preservando ajustes manuales independientes y devolviendo la misma referencia si el perfil ya está limpio. Se ejecuta al cargar, restaurar o importar perfiles en `src/App.tsx`.

### Bloque V · Orejas rectangulares en `Yaw` y Undo/Redo contextual

**Problema que resolvía:** en `fr`/`back0` `Yaw`, la oreja frontal no asomaba con claridad acorde a siluetas rectangulares, faltaba ajuste manual opcional de rotación en `Yaw`, y `Undo/Redo` dejaba el lienzo fijo en la vista actual.

**Implementación verificada (`src/rig/rigSuggestions.ts`, `src/rig/studioGroups.ts`, `src/components/UnifiedGroupsInspector.tsx`, `src/App.tsx`):**
- En `fr` `Yaw`, Auto-Rig retrae más la oreja que gira atrás (`scaleX: 0.78`, giro hacia el cráneo) y abre hacia afuera la opuesta (`scaleX: 1.09`), manteniendo `rotation: 0` en Auto-Rig.
- El `Paralaje` de `Orejas` en `fr`/`back0` `Yaw` desplaza ambas orejas según `turnDir = extreme === 'minus1' ? 1 : -1`, sincronizado con la lectura del inspector.
- Se habilita el slider manual opcional **`Rotación`** (`±20°`) en `Orejas` durante `Yaw` (`fr` y `q3`).
- `HistorySnapshot` incorpora `viewContext` opcional (`ang`, `editAxis`, `editExtreme`, `previewScope`, `inspectorMode`), capturado en `commitProfileChange`, `pushHistorySnapshot`, `handleUndo` y `handleRedo`, y restaurado junto al preview (`buildUnifiedAxisPreviewPatch`) en `restoreHistorySnapshot`.

---

## 4. Mapa de Archivos Clave de la Arquitectura Vigente

| Módulo | Responsabilidad Principal |
| :--- | :--- |
| `src/types/rig.ts` | Define `FaceClusterDeformer` y el canal opcional `HeadAxisKeySet.faceCluster`. |
| `src/rig/defaultProfiles.ts` | Provee `normalizeFaceCluster`, `getFaceClusterDeformer` y `sanitizeStaleMoleOffsetsInProfile`. |
| `src/rig/parentHierarchy.ts` | Configura `mole.inheritance.inheritScale = false` y resuelve la herencia padre→hijo. |
| `src/rig/studioEditHelpers.ts` | Espeja `rotation` en todos los ejes (incluidos `Pitch` y `bodyPitch`). |
| `src/rig/studioGroups.ts` | Gestiona `middleLock` en 3 planos de `Cabello`, canal ortogonal `faceCluster`, paralaje direccional de orejas en `fr`/`back0` `Yaw` y espejado de `cervicalAdjust.rotation`. |
| `src/rig/rigSuggestions.ts` | Calibra altura cervical única sin doble estiramiento y Auto-Rig de orejas rectangulares en `fr Yaw`. |
| `src/rig/renderer.ts` | Evalúa `faceClusterMat` con pivote sesgado y ancla `faceGroup`/`mole` a `activeMouthNode`. |
| `src/components/UnifiedGroupsInspector.tsx` | Expone `Alto` único en `Cuello` (`55%–135%`), `Escorzo`/`Posición` sobre `faceCluster`, paralaje actualizado de `Cabello`/`Orejas` y `Rotación` opcional en `Orejas` `Yaw`. |
| `src/App.tsx` | Aplica `sanitizeStaleMoleOffsetsInProfile` al cargar/importar y restaura `viewContext` + preview en `Undo/Redo`. |

---

## 5. Invariantes Críticas para Futuras Sesiones

1. **Nunca mutar hijos desde `Escorzo`/`Posición` de `face`:** toda traslación/escala de bloque facial debe vivir en `faceCluster` para preservar ortogonalidad con `Paralaje`.
2. **No duplicar `middleLock` en `Rasgos faciales`:** su única pertenencia de grupo es `Cabello` con mayor peso frontal (`+0.65 > +0.45 > -0.5`).
3. **No reintroducir estiramiento oculto del cuello en `bodyPitch`:** `cervicalDropFracH` y `cervicalScaleYDelta` deben permanecer en `0` mientras `headPitch.neck` sea la fuente única de `Alto`.
4. **Mantener `mole` anclado a `activeMouthNode` con `inheritScale: false`:** evita que `faceGroup`/`faceCluster` distorsionen o desplacen el lunar fuera del labio.
5. **Conservar `faceCluster` y `viewContext` como opcionales:** garantiza compatibilidad total con perfiles JSON y snapshots previos.

---

## 6. Pendientes Conocidos / Siguientes Pasos Naturales

1. **QA visual en vivo:** comprobar con el PSD real de orejas rectangulares el recorrido de `fr Yaw` (paralaje + `Rotación` manual opcional) y la transición continua de `faceCluster` combinado entre `Yaw` y `Pitch` en `3/4`.
2. **Revisión de personajes existentes sin `mole`:** validar en vivo que `sanitizeStaleMoleOffsetsInProfile` no altere perfiles ya calibrados manualmente en *Modo Pieza*.
