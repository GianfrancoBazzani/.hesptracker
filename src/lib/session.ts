// stub: plan 1 replaces this file. With no auth, no user has a session: each page goes to the Sign-in page.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Actor } from "@/core";

type Human = Extract<Actor, { kind: "human" }>;

export async function getHumanActor(): Promise<Human | null> {
  await headers(); // like the real session, it makes each page dynamic
  return null;
}

export async function requireHumanActor(): Promise<Human> {
  const actor = await getHumanActor();
  if (!actor) redirect("/sign-in");
  return actor;
}
