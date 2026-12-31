/** Thermal voltage at room temperature. */
export const VT = 0.02585;

/** An LED as a diode after Shockley: I = is · (e^(V / (n·VT)) − 1) */
export interface LedModel {
  is: number;
  n: number;
  maxCurrent: number;
}

/** A 5 mm LED rated for 30 mA that drops `volts` at 20 mA. The colour of the light decides that voltage. */
const led = (volts: number): LedModel => ({ is: 0.02 / Math.exp(volts / (2 * VT)), n: 2, maxCurrent: 0.03 });

export const FORWARD_VOLTS = { red: 2.0, yellow: 2.1, green: 2.2, blue: 3.0, white: 3.1 };
export type LedColor = keyof typeof FORWARD_VOLTS;
export const LED_COLORS = Object.keys(FORWARD_VOLTS) as LedColor[];
export const LED_MODELS = Object.fromEntries(LED_COLORS.map((c) => [c, led(FORWARD_VOLTS[c])])) as Record<LedColor, LedModel>;
export const RED_LED = LED_MODELS.red;

/** A colour of one's own is written like #ff8800. */
export const isHex = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);

/**
 * The LED that stands in for a colour. One of its own colour has the voltage of the usual LED closest
 * in hue, a pale one that of a white LED.
 */
export function ledColor(color: unknown): LedColor {
  if (!isHex(color)) return color as LedColor;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);
  const most = Math.max(r, g, b);
  const span = most - Math.min(r, g, b);
  if (span < 0.2 * most || !most) return "white";
  const hue = (60 * (most === r ? (g - b) / span : most === g ? 2 + (b - r) / span : 4 + (r - g) / span) + 360) % 360;
  return hue < 30 || hue >= 330 ? "red" : hue < 75 ? "yellow" : hue < 165 ? "green" : "blue";
}
/** The small silicon diode 1N4148. */
export const DIODE: LedModel = { is: 2.5e-9, n: 1.75, maxCurrent: 0.2 };

export function ledCurrent(model: LedModel, volts: number): number {
  return model.is * (Math.exp(volts / (model.n * VT)) - 1);
}

/** The colours a channel of the scope can draw in, all bright enough for its dark screen. */
export const TRACE_COLORS: Record<string, string> = { yellow: "#ffd21f", cyan: "#45d5ff", green: "#4cd964", red: "#ff5a4d", orange: "#ff9f1a", violet: "#c58bff", white: "#ffffff" };
