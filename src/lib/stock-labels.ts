// Stock labels and rules shared by server and browser code
import type { StockMovementType, StockStage } from "@/generated/prisma/enums";

export const STAGES: StockStage[] = ["WET", "BISQUE", "FINISHED"];

export const STAGE_LABELS: Record<StockStage, string> = {
  WET: "Υγρό",
  BISQUE: "Μπισκότο",
  FINISHED: "Έτοιμο",
};

export const NEXT_STAGE: Partial<Record<StockStage, StockStage>> = { WET: "BISQUE", BISQUE: "FINISHED" };

export const MOVEMENT_LABELS: Record<StockMovementType, string> = {
  PRODUCED: "Παραγωγή",
  ADVANCED: "Μετάβαση",
  COUNT: "Απογραφή",
  LOSS: "Φύρα",
  SOLD: "Πώληση",
  ADJUSTMENT: "Διόρθωση",
};

// Wet and bisque pieces are not glazed yet, so they never have a color
export function stockColor(stage: StockStage, color: string | null | undefined): string {
  return stage === "FINISHED" ? (color ?? "").trim() : "";
}
