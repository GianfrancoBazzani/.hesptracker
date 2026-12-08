// The database client: createDb makes one Db with a queue that runs its operations one at a time,
// and inTransaction runs a function in one transaction. See AGENTS.md, "Database rules".
import { AsyncLocalStorage } from "node:async_hooks";
import {
  createClient,
  type Client,
  type InArgs,
  type InStatement,
  type Replicated,
  type ResultSet,
  type Transaction,
  type TransactionMode,
} from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";

// The database, or a transaction of it: both have the same query API.
export type Db = BaseSQLiteDatabase<"async", ResultSet>;

const OUTER_QUERY_IN_TRANSACTION =
  "A query used the database outside its open transaction. Inside a transaction, use the handle `tx` that it gives.";

// The calls of the sqlite client are synchronous, thus two connections of one process to one file
// cannot wait for each other: a write while a transaction of the other connection is open fails at
// once with SQLITE_BUSY. The gate makes the operations of one Db wait in a queue (a promise chain).
// A transaction holds the gate until it commits or rolls back.
class Gate {
  private tail: Promise<void> = Promise.resolve();
  // Set while the function of a transaction runs, so that a query on the outer Db fails fast.
  readonly transactionScope = new AsyncLocalStorage<true>();

  // Waits for the operations before it, then gives the function that opens the gate again.
  async enter(): Promise<() => void> {
    if (this.transactionScope.getStore()) throw new Error(OUTER_QUERY_IN_TRANSACTION);
    let leave!: () => void;
    const held = new Promise<void>((resolve) => (leave = resolve));
    const before = this.tail;
    this.tail = before.then(() => held);
    await before;
    return leave;
  }
}

// A libsql Client whose operations go through the gate. Drizzle (ours and the adapter of
// Better Auth) receives this client, thus each drizzle instance on it uses the same queue.
class GatedClient implements Client {
  constructor(
    private readonly raw: Client,
    private readonly gate: Gate,
    // A statement that runs on the connection before each operation, or null.
    private readonly prepare: string | null,
  ) {}

  get closed(): boolean {
    return this.raw.closed;
  }

  get protocol(): string {
    return this.raw.protocol;
  }

  private async exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const leave = await this.gate.enter();
    try {
      if (this.prepare) await this.raw.execute(this.prepare);
      return await operation();
    } finally {
      leave();
    }
  }

  execute(stmt: InStatement): Promise<ResultSet>;
  execute(sql: string, args?: InArgs): Promise<ResultSet>;
  execute(stmtOrSql: InStatement | string, args?: InArgs): Promise<ResultSet> {
    return this.exclusive(() =>
      typeof stmtOrSql === "string" ? this.raw.execute(stmtOrSql, args) : this.raw.execute(stmtOrSql),
    );
  }

  batch(stmts: Array<InStatement | [string, InArgs?]>, mode?: TransactionMode): Promise<ResultSet[]> {
    return this.exclusive(() => this.raw.batch(stmts, mode));
  }

  migrate(stmts: InStatement[]): Promise<ResultSet[]> {
    return this.exclusive(() => this.raw.migrate(stmts));
  }

  executeMultiple(sql: string): Promise<void> {
    return this.exclusive(() => this.raw.executeMultiple(sql));
  }

  sync(): Promise<Replicated> {
    return this.exclusive(() => this.raw.sync());
  }

  async transaction(mode?: TransactionMode): Promise<Transaction> {
    const leave = await this.gate.enter();
    try {
      if (this.prepare) await this.raw.execute(this.prepare);
      return new GatedTransaction(await this.raw.transaction(mode), leave);
    } catch (error) {
      leave();
      throw error;
    }
  }

  close(): void {
    this.raw.close();
  }

  reconnect(): void {
    this.raw.reconnect();
  }
}

// A transaction that opens the gate again when it ends: commit, rollback, or close.
class GatedTransaction implements Transaction {
  private left = false;

  constructor(
    private readonly raw: Transaction,
    private readonly leaveGate: () => void,
  ) {}

  get closed(): boolean {
    return this.raw.closed;
  }

  private leave(): void {
    if (this.left) return;
    this.left = true;
    this.leaveGate();
  }

  execute(stmt: InStatement): Promise<ResultSet> {
    return this.raw.execute(stmt);
  }

  batch(stmts: InStatement[]): Promise<ResultSet[]> {
    return this.raw.batch(stmts);
  }

  executeMultiple(sql: string): Promise<void> {
    return this.raw.executeMultiple(sql);
  }

  async commit(): Promise<void> {
    try {
      await this.raw.commit();
    } finally {
      this.leave();
    }
  }

  async rollback(): Promise<void> {
    try {
      await this.raw.rollback();
    } finally {
      this.leave();
    }
  }

  close(): void {
    try {
      this.raw.close();
    } finally {
      this.leave();
    }
  }
}

// One Db for each database. For a local file, the foreign keys are on for each operation, on
// each connection (spec 6.1). For a remote database, the server decides; no rule depends on a FK.
export function createDb(url: string, authToken?: string): Db {
  const gate = new Gate();
  const prepare = url.startsWith("file:") ? "PRAGMA foreign_keys = ON" : null;
  const client = new GatedClient(createClient({ url, authToken }), gate, prepare);
  const db = drizzle({ client });
  // Each transaction of this Db, also one of db.transaction, runs its function in the scope of the
  // gate, so that a query on the outer Db inside it fails fast. Without the scope it waits for the
  // gate that its own transaction holds, and every later query of the process waits too.
  const open = db.transaction.bind(db);
  db.transaction = (fn, config) => open((tx) => gate.transactionScope.run(true, () => fn(tx)), config);
  return db;
}

// Runs fn in one transaction. A write of more than one record uses it. Given a transaction
// handle, fn gets a savepoint of that transaction.
export function inTransaction<T>(db: Db, fn: (tx: Db) => Promise<T>): Promise<T> {
  return db.transaction((tx) => fn(tx));
}
