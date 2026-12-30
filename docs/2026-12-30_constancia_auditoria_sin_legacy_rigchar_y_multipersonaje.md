# Constancia Arquitectónica, UX y Snapshot Técnico — Auditoría sin Código Muerto, Cero Adaptaciones Legacy, `.rigchar.zip` y Proyectos Multi-Personaje

- **Fecha del registro:** `2026-12-30`
- **Proyecto:** `Aren Rig Studio` (`Rig Studio 2D`)
- **Stack verificado:** React + Vite + TypeScript + Tailwind CSS (`server.ts` Express + Vite en puerto `3000`)
- **Estado técnico al cierre de este registro:**
  - `npx tsx --test src/rig/__tests__/*.test.ts`: **282 / 282 pruebas aprobadas**
  - `npm run lint` (`tsc --noEmit`): **OK (0 errores)**
  - `npm run build` (`vite build`): **OK**
- **Referencia previa enlazada:** [`2026-12-29_constancia_facecluster_lunar_cuello_y_undo.md`](./2026-12-29_constancia_facecluster_lunar_cuello_y_undo.md)

---

## 1. Propósito del Documento y Filosofía de Diseño

Esta constancia consolida la auditoría posterior a la refactorización de `faceCluster`/cuello/lunar, la **decisión explícita de no mantener adaptaciones legacy de perfiles**, la validación formal de principios de rigging (cuello FK anclado a hombros y Auto-Rig como punto de partida editable pieza por pieza), y el nuevo sistema de **personaje independiente (`.rigchar.zip`)** junto con **proyectos multi-personaje (`.rigproj.zip` v2.0.0)**.

### 1.1 Principios rectores (sin caprichos ni parches ad-hoc)

1. **Cero adaptaciones legacy de perfiles:** mientras no exista un personaje definitivo oficial riggeado, no se mantienen sanitizers ni migradores versionados (`profileVersion`) para datos antiguos; la integridad se garantiza por arquitectura limpia (p. ej. `inheritScale: false` en `mole`).
2. **Código sin restos muertos:** los campos y ramas reemplazados por una nueva arquitectura se **eliminan definitivamente** (no se dejan en `0` o `1` inertes).
3. **Auto-Rig, pivotes y padres como punto de partida editable:** el Auto-Rig y los controles generales de grupo aplican valores iniciales y deltas relativos sobre el mismo perfil que edita *Modo Pieza*, respetando siempre ajustes manuales y pivotes personalizados.
4. **Portabilidad desacoplada por personaje y por proyecto:** un personaje debe poder exportarse, respaldarse e intercambiarse de escena (`.rigchar.zip`) sin arrastrar ni sobrescribir escena, audio, fondo ni biblioteca de expresiones, mientras el proyecto completo (`.rigproj.zip`) preserva **todos** los personajes del estudio.

---

## 2. Estándares de Industria Adoptados y Validación

| Decisión en Aren Rig Studio | Referencia en la Industria | Cómo se materializa en código |
| :--- | :--- | :--- |
| **Cuello anclado a hombros/clavícula (`bottom-center`)** | **Spine 2D / Toon Boom Harmony / Live2D Cubism** (cadena FK: *torso → clavícula/base cuello → cabeza*) | `src/rig/rigSuggestions.ts` (`neck` con `pivot9: 'bottom-center'`), `src/rig/parentHierarchy.ts` (`headBase` hereda posición de `neck`); *Modo Pieza* conserva `Posición X/Y`, `Rotación` y `pivot9` como escape. |
| **Pivote de `faceCluster` estable durante *lip-sync*** | **Live2D Cubism (Warp Deformer independiente del artmesh bucal)** | `src/rig/renderer.ts` (`computeFaceGroupBounds`) y `src/rig/studioGroups.ts` (`collectHeadSlotSourceBounds`) priorizan `Resting-Mouth/Neutral` (con fallback a la boca activa). |
| **Auto-Rig y grupos no destructivos** | **Spine 2D / Toon Boom Harmony** | `src/rig/studioGroups.ts` (`applyGroupDeltaToProfile` aplica deltas relativos y solo asigna pivote anatómico si el slot seguía en `middle-center`); `src/components/PoseInspector.tsx` edita cada pieza individualmente. |
| **Empaquetado portátil por asset vs por proyecto** | **Harmony Templates / Spine Skeleton JSON / Live2D `.cmo3` vs `.moc3`** | `src/rig/projectArchive.ts` (`.rigchar.zip` con `character.json` + `.rigproj.zip` v2.0.0 con `characters[]` y `activeCharacterId`). |

