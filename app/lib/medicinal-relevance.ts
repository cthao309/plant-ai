import "server-only";

import type { MedicinalSource } from "./medicinal-sources";

const RESEARCH_TOPIC_KEYWORDS = [
  "ethnobotany",
  "ethnobotanical",
  "ethnomedicine",
  "ethnomedicinal",
  "ayurveda",
  "ayurvedic medicine",
  "traditional chinese medicine",
  "chinese traditional medicine",
] as const;

const HISTORICAL_USE_KEYWORDS = [
  "traditional use",
  "traditional uses",
  "traditional medicinal",
  "folk medicine",
  "historical use",
  "indigenous medicine",
  "traditional healing",
  "traditionally used",
  "traditionally employed",
  "traditional treatment",
  "traditional remedy",
  "traditional remedies",
  "folk remedy",
  "folk remedies",
] as const;

const STRONG_MEDICINAL_KEYWORDS = [
  ...RESEARCH_TOPIC_KEYWORDS,
  ...HISTORICAL_USE_KEYWORDS,
] as const;

const GENERAL_MEDICINAL_KEYWORDS = [
  "traditional medicine",
  "medicinal use",
  "medicinal plant",
] as const;

const MIN_RELEVANCE_SCORE = 7;

const MAX_CONTEXT_WORD_DISTANCE = 12;

const CROSS_CONTEXT_PENALTY = 3;

export type ScoredMedicinalSource = MedicinalSource & {
  relevanceScore: number;
};

type PlantNameMatch = "scientific" | "alias" | "none";

function normalizeText(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

export function selectCandidateAliases(
  scientificName: string,
  commonNames: readonly string[] = [],
): string[] {
  const normalizedScientificName = normalizeText(scientificName);

  if (!normalizedScientificName) {
    return [];
  }

  const aliases = commonNames.map(normalizeText).filter((name) => {
    return (
      name.length >= 3 &&
      name.length <= 100 &&
      name !== normalizedScientificName &&
      /\p{L}/u.test(name) &&
      /^[\p{L}\p{M}\s.'’-]+$/u.test(name)
    );
  });

  return [...new Set(aliases)];
}

function getPlantNames(
  scientificName: string,
  aliases: readonly string[] = [],
): string[] {
  const plantNames = [scientificName, ...aliases]
    .map(normalizeText)
    .filter(Boolean);

  return [...new Set(plantNames)];
}

function hasPlantNameMatch(
  text: string,
  plantNames: readonly string[],
): boolean {
  const normalizedText = normalizeText(text);

  return plantNames.some((plantName) => {
    if (!plantName) {
      return false;
    }

    const escapedName = plantName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

    const pattern = new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])${escapedName}(?![\\p{L}\\p{M}\\p{N}])`,
      "u",
    );

    return pattern.test(normalizedText);
  });
}

function getPlantNameMatch(
  text: string,
  scientificName: string,
  aliases: readonly string[] = [],
): PlantNameMatch {
  const normalizedScientificName = normalizeText(scientificName);

  if (!normalizedScientificName) {
    return "none";
  }

  if (hasPlantNameMatch(text, [normalizedScientificName])) {
    return "scientific";
  }

  const normalizedAliases = getPlantNames("", aliases);

  if (hasPlantNameMatch(text, normalizedAliases)) {
    return "alias";
  }

  return "none";
}

function hasKeywordProximity(
  text: string,
  plantNames: readonly string[],
  keywords: readonly string[],
  maxWordDistance: number = MAX_CONTEXT_WORD_DISTANCE,
): boolean {
  const normalizedText = normalizeText(text);

  function findMatches(phrase: string) {
    const normalizedPhrase = normalizeText(phrase);

    if (!normalizedPhrase) {
      return [];
    }

    const escapedPhrase = normalizedPhrase.replace(
      /[.*+?^${}()|[\]\\]/g,
      "\\$&",
    );

    const pattern = new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])${escapedPhrase}(?![\\p{L}\\p{M}\\p{N}])`,
      "gu",
    );

    return Array.from(normalizedText.matchAll(pattern), (match) => ({
      start: match.index,
      end: match.index + match[0].length,
    }));
  }

  const plantMatches = plantNames.flatMap(findMatches);
  const keywordMatches = keywords.flatMap(findMatches);

  return plantMatches.some((plantMatch) =>
    keywordMatches.some((keywordMatch) => {
      const start = Math.min(plantMatch.end, keywordMatch.end);
      const end = Math.max(plantMatch.start, keywordMatch.start);

      const textBetween = normalizedText.slice(start, end);

      const wordDistance =
        textBetween.match(/[\p{L}\p{M}\p{N}]+/gu)?.length ?? 0;

      return wordDistance <= maxWordDistance;
    }),
  );
}

