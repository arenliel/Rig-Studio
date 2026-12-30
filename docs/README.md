# Documentación — Aren Rig Studio

Índice de la documentación técnica y planes de diseño recopilados en el repositorio.

## Cierre técnico actual y plantilla (ordenados por fecha, más reciente primero)

- **`2026-12-29`** · [`2026-12-29_constancia_facecluster_lunar_cuello_y_undo.md`](./2026-12-29_constancia_facecluster_lunar_cuello_y_undo.md) — **Constancia actual (`280/280` pruebas)**: deformador padre ortogonal `faceCluster` estilo Live2D (`Escorzo`/`Posición` separados de `Paralaje`), altura única del cuello (`Alto` `55%–135%` sin doble estiramiento en `bodyPitch`), `middleLock` integrado en `Cabello` con 3 planos Z (`+0.65 / +0.45 / −0.5`), anclaje real del lunar (`mole`) a la boca activa (`inheritScale: false`) + limpieza `sanitizeStaleMoleOffsetsInProfile`, espejado global de rotación en `Pitch`/`bodyPitch`, paralaje direccional + `Rotación` opcional en orejas rectangulares (`Yaw`), y `Undo/Redo` contextual (`viewContext`).
- **`2026-12-29`** · [`2026-12-29_constancia_depuracion_estudio_jerarquia_y_autorig.md`](./2026-12-29_constancia_depuracion_estudio_jerarquia_y_autorig.md) — Constancia previa (`277/277` pruebas): filtrado dinámico anti-duplicación (`mole → faceGroup`, `sideHair → frontHair`) con preservación de paralaje opuesto `torso ↔ cloak`, física gravitacional de `Torso → Rotación` en `3/4 Pitch` (35% cuello/cabeza + 75% compensación en brazos), paralaje facial diferenciado en `Yaw`, compresión facial sesgada, limpieza estricta por vista/eje en Estudio general (sin `Pos. X` redundante ni `Ancho giro corporal`), poda de código muerto y rotaciones sutiles en Auto-Rig.
- **`2026-12-29`** · [`2026-12-29_constancia_paralaje_simetria_m3_y_flujo_auditoria.md`](./2026-12-29_constancia_paralaje_simetria_m3_y_flujo_auditoria.md) — Constancia previa (`275/275` pruebas): protocolo y filosofía de trabajo (estándares de industria antes que parches ad-hoc), paralaje facial dinámico en `fr`/`back0` y 3 planos Z en `Pitch`, micro-paralaje iris/párpados, `mole → faceGroup`, anatomía par simétrica (`ears`, `sideHair`, `legRight`/`legLeft` opcionales), aislamiento de `torsoShadow` por vista, espejado universal, filtrado estricto contra el PSD, rediseño Google Material Design 3 y paridad de Taller/Escenas/Audio.
- **`2026-12-28`** · [`2026-12-28_constancia_arquitectura_ux_y_refactorizacion_rig.md`](./2026-12-28_constancia_arquitectura_ux_y_refactorizacion_rig.md) — Constancia previa (`258/258` pruebas): filosofía UX, estándares de industria, invariantes y snapshot técnico desde pivotes faciales, reglas deterministas de brazos en `3/4`/Estudio y mejoras del árbol/inspector en Montaje hasta la refactorización de herencia viva Padre → Hijo (`additive_from_bind`), auto-rig relativo, rango seguro dinámico del cuello y Panel General en 4 bloques unificados.
- **`2026-12-27`** · [`2026-12-27_cierre_chat_rigging_yaw_pitch.md`](./2026-12-27_cierre_chat_rigging_yaw_pitch.md) — Cierre técnico (`234/234` pruebas): edición unificada Yaw/Pitch, conservación de `pivot9` en `headBase`, coherencia auto-rig de cejas (`0.8`) y nariz (`scaleX: 1`), enmascarado de `foreheadShadow`, importación `.psd` de brazos sin lado, espejado Opción A en `q3`/`back34` y medición base de Pitch. *(Copiado desde `.aistudio/artifacts/brain/d80f20f3-.../` para respaldo en GitHub.)*
- **`2026-12-26`** · [`cierre_chat_estado_y_fixes.md`](./cierre_chat_estado_y_fixes.md) — Auditoría verificada previa: reglas de importación PSD (Bloques 1 y 2), mapa de persistencia, historiales Undo/Redo, contratos del motor, backend Express y riesgos abiertos.
- **Plantilla** · [`PLANTILLA_CONSTANCIA_ARQUITECTURA.md`](./PLANTILLA_CONSTANCIA_ARQUITECTURA.md) — **Plantilla oficial** con la estructura, convención de nombres (`YYYY-MM-DD_constancia_<tema>.md`) y checklist para documentar futuras refactorizaciones o cierres de bloque.

