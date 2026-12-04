/* ==========================================================================
   COUNTDOWN — AUTHENTIC NUMBERS DECK, INTERACTIVE SCRATCHPAD & EXACT SOLVER
   ========================================================================== */
(function (global) {
  'use strict';
  const CD = (global.CD = global.CD || {});

  const LARGE_DECK = [25, 50, 75, 100];
  const SMALL_DECK = [
    1, 1, 2, 2, 3, 3, 4, 4, 5, 5,
    6, 6, 7, 7, 8, 8, 9, 9, 10, 10
  ];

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

  function scoreDistance(dist) {
    if (dist === null || dist === undefined || Number.isNaN(dist)) return 0;
    if (dist === 0) return 10;
    if (dist <= 5) return 7;
    if (dist <= 10) return 5;
    return 0;
  }

  /**
   * Fast recursive exact/closest solver for Countdown Numbers.
   * Respects all TV rules: positive integers only, exact division only.
   * Prefers exact solutions with the fewest steps.
   */
  function solveNumbers(numbers, target) {
    // Check if any starting number already equals target (unlikely since target >= 101)
    let bestDiff = Infinity;
    let bestVal = numbers[0];
    let bestSteps = [];
    let bestStepCount = Infinity;

    for (let i = 0; i < numbers.length; i++) {
      const d = Math.abs(numbers[i] - target);
      if (d < bestDiff) {
        bestDiff = d;
        bestVal = numbers[i];
        bestSteps = [];
        bestStepCount = 0;
      }
    }

    const visited = new Set();
    let nodesExplored = 0;
    const MAX_NODES = 120000;

    function search(vals, steps) {
      if (nodesExplored++ > MAX_NODES) return;
      if (bestDiff === 0 && steps.length >= bestStepCount) return;

      const n = vals.length;
      if (n < 2) return;

      // Deduplicate symmetric states
      const key = vals.slice().sort((a, b) => a - b).join(',');
      if (visited.has(key)) return;
      visited.add(key);

      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = vals[i];
          const b = vals[j];
          const hi = a >= b ? a : b;
          const lo = a >= b ? b : a;

          // Build remaining values array
          const rest = [];
          for (let k = 0; k < n; k++) {
            if (k !== i && k !== j) rest.push(vals[k]);
          }

          // Generate candidate operations (ordered to find clean solutions fast)
          const ops = [
            { res: hi + lo, text: `${hi} + ${lo} = ${hi + lo}` },
            { res: hi - lo, text: `${hi} − ${lo} = ${hi - lo}`, valid: hi > lo },
            { res: hi * lo, text: `${hi} × ${lo} = ${hi * lo}`, valid: lo > 1 },
            {
              res: lo > 1 && hi % lo === 0 ? hi / lo : 0,
              text: `${hi} ÷ ${lo} = ${hi / lo}`,
              valid: lo > 1 && hi % lo === 0
            }
          ];

          for (let o = 0; o < ops.length; o++) {
            const op = ops[o];
            if (op.valid === false || op.res <= 0) continue;

            const nextSteps = steps.concat(op.text);
            const diff = Math.abs(op.res - target);

            if (
              diff < bestDiff ||
              (diff === bestDiff && nextSteps.length < bestStepCount)
            ) {
              bestDiff = diff;
              bestVal = op.res;
              bestSteps = nextSteps;
              bestStepCount = nextSteps.length;
            }

            if (rest.length > 0 && !(bestDiff === 0 && nextSteps.length >= bestStepCount)) {
              rest.push(op.res);
              search(rest, nextSteps);
              rest.pop();
            }
          }
        }
      }
    }

    search(numbers.slice(), []);

    return {
      exact: bestDiff === 0,
      value: bestVal,
      distance: bestDiff,
      points: scoreDistance(bestDiff),
      steps: bestSteps
    };
  }

  class NumbersRound {
    constructor() {
      this.reset();
    }

    reset() {
      this.largeCount = null;
      this.tiles = []; // [{ id, value, isLarge, isIntermediate, used }]
      this.target = null;
      this.steps = []; // [{ aId, bId, aVal, bVal, op, resultVal, resultId, text }]
      this.selectedFirstId = null;
      this.selectedOp = null;
      this.nextId = 10;
      this.solution = null;
    }

    deal(largeCount) {
      this.reset();
      const clampedLarge = Math.max(0, Math.min(4, largeCount));
      this.largeCount = clampedLarge;
      const smallCount = 6 - clampedLarge;

      const larges = shuffle(LARGE_DECK).slice(0, clampedLarge);
      const smalls = shuffle(SMALL_DECK).slice(0, smallCount);

      // Authentic board order: large numbers on the left, small on the right
      const combined = [
        ...larges.map((v) => ({ value: v, isLarge: true })),
        ...smalls.map((v) => ({ value: v, isLarge: false }))
      ];

      this.tiles = combined.map((item, idx) => ({
        id: idx,
        value: item.value,
        isLarge: item.isLarge,
        isIntermediate: false,
        used: false
      }));

      // Random 3-digit target 101..999
      this.target = Math.floor(Math.random() * 899) + 101;
      return {
        tiles: this.tiles,
        target: this.target
      };
    }

    getBaseNumbers() {
      return this.tiles.filter((t) => !t.isIntermediate).map((t) => t.value);
    }

    getTileById(id) {
      return this.tiles.find((t) => t.id === id) || null;
    }

    selectTile(id) {
      const tile = this.getTileById(id);
      if (!tile || tile.used) return { status: 'ignored' };

      // If no first operand selected, or no operator chosen yet -> set/toggle first operand
      if (this.selectedFirstId === null || this.selectedOp === null) {
        if (this.selectedFirstId === id) {
          this.selectedFirstId = null;
          return { status: 'deselected' };
        }
        this.selectedFirstId = id;
        return { status: 'first_selected', tile };
      }

      // Clicking the same tile again cancels selection
      if (this.selectedFirstId === id) {
        this.selectedFirstId = null;
        this.selectedOp = null;
        return { status: 'deselected' };
      }

      // We have first operand + operator + second operand -> apply calculation!
      return this.applyOperation(this.selectedFirstId, this.selectedOp, id);
    }

    selectOperator(op) {
      if (this.selectedFirstId === null) {
        return { status: 'need_first', error: 'Select a number first' };
      }
      this.selectedOp = op;
      return { status: 'op_selected', op };
    }

    applyOperation(aId, op, bId) {
      const a = this.getTileById(aId);
      const b = this.getTileById(bId);
      if (!a || !b || a.used || b.used || a.id === b.id) {
        return { status: 'error', error: 'Invalid tiles selected' };
      }

      let resultVal = null;
      let opSymbol = op;

      if (op === '+') {
        resultVal = a.value + b.value;
      } else if (op === '-') {
        opSymbol = '−';
        if (a.value - b.value <= 0) {
          return { status: 'error', error: 'Result must be a positive whole number (> 0)' };
        }
        resultVal = a.value - b.value;
      } else if (op === '*') {
        opSymbol = '×';
        resultVal = a.value * b.value;
      } else if (op === '/') {
        opSymbol = '÷';
        if (b.value === 0 || a.value % b.value !== 0) {
          return { status: 'error', error: `${a.value} is not evenly divisible by ${b.value}` };
        }
        resultVal = a.value / b.value;
      }

      a.used = true;
      b.used = true;

      const newTile = {
        id: this.nextId++,
        value: resultVal,
        isLarge: false,
        isIntermediate: true,
        used: false
      };
      this.tiles.push(newTile);

      const step = {
        aId: a.id,
        bId: b.id,
        aVal: a.value,
        bVal: b.value,
        op,
        opSymbol,
        resultVal,
        resultId: newTile.id,
        text: `${a.value} ${opSymbol} ${b.value} = ${resultVal}`
      };
      this.steps.push(step);

      this.selectedFirstId = null;
      this.selectedOp = null;

      return {
        status: 'computed',
        step,
        newTile,
        isExact: resultVal === this.target
      };
    }

    undoStep() {
      if (this.steps.length === 0) return false;
      const last = this.steps.pop();
      const a = this.getTileById(last.aId);
      const b = this.getTileById(last.bId);
      if (a) a.used = false;
      if (b) b.used = false;
      this.tiles = this.tiles.filter((t) => t.id !== last.resultId);
      this.selectedFirstId = null;
      this.selectedOp = null;
      return true;
    }

    resetScratchpad() {
      this.tiles = this.tiles
        .filter((t) => !t.isIntermediate)
        .map((t) => Object.assign({}, t, { used: false }));
      this.steps = [];
      this.selectedFirstId = null;
      this.selectedOp = null;
    }

    /**
     * Best value achieved so far across intermediate tiles (or unused base tiles if no steps yet).
     */
    getBestAttempt() {
      if (this.target === null) return null;
      const intermediates = this.tiles.filter((t) => t.isIntermediate);
      const pool = intermediates.length > 0 ? intermediates : this.tiles;
      let best = null;
      let bestDist = Infinity;

      for (const t of pool) {
        const d = Math.abs(t.value - this.target);
        if (d < bestDist) {
          bestDist = d;
          best = t;
        }
      }

      if (!best) return null;
      return {
        value: best.value,
        distance: bestDist,
        points: scoreDistance(bestDist),
        steps: this.steps.map((s) => s.text),
        hasWorked: intermediates.length > 0
      };
    }

    solve() {
      if (!this.solution && this.target !== null) {
        this.solution = solveNumbers(this.getBaseNumbers(), this.target);
      }
      return this.solution;
    }

    /**
     * Authentic head-to-head Numbers scoring:
     * Closest within 10 scores (10 exact, 7 within 5, 5 within 10). Ties both score!
     */
    static scoreHeadToHead(att1, att2, isSolo = false) {
      const d1 = att1 && att1.distance !== null ? att1.distance : Infinity;
      const d2 = att2 && att2.distance !== null ? att2.distance : Infinity;
      const pts1 = scoreDistance(d1);
      const pts2 = scoreDistance(d2);

      if (isSolo) {
        return { p1Points: pts1, p2Points: 0, winner: pts1 > 0 ? 'p1' : 'none' };
      }

      if (pts1 === 0 && pts2 === 0) {
        return { p1Points: 0, p2Points: 0, winner: 'none' };
      }
      if (d1 < d2) {
        return { p1Points: pts1, p2Points: 0, winner: 'p1' };
      }
      if (d2 < d1) {
        return { p1Points: 0, p2Points: pts2, winner: 'p2' };
      }
      return { p1Points: pts1, p2Points: pts2, winner: 'tie' };
    }
  }

  CD.NumbersRound = NumbersRound;
  CD.solveNumbers = solveNumbers;
  CD.scoreNumberDistance = scoreDistance;
})(window);
