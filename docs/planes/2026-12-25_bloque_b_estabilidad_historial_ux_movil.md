# Plan de Ejecución — Bloque B (Estabilidad, Historial Unificado y UX Móvil)

Implementar las cinco mejoras pendientes acordadas tras la auditoría profunda: historial unificado de Undo/Redo con coalescencia, animación aditiva de la sombra del torso, retirada de lecturas heredadas de intenciones de brazo, confirmación de cambios al cerrar el modal de Actuación con `Escape` y soporte táctil de pan/pinch en su lienzo.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Todas las decisiones de diseño de este bloque ya fueron confirmadas en el cuestionario previo. Revisa el resumen antes de aprobar la ejecución.

- **Historial unificado (`profile` + `rigDefinition`) con coalescencia:** `Ctrl+Z` / `Ctrl+Y` y los botones de Deshacer/Rehacer revertirán tanto poses como reglas estructurales de Rigging (`facialRigRules`, `shadowRigRules`, `armRigConfig`, jerarquías, poses corporales, puentes, calibración de giro, clips y notas) en orden real, agrupando cambios continuos de un mismo control en una ventana de `450 ms`.
- **Sombra del torso aditiva en simulación de giro:** Si el personaje tiene un `torsoShadowOffsetX` manual configurado, la simulación de giro lo usará como desplazamiento **base** y le sumará el delta dinámico del giro (si está en automático, conserva la fórmula base por vista actual).
- **Retirada de `armPoseIntents` heredado:** Se eliminará la lectura pasiva de `armPoseIntents` en hidratación de capacidades, etiquetas y captura de gestos animados, y se actualizará la prueba de compatibilidad correspondiente para reflejar que las intenciones personalizadas ya no se aplican.
- **Confirmación de `Escape` solo con cambios sin guardar:** Si el usuario editó expresión, postura o ficha dentro del modal de Actuación sobre Escenas, `Escape` mostrará un aviso inline de confirmación (sin `window.confirm`) con opciones para **Seguir editando** o **Descartar cambios**; si no hay cambios, cerrará al instante.
- **Pan y pinch táctil en el modal de Actuación:** El lienzo del modal soportará arrastre con 1 dedo y zoom/paneo con 2 dedos (pinch-to-zoom) igual que el escenario principal en móvil.

> [!NOTE]
> El Bloque A (picking de codo por lado, límites `0°` de codo, sincronización de boca en `Ficha`, botón `"Auto"` sin ocultar offsets heredados, persistencia de sub-pestañas en Actuación y Ficha, y limpieza al cambiar de personaje) ya está implementado y verificado. Este plan no modifica ese comportamiento ni el formato de almacenamiento en IndexedDB.

---

## 1. Overview & Core Concept

- **Qué resuelve:** Completa el cierre de los hallazgos restantes de la auditoría de estado/lógica: evita que los cambios de Rigging sean irreversibles con Undo/Redo, impide que calibrar la sombra del torso congele la simulación de giro, elimina código heredado oculto tras quitar las intenciones de UI, protege contra descartes accidentales con `Escape` y habilita inspección táctil natural dentro del modal de Escenas.
- **A quién beneficia:** Usuarios que calibran rigs desde móvil y desktop y necesitan deshacer con seguridad, previsualizar giros fieles a su calibración y editar actuaciones en escena sin perder trabajo.
- **Valor principal:** Comportamiento consistente entre escritorio y móvil, estado predecible sin reglas ocultas y menor fricción al experimentar con parámetros de Rigging y Actuación.

---

## 2. User Experience & Visual Design

### Flujos clave

1. **Undo/Redo unificado en Rigging:**
   - El usuario ajusta reglas faciales, de sombra, pivotes de brazo o jerarquías (por ejemplo, desliza `Sombra base del torso` de `0` a `30`).
   - El arrastre continuo se agrupa en **un solo paso** de historial mediante clave de coalescencia (`450 ms`), sin llenar la pila ni reintroducir lag de guardado.
   - Al pulsar `Ctrl+Z` (o el botón Deshacer en el header móvil/desktop), vuelve a `0` y encola el guardado debounced con la versión restaurada; `Ctrl+Y` lo reaplica.
2. **Simulación de giro con sombra aditiva:**
   - Si `torsoShadowOffsetX` está en automático, el giro usa la base natural por vista (`Frontal` / `3/4`).
   - Si el usuario fijó un offset manual (p. ej. `+12px`), la simulación de giro parte de `+12px` y suma la variación animada del giro en lugar de quedar congelada.
3. **Cierre seguro con `Escape` en el modal de Actuación:**
   - Sin ediciones: pulsar `Escape` (o cancelar) cierra el modal al instante.
   - Con ediciones pendientes (en expresión, postura o ficha): `Escape` despliega una barra/diálogo inline compacto con tokens Material Design 3 del tema actual (**Seguir editando** / **Descartar cambios**). No se usa `window.confirm`.
4. **Inspección táctil en el modal de Actuación:**
   - 1 dedo sobre el lienzo desplaza el encuadre (pan) respetando el zoom actual.
   - 2 dedos realizan pinch-zoom centrado en el punto medio (`0.45x` a `3.5x`) con desplazamiento simultáneo, sin activar scroll de la página (`touch-none`).

