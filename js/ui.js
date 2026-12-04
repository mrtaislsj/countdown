/* ==========================================================================
   COUNTDOWN — STUDIO CLOCK CONTROLLER, CONFETTI FX, STATS & UI HELPERS
   ========================================================================== */
(function (global) {
  'use strict';
  const CD = (global.CD = global.CD || {});

  const STATS_KEY = 'countdown_octochamp_stats_v1';

  /* ------------------------------------------------------------------------
     1. ICONIC 30-SECOND SVG CLOCK ENGINE (60FPS SWEEP + SOUND SYNC)
     ------------------------------------------------------------------------ */
  class CountdownClock {
    constructor() {
      this.duration = 30; // seconds (0 = untimed)
      this.elapsed = 0;
      this.running = false;
      this.rafId = null;
      this.lastTimestamp = null;
      this.lastSecondTicked = -1;
      this.onTick = null;
      this.onComplete = null;

      this.stageEl = null;
      this.handEl = null;
      this.wedgeEl = null;
      this.arcEl = null;
      this.digitalEl = null;
      this.stateEl = null;
      this.arcCircumference = 2 * Math.PI * 96;
    }

    bindElements() {
      this.stageEl = document.getElementById('clock-stage');
      this.handEl = document.getElementById('clock-hand-group');
      this.wedgeEl = document.getElementById('clock-sweep-wedge');
      this.arcEl = document.getElementById('clock-progress-arc');
      this.digitalEl = document.getElementById('clock-digital');
      this.stateEl = document.getElementById('clock-state-label');

      if (this.arcEl) {
        this.arcEl.style.strokeDasharray = `${this.arcCircumference}`;
        this.arcEl.style.strokeDashoffset = `${this.arcCircumference}`;
      }
      this._buildDialTicks();
      this.render(0);
    }

    _buildDialTicks() {
      const container = document.getElementById('clock-ticks-layer');
      if (!container || container.childElementCount > 0) return;
      const NS = 'http://www.w3.org/2000/svg';
      const cx = 120;
      const cy = 120;

      // 60 dial ticks (like the iconic 60-tick half-face clock where 30s sweeps 180° —
      // here we sweep the full 360° or authentic 180° half-sweep! Let's do the authentic
      // full-face 30-second sweep with 30 crisp pips and bold 5-second numerals 5..30
      // so players immediately read exact seconds left at a glance!)
      for (let i = 0; i < 60; i++) {
        const angleDeg = i * 6 - 90;
        const rad = (angleDeg * Math.PI) / 180;
        const isMajor = i % 10 === 0; // every 5 seconds on a 30s dial (60 ticks = half-second pips!)
        const isSecond = i % 2 === 0;
        const isDanger = i >= 50; // final 5 seconds

        const rOuter = 94;
        const rInner = isMajor ? 81 : isSecond ? 86 : 90;

        const line = document.createElementNS(NS, 'line');
        line.setAttribute('x1', (cx + Math.cos(rad) * rInner).toFixed(2));
        line.setAttribute('y1', (cy + Math.sin(rad) * rInner).toFixed(2));
        line.setAttribute('x2', (cx + Math.cos(rad) * rOuter).toFixed(2));
        line.setAttribute('y2', (cy + Math.sin(rad) * rOuter).toFixed(2));

        let cls = 'clock-tick-minor';
        if (isMajor) cls = isDanger ? 'clock-tick-major clock-tick-danger' : 'clock-tick-major';
        line.setAttribute('class', cls);
        container.appendChild(line);

        if (isMajor) {
          const secVal = i === 0 ? 30 : i / 2;
          const rNum = 68;
          const txt = document.createElementNS(NS, 'text');
          txt.setAttribute('x', (cx + Math.cos(rad) * rNum).toFixed(2));
          txt.setAttribute('y', (cy + Math.sin(rad) * rNum).toFixed(2));
          txt.setAttribute('class', 'clock-num');
          txt.textContent = String(secVal);
          container.appendChild(txt);
        }
      }
    }

    reset(durationSeconds = 30, stateText = 'STANDING BY') {
      this.stop();
      this.duration = durationSeconds;
      this.elapsed = 0;
      this.lastSecondTicked = -1;
      if (this.stageEl) {
        this.stageEl.classList.remove('running', 'warning', 'expired', 'buzzed');
      }
      if (this.stateEl) this.stateEl.textContent = stateText;
      this.render(0);
    }

    start(durationSeconds, { onTick, onComplete } = {}) {
      this.stop();
      this.duration = durationSeconds;
      this.elapsed = 0;
      this.lastSecondTicked = -1;
      this.onTick = onTick || null;
      this.onComplete = onComplete || null;

      if (this.stageEl) {
        this.stageEl.classList.remove('warning', 'expired', 'buzzed');
        this.stageEl.classList.add('running');
      }

      if (this.duration === 0) {
        if (this.stateEl) this.stateEl.textContent = 'UNTIMED PRACTICE';
        if (this.digitalEl) this.digitalEl.textContent = '∞';
        return;
      }

      if (this.stateEl) this.stateEl.textContent = 'CLOCK RUNNING';
      this.running = true;
      this.lastTimestamp = performance.now();
      CD.audio.startClockAudio();
      this._loop(this.lastTimestamp);
    }

    resume() {
      if (this.running || this.duration === 0 || this.elapsed >= this.duration) return;
      if (this.stageEl) {
        this.stageEl.classList.remove('buzzed');
        this.stageEl.classList.add('running');
      }
      if (this.stateEl) this.stateEl.textContent = 'CLOCK RUNNING';
      this.running = true;
      this.lastTimestamp = performance.now();
      CD.audio.resumeClockAudio();
      this._loop(this.lastTimestamp);
    }

    pause(label = 'PAUSED', isBuzz = false) {
      this.running = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      CD.audio.pauseClockAudio();
      if (this.stageEl) {
        this.stageEl.classList.remove('running');
        if (isBuzz) this.stageEl.classList.add('buzzed');
      }
      if (this.stateEl) this.stateEl.textContent = label;
    }

    stop() {
      this.running = false;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
      CD.audio.stopClockAudio();
    }

    _loop(now) {
      if (!this.running) return;
      const dt = Math.min(0.15, (now - this.lastTimestamp) / 1000);
      this.lastTimestamp = now;
      this.elapsed += dt;

      const wholeSec = Math.floor(this.elapsed);
      if (wholeSec > this.lastSecondTicked && wholeSec < this.duration) {
        this.lastSecondTicked = wholeSec;
        CD.audio.playClockBeat(wholeSec, this.duration);
      }

      if (this.elapsed >= this.duration) {
        this.elapsed = this.duration;
        this.running = false;
        this.render(this.elapsed);
        const wasVideo = CD.audio.isClockVideoPlaying();
        CD.audio.stopClockAudio();
        if (this.stageEl) {
          this.stageEl.classList.remove('running', 'warning');
          this.stageEl.classList.add('expired');
        }
        if (this.stateEl) this.stateEl.textContent = 'TIME UP';
        if (!wasVideo) CD.audio.playTimeUp();
        if (this.onComplete) this.onComplete();
        return;
      }

      this.render(this.elapsed);
      if (this.onTick) this.onTick(this.elapsed, this.duration - this.elapsed);
      this.rafId = requestAnimationFrame((ts) => this._loop(ts));
    }

    render(elapsedSec) {
      if (!this.handEl) return;
      const dur = this.duration > 0 ? this.duration : 30;
      const frac = Math.max(0, Math.min(1, elapsedSec / dur));
      const deg = frac * 360;

      // Rotate sweeping hand
      this.handEl.style.transform = `rotate(${deg.toFixed(2)}deg)`;

      // Update outer progress arc
      if (this.arcEl) {
        const offset = this.arcCircumference * (1 - frac);
        this.arcEl.style.strokeDashoffset = `${offset.toFixed(2)}`;
      }

      // Update filled clock sweep wedge path
      if (this.wedgeEl) {
        if (frac <= 0.001) {
          this.wedgeEl.setAttribute('d', '');
        } else if (frac >= 0.999) {
          this.wedgeEl.setAttribute('d', 'M 120 26 A 94 94 0 1 1 119.99 26 Z');
        } else {
          const rad = ((deg - 90) * Math.PI) / 180;
          const x = 120 + Math.cos(rad) * 94;
          const y = 120 + Math.sin(rad) * 94;
          const largeArc = deg > 180 ? 1 : 0;
          this.wedgeEl.setAttribute(
            'd',
            `M 120 120 L 120 26 A 94 94 0 ${largeArc} 1 ${x.toFixed(2)} ${y.toFixed(2)} Z`
          );
        }
      }

      // Digital countdown readout
      if (this.digitalEl) {
        if (this.duration === 0) {
          this.digitalEl.textContent = '∞';
        } else {
          const rem = Math.max(0, this.duration - elapsedSec);
          this.digitalEl.textContent = rem < 10 ? rem.toFixed(1) + 's' : Math.ceil(rem) + 's';
        }
      }

      // Final 5-second warning visual state
      if (this.stageEl && this.running && this.duration > 0) {
        const rem = this.duration - elapsedSec;
        if (rem <= 5 && rem > 0) {
          this.stageEl.classList.add('warning');
          if (this.stateEl) this.stateEl.textContent = 'FINAL 5 SECONDS';
        } else {
          this.stageEl.classList.remove('warning');
        }
      }
    }
  }

  /* ------------------------------------------------------------------------
     2. BROADCAST CONFETTI & SPOTLIGHT PARTICLE ENGINE
     ------------------------------------------------------------------------ */
  class ConfettiFX {
    constructor() {
      this.canvas = null;
      this.ctx = null;
      this.particles = [];
      this.running = false;
    }

    init() {
      this.canvas = document.getElementById('fx-canvas');
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');
      this._resize();
      global.addEventListener('resize', () => this._resize());
    }

    _resize() {
      if (!this.canvas) return;
      this.canvas.width = global.innerWidth;
      this.canvas.height = global.innerHeight;
    }

    burst(count = 110, intensity = 1) {
      if (!this.canvas) this.init();
      if (!this.ctx) return;

      const palette = ['#f5d682', '#d4a843', '#4a89e8', '#ffffff', '#2eb872', '#7cb3ff'];
      const w = this.canvas.width;
      const h = this.canvas.height;

      for (let i = 0; i < count; i++) {
        const fromLeft = i % 2 === 0;
        this.particles.push({
          x: fromLeft ? w * 0.12 : w * 0.88,
          y: h * 0.45,
          vx: (fromLeft ? 1 : -1) * (4 + Math.random() * 11 * intensity),
          vy: -(7 + Math.random() * 12 * intensity),
          size: 5 + Math.random() * 7,
          color: palette[Math.floor(Math.random() * palette.length)],
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.25,
          alpha: 1,
          decay: 0.006 + Math.random() * 0.007
        });
      }

      const spot = document.querySelector('.studio-spotlight');
      if (spot) {
        spot.classList.add('celebrate');
        setTimeout(() => spot.classList.remove('celebrate'), 3600);
      }

      if (!this.running) {
        this.running = true;
        this._animate();
      }
    }

    _animate() {
      if (!this.ctx) return;
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.28; // gravity
        p.vx *= 0.99;
        p.rot += p.vrot;
        p.alpha -= p.decay;

        if (p.alpha <= 0 || p.y > this.canvas.height + 40) {
          this.particles.splice(i, 1);
          continue;
        }

        this.ctx.save();
        this.ctx.globalAlpha = Math.max(0, p.alpha);
        this.ctx.translate(p.x, p.y);
        this.ctx.rotate(p.rot);
        this.ctx.fillStyle = p.color;
        this.ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        this.ctx.restore();
      }

      if (this.particles.length > 0) {
        requestAnimationFrame(() => this._animate());
      } else {
        this.running = false;
      }
    }
  }

  /* ------------------------------------------------------------------------
     3. OCTOCHAMP CAREER STATS & HALL OF FAME (LOCALSTORAGE)
     ------------------------------------------------------------------------ */
  class CareerStats {
    constructor() {
      this.data = this._load();
    }

    _default() {
      return {
        matchesPlayed: 0,
        matchesWon: 0,
        winStreak: 0,
        bestStreak: 0,
        octochampsEarned: 0,
        highScore: 0,
        totalScore: 0,
        exactNumbers: 0,
        nineLetterWords: [],
        longestWord: '',
        conundrumsSolved: 0,
        fastestConundrum: null
      };
    }

    _load() {
      try {
        const raw = localStorage.getItem(STATS_KEY);
        if (raw) return Object.assign(this._default(), JSON.parse(raw));
      } catch (_) {}
      return this._default();
    }

    _save() {
      try {
        localStorage.setItem(STATS_KEY, JSON.stringify(this.data));
      } catch (_) {}
    }

    recordWord(word) {
      if (!word) return;
      const w = word.toUpperCase();
      if (w.length > this.data.longestWord.length) {
        this.data.longestWord = w;
      }
      if (w.length === 9 && !this.data.nineLetterWords.includes(w)) {
        this.data.nineLetterWords.unshift(w);
        if (this.data.nineLetterWords.length > 20) this.data.nineLetterWords.pop();
      }
      this._save();
    }

    recordExactNumber() {
      this.data.exactNumbers++;
      this._save();
    }

    recordConundrum(elapsedSec) {
      this.data.conundrumsSolved++;
      if (
        elapsedSec !== null &&
        elapsedSec !== undefined &&
        (this.data.fastestConundrum === null || elapsedSec < this.data.fastestConundrum)
      ) {
        this.data.fastestConundrum = Number(elapsedSec.toFixed(1));
      }
      this._save();
    }

    recordMatch({ score, won, againstAI }) {
      this.data.matchesPlayed++;
      this.data.totalScore += score;
      if (score > this.data.highScore) this.data.highScore = score;
      if (againstAI) {
        if (won) {
          this.data.matchesWon++;
          this.data.winStreak++;
          if (this.data.winStreak > this.data.bestStreak) {
            this.data.bestStreak = this.data.winStreak;
          }
          if (this.data.winStreak === 8) {
            this.data.octochampsEarned++;
          }
        } else {
          this.data.winStreak = 0;
        }
      }
      this._save();
    }

    resetAll() {
      this.data = this._default();
      this._save();
    }
  }

  /* ------------------------------------------------------------------------
     4. STUDIO UI HELPERS (TOASTS, FEED, SCORE ANIMATION)
     ------------------------------------------------------------------------ */
  let toastTimer = null;

  function showToast(message, variant = 'default') {
    const el = document.getElementById('studio-toast');
    if (!el) return;
    el.textContent = message;
    el.className = 'studio-toast show';
    if (variant === 'error') el.classList.add('error');
    if (variant === 'gold') el.classList.add('gold');

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.classList.remove('show');
    }, 2600);
  }

  function pushFeed(speaker, htmlText, tone = 'default') {
    const feed = document.getElementById('corner-feed');
    if (!feed) return;
    const entry = document.createElement('div');
    entry.className = `feed-entry anim-fade-in ${tone !== 'default' ? tone : ''}`;
    entry.innerHTML = `<div class="feed-speaker">${speaker}</div><div>${htmlText}</div>`;
    feed.prepend(entry);

    while (feed.children.length > 22) {
      feed.removeChild(feed.lastChild);
    }
  }

  function clearFeed() {
    const feed = document.getElementById('corner-feed');
    if (feed) feed.innerHTML = '';
  }

  function bumpScoreEl(el) {
    if (!el) return;
    el.classList.remove('anim-score-bump');
    void el.offsetWidth;
    el.classList.add('anim-score-bump');
  }

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  function renderStatsModal() {
    const d = CD.stats.data;
    const avg = d.matchesPlayed ? Math.round(d.totalScore / d.matchesPlayed) : 0;
    const octoProgress = Math.min(8, d.winStreak % 8 === 0 && d.winStreak > 0 ? 8 : d.winStreak % 8);

    const grid = document.getElementById('stats-summary-grid');
    if (grid) {
      grid.innerHTML = `
        <div class="stat-tile"><div class="stat-val">${d.matchesPlayed}</div><div class="stat-lbl">Matches Played</div></div>
        <div class="stat-tile"><div class="stat-val">${d.highScore}</div><div class="stat-lbl">High Score</div></div>
        <div class="stat-tile"><div class="stat-val">${d.exactNumbers}</div><div class="stat-lbl">Exact Numbers</div></div>
        <div class="stat-tile"><div class="stat-val">${d.fastestConundrum !== null ? d.fastestConundrum + 's' : '—'}</div><div class="stat-lbl">Fastest Buzz</div></div>
        <div class="stat-tile"><div class="stat-val">${d.matchesWon}</div><div class="stat-lbl">AI Victories</div></div>
        <div class="stat-tile"><div class="stat-val">${avg}</div><div class="stat-lbl">Avg Score</div></div>
        <div class="stat-tile"><div class="stat-val">${d.conundrumsSolved}</div><div class="stat-lbl">Conundrums</div></div>
        <div class="stat-tile"><div class="stat-val">${d.octochampsEarned}</div><div class="stat-lbl">Octochamps</div></div>
      `;
    }

    const octoSlots = document.getElementById('octochamp-slots');
    const octoStatus = document.getElementById('octochamp-status-text');
    if (octoSlots) {
      let html = '';
      for (let i = 1; i <= 8; i++) {
        const won = i <= octoProgress;
        html += `<div class="octo-slot ${won ? 'won' : ''}">${won ? '★' : i}</div>`;
      }
      octoSlots.innerHTML = html;
    }
    if (octoStatus) {
      octoStatus.textContent = d.winStreak >= 8
        ? `Octochamp Crown Achieved! Active streak: ${d.winStreak} wins.`
        : `Active AI Win Streak: ${d.winStreak} / 8 wins needed for Octochamp status (Best: ${d.bestStreak}).`;
    }

    const hallEl = document.getElementById('hall-of-fame-words');
    if (hallEl) {
      if (d.nineLetterWords.length === 0) {
        hallEl.innerHTML = `<span class="text-muted">No 9-letter words spotted yet. Longest word so far: <strong>${d.longestWord || 'None'}</strong></span>`;
      } else {
        hallEl.innerHTML = d.nineLetterWords
          .map((w) => `<span class="word-chip len-9">${w}</span>`)
          .join('');
      }
    }
  }

  CD.clock = new CountdownClock();
  CD.fx = new ConfettiFX();
  CD.stats = new CareerStats();
  CD.ui = {
    showToast,
    pushFeed,
    clearFeed,
    bumpScoreEl,
    openModal,
    closeModal,
    renderStatsModal
  };
})(window);
