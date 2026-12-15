import { NextResponse } from "next/server";

import { generateHybridHistoricalAIResponse } from "@/app/lib/medicinal-ai";
import { validateHybridHistoricalAIResponse } from "@/app/lib/medicinal-validation";

import { enforceMedicinalSafety } from "@/app/lib/medicinal-safety-enforcement";

import type { MedicinalSafetyContext } from "@/app/types/medicinal";
import type { MedicinalSource } from "@/app/lib/medicinal-sources";

function isMedicinalSource(value: unknown): value is MedicinalSource {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }

  const source = value as Record<string, unknown>;

  return (
    typeof source.publicationId === "string" &&
    /^\d+$/.test(source.publicationId) &&
    typeof source.title === "string" &&
    source.title.trim().length > 0 &&
    typeof source.abstract === "string" &&
    source.abstract.trim().length > 0 &&
    typeof source.url === "string"
  );
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  let stage = "request_validation";
  const startedAt = Date.now();

  try {
    const body = await request.json();

    // Support current and previously saved evaluation datasets.
    const inputSources = body?.sources ?? body?.scoredSources;

    if (
      !body ||
      typeof body.scientificName !== "string" ||
      !body.scientificName.trim() ||
      body.scientificName.length > 150 ||
      !Array.isArray(body.commonNames) ||
      body.commonNames.length > 100 ||
      !body.commonNames.every((name: unknown) => typeof name === "string") ||
      !Array.isArray(inputSources) ||
      inputSources.length > 5 ||
      !inputSources.every(isMedicinalSource)
    ) {
      return NextResponse.json(
        { error: "Invalid evaluation dataset." },
        { status: 400 },
      );
    }

    const scientificName: string = body.scientificName.trim();
    const commonNames: string[] = body.commonNames;

    const safetyContext: MedicinalSafetyContext =
      body.safetyContext ?? "unknown";

    if (
      safetyContext !== "restricted" &&
      safetyContext !== "unrestricted" &&
      safetyContext !== "unknown"
    ) {
      return NextResponse.json(
        { error: "Invalid medicinal safety context." },
        { status: 400 },
      );
    }

    // Preserve publication order and discard legacy ranking metadata.
    const sources: MedicinalSource[] = inputSources.map(
      ({ publicationId, title, abstract, url }: MedicinalSource) => ({
        publicationId,
        title,
        abstract,
        url,
      }),
    );

    stage = "ai_generation";

    const rawResponse = await generateHybridHistoricalAIResponse({
      scientificName,
      commonNames,
      sources,
      safetyContext,
    });

    stage = "response_validation";

    const validatedResponse = validateHybridHistoricalAIResponse(
      rawResponse,
      sources,
    );

    stage = "safety_enforcement";

    const safeResponse = enforceMedicinalSafety(
      validatedResponse,
      safetyContext,
    );

    stage = "citation_resolution";

    const historicalUses = safeResponse.historicalUses.map((use) => ({
      ...use,
      references: sources
        .filter((source) => use.publicationIds.includes(source.publicationId))
        .map((source) => ({
          publicationId: source.publicationId,
          title: source.title,
          abstract: source.abstract,
          url: `https://pubmed.ncbi.nlm.nih.gov/${source.publicationId}/`,
        })),
    }));

    return NextResponse.json({
      success: true,
      scientificName,
      commonNames,
      totalPublications: sources.length,
      durationMs: Date.now() - startedAt,
      safetyContext,
      safetyWarning: safeResponse.safetyWarning,
      status: safeResponse.status,
      totalHistoricalUses: historicalUses.length,
      historicalUses,
      totalAdditionalUses: safeResponse.additionalUses.length,
      additionalUses: safeResponse.additionalUses,
      ...(body.includeDiagnostics === true
        ? {
            diagnostics: {
              rawResponse,
              validatedResponse,
              safeResponse,
            },
          }
        : {}),
      publications: sources.map((source) => ({
        publicationId: source.publicationId,
        title: source.title,
      })),
    });
  } catch (error) {
    console.error("Historical AI evaluation failed:", stage, error);

    return NextResponse.json(
      {
        success: false,
        stage,
        durationMs: Date.now() - startedAt,
        error: "Historical AI evaluation failed.",
      },
      { status: 500 },
    );
  }
}
