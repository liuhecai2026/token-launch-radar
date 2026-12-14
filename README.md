# Token Launch Radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/liuhecai2026/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/liuhecai2026/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Which pre-token protocols are worth farming **before** the launch?

This entry values every protocol in the sealed DefiLlama snapshot that still
records no token and is not a wrapped, staked or bridged product of one that
trades — the full 40-protocol watchlist (≥ $50M TVL) plus 158 more above and
below the floor, 198 rows in all, every rankable pre-token protocol in the
snapshot — and ranks them by
**expected launch value**, with a concrete farm plan for each. Wrapped,
staked, bridged and exchange products of tokens that already trade are
excluded from every row.

![The board](screenshots/1-board.png)

## The model (two fitted stages, validated in-sample-run)

```
expected value = joint ridge size model(TVL, age, chains, momentum) × peer odds
```

Nothing is typed in by hand: both stages are fitted on the sealed snapshot
itself, and every run re-computes the validation numbers below and emits them
in `zz-data.js` (`ledger`, `validation`, `verdict_counts`) for the dashboard.

- **Ledger** — all 758 snapshot protocols are accounted for: **198 ranked**
  pre-token + **416 with a token** + **144 excluded by rule** (CEX, bridges,
  liquid staking/restaking, versioned or wrapped/staked sub-products,
  exchange products), with the breakdown in the generated data.
- **Stage 1, size model** — joint Huber-robust ridge regression
  (λ=30, standardised features) of `log(market cap)` on log TVL, log age,
  chain breadth and 7-day momentum, fitted on the 78 live-token protocols
  that pass the board's eligibility rules and a sanity screen
  `0.01 ≤ mcap/TVL ≤ 3`. Joint shrinkage replaced the earlier two-step
  curve-then-maturity fit: unshrunk coefficients were walk-forward
  unstable, shrunk ones are not.
- **Stage 2, peer odds** — logistic regression for "has a token" over the
  442 eligible protocols (198 ranked pre-token vs 244 eligible live-token
  peers) on category tokenised share (shrunk with 30 pseudo-observations),
  log TVL, chain count, log age and its square, 7-day momentum, and a
  share×size interaction. Sub-brand rows (curator/vault/by-parent names, e.g. Sentora Curator)
  get a ×0.65 haircut: their economics may accrue to a parent token.
- **Term tests (leave-one-out, re-run every build)** — ridge size curve
  alone ×2.62; + log age ×2.64; + chain breadth ×2.43; + 7-day momentum
  ×2.53 shipped, because the full set wins leave-one-out and walk-forward
  jointly. Category residual still drops out of stage 1 (category enters
  the odds instead); `listed_at` known/unknown was rejected as leakage.
- **Validation** — size-model leave-one-out median error **×2.53** vs
  **×4.33** for a flat median-multiple baseline and **×3.17** for a
  rotated-TVL placebo; walk-forward by listing date **×1.92** vs ×3.71
  flat. Peer odds 5-fold **Brier 0.206 vs 0.247 base rate, AUC 0.729**
  (rotated-label placebo: Brier 0.253, AUC 0.505). Each row also carries a bear/bull EV
  interval from the curve's residual quartiles with odds stressed ×0.7/×1.25.
- **Farm verdicts, costed** — for a $10,000 reference deposit held ~9
  months: expected drop = odds × (deposit/TVL) × 10% community share ×
  implied value × 1.25 activity weight (pure pro-rata is a floor; points
  programs over-reward active small wallets), minus gas/fees, T-bill carry
  net of assumed vault yield, and time at $25/hour. **FARM** net > 0,
  **MARGINAL** within half of costs of break-even, else **SKIP** —
  currently **56 / 48 / 94**. Every row prints net $, net $/hour and the
  break-even community share, and its 10-step plan ends in a cost ledger
  and a verdict-adapted instruction.

Signals: **A** = peer odds ≥ 45% and TVL ≥ $50M, **B** ≥ 35%, **C** ≥ 22%,
**D** below that. Signal is launch propensity; the farm verdict is whether
the maths pays at reference size — they deliberately disagree for giant
TVL, where EV is large but your pro-rata slice is not.

This is a ranking device for allocating farming attention, not investment
advice and not a price prediction. Cross-sectional peer odds are a
propensity proxy, not a literal two-year launch probability. A protocol may
never launch a token, may launch one with no community allocation, or may
exclude your region. Farm plans assume one wallet, genuine use, and
capital you can leave in place.

## Run it

Needs Node.js 22.18 or later (TypeScript runs as-is). No dependencies.

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input input/snapshot.json
```

That writes `out/board.json` (198 ranked rows, each with implied value and
farm plan), `out/zz-data.js`, `out/dashboard/`, `out/screenshots/` and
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
| `dashboard/` | Static page (`index.html`, `app.css`, `app.js`, generated `zz-data.js`) |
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
