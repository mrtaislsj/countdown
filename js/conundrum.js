/* ==========================================================================
   COUNTDOWN — CRUCIAL CONUNDRUM ENGINE & BUZZER LOCK MANAGER
   ========================================================================== */
(function (global) {
  'use strict';
  const CD = (global.CD = global.CD || {});

  class ConundrumEngine {
    constructor() {
      this.usedIndices = new Set();
      this.current = null;
      this.lockedOut = { p1: false, p2: false };
      this.buzzedBy = null;
      this.buzzTimeElapsed = null;
      this.solvedBy = null;
    }

    drawNext() {
      const bank = CD.CONUNDRUMS || [];
      if (bank.length === 0) {
        this.current = { answer: 'DORMITORY', parts: ['DIRTY', 'ROOM'] };
      } else {
        if (this.usedIndices.size >= bank.length) {
          this.usedIndices.clear();
        }
        let idx;
        do {
          idx = Math.floor(Math.random() * bank.length);
        } while (this.usedIndices.has(idx));
        this.usedIndices.add(idx);
        this.current = bank[idx];
      }

      this.lockedOut = { p1: false, p2: false };
      this.buzzedBy = null;
      this.buzzTimeElapsed = null;
      this.solvedBy = null;
      return this.current;
    }

    getBoardLetters() {
      if (!this.current) return [];
      return (this.current.parts[0] + this.current.parts[1]).split('');
    }

    getSplitIndex() {
      if (!this.current) return 4;
      return this.current.parts[0].length;
    }

    canBuzz(playerId) {
      if (!this.current || this.solvedBy || this.buzzedBy) return false;
      return !this.lockedOut[playerId];
    }

    buzz(playerId, elapsedSeconds) {
      if (!this.canBuzz(playerId)) return false;
      this.buzzedBy = playerId;
      this.buzzTimeElapsed = elapsedSeconds;
      return true;
    }

    submitGuess(playerId, guessRaw) {
      if (!this.current) return { correct: false, answer: '' };
      const guess = (guessRaw || '').trim().toUpperCase();
      const target = this.current.answer.toUpperCase();
      const board = this.getBoardLetters();

      // Accept exact intended answer OR any valid 9-letter dictionary anagram of the board
      const isExact = guess === target;
      const isAltValid =
        !isExact &&
        guess.length === 9 &&
        CD.dictionary.canFormFromRack(guess, board) &&
        CD.dictionary.isValidWord(guess);

      const correct = isExact || isAltValid;

      if (correct) {
        this.solvedBy = playerId;
        this.buzzedBy = null;
        return {
          correct: true,
          word: guess,
          answer: target,
          points: 10,
          elapsed: this.buzzTimeElapsed
        };
      } else {
        this.lockedOut[playerId] = true;
        this.buzzedBy = null;
        return {
          correct: false,
          word: guess,
          answer: target,
          points: 0,
          bothLockedOut: this.lockedOut.p1 && this.lockedOut.p2
        };
      }
    }
  }

  CD.ConundrumEngine = ConundrumEngine;
})(window);
