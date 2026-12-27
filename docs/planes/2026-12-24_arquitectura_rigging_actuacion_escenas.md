# Arquitectura Cohesiva de Rigging, Actuación y Edición Directa en Escenas

Rediseño integral UX/UI bajo Material Design 3 (desktop y móvil) para consolidar el espacio de trabajo en 4 pestañas principales, trasladar las reglas constructivas del personaje a Rigging (incluyendo calibración de pivotes y orden de codo para todas las poses de brazo) y ofrecer edición de actuación directa en contexto sobre Escenas sin redundancias.

## User Review & Critical Decisions

> [!IMPORTANT]
> Las siguientes decisiones arquitectónicas ya fueron confirmadas y guían todo el rediseño:
> 1. **Navegación principal de 4 pestañas:** Unificar la actuación en vivo dentro de **Actuación y Ficha** (`Montaje | Rigging | Actuación y Ficha | Escenas`), manteniendo **Rigging** 100 % dedicado a estructura, pivotes y deformaciones.
> 2. **Calibración completa de brazos en Rigging:** Incorporar un selector directo de todas las poses de brazo dentro de Rigging para calibrar pivote de hombro/codo, orden de codo, alineación del antebrazo y límites en cada pose y vista.
> 3. **Edición de escena en contexto:** Al pulsar **Editar en Actuación** desde **Escenas**, abrir un editor directo superpuesto sobre la misma escena (split modal en desktop / hoja táctil completa en móvil) sin cambiar de pestaña principal.

---

## 1. Overview & Core Concept

- **Qué resuelve:** Elimina la duplicación entre calibración estructural y actuación expresiva. Hasta ahora, controles constructivos del rig (desplazamiento base de sombra del torso, seguimiento de sombra del cuello, orden en el codo, pivote geométrico de cejas, recorte de pupilas y notas de catálogo) convivían dentro de los sliders de actuación, mientras que calibrar el codo y pivote de cada pose de brazo requería buscar capas individuales.
- **Persona y flujo objetivo:** Animadores 2D y riggers que alternan entre desktop (`>=1024px`) y móvil (`375px–430px`):
  1. **Montaje:** Importación de PSD y validación de capas.
  2. **Rigging:** Calibración pura de movimiento, pivotes, jerarquías, sombras constructivas, reglas faciales y todas las poses de brazo.
  3. **Actuación y Ficha:** Estudio interactivo en vivo para posar variantes, crear poses clave reutilizables, gestionar la biblioteca/taller de gestos y consultar la ficha visual.
  4. **Escenas:** Dirección temporal, audio/lip-sync y ajuste puntual de beats abriendo el editor de actuación directo encima del bloque seleccionado.
- **Valor principal:** Los menús de sliders durante la actuación quedan ligeros y enfocados en interpretación; la calibración anatómica queda centralizada y persistida en la definición del personaje; y el usuario móvil y desktop comparten exactamente el mismo modelo mental y jerarquía de controles.

---

## 2. User Experience & Visual Design

### Flujos clave de usuario

1. **Rigging — Calibración Unificada de Brazos y Reglas del Rig:**
   - En desktop y móvil, dentro de **Rigging**, el usuario accede al módulo **Brazos y Pivotes** tanto desde la vista de grupos como al seleccionar piezas.
   - Selecciona el lado (**Brazo Derecho** / **Brazo Izquierdo**), ve las poses organizadas en un selector directo de todas las poses disponibles (con distintivos de tipo unificado o articulado y vista actual), prueba el ángulo real del codo mediante un slider de previsualización mientras calibra, pulsa **Colocar codo en el lienzo** para fijar el pivote visualmente, elige el **Orden en el codo** (**Antebrazo encima** / **Brazo sup. encima**) y ajusta desplazamiento `ΔX/ΔY`, escala y límites `Mín/Máx`.
   - Los parámetros constructivos de **Sombra del torso (X)**, **Sombra del cuello sigue a la cabeza**, **Pivote de cejas (Centro/Interno)** y **Recortar pupilas dentro de la esclerótica** viven exclusivamente en **Rigging** dentro de sus grupos anatómicos (**Sombras** y **Rostro**) con guardado persistente en el perfil del rig.