---

## 3. Registro de Decisiones y Snapshot Técnico por Bloque de Trabajo

### Bloque I · Auditoría y eliminación definitiva de código muerto

**Problema que resolvía:** tras consolidar la altura única del cuello y el deformador padre `faceCluster`, quedaban campos siempre en `0`/`1`, ramas inalcanzables de compresión facial por pieza y un pequeño desajuste en la caja base de `faceGroup`.

**Implementación verificada (`src/rig/rigSuggestions.ts`, `src/rig/renderer.ts`, `src/rig/studioGroups.ts`, `src/components/UnifiedGroupsInspector.tsx`, `src/rig/__tests__/unifiedYawPitch.test.ts`):**
- Eliminados definitivamente de `BodyPitchPerspectiveParams` y de `getBodyPitchPerspectiveParams`: `cervicalDropFracH` y `cervicalScaleYDelta` (ya no se mantienen "en `0`").
- Eliminados `pitch.neckShiftFrac` (`rigSuggestions.ts`) y los cálculos inertes `cervicalRefH` / `baseCervicalScaleY` (`renderer.ts`).
- Podadas las ramas muertas de compresión facial por pieza en `studioGroups.ts`: `faceBackSet`, `isFaceSlot`, `faceScaleWeight` y el bloque inalcanzable de anclaje de rostro (sustituidos por `isHairUniformScale` exclusivo para `hair`).
- **Alineación y estabilización de `faceGroup` durante *lip-sync*:** `computeFaceGroupBounds` (`renderer.ts`) prioriza `${pfx}/Face/Resting-Mouth/Neutral` (con fallback a la boca activa) para evitar que el pivote de `faceCluster` salte al hablar; `collectHeadSlotSourceBounds` (`studioGroups.ts`) ahora devuelve ese mismo límite de boca en reposo en lugar de la antigua caja unida (`boca + nariz + ojos`).
- Actualizado el tooltip de escorzo de orejas en `UnifiedGroupsInspector.tsx` (`"Compresión relativa..."` → `"Escorzo relativo..."`).
- `unifiedYawPitch.test.ts` incluye aserciones negativas verificando que `cervicalDropFracH` y `cervicalScaleYDelta` no reaparezcan.

> **Superación respecto a la constancia previa (`2026-12-29_constancia_facecluster_lunar_cuello_y_undo.md`):** donde aquella constancia indicaba mantener `cervicalDropFracH`/`cervicalScaleYDelta` en `0` y anclar `faceGroup` a `activeMouthNode`, prevalece este estado actual (campos eliminados y anclaje estabilizado a `Resting-Mouth/Neutral` con fallback).

### Bloque II · Eliminación de adaptaciones legacy de perfiles

**Problema que resolvía:** mantener sanitizers para perfiles creados antes de la jerarquía definitiva agregaba lógica innecesaria y complejidad de mantenimiento sin existir aún un personaje oficial riggeado.

**Implementación verificada (`src/rig/defaultProfiles.ts`, `src/App.tsx`, `src/rig/__tests__/unifiedYawPitch.test.ts`):**
- Eliminados `HEAD_AXIS_MAP_KEYS`, `isStaleMoleOffset` y `sanitizeStaleMoleOffsetsInProfile` de `src/rig/defaultProfiles.ts`.
- Eliminada la importación y las 4 llamadas a `sanitizeStaleMoleOffsetsInProfile` en `src/App.tsx` (carga inicial, cambio de personaje, importación de proyecto y carga de perfil JSON).
- El test del lunar conserva únicamente la verificación arquitectónica activa: `DEFAULT_PARENT_HIERARCHY.mole.inheritance.inheritScale === false`.
- **Alcance aclarado:** se conservan `rigMode: 'aren_legacy'` (modo de plantilla de montaje), `zOverrides` (orden de capas) y `evaluateCervicalAdjust` / `cervicalAdjust` (activos en *Modo Pieza*) porque forman parte del modelo estructural vigente, no de migraciones de perfil.

> **Superación respecto a la constancia previa:** queda obsoleta la mención a `sanitizeStaleMoleOffsetsInProfile` y su pendiente #2 de validación en vivo.

### Bloque III · Formato de personaje independiente (`.rigchar.zip`)

**Problema que resolvía:** solo existía exportación del proyecto completo (acoplado a escena, audio y fondo) o JSON parcial de poses, impidiendo guardar o intercambiar personajes de forma autónoma.

