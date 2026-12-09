// Next.js calls `register` one time when the server starts, in each runtime. The start code needs
// the Node.js runtime (the process, the database, the Kraken client), thus it is in a separate
// file that only this runtime loads, as the Next.js guide of the instrumentation file says.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startNodeServer } = await import("./instrumentation-node");
    await startNodeServer();
  }
}
