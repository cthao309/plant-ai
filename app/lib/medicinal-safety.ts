import "server-only";

import type { ToxicityByCategory } from "@/app/types/plant";
import type { MedicinalSafetyContext } from "@/app/types/medicinal";

/**
 * Determines the medicinal safety context using existing
 * human toxicity information.
 *
 * An unrestricted context does not establish that a plant
 * is safe for consumption or medicinal use.
 */
export function getMedicinalSafetyContext(
  toxicity: ToxicityByCategory,
): MedicinalSafetyContext {
  switch (toxicity.human.status) {
    case "toxic":
      return "restricted";

    case "not_known_toxic":
      return "unrestricted";

    case "unknown":
    default:
      return "unknown";
  }
}