**Implementación verificada (`src/rig/projectArchive.ts`, `src/components/CharacterImportModal.tsx`, `src/rig/characterStorage.ts`, `src/App.tsx`):**
- Nuevas constantes: `CHARACTER_ARCHIVE_FORMAT = 'rig-studio-2d-character'`, `CHARACTER_ARCHIVE_VERSION = '1.0.0'`, `CHARACTER_ARCHIVE_EXTENSION = '.rigchar.zip'`.
- Manifiesto `character.json` con `character: ProjectArchiveCharacterManifest` y `studioGuides?: ProjectArchiveStudioGuides`, más sprites bajo `sprites/`. **Sin escena, audio, fondo ni biblioteca de expresiones.**
- Helpers internos reutilizados por ambos formatos: `writeCharacterToZip`, `validateCharacterManifest`, `readCharacterSpritesFromZip`, `createBundleCharacterInput`, `hydrateCharacterFromArchive` y `toZipBlob`.
- API pública añadida: `buildCharacterArchiveFilename`, `buildCharacterArchiveBytes`, `exportCharacterToZipBlob` (personaje activo en memoria), `exportStoredCharacterToZipBlob` (cualquier personaje en IndexedDB mediante `loadStoredCharacterRecord` sin decodificar ni recodificar PNGs), `parseCharacterArchiveInput`, `applyParsedCharacterArchive` (`'add_new' | 'replace_active'`) y `detectArchiveFormat` (`'project' | 'character' | 'unknown'`).
- UI integrada en el desplegable **Biblioteca de personajes** (`App.tsx`): botón de descarga **Exportar** en cada fila y botón **Importar** junto a *Nuevo (PSD)* (input oculto montado fuera del menú condicional para evitar que se desmonte antes de disparar `onChange`).
- Nuevo diálogo `CharacterImportModal.tsx` con opciones **Agregar nuevo** y **Reemplazar activo** dejando intactos la escena, el audio, el fondo y las expresiones. Ambos selectores de archivo autodetectan el formato real del ZIP.

### Bloque IV · Proyectos multi-personaje (`.rigproj.zip` v2.0.0)

**Problema que resolvía:** aunque la biblioteca local (IndexedDB) ya permitía varios personajes, el archivo `.rigproj.zip` solo exportaba e importaba el personaje activo.

**Implementación verificada (`src/rig/projectArchive.ts`, `src/components/ProjectImportModal.tsx`, `src/App.tsx`, `src/rig/__tests__/lote3Safety.test.ts`, `src/rig/__tests__/projectAndPsd.test.ts`, `src/rig/__tests__/scene360.test.ts`):**
- `PROJECT_ARCHIVE_VERSION` pasa a **`'2.0.0'`**, reemplazando `character: ProjectArchiveCharacterManifest | null` por `characters: ProjectArchiveCharacterManifest[]` y `activeCharacterId: string | null` (sin rama de compatibilidad legacy).
- Sprites aislados por personaje bajo `sprites/char_01_<slug>/...`; el parser devuelve `characterSpritesById` y rechaza IDs de personaje duplicados, *path traversal* y claves `__proto__` en ambos formatos.
- `handleExportProject` (`App.tsx`) empaqueta el personaje activo desde memoria más el resto de personajes guardados leídos directamente desde IndexedDB (`loadStoredCharacterRecord`).
- `applyParsedProjectArchive` hidrata todos los personajes: en `update_current` actualiza los correspondientes preservando no relacionados; en `create_copy` asigna IDs nuevos y nombres sin colisión a todos los importados.
- `ProjectImportModal.tsx` muestra conteo y nombres cuando `summary.characterCount > 1`.

### Bloque V · Principios de editabilidad pieza por pieza (validación registrada)

- **Auto-Rig y ajustes generales son relativos:** el Auto-Rig escribe valores iniciales en los mismos slots que lee *Modo Pieza* (`dx`, `dy`, `scaleX`, `scaleY`, `rotation`, `pivot9`), y los controles de grupo conservan los retoques previos.
- **Pivotes manuales respetados:** al mover grupos como `orejas`, `sideHair` o `piernas`, solo se asigna un pivote anatómico por defecto si el slot aún está en `middle-center` (o vacío).
- **Matices explícitos:**
  - En **`Rostro` (`faceCluster`)**, los rasgos hijos (`nose`, `mouth`, `eyes`, `brows`, `mole`…) siguen siendo editables libremente en *Modo Pieza*; el deformador padre `faceCluster` se edita únicamente desde el grupo *Rostro* en *Estudio*.
  - En **`Cuello` (`Pitch`)**, *Estudio general* expone solo **`Alto`** con base anclada al hombro (`bottom-center`), mientras *Modo Pieza* conserva `Posición X/Y`, `Rotación` y `pivot9`.

