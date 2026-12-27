# Rediseño UX/UI de Estudio, Comparador Sincronizado y Unificación de Capas

Este plan reorganiza el espacio de trabajo de Estudio en escritorio y móvil para reducir redundancias, concentrar la calibración alrededor del personaje, permitir editar una vista mientras se observa otra sincronizada en tiempo real y eliminar cambios de contexto inesperados al hacer clic entre paneles.

---

## Revisión de Usuario y Decisiones Críticas

> [!IMPORTANT]
> Todas las decisiones clave ya fueron confirmadas. El plan mantiene intactos los perfiles de calibración existentes, los límites de articulación de brazos, el formato `.rigproj.zip` y el sistema de sincronización labial con énfasis por audio.

- **Comparador sincronizado de vistas (confirmado)**: Lado a lado en escritorio amplio (`lg+`) y ventana flotante compacta (*PiP*) en tablet o móvil, siempre sincronizada al giro y encuadre activos.
- **Panel izquierdo de capas unificado (confirmado)**: Plegado por defecto en modo `Grupos` para dar protagonismo al personaje; se abre automáticamente al entrar a edición por `Pieza` o al cambiar a `Orden Z`.
- **Cambio entre vistas (`Frontal ↔ 3/4 ↔ Perfil`) (confirmado)**: Conservar el giro actual (`yaw`, `pitch`, cuerpo y ladeo) al cambiar de vista para comparar la consistencia del diseño en el mismo ángulo sin reinicios bruscos a cero.
- **Prueba de giros en móvil (confirmado)**: Mini barra inferior flotante sobre el lienzo con el control deslizante del eje activo, botones de extremos (`−1 / 0 / +1`), reproducción rápida y botón de expansión para los demás ejes.

---

## 1. Visión General y Concepto Principal

- **Qué resuelve**: Hoy Estudio obliga a saltar entre tres zonas distintas para una sola tarea (selector de vista a la izquierda, encuadre arriba y prueba de giros duplicada en barra inferior, inspector derecho y pestaña móvil que tapa el personaje). Además, conviven controles ruidosos de pieza individual cuando se edita en modo `Grupos` y pequeñas trampas de contexto al alternar vistas o capas.
- **A quién va dirigido**: Creadores que importan su personaje `.psd` y calibran `yaw`, `pitch`, cuerpo e inclinaciones en ambos extremos hasta lograr consistencia visual entre `Frontal`, `3/4` y `Perfil`.
- **Valor clave**: El personaje ocupa el centro visual junto con su vista y encuadre, el comparador sincronizado acelera la coherencia anatómica entre ángulos, el árbol de capas pierde fricción sin perder información crítica (`Sombra`, `Front / Mid / Back`, `Compartida`), y en móvil se pueden probar giros viendo siempre al personaje completo.

---

## 2. Experiencia de Usuario y Diseño Visual

### Flujos de Usuario Principales

1. **Calibración general desde el arranque (modo Grupos)**: El usuario entra a Estudio con el panel izquierdo plegado y ve el personaje centrado con la vista (`Frontal / 3/4 / Perfil`), el encuadre (`Completo / Busto / Cara`), el botón de comparador y el menú compacto `Ayudas ▾` reunidos en una sola barra superior.
2. **Comparación sincronizada entre vistas**: Al activar `Comparar`, se abre una segunda vista de solo lectura (por ejemplo `Frontal` mientras edita `3/4`). Cualquier ajuste de `yaw`, `pitch`, cuerpo, inclinación o encuadre actualiza ambos lienzos a la vez; un selector rápido dentro del visor de referencia permite elegir qué otra vista observar y un botón de intercambio permite pasar a editar esa vista manteniendo el mismo ángulo.
3. **Edición por pieza o apilado Z**: Al hacer clic en una parte del personaje o desplegar el panel izquierdo y elegir `Pieza` u `Orden Z`, el outliner se abre automáticamente. Una barra contextual clara indica el alcance actual y ofrece un botón directo `← Volver a Grupos`.
4. **Prueba fluida en móvil**: El personaje llena el lienzo vertical. En la parte inferior flota una mini barra compacta con el eje activo, `−1 / 0 / +1`, `Probar / Pausar` y `Expandir`. Al expandir, se despliegan suavemente los demás ejes, ladeo lateral y modo de giro automático, sin abandonar el lienzo.

