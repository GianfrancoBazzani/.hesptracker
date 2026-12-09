import type { ReactNode } from "react";
import { getAssetDetailAction } from "@/app/actions/position";
import { CommandPalette } from "@/components/command-palette";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { PageRefresh } from "@/components/page-refresh";
import { TimeZoneInit } from "@/components/time-zone-init";
import { getSettings, listAgents } from "@/core";
import { getDeps } from "@/lib/deps";
import { requireHumanActor } from "@/lib/session";
import { getRequestPortfolio } from "@/app/(app)/portfolio";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const actor = await requireHumanActor();
  const deps = getDeps();
  const [settings, agents, portfolio] = await Promise.all([
    getSettings(deps, actor), listAgents(deps, actor), getRequestPortfolio(),
  ]);
  const display = { now: deps.now().toISOString(), timeZone: settings.timeZone, locale: settings.locale };
  const symbols = portfolio.positions.map((p) => ({ assetId: p.asset.id, symbol: p.asset.symbol, name: p.asset.name }));
  return (
    <div className="page-column flex min-h-dvh flex-col">
      <Header />
      <main className="flex flex-1 flex-col gap-14 pt-12 pb-14">{children}</main>
      <Footer agents={agents.length} display={display} />
      <CommandPalette symbols={symbols} onLoadAsset={getAssetDetailAction} display={display} />
      <PageRefresh />
      {settings.timeZone === null && <TimeZoneInit />}
    </div>
  );
}
