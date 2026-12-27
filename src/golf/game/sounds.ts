// Every sound is synthesized, so there are no audio files to load.

let context: AudioContext | null = null;
let muted = false;

function noise(
  duration: number,
  frequency: number,
  volume: number,
  type: BiquadFilterType = "bandpass",
  delay = 0
) {
  if (!context || muted) return;
  const start = context.currentTime + delay;
  const length = Math.ceil(context.sampleRate * duration);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2;
  }
  const source = context.createBufferSource();
  source.buffer = buffer;
  const filter = context.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  const gain = context.createGain();
  gain.gain.value = volume;
  source.connect(filter).connect(gain).connect(context.destination);
  source.start(start);
}

function tone(frequency: number, duration: number, volume: number, delay = 0) {
  if (!context || muted) return;
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  oscillator.type = "square";
  oscillator.frequency.value = frequency;
  const gain = context.createGain();
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

export const sounds = {
  /** Browsers only allow audio after a click or key press. */
  unlock() {
    if (typeof AudioContext === "undefined") return;
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
  },
  get muted() {
    return muted;
  },
  toggleMute() {
    muted = !muted;
  },
  hit(power: number) {
    noise(0.07, 2600, 0.9 * power, "highpass");
    noise(0.16, 480, 0.9 * power);
  },
  putt() {
    noise(0.04, 1500, 0.5);
  },
  bounce() {
    noise(0.07, 260, 0.6, "lowpass");
  },
  leaves() {
    noise(0.35, 3200, 0.4);
  },
  splash() {
    noise(0.7, 900, 0.8);
    noise(0.4, 300, 0.5, "lowpass", 0.05);
  },
  holed() {
    noise(0.05, 700, 0.6);
    noise(0.05, 500, 0.5, "bandpass", 0.09);
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 0.06, 0.3 + i * 0.12));
    for (let i = 0; i < 40; i++) {
      noise(0.05, 1200 + Math.random() * 900, 0.16, "bandpass", 0.3 + Math.random() * 1.8);
    }
  },
};