function getContextualMedicinalScore(
  text: string,
  plantNames: readonly string[],
): number {
  if (plantNames.length === 0) {
    return 0;
  }

  const segmenter = new Intl.Segmenter("en", {
    granularity: "sentence",
  });

  const sentences = Array.from(segmenter.segment(text), ({ segment }) =>
    normalizeText(segment),
  );

  const hasHistoricalUseMatch = sentences.some((sentence) =>
    hasKeywordProximity(sentence, plantNames, HISTORICAL_USE_KEYWORDS),
  );

  if (hasHistoricalUseMatch) {
    return 3;
  }

  const hasResearchTopicMatch = sentences.some((sentence) =>
    hasKeywordProximity(sentence, plantNames, RESEARCH_TOPIC_KEYWORDS),
  );

  if (hasResearchTopicMatch) {
    return 2;
  }

  return 0;
}

export function scoreMedicinalSource(
  source: MedicinalSource,
  scientificName: string,
  aliases: readonly string[] = [],
): number {
  const title = normalizeText(source.title);
  const abstract = normalizeText(source.abstract);

  if (!normalizeText(scientificName)) {
    return 0;
  }

  const plantNames = getPlantNames(scientificName, aliases);

  let score = 0;
  let hasPlantMatch = false;
  let hasMedicinalMatch = false;

  // Check for scientific name matches.
  // Classify plant name matches in the title and abstract.
  const titlePlantMatch = getPlantNameMatch(title, scientificName, aliases);

  const abstractPlantMatch = getPlantNameMatch(
    abstract,
    scientificName,
    aliases,
  );

  // Award points for plant name matches.
  // Award points based on the strength of plant name matches.
  if (titlePlantMatch === "scientific") {
    score += 3;
    hasPlantMatch = true;
  } else if (titlePlantMatch === "alias") {
    score += 2;
    hasPlantMatch = true;
  }

  if (abstractPlantMatch === "scientific") {
    score += 2;
    hasPlantMatch = true;
  } else if (abstractPlantMatch === "alias") {
    score += 1;
    hasPlantMatch = true;
  }

  // Check for strong medicinal keyword matches.
  const hasStrongTitleMatch = STRONG_MEDICINAL_KEYWORDS.some((keyword) =>
    title.includes(keyword),
  );

  const hasStrongAbstractMatch = STRONG_MEDICINAL_KEYWORDS.some((keyword) =>
    abstract.includes(keyword),
  );

  // Check for general medicinal keyword matches.
  const hasGeneralTitleMatch = GENERAL_MEDICINAL_KEYWORDS.some((keyword) =>
    title.includes(keyword),
  );

  const hasGeneralAbstractMatch = GENERAL_MEDICINAL_KEYWORDS.some((keyword) =>
    abstract.includes(keyword),
  );

  // Award only the strongest keyword score for the title.
  if (hasStrongTitleMatch) {
    score += 4;
    hasMedicinalMatch = true;
  } else if (hasGeneralTitleMatch) {
    score += 1;
    hasMedicinalMatch = true;
  }

  // Award only the strongest keyword score for the abstract.
  if (hasStrongAbstractMatch) {
    score += 3;
    hasMedicinalMatch = true;
  } else if (hasGeneralAbstractMatch) {
    score += 1;
    hasMedicinalMatch = true;
  }

  // Require both plant and medicinal relevance.
  if (!hasPlantMatch || !hasMedicinalMatch) {
    return 0;
  }

  // Calculate category-specific contextual relevance.
  const titleContextScore = getContextualMedicinalScore(
    source.title,
    plantNames,
  );

  const abstractContextScore = getContextualMedicinalScore(
    source.abstract,
    plantNames,
  );

  // Award only the strongest contextual bonus.
  const contextualScore = Math.max(titleContextScore, abstractContextScore);

  score += contextualScore;

  // Penalize potentially unrelated medicinal context.
  const hasCrossContextRisk =
    contextualScore === 0 &&
    titlePlantMatch === "none" &&
    hasStrongAbstractMatch;

  if (hasCrossContextRisk) {
    score -= CROSS_CONTEXT_PENALTY;
  }

  // Prevent negative relevance scores.
  return Math.max(0, score);
}

/**
 * Scores and ranks publications without excluding
 * lower-scoring candidates.
 */
export function rankMedicinalSources(
  sources: MedicinalSource[],
  scientificName: string,
  aliases: readonly string[] = [],
): ScoredMedicinalSource[] {
  return sources
    .map((source) => ({
      ...source,
      relevanceScore: scoreMedicinalSource(source, scientificName, aliases),
    }))
    .sort((a, b) => b.relevanceScore - a.relevanceScore);
}

/**
 * Returns ranked publications that meet the minimum
 * deterministic relevance threshold.
 */
export function filterMedicinalSources(
  sources: MedicinalSource[],
  scientificName: string,
  aliases: readonly string[] = [],
): ScoredMedicinalSource[] {
  return rankMedicinalSources(sources, scientificName, aliases).filter(
    (source) => source.relevanceScore >= MIN_RELEVANCE_SCORE,
  );
}
