# Constancia Arquitectónica, Metodología de Trabajo, UX y Snapshot Técnico — Paralaje Direccional, Anatomía Simétrica, Material Design 3 y Paridad de Taller

- **Fecha del registro:** `2026-12-29`
- **Proyecto:** `Aren Rig Studio` (`Rig Studio 2D`)
- **Stack verificado:** React + Vite + TypeScript + Tailwind CSS (`server.ts` Express + Vite en puerto `3000`)
- **Estado técnico al cierre de este registro:**
  - `npm test` (`tsx --test src/rig/__tests__/*.test.ts`): **275 / 275 pruebas aprobadas** (35 archivos `*.test.ts`)
  - `npm run lint` (`tsc --noEmit`): **OK (0 errores)**
  - `npm run build` (`vite build`): **OK** *(nota informativa no bloqueante: aviso de Vite sobre `__dirname` en `vite.config.ts:109` y chunks > 500 kB)*
- **Referencias previas enlazadas:**
  - Constancia previa en repositorio: [`2026-12-28_constancia_arquitectura_ux_y_refactorizacion_rig.md`](./2026-12-28_constancia_arquitectura_ux_y_refactorizacion_rig.md) (`2026-12-28`, `258 / 258` pruebas)
  - Último *artifact* de cierre previo (ya respaldado en `/docs/`): [`2026-12-27_cierre_chat_rigging_yaw_pitch.md`](./2026-12-27_cierre_chat_rigging_yaw_pitch.md) (`2026-12-27`, `234 / 234` pruebas)
  - Plantilla utilizada: [`PLANTILLA_CONSTANCIA_ARQUITECTURA.md`](./PLANTILLA_CONSTANCIA_ARQUITECTURA.md)
- **Nota de trazabilidad:** El entorno actual no contiene carpeta `.git`. Cada ruta, símbolo, coeficiente, componente y resultado de pruebas fue contrastado directamente contra el código vigente en disco. Cualquier dato histórico previo que no pueda atribuirse de forma exacta sin historial de commits se marca explícitamente como **`[NO VERIFICADO]`**.

---

## 1. Propósito del Documento, Metodología de Trabajo y Filosofía de Diseño

Esta constancia sirve como **registro auditable** del por qué se tomó cada decisión técnica y visual entre el *artifact* de cierre (`2026-12-27`), la constancia arquitectónica (`2026-12-28`) y el estado actual (`2026-12-29`). Además de enumerar los cambios en código, formaliza **la forma en que trabajamos** para que futuras sesiones y auditorías mantengan coherencia estricta sin depender de la memoria del chat.

### 1.1 Protocolo de trabajo y cultura de decisión (cómo operamos siempre)

1. **Causa raíz y filosofía por encima del parche puntual:** Cuando se reporta un error o hallazgo visual (por ejemplo, *"en frontal el paralaje siempre esconde el mismo ojo"* o *"el lunar no sigue a la boca"*), el objetivo **no** es parchear ese caso aislado, sino identificar qué suposición lógica o arquitectónica lo produjo y auditar si existen más piezas, vistas o paneles afectados por el mismo defecto hermano.
2. **Estándares de la industria antes que complacencia ("cero caprichos"):** Toda inquietud o propuesta del usuario se evalúa críticamente frente a principios consolidados de rigging 2D (**Spine 2D**, **Live2D Cubism**, **Toon Boom Harmony**, **Krita**) y diseño de interfaz (**Google Material Design 3**). Si una idea contradice el estándar o introduce incoherencia matemática/UX, se señala con franqueza y se adapta a la solución correcta; si coincide, se generaliza en una regla limpia y reutilizable.
3. **Ciclo disciplinado `Auditoría → Validación → Implementación → Pruebas`:** Antes de introducir nuevas deformaciones, controles o excepciones anatómicas, se audita el alcance transversal en `rigSuggestions.ts`, `parentHierarchy.ts`, `rigLoader.ts`, `studioGroups.ts`, `renderer.ts` y la UI. Una vez validada la regla, se implementa con cobertura de pruebas unitarias.
4. **Simetría por clase anatómica (no caso por caso):** Las piezas que cumplen un rol par y simétrico reciben el mismo tratamiento matemático y de UI (pivote en borde articular, paralaje, escorzo relativo y rotación espejada en vistas frontales/traseras). Cuando una pieza queda fuera de la regla (como ojos/cejas o piernas en pieza única), la excepción se justifica explícitamente y se documenta como invariante.
5. **Trazabilidad honesta y verificable:** Ninguna constancia afirma comportamientos sin comprobarlos en disco. Los datos sin evidencia directa o sin `.git` para reconstruir diffs exactos se marcan como **`[NO VERIFICADO]`**.
6. **Respaldo garantizado en repositorio (`/docs/`):** Todo nuevo *artifact* de constancia o cierre técnico **debe copiarse siempre** dentro de `/docs/YYYY-MM-DD_constancia_<tema>.md` y enlazarse en [`docs/README.md`](./README.md) para quedar incluido automáticamente en los respaldos hacia GitHub.

### 1.2 Principios rectores (sin caprichos ni parches ad-hoc)