### Identidad Visual y Reglas de Composición

- **Dirección estética**: Herramienta de precisión sobria y técnica orientada a lienzo oscuro, priorizando legibilidad del personaje y densidad controlada sin saturación visual.
- **Paleta y superficies**: Fondo principal en pizarra profunda (`#0F172A`), paneles elevados en pizarra media (`#1E293B`), separadores finos de `1px` en lugar de sombras pesadas, y acento único de interacción para el eje/vista activos. El lienzo de comparación usa un borde fino discreto y etiqueta mínima para diferenciarse claramente del lienzo editable.
- **Tipografía y ritmo numérico**: Mantener la tipografía sans limpia de la interfaz y aplicar numerales tabulares monoespaciados (`font-mono tabular-nums`) en todos los valores de giro, offsets y coordenadas para evitar saltos horizontales al arrastrar sliders.
- **Disciplina visual (cero ruido)**:
  - Sustituir exceso de pastillas por metadatos de texto plano separados por punto medio (`·`), por ejemplo: `3/4 · Cara · yaw +1.00`.
  - Mantener controles de barra en una sola línea (`whitespace-nowrap shrink-0`) para evitar saltos en pantallas intermedias.
  - En móvil, respetar altura máxima de `15%` del alto visible en la mini barra flotante colapsada y asegurar áreas táctiles mínimas de `44 × 44 px` en botones de extremos, reproducción y expansión.

### Retroalimentación Interactiva

- Indicador textual sutil en el visor editable (`Editando`) y en el de referencia (`Referencia`) cuando el comparador está activo.
- Transición breve y limpia al plegar/desplegar el panel izquierdo o al expandir la mini barra móvil, sin animaciones intrusivas durante el arrastre de sliders.
- Estados seguros si la vista elegida para comparar aún no existe en el personaje (mensaje compacto dentro del comparador con opción de cambiar vista o cerrar).
- Resalte de contexto claro cuando una acción mueve al usuario de `Grupos` a `Pieza`, manteniendo siempre accesible la salida directa de regreso.

---

## 3. Decisiones de Producto Clave y Compensaciones

### Decisión 1: Evaluación de las 3 vistas de capas (qué unificar y qué no)

- **Enfoque elegido**:
  - **Unificar** dentro de Estudio `Jerarquía · Grupos` y `Orden Z` en un único panel izquierdo (*Outliner*) con dos modos claros: `Anatomía` y `Orden Z`.
  - **Mantener separado** el árbol de importación `.PSD`.
  - **Compartir** únicamente la leyenda visual y nomenclatura (`Shared/`, capa exclusiva de vista, `Sombra`, `Front / Mid / Back`) entre el importador `.PSD` y Estudio.
- **Por qué**: El árbol de importación `.PSD` representa archivos crudos y tareas de asignación (búsqueda, filtro *Solo sin asignar*) que ocurren una sola vez antes de calibrar. En cambio, en Estudio ambas vistas operan sobre el rig ya armado. Unificarlas en un solo panel elimina duplicidad de encabezados, visibilidad (ojo), `Mostrar todo` y `Restaurar Z`, y evita competir con micro-botones de orden Z dentro de `Anatomía` (el reordenamiento real vive exclusivamente en `Orden Z`).
- **Alternativas descartadas**: Fusionar el árbol `.PSD` dentro de Estudio (mezclaría capas sin asignar con piezas ya vinculadas y rompería la claridad del flujo `Importar → Calibrar`).

### Decisión 2: Barra de prueba de giros simplificada y eliminación de duplicados

