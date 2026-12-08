"use client";
import { SignInView } from "@/components/views/sign-in-view";
import { authClient } from "@/lib/auth-client";

export default function SignInPage() {
  return (
    <main className="page-column flex min-h-dvh flex-col justify-center">
      <SignInView onSignIn={() => authClient.signIn.social({ provider: "github", callbackURL: "/" })} />
    </main>
  );
}
