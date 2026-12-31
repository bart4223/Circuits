/** Buzzers, motors and speakers. A browser only lets a page sound after the user has done something. */
export interface Tone {
  id: string;
  /** A motor hums, a speaker has the shape of its signal, everything else beeps. */
  voice?: "motor" | "wave";
  wave?: number[];
  hz: number;
  /** 0 is silent, 1 as loud as it gets. */
  level: number;
}

const LOUDEST = 0.06;
/** How high the parts of a voice are above its tone, and how loud among each other. */
const VOICES: Record<"beep" | "motor" | "wave", { type: OscillatorType; times: number; share: number }[]> = {
  beep: [{ type: "square", times: 1, share: 1 }],
  // the shape is set from the signal, and a sine is quieter than a square
  wave: [{ type: "sine", times: 1, share: 2 }],
  // soft waves and nothing high, so that a motor can run for a long time
  motor: [{ type: "triangle", times: 1, share: 1 }, { type: "sine", times: 2, share: 0.4 }],
};

export function speaker() {
  let context: AudioContext | undefined;
  interface Voice { oscillators: { oscillator: OscillatorNode; times: number }[]; gain: GainNode; shape?: string; }
  const voices = new Map<string, Voice>();

  const unlock = () => {
    try {
      context ??= new AudioContext();
      void context.resume();
    } catch { /* no sound here */ }
  };
  for (const gesture of ["pointerdown", "keydown"]) document.addEventListener(gesture, unlock, { capture: true });

  function start(context: AudioContext, name: keyof typeof VOICES): Voice {
    const gain = new GainNode(context, { gain: 0 });
    gain.connect(context.destination);
    const oscillators = VOICES[name].map(({ type, times, share }) => {
      const oscillator = new OscillatorNode(context, { type });
      oscillator.connect(new GainNode(context, { gain: share })).connect(gain);
      oscillator.start();
      return { oscillator, times };
    });
    return { oscillators, gain };
  }

  function play(tones: Tone[]): void {
    if (!context) return;
    const now = context.currentTime;
    const heard = tones.filter((t) => t.level > 0.02 && t.hz >= 20 && t.hz <= 16000);
    for (const [id, { oscillators, gain }] of voices) {
      if (heard.some((t) => t.id === id)) continue;
      gain.gain.setTargetAtTime(0, now, 0.01);
      for (const { oscillator } of oscillators) oscillator.stop(now + 0.1);
      voices.delete(id);
    }
    for (const { id, voice: name = "beep", hz, level, wave } of heard) {
      let voice = voices.get(id);
      if (!voice) voices.set(id, (voice = start(context, name)));
      if (wave?.some((v) => v) && voice.shape !== wave.join()) {
        voice.shape = wave.join();
        const half = wave.length / 2;
        const shape = context.createPeriodicWave([0, ...wave.slice(0, half)], [0, ...wave.slice(half)]);
        for (const { oscillator } of voice.oscillators) oscillator.setPeriodicWave(shape);
      }
      for (const { oscillator, times } of voice.oscillators) oscillator.frequency.setTargetAtTime(hz * times, now, 0.01);
      voice.gain.gain.setTargetAtTime(level * LOUDEST, now, 0.01);
    }
  }
  return { play };
}
