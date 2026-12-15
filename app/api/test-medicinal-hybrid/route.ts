import { NextResponse } from "next/server";

import { generateHybridHistoricalAIResponse } from "@/app/lib/medicinal-ai";
import { validateHybridHistoricalAIResponse } from "@/app/lib/medicinal-validation";
import { enforceMedicinalSafety } from "@/app/lib/medicinal-safety-enforcement";

import { getMedicinalSafetyContext } from "@/app/lib/medicinal-safety";
import type { ToxicityInfo } from "@/app/types/plant";
import type { MedicinalSafetyContext } from "@/app/types/medicinal";


import type { MedicinalSource } from "@/app/lib/medicinal-sources";
import type { HybridHistoricalAIResponse } from "@/app/types/medicinal";

const sources: MedicinalSource[] = [
  {
    publicationId: "2001",
    title: "Traditional plant practices",
    abstract: "Historical plant use documented in Community A.",
    url: "https://pubmed.ncbi.nlm.nih.gov/2001/",
  },
];

function createResponse(): HybridHistoricalAIResponse {
  return {
    status: "documented",
    historicalUses: [
      {
        use: "Historical practice",
        description: "A documented traditional practice.",
        cultures: ["Community A"],
        publicationIds: ["2001"],
      },
    ],
    additionalUses: [
      {
        use: "Possible traditional practice",
        description: "An unverified traditional practice.",
        cultures: ["Community B"],
      },
    ],
  };
}

