# Resumen Técnico Integral del Motor de Rig 2D y Animación

Este documento detalla la arquitectura, las decisiones de diseño de rigging y los puntos técnicos más complejos implementados en el sistema de personajes 2D, abarcando desde las correcciones iniciales de capas y física hasta la integración avanzada de animación limitada, ladeos laterales (roll) y dirección por IA.

---

## 1. Arquitectura de Jerarquía y Matrices Afines (`renderer.ts`, `rigScene.ts`)

El motor calcula el renderizado mediante una cadena jerárquica de nodos padres e hijos evaluados por fotograma (`evaluateHierarchyChain`), utilizando matrices afines 2D (`Mat2D`) para componer traslaciones, escalas y rotaciones alrededor de pivotes normalizados (p.ej. `pivot9`).

- **Independencia de extremidades**: Las piernas (`legs`) permanecen estrictamente ancladas al suelo y excluidas de las rotaciones globales del torso, garantizando que el personaje conserve el equilibrio visual sin deslizamientos del centro de gravedad.
- **Tripletas dinámicas (C/S/L)**: Cada ranura anatómica soporta capas independientes de Color, Sombra y Línea (`__Shadow`, `__Line`), permitiendo efectos de iluminación volumétrica y paralaje.

---

## 2. Calibración y Corrección de Capas de Sombra (`rigSuggestions.ts`, `renderer.ts`)

Uno de los puntos clave auditados y corregidos fue el comportamiento de las sombras proyectadas en movimientos compuestos:
- **`torsoShadow`**: Se corrigió el algoritmo de deformación trapezoidal y la aplicación de `applyPivotTransform` completo (`dx`, `dy`, `scaleX`, `scaleY`, `rotation`, `pivot9`) en lugar de limitarse a traslaciones planas.
- **`neckShadow` & `foreheadShadow`**: 
  - `neckShadow` sigue dinámicamente la inclinación y el giro horizontal de la cabeza cuando `s.shadowFollow` está activo, proyectando un desplazamiento vertical en proporción al pitch (`headShadowShiftY = s.pitch * 4`).
  - `foreheadShadow` ajusta dinámicamente su escala bajo el flequillo al calibrar el eje vertical, evitando solapes rígidos y simulando volumen tridimensional.

---

## 3. Edición Simétrica Dual de Brazos en Estudio (`App.tsx`, `PoseInspector.tsx`, `studioEditHelpers.ts`)

Para agilizar el flujo de trabajo en vistas frontales y traseras:
- Se añadió el estado `syncBothArms` y el selector de simetría en espejo (`syncArmsMirror` / `mirrorArms`).
- Al editar el brazo derecho o izquierdo, el motor calcula el espejo geométrico automático invirtiendo los deltas en el eje X (`dx * -1`, rotación opuesta) o replicándolos de forma exacta según la preferencia del artista, preservando el orden de codo y las reglas de profundidad de `armRigConfig`.

---

## 4. Inclinación Torácica Vertical y Arco Cervical (`bodyPitch`)

El eje continuo `bodyPitch` (`-1` atrás, `0` neutro, `+1` adelante/reverencia) simula la flexión de la columna:
- **Deformación Trapezoidal del Torso**: Modifica la altura y anchura superior del torso mientras la cintura permanece fija.
- **Compensación Cervical**: El cuello y la cabeza experimentan un reajuste vertical sincronizado (`bodyPitch * 5`), dando la ilusión realista de que la espalda se arquea hacia adelante y la silueta general desciende de forma natural sin romper las proporciones anatómicas.

---

## 5. Rotación Lateral Rígida: `headRoll` y `bodyRoll` (`types/rig.ts`, `renderer.ts`)

Para dotar al personaje de máxima expresividad sin interferir con las deformaciones de perspectiva (`yaw`, `pitch`, `body`, `bodyPitch`):
- **Aplicación Post-Jerarquía**: Las Z-rotaciones de ladeo (`headRoll` y `bodyRoll`) se aplican inmediatamente después de resolver la jerarquía, evitando conflictos matemáticos con las matrices cruzadas de doble eje.
- **`bodyRoll`**: Rota la parte superior del cuerpo alrededor del pivote inferior de la cintura (`waistPivot`, máx. `±14°` en vistas estándar, `±11°` en perfil). Las piernas nunca rotan.
- **`headRoll`**: Se distribuye de forma orgánica:
  - **25%** en la base del cuello (`neckRollMat`).
  - **75%** en la articulación principal del cráneo (`skullExtraMat`).
  - **−16%** de contrapeso de gravedad en el pelo trasero (`backHair`), garantizando que los mechones mantengan una caída vertical realista.

---

## 6. Integración en Escenas, Taller de Gestos, Asistente IA y Pruebas de Rig

- **Taller de gestos y Director de escenas (`animatedGestures.ts`, `sceneDirector.ts`)**: Se integraron los canales `headRollDelta` y `bodyRollDelta` en el interpolador de fotogramas clave y en el director de actuaciones, permitiendo coreografiar gestos como *"Ladeo de duda"* y *"Asentir 3/4 con ladeo"*.
- **Esquemas JSON para IA (`sceneSchema.ts`, `server.ts`)**: Los modelos de IA reciben directrices estrictas para utilizar `headRoll` y `bodyRoll` como modificadores expresivos seguros (delimitados entre `-1` y `1`) con validación automática y prevención de modificaciones indebidas en antebrazos.
- **Banco de Pruebas (`AnimationSimView.tsx`)**: Se añadieron diagnósticos específicos como `roll_3axis_stress` (estrés simultáneo de giro, pitch e inclinación lateral) para validar la robustez matemática del rig bajo condiciones extremas.
