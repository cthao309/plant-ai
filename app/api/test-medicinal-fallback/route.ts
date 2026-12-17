import { NextResponse } from "next/server";

import { getPlantMedicinalResearch } from "@/app/lib/medicinal";
import { generateHybridHistoricalAIResponse } from "@/app/lib/medicinal-ai";
import { AIProviderError } from "@/app/lib/ai-provider";

import type { MedicinalSource } from "@/app/lib/medicinal-sources";
import type {
  HybridHistoricalAIResponse,
  MedicinalResearchInfo,
} from "@/app/types/medicinal";
import type {
  ToxicityInfo,
  ToxicityByCategory,
} from "@/app/types/plant";

type TestResult = {
  name: string;
  passed: boolean;
  error?: string;
};

function createToxicity(
  status: ToxicityInfo["status"],
): ToxicityByCategory {
  return {
    human: {
      status,
      toxicParts: [],
      symptoms: [],
      precautions: [],
      sourceUrl: null,
    },
    pets: {
      status: "unknown",
      toxicParts: [],
      symptoms: [],
      precautions: [],
      sourceUrl: null,
    },
  };
}

const sources: MedicinalSource[] = [
  {
    publicationId: "2001",
    title: "Traditional plant practices",
    abstract:
      "Historical plant use documented in Community A.",
    url: "https://pubmed.ncbi.nlm.nih.gov/2001/",
  },
];

const documentedResponse: HybridHistoricalAIResponse = {
  status: "documented",
  historicalUses: [
    {
      use: "Historical practice",
      description: "A documented traditional practice.",
      cultures: ["Community A"],
      publicationIds: ["2001"],
    },
  ],
  additionalUses: [],
};

async function failSearch(): Promise<never> {
  throw new Error("Simulated PubMed service failure.");
}

async function failGeneration(): Promise<never> {
  throw new AIProviderError(
    "SERVICE_UNAVAILABLE",
    "Simulated Gemini service failure.",
    503,
  );
}

