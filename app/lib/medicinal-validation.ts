import "server-only";

import type {
  HistoricalUse,
  HistoricalAIResponse,
  UnverifiedHistoricalUse,
  HybridHistoricalAIResponse,
} from "@/app/types/medicinal";

import type { MedicinalSource } from "@/app/lib/medicinal-sources";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isNonEmptyString);
}

function normalizeStringArray(values: string[]): string[] {
  return [...new Set(values.map((value) => value.trim()))];
}

/**
 * Validates an individual historical use and verifies
 * that every cited publication exists in the supplied
 * source collection.
 */
function validateHistoricalUse(
  value: unknown,
  validPublicationIds: ReadonlySet<string>,
): HistoricalUse {
  if (!isRecord(value)) {
    throw new Error("Invalid historical use object.");
  }

  if (!isNonEmptyString(value.use)) {
    throw new Error("Invalid historical use title.");
  }

  if (!isNonEmptyString(value.description)) {
    throw new Error("Invalid historical use description.");
  }

  if (!isStringArray(value.cultures)) {
    throw new Error("Invalid historical cultures.");
  }

  if (
    !isStringArray(value.publicationIds) ||
    value.publicationIds.length === 0
  ) {
    throw new Error("Missing or invalid publication IDs.");
  }

  const publicationIds = normalizeStringArray(value.publicationIds);

  for (const publicationId of publicationIds) {
    if (
      !/^\d+$/.test(publicationId) ||
      !validPublicationIds.has(publicationId)
    ) {
      throw new Error(`Unknown or invalid publication ID: ${publicationId}`);
    }
  }

  return {
    use: value.use.trim(),
    description: value.description.trim(),
    cultures: normalizeStringArray(value.cultures),
    publicationIds,
  };
}

/**
 * Validates the structure and citation membership
 * of an AI-generated historical response.
 *
 * Citation membership does not establish that a
 * publication supports the associated historical claim.
 */
export function validateHistoricalAIResponse(
  response: unknown,
  sources: readonly MedicinalSource[],
): HistoricalAIResponse {
  if (!isRecord(response)) {
    throw new Error("Invalid historical AI response.");
  }

  if (
    response.status !== "documented" &&
    response.status !== "insufficient_information"
  ) {
    throw new Error("Invalid historical response status.");
  }

  if (!Array.isArray(response.historicalUses)) {
    throw new Error("Invalid historical uses array.");
  }

  if (response.status === "insufficient_information") {
    if (response.historicalUses.length !== 0) {
      throw new Error(
        "Insufficient information response must contain no historical uses.",
      );
    }

    return {
      status: "insufficient_information",
      historicalUses: [],
    };
  }

  if (response.historicalUses.length === 0) {
    throw new Error("Documented response must contain historical uses.");
  }

  const validPublicationIds = new Set(
    sources.map((source) => source.publicationId),
  );

  const historicalUses = response.historicalUses.map((value: unknown) =>
    validateHistoricalUse(value, validPublicationIds),
  );

  return {
    status: "documented",
    historicalUses,
  };
}

/**
 * Validates a hybrid historical AI response against
 * the expected structure and supplied publications.
 *
 * Documented uses require valid publication IDs.
 * Additional uses must not contain citation fields.
 */
export function validateHybridHistoricalAIResponse(
  response: unknown,
  sources: readonly MedicinalSource[],
): HybridHistoricalAIResponse {
  if (!isRecord(response)) {
    throw new Error("Invalid hybrid historical AI response.");
  }

  if (
    response.status !== "documented" &&
    response.status !== "unverified_only" &&
    response.status !== "insufficient_information"
  ) {
    throw new Error("Invalid hybrid historical response status.");
  }

  if (!Array.isArray(response.historicalUses)) {
    throw new Error("Invalid historical uses array.");
  }

  if (!Array.isArray(response.additionalUses)) {
    throw new Error("Invalid additional uses array.");
  }

  const validPublicationIds = new Set(
    sources.map((source) => source.publicationId),
  );

  const historicalUses = response.historicalUses.map((value: unknown) =>
    validateHistoricalUse(value, validPublicationIds),
  );

  const additionalUses = response.additionalUses.map((value: unknown) =>
    validateUnverifiedHistoricalUse(value),
  );

  const expectedStatus: HybridHistoricalAIResponse["status"] =
    historicalUses.length > 0
      ? "documented"
      : additionalUses.length > 0
        ? "unverified_only"
        : "insufficient_information";

  // Derive the final status from validated use arrays rather
  // than relying on the AI-generated status.
  if (response.status !== expectedStatus) {
    console.warn(
      `Hybrid historical response status normalized: received ${response.status}, expected ${expectedStatus}.`,
    );
  }

  return {
    status: expectedStatus,
    historicalUses,
    additionalUses,
  };
}

/**
 * Validates and normalizes an unverified traditional use.
 *
 * Unverified uses must not contain publication IDs
 * or citation-related fields.
 */
function validateUnverifiedHistoricalUse(
  value: unknown,
): UnverifiedHistoricalUse {
  if (!isRecord(value)) {
    throw new Error("Invalid unverified historical use object.");
  }

  if (!isNonEmptyString(value.use)) {
    throw new Error("Invalid unverified historical use title.");
  }

  if (!isNonEmptyString(value.description)) {
    throw new Error("Invalid unverified historical use description.");
  }

  if (!isStringArray(value.cultures)) {
    throw new Error("Invalid unverified historical cultures.");
  }

  const allowedFields = new Set(["use", "description", "cultures"]);

  if (Object.keys(value).some((key) => !allowedFields.has(key))) {
    throw new Error(
      "Unverified historical uses must not contain additional fields.",
    );
  }

  return {
    use: value.use.trim(),
    description: value.description.trim(),
    cultures: normalizeStringArray(value.cultures),
  };
}
