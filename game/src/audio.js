// Procedural WebAudio: radial engine, slipstream, scoop spray, steam hiss, alarms.
export function makeAudio() {
  let ctx = null, engine = null, engineGain = null, windGain = null, muted = false;
  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    engine = ctx.createOscillator(); engine.type = 'sawtooth';
    const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 420;
    engineGain = ctx.createGain(); engineGain.gain.value = 0.0;
    engine.connect(low).connect(engineGain).connect(ctx.destination); engine.start();
    const noise = noiseSource(); const band = ctx.createBiquadFilter();
    band.type = 'bandpass'; band.frequency.value = 900;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    noise.connect(band).connect(windGain).connect(ctx.destination); noise.start();
    return true;
  }
  function noiseSource() {
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; return src;
  }
  function burst(freq, dur, gain, type = 'bandpass') {
    if (!ctx || muted) return;
    const src = noiseSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = type; f.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(); src.stop(ctx.currentTime + dur + 0.05);
  }
  function tone(freq, dur, gain = 0.08, type = 'sine') {
    if (!ctx || muted) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    o.connect(g).connect(ctx.destination); o.start(); o.stop(ctx.currentTime + dur + 0.05);
  }
  return {
    start: ensure,
    toggleMute() { muted = !muted; if (engineGain) engineGain.gain.value = 0; return muted; },
    update(plane) {
      if (!ctx || muted) return;
      engine.frequency.value = 52 + plane.throttle * 78 + plane.speed * 0.22;
      engineGain.gain.value = 0.028 + plane.throttle * 0.05;
      windGain.gain.value = Math.min(0.07, plane.speed / 1600);
    },
    splash() { burst(1400, 0.7, 0.16); },
    drop() { burst(700, 0.9, 0.1, 'lowpass'); },
    hiss() { burst(3200, 1.1, 0.12, 'highpass'); },
    thud() { tone(64, 0.35, 0.22, 'triangle'); burst(240, 0.3, 0.14, 'lowpass'); },
    chime() { tone(784, 0.25, 0.07); setTimeout(() => tone(1046, 0.35, 0.07), 130); },
    alarm() { tone(1180, 0.16, 0.05, 'square'); },
  };
}
