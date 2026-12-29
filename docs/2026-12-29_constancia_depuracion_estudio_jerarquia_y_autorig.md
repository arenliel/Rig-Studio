# Constancia Arquitectónica, UX y Snapshot Técnico — Depuración de Estudio, Corrección Jerárquica y Auto-Rig Sutil

- **Fecha del registro:** `2026-12-29`
- **Proyecto:** `Aren Rig Studio` (`Rig Studio 2D`)
- **Stack verificado:** React + Vite + TypeScript + Tailwind CSS (`server.ts` Express + Vite en puerto `3000`)
- **Estado técnico al cierre de este registro:**
  - `npx tsx --test src/rig/__tests__/*.test.ts`: **277 / 277 pruebas aprobadas**
  - `npm run lint` (`tsc --noEmit`): **OK (0 errores)**
  - `compile_applet` (`vite build`): **OK**
- **Referencia previa enlazada:** [`2026-12-29_constancia_paralaje_simetria_m3_y_flujo_auditoria.md`](./2026-12-29_constancia_paralaje_simetria_m3_y_flujo_auditoria.md)

---

## 1. Propósito del Documento y Filosofía de Diseño

Registra la ejecución por fases de la auditoría de **Estudio general** (`Yaw` y `Pitch` en vistas frontales y anguladas): eliminación de controles redundantes o sin rol de perspectiva, corrección raíz de dobles transformaciones padre→hijo (`mole` y `sideHair`), física gravitacional coherente al rotar el torso en `3/4 Pitch`, refinamiento de paralaje/compresión facial y enriquecimiento sutil del Auto-Rig.

### 1.1 Principios rectores

1. **Solo controles con rol real de perspectiva:** cada slider en Estudio general debe corresponder a un efecto geométrico verdadero en la vista y eje activos (ej. un cuello o torso no rotan sobre el plano de cámara en `Yaw`, ni existe inclinación clavicular en `Pitch` frontal).
2. **Jerarquía viva sin doble transformación:** el resolutor de subgrupos respeta dinámicamente el árbol padre→hijo real en lugar de asumir listas planas de hermanos; los hijos (`mole`, `sideHair`) permanecen anclados a sus padres (`faceGroup`, `frontHair`) sin duplicar desplazamiento, paralaje ni escala.
3. **Eliminación de código muerto en la misma pasada:** al retirar controles redundantes (`Ancho (giro corporal)`, `Posición X` en orejas/brazos `Yaw`), se podaron props, handlers y variables locales sin consumidores, preservando únicamente la compatibilidad de esquema para perfiles JSON previos.

---

## 2. Estándares de Industria Adoptados y Validación

| Decisión en Aren Rig Studio | Referencia en la Industria | Cómo se materializa en código |
| :--- | :--- | :--- |
| **Filtrado dinámico de ancestros en grupos unificados** | **Live2D Cubism** (*Deformer* padre-hijo) / **Spine 2D** | `src/rig/studioGroups.ts` (`filterOutNestedDescendants` + preservación exclusiva de pares opuestos `torso ↔ cloak` en `parallaxDelta`) |
| **Herencia fraccional de torso + compensación gravitacional de brazos** | **Spine 2D / Toon Boom Harmony** | `src/rig/renderer.ts` (`TORSO_PITCH_HEAD_FOLLOW = 0.35`, `TORSO_PITCH_ARM_GRAVITY_COMP = 0.75` en vistas `q3`/`profile`/`back34`) |
| **Paralaje facial en 3 planos Z en `Yaw` y `Pitch`** | **Live2D Cubism** | `src/rig/studioGroups.ts` (`nose: +0.5`, `faceGroup: +0.25`, `backSet: -0.5` en ambos ejes) |
| **Compresión facial sesgada hacia la mejilla que se aleja** | **Live2D Cubism** (*cluster foreshortening*) | `src/rig/studioGroups.ts` (`biasX = 0.3` o `0.7` según centro `back` vs `front` en `Yaw`) |
| **Visibilidad contextual de controles por vista/eje** | **Live2D / Harmony** | `src/components/UnifiedGroupsInspector.tsx` (`isAngledPitchView` para `torso.rotation`, `collar.rotation` e `Inclinación clavicular`) |

---

## 3. Registro de Decisiones y Snapshot Técnico por Bloque de Trabajo

