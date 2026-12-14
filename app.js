/* DanceLoop — MIT licensed. All audio and analysis stay on this device. */
"use strict";

(() => {
  const $ = (id) => document.getElementById(id);
  const ui = Object.fromEntries([
    "demo-button", "file-input", "drop-zone", "status", "track-name", "track-duration",
    "waveform", "waveform-empty", "current-time", "total-time", "studio-controls",
    "big-count", "count-caption", "play-state", "play-button", "play-label", "play-icon",
    "restart-button", "speed", "speed-output", "volume", "volume-output", "bpm",
    "bpm-minus", "bpm-plus", "half-bpm", "double-bpm", "tap-tempo", "offset",
    "offset-minus", "offset-plus", "confidence", "estimate-detail", "loop-enabled",
    "loop-length", "start-count", "set-loop-start", "loop-detail", "count-in", "metronome"
  ].map((id) => [id, $(id)]));
  const countTiles = Array.from(document.querySelectorAll("[data-count]"));
  const canvas = ui.waveform;
  const drawing = canvas.getContext("2d");
  const state = {
    context: null, master: null, buffer: null, peaks: null, source: null,
    bpm: 120, offset: 0, position: 0, rate: 1, playing: false, busy: false,
    startAt: 0, startPosition: 0, leadInAt: 0, loopBeat: 0,
    nextClickAt: 0, nextClickBeat: 0, scheduler: null, animation: null,
    clicks: new Set(), taps: [], lastCount: 0, estimated: null, dragDepth: 0
  };
  const MAX_BYTES = 100 * 1024 * 1024;
  const ANALYSIS_SECONDS = 120;
  const beatSeconds = () => 60 / state.bpm;
  const loopCounts = () => Number(ui["loop-length"].value);
  const loopStart = () => state.offset + state.loopBeat * beatSeconds();
  const loopEnd = () => loopStart() + loopCounts() * beatSeconds();
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const modulo = (value, divisor) => ((value % divisor) + divisor) % divisor;
  const yieldUI = () => new Promise((resolve) => setTimeout(resolve, 0));

  function notify(message, error = false) {
    ui.status.textContent = message;
    ui.status.classList.toggle("error", error);
  }

  function timeLabel(seconds, decimals = false) {
    const safe = Math.max(0, seconds);
    const minutes = Math.floor(safe / 60);
    const remainder = safe - minutes * 60;
    return `${minutes}:${(decimals ? remainder.toFixed(1) : Math.floor(remainder).toString()).padStart(decimals ? 4 : 2, "0")}`;
  }

  function getContext() {
    if (!state.context) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) throw new Error("This browser does not support WebAudio. Try a current browser with WebAudio support.");
      state.context = new AudioContextClass();
      state.master = state.context.createGain();
      state.master.gain.value = Number(ui.volume.value);
      state.master.connect(state.context.destination);
      state.context.addEventListener("statechange", () => {
        if (state.playing && state.context.state === "suspended") {
          notify("Audio was suspended by your device. Pause, then play to resume.");
        }
      });
    }
    return state.context;
  }

  function setBusy(busy) {
    state.busy = busy;
    ui["demo-button"].disabled = busy;
    ui["file-input"].disabled = busy;
    ui["studio-controls"].disabled = busy || !state.buffer;
    ui["drop-zone"].setAttribute("aria-busy", String(busy));
    ui["demo-button"].setAttribute("aria-busy", String(busy));
  }

  /*
   * A 10 ms RMS envelope is computed from the downmixed channels. A positive
   * difference against recent energy emphasizes attacks, suppressing held notes.
   * Autocorrelation compares this onset signal to delayed copies (60–200 BPM).
   * Normalized overlap avoids preferring long lags just because of their scale.
   * Octave ambiguity is intrinsic: the winning pulse is reported, with manual
   * half/double controls rather than pretending to infer a musical time signature.
   */
  async function estimateBeats(buffer) {
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    const sampleRate = buffer.sampleRate;
    const hop = Math.max(1, Math.round(sampleRate * 0.01));
    const hopSeconds = hop / sampleRate;
    const frames = Math.floor(Math.min(buffer.length, sampleRate * ANALYSIS_SECONDS) / hop);
    const stride = Math.max(1, Math.floor(sampleRate / 12000));
    const energy = new Float32Array(frames);
    const onset = new Float32Array(frames);
    let maxOnset = 0;
    for (let frame = 0; frame < frames; frame++) {
      let sum = 0;
      let samples = 0;
      const end = (frame + 1) * hop;
      for (let i = frame * hop; i < end; i += stride) {
        let mono = 0;
        for (const channel of channels) mono += channel[i];
        mono /= channels.length;
        sum += mono * mono;
        samples++;
      }
      energy[frame] = Math.sqrt(sum / Math.max(1, samples));
      let baseline = 0;
      const history = Math.min(4, frame);
      for (let j = 1; j <= history; j++) baseline += energy[frame - j];
      baseline /= Math.max(1, history);
      onset[frame] = Math.max(0, energy[frame] - baseline);
      maxOnset = Math.max(maxOnset, onset[frame]);
      if (frame % 800 === 0) await yieldUI();
    }
    if (frames < 150 || maxOnset < 0.0001) return { bpm: 120, offset: 0, confidence: 0, reliable: false };

    // Remove tiny attacks/noise and compress peaks so one loud hit cannot win.
    for (let i = 0; i < frames; i++) onset[i] = Math.sqrt(Math.max(0, onset[i] / maxOnset - 0.07));
    const minLag = Math.floor(60 / (200 * hopSeconds));
    const maxLag = Math.ceil(60 / (60 * hopSeconds));
    const correlations = new Float64Array(maxLag + 2);
    for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
      let dot = 0, left = 0, right = 0;
      for (let i = lag; i < frames; i++) {
        const a = onset[i], b = onset[i - lag];
        dot += a * b;
        left += a * a;
        right += b * b;
      }
      correlations[lag] = dot / Math.max(1e-12, Math.sqrt(left * right));
    }
    let bestLag = minLag;
    let bestScore = -1;
    const scores = new Float64Array(maxLag + 1);
    for (let lag = minLag; lag <= maxLag; lag++) {
      // Only a very small tie preference for a central dance tempo. Evidence wins.
      const bpm = 60 / (lag * hopSeconds);
      const score = correlations[lag] * (1 - 0.018 * Math.abs(Math.log2(bpm / 120)));
      scores[lag] = score;
      if (score > bestScore) { bestScore = score; bestLag = lag; }
    }
    // Correlation often favors a lag at 2x/3x the true beat because it also
    // matches every beat. Prefer the shortest plausible lag with nearly equal
    // evidence, while keeping genuinely slower pulses when their harmonics do
    // not produce a comparable score.
    const margin = 0.25;
    for (const divisor of [3, 2]) {
      const candidate = Math.round(bestLag / divisor);
      if (candidate >= minLag && scores[candidate] >= bestScore - margin) { bestLag = candidate; break; }
    }
    const a = correlations[bestLag - 1], b = correlations[bestLag], c = correlations[bestLag + 1];
    const curvature = a - 2 * b + c;
    const adjustment = Math.abs(curvature) > 1e-9 ? clamp(0.5 * (a - c) / curvature, -0.5, 0.5) : 0;
    const period = (bestLag + adjustment) * hopSeconds;
    const bpm = clamp(60 / period, 60, 200);
    // Fold onsets onto one beat, with a narrow triangular window around each phase.
    // This is a pulse offset estimate, not a guarantee of the musical "one".
    let phase = 0, phaseScore = -1;
    for (let candidate = 0; candidate < Math.round(period / hopSeconds); candidate++) {
      let score = 0;
      for (let beat = candidate; beat < frames; beat += period / hopSeconds) {
        const index = Math.round(beat);
        score += (onset[index] || 0) + 0.45 * ((onset[index - 1] || 0) + (onset[index + 1] || 0));
      }
      if (score > phaseScore) { phaseScore = score; phase = candidate * hopSeconds; }
    }
    return { bpm: Math.round(bpm * 10) / 10, offset: phase, confidence: b, reliable: b >= 0.2 };
  }

  async function buildPeaks(buffer) {
    const peaks = new Float32Array(1400);
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
    for (let bucket = 0; bucket < peaks.length; bucket++) {
      const start = Math.floor(bucket * buffer.length / peaks.length);
      const end = Math.floor((bucket + 1) * buffer.length / peaks.length);
      const stride = Math.max(1, Math.floor((end - start) / 220));
      let peak = 0;
      for (let i = start; i < end; i += stride) {
        // Max across channels keeps opposite-phase stereo visible in the waveform.
        for (const channel of channels) peak = Math.max(peak, Math.abs(channel[i]));
      }
      peaks[bucket] = peak;
      if (bucket % 350 === 0) await yieldUI();
    }
    return peaks;
  }

  async function installBuffer(buffer, name, demo = false) {
    if (!buffer.length || !Number.isFinite(buffer.duration)) throw new Error("The audio file has no playable samples.");
    notify(`${buffer.duration > 300 ? "Long track: keep this tab open. " : ""}Finding the beat locally… ${buffer.duration > ANALYSIS_SECONDS ? "Analyzing the first two minutes." : ""}`);
    // Hold the existing track until all preparation succeeds, so a bad import is recoverable.
    // Demo tempo is known by construction; skip analysis so it starts fast.
    const [estimate, peaks] = demo
      ? [{ bpm: 120, offset: 0.15, confidence: 0.98, reliable: true }, await buildPeaks(buffer)]
      : await Promise.all([estimateBeats(buffer), buildPeaks(buffer)]);
    state.buffer = buffer;
    state.peaks = peaks;
    state.bpm = estimate.bpm;
    state.offset = estimate.offset;
    state.estimated = estimate;
    state.position = 0;
    state.loopBeat = 0;
    state.taps = [];
    ui["start-count"].value = "1";
    ui["loop-enabled"].checked = false;
    ui["track-name"].textContent = name;
    ui["track-duration"].textContent = `${timeLabel(buffer.duration)} · ${demo ? "SYNTHESIZED DEMO" : "LOCAL AUDIO"}`;
    ui["total-time"].textContent = timeLabel(buffer.duration);
    ui["waveform-empty"].hidden = true;
    canvas.setAttribute("aria-valuemax", buffer.duration.toFixed(2));
    canvas.setAttribute("aria-disabled", "false");
    ui["confidence"].textContent = `${estimate.confidence >= 0.65 ? "HIGH" : estimate.confidence >= 0.35 ? "FAIR" : "LOW"} CONFIDENCE`;
    ui["confidence"].title = `Onset correlation: ${Math.round(estimate.confidence * 100)}%. Heuristic strength, not a probability.`;
    ui["offset"].max = Math.round(buffer.duration * 1000 - 1).toString();
    syncGridUI();
    render();
    const warning = buffer.duration > 300 ? " Long track: decoded audio uses device memory; analysis covers the first two minutes." : "";
    notify(estimate.reliable
      ? `${demo ? "Demo ready — synthesized at 120 BPM. " : "Your track is ready. "}Detected ${estimate.bpm} BPM. Check your count 1, then press Play.${warning}`
      : `No steady pulse found. Start with 120 BPM, tap your tempo, and adjust the beat offset.${warning}`);
  }

  async function loadFile(file) {
    if (!file || state.busy) return;
    if (file.size > MAX_BYTES) {
      notify("This file is over the 100 MiB local processing limit. Choose a shorter or smaller audio file to protect device memory.", true);
      return;
    }
    if (!file.size) { notify("This file is empty. Choose a playable audio file.", true); return; }
    if (!/^audio\//i.test(file.type) && !/\.(wav|wave|mp3|m4a|mp4|ogg|oga|flac|aac|aif|aiff|opus|webm)$/i.test(file.name)) {
      notify("That does not look like an audio file. Choose audio supported by your browser, such as WAV or MP3.", true);
      return;
    }
    pause();
    setBusy(true);
    notify(`${file.size > 30 * 1024 * 1024 ? "Large file: decoding may use significant memory. " : ""}Decoding on your device… Nothing is uploaded.`);
    try {
      const context = getContext();
      const bytes = await file.arrayBuffer();
      const buffer = await context.decodeAudioData(bytes);
      await installBuffer(buffer, file.name);
    } catch (error) {
      notify(`Could not open this audio. The file may be damaged or its format unsupported by this browser. Try a WAV or MP3. ${error.name === "NotSupportedError" ? "" : error.message}`, true);
    } finally { setBusy(false); ui["file-input"].value = ""; }
  }

  /* Original synthesized demo: even quarter-note wood pulses establish 120 BPM;
   * a 3–2 clave-like phrase, bass, and quieter eighth-note noise add dance texture.
   * Writing samples directly produces an ordinary AudioBuffer with no assets.
   */
  async function makeDemo(context) {
    const sampleRate = 44100;
    const duration = 32.15;
    const buffer = context.createBuffer(1, Math.ceil(sampleRate * duration), sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 73421;
    const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 2147483648 - 1; };
    function tone(time, frequency, length, gain, decay, noisy = false) {
      const start = Math.round(time * sampleRate);
      const samples = Math.round(length * sampleRate);
      for (let i = 0; i < samples && start + i < data.length; i++) {
        const t = i / sampleRate;
        const attack = Math.min(1, i / 24);
        const sound = noisy ? noise() : Math.sin(2 * Math.PI * frequency * t);
        data[start + i] += sound * gain * attack * Math.exp(-t * decay);
      }
    }
    for (let beat = 0; beat < 64; beat++) {
      const time = 0.15 + beat * 0.5;
      tone(time, beat % 8 === 0 ? 1250 : 1000, 0.055, 0.62, 65);
      tone(time, beat % 8 < 4 ? 65.4 : 73.4, 0.2, 0.27, 20);
      tone(time, 0, 0.035, 0.05, 100, true);
      tone(time + 0.25, 0, 0.028, 0.045, 115, true);
      if (beat % 8 === 0) await yieldUI();
    }
    for (let phrase = 0; phrase < 8; phrase++) {
      for (const beat of [0, 1.5, 3, 5, 6]) tone(0.15 + (phrase * 8 + beat) * 0.5, 1850, 0.055, 0.12, 75);
    }
    // Conservative headroom for overlapping synthesized voices.
    for (let i = 0; i < data.length; i++) data[i] = Math.tanh(data[i] * 0.9);
    return buffer;
  }

  function positionAt(time = state.context ? state.context.currentTime : 0) {
    if (!state.playing || time < state.startAt) return state.position;
    let position = state.startPosition + (time - state.startAt) * state.rate;
    // Read the running source: a checkbox/length edit may precede pause() in the
    // same event. The old source's loop points still define the audible position.
    if (state.source && state.source.loop && position >= state.source.loopEnd) {
      position = state.source.loopStart + modulo(position - state.source.loopStart, state.source.loopEnd - state.source.loopStart);
    }
    return clamp(position, 0, state.buffer.duration);
  }

  function stopNodes() {
    if (state.source) {
      state.source.onended = null;
      try { state.source.stop(); } catch { /* Already ended. */ }
      state.source.disconnect();
      state.source = null;
    }
    for (const click of state.clicks) { try { click.stop(); } catch { /* Already ended. */ } }
    state.clicks.clear();
    clearInterval(state.scheduler);
    state.scheduler = null;
    cancelAnimationFrame(state.animation);
    state.animation = null;
  }

  function pause() {
    if (state.playing) state.position = positionAt();
    state.playing = false;
    stopNodes();
    render();
  }

  function scheduleClick(time, accent) {
    const context = state.context;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.frequency.value = accent ? 1450 : 930;
    envelope.gain.setValueAtTime(0, time);
    envelope.gain.linearRampToValueAtTime(accent ? 0.33 : 0.21, time + 0.002);
    envelope.gain.exponentialRampToValueAtTime(0.0001, time + 0.045);
    oscillator.connect(envelope);
    envelope.connect(state.master);
    state.clicks.add(oscillator);
    oscillator.onended = () => { state.clicks.delete(oscillator); oscillator.disconnect(); envelope.disconnect(); };
    oscillator.start(time);
    oscillator.stop(time + 0.05);
  }

  function scheduleMetronome() {
    if (!state.playing) return;
    const now = state.context.currentTime;
    const interval = beatSeconds() / state.rate;
    // Recover after a throttled background tab without scheduling a burst of late clicks.
    if (state.nextClickAt < now - interval) {
      const missed = Math.floor((now - state.nextClickAt) / interval);
      state.nextClickAt += missed * interval;
      state.nextClickBeat += missed;
      if (ui["loop-enabled"].checked) state.nextClickBeat = state.loopBeat + modulo(state.nextClickBeat - state.loopBeat, loopCounts());
    }
    while (state.nextClickAt < now + 0.12) {
      if (ui.metronome.checked && state.nextClickAt >= now && (ui["loop-enabled"].checked || state.offset + state.nextClickBeat * beatSeconds() < state.buffer.duration)) {
        scheduleClick(state.nextClickAt, modulo(state.nextClickBeat, 8) === 0);
      }
      state.nextClickAt += interval;
      state.nextClickBeat++;
      if (ui["loop-enabled"].checked && state.nextClickBeat >= state.loopBeat + loopCounts()) state.nextClickBeat = state.loopBeat;
    }
  }

  async function play(withCountIn = true) {
    if (!state.buffer || state.busy || state.playing) return;
    try {
      const context = getContext();
      // Resume synchronously from the gesture, before any delayed playback work.
      await Promise.race([context.resume(), new Promise((resolve) => setTimeout(resolve, 1200))]);
      if (context.state !== "running") throw new Error("Audio is still suspended by the browser. Tap Play again.");
      if (state.playing || state.busy) return;
      if (state.position >= state.buffer.duration - 0.01) state.position = 0;
      if (ui["loop-enabled"].checked && (state.position < loopStart() || state.position >= loopEnd())) state.position = loopStart();
      const source = context.createBufferSource();
      source.buffer = state.buffer;
      source.playbackRate.value = state.rate;
      source.loop = ui["loop-enabled"].checked;
      if (source.loop) { source.loopStart = loopStart(); source.loopEnd = loopEnd(); }
      source.connect(state.master);
      state.source = source;
      state.startPosition = state.position;
      state.leadInAt = context.currentTime + 0.045;
      const countIn = withCountIn && ui["count-in"].checked;
      const interval = beatSeconds() / state.rate;
      state.startAt = state.leadInAt + (countIn ? 8 * interval : 0);
      if (countIn) for (let beat = 0; beat < 8; beat++) scheduleClick(state.leadInAt + beat * interval, beat === 0);
      state.playing = true;
      state.nextClickBeat = Math.ceil((state.startPosition - state.offset) / beatSeconds() - 1e-7);
      state.nextClickAt = state.startAt + (state.offset + state.nextClickBeat * beatSeconds() - state.startPosition) / state.rate;
      if (source.loop && state.nextClickBeat >= state.loopBeat + loopCounts()) state.nextClickBeat = state.loopBeat;
      source.onended = () => {
        if (state.source !== source) return;
        state.position = state.buffer.duration;
        state.playing = false;
        stopNodes();
        render();
      };
      source.start(state.startAt, state.startPosition);
      scheduleMetronome();
      state.scheduler = setInterval(scheduleMetronome, 25);
      animate();
    } catch (error) {
      pause();
      notify(`Playback could not start. ${error.message}`, true);
    }
  }

  function restartAt(position, resume = state.playing) {
    pause();
    state.position = clamp(position, 0, state.buffer.duration);
    if (ui["loop-enabled"].checked) state.position = clamp(state.position, loopStart(), loopEnd() - 0.001);
    render();
    if (resume) void play(false);
  }

  function fitLoop(preferredBeat = state.loopBeat) {
    if (!state.buffer) return false;
    const countIndex = Number(ui["start-count"].value) - 1;
    const maxBeat = Math.floor((state.buffer.duration - state.offset) / beatSeconds() - loopCounts() + 1e-7);
    if (maxBeat < countIndex) {
      ui["loop-enabled"].checked = false;
      state.loopBeat = countIndex;
      ui["loop-detail"].textContent = "Not enough audio for this loop. Choose fewer counts or an earlier offset.";
      return false;
    }
    const nearestCycle = Math.round((preferredBeat - countIndex) / 8);
    const lastCycle = Math.floor((maxBeat - countIndex) / 8);
    state.loopBeat = countIndex + 8 * clamp(nearestCycle, 0, lastCycle);
    ui["loop-detail"].textContent = `${timeLabel(loopStart(), true)} → ${timeLabel(loopEnd(), true)} · ${loopCounts()} counts`;
    return true;
  }

  function syncGridUI() {
    ui.bpm.value = state.bpm.toFixed(1).replace(/\.0$/, "");
    ui.offset.value = Math.round(state.offset * 1000).toString();
    ui["estimate-detail"].textContent = `Detected ${state.estimated ? state.estimated.bpm : state.bpm} BPM · current interval ${Math.round(beatSeconds() * 1000)} ms · at speed ${(state.bpm * state.rate).toFixed(1)} BPM`;
    fitLoop();
  }

  function changeGrid(bpm, offset) {
    if (!state.buffer || !Number.isFinite(bpm) || !Number.isFinite(offset)) return;
    const wasPlaying = state.playing;
    pause();
    state.bpm = Math.round(clamp(bpm, 30, 300) * 10) / 10;
    state.offset = clamp(offset, 0, Math.max(0, state.buffer.duration - 0.001));
    syncGridUI();
    render();
    if (wasPlaying) void play(false);
  }

  function updateLoop(usePlayhead = false) {
    if (!state.buffer) return;
    const wasPlaying = state.playing;
    pause();
    const preferred = usePlayhead ? (state.position - state.offset) / beatSeconds() : state.loopBeat;
    const valid = fitLoop(preferred);
    if (!valid) notify("The selected loop does not fit in this track. Choose fewer counts or reduce the first-beat offset.");
    render();
    if (wasPlaying) void play(false);
  }

  function drawWaveform(position) {
    if (!drawing) return;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
    }
    drawing.setTransform(ratio, 0, 0, ratio, 0, 0);
    drawing.clearRect(0, 0, width, height);
    const center = height / 2;
    drawing.strokeStyle = "#2b2d25";
    drawing.beginPath(); drawing.moveTo(0, center); drawing.lineTo(width, center); drawing.stroke();
    if (!state.buffer || !state.peaks) return;
    const duration = state.buffer.duration;
    if (ui["loop-enabled"].checked) {
      const startX = loopStart() / duration * width;
      const endX = loopEnd() / duration * width;
      drawing.fillStyle = "rgba(238,177,107,.08)";
      drawing.fillRect(startX, 0, endX - startX, height);
      drawing.strokeStyle = "#eeb16b";
      drawing.strokeRect(startX + 0.5, 1.5, Math.max(1, endX - startX - 1), height - 3);
    }
    const barCount = Math.floor(width / 3);
    for (let i = 0; i < barCount; i++) {
      const start = Math.floor(i * state.peaks.length / barCount);
      const end = Math.max(start + 1, Math.floor((i + 1) * state.peaks.length / barCount));
      let peak = 0;
      for (let j = start; j < end; j++) peak = Math.max(peak, state.peaks[j]);
      const amplitude = Math.max(1, Math.sqrt(peak) * (center - 18));
      drawing.fillStyle = i / barCount <= position / duration ? "#c58d51" : "#666c57";
      drawing.fillRect(i * 3, center - amplitude, 2, amplitude * 2);
    }
    const spacing = beatSeconds() / duration * width;
    const beatStride = spacing >= 5 ? 1 : Math.max(8, Math.ceil(5 / spacing / 8) * 8);
    for (let beat = 0; state.offset + beat * beatSeconds() <= duration; beat += beatStride) {
      const x = (state.offset + beat * beatSeconds()) / duration * width;
      const downbeat = beat % 8 === 0;
      drawing.strokeStyle = downbeat ? "#eeb16b" : "#5e624f";
      drawing.beginPath(); drawing.moveTo(x + 0.5, 5); drawing.lineTo(x + 0.5, downbeat ? 20 : 13); drawing.stroke();
      if (downbeat && spacing * beatStride > 18) { drawing.fillStyle = "#eeb16b"; drawing.font = "9px system-ui"; drawing.fillText("1", x + 4, 13); }
    }
    const playhead = clamp(position / duration * width, 1, width - 1);
    drawing.strokeStyle = "#f2f1e8"; drawing.lineWidth = 1.5;
    drawing.beginPath(); drawing.moveTo(playhead, 0); drawing.lineTo(playhead, height); drawing.stroke();
    drawing.lineWidth = 1;
  }

  function render() {
    const position = state.buffer ? positionAt() : 0;
    const now = state.context ? state.context.currentTime : 0;
    const countingIn = state.playing && now < state.startAt && state.startAt - state.leadInAt > 0.1;
    const beforeGrid = position < state.offset - 0.001;
    let count = beforeGrid ? 0 : modulo(Math.floor((position - state.offset + 0.001) / beatSeconds()), 8) + 1;
    if (countingIn) count = clamp(Math.floor((now - state.leadInAt) / (beatSeconds() / state.rate)) + 1, 1, 8);
    if (count !== state.lastCount) {
      state.lastCount = count;
      ui["big-count"].textContent = count || "–";
      for (const tile of countTiles) tile.classList.toggle("active", Number(tile.dataset.count) === count);
    }
    ui["count-caption"].textContent = countingIn ? "YOUR COUNT-IN" : "FIND YOUR EIGHT";
    ui["play-state"].textContent = countingIn ? "Get ready…" : beforeGrid ? "Waiting for first beat" : state.playing ? (ui["loop-enabled"].checked ? "In the loop" : "Keep moving") : "Ready to move";
    ui["play-label"].textContent = state.playing ? "Pause" : "Play";
    ui["play-button"].setAttribute("aria-label", state.playing ? "Pause audio" : "Play audio");
    ui["play-icon"].innerHTML = state.playing ? '<path d="M5 4h4v12H5zm6 0h4v12h-4z"/>' : '<path d="m7 4 9 6-9 6z"/>';
    ui["current-time"].textContent = timeLabel(position);
    canvas.setAttribute("aria-valuenow", position.toFixed(2));
    canvas.setAttribute("aria-valuetext", `${timeLabel(position)} of ${state.buffer ? timeLabel(state.buffer.duration) : "0:00"}`);
    drawWaveform(position);
  }

  function animate() {
    render();
    if (state.playing) state.animation = requestAnimationFrame(animate);
  }

  ui["demo-button"].addEventListener("click", async () => {
    if (state.busy) return;
    pause(); setBusy(true); notify("Building your original 120 BPM rhythm locally…");
    try {
      const context = getContext();
      await Promise.race([context.resume(), new Promise((resolve) => setTimeout(resolve, 1200))]);
      if (context.state !== "running") throw new Error("Audio is still suspended by the browser. Tap Play again.");
      const buffer = await makeDemo(context);
      await installBuffer(buffer, "DanceLoop demo · salsa-inspired rhythm", true);
    } catch (error) { notify(`The demo could not be created. ${error.message}`, true); }
    finally { setBusy(false); }
  });
  ui["file-input"].addEventListener("change", (event) => void loadFile(event.target.files[0]));
  // Prevent accidental navigation if audio is dropped outside the target, too.
  window.addEventListener("dragover", (event) => event.preventDefault());
  window.addEventListener("drop", (event) => event.preventDefault());
  ui["drop-zone"].addEventListener("dragenter", (event) => {
    event.preventDefault(); state.dragDepth++; ui["drop-zone"].classList.add("dragging");
  });
  ui["drop-zone"].addEventListener("dragleave", () => {
    if (--state.dragDepth <= 0) { state.dragDepth = 0; ui["drop-zone"].classList.remove("dragging"); }
  });
  ui["drop-zone"].addEventListener("drop", (event) => {
    event.preventDefault(); state.dragDepth = 0; ui["drop-zone"].classList.remove("dragging");
    if (event.dataTransfer.files.length > 1) notify("Loading the first file. DanceLoop practices one track at a time.");
    void loadFile(event.dataTransfer.files[0]);
  });
  ui["play-button"].addEventListener("click", () => { if (state.playing) pause(); else void play(); });
  ui["restart-button"].addEventListener("click", () => {
    const resume = state.playing;
    pause(); state.position = ui["loop-enabled"].checked ? loopStart() : 0; render();
    if (resume) void play();
  });
  canvas.addEventListener("pointerdown", (event) => {
    if (!state.buffer || state.busy || event.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    restartAt((event.clientX - rect.left) / rect.width * state.buffer.duration);
  });
  canvas.addEventListener("keydown", (event) => {
    if (!state.buffer || state.busy) return;
    let position = positionAt();
    if (event.key === "ArrowRight" || event.key === "ArrowUp") position += 5;
    else if (event.key === "ArrowLeft" || event.key === "ArrowDown") position -= 5;
    else if (event.key === "Home") position = 0;
    else if (event.key === "End") position = state.buffer.duration;
    else return;
    event.preventDefault(); restartAt(position);
  });
  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.repeat || event.altKey || event.ctrlKey || event.metaKey || !state.buffer || state.busy || /INPUT|SELECT|TEXTAREA|BUTTON|A/.test(event.target.tagName) || event.target.isContentEditable) return;
    event.preventDefault(); if (state.playing) pause(); else void play();
  });
  ui.bpm.addEventListener("change", () => changeGrid(Number(ui.bpm.value) || state.bpm, state.offset));
  ui["bpm-minus"].addEventListener("click", () => changeGrid(state.bpm - 1, state.offset));
  ui["bpm-plus"].addEventListener("click", () => changeGrid(state.bpm + 1, state.offset));
  ui["half-bpm"].addEventListener("click", () => changeGrid(state.bpm / 2, state.offset));
  ui["double-bpm"].addEventListener("click", () => changeGrid(state.bpm * 2, state.offset));
  ui.offset.addEventListener("change", () => changeGrid(state.bpm, Number(ui.offset.value) / 1000 || 0));
  ui["offset-minus"].addEventListener("click", () => changeGrid(state.bpm, state.offset - 0.01));
  ui["offset-plus"].addEventListener("click", () => changeGrid(state.bpm, state.offset + 0.01));
  ui["tap-tempo"].addEventListener("click", () => {
    const now = performance.now();
    if (state.taps.length && now - state.taps[state.taps.length - 1] > 2200) state.taps = [];
    state.taps.push(now);
    if (state.taps.length > 9) state.taps.shift();
    if (state.taps.length < 3) { notify(`Tap ${3 - state.taps.length} more ${state.taps.length === 1 ? "times" : "time"} to set the tempo. Keep a steady pulse.`); return; }
    const gaps = state.taps.slice(1).map((time, i) => time - state.taps[i]).sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)];
    changeGrid(60000 / median, state.offset);
    notify(`Tap tempo set to ${state.bpm} BPM from ${state.taps.length} taps. Keep tapping to refine it.`);
  });
  ui.speed.addEventListener("input", () => {
    const resume = state.playing;
    pause(); state.rate = Number(ui.speed.value);
    ui["speed-output"].textContent = `${state.rate.toFixed(2)}×`;
    syncGridUI(); render(); if (resume) void play(false);
  });
  ui.volume.addEventListener("input", () => {
    ui["volume-output"].textContent = `${Math.round(Number(ui.volume.value) * 100)}%`;
    if (state.master) state.master.gain.setTargetAtTime(Number(ui.volume.value), state.context.currentTime, 0.015);
  });
  ui["loop-enabled"].addEventListener("change", () => updateLoop());
  ui["loop-length"].addEventListener("change", () => updateLoop());
  ui["start-count"].addEventListener("change", () => updateLoop(true));
  ui["set-loop-start"].addEventListener("click", () => updateLoop(true));
  ui.metronome.addEventListener("change", () => {
    if (state.playing) restartAt(positionAt(), true);
  });
  $("markleex-placeholder").addEventListener("click", (event) => {
    event.preventDefault(); notify("Markleex attribution link is pending the provider-supplied URL after VPS activation.");
  });
  window.addEventListener("pagehide", () => pause());
  if ("ResizeObserver" in window) new ResizeObserver(() => drawWaveform(state.buffer ? positionAt() : 0)).observe(canvas);
  else window.addEventListener("resize", () => render());
  render();
})();
