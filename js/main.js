/* ==========================================================================
   COUNTDOWN — MAIN STATE MACHINE, MATCH FLOW & INTERACTIVE CONTROLLERS
   ========================================================================== */
(function (global) {
  'use strict';
  const CD = (global.CD = global.CD || {});

  // Authentic UK TV 15-round format (10 Letters, 4 Numbers, 1 Conundrum)
  const SCHEDULES = {
    full: ['L', 'L', 'N', 'L', 'L', 'N', 'L', 'L', 'N', 'L', 'L', 'L', 'L', 'N', 'C'],
    quick: ['L', 'L', 'N', 'L', 'N', 'C']
  };

  const state = {
    // Match configuration
    config: {
      format: 'full',       // 'full' | 'quick' | 'practice'
      practiceType: 'letters', // 'letters' | 'numbers' | 'conundrum'
      mode: 'ai',           // 'ai' | 'solo' | 'p2'
      aiLevel: 'club',      // 'casual' | 'club' | 'octochamp'
      timerSeconds: 30,     // 30 | 45 | 60 | 0
      p1Name: 'Challenger',
      p2Name: 'Champion'
    },

    // Active match progress
    schedule: [],
    roundIndex: 0,
    roundType: 'L',         // 'L' | 'N' | 'C'
    phase: 'lobby',         // 'lobby' | 'pick' | 'play' | 'declare_2p' | 'buzz_entry' | 'review' | 'gameover'
    scores: { p1: 0, p2: 0 },
    history: [],

    // Round engines
    letters: new CD.LettersRound(),
    numbers: new CD.NumbersRound(),
    conundrum: new CD.ConundrumEngine(),
    ai: new CD.AIChallenger('club'),

    // Per-round interactive state
    p1Word: '',
    p2Word: '',
    p1Declared: false,
    p2Declared: false,
    p1NumOverride: null,
    p2NumOverride: null,
    twoPlayerTurn: 'p1',    // used during 2P hidden declaration
    paused: false,
    pickingLock: false,
    aiBuzzAtSec: null,
    buzzCountdownTimer: null,
    buzzCountdownLeft: 8,
    highlightedWordIndices: []
  };

  /* ------------------------------------------------------------------------
     INITIALIZATION
     ------------------------------------------------------------------------ */
  function bootstrap() {
    // Compile Trie dictionary
    CD.dictionary.init(CD.RAW_WORDS);
    const badge = document.getElementById('dict-word-count');
    if (badge) badge.textContent = `${CD.dictionary.count.toLocaleString()} WORDS`;

    // Bind clock & confetti canvas
    CD.clock.bindElements();
    CD.fx.init();

    // Initialize YouTube clock audio & start-page theme tune
    CD.audio.initYouTubeClock();
    const themeBtn = document.getElementById('btn-theme-toggle');
    const themeBar = document.getElementById('lobby-theme-bar');
    const themeStatus = document.getElementById('theme-bar-status');
    const introSplash = document.getElementById('intro-splash');

    CD.audio.onThemeStateChange = (playing, blocked) => {
      if (themeBar) themeBar.classList.toggle('playing', !!playing);
      if (themeStatus) {
        themeStatus.textContent = playing
          ? 'Countdown Studio Theme · Now Playing'
          : blocked
            ? 'Countdown Studio Theme · Click Play to Start'
            : 'Countdown Studio Theme · Paused';
      }
      if (!themeBtn) return;
      if (playing) {
        themeBtn.textContent = '❚❚ Pause Theme';
        themeBtn.classList.add('btn-gold');
        themeBtn.classList.remove('btn-ghost');
      } else {
        themeBtn.textContent = '♫ Play Theme';
        themeBtn.classList.remove('btn-gold');
        themeBtn.classList.add('btn-ghost');
      }
    };

    if (themeBtn) {
      themeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        CD.audio.init();
        CD.audio.toggleTheme();
      });
    }

    const enterStudio = () => {
      if (!introSplash || introSplash.classList.contains('dismissed')) return;
      introSplash.classList.add('dismissed');
      CD.audio.init();
      CD.audio.playTheme();
    };

    if (introSplash) {
      introSplash.addEventListener('click', enterStudio);
      document.addEventListener('keydown', (e) => {
        if (!introSplash.classList.contains('dismissed') && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          enterStudio();
        }
      });
    }

    // Also attempt immediate playback on load (plays right away where browser permits)
    CD.audio.playTheme();

    // Wire up header, modals, lobby controls, and global keyboard shortcuts
    bindStaticControls();
    bindLobbyControls();
    bindMixerControls();
    bindKeyboardShortcuts();

    // Sync initial lobby visuals
    syncLobbySelections();
    CD.ui.pushFeed(
      'Studio Host',
      `Welcome to <strong>Countdown</strong>! Dictionary Corner is loaded with <strong>${CD.dictionary.count.toLocaleString()}</strong> English words and <strong>${CD.CONUNDRUMS.length}</strong> verified Conundrums.`,
      'gold'
    );
  }

  /* ------------------------------------------------------------------------
     STATIC HEADER, MODAL & MIXER CONTROLS
     ------------------------------------------------------------------------ */
  function bindStaticControls() {
    const openLobby = () => {
      CD.audio.playClick();
      CD.ui.openModal('modal-lobby');
      if (!CD.clock.running) {
        CD.audio.playTheme();
      }
    };

    document.getElementById('brand-home-btn').addEventListener('click', openLobby);
    document.getElementById('btn-open-lobby').addEventListener('click', openLobby);

    document.getElementById('btn-open-stats').addEventListener('click', () => {
      CD.audio.playClick();
      CD.ui.renderStatsModal();
      CD.ui.openModal('modal-stats');
    });

    document.getElementById('btn-open-mixer').addEventListener('click', () => {
      CD.audio.playClick();
      CD.ui.openModal('modal-mixer');
    });

    document.getElementById('btn-open-rules').addEventListener('click', () => {
      CD.audio.playClick();
      CD.ui.openModal('modal-rules');
    });

    document.getElementById('btn-mute-quick').addEventListener('click', () => {
      const muted = CD.audio.toggleMute();
      const lbl = document.getElementById('mute-btn-label');
      if (lbl) lbl.textContent = muted ? 'Muted' : 'Sound';
      document.getElementById('btn-mute-quick').classList.toggle('active', muted);
    });

    document.getElementById('btn-reset-stats').addEventListener('click', () => {
      if (confirm('Reset all Octochamp career statistics and 9-letter Hall of Fame?')) {
        CD.stats.resetAll();
        CD.ui.renderStatsModal();
        CD.ui.showToast('Career statistics reset.');
      }
    });

    document.getElementById('btn-summary-lobby').addEventListener('click', () => {
      CD.audio.playClick();
      CD.ui.closeModal('modal-summary');
      CD.ui.openModal('modal-lobby');
    });

    document.getElementById('btn-summary-rematch').addEventListener('click', () => {
      CD.audio.playClick();
      CD.ui.closeModal('modal-summary');
      startNewMatch();
    });

    // Clock quick buttons
    document.getElementById('btn-clock-pause').addEventListener('click', togglePauseClock);
    document.getElementById('btn-clock-finish').addEventListener('click', finishRoundEarly);

    // Generic modal close triggers
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        CD.audio.playClick();
        CD.ui.closeModal(btn.getAttribute('data-close-modal'));
      });
    });

    // Click outside dialog closes non-lobby modals
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop && !(backdrop.id === 'modal-lobby' && state.phase === 'lobby')) {
          backdrop.classList.remove('open');
        }
      });
    });
  }

  function bindMixerControls() {
    const m = document.getElementById('vol-master');
    const c = document.getElementById('vol-clock');
    const s = document.getElementById('vol-sfx');

    m.value = CD.audio.settings.master;
    c.value = CD.audio.settings.clock;
    s.value = CD.audio.settings.sfx;

    if (CD.audio.settings.muted) {
      document.getElementById('mute-btn-label').textContent = 'Muted';
      document.getElementById('btn-mute-quick').classList.add('active');
    }

    m.addEventListener('input', () => CD.audio.updateSettings({ master: parseFloat(m.value), muted: false }));
    c.addEventListener('input', () => CD.audio.updateSettings({ clock: parseFloat(c.value) }));
    s.addEventListener('input', () => CD.audio.updateSettings({ sfx: parseFloat(s.value) }));

    document.getElementById('btn-test-audio').addEventListener('click', () => {
      CD.audio.playFanfare();
    });
  }

  function bindLobbyControls() {
    function wireOptionGrid(containerId, attr, onSelect) {
      const grid = document.getElementById(containerId);
      if (!grid) return;
      grid.querySelectorAll('.option-card').forEach((card) => {
        card.addEventListener('click', () => {
          CD.audio.playClick();
          grid.querySelectorAll('.option-card').forEach((c) => c.classList.remove('selected'));
          card.classList.add('selected');
          onSelect(card.getAttribute(attr));
        });
      });
    }

    wireOptionGrid('setup-format-grid', 'data-format', (val) => {
      state.config.format = val;
      syncLobbySelections();
    });

    wireOptionGrid('setup-practice-grid', 'data-practice', (val) => {
      state.config.practiceType = val;
    });

    wireOptionGrid('setup-mode-grid', 'data-mode', (val) => {
      state.config.mode = val;
      syncLobbySelections();
    });

    wireOptionGrid('setup-ai-grid', 'data-ai', (val) => {
      state.config.aiLevel = val;
    });

    wireOptionGrid('setup-timer-grid', 'data-timer', (val) => {
      state.config.timerSeconds = parseInt(val, 10);
    });

    document.getElementById('btn-start-show').addEventListener('click', () => {
      CD.audio.init();
      CD.audio.playTargetLock();
      const p1In = document.getElementById('input-p1-name').value.trim();
      const p2In = document.getElementById('input-p2-name').value.trim();
      state.config.p1Name = p1In || 'Challenger';
      state.config.p2Name = p2In || 'Champion';
      CD.ui.closeModal('modal-lobby');
      startNewMatch();
    });
  }

  function syncLobbySelections() {
    const practiceSec = document.getElementById('practice-type-section');
    const aiSec = document.getElementById('ai-tier-section');
    const p2Wrap = document.getElementById('p2-name-wrap');

    practiceSec.classList.toggle('hidden', state.config.format !== 'practice');
    aiSec.classList.toggle('hidden', state.config.mode !== 'ai');
    p2Wrap.classList.toggle('hidden', state.config.mode !== 'p2');
  }

  /* ------------------------------------------------------------------------
     MATCH LIFECYCLE
     ------------------------------------------------------------------------ */
  function startNewMatch() {
    CD.audio.fadeOutTheme(350);
    CD.clock.stop();
    clearBuzzTimer();
    state.scores = { p1: 0, p2: 0 };
    state.history = [];
    state.roundIndex = 0;
    state.ai.setLevel(state.config.aiLevel);

    if (state.config.format === 'full') {
      state.schedule = SCHEDULES.full.slice();
    } else if (state.config.format === 'quick') {
      state.schedule = SCHEDULES.quick.slice();
    } else {
      const code = state.config.practiceType === 'numbers'
        ? 'N'
        : state.config.practiceType === 'conundrum'
          ? 'C'
          : 'L';
      state.schedule = [code];
    }

    CD.ui.clearFeed();
    const oppDesc = state.config.mode === 'ai'
      ? `against <strong>${state.ai.name}</strong> (${state.ai.title})`
      : state.config.mode === 'p2'
        ? `vs <strong>${state.config.p2Name}</strong>`
        : 'in <strong>Solo Studio</strong> mode';

    CD.ui.pushFeed(
      'Studio Host',
      `Lights up! Welcome <strong>${state.config.p1Name}</strong> ${oppDesc}. Good luck!`,
      'gold'
    );

    updateScoreboardHeader();
    beginRound();
  }

  function getOpponentName() {
    if (state.config.mode === 'ai') return state.ai.name;
    if (state.config.mode === 'p2') return state.config.p2Name;
    return 'Clock';
  }

  function updateScoreboardHeader(bumpP1 = false, bumpP2 = false) {
    const p1Name = document.getElementById('p1-name-display');
    const p1Role = document.getElementById('p1-role-display');
    const p1Score = document.getElementById('p1-score-display');
    const p2Card = document.getElementById('score-card-p2');
    const p2Name = document.getElementById('p2-name-display');
    const p2Role = document.getElementById('p2-role-display');
    const p2Score = document.getElementById('p2-score-display');

    p1Name.textContent = state.config.p1Name;
    p1Role.textContent = state.config.mode === 'solo' ? 'Solo Contestant' : 'Player 1';
    p1Score.textContent = state.scores.p1;
    if (bumpP1) CD.ui.bumpScoreEl(p1Score);

    if (state.config.mode === 'solo') {
      p2Card.classList.add('hidden');
    } else {
      p2Card.classList.remove('hidden');
      p2Name.textContent = getOpponentName();
      p2Role.textContent = state.config.mode === 'ai' ? state.ai.title : 'Player 2';
      p2Score.textContent = state.scores.p2;
      if (bumpP2) CD.ui.bumpScoreEl(p2Score);
    }

    // Round label & pips
    const roundLbl = document.getElementById('header-round-label');
    const pipsEl = document.getElementById('header-round-pips');
    const rTypeName = state.roundType === 'L' ? 'LETTERS' : state.roundType === 'N' ? 'NUMBERS' : 'CONUNDRUM';

    if (state.config.format === 'practice') {
      roundLbl.textContent = `DRILL #${state.roundIndex + 1} · ${rTypeName}`;
      pipsEl.innerHTML = '';
    } else {
      roundLbl.textContent = `ROUND ${state.roundIndex + 1} OF ${state.schedule.length} · ${rTypeName}`;
      pipsEl.innerHTML = state.schedule
        .map((code, idx) => {
          const clsType = code === 'L' ? 'letters' : code === 'N' ? 'numbers' : 'conundrum';
          const clsState = idx < state.roundIndex ? 'done' : idx === state.roundIndex ? 'current' : '';
          return `<span class="round-pip ${clsType} ${clsState}" title="Round ${idx + 1}"></span>`;
        })
        .join('');
    }
  }

  function setClockActionVisibility(showPause, showFinish) {
    document.getElementById('btn-clock-pause').classList.toggle('hidden', !showPause);
    document.getElementById('btn-clock-finish').classList.toggle('hidden', !showFinish);
    document.getElementById('btn-clock-pause').textContent = 'Pause';
  }

  function setChyron(message, keysHtml) {
    const msgEl = document.getElementById('chyron-message');
    const keysEl = document.getElementById('chyron-keys');
    if (msgEl) msgEl.textContent = message;
    if (keysEl && keysHtml !== undefined) keysEl.innerHTML = keysHtml;
  }

  function beginRound() {
    CD.clock.stop();
    clearBuzzTimer();
    state.paused = false;
    state.pickingLock = false;
    state.p1Word = '';
    state.p2Word = '';
    state.p1Declared = false;
    state.p2Declared = false;
    state.p1NumOverride = null;
    state.p2NumOverride = null;
    state.highlightedWordIndices = [];

    if (state.config.format === 'practice') {
      state.roundType = state.config.practiceType === 'numbers'
        ? 'N'
        : state.config.practiceType === 'conundrum'
          ? 'C'
          : 'L';
    } else {
      state.roundType = state.schedule[state.roundIndex];
    }

    updateScoreboardHeader();
    CD.clock.reset(state.config.timerSeconds, 'STANDING BY');
    setClockActionVisibility(false, false);

    const targetRow = document.getElementById('numbers-target-row');
    targetRow.classList.toggle('hidden', state.roundType !== 'N');

    if (state.roundType === 'L') {
      startLettersPickPhase();
    } else if (state.roundType === 'N') {
      startNumbersPickPhase();
    } else {
      startConundrumPhase();
    }
  }

  /* ========================================================================
     LETTERS ROUND FLOW
     ======================================================================== */
  function startLettersPickPhase() {
    state.phase = 'pick';
    state.letters.reset();
    updateStageBanner('LETTERS', '', 'Select Your 9 Letters', '0 / 9 tiles placed');
    renderLettersBoard(false);
    renderLettersPickerDesk();
    setChyron(
      'Choose Vowels and Consonants to fill all 9 slots (minimum 3 vowels, 4 consonants).',
      '<span class="kbd-hint"><kbd>V</kbd> Vowel</span><span class="kbd-hint"><kbd>C</kbd> Consonant</span><span class="kbd-hint"><kbd>1-3</kbd> Quick Pick</span>'
    );
  }

  function renderLettersBoard(interactive = false) {
    const rail = document.getElementById('tile-rail');
    rail.innerHTML = '';

    // Compute which board indices are currently consumed by p1Word (during active typing)
    const usedIndices = new Set();
    if (interactive && state.phase === 'play' && state.config.mode !== 'p2') {
      const upper = state.p1Word.toUpperCase();
      for (let c = 0; c < upper.length; c++) {
        for (let i = 0; i < state.letters.tiles.length; i++) {
          if (!usedIndices.has(i) && state.letters.tiles[i].letter === upper[c]) {
            usedIndices.add(i);
            break;
          }
        }
      }
    }

    for (let i = 0; i < 9; i++) {
      const tile = state.letters.tiles[i];
      const slot = document.createElement('div');
      slot.className = 'tile-slot';

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'tile-card';
      card.dataset.index = String(i);

      if (tile) {
        card.classList.add('flipped');
        if (interactive) card.classList.add('interactive');
        if (usedIndices.has(i)) card.classList.add('used');
        if (state.highlightedWordIndices.includes(i)) card.classList.add('highlight-word');
      }

      card.innerHTML = `
        <span class="tile-face tile-back"></span>
        <span class="tile-face tile-front">${tile ? tile.letter : ''}</span>
      `;

      if (interactive && tile) {
        card.addEventListener('click', () => handleLetterTileClick(i, tile.letter, usedIndices.has(i)));
      }

      slot.appendChild(card);
      rail.appendChild(slot);
    }
  }

  function flipTileAt(index, letter) {
    const card = document.querySelector(`#tile-rail .tile-card[data-index="${index}"]`);
    if (!card) return;
    const front = card.querySelector('.tile-front');
    if (front) front.textContent = letter;
    // Trigger CSS 3D flip
    requestAnimationFrame(() => {
      card.classList.add('flipped');
    });
    CD.audio.playTileFlip(index * 0.5);
  }

  function renderLettersPickerDesk() {
    const desk = document.getElementById('action-desk');
    const canV = state.letters.canPickVowel();
    const canC = state.letters.canPickConsonant();
    const vCount = state.letters.vowelsPicked;
    const cCount = state.letters.consonantsPicked;

    document.getElementById('phase-status-pill').textContent = `${state.letters.tiles.length} / 9 tiles placed`;

    desk.innerHTML = `
      <div class="picker-bar">
        <div class="picker-main-btns">
          <button class="btn btn-primary picker-big-btn" id="btn-pick-vowel" ${canV ? '' : 'disabled'}>
            Vowel <span style="opacity:0.7;font-size:0.85rem;">(V)</span>
          </button>
          <button class="btn btn-gold picker-big-btn" id="btn-pick-consonant" ${canC ? '' : 'disabled'}>
            Consonant <span style="opacity:0.75;font-size:0.85rem;">(C)</span>
          </button>
        </div>

        <div class="picker-meta">
          <span class="constraint-chip ${vCount >= 3 ? 'met' : ''}">Vowels: ${vCount} (min 3)</span>
          <span class="constraint-chip ${cCount >= 4 ? 'met' : ''}">Consonants: ${cCount} (min 4)</span>
        </div>

        <div class="quick-pick-row">
          <span class="text-muted" style="font-size:0.78rem;">Quick Fill:</span>
          <button class="btn btn-ghost btn-sm" id="btn-qp-3v">3 Vowels / 6 Consonants</button>
          <button class="btn btn-ghost btn-sm" id="btn-qp-4v">4 Vowels / 5 Consonants</button>
          <button class="btn btn-ghost btn-sm" id="btn-qp-5v">5 Vowels / 4 Consonants</button>
        </div>
      </div>
    `;

    document.getElementById('btn-pick-vowel').addEventListener('click', () => handlePickLetter('V'));
    document.getElementById('btn-pick-consonant').addEventListener('click', () => handlePickLetter('C'));
    document.getElementById('btn-qp-3v').addEventListener('click', () => handleQuickFillLetters(3));
    document.getElementById('btn-qp-4v').addEventListener('click', () => handleQuickFillLetters(4));
    document.getElementById('btn-qp-5v').addEventListener('click', () => handleQuickFillLetters(5));
  }

  function handlePickLetter(kind) {
    if (state.phase !== 'pick' || state.pickingLock) return;
    const idx = state.letters.tiles.length;
    const tile = kind === 'V' ? state.letters.pickVowel() : state.letters.pickConsonant();
    if (!tile) return;

    flipTileAt(idx, tile.letter);

    if (state.letters.isComplete) {
      state.pickingLock = true;
      document.getElementById('phase-status-pill').textContent = '9 / 9 tiles placed';
      setTimeout(() => startLettersPlayPhase(), 420);
    } else {
      renderLettersPickerDesk();
    }
  }

  function handleQuickFillLetters(targetVowels) {
    if (state.phase !== 'pick' || state.pickingLock) return;
    state.pickingLock = true;
    const startIdx = state.letters.tiles.length;
    const added = state.letters.autoFill(targetVowels);

    added.forEach((tile, offset) => {
      setTimeout(() => {
        flipTileAt(startIdx + offset, tile.letter);
        document.getElementById('phase-status-pill').textContent = `${startIdx + offset + 1} / 9 tiles placed`;
      }, offset * 110);
    });

    setTimeout(() => {
      startLettersPlayPhase();
    }, added.length * 110 + 380);
  }

  function startLettersPlayPhase() {
    state.phase = 'play';
    state.pickingLock = false;
    state.p1Word = '';
    state.p2Word = '';
    updateStageBanner('LETTERS', '', 'Find the Longest Word!', `${state.config.timerSeconds || '∞'}s on the clock`);
    renderLettersBoard(state.config.mode !== 'p2');
    renderLettersPlayDesk();

    setClockActionVisibility(state.config.timerSeconds > 0, true);
    setChyron(
      state.config.mode === 'p2'
        ? 'Both players think silently during the 30-second clock! Declarations happen when time expires.'
        : 'Click letter tiles or type directly on your keyboard. Press Enter to declare early.',
      '<span class="kbd-hint"><kbd>A-Z</kbd> Type</span><span class="kbd-hint"><kbd>Backspace</kbd> Undo</span><span class="kbd-hint"><kbd>Enter</kbd> Declare</span>'
    );

    CD.clock.start(state.config.timerSeconds, {
      onComplete: () => onLettersClockEnd()
    });
  }

  function renderLettersPlayDesk() {
    const desk = document.getElementById('action-desk');

    if (state.config.mode === 'p2') {
      desk.innerHTML = `
        <div class="word-builder-box" style="text-align: center; padding: 14px 10px;">
          <p style="margin: 0; font-size: 0.98rem; color: var(--text-secondary);">
            <strong>2-Player Mode:</strong> Both contestants spot their best word while the clock runs!
            When the clock finishes (or both are ready), each player will declare their word in turn.
          </p>
          <div style="margin-top: 12px; display: flex; justify-content: center; gap: 10px;">
            <button class="btn btn-gold btn-lg" id="btn-2p-ready-declare">Both Ready — Declare Words</button>
          </div>
        </div>
      `;
      document.getElementById('btn-2p-ready-declare').addEventListener('click', () => {
        CD.clock.stop();
        onLettersClockEnd();
      });
      return;
    }

    const rack = state.letters.getLetters();
    const canForm = !state.p1Word || CD.dictionary.canFormFromRack(state.p1Word, rack);
    const len = state.p1Word.length;
    const lenClass = !canForm ? 'invalid' : len === 9 ? 'nine' : '';

    desk.innerHTML = `
      <div class="word-builder-box">
        <div class="word-input-stage">
          <input
            type="text"
            id="letters-word-input"
            class="word-input-field"
            value="${state.p1Word}"
            placeholder="TYPE OR CLICK LETTERS…"
            maxlength="9"
            autocomplete="off"
            spellcheck="false"
          />
          <div class="word-len-counter ${lenClass}" id="word-len-counter">
            ${!canForm ? 'INVALID LETTERS' : len === 9 ? '9 LETTERS · 18 PTS!' : `${len} ${len === 1 ? 'LETTER' : 'LETTERS'}`}
          </div>
        </div>

        <div class="builder-toolbar">
          <div class="builder-left-tools">
            <button class="btn btn-ghost btn-sm" id="btn-word-backspace">Backspace</button>
            <button class="btn btn-ghost btn-sm" id="btn-word-clear">Clear</button>
            <button class="btn btn-ghost btn-sm" id="btn-rack-shuffle">Shuffle Display</button>
          </div>
          <div class="builder-right-tools">
            <button class="btn btn-gold" id="btn-declare-word">Declare &amp; Stop Clock</button>
          </div>
        </div>
      </div>
    `;

    const input = document.getElementById('letters-word-input');
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);

    input.addEventListener('input', () => {
      const cleaned = input.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 9);
      state.p1Word = cleaned;
      input.value = cleaned;
      updateLettersWordFeedback();
      renderLettersBoard(true);
    });

    document.getElementById('btn-word-backspace').addEventListener('click', () => {
      CD.audio.playClick();
      state.p1Word = state.p1Word.slice(0, -1);
      syncWordInputAndBoard();
    });

    document.getElementById('btn-word-clear').addEventListener('click', () => {
      CD.audio.playClick();
      state.p1Word = '';
      syncWordInputAndBoard();
    });

    document.getElementById('btn-rack-shuffle').addEventListener('click', () => {
      CD.audio.playTileFlip(2);
      // Shuffle visual order of rack tiles
      const t = state.letters.tiles;
      for (let i = t.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [t[i], t[j]] = [t[j], t[i]];
      }
      renderLettersBoard(true);
    });

    document.getElementById('btn-declare-word').addEventListener('click', () => {
      CD.audio.playClick();
      CD.clock.stop();
      onLettersClockEnd();
    });
  }

  function handleLetterTileClick(index, letter, isAlreadyUsed) {
    if (state.phase !== 'play' || state.config.mode === 'p2') return;
    if (isAlreadyUsed) {
      // Remove last occurrence of this letter from p1Word
      const pos = state.p1Word.lastIndexOf(letter);
      if (pos !== -1) {
        state.p1Word = state.p1Word.slice(0, pos) + state.p1Word.slice(pos + 1);
        CD.audio.playClick();
        syncWordInputAndBoard();
      }
      return;
    }
    if (state.p1Word.length >= 9) return;
    state.p1Word += letter;
    CD.audio.playTileFlip(1);
    syncWordInputAndBoard();
  }

  function syncWordInputAndBoard() {
    const input = document.getElementById('letters-word-input');
    if (input) {
      input.value = state.p1Word;
      input.focus();
    }
    updateLettersWordFeedback();
    renderLettersBoard(true);
  }

  function updateLettersWordFeedback() {
    const counter = document.getElementById('word-len-counter');
    if (!counter) return;
    const rack = state.letters.getLetters();
    const canForm = !state.p1Word || CD.dictionary.canFormFromRack(state.p1Word, rack);
    const len = state.p1Word.length;
    counter.className = 'word-len-counter';
    if (!canForm) {
      counter.classList.add('invalid');
      counter.textContent = 'INVALID LETTERS';
    } else if (len === 9) {
      counter.classList.add('nine');
      counter.textContent = '9 LETTERS · 18 PTS!';
    } else {
      counter.textContent = `${len} ${len === 1 ? 'LETTER' : 'LETTERS'}`;
    }
  }

  function onLettersClockEnd() {
    setClockActionVisibility(false, false);
    if (state.config.mode === 'p2') {
      state.phase = 'declare_2p';
      state.twoPlayerTurn = 'p1';
      renderTwoPlayerLettersDeclaration();
    } else {
      resolveLettersRound();
    }
  }

  function renderTwoPlayerLettersDeclaration() {
    const isP1 = state.twoPlayerTurn === 'p1';
    const playerName = isP1 ? state.config.p1Name : state.config.p2Name;
    updateStageBanner('LETTERS', '', `${playerName} — Declare Your Word`, 'Pass & Play Declaration');
    renderLettersBoard(false);

    const desk = document.getElementById('action-desk');
    desk.innerHTML = `
      <div class="word-builder-box">
        <div class="declaration-banner">
          <span><strong>${playerName}</strong>, enter your word privately (other player look away!).</span>
          <span class="text-muted">${isP1 ? 'Turn 1 of 2' : 'Turn 2 of 2'}</span>
        </div>
        <div class="word-input-stage">
          <input
            type="password"
            id="p2-declare-input"
            class="word-input-field"
            placeholder="ENTER WORD…"
            maxlength="9"
            autocomplete="off"
          />
          <button class="btn btn-ghost btn-sm" id="btn-toggle-peek">Peek</button>
        </div>
        <div style="display:flex; justify-content:flex-end;">
          <button class="btn btn-gold btn-lg" id="btn-lock-2p-word">
            ${isP1 ? 'Lock In & Pass to ' + state.config.p2Name : 'Lock In & Reveal Both!'}
          </button>
        </div>
      </div>
    `;

    const inp = document.getElementById('p2-declare-input');
    inp.focus();

    document.getElementById('btn-toggle-peek').addEventListener('click', () => {
      inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    const lockFn = () => {
      const val = inp.value.trim().toUpperCase().replace(/[^A-Z]/g, '');
      CD.audio.playClick();
      if (isP1) {
        state.p1Word = val;
        state.twoPlayerTurn = 'p2';
        renderTwoPlayerLettersDeclaration();
      } else {
        state.p2Word = val;
        resolveLettersRound();
      }
    };

    document.getElementById('btn-lock-2p-word').addEventListener('click', lockFn);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') lockFn();
    });
  }

  function resolveLettersRound() {
    state.phase = 'review';
    const rack = state.letters.getLetters();
    const solution = state.letters.solve();

    const res1 = CD.dictionary.validateDeclaration(state.p1Word, rack);
    let res2 = null;
    if (state.config.mode === 'ai') {
      res2 = state.ai.playLetters(solution);
    } else if (state.config.mode === 'p2') {
      res2 = CD.dictionary.validateDeclaration(state.p2Word, rack);
    }

    const outcome = CD.LettersRound.scoreHeadToHead(res1, res2, state.config.mode === 'solo');
    state.scores.p1 += outcome.p1Points;
    state.scores.p2 += outcome.p2Points;
    updateScoreboardHeader(outcome.p1Points > 0, outcome.p2Points > 0);

    // Career stats & SFX
    if (res1.valid) {
      CD.stats.recordWord(res1.word);
    }
    if (res1.valid && res1.word.length === 9) {
      CD.audio.playFanfare();
      CD.fx.burst(150, 1.15);
      CD.ui.showToast('SPECTACULAR 9-LETTER WORD! 18 POINTS!', 'gold');
    } else if (outcome.p1Points > 0) {
      CD.audio.playSuccess();
    } else if (!res1.valid && state.p1Word) {
      CD.audio.playError();
    }

    // Dictionary Corner commentary
    const bestWord = solution.topWords[0] || '—';
    const countMax = solution.byLength[solution.maxLen] ? solution.byLength[solution.maxLen].length : 0;
    CD.ui.pushFeed(
      'Dictionary Corner',
      `Best available: <strong>${bestWord}</strong> (${solution.maxLen} letters — ${countMax} ${solution.maxLen}-letter ${countMax === 1 ? 'word' : 'words'} out of ${solution.totalCount} total).`,
      solution.maxLen === 9 ? 'gold' : 'default'
    );
    if (state.config.mode === 'ai' && res2 && res2.valid) {
      CD.ui.pushFeed(state.ai.name, `Declared <strong>${res2.word}</strong> (${res2.word.length}). "${state.ai.getQuip()}"`, outcome.p2Points > 0 ? 'success' : 'default');
    }

    // Log round history
    state.history.push({
      roundNum: state.roundIndex + 1,
      type: 'Letters',
      board: rack.join(''),
      p1Ans: res1.word ? `${res1.word}${res1.valid ? '' : ' (✗)'}` : '—',
      p2Ans: state.config.mode === 'solo' ? '—' : (res2 && res2.word ? `${res2.word}${res2.valid ? '' : ' (✗)'}` : '—'),
      best: bestWord,
      p1Pts: outcome.p1Points,
      p2Pts: outcome.p2Points
    });

    updateStageBanner('LETTERS', '', 'Round Verification & Dictionary Corner', `Best Possible: ${solution.maxLen} Letters`);
    renderLettersBoard(false);
    renderLettersReviewDesk(res1, res2, outcome, solution);
  }

  function renderLettersReviewDesk(res1, res2, outcome, solution) {
    const desk = document.getElementById('action-desk');
    const isSolo = state.config.mode === 'solo';

    const p1Card = `
      <div class="review-card ${outcome.winner === 'p1' || outcome.winner === 'tie' ? 'winner' : ''}">
        <div class="review-card-top">
          <span>${state.config.p1Name}</span>
          <span class="${res1.valid ? 'text-success' : 'text-danger'}">${res1.valid ? `${res1.word.length} Letters · Valid` : res1.reason}</span>
        </div>
        <div class="review-answer">${res1.word || '—'}</div>
        <div class="review-points">+${outcome.p1Points} pts</div>
      </div>
    `;

    const p2Card = isSolo ? '' : `
      <div class="review-card ${outcome.winner === 'p2' || outcome.winner === 'tie' ? 'winner' : ''}">
        <div class="review-card-top">
          <span>${getOpponentName()}</span>
          <span class="${res2 && res2.valid ? 'text-success' : 'text-danger'}">${res2 && res2.valid ? `${res2.word.length} Letters · Valid` : (res2 ? res2.reason : 'No word')}</span>
        </div>
        <div class="review-answer">${res2 && res2.word ? res2.word : '—'}</div>
        <div class="review-points">+${outcome.p2Points} pts</div>
      </div>
    `;

    const chips = solution.topWords
      .map((w) => `<button type="button" class="word-chip ${w.length === 9 ? 'len-9' : ''}" data-hl-word="${w}">${w}<span class="chip-len">${w.length}</span></button>`)
      .join('');

    desk.innerHTML = `
      <div class="review-grid" style="${isSolo ? 'grid-template-columns: 1fr;' : ''}">
        ${p1Card}
        ${p2Card}
      </div>

      <div class="dict-corner-box">
        <div class="dict-corner-heading">
          <span>Dictionary Corner Highlights (Click a word to highlight tiles)</span>
          <span class="text-muted" style="font-size:0.75rem;">${solution.totalCount} total valid words</span>
        </div>
        <div class="word-chip-list">${chips || '<span class="text-muted">No valid words found.</span>'}</div>
      </div>

      <div style="display:flex; justify-content:flex-end;">
        <button class="btn btn-gold btn-lg" id="btn-next-round">${getNextRoundButtonLabel()}</button>
      </div>
    `;

    desk.querySelectorAll('[data-hl-word]').forEach((btn) => {
      btn.addEventListener('click', () => {
        CD.audio.playClick();
        highlightWordOnBoard(btn.getAttribute('data-hl-word'));
      });
    });

    document.getElementById('btn-next-round').addEventListener('click', advanceToNextRound);
    setChyron(
      'Click any Dictionary Corner word to highlight its tiles on the board, or press Enter for the next round.',
      '<span class="kbd-hint"><kbd>Enter</kbd> Next Round</span>'
    );
  }

  function highlightWordOnBoard(word) {
    const used = [];
    const upper = word.toUpperCase();
    for (let c = 0; c < upper.length; c++) {
      for (let i = 0; i < state.letters.tiles.length; i++) {
        if (!used.includes(i) && state.letters.tiles[i].letter === upper[c]) {
          used.push(i);
          break;
        }
      }
    }
    state.highlightedWordIndices = used;
    renderLettersBoard(false);
  }

  /* ========================================================================
     NUMBERS ROUND FLOW
     ======================================================================== */
  function startNumbersPickPhase() {
    state.phase = 'pick';
    state.numbers.reset();
    updateStageBanner('NUMBERS', 'numbers', 'Choose Your Numbers Mix', 'Select 0 to 4 Large Cards');
    resetTargetDisplay();
    renderNumbersBoard(false);
    renderNumbersPickerDesk();
    setChyron(
      'Select how many Large numbers (25, 50, 75, 100) you want on the board.',
      '<span class="kbd-hint"><kbd>0-4</kbd> Pick Large Count</span>'
    );
  }

  function resetTargetDisplay() {
    ['target-d0', 'target-d1', 'target-d2'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.textContent = '-';
    });
    const badge = document.getElementById('target-distance-badge');
    if (badge) {
      badge.className = 'target-distance-badge';
      badge.textContent = 'STAND BY';
    }
  }

  function renderNumbersPickerDesk() {
    const desk = document.getElementById('action-desk');
    const presets = [
      { large: 0, label: '0 Large', sub: '6 Small (1–10)' },
      { large: 1, label: '1 Large', sub: '5 Small · Classic' },
      { large: 2, label: '2 Large', sub: '4 Small · Popular' },
      { large: 3, label: '3 Large', sub: '3 Small · Big Math' },
      { large: 4, label: '4 Large', sub: '2 Small · All Top' }
    ];

    desk.innerHTML = `
      <div class="picker-bar">
        <div class="numbers-picker-grid">
          ${presets
            .map(
              (p) => `
              <button class="num-mix-btn" data-large="${p.large}">
                <span class="num-mix-big">${p.label}</span>
                <span class="num-mix-sub">${p.sub}</span>
              </button>`
            )
            .join('')}
        </div>
      </div>
    `;

    desk.querySelectorAll('.num-mix-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const count = parseInt(btn.getAttribute('data-large'), 10);
        handlePickNumbersMix(count);
      });
    });
  }

  function handlePickNumbersMix(largeCount) {
    if (state.phase !== 'pick' || state.pickingLock) return;
    state.pickingLock = true;
    const { tiles, target } = state.numbers.deal(largeCount);
    document.getElementById('phase-status-pill').textContent = `${largeCount} Large · ${6 - largeCount} Small`;

    // Render face-down slots then flip sequentially
    renderNumbersBoard(false, true);

    tiles.forEach((tile, idx) => {
      setTimeout(() => {
        const card = document.querySelector(`#tile-rail .tile-card[data-num-id="${tile.id}"]`);
        if (card) {
          card.classList.add('flipped');
          CD.audio.playTileFlip(idx * 0.6);
        }
      }, idx * 140);
    });

    // Mechanical target roll animation
    setTimeout(() => {
      animateTargetRoll(target, () => {
        startNumbersPlayPhase();
      });
    }, tiles.length * 140 + 180);
  }

  function animateTargetRoll(finalTarget, onDone) {
    const digits = String(finalTarget).padStart(3, '0').split('');
    const dEls = [
      document.getElementById('target-d0'),
      document.getElementById('target-d1'),
      document.getElementById('target-d2')
    ];

    let ticks = 0;
    const totalTicks = 16;
    const interval = setInterval(() => {
      ticks++;
      CD.audio.playReelTick();
      dEls.forEach((el, i) => {
        if (ticks > totalTicks - 3 + i) {
          el.textContent = digits[i];
        } else {
          el.textContent = String(Math.floor(Math.random() * 10));
        }
      });

      if (ticks >= totalTicks) {
        clearInterval(interval);
        dEls.forEach((el, i) => (el.textContent = digits[i]));
        CD.audio.playTargetLock();
        onDone();
      }
    }, 65);
  }

  function renderNumbersBoard(interactive = false, forceFaceDown = false) {
    const rail = document.getElementById('tile-rail');
    rail.innerHTML = '';

    const baseTiles = state.numbers.tiles.filter((t) => !t.isIntermediate);

    for (let i = 0; i < 6; i++) {
      const tile = baseTiles[i];
      const slot = document.createElement('div');
      slot.className = 'tile-slot number-slot';

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'tile-card';
      if (tile) {
        card.dataset.numId = String(tile.id);
        if (tile.isLarge) card.classList.add('large-num');
        if (!forceFaceDown) card.classList.add('flipped');
        if (interactive && !tile.used) card.classList.add('interactive');
        if (tile.used) card.classList.add('used');
        if (state.numbers.selectedFirstId === tile.id) card.classList.add('selected-num');
      }

      card.innerHTML = `
        <span class="tile-face tile-back"></span>
        <span class="tile-face tile-front">${tile ? tile.value : ''}</span>
      `;

      if (interactive && tile && !tile.used) {
        card.addEventListener('click', () => handleNumberTileSelect(tile.id));
      }

      slot.appendChild(card);
      rail.appendChild(slot);
    }
  }

  function startNumbersPlayPhase() {
    state.phase = 'play';
    state.pickingLock = false;
    updateStageBanner('NUMBERS', 'numbers', `Reach ${state.numbers.target}!`, 'Interactive Scratchpad Ready');
    renderNumbersBoard(true);
    renderNumbersScratchpad();
    updateTargetDistanceBadge();

    setClockActionVisibility(state.config.timerSeconds > 0, true);
    setChyron(
      'Click a number tile, pick an operator (+ − × ÷), then click a second number to build your calculation.',
      '<span class="kbd-hint"><kbd>+</kbd><kbd>-</kbd><kbd>*</kbd><kbd>/</kbd> Operator</span><span class="kbd-hint"><kbd>Z</kbd> Undo</span><span class="kbd-hint"><kbd>Enter</kbd> Lock In</span>'
    );

    CD.clock.start(state.config.timerSeconds, {
      onComplete: () => onNumbersClockEnd()
    });
  }

  function renderNumbersScratchpad() {
    const desk = document.getElementById('action-desk');
    const n = state.numbers;
    const intermediates = n.tiles.filter((t) => t.isIntermediate);
    const firstTile = n.selectedFirstId !== null ? n.getTileById(n.selectedFirstId) : null;
    const opSymMap = { '+': '+', '-': '−', '*': '×', '/': '÷' };

    let previewText = 'Select your first number…';
    if (firstTile && !n.selectedOp) {
      previewText = `${firstTile.value}  [ choose +, −, ×, or ÷ ]`;
    } else if (firstTile && n.selectedOp) {
      previewText = `${firstTile.value} ${opSymMap[n.selectedOp]}  [ choose second number ]`;
    }

    desk.innerHTML = `
      <div class="scratchpad-layout">
        <div class="scratch-controls">
          <div class="equation-preview">
            <span>${previewText}</span>
            <span class="text-muted" style="font-size:0.74rem;">Target: ${n.target}</span>
          </div>

          <div class="operator-row">
            <button class="op-btn ${n.selectedOp === '+' ? 'active' : ''}" data-op="+" ${firstTile ? '' : 'disabled'}>+</button>
            <button class="op-btn ${n.selectedOp === '-' ? 'active' : ''}" data-op="-" ${firstTile ? '' : 'disabled'}>−</button>
            <button class="op-btn ${n.selectedOp === '*' ? 'active' : ''}" data-op="*" ${firstTile ? '' : 'disabled'}>×</button>
            <button class="op-btn ${n.selectedOp === '/' ? 'active' : ''}" data-op="/" ${firstTile ? '' : 'disabled'}>÷</button>
          </div>

          <div>
            <div style="font-size:0.74rem; text-transform:uppercase; letter-spacing:0.1em; color:var(--text-muted); margin-bottom:6px;">
              Intermediate Result Tiles
            </div>
            <div class="intermediate-tray" id="intermediate-tray">
              ${
                intermediates.length === 0
                  ? '<span class="inter-placeholder">Calculated results appear here as gold tiles you can reuse.</span>'
                  : intermediates
                      .map(
                        (t) => `
                        <button
                          type="button"
                          class="inter-tile ${t.used ? 'used' : ''} ${n.selectedFirstId === t.id ? 'selected' : ''}"
                          data-inter-id="${t.id}"
                          ${t.used ? 'disabled' : ''}
                        >${t.value}</button>`
                      )
                      .join('')
              }
            </div>
          </div>

          <div class="builder-toolbar">
            <div class="builder-left-tools">
              <button class="btn btn-ghost btn-sm" id="btn-num-undo" ${n.steps.length ? '' : 'disabled'}>Undo Step (Z)</button>
              <button class="btn btn-ghost btn-sm" id="btn-num-reset" ${n.steps.length ? '' : 'disabled'}>Reset All</button>
            </div>
            <button class="btn btn-gold" id="btn-num-lock">Lock In Result</button>
          </div>
        </div>

        <div class="scratch-log">
          <div class="scratch-log-title">
            <span>Working Steps</span>
            <span>${n.steps.length} ${n.steps.length === 1 ? 'step' : 'steps'}</span>
          </div>
          <ol class="steps-list">
            ${
              n.steps.length === 0
                ? '<li style="color:var(--text-muted); font-size:0.82rem; padding:6px;">No calculations yet.</li>'
                : n.steps
                    .map(
                      (s, idx) => `<li class="step-item"><span>${idx + 1}. ${s.text}</span><span class="text-gold">${s.resultVal === n.target ? 'EXACT!' : ''}</span></li>`
                    )
                    .join('')
            }
          </ol>
        </div>
      </div>
    `;

    desk.querySelectorAll('[data-op]').forEach((btn) => {
      btn.addEventListener('click', () => handleOperatorSelect(btn.getAttribute('data-op')));
    });

    desk.querySelectorAll('[data-inter-id]').forEach((btn) => {
      btn.addEventListener('click', () => handleNumberTileSelect(parseInt(btn.getAttribute('data-inter-id'), 10)));
    });

    document.getElementById('btn-num-undo').addEventListener('click', () => {
      if (state.numbers.undoStep()) {
        CD.audio.playClick();
        renderNumbersBoard(true);
        renderNumbersScratchpad();
        updateTargetDistanceBadge();
      }
    });

    document.getElementById('btn-num-reset').addEventListener('click', () => {
      state.numbers.resetScratchpad();
      CD.audio.playClick();
      renderNumbersBoard(true);
      renderNumbersScratchpad();
      updateTargetDistanceBadge();
    });

    document.getElementById('btn-num-lock').addEventListener('click', () => {
      CD.audio.playClick();
      CD.clock.stop();
      onNumbersClockEnd();
    });
  }

  function handleNumberTileSelect(id) {
    if (state.phase !== 'play') return;
    const res = state.numbers.selectTile(id);
    if (res.status === 'error') {
      CD.audio.playError();
      CD.ui.showToast(res.error, 'error');
      return;
    }
    if (res.status === 'computed') {
      if (res.isExact) {
        CD.audio.playFanfare();
        CD.ui.showToast(`EXACT TARGET ${state.numbers.target} ACHIEVED!`, 'gold');
      } else {
        CD.audio.playTileFlip(2);
      }
    } else {
      CD.audio.playClick();
    }
    renderNumbersBoard(true);
    renderNumbersScratchpad();
    updateTargetDistanceBadge();
  }

  function handleOperatorSelect(op) {
    if (state.phase !== 'play') return;
    const res = state.numbers.selectOperator(op);
    if (res.status === 'need_first') {
      CD.ui.showToast('Select a number tile first!', 'error');
      return;
    }
    CD.audio.playClick();
    renderNumbersScratchpad();
  }

  function updateTargetDistanceBadge() {
    const badge = document.getElementById('target-distance-badge');
    if (!badge) return;
    const att = state.numbers.getBestAttempt();
    badge.className = 'target-distance-badge';
    if (!att || !att.hasWorked) {
      badge.textContent = 'NO RESULT';
      return;
    }
    if (att.distance === 0) {
      badge.classList.add('exact');
      badge.textContent = 'EXACT · 10 PTS';
    } else if (att.distance <= 5) {
      badge.classList.add('close');
      badge.textContent = `${att.distance} AWAY · 7 PTS`;
    } else if (att.distance <= 10) {
      badge.classList.add('close');
      badge.textContent = `${att.distance} AWAY · 5 PTS`;
    } else {
      badge.textContent = `${att.distance} AWAY`;
    }
  }

  function onNumbersClockEnd() {
    setClockActionVisibility(false, false);
    if (state.config.mode === 'p2') {
      state.phase = 'declare_2p';
      renderTwoPlayerNumbersDeclaration();
    } else {
      resolveNumbersRound();
    }
  }

  function renderTwoPlayerNumbersDeclaration() {
    const att1 = state.numbers.getBestAttempt();
    const defaultP1 = att1 && att1.hasWorked ? att1.value : '';
    updateStageBanner('NUMBERS', 'numbers', 'Declare Your Totals', `Target: ${state.numbers.target}`);
    renderNumbersBoard(false);

    const desk = document.getElementById('action-desk');
    desk.innerHTML = `
      <div class="word-builder-box">
        <div class="declaration-banner">
          <span>Enter each player's declared total for target <strong>${state.numbers.target}</strong>.</span>
        </div>
        <div class="input-row">
          <div>
            <label class="setup-label" for="num-decl-p1">${state.config.p1Name} Total</label>
            <input type="number" id="num-decl-p1" class="studio-input" value="${defaultP1}" placeholder="e.g. ${state.numbers.target}" />
          </div>
          <div>
            <label class="setup-label" for="num-decl-p2">${state.config.p2Name} Total</label>
            <input type="number" id="num-decl-p2" class="studio-input" placeholder="e.g. ${state.numbers.target}" />
          </div>
        </div>
        <div style="display:flex; justify-content:flex-end;">
          <button class="btn btn-gold btn-lg" id="btn-submit-2p-nums">Verify &amp; Show Optimal Solution</button>
        </div>
      </div>
    `;

    document.getElementById('btn-submit-2p-nums').addEventListener('click', () => {
      const v1 = parseInt(document.getElementById('num-decl-p1').value, 10);
      const v2 = parseInt(document.getElementById('num-decl-p2').value, 10);
      state.p1NumOverride = Number.isNaN(v1) ? null : v1;
      state.p2NumOverride = Number.isNaN(v2) ? null : v2;
      resolveNumbersRound();
    });
  }

  function resolveNumbersRound() {
    state.phase = 'review';
    const target = state.numbers.target;
    const solution = state.numbers.solve();

    let att1 = state.numbers.getBestAttempt();
    if (state.config.mode === 'p2') {
      const v1 = state.p1NumOverride;
      att1 = v1 !== null
        ? { value: v1, distance: Math.abs(v1 - target), points: CD.scoreNumberDistance(Math.abs(v1 - target)), steps: [], hasWorked: true }
        : { value: null, distance: Infinity, points: 0, steps: [], hasWorked: false };
    } else if (!att1 || !att1.hasWorked) {
      att1 = { value: null, distance: Infinity, points: 0, steps: [], hasWorked: false };
    }

    let att2 = null;
    if (state.config.mode === 'ai') {
      att2 = state.ai.playNumbers(solution, target);
    } else if (state.config.mode === 'p2') {
      const v2 = state.p2NumOverride;
      att2 = v2 !== null
        ? { value: v2, distance: Math.abs(v2 - target), points: CD.scoreNumberDistance(Math.abs(v2 - target)), steps: [], hasWorked: true }
        : { value: null, distance: Infinity, points: 0, steps: [], hasWorked: false };
    }

    const outcome = CD.NumbersRound.scoreHeadToHead(att1, att2, state.config.mode === 'solo');
    state.scores.p1 += outcome.p1Points;
    state.scores.p2 += outcome.p2Points;
    updateScoreboardHeader(outcome.p1Points > 0, outcome.p2Points > 0);

    if (att1.distance === 0) {
      CD.stats.recordExactNumber();
      CD.audio.playFanfare();
      CD.fx.burst(130, 1.1);
    } else if (outcome.p1Points > 0) {
      CD.audio.playSuccess();
    }

    CD.ui.pushFeed(
      'Numbers Desk',
      solution.exact
        ? `Target <strong>${target}</strong> is solvable <strong>EXACTLY</strong> in ${solution.steps.length} ${solution.steps.length === 1 ? 'step' : 'steps'}!`
        : `Closest mathematically possible to <strong>${target}</strong> is <strong>${solution.value}</strong> (${solution.distance} away).`,
      solution.exact ? 'gold' : 'default'
    );

    state.history.push({
      roundNum: state.roundIndex + 1,
      type: 'Numbers',
      board: `${state.numbers.getBaseNumbers().join(', ')} → ${target}`,
      p1Ans: att1.value !== null ? `${att1.value} (${att1.distance === 0 ? 'Exact' : att1.distance + ' off'})` : '—',
      p2Ans: state.config.mode === 'solo' ? '—' : (att2 && att2.value !== null ? `${att2.value} (${att2.distance === 0 ? 'Exact' : att2.distance + ' off'})` : '—'),
      best: solution.exact ? `${target} (Exact)` : `${solution.value} (${solution.distance} off)`,
      p1Pts: outcome.p1Points,
      p2Pts: outcome.p2Points
    });

    updateStageBanner('NUMBERS', 'numbers', 'Numbers Verification & Optimal Working', `Target: ${target}`);
    renderNumbersBoard(false);
    renderNumbersReviewDesk(att1, att2, outcome, solution);
  }

  function renderNumbersReviewDesk(att1, att2, outcome, solution) {
    const desk = document.getElementById('action-desk');
    const isSolo = state.config.mode === 'solo';

    const fmtDist = (att) => {
      if (!att || att.value === null) return 'No declaration';
      return att.distance === 0 ? 'EXACT!' : `${att.distance} away`;
    };

    const p1Card = `
      <div class="review-card ${outcome.winner === 'p1' || outcome.winner === 'tie' ? 'winner' : ''}">
        <div class="review-card-top">
          <span>${state.config.p1Name}</span>
          <span class="${att1.distance <= 10 ? 'text-success' : 'text-muted'}">${fmtDist(att1)}</span>
        </div>
        <div class="review-answer">${att1.value !== null ? att1.value : '—'}</div>
        <div class="review-points">+${outcome.p1Points} pts</div>
      </div>
    `;

    const p2Card = isSolo ? '' : `
      <div class="review-card ${outcome.winner === 'p2' || outcome.winner === 'tie' ? 'winner' : ''}">
        <div class="review-card-top">
          <span>${getOpponentName()}</span>
          <span class="${att2 && att2.distance <= 10 ? 'text-success' : 'text-muted'}">${fmtDist(att2)}</span>
        </div>
        <div class="review-answer">${att2 && att2.value !== null ? att2.value : '—'}</div>
        <div class="review-points">+${outcome.p2Points} pts</div>
      </div>
    `;

    const stepLines = solution.steps.length
      ? solution.steps.map((s) => `<div class="solver-step-line">${s}</div>`).join('')
      : `<div class="solver-step-line">Closest starting tile: ${solution.value}</div>`;

    desk.innerHTML = `
      <div class="review-grid" style="${isSolo ? 'grid-template-columns: 1fr;' : ''}">
        ${p1Card}
        ${p2Card}
      </div>

      <div class="dict-corner-box">
        <div class="dict-corner-heading">
          <span>Optimal Mathematical Solution (${solution.exact ? 'EXACT' : `${solution.distance} away`})</span>
          <span class="text-gold">${solution.value}</span>
        </div>
        <div class="solver-steps">${stepLines}</div>
      </div>

      <div style="display:flex; justify-content:flex-end;">
        <button class="btn btn-gold btn-lg" id="btn-next-round">${getNextRoundButtonLabel()}</button>
      </div>
    `;

    document.getElementById('btn-next-round').addEventListener('click', advanceToNextRound);
    setChyron(
      'Review the optimal mathematical solution, then press Enter to continue.',
      '<span class="kbd-hint"><kbd>Enter</kbd> Next Round</span>'
    );
  }

  /* ========================================================================
     CRUCIAL CONUNDRUM FLOW
     ======================================================================== */
  function startConundrumPhase() {
    state.phase = 'play';
    const item = state.conundrum.drawNext();
    const letters = state.conundrum.getBoardLetters();
    const splitIdx = state.conundrum.getSplitIndex();

    updateStageBanner('CONUNDRUM', 'conundrum', 'The Crucial Countdown Conundrum!', '10 Points · Buzz In To Solve');
    renderConundrumBoard(letters, splitIdx, true);

    // Plan AI conundrum buzz time if playing vs AI
    state.aiBuzzAtSec = state.config.mode === 'ai'
      ? state.ai.planConundrumBuzz(state.config.timerSeconds || 30)
      : null;

    // Flip all 9 cards in a dramatic broadcast wave
    letters.forEach((_, idx) => {
      setTimeout(() => {
        const card = document.querySelector(`#tile-rail .tile-card[data-index="${idx}"]`);
        if (card) {
          card.classList.add('flipped');
          CD.audio.playTileFlip(idx * 0.4);
        }
      }, idx * 75);
    });

    setTimeout(() => {
      renderConundrumBuzzerDesk();
      setClockActionVisibility(false, false);

      const keysHint = state.config.mode === 'p2'
        ? '<span class="kbd-hint"><kbd>A</kbd> P1 Buzz</span><span class="kbd-hint"><kbd>L</kbd> P2 Buzz</span>'
        : '<span class="kbd-hint"><kbd>Space</kbd> Buzz In!</span>';
      setChyron('Spot the single 9-letter word hidden in the anagram and buzz in!', keysHint);

      CD.clock.start(state.config.timerSeconds, {
        onTick: (elapsed) => {
          if (
            state.config.mode === 'ai' &&
            state.phase === 'play' &&
            state.aiBuzzAtSec !== null &&
            elapsed >= state.aiBuzzAtSec &&
            state.conundrum.canBuzz('p2')
          ) {
            triggerAIConundrumBuzz(elapsed);
          }
        },
        onComplete: () => resolveConundrumRound(null, null)
      });
    }, letters.length * 75 + 220);

    CD.ui.pushFeed(
      'Studio Host',
      `Fingers on buzzers! Here is today's Crucial Conundrum: <strong>${item.parts[0]} ${item.parts[1]}</strong>.`,
      'danger'
    );
  }

  function renderConundrumBoard(letters, splitIdx, startFaceDown = false) {
    const rail = document.getElementById('tile-rail');
    rail.innerHTML = '';

    letters.forEach((ch, idx) => {
      const slot = document.createElement('div');
      slot.className = 'tile-slot';
      if (idx === splitIdx && splitIdx > 0) slot.classList.add('conundrum-gap');

      const card = document.createElement('div');
      card.className = `tile-card ${startFaceDown ? '' : 'flipped'}`;
      card.dataset.index = String(idx);
      card.innerHTML = `
        <span class="tile-face tile-back"></span>
        <span class="tile-face tile-front">${ch}</span>
      `;
      slot.appendChild(card);
      rail.appendChild(slot);
    });
  }

  function renderConundrumBuzzerDesk() {
    const desk = document.getElementById('action-desk');
    const c = state.conundrum;

    if (state.config.mode === 'p2') {
      desk.innerHTML = `
        <div class="conundrum-desk">
          <div class="buzzer-row">
            <button class="buzz-btn" id="btn-buzz-p1" ${c.canBuzz('p1') ? '' : 'disabled'}>
              ${state.config.p1Name} Buzz (A)
            </button>
            <button class="buzz-btn p2-buzz" id="btn-buzz-p2" ${c.canBuzz('p2') ? '' : 'disabled'}>
              ${state.config.p2Name} Buzz (L)
            </button>
          </div>
          <button class="btn btn-ghost btn-sm" id="btn-conundrum-giveup">Reveal Answer</button>
        </div>
      `;
      document.getElementById('btn-buzz-p1').addEventListener('click', () => handlePlayerBuzz('p1'));
      document.getElementById('btn-buzz-p2').addEventListener('click', () => handlePlayerBuzz('p2'));
    } else {
      desk.innerHTML = `
        <div class="conundrum-desk">
          <div class="buzzer-row">
            <button class="buzz-btn" id="btn-buzz-p1" ${c.canBuzz('p1') ? '' : 'disabled'}>
              BUZZ IN! (SPACE)
            </button>
          </div>
          <button class="btn btn-ghost btn-sm" id="btn-conundrum-giveup">Give Up &amp; Reveal</button>
        </div>
      `;
      document.getElementById('btn-buzz-p1').addEventListener('click', () => handlePlayerBuzz('p1'));
    }

    document.getElementById('btn-conundrum-giveup').addEventListener('click', () => {
      CD.clock.stop();
      resolveConundrumRound(null, null);
    });
  }

  function handlePlayerBuzz(playerId) {
    if (state.phase !== 'play') return;
    if (!state.conundrum.buzz(playerId, CD.clock.elapsed)) return;

    state.phase = 'buzz_entry';
    CD.clock.pause('BUZZED IN!', true);
    CD.audio.playBuzzer();

    const boardPanel = document.getElementById('board-panel');
    boardPanel.classList.remove('anim-buzz-flash');
    void boardPanel.offsetWidth;
    boardPanel.classList.add('anim-buzz-flash');

    const pName = playerId === 'p1' ? state.config.p1Name : state.config.p2Name;
    renderConundrumAnswerInput(playerId, pName);
  }

  function renderConundrumAnswerInput(playerId, playerName) {
    const desk = document.getElementById('action-desk');
    state.buzzCountdownLeft = 8;

    desk.innerHTML = `
      <div class="word-builder-box">
        <div class="declaration-banner">
          <span><strong>${playerName}</strong> buzzed in at <strong>${CD.clock.elapsed.toFixed(1)}s</strong>! Type the 9-letter word:</span>
          <span class="text-gold" id="buzz-timer-pill" style="font-family:var(--font-mono); font-weight:700;">8s</span>
        </div>
        <div class="word-input-stage">
          <input
            type="text"
            id="conundrum-answer-input"
            class="word-input-field"
            placeholder="9-LETTER SOLUTION…"
            maxlength="9"
            autocomplete="off"
            spellcheck="false"
          />
          <button class="btn btn-gold btn-lg" id="btn-submit-conundrum">Submit</button>
        </div>
      </div>
    `;

    const inp = document.getElementById('conundrum-answer-input');
    inp.focus();

    const submit = () => {
      clearBuzzTimer();
      const guess = inp.value.trim().toUpperCase();
      const res = state.conundrum.submitGuess(playerId, guess);

      if (res.correct) {
        CD.clock.stop();
        resolveConundrumRound(playerId, res);
      } else {
        CD.audio.playError();
        CD.ui.showToast(`${playerName}: "${guess || '—'}" is incorrect — locked out!`, 'error');
        CD.ui.pushFeed('Studio Host', `<strong>${playerName}</strong> guessed <strong>${guess || 'nothing'}</strong> — incorrect! Locked out.`, 'danger');

        if (state.config.mode === 'solo' || res.bothLockedOut) {
          CD.clock.stop();
          resolveConundrumRound(null, null);
        } else {
          // Resume clock for the opponent!
          state.phase = 'play';
          renderConundrumBuzzerDesk();
          CD.clock.resume();
        }
      }
    };

    document.getElementById('btn-submit-conundrum').addEventListener('click', submit);
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
    });

    clearBuzzTimer();
    state.buzzCountdownTimer = setInterval(() => {
      state.buzzCountdownLeft--;
      const pill = document.getElementById('buzz-timer-pill');
      if (pill) pill.textContent = `${state.buzzCountdownLeft}s`;
      if (state.buzzCountdownLeft <= 0) {
        submit();
      }
    }, 1000);
  }

  function triggerAIConundrumBuzz(elapsed) {
    state.conundrum.buzz('p2', elapsed);
    CD.clock.pause(`${state.ai.name.toUpperCase()} BUZZED!`, true);
    CD.audio.playBuzzer();

    const ans = state.conundrum.current.answer;
    const res = state.conundrum.submitGuess('p2', ans);
    CD.ui.pushFeed(state.ai.name, `Buzzed in at <strong>${elapsed.toFixed(1)}s</strong> with <strong>${ans}</strong>!`, 'success');
    resolveConundrumRound('p2', res);
  }

  function clearBuzzTimer() {
    if (state.buzzCountdownTimer) {
      clearInterval(state.buzzCountdownTimer);
      state.buzzCountdownTimer = null;
    }
  }

  function resolveConundrumRound(winnerId, res) {
    clearBuzzTimer();
    state.phase = 'review';
    const answer = state.conundrum.current.answer;
    const boardTxt = `${state.conundrum.current.parts[0]} ${state.conundrum.current.parts[1]}`;

    const p1Pts = winnerId === 'p1' ? 10 : 0;
    const p2Pts = winnerId === 'p2' ? 10 : 0;
    state.scores.p1 += p1Pts;
    state.scores.p2 += p2Pts;
    updateScoreboardHeader(p1Pts > 0, p2Pts > 0);

    // Reveal the unscrambled 9-letter solution on the board in gold!
    renderConundrumBoard(answer.split(''), -1, false);
    document.querySelectorAll('#tile-rail .tile-card').forEach((card) => {
      card.classList.add('highlight-word');
    });

    if (winnerId === 'p1') {
      CD.stats.recordConundrum(res ? res.elapsed : null);
      CD.stats.recordWord(answer);
      CD.audio.playFanfare();
      CD.fx.burst(150, 1.2);
      CD.ui.pushFeed('Studio Host', `<strong>${state.config.p1Name}</strong> solved the Conundrum <strong>${answer}</strong> for 10 points!`, 'gold');
    } else if (winnerId === 'p2') {
      CD.audio.playSuccess();
    } else {
      CD.ui.pushFeed('Studio Host', `Time's up! The Conundrum solution was <strong>${answer}</strong>.`, 'gold');
    }

    state.history.push({
      roundNum: state.roundIndex + 1,
      type: 'Conundrum',
      board: boardTxt,
      p1Ans: winnerId === 'p1' ? `${answer} (${res.elapsed.toFixed(1)}s)` : '—',
      p2Ans: state.config.mode === 'solo' ? '—' : (winnerId === 'p2' ? `${answer} (${res.elapsed.toFixed(1)}s)` : '—'),
      best: answer,
      p1Pts,
      p2Pts
    });

    updateStageBanner('CONUNDRUM', 'conundrum', `Solution: ${answer}`, winnerId ? 'Solved · 10 Points!' : 'Unsolved');

    const desk = document.getElementById('action-desk');
    const bannerMsg = winnerId === 'p1'
      ? `Brilliant! <strong>${state.config.p1Name}</strong> cracked <strong>${answer}</strong> in ${res.elapsed.toFixed(1)}s (+10 pts)!`
      : winnerId === 'p2'
        ? `<strong>${getOpponentName()}</strong> buzzed first with <strong>${answer}</strong> (+10 pts)!`
        : `Nobody solved it in time. The Conundrum was <strong>${answer}</strong>.`;

    desk.innerHTML = `
      <div class="dict-corner-box" style="text-align:center;">
        <div style="font-size:1.05rem; margin-bottom:6px;">${bannerMsg}</div>
        <div style="font-family:var(--font-mono); font-size:0.85rem; color:var(--text-muted);">
          Scramble: ${boardTxt} → ${answer}
        </div>
      </div>
      <div style="display:flex; justify-content:flex-end;">
        <button class="btn btn-gold btn-lg" id="btn-next-round">${getNextRoundButtonLabel()}</button>
      </div>
    `;

    document.getElementById('btn-next-round').addEventListener('click', advanceToNextRound);
    setChyron('Press Enter to proceed.', '<span class="kbd-hint"><kbd>Enter</kbd> Continue</span>');
  }

  /* ------------------------------------------------------------------------
     ROUND PROGRESSION & MATCH SUMMARY
     ------------------------------------------------------------------------ */
  function getNextRoundButtonLabel() {
    if (state.config.format === 'practice') {
      return 'Next Practice Round →';
    }
    if (state.roundIndex + 1 >= state.schedule.length) {
      return 'View Full-Time Summary ★';
    }
    return `Start Round ${state.roundIndex + 2} →`;
  }

  function advanceToNextRound() {
    CD.audio.playClick();
    if (state.config.format === 'practice') {
      state.roundIndex++;
      beginRound();
      return;
    }

    if (state.roundIndex + 1 >= state.schedule.length) {
      finishMatch();
    } else {
      state.roundIndex++;
      beginRound();
    }
  }

  function finishMatch() {
    state.phase = 'gameover';
    CD.clock.stop();
    const isSolo = state.config.mode === 'solo';
    const isAI = state.config.mode === 'ai';
    const p1Won = isSolo || state.scores.p1 > state.scores.p2;
    const isTie = !isSolo && state.scores.p1 === state.scores.p2;

    // Record career stats
    CD.stats.recordMatch({
      score: state.scores.p1,
      won: p1Won && !isTie,
      againstAI: isAI
    });

    if (p1Won) {
      CD.audio.playFanfare();
      CD.fx.burst(190, 1.3);
    }

    // Build Summary Modal
    const banner = document.getElementById('summary-banner');
    let headline = '';
    if (isSolo) {
      headline = `<div style="font-family:var(--font-display); font-size:2.1rem; color:var(--gold-bright); letter-spacing:0.08em;">FINAL SOLO SCORE: ${state.scores.p1} POINTS</div>`;
    } else if (isTie) {
      headline = `<div style="font-family:var(--font-display); font-size:2.1rem; color:var(--gold-bright);">HONOURS EVEN — ${state.scores.p1} TO ${state.scores.p2}!</div>`;
    } else if (p1Won) {
      const octoNote = isAI && CD.stats.data.winStreak >= 8
        ? `<div style="margin-top:6px; color:#84ebb4; font-weight:700;">★ OCTOCHAMP CROWN ACHIEVED! Streak: ${CD.stats.data.winStreak} Wins ★</div>`
        : isAI
          ? `<div style="margin-top:6px; color:var(--text-secondary);">Active Octochamp Streak: ${CD.stats.data.winStreak} / 8 wins</div>`
          : '';
      headline = `
        <div style="font-family:var(--font-display); font-size:2.1rem; color:var(--gold-bright); letter-spacing:0.08em;">
          ${state.config.p1Name.toUpperCase()} WINS! ${state.scores.p1} – ${state.scores.p2}
        </div>
        ${octoNote}
      `;
    } else {
      headline = `
        <div style="font-family:var(--font-display); font-size:2.1rem; color:#ff9d97; letter-spacing:0.08em;">
          ${getOpponentName().toUpperCase()} TAKES THE MATCH · ${state.scores.p2} – ${state.scores.p1}
        </div>
      `;
    }
    banner.innerHTML = headline;

    document.getElementById('sum-th-p1').textContent = state.config.p1Name;
    document.getElementById('sum-th-p2').textContent = isSolo ? '—' : getOpponentName();

    const tbody = document.getElementById('summary-table-body');
    tbody.innerHTML = state.history
      .map(
        (h) => `
        <tr>
          <td>${h.roundNum}</td>
          <td><strong>${h.type}</strong></td>
          <td class="mono-code">${h.board}</td>
          <td>${h.p1Ans}</td>
          <td>${h.p2Ans}</td>
          <td class="text-gold"><strong>${h.best}</strong></td>
          <td><strong>${isSolo ? `+${h.p1Pts}` : `${h.p1Pts} – ${h.p2Pts}`}</strong></td>
        </tr>`
      )
      .join('');

    CD.ui.openModal('modal-summary');
  }

  /* ------------------------------------------------------------------------
     CLOCK CONTROLS & STAGE BANNER HELPER
     ------------------------------------------------------------------------ */
  function togglePauseClock() {
    if (state.phase !== 'play' || state.config.timerSeconds === 0) return;
    CD.audio.playClick();
    const btn = document.getElementById('btn-clock-pause');
    if (state.paused) {
      state.paused = false;
      btn.textContent = 'Pause';
      CD.clock.resume();
    } else {
      state.paused = true;
      btn.textContent = 'Resume';
      CD.clock.pause('PAUSED');
    }
  }

  function finishRoundEarly() {
    if (state.phase !== 'play') return;
    CD.audio.playClick();
    CD.clock.stop();
    if (state.roundType === 'L') onLettersClockEnd();
    else if (state.roundType === 'N') onNumbersClockEnd();
  }

  function updateStageBanner(tagText, tagClass, headingText, statusText) {
    const tag = document.getElementById('round-type-tag');
    tag.textContent = tagText;
    tag.className = `round-type-tag ${tagClass || ''}`;
    document.getElementById('phase-heading').textContent = headingText;
    document.getElementById('phase-status-pill').textContent = statusText;
  }

  /* ------------------------------------------------------------------------
     GLOBAL KEYBOARD SHORTCUTS
     ------------------------------------------------------------------------ */
  function bindKeyboardShortcuts() {
    document.addEventListener('keydown', (e) => {
      // Ignore shortcuts while intro splash or any modal is open
      if (document.querySelector('#intro-splash:not(.dismissed)') || document.querySelector('.modal-backdrop.open')) return;

      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      const isInputFocused = activeTag === 'INPUT' || activeTag === 'TEXTAREA';

      // Review phase -> Enter advances round
      if (state.phase === 'review' && (e.key === 'Enter' || e.key.toLowerCase() === 'n')) {
        e.preventDefault();
        advanceToNextRound();
        return;
      }

      // Letters Pick Phase
      if (state.phase === 'pick' && state.roundType === 'L') {
        const k = e.key.toLowerCase();
        if (k === 'v') { e.preventDefault(); handlePickLetter('V'); }
        else if (k === 'c') { e.preventDefault(); handlePickLetter('C'); }
        else if (k === '1') { e.preventDefault(); handleQuickFillLetters(3); }
        else if (k === '2') { e.preventDefault(); handleQuickFillLetters(4); }
        else if (k === '3') { e.preventDefault(); handleQuickFillLetters(5); }
        return;
      }

      // Numbers Pick Phase
      if (state.phase === 'pick' && state.roundType === 'N') {
        if (/^[0-4]$/.test(e.key)) {
          e.preventDefault();
          handlePickNumbersMix(parseInt(e.key, 10));
        }
        return;
      }

      // Letters Play Phase (non-2P)
      if (state.phase === 'play' && state.roundType === 'L' && state.config.mode !== 'p2') {
        if (e.key === 'Enter') {
          e.preventDefault();
          CD.clock.stop();
          onLettersClockEnd();
          return;
        }
        if (e.key === 'Escape') {
          state.p1Word = '';
          syncWordInputAndBoard();
          return;
        }
        if (!isInputFocused) {
          if (/^[a-zA-Z]$/.test(e.key) && state.p1Word.length < 9) {
            state.p1Word += e.key.toUpperCase();
            CD.audio.playTileFlip(1);
            syncWordInputAndBoard();
          } else if (e.key === 'Backspace') {
            e.preventDefault();
            state.p1Word = state.p1Word.slice(0, -1);
            syncWordInputAndBoard();
          }
        }
        return;
      }

      // Numbers Play Phase
      if (state.phase === 'play' && state.roundType === 'N') {
        if (e.key === '+' || e.key === '=' ) { e.preventDefault(); handleOperatorSelect('+'); }
        else if (e.key === '-') { e.preventDefault(); handleOperatorSelect('-'); }
        else if (e.key === '*' || e.key.toLowerCase() === 'x') { e.preventDefault(); handleOperatorSelect('*'); }
        else if (e.key === '/') { e.preventDefault(); handleOperatorSelect('/'); }
        else if (e.key.toLowerCase() === 'z' || e.key === 'Backspace') {
          e.preventDefault();
          if (state.numbers.undoStep()) {
            CD.audio.playClick();
            renderNumbersBoard(true);
            renderNumbersScratchpad();
            updateTargetDistanceBadge();
          }
        } else if (e.key === 'Enter') {
          e.preventDefault();
          CD.clock.stop();
          onNumbersClockEnd();
        }
        return;
      }

      // Conundrum Buzzer Phase
      if (state.phase === 'play' && state.roundType === 'C') {
        const k = e.key.toLowerCase();
        if (k === ' ' || k === 'a') {
          e.preventDefault();
          handlePlayerBuzz('p1');
        } else if (k === 'l' && state.config.mode === 'p2') {
          e.preventDefault();
          handlePlayerBuzz('p2');
        }
      }
    });
  }

  document.addEventListener('DOMContentLoaded', bootstrap);
})(window);
