# Dirección Expresiva Unificada y Entropía Creativa para Rigs Modulares

Plan integral para conectar todas las variantes dibujadas del personaje (bocas morfológicas, ojos cerrados/abiertos, pupilas y dirección de mirada, cejas, lágrimas y reacciones) con el motor de escenas y el Director IA, añadiendo notas editables en Estudio y variación equilibrada guiada por subtexto.

---

## Decisiones Confirmadas y Alcance

> [!IMPORTANT]
> Todas las decisiones clave de producto quedaron confirmadas antes de diseñar esta arquitectura. Durante la implementación no se introducirán cambios que rompan la compatibilidad con rigs existentes ni con escenas guardadas.

- **Nivel de entropía y variedad actoral (Confirmado)**: **Equilibrada según subtexto y evitando repetir** — la IA aprovechará el abanico real de variantes del rig sin caer siempre en `Smirk`, rotando opciones compatibles cuando el tono dramático lo pida y evitando repetir la misma combinación en beats consecutivos innecesariamente, pero sin forzar cambios caóticos si una línea exige continuidad.
- **Variantes nuevas o con nombres abstractos (Confirmado)**: **Inferencia por nombre más nota editable en Estudio** — el sistema inferirá usos desde los tokens del nombre de carpeta/capa y ofrecerá un campo ligero en Estudio donde podrás escribir una breve descripción actoral por variante (bocas, ojos, cejas o moods), que viajará directamente en el contexto de la IA.
- **Pupilas y dirección de mirada (Confirmado)**: **Mirada dinámica con contacto a cámara en momentos clave** — el Director IA podrá controlar desplazamiento de pupilas (`gx`, `gy`) y tipo de pupila (`pupR`, `pupL`) por beat para desvío, duda, mirada pensativa o contacto directo a cámara `(0, 0)` en remates y frases clave.
- **Ojos cerrados y lágrimas (Confirmado)**: **Usarlos según contexto en beats y parpadeos expresivos** — diferenciación explícita entre `Tightly-Closed` / `Tight-Closed`, `Softly-Closed` y `Closed`, junto con niveles de lágrima (`none`, `small`, `big`), aplicables tanto dentro de los beats de actuación como en la selección de acentos de parpadeo.

---

## 1. Visión General y Concepto Central

- **Qué resuelve**: Hoy existe una desconexión entre la riqueza visual que dibujas en tus rigs modulares y lo que realmente llega a la pantalla al dirigir con IA. Un fallback heredado forzaba los gestos de enojo, tensión o tristeza hacia `Smirk` cuando el rig usaba el estándar morfológico (`Smirk`, `Neutral`, `Downward`, `Wide-open`, `teeth`), mientras que canales completos —como la mirada de pupilas (`gx`, `gy`), el selector de pupilas (`pupR`, `pupL`), las lágrimas (`small`, `big`) y las reacciones— ni siquiera formaban parte del esquema de dirección de escenas de la IA.
- **Principio de diseño ("Morfología primero, no emoción única")**: Ninguna variante dibujada queda atada a una sola emoción. Una boca `Wide-open` puede servir para furia explosiva, asombro o risa; `Downward` sirve para asco, tristeza contenida o un gesto neutro/resignado tipo *"okay"*; `Softly-Closed` transmite alivio o melancolía serena frente a la tensión física de `Tight-Closed`.
- **Valor para el creador**: Cualquier capa o iteración nueva que añadas a tu archivo PSD (más bocas, más párpados, más cejas o nuevas pupilas) pasa a estar inmediatamente disponible, entendida y combinada por la IA en función del subtexto del diálogo, con posibilidad de afinar su propósito desde Estudio en segundos.

---

## 2. Experiencia de Usuario y Flujo Visual

### Flujos Principales

1. **Anotación opcional de variantes en Estudio**:
   - Dentro del panel de **Expresión y Rasgos** en Estudio, junto a cada selector activo (Mouth Charts, Bocas de Reposo, Estados de Ojos y Cejas), el creador dispone de un control discreto para redactar o editar la **nota de uso para la IA** de la variante seleccionada (por ejemplo: *"boca apretada para sarcasmo o incomodidad"* o *"párpado caído para tono cansado/irónico"*).
   - Si no se escribe ninguna nota manual, la interfaz muestra en texto tenue la **inferencia automática morfológica** que recibirá la IA para esa variante, permitiendo validar en el momento cómo la interpreta el sistema sin añadir ruido visual ni tarjetas anidadas.

