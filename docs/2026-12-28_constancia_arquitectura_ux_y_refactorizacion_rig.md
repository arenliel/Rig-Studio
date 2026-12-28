# Constancia Arquitectónica, UX y Snapshot Técnico — Aren Rig Studio

- **Fecha del registro:** `2026-12-28`
- **Proyecto:** `Aren Rig Studio` (`Rig Studio 2D`)
- **Stack verificado:** React + Vite + TypeScript + Tailwind CSS (`server.ts` Express + Vite en puerto `3000`)
- **Estado técnico al cierre de este registro:**
  - `npm test` (`node --test`): **258 / 258 pruebas aprobadas**
  - `npm run lint` (`tsc --noEmit`): **OK (0 errores)**
  - `npm run build` (`vite build`): **OK**
- **Nota de trazabilidad:** El entorno actual no contiene carpeta `.git`. Toda la información de este documento fue contrastada directamente contra los archivos vigentes del código fuente (`src/`), la suite de pruebas (`src/rig/__tests__/`), el cierre previo [`cierre_chat_estado_y_fixes.md`](./cierre_chat_estado_y_fixes.md) (`2026-12-26`) y los handoffs históricos en [`../public/assets/aistudio/`](../public/assets/aistudio/).

---

## 1. Propósito del Documento y Filosofía de Diseño

Este documento deja constancia formal de las decisiones arquitectónicas, criterios de experiencia de usuario (UX), reglas geométricas e invariantes implementadas desde el cierre del `2026-12-26` hasta la refactorización integral del `2026-12-28`.

### 1.1 Principios rectores (sin caprichos ni parches ad-hoc)

1. **Simplificar la interfaz sin sacrificar el modelo matemático real:** La herramienta conceptualmente simplifica el rigging 2D para ilustradores y animadores, pero debajo debe operar exactamente igual que los estándares consolidados de la industria (**Spine 2D**, **Live2D Cubism**, **Toon Boom Harmony** y la jerarquía visual de 2 niveles de **Krita**).
2. **Nada de valores mágicos hardcodeados por personaje:** Todos los desplazamientos, rangos seguros y pivotes se calculan en proporción a las dimensiones reales medidas de cada PSD (`headBox`, `torsoBox`, `neckB`, `collarBoxes`) o mediante anclas geométricas explícitas (`pivot9`, `Ref-Pivot-*`, sockets).
3. **Separación estricta entre Calibración (*Estudio*) y Actuación (*Escenas*):** El rigger calibra volúmenes, jerarquías y extremos en poses limpias y reproducibles sin ensuciar ni mutar las líneas de tiempo de actuación.
4. **Cero código muerto y fuente única de verdad:** Cuando un comportamiento se unifica (como la herencia viva padre-hijo o la política de profundidad de brazos), se elimina la lógica paralela duplicada para evitar discrepancias entre el editor, el auto-rig, el renderizador y las exportaciones.

---

## 2. Estándares de Industria Adoptados y Validación

| Decisión en Aren Rig Studio | Referencia en la Industria | Cómo se materializa en código |
| :--- | :--- | :--- |
| **Herencia viva Padre → Hijo (`additive_from_bind`)** | **Live2D Cubism** (*Head XYZ Deformer* envolviendo cráneo, rostro y cabello) y **Toon Boom Harmony** (Peg jerárquico). | `headBase` hereda `position + rotation + scale` a cabello, orejas y rasgos faciales en `renderer.ts` y `photoshopExport.ts`. Escalar la cabeza base comprime coherentemente todo el conjunto sin multiplicar keyframes manuales en los hijos. |
| **Brazos y Cuello sin herencia de escala (`inheritScale: false`)** | **Spine 2D** (huesos de extremidades con *Inherit Scale* desactivado para conservar grosor al aplastar o estirar el torso). | En `DEFAULT_PARENT_HIERARCHY` (`src/rig/parentHierarchy.ts`), `armRight`, `armLeft`, `neckBody`, `shirtBack`, `cloak`, `neck` y `headBase` heredan traslación/rotación del padre según anatomía, pero con `inheritScale: false`. |
| **Panel General en 4 bloques anatómicos** | **Krita** (grupos de 2 niveles: grupo macro limpio con acceso rápido a capas/piezas individuales). | `STUDIO_GROUP_ORDER = ['headFace', 'neckCollar', 'bodyLegs', 'arms']` en `src/rig/studioGroups.ts` y `UnifiedGroupsInspector.tsx`, manteniendo *Modo Pieza* completo a un clic para ajustes finos. |
| **Brazos en Reposo neutro al calibrar extremos** | **Rigging T-Pose / A-Pose / Resting Bind** en 2D/3D (calibrar volúmenes de torso/cabeza sin interferencia de poses expresivas asimétricas). | Toggle `studioLockRestingArms` (activo por defecto) en `App.tsx`: fuerza temporalmente las poses `Resting Down` válidas de la vista al entrar en `−1` o `+1`, restaurando la pose previa intacta al volver a `0`. |
| **Pivotes y preservación de silueta gráfica** | **Live2D / Caricatura 2D** (priorizar legibilidad expresiva de nariz y boca antes que aplastamiento matemático puro). | La nariz (`nose`) rota/se traslada desde la raíz nasal (`top-center`) con `scaleX = 1` en Yaw; las cejas amortiguan el escorzo del ojo (`0.8×`) para no aplastarse contra el párpado. |

