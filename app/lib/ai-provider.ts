import "server-only";
import {
  GoogleGenAI,
  ApiError,
  type Fetch,
} from "@google/genai";

const AI_REQUEST_TIMEOUT_MS = 15000;

const AI_RETRY_OPTIONS = {
  attempts: 2,
  initialDelay: 1,
  maxDelay: 2,
  expBase: 2,
  jitter: 0.5,
  httpStatusCodes: [408, 500, 502, 503, 504],
};

export type AIErrorCode =
  | "CONFIGURATION_ERROR"
  | "INVALID_REQUEST"
  | "AUTHENTICATION_ERROR"
  | "MODEL_NOT_FOUND"
  | "RATE_LIMIT_EXCEEDED"
  | "SERVICE_UNAVAILABLE"
  | "REQUEST_TIMEOUT"
  | "EMPTY_RESPONSE"
  | "UNKNOWN_ERROR";

export class AIProviderError extends Error {
  constructor(
    public readonly code: AIErrorCode,
    message: string,
    public readonly status?: number
  ) {
    super(message);
    this.name = "AIProviderError";
  }
}

function handleAIError(error: unknown): AIProviderError {
  if (error instanceof AIProviderError) {
    return error;
  }

  if (error instanceof ApiError) {
    switch (error.status) {
      case 400:
        return new AIProviderError(
          "INVALID_REQUEST",
          "The AI provider rejected the request.",
          error.status
        );

      case 401:
      case 403:
        return new AIProviderError(
          "AUTHENTICATION_ERROR",
          "AI provider authentication or permission failed.",
          error.status
        );

      case 404:
        return new AIProviderError(
          "MODEL_NOT_FOUND",
          "The configured AI model is unavailable.",
          error.status
        );

      case 408:
      case 504:
        return new AIProviderError(
          "REQUEST_TIMEOUT",
          "The AI provider request timed out.",
          error.status
        );

      case 429:
        return new AIProviderError(
          "RATE_LIMIT_EXCEEDED",
          "The AI provider rate or quota limit was exceeded.",
          error.status
        );

      default:
        if (error.status >= 500 && error.status < 600) {
          return new AIProviderError(
            "SERVICE_UNAVAILABLE",
            "The AI provider is temporarily unavailable.",
            error.status
          );
        }

        return new AIProviderError(
          "UNKNOWN_ERROR",
          "An unexpected AI provider API error occurred.",
          error.status
        );
    }
  }

  if (
    error instanceof Error &&
    (error.name === "TimeoutError" ||
      error.name === "AbortError")
  ) {
    return new AIProviderError(
      "REQUEST_TIMEOUT",
      "The AI provider request timed out or was aborted."
    );
  }

  return new AIProviderError(
    "UNKNOWN_ERROR",
    "An unexpected AI provider error occurred."
  );
}

export async function generateAIResponse(
  prompt: string,
  customFetch?: Fetch
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;

  if (!apiKey) {
    throw new AIProviderError(
      "CONFIGURATION_ERROR",
      "Gemini API key is not configured."
    );
  }

  if (!model) {
    throw new AIProviderError(
      "CONFIGURATION_ERROR",
      "Gemini model is not configured."
    );
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        timeout: AI_REQUEST_TIMEOUT_MS,
        retryOptions: AI_RETRY_OPTIONS,
        ...(customFetch ? { fetch: customFetch } : {}),
      },
    });

    const response = await ai.models.generateContent({
      model,
      contents: prompt,
    });

    const text = response.text?.trim();

    if (!text) {
      throw new AIProviderError(
        "EMPTY_RESPONSE",
        "AI provider returned an empty response."
      );
    }

    return text;
  } catch (error: unknown) {
    throw handleAIError(error);
  }
}