2. **Dirección de escena con todos los canales expresivos**:
   - Al generar o refinar una escena con IA (o al usar el autodirector local), cada *beat* puede combinar libremente:
     - Forma de boca hablada (`mouthChart`) y boca en pausa (`restMouth`) coherentes entre sí.
     - Ojos por lado (`eyeR`, `eyeL`), tipo de pupila (`pupR`, `pupL`) y vector de mirada (`gx`, `gy`) dentro de sus rangos calibrados.
     - Cejas por lado (`browR`, `browL`) más sus 4 ejes continuos de altura e inclinación (`browRy`, `browLy`, `browRr`, `browLr`).
     - Lágrimas (`tears`: `none`, `small`, `big`) y reacciones (`blush`, `foreheadShadow`, `sweatDrop`, `angerVein`).
   - En los marcadores de parpadeo (`blink`), el director puede elegir una variante cerrada acorde al beat (`Closed`, `Softly-Closed` o `Tight-Closed`) o dejar que el evaluador elija la más coherente con el estado emocional del *beat* activo.

3. **Inspección y ajuste fino en la línea de tiempo del Director de Escenas**:
   - El inspector del *Gesture Beat* seleccionado expone de forma clara y compacta los overrides aplicados por la IA (boca hablada, boca en pausa, ojos, pupilas/mirada, cejas, lágrimas y reacciones) con controles de un solo nivel, separadores sutiles y cifras numéricas tabulares (`tabular-nums`) para grados y píxeles.
   - Al hacer clic en un acento `blink`, el usuario puede ajustar si ese parpadeo usa estilo neutro, suave o apretado según los estados cerrados presentes en el rig.

### Identidad Visual y Contención

- Mantiene la estética técnica oscura del estudio (superficies planas de contraste moderado, bordes de `1px` sin tarjetas dentro de tarjetas, tipografía limpia sin rótulos tipo cápsula para metadatos estáticos y etiquetas humanas directas como *"Nota para IA"* o *"Estilo de parpadeo"*).
- Sin contadores artificiales, sin indicadores decorativos y sin sobrecargar los controles existentes cuando el usuario no necesita editar notas personalizadas.

---

## 3. Decisiones Clave de Producto y Compromisos

| Decisión | Enfoque Elegido | Por Qué | Alternativa Descartada |
| --- | --- | --- | --- |
| **Resolución de `mouthChart`, ojos, cejas y bocas en reposo** | Normalización insensible a mayúsculas, guiones y espacios + mapeo semántico morfológico en lugar del fallback literal a `Smirk` | Evita que `Wide-open`, `Wide Open`, `teeth` o `Tightly-Closed` colapsen a valores por defecto incorrectos; preserva compatibilidad con gestos predefinidos antiguos | Reescribir a la fuerza todos los gestos legacy en almacenamiento local del usuario, lo que rompería escenas ya guardadas |
| **Entropía y aprovechamiento de variantes** | Índice de cobertura y diversidad por contexto + regla anti-repetición equilibrada | Logra que la IA use todas las variantes reales del rig cuando aportan matiz dramático, sin volver errática o sobreactuada una escena tranquila | Aleatorización pura por *beat* (rompería la continuidad emocional) o dejar los overrides sin guía explícita (volvería al sesgo hacia una sola boca) |
| **Comprensión de variantes personalizadas** | Inferencia morfológica por tokens ampliada (cubre boca, ojos abiertos/cerrados y cejas) + diccionario opcional de notas editables guardado en la definición del personaje | Cero latencia adicional al importar, control total del artista sobre nombres abstractos y persistencia portable junto al rig | Llamar visión multimodal por cada capa en la importación (costoso, lento y difícil de corregir manualmente si la IA malinterpreta un estilo) |
| **Parpadeos expresivos (`blink`)** | Propiedad opcional `blinkEyeState` en acentos + resolución contextual automática desde el *beat* cuando no se especifica | Da control explícito al Director IA y al usuario para usar `Softly-Closed` o `Tight-Closed` en momentos clave, manteniendo los parpadeos antiguos intactos | Reemplazar todos los `blink` por un único dibujo `Closed` fijo (desperdiciaría las variantes cerradas dibujadas) |

---

## 4. Arquitectura Técnica y Estrategia de Datos

### Flujo Unificado de Capacidades, Entropía y Evaluación