- **Enfoque elegido**: Una sola fuente de verdad compacta en la barra inferior (escritorio) y en la mini barra flotante (móvil): eje activo, botones `−1 / 0 / +1`, `Probar giro`, `Todo a 0` y un desplegable `Prueba avanzada` con los 4 ejes y ladeo lateral. En la barra superior del escenario, mover `Cebolla 0`, `Pivote`, `Sin pelo` y `Parpadeo` dentro de un popover `Ayudas ▾`. Ocultar la tira de lectura numérica de pieza individual (`Pivote, ΔX, W, °`) cuando se está en modo `Grupos`.
- **Por qué**: Actualmente los mismos ejes y extremos aparecen hasta tres veces entre paneles y la vista móvil requiere tapar el lienzo. Simplificar devuelve espacio real al dibujo del personaje.

### Decisión 3: Comparador sincronizado de solo lectura

- **Enfoque elegido**: Renderizar un segundo lienzo sincronizado de solo lectura usando el mismo motor puro de composición con la vista de referencia seleccionada. En escritorio (`lg+`) se muestra lado a lado dividiendo el área central; en tablet/móvil aparece como *PiP* compacto en una esquina que puede alternarse de tamaño o cerrarse con un toque.
- **Por qué**: Permite comparar proporciones, altura de ojos, inclinación y silueta entre `Frontal` y `3/4` en el exacto ángulo que se está calibrando, sin duplicar estado editable ni arriesgar modificaciones accidentales en la vista no activa.

### Decisión 4: Corrección de las 4 inconsistencias de contexto detectadas

> [!WARNING]
> Durante la auditoría se detectaron cuatro puntos donde hacer clic en un apartado podía modificar silenciosamente lo que el usuario estaba calibrando. Todos se corrigen dentro de este plan.

1. **Cambio de vista reiniciaba la pose y el giro**: Al alternar entre `Frontal`, `3/4` y `Perfil` se restablecía `yaw` a `0` y se reaplicaba la pose neutra. **Solución**: Conservar los valores activos de `yaw`, `pitch`, cuerpo y ladeo al cambiar de vista, adaptando únicamente ranuras, brazos o elementos incompatibles con la nueva vista.
2. **Cambiar de alcance o eje pisaba ángulos intermedios**: Cambiar entre ejes o alcance de prueba forzaba de inmediato la vista al extremo guardado (`−1 / 0 / +1`), borrando cualquier ángulo manual intermedio (por ejemplo `yaw = 0.45`). **Solución**: Conservar la magnitud actual al cambiar de contexto y saltar a un extremo exacto solo cuando el usuario pulsa explícitamente `−1`, `0` o `+1`.
3. **Selección de pieza o grupo rápido alteraba silenciosamente el modo de edición**: Hacer clic en una pieza o acceso rápido cambiaba sin aviso visible de `Grupos` a `Pieza` y forzaba pestaña/eje. **Solución**: Mantener la transición directa cuando se selecciona una pieza específica, pero preservar la familia de eje en piezas puente (como `neck` / `neckShadow`), mostrar un encabezado contextual claro y ofrecer regreso en un clic (`← Volver a Grupos`).
4. **Pestañas dinámicas que desaparecen en el inspector derecho**: `Expresiones` y `Posturas y Física` aparecían o desaparecían según la capa seleccionada, expulsando al usuario de la pestaña en la que trabajaba al explorar otra rama del árbol. **Solución**: Estabilizar la presencia de las pestañas de la vista actual (marcando o explicando cuando no aplican en lugar de desaparecer de golpe), evitando saltos inesperados de panel.

### Decisión 5: Entrega en dos fases limpias