1. **Paralaje y escorzo direccionales reales (no lados hardcodeados):** El paralaje comunica cercanía/lejanía relativa a la cámara. En vistas simétricas (`fr`, `back0`), el ojo, la ceja y la oreja que retroceden **deben invertirse según el signo del giro (`−1` vs `+1`)**. En `Pitch`, nariz, boca y ojos/cejas conforman tres planos Z diferenciados.
2. **Toda proyección nace de un pivote articular lógico y admite compensación transversal:** Un volumen 2D inclinado en `Pitch` no solo se "achata"; pivota desde su anclaje real (`headBase` en `bottom-center` sobre el cuello) y puede ensancharse o cerrarse lateralmente (**Ancho `scaleX`**) para mantener solidez gráfica en cabeza, torso y cuello de camisa.
3. **Verdad estricta del PSD (cero controles fantasma):** Si una capa opcional (`foreheadShadow`, `cloak`, `mole`, `faceHair`, `neckShadow`, `sideHairRight/Left`, `legRight/Left`) no existe en un rig `flexible_standard`, no se registra su capacidad ni se expone en Estudio. Nunca se fuerza la separación de una capa unificada (ej. `legs` de pieza única).
4. **Aislamiento de estado por vista y pose base reproducible:** Las calibraciones propias de una vista (como el offset horizontal de `torsoShadow`) no contaminan otras vistas, y cambiar de vista en Estudio devuelve los brazos a su pose `Resting` válida para ese ángulo.
5. **Simplificación lingüística sin perder profundidad técnica + Google Material Design 3 genuino:** Cada control usa un nombre breve, consistente y humano (`Posición X/Y`, `Ancho`, `Alto`, `Rotación`, `Paralaje`, `Escorzo (Izq ↔ Der)`), evitando etiquetas redundantes y adoptando elevación real, jerarquía tonal de superficies y componentes M3 nativos.
6. **Agnosticismo total de personaje en Escenas, Taller y Audio:** Se erradican reglas pensadas exclusivamente para *"Aren"*. La dirección automática, el Taller de gestos, los comandos `@` y el análisis acústico operan sobre capacidades reales descubiertas de cualquier `.psd`.

---

## 2. Estándares de Industria Adoptados y Validación

| Decisión en Aren Rig Studio | Referencia en la Industria | Cómo se materializa en código |
| :--- | :--- | :--- |
| **Paralaje dinámico dependiente del signo de giro y 3 planos Z en Pitch** | **Live2D Cubism** (*Angle X/Y* sobre mallas frontales/medias/traseras con inversión simétrica de ojo/oreja lejana). | `src/rig/studioGroups.ts` (`getFaceDepthPlaneSlots`, `getEarDepthPlaneSlots`, `applyGroupDeltaToProfile`): `fr`/`back0` alterna el lado que retrocede según `−1`/`+1`; `Pitch` separa `nose (+0.5)`, `faceGroup (+0.25)` y ojos/cejas `(−0.5)`. |
| **Micro-paralaje iris/pupila acotado dentro de párpados** | **Live2D / Rigging facial 2D clásico** (profundidad óptica de córnea/pupila sin romper la máscara ocular ni las expresiones). | `src/rig/renderer.ts` (líneas `618–645`): `eyeParallaxX` (`±4 px`, `0.04 * eyeBaseNode.w * yaw`) y `eyeParallaxY` (`±3.5 px`, `0.04 * eyeBaseNode.h * pitch`), estrictamente `0` en Pose `0` y activo solo con `clipPupils && eyeBaseNode`. |
| **Tratamiento simétrico de anatomía par lateral (sin deformar ojos/cejas)** | **Spine 2D / Toon Boom Harmony** (huesos pares con pivote en el borde de inserción y escalado/rotación espejada; ojos protegidos para preservar acting). | `src/rig/studioGroups.ts`, `src/rig/rigSuggestions.ts`: `ears`, `sideHairRight/Left`, `arms` y `legRight/Left` opcional comparten `Escorzo (Izq ↔ Der)` + rotación espejada en `fr`/`back0` sobre borde de unión. Ojos/cejas excluidos explícitamente. |
| **Pivote articular craneal (`bottom-center`) + ajuste transversal `Ancho` en Pitch** | **Live2D / Proyección de perspectiva 2D** (el cráneo inclina desde el cuello y compensa anchura aparente de coronilla, solapas y hombros). | `src/rig/rigSuggestions.ts` (`headBase` `Pitch`: `pivot9: 'bottom-center'`, `scaleY = cosP * 0.99`), `src/rig/studioGroups.ts` (`scaleAxis?: 'active' \| 'x' \| 'y'`), `src/components/UnifiedGroupsInspector.tsx`. |
| **Jerarquía de dependencia semántica (`mole → faceGroup`)** | **Toon Boom Harmony / Rigging facial** (detalles ligados a la piel peribucal siguen la boca por defecto en lugar del cráneo rígido). | `src/rig/parentHierarchy.ts` (`DEFAULT_PARENT_HIERARCHY.mole.parentSlotId = 'faceGroup'`) + `src/rig/rigSuggestions.ts` (micro-curvatura `0.04 * R * sinT` en Yaw, `0` extra en Pitch). |
| **Eliminación de rotación cervical espuria en Yaw** | **Anatomía / Rigging 2D** (girar la cabeza en eje horizontal comprime y traslada levemente el cilindro del cuello; no ladea las clavículas). | `src/rig/rigSuggestions.ts` (`neck` Yaw y `suggestBodyYawNeckAdjust` con `rotation: 0`), `src/components/UnifiedGroupsInspector.tsx` (oculta `Inclinación clavicular` salvo legado `> 0.01°`; expone `Ancho (giro corporal)`). |
| **Espejado contextual (intercambio L/R vs inversión in situ)** | **Spine 2D / Moho** (el espejado de poses solo intercambia huesos L/R en vistas ortogonales simétricas; en `3/4` preserva identidad *near/far*). | `src/rig/studioGroups.ts` (`mirrorStudioGroupInProfile`): `swapHorizontalPartners = ang === 'fr' \|\| ang === 'back0'` en Yaw; `false` en `q3`, `back34`, `profile` y todo `Pitch`. |
| **Estética y ergonomía Google Material Design 3** | **Google Material Design 3 (M3)** (*Tonal Elevation*, sombras *key + ambient*, *State Layers*, controles pill/switch con checkmark, *Motion Standard*). | `src/index.css` (tokens Light/Dark, `.md-elevation-1`..`4`, `.md-state-layer`), `src/components/M3Controls.tsx` (`M3Switch`, `M3SliderTrack`, `M3SegmentedBar`), barra inferior móvil en `UnifiedGroupsInspector.tsx`. |
| **Capacidades agnósticas al personaje y dirección guiada por audio** | **Pipelines de producción de animación / lip-sync** (el motor lee morfología y dinámica acústica real en vez de listas hardcodeadas). | `src/rig/morphologySemantics.ts`, `src/rig/sceneSchema.ts`, `src/rig/animatedGestures.ts`, `src/rig/directionCommands.ts`, `src/rig/audioLipSyncProbe.ts` (`analyzeAudioDynamicsForAi`). |

