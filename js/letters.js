/* ==========================================================================
   COUNTDOWN — AUTHENTIC UK WEIGHTED LETTERS STACKS & ROUND ENGINE
   ========================================================================== */
(function (global) {
  'use strict';
  const CD = (global.CD = global.CD || {});

  // Authentic UK TV Countdown letter frequencies (67 vowels, 74 consonants)
  const VOWEL_FREQ = {
    A: 15, E: 21, I: 13, O: 13, U: 5
  };

  const CONSONANT_FREQ = {
    B: 2, C: 3, D: 6, F: 2, G: 3, H: 2, J: 1, K: 1, L: 5, M: 4,
    N: 8, P: 4, Q: 1, R: 9, S: 9, T: 9, V: 1, W: 1, X: 1, Y: 1, Z: 1
  };

  const MAX_TILES = 9;
  const MIN_VOWELS = 3;
  const MIN_CONSONANTS = 4;

  function buildDeck(freqMap) {
    const deck = [];
    for (const [ch, count] of Object.entries(freqMap)) {
      for (let i = 0; i < count; i++) deck.push(ch);
    }
    return shuffle(deck);
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  class LettersRound {
    constructor() {
      this.reset();
    }

    reset() {
      this.vowelDeck = buildDeck(VOWEL_FREQ);
      this.consonantDeck = buildDeck(CONSONANT_FREQ);
      this.tiles = []; // Array of { letter, type: 'V'|'C' }
      this.vowelsPicked = 0;
      this.consonantsPicked = 0;
      this.solution = null;
    }

    get remainingSlots() {
      return MAX_TILES - this.tiles.length;
    }

    get isComplete() {
      return this.tiles.length === MAX_TILES;
    }

    canPickVowel() {
      if (this.isComplete) return false;
      // After picking a vowel, can we still reach MIN_CONSONANTS?
      const slotsAfter = this.remainingSlots - 1;
      const consonantsNeeded = Math.max(0, MIN_CONSONANTS - this.consonantsPicked);
      return slotsAfter >= consonantsNeeded;
    }

    canPickConsonant() {
      if (this.isComplete) return false;
      // After picking a consonant, can we still reach MIN_VOWELS?
      const slotsAfter = this.remainingSlots - 1;
      const vowelsNeeded = Math.max(0, MIN_VOWELS - this.vowelsPicked);
      return slotsAfter >= vowelsNeeded;
    }

    pickVowel() {
      if (!this.canPickVowel()) return null;
      const letter = this.vowelDeck.pop();
      const tile = { letter, type: 'V' };
      this.tiles.push(tile);
      this.vowelsPicked++;
      return tile;
    }

    pickConsonant() {
      if (!this.canPickConsonant()) return null;
      const letter = this.consonantDeck.pop();
      const tile = { letter, type: 'C' };
      this.tiles.push(tile);
      this.consonantsPicked++;
      return tile;
    }

    /**
     * Auto-fill remaining tiles with a desired target vowel count (3, 4, or 5).
     */
    autoFill(targetVowels = 4) {
      const added = [];
      const clampedV = Math.max(MIN_VOWELS, Math.min(MAX_TILES - MIN_CONSONANTS, targetVowels));
      const pattern = [];
      const needV = Math.max(0, clampedV - this.vowelsPicked);
      const needC = this.remainingSlots - needV;
      for (let i = 0; i < needV; i++) pattern.push('V');
      for (let i = 0; i < needC; i++) pattern.push('C');
      const mixed = shuffle(pattern);

      for (const kind of mixed) {
        if (kind === 'V' && this.canPickVowel()) {
          added.push(this.pickVowel());
        } else if (kind === 'C' && this.canPickConsonant()) {
          added.push(this.pickConsonant());
        } else if (this.canPickVowel()) {
          added.push(this.pickVowel());
        } else if (this.canPickConsonant()) {
          added.push(this.pickConsonant());
        }
      }
      return added;
    }

    getLetters() {
      return this.tiles.map((t) => t.letter);
    }

    solve() {
      if (!this.solution && this.isComplete) {
        this.solution = CD.dictionary.solveRack(this.getLetters());
      }
      return this.solution;
    }

    /**
     * Score head-to-head letters round according to authentic TV Countdown rules:
     * Only the player(s) with the longest VALID word score points. Ties both score!
     */
    static scoreHeadToHead(res1, res2, isSolo = false) {
      const len1 = res1 && res1.valid ? res1.word.length : 0;
      const len2 = res2 && res2.valid ? res2.word.length : 0;

      if (isSolo) {
        return {
          p1Points: len1 ? CD.dictionary.scoreWord(res1.word) : 0,
          p2Points: 0,
          winner: len1 > 0 ? 'p1' : 'none'
        };
      }

      if (len1 === 0 && len2 === 0) {
        return { p1Points: 0, p2Points: 0, winner: 'none' };
      }
      if (len1 > len2) {
        return { p1Points: CD.dictionary.scoreWord(res1.word), p2Points: 0, winner: 'p1' };
      }
      if (len2 > len1) {
        return { p1Points: 0, p2Points: CD.dictionary.scoreWord(res2.word), winner: 'p2' };
      }
      // Equal valid length — both score!
      return {
        p1Points: CD.dictionary.scoreWord(res1.word),
        p2Points: CD.dictionary.scoreWord(res2.word),
        winner: 'tie'
      };
    }
  }

  CD.LettersRound = LettersRound;
})(window);
