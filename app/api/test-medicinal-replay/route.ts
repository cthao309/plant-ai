import { NextResponse } from "next/server";

import type { MedicinalSource } from "@/app/lib/medicinal-sources";

import {
  scoreMedicinalSource,
  filterMedicinalSources,
  selectCandidateAliases,
  rankMedicinalSources,
} from "@/app/lib/medicinal-relevance";

type BaselineSource = MedicinalSource & {
  relevanceScore: number;
};

type ReplayRequest = {
  scientificName: string;
  commonNames?: string[];
  scoredSources: BaselineSource[];
};

function isBaselineSource(value: unknown): value is BaselineSource {
  if (!value || typeof value !== "object") {
    return false;
  }

  const source = value as Record<string, unknown>;

  return (
    typeof source.publicationId === "string" &&
    /^\d+$/.test(source.publicationId) &&
    typeof source.title === "string" &&
    typeof source.abstract === "string" &&
    typeof source.url === "string" &&
    typeof source.relevanceScore === "number" &&
    Number.isFinite(source.relevanceScore) &&
    source.relevanceScore >= 0
  );
}

export async function POST(request: Request) {
  // Prevent access in production.
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  try {
    const body = (await request.json()) as ReplayRequest;

    if (
      !body ||
      typeof body.scientificName !== "string" ||
      !body.scientificName.trim() ||
      body.scientificName.length > 150 ||
      !Array.isArray(body.scoredSources) ||
      body.scoredSources.length === 0 ||
      body.scoredSources.length > 100 ||
      !body.scoredSources.every(isBaselineSource)
    ) {
      return NextResponse.json(
        { error: "Invalid baseline dataset." },
        { status: 400 },
      );
    }

    const scientificName = body.scientificName.trim();
    const commonNames = body.commonNames ?? [];

    if (
      !Array.isArray(commonNames) ||
      commonNames.length > 100 ||
      !commonNames.every((name) => typeof name === "string")
    ) {
      return NextResponse.json(
        { error: "Invalid common names." },
        { status: 400 },
      );
    }

    const candidateAliases = selectCandidateAliases(
      scientificName,
      commonNames,
    );

    // Preserve the original baseline scores.
    const baselineSources = body.scoredSources;

    // Remove the original score before replaying the sources.
    const sources: MedicinalSource[] = baselineSources.map(
      ({ publicationId, title, abstract, url }) => ({
        publicationId,
        title,
        abstract,
        url,
      }),
    );

    // Evaluate using scientific names only.
    const retainedWithoutAliases = filterMedicinalSources(
      sources,
      scientificName,
    );

    // Evaluate using scientific names and candidate aliases.
    const retainedWithAliases = filterMedicinalSources(
      sources,
      scientificName,
      candidateAliases,
    );

    const rankedSources = rankMedicinalSources(
      sources,
      scientificName,
      candidateAliases,
    );

    const rankedPublications = rankedSources.map((source, index) => ({
      rank: index + 1,
      publicationId: source.publicationId,
      title: source.title,
      relevanceScore: source.relevanceScore,
    }));

    const withoutAliasIds = new Set(
      retainedWithoutAliases.map((source) => source.publicationId),
    );

    const withAliasIds = new Set(
      retainedWithAliases.map((source) => source.publicationId),
    );

    const results = sources.map((source, index) => {
      const baselineScore = baselineSources[index].relevanceScore;

      const scoreWithoutAliases = scoreMedicinalSource(source, scientificName);

      const scoreWithAliases = scoreMedicinalSource(
        source,
        scientificName,
        candidateAliases,
      );

      return {
        publicationId: source.publicationId,
        title: source.title,
        url: source.url,

        baselineScore,
        scoreWithoutAliases,
        scoreWithAliases,

        baselineRetained: baselineScore >= 7,

        retainedWithoutAliases: withoutAliasIds.has(source.publicationId),

        retainedWithAliases: withAliasIds.has(source.publicationId),

        scoringDifference: scoreWithoutAliases - baselineScore,

        aliasDifference: scoreWithAliases - scoreWithoutAliases,

        totalDifference: scoreWithAliases - baselineScore,
      };
    });

    return NextResponse.json({
      success: true,
      scientificName,
      candidateAliases,
      totalPublications: sources.length,

      summary: {
        baselineRetained: results.filter((result) => result.baselineRetained)
          .length,

        retainedWithoutAliases: retainedWithoutAliases.length,

        retainedWithAliases: retainedWithAliases.length,
      },

      totalRanked: rankedSources.length,
      rankedPublications,
      results,
    });
  } catch (error) {
    console.error("Medicinal baseline replay failed:", error);

    return NextResponse.json(
      { error: "Unable to evaluate baseline dataset." },
      { status: 500 },
    );
  }
}
