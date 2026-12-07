// Umbra Telegraph — the entrypoint: hand the game in.
// Copies game/ and screenshots/ from this repository to the output
// directory and writes output/dossier.json with buildDossier from the
// kit's vendor library. Standard library only; no network, no writes
// outside the output directory, no timestamps in the output bytes.

import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const REPO = dirname(fileURLToPath(import.meta.url));

// The grader's caps, from the competition kit (level 104).
const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

export async function copyGame(outDir: string): Promise<void> {
  // The grader's /output is a root-owned mount: the program may write
  // inside it but cannot remove, rename or chmod /output itself, so clear
  // only the entries inside it — never the directory itself.
  await mkdir(outDir, { recursive: true });
  for (const name of await readdir(outDir)) {
    await rm(join(outDir, name), { recursive: true, force: true });
  }
  await mkdir(join(outDir, 'game'), { recursive: true });
  await mkdir(join(outDir, 'screenshots'), { recursive: true });
  await cp(join(REPO, 'game'), join(outDir, 'game'), { recursive: true });
  const shots = (await readdir(join(REPO, 'screenshots')))
    .filter((n) => !n.startsWith('.'))
    .sort();
  for (const name of shots) {
    await cp(join(REPO, 'screenshots', name), join(outDir, 'screenshots', name));
  }
}

export async function writeDossier(outDir: string): Promise<void> {
  const dossier = buildDossier(outDir, DOSSIER_CAPS);
  await writeFile(join(outDir, 'dossier.json'), dossier);
}

async function main(): Promise<void> {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  await copyGame(outDir);
  await writeDossier(outDir);
  console.log(`Umbra Telegraph handed in to ${outDir}`);
}

await main();
