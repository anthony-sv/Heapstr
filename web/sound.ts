let audio: AudioContext | null = null
/** One audio context for the page. The browser allows it once you have pressed a key or clicked. */
export function sound(): AudioContext { audio ??= new AudioContext(); if (audio.state === 'suspended') void audio.resume(); return audio }