- **Enfoque elegido**:
  - **Fase A (Escritorio + Contexto + Outliner)**: Barra superior unificada (vista + encuadre + `Ayudas ▾` + `Comparar`), outliner izquierdo plegable y unificado (`Anatomía / Orden Z`), limpieza de duplicados en barra inferior y barra de pieza, y corrección de las 4 inconsistencias de contexto.
  - **Fase B (Comparador + Móvil)**: Visor sincronizado lado a lado (escritorio) / *PiP* (tablet y móvil), mini barra flotante móvil con panel expandible en reemplazo de la pestaña `Probar` a pantalla completa, y pulido de ergonomía táctil (`≥ 44px`).
- **Por qué**: Minimiza regresiones en Estudio y permite validar la consistencia del estado antes de sumar el segundo lienzo y el dock móvil.

---

## 4. Arquitectura Técnica y Estrategia de Estado *(Referencia)*

### Diagrama de Disposición — Escritorio (`lg+`)

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ [◀ Capas]  Vista: Frontal │ 3/4 │ Perfil   Encuadre: Comp│Busto│Cara      │
│            [Comparar]  [Ayudas ▾]  [↶][↷]  [Zoom]                         │
├──────────────────┬────────────────────────────────────┬────────────────────┤
│ OUTLINER         │  ┌──────────────┐ ┌──────────────┐ │ INSPECTOR DERECHO  │
│ (plegable;       │  │ Editando:    │ │ Referencia:  │ │ Pestañas estables  │
│  abierto en      │  │ 3/4          │ │ Frontal [⇄]  │ │                    │
│  Pieza/Orden Z)  │  │              │ │              │ │ · Grupos / Pieza   │
│                  │  │   Lienzo     │ │   Lienzo     │ │ · Calibración      │
│ [Anatomía|OrdenZ]│  │  Principal   │ │ Solo Lectura │ │ · Expresiones      │
│ 👁 Mostrar todo  │  │  (Editable)  │ │ Sincronizado │ │ · Posturas/Física  │
│ ↺ Restaurar Z    │  └──────────────┘ └──────────────┘ │                    │
│ · Sombras / FMB  │                                    │ (sin duplicar la   │
│ · Compartidas    │  (Tira de pieza visible solo en    │  barra de prueba)  │
│ · Arrastrar en Z │   modo Pieza; oculta en Grupos)    │                    │
├──────────────────┴────────────────────────────────────┴────────────────────┤
│ Eje activo: [──●──────]  [−1] [0] [+1]  [Probar giro] [Todo a 0] [Avanz ▾] │
└────────────────────────────────────────────────────────────────────────────┘
```

### Diagrama de Disposición — Móvil (`< lg`)

```text
┌──────────────────────────────────┐
│ [Capas] Frontal│3/4  [Comp] [⋯]  │  ← Encabezado compacto (1 línea)
├──────────────────────────────────┤
│ ┌────────┐                       │
│ │ Ref PiP│ (solo si Comparar ON; │
│ │Frontal │  tocable para ampliar │
│ └────────┘  o intercambiar)      │
│                                  │
│       Lienzo del Personaje       │
│        (siempre visible)         │
│                                  │
│ ┌──────────────────────────────┐ │
│ │ Eje activo · yaw +0.45  [▲]  │ │  ← Mini barra flotante (≤ 15% alto)
│ │ [──────●──────] [-1][0][+1]  │ │     expandible a todos los ejes,
│ │ [Probar]   [Todo a 0]        │ │     ladeo lateral y giro automático
│ └──────────────────────────────┘ │
├──────────────────────────────────┤
│  [Capas]    [Editar]    [Más]    │  ← Sin pestaña "Probar" bloqueante
└──────────────────────────────────┘
```

### Arquitectura de Unificación de Capas y Sincronización

```text
  IMPORTADOR .PSD (Independiente)          ESTUDIO (Outliner Unificado)
  ┌───────────────────────────┐            ┌────────────────────────────┐
  │ Árbol de archivos crudos  │            │ [Anatomía]  │  [Orden Z]   │
  │ · Asignar a Ranura        │   leyenda  │ · Grupos    │ · Arrastre   │
  │ · Buscar / Sin asignar    │ ─ ─ ─ ─ ─► │ · Sombras   │ · Frente/Det │
  └───────────────────────────┘  compartida│ · F / M / B │ · Restaurar  │
                                           │ · Shared/   │              │
                                           └──────┬─────────────────────┘
                                                  │ estado único de
                                                  │ rig + pose activa
                                  ┌───────────────┴───────────────┐
                                  ▼                               ▼
                      ┌───────────────────────┐       ┌───────────────────────┐
                      │ Lienzo Principal      │       │ Lienzo Referencia     │
                      │ vista: activa         │       │ vista: seleccionada   │
                      │ editable: Sí          │       │ editable: No          │
                      └───────────────────────┘       └───────────────────────┘
                      Mismo estado de giro (yaw, pitch, cuerpo, ladeo) y encuadre