2. **Actuación y Ficha — Espacio Unificado sin Redundancias:**
   - La pestaña **Actuación y Ficha** abre por defecto en el sub-modo **Estudio en Vivo** (lienzo de personaje + panel limpio de **Expresiones | Posturas | IA**), junto a los sub-modos **Biblioteca y Taller** (expresiones guardadas, poses corporales, gestos animados y prueba de voz) y **Ficha Visual** (model sheet y notas IA por variante).
   - Al elegir "Editar en vivo" sobre cualquier expresión o pose de la biblioteca, el flujo cambia instantáneamente al **Estudio en Vivo** dentro de la misma pestaña, sin saltar de ruta.
   - El panel de **Expresiones** muestra únicamente interpretación: Ojos, Pupilas y Mirada X/Y, Cejas (variante, altura y ángulo), Boca (reposo / chart / fonema / escala), Lágrimas y Reacciones.
   - El panel de **Posturas** muestra únicamente actuación corporal: Encuadre/Vista, Cabeza/Giro/Torso, Pose de brazo D/I + ángulo de codo + mano, Piernas e Inercia secundaria (cabello y capa). Se eliminan de raíz sombras base, orden de codo, pivotes de cejas, recorte de pupilas y notas de catálogo.

3. **Escenas — Editor de Actuación Directo en Contexto:**
   - Al seleccionar un beat en **Escenas** y pulsar **Editar en Actuación**, la aplicación abre el editor directo sobre Escenas cargando una instantánea aislada de ese beat (respetando su ángulo, espejo horizontal y encuadre).
   - En **Desktop (`>=1024px`)**: diálogo dividido M3 de gran formato (`max-w-[1160px]`) con visor en vivo a la izquierda (vista 3/4/Frontal, espejo, zoom rápido) y controles de **Expresiones | Posturas | Ficha** a la derecha, más barra de confirmación inferior (**Cancelar**, **Guardar copia en Biblioteca**, **Guardar en Escena**).
   - En **Móvil (`375px–430px`)**: hoja superpuesta de pantalla completa con visor superior estable (`40–45 %` del alto), barra superior compacta en una fila (`Cancelar | Biblioteca | Guardar`) y barra inferior ergonómica de zona pulgar (**Lienzo | Expresiones | Posturas | Ficha**) con áreas táctiles mínimas de `44px`.

### Identidad Visual y Sistema Material Design 3 (Light & Dark)

- **Dirección estética:** Estudio de animación profesional limpio y utilitario basado en **Material Design 3**, con contraste tonal por elevación de superficies en lugar de bordes pesados o tarjetas anidadas.
- **Paleta y tokens semánticos:**
  - Superficies tonales continuas mediante `--md-sys-color-surface`, `--md-sys-color-surface-container-lowest` (lienzos y cards principales), `--md-sys-color-surface-container-low` (paneles laterales e inspectores), `--md-sys-color-surface-container` y `--md-sys-color-surface-container-high` (controles segmentados y sliders) para modos Claro y Estudio Oscuro.
  - Acentos activos sobre `--md-sys-color-primary` / `--md-sys-color-on-primary` y `--md-sys-color-secondary-container` / `--md-sys-color-on-secondary-container` para estados seleccionados sin saturar los paneles con pills innecesarias.
- **Tipografía y jerarquía:**
  - Títulos de secciones y controles principales con `Plus Jakarta Sans` (`font-display`), cuerpo y etiquetas con `DM Sans`, y métricas numéricas (grados, porcentajes de pivote, deltas `px`) en `JetBrains Mono` con `tabular-nums` para evitar saltos horizontales al arrastrar sliders.
- **Disciplina espacial Desktop y Móvil:**
  - **Cero scroll lateral y cero recorte:** Todos los botones y chips segmentados llevan `whitespace-nowrap shrink-0` con iconos compactos y etiquetas claras.
  - **Presupuesto cromático en móvil:** Los encabezados sticky no superan el `15 %` de la altura útil del viewport; el área de edición por sliders ocupa el máximo espacio posible y oculta utilidades secundarias detrás de acciones explícitas.
  - **Sliders táctiles consistentes:** Thumbs de `22px` bajo dispositivos táctiles (`pointer: coarse`), con valor numérico tabulado alineado a la derecha y reseteo rápido con un toque.

---

