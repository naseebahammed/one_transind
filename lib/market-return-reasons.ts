// Pure (no imports) so `node --test` can load it. The ERP's SALES_RET_REASON_DESC values counted as market returns (damage and expiry).
export const MARKET_RETURN_REASONS = [
  "HHT-MARKET DAMAGE",
  "HHT-MARKET EXPIRED",
  "HHT-MARKET EXPIRY",
  "HHT-PACKAGE DAMAGE",
  "MARKET DAMAGE",
  "MARKET EXPIRED",
  "MARKET EXPIRY",
] as const;
