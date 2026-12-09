import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import {
  addConnection,
  addOperations,
  deleteUserAccount,
  getActivityItem,
  getAllocation,
  getAssetDetail,
  getPortfolio,
  getPosition,
  getValueSeries,
  listAccounts,
  listActivity,
  listAgents,
  listConnections,
  listOperations,
  markActivityReviewed,
  removeAgent,
  removeConnection,
  resolveAgent,
  restoreOperation,
  syncNow,
  undoActivity,
  updateAgent,
  voidOperation,
} from "@/core";
import type { Actor, AgentActor, Deps } from "@/core";
import { rawQuery } from "@/db/raw";
import { runTool } from "@/mcp/run-tool";
import { tools } from "@/mcp/tools";
import { makeAccount, makeUser, op, seedConsent, seedOAuthClient } from "../helpers";
import { makeConnection, makeSyncTestDeps, type SyncTestDeps } from "../sync-helpers";

// The anti-goal "one user can read or change the data of a different user" (spec 2, 10, 12). User A
// has data of each kind; user B and an agent of user B call each core function and each tool with
// the identifiers of user A. They get nothing of user A, and no record of user A changes.
// Plans 2 and 3 add cases to this file: they reuse makeTwoUsers and snapshotOfUser.

// A text that is only in the data of user A: the name of its account, of its MANUAL asset, and of
// its agent, and the note of its operations. It has letters that are not hexadecimal, thus no
// random id holds it.
const MARKER = "Zqx-marker-of-user-A";

// One OAuth client for the two users, as a client of a Client ID Metadata Document is: its client
// id is its URL, the same for each user.
const SHARED_CLIENT_ID = "https://claude.example.test/oauth/client-metadata.json";

export type UserA = {
  userId: string;
  human: Actor;
  agent: AgentActor;
  marker: string;
  accountId: string;
  agentId: string;
  requestId: string;
  activityId: string; // the OPERATIONS_ADDED item of the agent: not reviewed, and it can be undone
  activityIds: string[]; // each activity item of user A
  operationId: string; // an operation that is not void
  voidedOperationId: string;
  manualAssetId: string;
  manualSymbol: string;
  krakenAssetId: string; // the global BTC asset, which user A holds
};

export type UserB = { userId: string; human: Actor; agent: AgentActor };

// User A with an account, KRAKEN and MANUAL operations (one of them void), an agent, activity
// items, a tool trace, a consent, and OAuth tokens. User B with an agent of the same OAuth client,
// and no other data. The agents are made as the MCP route makes them: resolveAgent.
export async function makeTwoUsers(deps: Deps): Promise<{ A: UserA; B: UserB }> {
  await seedOAuthClient(deps, SHARED_CLIENT_ID, "Claude");

  const a = await makeUser(deps, { timeZone: "Europe/Madrid", baseCurrency: "EUR" });
  await seedConsent(deps, a.userId, SHARED_CLIENT_ID, deps.now().toISOString());
  await seedTokens(deps, a.userId, SHARED_CLIENT_ID);
  const agentA = await resolveAgent(deps, { userId: a.userId, clientId: SHARED_CLIENT_ID });
  await updateAgent(deps, a.human, agentA.agentId, { name: `Agent ${MARKER}` });

  // The account through the tool, thus user A also has a trace.
  const created = await runTool(deps, agentA, "create_account", { platformName: "Kraken", name: `Main ${MARKER}` });
  const accountId = (created.structuredContent as { id: string }).id;

  const manualSymbol = "ACME";
  const requestId = "a-write-1";
  const written = await runTool(deps, agentA, "add_operations", {
    requestId,
    operations: [
      op({ accountId, quantity: "1", note: `First ${MARKER}` }),
      op({ accountId, quantity: "2", executedAt: "2026-12-02T10:00:00Z", note: `Second ${MARKER}` }),
      op({
        accountId,
        asset: { source: "MANUAL", symbol: manualSymbol, name: `Acme ${MARKER}`, assetClass: "STOCK" },
        quantity: "10",
        unitPrice: "5",
        note: `Third ${MARKER}`,
      }),
    ],
  });
  const result = written.structuredContent as {
    status: string;
    activityId: string;
    operations: { id: string; asset: { id: string; source: string } }[];
  };
  if (result.status !== "written") throw new Error(`The write of user A gave ${JSON.stringify(written)}`);
  const [first, second, manual] = result.operations;
  const voided = await runTool(deps, agentA, "void_operation", { operationId: second.id });
  if (voided.isError) throw new Error(`The void of user A gave ${JSON.stringify(voided)}`);

  const { items } = await listActivity(deps, a.human, { limit: 100 });
  const A: UserA = {
    ...a,
    agent: agentA,
    marker: MARKER,
    accountId,
    agentId: agentA.agentId,
    requestId,
    activityId: result.activityId,
    activityIds: items.map((i) => i.id),
    operationId: first.id,
    voidedOperationId: second.id,
    manualAssetId: manual.asset.id,
    manualSymbol,
    krakenAssetId: first.asset.id,
  };

  const b = await makeUser(deps, { timeZone: "Europe/Madrid", baseCurrency: "EUR" });
  await seedConsent(deps, b.userId, SHARED_CLIENT_ID, deps.now().toISOString());
  const agentB = await resolveAgent(deps, { userId: b.userId, clientId: SHARED_CLIENT_ID });
  return { A, B: { ...b, agent: agentB } };
}

