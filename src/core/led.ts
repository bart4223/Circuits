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
/** The small silicon diode 1N4148. */
export const DIODE: LedModel = { is: 2.5e-9, n: 1.75, maxCurrent: 0.2 };

export function ledCurrent(model: LedModel, volts: number): number {
  return model.is * (Math.exp(volts / (model.n * VT)) - 1);
}
