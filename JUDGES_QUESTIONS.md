# Preguntas de los jueces

## Preguntas sobre cada tema

Os puedo preguntar:

1. ¿Qué parte de vuestro producto hace el modelo y qué parte hace el código? ¿Por qué no al revés?

   > Nuestro repositorio no tiene lógica agéntica ni llama a ningún LLM. Tanto la lógica de negocio base como el dashboard son 100 % deterministas (validación de operaciones, cálculos con decimales exactos, aislamiento por usuario y auditoría con *undo*), y exponemos un servidor MCP, que es el estándar *de facto* en la industria, para permitir *out of the box* el uso de cualquier *harness* y cualquier modelo (durante el proyecto usamos Claude Code, Hermes o ambos para el porfolio management). El modelo, desde fuera, solo lleva la conversación y decide qué herramientas MCP llamar. No lo hacemos al revés porque necesitamos que las reglas, los números y el dashboard sean siempre exactos y reproducibles, y mantener la parte agéntica fuera del core evita meter comportamiento no determinista en el negocio y nos desacopla de cualquier proveedor o modelo concreto.
2. ¿Dónde está el bucle en vuestro producto y quién comprueba al final?

   > El bucle agéntico está en el *harness* que conectemos por MCP (Claude Code, Codex, Hermes, etc.), y en el repo hemos creado una serie de *skills* con casos de uso de ejemplo reutilizables en cualquier *harness*. En cada llamada el servidor valida de forma determinista y devuelve errores o avisos para que el agente corrija antes de escribir nada. Al final comprueba el usuario en el dashboard, viendo qué agente hizo cada cambio y pudiendo deshacerlo con *undo*.
3. ¿Qué hay escrito en vuestro repositorio para el agente y qué habría decidido mal sin eso?

   > Para los agentes que desarrollan el repo tenemos las *best practices* en `AGENTS.md` (y `STYLE.md` para la UI) y hemos usado las *skills* de `superpowers` siguiendo SDD (*Spec Driven Development*) con sus specs y planes, que borramos una vez implementado el diseño inicial y las *features* para no llenar el repositorio de ruido. Para el agente que usa el producto están las instrucciones del servidor MCP (`src/mcp/instructions.ts`) y las *skills* de casos de uso.
4. Si rompo esta línea de vuestro código, ¿qué deja de funcionar y cómo os enteráis?

   > Para protegernos de eso hemos montado un CI en GitHub Actions que se ejecuta en cada PR y en cada push a `main`. Además de los tests unitarios y de integración en Vitest (que cubren cálculos, reglas del core, aislamiento entre usuarios y que no se filtren claves), el CI corre `lint`, `typecheck`, `check:style` y el `build` completo, así que si se rompe una línea crítica el pipeline falla antes de hacer merge y nos dice exactamente qué comprobación ha caído.
5. Si vuestro producto contesta a partir de documentos, ¿cómo sé que la cifra está en el documento que cita?

   > Nuestro producto no contesta a partir de documentos ni hace RAG. Los activos se valoran de forma determinista con los precios que guardamos de Yahoo Finance (acciones y ETFs) y Kraken (cripto), cada uno con su fuente y su fecha. Cuando el agente responde, lee a través del MCP las cifras que ya ha calculado el servidor a partir de las operaciones registradas y esos precios, y el usuario puede contrastar exactamente los mismos números en el dashboard.
6. ¿Qué pasos de vuestro producto son fijos y cuáles decide el modelo? ¿Cuánto cuesta una ejecución?

   > Los pasos fijos están en el servidor, incluyendo autenticación OAuth, *rate limit*, validaciones, cálculos, el dashboard y los *jobs* diarios de precios y sincronización con Kraken. El modelo, desde el *harness* del usuario, solo decide qué herramientas MCP llamar, con qué parámetros y cómo responder si hay errores o avisos. El coste por ejecución para nuestro servidor es 0 € porque no llamamos a ningún LLM ni a APIs de pago, ahora mismo la versión de producción corre en un VPS de Hetzner de 5 dólares al mes y el coste de tokens depende del *harness* y del modelo que elija el usuario (nosotros usamos suscripciones de Claude y OpenAI con sus respectivos *harnesses*).
7. ¿Dónde están vuestras claves y qué pasa si el enlace lo encuentra un bot?

   > Las claves del servidor (Better Auth, GitHub OAuth y las claves de cifrado) viven solo en variables de entorno en el VPS, nunca en el repositorio ni en la imagen de Docker, y no guardamos ninguna clave de proveedor de modelos. Las claves de Kraken de cada usuario son solo de lectura, se introducen únicamente en la página de Settings, se guardan cifradas en base de datos y nunca salen en logs ni en respuestas de herramientas. Si un bot encuentra el enlace no puede hacer nada ni generarnos costes, porque las únicas rutas públicas son el login y los metadatos OAuth, el acceso está protegido con GitHub OAuth y una *allowlist* de usuarios, y `/api/mcp` exige un token OAuth con *rate limit*.