```
┌───────────────────────────────────────────────────────────────────────────┐
│  ESTUDIO & DEFINICIÓN DEL PERSONAJE                                       │
│  • Descubrimiento de variantes reales (bocas, ojos, pupilas, cejas, etc.) │
│  • Inferencia morfológica automática + Notas editables por variante       │
└─────────────────────────────────────┬─────────────────────────────────────┘
                                      │
                                      ▼
┌───────────────────────────────────────────────────────────────────────────┐
│  PAQUETE DE CONTEXTO IA & POLÍTICA DE ENTROPÍA EQUILIBRADA                │
│  • Catálogo de gestos pre-resuelto al rig real (sin nombres legacy rotos) │
│  • Mapa morfológico completo: bocas, restingMouths, ojos abiertos y       │
│    cerrados (Tight/Softly/Closed), cejas, pupilas (gx/gy/tipo), lágrimas  │
│  • Reglas de rotación equilibrada y uso explícito de overrides por beat   │
└─────────────────────────────────────┬─────────────────────────────────────┘
                                      │
                                      ▼
┌───────────────────────────────────────────────────────────────────────────┐
│  DIRECTOR IA (SERVIDOR) & NORMALIZACIÓN DE ESQUEMA                        │
│  • Esquema JSON con overrides de boca, ojos, pupilas/mirada, cejas,       │
│    lágrimas, reacciones y blinkEyeState en acentos                        │
│  • Normalización tolerante (guiones/mayúsculas/espacios) al rig activo    │
└─────────────────────────────────────┬─────────────────────────────────────┘
                                      │
                                      ▼
┌───────────────────────────────────────────────────────────────────────────┐
│  EVALUADOR DE ESCENA Y RENDERIZADO EN TIEMPO REAL                         │
│  • Resolución semántica sin sesgo hacia Smirk                             │
│  • Mezcla continua/discreta de mirada (gx/gy), tipo de pupila y lágrimas  │
│  • Parpadeos expresivos sensibles al beat activo y al render PSD          │
└───────────────────────────────────────────────────────────────────────────┘
```

### Modelo de Datos y Contrato de Capacidades

- **Notas semánticas del personaje**: La definición del rig incorpora un mapa opcional de notas actorales indexado por categoría y clave normalizada de variante (`mouthCharts`, `restingMouths`, `eyeStates`, `browStates`). Cada nota coexiste con la descripción inferida automáticamente y se prioriza cuando está presente.
- **Capacidades descubiertas ampliadas**: Además de `mouthCharts`, `restingMouths`, `eyeStates`, `closedEyeStates`, `browStates` y `reactions`, el detector del rig expone qué variantes de pupila existen realmente (`Pupils`, `Thin-Pupils`, `Thin-Pupils-2`) y si el rig posee capas de lágrimas (`hasSmallTears`, `hasBigTears`), evitando que la IA proponga recursos inexistentes.
- **Esquema completo de `GestureBeat.overrides` y `accents`**:
  - Se añaden al esquema compartido cliente/servidor los campos `gx` y `gy` (mirada horizontal y vertical acotada a rangos seguros de recorte dentro de la esclerótica), `pupR` y `pupL` (enumerados contra las pupilas detectadas en el rig más `'auto'`), `tears` (`'none' | 'small' | 'big'` filtrado según capacidades) y `reactions` (banderas booleanas filtradas contra `reactions` disponibles).
  - En los acentos de tipo `blink`, se añade el campo opcional `blinkEyeState` validado contra `closedEyeStates` del rig.
  - En la normalización de resultados de IA se unifica una búsqueda tolerante por token normalizado (ignorando guiones, espacios y mayúsculas) para `mouthChart`, `restMouth`, `eyeR`, `eyeL`, `browR`, `browL` y `blinkEyeState`.

### Motor Semántico, Entropía Equilibrada y Resolución en Runtime

1. **Corrección del evaluador de bocas y resolución tolerante**:
   - Se elimina el retorno forzado a `'Smirk'` cuando un gesto base pide `'Angry'`, `'Clenched'` o `'Disgust'`. En su lugar, la resolución primero intenta coincidencia normalizada en `caps.mouthCharts` (por ejemplo `'Wide-Open'` ↔ `'Wide-open'`, `'Teeth'` ↔ `'teeth'`) y, si no existe, selecciona el chart morfológicamente compatible mediante prioridad semántica (`Angry` → `Wide-open` / `teeth`; `Clenched` → `teeth`; `Disgust` → `Downward`; fallback neutro a `Neutral` o al primer chart disponible).
   - La misma normalización tolerante se aplica al resolver ojos (`Wide-Open` vs `Wide Open`, `Tightly-Closed` vs `Tight-Closed`), cejas y bocas de reposo.