## 3. Key Product Decisions & Trade-Offs

- **Decisión 1 — Consolidar Actuación dentro de Actuación y Ficha (4 pestañas):**
  - *Enfoque elegido:* Convertir **Actuación y Ficha** en el hogar único de interpretación en vivo, poses guardadas, gestos animados y model sheet, liberando completamente a **Rigging** de sliders actorales.
  - *Por qué:* Reduce la barra superior a 4 destinos claros con fronteras funcionales inconfundibles (Montar -> Riggear -> Actuar/Catalogar -> Dirigir Escena) y elimina saltos incómodos entre pestañas en móvil.
  - *Alternativas descartadas:* Mantener una quinta pestaña independiente de Actuación (generaba redundancia con Taller y Ficha y sobrecargaba la navegación móvil).

- **Decisión 2 — Migrar reglas constructivas desde el estado de actuación hacia la definición del Rig:**
  - *Enfoque elegido:* Almacenar `torsoShadow` / seguimiento de sombra del cuello, pivote geométrico de cejas, recorte de pupilas y reglas de brazo (pivote hombro/codo, orden en el codo, offset del antebrazo y límites) dentro del perfil y definición del personaje en **Rigging**, conservando lectura de respaldo para proyectos ya guardados.
  - *Por qué:* Una decisión anatómica del personaje (como dónde se dobla su ceja o si el antebrazo pasa por delante del bíceps) no debería reconfigurarse en cada expresión o escena; calibrarlo una vez en Rigging garantiza consistencia en Actuación, Gestos y Escenas.
  - *Alternativas descartadas:* Dejar esas banderas mezcladas dentro del objeto de expresión por toma (obligaba a repetir ajustes técnicos y ensuciaba los paneles actorales).

- **Decisión 3 — Editor de Actuación Directo en Contexto sobre Escenas:**
  - *Enfoque elegido:* Lanzar el editor directo dentro de un modal dividido (desktop) o lámina completa (móvil) encima de Escenas, editando una copia aislada del beat con vista previa en tiempo real.
  - *Por qué:* El director de escena necesita ajustar una mirada, boca o brazo viendo exactamente el ángulo y espejo de la toma sin perder el hilo de su timeline ni alterar poses clave de Rigging (`-1`/`+1`).
  - *Alternativas descartadas:* Navegar fuera de Escenas hacia otra pestaña y depender de barras flotantes de "volver a escena".

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Diagrama de Arquitectura y Flujo de Datos

```
┌────────────────────────────────────────────────────────────────────────────┐
│                        Navegación Principal (4 Pestañas)                   │
│   [ Montaje ]      [ Rigging ]      [ Actuación y Ficha ]     [ Escenas ]  │
└────────┬────────────────┬──────────────────────┬────────────────────┬──────┘
         │                │                      │                    │
         ▼                ▼                      ▼                    ▼
┌─────────────────┐ ┌──────────────────┐ ┌───────────────────┐ ┌────────────────────┐
│  Importador PSD │ │  Estudio Rigging │ │ Actuación y Ficha │ │  Director Escenas  │
│  y Validación   │ │  (Solo Estructura)│ │ (3 Sub-vistas)    │ │  + Timeline/Audio  │
└─────────────────┘ └────────┬─────────┘ └────────┬──────────┘ └─────────┬──────────┘
                             │                    │                      │
                             ▼                    ▼                      ▼
                  ┌──────────────────┐   ┌──────────────────┐   ┌──────────────────┐
                  │ Inspector Rigging│   │  Estudio en Vivo │   │   Overlay Directo│
                  │ · Brazos/Pivotes │   │  · Expresiones   │   │   de Actuación   │
                  │   (Todas Poses)  │   │  · Posturas      │   │   sobre Escena   │
                  │ · Sombras Base   │   │  · Asistente IA  │   │   · Expresiones  │
                  │ · Reglas Rostr.  │   ├──────────────────┤   │   · Posturas     │
                  └────────┬─────────┘   │  Biblioteca y    │   │   · Ficha Beat   │
                           │             │  Ficha Visual    │   │   · Guardar/Lib. │
                           │             │  (Notas IA aquí) │   └─────────┬──────────┘
                           │             └────────┬─────────┘             │
                           ▼                      ▼                       ▼
                  ┌────────────────────────────────────────────────────────────────┐
                  │      Almacén Persistente del Personaje + Perfil + Escena       │
                  │  · RigDefinition (armRigConfig, facialRigRules, shadowConfig)  │
                  │  · RigPoseProfile (keyframes -1/0/+1, sombras base, zStack)    │
                  │  · PerformanceLibrary (expresiones, poses base, gestos)        │
                  │  · SceneTrack (beats, pose overrides, historial Undo/Redo)     │
                  └────────────────────────────────────────────────────────────────┘
```