---

## 3. Registro de Decisiones y Snapshot Técnico por Bloque de Trabajo

### Bloque I · Pivotes Faciales, Nariz, Cejas y Conservación de Anclas

**Problema que resolvía:** Escalar o girar rasgos faciales desde pivotes genéricos (`middle-center`) o comprimir la nariz horizontalmente distorsionaba la silueta en vistas `3/4` y `Frontal`, y al aplicar escala grupal sobre `headBase` se podía sobreescribir el `pivot9` previamente calibrado por el rigger.

**Implementación verificada (`src/rig/defaultProfiles.ts`, `src/rig/rigSuggestions.ts`, `src/rig/studioGroups.ts`, `src/rig/__tests__/studioFixes.test.ts`):**
- **Pivotes neutros anatómicos invariantes (`neutralHeadMap` / `neutralBodyMap`):**
  - `headBase`: `'bottom-center'` (articulación con cuello)
  - `neck`: `'bottom-center'` (clavículas)
  - `neckShadow`: `'top-center'` (bajo la barbilla)
  - `backHair`: `'bottom-center'`
  - `frontHair`: `'top-center'` (coronilla/frente)
  - `nose`: `'top-center'` (puente nasal entre ojos)
  - `farEar`: `'middle-right'` · `nearEar`: `'middle-left'` (borde interno de unión al cráneo)
  - `foreheadShadow`: `'top-center'` · `torsoShadow`: `'bottom-center'`
  - Invariante verificada: `nose`, `headBase`, `neck`, `farEar`, `nearEar` y `frontHair` mantienen su `pivot9` anatómico consistente entre `zero`, `Yaw` y `Pitch` en `fr` y `q3`.
- **Comportamiento de Nariz (`nose`) en Yaw y Pitch:**
  - En Yaw (`suggestHeadKeyTransform`), `nose` mantiene `scaleX: 1` (no se ensancha ni aplasta horizontalmente) y `pivot9: 'top-center'`, expresando el giro mediante paralaje relativo y rotación sutil desde el puente nasal.
  - En Pitch, conserva `pivot9: 'top-center'` y paralaje vertical simétrico.
- **Amortiguación simétrica de Cejas (`farBrow` / `nearBrow`):**
  - En Yaw: `brow.scaleX = round2(1 + (eye.scaleX - 1) * 0.8)`. Sigue el escorzo de su ojo correspondiente con un factor de amortiguación del `80%` para evitar que se peguen o aplasten demasiado.
  - En Pitch: desplazamiento vertical de `1.12 ×` respecto al del ojo para comprimir/abrir el arco frontal de forma natural.
- **Protección de silueta en compresión facial grupal (`applyGroupDeltaToProfile` en `studioGroups.ts`):**
  - Al comprimir el bloque facial en Yaw hacia un ancla X compartida entre rasgos, se aplican protecciones diferenciadas: `farEye` comprime más (`0.875×` en ejemplo `0.9`), `nearEye` estándar (`0.9×`), mientras `nose` (`0.975×`) y `faceGroup`/boca (`0.965×`) quedan protegidos.
  - Al escalar `headBase` en grupo (`targetSubGroup === 'headBase'`), se **preserva** su `pivot9` calibrado y no se altera su `dx`/`dy`.
  - Las reacciones (`blush`, `sweatDrop`, `angerVein`) y `foreheadShadow` quedan aisladas de los ajustes grupales del bloque facial.

