import "server-only";

import { generateAIResponse } from "@/app/lib/ai-provider";

import {
  buildHistoricalPrompt,
  buildHybridHistoricalPrompt,
} from "@/app/lib/medicinal-prompt";

import type { MedicinalSource } from "@/app/lib/medicinal-sources";

import type {
  HistoricalAIResponse,
  HybridHistoricalAIResponse,
  MedicinalSafetyContext,
} from "@/app/types/medicinal";

type HistoricalAIInput = {
  scientificName: string;
  commonNames: readonly string[];
  sources: readonly MedicinalSource[];
};

type HybridHistoricalAIInput = HistoricalAIInput & {
  safetyContext: MedicinalSafetyContext;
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
 * supplied retrieved publications.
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

/**
 * Generates documented and possible traditional plant uses
 * using retrieved publications and AI general knowledge.
 *
 * Additional unverified uses are permitted only when the
 * medicinal safety context is unrestricted.
 *
 * All generated responses require runtime validation
 * and safety enforcement before reaching the frontend.
 */
export async function generateHybridHistoricalAIResponse(
  input: HybridHistoricalAIInput,
  generateResponse: (prompt: string) => Promise<string> = generateAIResponse,
): Promise<unknown> {
  if (input.sources.length === 0 && input.safetyContext !== "unrestricted") {
    const response: HybridHistoricalAIResponse = {
      status: "insufficient_information",
      historicalUses: [],
      additionalUses: [],
    };

    return response;
  }

  const prompt = buildHybridHistoricalPrompt(input);

  const rawResponse = await generateResponse(prompt);

  return parseHistoricalAIResponse(rawResponse);
}
