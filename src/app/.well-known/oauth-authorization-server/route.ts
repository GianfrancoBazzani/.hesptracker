import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/auth";

// The metadata of the authorization server (RFC 8414), at the root, for the clients that look there.
export const GET = oauthProviderAuthServerMetadata(auth);