### Bloque I · Corrección jerárquica raíz y paralaje/compresión facial

**Problema que resolvía:** `mole` (hijo de `faceGroup`) sufría **2× desplazamiento** en `Posición X/Y` y **doble escala/arrastre** en `Ancho/Alto` al editar `Rasgos faciales`; el mismo bug afectaba a `sideHairRight`/`sideHairLeft` (hijos de `frontHair`) al editar `Cabello`. Además, en `Yaw`, `nose` y `faceGroup` compartían `+0.5`, y la compresión facial usaba centro simétrico `0.5`.

**Implementación verificada (`src/rig/studioGroups.ts`, `src/rig/rigSuggestions.ts`):**
- **`filterOutNestedDescendants(slots, parentMap)`:** excluye cualquier slot cuyo ancestro activo ya esté en la lista editable (respetando `resolveEffectiveParentMap`, incluidos overrides personalizados del usuario).
- **Excepción controlada para pares de paralaje opuesto:** `torso` (`frontSet`) y `cloak` (`backSet`) conservan contramovimiento en `parallaxDelta` únicamente; `isParallaxOnlySlot` impide que `cloak` reciba `dispDelta`, `scaleFactor` o `rotDelta` duplicados.
- **Paralaje facial diferenciado en `Yaw` y `Pitch`:** `nose` `+0.5`, `faceGroup` `+0.25`, `backSet` `-0.5`.
- **Pivote de compresión facial en `Yaw`:** sesgado hacia el lado del plano lejano (`0.3` izquierda / `0.7` derecha) según centros reales de `facePlanes.back` vs `facePlanes.front`, con fallback geométrico por vista/extremo.
- **Lunar (`mole`) en Auto-Rig `Yaw`:** en modo aditivo, `dx = 0` (antes `0.04 * R * sinT`) y `scaleX = 1` para mantener distancia constante respecto a la boca.

### Bloque II · Física coherente de `Torso → Rotación` en `3/4 Pitch`

**Problema que resolvía:** `neck` tiene `inheritRotation: false` mientras brazos y solapas tienen `inheritRotation: true`, por lo que al inclinar el torso la cabeza quedaba rígida (aparentando echarse atrás) y los brazos giraban en exceso contra la gravedad.

**Implementación verificada (`src/rig/renderer.ts`):**
- En `q3`/`profile`/`back34` con `effectiveBodyPitch` activo y `torso.pitchT.rotation !== 0`:
  - **`neck`:** recibe `torsoPitchRotRad * 0.35` (`TORSO_PITCH_HEAD_FOLLOW`) cuando `parentSlotId === 'torso'`, `!inheritRotation` y `!isCompatChild('neck')`. `headBase` hereda ese ángulo de `neck`.
  - **`armRight` / `armLeft`:** reciben `buildCanvasPivotMat2D(shoulderSocket, 0, 0, -torsoPitchRotRad * 0.75, 1, 1)` (`TORSO_PITCH_ARM_GRAVITY_COMP`) cuando `parentSlotId === 'torso'`, `inheritRotation` y `!isCompatChild(...)`, colgando de forma orgánica sin despegar el hombro.
- `fr`, `back0` y `Yaw` permanecen inalterados.

### Bloque III · Limpieza estricta de controles y código muerto en Estudio general

**Problema que resolvía:** sliders duplicados (`Ancho` vs `Ancho (giro corporal)` en cuello), `Posición X` redundante en orejas y brazos `Yaw`, rotaciones espurias en `Yaw`/`fr Pitch`, inclinación clavicular en `fr Pitch`, y etiqueta confusa `Ancho/Alto` en `Rasgos faciales`.

**Implementación verificada (`src/components/UnifiedGroupsInspector.tsx`, `src/components/PoseInspector.tsx`, `src/App.tsx`):**
- `isAngledPitchView` restringe **`Cuello de camisa → Rotación`**, **`Torso → Rotación`** y **`Cuello → Inclinación clavicular`** exclusivamente a `q3`/`profile`/`back34` `Pitch`.
- Eliminados de Estudio general: **`Orejas → Posición X`** (`Yaw`), **`Brazos → Posición X`** (`Yaw`) y **`Cuello → Ancho (giro corporal)`** (se conserva `bodyNeckAdjust` en esquema/renderer/mirror/reset por compatibilidad retroactiva).
- Podados sin código muerto: `onUpdateBodyYawNeck`, `handleUpdateBodyYawNeck`, `showBodyYawNeckRot`, `earAvgDx`, `armAvgDx`, e imports `CervicalBodyYawAdjust` / `updateBodyYawNeckAdjustInProfile` / `getBodyPoseKeys` en UI.
- **`Rasgos faciales`:** `Ancho` y `Alto` renombrados a **`Compresión`** con tooltips claros y `faceParallaxHint` actualizado en `Yaw`.

