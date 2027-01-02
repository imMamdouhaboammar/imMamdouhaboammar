import pricing from '../model-pricing.json' with { type: 'json' };

export const DEFAULT_TOKENOMICS_ASSUMPTIONS = Object.freeze({
  tokensPerChangedLine: 8,
  sessionMultiplier: 4,
  models: Object.freeze(pricing.models),
});

function roundCurrency(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function nonNegativeInteger(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Invalid nonnegative integer metric.');
  return value;
}

export function mergeLineWindows(windows = []) {
  const totals = windows.reduce((result, window) => ({
    additions: result.additions + nonNegativeInteger(window.additions),
    deletions: result.deletions + nonNegativeInteger(window.deletions),
    commits: result.commits + nonNegativeInteger(window.commits),
    mergesExcluded: result.mergesExcluded + nonNegativeInteger(window.mergesExcluded),
  }), { additions: 0, deletions: 0, commits: 0, mergesExcluded: 0 });

  return {
    ...totals,
    changedLines: totals.additions + totals.deletions,
  };
}

export function estimatePushonomics({
  additions = 0,
  deletions = 0,
  tokensPerChangedLine = DEFAULT_TOKENOMICS_ASSUMPTIONS.tokensPerChangedLine,
  sessionMultiplier = DEFAULT_TOKENOMICS_ASSUMPTIONS.sessionMultiplier,
  models = DEFAULT_TOKENOMICS_ASSUMPTIONS.models,
} = {}) {
  const changedLines = nonNegativeInteger(additions) + nonNegativeInteger(deletions);
  const safeTokensPerLine = Math.max(1, Number(tokensPerChangedLine) || 1);
  const safeSessionMultiplier = Math.max(1, Number(sessionMultiplier) || 1);
  const estimatedOutputTokens = Math.round(changedLines * safeTokensPerLine);
  const estimatedSessionTokens = Math.round(estimatedOutputTokens * safeSessionMultiplier);
  const estimatedInputTokens = Math.max(0, estimatedSessionTokens - estimatedOutputTokens);
  const modelCosts = {};

  for (const [name, rates] of Object.entries(models)) {
    if (![rates.inputUsdPerMillion,rates.outputUsdPerMillion].every(rate => Number.isFinite(rate) && rate >= 0)) throw new Error(`Invalid pricing for ${name}.`);
    const inputCost = estimatedInputTokens / 1_000_000 * rates.inputUsdPerMillion;
    const outputCost = estimatedOutputTokens / 1_000_000 * rates.outputUsdPerMillion;
    modelCosts[name] = {
      inputUsdPerMillion: rates.inputUsdPerMillion,
      outputUsdPerMillion: rates.outputUsdPerMillion,
      estimatedCostUsd: roundCurrency(inputCost + outputCost),
    };
  }

  return {
    additions: nonNegativeInteger(additions),
    deletions: nonNegativeInteger(deletions),
    changedLines,
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedSessionTokens,
    tokensPerChangedLine: safeTokensPerLine,
    sessionMultiplier: safeSessionMultiplier,
    models: modelCosts,
    pricingCheckedOn: pricing.checkedOn,
    pricingBasis: pricing.basis,
  };
}
