# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/liuhecai2026/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/liuhecai2026/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Which pre-token protocols are worth farming **before** the launch?

This entry values every protocol in the sealed DefiLlama snapshot that still
records no token — the full 40-protocol watchlist (≥ $50M TVL) plus 138
early-radar protocols below the floor, 178 rows in all — and ranks them by
**expected launch value**, with a concrete farm plan for each. Wrapped,
staked, bridged and exchange products of tokens that already trade are
excluded from every row.

![The board](screenshots/1-board.png)

## The model

```
expected value = TVL × category multiple × momentum × maturity × breadth × P(launch)
```

- **Category multiple** — median market-cap / TVL of live-token protocols in
  the same DefiLlama category inside the same snapshot (TVL ≥ $10M, ratios
  winsorised at 2×), shrunk toward the global median (0.17×) with six
  pseudo-observations and capped at 2.5× the global median, so a category
  with one small live token cannot hand its peers a bubble multiple.
- **Momentum** — `1 + clamp(change_7d, −50, +100) / 100 × 0.35`.
- **Maturity** — `0.55 + 0.45 × min(age_days, 1095) / 1095`; unknown listing
  date counts as one year. Seasoned TVL is more likely to survive to launch.
- **Breadth** — +2% per additional chain, capped at +20%.
- **P(launch)** — a stated prior per category (points-driven trading venues
  launch often; regulated balance-sheet businesses rarely), decayed with age
  and lifted for very large TVL. Every prior is printed on the dashboard.

Signals: **A** = P(launch) ≥ 45% and TVL ≥ $50M (farm first), **B** ≥ 35%,
**C** ≥ 22%, **D** below that.

This is a ranking device for allocating farming attention, not investment
advice and not a price prediction. A protocol may never launch a token, may
launch one with no community allocation, or may exclude your region. Farm
plans assume one wallet, genuine use, and capital you can leave in place.

## Run it

Needs Node.js 22.18 or later (TypeScript runs as-is). No dependencies.

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json
```

That writes `out/board.json` (178 ranked rows, each with implied value and
farm plan), `out/data.js`, `out/dashboard/`, `out/screenshots/` and
`out/dossier.json` (via `vendor/makefun-board.ts`, written last).

Open `dashboard/index.html` — or `out/dashboard/index.html` — straight from
disk. It renders with no network: search, category / chain / signal filters,
five sort orders, a watchlist toggle, and a detail view per protocol with the
valuation build-up and farm plan. Deep links: `#/p/<slug>` opens a protocol,
`?view=filtered` presets the signal-A watchlist view.

## Layout

| Path | What |
| --- | --- |
| `main.ts` | Entry program: snapshot in, deliverables out |
| `lib/model.ts` | Comparables, valuation model, farm playbooks, gate self-check |
| `vendor/makefun-board.ts` | make.fun kit library (dossier builder), unmodified |
| `dashboard/` | Static page (`index.html`, `app.css`, `app.js`, generated `data.js`) |
| `screenshots/` | Board, protocol detail, filtered view |
| `input/snapshot.json` | Sealed DefiLlama snapshot the board is built from |
| `board.json`, `dossier.json` | Generated outputs, committed for inspection |
| `LICENSE` | MIT |

Data: DefiLlama `https://api.llama.fi/protocols`, sealed snapshot dated
2026-11-14 (see `input/snapshot.json` for the exact fetch time). No protocol
data is fabricated; every figure on the dashboard derives from that file.

## Submission status

Built and validated locally; **not yet submitted**. Remaining steps, each
waiting on the owner's confirmation:

1. Create a public GitHub repository (created after the competition opened),
   push this tree, note the commit SHA. The repo owner must match the
   make.fun account's GitHub login, or the commit must carry
   `.makefun/owner.json` naming the account wallet.
2. Create a make.fun account with a Solana wallet (sign-in with Solana).
   The bounty charges **no entry fee** (`entry_fee: null` in the published
   requirements); the wallet is where a prize would be paid.
3. Bundle the agent session transcripts with the kit CLI
   (`node cli/makefun.mjs bundle`) — make.fun requires them to prove the
   entrant's own agent built the entry. Personal details can be redacted with
   `--redact`; secrets, emails, usernames and home paths are stripped by the
   bundler. Transcripts are not published, but they are uploaded and read by
   reviewers, so this step needs explicit owner consent.
4. Run the kit's `check`, then `submit` before the deadline
   (2026-12-14 10:00 UTC). At most 5 submissions a day, 10 in all; the last
   one counts.
