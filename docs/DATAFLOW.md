# Flujo de datos y estructuras de datos

Este documento recoge los flujos de datos principales de **.hespTracker** en diagramas UML (Mermaid) y las estructuras de datos persistidas y de dominio definidas en el código (`src/db/schema.ts`, `src/core/`, `src/mcp/`).

Toda la lógica de negocio vive en `src/core/`. Los tres puntos de entrada (servidor MCP, dashboard web y *jobs* diarios) pasan siempre por las mismas funciones deterministas del core y por la misma cola de transacciones de SQLite (`inTransaction`).

---

## 1. Añadir una operación mediante *tool call* MCP (`add_operations`)

Cuando el usuario pide al agente registrar una compra o venta, la identidad del actor (`userId`, `agentId`, `callsign`) sale del token OAuth y nunca de los parámetros de la herramienta. Las llamadas externas a proveedores de precios ocurren antes de abrir la transacción para no bloquear la cola de SQLite.

```mermaid
sequenceDiagram
    actor Usuario
    participant Agente as Harness / Modelo (MCP Client)
    participant MCP as /api/mcp + runTool
    participant Core as core/operations/write.ts
    participant Prov as Price Providers (Kraken / Yahoo)
    participant DB as SQLite (inTransaction)

    Usuario->>Agente: "Compré 0.5 BTC en Kraken a 80000 EUR"
    Agente->>MCP: tools/call add_operations(operations, requestId) + OAuth Token
    MCP->>MCP: Resuelve AgentActor desde token OAuth
    MCP->>MCP: Valida esquema de entrada con Zod
    MCP->>DB: startToolCall (rate limit + inserta tool_call en 1 tx)
    MCP->>Core: addOperations(deps, actor, input)

    Core->>DB: Comprueba idempotencia (agentId, requestId)
    Core->>Core: Parsea campos, cantidades decimales y moneda
    Core->>Prov: Resuelve activo global (KRAKEN/YAHOO) y precio del día UTC
    Prov-->>Core: assetId y cierre diario guardado en price

    rect rgb(235, 245, 255)
        Note over Core,DB: Transacción atómica (R31)
        Core->>DB: Re-comprueba moneda base, cuentas y activos MANUAL
        Core->>DB: Lee operaciones activas para validar saldo vendido y duplicados
        alt Errores de validación
            Core-->>MCP: { status: "rejected", errors }
        else Avisos (duplicado posible o precio lejos de mercado) y acceptWarnings != true
            Core-->>MCP: { status: "warnings", warnings }
        else Válido
            Core->>DB: Fija baseCurrency si es nula
            Core->>DB: Inserta activity (OPERATIONS_ADDED)
            Core->>DB: Inserta filas en operation (origin = AGENT)
            Core-->>MCP: { status: "written", activityId, operations }
        end
    end

    MCP->>DB: completeToolCallRecord(status, durationMs, activityId)
    MCP-->>Agente: Resultado estructurado + texto
    Agente-->>Usuario: Confirma lo registrado con cifras del servidor
```

---

## 2. Lectura del portfolio (`get_portfolio` y Dashboard)

No se almacenan posiciones ni totales en base de datos. Cada lectura calcula las posiciones y métricas desde las operaciones activas y los precios almacenados usando aritmética decimal exacta (`decimal.js`).

```mermaid
sequenceDiagram
    participant Caller as Dashboard (SSR) o MCP (get_portfolio)
    participant Core as core/portfolio.ts
    participant Pos as core/positions.ts (pura)
    participant Prov as Price Providers (Kraken / Yahoo)
    participant DB as SQLite

    Caller->>Core: getPortfolio(deps, actor)
    Core->>DB: Lee user_settings (baseCurrency)
    Core->>DB: Lee operaciones activas con su asset (filtrado por userId)
    Core->>Pos: computePositions(operations)
    Pos-->>Core: quantity, averageCost, invested, realized, byAccount

    Core->>DB: Comprueba si el precio del día UTC está ausente o caducado
    opt Precio caducado (dentro de READ_REFRESH_BUDGET_MS)
        Core->>Prov: refreshPricesUntil(userId)
        Prov-->>DB: Upsert en tabla price
    end

    Core->>DB: Lee último cierre y cierre previo + unreviewed agent assets
    Core->>Core: Calcula marketValue, weight, unrealized, dayChange y totals
    Core-->>Caller: Portfolio (posiciones ordenadas + totales + flags stale/incomplete)
```

---

## 3. Sincronización con Kraken (`syncNow` y *job* diario 04:00 UTC)

La sincronización usa claves *read-only* cifradas en base de datos. Nunca se expone la clave en logs ni respuestas, y cada página procesada avanza el cursor para poder reanudar si se alcanza el presupuesto de tiempo.