---

## 3. Registro de Decisiones y Snapshot Técnico por Bloque de Trabajo

### Bloque 0 · Puente trazable entre el *artifact* `2026-12-27` (`234/234`) y la constancia `2026-12-28` (`258/258`)

Si se audita desde el último *artifact* (`cierre_chat_rigging_yaw_pitch.md`, `2026-12-27`), el primer salto estructural quedó registrado en [`2026-12-28_constancia_arquitectura_ux_y_refactorizacion_rig.md`](./2026-12-28_constancia_arquitectura_ux_y_refactorizacion_rig.md):
- Jerarquía viva Padre → Hijo como estándar (`hierarchyCompensation !== 'socket_deltas_only'`, `inheritScale: false` en brazos/cuello/camisa/capa/cabeza).
- Auto-rig convertido a deltas relativos locales (`isAdditive` en `rigSuggestions.ts`).
- Rango seguro dinámico del cuello (`computeDynamicNeckSafeRange` y `clampNeckHorizontalToSafeRange` basados en `neckB` vs `Shirt-Front`/`Shirt-Back`).
- Refactorización de 7 grupos a 4 bloques anatómicos (`headFace`, `neckCollar`, `bodyLegs`, `arms`), política determinista de profundidad de brazos en `3/4`, toggle `studioLockRestingArms` y turntable contextual.
- Árbol editable en Montaje con Undo/Redo local, drag-and-drop y merge selectivo de `.psd`.

Los Bloques I–VIII siguientes documentan **todo lo añadido, corregido y rediseñado después de esa constancia (`2026-12-28 → 2026-12-29`)**.

---

### Bloque I · Paralaje Facial Direccional, Micro-Paralaje Ocular, Lunar y `headBase` en Pitch

**Problema que resolvía:** En `Frontal Yaw` el paralaje seguía escondiendo el mismo ojo en ambos extremos (`−1` y `+1`); en `Pitch` la boca no participaba del paralaje y las pupilas no acompañaban sutilmente el plano respecto a los párpados; el lunar (`mole`) colgaba de `headBase` en lugar de la boca; y `headBase` en `Pitch` carecía de control transversal `Ancho` y de anclaje explícito en `bottom-center`.

**Por qué se resolvió así (filosofía):** El paralaje facial debe reforzar la sensación de volumen esférico y lectura expresiva sin alterar la estructura de expresiones del personaje. Por eso se excluyen explícitamente **ojos y cejas** del escorzo relativo y la rotación espejada por grupo.

**Implementación verificada (`src/rig/studioGroups.ts`, `src/rig/renderer.ts`, `src/rig/parentHierarchy.ts`, `src/rig/rigSuggestions.ts`):**
- **`getFaceDepthPlaneSlots(ang, studioAxis, extreme)` (`src/rig/studioGroups.ts`):**
  - En `fr`/`back0` con `Yaw`: `minus1` → `back: ['farEye', 'farBrow']`; `plus1` → `back: ['nearEye', 'nearBrow']`; `front: ['nose', 'faceGroup']`.
  - En vistas asimétricas (`q3`, `back34`, `profile`) con `Yaw`: siempre `front: ['nose', 'faceGroup']`, `back: ['farEye', 'farBrow']`.
  - En `Pitch` (todas las vistas): `front: ['nose', 'faceGroup']`, `back: ['farEye', 'nearEye', 'farBrow', 'nearBrow']`.
- **3 planos Z diferenciados en `Pitch` (`applyGroupDeltaToProfile` en `src/rig/studioGroups.ts`):** `nose` (`+0.5`), `faceGroup`/boca (`+0.25`) y ambos ojos/cejas (`−0.5`).
- **Micro-paralaje iris/pupila vs párpados (`src/rig/renderer.ts`):**
  - `eyeParallaxX` acotado a `[-4, 4]` px (`(s.yaw || 0) * max(2, eyeBaseNode.w * 0.04)`).
  - `eyeParallaxY` acotado a `[-3.5, 3.5]` px (`(s.pitch || 0) * max(1.5, eyeBaseNode.h * 0.04)`).
  - Multiplicado por `pxScale = clipPupils && eyeBaseNode ? 1 : 0` para no fugarse de la esclera si el recorte está apagado.
