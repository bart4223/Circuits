/** Thermal voltage at room temperature. */
export const VT = 0.02585;

/** An LED as a diode after Shockley: I = is · (e^(V / (n·VT)) − 1) */
export interface LedModel {
  is: number;
  n: number;
  maxCurrent: number;
}

/** A red 5 mm LED: about 2.0 V at 20 mA, rated for 30 mA. */
export const RED_LED: LedModel = { is: 3.2e-19, n: 2, maxCurrent: 0.03 };

export function ledCurrent(model: LedModel, volts: number): number {
  return model.is * (Math.exp(volts / (model.n * VT)) - 1);
}
