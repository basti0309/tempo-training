let ctx: AudioContext | null = null
/** Muss aus einer Berührung heraus aufgerufen werden, sonst bleibt iOS stumm. */
export function unlockAudio() {
  ctx ??= new AudioContext()
  void ctx.resume()
  // Auch die Sprachausgabe muss einmal aus einer Berührung heraus gestartet werden
  try { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(' ')) } catch { /* ohne Sprachausgabe bleibt der Ton */ }
}
/** Ton zuerst, er kommt ohne Verzögerung. Die Stimme folgt. */
function say(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'de-DE'; u.rate = 1.1
    speechSynthesis.cancel(); speechSynthesis.speak(u)
  } catch { /* siehe oben */ }
}
function tone(freq: number, at: number, dur: number, gain = 0.5) {
  if (!ctx) return
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at
  o.frequency.value = freq
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur)
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur)
}
export const sound = {
  ready: () => { tone(523, 0, 0.12, 0.35); tone(784, 0.13, 0.2, 0.35) },
  stop: (text: string) => { for (const k of [0, 0.16, 0.32]) tone(1320, k, 0.14, 0.7); say(text) },
  slower: (text: string) => { tone(740, 0, 0.16, 0.6); tone(550, 0.18, 0.25, 0.6); say(text) },
  rep: (text?: string | null) => { tone(990, 0, 0.12); if (text) say(text) },
  end: () => { tone(660, 0, 0.18); tone(440, 0.2, 0.35) },
}
