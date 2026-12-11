import { Chess } from 'chess.js';
import { emptyVariation, playVariationMove, replayVariation, variationContinuations } from './variation';

test('replay begins before the target move and accepts both sides; undo preserves alternatives', () => {
  const original = new Chess();
  const live = [original.move('e4'), original.move('e5'), original.move('Nf3')];
  const starting = new Chess().fen();
  const fork = replayVariation(starting, live.slice(0, 1), []);
  expect(fork.turn()).toBe('b');
  const one = playVariationMove(emptyVariation, fork, 'c5');
  const two = playVariationMove(one, replayVariation(starting, live.slice(0, 1), one.path), 'Nf3');
  expect(two.path).toEqual(['c7c5', 'g1f3']);
  expect(original.history()).toEqual(['e4', 'e5', 'Nf3']);
  const branch = playVariationMove({ ...two, path: [] }, fork, 'e6');
  expect(variationContinuations({ ...branch, path: [] }).map(m => m.label)).toEqual(['1...c5', '1...e6']);
  expect(variationContinuations({ ...branch, path: ['c7c5'] }).map(m => m.label)).toEqual(['2.Nf3']);
});

test('blocks illegal moves and accepts explicit underpromotion', () => {
  const position = new Chess('7k/P7/8/8/8/8/8/7K w - - 0 1');
  expect(playVariationMove(emptyVariation, position, 'a7c8q')).toBeNull();
  const played = playVariationMove(emptyVariation, position, 'a7a8n');
  expect(replayVariation(position.fen(), [], played.path).get('a8').type).toBe('n');
});