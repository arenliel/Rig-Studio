# Constancia técnica — Unificación de Montaje y Estudio (Material Design 3)

- **Fecha:** 2026-12-30
- **Alcance:** Eliminación de la pestaña temporal *Maqueta*, retiro de la pestaña independiente *Montaje*, fusión integral en *Estudio* bajo Material Design 3 y limpieza UX/UI posterior (Bloques A y B) sin pérdida de controles ni capacidades.

## 1. Decisiones UX/UI consolidadas

1. **Auto-Rig exclusivamente en `Poses clave`:** se eliminó el botón duplicado en Auditoría para que *Auto-Rig* viva únicamente donde se calibra el rig (`PoseInspector`).
2. **Árbol izquierdo simplificado (`Capas | Orden Z`):** ambos modos comparten miniaturas `24×24` y vocabulario de etiquetas unificado (**Shared · Vista · C·S·L · U/O · Sombra · Editada**). Los accesos rápidos anatómicos (**Cabeza**, **Rasgos**, **Orejas**) se integraron dentro de **Orden Z** y se retiró el antiguo árbol duplicado tras mover la eliminación de combinaciones personalizadas de brazo a `ArmPoseCalibrationPanel`.
3. **Historial global único (`Undo/Redo`):** una sola pila `historyPast / historyFuture` abarca cambios de capas/asignación (`bundle`), estructura del rig (`rigDefinition`) y poses (`profile`), con etiquetas descriptivas en español en tooltips y snackbar M3 (`Deshecho: …` / `Rehecho: …`).
4. **Panel derecho contextual, alertas primero y menú único de personaje:** **`Asignación`** solo aparece cuando hay una capa o carpeta seleccionada en `Capas`, sincronizada con el cambio **`Capas | Orden Z`**. La barra del espacio de trabajo integra un menú único de **`Personaje`** (biblioteca, guardar, nuevo/reemplazar `.PSD`, importar/exportar y guía `.PSD`) evitando duplicarlo en el encabezado cuando está activo; junto al nombre aparece el indicador numérico de alertas **`⚠ N`**, que abre directamente **`Estado`** con **`Auditoría y alertas`** como primer desplegable.
5. **Guía `.PSD` modal agnóstica (`PsdGuideModal`):** separada del inspector en un diálogo M3 limpio con sub-pestañas (*Esencial y reglas* | *Árbol de carpetas*), fórmula de ruta en una línea, tabla comparativa `Over/Under vs Near/Far`, plantilla descargable y copia de árbol sin diagnósticos del personaje activo.
6. **Orden Z ergonómico (`ZStackOutliner` + `renderer.ts`):** indicador visual de capas con orden Z modificado respecto al orden anatómico automático, botones rápidos subir/bajar (`↑`/`↓` y `Alt+↑`/`Alt+↓`) y bloqueo de capa en lienzo para dejar pasar los clics a capas detrás.
7. **Limpieza:** la pestaña temporal *Maqueta*, sus 4 maquetas JPG y `RigStatusAuditDrawer.tsx` fueron eliminados.

## 2. Arquitectura resultante

- **`PsdImporterView.tsx` (motor embebido):** expone `MontajeUnifiedSlots` mediante `renderUnifiedLayout`, soporta carga explícita `Nuevo (.PSD)` vs `Reemplazar (.PSD)` con ref síncrono, delega `Ctrl+Z` / `Ctrl+Y` al host y aloja `<PsdGuideModal />` tanto en el estado pre-importación como en el Estudio.
- **`RigStatusPanel.tsx`:** pestaña compacta **Estado** con orden prioritario **1. Auditoría y alertas** (expandible automáticamente desde la insignia `⚠ N`), **2. Resumen por vista**, **3. Herencia por vista** y barra inferior compacta de acciones.
- **`PsdGuideModal.tsx`:** modal M3 sin párrafos densos para consultar la estructura estándar `.PSD`.
- **`StageAidsPopover.tsx`:** componente único compartido para el menú de **Ayudas** en móvil (subbarra superior) y escritorio (barra inferior de prueba de rig).
- **`ZStackOutliner.tsx` + `renderer.ts`:** miniaturas `24×24`, bloqueo selectivo en `findSlotAtCssPoint`, desplazamiento paso a paso y marcadores de Z personalizado.
- **`ArmPoseCalibrationPanel.tsx`:** incluye el botón contextual para eliminar combinaciones personalizadas (`custom_arm:*`).
- **`App.tsx` (Estudio unificado):**
  - **Barra superior del lienzo:** `Capas · Undo/Redo · [Personaje ▾] [⚠ N]` (el menú global del `<header>` se oculta cuando esta barra está visible).
  - **Izquierda (`272px` colapsable):** `Capas | Orden Z`.
  - **Centro (Lienzo vivo + docks coherentes M3):** dock superior flotante (Vistas · Encuadre · Espejo · Comparar · Zoom) y barra inferior única (`Yaw / Pitch`, `−1 / 0 / +1`, *Probar giro*, *Todo a 0*, **Ayudas** y *Avanzada*).
  - **Derecha (`356px` contextual):** **`[Asignación (si hay selección)] | Poses clave | Estado`**.
  - **Navegación principal:** `Estudio · Actuación y Ficha · Escenas` (y *Exportar Pose JSON*).
