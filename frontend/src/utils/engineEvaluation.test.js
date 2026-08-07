import {
  evaluationToChartValue,
  formatEvaluation,
  getSideToMove,
  normalizeStockfishScore,
  trimEvaluationHistory,
  upsertEvaluationHistory,
} from './engineEvaluation';

const WHITE_TO_MOVE_FEN = '8/8/8/8/8/8/4K3/7k w - - 0 1';
const BLACK_TO_MOVE_FEN = '8/8/8/8/8/8/4K3/7k b - - 0 1';

test('normalizes equivalent centipawn scores to the same White perspective', () => {
  const whiteTurnScore = normalizeStockfishScore(
    { cp: 42 },
    getSideToMove(WHITE_TO_MOVE_FEN),
  );
  const blackTurnScore = normalizeStockfishScore(
    { cp: -42 },
    getSideToMove(BLACK_TO_MOVE_FEN),
  );

  expect(whiteTurnScore).toEqual({ cp: 42, mate: null });
  expect(blackTurnScore).toEqual(whiteTurnScore);
});

test('normalizes mate scores with the same side-to-move rule', () => {
  expect(normalizeStockfishScore({ mate: 4 }, 'w'))
    .toEqual({ cp: null, mate: 4 });
  expect(normalizeStockfishScore({ mate: -4 }, 'b'))
    .toEqual({ cp: null, mate: 4 });
  expect(normalizeStockfishScore({ mate: -2 }, 'w'))
    .toEqual({ cp: null, mate: -2 });
  expect(normalizeStockfishScore({ mate: 2 }, 'b'))
    .toEqual({ cp: null, mate: -2 });
});

test('does not alternate signs for a stable sequence of good moves', () => {
  const rawScores = [
    { cp: 30, sideToMove: 'w' },
    { cp: -34, sideToMove: 'b' },
    { cp: 38, sideToMove: 'w' },
    { cp: -41, sideToMove: 'b' },
  ];

  const normalized = rawScores.map(({ cp, sideToMove }) => (
    normalizeStockfishScore({ cp }, sideToMove).cp
  ));

  expect(normalized).toEqual([30, 34, 38, 41]);
  expect(normalized.every(score => score > 0)).toBe(true);
});

test('stores one deepest White-perspective evaluation per ply', () => {
  const first = upsertEvaluationHistory([], { ply: 1, cp: 20, mate: null, depth: 8 });
  const deeper = upsertEvaluationHistory(first, { ply: 1, cp: 32, mate: null, depth: 12 });
  const stale = upsertEvaluationHistory(deeper, { ply: 1, cp: 25, mate: null, depth: 10 });
  const nextPly = upsertEvaluationHistory(stale, { ply: 2, cp: 30, mate: null, depth: 12 });

  expect(nextPly).toEqual([
    { ply: 1, cp: 32, mate: null, depth: 12 },
    { ply: 2, cp: 30, mate: null, depth: 12 },
  ]);
  expect(trimEvaluationHistory(nextPly, 1)).toEqual([nextPly[0]]);
});

test('formats and charts normalized mate scores consistently', () => {
  expect(formatEvaluation(null, 3)).toBe('M3');
  expect(formatEvaluation(null, -3)).toBe('-M3');
  expect(evaluationToChartValue({ cp: null, mate: 3 })).toBe(1000);
  expect(evaluationToChartValue({ cp: null, mate: -3 })).toBe(-1000);
});