```mermaid
sequenceDiagram
    participant Trigger as Job diario (04:00 UTC) / Botón Sync / MCP sync_now
    participant Sync as core/sync.ts
    participant Conn as KrakenConnector (CCXT read-only)
    participant Write as core/operations/write.ts
    participant DB as SQLite

    Trigger->>Sync: runSync(deps, syncActor, connectionId, deadline)
    Sync->>DB: acquireLock(connectionId, SYNC_LOCK_MS)
    Sync->>Sync: Descifra apiKey y apiSecret en memoria (ENCRYPTION_KEYS)

    loop Mientras hasMore y quede presupuesto de tiempo
        Sync->>Conn: getClosedOrdersAfter(credentials, cursor, SYNC_PAGE_SIZE)
        Conn-->>Sync: { orders, nextCursor, hasMore }
        Sync->>DB: Descarta externalId ya existentes o adopta operación previa del agente
        Sync->>Write: writeOperations(deps, syncActor, nuevasOperaciones)
        Write->>DB: Inserta operaciones (origin = SYNC, externalId)
        Sync->>DB: Guarda nextCursor en exchange_connection
    end

    rect rgb(235, 245, 255)
        Note over Sync,DB: Cierre atómico del run
        Sync->>DB: Inserta activity (SYNC_RUN con conteos written/adopted/skipped)
        Sync->>DB: Vincula activityId a las operaciones SYNC del run
        Sync->>DB: Actualiza lastSyncAt / lastError y libera lock
    end

    Sync-->>Trigger: SyncResult
```

---

## 4. Deshacer un cambio desde el Dashboard (`undoActivity`)

Solo un humano autenticado en el dashboard puede deshacer una actividad. El historial nunca se borra ni se sobreescribe: el *undo* anula o restaura las operaciones afectadas y añade un nuevo registro `UNDO`.

```mermaid
sequenceDiagram
    actor Usuario
    participant UI as Dashboard (Activity)
    participant Core as core/operations/undo.ts
    participant DB as SQLite (inTransaction)

    Usuario->>UI: Clic en Undo sobre un registro de actividad
    UI->>Core: undoActivity(deps, humanActor, activityId)
    Core->>Core: requireHuman(actor)

    rect rgb(235, 245, 255)
        Note over Core,DB: Transacción atómica
        Core->>DB: Lee activity original y sus operaciones asociadas
        Core->>Core: Calcula pendingUndo (qué anular y qué restaurar)
        Core->>DB: Actualiza voidedAt en las operaciones afectadas
        Core->>DB: Inserta nueva activity (type = UNDO, data.undoes = activityId)
    end

    Core-->>UI: { activityId: undoId }
    UI-->>Usuario: Portfolio recalculado + nuevo ítem UNDO en Activity
```

---

## 5. Actualización diaria de precios (`refreshPrices`, 03:00 UTC)

```mermaid
flowchart LR
    Cron["Scheduler diario (03:00 UTC)"] --> Core["core/prices.ts<br/>refreshPrices"]
    Core --> DB1[("SQLite: operation + asset")]
    DB1 -->|"Activos KRAKEN"| Kraken["Kraken Public API (CCXT)"]
    DB1 -->|"Activos YAHOO"| Yahoo["Yahoo Finance"]
    Kraken -->|"close + fetchedAt"| DB2[("SQLite: price<br/>(assetId, currency, date)")]
    Yahoo -->|"close + fetchedAt"| DB2
```

---

## 6. Modelo de datos (SQLite / Drizzle)

Definido en `src/db/schema.ts` (y las tablas de autenticación de Better Auth en `src/db/auth-schema.ts`). Todas las claves primarias son UUID, los importes se guardan como texto decimal exacto, las fechas en ISO 8601 UTC y los días de precio en `YYYY-MM-DD`. Todas las consultas sobre tablas de usuario filtran por `user_id`.

