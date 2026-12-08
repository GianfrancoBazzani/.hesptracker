// stub: plan 1 replaces this file with the client of Better Auth (plan 1, Task 2).
const notBuilt = async (): Promise<never> => {
  throw new Error("Plan 1 is not merged.");
};

export const authClient = {
  signIn: { social: (_: { provider: "github"; callbackURL?: string }) => notBuilt() },
  oauth2: { consent: (_: { accept: boolean }) => notBuilt() },
  signOut: () => notBuilt(),
};