- **Lunar (`mole`) emparentado a la boca (`src/rig/parentHierarchy.ts`, `src/rig/rigSuggestions.ts`):**
  - `DEFAULT_PARENT_HIERARCHY.mole.parentSlotId` actualizado de `'headBase'` a `'faceGroup'`. *(Cambio explícito respecto al artifact del `2026-12-27`, donde figuraba `'headBase'`.)*
  - En modo aditivo: `Yaw` aplica solo un micro-desplazamiento de curvatura (`sign * 0.04 * R * sinT`, `scaleX: 1`); `Pitch` queda en `dx: 0, dy: 0, scaleY: 1`.
- **Ojos simétricos en `fr` `Yaw` (`src/rig/rigSuggestions.ts`):** Tanto `farEye` como `nearEye` invierten simétricamente `scaleX` (`0.87` al comprimir / `1.03` al abrir) y `pivot9` (`middle-right` / `middle-left`) según el extremo.
- **`headBase` en `Pitch` (`src/rig/rigSuggestions.ts`, `src/rig/studioGroups.ts`):** Ancla en `pivot9: 'bottom-center'` (si aún no existía pivote), `scaleY = round2(cosP * 0.99)` y soporta ajuste independiente `scaleAxis: 'y'` (**Alto**) y `scaleAxis: 'x'` (**Ancho**).

---

### Bloque II · Partes Pares Simétricas: Orejas, Mechones Laterales y Piernas Separadas Opcionales

**Problema que resolvía:** Las orejas no tenían control de paralaje ni compresión horizontal en `Yaw`, giraban en la misma dirección en vistas frontales en vez de espejadas desde su borde craneal, y los mechones laterales carecían de controles equivalentes. Además, se necesitaba preparar compatibilidad opcional para personajes con piernas separadas (`Izq`/`Der`) sin alterar rigs de pieza única (`legs`).

**Por qué se resolvió así (filosofía):** *"Las partes iguales se tratan de manera similar."* La anatomía par lateral comparte un único contrato geométrico: pivote de unión + paralaje en `Yaw` + escorzo relativo horizontal (`Izq ↔ Der`) + rotación espejada en vistas ortogonales (`fr`/`back0`).

**Implementación verificada (`src/rig/studioGroups.ts`, `src/rig/rigSuggestions.ts`, `src/rig/rigLoader.ts`, `src/rig/defaultProfiles.ts`, `src/rig/parentHierarchy.ts`, `src/rig/renderer.ts`, `src/components/UnifiedGroupsInspector.tsx`):**
- **Orejas (`ears`):**
  - `getEarDepthPlaneSlots(ang, studioAxis, extreme)` alterna la oreja cercana/lejana dinámicamente en `fr`/`back0` `Yaw`, mantiene `nearEar`/`farEar` en `q3`/`back34` y retorna `{ front: [], back: [] }` en `Pitch` (desplazamiento/rotación paralela o espejada).
  - En `fr` `Yaw` (`rigSuggestions.ts`): `scaleX: 0.84` al girar detrás de la mejilla vs `1.06` al abrir hacia cámara.
  - En `applyGroupDeltaToProfile`: `earForeshortenDelta` (`+0.5` en `farEar`, `−0.5` en `nearEar`, clamp `[0.65, 1.35]`), `pivot9` de borde (`middle-right`/`middle-left`) y rotación espejada (`mirrorSign = -1` en `farEar` para `fr`/`back0`).
- **Mechones laterales (`sideHairRight` / `sideHairLeft`):**
  - En `fr` `Yaw` (`rigSuggestions.ts`): escorzo asimétrico espejado (`0.55` al plegarse vs `0.25` al abrir) desde `middle-left`/`middle-right`.
  - En `UnifiedGroupsInspector` + `studioGroups.ts`: `Paralaje`, `Posición X`/`Y`, `Escorzo (Izq ↔ Der)` (`sideHairForeshortenDelta`) y `Rotación` espejada en `fr`/`back0` (`mirrorSign = -1` en `sideHairRight`).
- **Slots opcionales de piernas separadas (`legRight` / `legLeft`):**
  - `src/rig/rigLoader.ts`: detecta `Body/Right-Leg`, `Body/Legs/Right`, `Body/Left-Leg`, `Body/Legs/Left` (con o sin prefijo de vista). Solo si existen habilita `legRight`/`legLeft` en `availableBodySlots`; **en caso contrario conserva exclusivamente `'legs'`**.
  - `src/rig/defaultProfiles.ts` (`neutralBodyMap`), `src/rig/parentHierarchy.ts` (`parentSlotId: 'root'`, sin herencia), `src/rig/renderer.ts` (`drawLegPart`), `src/rig/rigSuggestions.ts` (`scaleX` diferenciado en `Yaw`, fijas en `Pitch`) y `src/components/UnifiedGroupsInspector.tsx` (`targetSubGroup: 'separateLegs'` con `Posición X`, `Paralaje` y `Escorzo (Izq ↔ Der)` vía `legForeshortenDelta`).