```mermaid
erDiagram
    user ||--o| user_settings : "tiene"
    user ||--o{ account : "posee"
    user ||--o{ agent : "autoriza"
    user ||--o{ activity : "registra"
    user ||--o{ operation : "opera"
    user ||--o{ tool_call : "traza"
    user ||--o{ exchange_connection : "conecta"
    user ||--o{ asset : "crea MANUAL"

    platform ||--o{ account : "aloja"
    account ||--o{ operation : "contiene"
    account ||--o| exchange_connection : "sincroniza"
    asset ||--o{ operation : "referenciado en"
    asset ||--o{ price : "valorado por"
    agent ||--o{ activity : "origina"
    agent ||--o{ operation : "crea"
    agent ||--o{ tool_call : "invoca"
    activity ||--o{ operation : "agrupa"
    activity ||--o{ tool_call : "vincula"

    user_settings {
        text user_id PK
        text base_currency
        text time_zone
        text locale
    }

    platform {
        text id PK
        text name
        text slug UK
    }

    account {
        text id PK
        text user_id FK
        text platform_id FK
        text name
        text created_at
    }

    asset {
        text id PK
        text source "KRAKEN | YAHOO | MANUAL"
        text symbol
        text name
        text asset_class
        text owner_user_id FK "null si global"
    }

    agent {
        text id PK
        text user_id FK
        text oauth_client_id
        text callsign
        text name
        text last_seen_at
        text removed_at
        text created_at
    }

    activity {
        text id PK
        text user_id FK
        text actor "HUMAN | AGENT | SYNC"
        text agent_id FK
        text type
        text status "DONE | FAILED"
        text data "JSON"
        text request_id
        text reviewed_at
        text created_at
    }

    operation {
        text id PK
        text user_id FK
        text account_id FK
        text asset_id FK
        text type "BUY | SELL"
        text quantity "decimal"
        text unit_price "decimal"
        text fee "decimal"
        text currency
        text executed_at "ISO UTC"
        text origin "AGENT | SYNC | MANUAL"
        text agent_id FK
        text activity_id FK
        text external_id
        text note
        text voided_at
        text created_at
    }

    price {
        text asset_id PK
        text currency PK
        text date PK "YYYY-MM-DD"
        text close "decimal"
        text fetched_at "ISO UTC"
    }

    tool_call {
        text id PK
        text user_id FK
        text agent_id FK
        text tool_name
        text arguments "JSON"
        text status "OK | ERROR"
        int duration_ms
        text activity_id FK
        text created_at
    }

    exchange_connection {
        text id PK
        text user_id FK
        text account_id FK
        text encrypted_key
        text encrypted_secret
        int key_version
        text cursor
        text locked_at
        text last_sync_at
        text last_error
        text created_at
    }
```

### Resumen de tablas

| Tabla | Ámbito | Propósito |
| --- | --- | --- |
| `user_settings` | Usuario | Moneda base única (`base_currency`), zona horaria y *locale*. |
| `platform` | Global | Exchanges y brokers (Kraken creado en el seed). |
| `account` | Usuario | Cuenta concreta de un usuario dentro de una plataforma. |
| `asset` | Global / Usuario | Catálogo de activos `KRAKEN` y `YAHOO` (globales) o `MANUAL` (propios de un usuario). |
| `agent` | Usuario | Identidad de cada cliente MCP conectado vía OAuth, con su `callsign` único. |
| `activity` | Usuario | Registro inmutable de auditoría de cada cambio (operaciones, *undo*, sincronizaciones, cuentas, agentes). |
| `operation` | Usuario | Operaciones `BUY` y `SELL` con importes decimales exactos, origen y marca de anulación (`voided_at`). |
| `price` | Global | Cierre diario por activo, moneda y día UTC con timestamp de obtención (`fetched_at`). |
| `tool_call` | Usuario | Traza de cada llamada MCP para auditoría y control de *rate limit*. |
| `exchange_connection` | Usuario | Credenciales cifradas *read-only* de exchange, cursor de paginación y lock de sincronización. |

---

## 7. Estructuras de datos de dominio (en memoria)

Son los contratos TypeScript que cruzan entre los puntos de entrada (MCP, Dashboard, Scheduler) y `src/core/`:

- **`Actor`** (`src/core/actor.ts`): unión discriminada que identifica quién ejecuta la acción sin aceptarlo nunca como input de herramienta.
  - `{ kind: "human", userId }`
  - `{ kind: "agent", userId, agentId, callsign }`
  - `{ kind: "sync", userId, startedBy }`
- **`OperationInput`** (`src/core/operations/write.ts`): entrada de una operación (`accountId`, `asset`, `type: "BUY" | "SELL"`, `quantity`, `unitPrice`, `fee`, `currency`, `executedAt` con offset, `note`, `externalId` solo para sync).
- **`AddOperationsResult`** (`src/core/operations/write.ts`): resultado discriminado de escritura (`written` con `activityId` y `operations`, `rejected` con `errors`, o `warnings` que requieren reenvío con el mismo `requestId` y `acceptWarnings: true`).
- **`PositionView` y `Portfolio`** (`src/core/portfolio.ts`): vista calculada bajo demanda con `quantity`, `averageCost`, `invested`, `price`, `priceAt`, `priceStale`, `marketValue`, `weight`, `dayChange`, `dayChangePct`, `unrealized`, `realized`, `unreviewed`, desglose `byAccount` y `totals` del portfolio.
- **`SyncResult`** (`src/core/sync.ts`): resumen de una sincronización (`activityId`, `status`, `written`, `adopted`, `skipped`, `skippedOtherCurrency`, `hasMore`, `error`).
