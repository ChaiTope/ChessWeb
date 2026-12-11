import { Chess } from 'chess.js';

export const REVIEW_DEPTH = 10;
const MAX_PGN_LENGTH = 50000;
const MAX_PLIES = 400;

export function parseReviewPgn(pgn) {
  if (!pgn.trim()) throw new Error('PGN을 붙여넣어 주세요.');
  if (pgn.length > MAX_PGN_LENGTH) throw new Error('한 경기만 붙여넣어 주세요.');
  const game = new Chess();
  try {
    game.loadPgn(pgn);
  } catch {
    throw new Error('PGN을 읽을 수 없어요. 한 경기의 원본 기보인지 확인해 주세요.');
  }
  const moves = game.history({ verbose: true });
  if (!moves.length) throw new Error('기보에 수가 없어요.');
  if (moves.length > MAX_PLIES) throw new Error('400반수 이하인 경기만 복기할 수 있어요.');
  return { headers: game.getHeaders(), moves };
}

export const moveLabel = move => move.before.split(' ')[5] + (move.color === 'w' ? '.' : '...') + move.san;
export const moveUci = move => move.from + move.to + (move.promotion || '');

export function sanLine(fen, uciMoves, limit = 4) {
  const position = new Chess(fen);
  const moves = [];
  for (const uci of uciMoves.slice(0, limit)) {
    const move = position.moves({ verbose: true }).find(candidate => moveUci(candidate) === uci);
    if (!move) break;
    const start = Number(position.fen().split(' ')[5]);
    moves.push({ san: move.san, label: start + (move.color === 'w' ? '.' : '...') + move.san, uci });
    position.move(move.san);
  }
  return moves;
}

export function parseEngineInfo(line) {
  const match = line.match(/^info depth (\d+).*?\bscore (cp|mate) (-?\d+)(.*?)\bpv ((?:[a-h][1-8][a-h][1-8][qrbn]?\s*)+)/);
  if (!match || /\b(?:upperbound|lowerbound)\b/.test(match[4])) return null;
  return { depth: Number(match[1]), kind: match[2], value: Number(match[3]), line: match[5].trim().split(/\s+/) };
}

export function forColor(score, sideToMove, color) {
  return { kind: score.kind, value: (sideToMove === color ? 1 : -1) * score.value };
}

function strength(score) {
  // Cap material swings in already-won positions; treat mate separately from pawn scores.
  return score.kind === 'mate' ? Math.sign(score.value) * 1.15 : Math.tanh(score.value / 375);
}

export function reviewMoment(move, best, played, minLoss = 0.28) {
  if (!best?.line.length || !played || best.line[0] === moveUci(move)) return null;
  const opponent = move.color === 'w' ? 'b' : 'w';
  const recommended = forColor(best, move.color, move.color);
  const actual = played.terminal && played.kind === 'mate'
    ? { kind: 'mate', value: 1 }
    : forColor(played, opponent, move.color);
  const loss = strength(recommended) - strength(actual);
  if (loss < minLoss) return null;
  const correct = sanLine(move.before, best.line);
  if (!correct.length) return null;
  return {
    move, recommended, actual, loss, correct,
    response: sanLine(move.after, played.line, 3),
    label: moveLabel(move),
  };
}

export function formatReviewScore(score) {
  if (score.kind === 'mate') return (score.value < 0 ? '−' : '+') + 'M' + Math.abs(score.value);
  return (score.value >= 0 ? '+' : '−') + (Math.abs(score.value) / 100).toFixed(2);
}

// Convert after-move scores to the chosen player's perspective for the whole chart.
export function timelineScore(score, sideToMove, color) {
  if (score.terminal && score.kind === 'mate') {
    return { kind: 'mate', value: sideToMove === color ? -1 : 1, terminal: true };
  }
  return { ...forColor(score, sideToMove, color), terminal: Boolean(score.terminal) };
}

