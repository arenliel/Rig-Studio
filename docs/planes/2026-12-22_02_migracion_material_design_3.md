# Migración Estética a Material Design 3 (Dark Studio + Modo Claro)

Adopción integral del lenguaje visual **Material Design 3 (M3)** sobre la plataforma existente mediante tokens tonales nativos en Tailwind CSS, ofreciendo **Dark Studio** por defecto para juzgar colores reales del personaje con precisión y soporte completo para **Modo Claro** con cambio instantáneo desde la barra superior.

---

## Decisiones Confirmadas y Alcance

> [!IMPORTANT]
> Todas las decisiones clave de diseño quedaron confirmadas en la fase de alineación:
> 1. **Tokens M3 nativos sobre Tailwind CSS** (sin añadir Web Components externos ni romper la reactividad actual).
> 2. **Acento principal Azul Estudio neutro** (contraste técnico limpio sin teñir la lectura cromática del personaje).
> 3. **Dark Studio por defecto con selector rápido en la barra superior** (persistente entre sesiones y sincronizado antes del primer pintado para evitar parpadeos).
> 4. **Densidad visual M3 Compacta** (jerarquía tonal y geometría Material 3 con espaciado optimizado para maximizar el lienzo).

---

## 1. Visión General y Valor

- **Qué resuelve**: Sustituye estilos oscuros fijos dispersos por un sistema unificado de roles tonales M3 (`surface`, `surface-container-*`, `primary`, `secondary-container`, `outline-variant`) compatible con tema oscuro y tema claro, manteniendo el contraste WCAG AA en todos los paneles, inspectores, modales y lienzos.
- **Público objetivo**: Riggers y animadores 2D que trabajan sesiones prolongadas ajustando giros, capas Z, actuación vocal y escenas, alternando entre ambiente de estudio oscuro o iluminación de oficina clara según su entorno.
- **Beneficio clave**: Menor fatiga visual gracias a separación por tonos de superficie (reduciendo ruido de bordes pesados), controles M3 claros (*Segmented Buttons*, indicadores de pestaña activa, sliders de precisión, diálogos elevados) y preservación del área de dibujo sin desperdicio de espacio.

---

## 2. Experiencia de Usuario y Diseño Visual

### Flujos Principales
1. **Cambio de Tema sin Fricción**: El usuario abre la aplicación en **Dark Studio** por defecto; en la zona derecha de la barra superior (y en el menú compacto móvil) pulsa el botón de tema (Sol/Luna) para alternar instantáneamente entre **Dark Studio** y **Modo Claro**, guardando la preferencia localmente.
2. **Navegación M3 por Secciones**: En escritorio las cuatro secciones principales (**Montaje**, **Estudio**, **Actuación y Ficha**, **Escenas**) muestran un indicador inferior activo estilo M3 *Primary Tabs*; en móvil la barra inferior sigue el patrón M3 *Navigation Bar* con píldora tonal activa en el icono seleccionado.
3. **Trabajo en Lienzo vs. Controles**: El escenario del personaje conserva un fondo neutro adaptado al tema (tablero cuadriculado sutil oscuro en Dark Studio o gris papel neutro en Modo Claro) y los lienzos exportables (Turnaround PNG / Ficha completa PNG) permanecen intactos sobre papel blanco de producción.

### Identidad Visual y Sistema de Tokens Material Design 3

