# Plan de tareas de Aren Rig Studio

20 dic 2026 · @Ángel

## Resumen

Hay 11 tareas en cuatro grupos. Las dos primeras (guardar los gestos propios y añadir pruebas) protegen el trabajo y van antes que todo lo demás. La lista sale de la auditoría del commit `1ef70c2` (pruebas, tipos y build correctos) y de las respuestas del asistente de AI Studio.

Cada tarea explica qué es, por qué hace falta y qué necesidad atiende.

| # | Tarea | Prioridad |
| --- | --- | --- |
| 1 | Guardar los gestos propios en el proyecto y la escena | Alta |
| 2 | Pruebas de regresión de la escena | Alta |
| 3 | Una sola fuente de tiempos de transición | Alta |
| 4 | Cadencia coherente en gestos, simulador y fases de 1 frame | Alta |
| 5 | Eventos de cabello simultáneos | Media |
| 6 | Cejas, pupilas y efectos en la IA y el Taller | Media |
| 7 | Editar gestos y acentos ya creados | Media |
| 8 | Interfaz para poses puente | Media |
| 9 | Capturar la pose actual como pose clave | Media |
| 10 | Convención de ladeo con volteo y fantasma de pose cero | Baja |
| 11 | Perfil de calibración de giros por personaje | Baja |
| 12 | Conectar guía morfológica, notas de Estudio, pupilas dinámicas y lágrimas al generador IA del Taller de Gestos | Completada |
| 13 | Generalizar reglas del servidor/esquema para evitar sesgos hacia bocas/ojos fijos | Completada |
| 14 | Corregir `tilt_curious` → `headRoll` y activar ladeo/inclinación/gestos del Taller en ambos directores | Completada |
| 15 | Selector de comandos `@` con etiquetas humanas para dirección con IA | Completada |

## Instrucciones para el agente

Lee este documento desde el archivo del repo, no desde el chat. Antes de empezar, lista las 11 tareas con una línea cada una para confirmar que las leíste todas.

- Trabaja una tarea por vez, en el orden sugerido al final, y haz un commit por tarea.
- Si una tarea pide auditar, informa primero lo que encontraste y corrige solo lo que falle. Marca como «no verificado» lo que no puedas comprobar.
- No modifiques archivos ni comportamientos fuera de lo que la tarea nombra. No cambies lo que ya se ve bien en estilo fluida ni el resultado actual de Aren.
- Cada tarea termina con pruebas nuevas, `npm test`, `tsc --noEmit` y `vite build` en verde, y un informe de tres líneas: qué cambió, qué probó y qué quedó pendiente.
- Respeta los invariantes de `CONTEXT.md` y de `HANDOFF_TECNICO`. Las llamadas al modelo de IA siguen detrás de `/api/*`.
- Habla siempre de la izquierda y la derecha del personaje.

## Grupo A: proteger el trabajo

Estas dos tareas evitan perder gestos y romper lo que ya funciona al tocar el motor de escenas.

**1. Guardar los gestos propios en el proyecto y la escena**

- *Qué:* incluir los gestos animados propios en `.rigproj.zip`, en la exportación de escena y en el paquete de contexto de la IA. Si una escena usa un gesto que falta, mostrar un aviso en lugar de omitirlo en silencio.
- *Por qué:* hoy viven solo en `localStorage` de ese navegador y de esa dirección web. Una escena guarda solo el nombre del gesto. Si falta, el motor lo ignora sin avisar y la línea de tiempo muestra el ID crudo. Las exportaciones para la IA solo conocen los gestos de fábrica.
- *Necesidad:* no perder gestos al cambiar de navegador, de cuenta o de despliegue, y que la IA conozca los que creas.

**2. Pruebas de regresión de la escena**