---

### Bloque II · Brazos en Estudio: Profundidad en 3/4, Articulación Padre–Hijo y Reposo en Extremos

**Problema que resolvía:** En vista `3/4` (`q3`), si un brazo lejano usaba artwork proveniente de carpetas `Over`/`Front` podía quedar delante del torso; además, `extractForearmRuleKey` colisionaba lados (`Left`/`Right`) y pases (`Over`/`Under`), y editar extremos `−1`/`+1` en Estudio mientras el personaje tenía poses expresivas asimétricas dificultaba calibrar el volumen del torso/brazos.

**Implementación verificada (`src/rig/armResolver.ts`, `src/rig/renderer.ts`, `src/rig/studioGroups.ts`, `src/App.tsx`, `src/components/PoseInspector.tsx`):**
1. **Regla determinista de profundidad por vista (`resolveArmDepthPolicy` + `getArmPerspectiveRole` en `armResolver.ts`):**
   - **Vista `3/4` (`q3`):** El brazo cercano (`Left` anatómico en vista estándar izquierda) siempre resuelve a `Front` (`Over` del torso); el **brazo lejano (`Right`) siempre resuelve a `Behind` (`Under` detrás del torso)**, incluso si hace fallback a artwork etiquetado como `Over/Front`.
   - **Vista `3/4` Trasera (`back34`):** Relación inversa (`Right` cercano → `Front`, `Left` lejano → `Behind`).
   - **Vista Frontal (`fr`):** Inicia en poses neutrales `Behind` (`Under`), pero al elegir una pose expresa respeta el `assetPass` real de esa pose (`Over` → `Front`, `Under` → `Behind`), salvo overrides explícitos del usuario en `armRigConfig` (`upperPass`/`forearmPass`).
2. **Claves sin colisión y filtrado por vista (`extractForearmRuleKey`, `availableViews`, `filterArmPosesForView`):**
   - `extractForearmRuleKey` conserva el lado (`Left`/`Right`) y el pase (`Over`/`Under`), eliminando únicamente el prefijo de vista (`Q3|FR|Front|Profile|Back34|Back0|Shared|Body-Shared`), erradicando la colisión donde editar un lado borraba o pisaba al opuesto.
   - `discoverUnifiedArmPoses` registra `availableViews` por capa y descarta nodos con `w <= 0 || h <= 0`, evitando mezclar poses exclusivas de `90°`/`135°` en `Frontal 0`.
3. **Articulación `Upper-Arm (Padre) → Forearm (Hijo)` y Pivote de Codo Inteligente:**
   - `computeSmartDefaultElbowPivotNorm` calcula automáticamente el pivote normalizado `[0..1]` del codo detectando el rectángulo real de intersección/contacto entre `upperBounds` y `foreBounds` (corrigiendo antebrazos alzados a `45°/75°` que antes pivotaban en la punta de los dedos).
   - El Outliner de Estudio agrupa `Upper-Arm → Forearm` con selector `Upper-Arm (Padre) | Forearm (Hijo)` y toggle rápido `F>U` ⇄ `U>F`, guardando calibraciones estáticas por vista en `forearmTransformsByView[view][key]` / `forearmLinksByView` separadas del clamp dinámico de animación.
   - Soporte de edición dual de brazos en Estudio (`syncBothArms` y espejo `mirrorArms`) para calibrar ambos brazos en vistas frontales/traseras.
