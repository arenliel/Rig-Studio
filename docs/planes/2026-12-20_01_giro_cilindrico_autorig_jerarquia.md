# Giro Cilíndrico Universal, Auto-rig −1/+1 y Jerarquía Facial/Corporal

Diagnóstico técnico y plan de ajuste para alinear todas las vistas del personaje con principios profesionales de rigging 2D: giro cilíndrico sin rotación ni elevación en torso (especialmente en vista Frontal), relleno simultáneo de poses `−1` y `+1` en Auto-rig, seguimiento nativo del lunar y vello facial desde el plano de boca/mentón, y reubicación del grupo **Cuello** dentro de **Cuerpo** en el árbol de capas sin alterar el orden visual de dibujo.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Se incorporan íntegramente las decisiones confirmadas para corregir las causas raíz detectadas en el código:
> 1. **Diagnóstico — Por qué Frontal rotaba y subía en `−1`**: El motor de Auto-rig solo rellenaba **un extremo a la vez** (`−1` o `+1`) dentro de la vista activa; en personajes ya guardados o con vista Frontal no recalculada en ambos extremos, la pose `−1` conservaba valores antiguos heredados de 3/4 con inclinación Z y desplazamiento vertical. Además, los hombros mantenían una pequeña rotación Z (`±1.8°`) y un ajuste vertical asimétrico que transmitían sensación de inclinación o levantamiento.
> 2. **Diagnóstico — Por qué Lunar y Vello facial no se movían hasta emparentarlos a Nariz**: Por compatibilidad con rigs antiguos, los hijos del padre predeterminado omiten el desplazamiento `±1` de `Cabeza Base` y dependen solo de su propia pose o del movimiento de su padre cuando cambia el parentesco. Al cambiar el padre a Nariz sí heredaban movimiento completo, mientras que con `Cabeza Base` dependían de tener Auto-rig calculado en ambos extremos y ambos ejes.

- **Decisión 1 — Alcance de Auto-rig**: Al pulsar **Auto-rig −1 y +1**, se calculan y rellenan de una sola vez ambos extremos (`−1` y `+1`) de la **vista actual** para el eje activo (Yaw, Pitch o Cuerpo), respetando siempre las capas marcadas como edición manual.
- **Decisión 2 — Giro cilíndrico universal del torso**: **Compresión horizontal y paralaje sin rotar el torso** ni los hombros en Z, con desplazamiento vertical en `0 px` (`dy = 0`) en todas las vistas (`Frontal 0°`, `3/4`, `Perfil 90°`, `Espalda 3/4` y `Espalda 0°`).
- **Decisión 3 — Padre predeterminado de Lunar y Vello facial**: **Boca y mentón (`Cara`)** como padre por defecto, heredando el movimiento frontal del plano facial más un paralaje fino propio para mejilla y barba sin duplicar desplazamientos.
- **Decisión 4 — Ubicación de Cuello en el Outliner**: El grupo unificado **Cuello** se mueve al inicio de la sección **Cuerpo** en el árbol de capas, manteniendo exactamente intacto su orden Z real en el lienzo (**Cabello trasero → Cuello → Orejas y Cabeza**).

---

## 1. Overview & Core Concept

- **Qué resuelve**: Garantiza que al probar o aplicar Auto-rig en **Vista Frontal 0°** (o cualquier otra vista) el personaje gire con volumen cilíndrico real en vez de inclinarse como una figura plana recortada o conservar poses obsoletas en el extremo opuesto (`−1`). Al mismo tiempo, hace que **Lunar** y **Vello facial** acompañen el rostro desde el primer momento de forma natural.
- **A quién beneficia**: Al artista e ilustrador que riggea personajes importados desde PSD en el **Estudio** y los anima en **Taller de Gestos** y **Escenas**, evitando calibrar dos veces cada eje o pelear con jerarquías manuales.
- **Valor principal**: Comportamiento predecible y consistente entre vistas (`Frontal`, `3/4`, `Perfil`, `Espalda`), donde un solo clic de Auto-rig deja calibrado el rango completo `−1 ↔ 0 ↔ +1` de la vista activa.

---

## 2. User Experience & Visual Design

### Flujo en el Estudio (Jerarquía y Poses Clave)

1. **Outliner anatómico coherente**:
   - **Cabeza** (plegable) agrupa el orden Z de dibujo desde cabello y orejas hasta cráneo, **Cara** (boca/mentón, nariz, ojos y cejas) y **Rasgos** (lunar y vello facial).
   - **Cuerpo** (plegable) abre con el grupo unificado y plegable **Cuello** (cuello base, sombra del cuello, cuello de camisa delantero y trasero), seguido de **Torso**, **Brazos** y **Piernas** al final.
   - El orden de dibujo en el escenario no cambia: el cabello trasero sigue quedando por detrás del cuello, y el cuello por detrás de orejas y cráneo.
2. **Inspector de Poses Clave simplificado**:
   - El botón **Auto-rig −1 y +1** aparece siempre en el eje activo (incluso si se está visualizando la pose neutra `0`, permitiendo calibrar ambos extremos sin cambiar de botón primero).
   - Al pulsarlo, aplica la sugerencia cilíndrica simétrica a `−1` y `+1` de la vista actual y muestra un aviso claro solo si algunas capas fueron protegidas por edición manual.
   - El botón **Simetrizar** permanece disponible al editar un extremo (`−1` o `+1`) para copiar ajustes manuales finos hacia el lado opuesto.

### Comportamiento visual de giro 2D profesional por vista