---

### Bloque III · Cuello, Cuello de Camisa, Torso y Aislamiento de Sombra del Torso por Vista

**Problema que resolvía:** En `Yaw` el cuello mostraba una rotación clavicular central carente de utilidad anatómica mientras faltaba control explícito de su compresión horizontal en giro corporal; el cuello de camisa (`collar`) se ensanchaba/encogía en `Pitch` sin sliders para el usuario; el torso carecía de rotación y compensación transversal `Ancho` en `Pitch`; y la sombra del torso (`torsoShadow`) en `3/4` heredaba el offset horizontal calibrado en `Frontal`.

**Implementación verificada (`src/rig/rigSuggestions.ts`, `src/rig/defaultProfiles.ts`, `src/rig/renderer.ts`, `src/rig/studioGroups.ts`, `src/App.tsx`, `src/components/UnifiedGroupsInspector.tsx`):**
- **Cuello en `Yaw`:** `suggestHeadLayerTransformBase` (`neck`) y `suggestBodyYawNeckAdjust` fijan `rotation: 0` (conservando `dx: ±1.2% torsoW` y `scaleX: 0.97` en giro corporal). En `UnifiedGroupsInspector.tsx`, `Inclinación clavicular` se oculta en `Yaw` salvo rigs legados con rotación no nula guardada (`showBodyYawNeckRot`); en su lugar se expone **`Ancho (giro corporal)`** (`bodyYawNeck.scaleX` en `[0.7, 1.3]`) junto al `Ancho` de cabeza.
- **Cuello de camisa (`collar`) y `torso`:**
  - `collar` expone `Posición X/Y`, **`Ancho`** (tanto en `Yaw` como en `Pitch` vía `scaleAxis: 'x'`), `Alto` (`scaleAxis: 'y'`), `Paralaje` y `Rotación`.
  - `torso` expone `Posición X/Y`, **`Ancho`** (también en `Pitch` vía `scaleAxis: 'x'`), `Alto` y `Rotación` en ambos ejes.
- **Sombra del torso aislada por vista:**
  - `ShadowRigRules.torsoShadowOffsetXByView` + `resolveEffectiveTorsoShadowOffsetX(rigDef, expr, ang)` (`src/rig/defaultProfiles.ts`): prioriza el offset específico de la vista activa, cae al campo global legado `torsoShadowOffsetX` solo si la vista no tiene entrada, y suma `expr.tsh`.
  - Consumido en `src/rig/renderer.ts`, actualizado con merge seguro en `handleUpdateShadowRigRules` (`src/App.tsx`) y editable por vista en Pose `0` (`UnifiedGroupsInspector.tsx`, con botón `Restaurar auto`).

---

### Bloque IV · Brazos, Espejado Universal por Vista/Eje y Reinicio al Cambiar de Vista

**Problema que resolvía:** En `3/4 Yaw` no podía desplazarse el par de brazos en conjunto hacia adentro/afuera respecto al torso (solo separarlos desde el centro); el botón de espejar estaba restringido y no permitía probar simetría en `3/4` o `Pitch`; y al cambiar de vista podían quedar arrastradas poses de brazos manuales del ángulo anterior.

**Implementación verificada (`src/rig/studioGroups.ts`, `src/components/UnifiedGroupsInspector.tsx`, `src/App.tsx`):**
- **Posición conjunta de brazos en `Yaw`:** Nuevo slider `Posición X` (`targetSubGroup: 'arms'`, `dispDelta`) junto a `Separación X` (`armDepthSpreadDelta`) y `Escorzo (Izq ↔ Der)` (`armForeshortenDelta`).
- **Espejado habilitado en todas las vistas y ejes (`mirrorStudioGroupInProfile`):**
  - `swapHorizontalPartners = ang === 'fr' || ang === 'back0'` en `Yaw` (`head` y `body`), intercambiando pares anatómicos e invirtiendo `dx`, `rotation` y `pivot9`.
  - En `q3`, `back34`, `profile` y en todo `Pitch` (`swapHorizontalPartners = false`), invierte signos **in situ** sin intercambiar compañeros ni alterar pivotes calibrados de vista asimétrica.
  - En UI (`UnifiedGroupsInspector.tsx`), `canMirror = true` con tooltip contextual (`Espejar este bloque` / `Invertir giro` / `Invertir inclinación`).
- **Reinicio automático de brazos al cambiar de vista (`src/App.tsx`):** Tanto `handleSwitchViewAngle` como `handleSwapReferenceView` limpian `savedCustomArmsRef.current = null`, calculan `resolveStudioRestingArmsForView(bundle.capabilities, targetAng)` y ponen `forearmRotR: 0`, `forearmRotL: 0`.

---

### Bloque V · Filtrado Estricto contra el PSD (Cero Controles Fantasma)

**Problema que resolvía:** Capas opcionales ausentes del `.psd` (por ejemplo, `foreheadShadow` o `cloak`) podían seguir apareciendo como sliders o bloques vacíos en el Estudio.

**Implementación verificada (`src/rig/rigLoader.ts`, líneas `2435–2519`):**
- `availableHeadSlots` y `availableBodySlots` validan la existencia real de nodos en `nodes` (`foreheadShadow`, `cloak`, `mole`, `faceHair`, `neckShadow`, `sideHairRight`, `sideHairLeft`, `legRight`, `legLeft`, `shirtBack`, etc.).
- Los fallbacks incondicionales quedan estrictamente restringidos a `rigMode === 'aren_legacy'`; en rigs `flexible_standard`, ningún slot ausente se registra ni se muestra en el inspector.