- **Dirección Estética**: **Material 3 Dark Studio (Compacto)** — neutro, técnico y táctil. Evita gradientes decorativos, brillo neón o tintes saturados en los fondos para no alterar la percepción de piel, sombras e iluminación del rig.
- **Paleta de Color por Roles M3 (60-30-10)**:
  - **Dark Studio (por defecto)**:
    - `--md-sys-color-surface`: `#0F141C` (60% fondo base carbón neutro)
    - `--md-sys-color-surface-container-low`: `#151B24` (paneles laterales y barras)
    - `--md-sys-color-surface-container`: `#1B222E` (tarjetas y bloques inspectores)
    - `--md-sys-color-surface-container-high`: `#232B39` (controles elevados, popovers)
    - `--md-sys-color-surface-container-highest`: `#2C3647` (hover intenso, pistas de slider)
    - `--md-sys-color-primary` / `--on-primary`: `#7EB6FF` / `#002F65` (CTA principal y estado activo)
    - `--md-sys-color-secondary-container` / `--on-secondary-container`: `#263B57` / `#D6E4FF` (botones segmentados activos y estado seleccionado)
    - `--md-sys-color-on-surface` / `--on-surface-variant`: `#E6EBF2` / `#9BA6B8`
    - `--md-sys-color-outline-variant`: `#2E3746` (divisores sutiles de 1 px)
  - **Modo Claro**:
    - `--md-sys-color-surface`: `#F7F9FC` (papel técnico limpio sin deslumbramiento)
    - `--md-sys-color-surface-container-low`: `#F0F4F9` (inspectores y barras laterales)
    - `--md-sys-color-surface-container`: `#E8EEF6` (contenedores y tarjetas)
    - `--md-sys-color-surface-container-high`: `#DFE7F2` (menús y modales)
    - `--md-sys-color-surface-container-highest`: `#D5DFEC` (estados activos secundarios)
    - `--md-sys-color-primary` / `--on-primary`: `#1D63B8` / `#FFFFFF`
    - `--md-sys-color-secondary-container` / `--on-secondary-container`: `#D4E4FA` / `#0D2C54`
    - `--md-sys-color-on-surface` / `--on-surface-variant`: `#181E27` / `#4D586B`
    - `--md-sys-color-outline-variant`: `#CFD8E6`
  - **Semántica Compartida**: Éxito (`#22C55E` / `#15803D`), Aviso (`#F59E0B` / `#B45309`) y Error (`#EF4444` / `#B91C1C`), siempre acompañados de texto o icono explícito.
- **Tipografía y Jerarquía**:
  - Se conserva la triada actual **Plus Jakarta Sans** (títulos de sección y barra superior), **DM Sans** (controles e inspectores) y **JetBrains Mono** (`tabular-nums` en coordenadas, fotogramas, escalas y códigos HEX).
  - Compensación óptica en modo oscuro y cero encabezados con prefijos tipo código ni texto fantasma decorativo.
- **Componentes y Geometría M3 Compacta**:
  - Escala de radios controlada (`8px` en inputs/chips interactivos, `12px` en tarjetas e inspectores, `16px` en diálogos modales, `999px` en controles segmentados y barra móvil M3).
  - Separación por contraste tonal entre `surface` y `surface-container` usando una sola elevación por pantalla, evitando «tarjetas dentro de tarjetas».
  - **Zero-Pill Metadata**: los metadatos estáticos (dimensiones, recuentos, categorías) permanecen como texto limpio separado por `·` sin cápsulas decorativas.
  - **Sliders M3 Compactos**: riel activo con acento `--md-sys-color-primary`, indicador circular nítido con halo en hover/focus y objetivo táctil ampliado en pantallas móviles.
- **Microinteracciones y Movimiento**: Transiciones suaves de color/estado $\le 200\text{ms}$ basadas únicamente en `opacity` y `transform`, manteniendo los visores y controles con disponibilidad inmediata.

---

## 3. Decisiones de Producto y Trade-offs

- **Migración mediante tokens CSS semánticos + variante de tema en lugar de sobrescrituras forzadas**:
  - *Enfoque*: Se declara soporte explícito de variante oscura sobre el HTML raíz y se mapean utilidades de superficie/texto/borde directamente a variables M3 (`--md-sys-color-*`).
  - *Por qué*: Evita roturas de contraste «split-brain» (texto blanco sobre tarjeta blanca o viceversa) cuando el usuario cambia a Modo Claro y mantiene legible cada botón primario sin hacks con `!important`.
  - *Alternativa descartada*: Invertir colores vía filtros CSS o reglas globales de emergencia, que arruinaría la fidelidad cromática del personaje en el canvas.
