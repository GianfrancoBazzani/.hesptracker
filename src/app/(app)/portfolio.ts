import { cache } from "react";
import { getPortfolio } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";

// One portfolio read per request: the layout and a page both need it, and each read can refresh the prices.
export const getRequestPortfolio = cache(async () => getPortfolio(getDeps(), await requireHumanActor()));
