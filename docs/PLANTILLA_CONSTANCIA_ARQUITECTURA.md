# Plantilla Oficial de Constancia Arquitectónica y Técnica — Aren Rig Studio

> **Convención de nombre para nuevos documentos:**  
> `docs/YYYY-MM-DD_constancia_<tema_corto_en_snake_case>.md`  
> *(Ejemplo: `docs/2026-12-28_constancia_arquitectura_ux_y_refactorizacion_rig.md`)*
>
> **Regla de oro al redactar:** Verificar cada archivo, símbolo, límite numérico y resultado de pruebas directamente contra el código vigente en disco. Si un dato histórico anterior no puede comprobarse en archivos actuales, marcarlo explícitamente como **`[NO VERIFICADO]`**.

---

```markdown
# Constancia Arquitectónica, UX y Snapshot Técnico — <Título del Hito o Refactorización>

- **Fecha del registro:** `YYYY-MM-DD`
- **Proyecto:** `Aren Rig Studio` (`Rig Studio 2D`)
- **Stack verificado:** React + Vite + TypeScript + Tailwind CSS (`server.ts` Express + Vite en puerto `3000`)
- **Estado técnico al cierre de este registro:**
  - `npm test` (`node --test`): **<X> / <X> pruebas aprobadas**
  - `npm run lint` (`tsc --noEmit`): **OK (0 errores)**
  - `npm run build` (`vite build`): **OK**
- **Referencia previa enlazada:** [`<documento_anterior.md>`](./<documento_anterior.md>)

---

## 1. Propósito del Documento y Filosofía de Diseño

Resumen breve de qué ciclo de trabajo abarca esta constancia y qué problema de fondo resuelve para el usuario final (artista/rigger/animador).

### 1.1 Principios rectores (sin caprichos ni parches ad-hoc)

1. **<Principio 1>:** Explicación clara de por qué se diseñó así y qué se evita.
2. **<Principio 2>:** Reglas geométricas o de UX que reemplazan valores hardcodeados.
3. **<Principio 3>:** Separación de responsabilidades (ej. Calibración en *Estudio* vs Actuación en *Escenas*).

---

## 2. Estándares de Industria Adoptados y Validación

| Decisión en Aren Rig Studio | Referencia en la Industria | Cómo se materializa en código |
| :--- | :--- | :--- |
| **<Decisión técnica o de UX>** | **Spine 2D / Live2D Cubism / Toon Boom Harmony / Krita** | `<archivo.ts>` + `<símbolo>` + regla exacta |

---

## 3. Registro de Decisiones y Snapshot Técnico por Bloque de Trabajo

### Bloque I · <Nombre del Primer Bloque o Cambio>

**Problema que resolvía:** Qué fallaba o qué fricción existía antes en el flujo real de rigging/montaje/escenas.

**Implementación verificada (`src/<ruta_1>`, `src/<ruta_2>`):**
- **<Regla o fórmula 1>:** Detalle técnico exacto (nombres de funciones, propiedades, rangos, pivotes).
- **<Regla o fórmula 2>:** Condiciones de borde, fallbacks y compatibilidad.

*(Repetir `Bloque II`, `Bloque III`, etc., ordenando de lo previo/contextual hacia la refactorización principal).*

---

## 4. Mapa de Archivos Clave de la Arquitectura Vigente

| Módulo | Responsabilidad Principal |
| :--- | :--- |
| `src/...` | Descripción concisa de qué gobierna tras estos cambios. |

---

## 5. Invariantes Críticas para Futuras Sesiones

1. **No <romper invariante 1>:** Explicación corta del riesgo si se revierte o modifica mal.
2. **Siempre <respetar contrato 2>:** Qué módulos deben mantenerse sincronizados.

---

## 6. Pendientes Conocidos / Siguientes Pasos Naturales

1. **<Pendiente o QA en vivo>:** Qué falta probar visualmente o iterar después.
2. **<Observación técnica abierta>:** Limitaciones conocidas documentadas con honestidad.
```

---

## Checklist rápido antes de cerrar una nueva constancia

1. Guardar el archivo bajo `/docs/YYYY-MM-DD_constancia_<tema>.md`.
2. Añadir la entrada correspondiente en [`docs/README.md`](./README.md) bajo **Cierre técnico actual**.
3. Ejecutar `npm test`, `npm run lint` (`tsc --noEmit`) y `npm run build` (`vite build`) y anotar los resultados reales obtenidos.
