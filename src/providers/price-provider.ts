import type { Amount } from "@/core/decimal";

// The source of the market prices. Kraken is the provider of the first version (Task 8).
export interface PriceProvider {
  source: "KRAKEN";
  searchAssets(query: string, currency: string | null): Promise<{ symbol: string; name: string; assetClass: "CRYPTO" }[]>;
  getCurrentPrice(symbol: string, currency: string): Promise<{ price: Amount; at: string } | null>; // null: the provider does not know the pair
  getDailyPrices(symbol: string, currency: string, fromDay: string): Promise<{ date: string; close: Amount }[]>;
}