2. **Capa de entropía y cobertura morfológica para todos los rasgos**:
   - Ampliación de perfiles morfológicos para cubrir explícitamente:
     - **Tu estándar base de bocas**: `Smirk`, `Neutral`, `Downward`, `Wide-open`, `teeth`, además de sinónimos para futuras bocas dibujadas (ej. `Mutter`, `Whistle`, `Open-O`, `Grin`, `Scream`, `Flat`, `Pout`).
     - **Ojos abiertos y cerrados**: distinción clara entre `Tight-Closed` / `Tightly-Closed` (tensión, esfuerzo, grito, risa intensa, cringe), `Softly-Closed` (calma, suspiro, tristeza serena, alivio, ternura) y `Closed` (parpadeo neutro, pausa, cansancio, indiferencia).
     - **Cejas (`browStates`)**: perfiles morfológicos propios para `Neutral`, `Raised`, `Upward`, `Downward`, `Furrowed`, `Furrowed-Frown` y variantes futuras.
     - **Pupilas (`gx`, `gy`, `pupR`, `pupL`)**: guía explícita de mirada a cámara `(0, 0)` para conexión directa/remates, desvío lateral para sospecha/incomodidad/evasión, arriba-diagonal para recordar o pensar, y pupilas delgadas (`Thin-Pupils`, `Thin-Pupils-2`) para shock, rabia fría o tensión extrema.
     - **Lágrimas y reacciones**: cuándo usar `small` (contención, emoción sutil, risa fuerte, frustración contenida) frente a `big` (llanto, drama, shock cómico o tristeza abierta) y cómo combinarlas con `blush`, `foreheadShadow`, `sweatDrop` y `angerVein`.
   - **Pre-resolución en el catálogo**: Antes de enviar `gestureCatalog` a la IA, `defaultMouthChart`, `defaultRestMouth` y los ojos/cejas por defecto de cada gesto se traducen a los nombres reales del rig activo, evitando que el modelo vea etiquetas legacy inexistentes.
   - **Instrucción de entropía equilibrada en el Director IA**: Se instruye al modelo a actuar como director que explora de forma intencional las variantes disponibles en `rigCapabilities` —sin encerrar formas neutras en una sola emoción, evitando repetir exactamente la misma combinación de boca/ojos/mirada en beats consecutivos cuando hay alternativas válidas en el rig, y utilizando `overrides` explícitos de boca, ojos, cejas, mirada, lágrimas y reacciones cuando el subtexto del diálogo lo justifique.
   - **Paridad en el autodirector local (sin IA)**: El generador heurístico basado en transcripción también aplica esta rotación equilibrada entre variantes compatibles, asigna direcciones de mirada (`gx`/`gy`), lágrimas cuando el texto muestra tristeza/emoción fuerte o súplica, y selecciona parpadeos suaves/apretados según el contexto del beat activo.

3. **Evaluación en tiempo real e interpolación**:
   - El evaluador de escena interpola suavemente `gx` y `gy` entre *beats* (respetando la cadencia de ojos cuando la animación es limitada), aplica `pupR`, `pupL`, `tears` y `reactions` desde los overrides efectivos, y evalúa los acentos `blink` seleccionando `blinkEyeState` si está definido o eligiendo `Softly-Closed` / `Tight-Closed` / `Closed` en función del estado emocional y dinámico del *beat* en curso.

### Mapa de Interacciones de Componentes

- **Panel de Expresión en Estudio**: Al editar la nota de cualquier variante, actualiza el diccionario de notas en la definición del personaje activo y persiste automáticamente junto con el perfil del rig; el botón de restablecer nota limpia la anotación manual para volver a la inferencia automática.
- **Inspector de Beat en Director de Escenas**: Controles funcionales vinculados al *beat* seleccionado para cambiar `mouthChart`, `restMouth`, `eyeR/L`, `pupR/L`, deslizador/selector de mirada `gx/gy`, `tears` y `reactions`, con recálculo instantáneo de vista previa.
- **Inspector de Acentos de Parpadeo**: Selector contextual para `blinkEyeState` cuando el rig tiene múltiples estados cerrados, reflejado inmediatamente al reproducir o previsualizar sobre el fotograma del parpadeo.
- **Solicitud de Dirección IA**: Empaqueta las notas editables del usuario, las capacidades reales descubiertas y el catálogo pre-resuelto al rig, valida y normaliza la respuesta del servidor y permite previsualizar y aplicar todos los nuevos canales de un clic.