- **Densidad M3 Compacta en vez de espaciado M3 móvil estándar**:
  - *Enfoque*: Conservar alturas compactas en barras (`52–56px`), filas del timeline (`36–40px`) e inspectores laterales (`260–340px`), aplicando la estética M3 en tonos, radios y estados de enfoque.
  - *Por qué*: En una app de animación 2D el lienzo y las pistas temporales necesitan el máximo espacio útil en pantalla de 1440 px.
- **Entrega progresiva por capas con paridad visual garantizada**:
  - *Enfoque*: Primero la base de tokens + barra superior + selector de tema + controles compartidos; después **Estudio** y **Montaje**; finalmente **Actuación y Ficha** y **Escenas** junto con sus diálogos modales.
  - *Por qué*: Garantiza que ninguna vista quede a mitad de camino en Modo Claro antes de dar por terminada la migración.

---

## 4. Arquitectura Técnica y Estrategia de Datos

```
┌──────────────────────────────────────────────────────────────────────┐
│                     CAPA DE TEMA Y TOKENS M3                         │
│  · Variables CSS (--md-sys-color-*) en :root (Claro) y .dark (Oscuro)│
│  · Script/hook de inicialización (Dark Studio por defecto)           │
│  · Preferencia persistida en almacenamiento local                    │
└───────────────────────────────┬──────────────────────────────────────┘
                                │ propaga clase .dark y tokens semánticos
┌───────────────────────────────▼──────────────────────────────────────┐
│                CARCASA PRINCIPAL Y NAVEGACIÓN M3                     │
│  · Barra superior 3 zonas + selector rápido Dark Studio / Modo Claro │
│  · Pestañas M3 escritorio + Navigation Bar M3 móvil                  │
│  · Menú de personajes y diálogos modales con superficie M3 High      │
└───────┬───────────────────┬─────────────────────┬────────────────────┘
        │                   │                     │
┌───────▼────────┐  ┌───────▼────────┐  ┌─────────▼──────────┐
│  MONTAJE (.PSD)│  │    ESTUDIO     │  │ ACTUACIÓN Y FICHA  │
│  · Auditoría   │  │ · Capas/Grupos │  │ · Biblioteca       │
│  · Mapeo slots │  │ · Lienzo rig   │  │ · Probar hablando  │
│  · Reglas Z    │  │ · Inspector    │  │ · Ficha (UI M3 +   │
└────────────────┘  │ · Barra móvil  │  │   PNG papel blanco)│
                    └────────────────┘  └────────────────────┘
                                │
                    ┌───────────▼──────────┐
                    │       ESCENAS        │
                    │ · Director IA/Local  │
                    │ · Timeline compacto  │
                    │ · Inspector de beats │
                    └──────────────────────┘
```

### Modelo de Estado y Mapeo Interactivo
- **Estado de Tema (`themeMode`: `'dark' | 'light'`)**:
  - Se lee al arrancar desde almacenamiento local (valor por defecto `'dark'`, correspondiente a **Dark Studio**).
  - Al pulsar el botón de tema en la barra superior (o en el menú móvil), se actualiza el estado React, se aplica o retira la clase oscura en el elemento raíz del documento y se persiste la elección.
- **Compatibilidad de Canvas y Fondos de Escenario**:
  - El renderizado de capas del rig sigue siendo 100% transparente y agnóstico al tema; solo el patrón cuadriculado de respaldo en pantalla se adapta por CSS según si está activo Dark Studio o Modo Claro.
  - Los exportadores de imágenes (**Turnaround PNG** y **Ficha completa PNG**) mantienen sus estilos explícitos en blanco de estudio sin verse afectados por el tema activo de la interfaz.
- **Verificación Post-Migración**:
  - Revisión de contraste en ambos temas (**Dark Studio** y **Modo Claro**) a través de las cuatro secciones principales, modales de capas/brazos/proyecto y vista móvil, además de compilación y suite completa de pruebas sin regresiones.
