Aquí tienes la especificación técnica organizada en una **tabla maestra de rigging 2D** con la jerarquía de padres/hijos, la ubicación exacta de los pivotes y el comportamiento esperado en **Yaw** (giro horizontal) y **Pitch** (inclinación vertical) tanto para vista **Frontal** como **3/4**.

### Jerarquía recomendada (Parent → Child)

Antes de la tabla, así debe armarse el árbol de capas para que el movimiento se propague de forma natural sin que nada se despegue:

* **Torso** *(Raíz superior del busto)*

  * **Sombra de torso** *(Hija / recortada con máscara al Torso)*
  * **Brazo cercano / derecho** *(Hijo del Torso)*
  * **Brazo lejano / izquierdo** *(Hijo del Torso)*
  * **Cuello** *(Hijo del Torso)*

    * **Sombra de cuello** *(Hija / recortada con máscara al Cuello)*
    * **Cabeza base** *(Hija del Cuello)*

      * **Cabello de atrás** *(Hijo de Cabeza base, en orden Z detrás del cuello/cráneo)*
      * **Orejas** *(Hijas de Cabeza base)*
      * **Cabello del medio** *(Hijo de Cabeza base)*
      * **Grupo Facial (Ojos, Cejas, Nariz, Boca, Rasgos como lunar)** *(Hijos de Cabeza base)*
      * **Cabello frontal** *(Hijo de Cabeza base, en orden Z al frente)*

\---

### Tabla de Especificaciones: Pivotes, Yaw y Pitch (Frontal y 3/4)

> \*\*Convención de referencia:\*\* \*\*Yaw +1\*\* = gira hacia la \*\*derecha de la pantalla\*\* (izquierda anatómica del personaje). \*\*Pitch -1\*\* = inclina hacia \*\*adelante/abajo\*\* (barbilla/pecho hacia el espectador). \*\*Pitch +1\*\* = inclina hacia \*\*atrás/arriba\*\*.