function isUnavailable(
  result: MedicinalResearchInfo,
): boolean {
  return (
    result.status === "unavailable" &&
    result.historicalUses.length === 0 &&
    result.additionalUses.length === 0 &&
    result.safetyWarning.trim().length > 0
  );
}

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404 },
    );
  }

  const results: TestResult[] = [];

  const scientificName = "Test species";
  const commonNames = ["Test plant"];
  const unknownToxicity = createToxicity("unknown");

  async function runTest(
    name: string,
    test: () => Promise<boolean>,
  ) {
    try {
      const passed = await test();

      results.push({
        name,
        passed,
        ...(passed
          ? {}
          : { error: "Unexpected test result." }),
      });
    } catch (error) {
      results.push({
        name,
        passed: false,
        error:
          error instanceof Error
            ? error.message
            : String(error),
      });
    }
  }

  // Test 1: PubMed failure
  await runTest(
    "PubMed service failure returns unavailable",
    async () => {
      let generationCalled = false;

      const result = await getPlantMedicinalResearch(
        scientificName,
        commonNames,
        unknownToxicity,
        {
          searchSources: failSearch,
          generateResponse: async () => {
            generationCalled = true;
            return documentedResponse;
          },
        },
      );

      return (
        isUnavailable(result) &&
        !generationCalled
      );
    },
  );

  // Test 2: Gemini failure
  await runTest(
    "Gemini service failure returns unavailable",
    async () => {
      const result = await getPlantMedicinalResearch(
        scientificName,
        commonNames,
        unknownToxicity,
        {
          searchSources: async () => sources,
          generateResponse: failGeneration,
        },
      );

      return isUnavailable(result);
    },
  );

  // Test 3: Invalid AI response
  await runTest(
    "Invalid AI response returns unavailable",
    async () => {
      const result = await getPlantMedicinalResearch(
        scientificName,
        commonNames,
        unknownToxicity,
        {
          searchSources: async () => sources,
          generateResponse: async () => ({
            status: "invalid_status",
            historicalUses: [],
            additionalUses: [],
          }),
        },
      );

      return isUnavailable(result);
    },
  );

  // Test 4: Research deadline exceeded
  await runTest(
    "Research deadline returns unavailable",
    async () => {
      let generationCalled = false;

      const started = Date.now();

      const result = await getPlantMedicinalResearch(
        scientificName,
        commonNames,
        unknownToxicity,
        {
          deadlineMs: 25,

          searchSources: async () => {
            await new Promise<void>((resolve) =>
              setTimeout(resolve, 150),
            );

            return sources;
          },

          generateResponse: async () => {
            generationCalled = true;
            return documentedResponse;
          },
        },
      );

      const elapsed = Date.now() - started;

      await new Promise<void>((resolve) =>
        setTimeout(resolve, 175),
      );

      return (
        isUnavailable(result) &&
        elapsed < 150 &&
        !generationCalled
      );
    },
  );

  // Test 5: No publications
  await runTest(
    "No publications returns insufficient information",
    async () => {
      let providerCalled = false;

      const result = await getPlantMedicinalResearch(
        scientificName,
        commonNames,
        unknownToxicity,
        {
          searchSources: async () => [],

          generateResponse: (input) =>
            generateHybridHistoricalAIResponse(
              input,
              async () => {
                providerCalled = true;

                throw new Error(
                  "Provider should not be called.",
                );
              },
            ),
        },
      );

      return (
        result.status === "insufficient_information" &&
        result.historicalUses.length === 0 &&
        result.additionalUses.length === 0 &&
        result.safetyContext === "unknown" &&
        !providerCalled
      );
    },
  );

  // Test 6: Restricted plant fallback
  await runTest(
    "Restricted plant failure preserves toxicity warning",
    async () => {
      const result = await getPlantMedicinalResearch(
        scientificName,
        commonNames,
        createToxicity("toxic"),
        {
          searchSources: failSearch,
          generateResponse: failGeneration,
        },
      );

      return (
        isUnavailable(result) &&
        result.safetyContext === "restricted" &&
        result.safetyWarning.includes("toxic to humans")
      );
    },
  );

  // Test 7: Unknown plant fallback
  await runTest(
    "Unknown plant failure preserves safety warning",
    async () => {
      const result = await getPlantMedicinalResearch(
        scientificName,
        commonNames,
        unknownToxicity,
        {
          searchSources: failSearch,
          generateResponse: failGeneration,
        },
      );

      return (
        isUnavailable(result) &&
        result.safetyContext === "unknown" &&
        result.safetyWarning.includes(
          "has not been verified",
        )
      );
    },
  );

  // Test 8: Successful research
  await runTest(
    "Successful research resolves historical citations",
    async () => {
      const result = await getPlantMedicinalResearch(
        scientificName,
        commonNames,
        unknownToxicity,
        {
          searchSources: async () => sources,
          generateResponse: async () =>
            documentedResponse,
        },
      );

      const historicalUse = result.historicalUses[0];
      const reference = historicalUse?.references[0];

      return (
        result.status === "documented" &&
        result.safetyContext === "unknown" &&
        result.historicalUses.length === 1 &&
        result.additionalUses.length === 0 &&
        historicalUse?.cultures.includes("Community A") &&
        historicalUse?.publicationIds.includes("2001") &&
        historicalUse?.references.length === 1 &&
        reference?.publicationId === "2001" &&
        reference?.title === sources[0].title &&
        reference?.url ===
          "https://pubmed.ncbi.nlm.nih.gov/2001/" &&
        result.safetyWarning.trim().length > 0
      );
    },
  );

  const passedTests = results.filter(
    (result) => result.passed,
  ).length;

  return NextResponse.json({
    success: passedTests === results.length,
    totalTests: results.length,
    passedTests,
    failedTests: results.length - passedTests,
    results,
  });
}
