import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema";

// The tables of the tracker (spec 6.1). Better Auth owns the tables of src/db/auth-schema.ts.
// Each id is crypto.randomUUID(). Each time is an ISO 8601 UTC string, for example
// "2026-12-08T14:02:00.000Z"; a price day is "YYYY-MM-DD". Each amount is a decimal string.
// A foreign key is checked at once, thus a write inserts the parent row first.

// An exchange or a broker. The seed adds Kraken.
export const platform = sqliteTable(
  "platform",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
  },
  (t) => [uniqueIndex("platform_slug_uidx").on(t.slug)],
);

// An account of a user on a platform.
export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    platformId: text("platform_id")
      .notNull()
      .references(() => platform.id),
    name: text("name").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

// The catalogue. An asset of a provider has no owner; a MANUAL asset belongs to one user.
export const asset = sqliteTable(
  "asset",
  {
    id: text("id").primaryKey(),
    source: text("source", { enum: ["KRAKEN", "YAHOO", "MANUAL"] }).notNull(),
    symbol: text("symbol").notNull(),
    name: text("name").notNull(),
    assetClass: text("asset_class").notNull(),
    ownerUserId: text("owner_user_id").references(() => user.id),
  },
  (t) => [
    uniqueIndex("asset_source_symbol_uidx")
      .on(t.source, t.symbol)
      .where(sql`owner_user_id IS NULL`),
    uniqueIndex("asset_source_symbol_owner_uidx")
      .on(t.source, t.symbol, t.ownerUserId)
      .where(sql`owner_user_id IS NOT NULL`),
  ],
);

// An agent: one record for each MCP client of a user (spec 7.2).
export const agent = sqliteTable(
  "agent",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    oauthClientId: text("oauth_client_id").notNull(),
    callsign: text("callsign").notNull(),
    name: text("name").notNull(),
    lastSeenAt: text("last_seen_at").notNull(),
    removedAt: text("removed_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("agent_user_id_idx").on(t.userId),
    uniqueIndex("agent_user_id_oauth_client_id_uidx").on(t.userId, t.oauthClientId),
    uniqueIndex("agent_user_id_callsign_uidx").on(t.userId, t.callsign),
  ],
);

// The record of each change. It is not deleted and not changed, but for its review time.
export const activity = sqliteTable(
  "activity",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    actor: text("actor", { enum: ["HUMAN", "AGENT", "SYNC"] }).notNull(),
    agentId: text("agent_id").references(() => agent.id),
    type: text("type", {
      enum: [
        "OPERATIONS_ADDED",
        "OPERATION_VOIDED",
        "OPERATION_RESTORED",
        "UNDO",
        "ACCOUNT_CREATED",
        "CONNECTION_ADDED",
        "CONNECTION_REMOVED",
        "AGENT_ADDED",
        "AGENT_REMOVED",
        "SYNC_RUN",
      ],
    }).notNull(),
    status: text("status", { enum: ["DONE", "FAILED"] }).notNull(),
    data: text("data").notNull(), // JSON text
    requestId: text("request_id"),
    reviewedAt: text("reviewed_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("activity_user_id_idx").on(t.userId),
    uniqueIndex("activity_agent_id_request_id_uidx")
      .on(t.agentId, t.requestId)
      .where(sql`request_id IS NOT NULL`),
  ],
);

// A BUY or a SELL. The pair (account, external id) is unique when the external id is present.
export const operation = sqliteTable(
  "operation",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    accountId: text("account_id")
      .notNull()
      .references(() => account.id),
    assetId: text("asset_id")
      .notNull()
      .references(() => asset.id),
    type: text("type", { enum: ["BUY", "SELL"] }).notNull(),
    quantity: text("quantity").notNull(),
    unitPrice: text("unit_price").notNull(),
    fee: text("fee").notNull(),
    currency: text("currency").notNull(),
    executedAt: text("executed_at").notNull(),
    origin: text("origin", { enum: ["AGENT", "SYNC", "MANUAL"] }).notNull(),
    agentId: text("agent_id").references(() => agent.id),
    activityId: text("activity_id").references(() => activity.id),
    externalId: text("external_id"),
    note: text("note"),
    voidedAt: text("voided_at"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("operation_user_id_idx").on(t.userId),
    index("operation_user_id_executed_at_idx").on(t.userId, t.executedAt),
    uniqueIndex("operation_account_id_external_id_uidx")
      .on(t.accountId, t.externalId)
      .where(sql`external_id IS NOT NULL`),
  ],
);

// One price for each asset, currency, and UTC day. The record of the current day holds the most recent price.
export const price = sqliteTable(
  "price",
  {
    assetId: text("asset_id")
      .notNull()
      .references(() => asset.id),
    currency: text("currency").notNull(),
    date: text("date").notNull(),
    close: text("close").notNull(),
    fetchedAt: text("fetched_at").notNull(),
    observedAt: text("observed_at"),
  },
  (t) => [primaryKey({ columns: [t.assetId, t.currency, t.date] })],
);

// The trace of the MCP calls.
export const toolCall = sqliteTable(
  "tool_call",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    agentId: text("agent_id")
      .notNull()
      .references(() => agent.id),
    toolName: text("tool_name").notNull(),
    arguments: text("arguments").notNull(), // JSON text
    status: text("status", { enum: ["OK", "ERROR"] }).notNull(),
    durationMs: integer("duration_ms").notNull(),
    activityId: text("activity_id").references(() => activity.id),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("tool_call_user_id_idx").on(t.userId),
    index("tool_call_agent_id_created_at_idx").on(t.agentId, t.createdAt),
  ],
);

// The read-only key of an exchange for one account. The key and the secret are encrypted (plan 3).
export const exchangeConnection = sqliteTable(
  "exchange_connection",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    accountId: text("account_id")
      .notNull()
      .references(() => account.id),
    encryptedKey: text("encrypted_key").notNull(),
    encryptedSecret: text("encrypted_secret").notNull(),
    keyVersion: integer("key_version").notNull(),
    cursor: text("cursor"),
    lockedAt: text("locked_at"),
    lastSyncAt: text("last_sync_at"),
    lastError: text("last_error"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [
    index("exchange_connection_user_id_idx").on(t.userId),
    uniqueIndex("exchange_connection_account_id_uidx").on(t.accountId),
  ],
);

// The preferences of a user. A user has no row until the first write (R12).
export const userSettings = sqliteTable("user_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id),
  baseCurrency: text("base_currency"),
  timeZone: text("time_zone"),
  locale: text("locale").notNull().default("en-US"),
});