### Bloque IV · Enriquecimiento sutil del Auto-Rig (Punto 5)

**Implementación verificada (`src/rig/rigSuggestions.ts`):**
- **`torso` en `bodyPitch` angulado (`q3`, `profile`, `back34`):** `-2.2°` en `+1` (inclinación CCW adelante) y `+1.6°` en `-1`; `0°` en `fr`/`back0`. (`neckBody`/`shirtBack` heredan automáticamente la inclinación del torso sin doble rotación.)
- **`farEar` / `nearEar` en `Pitch`:** inclinación espejada sutil `±1.5°` en `fr`/`back0`, `±1.0°` en vistas anguladas.
- **`sideHairRight` / `sideHairLeft` en `Pitch`:** caída sutil `±1.4°` espejada en `fr`/`back0`, `±1.1°` en vistas anguladas.

---

## 4. Mapa de Archivos Clave Modificados

| Módulo | Responsabilidad Principal |
| :--- | :--- |
| `src/rig/studioGroups.ts` | `filterOutNestedDescendants`, preservación `torso ↔ cloak` con `isParallaxOnlySlot`, paralaje facial diferenciado en `Yaw`/`Pitch`, pivote sesgado de `Compresión`. |
| `src/rig/renderer.ts` | Herencia fraccional `0.35` al cuello y compensación gravitacional `0.75` en brazos alrededor del socket del hombro en `Pitch` angulado. |
| `src/rig/rigSuggestions.ts` | `mole.dx = 0` en `Yaw` aditivo, rotación sutil de `torso` en `bodyPitch` angulado y rotaciones sutiles de `ears`/`sideHair` en `Pitch`. |
| `src/components/UnifiedGroupsInspector.tsx` | Filtrado por perspectiva (`isAngledPitchView`), eliminación de controles redundantes, renombre a `Compresión` y poda de variables/props sin uso. |
| `src/components/PoseInspector.tsx`, `src/App.tsx` | Poda limpia del forwarding/handler `onUpdateBodyYawNeck` / `handleUpdateBodyYawNeck`. |
| `src/rig/__tests__/unifiedYawPitch.test.ts`, `src/rig/__tests__/studioFixes.test.ts` | Pruebas actualizadas y nuevas pruebas de regresión (`277/277`). |

---

## 5. Invariantes Críticas para Futuras Sesiones

1. **No asumir listas planas en `applyGroupDeltaToProfile`:** todo subgrupo debe pasar por `filterOutNestedDescendants`, preservando únicamente pares explícitos opuestos (`frontSet` vs `backSet` con `isParallaxOnlySlot`) para `parallaxDelta`.
2. **Mantener sincronizados `torso.rotation` en `q3 Pitch` y sus compensaciones:** no duplicar rotación en `neckBody`/`shirtBack` (ya heredan de `torso`), ni desactivar el guard `!inheritRotation` en `neck` o `inheritRotation` en brazos dentro de `renderer.ts`.
3. **Conservar `bodyNeckAdjust` en el esquema y `mirror/reset`:** no eliminar la propiedad de tipos/renderer para no romper perfiles JSON guardados con anterioridad.

---

## 6. Pendientes Conocidos / Siguientes Pasos Naturales

1. **QA visual en vivo:** verificar con el personaje real en *Estudio* la sensación de `Torso → Rotación` en `3/4 Pitch` (`-2.2°` vs `+1.6°`), la compresión facial sesgada en `Yaw` y que `mole` mantenga distancia exacta respecto a la boca al mover `Rasgos faciales`.
2. **Evaluación opcional de `Cuello de camisa → Paralaje` en `fr Yaw`:** observar en uso real si aporta valor suficiente o si conviene simplificarlo en una iteración futura.