export function graphStrength(score) {
  return score.kind === 'mate' ? Math.sign(score.value) : Math.tanh(score.value / 500);
}

const pieceNames = { p: '폰', n: '나이트', b: '비숍', r: '룩', q: '퀸', k: '킹' };
const pieceValues = { p: 1, n: 3, b: 3, r: 5, q: 9, k: Infinity };

function tacticNote(move) {
  if (move.san.endsWith('#')) return '이 수로 바로 체크메이트야.';
  const position = new Chess(move.after);
  const opponent = position.turn();
  const victims = position.board().flat().filter(piece =>
    piece && piece.color === opponent && (piece.type === 'k' || pieceValues[piece.type] > pieceValues[move.piece]) &&
    position.attackers(piece.square, move.color).includes(move.to));
  if (victims.length >= 2) {
    const targets = victims.slice(0, 2).map(piece => piece.square + '의 ' + pieceNames[piece.type]).join(', ');
    return '이 수는 ' + targets + ' 두 곳을 동시에 공격해.';
  }
  if (move.flags.includes('k') || move.flags.includes('q')) return '킹을 옮기고 룩을 중앙 쪽으로 가져오는 캐슬링이야. 안전한 쪽인지는 아래 응수까지 봐야 해.';
  if (move.promotion) return pieceNames[move.promotion] + '(으)로 승격하는 수야.';
  if (move.san.endsWith('+')) return '체크라서 상대는 먼저 킹을 지켜야 해.';
  if (move.captured) return move.to + '에서 상대 ' + pieceNames[move.captured] + ' 포획. 다음 응수에서 되잡히는지도 같이 봐야 해.';
  return '';
}

