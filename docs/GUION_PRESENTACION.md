# Guion de presentación (5 minutos)

**Proyecto:** Sistema de gestión para minimarket: Teoría de Inventarios y Teoría de Colas
**Duración:** 5 minutos · **Formato:** se habla mientras se muestra el sistema en pantalla

> Los números de este guion salen de los datos de ejemplo recién cargados (`npm run seed`). Si registraron ventas o modificaron productos, revisen las cifras en pantalla antes de presentar.

---

## Antes de empezar (preparación)

- [ ] `npm start` ejecutándose y la sesión ya iniciada en **http://localhost:3000**.
- [ ] Navegador en pantalla completa, zoom al 100 %, en **modo claro** (se lee mejor en proyector).
- [ ] Dejar abierta la pestaña **Dashboard**.
- [ ] En **Colas**, tener a mano el valor **λ = 28** para escribirlo en vivo.
- [ ] Si se reparten la exposición: **Integrante 1** hace los bloques 1, 2 y 5; **Integrante 2**, los bloques 3 y 4.

---

## 1. El problema · 0:00 – 0:40

**En pantalla:** Dashboard.

> «Buenos días, ingeniero. Un minimarket enfrenta todos los días dos decisiones que normalmente se toman al ojo.
>
> La primera: **¿cuánto y cuándo pedir de cada producto?** Si pide de más, tiene plata inmovilizada en la bodega; si pide de menos, se queda sin arroz o sin leche.
>
> La segunda: **¿cuántas cajas abrir?** Si abre pocas, se forman filas y el cliente se va; si abre muchas, paga cajeros que están sin hacer nada.
>
> Nuestro proyecto resuelve las dos con lo que vimos en la materia: **Teoría de Inventarios** para la primera y **Teoría de Colas** para la segunda.»

---

## 2. La solución y de dónde salen los datos · 0:40 – 1:20

**En pantalla:** Caja / Ventas → Punto de venta. Registrar una venta en vivo (por ejemplo 2 unidades de Arroz).

> «El sistema está hecho en Node.js con una base de datos SQLite. Todo empieza aquí, en la **caja**.
>
> Cada vez que se registra una venta pasan tres cosas: se **descuenta el stock**; esa venta suma a la **demanda real** del producto, que usa el modelo de inventarios; y cuenta como **un cliente que llegó** a la caja, que es lo que usa el modelo de colas.
>
> O sea, **los dos modelos se alimentan de la misma fuente de datos**: las ventas reales.»

---

## 3. Inventarios · 1:20 – 2:40

**En pantalla:** Inventarios → clic en **Aceite Fino 900 ml** (tiene «PEDIR YA»).

> «Usamos la notación de Hillier-Lieberman. Para cada producto tenemos la demanda anual **d**, el costo por pedido **K**, el costo unitario **c** y el costo de mantener **h = i·c**.
>
> Con el **EOQ básico**, Q* = √(2dK/h). Para el aceite, el lote óptimo es de unas **359 unidades**. Aquí abajo se ve la fórmula con los valores reemplazados.
>
> El **punto de reorden** es R = (d/365)·L. El aceite tarda 4 días en llegar, así que R ≈ **26 unidades**. Como hay 22 en stock, el sistema marca **PEDIR YA**.»

**En pantalla:** bajar a la **curva de costos**.

> «En esta curva se ve por qué Q* es el óptimo: el costo de pedir baja y el de mantener sube. **Justo donde se cruzan está el mínimo del costo total**, y ahí los dos costos son iguales.»

**En pantalla:** volver al **Dashboard**, tarjeta «Costo anual del inventario».

> «Comparamos esto con lo que hace hoy un minimarket típico, que es pedir un mes de demanda cada vez. Con EOQ se ahorran unos **Bs 1.688 al año**, un **20 % de los costos de pedir y mantener**.
>
> En la calculadora también implementamos los modelos con **faltantes planeados**, **producción gradual** y **descuentos por cantidad**.»

---

## 4. Colas · 2:40 – 4:10

**En pantalla:** Caja / Ventas → **Llegadas λ**.

