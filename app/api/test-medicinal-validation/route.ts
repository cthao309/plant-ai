import { NextResponse } from "next/server";

import { validateHistoricalAIResponse } from "@/app/lib/medicinal-validation";

import type {
  HistoricalAIResponse,
  HistoricalUse,
} from "@/app/types/medicinal";

import type { MedicinalSource } from "@/app/lib/medicinal-sources";

type TestResult = {
  name: string;
  passed: boolean;
};

export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const results: TestResult[] = [];

  function runTest(name: string, test: () => boolean) {
    try {
      results.push({ name, passed: test() });
    } catch {
      results.push({ name, passed: false });
    }
  }

  // Synthetic publications for testing.
  const sources: MedicinalSource[] = [
    {
      publicationId: "2001",
      title: "Synthetic historical research",
      abstract: "Synthetic historical use fixture.",
      url: "https://pubmed.ncbi.nlm.nih.gov/2001/",
    },
    {
      publicationId: "2002",
      title: "Synthetic cultural research",
      abstract: "Synthetic cultural association fixture.",
      url: "https://pubmed.ncbi.nlm.nih.gov/2002/",
    },
    {
      publicationId: "2003",
      title: "Synthetic botanical research",
      abstract: "Synthetic botanical fixture.",
      url: "https://pubmed.ncbi.nlm.nih.gov/2003/",
    },
  ];

  const validUse: HistoricalUse = {
    use: "Example historical use",
    description: "Synthetic historical description.",
    cultures: ["Example culture"],
    publicationIds: ["2001"],
  };

  const validResponse: HistoricalAIResponse = {
    status: "documented",
    historicalUses: [validUse],
  };

  const insufficientResponse: HistoricalAIResponse = {
    status: "insufficient_information",
    historicalUses: [],
  };

  function createResponse(overrides: Record<string, unknown> = {}) {
    return {
      status: "documented",
      historicalUses: [{ ...validUse, ...overrides }],
    };
  }

  function rejects(
    response: unknown,
    expectedMessage: string,
    inputSources: readonly MedicinalSource[] = sources,
  ): boolean {
    try {
      validateHistoricalAIResponse(response, inputSources);
      return false;
    } catch (error) {
      return error instanceof Error && error.message === expectedMessage;
    }
  }

  function equals(a: unknown, b: unknown): boolean {
    return JSON.stringify(a) === JSON.stringify(b);
  }

  // Test 1
  runTest("Valid documented response is accepted", () =>
    equals(validateHistoricalAIResponse(validResponse, sources), validResponse),
  );

  // Test 2
  runTest("Insufficient information is accepted", () =>
    equals(
      validateHistoricalAIResponse(insufficientResponse, []),
      insufficientResponse,
    ),
  );

  // Test 3
  runTest("Null response is rejected", () =>
    rejects(null, "Invalid historical AI response."),
  );

  // Test 4
  runTest("Array response is rejected", () =>
    rejects([], "Invalid historical AI response."),
  );

  // Test 5
  runTest("Invalid response status is rejected", () =>
    rejects(
      { ...validResponse, status: "unknown" },
      "Invalid historical response status.",
    ),
  );

  // Test 6
  runTest("Missing historical uses array is rejected", () =>
    rejects({ status: "documented" }, "Invalid historical uses array."),
  );

  // Test 7
  runTest("Documented response requires historical uses", () =>
    rejects(
      { status: "documented", historicalUses: [] },
      "Documented response must contain historical uses.",
    ),
  );

  // Test 8
  runTest("Insufficient response cannot contain uses", () =>
    rejects(
      {
        status: "insufficient_information",
        historicalUses: [validUse],
      },
      "Insufficient information response must contain no historical uses.",
    ),
  );

  // Test 9
  runTest("Invalid historical use object is rejected", () =>
    rejects(
      { status: "documented", historicalUses: [null] },
      "Invalid historical use object.",
    ),
  );

  // Test 10
  runTest("Empty historical use title is rejected", () =>
    rejects(createResponse({ use: " " }), "Invalid historical use title."),
  );

  // Test 11
  runTest("Empty description is rejected", () =>
    rejects(
      createResponse({ description: "" }),
      "Invalid historical use description.",
    ),
  );

  // Test 12
  runTest("Non-array cultures are rejected", () =>
    rejects(
      createResponse({ cultures: "Example culture" }),
      "Invalid historical cultures.",
    ),
  );

  // Test 13
  runTest("Invalid culture entries are rejected", () =>
    rejects(
      createResponse({ cultures: ["", 123] }),
      "Invalid historical cultures.",
    ),
  );

  // Test 14
  runTest("Empty cultures array is accepted", () => {
    const result = validateHistoricalAIResponse(
      createResponse({ cultures: [] }),
      sources,
    );

    return result.historicalUses[0].cultures.length === 0;
  });

  // Test 15
  runTest("Empty publication IDs are rejected", () =>
    rejects(
      createResponse({ publicationIds: [] }),
      "Missing or invalid publication IDs.",
    ),
  );

  // Test 16
  runTest("Non-string publication IDs are rejected", () =>
    rejects(
      createResponse({ publicationIds: [2001] }),
      "Missing or invalid publication IDs.",
    ),
  );

  // Test 17
  runTest("Malformed publication ID is rejected", () =>
    rejects(
      createResponse({ publicationIds: ["invalid"] }),
      "Unknown or invalid publication ID: invalid",
    ),
  );

  // Test 18
  runTest("Unknown publication ID is rejected", () =>
    rejects(
      createResponse({ publicationIds: ["9999"] }),
      "Unknown or invalid publication ID: 9999",
    ),
  );

  // Test 19
  runTest("Mixed valid and unknown citations are rejected", () =>
    rejects(
      createResponse({ publicationIds: ["2001", "9999"] }),
      "Unknown or invalid publication ID: 9999",
    ),
  );

  // Test 20
  runTest("Multiple valid publication IDs are accepted", () => {
    const result = validateHistoricalAIResponse(
      createResponse({ publicationIds: ["2001", "2002"] }),
      sources,
    );

    return equals(result.historicalUses[0].publicationIds, ["2001", "2002"]);
  });

  // Test 21
  runTest("Duplicate cultures are removed", () => {
    const result = validateHistoricalAIResponse(
      createResponse({
        cultures: ["Culture A", "Culture A", "Culture B"],
      }),
      sources,
    );

    return equals(result.historicalUses[0].cultures, [
      "Culture A",
      "Culture B",
    ]);
  });

  // Test 22
  runTest("Duplicate publication IDs are removed", () => {
    const result = validateHistoricalAIResponse(
      createResponse({
        publicationIds: ["2001", "2001", "2002"],
      }),
      sources,
    );

    return equals(result.historicalUses[0].publicationIds, ["2001", "2002"]);
  });

  // Test 23
  runTest("Whitespace is normalized", () => {
    const result = validateHistoricalAIResponse(
      createResponse({
        use: " Example use ",
        description: " Example description ",
        cultures: [" Culture A "],
        publicationIds: [" 2001 "],
      }),
      sources,
    );

    const use = result.historicalUses[0];

    return (
      use.use === "Example use" &&
      use.description === "Example description" &&
      use.cultures[0] === "Culture A" &&
      use.publicationIds[0] === "2001"
    );
  });

  // Test 24
  runTest("Citation from the third retrieved publication is accepted", () => {
    const result = validateHistoricalAIResponse(
      createResponse({ publicationIds: ["2003"] }),
      sources,
    );

    return result.historicalUses[0].publicationIds[0] === "2003";
  });

  // Test 25
  runTest("Documented response without sources is rejected", () =>
    rejects(validResponse, "Unknown or invalid publication ID: 2001", []),
  );

  // Test 26
  runTest("Multiple historical uses are accepted", () => {
    const result = validateHistoricalAIResponse(
      {
        status: "documented",
        historicalUses: [
          validUse,
          {
            ...validUse,
            use: "Second example use",
            cultures: ["Second example culture"],
            publicationIds: ["2002"],
          },
        ],
      },
      sources,
    );

    return (
      result.historicalUses.length === 2 &&
      result.historicalUses[1].use === "Second example use" &&
      result.historicalUses[1].cultures[0] === "Second example culture" &&
      result.historicalUses[1].publicationIds[0] === "2002"
    );
  });

  // Test 27
  runTest("One invalid use rejects the entire response", () =>
    rejects(
      {
        status: "documented",
        historicalUses: [validUse, { ...validUse, publicationIds: ["9999"] }],
      },
      "Unknown or invalid publication ID: 9999",
    ),
  );

  // Test 28
  runTest("Original response is not modified", () => {
    const response = createResponse({
      cultures: [" Culture A ", "Culture A"],
      publicationIds: ["2001", "2001"],
    });

    const original = JSON.stringify(response);

    validateHistoricalAIResponse(response, sources);

    return JSON.stringify(response) === original;
  });

  const passedTests = results.filter((result) => result.passed).length;

  const failedTests = results.length - passedTests;

  return NextResponse.json(
    {
      success: failedTests === 0,
      totalTests: results.length,
      passedTests,
      failedTests,
      results,
    },
    {
      status: failedTests === 0 ? 200 : 500,
    },
  );
}
