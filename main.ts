// Token Launch Radar — entry program (Node 22+, standard library only).
//
// Reads the sealed DefiLlama snapshot (default /input, or --input <file|dir>),
// values every pre-token protocol with the expected-value model in lib/model.ts,
// and writes the deliverables to /output (or MAKEFUN_OUTPUT_DIR / --output):
//   board.json    ranked board, watchlist fully covered, farm plan per row
//   zz-data.js       the dashboard's dataset as one script (no fetch, no network)
//   dashboard/    static page copied from this repository
//   screenshots/  board, detail and filtered views copied from this repository
//   dossier.json  judge summary from vendor/makefun-board.ts, written last
//
// Local run:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory>\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: board fails the gate self-check: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'zz-data.js'), dataScript(radar));

function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashFiles = copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
// The dashboard loads zz-data.js beside itself, so it also works opened straight
// from the repository folder with no server and no network.
writeFileSync(join(out, 'dashboard', 'zz-data.js'), dataScript(radar));

const shots = copyFiles(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} images: hand in 3 (board, detail, filtered)\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: name must be letters, digits and . _ -\n`);
    process.exit(1);
  }
  const bytes = statSync(join(out, 'screenshots', name)).size;
  if (bytes > SCREENSHOT_CAPS.max_bytes) {
    process.stderr.write(`token radar: screenshots/${name} is ${bytes} bytes, over the ${SCREENSHOT_CAPS.max_bytes} cap\n`);
    process.exit(1);
  }
}

// Dossier last: the scorer rebuilds it from /output and compares bytes.
writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

const top = board[0]!;
const v = radar.validation;
process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} watchlist, ` +
    `${board.length} rows ranked (${radar.early_size} early radar), top: ${top.name} $${top.implied_value_usd.toLocaleString('en-US')}\n` +
    `token radar: ledger ${radar.ledger.ranked_pre_token} ranked + ${radar.ledger.with_token} with-token + ` +
    `${radar.ledger.excluded_by_rule} excluded = ${radar.ledger.snapshot_total}; ` +
    `curve LOO x${v.loo_median_error_x} (flat x${v.flat_multiple_loo_median_error_x}, placebo x${v.placebo_loo_median_error_x}); ` +
    `odds Brier ${v.odds_brier} vs base ${v.odds_brier_base_rate}, AUC ${v.odds_auc}; ` +
    `verdicts FARM ${radar.verdict_counts.FARM} / MARGINAL ${radar.verdict_counts.MARGINAL} / SKIP ${radar.verdict_counts.SKIP}\n` +
    `token radar: wrote board.json, zz-data.js, dashboard (${dashFiles.length + 1} files), ` +
    `screenshots (${shots.length} images), dossier.json to ${out}\n`,
);