const lineLabels = line => line.map(ply => ply.label).join('  ');
export function explainReviewMove(move, before, after, color) {
  if (!before?.line.length || !after) return null;
  const actual = timelineScore(after, move.color === 'w' ? 'b' : 'w', move.color);
  const prior = forColor(before, move.color, move.color);
  const best = before.line[0] === moveUci(move);
  const loss = strength(prior) - strength(actual);
  const forced = new Chess(move.before).moves().length === 1;
  const answer = sanLine(move.after, after.line, 2);
  const candidate = sanLine(move.before, before.line, 3);
  const isOwn = move.color === color;
  const cannotUndo = actual.kind === 'mate' && actual.value === -1 && (prior.kind !== 'mate' || prior.value !== -1);
  const major = !best && (loss >= 0.28 || cannotUndo);
  let title, body;
  const reply = after.line[0] ? new Chess(move.after).move(after.line[0]) : null;
  const recapture = reply?.captured && reply.to === move.to;
  const tradeGain = recapture && move.captured ? pieceValues[move.captured] - pieceValues[reply.captured] : 0;
  const note = tradeGain > 0
    ? '상대의 ' + pieceNames[move.captured] + ' 포획이 핵심이야. ' + reply.san + '로 되잡혀도 내 쪽은 ' + pieceNames[reply.captured] + ' 하나만 내주는 이득 교환이야.'
    : tacticNote(move);
  if (forced) {
    title = '선택지가 하나였던 수';
    body = '이 자리에서는 이 수밖에 둘 수 없었어. 원인은 직전 수순에서 찾아보는 게 좋아.';
  } else if (cannotUndo && answer[0]?.san.endsWith('#')) {
    title = isOwn ? '상대에게 한 수 메이트를 준 수' : '한 수 메이트가 열린 자리';
    body = '이 수 뒤에는 ' + answer[0].label + '로 바로 끝낼 수 있어. ' +
      (prior.kind === 'mate' && prior.value < 0 ? '추천 수로도 이 분석에선 메이트를 피하진 못하지만, 바로 끝나는 건 막아.' : '이전에는 없던 즉시 메이트가 생긴 게 핵심이야.');
  } else if (major) {
    title = isOwn ? '다른 수를 볼 만한 자리' : '상대가 놓친 자리';
    const threat = reply?.captured ? ' 다음 수에 이 수를 둔 쪽의 기물(' + pieceNames[reply.captured] + ')이 잡혀.' : '';
    body = answer.length ? '이 수에 대한 엔진의 응수는 ' + answer[0].label + '야.' + threat + ' 추천 수를 둔 경우와 비교해 봐.'
      : '이 수는 엔진이 고른 수보다 평가가 떨어져. 아래 추천 수와 비교해 봐.';
  } else if (best) {
    title = isOwn ? '잘 둔 수 · 엔진 1순위' : '상대가 잘 둔 수 · 엔진 1순위';
    body = (note || '이 자리에서 엔진도 같은 수를 골랐어.') + (answer.length
      ? ' 상대의 첫 추천 응수는 ' + answer[0].label + '야.' : '');
  } else if (loss < 0.07) {
    title = '추천 수와 큰 차이 없음';
    body = '엔진은 다른 수를 먼저 골랐지만, 이번 탐색에서는 평가 차이가 작아. 실전 수도 충분히 비교할 만해.';
  } else {
    title = '조금 더 나은 수가 있는 자리';
    body = '큰 실수로 보이진 않아. 상대 응수가 어떻게 달라지는지 두 수순을 나란히 봐.';
  }
  return { title, body, response: lineLabels(answer), alternative: !best ? lineLabels(candidate) : '',
        best, forced, major,
    positive: isOwn && best && !forced && (/[+#=]/.test(move.san) || tradeGain > 0 || note.includes('동시에 공격')),
    highlightWeight: move.san.endsWith('#') ? 99 : (note.includes('동시에 공격') ? 8 : 0) + 2 * tradeGain };
}

export function nextReviewBranch(branches, selected) {
  return branches.find(branch => branch.ply > selected) ?? null;
}

export const REVIEW_PHASES = [
  { id: 'opening', label: '오프닝' },
  { id: 'middle', label: '미들게임' },
  { id: 'end', label: '엔드게임' },
];
const phaseWeight = { q: 4, r: 2, b: 1, n: 1, p: 0, k: 0 };
const initialBoard = new Chess().fen().split(' ')[0];

export function reviewPhase(position, ply, startsAtInitial, previous) {
  const material = position.board().flat().reduce((sum, piece) => sum + (piece ? phaseWeight[piece.type] : 0), 0);
  if (previous === 'end' || material <= 8) return 'end';
  if (startsAtInitial && previous !== 'middle' && ply < 20 && material >= 18) return 'opening';
  return 'middle';
}

function evaluationWeight(score) {
  if (score.kind === 'mate') return score.value > 0 ? 1 : 0;
  return 1 / (1 + Math.exp(-score.value / 250));
}

export function reviewMoveLoss(before, after, move, commentary) {
  if (!commentary || commentary.forced) return null;
  if (commentary.best) return 0;
  const prior = forColor(before, move.color, move.color);
  const played = timelineScore(after, move.color === 'w' ? 'b' : 'w', move.color);
  return Math.max(0, evaluationWeight(prior) - evaluationWeight(played));
}

export function summarizeReviewPhases(points) {
  return REVIEW_PHASES.map(phase => {
    const entries = points.filter(point => point.phase === phase.id);
    const graded = entries.filter(point => Number.isFinite(point.ownLoss));
    const weakest = graded.reduce((worst, point) => !worst || point.ownLoss > worst.ownLoss ? point : worst, null);
    const meanLoss = graded.reduce((sum, point) => sum + point.ownLoss, 0) / graded.length;
    return { ...phase, count: graded.length, score: graded.length ? Math.round(100 * Math.exp(-3 * meanLoss)) : null,
      jump: weakest?.ply ?? entries[0]?.ply ?? null };
  });
}

// This dedicated worker runs one UCI search at a time, so a result can't leak into another position.
async function withReviewEngine(signal, run, createWorker = () => (
  new Worker(process.env.PUBLIC_URL + '/stockfish.js')
)) {

  const engine = createWorker();
  function exchange(command, accept, observe = () => {}) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => fail(new Error('엔진 응답이 늦어요. 다시 시도해 주세요.')), 25000);
      function clean() {
        clearTimeout(timer);
        engine.removeEventListener('message', message);
        engine.removeEventListener('error', error);
        signal.removeEventListener('abort', abort);
      }
      function fail(reason) { clean(); reject(reason); }
      function abort() { fail(new DOMException('Cancelled', 'AbortError')); }
      function error() { fail(new Error('Stockfish를 시작할 수 없어요.')); }
      function message(event) {
        for (const line of String(event.data).split(/\r?\n/)) {
          observe(line);
          if (accept(line)) { clean(); resolve(line); return; }
        }
      }
      if (signal.aborted) { abort(); return; }
      engine.addEventListener('message', message);
      engine.addEventListener('error', error);
      signal.addEventListener('abort', abort, { once: true });
      try { command(); } catch (reason) { fail(reason); }
    });
  }

  async function evaluate(position) {
    const fen = position.fen();
    if (position.isCheckmate()) return { kind: 'mate', value: 0, line: [], terminal: true };
    if (position.isDraw()) return { kind: 'cp', value: 0, line: [], terminal: true };
    let latest = null;
    await exchange(() => {
      engine.postMessage('position fen ' + fen);
      engine.postMessage('go depth ' + REVIEW_DEPTH);
    }, line => line.startsWith('bestmove '), line => {
      const candidate = parseEngineInfo(line);
      if (candidate && (!latest || candidate.depth >= latest.depth)) latest = candidate;
    });
    if (!latest) throw new Error('엔진이 현재 위치의 평가를 반환하지 않았어요.');
    return latest;
  }

  try {
    await exchange(() => engine.postMessage('uci'), line => line === 'uciok');
    engine.postMessage('setoption name MultiPV value 1');
    engine.postMessage('setoption name UCI_LimitStrength value false');
    await exchange(() => engine.postMessage('isready'), line => line === 'readyok');
    return await run(evaluate);
  } finally {
    engine.terminate();
  }
}