---

### Bloque VI · Simplificación de Lenguaje/UX y Estética Google Material Design 3

**Problema que resolvía:** El inspector mostraba etiquetas largas o redundantes (ej. *"brazos en reposo al editar -1"*), controles visualmente planos sin elevación ni formas genuinas de Material Design 3, y disparidad entre switches/sliders/segmentados.

**Implementación verificada (`src/index.css`, `src/components/M3Controls.tsx`, `src/components/UnifiedGroupsInspector.tsx`, y adopción transversal en `PoseInspector.tsx`, `ArmPoseCalibrationPanel.tsx`, `StudioMobileProbeDock.tsx`, `App.tsx`):**
- **Sistema de tokens y elevación M3 (`src/index.css`):**
  - Paleta **Light** (`--md-sys-color-surface: #F8FAFD`, `--md-sys-color-primary: #0B57D0`, contenedores tonales) y **Dark** (`#11151C`, `#A8C7FA`).
  - Curva de movimiento estándar `--md-sys-motion-standard: cubic-bezier(0.2, 0, 0, 1)`.
  - 4 niveles de elevación (`.md-elevation-1` a `.md-elevation-4`) con doble sombra *key + ambient* (y borde especular superior `inset 0 1px 0 rgba(255,255,255,...)` en modo oscuro para jerarquía clara).
  - Capa táctil/hover `.md-state-layer` con micro-escala `0.99` al presionar.
- **Primitivas compartidas M3 (`src/components/M3Controls.tsx`):**
  - `M3Switch`: `42×24 px`, handle animado con checkmark de confirmación cuando está activo.
  - `M3SliderTrack`: pista con relleno activo desde el origen neutro (`0` o valor configurado), punto indicador de origen y restablecimiento por doble clic.
  - `M3SegmentedBar`: grupo segmentado conectado en cápsula `rounded-full` con elevación `.md-elevation-1` en la opción activa.
- **Simplificación de lenguaje y layout (`src/components/UnifiedGroupsInspector.tsx`):**
  - Switch compacto `Fijar brazos en reposo` (reemplaza tarjeta verbose de estado).
  - Taxonomía uniforme (`Posición X`, `Posición Y`, `Ancho`, `Alto`, `Rotación`, `Paralaje`, `Escorzo (Izq ↔ Der)`), suelo tipográfico `≥ 11px` y barra de navegación inferior fija M3 para móvil (`lg:hidden`, `.md-elevation-3`, `pb-safe`).

---

### Bloque VII · Taller de Gestos, Director IA de Escenas, Morfología Genérica, Comandos `@` y Audio

**Problema que resolvía:** Heurísticas específicas de personaje limitaban la reutilización con otros `.psd`; el Taller no aceptaba de extremo a extremo todas las variantes descubiertas (pupilas, lágrimas, reacciones, ojos cerrados equivalentes); `tilt_curious` movía `yaw` en lugar de ladeo de cabeza (`headRoll`); y la dirección automática carecía de comandos `@` buscables sin acentos y de lectura real de picos acústicos.

**Implementación verificada:**
- **`src/rig/morphologySemantics.ts`:** `findMatchingVariantToken` y `findMatchingEyeVariant` (incluye equivalencias morfológicas `Tight-Closed ↔ Tightly-Closed` y `Soft-Closed ↔ Softly-Closed`), además de `getVariantCustomNote`.
- **`src/rig/animatedGestures.ts`:** `validateAndNormalizeAnimatedGesture` y `evaluateAnimatedGestureFrame` aceptan `pupilTypes` dinámicos, lágrimas, reacciones y ojos cerrados equivalentes de extremo a extremo.
- **`src/rig/sceneSchema.ts`:** `buildAiContextPackage` emite reglas morfológicas genéricas, enum dinámico de `pupilTypes` y el bloque opcional `audioDynamics` con picos y silencios reales.
- **`src/rig/sceneDirector.ts`:** `tilt_curious` en `evaluateSceneFrame` impulsa **`headRoll += 0.28 * k`** en vez de `yaw`; `pickContextualBodyMotion` y `autoDirectSceneFromTranscript` emiten `headRoll`, `bodyPitch` y `bodyRoll` contextuales y gestos de Taller sin solapamiento.
- **`src/rig/directionCommands.ts`:** Nuevo catálogo de comandos `@` (`buildDirectionCommandCatalog`, `extractActiveMention`, `filterDirectionCommands` insensible a acentos, `resolveExplicitDirectives`) agrupado en `movimiento`, `gesto_taller`, `expresion` y `variante`.
- **`src/rig/audioLipSyncProbe.ts`:** `analyzeAudioDynamicsForAi` detecta picos (`impact_spike`, `loud_burst`) y tramos silenciosos (`quietSpans`) para sincronizar acentos y pausas dramáticas.

---

### Bloque VIII · Registro Consolidado de Bugs Resueltos (`2026-12-28 → 2026-12-29`)