8. ¿Qué le habéis puesto alrededor al modelo que no tenga otro equipo, y qué le habéis quitado?

   > Alrededor del modelo le hemos puesto un servidor MCP con OAuth, identidad propia para cada agente atada al hacer login a la cuenta de GitHub del usuario, *rate limit*, auditoría con *undo* en el dashboard, validaciones en transacción con confirmación de avisos, sincronización solo lectura con Kraken y *skills* reutilizables. Lo que le hemos quitado es toda la aritmética, pasar `userId` o `agentId` como parámetro, el acceso a claves de exchange, poder editar o borrar historial y la capacidad de ejecutar órdenes reales.
9. Enseñadme la tabla (de evals). ¿Por qué esas comprobaciones y no otras?

   > La tabla está en [`EVALS_TABLE.md`](EVALS_TABLE.md). Se testean las *skills* que damos como caso de uso de ejemplo.

## Otras

Las preguntas que ya os he hecho son las del simulacro del miércoles 2 y las de las demos de otras clases. Las volveré a hacer:

1. ¿Qué problema resuelve y para quién?

   > Está pensado para inversores particulares con activos repartidos entre varios brokers y exchanges que acaban abandonando su *portfolio tracker* por la fricción de meter cada operación a mano en formularios o hojas de cálculo. Con `.hespTracker` interactúas conversacionalmente con tu agente por MCP, sincronizas automáticamente tus operaciones de Kraken (con previsión de añadir más exchanges y brokers) y tienes un dashboard determinista para ver las cifras reales y deshacer cualquier cambio con *undo* (más detalle en [README.md](README.md#overview)).
2. ¿Qué tecnología y qué stack habéis usado, y por qué? ¿Había otro más barato o más rápido?

   > Para la aplicación usamos TypeScript con Next.js, SQLite (libSQL + Drizzle), Better Auth con OAuth para MCP, el SDK oficial de MCP, Docker, ... (el desglose completo está en [README.md](README.md#tech-stack)). Elegimos SQLite por portabilidad y para no depender de ningún proveedor externo ni complicar la arquitectura de un POC, metiendo toda la aplicación en un solo contenedor en un VPS de 5 dólares al mes, lo que ya es de lo más barato y rápido de operar. Para el desarrollo hemos usado Codex, Claude Code y Antigravity con sus respectivos modelos y las *skills* de `superpowers` para SDD.
3. El flujo de datos: si uso esta función, ¿qué datos usa, en qué los convierte y qué ve el usuario?

   > Todos los diagramas de flujo y estructuras de datos de la aplicación están detallados en [docs/DATAFLOW.md](docs/DATAFLOW.md). En resumen, cuando entra una petición (por MCP, desde el dashboard o desde un *job* diario), validamos los tipos y esquemas de entrada con Zod, aplicamos las reglas deterministas en el core y persistimos en SQLite usando el ORM Drizzle dentro de transacciones atómicas. Al leer, el core combina las operaciones activas y los precios guardados para devolver los resultados estructurados al agente y al dashboard.
4. ¿Qué está calculado de antemano y qué se calcula cuando alguien lo usa?

   > De antemano solo guardamos las operaciones registradas y los precios diarios que traen los *jobs* programados de Yahoo Finance y Kraken (más las operaciones sincronizadas de Kraken). No guardamos posiciones, totales ni series históricas, todo eso se calcula bajo demanda en cada petición (coste medio, valor de mercado, ganancias realizadas y no realizadas, pesos y variación diaria) a partir de las operaciones activas y los precios guardados, refrescando el precio al vuelo si el del día actual está caducado.
5. ¿Qué habéis usado de lo visto en clase dentro del producto? ¿Qué añadiríais?

   > Hemos aplicado lo principal del taller, darle al modelo herramientas y memoria en vez de dejarle calcular, usar MCP, instrucciones y *skills* sin casarnos con un proveedor y con *undo* humano al final, desarrollar con `AGENTS.md`, SDD y tests , dejar en código determinista los *jobs* para no gastar tokens, desplegar en producción con variables de entorno y diseñar quitando capacidades al modelo y enseñando de dónde sale cada precio. Añadiríamos más evals antes y después de cada cambio en *skills*, más conectores aparte de Kraken y soporte multimoneda.
6. ¿Con qué agente y con qué modelo lo habéis construido? ¿Qué os costó más?

   > Lo hemos construido usando Claude Code (Claude), Codex (OpenAI) y Antigravity (Gemini), siguiendo SDD con las *skills* de `superpowers`. Lo que más nos costó fue definir bien la arquitectura y el contrato MCP desde el principio (aislamiento por usuario, OAuth con Better Auth para identificar cada agente y mantener el core 100 % determinista).
7. ¿Qué errores encontrasteis y cómo los resolvisteis?

   > Tuvimos inconsistencias de estilo en la UI que resolvimos creando la guía de estilos `STYLE.md`. También aparecieron bloqueos de escritura en SQLite (`database is locked`) que solucionamos serializando las transacciones con una cola en proceso en `inTransaction` compartida con Better Auth, un fallo en la sincronización con Kraken que podía tomar una cripto en vez de una moneda fiat como divisa base (corregido filtrando solo monedas fiat), y movimos los *jobs* de Vercel a un *scheduler* interno en el contenedor Docker para reducir dependencias externas, validando además las variables de entorno al arrancar.
8. ¿En qué se queda corto y qué haríais en la siguiente versión?

   > Esta primera versión se queda corta porque solo sincroniza automáticamente con Kraken, admite únicamente compras y ventas (`BUY` y `SELL`) y trabaja con una sola moneda base por usuario. En la siguiente versión añadiríamos conectores para más exchanges y brokers, soporte multimoneda con conversión de divisa, nuevos tipos de operaciones como dividendos, depósitos o *staking*, y más *skills* para casos como rebalanceo de pesos objetivo o informes fiscales.
9. ¿En qué paso hace falta una persona?

   > Al ser un *portfolio tracker* no ejecuta órdenes ni compra activos, así que operar en el mercado sigue estando siempre en manos de la persona, aunque puede usar cualquier agente conectado por MCP para leer su portfolio actual y pedirle análisis o recomendaciones según su estrategia. Dentro de la aplicación la persona hace falta para autorizar cada agente por OAuth con su cuenta de GitHub, introducir sus claves solo lectura de Kraken en Settings, confirmar cualquier aviso del servidor antes de escribir y revisar o deshacer cambios con *undo* desde el dashboard.
10. A cada persona: ¿qué parte es tuya?

   - **Francisco Rodriguez-Carretero Roldan** (@Flamyon) — En el Plan 1 implementé el core de la aplicación y el servidor MCP. En el core están todas las reglas: el cálculo de las posiciones con el coste medio, el camino único de escritura de las operaciones (con sus errores y avisos, y las comprobaciones y la escritura en una sola transacción), el registro de actividad con su autor, el *undo*, los precios guardados con su fuente y su hora, y la serie de valor de la cartera. Sobre el core monté el servidor MCP: cada herramienta llama a una sola función del core, y cada llamada queda en la traza y cuenta para el *rate limit*. Añadí las pruebas de aislamiento entre dos usuarios y la del ciclo completo.

     También escribí la documentación de la arquitectura: las capas, las reglas de la base de datos y el diagrama del `README.md`.
   - **Gabriel Borrego Roldán** (@Gabriel31921) — En el Plan 2 implementé el dashboard: el resumen de la cartera con su gráfico, la lista y el detalle de las posiciones y las pantallas de Actividad, Agentes y Ajustes. Las cifras las calcula el core, y el dashboard indica si falta un precio o está desactualizado. En el detalle de Actividad, el usuario puede ver quién hizo el cambio, revisar la traza de llamadas a herramientas MCP y deshacerlo. Al deshacer un cambio, queda una nueva entrada en el historial.

     También implementé los componentes reutilizables y los temas claro y oscuro siguiendo `STYLE.md`. Añadí pruebas para comprobar el contraste de ambos temas y verificar que las notas del modelo se muestran como texto plano, además de incorporar `check:style` a CI. En Ajustes implementé la eliminación de la cuenta y sus datos en una sola transacción, con una prueba que comprueba que se borran los registros del usuario.
   - **Pablo Valdés** (@pvalbla) — Escribí `STYLE.md`, la guía de diseño del dashboard: los temas claro y oscuro, los tokens semánticos de color, la tipografía, el formato de los números (y cómo mostrar un valor que falta o está desactualizado), los componentes y los patrones de los agentes.

     En el Plan 3 implementé la conexión con Kraken: el conector de solo lectura a través de CCXT, el cifrado de la clave del exchange antes de guardarla, la sincronización (con su bloqueo, el cursor y los recuentos), la detección de la moneda base, las herramientas MCP de sincronización y el bloque Exchanges de Ajustes. Añadí las pruebas que comprueban que la clave no aparece en ningún resultado, fila guardada ni log, y que un usuario no puede ver ni usar las conexiones de otro.

     También escribí dos skills para el agente del usuario, sin cambiar el código del servidor: `hesptracker-daily-research`, que resume las noticias de las últimas 48 horas de cada activo con su fuente, y `hesptracker-news-recommendations`, que recomienda reducir, aumentar, mantener o vigilar cada activo según las noticias, sin dar cantidades y sin registrar nada hasta que el usuario diga que ha operado.
   - **Gianfranco Bazzani** (@GianfrancoBazzani) — Definí la especificación inicial del producto: el alcance, los no objetivos, los anti-objetivos y las reglas de arquitectura que siguen los demás planes.

     También escribí los evals de las *skills* con `claude plugin eval`: los casos de [`evals/`](evals/README.md), los mocks del servidor MCP y la comparación de modelos de [`EVALS_TABLE.md`](EVALS_TABLE.md). Además corregí bugs encontrados en las revisiones, por ejemplo en la sincronización con Kraken (las órdenes de margen y la moneda base), en la lista de usuarios permitidos y en el formulario de la clave de Kraken.

> Lo que cada uno entienda y defienda es nuestra forma de saber qué ha aportado. No vale contestar que no sabéis qué os ha hecho el agente: quien no sabe explicar lo suyo no saca buena nota aunque funcione.
