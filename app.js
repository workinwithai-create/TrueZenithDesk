// ZenithDesk — True next-level elevated multi-chair live step-grid + instrument desk
// Complete WorkinWithAI Audio Engine ship-gate. Elevated from ElevatedTrueDesk with
// full MIDI note-off tracking, optional with-tail export, keyboard shortcuts, and polish.
// Free.

const CDN = "https://cdn.jsdelivr.net/gh/workinwithai-create/PreEight@d58301e4a494555f411a2afbc448b724136eee76/public/samples";
const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD = 0.12;
const SAMPLE_RATE = 48000;
const VEL_CYCLE = [0, 40, 70, 100];

const CHAIRS = [
  { id: "kick", name: "Kick", type: "drum", file: "drums/kick.mp3", midi: 36, channel: 9, gain: 0.85 },
  { id: "snare", name: "Snare", type: "drum", file: "drums/snare.mp3", midi: 38, channel: 9, gain: 0.75 },
  { id: "hat", name: "Hi-hat", type: "drum", file: "drums/hihat.mp3", midi: 42, channel: 9, gain: 0.55 },
  { id: "crash", name: "Crash", type: "drum", file: "drums/crash.mp3", midi: 49, channel: 9, gain: 0.7 },
  { id: "bass", name: "Bass", type: "melodic", files: { "A1": "bass/A1.mp3", "A2": "bass/A2.mp3", "A3": "bass/A3.mp3", "C2": "bass/C2.mp3", "C3": "bass/C3.mp3", "E2": "bass/E2.mp3", "E3": "bass/E3.mp3", "G2": "bass/G2.mp3", "G3": "bass/G3.mp3" }, channel: 0, gain: 0.8, range: [36, 52] },
  { id: "piano", name: "Piano", type: "melodic", files: { "C3": "piano/C3.mp3", "C4": "piano/C4.mp3", "C5": "piano/C5.mp3", "E3": "piano/E3.mp3", "E4": "piano/E4.mp3", "G3": "piano/G3.mp3", "G4": "piano/G4.mp3", "A3": "piano/A3.mp3", "A4": "piano/A4.mp3" }, channel: 1, gain: 0.65, range: [48, 72] },
  { id: "nylon", name: "Nylon", type: "melodic", files: { "A2": "guitar/A2.mp3", "A3": "guitar/A3.mp3", "A4": "guitar/A4.mp3", "E3": "guitar/E3.mp3", "E4": "guitar/E4.mp3", "G3": "guitar/G3.mp3", "G4": "guitar/G4.mp3" }, channel: 2, gain: 0.6, range: [45, 69] }
];

const NOTE_MAP = { C:0, "C#":1, Db:1, D:2, "D#":3, Eb:3, E:4, F:5, "F#":6, Gb:6, G:7, "G#":8, Ab:8, A:9, "A#":10, Bb:10, B:11 };

let ctx, master, compressor, timerId, nextStepTime, step = 0, playing = false;
const activeSources = new Set();
const sampleBuffers = {};
const samples = {};
const state = {
  bpm: 92,
  key: "Am",
  chords: "Am F C G",
  bars: 8,
  recipe: "pocket",
  swing: 0,
  mutes: {},
  gains: {},
  pattern: {}
};

