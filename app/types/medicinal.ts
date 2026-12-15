export type HistoricalMedicinalUse = {
  use: string;
  historicalContext: string;
  sourceTitle: string;
  sourceUrl: string;
};

export type HistoricalUse = {
  use: string;
  description: string;
  cultures: string[];
  publicationIds: string[];
};

export type HistoricalAIResponse = {
  status: "documented" | "insufficient_information";
  historicalUses: HistoricalUse[];
};

export type UnverifiedHistoricalUse = {
  use: string;
  description: string;
  cultures: string[];
};

export type HybridHistoricalAIResponse = {
  status: "documented" | "unverified_only" | "insufficient_information";
  historicalUses: HistoricalUse[];
  additionalUses: UnverifiedHistoricalUse[];
};

export type MedicinalSafetyContext = "restricted" | "unrestricted" | "unknown";

export type SafeHybridHistoricalResponse =
  HybridHistoricalAIResponse & {
    safetyWarning: string;
  };

export type MedicinalInfo = {
  status: "documented" | "traditional" | "unknown";
  uses: string[];
  evidence: string[];
  risks: string[];
  sourceUrl: string | null;

  // New fields for AI-generated historical summaries
  historicalUses?: HistoricalMedicinalUse[];
  historicalSummary?: string;
};
