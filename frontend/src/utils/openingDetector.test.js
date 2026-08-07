import { Chess } from 'chess.js';
import { identifyOpening } from './openingDetector';

function play(moves) {
  const game = new Chess();
  moves.forEach(move => game.move(move));
  return game;
}

function identifyGame(game) {
  return identifyOpening(game.history({ verbose: true }));
}

test('identifies the e4 e5 family', () => {
  const opening = identifyGame(play(['e4', 'e5']));

  expect(opening).toMatchObject({ eco: 'C20', name: "King's Pawn Game" });
});

test('selects the longest matching Sicilian variation', () => {
  const opening = identifyGame(play([
    'e4', 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'a6',
  ]));

  expect(opening).toMatchObject({
    eco: 'B90',
    name: 'Sicilian Defense: Najdorf Variation',
    ply: 10,
  });
});

test("identifies the Queen's Gambit family", () => {
  const opening = identifyGame(play(['d4', 'd5', 'c4']));

  expect(opening).toMatchObject({ eco: 'D06', name: "Queen's Gambit" });
});

test('recalculates the opening from the reverted history after Undo', () => {
  const game = play(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6']);
  expect(identifyGame(game)).toMatchObject({
    eco: 'C55',
    name: 'Italian Game: Two Knights Defense',
  });

  game.undo();

  expect(identifyGame(game)).toMatchObject({ eco: 'C50', name: 'Italian Game' });
});

test('keeps the last confirmed opening after leaving the data line', () => {
  const openingIndex = {
    'e2e4 c7c5': ['B20', 'Sicilian Defense'],
  };
  const confirmedOpening = identifyOpening(['e2e4', 'c7c5'], openingIndex);

  expect(identifyOpening(['e2e4', 'c7c5', 'a2a3'], openingIndex))
    .toEqual(confirmedOpening);
});

test('returns no opening for an empty history', () => {
  expect(identifyOpening([])).toBeNull();
});
