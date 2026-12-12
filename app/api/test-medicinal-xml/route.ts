import { NextResponse } from "next/server";
import { parseMedicinalArticleXml } from "@/app/lib/medicinal-sources";

type TestResult = {
  name: string;
  passed: boolean;
  expected: unknown;
  actual: unknown;
};

function createMockXML(articleContent: string): string {
  return `
    <PubmedArticleSet>
      <PubmedArticle>
        <MedlineCitation>
          <Article>
            ${articleContent}
          </Article>
        </MedlineCitation>
      </PubmedArticle>
    </PubmedArticleSet>
  `;
}

export async function GET() {
  // Prevent access in production.
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const results: TestResult[] = [];

  function assertEqual(name: string, actual: unknown, expected: unknown) {
    results.push({
      name,
      passed: JSON.stringify(actual) === JSON.stringify(expected),
      expected,
      actual,
    });
  }

  // Test 1: Plain text.
  const plainText = parseMedicinalArticleXml(
    createMockXML(`
      <ArticleTitle>Medicinal plants</ArticleTitle>
      <Abstract>
        <AbstractText>Traditional medicinal uses.</AbstractText>
      </Abstract>
    `),
  );

  assertEqual("Plain text extraction", plainText, {
    title: "Medicinal plants",
    abstract: "Traditional medicinal uses.",
  });

  // Test 2: Nested scientific names.
  const scientificName = parseMedicinalArticleXml(
    createMockXML(`
      <ArticleTitle>Study of <i>Ocimum basilicum</i> species.</ArticleTitle>
      <Abstract>
        <AbstractText>The plant <i>Ocimum basilicum</i> is studied.</AbstractText>
      </Abstract>
    `),
  );

  assertEqual("Nested scientific names", scientificName, {
    title: "Study of Ocimum basilicum species.",
    abstract: "The plant Ocimum basilicum is studied.",
  });

  // Test 3: Multiple nested elements.
  const nestedElements = parseMedicinalArticleXml(
    createMockXML(`
      <ArticleTitle>Study of <b><i>Ocimum basilicum</i></b>.</ArticleTitle>
    `),
  );

  assertEqual(
    "Multiple nested XML elements",
    nestedElements.title,
    "Study of Ocimum basilicum.",
  );

  // Test 4: Structured abstract.
  const structuredAbstract = parseMedicinalArticleXml(
    createMockXML(`
      <ArticleTitle>Traditional medicine study</ArticleTitle>
      <Abstract>
        <AbstractText Label="BACKGROUND">Background information.</AbstractText>
        <AbstractText Label="METHODS">Research methods.</AbstractText>
        <AbstractText Label="RESULTS">Research findings.</AbstractText>
      </Abstract>
    `),
  );

  assertEqual(
    "Structured abstract sections",
    structuredAbstract.abstract,
    "Background information. Research methods. Research findings.",
  );

  // Test 5: Numeric and named entities.
  const entities = parseMedicinalArticleXml(
    createMockXML(`
      <ArticleTitle>Temperature &amp; concentration</ArticleTitle>
      <Abstract>
        <AbstractText>4&#xb0;C and 14.6&#xb5;mol/g &#37;</AbstractText>
      </Abstract>
    `),
  );

  assertEqual("Numeric and named entities", entities, {
    title: "Temperature & concentration",
    abstract: "4°C and 14.6µmol/g %",
  });

  // Test 6: Missing titles and abstracts.
  const missingTitle = parseMedicinalArticleXml(
    createMockXML(`
      <Abstract>
        <AbstractText>Available abstract.</AbstractText>
      </Abstract>
    `),
  );

  const missingAbstract = parseMedicinalArticleXml(
    createMockXML(`
      <ArticleTitle>Available title</ArticleTitle>
    `),
  );

  assertEqual(
    "Missing titles or abstracts",
    [missingTitle, missingAbstract],
    [
      {
        title: "",
        abstract: "Available abstract.",
      },
      {
        title: "Available title",
        abstract: "",
      },
    ],
  );

  // Test 7: Missing article record.
  let missingArticleError = "";

  try {
    parseMedicinalArticleXml("<PubmedArticleSet></PubmedArticleSet>");
  } catch (error) {
    missingArticleError = error instanceof Error ? error.message : "";
  }

  assertEqual(
    "Missing article record",
    missingArticleError,
    "PubMed publication data is missing.",
  );

  // Test 8: Whitespace preservation.
  const whitespace = parseMedicinalArticleXml(
    createMockXML(`
      <ArticleTitle>  Study of <i>Ocimum</i> species.  </ArticleTitle>
    `),
  );

  assertEqual(
    "Whitespace preservation",
    whitespace.title,
    "Study of Ocimum species.",
  );

  // Test 9: Exclude XML attributes.
  const attributes = parseMedicinalArticleXml(
    createMockXML(`
      <ArticleTitle Language="English">Plant research</ArticleTitle>
      <Abstract>
        <AbstractText Label="RESULTS" Category="MEDICINAL">Research findings.</AbstractText>
      </Abstract>
    `),
  );

  assertEqual("Exclude XML attributes", attributes, {
    title: "Plant research",
    abstract: "Research findings.",
  });

  // Test 10: Prevent double decoding.
  const escapedEntities = parseMedicinalArticleXml(
    createMockXML(`
      <ArticleTitle>Literal &amp;#176; and &amp;amp;</ArticleTitle>
    `),
  );

  assertEqual(
    "Prevent accidental double decoding",
    escapedEntities.title,
    "Literal &#176; and &amp;",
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
}
