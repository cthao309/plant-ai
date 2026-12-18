import "server-only";

import type {
  MedicinalInfo,
  MedicinalResearchInfo,
} from "@/app/types/medicinal";

import type { ToxicityByCategory } from "@/app/types/plant";

import { searchMedicinalSources } from "./medicinal-sources";
import { generateHybridHistoricalAIResponse } from "./medicinal-ai";
import { validateHybridHistoricalAIResponse } from "./medicinal-validation";
import { enforceMedicinalSafety } from "./medicinal-safety-enforcement";
import { getMedicinalSafetyContext } from "./medicinal-safety";
import { medicinalRecords } from "./medicinal-data";

type MedicinalResearchDependencies = {
  searchSources?: typeof searchMedicinalSources;
  generateResponse?: typeof generateHybridHistoricalAIResponse;
  deadlineMs?: number;
};

export function getPlantMedicinalInfo(
  scientificName: string
): MedicinalInfo {
  const normalizedName = scientificName.trim().toLowerCase();

  const record = medicinalRecords.find(
    (plant) =>
      plant.scientificName.trim().toLowerCase() === normalizedName
  );

  if (record) {
    return record.medicinal;
  }

  return {
    status: "unknown",
    uses: [],
    evidence: [],
    risks: [
      "Medicinal uses have not been verified.",
      "Do not use unidentified plants for medicinal purposes."
    ],
    sourceUrl: null
  };
}

/**
 * Retrieves and validates historical medicinal information.
 * Medicinal service failures must not interrupt identification.
 */
export async function getPlantMedicinalResearch(
  scientificName: string,
  commonNames: readonly string[],
  toxicity: ToxicityByCategory,
  dependencies: MedicinalResearchDependencies = {},
): Promise<MedicinalResearchInfo> {
  const searchSources =
    dependencies.searchSources ?? searchMedicinalSources;

  const generateResponse =
    dependencies.generateResponse ??
    generateHybridHistoricalAIResponse;

  const deadlineMs = dependencies.deadlineMs ?? 25000;

  const safetyContext = getMedicinalSafetyContext(toxicity);

  const emptyResponse = enforceMedicinalSafety(
    {
      status: "insufficient_information",
      historicalUses: [],
      additionalUses: [],
    },
    safetyContext,
  );

  const fallback: MedicinalResearchInfo = {
    ...emptyResponse,
    status: "unavailable",
    historicalUses: [],
    additionalUses: [],
    safetyContext,
  };

  let timer: ReturnType<typeof setTimeout> | undefined;
  let expired = false;

  async function research(): Promise<MedicinalResearchInfo> {
    const sources = await searchSources(scientificName);

    if (expired) {
      return fallback;
    }

    const rawResponse = await generateResponse({
      scientificName,
      commonNames,
      sources,
      safetyContext,
    });

    const validatedResponse = validateHybridHistoricalAIResponse(
      rawResponse,
      sources,
    );

    const safeResponse = enforceMedicinalSafety(
      validatedResponse,
      safetyContext,
    );

    const historicalUses = safeResponse.historicalUses.map(
      (use) => ({
        ...use,
        references: sources
          .filter((source) =>
            use.publicationIds.includes(source.publicationId),
          )
          .map((source) => ({
            publicationId: source.publicationId,
            title: source.title,
            url: `https://pubmed.ncbi.nlm.nih.gov/${source.publicationId}/`,
          })),
      }),
    );

    return {
      ...safeResponse,
      historicalUses,
      safetyContext,
    };
  }

  try {
    const deadline = new Promise<MedicinalResearchInfo>((resolve) => {
      timer = setTimeout(() => {
        expired = true;
        console.warn("Medicinal research deadline exceeded.");
        resolve(fallback);
      }, deadlineMs);
    });

    return await Promise.race([research(), deadline]);
  } catch (error) {
    console.error("Medicinal research failed:", error);
    return fallback;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}