4. **Poses en Reposo por defecto en Extremos `−1` / `+1` + Toggle (`studioLockRestingArms` en `App.tsx` y `studioGroups.ts`):**
   - `resolveStudioRestingArmsForView(caps, view)` elige automáticamente la pose `rest` correcta según la política de la vista (`fr`: ambos `Behind`; `q3`: `Right` `Behind` / `Left` `Front`).
   - `studioLockRestingArms` inicia activado (`true`) por defecto en Estudio.
   - Al entrar a `−1` o `+1` (tanto en `handleStudioExtremeChange`, `snapToKeyExtreme`, `handleSwitchViewAngle` como en `handleSwapReferenceView`), se guarda la pose previa `{ armR, armL, forearmRotR, forearmRotL }` en `savedCustomArmsRef` y se muestran temporalmente los brazos en `Resting Down`.
   - Al regresar a Pose `0` o desactivar el toggle, se restauran intactos los brazos y rotaciones previas. Al cambiar, eliminar o reimportar personaje (`handleSelectCharacter`, `handleDeleteCharacter`, `onImportComplete`, `onUpdateBundleAndDef`, `onSaveCharacter`), `savedCustomArmsRef.current` se limpia para evitar arrastre de poses entre personajes.

---

### Bloque III · Árbol de Capas, Reglas de Importación e Inspector en Montaje

**Problema que resolvía:** Montaje requería gestión completa de carpetas y PNG/PSD sin depender siempre de Photoshop, deshacer local confiable, visibilidad de capas en desuso vs conectadas, y reglas consistentes para personajes con variantes asimétricas o vistas incompletas.

**Implementación verificada (`src/components/PsdImporterView.tsx`, `src/rig/psdImporter.ts`, `src/rig/psdStandardTools.ts`, `src/rig/rigLoader.ts`, `src/rig/zStack.ts`):**
1. **Árbol de capas editable en Montaje (`PsdImporterView.tsx` + `psdStandardTools.ts`):**
   - Historial Undo/Redo local del árbol (`treeHistory`) independiente para operaciones estructurales (renombrar, mover, duplicar, borrar).
   - Carpetas virtuales (`virtualFolders` / `extraFolders`) visibles aunque estén vacías para preparar la estructura antes de subir PNGs.
   - Drag & Drop de capas y carpetas con prevención de ciclos o colisiones (`applyMoveRawNode`).
   - Menú **`+ Añadir`**: crear subcarpeta, subir PNG/WebP, **importación selectiva desde otro `.PSD`** (`PsdSelectiveImportModal` / `applyMergeExternalPsdLayers`), recorte automático de márgenes transparentes conservando posición X/Y en el lienzo (`autoTrimOnUpload` / `applyTrimRawLayer`), y limpieza en lote de capas en desuso (`applyRawPathsDeleteBatch`).
   - Filtros de árbol en una vista limpia: búsqueda por texto, filtro **`Desuso (N)`** y filtro **`Custom (N)`**, además de descarga de `.PSD` normalizado (`downloadNormalizedPsd`).
2. **Inspector contextual de 2 modos (`Selección` vs `Resumen del rig`):**
   - La pestaña `Selección · <nombre>` aparece **exclusivamente** cuando hay una carpeta o capa seleccionada en el árbol (con botón rápido `Esc` / `×` para deseleccionar), evitando saturar la pantalla cuando se consulta el resumen global del rig.
   - Muestra miniatura, ruta, dimensiones/posición, tokens parseados (`parseLayerNomenclature`), validación estricta frente a la estructura oficial (`evaluateStrictOfficialPath`), slots base vinculados, carpetas de variantes y `customSlots` asociados.
   - Incluye guía conceptual explícita **`Over/Under vs Near/Far`** y botones para crear desde PNGs sin PSD previo.
3. **Reglas de importación PSD (Bloques 1 y 2 verificados):**
   - `q3` nunca hereda `Shared/Eye-Right` ni `Shared/Brow-Right`; usa `Eye-Far`/`Brow-Far` propios o hace fallback temporal a `Eye-Near` con aviso.
   - `Perfil` (`Prof`) hereda `Shared/` en boca, un ojo y una ceja si carece de propios.
   - Opción **"Personaje asimétrico"** (`disableFrontalAutoMirror`) en opciones avanzadas de montaje y guardas unificadas `isFrontalOverrideBlocked`.
   - Vista inicial ponderada por `viewCompleteness` (`VIEW_PRIORITY_ORDER = ['q3', 'fr', 'profile', 'back34', 'back0']`).
   - Pivotes por vista (`pivotsByView` + capas ancla `Ref-Pivot-Head/Neck/Body`) y orden Z inicial de `customSlots` alineado por `zIndex` dentro del mismo ámbito PSD (`zStack.ts`).

---

### Bloque IV · La Gran Refactorización Final: Jerarquía Viva, Auto-Rig Relativo, Rango Dinámico del Cuello y Panel en 4 Bloques

