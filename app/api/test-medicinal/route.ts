import { NextResponse } from "next/server";

import { searchMedicinalSources } from "@/app/lib/medicinal-sources";

import {
  scoreMedicinalSource,
  filterMedicinalSources,
  selectCandidateAliases,
} from "@/app/lib/medicinal-relevance";

export async function GET(request: Request) {
  // Prevent access to this temporary endpoint in production.
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  try {
    const { searchParams } = new URL(request.url);

    const scientificName =
      searchParams.get("scientificName")?.trim() ?? "Ocimum basilicum";

    if (
      !scientificName ||
      scientificName.length > 150 ||
      !/^[\p{L}\p{M}\s.'×-]+$/u.test(scientificName)
    ) {
      return NextResponse.json(
        { error: "Invalid scientific name." },
        { status: 400 },
      );
    }

    // Extract and screen optional common names.
    const commonNames = searchParams.getAll("commonName");

    const candidateAliases = selectCandidateAliases(
      scientificName,
      commonNames,
    );

    // Retrieve publications using the scientific name.
    const sources = await searchMedicinalSources(scientificName);

    // Score publications using the scientific name and candidate aliases.
    const scoredSources = sources.map((source) => ({
      ...source,
      relevanceScore: scoreMedicinalSource(
        source,
        scientificName,
        candidateAliases,
      ),
    }));

    const retainedSources = filterMedicinalSources(
      sources,
      scientificName,
      candidateAliases,
    );

    const retainedIds = new Set(
      retainedSources.map((source) => source.publicationId),
    );

    const excludedSources = scoredSources.filter(
      (source) => !retainedIds.has(source.publicationId),
    );

    return NextResponse.json({
      success: true,
      scientificName,
      commonNames,
      candidateAliases,
      totalRetrieved: sources.length,
      totalRetained: retainedSources.length,
      totalExcluded: excludedSources.length,
      scoredSources,
      retainedSources,
      excludedSources,
    });
  } catch (error) {
    console.error("PubMed retrieval failed:", error);

    return NextResponse.json(
      { error: "Unable to retrieve medicinal sources." },
      { status: 500 },
    );
  }
}
