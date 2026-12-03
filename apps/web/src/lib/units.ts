const MM_PER_INCH = 25.4;

export function formatLength(mm: number, units: "ft_in" | "metric"): string {
  if (units === "metric") {
    return mm >= 1000 ? `${(mm / 1000).toFixed(2)} m` : `${Math.round(mm)} mm`;
  }
  const totalInches = Math.round(mm / MM_PER_INCH);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;
  return inches === 0 ? `${feet}'` : `${feet}'-${inches}"`;
}
