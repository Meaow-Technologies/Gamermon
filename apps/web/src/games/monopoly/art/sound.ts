/**
 * Lightweight synthesized Web Audio API sound effects (zero external audio downloads!).
 */

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function tone(freq: number, dur: number, type: OscillatorType = "triangle", vol = 0.08, delay = 0): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(vol, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + dur + 0.02);
}

export type SfxKind = "dice" | "buy" | "rent" | "build" | "turn" | "mystery" | "auction" | "casino" | "casino_loss" | "error";

export function playSfx(kind: SfxKind, enabled: boolean): void {
  if (!enabled) return;
  switch (kind) {
    case "dice":
      tone(320, 0.05, "square", 0.05, 0);
      tone(440, 0.05, "square", 0.05, 0.05);
      tone(580, 0.07, "triangle", 0.06, 0.1);
      break;
    case "buy":
      tone(523, 0.11, "triangle", 0.09, 0);
      tone(659, 0.14, "triangle", 0.09, 0.07);
      break;
    case "rent":
      tone(392, 0.09, "sine", 0.08, 0);
      tone(311, 0.16, "sine", 0.07, 0.07);
      break;
    case "build":
      tone(440, 0.08, "triangle", 0.08, 0);
      tone(554, 0.08, "triangle", 0.08, 0.06);
      tone(659, 0.14, "triangle", 0.09, 0.12);
      break;
    case "turn":
      tone(587, 0.12, "sine", 0.08, 0);
      tone(880, 0.16, "sine", 0.06, 0.09);
      break;
    case "mystery":
      tone(440, 0.1, "triangle", 0.08, 0);
      tone(523, 0.1, "triangle", 0.08, 0.08);
      tone(659, 0.1, "triangle", 0.08, 0.16);
      tone(784, 0.2, "triangle", 0.09, 0.24);
      break;
    case "auction":
      tone(740, 0.07, "square", 0.05, 0);
      break;
    case "casino":
      tone(220, 0.05, "square", 0.045, 0);
      tone(330, 0.04, "triangle", 0.04, 0.08);
      tone(440, 0.04, "triangle", 0.04, 0.16);
      tone(523, 0.05, "triangle", 0.04, 0.25);
      tone(659, 0.05, "triangle", 0.045, 0.36);
      break;
    case "casino_loss":
      tone(262, 0.12, "sawtooth", 0.04, 0);
      tone(196, 0.22, "sawtooth", 0.04, 0.12);
      break;
    case "error":
      tone(190, 0.16, "sawtooth", 0.05, 0);
      break;
  }
}
