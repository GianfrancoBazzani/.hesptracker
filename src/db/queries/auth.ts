// The queries on the tables of Better Auth that the core needs: the name of an OAuth client, the time
// of a consent, the revocation of the tokens and the consent of a client, and the check that a user exists.
import { and, desc, eq } from "drizzle-orm";
import { oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, user } from "../auth-schema";
import { inTransaction, type Db } from "../client";

// True if the user account exists. The deletion of a user account removes it.
export async function userExists(db: Db, userId: string): Promise<boolean> {
  const rows = await db.select({ id: user.id }).from(user).where(eq(user.id, userId)).limit(1);
  return rows.length > 0;
}

// The name that an OAuth client gave when it registered, or null.
export async function getOAuthClientName(db: Db, clientId: string): Promise<string | null> {
  const rows = await db
    .select({ name: oauthClient.name })
    .from(oauthClient)
    .where(eq(oauthClient.clientId, clientId))
    .limit(1);
  return rows[0]?.name ?? null;
}

// The time of the most recent consent of the user to the client, as ISO 8601 UTC, or null.
export async function getLatestConsentTime(db: Db, userId: string, clientId: string): Promise<string | null> {
  const rows = await db
    .select({ at: oauthConsent.updatedAt })
    .from(oauthConsent)
    .where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)))
    .orderBy(desc(oauthConsent.updatedAt))
    .limit(1);
  return rows[0]?.at.toISOString() ?? null;
}

// Deletes the access tokens, the refresh tokens, and the consent of the user for the client.
// The client must then ask for a new consent.
export async function revokeClientForUser(db: Db, userId: string, clientId: string): Promise<void> {
  await inTransaction(db, async (tx) => {
    await tx
      .delete(oauthAccessToken)
      .where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, clientId)));
    await tx
      .delete(oauthRefreshToken)
      .where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, clientId)));
    await tx.delete(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)));
  });
}
