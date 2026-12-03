# Minimarket IO II

Sistema web de gestión para un minimarket boliviano que aplica **Teoría de Inventarios** y **Teoría de Colas** (Investigación Operativa II) sobre datos reales de ventas.

Responde a dos preguntas que tiene todo minimarket:

1. **¿Cuánto y cuándo pedir de cada producto?** Con el lote económico (EOQ), el punto de reorden y sus variantes.
2. **¿Cuántas cajas abrir en la hora pico?** Con modelos de colas M/M/1, M/M/s, M/M/1/K y M/M/s/K, más una optimización de costos.

Los dos módulos usan la misma fuente de datos. Cada venta registrada en caja descuenta stock, sirve para estimar la **demanda anual d** de los inventarios y cuenta como un **cliente que llega** para estimar la tasa **λ** de las colas.

---

## Tecnologías

| Capa | Tecnología |
|---|---|
| Backend | Node.js 18+ · Express 4 |
| Base de datos | SQLite (better-sqlite3) |
| Frontend | HTML, CSS y JavaScript puro (sin frameworks) |
| Gráficos | Chart.js 4 |
| Fórmulas | KaTeX |
| Íconos y tipografía | Lucide · Inter |
| Seguridad | Contraseñas con hash **scrypt** y sal aleatoria · sesiones con cookie `httpOnly` |
| Pruebas | `node:test` (incluido en Node, sin dependencias extra) |

Todas las librerías del frontend se instalan con npm y las sirve el propio servidor, así que **el sistema funciona sin internet**.

---

## Instalación y ejecución

Requisitos: **Node.js 20 o superior** (probado con Node 24).

En Windows también se puede abrir con **doble clic en `iniciar.bat`**: instala las dependencias si faltan, arranca el servidor y abre el navegador.

```bash
npm install
npm start
```

Abrir **http://localhost:3000** e ingresar con:

| Usuario | Contraseña |
|---|---|
| `admin` | `admin123` |

> Cambia la contraseña después del primer ingreso, desde el menú de usuario (arriba a la derecha) o con `npm run usuario -- admin NuevaClave`.

La primera vez que arranca, el servidor crea la base `data/minimarket.db` con datos de ejemplo:
- **10 productos** típicos (arroz, aceite, azúcar, fideo, leche, etc.) con costo y precio de venta en Bs (precio entre 20 % y 35 % sobre el costo).
- **300 ventas** (carritos con 1 a 4 productos) de los últimos 30 días, con más ventas al mediodía y en la tarde. Cada venta es **un cliente** para el cálculo de λ.
- **4 pedidos** a proveedores: 3 recibidos y 1 pendiente (Café, en camino).
- La configuración de caja.

Si ya tenías una base creada con una versión anterior, al iniciar se actualiza sola: se agrega `precio_venta` (costo + 25 %) y cada venta antigua pasa a ser una venta de un solo producto, con la misma fecha y hora.

### Comandos

| Comando | Qué hace |
|---|---|
| `npm start` | Inicia el servidor en el puerto 3000 (`PORT=4000 npm start` para usar otro). |
| `npm run dev` | Igual, pero se reinicia al guardar cambios. |
| `npm test` | Ejecuta las 52 pruebas automáticas de inventarios y colas. |
| `npm run seed` | **Borra** productos, ventas, pedidos y configuración, y vuelve a cargar los datos de ejemplo. No borra los usuarios. |
| `npm run usuario -- <usuario> <clave>` | Crea un usuario o cambia su contraseña. |

### Variables de entorno opcionales

| Variable | Uso |
|---|---|
| `PORT` | Puerto del servidor (por defecto 3000). |
| `HOST` | Interfaz en la que escucha (por defecto `0.0.0.0`). |
| `SESSION_SECRET` | Secreto con el que se firman (HMAC) los tokens de sesión guardados. Obligatorio en producción; en local se usa un valor de desarrollo. |
| `DB_PATH` | Ruta de otra base de datos, por ejemplo una copia para pruebas. |
| `ADMIN_PASSWORD` | Contraseña del usuario `admin` cuando se crea la base por primera vez. |
| `COOKIE_SECURE=1` | Fuerza la cookie `Secure`. No hace falta en Render: se activa sola cuando la petición llega por HTTPS. |
| `TZ` | Zona horaria (en Render se usa `America/La_Paz`). |

