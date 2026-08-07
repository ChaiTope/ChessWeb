export const MATE_CHART_VALUE = 1000;

function normalizeZero(value) {
  return value === 0 ? 0 : value;
}

export function getSideToMove(fen) {
  const sideToMove = fen?.trim().split(/\s+/)[1];
  if (sideToMove !== 'w' && sideToMove !== 'b') {
    throw new Error(`Invalid FEN side to move: ${sideToMove || 'missing'}`);
  }
  return sideToMove;
}

/**
 * Stockfish reports scores from the side-to-move perspective. Convert both
 * centipawn and mate scores so positive always means an advantage for White.
 */
export function normalizeStockfishScore({ cp = null, mate = null }, sideToMove) {
  if (sideToMove !== 'w' && sideToMove !== 'b') {
    throw new Error(`Invalid side to move: ${sideToMove}`);
  }

  const multiplier = sideToMove === 'b' ? -1 : 1;
  return {
    cp: cp === null ? null : normalizeZero(cp * multiplier),
    mate: mate === null ? null : normalizeZero(mate * multiplier),
  };
}

export function formatEvaluation(cp, mate) {
  if (mate !== null) {
    return mate < 0 ? `-M${Math.abs(mate)}` : `M${mate}`;
  }
  if (cp === null) return '—';
  const pawns = cp / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
}

export function evaluationToChartValue({ cp, mate }) {
  if (mate !== null) return mate < 0 ? -MATE_CHART_VALUE : MATE_CHART_VALUE;
  if (cp === null) return 0;
  return Math.max(-MATE_CHART_VALUE, Math.min(MATE_CHART_VALUE, cp));
}

export function upsertEvaluationHistory(history, evaluation) {
  const existing = history.find(point => point.ply === evaluation.ply);
  if (existing && existing.depth > evaluation.depth) return history;

  return [
    ...history.filter(point => point.ply < evaluation.ply),
    evaluation,
  ].sort((left, right) => left.ply - right.ply);
}

export function trimEvaluationHistory(history, maxPly) {
  if (!history.some(point => point.ply > maxPly)) return history;
  return history.filter(point => point.ply <= maxPly);
}