```

### Modelo de Estado y Mapeo Interactivo

- **Estado de interfaz local (sin impacto en archivos guardados)**:
  - Visibilidad del panel izquierdo (`plegado` en `Grupos`, apertura automática al activar `Pieza` u `Orden Z`, con preferencia respetada por el usuario si lo abre o cierra manualmente en esa sesión).
  - Modo del outliner (`Anatomía` | `Orden Z`).
  - Estado del comparador (`comparadorActivo`, `vistaReferencia` distinta de la vista activa por defecto, `pipExpandido` en móvil/tablet).
  - Estado de la prueba de giros (`pruebaAvanzadaAbierta` en escritorio, `barraMovilExpandida` en móvil).
- **Estado de calibración compartido**:
  - `vistaActiva`, `poseActiva` (`yaw`, `pitch`, `bodyTurn`, `bodyPitch`, `headRoll`, `bodyRoll`, expresiones y brazos), `encuadre`, `visibilidadPorCapa` y `ordenZ`.
  - Al **cambiar de vista**, se conserva `poseActiva` y solo se ajustan ranuras o brazos incompatibles mediante validación segura; si `vistaActiva` coincide con `vistaReferencia`, el comparador rota automáticamente a la otra vista disponible para evitar mostrar dos copias idénticas.
  - Al **intercambiar** desde el comparador (`⇄`), ambas vistas se permutan conservando el mismo ángulo exacto.
  - En el **outliner unificado**, ambos modos comparten la lista de visibilidad (ojo), `Mostrar todo` y `Restaurar Z`. El modo `Anatomía` desactiva los botones de subir/bajar Z por fila para que el apilamiento real sea exclusivo y claro en `Orden Z`.
  - Los **botones `−1 / 0 / +1`** fijan el extremo exacto del eje activo; los cambios de **alcance** o **eje** mantienen intacta la magnitud manual actual hasta que el usuario decida mover el slider o pulsar un extremo.
  - Las **pestañas del inspector derecho** conservan una estructura predecible para no cerrar abruptamente la vista que el usuario está revisando al explorar una capa distinta.

### Estrategia de Verificación

- Validar compilación TypeScript, linting y build de producción tras cada fase.
- Comprobar manualmente los flujos clave:
  1. Conservar el giro exacto al alternar `Frontal ↔ 3/4 ↔ Perfil` y al usar `⇄` en el comparador.
  2. Mantener un ángulo intermedio (p. ej. `yaw = 0.45`) al cambiar entre eje o alcance sin que salte a `±1`.
  3. Confirmar que el panel izquierdo arranca plegado en `Grupos`, se abre solo al pasar a `Pieza` u `Orden Z`, y preserva sombreados, pares `Front/Mid/Back` y marcas `Shared/`.
  4. Comprobar que el arrastre en `Orden Z` refleja el orden real de dibujo incluyendo brazos `Frente / Detrás`.
  5. Verificar en ancho móvil que la mini barra flotante mantiene visible al personaje (`≤ 15%` colapsada), permite probar extremos/giro y se expande sin bloquear la lectura.
  6. Confirmar que los proyectos guardados, perfiles de calibración y la sincronización labial previa siguen operando sin cambios de formato.