Esta es la refactorización estructural más reciente y el corazón actual del Estudio.

#### 4.1 Jerarquía Padre → Hijo Viva como Estándar (`additive_from_bind`)
- **Archivos:** `src/rig/parentHierarchy.ts`, `src/rig/rigLoader.ts`, `src/rig/psdImporter.ts`, `src/rig/renderer.ts`, `src/rig/photoshopExport.ts`, `src/rig/studioGroups.ts`, `src/components/PoseInspector.tsx`.
- **Cambio de arquitectura:**
  - `hierarchyCompensation` pasa a ser **`'additive_from_bind'`** por defecto al crear, cargar o reimportar rigs.
  - Todos los módulos consumidores evalúan consistentemente `!== 'socket_deltas_only'` (corrigiéndose durante la auditoría final dos comparaciones estrictas heredadas en `studioGroups.ts` y `PoseInspector.tsx` que trataban `undefined` como modo legado).
  - La bandera `'socket_deltas_only'` se conserva únicamente de forma interna / casilla avanzada en *Modo Pieza* para compatibilidad de pruebas unitarias de regresión.
- **Reglas del árbol jerárquico por defecto (`DEFAULT_PARENT_HIERARCHY`):**
  - `legs`: raíz (`root`), sin herencia (ancladas al suelo/cadera).
  - `torso`: raíz superior (`root`).
  - `torsoShadow`: hija de `torso` (`inheritPosition: true, inheritRotation: true, inheritScale: true`).
  - `armRight` y `armLeft`: hijos de `torso` con **`inheritPosition: true, inheritRotation: true, inheritScale: false`** (estándar Spine 2D: siguen hombros e inclinación sin deformar el ancho del brazo al comprimir el pecho).
  - `neckBody` (`Shirt-Front`) y `shirtBack` (`Shirt-Back`): hijos de `torso` con `inheritPosition: true, inheritRotation: true, inheritScale: false`.
  - `cloak`: hija de `torso` con `inheritPosition: true, inheritRotation: false, inheritScale: false`.
  - `neck`: hijo de `torso` (`inheritPosition: true, inheritRotation: false, inheritScale: false`).
  - `neckShadow`: hijo de `neck` (`inheritPosition: true, inheritRotation: true, inheritScale: true`).
  - `headBase`: hija de `neck` (`inheritPosition: true, inheritRotation: true, inheritScale: false`).
  - Hijos de `headBase` (`frontHair`, `backHair`, `middleLock`, `nearEar`, `farEar`, `nose`, `faceGroup`, `mole`, `faceHair`, `farEye`, `nearEye`, `farBrow`, `nearBrow`, `blush`, `foreheadShadow`, `sweatDrop`, `angerVein`, y `sideHairRight`/`sideHairLeft` → `frontHair`): **`inheritPosition: true, inheritRotation: true, inheritScale: true`**.
- **Propagación del *Warp* Trapezoidal del Torso en `Body Pitch`:**
  - En `renderer.ts`, cuando `|effectiveBodyPitch| > 1e-4`, `torso` provee `parentPointWarpFn` (`torsoWarpFn`).
  - `evaluateHierarchyChain` (`parentHierarchy.ts`) transforma el socket de anclaje de los hijos (`armRight`, `armLeft`, `neckBody`, `shirtBack`, `neck`) mediante `parentPointWarpFn(socket)` cuando `!item.skipParentLocalTransform`.
  - En `neck`, `neckReceivesTorsoWarp` evita sumar dos veces el `topShiftFracW` horizontal que ya aportó el socket del torso.
  - *Nota técnica:* El exportador a PSD (`photoshopExport.ts`) evalúa la misma cadena afín `evaluateHierarchyChain` en modo `additive_from_bind`, aunque la deformación trapezoidal por tiras de píxeles del torso continúa siendo exclusiva del renderizador en tiempo real sobre Canvas.
- **Sin doble propagación manual de `headBase`:** Al escalar `headBase` desde el Panel General en modo aditivo real, `applyGroupDeltaToProfile` (`studioGroups.ts`) solo actualiza `headBase` y deja que el motor padre-hijo propague la escala viva a los hijos sin ensuciar sus keyframes.

