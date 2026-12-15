import { NextResponse } from "next/server";

import { searchMedicinalSources } from "@/app/lib/medicinal-sources";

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

    // Retrieve publications using the scientific name.
    const sources = await searchMedicinalSources(scientificName);

    return NextResponse.json({
      success: true,
      scientificName,
      totalRetrieved: sources.length,
      sources,
    });
  } catch (error) {
    console.error("PubMed retrieval failed:", error);

    return NextResponse.json(
      { error: "Unable to retrieve medicinal sources." },
      { status: 500 },
    );
  }
}