export function analyzeReviewPosition(fen, signal) {
  return withReviewEngine(signal, evaluate => evaluate(new Chess(fen)));
}

export function analyzeReview(pgn, color, onProgress, signal, createWorker) {
  return withReviewEngine(signal, async evaluate => {
    const position = new Chess(pgn.moves[0].before);
    let before = await evaluate(position);
    const points = [{ ply: 0, fen: position.fen(), label: '시작', score: timelineScore(before, position.turn(), color) }];
    const moments = [], drills = [];
    const startsAtInitial = position.fen().split(' ')[0] === initialBoard && position.turn() === 'w'
      && position.moveNumber() === 1;
    let phase;
    for (const [index, move] of pgn.moves.entries()) {
      phase = reviewPhase(position, index, startsAtInitial, phase);
      position.move(move.san);
      const after = await evaluate(position);
      const ply = index + 1;
      const moment = reviewMoment(move, before, after, -Infinity);
      const commentary = explainReviewMove(move, before, after, color);
      points.push({ ply, fen: move.after, label: moveLabel(move), score: timelineScore(after, position.turn(), color), move, commentary, phase,
        ownLoss: move.color === color ? reviewMoveLoss(before, after, move, commentary) : null });
      if (moment) {
        const entry = { ...moment, ply, isOwn: move.color === color };
        if (entry.isOwn) drills.push(entry);
        if (commentary?.major) moments.push(entry);
      }
      before = after;
      onProgress(ply, pgn.moves.length);
    }
    return { points, moments, drills, phases: summarizeReviewPhases(points) };
  }, createWorker);
}