### Identidad visual y retroalimentación
- **Continuidad visual:** Se conservan intactos la paleta Material Design 3 (`md-surface-*`, `md-primary`, `md-outline-variant`, `md-on-surface-*`), la tipografía y el soporte claro/oscuro existentes.
- **Micro-interacciones:** El aviso inline de descarte aparece superpuesto dentro del propio modal con foco claro en la acción segura (**Seguir editando**), y `Escape` por segunda vez cuando el aviso ya está visible no descarta por accidente sino que cierra el aviso para seguir editando.

---

## 3. Key Product Decisions & Trade-Offs

- **Pila unificada `{ profile, rigDefinition }` con coalescencia**
  - *Enfoque elegido:* Cada entrada del historial guarda un snapshot ligero de `{ profile, rigDefinition }` (sin copiar `rawImages` ni `rawLayers`), con coalescencia por `coalesceKey` en una ventana de `450 ms`.
  - *Por qué:* Mantiene el orden cronológico real entre ajustes de pose y reglas de Rigging y reutiliza la infraestructura debounced de persistencia en IndexedDB ya corregida.
  - *Alternativa descartada:* Pilas separadas o solo reset por regla — habría dejado incoherente el botón global de Deshacer en móvil y desktop.
- **Composición aditiva para la sombra del torso**
  - *Enfoque elegido:* Separar el offset manual base de la variación dinámica del giro (`tsh`) durante la simulación, de modo que fijar un ajuste estático no apague el movimiento.
  - *Por qué:* En animación 2D el offset manual representa la posición de reposo calibrada, mientras que el giro añade un desplazamiento relativo.
  - *Alternativa descartada:* Ignorar la calibración manual o congelar la animación por completo.
- **Eliminación de lectura heredada de `armPoseIntents`**
  - *Enfoque elegido:* Dejar de leer `rigDefinition.armPoseIntents` en carga de rig, etiquetas de UI y captura de gestos animados, apoyándose únicamente en detección automática por nombre/capa e inferencia por código legacy, y actualizar la prueba de intenciones para verificar que los overrides antiguos ya no alteran etiquetas ni resolución.
  - *Por qué:* Elimina discrepancias invisibles en personajes guardados antes de quitar la UI de intenciones.
  - *Alternativa descartada:* Conservar compatibilidad oculta sin interfaz para inspeccionar o limpiar esas claves.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Estado Principal (App)                                                  │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │ Historial Unificado (máx. 60 entradas, coalesceKey = 450 ms)     │   │
│  │   Snapshot: { profile: RigPoseProfile, rigDef: RigDefinition }   │   │
│  └───────────────┬───────────────────────────────────┬──────────────┘   │
│                  │ commitProfileChange               │ commitRigChange  │
│                  ▼                                   ▼                  │
│        profile + autosave (IDB)          rigDefinition + debounce IDB   │
│                                                                         │
│  ┌──────────────────────────────────────────────────────────────────┐   │
│  │ Modal de Actuación en Escena                                     │   │
│  │  • Detección isDirty (draftGesture / draftExpr vs sesión inicial)│   │
│  │  • Aviso inline al pulsar Escape si isDirty === true             │   │
│  │  • Gestos táctiles: 1 dedo = pan | 2 dedos = pinch + pan         │   │
│  └──────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────┐
│ Motor de Render y Resolución                                            │
│  • Sombra torso: base manual (si existe) + delta tsh de simulación      │
│    (si base manual es null, mantiene comportamiento base por vista)     │
│  • Capacidades y gestos: solo detección automática de pose de brazo     │
│    (sin lectura de armPoseIntents heredado)                             │
└─────────────────────────────────────────────────────────────────────────┘
```

### Modelo de estado y contratos
- **Entrada de historial unificada:** `{ profile: RigPoseProfile; rigDefinition: RigDefinition | null }`. Al deshacer/rehacer se restauran ambos estados y, si cambió `rigDefinition`, se recompone `bundle` conservando intactas las referencias de `rawImages` y `rawLayers` y se programa el guardado debounced existente (sin recodificar PNGs).
- **Mutaciones de Rigging con `coalesceKey`:** Los cambios discretos (toggles, jerarquías, guardar/borrar pose corporal, notas IA, añadir/borrar combo) crean entrada propia; los arrastres continuos (sombra de torso, alineación de antebrazo, arrastre de pivote de codo, calibración de giro) agrupan con clave específica para no saturar los 60 pasos.
- **Sombra del torso en simulación:** La fórmula de `baseTsh` diferencia entre un override absoluto fijo y el offset relativo de animación (`expr.tsh`), manteniendo intactos los casos existentes donde solo existe `rigDef.shadowRigRules.torsoShadowOffsetX` o solo `expr.tsh`.
  - *Verificación clave:* Las pruebas unitarias de esquema de reglas (`rigRulesSchema`) y de intenciones de brazo (`backlogTasks`) deben actualizarse/ampliarse para cubrir: (a) suma aditiva cuando coexisten offset manual y animación de giro, y (b) ausencia de efecto de `armPoseIntents` heredado.
- **Estado `isDirty` del modal de Actuación:** Compara de forma determinista el borrador actual (`draftGesture` + campos editables de `draftExpr`) contra la instantánea inicial de `session` para que `Escape` solo interrumpa si hubo cambios reales.
- **Manejo táctil en el modal:** Ref dedicada para el estado del gesto táctil (`none` / `pan` / `pinch_pan`) con cálculo de distancia entre dedos, punto medio y límites de zoom `[0.45, 3.5]`, replicando la misma matemática que el escenario principal y evitando interferencias al pasar de 2 dedos a 1 dedo.