// An access token and a refresh token of the user for the client, as Better Auth stores them.
async function seedTokens(deps: Deps, userId: string, clientId: string): Promise<void> {
  const at = deps.now().getTime();
  const refreshId = randomUUID();
  await rawQuery(
    deps.db,
    "INSERT INTO oauth_refresh_token (id, token, client_id, user_id, expires_at, created_at, scopes) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [refreshId, randomUUID(), clientId, userId, at + 3_600_000, at, '["openid"]'],
  );
  await rawQuery(
    deps.db,
    "INSERT INTO oauth_access_token (id, token, client_id, user_id, refresh_id, expires_at, created_at, scopes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    [randomUUID(), randomUUID(), clientId, userId, refreshId, at + 3_600_000, at, '["openid"]'],
  );
}

// The tables of the tracker that the snapshot must hold. A rename of one of them must not take it
// out of the snapshot with no error.
const TRACKER_USER_TABLES = [
  "account",
  "activity",
  "agent",
  "asset",
  "exchange_connection",
  "operation",
  "tool_call",
  "user_settings",
];

// Each row of each user table for the user, by table name. A user table is a table with a column
// `user_id` or `owner_user_id` (the MANUAL assets), found in the schema of the database, thus a new
// table of plans 2 and 3 is in the snapshot with no change. The `user` row is also in it. The rows
// of a table are sorted by their JSON text, thus the snapshot does not depend on the read sequence.
export async function snapshotOfUser(deps: Deps, userId: string): Promise<Record<string, Record<string, unknown>[]>> {
  const tables = await rawQuery(deps.db, "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name");
  const snapshot: Record<string, Record<string, unknown>[]> = {};
  for (const { name } of tables) {
    const table = String(name);
    const columns = (await rawQuery(deps.db, `PRAGMA table_info("${table}")`)).map((c) => String(c.name));
    const column = table === "user" ? "id" : columns.find((c) => c === "user_id" || c === "owner_user_id");
    if (column === undefined) continue;
    const rows = await rawQuery(deps.db, `SELECT * FROM "${table}" WHERE "${column}" = ?`, [userId]);
    snapshot[table] = rows.sort((x, y) => compareText(JSON.stringify(x), JSON.stringify(y)));
  }
  const absent = TRACKER_USER_TABLES.filter((t) => !(t in snapshot));
  if (absent.length) throw new Error(`snapshotOfUser found no user column in: ${absent.join(", ")}`);
  return snapshot;
}

function compareText(x: string, y: string): number {
  return x < y ? -1 : x > y ? 1 : 0;
}