- **Vista Frontal `0°` y Espalda `0°` (Simetría pura)**:
  - `Torso`: compresión horizontal simétrica (`~92–94 %`) pivotada en la esquina inferior contraria al giro (`bottom-right` en `−1`, `bottom-left` en `+1`), `rotación = 0°`, `ΔY = 0 px`, con traslación lateral mínima para conservar el peso centrado sobre la cadera.
  - `Sombra del torso` y `Cuello de camisa delantero`: paralaje horizontal en la dirección del giro siguiendo la curvatura del pecho (`Cuello trasero` en contramovimiento sutil detrás del cuello).
  - `Brazos/Hombros`: desplazamiento horizontal y escorzo de profundidad del hombro que se aleja sin rotación en Z ni elevación vertical.
- **Vista `3/4` y Espalda `3/4` (Asimetría de perspectiva)**:
  - Al abrir hacia el frente (`+1`), el torso ensancha ligeramente el frente del pecho (`~103 %`) sin rotar ni subir; al cerrar hacia perfil (`−1`), se comprime horizontalmente (`~91 %`) manteniendo la base firme sobre las caderas (`ΔY = 0 px`).
- **Vista `Perfil 90°`**:
  - Mantiene `rotación = 0°` y `ΔY = 0 px` en torso y cuello, aplicando un ligero escorzo de profundidad (`~94 %`) y paralaje de hombros para dar presencia sin deformar la silueta.
- **Lunar y Vello facial bajo `Cara` (`Boca / Bloque Facial`)**:
  - Siguen automáticamente el bloque facial en Yaw, Pitch y squash de cabeza.
  - **Vello facial** conserva su anclaje exacto alrededor de boca y mentón (`ΔX/ΔY = 0` en Auto-rig para no duplicar el recorrido del padre).
  - **Lunar** añade un paralaje suave de superficie de mejilla (`±2–3 px` horizontales y compresión leve en el borde) respecto al bloque facial.

---

## 3. Key Product Decisions & Trade-Offs

- **Auto-rig dual por vista (`−1` y `+1`) vs. por extremo individual**:
  - *Enfoque elegido*: Calcular y guardar `minus1` y `plus1` en una sola acción para la vista activa.
  - *Por qué*: Evita que una vista conserve valores antiguos o asimétricos en el extremo opuesto cuando el usuario recalibra desde `+1` o desde `0`.
  - *Alternativa descartada*: Actualizar todas las vistas a la vez (riesgoso si el usuario ya afinó otra vista a mano).
- **Paralaje puro sin rotación Z en el torso y hombros**:
  - *Enfoque elegido*: `rotación = 0°` y `ΔY = 0 px` en torso, cuello de camisa, sombra del torso y hombros, usando exclusivamente compresión horizontal desde borde inferior y paralaje de capas frontales/traseras.
  - *Por qué*: Elimina el efecto de «cartón inclinado» y evita que el cuello y la cabeza (hijos del torso) se inclinen o eleven al girar el cuerpo en vista frontal.
- **Lunar y Vello facial hijos de `Boca / Bloque Facial` en lugar de `Cabeza Base` o `Nariz`**:
  - *Enfoque elegido*: Emparentar ambos por defecto al bloque facial (`faceGroup`), con compensación limpia de paralaje en Auto-rig.
  - *Por qué*: La nariz tiene el mayor desplazamiento Z de la cara (haría deslizar demasiado la barba y el lunar), mientras que `Cabeza Base` requiere recalibrar Auto-rig si el personaje se mueve poco. El bloque facial aporta exactamente el movimiento del plano anterior del rostro.

---

## 4. Technical Architecture & Data Strategy

```
┌──────────────────────────────────────────────────────────────────────────┐
│                        FLUJO DE RIGGING Y RENDER                         │
├──────────────────────────────────────────────────────────────────────────┤
│                                                                          │
│  [Outliner UI]                                                           │
│   ├── Cabeza (plegable) ──► Cabello, Orejas, Cabeza Base, Cara, Rasgos   │
│   └── Cuerpo (plegable) ──► Cuello (unificado), Torso, Brazos, Piernas   │
│                                                                          │
│  [Auto-rig −1 y +1 (Vista Actual)]                                       │
│   └── Calcula simultáneamente minus1 y plus1 para la vista activa        │
│       (Yaw / Pitch / Cuerpo) respetando capas marcadas como Manual       │
│                                                                          │
│  [Motor de Transformación Cilíndrica + Jerarquía]                        │
│   ├── Torso: scaleX por vista/dirección, rotation = 0°, dy = 0 px        │
│   ├── Cara (faceGroup) ──► padre por defecto de Mole y Face-Hair         │
│   │     ├── Face-Hair: hereda plano facial sin doble desplazamiento      │
│   │     └── Mole: hereda plano facial + delta fino de curvatura mejilla  │
│   └── Orden Z de Pintado (Canvas): Back-Hair → Cuello → Orejas/Cabeza    │
└──────────────────────────────────────────────────────────────────────────┘
```

- **Modelo de datos y compatibilidad**:
  - Se conserva el almacenamiento por vista (`bodyPoseByView` y mapas de cabeza por ángulo) y la protección `editedManually`.
  - Cuando el usuario cambia manualmente el padre de **Lunar** o **Vello facial** en un personaje, el editor sigue respetando su regla personalizada por vista o global sin sobrescribirla.
- **Mapeo de interacciones**:
  - Clic en **Auto-rig −1 y +1** → genera ambos extremos de la vista actual en el eje activo → si alguna capa tenía bloqueo manual, la respeta y muestra el conteo en pantalla → al liberar la marca manual y volver a pulsar Auto-rig, adopta las nuevas curvas cilíndricas sin rotación ni elevación.
  - Despliegue del grupo **Cuello** dentro de **Cuerpo** → selecciona o ajusta individualmente cuello base, sombra, camisa delantera o camisa trasera, mientras el render mantiene la capa entre cabello trasero y cráneo.
