// The actor of a change, and the check that only the human can call a function.
import { CoreError } from "./errors";

// The author of each change (spec 5.2). The entry point gives the actor: the session cookie (human),
// the OAuth token of the MCP call (agent), or the run of the sync. Never an input of a tool.
export type Actor =
  | { kind: "human"; userId: string }
  | { kind: "agent"; userId: string; agentId: string; callsign: string }
  | { kind: "sync"; userId: string; startedBy: string }; // startedBy: "schedule", "human", or a callsign

export type AgentActor = Extract<Actor, { kind: "agent" }>;

// For the functions that only the human can call: the settings, the agents, the review, and the undo.
export function requireHuman(actor: Actor): asserts actor is Extract<Actor, { kind: "human" }> {
  if (actor.kind !== "human")
    throw new CoreError("NOT_ALLOWED", "Only the human can do this, on the dashboard. Ask the user to do it there.");
}