> «Para las colas necesitamos la tasa de llegadas **λ**. La sacamos de las ventas por hora: λ es el número de clientes en esa franja dividido entre los días observados. La **hora pico es de 12 a 13**.»

**En pantalla:** clic en **«Analizar esta hora en Colas»**. En Colas, cambiar λ a **28** para mostrar un caso con más movimiento.

> «En el módulo de colas ingresamos λ, el tiempo de atención (μ = 60/3 = 20 clientes por hora por caja), el número de cajas y, si se quiere, una capacidad máxima K.
>
> El sistema **detecta el modelo solo**: con 2 cajas y sin límite es un **M/M/s**. Con 28 clientes por hora, la utilización es **ρ = 70 %**, el cliente espera en promedio **2,88 minutos** en la fila y la probabilidad de que tenga que esperar es del **58 %**.»

**En pantalla:** bajar a **Optimización del número de cajas**.

> «Lo más útil es esta tabla. Con **1 caja el sistema es inestable**: ρ es mayor que 1 y la fila crece sin límite. Con 3 o más cajas la espera baja, pero sube el costo de los cajeros.
>
> El costo total por hora es CT = s·Cs + L·Cw, y el mínimo está en **2 cajas, con Bs 57,45 por hora**. Esa es la recomendación del sistema.»

**En pantalla:** bajar a la **Simulación** y pulsar **Iniciar** unos segundos.

> «Para verlo de forma intuitiva hicimos esta simulación: cada círculo es un cliente. Si la dejamos correr, el promedio observado en la fila se acerca al **Lq teórico**, lo que confirma que las fórmulas están bien.»

---

## 5. Conexión y cierre · 4:10 – 5:00

**En pantalla:** Acerca del proyecto (sección «Cómo se conectan los módulos»).

> «Resumiendo la conexión: **las ventas de la caja alimentan los dos modelos**. Con la demanda real se recalculan el lote económico y el punto de reorden; con las llegadas por hora se dimensionan las cajas. Y el **Dashboard** junta todo: qué hay que pedir hoy, cuánto se ahorra y cuántas cajas abrir en la hora pico.
>
> Para validar los cálculos escribimos **52 pruebas automáticas** con ejercicios resueltos de la materia, y todas pasan con una tolerancia de ±0,01.
>
> Con esto, un minimarket puede tomar sus decisiones de compra y de atención con datos, no al ojo. Muchas gracias; quedamos atentos a sus preguntas.»

---

## Preguntas probables del docente

**¿Por qué con los datos de ejemplo recomienda solo 1 caja?**
Porque los datos de ejemplo tienen 300 ventas en 30 días, que dan λ ≈ 1,4 clientes por hora en la hora pico. Con μ = 20, una caja alcanza de sobra. Por eso en la demostración usamos λ = 28, que es un valor realista para la hora pico de un minimarket; con datos reales de un mes completo, λ sale directamente de las ventas.

**¿Qué supuestos tienen los modelos?**
En inventarios: demanda constante y conocida, costos constantes y, en el básico, reposición instantánea y sin faltantes. En colas: llegadas de Poisson, tiempos de atención exponenciales y una sola fila con disciplina FIFO.

**¿Qué pasa si ρ ≥ 1?**
En un modelo sin límite el sistema es inestable y la fila crece indefinidamente; el sistema lo advierte. Con capacidad K el sistema sí es estable, pero se pierde una fracción P_K de los clientes, y eso también se muestra.

**¿Por qué el ahorro del EOQ es solo el 0,8 % del costo total?**
Porque el costo de compra d·c es igual en ambas políticas y es la mayor parte del costo total. El EOQ solo puede reducir los costos de pedir y mantener, y ahí el ahorro es del 20 %.

**¿Cómo se estima la demanda anual?**
d = (unidades vendidas en los últimos n días / n) × 365. Se usan días completos (se excluye hoy, que todavía no termina), y el usuario decide cuándo actualizar la d de cada producto.

**¿Cómo saben que las fórmulas están bien?**
Por las 52 pruebas automáticas con ejercicios resueltos (se ejecutan con `npm test`) y porque la simulación converge a los valores teóricos.
