// An asset class in sentence case (STYLE.md 4.3): `REAL_ESTATE` shows as `Real estate`. `ETF` is an
// abbreviation, so it stays in capitals.
export function classLabel(assetClass: string): string {
  if (assetClass === "ETF") return assetClass;
  const words = assetClass.replaceAll("_", " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
