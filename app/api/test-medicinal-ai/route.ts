import { NextResponse } from "next/server";

import {
  parseHistoricalAIResponse,
  generateHistoricalAIResponse,
} from "@/app/lib/medicinal-ai";

import type { HistoricalAIResponse } from "@/app/types/medicinal";
import type { ScoredMedicinalSource } from "@/app/lib/medicinal-relevance";

type TestResult = {
  name: string;
  passed: boolean;
};

export async function GET() {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const results: TestResult[] = [];

  async function runTest(name: string, test: () => boolean | Promise<boolean>) {
    try {
      results.push({
        name,
        passed: await test(),
      });
    } catch {
      results.push({
        name,
        passed: false,
      });
    }
  }

  function throwsError(test: () => unknown, expectedMessage: string): boolean {
    try {
      test();
      return false;
    } catch (error) {
      return error instanceof Error && error.message === expectedMessage;
    }
  }

  // Synthetic test data, not verified historical claims.
  const documentedResponse: HistoricalAIResponse = {
    status: "documented",
    historicalUses: [
      {
        use: "Example historical use",
        description: "Synthetic historical description.",
        cultures: ["Example culture"],
        publicationIds: ["2001"],
      },
    ],
  };

  const insufficientResponse: HistoricalAIResponse = {
    status: "insufficient_information",
    historicalUses: [],
  };

  const sources: ScoredMedicinalSource[] = [
    {
      publicationId: "2001",
      title: "Synthetic historical research",
      abstract: "Synthetic publication for testing.",
      url: "https://pubmed.ncbi.nlm.nih.gov/2001/",
      relevanceScore: 12,
    },
  ];

  const input = {
    scientificName: "Zingiber officinale",
    commonNames: ["ginger"],
    sources,
  };

  const validJSON = JSON.stringify(documentedResponse);

  // Test 1
  await runTest("Valid JSON is parsed", () => {
    return JSON.stringify(parseHistoricalAIResponse(validJSON)) === validJSON;
  });

  // Test 2
  await runTest("Surrounding whitespace is removed", () => {
    return (
      JSON.stringify(parseHistoricalAIResponse(` \n${validJSON}\n `)) ===
      validJSON
    );
  });

  // Test 3
  await runTest("JSON Markdown fences are removed", () => {
    const response = "```json\n" + validJSON + "\n```";

    return JSON.stringify(parseHistoricalAIResponse(response)) === validJSON;
  });

  // Test 4
  await runTest("Plain Markdown fences are removed", () => {
    const response = "```\n" + validJSON + "\n```";

    return JSON.stringify(parseHistoricalAIResponse(response)) === validJSON;
  });

  // Test 5
  await runTest("Empty response is rejected", () => {
    return throwsError(
      () => parseHistoricalAIResponse(""),
      "Historical AI response is empty.",
    );
  });

  // Test 6
  await runTest("Whitespace-only response is rejected", () => {
    return throwsError(
      () => parseHistoricalAIResponse(" \n\t "),
      "Historical AI response is empty.",
    );
  });

  // Test 7
  await runTest("Malformed JSON is rejected", () => {
    return throwsError(
      () => parseHistoricalAIResponse('{"status":'),
      "Historical AI response contains invalid JSON.",
    );
  });

  // Test 8
  await runTest("Additional commentary is rejected", () => {
    return throwsError(
      () => parseHistoricalAIResponse("Here is your response:\n" + validJSON),
      "Historical AI response contains invalid JSON.",
    );
  });

  // Test 9
  await runTest("Insufficient information JSON is parsed", () => {
    const response = JSON.stringify(insufficientResponse);

    return JSON.stringify(parseHistoricalAIResponse(response)) === response;
  });

  // Test 10
  await runTest("Unexpected JSON structure remains unvalidated", () => {
    const response = '{"unexpected":true}';

    return JSON.stringify(parseHistoricalAIResponse(response)) === response;
  });

  // Test 11
  await runTest("Mock AI response is generated and parsed", async () => {
    let callCount = 0;

    const response = await generateHistoricalAIResponse(input, async () => {
      callCount++;
      return validJSON;
    });

    return callCount === 1 && JSON.stringify(response) === validJSON;
  });

  // Test 12
  await runTest("Generated prompt is passed to the AI provider", async () => {
    let capturedPrompt = "";

    await generateHistoricalAIResponse(input, async (prompt) => {
      capturedPrompt = prompt;
      return validJSON;
    });

    return (
      capturedPrompt.includes("Zingiber officinale") &&
      capturedPrompt.includes("ginger") &&
      capturedPrompt.includes("2001") &&
      capturedPrompt.includes("Synthetic publication for testing.")
    );
  });

  // Test 13
  await runTest("Empty sources bypass the AI provider", async () => {
    let callCount = 0;

    const response = await generateHistoricalAIResponse(
      {
        ...input,
        sources: [],
      },
      async () => {
        callCount++;
        return validJSON;
      },
    );

    return (
      callCount === 0 &&
      JSON.stringify(response) === JSON.stringify(insufficientResponse)
    );
  });

  // Test 14
  await runTest("AI provider errors are propagated", async () => {
    const providerError = new Error("Simulated AI provider failure.");

    try {
      await generateHistoricalAIResponse(input, async () => {
        throw providerError;
      });

      return false;
    } catch (error) {
      return error === providerError;
    }
  });

  // Test 15
  await runTest("Malformed AI output is rejected by the workflow", async () => {
    try {
      await generateHistoricalAIResponse(
        input,
        async () => "Invalid JSON response",
      );

      return false;
    } catch (error) {
      return (
        error instanceof Error &&
        error.message === "Historical AI response contains invalid JSON."
      );
    }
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
