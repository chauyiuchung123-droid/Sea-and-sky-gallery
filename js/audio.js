// Procedural Web Audio API gallery soundscape (zero external audio dependencies)
// Generates warm felt-piano/pad museum ambient chords + hardwood footsteps + subtle UI chimes

export class GalleryAudio {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.reverbNode = null;

    this.enabled = false;
    this.musicEnabled = true;
    this.footstepsEnabled = true;
    this._chordTimer = null;
    this._chordIndex = 0;
    this._stepFlip = false;
  }

  _ensureContext() {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0.0001;
    this.masterGain.connect(this.ctx.destination);

    // Lush synthetic museum hall reverb impulse
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = this._createReverbImpulse(2.8, 2.4);

    const reverbWet = this.ctx.createGain();
    reverbWet.gain.value = 0.42;
    this.reverbNode.connect(reverbWet);
    reverbWet.connect(this.masterGain);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.55;
    this.musicGain.connect(this.masterGain);
    this.musicGain.connect(this.reverbNode);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.7;
    this.sfxGain.connect(this.masterGain);
  }

  _createReverbImpulse(duration = 2.6, decay = 2.2) {
    const rate = this.ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = this.ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.5;
      }
    }
    return impulse;
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }

  setEnabled(on) {
    this.enabled = !!on;
    if (this.enabled) {
      this._ensureContext();
      if (!this.ctx) return false;
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.75, now, 0.35);
      this._startAmbientLoop();
    } else if (this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.25);
      this._stopAmbientLoop();
    }
    return this.enabled;
  }

  _startAmbientLoop() {
    if (this._chordTimer) return;
    // Serene gallery ambient chord progression (Dmaj9 -> Bm9 -> Gmaj7 -> A6/9)
    const chords = [
      [146.83, 220.0, 277.18, 329.63, 369.99], // Dmaj9
      [123.47, 185.0, 246.94, 293.66, 369.99], // Bm9
      [98.0, 196.0, 246.94, 293.66, 369.99],   // Gmaj7
      [110.0, 220.0, 277.18, 329.63, 440.0],   // Aadd9
      [146.83, 220.0, 293.66, 369.99, 493.88], // D6/9
      [164.81, 246.94, 293.66, 369.99, 440.0], // Em9
    ];

    const playNext = () => {
      if (!this.enabled || !this.musicEnabled || !this.ctx) return;
      const chord = chords[this._chordIndex % chords.length];
      this._chordIndex++;
      this._playWarmChord(chord);
    };

    playNext();
    this._chordTimer = setInterval(playNext, 6800);
  }

  _stopAmbientLoop() {
    if (this._chordTimer) {
      clearInterval(this._chordTimer);
      this._chordTimer = null;
    }
  }

  _playWarmChord(freqs) {
    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now);
    filter.frequency.linearRampToValueAtTime(1150, now + 2.4);
    filter.frequency.linearRampToValueAtTime(520, now + 6.5);
    filter.connect(this.musicGain);

    freqs.forEach((f, idx) => {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      // Mix soft sine + gentle triangle for warm felt-piano pad character
      osc.type = idx === 0 ? 'sine' : idx % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now);
      osc.detune.setValueAtTime((idx - 2) * 3.5, now);

      const delay = idx * 0.14; // Delicate arpeggiated entry
      const peak = idx === 0 ? 0.08 : 0.045;
      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.linearRampToValueAtTime(peak, now + delay + 1.1);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + delay + 6.6);

      osc.connect(gain);
      gain.connect(filter);
      osc.start(now + delay);
      osc.stop(now + delay + 6.9);
    });

    // Occasional delicate high melody bell note
    if (Math.random() > 0.35) {
      const highNote = freqs[freqs.length - 1] * 2;
      const bell = this.ctx.createOscillator();
      const bellGain = this.ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(highNote, now + 2.1);
      bellGain.gain.setValueAtTime(0.0001, now + 2.1);
      bellGain.gain.linearRampToValueAtTime(0.022, now + 2.18);
      bellGain.gain.exponentialRampToValueAtTime(0.0005, now + 5.2);
      bell.connect(bellGain);
      bellGain.connect(this.reverbNode);
      bell.start(now + 2.1);
      bell.stop(now + 5.4);
    }
  }

  playFootstep(isFast = false) {
    if (!this.enabled || !this.footstepsEnabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this._stepFlip = !this._stepFlip;

    // Subtle hardwood floor thud (filtered short noise burst + low wood resonance)
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.065);
    const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.24));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    const baseFreq = this._stepFlip ? 260 : 295;
    filter.frequency.setValueAtTime(baseFreq + (Math.random() - 0.5) * 30, now);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    const vol = isFast ? 0.16 : 0.11;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);

    // Subtle wooden heel resonance
    const body = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    body.type = 'sine';
    body.frequency.setValueAtTime(this._stepFlip ? 98 : 112, now);
    body.frequency.exponentialRampToValueAtTime(48, now + 0.05);
    bodyGain.gain.setValueAtTime(vol * 0.55, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    body.connect(bodyGain);
    bodyGain.connect(this.sfxGain);
    body.start(now);
    body.stop(now + 0.06);
  }

  playChime() {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, now); // D5
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.14);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0006, now + 0.45);
    osc.connect(gain);
    gain.connect(this.reverbNode);
    osc.start(now);
    osc.stop(now + 0.48);
  }
}
