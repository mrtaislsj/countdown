/* ==========================================================================
   COUNTDOWN — AI CHALLENGER PERSONALITIES (CASUAL / CLUB / OCTOCHAMP)
   ========================================================================== */
(function (global) {
  'use strict';
  const CD = (global.CD = global.CD || {});

  const PROFILES = {
    casual: {
      id: 'casual',
      name: 'Arthur',
      title: 'Casual Challenger',
      letterAccuracy: 0.62,
      maxPreferredLen: 6,
      nineChance: 0.04,
      eightChance: 0.14,
      exactNumberChance: 0.32,
      closeNumberChance: 0.72,
      conundrumSolveChance: 0.35,
      conundrumMinSec: 17,
      conundrumMaxSec: 28,
      quips: [
        'I spotted a tidy little word there.',
        'That target gave me a bit of a headache!',
        'Just happy to be in the studio today.'
      ]
    },
    club: {
      id: 'club',
      name: 'Eleanor',
      title: 'Club Regular',
      letterAccuracy: 0.82,
      maxPreferredLen: 7,
      nineChance: 0.16,
      eightChance: 0.45,
      exactNumberChance: 0.68,
      closeNumberChance: 0.92,
      conundrumSolveChance: 0.65,
      conundrumMinSec: 11,
      conundrumMaxSec: 24,
      quips: [
        'Solid seven — let us see if it holds up!',
        'I took the scenic route on the numbers, but it works.',
        'Sharp board! Dictionary Corner will love that one.'
      ]
    },
    octochamp: {
      id: 'octochamp',
      name: 'Julian',
      title: 'Reigning Octochamp',
      letterAccuracy: 0.95,
      maxPreferredLen: 8,
      nineChance: 0.42,
      eightChance: 0.82,
      exactNumberChance: 0.9,
      closeNumberChance: 0.98,
      conundrumSolveChance: 0.86,
      conundrumMinSec: 6.5,
      conundrumMaxSec: 18.5,
      quips: [
        'Spotted the stem straight away — clean eight on the board.',
        'Right on the nose! Nice clean multiplication.',
        'Keeping my eyes on that Countdown teapot.'
      ]
    }
  };

  function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  class AIChallenger {
    constructor(level = 'club') {
      this.setLevel(level);
    }

    setLevel(level) {
      this.profile = PROFILES[level] || PROFILES.club;
    }

    get name() {
      return this.profile.name;
    }

    get title() {
      return this.profile.title;
    }

    /**
     * Pick a realistic word from the rack solution according to AI skill tier.
     */
    playLetters(solution) {
      if (!solution || solution.totalCount === 0) {
        return { valid: false, word: '', reason: 'Could not find a word', score: 0 };
      }

      const p = this.profile;
      const byLen = solution.byLength;
      const availableLens = Object.keys(byLen)
        .map(Number)
        .sort((a, b) => b - a);

      // Determine target length based on profile probabilities
      let chosenLen = null;
      for (const len of availableLens) {
        if (len === 9) {
          if (Math.random() < p.nineChance) { chosenLen = 9; break; }
        } else if (len === 8) {
          if (Math.random() < p.eightChance) { chosenLen = 8; break; }
        } else if (len === 7) {
          if (Math.random() < p.letterAccuracy) { chosenLen = 7; break; }
        } else if (len <= p.maxPreferredLen) {
          if (Math.random() < Math.min(0.96, p.letterAccuracy + 0.15)) {
            chosenLen = len;
            break;
          }
        }
      }

      if (!chosenLen) {
        // Fallback to a decent shorter word
        chosenLen = availableLens.find((l) => l <= p.maxPreferredLen) || availableLens[availableLens.length - 1];
      }

      const candidates = byLen[chosenLen] || solution.topWords;
      const word = pickRandom(candidates);
      return {
        valid: true,
        word,
        reason: 'Valid word',
        score: CD.dictionary.scoreWord(word)
      };
    }

    /**
     * Produce a realistic numbers attempt given the optimal solution.
     */
    playNumbers(solution, target) {
      const p = this.profile;
      if (!solution) {
        return { value: null, distance: Infinity, points: 0, steps: [] };
      }

      // If optimal solution is exact, check whether AI nails it
      if (solution.exact && Math.random() < p.exactNumberChance) {
        return {
          value: target,
          distance: 0,
          points: 10,
          steps: solution.steps.slice()
        };
      }

      // Otherwise, try a realistic close attempt
      if (Math.random() < p.closeNumberChance) {
        const minOffset = solution.distance;
        const extra = p.id === 'octochamp'
          ? Math.floor(Math.random() * 3) + 1
          : p.id === 'club'
            ? Math.floor(Math.random() * 5) + 1
            : Math.floor(Math.random() * 8) + 2;
        const dist = Math.min(10, Math.max(1, minOffset + extra));
        const sign = Math.random() < 0.5 ? 1 : -1;
        const val = Math.max(1, target + sign * dist);
        return {
          value: val,
          distance: Math.abs(val - target),
          points: CD.scoreNumberDistance(Math.abs(val - target)),
          steps: [`Declared ${val} (${Math.abs(val - target)} away)`]
        };
      }

      // Missed outside 10
      const missDist = 12 + Math.floor(Math.random() * 16);
      const val = Math.max(1, target + (Math.random() < 0.5 ? missDist : -missDist));
      return {
        value: val,
        distance: Math.abs(val - target),
        points: 0,
        steps: [`Declared ${val} (too far)`]
      };
    }

    /**
     * Plan when (if at all) the AI will buzz in on the Conundrum.
     */
    planConundrumBuzz(totalDuration) {
      const p = this.profile;
      if (totalDuration <= 0 || Math.random() > p.conundrumSolveChance) {
        return null;
      }
      const scale = totalDuration / 30;
      const minT = p.conundrumMinSec * scale;
      const maxT = Math.min(totalDuration - 1.5, p.conundrumMaxSec * scale);
      if (maxT <= minT) return null;
      return minT + Math.random() * (maxT - minT);
    }

    getQuip() {
      return pickRandom(this.profile.quips);
    }
  }

  CD.AIChallenger = AIChallenger;
  CD.AI_PROFILES = PROFILES;
})(window);