---

## 4. Mapa de Archivos Clave de la Arquitectura Vigente

| Módulo | Responsabilidad Principal |
| :--- | :--- |
| `src/rig/characterStorage.ts` | Expone `loadStoredCharacterRecord` para leer `layerBlobs` crudos de IndexedDB sin recodificación. |
| `src/rig/projectArchive.ts` | Centraliza serialización, validación de seguridad, autodetección e hidratación de `.rigchar.zip` (v1.0.0) y `.rigproj.zip` multi-personaje (v2.0.0). |
| `src/components/CharacterImportModal.tsx` | Modal de importación de personaje independiente (*Agregar nuevo* / *Reemplazar activo*) sin afectar la escena. |
| `src/components/ProjectImportModal.tsx` | Muestra resumen de múltiples personajes cuando el proyecto incluye más de uno. |
| `src/rig/defaultProfiles.ts` | Define `faceCluster` y perfiles base **sin** sanitizers ni migraciones legacy (`sanitizeStaleMoleOffsetsInProfile` eliminado). |
| `src/rig/rigSuggestions.ts` | Mantiene altura cervical única sin los campos eliminados `cervicalDropFracH`, `cervicalScaleYDelta` ni `pitch.neckShiftFrac`. |
| `src/rig/renderer.ts` | Estabiliza `faceClusterBounds` / `faceGroup` sobre `Resting-Mouth/Neutral` durante *lip-sync* y elimina variables cervicales muertas. |
| `src/rig/studioGroups.ts` | Alinea `collectHeadSlotSourceBounds` (`out.faceGroup`) con el renderer y poda ramas muertas de compresión facial por pieza. |
| `src/components/UnifiedGroupsInspector.tsx` | Unifica la terminología **`Escorzo`** también en el tooltip de orejas. |
| `src/App.tsx` | Conecta exportación/importación `.rigchar.zip` en *Biblioteca de personajes*, empaquetado multi-personaje en `.rigproj.zip` y autodetección de formato. |
| `src/rig/__tests__/lote3Safety.test.ts`, `projectAndPsd.test.ts`, `scene360.test.ts`, `unifiedYawPitch.test.ts` | Validan seguridad y *round-trip* de `.rigchar.zip` / `.rigproj.zip` v2.0.0, ausencia de campos cervicales muertos e `inheritScale: false` en `mole`. |

---

## 5. Invariantes Críticas para Futuras Sesiones

1. **No reintroducir adaptaciones/sanitizers legacy de perfiles:** mientras no exista un personaje definitivo oficial riggeado, cualquier cambio de modelo debe limpiarse en origen y en tests.
2. **No reintroducir campos cervicales muertos ni `faceGroup` sobre caja extendida:** `cervicalDropFracH`, `cervicalScaleYDelta` y `pitch.neckShiftFrac` deben permanecer ausentes; `faceGroup` se mantiene anclado a `Resting-Mouth/Neutral` (con fallback a la boca activa).
3. **Mantener el `<input ref={characterImportInputRef}>` fuera del menú condicional del dropdown:** desmontar el input al cerrar el menú impide que `onChange` dispare tras elegir el archivo.
4. **Compartir validación de rutas y claves prohibidas entre `.rigchar.zip` y `.rigproj.zip`:** ambos formatos usan `validateCharacterManifest` y `readCharacterSpritesFromZip`.
5. **Conservar editabilidad en *Modo Pieza*:** los ajustes generales nunca deben sobrescribir un `pivot9` personalizado distinto de `middle-center` ni bloquear la edición individual de los hijos de `faceCluster`.

---

## 6. Pendientes Conocidos / Siguientes Pasos Naturales

1. **QA visual en vivo de Estudio:** probar con el PSD definitivo de orejas rectangulares el recorrido completo de `fr Yaw` (paralaje + `Rotación` manual opcional), la transición de `faceCluster` combinado entre `Yaw` y `Pitch` en `3/4`, y la estabilidad del lunar durante *lip-sync* intenso.
2. **QA en vivo de `.rigchar.zip` y `.rigproj.zip` v2.0.0:** verificar con 2 personajes reales en biblioteca la exportación individual desde una fila inactiva, el reemplazo de personaje manteniendo una escena cargada y el *round-trip* completo del proyecto multi-personaje.
