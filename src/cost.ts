import type { CostEstimate, PricingForModel, PricingTable, Usage } from "./types.js";

export function estimateCost(usage: Usage, pricing: PricingForModel): CostEstimate {
  const inputCost = (usage.inputTokens / 1_000_000) * pricing.inputPerMillion;
  const outputCost = (usage.outputTokens / 1_000_000) * pricing.outputPerMillion;
  return {
    inputCost,
    outputCost,
    totalCost: inputCost + outputCost,
    currency: pricing.currency ?? "USD",
    estimated: usage.estimated || pricing.estimated !== false,
    pricingSource: pricing.source
  };
}

export function resolvePricing(pricing: PricingForModel | PricingTable | undefined, model: string | undefined): PricingForModel | undefined {
  if (!pricing) {
    return undefined;
  }

  if ("inputPerMillion" in pricing) {
    return pricing;
  }

  if (model && pricing.models?.[model]) {
    return pricing.models[model];
  }

  return pricing.fallback;
}