---

## Publicar en Render

El repositorio incluye un [`render.yaml`](render.yaml) para publicarlo gratis en [Render.com](https://render.com) como *Web Service*.

1. Sube el proyecto a GitHub (ya incluye `render.yaml`).
2. Entra a **https://dashboard.render.com** e inicia sesión con **GitHub**.
3. Pulsa **New → Blueprint**, autoriza el acceso al repositorio `minimarket-io2` y selecciónalo.
4. Render lee `render.yaml` y muestra el servicio `minimarket-io2` (plan **Free**). Pulsa **Deploy Blueprint**.
5. Espera a que el log diga `Minimarket IO II en ejecución` y el estado pase a **Live** (2–5 min la primera vez).
6. Abre la URL `https://minimarket-io2-xxxx.onrender.com` que aparece arriba e ingresa con `admin` / `admin123`.

Lo que configura `render.yaml`:

| Opción | Valor |
|---|---|
| Plan | `free` |
| Build | `npm install` |
| Start | `npm start` |
| Health check | `/salud` |
| `SESSION_SECRET` | Generado por Render (`generateValue: true`) |
| `NODE_ENV` | `production` |
| `TZ` | `America/La_Paz` (para que «hoy» y las horas pico sean las de Bolivia) |

**Alternativa manual** (sin Blueprint): *New → Web Service* → elegir el repo → Runtime **Node**, Build `npm install`, Start `npm start`, Instance type **Free**, y en *Environment* agregar `SESSION_SECRET` (cualquier texto largo y aleatorio) y `TZ = America/La_Paz`.

**A tener en cuenta en el plan gratuito:**
- El disco es temporal: en cada reinicio o nuevo deploy la base se borra y el servidor la **vuelve a crear sola** con los 10 productos, las 300 ventas, la configuración de caja y el usuario `admin`. Las ventas o cambios de contraseña hechos en línea no se conservan.
- Si nadie lo usa durante 15 minutos, el servicio se duerme; la siguiente visita tarda ~1 minuto en despertarlo (y la base vuelve a los datos de ejemplo).
- Cada `git push` a `main` vuelve a publicar automáticamente.
- Como la contraseña por defecto es pública, se puede definir otra en *Environment* con `ADMIN_PASSWORD` (se aplica al crear la base).

---

## Módulos

### Dashboard
Resumen del día calculado con los datos de la base:
- **Ventas y ganancia** de hoy y de los últimos 7 días (ganancia = lo cobrado − el costo de lo vendido).
- **Productos por reabastecer** (stock ≤ R), con el botón «Registrar pedido» o la etiqueta «En camino» si ya hay un pedido pendiente.
- **Ahorro anual de la política EOQ** frente a la política actual, que pide 1 mes de demanda (Q = d/12).
- **Gráfico de los últimos 7 días**: clientes, total vendido y ganancia.
- **Hora pico**, λ en esa hora, **número recomendado de cajas** y espera promedio Wq.
- **Top 5** productos más vendidos.

### Inventarios
Notación de Hillier-Lieberman: d, K, c, h = i·c, L.

- **CRUD de productos** con validaciones.
- **EOQ básico** por producto:
  - Q* = √(2dK/h)
  - N = d/Q*
  - T = Q*/d·365
  - R = (d/365)·L
  - CT = d·c + (d/Q)·K + h·Q/2, desglosado.
- Alerta **«PEDIR YA»** cuando stock_actual ≤ R.
- **Curva de costos** (pedir, mantener y total en función de Q) con Q* marcado.
- **Calculadora de modelos**:
  - EOQ con **faltantes planeados**: Q*, S* y faltante máximo.
  - EOQ con **producción gradual**: Q* e Imax.
  - **Descuentos por cantidad**: tabla por rango con Q calculado, Q ajustado, costos y CT. Marca el óptimo.
- Cada resultado muestra la **fórmula general y la fórmula con los valores reemplazados**.

### Caja / Ventas
Conecta inventarios con colas.

- **Punto de venta con carrito**: buscador de productos por nombre o categoría, carrito con +/−, quitar y total. Cobra a **precio de venta**, muestra la ganancia y un **comprobante** imprimible. La venta se guarda en una sola transacción: si un producto no tiene stock suficiente, no se registra nada. Avisa si algún producto queda bajo su punto de reorden.
- **Cada venta (carrito completo) cuenta como un cliente** para λ, sin importar cuántos productos lleve.
- **Historial** de ventas con filtros por fecha y producto, total vendido y ganancia; cada venta abre su comprobante.
- **Demanda real**: d_real = (unidades de los últimos n días / n) × 365, comparada con la d actual. El botón «Actualizar demanda d con datos reales» la guarda, y desde ese momento el EOQ usa la demanda observada.
- **Llegadas λ** por franja horaria (λ_h = clientes en la franja h / días observados), con gráfico y hora pico. El botón «Analizar esta hora en Colas» envía ese λ al módulo de Colas.

El período de observación son los **días completos** (de ayer hacia atrás): el día de hoy se excluye porque todavía no termina.

### Pedidos
Pedidos a proveedores con estados **Pendiente → Recibido**.

- Se crean desde la alerta «Pedir ya» (Dashboard, Inventarios o Caja) o con «Nuevo pedido». La cantidad sugerida es Q* redondeado (editable), el proveedor es opcional y la llegada estimada es hoy + L.
- **Marcar recibido** (con confirmación) suma la cantidad al stock una sola vez. Los pedidos pendientes se pueden eliminar; los recibidos no.
- Indicadores de pedidos pendientes, los que llegan hoy o están atrasados, y los productos por agotarse sin pedido.

### Colas
Entradas: λ (puede venir de Caja), tiempo medio de atención (μ = 60/tiempo), número de cajas s y capacidad K opcional.

- **Detecta el modelo**: M/M/1, M/M/s, M/M/1/K o M/M/s/K.
- Calcula ρ, P0, Lq, L, Wq y W, con los tiempos en minutos. En los modelos con K también calcula λ̄, P_K y los clientes perdidos por hora; en M/M/s, la probabilidad de esperar (Erlang C).
- **Advertencia de inestabilidad** si ρ ≥ 1 en un modelo sin límite.
- **Tabla y gráfico de Pn**.
- **Optimización** para s = 1…6: Wq, L y costo total por hora CT = s·Cs + L·Cw. Resalta el número óptimo de cajas y escribe la recomendación en texto.
- **Simulación animada**: clientes que llegan, hacen fila y se atienden. Controles de iniciar, pausar y velocidad, con los valores en vivo y los promedios observados frente a los teóricos.

### Ayuda dentro de la aplicación
Para que cualquier administrador aprenda a usar el sistema solo:

- **Ayuda** (barra superior): panel lateral con buscador (sin importar tildes), preguntas frecuentes en lenguaje simple agrupadas por sección (con botones «Llévame», «Guíame» y «Practicar»), un glosario y el botón «Ver tutorial general».
- **Guíame** (junto al título de cada pantalla): recorrido paso a paso de esa pantalla que resalta cada elemento real con un globo («Anterior», «Siguiente», «Salir» y «Paso 2 de 6»). Funciona en modo simple y académico y en celular; los pasos cuyo elemento no está visible se saltan.
- **Aprender haciendo**: «Practicar: registrar una venta» y «Practicar: registrar un pedido». El recorrido espera a que hagas cada acción antes de seguir. Son prácticas: no se guarda ninguna venta ni pedido.
- **Tour de bienvenida** la primera vez que alguien entra.

Archivos: `public/js/tour.js` (motor de recorridos y tour de bienvenida), `public/js/guias.js` (recorridos de cada pantalla y prácticas) y `public/js/ayuda.js` (panel de Ayuda).

### Acerca del proyecto
Objetivos, conexión entre módulos, notación, todas las fórmulas con KaTeX e integrantes del grupo.
Los datos del grupo (universidad, docente, integrantes) se editan en **[public/js/proyecto.js](public/js/proyecto.js)**.

---

## Estructura

```
minimarket-io2/
├── server.js                  # Express: archivos estáticos, librerías locales, API y sesión
├── src/
│   ├── db/database.js         # Conexión SQLite y creación de tablas
│   ├── db/seed.js             # Datos de ejemplo (10 productos, 300 ventas, 4 pedidos)
│   ├── services/              # Lógica de negocio y CÁLCULOS
│   │   ├── inventarios.js     #   EOQ, faltantes, producción, descuentos
│   │   ├── colas.js           #   M/M/1, M/M/s, M/M/1/K, M/M/s/K y optimización
│   │   ├── ventas.js          #   Ventas con carrito, historial, demanda real y λ por hora
│   │   ├── pedidos.js         #   Pedidos a proveedores (pendiente → recibido)
│   │   ├── dashboard.js       #   EOQ vs política actual, hora pico, top 5
│   │   ├── productos.js       #   CRUD y validaciones
│   │   ├── caja.js            #   Configuración de caja
│   │   └── auth.js            #   Usuarios, hash scrypt y sesiones
│   ├── routes/                # Endpoints REST (/api/...)
│   └── scripts/usuario.js     # npm run usuario
├── public/
│   ├── index.html             # Login + estructura de la aplicación
│   ├── css/styles.css         # Sistema de diseño (modo claro y oscuro)
│   └── js/
│       ├── utils.js           # API, tema, íconos, gráficos, KaTeX, toasts, modales
│       ├── app.js             # Sesión y enrutador
│       ├── proyecto.js        # Datos del grupo (editar)
│       ├── tour.js            # Motor de recorridos guiados y tour de bienvenida
│       ├── guias.js           # «Guíame» de cada pantalla y prácticas
│       ├── ayuda.js           # Panel de Ayuda (preguntas frecuentes y glosario)
│       └── vistas/            # dashboard, inventarios, caja, pedidos, colas, acerca
├── test/                      # Pruebas automáticas (npm test)
└── data/minimarket.db         # Se crea al iniciar (no se sube al repositorio)
```

### Base de datos

| Tabla | Campos |
|---|---|
| `productos` | id, nombre, categoria, stock_actual (suma de lotes), costo_unitario (c), costo_pedido (K), porcentaje_mantener (i, en %), tiempo_entrega_dias (L), demanda_anual (d), precio_venta |
| `tickets` | id, fecha_hora — una fila por venta (carrito) = un cliente |
| `ventas` | líneas del ticket: ticket_id, producto_id, cantidad, precio_unitario y costo_unitario guardados al vender |
| `inventario_lotes` | producto_id, cantidad_inicial, cantidad_actual, fecha_ingreso, fecha_caducidad (opcional), origen |
| `venta_lotes` | relación entre cada línea de venta y los lotes descontados (trazabilidad FEFO) |
| `mermas` | lote_id, cantidad retirada por vencimiento, fecha_hora y motivo |
| `pedidos` | id, producto_id, cantidad, proveedor (opcional), fecha_pedido, fecha_estimada, estado (`pendiente` / `recibido`), fecha_recibido |
| `config_caja` | id, num_cajas (s), tiempo_atencion_min, capacidad_maxima (K, opcional), costo_cajero_hora, costo_espera_cliente_hora |
| `usuarios` | id, usuario, nombre, clave_hash (`scrypt$sal$hash`), creado_en |
| `sesiones` | token_hash (SHA-256 del token), usuario_id, expira |

El stock previo se conserva durante la migración como lote «sin fecha» y puede dividirse en lotes con vencimientos conocidos desde Inventarios. La caja descuenta primero el lote con vencimiento más próximo (FEFO), alerta a 15 días y bloquea la venta de lotes vencidos hasta retirarlos como merma.

---

## Pruebas

```bash
npm test
```

Son 78 pruebas. Las de los modelos comparan los resultados con ejercicios resueltos (tolerancia ±0,01):

| Modelo | Caso |
|---|---|
| EOQ | d=600, K=60, h=20 → Q*=60, pedir=600, mantener=600 |
| Faltantes | d=12000, K=70, h=9,5, p=11 → Q*≈574,1, S*≈308,0 |
| Producción gradual | d=7200, K=150, h=2,61, r=25000 → Q*≈1078,12 |
| Descuentos | d=5000, K=150, i=0,30 → Q=3001, CT≈599 766,42 |
| M/M/1 | λ=10, μ=15 → P0=0,3333, Lq=1,333, W=12 min |
| M/M/2 | λ=80, μ=50 → P0=0,1111, Lq=2,844, L=4,444 |
| M/M/4 | λ=72, μ=30 → P0=0,0831, Lq=0,4306, Wq≈0,359 min |
| M/M/1/K | λ=16, μ=20, K=10 → P0=0,2188, Ls=2,9663, Ws≈11,39 min |
| M/M/2/5 | λ=15, μ=15 → P0=0,3404, Lq=0,234, L=1,213 |

Además se comprueban propiedades generales:
- ΣPn = 1.
- La ley de Little (L = λW).
- M/M/s/K con K grande da lo mismo que M/M/s.
- Faltantes con p → ∞ vuelve al EOQ básico.
- Las validaciones de los datos de entrada.

Y, sobre una base SQLite temporal (no tocan `data/`):
- **Ventas con carrito**: varios productos en una sola venta, total y ganancia a precio de venta, la venta completa se cancela si falta stock, y se rechazan cantidades vacías, negativas, cero o decimales.
- **λ**: cada carrito cuenta como un cliente (300 clientes en 30 días con los datos de ejemplo).
- **Pedidos**: fecha estimada = hoy + L, al recibir se suma al stock una sola vez y se valida cantidad y fecha.
- **Migración** de bases antiguas sin perder ventas.
- **Datos de ejemplo**: precio de venta entre 20 % y 35 % sobre el costo.

---

## Capturas sugeridas

Para el informe o la presentación, se recomienda guardar estas capturas en `docs/capturas/`:

| Archivo | Pantalla | Qué debe verse |
|---|---|---|
| `01-login.png` | Login | Pantalla de ingreso (modo claro). |
| `02-dashboard.png` | Dashboard | Indicadores, productos por reabastecer y la comparación EOQ vs. política actual. |
| `03-eoq-producto.png` | Inventarios → Productos y EOQ | Un producto con «PEDIR YA», sus fórmulas sustituidas y la curva de costos. |
| `04-descuentos.png` | Inventarios → Calculadora | Tabla de descuentos por cantidad con la fila óptima resaltada. |
| `05-punto-venta.png` | Caja → Punto de venta | Carrito con varios productos y el comprobante de la venta. |
| `06-llegadas.png` | Caja → Llegadas λ | Gráfico de λ por hora con la hora pico en rojo. |
| `07-colas.png` | Colas | Modelo detectado, tarjetas de resultados y gráfico de Pn (por ejemplo con λ = 28). |
| `08-optimizacion.png` | Colas | Tabla s = 1…6 con el número óptimo de cajas y la recomendación. |
| `09-simulacion.png` | Colas | Simulación en marcha con clientes en fila. |
| `10-modo-oscuro.png` | Cualquiera | La misma pantalla en modo oscuro. |
| `11-movil.png` | Dashboard en celular | Vista responsive (ancho ~390 px). |

---

## Limitaciones conocidas

- La ganancia es bruta: lo cobrado menos el costo de la mercadería; no descuenta sueldos, alquiler ni otros gastos.
- El punto de reorden compara solo el stock en el local; un pedido pendiente se muestra como «En camino», pero no cambia el estado «Pedir ya».
- Con las 300 ventas de ejemplo, en la hora pico λ es de ~1,4 clientes/h y el análisis de colas da esperas casi nulas. Para mostrar un caso más realista se puede escribir un λ a mano en el módulo de Colas (por ejemplo λ = 28 clientes/h).
- Los modelos suponen llegadas de Poisson y tiempos de atención exponenciales (M/M), y demanda constante en los modelos de inventario.

---

## Licencia

MIT. Proyecto académico para la materia Investigación Operativa II.