- *Qué:* pruebas que fijen frames clave de `evaluateSceneFrame` en estilo fluida y limitada: transiciones de vista, snap, cabello, respiración, pestañeo, lip-sync y cejas.
- *Por qué:* hoy solo una prueba cubre el estilo fluida (que `bodyDy` cambia entre dos frames). Las transiciones `anticipate_squash` y `soft_ease`, el cabello, la respiración y el lip-sync no tienen ninguna. Además, las exportaciones (PNG, WebM, JSON para After Effects) dependen de esta función frame a frame.
- *Necesidad:* poder cambiar las tareas 3, 4 y 5 sin romper en silencio lo que ya se ve bien.

## Grupo B: animación limitada coherente

La animación limitada ya funciona por pasos en estilo limitada. Estas tareas hacen que todo siga las mismas reglas y que ningún paso se pierda.

**3. Una sola fuente de tiempos de transición**

- *Qué:* que el motor lea `ACTION_TIMING_TABLES` (o que se elimine la tabla) y que respete `transitionFrames` en estilo limitada.
- *Por qué:* la tabla solo se envía a la IA. El motor usa umbrales numéricos escritos en el código, y no coinciden del todo (la tabla marca 1 frame de pose extrema en `anticipate_squash`, el motor aplica 2). Editar la tabla no cambia nada en pantalla, y lo que la IA planifica puede no ser lo que se renderiza.
- *Necesidad:* que lo que ves, lo que edita el usuario y lo que sabe la IA sean lo mismo.

**4. Cadencia coherente en gestos, simulador y fases de 1 frame**

- *Qué:* quitar la cuantización fija a 2 frames dentro de `evaluateAnimatedGestureFrame`, hacer que gestos y simulador usen la cadencia de su canal, y revisar las fases de 1 frame de las transiciones.
- *Por qué:* los gestos reciben el tiempo ya redondeado de la cabeza y lo vuelven a redondear a 2, sin respetar las cadencias personalizadas. Además, con cabeza en on 2s y un beat que empieza en frame par, el contador salta 0, 2, 4. La fase `3 ≤ relF < 4` de `smear_turn` (el rebote) nunca se ejecuta. El simulador usa otro reloj (24 fps, sin cadencia), así que no muestra lo que verás en la escena.
- *Necesidad:* que el movimiento se vea en la escena como se diseñó, y que el simulador sirva para probarlo.

**5. Eventos de cabello simultáneos**

- *Qué:* permitir que el cabello acumule o prefiera el impulso más fuerte cuando coinciden varios eventos.
- *Por qué:* `pushHairEvent` guarda un solo evento activo. Si una transición de vista coincide con la entrada de un gesto, uno pisa al otro.
- *Necesidad:* acción secundaria del cabello fiable en los momentos con más movimiento.

## Grupo C: Taller de gestos, cejas y poses puente

El motor ya soporta cosas que la interfaz y la IA todavía no exponen.

**6. Cejas, pupilas y efectos en la IA y el Taller**

- *Qué:* añadir cejas por separado (estado, altura y rotación) a lo que la IA directora puede pedir en una escena, y controles en el Taller para altura y rotación por ceja, pupilas, `bodySquashX/Y` y `camShake`.
- *Por qué:* el modo escena ya permite mover cada ceja por separado, y el motor de gestos aplica los deltas. Pero el esquema de la IA no los incluye, y el formulario manual del Taller solo ofrece la forma de cada ceja.
- *Necesidad:* expresividad asimétrica (duda, sorpresa, enojo) sin depender de que la IA elija un gesto que ya lo traiga.

**7. Editar gestos y acentos ya creados**

- *Qué:* editar un gesto propio conservando su id, y editar la hora y las repeticiones de un acento ya colocado en la línea de tiempo.
- *Por qué:* la biblioteca solo permite duplicar o borrar, y los chips de la pista 3 solo se eliminan.
- *Necesidad:* ajustar sin rehacer ni romper las escenas que ya usan ese gesto.

**8. Interfaz para poses puente**

