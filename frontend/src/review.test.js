import { Chess } from 'chess.js';
import { analyzeReview, explainReviewMove, forColor, nextReviewBranch, parseEngineInfo, parseReviewPgn, reviewMoment, reviewMoveLoss, reviewPhase, summarizeReviewPhases, timelineScore } from './review';

const fen = '2kr1q2/pp2nppp/5b2/QP3b2/2Pp1B2/3P1BP1/P4P1P/4R1K1 b - - 2 20';
const pgn = '[SetUp "1"]\n[FEN "' + fen + '"]\n\n20... Bxd3 21. Qc7# 1-0';

test('parses a PGN starting at a custom FEN and rejects invalid moves', () => {
  const { moves } = parseReviewPgn(pgn);
  expect(moves[0]).toMatchObject({ before: fen, san: 'Bxd3', color: 'b' });
  expect(moves[1].san).toBe('Qc7#');
  expect(() => parseReviewPgn('1. Qh5 *')).toThrow();
});

test('flips only the perspective, not the mate distance, and discards partial bound results', () => {
  expect(forColor({ kind: 'cp', value: 90 }, 'w', 'b').value).toBe(-90);
  expect(forColor({ kind: 'mate', value: 2 }, 'w', 'b').value).toBe(-2);
  expect(parseEngineInfo('info depth 8 score cp 32 upperbound pv c8d7')).toBeNull();
  expect(parseEngineInfo('info depth 12 multipv 1 score mate 1 nodes 5 pv a5c7')).toMatchObject({
    depth: 12, kind: 'mate', value: 1, line: ['a5c7'],
  });
});

test('retains the immediate mate reply after the tempting capture', () => {
  const move = parseReviewPgn(pgn).moves[0];
  const result = reviewMoment(move, { kind: 'cp', value: 70, line: ['c8d7'] },
    { kind: 'mate', value: 1, line: ['a5c7'] });
  expect(result).toMatchObject({ label: '20...Bxd3', actual: { kind: 'mate', value: -1 } });
  expect(result.response[0].san).toBe('Qc7#');
  expect(result.correct[0].san).toBe('Kd7');
});

test('serializes the dedicated worker, returns the drill, and cleans up', async () => {
  const listeners = new Map();
  let search = 0;
  const worker = {
    postMessage: jest.fn(command => {
      let lines = [];
      if (command === 'uci') lines = ['uciok'];
      if (command === 'isready') lines = ['readyok'];
      if (command.startsWith('go ')) lines = search++ === 0
        ? ['info depth 10 score cp 70 pv c8d7', 'bestmove c8d7']
        : ['info depth 10 score mate 1 pv a5c7', 'bestmove a5c7'];
      Promise.resolve().then(() => { for (const data of lines) listeners.get('message')?.({ data }); });
    }),
    addEventListener: (type, callback) => listeners.set(type, callback),
    removeEventListener: type => listeners.delete(type),
    terminate: jest.fn(),
  };
  const progress = jest.fn();
  const rows = await analyzeReview(parseReviewPgn(pgn), 'b', progress, new AbortController().signal, () => worker);
  expect(rows.moments[0].response[0].san).toBe('Qc7#');
  expect(rows.points.map(p => p.ply)).toEqual([0, 1, 2]);
  expect(rows.points[0].fen).toBe(fen);
  expect(rows.points[1].score).toMatchObject({ kind: 'mate', value: -1, terminal: false });
  expect(rows.points[2].score).toMatchObject({ kind: 'mate', value: -1, terminal: true });
  expect(rows.moments[0]).toMatchObject({ ply: 1, isOwn: true });
  expect(progress).toHaveBeenLastCalledWith(2, 2);
  expect(search).toBe(2); // Initial position plus one after-move search; checkmate needs none.
  expect(worker.terminate).toHaveBeenCalledTimes(1);
});

test('keeps the ending score in the chosen perspective, even when mate is reported as zero', () => {
  const mate = { kind: 'mate', value: 0, terminal: true };
  expect(timelineScore(mate, 'b', 'w').value).toBe(1);
  expect(timelineScore(mate, 'b', 'b').value).toBe(-1);
  expect(timelineScore({ kind: 'cp', value: 75 }, 'w', 'b').value).toBe(-75);
});
test('coaching explains one-move mate and cites a legal alternative line', () => {
  const move = parseReviewPgn(pgn).moves[0];
  const result = explainReviewMove(move, { kind: 'cp', value: 70, line: ['c8d7'] },
    { kind: 'mate', value: 1, line: ['a5c7'] }, 'b');
  expect(result).toMatchObject({ major: true, positive: false, response: '21.Qc7#', alternative: '20...Kd7' });
  expect(result.body).toContain('21.Qc7#');
});

test('coaching recognizes a played mate as good without treating played mate as zero', () => {
  const move = parseReviewPgn(pgn).moves[1];
  const result = explainReviewMove(move, { kind: 'mate', value: 1, line: ['a5c7'] },
    { kind: 'mate', value: 0, line: [], terminal: true }, 'w');
  expect(result).toMatchObject({ best: true, positive: true, alternative: '' });
  expect(result.body).toContain('체크메이트');
});

test('classifies phases without treating an early queen trade or a custom position as a new opening', () => {
  expect(reviewPhase(new Chess(), 0, true)).toBe('opening');
  expect(reviewPhase(new Chess(), 19, true, 'opening')).toBe('opening');
  expect(reviewPhase(new Chess(), 20, true, 'opening')).toBe('middle');
  expect(reviewPhase(new Chess(), 0, false)).toBe('middle');
  expect(reviewPhase(new Chess('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 8'), 14, true)).toBe('middle');
  expect(reviewPhase(new Chess('4k3/5p2/8/5R2/8/8/P7/4K3 w - - 0 27'), 0, false)).toBe('end');
  expect(reviewPhase(new Chess(), 27, false, 'end')).toBe('end');
});

test('scores only gradable moves and opens the biggest loss in that phase', () => {
  const [opening, middle, end] = summarizeReviewPhases([
    { ply: 1, phase: 'opening', ownLoss: null },
    { ply: 2, phase: 'opening', ownLoss: 0 },
    { ply: 4, phase: 'opening', ownLoss: 0.2 },
    { ply: 21, phase: 'middle', ownLoss: null },
  ]);
  expect(opening).toMatchObject({ score: 74, count: 2, jump: 4 });
  expect(middle).toMatchObject({ score: null, count: 0, jump: 21 });
  expect(end).toMatchObject({ score: null, count: 0, jump: null });
});

test('does not penalize forced moves or engine-first choices for depth fluctuations', () => {
  const move = parseReviewPgn(pgn).moves[0];
  const before = { kind: 'cp', value: 70 };
  const after = { kind: 'mate', value: 1 };
  expect(reviewMoveLoss(before, after, move, { forced: true })).toBeNull();
  expect(reviewMoveLoss(before, after, move, { best: true })).toBe(0);
  expect(reviewMoveLoss(before, after, move, { best: false })).toBeGreaterThan(0.5);
});

test('next branch skips the current marker, respects the supplied phase, and stops at the final marker', () => {
  const branches = [{ ply: 3 }, { ply: 6 }, { ply: 11 }];
  expect(nextReviewBranch(branches, 0)).toBe(branches[0]);
  expect(nextReviewBranch(branches, 3)).toBe(branches[1]);
  expect(nextReviewBranch(branches.slice(0, 2), 6)).toBeNull();
  expect(nextReviewBranch(branches, 11)).toBeNull();
});
