/* ==========================================================================
   COUNTDOWN — STUDIO AUDIO ENGINE
   Combines:
   1. Start-page Theme Tune (audio/Countdown.mp3)
   2. Countdown Clock Video Audio (YouTube IFrame API: 2JVwo3D72cc)
   3. Procedural Web Audio API SFX & fallback clock synthesizer
   ========================================================================== */
(function (global) {
  'use strict';
  const CD = (global.CD = global.CD || {});

  const STORAGE_KEY = 'countdown_audio_settings_v1';
  const THEME_SRC = 'audio/Countdown.mp3';
  const CLOCK_YT_VIDEO_ID = '2JVwo3D72cc';

  class StudioAudio {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.clockGain = null;
      this.sfxGain = null;
      this.settings = this._loadSettings();

      // Start-page HTML5 theme tune
      this.themeAudio = null;
      this.themeDesired = false;
      this.themePlaying = false;
      this._gestureArmed = false;
      this._fadeTimer = null;
      this.onThemeStateChange = null;

      // YouTube IFrame API clock audio
      this.ytPlayer = null;
      this.ytReady = false;
      this.ytFailed = false;
      this.ytClockActive = false;
      this._ytPendingPlay = false;
      this._ytGraceUntil = 0;
    }

    _loadSettings() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          return Object.assign(
            { master: 0.75, clock: 0.8, sfx: 0.85, muted: false },
            JSON.parse(raw)
          );
        }
      } catch (_) {}
      return { master: 0.75, clock: 0.8, sfx: 0.85, muted: false };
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
      const m = this.settings.muted ? 0 : this.settings.master;

      if (this.ctx) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.setTargetAtTime(m, now, 0.015);
        this.clockGain.gain.setTargetAtTime(this.settings.clock, now, 0.015);
        this.sfxGain.gain.setTargetAtTime(this.settings.sfx, now, 0.015);
      }

      if (this.themeAudio) {
        this.themeAudio.muted = this.settings.muted;
        this.themeAudio.volume = Math.max(0, Math.min(1, m * 0.9));
      }

      if (this.ytPlayer && this.ytReady) {
        try {
          if (this.settings.muted || m <= 0.001) {
            this.ytPlayer.mute();
          } else {
            this.ytPlayer.unMute();
            this.ytPlayer.setVolume(Math.round(Math.max(0, Math.min(1, m * this.settings.clock)) * 100));
          }
        } catch (_) {}
      }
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

    /* ----------------------------------------------------------------------
       START-PAGE THEME TUNE (audio/Countdown.mp3)
       ---------------------------------------------------------------------- */
    _ensureThemeAudio() {
      if (this.themeAudio) return this.themeAudio;
      const existing = typeof document !== 'undefined' ? document.getElementById('theme-audio-el') : null;
      const el = existing || new Audio(THEME_SRC);
      el.loop = true;
      el.preload = 'auto';
      el.addEventListener('play', () => {
        this.themePlaying = true;
        if (this.onThemeStateChange) this.onThemeStateChange(true, false);
      });
      el.addEventListener('pause', () => {
        this.themePlaying = false;
        if (this.onThemeStateChange) this.onThemeStateChange(false, false);
      });
      this.themeAudio = el;
      this._applyGains();
      return el;
    }

    playTheme() {
      if (this._fadeTimer) {
        clearInterval(this._fadeTimer);
        this._fadeTimer = null;
      }
      this.themeDesired = true;
      const el = this._ensureThemeAudio();
      this._applyGains();

      if (!el.paused) {
        this.themePlaying = true;
        if (this.onThemeStateChange) this.onThemeStateChange(true, false);
        return;
      }

      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          this.themePlaying = true;
          if (this.onThemeStateChange) this.onThemeStateChange(true, false);
        }).catch(() => {
          // Browser blocked autoplay before user gesture; arm clean unlock
          this._armThemeAutoplayUnlock();
          if (this.onThemeStateChange) this.onThemeStateChange(false, true);
        });
      }
    }

    _armThemeAutoplayUnlock() {
      if (this._gestureArmed) return;
      this._gestureArmed = true;
      const unlock = (e) => {
        // Ignore direct clicks on theme toggle or Go Live so we never race their own handlers
        if (e && e.target && e.target.closest) {
          if (e.target.closest('#btn-theme-toggle') || e.target.closest('#btn-start-show')) {
            return;
          }
        }
        this._gestureArmed = false;
        document.removeEventListener('click', unlock, true);
        document.removeEventListener('keydown', unlock, true);
        if (this.themeDesired && this.themeAudio && this.themeAudio.paused) {
          this.themeAudio.play().catch(() => {});
        }
      };
      document.addEventListener('click', unlock, true);
      document.addEventListener('keydown', unlock, true);
    }

    stopTheme() {
      if (this._fadeTimer) {
        clearInterval(this._fadeTimer);
        this._fadeTimer = null;
      }
      this.themeDesired = false;
      if (this.themeAudio) {
        try {
          this.themeAudio.pause();
          this.themeAudio.currentTime = 0;
        } catch (_) {}
      }
      this.themePlaying = false;
      this._applyGains();
      if (this.onThemeStateChange) this.onThemeStateChange(false, false);
    }

    fadeOutTheme(durationMs = 360) {
      if (!this.themeAudio || this.themeAudio.paused) {
        this.stopTheme();
        return;
      }
      if (this._fadeTimer) clearInterval(this._fadeTimer);
      this.themeDesired = false;
      const startVol = this.themeAudio.volume;
      const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this._fadeTimer = setInterval(() => {
        if (!this.themeAudio) {
          clearInterval(this._fadeTimer);
          this._fadeTimer = null;
          return;
        }
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const frac = Math.max(0, 1 - (now - startTime) / durationMs);
        this.themeAudio.volume = startVol * frac;
        if (frac <= 0) {
          clearInterval(this._fadeTimer);
          this._fadeTimer = null;
          this.stopTheme();
        }
      }, 25);
    }

    toggleTheme() {
      if (this.themeAudio && !this.themeAudio.paused) {
        this.stopTheme();
        return false;
      }
      this.playTheme();
      return true;
    }

    /* ----------------------------------------------------------------------
       YOUTUBE IFRAME API CLOCK AUDIO (https://www.youtube.com/watch?v=2JVwo3D72cc)
       ---------------------------------------------------------------------- */
    initYouTubeClock() {
      if (this.ytPlayer || this.ytFailed) return;
      if (typeof document === 'undefined') return;

      const createPlayer = () => {
        if (this.ytPlayer || !global.YT || !global.YT.Player) return;
        const container = document.getElementById('yt-clock-player');
        if (!container) return;

        try {
          this.ytPlayer = new global.YT.Player('yt-clock-player', {
            height: '200',
            width: '200',
            videoId: CLOCK_YT_VIDEO_ID,
            host: 'https://www.youtube.com',
            playerVars: {
              autoplay: 0,
              controls: 0,
              disablekb: 1,
              fs: 0,
              modestbranding: 1,
              rel: 0,
              playsinline: 1,
              origin: global.location && global.location.origin && global.location.origin.startsWith('http')
                ? global.location.origin
                : undefined
            },
            events: {
              onReady: () => {
                this.ytReady = true;
                this._applyGains();
                if (this._ytPendingPlay) {
                  this._ytPendingPlay = false;
                  this.startClockAudio();
                }
              },
              onStateChange: (ev) => {
                // If timer is longer than video (e.g., 45s/60s) and video ended while still running, loop it
                if (ev && ev.data === 0 && this.ytClockActive) {
                  try {
                    this.ytPlayer.seekTo(0, true);
                    this.ytPlayer.playVideo();
                  } catch (_) {}
                }
              },
              onError: () => {
                this.ytFailed = true;
                this.ytClockActive = false;
              }
            }
          });
        } catch (_) {
          this.ytFailed = true;
        }
      };

      if (global.YT && global.YT.Player) {
        createPlayer();
        return;
      }

      const prevReady = global.onYouTubeIframeAPIReady;
      global.onYouTubeIframeAPIReady = () => {
        if (typeof prevReady === 'function') prevReady();
        createPlayer();
      };

      if (!document.getElementById('yt-iframe-api-script')) {
        const tag = document.createElement('script');
        tag.id = 'yt-iframe-api-script';
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = () => {
          this.ytFailed = true;
        };
        document.head.appendChild(tag);
      }
    }

    startClockAudio() {
      this.ytClockActive = true;
      if (this.ytFailed) return false;
      this._ytGraceUntil = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 1600;
      if (!this.ytReady || !this.ytPlayer) {
        this._ytPendingPlay = true;
        return false;
      }
      try {
        this._applyGains();
        this.ytPlayer.seekTo(0, true);
        this.ytPlayer.playVideo();
        return true;
      } catch (_) {
        return false;
      }
    }

    pauseClockAudio() {
      this._ytPendingPlay = false;
      if (this.ytPlayer && this.ytReady) {
        try {
          this.ytPlayer.pauseVideo();
        } catch (_) {}
      }
    }

    resumeClockAudio() {
      if (!this.ytClockActive) return;
      this._ytGraceUntil = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 1200;
      if (this.ytPlayer && this.ytReady && !this.ytFailed) {
        try {
          this._applyGains();
          this.ytPlayer.playVideo();
        } catch (_) {}
      }
    }

    stopClockAudio() {
      this.ytClockActive = false;
      this._ytPendingPlay = false;
      this._ytGraceUntil = 0;
      if (this.ytPlayer && this.ytReady) {
        try {
          this.ytPlayer.pauseVideo();
          this.ytPlayer.seekTo(0, true);
        } catch (_) {}
      }
    }

    isClockVideoPlaying() {
      if (!this.ytPlayer || !this.ytReady || this.ytFailed || !this.ytClockActive) {
        return false;
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now < this._ytGraceUntil) {
        return true;
      }
      try {
        // YT.PlayerState: PLAYING = 1, BUFFERING = 3
        const st = this.ytPlayer.getPlayerState();
        return st === 1 || st === 3;
      } catch (_) {
        return false;
      }
    }

    /* ----------------------------------------------------------------------
       PROCEDURAL WEB AUDIO SFX & FALLBACK CLOCK SYNTHESIZER
       ---------------------------------------------------------------------- */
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

    playTileFlip(pitchOffset = 0) {
      this._playNoise(0.055, 1650 + pitchOffset * 60, 0.24, this.sfxGain);
      this._playTone(320 + pitchOffset * 18, 0.07, 'triangle', 0.14, this.sfxGain, 0, 190);
    }

    playClick() {
      this._playTone(540, 0.045, 'sine', 0.1, this.sfxGain, 0, 420);
    }

    playReelTick() {
      this._playNoise(0.022, 2400, 0.14, this.sfxGain);
      this._playTone(760, 0.025, 'square', 0.04, this.sfxGain);
    }

    playTargetLock() {
      this._playTone(392.0, 0.22, 'triangle', 0.18, this.sfxGain, 0);
      this._playTone(523.25, 0.3, 'triangle', 0.2, this.sfxGain, 0.07);
    }

    // Fallback synthesized clock cadence (used automatically only if YouTube clock audio is offline/unavailable)
    playClockBeat(secondsElapsed, totalDuration) {
      if (this.isClockVideoPlaying()) return;
      if (!this.init()) return;
      const remaining = Math.max(0, totalDuration - secondsElapsed);
      const isFinal5 = remaining <= 5 && remaining > 0;
      const isEven = secondsElapsed % 2 === 0;

      this._playNoise(0.028, isEven ? 2200 : 1750, isFinal5 ? 0.24 : 0.15, this.clockGain);
      this._playTone(isEven ? 920 : 740, 0.032, 'triangle', isFinal5 ? 0.12 : 0.07, this.clockGain);

      const motif = [
        261.63, 329.63, 392.00, 329.63,
        293.66, 349.23, 440.00, 349.23,
        246.94, 293.66, 392.00, 329.63,
        261.63, 329.63, 392.00, 493.88
      ];
      const note = motif[secondsElapsed % motif.length];
      this._playTone(note, 0.22, 'sine', isFinal5 ? 0.14 : 0.09, this.clockGain, 0.01);

      if (isEven) {
        const bass = (Math.floor(secondsElapsed / 4) % 2 === 0) ? 130.81 : 146.83;
        this._playTone(bass, 0.34, 'triangle', 0.085, this.clockGain, 0.0);
      }

      if (isFinal5) {
        const step = 5 - remaining;
        const tensionFreq = 440 * Math.pow(2, (step * 2) / 12);
        this._playTone(tensionFreq, 0.18, 'triangle', 0.13, this.clockGain, 0.02);
        this._playNoise(0.02, 2600, 0.14, this.clockGain, 0.5);
        this._playTone(tensionFreq * 1.25, 0.12, 'sine', 0.08, this.clockGain, 0.5);
      }
    }

    playTimeUp() {
      this._playTone(261.63, 0.95, 'triangle', 0.22, this.clockGain, 0);
      this._playTone(329.63, 0.95, 'triangle', 0.18, this.clockGain, 0.03);
      this._playTone(392.00, 1.05, 'sine', 0.2, this.clockGain, 0.06);
      this._playTone(523.25, 1.15, 'triangle', 0.18, this.clockGain, 0.09);
      this._playNoise(0.18, 900, 0.16, this.clockGain, 0);
    }

    playBuzzer() {
      this._playTone(185, 0.38, 'sawtooth', 0.2, this.sfxGain, 0);
      this._playTone(277.18, 0.38, 'square', 0.13, this.sfxGain, 0);
      this._playTone(370, 0.32, 'triangle', 0.14, this.sfxGain, 0.04);
    }

    playSuccess() {
      this._playTone(523.25, 0.16, 'triangle', 0.16, this.sfxGain, 0);
      this._playTone(659.25, 0.18, 'triangle', 0.18, this.sfxGain, 0.09);
      this._playTone(783.99, 0.34, 'triangle', 0.2, this.sfxGain, 0.18);
    }

    playError() {
      this._playTone(170, 0.22, 'sawtooth', 0.14, this.sfxGain, 0, 130);
      this._playTone(145, 0.24, 'triangle', 0.14, this.sfxGain, 0.08, 110);
    }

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