- *Qué:* controles en Estudio para configurar cada par de vistas: automático, personalizado o desactivado, con su giro.
- *Por qué:* `bridgePoses` existe en el rig, el motor lo usa y la IA lo conoce, pero ninguna pantalla lo expone.
- *Necesidad:* decidir cuándo el cambio 3/4 ↔ frontal pasa por un dibujo intermedio, sin tocar archivos.

**9. Capturar la pose actual como pose clave**

- *Qué:* un botón en el Taller que guarda como pose clave el estado actual del personaje (vista, ojos, boca, brazos, giro, cabeza), con duración y tipo de transición editables.
- *Por qué:* hoy cada pose clave se rellena campo por campo.
- *Necesidad:* animar de pose a pose. Colocas al personaje con los controles de siempre y la herramienta calcula lo que hay entre una pose y otra. Va después de la tarea 1.

**12. Conectar guía morfológica, notas de Estudio, pupilas dinámicas y lágrimas al generador IA del Taller de Gestos** *(Completada)*

- *Qué:* se conectaron `morphologyGuidance` y `variantAiNotes` desde `GestureWorkshopCreator.tsx` a `/api/studio/suggest-gesture`, se reemplazó el enum fijo heredado de `pupR`/`pupL` por los `pupilTypes` dinámicos del rig, se añadió soporte de `tears`, `reactions` y guía diferenciada de ojos cerrados tanto en el esquema/IA como en el evaluador/editor de keyframes, y se incorporó la regla de variación entre poses clave.
- *Por qué:* hoy el Taller de Gestos sí reconoce y reproduce variantes nuevas manualmente, pero su generador IA (`/api/studio/suggest-gesture`) solo recibía nombres crudos, carecía de `morphologyGuidance`/`variantAiNotes` y mantenía pupilas hardcodeadas (`Pupils`, `Thin-Pupils-2`, `Thin-Pupils`).
- *Necesidad:* que el generador IA del Taller tenga la misma conciencia morfológica, de notas del artista y de recursos dinámicos del rig que el Director de Escenas.

**13. Generalizar reglas del servidor/esquema** *(Completada)*

- *Qué:* se eliminaron ejemplos fijos de nombres de bocas y ojos en las instrucciones de `server.ts` y `sceneSchema.ts`, remitiendo directamente a `morphologyGuidance`, `closedEyeBlinkNuances`, `pupilTypes` y `customNote`.

**14. Corregir `tilt_curious` y activar movimiento contextual + gestos del Taller en ambos directores** *(Completada)*

- *Qué:* `tilt_curious` ahora suma a `headRoll` en lugar de `yaw`. `autoDirectSceneFromTranscript` ahora emite `headRoll`, `bodyRoll`, `bodyPitch` contextuales y dispara acentos `animated_gesture` compatibles y sin solapamientos; las reglas de IA también recomiendan usar activamente estos ejes y gestos según el subtexto.

**15. Selector de comandos `@` con etiquetas humanas para dirección con IA** *(Completada)*

- *Qué:* se añadió un catálogo dinámico (`directionCommands.ts`) y desplegable de autocompletado `@` en `SceneDirectorView.tsx` cubriendo movimientos de Estudio, gestos del Taller, expresiones/posturas y variantes reales del rig, enviando `explicitDirectives` estructuradas a `/api/scene/direct`.

## Grupo D: ladeo y giros por personaje

**10. Convención de ladeo con volteo y fantasma de pose cero**

- *Qué:* decidir si +1 de `headRoll` y `bodyRoll` significa siempre «hacia la derecha del personaje» o «hacia la derecha de la pantalla», y dejarlo igual en el ladeo fijo y en los gestos. Añadir pruebas (límites ±14° y ±11° de perfil, las piernas no rotan, reparto 25 % cuello / 75 % cráneo, −16 % de contrapeso del cabello trasero, valores de la IA entre −1 y 1). Espejar también el fantasma de la pose cero.
- *Por qué:* un ladeo fijo se espeja con el personaje, pero en los gestos el delta se multiplica por `flipSign` y el espejo se cancela en pantalla. Dos reglas distintas para lo mismo. El fantasma `onionSkinZero` se dibuja sin el volteo. No hay pruebas de ladeo.
- *Necesidad:* que un gesto de duda incline la cabeza hacia el mismo lado con el personaje volteado o sin voltear, y que sea comprobable.

