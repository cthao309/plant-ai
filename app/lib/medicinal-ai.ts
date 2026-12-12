import "server-only";

import { generateAIResponse } from "@/app/lib/ai-provider";
import { buildHistoricalPrompt } from "@/app/lib/medicinal-prompt";

import type { ScoredMedicinalSource } from "@/app/lib/medicinal-relevance";
import type { HistoricalAIResponse } from "@/app/types/medicinal";

type HistoricalAIInput = {
  scientificName: string;
  commonNames: readonly string[];
  sources: readonly ScoredMedicinalSource[];
};

/**
 * Parses the raw AI response without assuming that
 * the returned data matches the expected response type.
 */
export function parseHistoricalAIResponse(response: string): unknown {
  const trimmedResponse = response.trim();

  if (!trimmedResponse) {
    throw new Error("Historical AI response is empty.");
  }

  // Remove Markdown code fences if the AI includes them.
  const fencedResponse = trimmedResponse.match(
    /^```(?:json)?\s*([\s\S]*?)\s*```$/i,
  );

  const jsonContent = fencedResponse
    ? fencedResponse[1].trim()
    : trimmedResponse;

  try {
    const parsed: unknown = JSON.parse(jsonContent);

    return parsed;
  } catch {
    throw new Error("Historical AI response contains invalid JSON.");
  }
}

/**
 * Generates a historical plant response using the
 * supplied ranked publications.
 *
 * Non-empty AI responses require runtime validation
 * before being returned to the frontend.
 */
export async function generateHistoricalAIResponse(
  input: HistoricalAIInput,
  generateResponse: (prompt: string) => Promise<string> = generateAIResponse,
): Promise<unknown> {
  if (input.sources.length === 0) {
    const response: HistoricalAIResponse = {
      status: "insufficient_information",
      historicalUses: [],
    };

    return response;
  }

  const prompt = buildHistoricalPrompt(input);

  const rawResponse = await generateResponse(prompt);

  return parseHistoricalAIResponse(rawResponse);
}
