import ecoOpenings from '../data/ecoOpenings.json';

export function moveToUci(move) {
  if (typeof move === 'string') return move.trim();
  if (!move?.from || !move?.to) return '';
  return `${move.from}${move.to}${move.promotion || ''}`;
}

/**
 * Finds the longest named opening whose complete move sequence is a prefix of
 * the played game. A later non-book move therefore keeps the last confirmed
 * opening, while passing a shorter history (for example after Undo) naturally
 * recalculates the result for that position.
 */
export function identifyOpening(moves, openingIndex = ecoOpenings) {
  if (!Array.isArray(moves) || moves.length === 0) return null;

  const normalizedMoves = moves.map(moveToUci);
  if (normalizedMoves.some(move => !move)) return null;

  for (let length = normalizedMoves.length; length > 0; length -= 1) {
    const match = openingIndex[normalizedMoves.slice(0, length).join(' ')];
    if (match) {
      return {
        eco: match[0],
        name: match[1],
        ply: length,
      };
    }
  }

  return null;
}