## Planes de implementación históricos (`docs/planes/`, orden cronológico)

Copiados desde `.aistudio/artifacts/brain/` en orden cronológico (según fecha de actualización en su metadata):

1. [`2026-12-20_01_giro_cilindrico_autorig_jerarquia.md`](./planes/2026-12-20_01_giro_cilindrico_autorig_jerarquia.md) — Giro cilíndrico universal, Auto-rig −1/+1 y jerarquía facial/corporal.
2. [`2026-12-20_02_body_pitch.md`](./planes/2026-12-20_02_body_pitch.md) — Inclinación vertical del cuerpo (`bodyPitch`).
3. [`2026-12-21_direccion_expresiva_y_entropia.md`](./planes/2026-12-21_direccion_expresiva_y_entropia.md) — Dirección expresiva unificada y entropía creativa para rigs modulares.
4. [`2026-12-22_01_rediseno_estudio_comparador_capas.md`](./planes/2026-12-22_01_rediseno_estudio_comparador_capas.md) — Rediseño UX/UI de Estudio, comparador sincronizado y unificación de capas.
5. [`2026-12-22_02_migracion_material_design_3.md`](./planes/2026-12-22_02_migracion_material_design_3.md) — Migración estética a Material Design 3 (Dark Studio + Modo Claro).
6. [`2026-12-24_arquitectura_rigging_actuacion_escenas.md`](./planes/2026-12-24_arquitectura_rigging_actuacion_escenas.md) — Arquitectura cohesiva de Rigging (hoy *Estudio*), Actuación y edición directa en Escenas.
7. [`2026-12-25_bloque_b_estabilidad_historial_ux_movil.md`](./planes/2026-12-25_bloque_b_estabilidad_historial_ux_movil.md) — Plan de ejecución Bloque B (estabilidad, historial unificado y UX móvil).

> **Nota:** Estos planes son documentos de diseño históricos previos; algunos nombres de UI cambiaron después (por ejemplo `"Rigging"` → `"Estudio"`). Ante cualquier duda, prevalece la constancia técnica más reciente (`2026-12-29_constancia_facecluster_lunar_cuello_y_undo.md`) y el código fuente vigente.

## Documentación previa ya presente en el repositorio (`public/assets/aistudio/`)

Estos archivos ya existían en el repositorio principal (no se duplicaron):

- [`../public/assets/aistudio/rig_technical_summary_cde9e6ac.md`](../public/assets/aistudio/rig_technical_summary_cde9e6ac.md) — Resumen técnico del rig (idéntico byte por byte a `rig_technical_summary.md` previo).
- [`../public/assets/aistudio/HANDOFF_TECNICO_96e14ef4.md`](../public/assets/aistudio/HANDOFF_TECNICO_96e14ef4.md) — Handoff técnico previo.
- [`../public/assets/aistudio/HANDOFF_2b146555.md`](../public/assets/aistudio/HANDOFF_2b146555.md) — Handoff previo.
- [`../public/assets/aistudio/especificaciones-tecnicas-rigging-pitch-yaw_7cc5688d.md`](../public/assets/aistudio/especificaciones-tecnicas-rigging-pitch-yaw_7cc5688d.md) — Especificaciones técnicas previas de rigging Pitch/Yaw.
- [`../public/assets/aistudio/Plan_de_tareas_de_Aren_Rig_Studio_80ebf558.md`](../public/assets/aistudio/Plan_de_tareas_de_Aren_Rig_Studio_80ebf558.md) — Plan de tareas previo.
