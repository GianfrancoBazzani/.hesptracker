import type { Amount } from "@/core/decimal";

// The price providers supported by the tracker: Kraken (crypto) and Yahoo Finance (stocks/ETFs/funds).
export type PriceSource = "KRAKEN" | "YAHOO";
export type AssetSource = PriceSource | "MANUAL";

export function isPriceSource(source: string): source is PriceSource {
  return source === "KRAKEN" || source === "YAHOO";
}

export type PriceAssetMatch = { symbol: string; name: string; assetClass: string };
export type CurrentPrice = { price: Amount; at: string; name?: string; assetClass?: string };

// The source of the market prices.
export interface PriceProvider {
  source: PriceSource;
  searchAssets(query: string, currency: string | null): Promise<PriceAssetMatch[]>;
  getCurrentPrice(symbol: string, currency: string): Promise<CurrentPrice | null>; // null: the provider does not know the pair
  getDailyPrices(symbol: string, currency: string, fromDay: string): Promise<{ date: string; close: Amount }[]>;
}