#### 4.2 Auto-Rig Adaptado a Deltas Relativos Locales (`rigSuggestions.ts`)
- **Problema que resolvía:** Antes el auto-rig sumaba el desplazamiento y escala del padre dentro de las sugerencias de cada hijo porque la jerarquía viva estaba desactivada para piezas estándar; al activarse la jerarquía viva, los hijos se habrían movido y comprimido el doble.
- **Solución:** Tanto `suggestHeadKeyTransform` como `suggestBodyKeyTransform` detectan `isAdditive = bundle.rigDefinition?.hierarchyCompensation !== 'socket_deltas_only'`:
  - **Cabeza en Yaw:** Los hijos restan `headBaseYawDx` (`dx = ... - headBaseYawDx`) y dividen su escala objetivo por `headBaseYawScaleX` vía `relYawScale(...)` para almacenar únicamente su paralaje Z y escorzo relativo local.
  - **Cabeza en Pitch:** Los hijos restan `headBasePitchDy` y compensan contra `headBasePitchScaleY` vía `relPitchScaleY(...)`.
  - **Cuerpo en Yaw y Pitch:** `armRight`, `armLeft`, `neckBody` y `shirtBack` omiten sumar `torsoLeftEdgeDx`/`torsoRightEdgeDx`, `shoulderShiftX` y `shoulderDropY` en modo aditivo, guardando solo su micro-desplazamiento local de articulación/paralaje respecto al socket del torso.

#### 4.3 Rango Seguro Dinámico del Cuello (`computeDynamicNeckSafeRange`)
- **Regla UX/Técnica:** Prohibido usar límites fijos en píxeles (ej. `±20px`), ya que personajes en `1024px`, `2048px` o `4096px` o con cuellos anchos/estrechos rompen el límite.
- **Cálculo geométrico real (`src/rig/studioGroups.ts`):**
  1. Localiza la caja real del cuello en la vista activa (`${pfx}/Neck/Base/Color` → `Line` → `Base` → `Shared/Neck/Base/...`) y las cajas del cuello de camisa (`Shirt-Front` y `Shirt-Back`).
  2. Calcula la envolvente horizontal combinada de la abertura de camisa (`collarLeft`..`collarRight`) y mide la holgura neta a izquierda y derecha: `rawLeftGap = max(0, neckB.x - collarLeft)` y `rawRightGap = max(0, collarRight - (neckB.x + neckB.w))`.
  3. Acota la holgura proporcionalmente al ancho del cuello (`neckB.w`): mínimo `max(2, neckB.w * 0.08)` (8 % para permitir micro-ajuste aun con cuellos ceñidos) y máximo `neckB.w * 0.38` (38 % para evitar fuga excesiva en solapas anchas).
  4. Respaldos sin camisa: `max(8, neckB.w * 0.18)` (18 % del ancho del cuello); sin cuello: `max(12, canvasWidth * 0.025)`.
- **Dónde aplica:** `clampNeckHorizontalToSafeRange` limita tanto el slider de cuello en `UnifiedGroupsInspector.tsx` como el arrastre directo sobre el lienzo en `App.tsx` cuando se está en **Modo Grupos (Panel General)**, mostrando la métrica exacta de holgura (`±X px · Cuello Y px vs Camisa Z px`) en el inspector. En **Modo Pieza**, el artista conserva libertad absoluta sin clamp.

