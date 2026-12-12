import { NextResponse } from "next/server";

import type { MedicinalSource } from "@/app/lib/medicinal-sources";

import {
  scoreMedicinalSource,
  filterMedicinalSources,
  selectCandidateAliases,
  rankMedicinalSources,
} from "@/app/lib/medicinal-relevance";

type TestResult = {
  name: string;
  passed: boolean;
  expected: unknown;
  actual: unknown;
};

function createMockSource(
  publicationId: string,
  title: string,
  abstract: string,
): MedicinalSource {
  return {
    publicationId,
    title,
    abstract,
    url: `https://pubmed.ncbi.nlm.nih.gov/${publicationId}/`,
  };
}

function assertEqual(
  name: string,
  actual: unknown,
  expected: unknown,
): TestResult {
  return {
    name,
    passed: JSON.stringify(actual) === JSON.stringify(expected),
    expected,
    actual,
  };
}

export async function GET() {
  // Prevent access to this temporary endpoint in production.
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  try {
    const scientificName = "Ocimum basilicum";

    const relevantSource = createMockSource(
      "1001",
      "Ethnobotanical study of Ocimum basilicum",
      "Ocimum basilicum is discussed in traditional medicine.",
    );

    const unrelatedSource = createMockSource(
      "1002",
      "Genetic analysis of Ocimum basilicum",
      "This study examines genetic diversity and plant growth.",
    );

    const differentPlantSource = createMockSource(
      "1003",
      "Ethnobotanical study of Aloe vera",
      "Aloe vera is discussed in traditional medicine.",
    );

    const belowThresholdSource = createMockSource(
      "1004",
      "Analysis of Ocimum basilicum",
      "Ocimum basilicum is discussed in traditional medicine.",
    );

    const thresholdSource = createMockSource(
      "1005",
      "Ethnobotanical research",
      "Ocimum basilicum is discussed as a medicinal plant.",
    );

    const equalScoreSource = createMockSource(
      "1006",
      "Folk medicine practices",
      "Ocimum basilicum is included as a medicinal plant.",
    );

    const strongTitleSource = createMockSource(
      "1007",
      "Ethnobotanical study of Ocimum basilicum",
      "This study examines plant characteristics.",
    );

    const generalTitleSource = createMockSource(
      "1008",
      "Medicinal plant Ocimum basilicum",
      "This study examines plant characteristics.",
    );

    const strongAbstractSource = createMockSource(
      "1009",
      "Plant characteristics",
      "Ocimum basilicum has documented traditional uses.",
    );

    const generalAbstractSource = createMockSource(
      "1010",
      "Plant characteristics",
      "Ocimum basilicum is discussed in traditional medicine.",
    );

    const sameSentenceSource = createMockSource(
      "1011",
      "Plant characteristics",
      "Ocimum basilicum has a history of traditional use.",
    );

    const separateSentenceSource = createMockSource(
      "1012",
      "Plant characteristics",
      "Traditional use was discussed. Ocimum basilicum was included in the study.",
    );

    const bothContextualSource = createMockSource(
      "1013",
      "Ethnobotanical study of Ocimum basilicum",
      "Ocimum basilicum has a history of traditional use.",
    );

    const multipleStrongTitleSource = createMockSource(
      "1014",
      "Ethnobotanical study of Ocimum basilicum in folk medicine and traditional healing",
      "This study examines plant characteristics.",
    );

    const multipleStrongAbstractSource = createMockSource(
      "1015",
      "Plant characteristics",
      "Ocimum basilicum is discussed in folk medicine, traditional healing, and historical use.",
    );

    const mixedKeywordSource = createMockSource(
      "1016",
      "Ethnobotanical study of the medicinal plant Ocimum basilicum",
      "Ocimum basilicum is discussed in traditional medicine and folk medicine.",
    );

    const multipleGeneralKeywordSource = createMockSource(
      "1017",
      "Medicinal plant Ocimum basilicum",
      "Ocimum basilicum is discussed in traditional medicine and medicinal use.",
    );

    const laboratoryStudySource = createMockSource(
      "1018",
      "Chemical analysis of Ocimum basilicum essential oils",
      "Traditional medicine provides background for this research. Ocimum basilicum samples were analyzed for chemical composition.",
    );

    const unrelatedMedicinalClaimSource = createMockSource(
      "1019",
      "Comparative analysis of medicinal plants",
      "Aloe vera has a history of traditional use. Ocimum basilicum was included for chemical comparison.",
    );

    const multiPlantStudySource = createMockSource(
      "1020",
      "Ethnobotanical study of medicinal plants",
      "Traditional use of Aloe vera was documented. Ocimum basilicum was included in the botanical inventory.",
    );

    const plantSpecificHistoricalSource = createMockSource(
      "1021",
      "Ethnobotanical study of Ocimum basilicum",
      "Ocimum basilicum has a history of traditional use for digestive discomfort.",
    );

    // Mock publications for alias matching tests.

    const aliasTitleSource = createMockSource(
      "1022",
      "Ethnobotanical study of ginger",
      "This study examines plant characteristics.",
    );

    const aliasAbstractSource = createMockSource(
      "1023",
      "Plant characteristics",
      "Ginger has a history of traditional use.",
    );

    const multipleAliasesSource = createMockSource(
      "1024",
      "Ethnobotanical study of sweet basil",
      "Basil has a history of traditional use.",
    );

    const partialWordAliasSource = createMockSource(
      "1025",
      "Ethnobotanical study",
      "Gingerbread is discussed in folk medicine.",
    );

    const specialCharacterAliasSource = createMockSource(
      "1026",
      "Ethnobotanical study",
      "Test plant (A) has a history of traditional use.",
    );

    const separateSentenceAliasSource = createMockSource(
      "1027",
      "Plant characteristics",
      "Traditional use was discussed. Ginger was included in the study.",
    );

    const results: TestResult[] = [];

    // Test 1: Relevant medicinal source is retained.
    results.push(
      assertEqual(
        "Relevant medicinal source is retained",
        filterMedicinalSources([relevantSource], scientificName).length,
        1,
      ),
    );

    // Test 2: Non-medicinal source is excluded.
    results.push(
      assertEqual(
        "Non-medicinal source is excluded",
        filterMedicinalSources([unrelatedSource], scientificName).length,
        0,
      ),
    );

    // Test 3: Source about a different plant is excluded.
    results.push(
      assertEqual(
        "Different plant source is excluded",
        filterMedicinalSources([differentPlantSource], scientificName).length,
        0,
      ),
    );

    // Test 4: Scientific name matching is case-insensitive.
    results.push(
      assertEqual(
        "Case-insensitive scientific name matching",
        scoreMedicinalSource(relevantSource, "OCIMUM BASILICUM"),
        12,
      ),
    );

    // Test 5: Extra whitespace is normalized.
    results.push(
      assertEqual(
        "Scientific name whitespace normalization",
        scoreMedicinalSource(relevantSource, "  Ocimum   basilicum  "),
        12,
      ),
    );

    // Test 6: Empty scientific name returns zero.
    results.push(
      assertEqual(
        "Empty scientific name returns zero",
        scoreMedicinalSource(relevantSource, ""),
        0,
      ),
    );

    // Test 7: Empty source array returns an empty array.
    results.push(
      assertEqual(
        "Empty source array returns an empty array",
        filterMedicinalSources([], scientificName),
        [],
      ),
    );

    // Test 8: Source below the minimum score is excluded.
    results.push(
      assertEqual(
        "Source below minimum relevance score is excluded",
        {
          score: scoreMedicinalSource(belowThresholdSource, scientificName),
          retained: filterMedicinalSources(
            [belowThresholdSource],
            scientificName,
          ).length,
        },
        {
          score: 6,
          retained: 0,
        },
      ),
    );

    // Test 9: Source at the minimum score is retained.
    results.push(
      assertEqual(
        "Source at minimum relevance score is retained",
        {
          score: scoreMedicinalSource(thresholdSource, scientificName),
          retained: filterMedicinalSources([thresholdSource], scientificName)
            .length,
        },
        {
          score: 7,
          retained: 1,
        },
      ),
    );

    // Test 10: Sources are ranked by descending relevance.
    const rankedSources = filterMedicinalSources(
      [thresholdSource, unrelatedSource, relevantSource],
      scientificName,
    );

    results.push(
      assertEqual(
        "Sources are ranked by descending relevance score",
        rankedSources.map((source) => source.publicationId),
        ["1001", "1005"],
      ),
    );

    // Test 11: Equal scores preserve original ordering.
    const equalScoreSources = filterMedicinalSources(
      [equalScoreSource, thresholdSource],
      scientificName,
    );

    results.push(
      assertEqual(
        "Equal scores preserve original source ordering",
        equalScoreSources.map((source) => source.publicationId),
        ["1006", "1005"],
      ),
    );

    // Test 12: Original source array is not modified.
    const originalSources = [thresholdSource, relevantSource, unrelatedSource];

    const originalSnapshot = JSON.stringify(originalSources);

    filterMedicinalSources(originalSources, scientificName);

    results.push(
      assertEqual(
        "Original source array remains unchanged",
        JSON.stringify(originalSources),
        originalSnapshot,
      ),
    );

    // Test 13: Strong title keyword scoring.
    results.push(
      assertEqual(
        "Strong medicinal keyword in title",
        scoreMedicinalSource(strongTitleSource, scientificName),
        9,
      ),
    );

    // Test 14: General title keyword scoring.
    results.push(
      assertEqual(
        "General medicinal keyword in title",
        scoreMedicinalSource(generalTitleSource, scientificName),
        4,
      ),
    );

    // Test 15: Strong abstract keyword scoring.
    results.push(
      assertEqual(
        "Strong medicinal keyword in abstract",
        scoreMedicinalSource(strongAbstractSource, scientificName),
        8,
      ),
    );

    // Test 16: General abstract keyword scoring.
    results.push(
      assertEqual(
        "General medicinal keyword in abstract",
        scoreMedicinalSource(generalAbstractSource, scientificName),
        3,
      ),
    );

    // Test 17: Same-sentence contextual matching.
    results.push(
      assertEqual(
        "Same-sentence contextual matching receives bonus",
        scoreMedicinalSource(sameSentenceSource, scientificName),
        8,
      ),
    );

    // Test 18: Separate sentences receive no contextual bonus.
    results.push(
      assertEqual(
        "Separate sentences receive no contextual bonus",
        scoreMedicinalSource(separateSentenceSource, scientificName),
        2,
      ),
    );

    // Test 19: Contextual bonus is awarded only once.
    results.push(
      assertEqual(
        "Contextual matching in both fields receives only one bonus",
        scoreMedicinalSource(bothContextualSource, scientificName),
        15,
      ),
    );

    // Test 20: Multiple strong title keywords do not inflate scores.
    results.push(
      assertEqual(
        "Multiple strong title keywords receive only one score",
        scoreMedicinalSource(multipleStrongTitleSource, scientificName),
        10,
      ),
    );

    // Test 21: Multiple strong abstract keywords do not inflate scores.
    results.push(
      assertEqual(
        "Multiple strong abstract keywords receive only one score",
        scoreMedicinalSource(multipleStrongAbstractSource, scientificName),
        8,
      ),
    );

    // Test 22: Strong and general keyword scores are not combined.
    results.push(
      assertEqual(
        "Mixed keywords receive only the strongest score per field",
        scoreMedicinalSource(mixedKeywordSource, scientificName),
        15,
      ),
    );

    // Test 23: Multiple general keywords do not inflate scores.
    results.push(
      assertEqual(
        "Multiple general keywords receive only one score per field",
        scoreMedicinalSource(multipleGeneralKeywordSource, scientificName),
        7,
      ),
    );

    // Test 24: Laboratory research is excluded.
    results.push(
      assertEqual(
        "Laboratory research with general medicinal background is excluded",
        {
          score: scoreMedicinalSource(laboratoryStudySource, scientificName),
          retained: filterMedicinalSources(
            [laboratoryStudySource],
            scientificName,
          ).length,
        },
        { score: 6, retained: 0 },
      ),
    );

    // Test 25: Unrelated medicinal claims are excluded.
    results.push(
      assertEqual(
        "Medicinal claims about another plant are excluded",
        {
          score: scoreMedicinalSource(
            unrelatedMedicinalClaimSource,
            scientificName,
          ),
          retained: filterMedicinalSources(
            [unrelatedMedicinalClaimSource],
            scientificName,
          ).length,
        },
        { score: 3, retained: 0 },
      ),
    );

    // Test 26: Unrelated multi-plant medicinal context is excluded.
    results.push(
      assertEqual(
        "Multi-plant study with unrelated medicinal context is excluded",
        {
          score: scoreMedicinalSource(multiPlantStudySource, scientificName),
          retained: filterMedicinalSources(
            [multiPlantStudySource],
            scientificName,
          ).length,
        },
        { score: 6, retained: 0 },
      ),
    );

    // Test 27: Plant-specific historical information is retained.
    results.push(
      assertEqual(
        "Plant-specific historical medicinal information is retained",
        {
          score: scoreMedicinalSource(
            plantSpecificHistoricalSource,
            scientificName,
          ),
          retained: filterMedicinalSources(
            [plantSpecificHistoricalSource],
            scientificName,
          ).length,
        },
        { score: 15, retained: 1 },
      ),
    );

    // Test 28: Common name in title.
    results.push(
      assertEqual(
        "Recognizes common name in title",
        scoreMedicinalSource(aliasTitleSource, "Zingiber officinale", [
          "ginger",
        ]),
        8,
      ),
    );

    // Test 29: Common name in abstract.
    results.push(
      assertEqual(
        "Recognizes common name in abstract",
        scoreMedicinalSource(aliasAbstractSource, "Zingiber officinale", [
          "ginger",
        ]),
        7,
      ),
    );

    // Test 30: Case-insensitive alias matching.
    results.push(
      assertEqual(
        "Matches aliases regardless of capitalization",
        scoreMedicinalSource(aliasAbstractSource, "Zingiber officinale", [
          "GINGER",
        ]),
        7,
      ),
    );

    // Test 31: Alias whitespace normalization.
    results.push(
      assertEqual(
        "Normalizes whitespace in aliases",
        scoreMedicinalSource(multipleAliasesSource, "Ocimum basilicum", [
          "  sweet   basil  ",
          "  basil  ",
        ]),
        13,
      ),
    );

    // Test 32: Duplicate aliases.
    results.push(
      assertEqual(
        "Duplicate aliases do not inflate relevance score",
        scoreMedicinalSource(aliasAbstractSource, "Zingiber officinale", [
          "ginger",
          "Ginger",
          " ginger ",
        ]),
        7,
      ),
    );

    // Test 33: Empty aliases.
    results.push(
      assertEqual(
        "Ignores empty and whitespace-only aliases",
        scoreMedicinalSource(aliasAbstractSource, "Zingiber officinale", [
          "",
          "   ",
        ]),
        0,
      ),
    );

    // Test 34: Multiple valid aliases.
    results.push(
      assertEqual(
        "Recognizes multiple plant aliases",
        scoreMedicinalSource(multipleAliasesSource, "Ocimum basilicum", [
          "basil",
          "sweet basil",
        ]),
        13,
      ),
    );

    // Test 35: Partial-word matching.
    results.push(
      assertEqual(
        "Rejects partial-word alias matches",
        scoreMedicinalSource(partialWordAliasSource, "Zingiber officinale", [
          "ginger",
        ]),
        0,
      ),
    );

    // Test 36: Regex special characters.
    results.push(
      assertEqual(
        "Matches aliases containing regex special characters",
        scoreMedicinalSource(specialCharacterAliasSource, "Testus plantus", [
          "Test plant (A)",
        ]),
        11,
      ),
    );

    // Test 37: Contextual alias matching.
    results.push(
      assertEqual(
        "Applies contextual bonus only for same-sentence matches",
        {
          sameSentence: scoreMedicinalSource(
            aliasAbstractSource,
            "Zingiber officinale",
            ["ginger"],
          ),
          separateSentences: scoreMedicinalSource(
            separateSentenceAliasSource,
            "Zingiber officinale",
            ["ginger"],
          ),
        },
        {
          sameSentence: 7,
          separateSentences: 1,
        },
      ),
    );

    // Test 38: Empty scientific name.
    results.push(
      assertEqual(
        "Requires scientific name even when aliases are provided",
        scoreMedicinalSource(aliasAbstractSource, "", ["ginger"]),
        0,
      ),
    );

    // Test 39: Alias propagation through filtering.
    results.push(
      assertEqual(
        "Passes aliases through medicinal source filtering",
        {
          withAliases: filterMedicinalSources(
            [aliasAbstractSource, partialWordAliasSource],
            "Zingiber officinale",
            ["ginger"],
          ).map((source) => source.publicationId),
          withoutAliases: filterMedicinalSources(
            [aliasAbstractSource, partialWordAliasSource],
            "Zingiber officinale",
          ).map((source) => source.publicationId),
        },
        {
          withAliases: ["1023"],
          withoutAliases: [],
        },
      ),
    );

    // Test 40: Valid common names.
    results.push(
      assertEqual(
        "Accepts valid candidate aliases",
        selectCandidateAliases("Zingiber officinale", [
          "ginger",
          "garden ginger",
        ]),
        ["ginger", "garden ginger"],
      ),
    );

    // Test 41: Case normalization.
    results.push(
      assertEqual(
        "Normalizes uppercase aliases",
        selectCandidateAliases("Zingiber officinale", [
          "GINGER",
          "Garden Ginger",
        ]),
        ["ginger", "garden ginger"],
      ),
    );

    // Test 42: Whitespace normalization.
    results.push(
      assertEqual(
        "Normalizes whitespace in candidate aliases",
        selectCandidateAliases("Zingiber officinale", [
          "  ginger  ",
          " garden   ginger ",
        ]),
        ["ginger", "garden ginger"],
      ),
    );

    // Test 43: Duplicate aliases.
    results.push(
      assertEqual(
        "Removes case-insensitive duplicate aliases",
        selectCandidateAliases("Zingiber officinale", [
          "ginger",
          "Ginger",
          " GINGER ",
        ]),
        ["ginger"],
      ),
    );

    // Test 44: Empty aliases.
    results.push(
      assertEqual(
        "Rejects empty and whitespace-only aliases",
        selectCandidateAliases("Zingiber officinale", [
          "",
          " ",
          "   ",
          "ginger",
        ]),
        ["ginger"],
      ),
    );

    // Test 45: Scientific name duplication.
    results.push(
      assertEqual(
        "Removes aliases identical to the scientific name",
        selectCandidateAliases("Zingiber officinale", [
          "Zingiber officinale",
          " ZINGIBER OFFICINALE ",
          "ginger",
        ]),
        ["ginger"],
      ),
    );

    // Test 46: Alias length boundaries.
    results.push(
      assertEqual(
        "Enforces minimum and maximum alias lengths",
        selectCandidateAliases("Zingiber officinale", [
          "ab",
          "abc",
          "a".repeat(100),
          "a".repeat(101),
        ]),
        ["abc", "a".repeat(100)],
      ),
    );

    // Test 47: Unsupported characters.
    results.push(
      assertEqual(
        "Rejects unsupported characters and numeric-only aliases",
        selectCandidateAliases("Zingiber officinale", [
          "12345",
          "ginger123",
          "ginger@plant",
          "ginger!",
          "---",
          "...",
          "ginger",
        ]),
        ["ginger"],
      ),
    );

    // Test 48: Unicode letters and supported punctuation.
    results.push(
      assertEqual(
        "Accepts Unicode letters and supported punctuation",
        selectCandidateAliases("Testus plantus", [
          "Gingémbre",
          "生姜根",
          "sweet-basil",
          "St. John's wort",
          "St. John’s wort",
          "cafe\u0301",
        ]),
        [
          "gingémbre",
          "生姜根",
          "sweet-basil",
          "st. john's wort",
          "st. john’s wort",
          "cafe\u0301",
        ],
      ),
    );

    // Test 49: Missing scientific name.
    results.push(
      assertEqual(
        "Rejects candidate aliases without a scientific name",
        {
          empty: selectCandidateAliases("", ["ginger"]),
          whitespace: selectCandidateAliases("   ", ["ginger"]),
        },
        {
          empty: [],
          whitespace: [],
        },
      ),
    );

    // Test 50: Plant-specific title prevents cross-context penalty.
    const plantSpecificTitleSource = createMockSource(
      "1028",
      "Ethnobotanical study of Ocimum basilicum",
      "Traditional use was documented through interviews with local communities.",
    );

    results.push(
      assertEqual(
        "Plant-specific title prevents cross-context penalty",
        {
          score: scoreMedicinalSource(plantSpecificTitleSource, scientificName),
          retained: filterMedicinalSources(
            [plantSpecificTitleSource],
            scientificName,
          ).length,
        },
        { score: 12, retained: 1 },
      ),
    );

    // Test 51: Historical context prevents cross-context penalty.
    const historicalContextSource = createMockSource(
      "1029",
      "Interviews with local communities",
      "Ocimum basilicum has a history of traditional use.",
    );

    results.push(
      assertEqual(
        "Historical context in the abstract prevents cross-context penalty",
        {
          score: scoreMedicinalSource(historicalContextSource, scientificName),
          retained: filterMedicinalSources(
            [historicalContextSource],
            scientificName,
          ).length,
        },
        { score: 8, retained: 1 },
      ),
    );

    // Test 52: General medicinal keywords do not trigger the penalty.
    const generalContextSource = createMockSource(
      "1030",
      "Botanical inventory",
      "Traditional medicine was discussed. Ocimum basilicum was included in the inventory.",
    );

    results.push(
      assertEqual(
        "General medicinal keywords do not trigger cross-context penalty",
        {
          score: scoreMedicinalSource(generalContextSource, scientificName),
          retained: filterMedicinalSources(
            [generalContextSource],
            scientificName,
          ).length,
        },
        { score: 3, retained: 0 },
      ),
    );

    // Test 53: Document a cross-sentence false-negative limitation.
    const crossSentenceHistoricalSource = createMockSource(
      "1031",
      "Ethnobotanical study of medicinal plants",
      "Ocimum basilicum was documented during community interviews. Its traditional use was described by local elders.",
    );

    results.push(
      assertEqual(
        "Documents a limitation involving historical context across sentences",
        {
          score: scoreMedicinalSource(
            crossSentenceHistoricalSource,
            scientificName,
          ),
          retained: filterMedicinalSources(
            [crossSentenceHistoricalSource],
            scientificName,
          ).length,
        },
        { score: 6, retained: 0 },
      ),
    );

    // Test 54: Ranking includes below-threshold publications.
    results.push(
      assertEqual(
        "Ranking includes below-threshold publications",
        rankMedicinalSources([belowThresholdSource], scientificName).map(
          (source) => ({
            publicationId: source.publicationId,
            relevanceScore: source.relevanceScore,
          }),
        ),
        [
          {
            publicationId: "1004",
            relevanceScore: 6,
          },
        ],
      ),
    );

    // Test 55: Ranking includes zero-score publications.
    results.push(
      assertEqual(
        "Ranking includes zero-score publications",
        rankMedicinalSources([unrelatedSource], scientificName).map(
          (source) => ({
            publicationId: source.publicationId,
            relevanceScore: source.relevanceScore,
          }),
        ),
        [
          {
            publicationId: "1002",
            relevanceScore: 0,
          },
        ],
      ),
    );

    // Test 56: Publications are ranked by descending relevance.
    results.push(
      assertEqual(
        "Publications are ranked by descending relevance",
        rankMedicinalSources(
          [
            unrelatedSource,
            belowThresholdSource,
            relevantSource,
            thresholdSource,
          ],
          scientificName,
        ).map((source) => source.relevanceScore),
        [12, 7, 6, 0],
      ),
    );

    // Test 57: Equal scores preserve original publication order.
    results.push(
      assertEqual(
        "Ranking preserves original order for equal scores",
        rankMedicinalSources(
          [equalScoreSource, thresholdSource],
          scientificName,
        ).map((source) => source.publicationId),
        ["1006", "1005"],
      ),
    );

    // Test 58: Ranking does not modify original publications.
    const rankingOriginalSources = [
      unrelatedSource,
      relevantSource,
      belowThresholdSource,
    ];

    const rankingOriginalSnapshot = JSON.stringify(rankingOriginalSources);

    rankMedicinalSources(rankingOriginalSources, scientificName);

    results.push(
      assertEqual(
        "Ranking does not modify original publication data",
        JSON.stringify(rankingOriginalSources),
        rankingOriginalSnapshot,
      ),
    );

    // Test 59: Ranking supports candidate aliases.
    results.push(
      assertEqual(
        "Ranking supports candidate aliases",
        rankMedicinalSources([aliasAbstractSource], "Zingiber officinale", [
          "ginger",
        ]).map((source) => ({
          publicationId: source.publicationId,
          relevanceScore: source.relevanceScore,
        })),
        [
          {
            publicationId: "1023",
            relevanceScore: 7,
          },
        ],
      ),
    );

    // Test 60: Ranking handles an empty publication array.
    results.push(
      assertEqual(
        "Ranking handles an empty publication array",
        rankMedicinalSources([], scientificName),
        [],
      ),
    );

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
  } catch (error) {
    console.error("Medicinal relevance testing failed:", error);

    return NextResponse.json(
      { error: "Unable to complete relevance tests." },
      { status: 500 },
    );
  }
}
