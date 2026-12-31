/** The buzzers, one oscillator each. A browser only lets a page sound after the user has done something. */
export interface Tone {
  id: string;
  hz: number;
  /** 0 is silent, 1 as loud as it gets. */
  level: number;
}

const LOUDEST = 0.06;

export function speaker() {
  let context: AudioContext | undefined;
  const voices = new Map<string, { oscillator: OscillatorNode; gain: GainNode }>();

  const unlock = () => {
    try {
      context ??= new AudioContext();
      void context.resume();
    } catch { /* no sound here */ }
  };
  for (const gesture of ["pointerdown", "keydown"]) document.addEventListener(gesture, unlock, { capture: true });

  function play(tones: Tone[]): void {
    if (!context) return;
    const heard = tones.filter((t) => t.level > 0.02 && t.hz >= 20 && t.hz <= 16000);
    for (const [id, { oscillator, gain }] of voices) {
      if (heard.some((t) => t.id === id)) continue;
      gain.gain.setTargetAtTime(0, context.currentTime, 0.01);
      oscillator.stop(context.currentTime + 0.1);
      voices.delete(id);
    }
    for (const { id, hz, level } of heard) {
      let voice = voices.get(id);
      if (!voice) {
        const oscillator = new OscillatorNode(context, { type: "square", frequency: hz });
        const gain = new GainNode(context, { gain: 0 });
        oscillator.connect(gain).connect(context.destination);
        oscillator.start();
        voices.set(id, (voice = { oscillator, gain }));
      }
      voice.oscillator.frequency.setTargetAtTime(hz, context.currentTime, 0.01);
      voice.gain.gain.setTargetAtTime(level * LOUDEST, context.currentTime, 0.01);
    }
  }
  return { play };
}