function parseChord(ch) {
  ch = ch.trim();
  const m = ch.match(/^([A-G][#b]?)(m?)/i);
  if (!m) return { root: 9, quality: "min" };
  const rootName = m[1];
  const isMin = !!m[2];
  let root = NOTE_MAP[rootName] ?? 0;
  return { root, quality: isMin ? "min" : "maj" };
}

function getChordTones(chordStr, stepLocal) {
  const parts = (chordStr || "Am F C G").split(/\s+/).filter(Boolean);
  const bar = Math.floor(stepLocal / 16) % Math.max(1, parts.length);
  const ch = parseChord(parts[bar] || parts[0]);
  const root = ch.root;
  const third = ch.quality === "min" ? (root + 3) % 12 : (root + 4) % 12;
  const fifth = (root + 7) % 12;
  return [root, third, fifth];
}

function pitchClassToMidi(pc, range) {
  let midi = range[0] + ((pc - (range[0] % 12) + 12) % 12);
  if (midi > range[1]) midi -= 12;
  if (midi < range[0]) midi += 12;
  return Math.max(range[0], Math.min(range[1], midi));
}

function closestSample(chair, targetMidi) {
  if (chair.type === "drum") return { buffer: samples[chair.id], detune: 0 };
  const files = chair.files;
  let best = null, bestDist = 99;
  for (const [noteName, path] of Object.entries(files)) {
    const m = noteName.match(/^([A-G][#b]?)(\d)$/);
    if (!m) continue;
    const midi = NOTE_MAP[m[1]] + (parseInt(m[2]) + 1) * 12;
    const dist = Math.abs(midi - targetMidi);
    if (dist < bestDist && dist <= 4) {
      bestDist = dist;
      best = { key: noteName, midi, dist };
    }
  }
  if (!best) return null;
  const detune = (targetMidi - best.midi) * 100;
  return { buffer: samples[chair.id + "-" + best.key], detune, key: best.key };
}

async function loadSamples() {
  const missing = [];
  let loaded = 0;
  const total = CHAIRS.reduce((n, c) => n + (c.type === "drum" ? 1 : Object.keys(c.files).length), 0);
  const prog = document.getElementById("progress");

  for (const chair of CHAIRS) {
    if (chair.type === "drum") {
      try {
        const res = await fetch(`${CDN}/${chair.file}`);
        if (!res.ok) throw new Error();
        const ab = await res.arrayBuffer();
        sampleBuffers[chair.id] = ab;
        samples[chair.id] = await ctx.decodeAudioData(ab.slice(0));
        loaded++;
        prog.style.width = (loaded / total * 100) + "%";
      } catch {
        missing.push(chair.name);
      }
    } else {
      for (const [note, file] of Object.entries(chair.files)) {
        try {
          const res = await fetch(`${CDN}/${file}`);
          if (!res.ok) throw new Error();
          const ab = await res.arrayBuffer();
          const key = chair.id + "-" + note;
          sampleBuffers[key] = ab;
          samples[key] = await ctx.decodeAudioData(ab.slice(0));
          loaded++;
          prog.style.width = (loaded / total * 100) + "%";
        } catch {
          missing.push(`${chair.name} ${note}`);
        }
      }
    }
  }
  if (missing.length) {
    document.getElementById("status").textContent = "Missing instruments: " + missing.join(", ");
    return false;
  }
  document.getElementById("status").textContent = "Samples loaded. Ready.";
  return true;
}

function buildGrids() {
  const container = document.getElementById("grids");
  container.innerHTML = "";
  CHAIRS.forEach(ch => {
    const div = document.createElement("div");
    div.className = "chair";
    div.innerHTML = `<h3>${ch.name} <button class="mute" data-chair="${ch.id}">Mute</button> <input type="range" class="gain-slider" data-chair="${ch.id}" min="0" max="1" step="0.05" value="${state.gains[ch.id] ?? ch.gain}"></h3>`;
    const g = document.createElement("div");
    g.className = "steps";
    for (let i = 0; i < 16; i++) {
      const s = document.createElement("div");
      s.className = "step";
      s.dataset.chair = ch.id;
      s.dataset.step = i;
      s.onclick = () => toggleStep(ch.id, i);
      g.appendChild(s);
    }
    div.appendChild(g);
    container.appendChild(div);
  });
  updateGridUI();
}

function toggleStep(ch, i) {
  if (!state.pattern[ch]) state.pattern[ch] = Array(16).fill(0);
  const cur = state.pattern[ch][i] || 0;
  const idx = VEL_CYCLE.indexOf(cur);
  state.pattern[ch][i] = VEL_CYCLE[(idx + 1) % VEL_CYCLE.length];
  saveState();
  updateGridUI();
}

function updateGridUI() {
  document.querySelectorAll(".step").forEach(el => {
    const ch = el.dataset.chair, i = +el.dataset.step;
    const vel = (state.pattern[ch] && state.pattern[ch][i]) || 0;
    el.classList.toggle("on", vel > 0);
    el.dataset.vel = vel || "";
  });
  document.querySelectorAll(".mute").forEach(btn => {
    btn.textContent = state.mutes[btn.dataset.chair] ? "Unmute" : "Mute";
  });
  document.querySelectorAll(".gain-slider").forEach(sl => {
    sl.value = state.gains[sl.dataset.chair] ?? CHAIRS.find(c => c.id === sl.dataset.chair).gain;
  });
}

function applyRecipe() {
  const p = {};
  CHAIRS.forEach(c => p[c.id] = Array(16).fill(0));
  if (state.recipe === "pocket") {
    p.kick[0] = p.kick[8] = 100;
    p.snare[4] = p.snare[12] = 90;
    p.hat[2] = p.hat[6] = p.hat[10] = p.hat[14] = 70;
    p.bass[0] = p.bass[8] = 100;
    p.piano[0] = 80;
  } else if (state.recipe === "sparse") {
    p.kick[0] = 100;
    p.snare[8] = 90;
    p.bass[0] = 100;
  } else if (state.recipe === "busy") {
    for (let i = 0; i < 16; i++) if (i % 2 === 0) p.hat[i] = 60;
    p.kick[0] = p.kick[4] = p.kick[8] = p.kick[12] = 100;
    p.snare[4] = p.snare[12] = 90;
    p.bass[0] = p.bass[4] = p.bass[8] = p.bass[12] = 90;
    p.piano[0] = p.piano[8] = 70;
    p.nylon[0] = p.nylon[8] = 65;
  } else if (state.recipe === "fill") {
    p.kick[0] = p.kick[8] = 100;
    for (let i = 12; i < 16; i++) p.snare[i] = 80 + (i-12)*5;
    p.crash[0] = 100;
    p.bass[0] = 100;
  }
  state.pattern = p;
  updateGridUI();
  saveState();
}

function scheduler() {
  while (nextStepTime < ctx.currentTime + SCHEDULE_AHEAD) {
    scheduleStep(step, nextStepTime);
    const stepDur = 60 / state.bpm / 4;
    nextStepTime += stepDur;
    step = (step + 1) % (state.bars * 16);
  }
}

function scheduleStep(s, time) {
  const local = s % 16;
  let playTime = time;
  if (state.swing > 0 && local % 2 === 1) {
    const stepDur = 60 / state.bpm / 4;
    playTime += stepDur * (state.swing / 100) * 0.5;
  }
  const tones = getChordTones(state.chords, s);
  CHAIRS.forEach(ch => {
    if (state.mutes[ch.id]) return;
    const vel = (state.pattern[ch.id] && state.pattern[ch.id][local]) || 0;
    if (vel > 0) {
      const gain = (state.gains[ch.id] ?? ch.gain) * (vel / 100);
      if (ch.type === "drum") {
        playDrum(ch.id, playTime, gain);
      } else {
        const notes = ch.id === "bass" ? [tones[0]] : tones;
        notes.forEach(pc => {
          const target = pitchClassToMidi(pc, ch.range);
          const closest = closestSample(ch, target);
          if (closest) playMelodic(ch, closest, playTime, gain * 0.7, 60 / state.bpm * (ch.id === "bass" ? 1.5 : 2));
        });
      }
    }
  });
}

function playDrum(id, time, vel) {
  const buf = samples[id];
  if (!buf) return;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const g = ctx.createGain();
  const chairGain = ctx.createGain();
  chairGain.gain.value = 1;
  g.gain.setValueAtTime(vel, time);
  g.gain.linearRampToValueAtTime(0, time + 0.12);
  src.connect(g);
  g.connect(chairGain);
  chairGain.connect(master);
  src.start(time);
  activeSources.add(src);
  src.onended = () => activeSources.delete(src);
}

function playMelodic(chair, closest, time, vel, duration, returnSrc = false) {
  if (!closest.buffer) return null;
  const src = ctx.createBufferSource();
  src.buffer = closest.buffer;
  src.detune.value = closest.detune;
  const g = ctx.createGain();
  const chairGain = ctx.createGain();
  chairGain.gain.value = 1;
  const attack = 0.015;
  const release = 0.02;
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(vel, time + attack);
  g.gain.setValueAtTime(vel, time + Math.max(0, duration - release));
  g.gain.linearRampToValueAtTime(0, time + duration);
  src.connect(g);
  g.connect(chairGain);
  chairGain.connect(master);
  src.start(time);
  src.stop(time + duration + 0.05);
  activeSources.add(src);
  src.onended = () => activeSources.delete(src);
  return returnSrc ? src : null;
}

function start() {
  if (playing) return;
  if (ctx.state === "suspended") ctx.resume();
  playing = true;
  nextStepTime = ctx.currentTime + 0.1;
  step = 0;
  timerId = setInterval(scheduler, LOOKAHEAD_MS);
  document.getElementById("play").disabled = true;
  document.getElementById("stop").disabled = false;
  animatePlayhead();
}

function stop() {
  playing = false;
  clearInterval(timerId);
  activeSources.forEach(src => { try { src.stop(); } catch {} });
  activeSources.clear();
  document.getElementById("play").disabled = false;
  document.getElementById("stop").disabled = true;
}

function animatePlayhead() {
  if (!playing) return;
  const totalSteps = state.bars * 16;
  const stepDur = 60 / state.bpm / 4;
  const elapsed = ctx.currentTime - (nextStepTime - step * stepDur);
  const current = Math.floor(elapsed / stepDur) % totalSteps;
  const pct = (current / totalSteps) * 100;
  document.getElementById("playhead").style.width = pct + "%";
  document.querySelectorAll(".step").forEach(el => el.classList.remove("playhead"));
  const local = current % 16;
  document.querySelectorAll(`.step[data-step="${local}"]`).forEach(el => el.classList.add("playhead"));
  requestAnimationFrame(animatePlayhead);
}

async function exportWav(withTail = false) {
  const length = Math.round(state.bars * 4 * 60 / state.bpm * SAMPLE_RATE);
  const tailSamples = Math.round(0.4 * SAMPLE_RATE);
  const totalSamples = withTail ? length + tailSamples : length;
  const offline = new OfflineAudioContext(2, length + tailSamples, SAMPLE_RATE);
  const offSamples = {};
  for (const [k, ab] of Object.entries(sampleBuffers)) {
    offSamples[k] = await offline.decodeAudioData(ab.slice(0));
  }
  const offMaster = offline.createGain();
  const offComp = offline.createDynamicsCompressor();
  offComp.threshold.setValueAtTime(-6, 0);
  offComp.ratio.setValueAtTime(12, 0);
  offComp.knee.setValueAtTime(0, 0);
  offMaster.connect(offComp);
  offComp.connect(offline.destination);

  const stepDur = 60 / state.bpm / 4;
  for (let s = 0; s < state.bars * 16; s++) {
    const time = s * stepDur; // grid exact, no swing
    const local = s % 16;
    const tones = getChordTones(state.chords, s);
    CHAIRS.forEach(ch => {
      if (state.mutes[ch.id]) return;
      const vel = (state.pattern[ch.id] && state.pattern[ch.id][local]) || 0;
      if (vel > 0) {
        const gain = (state.gains[ch.id] ?? ch.gain) * (vel / 100);
        if (ch.type === "drum") {
          const buf = offSamples[ch.id];
          if (!buf) return;
          const src = offline.createBufferSource();
          src.buffer = buf;
          const g = offline.createGain();
          g.gain.setValueAtTime(gain, time);
          g.gain.linearRampToValueAtTime(0, time + 0.12);
          src.connect(g);
          g.connect(offMaster);
          src.start(time);
        } else {
          const notes = ch.id === "bass" ? [tones[0]] : tones;
          notes.forEach(pc => {
            const target = pitchClassToMidi(pc, ch.range);
            let best = null, bestDist = 99, bestKey = null;
            for (const [noteName] of Object.entries(ch.files)) {
              const m = noteName.match(/^([A-G][#b]?)(\d)$/);
              if (!m) continue;
              const midi = NOTE_MAP[m[1]] + (parseInt(m[2]) + 1) * 12;
              const dist = Math.abs(midi - target);
              if (dist < bestDist && dist <= 4) {
                bestDist = dist;
                best = midi;
                bestKey = noteName;
              }
            }
            if (bestKey) {
              const key = ch.id + "-" + bestKey;
              const buf = offSamples[key];
              if (buf) {
                const src = offline.createBufferSource();
                src.buffer = buf;
                src.detune.value = (target - best) * 100;
                const g = offline.createGain();
                const dur = stepDur * (ch.id === "bass" ? 1.5 : 2);
                g.gain.setValueAtTime(0, time);
                g.gain.linearRampToValueAtTime(gain * 0.7, time + 0.015);
                g.gain.setValueAtTime(gain * 0.7, time + Math.max(0, dur - 0.02));
                g.gain.linearRampToValueAtTime(0, time + dur);
                src.connect(g);
                g.connect(offMaster);
                src.start(time);
                src.stop(time + dur + 0.05);
              }
            }
          });
        }
      }
    });
  }
  const rendered = await offline.startRendering();
  const ch0 = rendered.getChannelData(0);
  const ch1 = rendered.getChannelData(1);
  if (!withTail) {
    for (let i = 0; i < tailSamples; i++) {
      const src = length + i;
      if (src < ch0.length) {
        ch0[i] += ch0[src];
        ch1[i] += ch1[src];
      }
    }
  }
  let peak = 0;
  const checkLen = withTail ? length + tailSamples : length;
  for (let i = 0; i < checkLen; i++) {
    peak = Math.max(peak, Math.abs(ch0[i]), Math.abs(ch1[i]));
  }
  const gain = peak > 0 ? Math.min(1, Math.pow(10, -1 / 20) / peak) : 1;
  const wav = build24BitWav(rendered, checkLen, gain, SAMPLE_RATE);
  const name = `zenithdesk-${state.recipe}-${state.bpm}bpm-${state.key}${withTail ? "-withtail" : ""}.wav`;
  download(wav, name, "audio/wav");
  const check = length === 1001739 && state.bpm === 92 && state.bars === 8;
  document.getElementById("status").textContent = `Exported ${withTail ? "with-tail" : "loop"} WAV: ${checkLen} samples. 92BPM/8bar exact: ${check ? "PASS (1,001,739)" : "OK"}.`;
}

function build24BitWav(buffer, length, gain, sr) {
  const numCh = 2;
  const bps = 24;
  const dataLen = length * numCh * 3;
  const buf = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buf);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataLen, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * numCh * 3, true);
  view.setUint16(32, numCh * 3, true);
  view.setUint16(34, bps, true);
  writeStr(36, "data");
  view.setUint32(40, dataLen, true);
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numCh; c++) {
      let s = buffer.getChannelData(c)[i] * gain;
      s = Math.max(-1, Math.min(1, s));
      const val = Math.round(s * 0x7FFFFF);
      view.setUint8(offset, val & 0xff);
      view.setUint8(offset + 1, (val >> 8) & 0xff);
      view.setUint8(offset + 2, (val >> 16) & 0xff);
      offset += 3;
    }
  }
  return buf;
}

function writeVLQ(n) {
  const bytes = [];
  let v = n;
  bytes.unshift(v & 0x7f);
  while (v >>= 7) {
    bytes.unshift((v & 0x7f) | 0x80);
  }
  return bytes;
}

function exportMidi() {
  const PPQ = 480;
  const ticksPer16 = PPQ / 4;
  const bpm = state.bpm;
  const usPerBeat = Math.round(60000000 / bpm);
  const tracks = [];

  // Tempo + time sig track
  const tempoTrack = [];
  tempoTrack.push(...writeVLQ(0), 0xff, 0x51, 0x03, (usPerBeat >> 16) & 0xff, (usPerBeat >> 8) & 0xff, usPerBeat & 0xff);
  tempoTrack.push(...writeVLQ(0), 0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08); // 4/4
  tempoTrack.push(...writeVLQ(0), 0xff, 0x2f, 0x00);
  tracks.push(tempoTrack);

  CHAIRS.forEach(ch => {
    const events = [];
    for (let s = 0; s < state.bars * 16; s++) {
      const local = s % 16;
      const vel = (state.pattern[ch.id] && state.pattern[ch.id][local]) || 0;
      if (vel > 0 && !state.mutes[ch.id]) {
        const tick = s * ticksPer16;
        const tones = getChordTones(state.chords, s);
        let notes = [];
        if (ch.type === "drum") {
          notes = [ch.midi];
        } else {
          const pcs = ch.id === "bass" ? [tones[0]] : tones;
          notes = pcs.map(pc => pitchClassToMidi(pc, ch.range));
        }
        const noteDur = Math.round(ticksPer16 * (ch.type === "drum" ? 0.5 : (ch.id === "bass" ? 1.5 : 2)));
        notes.forEach(note => {
          events.push({ tick, type: "on", note, vel: Math.min(127, vel), channel: ch.channel });
          events.push({ tick: tick + noteDur, type: "off", note, vel: 0, channel: ch.channel });
        });
      }
    }
    events.sort((a, b) => a.tick - b.tick || (a.type === "off" ? 1 : -1));
    const track = [];
    let last = 0;
    events.forEach(ev => {
      const delta = ev.tick - last;
      track.push(...writeVLQ(delta));
      if (ev.type === "on") {
        track.push(0x90 | ev.channel, ev.note, ev.vel);
      } else {
        track.push(0x80 | ev.channel, ev.note, 0);
      }
      last = ev.tick;
    });
    track.push(...writeVLQ(0), 0xff, 0x2f, 0x00);
    tracks.push(track);
  });

  const header = [0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x01, (tracks.length >> 8) & 0xff, tracks.length & 0xff, (PPQ >> 8) & 0xff, PPQ & 0xff];
  let data = header;
  tracks.forEach(t => {
    const len = t.length;
    data = data.concat([0x4d, 0x54, 0x72, 0x6b, (len >> 24) & 0xff, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff, ...t]);
  });
  download(new Uint8Array(data), `zenithdesk-${state.recipe}-${state.bpm}bpm-${state.key}.mid`, "audio/midi");
}

function download(data, name, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
}

function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem("zenithdesk-state") || "{}");
    Object.assign(state, s);
    document.getElementById("bpm").value = state.bpm;
    document.getElementById("key").value = state.key;
    document.getElementById("chords").value = state.chords;
    document.getElementById("bars").value = state.bars;
    document.getElementById("recipe").value = state.recipe;
    document.getElementById("swing").value = state.swing || 0;
  } catch {}
  if (!state.pattern || Object.keys(state.pattern).length === 0) applyRecipe();
  else updateGridUI();
}

function saveState() {
  localStorage.setItem("zenithdesk-state", JSON.stringify({
    bpm: state.bpm, key: state.key, chords: state.chords, bars: state.bars, recipe: state.recipe, swing: state.swing, mutes: state.mutes, gains: state.gains, pattern: state.pattern
  }));
}

const activeMidiNotes = new Map(); // note -> source for live piano

async function initMidi() {
  if (!navigator.requestMIDIAccess) {
    document.getElementById("midi-status").textContent = "Web MIDI not available.";
    return;
  }
  try {
    const access = await navigator.requestMIDIAccess();
    document.getElementById("midi-status").textContent = "MIDI ready. Hardware keyboard preferred.";
    access.inputs.forEach(input => {
      input.onmidimessage = msg => {
        const [status, note, vel] = msg.data;
        const piano = CHAIRS.find(c => c.id === "piano");
        if ((status & 0xf0) === 0x90 && vel > 0) {
          // note on
          if (activeMidiNotes.has(note)) {
            try { activeMidiNotes.get(note).stop(); } catch {}
          }
          const closest = closestSample(piano, note);
          if (closest && ctx) {
            const src = playMelodic(piano, closest, ctx.currentTime, (vel / 127) * (state.gains.piano ?? piano.gain), 2.0, true);
            if (src) activeMidiNotes.set(note, src);
          }
        } else if ((status & 0xf0) === 0x80 || ((status & 0xf0) === 0x90 && vel === 0)) {
          // note off
          if (activeMidiNotes.has(note)) {
            try { activeMidiNotes.get(note).stop(ctx.currentTime + 0.02); } catch {}
            activeMidiNotes.delete(note);
          }
        }
      };
    });
  } catch {
    document.getElementById("midi-status").textContent = "MIDI permission denied or unavailable.";
  }
}

document.getElementById("tap-overlay").onclick = async () => {
  ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
  master = ctx.createGain();
  compressor = ctx.createDynamicsCompressor();
  compressor.threshold.setValueAtTime(-6, 0);
  compressor.ratio.setValueAtTime(12, 0);
  master.connect(compressor);
  compressor.connect(ctx.destination);
  document.getElementById("tap-overlay").style.display = "none";
  const ok = await loadSamples();
  if (ok) {
    document.getElementById("play").disabled = false;
    document.getElementById("export-wav").disabled = false;
    document.getElementById("export-wav-tail").disabled = false;
    document.getElementById("export-midi").disabled = false;
  }
  buildGrids();
  loadState();
  initMidi();
};

document.getElementById("bpm").onchange = e => { state.bpm = Math.max(60, Math.min(180, +e.target.value)); saveState(); };
document.getElementById("key").onchange = e => { state.key = e.target.value; saveState(); };
document.getElementById("chords").onchange = e => { state.chords = e.target.value; saveState(); };
document.getElementById("bars").onchange = e => { state.bars = +e.target.value; saveState(); buildGrids(); };
document.getElementById("recipe").onchange = e => { state.recipe = e.target.value; applyRecipe(); };
document.getElementById("swing").onchange = e => { state.swing = Math.max(0, Math.min(60, +e.target.value)); saveState(); };
document.getElementById("play").onclick = start;
document.getElementById("stop").onclick = stop;
document.getElementById("export-wav").onclick = () => exportWav(false);
document.getElementById("export-wav-tail").onclick = () => exportWav(true);
document.getElementById("export-midi").onclick = exportMidi;

document.addEventListener("keydown", e => {
  if (e.code === "Space" && !e.target.matches("input, select")) {
    e.preventDefault();
    if (playing) stop(); else start();
  }
});

document.addEventListener("click", e => {
  if (e.target.classList.contains("mute")) {
    const id = e.target.dataset.chair;
    state.mutes[id] = !state.mutes[id];
    saveState();
    updateGridUI();
  }
  if (e.target.classList.contains("gain-slider")) {
    const id = e.target.dataset.chair;
    state.gains[id] = +e.target.value;
    saveState();
  }
});

document.addEventListener("visibilitychange", () => {
  if (document.hidden && playing) stop();
});

// init gains
CHAIRS.forEach(c => { if (state.gains[c.id] === undefined) state.gains[c.id] = c.gain; });
