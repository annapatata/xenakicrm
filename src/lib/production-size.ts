// Κατασκευαστικές διαστάσεις: clay shrinks while drying and firing, so a piece is made bigger
// than its final size. Same rule as the studio's Excel product form (RunDimCalc).
type Dim = { toString(): string } | null;

// Techniques with no piece to make (bought-in items, extras)
const NOT_MADE = new Set(["ΓΡΑΜΜΑΤΕΙΑ", "ΕΞΤΡΑ"]);

export function shrinkFactor(technique: string | null): number | null {
  const t = technique?.trim().toUpperCase() ?? "";
  if (NOT_MADE.has(t)) return null;
  if (t === "ΤΡΟΧΟΣ") return 1.12;
  if (t === "ΚΑΛΟΥΠΙ ΧΥΤΟΣ") return 1.15;
  return 1.1;
}

export type ProductionDim = { value: number; computed: boolean } | null;

// Height, length, width to make the piece at: the stored value, else the final size × the factor
export function productionDims(p: {
  technique: string | null;
  heightCm: Dim;
  widthCm: Dim;
  depthCm: Dim;
  productionHeightCm: Dim;
  productionWidthCm: Dim;
  productionDepthCm: Dim;
}): [ProductionDim, ProductionDim, ProductionDim] {
  const factor = shrinkFactor(p.technique);
  const one = (stored: Dim, final: Dim): ProductionDim => {
    if (stored !== null) return { value: Number(stored), computed: false };
    if (final === null || factor === null || Number(final) === 0) return null;
    return { value: Math.round(Number(final) * factor * 10) / 10, computed: true };
  };
  return [
    one(p.productionHeightCm, p.heightCm),
    one(p.productionWidthCm, p.widthCm),
    one(p.productionDepthCm, p.depthCm),
  ];
}