**11. Perfil de calibración de giros por personaje**

- *Qué:* mantener la tabla de giros por rol como plantilla base y añadir un perfil de calibración por personaje: un multiplicador general de intensidad y uno por grupo de piezas (cabello, orejas, rasgos faciales, ojos). Además, un validador geométrico que limite cada giro para conservar las distancias del diseño medidas en la pose 0 (oreja–ojo, ojo–ojo, ojo–contorno del rostro). La IA puede proponer los multiplicadores, siempre limitados por `aiClampBounds`.
- *Por qué:* los desplazamientos ya se calculan en proporción al ancho y alto medidos de la cabeza, así que cambiar el tamaño del personaje no los rompe. Lo que sigue siendo de Aren son las proporciones de la tabla (0,28 para el cabello trasero, 0,78 para el grupo de la cara, 8,5° a 13,5° de ángulo base) y las medidas de reserva que se usan cuando una pieza no existe. Un personaje con cabeza más ancha o alta, orejas en otra posición, ojos más grandes o peinado voluminoso quedaría con los giros de Aren sobre otro diseño.
- *Necesidad:* que un personaje nuevo salga con un giro razonable sin recalibrar pieza por pieza, y que las reglas de diseño del usuario (no alterar las separaciones) se cumplan por cálculo y no solo por haber afinado los números a mano en Aren.
- *Referencia:* en Live2D los parámetros van normalizados (−1 a +1) y cada pieza tiene sus claves dibujadas por el artista. El modelo plantilla solo es un punto de partida. Esta tarea sigue esa lógica: plantilla por rol, ajuste por personaje y revisión del artista, que ya existe con las marcas de edición manual.

**Pasos de la tarea 11** (un commit por paso, en este orden):

1. **Sacar los coeficientes a un perfil por personaje.** La tabla actual pasa a ser el perfil por defecto, guardado con el rig y con versión. El resultado de Aren no cambia ni un valor, y una prueba lo fija antes de seguir.
2. **Informe de calibración.** Al cargar un personaje, indicar qué piezas se midieron y cuáles usaron medidas de reserva.
3. **Validador de invariantes.** Medir en la pose 0 las distancias de diseño (oreja–ojo, ojo–ojo, ojo–contorno) y limitar o avisar cuando un giro las rompe.
4. **Controles en Estudio.** Multiplicador general y por grupo de piezas, con los avisos del validador visibles. Las ediciones manuales siguen mandando (`editedManually`).
5. **IA como ayudante.** Que proponga multiplicadores, siempre pasando por el validador y por `aiClampBounds`.

**Pruebas de la tarea 11:** un personaje sintético armado con cajas en al menos tres proporciones (cabeza ancha, alta y redonda); escalar el personaje ×2 da el mismo resultado normalizado; la salida de Aren queda idéntica a la actual. No hacen falta PSD reales.

## Orden sugerido y fuera de alcance

El orden recomendado es 1 y 2 juntas (la 2 protege todo lo demás), luego 3 y 4 como un solo paso, después 5, 6 y 7, y al final 8 a 11. La tarea 9 depende de que la 1 esté hecha.

- Cada tarea se encarga por separado, con su commit, y se verifica con `npm test`, `tsc` y `vite build`.
- Las tareas 3 y 4 cambian lo que se ve en las exportaciones (PNG, WebM y JSON para After Effects). Hay que tener hechas las pruebas de la tarea 2 antes de empezar.
- Antes de la tarea 11, el agente debe confirmar qué piezas usan medidas de reserva y qué distancias de diseño se pueden medir en la pose 0.

**Fuera de alcance por ahora:** límites de encogimiento, cuadros de espera por pieza, verificación de separaciones en píxeles como herramienta aparte, y un editor de curvas.
