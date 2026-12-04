/* ==========================================================================
   COUNTDOWN — PROCEDURAL WEB AUDIO API STUDIO SYNTHESIZER & SFX ENGINE
   ========================================================================== */
(function (global) {
  'use strict';
  const CD = (global.CD = global.CD || {});

  const STORAGE_KEY = 'countdown_audio_settings_v1';

  class StudioAudio {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.clockGain = null;
      this.sfxGain = null;
      this.settings = this._loadSettings();
    }

    _loadSettings() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          return Object.assign(
            { master: 0.75, clock: 0.75, sfx: 0.85, muted: false },
            JSON.parse(raw)
          );
        }
      } catch (_) {}
      return { master: 0.75, clock: 0.75, sfx: 0.85, muted: false };
    }

    _saveSettings() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
      } catch (_) {}
    }

    init() {
      if (!this.ctx) {
        const AudioCtx = global.AudioContext || global.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.clockGain = this.ctx.createGain();
        this.sfxGain = this.ctx.createGain();

        this.clockGain.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this._applyGains();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return true;
    }

    _applyGains() {
      if (!this.ctx) return;
      const now = this.ctx.currentTime;
      const m = this.settings.muted ? 0 : this.settings.master;
      this.masterGain.gain.setTargetAtTime(m, now, 0.015);
      this.clockGain.gain.setTargetAtTime(this.settings.clock, now, 0.015);
      this.sfxGain.gain.setTargetAtTime(this.settings.sfx, now, 0.015);
    }

    updateSettings(partial) {
      Object.assign(this.settings, partial);
      this._saveSettings();
      this._applyGains();
    }

    toggleMute() {
      this.settings.muted = !this.settings.muted;
      this._saveSettings();
      this._applyGains();
      return this.settings.muted;
    }

    _playTone(freq, duration, type, volume, targetNode, delay = 0, slideTo = null) {
      if (!this.init()) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (slideTo !== null) {
        osc.frequency.exponentialRampToValueAtTime(slideTo, now + duration);
      }

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(targetNode || this.sfxGain);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    _playNoise(duration, filterFreq, volume, targetNode, delay = 0) {
      if (!this.init()) return;
      const now = this.ctx.currentTime + delay;
      const bufferSize = Math.max(1, Math.floor(this.ctx.sampleRate * duration));
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(filterFreq, now);
      filter.Q.setValueAtTime(1.8, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(targetNode || this.sfxGain);
      src.start(now);
    }

    // Tactile card flip clack
    playTileFlip(pitchOffset = 0) {
      this._playNoise(0.055, 1650 + pitchOffset * 60, 0.24, this.sfxGain);
      this._playTone(320 + pitchOffset * 18, 0.07, 'triangle', 0.14, this.sfxGain, 0, 190);
    }

    // Soft studio button click
    playClick() {
      this._playTone(540, 0.045, 'sine', 0.1, this.sfxGain, 0, 420);
    }

    // Mechanical target digit roll tick
    playReelTick() {
      this._playNoise(0.022, 2400, 0.14, this.sfxGain);
      this._playTone(760, 0.025, 'square', 0.04, this.sfxGain);
    }

    // Target locked chord
    playTargetLock() {
      this._playTone(392.0, 0.22, 'triangle', 0.18, this.sfxGain, 0);
      this._playTone(523.25, 0.3, 'triangle', 0.2, this.sfxGain, 0.07);
    }

    // Classic broadcast clock cadence beat (called once per second while clock runs)
    playClockBeat(secondsElapsed, totalDuration) {
      if (!this.init()) return;
      const remaining = Math.max(0, totalDuration - secondsElapsed);
      const isFinal5 = remaining <= 5 && remaining > 0;
      const isEven = secondsElapsed % 2 === 0;

      // Mechanical clock tick-tock
      this._playNoise(0.028, isEven ? 2200 : 1750, isFinal5 ? 0.24 : 0.15, this.clockGain);
      this._playTone(isEven ? 920 : 740, 0.032, 'triangle', isFinal5 ? 0.12 : 0.07, this.clockGain);

      // Rhythmic broadcast electric-marimba studio motif (4-bar harmonic pulse)
      // Inspired by television game-show tension pacing
      const motif = [
        261.63, 329.63, 392.00, 329.63,
        293.66, 349.23, 440.00, 349.23,
        246.94, 293.66, 392.00, 329.63,
        261.63, 329.63, 392.00, 493.88
      ];
      const note = motif[secondsElapsed % motif.length];
      this._playTone(note, 0.22, 'sine', isFinal5 ? 0.14 : 0.09, this.clockGain, 0.01);

      // Warm sub-bass pulse on even beats
      if (isEven) {
        const bass = (Math.floor(secondsElapsed / 4) % 2 === 0) ? 130.81 : 146.83;
        this._playTone(bass, 0.34, 'triangle', 0.085, this.clockGain, 0.0);
      }

      // Final 5-second broadcast tension crescendo
      if (isFinal5) {
        const step = 5 - remaining; // 0..4
        const tensionFreq = 440 * Math.pow(2, (step * 2) / 12);
        this._playTone(tensionFreq, 0.18, 'triangle', 0.13, this.clockGain, 0.02);
        // Half-beat secondary tick
        this._playNoise(0.02, 2600, 0.14, this.clockGain, 0.5);
        this._playTone(tensionFreq * 1.25, 0.12, 'sine', 0.08, this.clockGain, 0.5);
      }
    }

    // End-of-round classic studio resolution gong
    playTimeUp() {
      this._playTone(261.63, 0.95, 'triangle', 0.22, this.clockGain, 0);
      this._playTone(329.63, 0.95, 'triangle', 0.18, this.clockGain, 0.03);
      this._playTone(392.00, 1.05, 'sine', 0.2, this.clockGain, 0.06);
      this._playTone(523.25, 1.15, 'triangle', 0.18, this.clockGain, 0.09);
      this._playNoise(0.18, 900, 0.16, this.clockGain, 0);
    }

    // Conundrum dramatic buzzer
    playBuzzer() {
      this._playTone(185, 0.38, 'sawtooth', 0.2, this.sfxGain, 0);
      this._playTone(277.18, 0.38, 'square', 0.13, this.sfxGain, 0);
      this._playTone(370, 0.32, 'triangle', 0.14, this.sfxGain, 0.04);
    }

    // Positive validation chime
    playSuccess() {
      this._playTone(523.25, 0.16, 'triangle', 0.16, this.sfxGain, 0);
      this._playTone(659.25, 0.18, 'triangle', 0.18, this.sfxGain, 0.09);
      this._playTone(783.99, 0.34, 'triangle', 0.2, this.sfxGain, 0.18);
    }

    // Invalid word / illegal arithmetic buzz
    playError() {
      this._playTone(170, 0.22, 'sawtooth', 0.14, this.sfxGain, 0, 130);
      this._playTone(145, 0.24, 'triangle', 0.14, this.sfxGain, 0.08, 110);
    }

    // 9-letter word / Exact numbers / Match Victory fanfare!
    playFanfare() {
      const notes = [
        [523.25, 0.00, 0.16],
        [659.25, 0.11, 0.16],
        [783.99, 0.22, 0.18],
        [1046.5, 0.35, 0.65]
      ];
      notes.forEach(([f, d, dur]) => {
        this._playTone(f, dur, 'triangle', 0.2, this.sfxGain, d);
        this._playTone(f * 0.5, dur, 'sine', 0.11, this.sfxGain, d);
      });
    }
  }

  CD.audio = new StudioAudio();
})(window);
