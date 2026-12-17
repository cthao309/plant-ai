import "server-only";

import { XMLParser } from "fast-xml-parser";

export type MedicinalSource = {
  title: string;
  url: string;
  abstract: string;
  publicationId: string;
};

type PubMedSearchResponse = {
  esearchresult?: {
    idlist?: string[];
  };
};

type XMLNode = Record<string, unknown>;

function getXMLChildren(nodes: XMLNode[], tagName: string): XMLNode[] {
  return nodes.flatMap((node) => {
    const children = node[tagName];

    return Array.isArray(children) ? (children as XMLNode[]) : [];
  });
}

function extractXMLText(nodes: XMLNode[]): string {
  return nodes
    .map((node) =>
      Object.entries(node)
        .map(([key, value]) => {
          if (key === "#text") {
            return typeof value === "string" ? value : "";
          }

          // Ignore attributes and XML comments.
          if (key === ":@" || key === "#comment") {
            return "";
          }

          if (Array.isArray(value)) {
            return extractXMLText(value as XMLNode[]);
          }

          return "";
        })
        .join(""),
    )
    .join("");
}

export async function searchMedicinalSources(
  scientificName: string,
): Promise<MedicinalSource[]> {
  const query = `"${scientificName}"[Title/Abstract] AND (
    "ethnobotany"[Title/Abstract] OR
    "ethnobotanical"[Title/Abstract] OR
    "ethnomedicine"[Title/Abstract] OR
    "traditional medicine"[Title/Abstract] OR
    "traditional use"[Title/Abstract] OR
    "traditional uses"[Title/Abstract] OR
    "folk medicine"[Title/Abstract] OR
    "historical use"[Title/Abstract] OR
    "medicinal uses"[Title/Abstract]
  )`;

  const params = new URLSearchParams({
    db: "pubmed",
    term: query,
    retmode: "json",
    retmax: "5",
  });

  const response = await fetch(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${params.toString()}`,
    {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    },
  );

  if (!response.ok) {
    throw new Error("PubMed search failed.");
  }

  const data: PubMedSearchResponse = await response.json();

  const publicationIds = data.esearchresult?.idlist ?? [];

  const sources: MedicinalSource[] = [];

  for (const id of publicationIds) {
    // Respect PubMed's API rate limit.
    await new Promise((resolve) => setTimeout(resolve, 1200));

    try {
      const { title, abstract } = await fetchMedicinalAbstract(id);

      if (!title || !abstract) {
        console.warn(`Skipping incomplete PubMed record: ${id}`);
        continue;
      }

      sources.push({
        title,
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
        abstract,
        publicationId: id,
      });
    } catch (error) {
      console.error(`Failed to retrieve PubMed record ${id}:`, error);
    }
  }

  return sources;
}

export async function fetchMedicinalAbstract(
  publicationId: string,
): Promise<{ title: string; abstract: string }> {
  if (!/^\d+$/.test(publicationId)) {
    throw new Error("Invalid PubMed publication ID.");
  }

  const params = new URLSearchParams({
    db: "pubmed",
    id: publicationId,
    retmode: "xml",
  });

  const response = await fetch(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?${params.toString()}`,
    {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    },
  );

  if (!response.ok) {
    throw new Error(
      `Unable to retrieve PubMed publication. HTTP ${response.status}`,
    );
  }

  const xml = await response.text();

  return parseMedicinalArticleXml(xml);
}

export function parseMedicinalArticleXml(xml: string): {
  title: string;
  abstract: string;
} {
  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    removeNSPrefix: true,
    textNodeName: "#text",
    trimValues: false,
    parseTagValue: false,
    processEntities: true,
    htmlEntities: true,
  });

  const data: XMLNode[] = parser.parse(xml);

  const articleSet = getXMLChildren(data, "PubmedArticleSet");

  const pubmedArticle = getXMLChildren(articleSet, "PubmedArticle");

  const medlineCitation = getXMLChildren(pubmedArticle, "MedlineCitation");

  const article = getXMLChildren(medlineCitation, "Article");

  if (article.length === 0) {
    throw new Error("PubMed publication data is missing.");
  }

  const title = extractXMLText(getXMLChildren(article, "ArticleTitle")).trim();

  const abstractNodes = getXMLChildren(article, "Abstract");

  const abstract = abstractNodes
    .flatMap((node) => {
      const section = node["AbstractText"];

      if (!Array.isArray(section)) {
        return [];
      }

      return [extractXMLText(section as XMLNode[]).trim()];
    })
    .filter(Boolean)
    .join(" ");

  return { title, abstract };
}