|Capa / Elemento|Padre / Hijos|Pivote ideal|**Yaw** (Giro horizontal) — *Frontal vs. 3/4*|**Pitch** (Inclinación vertical) — *Frontal vs. 3/4*|
|-|-|-|-|-|
|**Torso**|**Padre:** Raíz / Cadera<br>**Hijos:** Sombra torso, Brazos, Cuello|Base inferior central (cintura). *En Yaw, desplazar ancla de compresión al lado opuesto al giro.*|**Frontal / 3/4:** Compresión leve en X (`scale X`) + traslación corta en X hacia el giro. La línea central del pecho viaja más lejos que los bordes.|**Pitch -1:** Compresión en Y + leve bajada; hombros se cierran muy sutilmente.<br>**Pitch +1:** Se abre arriba, pecho sube y se estrecha ligeramente en X arriba.|
|**Sombra de torso**|**Padre:** Torso *(en máscara)*<br>**Hijos:** Ninguno|Mismo eje base del Torso|**Frontal / 3/4:** Desplazamiento en X **opuesto o más lento** que el giro, envolviendo la curvatura del cilindro sin salirse del borde.|**Pitch -1:** Sube o se expande un poco en la parte alta (menos luz frontal).<br>**Pitch +1:** Baja o se recoge hacia la cintura (el pecho recibe más luz).|
|**Brazos (Cercano y Lejano)**|**Padre:** Torso<br>**Hijos:** Antebrazo/mano (si aplica)|En la articulación del **hombro**|**Frontal:** El que avanza se monta un poco sobre el torso; el que retrocede se oculta detrás.<br>**3/4:** **Paralaje activo** — el cercano viaja hacia el lado del giro y se ensancha ligeramente; el lejano va al lado contrario y se comprime/oculta.|**Pitch -1:** Heredan la caída y rotan muy poco hacia adelante/abajo por gravedad.<br>**Pitch +1:** Suben con el pecho, pero se atrasan ligeramente en rotación para no quedar rígidos como tablas.|
|**Cuello**|**Padre:** Torso<br>**Hijos:** Sombra cuello, Cabeza base|Base central del cuello (unión con clavículas)|**Frontal / 3/4:** Desplazamiento horizontal **muy corto** hacia el giro (menor que la cabeza) para mantener el anclaje al torso.|**Pitch -1:** Se **acorta en Y** (se mete/comprime entre torso y barbilla).<br>**Pitch +1:** Se **expone/estira en Y**, mostrando más superficie frontal bajo la mandíbula.|
|**Sombra de cuello**|**Padre:** Cuello *(en máscara)*<br>**Hijos:** Ninguno|Mismo eje base del Cuello (o parte superior bajo la barbilla)|**Frontal / 3/4:** Se corre sutilmente en X siguiendo la proyección de la mandíbula (acompaña el giro de la cabeza).|**Pitch -1:** Baja y **se agranda/cubre más** el cuello (la barbilla tapa la luz).<br>**Pitch +1:** Sube o se encoge hacia la línea de la mandíbula, iluminando el cuello.|
|**Cabeza base**|**Padre:** Cuello<br>**Hijos:** Cabello atrás/medio/frente, Orejas, Grupo Facial|Base central del cráneo (unión con el cuello)|**Frontal / 3/4:** Traslación mínima en X + `scale X` muy suave o *skew* mínimo (mantiene su silueta redondeada sin aplastarse).|**Pitch -1:** Baja en Y + ligero escorzo vertical; la frente gana protagonismo.<br>**Pitch +1:** Sube en Y; la barbilla y la parte inferior de la mandíbula ganan protagonismo.|
|**Orejas**|**Padre:** Cabeza base<br>**Hijos:** Ninguno|Borde interno donde se unen al cráneo|**Frontal / 3/4:** La oreja del lado opuesto al giro (en pantalla) se aleja un poco de los ojos (abre mejilla) y se mantiene igual o apenas más ancha; la del lado del giro se oculta o se acerca al borde.|**Pitch -1:** Se desplazan **ligeramente hacia arriba** en relación con los ojos/boca.<br>**Pitch +1:** Se desplazan **ligeramente hacia abajo** en relación con los ojos/boca.|
|**Ojos (Cercano y Lejano)**|**Padre:** Cabeza base *(o Grupo Facial)*<br>**Hijos:** Pupila / párpados|Centro del globo ocular|**Frontal / 3/4:** Ambos avanzan hacia el lado del giro (nunca en sentidos opuestos). El cercano al borde se comprime más en X; el lejano/interno conserva mejor su ancho.|**Pitch -1:** Bajan más rápido que el contorno del cráneo; pueden perder un pelín de altura.<br>**Pitch +1:** Suben más rápido que el contorno del cráneo.|
|**Cejas**|**Padre:** Cabeza base *(o ancladas al eje del ojo)*<br>**Hijos:** Ninguno|Centro del arco de cada ceja|**Frontal / 3/4:** Siguen el mismo desplazamiento y compresión en X que su ojo correspondiente, con un factor apenas menor para no verse pegadas al párpado.|**Pitch -1:** Bajan acompañando a los ojos (pueden acercarse más al cabello frontal).<br>**Pitch +1:** Suben, acortando el espacio de la frente.|
|**Nariz**|**Padre:** Cabeza base *(o Grupo Facial)*<br>**Hijos:** Ninguno|Raíz/puente nasal (entre los ojos)|**Frontal / 3/4:** Viaja más rápido que el contorno de la cabeza + rotación/inclinación leve de la punta hacia el lado del giro. En extremos de 3/4 conviene *swap* de dibujo.|**Pitch -1:** Baja más que los ojos y apunta hacia abajo (se ve más corta/frontal).<br>**Pitch +1:** Sube y se acorta el puente, dejando entrever más la base/fosas nasales.|
|**Boca y rasgos (lunar, etc.)**|**Padre:** Cabeza base *(o Grupo Facial)*<br>**Hijos:** Ninguno|Centro del arco labial / ancla facial|**Frontal / 3/4:** Siguen el eje central de la cara con menor amplitud que la nariz. Se comprimen un poco en X. El lunar mantiene su *offset* relativo pegado a la curvatura de la mejilla.|**Pitch -1:** Bajan acercándose al borde del mentón.<br>**Pitch +1:** Suben alejándose del mentón y acompañando la curva inferior de la mandíbula.|
|**Cabello frontal**|**Padre:** Cabeza base<br>**Hijos:** Ninguno|Raíz central / coronilla delantera|**Frontal / 3/4:** Viaja en la dirección del giro con mayor amplitud (está más cerca de la cámara). Los mechones del lado del giro se pliegan un poco; los opuestos se abren.|**Pitch -1:** Baja **más** que la cabeza base, cubriendo más frente/cejas.<br>**Pitch +1:** Sube **más** que la cabeza base, despejando la frente.|
|**Cabello del medio**|**Padre:** Cabeza base<br>**Hijos:** Ninguno|Centro lateral de la masa (lado opuesto al giro)|**Frontal / 3/4:** **Paralaje intermedio** (se mueve menos que el frontal pero más que el trasero), ocultando la transición entre el cráneo y la nuca.|**Pitch -1:** Se asoma ligeramente hacia los lados/abajo de los pómulos.<br>**Pitch +1:** Se recoge hacia atrás detrás de la línea de la mandíbula.|
|**Cabello de atrás**|**Padre:** Cabeza base *(en orden Z detrás del cuello)*<br>**Hijos:** Ninguno|Nuca / base posterior del cráneo|**Frontal / 3/4:** **Paralaje inverso** — se desplaza ligeramente al **lado contrario** del giro en pantalla, asomándose más de ese lado y recogiéndose del lado hacia el que gira.|**Pitch -1:** Sube/asoma más por la **coronilla** (se oculta más por debajo de los hombros).<br>**Pitch +1:** Se oculta por arriba y **asoma más por abajo** detrás del cuello.|



