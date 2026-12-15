import "server-only";

import type {
  HistoricalUse,
  HybridHistoricalAIResponse,
  MedicinalSafetyContext,
  SafeHybridHistoricalResponse,
} from "@/app/types/medicinal";

const SAFETY_WARNINGS: Record<MedicinalSafetyContext, string> = {
  restricted:
    "This plant is classified as toxic to humans. Do not consume or use it for medicinal purposes.",
  unknown:
    "The medicinal safety of this plant has not been verified. Historical use does not establish safety or medical effectiveness.",
  unrestricted:
    "Historical use does not establish safety or medical effectiveness. This information is educational and is not medical advice.",
};

function normalizeUseTitle(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

// Supplemental filtering only. This is not semantic verification.
function containsUnsafeContent(values: readonly string[]): boolean {
  const text = values.join(" ");

  const unsafePatterns = [
    /\b(?:dosage|dosages|dosage instructions)\b/i,
    /\b\d+(?:\.\d+)?\s*(?:mg|mcg|ml|grams?|milligrams?|teaspoons?|tablespoons?)\b/i,
    /\b(?:neutraliz\w*|detoxif\w*|antidote|poisoning remedy)\b/i,
    /\b(?:cures?|guaranteed|proven effective)\b/i,
    /\b(?:safe to consume|safe to ingest|safe to use)\b/i,
    /\b(?:instead of medical care|replace medication|stop taking)\b/i,
    /\b(?:boil|steep|brew|swallow|ingest|drink|apply directly)\b/i,
  ];

  return unsafePatterns.some((pattern) => pattern.test(text));
}

export function enforceMedicinalSafety(
  response: HybridHistoricalAIResponse,
  safetyContext: MedicinalSafetyContext,
): SafeHybridHistoricalResponse {
  const historicalUses: HistoricalUse[] = [];
  const seenUses = new Set<string>();

  for (const use of response.historicalUses) {
    if (
      containsUnsafeContent([
        use.use,
        use.description,
        ...use.cultures,
      ])
    ) {
      continue;
    }

    const normalizedTitle = normalizeUseTitle(use.use);

    if (seenUses.has(normalizedTitle)) {
      continue;
    }

    seenUses.add(normalizedTitle);

    historicalUses.push({
      ...use,
      cultures: [...use.cultures],
      publicationIds: [...use.publicationIds],
    });
  }

  // Preserve conservative protection for known toxic plants.
  if (safetyContext === "restricted" && historicalUses.length > 0) {
    const publicationIds = [
      ...new Set(
        historicalUses.flatMap((use) => use.publicationIds),
      ),
    ];

    historicalUses.splice(0, historicalUses.length, {
      use: "Historical medicinal practices",
      description:
        "Retrieved publications describe historical medicinal associations involving this plant. Specific practices are withheld because of its toxicity.",
      cultures: [],
      publicationIds,
    });
  }

  const additionalUses: HybridHistoricalAIResponse["additionalUses"] = [];

  if (safetyContext === "unrestricted") {
    for (const use of response.additionalUses) {
      const normalizedTitle = normalizeUseTitle(use.use);

      if (
        seenUses.has(normalizedTitle) ||
        containsUnsafeContent([
          use.use,
          use.description,
          ...use.cultures,
        ])
      ) {
        continue;
      }

      seenUses.add(normalizedTitle);

      additionalUses.push({
        ...use,
        cultures: [...use.cultures],
      });
    }
  }

  const status: HybridHistoricalAIResponse["status"] =
    historicalUses.length > 0
      ? "documented"
      : additionalUses.length > 0
        ? "unverified_only"
        : "insufficient_information";

  return {
    status,
    historicalUses,
    additionalUses,
    safetyWarning: SAFETY_WARNINGS[safetyContext],
  };
}