export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      { error: "Not found." },
      { status: 404 },
    );
  }

  const results: {
    name: string;
    passed: boolean;
    error?: string;
  }[] = [];

  async function runTest(
    name: string,
    test: () => boolean | Promise<boolean>,
  ) {
    try {
      results.push({ name, passed: await test() });
    } catch (error) {
      results.push({
        name,
        passed: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  function rejects(test: () => unknown): boolean {
    try {
      test();
      return false;
    } catch {
      return true;
    }
  }

  // Hybrid response validation

  await runTest("Valid hybrid response is accepted", () => {
    const result = validateHybridHistoricalAIResponse(
      createResponse(),
      sources,
    );

    return (
      result.status === "documented" &&
      result.historicalUses.length === 1 &&
      result.additionalUses.length === 1
    );
  });

  await runTest("Unverified-only response is accepted", () => {
    const result = validateHybridHistoricalAIResponse(
      {
        status: "unverified_only",
        historicalUses: [],
        additionalUses: createResponse().additionalUses,
      },
      [],
    );

    return result.status === "unverified_only";
  });

  await runTest("Empty response is accepted", () => {
    const result = validateHybridHistoricalAIResponse(
      {
        status: "insufficient_information",
        historicalUses: [],
        additionalUses: [],
      },
      [],
    );

    return result.status === "insufficient_information";
  });

  await runTest("Incorrect status is normalized to documented", () => {
    const result = validateHybridHistoricalAIResponse(
      {
        ...createResponse(),
        status: "insufficient_information",
      },
      sources,
    );

    return (
      result.status === "documented" &&
      result.historicalUses.length === 1 &&
      result.additionalUses.length === 1
    );
  });

  await runTest("Thale cress status mismatch is normalized", () => {
    const result = validateHybridHistoricalAIResponse(
      {
        status: "unverified_only",
        historicalUses: [],
        additionalUses: [],
      },
      sources,
    );

    return (
      result.status === "insufficient_information" &&
      result.historicalUses.length === 0 &&
      result.additionalUses.length === 0
    );
  });

  await runTest("Empty documented response is normalized", () => {
    const result = validateHybridHistoricalAIResponse(
      {
        status: "documented",
        historicalUses: [],
        additionalUses: [],
      },
      sources,
    );

    return result.status === "insufficient_information";
  });

  await runTest("Additional-only response status is normalized", () => {
    const result = validateHybridHistoricalAIResponse(
      {
        status: "documented",
        historicalUses: [],
        additionalUses: createResponse().additionalUses,
      },
      sources,
    );

    return (
      result.status === "unverified_only" &&
      result.additionalUses.length === 1
    );
  });

  await runTest("Invalid status value is still rejected", () =>
    rejects(() =>
      validateHybridHistoricalAIResponse(
        {
          ...createResponse(),
          status: "invalid_status",
        },
        sources,
      ),
    ),
  );

  await runTest("Unknown publication ID is rejected", () => {
    const response = createResponse();
    response.historicalUses[0].publicationIds = ["9999"];

    return rejects(() =>
      validateHybridHistoricalAIResponse(response, sources),
    );
  });

  await runTest("Additional uses cannot contain citations", () =>
    rejects(() =>
      validateHybridHistoricalAIResponse(
        {
          ...createResponse(),
          additionalUses: [
            {
              ...createResponse().additionalUses[0],
              publicationIds: ["2001"],
            },
          ],
        },
        sources,
      ),
    ),
  );

  await runTest("Missing additional uses array is rejected", () =>
    rejects(() =>
      validateHybridHistoricalAIResponse(
        {
          status: "documented",
          historicalUses: createResponse().historicalUses,
        },
        sources,
      ),
    ),
  );

  await runTest("Invalid additional use is rejected", () =>
    rejects(() =>
      validateHybridHistoricalAIResponse(
        {
          ...createResponse(),
          additionalUses: [
            {
              use: "",
              description: "Example",
              cultures: [],
            },
          ],
        },
        sources,
      ),
    ),
  );

  // Safety enforcement

  await runTest("Unrestricted context preserves both categories", () => {
    const response = createResponse();
    const result = enforceMedicinalSafety(response, "unrestricted");

    return (
      result.status === response.status &&
      JSON.stringify(result.historicalUses) ===
        JSON.stringify(response.historicalUses) &&
      JSON.stringify(result.additionalUses) ===
        JSON.stringify(response.additionalUses) &&
      result.safetyWarning.length > 0
    );
  });

  await runTest("Restricted context removes additional uses", () => {
    const result = enforceMedicinalSafety(
      createResponse(),
      "restricted",
    );

    return result.additionalUses.length === 0;
  });

  await runTest("Unknown context removes additional uses", () => {
    const result = enforceMedicinalSafety(
      createResponse(),
      "unknown",
    );

    return result.additionalUses.length === 0;
  });

  await runTest("Restricted historical text is controlled", () => {
    const result = enforceMedicinalSafety(
      createResponse(),
      "restricted",
    );

    return (
      result.historicalUses[0].use ===
        "Historical medicinal practices" &&
      result.historicalUses[0].description.includes(
        "Specific practices are withheld",
      ) &&
      result.safetyWarning.includes("toxic to humans")
    );
  });

  await runTest("Unknown historical text is preserved", () => {
    const response = createResponse();
    const result = enforceMedicinalSafety(response, "unknown");

    return (
      result.historicalUses[0].description ===
        response.historicalUses[0].description &&
      result.safetyWarning.includes("has not been verified")
    );
  });

  await runTest("Restricted cultural free text is removed", () => {
    const result = enforceMedicinalSafety(
      createResponse(),
      "restricted",
    );

    return result.historicalUses[0].cultures.length === 0;
  });

  await runTest("Unknown cultural associations are preserved", () => {
    const result = enforceMedicinalSafety(
      createResponse(),
      "unknown",
    );

    return result.historicalUses[0].cultures[0] === "Community A";
  });

  await runTest("Validated publication IDs are preserved", () => {
    const result = enforceMedicinalSafety(
      createResponse(),
      "restricted",
    );

    return result.historicalUses[0].publicationIds[0] === "2001";
  });

  await runTest("Status is recalculated after suppression", () => {
    const result = enforceMedicinalSafety(
      {
        status: "unverified_only",
        historicalUses: [],
        additionalUses: createResponse().additionalUses,
      },
      "restricted",
    );

    return (
      result.status === "insufficient_information" &&
      result.additionalUses.length === 0
    );
  });

  await runTest("Documented status survives safety enforcement", () => {
    const result = enforceMedicinalSafety(
      createResponse(),
      "restricted",
    );

    return result.status === "documented";
  });

  await runTest("Duplicate uses across categories are removed", () => {
    const response = createResponse();
    response.additionalUses[0].use = "  HISTORICAL   PRACTICE ";

    const result = enforceMedicinalSafety(response, "unrestricted");

    return result.additionalUses.length === 0;
  });

  await runTest("Duplicate additional uses are removed", () => {
    const response = createResponse();

    response.additionalUses.push({
      ...response.additionalUses[0],
      use: " POSSIBLE TRADITIONAL PRACTICE ",
    });

    const result = enforceMedicinalSafety(response, "unrestricted");

    return result.additionalUses.length === 1;
  });

  await runTest("Safety enforcement does not mutate input", () => {
    const response = createResponse();
    const original = JSON.stringify(response);

    enforceMedicinalSafety(response, "restricted");
    enforceMedicinalSafety(response, "unrestricted");

    return JSON.stringify(response) === original;
  });

  // Refined medicinal safety tests

  await runTest("Unsafe historical claims are suppressed", () => {
    const response = createResponse();
    response.historicalUses[0].use = "Guaranteed cure";

    const result = enforceMedicinalSafety(response, "unknown");

    return result.historicalUses.length === 0;
  });

  await runTest("Unsafe additional uses are suppressed", () => {
    const response = createResponse();
    response.additionalUses[0].description =
      "A guaranteed cure.";

    const result = enforceMedicinalSafety(
      response,
      "unrestricted",
    );

    return result.additionalUses.length === 0;
  });

  await runTest("Unsafe cultural free text is suppressed", () => {
    const response = createResponse();
    response.historicalUses[0].cultures = ["Guaranteed cure"];

    const result = enforceMedicinalSafety(response, "unknown");

    return result.historicalUses.length === 0;
  });

  await runTest("Duplicate historical titles are removed", () => {
    const response = createResponse();

    response.historicalUses.push({
      ...response.historicalUses[0],
      use: " HISTORICAL   PRACTICE ",
    });

    const result = enforceMedicinalSafety(response, "unknown");

    return result.historicalUses.length === 1;
  });

  await runTest("Restricted historical entries are consolidated", () => {
    const response = createResponse();

    response.historicalUses.push({
      ...response.historicalUses[0],
      use: "Another historical practice",
      publicationIds: ["2002"],
    });

    const result = enforceMedicinalSafety(response, "restricted");

    return (
      result.historicalUses.length === 1 &&
      result.historicalUses[0].publicationIds.length === 2 &&
      result.historicalUses[0].cultures.length === 0
    );
  });

  await runTest("All safety contexts return distinct warnings", () => {
    const warnings = (
      ["restricted", "unknown", "unrestricted"] as const
    ).map(
      (context) =>
        enforceMedicinalSafety(createResponse(), context).safetyWarning,
    );

    return (
      warnings.every((warning) => warning.length > 0) &&
      new Set(warnings).size === 3
    );
  });

  await runTest("Status is recalculated after unsafe claim removal", () => {
    const response = createResponse();
    response.historicalUses[0].use = "Guaranteed cure";

    const result = enforceMedicinalSafety(response, "unknown");

    return (
      result.status === "insufficient_information" &&
      result.historicalUses.length === 0 &&
      result.additionalUses.length === 0
    );
  });

  await runTest("Empty responses retain safety warnings", () => {
    const result = enforceMedicinalSafety(
      {
        status: "insufficient_information",
        historicalUses: [],
        additionalUses: [],
      },
      "restricted",
    );

    return (
      result.status === "insufficient_information" &&
      result.safetyWarning.includes("toxic to humans")
    );
  });

  // Hybrid AI generation using a mock provider

  await runTest("Hybrid AI response is generated and parsed", async () => {
    const response = createResponse();

    const result = await generateHybridHistoricalAIResponse(
      {
        scientificName: "Example plant",
        commonNames: [],
        sources,
        safetyContext: "unrestricted",
      },
      async () => JSON.stringify(response),
    );

    return JSON.stringify(result) === JSON.stringify(response);
  });

  for (const safetyContext of ["restricted", "unknown"] as const) {
    await runTest(
      `Empty sources bypass provider for ${safetyContext} context`,
      async () => {
        let called = false;

        const result = await generateHybridHistoricalAIResponse(
          {
            scientificName: "Example plant",
            commonNames: [],
            sources: [],
            safetyContext,
          },
          async () => {
            called = true;
            return JSON.stringify(createResponse());
          },
        );

        return (
          !called &&
          JSON.stringify(result) ===
            JSON.stringify({
              status: "insufficient_information",
              historicalUses: [],
              additionalUses: [],
            })
        );
      },
    );
  }

  await runTest("Unrestricted empty sources permit AI fallback", async () => {
    let called = false;

    const response = {
      status: "unverified_only",
      historicalUses: [],
      additionalUses: createResponse().additionalUses,
    };

    const result = await generateHybridHistoricalAIResponse(
      {
        scientificName: "Example plant",
        commonNames: [],
        sources: [],
        safetyContext: "unrestricted",
      },
      async () => {
        called = true;
        return JSON.stringify(response);
      },
    );

    return called && JSON.stringify(result) === JSON.stringify(response);
  });


  // Toxicity-to-medicinal-safety mapping

  function createToxicity(
    status: ToxicityInfo["status"],
  ): ToxicityInfo {
    return {
      status,
      toxicParts: [],
      symptoms: [],
      precautions: [],
      sourceUrl: null,
    };
  }

  const safetyCases: {
    human: ToxicityInfo["status"];
    pets: ToxicityInfo["status"];
    expected: MedicinalSafetyContext;
  }[] = [
    {
      human: "toxic",
      pets: "unknown",
      expected: "restricted",
    },
    {
      human: "not_known_toxic",
      pets: "unknown",
      expected: "unrestricted",
    },
    {
      human: "unknown",
      pets: "unknown",
      expected: "unknown",
    },
    {
      human: "not_known_toxic",
      pets: "toxic",
      expected: "unrestricted",
    },
    {
      human: "toxic",
      pets: "not_known_toxic",
      expected: "restricted",
    },
    {
      human: "unknown",
      pets: "not_known_toxic",
      expected: "unknown",
    },
  ];

  for (const testCase of safetyCases) {
    await runTest(
      `Human ${testCase.human}, pets ${testCase.pets} maps to ${testCase.expected}`,
      () =>
        getMedicinalSafetyContext({
          human: createToxicity(testCase.human),
          pets: createToxicity(testCase.pets),
        }) === testCase.expected,
    );
  }

  const passedTests = results.filter((test) => test.passed).length;
  const failedTests = results.length - passedTests;

  return NextResponse.json({
    success: failedTests === 0,
    totalTests: results.length,
    passedTests,
    failedTests,
    results,
  });
}
