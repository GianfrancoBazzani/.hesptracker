import type { Amount } from "../decimal";

// An operation as a result gives it (contract). Task 10 adds the read functions of this file.
export type OperationView = {
  id: string;
  accountId: string;
  accountName: string;
  asset: { id: string; source: string; symbol: string; name: string; assetClass: string };
  type: "BUY" | "SELL";
  quantity: Amount;
  unitPrice: Amount;
  fee: Amount;
  amount: Amount; // quantity × unitPrice
  currency: string;
  executedAt: string;
  origin: "AGENT" | "SYNC" | "MANUAL";
  agentCallsign: string | null;
  activityId: string | null;
  note: string | null;
  voidedAt: string | null;
};