#### 4.4 Panel General Simplificado en 4 Bloques Unificados (`UnifiedGroupsInspector.tsx`)
- **Reorganización de 7 grupos → 4 bloques anatómicos:**
  1. **`headFace` (`Cabeza y Rostro`):**
     - Pose `0`: ajustes finos de cabeza base y limpieza.
     - Extremos `±1`: subcontroles segmentados de **Cabeza Base** (desplazamiento + compresión uniforme), **Cabello** (desplazamiento + compresión + paralaje Front ↔ Back), **Rostro** (ojos/cejas/nariz/boca con protección de silueta + paralaje) y **Orejas** (seguimiento/compresión).
  2. **`neckCollar` (`Cuello y Camisa`):**
     - Expone el **Canal Aditivo Dual de Cuello**: clave de cabeza (`neck` con $\Delta X$ limitado por rango seguro dinámico en Yaw, altura/escala en Pitch) + ajuste cervical/clavicular ligado al cuerpo (`bodyYawNeck` en Yaw y `bodyPitchCerv` en Pitch, con clamp `CERVICAL_PITCH_LIMITS` `[0.70, 1.20]` / `±60px`), además del paralaje `Shirt-Front ↔ Shirt-Back` y sombra de cuello independiente.
  3. **`bodyLegs` (`Cuerpo y Piernas`):**
     - Torso (desplazamiento y compresión), paralaje **Torso ↔ Capa (`cloak`)**, piernas independientes en Yaw y fijas en Pitch, y sombra del pecho.
  4. **`arms` (`Brazos`):**
     - Pose `0`: selector de poses de brazos, articulación, `ArmPoseCalibrationPanel` y simetría/espejo.
     - Extremos `±1`: **toggle de Brazos en Reposo por defecto** (`studioLockRestingArms`), escorzo horizontal en Yaw (`armForeshorten`), rotación *follow-through* + solapamiento de antebrazos en Pitch (`forearmPitchOverlap`).
- **Filtrado por Eje (`getVisibleControlsForAxis`) y preservación de datos perpendiculares:** En `Yaw ±1` solo muestra controles horizontales; en `Pitch ±1` solo muestra controles verticales. Editar un eje nunca borra ni pisa los keyframes ni el `pivot9` del eje perpendicular.
- **Puente limpio a Modo Pieza y limpieza de UI:** Cada bloque cuenta con acceso directo a editar sus elementos individuales en *Modo Pieza* (`onEnterPieceMode`), manteniendo intacto `PoseInspector.tsx`. Se eliminó completamente el modal temporal de maqueta (`StudioSimplifiedMockupModal.tsx`) y su disparador.

#### 4.5 Coherencia Transversal: Turntable Contextual y Ladeo Lateral (`headRoll` / `bodyRoll`)
- **Turntable contextual (`resolveContextualTurntablePlan`, `evaluateTurntableTickPatch`):** Sincronizado con `studioAxis` (`yaw` / `pitch`), `previewScope` (`both` / `head` / `body`) e `inspectorMode` (`groups` / `piece`). Al aislar ejes, pone a cero los canales ortogonales sin mezclar `yaw` con `bodyTurn`.
- **Ladeo lateral (`applyLateralRollToHierarchy`):** Evaluado post-jerarquía para no interferir con las matrices de doble eje (`yaw × pitch`), respetando límites `±14°` (`±11°` perfil) en cuerpo, `±22°` (`±20°` perfil) en cabeza, reparto orgánico (`25%` cuello, `75%` cráneo, `−16%` contrapeso gravitacional en `backHair`), piernas estrictamente en `0°`, y `onionSkinZero` espejado correctamente con `scale(-1, 1)` cuando `flipX` está activo.

---

## 4. Mapa de Archivos Clave de la Arquitectura Vigente