| # | Síntoma reportado | Causa raíz | Solución verificada |
| :- | :--- | :--- | :--- |
| 1 | Paralaje facial siempre ocultaba el ojo derecho en `Frontal Yaw` | Conjunto *back* estático sin considerar el signo del giro en vistas simétricas | `getFaceDepthPlaneSlots` alterna `farEye`/`farBrow` (`−1`) vs `nearEye`/`nearBrow` (`+1`) en `fr`/`back0`. |
| 2 | La boca no acompañaba el paralaje en `Pitch` | El paralaje `Pitch` solo diferenciaba nariz vs ojos | `applyGroupDeltaToProfile` aplica 3 planos: `nose (+0.5)`, `faceGroup (+0.25)`, ojos/cejas `(−0.5)`. |
| 3 | El lunar se desfasaba de la boca | `mole` estaba emparentado a `headBase` | `DEFAULT_PARENT_HIERARCHY.mole.parentSlotId = 'faceGroup'` + micro-offset `0.04` en `Yaw` y `0` en `Pitch`. |
| 4 | Orejas giraban hacia el mismo lado y el cuello rotaba en `Yaw` | Faltaba signo espejo en `fr`/`back0` para orejas y el auto-rig asignaba rotación cervical en `Yaw` | `mirrorSign = -1` sobre pivote de borde craneal en `fr`/`back0`; `rotation: 0` en `neck` `Yaw` y `suggestBodyYawNeckAdjust`. |
| 5 | `torsoShadow` en `3/4` heredaba la posición X de `Frontal` | Offset global único `torsoShadowOffsetX` | Nuevo mapa por vista `torsoShadowOffsetXByView` + `resolveEffectiveTorsoShadowOffsetX`. |
| 6 | Controles fantasma para capas ausentes en el `.psd` | Fallbacks amplios en `availableHeadSlots`/`availableBodySlots` | Validación estricta contra `nodes` en modo `flexible_standard` (`aren_legacy` aislado). |
| 7 | `headBase` en `Pitch` sin pivote lógico ni ajuste `Ancho` (y `collar`/`torso` sin `Ancho`) | `applyGroupDeltaToProfile` solo escalaba sobre el eje activo | `headBase` `Pitch` ancla en `bottom-center`; `scaleAxis: 'x' \| 'y'` habilita `Ancho` transversal en `headBase`, `collar` y `torso`. |
| 8 | Espejado deshabilitado fuera de `Frontal Yaw` | UI bloqueaba el botón fuera de vistas simétricas | `mirrorStudioGroupInProfile` diferencia intercambio L/R (`fr`/`back0` `Yaw`) vs inversión *in situ* (`3/4`, `Pitch`). |

---

## 4. Mapa de Archivos Clave de la Arquitectura Vigente

| Módulo | Responsabilidad Principal |
| :--- | :--- |
| `src/rig/studioGroups.ts` | 4 bloques unificados, `getFaceDepthPlaneSlots`, `getEarDepthPlaneSlots`, `applyGroupDeltaToProfile` (`scaleAxis`, 3 planos Z en `Pitch`, `earForeshortenDelta`, `sideHairForeshortenDelta`, `legForeshortenDelta`, brazos conjuntos), `mirrorStudioGroupInProfile` universal. |
| `src/rig/rigSuggestions.ts` | Coeficientes proporcionales, `headBase` `Pitch` (`bottom-center`), ojos/orejas/mechones simétricos en `fr` `Yaw`, `mole` relativo a `faceGroup`, cuello en `Yaw` con `rotation: 0`, soporte `legRight`/`legLeft`. |
| `src/rig/parentHierarchy.ts` | `DEFAULT_PARENT_HIERARCHY` con `mole → faceGroup` y slots raíz `legRight`/`legLeft`. |
| `src/rig/defaultProfiles.ts` | `neutralBodyMap()` con `legRight`/`legLeft` y `resolveEffectiveTorsoShadowOffsetX` aislado por vista. |
| `src/rig/rigLoader.ts` | Filtrado estricto de `availableHeadSlots`/`availableBodySlots` contra nodos PSD reales y detección opcional de piernas separadas (`Body/Right-Leg`, `Body/Legs/Right`, etc.). |
| `src/rig/renderer.ts` | Micro-paralaje iris/pupila vs párpados, `drawLegPart` para piernas separadas opcionales y lectura de `resolveEffectiveTorsoShadowOffsetX`. |
| `src/components/UnifiedGroupsInspector.tsx` | Panel General simplificado M3, barra móvil inferior, controles de `Ancho` en `Pitch`, paralaje/escorzo/rotación de orejas y mechones, `Ancho (giro corporal)` y ocultación de rotación cervical legada en `Yaw`, espejado universal. |
| `src/components/M3Controls.tsx` & `src/index.css` | Sistema Material Design 3 completo (paleta tonal Light/Dark, `.md-elevation-1`..`4`, `.md-state-layer`, `M3Switch`, `M3SliderTrack`, `M3SegmentedBar`). |
| `src/App.tsx` | Reinicio automático de brazos a pose `Resting` en `handleSwitchViewAngle` / `handleSwapReferenceView` y merge por vista de `torsoShadowOffsetXByView`. |
| `src/rig/morphologySemantics.ts`, `animatedGestures.ts`, `sceneDirector.ts`, `directionCommands.ts`, `audioLipSyncProbe.ts`, `sceneSchema.ts` | Paridad de Taller, morfología agnóstica, `tilt_curious → headRoll`, dirección contextual sin solapamiento, comandos `@` sin acentos y `audioDynamics`. |

---

## 5. Invariantes Críticas y Reglas de Oro para Futuras Sesiones

