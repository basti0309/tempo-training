let ctx: AudioContext | null = null
/** Muss aus einer Berührung heraus aufgerufen werden, sonst bleibt iOS stumm. */
export function unlockAudio() {
  ctx ??= new AudioContext()
  void ctx.resume()
}
function tone(freq: number, at: number, dur: number, gain = 0.5) {
  if (!ctx) return
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at
  o.frequency.value = freq
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur)
}
export const sound = {
  tick: () => tone(660, 0, 0.1, 0.35),
  go: () => { tone(880, 0, 0.35) },
  rep: () => tone(990, 0, 0.12),
  end: () => { tone(660, 0, 0.18); tone(440, 0.2, 0.35) },
}
