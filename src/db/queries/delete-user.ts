import { eq, inArray } from "drizzle-orm";
import { inTransaction, type Db } from "../client";
import {
  auth_account,
  oauthAccessToken,
  oauthClient,
  oauthClientResource,
  oauthConsent,
  oauthRefreshToken,
  session,
  user,
} from "../auth-schema";
import { account, activity, agent, asset, exchangeConnection, operation, price, toolCall, userSettings } from "../schema";

// Deletes, in one transaction, each record of the user: the tool calls, the operations, the exchange
// connections, the activity, the agents, the accounts, the settings, the MANUAL assets of the user (and
// their prices), the OAuth tokens, consents, clients (and their resources), the sessions, the linked accounts, and the user.
// Children go first: on a remote database the foreign keys may be off, so no row relies on a cascade.
export async function deleteUserData(db: Db, userId: string): Promise<void> {
  await inTransaction(db, async (tx) => {
    const manualAssets = tx.select({ id: asset.id }).from(asset).where(eq(asset.ownerUserId, userId));
    await tx.delete(toolCall).where(eq(toolCall.userId, userId));
    await tx.delete(operation).where(eq(operation.userId, userId));
    await tx.delete(exchangeConnection).where(eq(exchangeConnection.userId, userId));
    await tx.delete(activity).where(eq(activity.userId, userId));
    await tx.delete(agent).where(eq(agent.userId, userId));
    await tx.delete(account).where(eq(account.userId, userId));
    await tx.delete(userSettings).where(eq(userSettings.userId, userId));
    await tx.delete(price).where(inArray(price.assetId, manualAssets));
    await tx.delete(asset).where(eq(asset.ownerUserId, userId));
    await tx.delete(oauthAccessToken).where(eq(oauthAccessToken.userId, userId));
    await tx.delete(oauthRefreshToken).where(eq(oauthRefreshToken.userId, userId));
    await tx.delete(oauthConsent).where(eq(oauthConsent.userId, userId));
    const clientsOfUser = tx.select({ clientId: oauthClient.clientId }).from(oauthClient).where(eq(oauthClient.userId, userId));
    await tx.delete(oauthClientResource).where(inArray(oauthClientResource.clientId, clientsOfUser));
    await tx.delete(oauthClient).where(eq(oauthClient.userId, userId));
    await tx.delete(session).where(eq(session.userId, userId));
    await tx.delete(auth_account).where(eq(auth_account.userId, userId));
    await tx.delete(user).where(eq(user.id, userId));
  });
}
