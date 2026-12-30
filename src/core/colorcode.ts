export const RING_COLORS = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];

/** The four rings of a resistor: two digits, multiplier, tolerance (gold = 5 %). From 10 Ω upwards. */
export function colorRings(ohms: number): string[] {
  let exponent = Math.floor(Math.log10(ohms)) - 1;
  let digits = Math.round(ohms / 10 ** exponent);
  if (digits === 100) { digits = 10; exponent++; }
  return [RING_COLORS[Math.floor(digits / 10)], RING_COLORS[digits % 10], RING_COLORS[exponent], "gold"];
}

/** The values of the E12 series from `min` to `max`. */
export function e12(min: number, max: number): number[] {
  const series = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
  const values: number[] = [];
  for (let factor = 1; factor * 10 <= max; factor *= 10) {
    for (const value of series) if (value * factor >= min && value * factor <= max) values.push(value * factor);
  }
  return values;
}
