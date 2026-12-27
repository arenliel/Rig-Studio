# Documentación — Aren Rig Studio

Índice de la documentación técnica y planes de diseño recopilados en el repositorio.

## Cierre técnico actual

- [`cierre_chat_estado_y_fixes.md`](./cierre_chat_estado_y_fixes.md) — Auditoría verificada del estado actual del código (`2026-12-26`): reglas de importación PSD (Bloques 1 y 2), mapa de persistencia, historiales Undo/Redo, contratos del motor, backend Express y riesgos abiertos.

## Planes de implementación históricos (`docs/planes/`)

Copiados desde `.aistudio/artifacts/brain/` en orden cronológico (según fecha de actualización en su metadata):

1. [`2026-12-20_01_giro_cilindrico_autorig_jerarquia.md`](./planes/2026-12-20_01_giro_cilindrico_autorig_jerarquia.md) — Giro cilíndrico universal, Auto-rig −1/+1 y jerarquía facial/corporal.
2. [`2026-12-20_02_body_pitch.md`](./planes/2026-12-20_02_body_pitch.md) — Inclinación vertical del cuerpo (`bodyPitch`).
3. [`2026-12-21_direccion_expresiva_y_entropia.md`](./planes/2026-12-21_direccion_expresiva_y_entropia.md) — Dirección expresiva unificada y entropía creativa para rigs modulares.
4. [`2026-12-22_01_rediseno_estudio_comparador_capas.md`](./planes/2026-12-22_01_rediseno_estudio_comparador_capas.md) — Rediseño UX/UI de Estudio, comparador sincronizado y unificación de capas.
5. [`2026-12-22_02_migracion_material_design_3.md`](./planes/2026-12-22_02_migracion_material_design_3.md) — Migración estética a Material Design 3 (Dark Studio + Modo Claro).
6. [`2026-12-24_arquitectura_rigging_actuacion_escenas.md`](./planes/2026-12-24_arquitectura_rigging_actuacion_escenas.md) — Arquitectura cohesiva de Rigging (hoy *Estudio*), Actuación y edición directa en Escenas.
7. [`2026-12-25_bloque_b_estabilidad_historial_ux_movil.md`](./planes/2026-12-25_bloque_b_estabilidad_historial_ux_movil.md) — Plan de ejecución Bloque B (estabilidad, historial unificado y UX móvil).

> **Nota:** Estos planes son documentos de diseño históricos previos; algunos nombres de UI cambiaron después (por ejemplo `"Rigging"` → `"Estudio"`). Ante cualquier duda, prevalece [`cierre_chat_estado_y_fixes.md`](./cierre_chat_estado_y_fixes.md) y el código fuente vigente.

## Documentación previa ya presente en el repositorio (`public/assets/aistudio/`)

Estos archivos ya existían en el repositorio principal (no se duplicaron):

- [`../public/assets/aistudio/rig_technical_summary_cde9e6ac.md`](../public/assets/aistudio/rig_technical_summary_cde9e6ac.md) — Idéntico byte por byte a `rig_technical_summary.md` de `.aistudio/artifacts/brain/f62538b0-.../`.
- [`../public/assets/aistudio/HANDOFF_TECNICO_96e14ef4.md`](../public/assets/aistudio/HANDOFF_TECNICO_96e14ef4.md) — Handoff técnico previo.
- [`../public/assets/aistudio/Plan_de_tareas_de_Aren_Rig_Studio_80ebf558.md`](../public/assets/aistudio/Plan_de_tareas_de_Aren_Rig_Studio_80ebf558.md) — Plan de tareas previo.