**No todos los elementos deben comprimirse hacia el lado del movimiento**. La compresión (escorzo) depende de **la orientación de la superficie respecto a la cámara y de la forma de la capa**, no de la dirección del *slider* ni del paralaje.

El paralaje te dice *cuánto o en qué sentido se traslada* una capa; el escorzo te dice *cómo cambia su silueta al inclinarse respecto al lente*. Son reglas hermanas, pero no idénticas.

\---

### 1\. Cuándo **SÍ** se comprime (escorzo real)

* **Superficies que se acercan al borde lateral de la esfera** en *yaw* (por ejemplo, el ojo cercano al borde del giro en 3/4, o un mechón lateral que se envuelve hacia la nuca).
* **Planos que cambian de ángulo en *pitch*** (por ejemplo, el torso al inclinarse hacia adelante/atrás o el cuello al comprimirse bajo la barbilla).
* **Brazos en 3/4 cuando apuntan hacia o desde la cámara** (acortamiento del antebrazo/hombro por perspectiva).

### 2\. Cuándo **NO** aplica comprimir (excepciones clave)

1. **Elementos simétricos o radiales frente a la cámara (o ya en escorzo máximo):** un botón, una joya redonda o un mechón que ya está casi de perfil no gana realismo aplastándose en X; si lo comprimes de más, se vuelve una raya sin lectura.
2. **Elementos con volumen de "cinta" o masa trasera (como el cabello de atrás):** aunque el *cabello de atrás* tenga paralaje contrario al giro, **no siempre debe encogerse en X**. Si es una melena ancha o un bloque trasero que envuelve el cráneo, al girar puede *revelarse más* de un lado y *ocultarse* del otro mediante recorte/máscara o *swap*, en vez de aplastarse como un acordeón.
3. **Elementos que rotan más que trasladarse (pivote en su propio eje):** si un mechón o accesorio gira en Z como péndulo, forzar `scale X` en el mismo eje que el giro suele producir *skew* o estiramientos artificiales.
4. **Rasgos donde importa más la identidad gráfica que la física estricta (tu caso en 3/4 y caricatura):**

   * **En los ojos en 3/4:** el ojo que se acerca al borde **sí** suele comprimirse más en X (escorzo), pero el **ojo interior/lejano** no tiene por qué comprimirse igual; a veces conviene mantener su ancho o incluso darle un *offset* suave sin aplastarlo para conservar la expresión y la simetría legible del personaje.
   * **Nariz y boca:** muchas veces funcionan mejor con **traslación + *warp* leve o <i>swap</i> de dibujo** que con compresión uniforme en X (si aplastas una boca expresiva en X, pierde forma).
5. **Contornos/siluetas ancla (como tu cabeza base tipo cuadrado redondeado):** si comprimes demasiado el ancho de la caja craneal, cambias la proporción del diseño antes de lograr el giro.

\---

### 3\. Regla práctica para decidir en tu rig

Antes de aplicar `scale` en X o Y a una capa, hazte estas dos preguntas:

1. **¿La normal de esa capa está girando lejos de la cámara?** Si sí → compresión moderada (o *clamp* / máscara).
2. **¿La capa ya está en el límite de su diseño?** Si sí → prioriza **traslación, orden Z o *swap*** y deja la compresión en `0` o en un *micro-trim* casi imperceptible.

