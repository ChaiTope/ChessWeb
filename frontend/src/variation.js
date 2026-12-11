import { Chess } from 'chess.js';
import { moveLabel, moveUci } from './review';

export const emptyVariation = { path: [], nodes: {} };
export const variationKey = path => path.join('/');

export function replayVariation(startFen, mainLine, path) {
  const position = new Chess(startFen);
  for (const move of mainLine) position.move(move.san);
  for (const uci of path) position.move(uci);
  return position;
}

export function playVariationMove(variation, position, candidate) {
  if (position.isGameOver()) return null;
  let move;
  try { move = new Chess(position.fen()).move(candidate); }
  catch { return null; }
  const uci = moveUci(move);
  const path = [...variation.path, uci];
  const key = variationKey(path);
  return variation.nodes[key] ? { ...variation, path } : {
    path,
    nodes: { ...variation.nodes, [key]: { uci, label: moveLabel(move) } },
  };
}

export function variationContinuations(variation) {
  const prefix = variation.path.length ? variationKey(variation.path) + '/' : '';
  return Object.entries(variation.nodes)
    .filter(([key]) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/'))
    .map(([, move]) => move);
}
