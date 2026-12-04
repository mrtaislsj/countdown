/* ==========================================================================
   COUNTDOWN — FAST TRIE DICTIONARY & BEST-WORD ANAGRAM SOLVER
   ========================================================================== */
(function (global) {
  'use strict';
  const CD = (global.CD = global.CD || {});

  class DictionaryEngine {
    constructor() {
      this.wordSet = new Set();
      this.trie = Object.create(null);
      this.count = 0;
      this.ready = false;
    }

    init(rawWordsStr) {
      if (this.ready) return;
      const list = (rawWordsStr || CD.RAW_WORDS || '').split(' ');
      const root = this.trie;
      for (let i = 0; i < list.length; i++) {
        const w = list[i];
        if (!w) continue;
        this.wordSet.add(w);
        let node = root;
        for (let j = 0; j < w.length; j++) {
          const ch = w[j];
          if (!node[ch]) node[ch] = Object.create(null);
          node = node[ch];
        }
        node.$ = w;
      }
      this.count = this.wordSet.size;
      this.ready = true;
    }

    isValidWord(word) {
      if (!word) return false;
      const clean = word.trim().toLowerCase();
      if (clean.length < 2 || clean.length > 9) return false;
      return this.wordSet.has(clean);
    }

    canFormFromRack(word, rackLetters) {
      if (!word) return false;
      const clean = word.trim().toUpperCase();
      if (!/^[A-Z]+$/.test(clean)) return false;
      const counts = Object.create(null);
      for (let i = 0; i < rackLetters.length; i++) {
        const ch = rackLetters[i].toUpperCase();
        counts[ch] = (counts[ch] || 0) + 1;
      }
      for (let i = 0; i < clean.length; i++) {
        const ch = clean[i];
        if (!counts[ch]) return false;
        counts[ch]--;
      }
      return true;
    }

    /**
     * Validate a player's declared word against both the rack and dictionary.
     */
    validateDeclaration(word, rackLetters) {
      const clean = (word || '').trim().toUpperCase();
      if (!clean) {
        return { valid: false, word: '', reason: 'No word declared', score: 0 };
      }
      if (!/^[A-Z]+$/.test(clean)) {
        return { valid: false, word: clean, reason: 'Letters only (A–Z)', score: 0 };
      }
      if (!this.canFormFromRack(clean, rackLetters)) {
        return { valid: false, word: clean, reason: 'Uses letters not on the board', score: 0 };
      }
      if (clean.length < 2) {
        return { valid: false, word: clean, reason: 'Minimum 2 letters required', score: 0 };
      }
      if (!this.isValidWord(clean)) {
        return { valid: false, word: clean, reason: 'Not in Countdown dictionary', score: 0 };
      }
      const score = this.scoreWord(clean);
      return { valid: true, word: clean, reason: 'Valid word', score };
    }

    scoreWord(word) {
      const len = word.length;
      if (len === 9) return 18; // Double points for a 9-letter word!
      return len;
    }

    /**
     * Traverse the Trie using letter frequencies to find all valid words
     * formable from the 9-letter rack. Ultra-fast (< 3ms).
     */
    solveRack(rackLetters) {
      const counts = Object.create(null);
      for (let i = 0; i < rackLetters.length; i++) {
        const ch = rackLetters[i].toLowerCase();
        counts[ch] = (counts[ch] || 0) + 1;
      }
      const uniqueChars = Object.keys(counts);
      const found = [];

      const dfs = (node) => {
        if (node.$) {
          found.push(node.$);
        }
        for (let i = 0; i < uniqueChars.length; i++) {
          const ch = uniqueChars[i];
          if (counts[ch] > 0 && node[ch]) {
            counts[ch]--;
            dfs(node[ch]);
            counts[ch]++;
          }
        }
      };

      dfs(this.trie);

      // Sort longest first, then alphabetically
      found.sort((a, b) => b.length - a.length || a.localeCompare(b));

      const maxLen = found.length ? found[0].length : 0;
      const byLength = {};
      for (let i = 0; i < found.length; i++) {
        const len = found[i].length;
        if (!byLength[len]) byLength[len] = [];
        byLength[len].push(found[i].toUpperCase());
      }

      // Top highlights for Dictionary Corner (up to 14 best words)
      const topWords = found.slice(0, 14).map((w) => w.toUpperCase());

      return {
        all: found.map((w) => w.toUpperCase()),
        topWords,
        byLength,
        maxLen,
        totalCount: found.length
      };
    }
  }

  CD.dictionary = new DictionaryEngine();
})(window);
