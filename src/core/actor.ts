// The author of each change (spec 5.2). The entry point gives the actor: the session cookie (human),
// the OAuth token of the MCP call (agent), or the run of the sync. Never an input of a tool.
export type Actor =
  | { kind: "human"; userId: string }
  | { kind: "agent"; userId: string; agentId: string; callsign: string }
  | { kind: "sync"; userId: string; startedBy: string }; // startedBy: "schedule", "human", or a callsign

export type AgentActor = Extract<Actor, { kind: "agent" }>;
