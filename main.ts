// Lantern Drift hand-in program (Node 22, standard library only).
//
// The game is the static site under game/ — index.html plus ES modules, no
// build step, no network. This program copies game/ and screenshots/ into
// the output directory and writes dossier.json with the vendored make.fun
// library, exactly as the grader will rebuild it.
//
// Outside the grader:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The scorer's caps for this bounty: only text_max_bytes shapes the dossier
// bytes; the rest refuse an entry the scorer would refuse anyway.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.'));
  console.log(`Lantern Drift: dossier.json written (${dossier.length} bytes, ${shots.length} screenshots)`);
} catch (err) {
  if (err instanceof DossierError) {
    // The grader keeps a run's output from you, so this local message is
    // where a refused dossier (too many screenshots, an oversize image, a
    // missing index.html) gets diagnosed before submitting.
    console.error(`Lantern Drift: dossier refused — ${err.message}`);
    console.error('Check screenshots/ holds 3-4 JPEGs of at most 256 KiB and game/index.html exists.');
    process.exitCode = 1;
  } else {
    throw err;
  }
}