| Módulo | Responsabilidad Principal |
| :--- | :--- |
| `src/types/rig.ts` | Contratos `StudioGroupId` (`headFace \| neckCollar \| bodyLegs \| arms`), `HierarchyCompensationMode`, `SlotParentRule`, `ArmForearmLinkRule`, `RigDefinition`, `RigPoseProfile`. |
| `src/rig/parentHierarchy.ts` | `DEFAULT_PARENT_HIERARCHY` (con `inheritScale: false` en brazos/cuello/camisa/capa/cabeza), `evaluateHierarchyChain` (incluye `parentPointWarpFn`) y matrices `Mat2D`. |
| `src/rig/renderer.ts` | Renderizado en vivo jerárquico, modo `additive_from_bind` estándar, `torsoWarpFn` trapezoidal en `Body Pitch`, `applyLateralRollToHierarchy`, dibujo articulado `drawForearmSegment`. |
| `src/rig/photoshopExport.ts` | Paridad de evaluación jerárquica padre-hijo (`evaluateHierarchyChain`) al exportar poses hacia Photoshop/After Effects. |
| `src/rig/rigSuggestions.ts` | Auto-rig de cabeza y cuerpo en deltas relativos locales (`isAdditive`), pivote de nariz `top-center` (`scaleX: 1`) y amortiguación de cejas `0.8`. |
| `src/rig/studioGroups.ts` | 4 bloques unificados, filtro por eje, `computeDynamicNeckSafeRange`, `clampNeckHorizontalToSafeRange`, `resolveStudioRestingArmsForView`, turntable contextual y espejado. |
| `src/rig/armResolver.ts` | Política determinista de profundidad (`resolveArmDepthPolicy`), `extractForearmRuleKey`, `computeSmartDefaultElbowPivotNorm`, filtrado `availableViews`. |
| `src/rig/rigLoader.ts` & `psdImporter.ts` | Defaults a `additive_from_bind`, reglas de importación PSD Bloques 1 y 2, `pivotsByView`, lectura de árbol y reconstrucción de `RigAssetBundle`. |
| `src/rig/psdStandardTools.ts` & `zStack.ts` | Renombrado, movido seguro en árbol, auto-trim, merge selectivo de PSD, normalización de rutas y orden Z de `customSlots` por ámbito PSD. |
| `src/components/UnifiedGroupsInspector.tsx` | UI de los 4 bloques unificados, métricas del rango seguro del cuello, canal dual cervical, toggle de brazos en reposo y salto a Modo Pieza. |
| `src/components/PoseInspector.tsx` | Modo Pieza completo, selector `Upper-Arm (Padre) / Forearm (Hijo)`, editor avanzado de jerarquía padre-hijo. |
| `src/components/PsdImporterView.tsx` | Montaje: árbol editable con Undo/Redo local, filtros `Desuso`/`Custom`, drag-and-drop, subida PNG, inspector contextual `Selección` / `Resumen del rig`. |
| `src/App.tsx` | Orquestador de Estudio, estado de `studioLockRestingArms` y restauración segura de `savedCustomArmsRef`, historial unificado de 60 pasos y persistencia en IndexedDB. |

---

## 5. Invariantes Críticas para Futuras Sesiones

1. **No revertir el estándar `!== 'socket_deltas_only'`:** Todo módulo que consulte el modo jerárquico debe tratar `undefined` y `'additive_from_bind'` como herencia viva activa (`studioGroups.ts`, `renderer.ts`, `photoshopExport.ts`, `rigSuggestions.ts`, `PoseInspector.tsx`).
2. **Nunca heredar escala en brazos desde el torso (`inheritScale: false`):** De lo contrario el escorzo vertical del pecho aplastará el grosor del antebrazo y la mano.
3. **Nunca duplicar desplazamiento del padre dentro de los hijos en `rigSuggestions.ts`:** En modo aditivo, los hijos guardan solo paralaje/offset relativo local.
4. **No fijar constantes en píxeles para el juego horizontal del cuello:** Debe seguir calculándose dinámicamente desde `neckB` vs `Shirt-Front`/`Shirt-Back` en la vista activa.
5. **Preservar `resolveArmDepthPolicy` en `3/4` y `3/4 Trasera`:** El brazo lejano siempre va `Behind` (`Under`) del torso y el cercano `Front` (`Over`), salvo override explícito del usuario en `armRigConfig`.
6. **Limpiar `savedCustomArmsRef` en cambios de ciclo de vida del personaje:** Cualquier flujo que cargue, elimine o reimporte un personaje debe invalidar la memoria temporal de brazos previos de Estudio.
7. **Proteger el historial Undo/Redo en Montaje y Estudio:** Mantener las confirmaciones inline sin usar `window.alert` ni `window.confirm`.

---

## 6. Pendientes Conocidos / Siguientes Pasos Naturales

1. **Calibración y QA en vivo con el personaje completo del usuario:** Importar el `.PSD` completo definitivo en Montaje, ejecutar el Auto-Rig en Estudio y validar visualmente la fluidez en extremos `−1`/`+1`, el juego del cuello dentro de la camisa y los brazos en reposo.
2. **Paridad de deformación trapezoidal en exportación PSD (observación menor):** Si en el futuro se requiere que la exportación estática por capas de Photoshop replique también la leve inclinación trapezoidal del torso en `Body Pitch`, habrá que evaluar si se exporta como malla/guía o se mantiene como efecto exclusivo del renderizador Canvas en vivo.
3. **Limpieza eventual del modo compatibilidad `socket_deltas_only`:** Una vez validado el personaje principal del usuario en producción, se puede decidir en una limpieza mayor si se retira el fallback legado de compatibilidad o se conserva oculto para migraciones.
