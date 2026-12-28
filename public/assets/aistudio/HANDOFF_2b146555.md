# Handoff Document: Aren Rig Studio 2D — Studio Architecture & UX Overhaul

Este documento recopila el estado actual de la implementación, los cambios arquitectónicos realizados, las correcciones y pruebas automatizadas, así como los siguientes pasos para continuar el desarrollo desde otra instancia.

---

## 1. Resumen de Objetivos e Implementación

### A. Jerarquía Padre-Hijo Viva como Estándar (`additive_from_bind`)
- **Estándar de Industria (Spine 2D / Live2D)**: Se estableció `additive_from_bind` como modo predeterminado de compensación de jerarquía en la carga y creación de rigs (`rigLoader.ts`, `psdImporter.ts`).
- **Brazos**: `armRight` y `armLeft` tienen `inheritScale: false`, lo que permite que sigan la posición y rotación del torso (incluyendo el escorzo trapezoidal de *Body Pitch*) sin aplastar el grosor de los brazos ni las manos.
- **Cabeza**: `headBase` hereda posición, rotación y escala a todos sus hijos en Modo Grupos y Modo Pieza.

### B. Auto-Rig Adaptado a Deltas Jerárquicos (`rigSuggestions.ts`)
- Las sugerencias automáticas y deltas de capas hijas emiten desplazamientos relativos locales limpios sin duplicar el recorrido o escorzo del padre.

### C. Rango Seguro Dinámico del Cuello (`computeDynamicNeckSafeRange`)
- Se eliminaron los límites fijos en píxeles. El motor compara dinámicamente las cajas (`bounds`) reales de la capa `Neck/Base/Color` frente a las capas de cuello de camisa (`Shirt-Front` + `Shirt-Back`) en la vista activa (`ang`).
- Calcula la holgura y aplica topes proporcionales (~45% del ancho del cuello) para restringir el desplazamiento horizontal ($\Delta X$) únicamente en Modo Grupos, manteniendo el Modo Pieza completamente libre.

### D. Panel General Simplificado en 4 Bloques Unificados (Krita 2 Niveles)
- Se unificaron los grupos anteriores en 4 bloques anatómicos clave (`StudioGroupId`):
  1. **Cabeza y Rostro (`headFace`)**: Base de la cabeza (movimiento y compresión unificada), Cabello (paralaje Front ↔ Back), Rasgos faciales (desplazamiento y paralaje) y Sombra de frente.
  2. **Cuello y Camisa (`neckCollar`)**: Cuello (con $\Delta X$ acotado por el rango seguro dinámico y rotación cervical), Camisa (Front ↔ Back paralaje unificado) y Sombra de cuello.
  3. **Cuerpo y Piernas (`bodyLegs`)**: Torso (desplazamiento y compresión), Capa (paralaje), Piernas (independientes en Yaw, fijas en Pitch) y Sombra de torso.
  4. **Brazos (`arms`)**: Calibración de poses en Pose 0 e interruptor/toggle de brazos en reposo (*Resting Down*) en extremos $\pm 1$.
- Se eliminó por completo el modal temporal de maqueta (`StudioSimplifiedMockupModal.tsx`) y el botón "Maqueta UI" en `PoseInspector.tsx`.

### E. Modo Brazos en Reposo en Extremos $\pm 1$ (`studioLockRestingArms`)
- Al alternar a los extremos $\pm 1$ en Estudio, un selector predeterminado (`studioLockRestingArms = true`) fuerza las poses *Resting Down* apropiadas para la vista actual, evitando asimetrías de actuación durante la calibración de volumen. Al regresar a Pose 0 o desactivar el toggle, se restauran las poses personalizadas sin mutar la línea de tiempo ni presets de escena.

---

## 2. Archivos Clave Modificados
- `/src/types/rig.ts`: Definición de `StudioGroupId` ('headFace' | 'neckCollar' | 'bodyLegs' | 'arms') y subgrupos.
- `/src/rig/parentHierarchy.ts`: Configuración de `inheritScale: false` para brazos y sockets de hombros.
- `/src/rig/rigLoader.ts` & `/src/rig/psdImporter.ts`: Predeterminado a `additive_from_bind`.
- `/src/rig/renderer.ts`: Renderizado jerárquico y trapezoidal de Body Pitch.
- `/src/rig/rigSuggestions.ts`: Deltas relativos de auto-rig jerárquico.
- `/src/rig/studioGroups.ts`: Clasificación en 4 bloques, `computeDynamicNeckSafeRange`, `clampNeckHorizontalToSafeRange`, `resolveStudioRestingArmsForView`.
- `/src/components/UnifiedGroupsInspector.tsx`: Interfaz de usuario completa para los 4 bloques unificados.
- `/src/components/PoseInspector.tsx`: Limpieza de maquetas temporales y cableado del inspector unificado.

---

## 3. Estado de Pruebas y Verificación
- **Pruebas Automatizadas**: 258 de 258 pruebas (`npm test`) pasando exitosamente (`node --test`).
- **Tipado TypeScript**: `npx tsc --noEmit` compila sin errores.
- **Compilación**: El applet compila y empaqueta correctamente sin errores de lint ni dependencias faltantes.

---

## 4. Próximos Pasos (Pendientes o Siguientes Fases)
1. Conectar y verificar el estado de `studioLockRestingArms` en `App.tsx` para sincronizar con los manejadores de extremos en Estudio si se requiere refinamiento adicional en UI.
2. Realizar pruebas visuales interactivas en el navegador con un PSD de personaje completo para validar la fluidez del rango seguro del cuello y el comportamiento de los brazos en reposo.
