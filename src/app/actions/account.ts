"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { deleteUserAccount } from "@/core";
import { auth } from "@/lib/auth";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { runAction } from "./run-action";

export async function signOutAction() {
  await auth.api.signOut({ headers: await headers() });
  redirect("/sign-in");
}

export async function deleteAccountAction() {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const result = await runAction(() => deleteUserAccount(deps, actor), deps.log);
  if (!result.ok) return result;
  // The deletion removed the sessions too, thus a failure of the sign-out changes nothing: the cookie is already invalid.
  await auth.api.signOut({ headers: await headers() }).catch(() => {});
  redirect("/sign-in");
}
