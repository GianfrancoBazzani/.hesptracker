// The human actor of a page or an action, from the session cookie.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Actor } from "@/core/actor";
import { auth } from "@/lib/auth";

type HumanActor = Extract<Actor, { kind: "human" }>;

// The human actor of the session cookie, or null if there is no valid session.
export async function getHumanActor(): Promise<HumanActor | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? { kind: "human", userId: session.user.id } : null;
}

// The human actor of the session cookie. Without a valid session, it goes to the Sign-in page.
export async function requireHumanActor(): Promise<HumanActor> {
  const actor = await getHumanActor();
  if (!actor) redirect("/sign-in");
  return actor;
}
