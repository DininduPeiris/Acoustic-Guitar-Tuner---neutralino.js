let audioContext = null;
let analyser = null;
let scriptProcessor = null;
let micStream = null;
let isTuning = false;

const BUFSIZE = 2048;
const MIN_SAMPLES = 0;
const noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

const startBtn = document.getElementById('start-btn');
const currentNoteEl = document.getElementById('current-note');
const currentFreqEl = document.getElementById('current-freq');
const statusEl = document.getElementById('tuner-status');
const needleEl = document.getElementById('needle');

async function initTuner() {
  console.log('initTuner called, isTuning:', isTuning);
  if (isTuning) {
    stopTuning();
    return;
  }

  try {
    statusEl.innerText = "Requesting mic...";
    audioContext = new (window.AudioContext || window.webkitAudioContext)();
    console.log('AudioContext created, state:', audioContext.state);

    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    console.log('Microphone stream acquired');

    if (audioContext.state === 'suspended') {
      await audioContext.resume();
      console.log('AudioContext resumed');
    }

    const source = audioContext.createMediaStreamSource(micStream);

    analyser = audioContext.createAnalyser();
    analyser.fftSize = BUFSIZE;
    source.connect(analyser);

    isTuning = true;
    startBtn.innerText = "Stop Tuning";
    startBtn.classList.add('pulse');
    statusEl.innerText = "Listening...";
    console.log('Tuner setup complete');
    updateTuner();
  } catch (err) {
    console.error('Error in initTuner:', err);
    statusEl.innerText = "Access Denied";
    statusEl.style.color = "#f87171";
    alert("Microphone error: " + err.message + "\n\nMake sure to grant microphone permissions in your OS settings for Neutralinojs.");
  }
}

function stopTuning() {
  isTuning = false;
  startBtn.innerText = "Start Tuning";
  startBtn.classList.remove('pulse');
  statusEl.innerText = "Ready";
  currentNoteEl.innerText = "-";
  currentFreqEl.innerText = "0.00 Hz";
  currentNoteEl.classList.remove('in-tune');
  needleEl.style.transform = `rotate(0deg)`;

  if (micStream) {
    micStream.getTracks().forEach(track => track.stop());
  }
  if (audioContext) {
    audioContext.close();
  }
}

function updateTuner() {
  if (!isTuning) return;

  const buf = new Float32Array(BUFSIZE);
  analyser.getFloatTimeDomainData(buf);

  const ac = autoCorrelate(buf, audioContext.sampleRate);

  if (ac === -1) {
    // Silence or no pitch detected
    currentFreqEl.innerText = "---";
  } else {
    const pitch = ac;
    currentFreqEl.innerText = pitch.toFixed(2) + " Hz";

    const note = noteFromPitch(pitch);
    const detune = centsOffFromPitch(pitch, note);

    currentNoteEl.innerText = noteNames[note % 12];

    // Update needle (mapping -50 to 50 cents to -90 to 90 degrees)
    const rotation = detune * 1.8;
    needleEl.style.transform = `rotate(${rotation}deg)`;

    // Visual feedback
    if (Math.abs(detune) < 5) {
      currentNoteEl.classList.add('in-tune');
      statusEl.innerText = "Perfect!";
      statusEl.style.color = "#4ade80";
    } else {
      currentNoteEl.classList.remove('in-tune');
      statusEl.innerText = detune > 0 ? "Too Sharp" : "Too Flat";
      statusEl.style.color = detune > 0 ? "#f87171" : "#fbbf24";
    }
  }

  requestAnimationFrame(updateTuner);
}

function autoCorrelate(buf, sampleRate) {
  // Root Mean Square (RMS) to detect silence
  let rms = 0;
  for (let i = 0; i < buf.length; i++) {
    rms += buf[i] * buf[i];
  }
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.005) return -1;

  let r1 = 0, r2 = buf.length - 1, thres = 0.2;
  for (let i = 0; i < buf.length / 2; i++) {
    if (Math.abs(buf[i]) < thres) { r1 = i; break; }
  }
  for (let i = 1; i < buf.length / 2; i++) {
    if (Math.abs(buf[buf.length - i]) < thres) { r2 = buf.length - i; break; }
  }

  buf = buf.slice(r1, r2);
  const size = buf.length;
  const c = new Array(size).fill(0);
  for (let i = 0; i < size; i++) {
    for (let j = 0; j < size - i; j++) {
      c[i] = c[i] + buf[j] * buf[j + i];
    }
  }

  let d = 0;
  while (c[d] > c[d + 1]) d++;
  let maxval = -1, maxpos = -1;
  for (let i = d; i < size; i++) {
    if (c[i] > maxval) {
      maxval = c[i];
      maxpos = i;
    }
  }
  let T0 = maxpos;

  const x1 = c[T0 - 1], x2 = c[T0], x3 = c[T0 + 1];
  const a = (x1 + x3 - 2 * x2) / 2;
  const b = (x3 - x1) / 2;
  if (a) T0 = T0 - b / (2 * a);

  return sampleRate / T0;
}

function noteFromPitch(frequency) {
  const noteNum = 12 * (Math.log(frequency / 440) / Math.log(2));
  return Math.round(noteNum) + 69;
}

function frequencyFromNoteNumber(note) {
  return 440 * Math.pow(2, (note - 69) / 12);
}

function centsOffFromPitch(frequency, note) {
  return Math.floor(1200 * Math.log(frequency / frequencyFromNoteNumber(note)) / Math.log(2));
}

startBtn.addEventListener('click', initTuner);

Neutralino.init();
Neutralino.events.on("windowClose", () => {
  Neutralino.app.exit();
});