### 5.1 Invariantes de proceso (forma de trabajar)
1. **No parchar síntomas aislados:** Todo hallazgo visual exige revisar qué filosofía o fórmula lo originó y buscar defectos hermanos antes de editar.
2. **No implementar por complacencia:** Toda petición debe validarse frente a estándares reales (**Spine 2D**, **Live2D**, **Toon Boom**, **Krita**, **Material Design 3**) y honestidad técnica.
3. **Auditar antes de reescribir contratos:** Confirmar el alcance real en `rigSuggestions.ts`, `studioGroups.ts`, `parentHierarchy.ts`, `rigLoader.ts`, `renderer.ts` y la UI antes de aplicar cambios estructurales.
4. **Siempre persistir la documentación en `/docs/`:** Ninguna constancia de cierre queda únicamente como `.artifact` local; siempre debe copiarse a `/docs/` y registrarse en `docs/README.md` para asegurar respaldo en GitHub.

### 5.2 Invariantes técnicas
1. **Nunca fijar el lado del paralaje en vistas simétricas (`fr`/`back0`):** Consultar siempre `getFaceDepthPlaneSlots` / `getEarDepthPlaneSlots`.
2. **No aplicar escorzo relativo ni rotación espejada por grupo a ojos o cejas:** Reservar ese patrón para anatomía par lateral (`ears`, `sideHair`, `arms`, y `separateLegs` opcional).
3. **Preservar compatibilidad con `legs` de pieza única:** Solo activar `legRight`/`legLeft` si el PSD declara ambas/alguna capa separada.
4. **Cero slots fantasma en `flexible_standard`:** `availableHeadSlots`/`availableBodySlots` dependen exclusivamente de la existencia real en `nodes`; fallbacks incondicionales solo para `aren_legacy`.
5. **Toda compresión de `Pitch` parte de su pivote articular (`headBase = bottom-center`) y conserva control transversal `Ancho`.**
6. **Cambiar de vista en Estudio siempre restablece brazos a su pose `Resting` válida para ese ángulo.**
7. **Mantener disciplina Material Design 3:** Usar `M3Switch`, `M3SliderTrack`, `M3SegmentedBar`, tokens `--md-sys-*`, elevaciones `.md-elevation-*` y tipografía `≥ 11px`.
8. **Mantener las invariantes previas del `2026-12-28`:** Estándar `hierarchyCompensation !== 'socket_deltas_only'`, `inheritScale: false` en brazos, deltas relativos locales en `rigSuggestions.ts` y rango seguro dinámico del cuello.

---

## 6. Verificación de Pruebas, Notas `[NO VERIFICADO]` y Pendientes Naturales

### 6.1 Cobertura verificada (`234 → 258 → 275`)
- **Ejecución verificada hoy:** `tsx --test src/rig/__tests__/*.test.ts` → **275 / 275 aprobadas** (`0` fallos); `npm run lint` (`tsc --noEmit`) → **0 errores**; `npm run build` (`vite build`) → **OK**.
- **Nuevas pruebas identificadas tras la constancia `2026-12-28`:**
  - `src/rig/__tests__/unifiedYawPitch.test.ts` (**9 pruebas nuevas**, líneas `726–1137`): paralaje facial dinámico en `fr`/`back0` vs `q3`, compresión de ojo/ceja que retrocede en `fr +1`, paralaje/rotación/escorzo de orejas, `rotDelta`/`dispDelta` en torso/collar/brazos, espejado universal L/R vs *in situ*, `resolveEffectiveTorsoShadowOffsetX`, pivote `bottom-center` y `Ancho` en `Pitch`, 3 planos Z faciales en `Pitch` y anatomía par simétrica (`ears`, `sideHair`, `separateLegs`).
  - `src/rig/__tests__/workshopParityAndCommands.test.ts` (**7 pruebas**): paridad de Taller (`pupilTypes`, lágrimas, reacciones, ojos cerrados equivalentes), morfología genérica en `buildAiContextPackage`, `tilt_curious → headRoll`, `autoDirectSceneFromTranscript` contextual sin solapamiento, comandos `@` sin acentos y `audioDynamics`.
- **Nota de rigor `[NO VERIFICADO]`:** Entre las **`258`** pruebas reportadas en `2026-12-28` y las **`275`** verificadas hoy hay un delta de **`+17`**. `16` pruebas quedan mapeadas exactamente arriba (`9 + 7`); la **`1`** prueba restante de diferencia no puede atribuirse con certeza sin `.git`, por lo que se registra como **`[NO VERIFICADO]`**.

### 6.2 Pendientes conocidos / siguientes pasos naturales
1. **QA visual en vivo con el `.psd` completo definitivo del usuario:** Validar en navegador el paralaje de 3 planos en `Pitch`, el micro-paralaje de pupilas bajo párpados, la rotación espejada de orejas y mechones en `Frontal`, el cuello dentro de la camisa y la sombra del torso independiente en `3/4`.
2. **Prueba con un personaje con piernas separadas (`Body/Right-Leg` / `Body/Left-Leg`):** Verificar en vivo los nuevos slots opcionales cuando exista un `.psd` con piernas divididas (el flujo de pieza única `legs` ya permanece intacto).
3. **Advertencia informativa de Vite en build:** Evaluar en una futura limpieza técnica migrar `__dirname` en `vite.config.ts:109` a `import.meta.dirname`.
