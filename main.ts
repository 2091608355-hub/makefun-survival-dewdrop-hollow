// Hand-in for Dewdrop Hollow.
// Copies game/ and screenshots/ into the output directory and writes
// dossier.json there with the kit's buildDossier. Node 22, stdlib only.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output.

import { cpSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the bounty sets for an entry: 160 KiB of dossier text, at most
// 4 screenshots of 256 KiB each, game/ at most 993 entries / 48 MiB,
// every game path at most 1,000 bytes.
const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  const from = join(here, name);
  const to = join(outDir, name);
  cpSync(from, to, { recursive: true });
  console.log(`copied ${name}/`);
}

function main(): void {
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  copyTree('game');
  copyTree('screenshots');

  let dossier: Uint8Array;
  try {
    dossier = buildDossier(outDir, caps);
  } catch (err) {
    if (err instanceof DossierError) {
      console.error(`dossier refused: ${err.message}`);
    } else {
      console.error(err);
    }
    process.exit(1);
  }
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  const size = statSync(join(outDir, 'dossier.json')).size;
  console.log(`wrote dossier.json (${size} bytes) to ${outDir}`);
}

main();