### Modelo de Datos y Estrategia de Persistencia

- **Separación estricta entre Rig y Actuación:**
  - **Definición del Rig (`RigDefinition` y `RigPoseProfile`):** Persiste la estructura compartida del personaje:
    - Reglas por pose de brazo (`armRigConfig` con pivotes normalizados de hombro/codo, orden en el codo `forearm_over_upper` / `upper_over_forearm`, offsets del antebrazo por vista y límites angulares).
    - Reglas faciales constructivas (`facialRigRules`: modo de pivote de cejas y recorte de pupilas en esclerótica) y comportamiento de sombra (`shadowFollowNeck` + offset base de sombra de torso).
    - Notas de catálogo para el Director IA (`variantAiNotes`) editables exclusivamente desde **Ficha Visual**.
  - **Estado de Actuación (`ExpressionState` y `BodyPosePreset`):** Mantiene únicamente los valores interpretativos por toma o preset (ángulos de cabeza/cuerpo, variantes de ojos/cejas/boca/manos, pose de brazo y flexión de codo, reacciones y física secundaria). Los lectores heredados del renderizador y escenas consultan primero las reglas del Rig y hacen fallback compatible con proyectos previos guardados en almacenamiento local/exportaciones `.animstudio`.
  - **Edición aislada de Escenas (`SceneDirector`):** Mantiene una instantánea temporal del beat seleccionado (`editingBeatSnapshot`) sincronizada con su historial de deshacer/rehacer; los cambios solo se fusionan al timeline de la escena al confirmar **Guardar en Escena** (o se clonan como nuevo preset al pulsar **Guardar en Biblioteca**).

### Mapeo Interactivo y Estado por Componente

- **Selector Global y Móvil:** Controla únicamente las 4 rutas raíz (`Montaje`, `Rigging`, `Actuación y Ficha`, `Escenas`), eliminando el estado redundante de ruta separada y sincronizando automáticamente el selector desktop con la barra inferior móvil de 4 pestañas.
- **Panel Unificado de Brazos y Pivotes (Rigging):**
  - Estado activo por lado (`Right | Left`) y pose (`selectedArmPoseId`), sincronizado con la vista actual (`q3`, `fr`, `profile`, `back34`, `back0`) y un ángulo temporal de prueba del codo (`testForearmRotDeg`) que no ensucia la pose guardada del usuario.
  - Al pulsar **Colocar codo en el lienzo**, el visor de Rigging entra en modo crosshair directo sobre el sprite del brazo seleccionado, convierte el toque/clic en coordenadas normalizadas `[0..1]` y actualiza en vivo la articulación.
  - Al cambiar **Orden en el codo**, **Pivote de cejas**, **Recortar pupilas** o **Sombra del torso/cuello**, se invoca el actualizador inmutable del Rig y se persiste inmediatamente en la biblioteca de personajes sin tocar el estado actoral activo.
- **Panel Limpio de Actuación (Estudio en Vivo y Overlay de Escena):**
  - Renderiza exclusivamente los controles interpretativos filtrados según capacidades del personaje (ocultando automáticamente controles no aplicables sin mostrar secciones vacías).
  - En móvil, alterna fluidamente entre visor superior (`Lienzo`) y la bandeja activa (`Expresiones`, `Posturas`, `IA` o `Ficha`), conservando controles de vista, encuadre, parpadeo y zoom sin superar el límite de chrome sticky.
  - En el overlay de **Escenas**, el motor de vista previa aplica al lienzo del modal exactamente la misma transformación (ángulo, `flipX`, squash, cámara) del bloque en el tiempo seleccionado y expone acciones atómicas de guardado sin efectos colaterales sobre poses `-1/+1` de Rigging.