describe("the isolation of the users", () => {
  let deps: SyncTestDeps;
  let A: UserA;
  let B: UserB;

  beforeEach(async () => {
    deps = await makeSyncTestDeps();
    ({ A, B } = await makeTwoUsers(deps));
  });

  it("gives user B and its agent nothing of user A, and changes no record of user A", async () => {
    // Plan 3, Task 6: user A also has an exchange connection, with no order.
    const connectionIdOfA = await makeConnection(deps, A.human, []);
    // The data of the test: the marker is in each kind of data of user A, and in no data of user B.
    const before = await snapshotOfUser(deps, A.userId);
    for (const table of ["account", "asset", "agent", "operation", "activity", "tool_call"])
      expect(JSON.stringify(before[table]), table).toContain(A.marker);
    expect(before.operation).toHaveLength(3);
    expect(before.oauth_consent).toHaveLength(1);
    expect(before.oauth_access_token).toHaveLength(1);
    expect(JSON.stringify(await snapshotOfUser(deps, B.userId))).not.toContain(A.marker);
    expect(B.agent.agentId).not.toBe(A.agentId); // the same OAuth client is a different agent for each user

    // reads give nothing of user A
    expect((await listOperations(deps, B.human, { accountId: A.accountId })).operations).toEqual([]);
    expect((await listOperations(deps, B.agent, { accountId: A.accountId, includeVoided: true })).operations).toEqual([]);
    expect((await getPortfolio(deps, B.human)).positions).toEqual([]);
    expect((await listActivity(deps, B.human, {})).items.every((i) => !A.activityIds.includes(i.id))).toBe(true);
    expect((await listAgents(deps, B.human)).map((g) => g.id)).not.toContain(A.agentId);
    expect((await listAgents(deps, B.human, { includeRemoved: true })).map((g) => g.id)).not.toContain(A.agentId);
    expect(await listAccounts(deps, B.human)).toEqual([]);
    expect((await getValueSeries(deps, B.human, { period: "ALL" })).points).toEqual([]);
    expect(await listConnections(deps, B.human)).toEqual([]);
    expect(await getAllocation(deps, B.human, {})).toMatchObject({ total: "0", byAsset: { rows: [] }, byAccount: { rows: [] }, byPlatform: { rows: [] } });
    expect(await listConnections(deps, B.agent)).toEqual([]);

    // calls with the identifiers of user A fail and change nothing
    for (const call of [
      () => getActivityItem(deps, B.human, A.activityId),
      () => markActivityReviewed(deps, B.human, A.activityId),
      () => undoActivity(deps, B.human, A.activityId),
      () => voidOperation(deps, B.agent, A.operationId),
      () => restoreOperation(deps, B.agent, A.voidedOperationId),
      () => updateAgent(deps, B.human, A.agentId, { name: "x" }),
      () => removeAgent(deps, B.human, A.agentId),
      () => getPosition(deps, B.human, A.manualAssetId),
      () => getPosition(deps, B.human, A.krakenAssetId), // a global asset: user B holds none of it
      () => getAssetDetail(deps, B.human, { assetId: A.manualAssetId }),
      () => getAssetDetail(deps, B.human, { assetId: A.krakenAssetId }),
      () => syncNow(deps, B.human, { connectionId: connectionIdOfA }),
      () => syncNow(deps, B.agent, { connectionId: connectionIdOfA }),
      () => removeConnection(deps, B.human, connectionIdOfA),
    ])
      await expect(call()).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await addOperations(deps, B.agent, { requestId: "x", operations: [op({ accountId: A.accountId })] })).toMatchObject({
      status: "rejected",
      errors: [{ code: "ACCOUNT_NOT_FOUND" }],
    });
    // The account of user A is not a Kraken account of user B.
    await expect(addConnection(deps, B.human, { apiKey: "a", apiSecret: "b", accountId: A.accountId })).rejects.toMatchObject({
      code: "ACCOUNT_NOT_FOUND",
    });
    // The account of user A is not an account of user B: no allocation of it, for the human and for the agent.
    for (const actor of [B.human, B.agent])
      await expect(getAllocation(deps, actor, { accountId: A.accountId })).rejects.toMatchObject({ code: "ACCOUNT_NOT_FOUND" });

    // each tool, through runTool with the agent of user B and the identifiers of user A
    const argsWithIdsOfA: Record<string, unknown> = {
      get_context: {},
      search_assets: { query: A.marker }, // the name of the MANUAL asset of user A
      create_account: { platformName: "Kraken", name: "Main" },
      add_operations: {
        requestId: A.requestId, // the request id of the write of user A: it must not give its result
        operations: [op({ accountId: A.accountId, asset: { source: "MANUAL", symbol: A.manualSymbol } })],
      },
      list_operations: { accountId: A.accountId, includeVoided: true },
      void_operation: { operationId: A.operationId },
      restore_operation: { operationId: A.voidedOperationId },
      get_portfolio: {},
      get_allocation: { accountId: A.accountId },
      get_sync_status: {},
      sync_now: { connectionId: connectionIdOfA },
    };
    expect(Object.keys(argsWithIdsOfA).sort()).toEqual(tools.map((t) => t.name).sort()); // a new tool needs its case
    for (const t of tools) expect(JSON.stringify(await runTool(deps, B.agent, t.name, argsWithIdsOfA[t.name])), t.name).not.toContain(A.marker);
    expect((await runTool(deps, B.agent, "get_allocation", { accountId: A.accountId })).content[0].text).toMatch(/^ACCOUNT_NOT_FOUND: /);
    // The sync tools: the connection of user A is not found, and user B has no connection.
    expect((await runTool(deps, B.agent, "sync_now", { connectionId: connectionIdOfA })).content[0].text).toMatch(/^NOT_FOUND: /);
    expect((await runTool(deps, B.agent, "get_sync_status", {})).structuredContent).toEqual({ connections: [] });

    // The MANUAL symbol of user A is not an asset of user B: in its own account, user B must give
    // the details, and its write makes a different asset.
    const [accountOfB] = await listAccounts(deps, B.human); // from create_account above
    const manualOfB = { source: "MANUAL" as const, symbol: A.manualSymbol };
    expect(
      await addOperations(deps, B.agent, { requestId: "b-1", operations: [op({ accountId: accountOfB.id, asset: manualOfB })] }),
    ).toMatchObject({ status: "rejected", errors: [{ code: "ASSET_DETAILS_REQUIRED" }] });
    const writtenByB = await addOperations(deps, B.agent, {
      requestId: "b-2",
      operations: [op({ accountId: accountOfB.id, asset: { ...manualOfB, name: "Acme", assetClass: "STOCK" } })],
    });
    expect(writtenByB).toMatchObject({ status: "written" });
    if (writtenByB.status === "written") expect(writtenByB.operations[0].asset.id).not.toBe(A.manualAssetId);

    expect(await snapshotOfUser(deps, A.userId)).toEqual(before); // no record of user A changed
  });

  // Plan 2, Task 9: the deletion of a user account.
  it("deletes each record of user A, and keeps the data of user B and the global catalogue", async () => {
    await rawQuery(
      deps.db,
      "INSERT INTO exchange_connection (id, user_id, account_id, encrypted_key, encrypted_secret, key_version, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [randomUUID(), A.userId, A.accountId, "k", "s", 1, deps.now().toISOString()],
    );
    const accountOfB = await makeAccount(deps, B.human);
    expect(await addOperations(deps, B.agent, { requestId: "b-1", operations: [op({ accountId: accountOfB.id })] })).toMatchObject({
      status: "written",
    });
    expect((await snapshotOfUser(deps, A.userId)).exchange_connection).toHaveLength(1);
    // An OAuth client of user A and its resource link: the link has no user column, thus snapshotOfUser does not see it.
    // The test database has its foreign keys on, thus this passes by the cascade too; on a remote database only the query removes it.
    await rawQuery(deps.db, "INSERT INTO oauth_resource (id, identifier, name) VALUES (?, ?, ?)", [randomUUID(), "res-of-A", "r"]);
    await rawQuery(deps.db, "INSERT INTO oauth_client (id, client_id, user_id, redirect_uris) VALUES (?, ?, ?, ?)", [randomUUID(), "client-of-A", A.userId, "[]"]);
    await rawQuery(deps.db, "INSERT INTO oauth_client_resource (id, client_id, resource_id) VALUES (?, ?, ?)", [randomUUID(), "client-of-A", "res-of-A"]);

    // A session and a linked GitHub login (it holds the access token of GitHub) of each user, as Better Auth makes them.
    const at = deps.now().getTime();
    for (const u of [A, B]) {
      await rawQuery(deps.db, "INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES (?, ?, ?, ?, ?, ?)", [
        randomUUID(), at + 3_600_000, randomUUID(), at, at, u.userId,
      ]);
      await rawQuery(
        deps.db,
        "INSERT INTO auth_account (id, account_id, provider_id, user_id, access_token, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [randomUUID(), randomUUID(), "github", u.userId, "gho_test", at, at],
      );
    }
    const before = await snapshotOfUser(deps, A.userId);
    expect(before.session).toHaveLength(1);
    expect(before.auth_account).toHaveLength(1);
    const ofB = await snapshotOfUser(deps, B.userId);

    await deleteUserAccount(deps, A.human);
    expect(await rawQuery(deps.db, "SELECT id FROM oauth_client_resource WHERE client_id = 'client-of-A'")).toHaveLength(0);
    expect(await snapshotOfUser(deps, B.userId)).toEqual(ofB); // each record of user B stays, also its session and its login

    // snapshotOfUser reads each table with a user column from the schema, thus a new table is checked with no change
    for (const [table, rows] of Object.entries(await snapshotOfUser(deps, A.userId))) expect(rows, table).toEqual([]);
    expect((await getPortfolio(deps, B.human)).positions).toHaveLength(1); // the data of user B stays
    expect(await rawQuery(deps.db, "SELECT id FROM asset WHERE source = 'KRAKEN'")).not.toHaveLength(0); // the global catalogue stays
    await expect(deleteUserAccount(deps, B.agent)).rejects.toMatchObject({ code: "NOT_ALLOWED" }); // an agent cannot delete a user account
    expect((await getPortfolio(deps, B.human)).positions).toHaveLength(1);
  });

  it("changes no record of user A when user B deletes its user account", async () => {
    const before = await snapshotOfUser(deps, A.userId);
    await deleteUserAccount(deps, B.human);
    expect(await snapshotOfUser(deps, A.userId)).toEqual(before);
    expect(await snapshotOfUser(deps, B.userId)).toEqual(expect.objectContaining({ user: [], operation: [] }));
  });
});
