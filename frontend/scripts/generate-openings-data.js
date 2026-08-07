const fs = require('fs');
const path = require('path');
const { Chess } = require('chess.js');

const sourceDirectory = process.argv[2];
const outputPath = path.resolve(
  __dirname,
  process.argv[3] || '../src/data/ecoOpenings.json',
);

if (!sourceDirectory) {
  console.error('Usage: node scripts/generate-openings-data.js <chess-openings-directory> [output-file]');
  process.exit(1);
}

const openings = {};
let sourceEntries = 0;

for (const volume of ['a', 'b', 'c', 'd', 'e']) {
  const filePath = path.resolve(sourceDirectory, `${volume}.tsv`);
  const [, ...rows] = fs.readFileSync(filePath, 'utf8').trim().split(/\r?\n/);

  for (const row of rows) {
    const firstTab = row.indexOf('\t');
    const secondTab = row.indexOf('\t', firstTab + 1);
    const eco = row.slice(0, firstTab);
    const name = row.slice(firstTab + 1, secondTab);
    const pgn = row.slice(secondTab + 1);
    const game = new Chess();

    game.loadPgn(pgn);
    const uci = game.history({ verbose: true })
      .map(move => `${move.from}${move.to}${move.promotion || ''}`)
      .join(' ');

    if (!uci) {
      throw new Error(`Opening has no moves: ${eco} ${name}`);
    }

    if (openings[uci]) {
      throw new Error(`Duplicate move sequence: ${uci}`);
    }

    openings[uci] = [eco, name];
    sourceEntries += 1;
  }
}

const sortedOpenings = Object.fromEntries(
  Object.entries(openings).sort(([left], [right]) => left.localeCompare(right)),
);

fs.writeFileSync(outputPath, `${JSON.stringify(sortedOpenings)}\n`, 'utf8');
console.log(`Generated ${sourceEntries} openings at ${outputPath}`);
