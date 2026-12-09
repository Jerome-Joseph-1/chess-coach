// Writes pipeline/data/deck-tree.json: every position of the coach's opening lines where it is the user's move,
// with the moves the lines play there and the coach's note on each. pipeline/decks.py grades it into decks.
// Usage: npx vite-node scripts/export-deck-tree.ts
import { mkdirSync, writeFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { OPENINGS } from '../src/content/catalog';
import { epd } from '../src/opening/epd';
import { nameAt } from '../src/opening/index';
import { FAMILIES } from '../src/opening/notes';

const OUT = 'pipeline/data/deck-tree.json';

interface Node {
  /** The moves from the start that reach the position, the opponent's last one included. */
  line: string[];
  fen: string;
  /** The opening's name at this position, e.g. "Caro-Kann Defense: Advance Variation". */
  name: string | null;
  /** The moves the coach's lines play here, with the note on each when there is one. */
  moves: Record<string, string | null>;
}

const split = (line: string) => line.split(' ').filter(Boolean);

function treeOf(opening: (typeof OPENINGS)[number]): Node[] {
  const nodes = new Map<string, Node>();
  // Walks a line from the start; at each position where it is the user's move, records the move played and,
  // on the line's last move, the note on it.
  const add = (sans: string[], note: string | null) => {
    const chess = new Chess();
    sans.forEach((san, i) => {
      if (chess.turn() === opening.side) {
        const key = epd(chess.fen());
        const node = nodes.get(key) ?? { line: chess.history(), fen: chess.fen(), name: null, moves: {} };
        const last = i === sans.length - 1;
        if (last && note) node.moves[san] ??= note;
        else if (!(san in node.moves)) node.moves[san] = null;
        nodes.set(key, node);
      }
      chess.move(san);
    });
  };
  for (const family of FAMILIES[opening.id]) {
    const first = split(family.lines[0]);
    for (const [after, note] of Object.entries(family.notes)) add([...first, ...split(after)], note);
    // A family's plan is said where the family starts: it is the note on the move that starts it.
    for (const line of family.lines) add(split(line), family.plan);
  }
  for (const node of nodes.values()) node.name = nameAt(node.line)?.name ?? null;
  return [...nodes.values()];
}

const tree = Object.fromEntries(OPENINGS.map((o) => [o.id, { side: o.side, nodes: treeOf(o) }]));
mkdirSync('pipeline/data', { recursive: true });
writeFileSync(OUT, JSON.stringify(tree));
console.log(OPENINGS.map((o) => `${o.id}: ${tree[o.id].nodes.length} positions`).join(', '));
