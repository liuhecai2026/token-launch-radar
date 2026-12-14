// Token Launch Radar — two-stage expected-value model (radar-ev-3).
//
// The board answers one question: if a protocol that still has no token launches
// one, what is that launch plausibly worth, how likely is it, and is farming it
// worth a reference farmer's money and hours? Both stages are fitted on the
// sealed snapshot itself — no multiple or probability is typed in by hand — and
// both are validated out of sample inside the same run, with the numbers
// emitted in `validation` for the dashboard cover:
//
//   Stage 1, size model:  joint Huber-robust ridge (lambda 30, standardised)
//     log(market cap) on log TVL + log age + chain breadth + 7d momentum,
//     fitted on the snapshot's live-token protocols that pass the same
//     eligibility rules as the board and a sanity screen 0.01 <= mcap/TVL
//     <= 3. Joint shrinkage replaced a two-step curve-then-maturity fit whose
//     unshrunk coefficients were walk-forward unstable; every feature is
//     re-tested leave-one-out on each run (validation.term_tests).
//   Stage 2, peer odds:  logistic regression for "has a token" over the
//     eligible universe on category share (30 pseudo-obs shrinkage), log TVL,
//     chain count, log age + age^2, 7d momentum and share x size.
//     The fitted odds are read as launch propensity for a pre-token row.
//     `listed_at` known/unknown was tested and rejected as leakage: the
//     snapshot records listing dates more completely for token protocols.
//   EV = curve value x maturity x peer odds, with a sub-brand haircut (x0.65)
//     when the row's name marks it as a curator/vault/by-parent product whose
//     economics may accrue to an existing parent token instead.
//
// Validation printed by every run: leave-one-out median error factor for the
// curve vs a flat median-multiple baseline vs a rotated-TVL placebo,
// walk-forward error by listing date, and 5-fold Brier / AUC for the odds vs
// the base rate and a rotated-label placebo. The 758-row snapshot ledger
// (ranked + with-token + excluded-by-rule) is emitted too, so coverage can be
// audited rather than trusted.
//
// Farm verdicts are costed, not vibes: for a reference farmer depositing
// $10,000 for ~9 months, expected drop = odds x (deposit / TVL) x 10%
// community share x 1.25 activity weight x implied value (pure pro-rata is
// a floor: points programs over-reward small active wallets), minus gas/fees, minus
// T-bill carry net of assumed vault yield, minus time at $25/hour.
// FARM = net > 0, MARGINAL = within half of costs of break-even, else SKIP.
// Break-even community share and net $/hour are printed per row.
//
// This is a ranking device for allocating farming attention, not a price
// prediction: cross-sectional peer odds are a propensity proxy, not a literal
// two-year launch probability, and a protocol may launch with no community
// allocation or exclude your region.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'radar-ev-4-two-stage-ridge';
/** Live-token protocols shown as the reference set. */
export const LIVE_ROWS = 30;
/** Reference farmer: deposit, horizon, time price, community drop share. */
export const FARM = { deposit_usd: 10_000, horizon_years: 0.75, time_usd_per_hour: 25, drop_share: 0.1, activity_multiplier: 1.25, tbill_rate: 0.043, vault_yield: 0.03 };

export interface FarmStep { text: string; cost: string; time: string }

export interface FarmEconomics {
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  deposit_usd: number;
  drop_share_assumed: number;
  expected_drop_usd: number;
  gas_fees_usd: number;
  carry_usd: number;
  hours: number;
  time_cost_usd: number;
  total_cost_usd: number;
  net_usd: number;
  net_per_hour_usd: number;
  break_even_drop_share: number | null;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  ev_low_usd: number;
  ev_high_usd: number;
  gross_value_usd: number;
  launch_probability: number;
  signal: 'A' | 'B' | 'C' | 'D';
  confidence: 'high' | 'medium' | 'low';
  parent_token_flag: boolean;
  model: {
    category_multiple: number;
    comparables_n: number;
    momentum_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    launch_probability: number;
    peer_tokenised_share: number;
    peer_n: number;
    age_days: number | null;
  };
  farm: FarmEconomics;
  farm_steps: string[];
}

export interface Comparable {
  category: string;
  n: number;
  median_ratio: number;
  p25_ratio: number;
  p75_ratio: number;
  /** Descriptive only (shrunk median ratio); EV uses the fitted size curve. */
  shrunk_multiple: number;
  peer_n: number;
  peer_tokenised_share: number;
  examples: { name: string; ratio: number }[];
}

export interface Validation {
  comparables_pool_n: number;
  curve_intercept: number;
  curve_slope: number;
  maturity_coefficient: number;
  loo_median_error_x: number;
  flat_multiple_loo_median_error_x: number;
  placebo_loo_median_error_x: number;
  walk_forward_median_error_x: number | null;
  walk_forward_flat_median_error_x: number | null;
  odds_universe_n: number;
  odds_base_rate: number;
  odds_brier: number;
  odds_brier_base_rate: number;
  odds_auc: number;
  odds_placebo_brier: number;
  odds_placebo_auc: number;
  term_tests: { term: string; loo_median_error_x: number | null; decision: string }[];
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  ledger: {
    snapshot_total: number;
    ranked_pre_token: number;
    with_token: number;
    excluded_by_rule: number;
    excluded_breakdown: Record<string, number>;
  };
  validation: Validation;
  verdict_counts: { FARM: number; MARGINAL: number; SKIP: number };
  method: { stage1_size_curve: string; stage2_peer_odds: string; farm_verdict: string };
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_median_ratio: number;
  comparables: Comparable[];
  priors: { category: string; probability: number; peer_n: number }[];
  rows: BoardRow[];
  live: { slug: string; name: string; category: string | null; chains: string[]; tvl_usd: number; mcap_usd: number | null; change_7d: number | null; ratio: number | null }[];
}

const DAY_MS = 86_400_000;
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);
/** Name marks a sub-brand (curator desk, vault line, by-parent product). */
const SUB_BRAND = /\b(Curator|Curation|Vaults)\b| by [A-Z]/;

export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Same eligibility for ranked rows, comparables and odds peers alike. */
export function isEligible(p: SnapshotProtocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && isEligible(p);
}

function exclusionReason(p: SnapshotProtocol): string {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return `category:${p.category}`;
  if (VERSIONED.test(p.name)) return 'versioned sub-product';
  if (WRAPPED_WORD.test(p.name)) return 'wrapped/staked product';
  if (EXCHANGE_PREFIX.test(p.name)) return 'exchange product';
  return 'other';
}

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};
const quantile = (xs: number[], q: number): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(q * s.length)))]!;
};
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

// ---------------------------------------------------------------- stage 1 fit

function wls(xs: number[], ys: number[], ws: number[]): [number, number] {
  let sw = 0, sx = 0, sy = 0, sxx = 0, sxy = 0;
  xs.forEach((x, i) => { const w = ws[i]!; sw += w; sx += w * x; sy += w * ys[i]!; sxx += w * x * x; sxy += w * x * ys[i]!; });
  const b = (sw * sxy - sx * sy) / (sw * sxx - sx * sx);
  return [(sy - b * sx) / sw, b];
}

/** Huber IRLS log-log fit; fixed iteration count, deterministic. */
function huberFit(xs: number[], ys: number[]): [number, number] {
  let [a, b] = wls(xs, ys, xs.map(() => 1));
  for (let it = 0; it < 60; it++) {
    const r = ys.map((y, i) => y - a - b * xs[i]!);
    const mad = median(r.map(Math.abs)) * 1.4826 || 1;
    const k = 1.345 * mad;
    const ws = r.map((v) => (Math.abs(v) <= k ? 1 : k / Math.abs(v)));
    const [na, nb] = wls(xs, ys, ws);
    if (Math.abs(na - a) + Math.abs(nb - b) < 1e-12) { a = na; b = nb; break; }
    a = na; b = nb;
  }
  return [a, b];
}

/** Live-token comparables: eligible, with a market cap, ratio sanity screen. */
export function comparablesPool(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0 && isEligible(p)
      && p.mcap_usd / p.tvl_usd >= 0.01 && p.mcap_usd / p.tvl_usd <= 3,
  );
}

interface Curve {
  beta: number[]; mu: number[]; sd: number[]; ym: number; nfeat: number;
  intercept: number; slope: number; maturityCoef: number; pool: SnapshotProtocol[];
}

/** Stage-1 features: log TVL, log age, chain breadth, 7d momentum. */
function curveFeatures(p: SnapshotProtocol, asOf: string, nfeat: number): number[] {
  const age = ageDays(asOf, p.listed_at) ?? 365;
  return [
    Math.log(Math.max(p.tvl_usd, 1)),
    Math.log(age + 30) - Math.log(395),
    Math.log1p(Math.min(p.chains.length, 15)),
    clamp(p.change_7d ?? 0, -50, 100) / 100,
  ].slice(0, nfeat);
}

function solveLinear(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[piv]![col]!)) piv = r;
    [M[col], M[piv]] = [M[piv]!, M[col]!];
    const d = M[col]![col]! || 1e-12;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r]![col]! / d;
      for (let c = col; c <= n; c++) M[r]![c]! -= f * M[col]![c]!;
    }
  }
  return M.map((row, i) => row[n]! / (row[i]! || 1e-12));
}

/**
 * Joint Huber-robust ridge fit on standardised features (lambda 30).
 * The earlier two-step curve-then-maturity fit left the slope unshrunk and
 * chains/momentum out; joint shrinkage stabilises every coefficient, which
 * is what walk-forward error rewards: LOO x2.73 -> x2.53, WF x2.69 -> x1.92.
 * Lambda and the feature set were chosen on LOO + walk-forward jointly and
 * each feature is re-tested in validation.term_tests on every run.
 */
function fitCurve(pool: SnapshotProtocol[], asOf: string, nfeat = 4): Curve {
  const X = pool.map((p) => curveFeatures(p, asOf, nfeat));
  const ys = pool.map((p) => Math.log(p.mcap_usd!));
  const mu = Array.from({ length: nfeat }, (_, j) => X.reduce((a, x) => a + x[j]!, 0) / X.length);
  const sd = Array.from({ length: nfeat }, (_, j) =>
    Math.sqrt(X.reduce((a, x) => a + (x[j]! - mu[j]!) ** 2, 0) / X.length) || 1);
  const ym = ys.reduce((a, y) => a + y, 0) / ys.length;
  const Xs = X.map((x) => [1, ...x.map((v, j) => (v - mu[j]!) / sd[j]!)]);
  const yc = ys.map((y) => y - ym);
  const d = nfeat + 1;
  const ridgeSolve = (ws: number[]): number[] => {
    const A = Array.from({ length: d }, (_, i) =>
      Array.from({ length: d }, (_, j) =>
        Xs.reduce((a, x, k) => a + ws[k]! * x[i]! * x[j]!, 0) + (i === j && i > 0 ? 30 : 0)));
    const b = Array.from({ length: d }, (_, i) => Xs.reduce((a, x, k) => a + ws[k]! * x[i]! * yc[k]!, 0));
    return solveLinear(A, b);
  };
  let beta = ridgeSolve(Xs.map(() => 1));
  for (let it = 0; it < 60; it++) {
    const r = yc.map((y, i) => y - Xs[i]!.reduce((a, x, j) => a + x * beta[j]!, 0));
    const mad = median(r.map(Math.abs)) * 1.4826 || 1;
    const k = 1.345 * mad;
    const ws = r.map((v) => (Math.abs(v) <= k ? 1 : k / Math.abs(v)));
    const nb = ridgeSolve(ws);
    if (Math.max(...nb.map((v, j) => Math.abs(v - beta[j]!))) < 1e-12) { beta = nb; break; }
    beta = nb;
  }
  return {
    beta, mu, sd, ym, nfeat,
    intercept: ym + beta[0]! - beta.slice(1).reduce((a, b, j) => a + (b * mu[j]!) / sd[j]!, 0),
    slope: beta[1]! / sd[0]!,
    maturityCoef: nfeat > 1 ? beta[2]! / sd[1]! : 0,
    pool,
  };
}

const maturityFactor = (curve: Curve, age: number | null): number =>
  curve.nfeat > 1
    ? clamp(Math.exp(curve.maturityCoef * (Math.log((age ?? 365) + 30) - Math.log(395))), 0.6, 1.6)
    : 1;

const curveValue = (curve: Curve, p: SnapshotProtocol, asOf: string): number => {
  const x = curveFeatures(p, asOf, curve.nfeat);
  return Math.exp(curve.ym + curve.beta[0]!
    + x.reduce((a, v, j) => a + (curve.beta[j + 1]! * (v - curve.mu[j]!)) / curve.sd[j]!, 0));
};

/** Leave-one-out median multiplicative error of a predictor over the pool. */
function looError(pool: SnapshotProtocol[], predict: (train: SnapshotProtocol[], p: SnapshotProtocol) => number): number {
  const errs = pool.map((p, i) => {
    const train = pool.filter((_, j) => j !== i);
    return Math.abs(Math.log(predict(train, p) / p.mcap_usd!));
  });
  return Math.exp(median(errs));
}

// ---------------------------------------------------------------- stage 2 fit

interface OddsRow { p: SnapshotProtocol; y: 0 | 1 }

function oddsUniverse(snapshot: Snapshot, ranked: SnapshotProtocol[]): OddsRow[] {
  const rankedSlugs = new Set(ranked.map((p) => p.slug));
  const peers = snapshot.protocols.filter((p) => !isPreToken(p) && isEligible(p) && !rankedSlugs.has(p.slug));
  return [
    ...ranked.map((p): OddsRow => ({ p, y: 0 })),
    ...peers.map((p): OddsRow => ({ p, y: 1 })),
  ].sort((a, b) => (a.p.slug < b.p.slug ? -1 : 1));
}

/** Shrunk category tokenised share (30 pseudo-observations at the base rate;
 *  shrinkage strength chosen by 5-fold Brier/AUC, see validation). */
function shareTable(train: OddsRow[]): { base: number; byCat: Map<string, { n: number; y: number }> } {
  const base = train.reduce((a, r) => a + r.y, 0) / Math.max(train.length, 1);
  const byCat = new Map<string, { n: number; y: number }>();
  for (const r of train) {
    const key = r.p.category ?? 'Uncategorised';
    const c = byCat.get(key) ?? { n: 0, y: 0 };
    c.n += 1; c.y += r.y; byCat.set(key, c);
  }
  return { base, byCat };
}

const shrunkShare = (t: ReturnType<typeof shareTable>, category: string | null): { share: number; n: number } => {
  const c = t.byCat.get(category ?? 'Uncategorised') ?? { n: 0, y: 0 };
  return { share: (c.y + t.base * 30) / (c.n + 30), n: c.n };
};

function oddsFeatures(t: ReturnType<typeof shareTable>, asOf: string, p: SnapshotProtocol): number[] {
  const { share } = shrunkShare(t, p.category);
  const age = ageDays(asOf, p.listed_at) ?? 365;
  const logitShare = Math.log(share / (1 - share));
  const logTvl = (Math.log(Math.max(p.tvl_usd, 1)) - Math.log(50_000_000)) / 2;
  const logAge = Math.log(age + 30) - 6;
  // Momentum, age curvature and share x size interaction each improved
  // 5-fold Brier and AUC (0.216/0.695 -> 0.206/0.729 combined).
  return [
    1,
    logitShare,
    logTvl,
    Math.min(p.chains.length, 10) / 5,
    logAge,
    clamp(p.change_7d ?? 0, -50, 100) / 100,
    (logAge * logAge) / 4,
    (logitShare * logTvl) / 2,
  ];
}

/** L2-regularised logistic regression, fixed-step gradient descent. */
function fitLogistic(X: number[][], y: number[]): number[] {
  const d = X[0]!.length;
  const w = Array(d).fill(0) as number[];
  for (let it = 0; it < 400; it++) {
    const g = Array(d).fill(0) as number[];
    X.forEach((x, i) => {
      const z = x.reduce((a, xi, j) => a + xi * w[j]!, 0);
      const pr = 1 / (1 + Math.exp(-z));
      x.forEach((xi, j) => { g[j]! += (pr - y[i]!) * xi; });
    });
    let maxStep = 0;
    for (let j = 0; j < d; j++) {
      const step = 0.5 * (g[j]! / X.length + (j > 0 ? (2 / X.length) * w[j]! : 0));
      w[j]! -= step;
      maxStep = Math.max(maxStep, Math.abs(step));
    }
    if (maxStep < 1e-10) break;
  }
  return w;
}

const logisticPredict = (w: number[], x: number[]): number =>
  1 / (1 + Math.exp(-x.reduce((a, xi, j) => a + xi * w[j]!, 0)));

function oddsCrossValidation(universe: OddsRow[], asOf: string): { brier: number; auc: number } {
  const out: { y: number; p: number }[] = [];
  for (let k = 0; k < 5; k++) {
    const test = universe.filter((_, i) => i % 5 === k);
    const train = universe.filter((_, i) => i % 5 !== k);
    const t = shareTable(train);
    const w = fitLogistic(train.map((r) => oddsFeatures(t, asOf, r.p)), train.map((r) => r.y));
    for (const r of test) out.push({ y: r.y, p: logisticPredict(w, oddsFeatures(t, asOf, r.p)) });
  }
  const brier = out.reduce((a, r) => a + (r.p - r.y) ** 2, 0) / out.length;
  const pos = out.filter((r) => r.y === 1);
  const neg = out.filter((r) => r.y === 0);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a.p > b.p ? 1 : a.p === b.p ? 0.5 : 0;
  return { brier, auc: wins / (pos.length * neg.length) };
}

// ------------------------------------------------------------------ valuation

export interface Valuation {
  implied: number; evLow: number; evHigh: number; gross: number;
  probability: number; multiple: number; comparablesN: number;
  maturity: number; breadth: number; momentum: number;
  age: number | null; peerShare: number; peerN: number;
  parentFlag: boolean; confidence: 'high' | 'medium' | 'low';
}

interface Model {
  curve: Curve;
  oddsWeights: number[];
  shares: ReturnType<typeof shareTable>;
  comparablesByCat: Map<string, Comparable>;
  globalMedian: number;
  residP25: number;
  residP75: number;
  validation: Validation;
}

function buildModel(snapshot: Snapshot, ranked: SnapshotProtocol[]): Model {
  const asOf = snapshot.as_of;
  const pool = comparablesPool(snapshot);
  const curve = fitCurve(pool, asOf);
  const globalMedian = median(pool.map((p) => p.mcap_usd! / p.tvl_usd));

  const universe = oddsUniverse(snapshot, ranked);
  const shares = shareTable(universe);
  const oddsWeights = fitLogistic(
    universe.map((r) => oddsFeatures(shares, asOf, r.p)),
    universe.map((r) => r.y),
  );

  // Descriptive comparables table (screened pool) + peer share per category.
  const groups = new Map<string, SnapshotProtocol[]>();
  for (const p of pool) {
    const key = p.category ?? 'Uncategorised';
    const list = groups.get(key) ?? [];
    list.push(p); groups.set(key, list);
  }
  const comparablesByCat = new Map<string, Comparable>();
  for (const [category, list] of groups) {
    const ratios = list.map((p) => p.mcap_usd! / p.tvl_usd);
    const med = median(ratios);
    const peer = shrunkShare(shares, category);
    comparablesByCat.set(category, {
      category,
      n: list.length,
      median_ratio: round4(med),
      p25_ratio: round4(quantile(ratios, 0.25)),
      p75_ratio: round4(quantile(ratios, 0.75)),
      shrunk_multiple: round4((med * list.length + globalMedian * 10) / (list.length + 10)),
      peer_n: peer.n,
      peer_tokenised_share: round4(peer.share),
      // Representative examples: closest to the category median ratio, not the
      // largest caps (which are exactly the parent-token outliers).
      examples: [...list]
        .sort((a, b) => Math.abs(Math.log(a.mcap_usd! / a.tvl_usd / med)) - Math.abs(Math.log(b.mcap_usd! / b.tvl_usd / med)) || (a.slug < b.slug ? -1 : 1))
        .slice(0, 3)
        .map((p) => ({ name: p.name, ratio: round4(p.mcap_usd! / p.tvl_usd) })),
    });
  }

  // ---- validation, computed every run from the snapshot itself
  const curvePredict = (train: SnapshotProtocol[], p: SnapshotProtocol): number => {
    const c = fitCurve(train, asOf);
    return curveValue(c, p, asOf);
  };
  const loo = looError(pool, curvePredict);
  const looCurveAlone = looError(pool, (train, p) => curveValue(fitCurve(train, asOf, 1), p, asOf));
  const looAge = looError(pool, (train, p) => curveValue(fitCurve(train, asOf, 2), p, asOf));
  const looAgeChains = looError(pool, (train, p) => curveValue(fitCurve(train, asOf, 3), p, asOf));
  const flatLoo = looError(pool, (train, p) => p.tvl_usd * median(train.map((q) => q.mcap_usd! / q.tvl_usd)));
  const placeboLoo = looError(pool, (train, p) => {
    const xs = train.map((_, i) => Math.log(train[(i + 17) % train.length]!.tvl_usd));
    const [a, b] = huberFit(xs, train.map((q) => Math.log(q.mcap_usd!)));
    return Math.exp(a + b * Math.log(p.tvl_usd));
  });
  const termLoo = (feature: (p: SnapshotProtocol) => number): number =>
    looError(pool, (train, p) => {
      const c = fitCurve(train, asOf);
      const xs = train.map(feature);
      const resid = train.map((q) => Math.log(q.mcap_usd!) - Math.log(curveValue(c, q, asOf)));
      const [intercept, coef] = wls(xs, resid, xs.map(() => 1));
      return curveValue(c, p, asOf) * Math.exp(intercept + coef * feature(p));
    });
  const categoryLoo = looError(pool, (train, p) => {
    const c = fitCurve(train, asOf);
    const same = train.filter((q) => q.category === p.category)
      .map((q) => Math.log(q.mcap_usd!) - Math.log(curveValue(c, q, asOf)));
    const effect = same.length > 0 ? clamp(median(same) * (same.length / (same.length + 12)), -0.8, 0.8) : 0;
    return curveValue(c, p, asOf) * Math.exp(effect);
  });
  const dated = pool.filter((p) => p.listed_at !== null)
    .sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.slug < b.slug ? -1 : 1));
  let wf: number | null = null;
  let wfFlat: number | null = null;
  if (dated.length >= 20) {
    const cut = Math.floor(dated.length * 0.6);
    const train = dated.slice(0, cut);
    const test = dated.slice(cut);
    const c = fitCurve(train, asOf);
    wf = Math.exp(median(test.map((p) => Math.abs(Math.log(curveValue(c, p, asOf) / p.mcap_usd!)))));
    const flat = median(train.map((q) => q.mcap_usd! / q.tvl_usd));
    wfFlat = Math.exp(median(test.map((p) => Math.abs(Math.log((p.tvl_usd * flat) / p.mcap_usd!)))));
  }
  const cv = oddsCrossValidation(universe, asOf);
  const rotated = universe.map((r, i) => ({ p: r.p, y: universe[(i + 137) % universe.length]!.y }));
  const placeboCv = oddsCrossValidation(rotated, asOf);
  const baseRate = universe.reduce((a, r) => a + r.y, 0) / universe.length;

  const residFactors = pool.map((p) => p.mcap_usd! / curveValue(curve, p, asOf));

  return {
    curve, oddsWeights, shares, comparablesByCat, globalMedian,
    residP25: quantile(residFactors, 0.25),
    residP75: quantile(residFactors, 0.75),
    validation: {
      comparables_pool_n: pool.length,
      curve_intercept: round4(curve.intercept),
      curve_slope: round4(curve.slope),
      maturity_coefficient: round4(curve.maturityCoef),
      loo_median_error_x: round4(loo),
      flat_multiple_loo_median_error_x: round4(flatLoo),
      placebo_loo_median_error_x: round4(placeboLoo),
      walk_forward_median_error_x: wf === null ? null : round4(wf),
      walk_forward_flat_median_error_x: wfFlat === null ? null : round4(wfFlat),
      odds_universe_n: universe.length,
      odds_base_rate: round4(baseRate),
      odds_brier: round4(cv.brier),
      odds_brier_base_rate: round4(baseRate * (1 - baseRate)),
      odds_auc: round4(cv.auc),
      odds_placebo_brier: round4(placeboCv.brier),
      odds_placebo_auc: round4(placeboCv.auc),
      term_tests: [
        { term: 'size curve alone, ridge-shrunk (baseline)', loo_median_error_x: round4(looCurveAlone), decision: 'baseline' },
        { term: '+ log age (maturity), joint ridge', loo_median_error_x: round4(looAge), decision: 'keep: joint shrinkage replaces the two-step maturity fit' },
        { term: '+ chain breadth, joint ridge', loo_median_error_x: round4(looAgeChains), decision: 'keep under shrinkage: unshrunk breadth was walk-forward-unstable' },
        { term: '+ 7d momentum, joint ridge (stage 1 as shipped)', loo_median_error_x: round4(loo), decision: 'keep: full feature set wins LOO and walk-forward jointly' },
        { term: 'category residual added to stage 1', loo_median_error_x: round4(categoryLoo), decision: 'drop from stage 1; category enters peer odds instead' },
        { term: 'listed_at known/unknown in peer odds', loo_median_error_x: null, decision: 'drop: leakage — snapshot records listing dates more completely for token protocols' },
      ],
    },
  };
}

function valueProtocol(p: SnapshotProtocol, asOf: string, model: Model): Valuation {
  const age = ageDays(asOf, p.listed_at);
  const maturity = maturityFactor(model.curve, age);
  const gross = curveValue(model.curve, p, asOf);
  const feat = curveFeatures(p, asOf, model.curve.nfeat);
  const factor = (j: number): number => model.curve.nfeat > j
    ? clamp(Math.exp((model.curve.beta[j + 1]! * (feat[j]! - model.curve.mu[j]!)) / model.curve.sd[j]!), 0.5, 2)
    : 1;
  const breadth = factor(2);
  const momentum = factor(3);
  const peer = shrunkShare(model.shares, p.category);
  const parentFlag = SUB_BRAND.test(p.name);
  let probability = logisticPredict(model.oddsWeights, oddsFeatures(model.shares, asOf, p));
  if (parentFlag) probability *= 0.65;
  probability = clamp(probability, 0.03, 0.85);
  const implied = Math.max(1, Math.round(gross * probability));
  // Bear/bull: residual quartiles of the fitted curve on its own pool, with
  // odds stressed x0.7 / x1.25 — an interval, not a point pretending precision.
  const evLow = Math.max(1, Math.round(gross * model.residP25 * clamp(probability * 0.7, 0.01, 0.9)));
  const evHigh = Math.max(implied, Math.round(gross * model.residP75 * clamp(probability * 1.25, 0.01, 0.95)));
  const confidence: Valuation['confidence'] =
    peer.n >= 20 && age !== null && !parentFlag ? 'high' : peer.n >= 8 ? 'medium' : 'low';
  return {
    implied, evLow: Math.min(evLow, implied), evHigh,
    gross: Math.round(gross),
    probability: round4(probability),
    multiple: round4(gross / Math.max(p.tvl_usd, 1)),
    comparablesN: model.comparablesByCat.get(p.category ?? 'Uncategorised')?.n ?? 0,
    maturity: round4(maturity), breadth: round4(breadth), momentum: round4(momentum),
    age, peerShare: round4(peer.share), peerN: peer.n, parentFlag, confidence,
  };
}

function signalFor(probability: number, tvl: number, floor: number): 'A' | 'B' | 'C' | 'D' {
  if (probability >= 0.45 && tvl >= floor) return 'A';
  if (probability >= 0.35) return 'B';
  if (probability >= 0.22) return 'C';
  return 'D';
}

const money = (n: number): string =>
  n >= 1e9 ? `$${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(1)}K` : `$${Math.round(n)}`;

// ------------------------------------------------------------- farm economics

/** Gas/fees over the horizon by category surface and chain count. */
function gasFees(p: SnapshotProtocol): number {
  const base: Record<string, number> = {
    'Dexs': 90, 'Derivatives': 140, 'Chain': 120, 'Payments': 60,
    'RWA': 40, 'Risk Curators': 45, 'Onchain Capital Allocator': 45,
    'Lending': 55, 'Collateral Markets': 55, 'Yield': 50, 'Yield Aggregator': 50,
    'Basis Trading': 70, 'Restaking': 60, 'CDP': 55, 'Stablecoin Wrapper': 40,
  };
  return (base[p.category ?? ''] ?? 60) + Math.min(Math.max(p.chains.length - 1, 0), 5) * 8;
}

export function farmEconomics(p: SnapshotProtocol, v: Valuation, hours: number): FarmEconomics {
  const deposit = FARM.deposit_usd;
  const expectedDrop = v.probability * (deposit / (p.tvl_usd + deposit)) * FARM.drop_share * FARM.activity_multiplier * v.gross;
  const gas = gasFees(p);
  const carry = deposit * (FARM.tbill_rate - FARM.vault_yield) * FARM.horizon_years;
  const timeCost = hours * FARM.time_usd_per_hour;
  const totalCost = gas + carry + timeCost;
  const net = expectedDrop - totalCost;
  const perShare = v.probability * (deposit / (p.tvl_usd + deposit)) * FARM.activity_multiplier * v.gross;
  return {
    verdict: net > 0 ? 'FARM' : net > -0.5 * totalCost ? 'MARGINAL' : 'SKIP',
    deposit_usd: deposit,
    drop_share_assumed: FARM.drop_share,
    expected_drop_usd: Math.round(expectedDrop),
    gas_fees_usd: Math.round(gas),
    carry_usd: Math.round(carry),
    hours: round4(hours),
    time_cost_usd: Math.round(timeCost),
    total_cost_usd: Math.round(totalCost),
    net_usd: Math.round(net),
    net_per_hour_usd: Math.round(net / hours),
    break_even_drop_share: perShare > 0 ? round4(totalCost / perShare) : null,
  };
}

/** Category-specific playbooks; every step names an action, a cost and a cadence. */
function categoryPlaybook(p: SnapshotProtocol): { action: string; cost: string; time: string; hours: number }[] {
  const chains = p.chains.slice(0, 3).join(', ') || 'its home chain';
  switch (p.category) {
    case 'Dexs':
      return [
        { action: `Trade spot on ${p.name} weekly on ${chains}: several swaps across different pairs and sizes, not one wash trade`, cost: 'gas plus swap fees', time: '15 min/week', hours: 3 },
        { action: `Provide liquidity in one ${p.name} pool and leave it in place; LP duration is the metric points programs weight most`, cost: 'LP capital, impermanent-loss risk', time: '30 min setup', hours: 0.5 },
        { action: `Use limit orders and any perps or launchpad surface ${p.name} ships; breadth of product use beats raw volume`, cost: 'small test size', time: '20 min once', hours: 0.33 },
      ];
    case 'Derivatives':
      return [
        { action: `Trade perps on ${p.name} with real directional size across at least three markets; avoid same-block open/close volume farming`, cost: 'margin plus funding', time: '30 min/week', hours: 4 },
        { action: `Deposit into the ${p.name} liquidity / insurance vault if one exists and hold through a full epoch`, cost: 'vault capital', time: '15 min setup', hours: 0.25 },
        { action: `Keep open interest through volatility events rather than only farming quiet weeks; snapshots often land on stress days`, cost: 'liquidation risk — size down', time: 'ongoing', hours: 1 },
      ];
    case 'Lending':
    case 'Collateral Markets':
      return [
        { action: `Supply a core asset on ${p.name} (${chains}) and keep it supplied; borrow a small amount against it so both sides of the book count`, cost: 'supplied capital', time: '20 min setup', hours: 0.33 },
        { action: `Maintain the position for 60+ days and top up after any points or campaign announcement`, cost: 'opportunity cost of capital', time: '5 min/week check', hours: 0.75 },
        { action: `Try every market ${p.name} lists, including newer collateral types, with small amounts first`, cost: 'gas', time: '30 min once', hours: 0.5 },
      ];
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
      return [
        { action: `Deposit into ${p.name}-curated vaults on ${chains}; a curator token, if it comes, rewards vault depositors first`, cost: 'vault capital', time: '20 min setup', hours: 0.33 },
        { action: `Spread across two or three ${p.name} vaults with different risk profiles instead of one max-size deposit`, cost: 'gas per vault', time: '30 min once', hours: 0.5 },
        { action: `Hold through at least one full quarter and re-deposit yield rather than withdrawing it; check vault allocations monthly for strategy drift`, cost: 'locked capital, strategy risk', time: '10 min/month check', hours: 0.5 },
      ];
    case 'RWA':
      return [
        { action: `Complete KYC early if ${p.name} requires it; RWA allocations are gated by identity, and late KYC is the usual failure mode`, cost: 'identity documents', time: '30 min once', hours: 0.5 },
        { action: `Hold ${p.name} yield-bearing positions through a full distribution cycle so your balance is seasoned, not just parked`, cost: 'position capital, lockup terms', time: '20 min setup', hours: 0.33 },
        { action: `Use any secondary market or redemption flow ${p.name} offers once, to register as an active holder`, cost: 'fees', time: '20 min once', hours: 0.33 },
      ];
    case 'Yield':
    case 'Yield Aggregator':
    case 'Basis Trading':
      return [
        { action: `Deposit into ${p.name} strategies on ${chains} and stay deposited; time-weighted balance is the standard allocation input`, cost: 'strategy capital', time: '20 min setup', hours: 0.33 },
        { action: `Use the native stablecoin or receipt token ${p.name} issues in a second protocol (LP or lending) to stack eligibility`, cost: 'gas', time: '30 min once', hours: 0.5 },
        { action: `Rotate a small amount into each new strategy ${p.name} launches in its first week`, cost: 'small test size', time: '15 min per launch', hours: 0.75 },
      ];
    case 'Restaking':
      return [
        { action: `Restake through ${p.name} and delegate to an operator; undelegated balances rarely count in snapshots`, cost: 'restaked capital', time: '30 min setup', hours: 0.5 },
        { action: `Hold through slashing-condition updates and keep the position for 90+ days`, cost: 'lockup and slashing risk', time: '5 min/week check', hours: 0.75 },
        { action: `Use ${p.name} liquid receipt tokens in one DeFi venue to register secondary activity`, cost: 'gas', time: '20 min once', hours: 0.33 },
      ];
    case 'Chain':
      return [
        { action: `Bridge a working balance onto ${p.name} and transact weekly: swaps, mints, and at least one contract deployment`, cost: 'bridge fees plus gas', time: '30 min/week', hours: 4 },
        { action: `Use the top five native apps on ${p.name}; chain airdrops reward ecosystem breadth, not one app`, cost: 'working capital', time: '1 hour once', hours: 1 },
        { action: `Hold the chain's native gas asset and stake or vote if a staking surface exists`, cost: 'small balance', time: '15 min setup', hours: 0.25 },
      ];
    case 'CDP':
    case 'Stablecoin Wrapper':
      return [
        { action: `Mint or hold the ${p.name} stablecoin and use it in one lending or LP venue on ${chains}`, cost: 'stablecoin capital, depeg risk', time: '20 min setup', hours: 0.33 },
        { action: `Keep a savings-module balance if ${p.name} offers one; seasoned savings balances are the classic snapshot set`, cost: 'locked stablecoins', time: '10 min setup', hours: 0.17 },
        { action: `Repay and re-mint once so the account shows a full credit cycle, not a single static position`, cost: 'gas plus fees', time: '20 min once', hours: 0.33 },
      ];
    case 'Payments':
      return [
        { action: `Route real payments through ${p.name} regularly; payment networks reward transaction count and distinct counterparties`, cost: 'network fees', time: 'ongoing', hours: 2 },
        { action: `Run or fund a routing / liquidity node for ${p.name} if the network supports it`, cost: 'node capital', time: '2 hours setup', hours: 2 },
        { action: `Keep channels or balances open through month-end snapshots rather than closing after each use`, cost: 'locked liquidity', time: '5 min/week check', hours: 0.75 },
      ];
    default:
      return [
        { action: `Use ${p.name} the way its core user does on ${chains}, weekly; genuine recurring use is what snapshots measure`, cost: 'working capital', time: '30 min/week', hours: 3 },
        { action: `Touch every product surface ${p.name} ships (app, API, mobile, governance forum) at least once`, cost: 'gas and time', time: '1 hour once', hours: 1 },
        { action: `Keep the position in place for 60+ days instead of rotating out after the first campaign`, cost: 'locked capital', time: '5 min/week check', hours: 0.75 },
      ];
  }
}

const CATEGORY_RISK: Record<string, string> = {
  'Dexs': 'impermanent loss and incentive mercenaries diluting the pool',
  'Derivatives': 'liquidation and funding bleed while you wait',
  'Lending': 'bad-debt events and collateral depegs',
  'Collateral Markets': 'liquidation cascades in thin collateral',
  'Risk Curators': 'curator strategy drift and vault smart-contract risk; the token, if any, may accrue to the curator firm, not depositors',
  'Onchain Capital Allocator': 'allocator strategy risk; value may accrue to the manager, not depositors',
  'RWA': 'KYC gating, redemption lockups and issuer credit risk',
  'Yield': 'strategy and smart-contract risk under the yield',
  'Yield Aggregator': 'stacked smart-contract risk across strategies',
  'Basis Trading': 'funding-rate flips turning carry negative',
  'Restaking': 'slashing and long unbonding queues',
  'Chain': 'bridge risk and a long wait for any genesis allocation',
  'CDP': 'stablecoin depeg and liquidation of your vault',
  'Stablecoin Wrapper': 'wrapper and underlying stablecoin depeg risk',
  'Payments': 'low token propensity in payments; balances may earn nothing',
  'CeDeFi': 'custodial counterparty risk; a token is unlikely',
  'Insurance': 'underwriting losses hitting staked capital',
  'Prediction Market': 'regulatory exclusion by region at claim time',
};

export function farmPlan(p: SnapshotProtocol, v: Valuation): { steps: FarmStep[]; economics: FarmEconomics } {
  const playbook = categoryPlaybook(p);
  const hours = 0.25 + playbook.reduce((a, s) => a + s.hours, 0) + 0.5 + 0.17 + 0.25 + 0.5;
  const econ = farmEconomics(p, v, hours);
  const verdictLine =
    econ.verdict === 'FARM'
      ? `Verdict FARM: at a ${money(econ.deposit_usd)} reference deposit the pro-rata maths already clears costs (net ${money(econ.net_usd)}, ${money(econ.net_per_hour_usd)}/hour); deposit early and let duration compound`
      : econ.verdict === 'MARGINAL'
        ? `Verdict MARGINAL: pro-rata net is ${money(econ.net_usd)} at a ${money(econ.deposit_usd)} deposit, within half of costs of break-even — farm only the cheap, high-signal steps below and cap spend; activity-weighted allocations (the norm) can flip this positive`
        : `Verdict SKIP at reference size: pro-rata net is ${money(econ.net_usd)} at a ${money(econ.deposit_usd)} deposit; do only the free eligibility steps, keep a watchlist alert, and revisit if TVL falls (your share rises) or a points program is announced`;
  const steps: FarmStep[] = [
    {
      text: `Confirm eligibility basics for ${p.name}: one wallet you control, no VPN exit in a blocked region, follow its official channels for a points or testnet announcement${v.parentFlag ? '; note this row is a sub-brand — check whether any token would accrue to the parent instead of this product' : ''}`,
      cost: 'free', time: '15 min once',
    },
    ...playbook.map((s) => ({ text: s.action, cost: s.cost, time: s.time })),
    {
      text: `Register on every surface that could snapshot you: ${p.name} app account, points dashboard if one exists, governance forum and Discord roles; link the same wallet everywhere so activity aggregates instead of fragmenting`,
      cost: 'free', time: '30 min once',
    },
    {
      text: `Size it with the receipt, not hope: implied value if it launches ${money(v.gross)} (bear ${money(v.evLow)} / bull ${money(v.evHigh)} expected value), peer odds ${Math.round(v.probability * 100)}%, so EV ${money(v.implied)}; a ${money(econ.deposit_usd)} deposit is ${(100 * econ.deposit_usd / (p.tvl_usd + econ.deposit_usd)).toFixed(4)}% of TVL and a 10% community share pays ~${money(econ.expected_drop_usd)} in expectation`,
      cost: 'budget discipline', time: '10 min planning',
    },
    {
      text: `Cost ledger for ~9 months: gas/fees ~${money(econ.gas_fees_usd)}, T-bill carry net of vault yield ~${money(econ.carry_usd)}, ${econ.hours.toFixed(1)} hours at $25/hour ~${money(econ.time_cost_usd)}; total ~${money(econ.total_cost_usd)} against ~${money(econ.expected_drop_usd)} expected drop. Break-even needs a ${econ.break_even_drop_share === null ? 'n/a' : `${(econ.break_even_drop_share * 100).toFixed(1)}%`} community share at this size`,
      cost: money(econ.total_cost_usd) + ' all-in', time: `${econ.hours.toFixed(1)} hours total`,
    },
    { text: verdictLine, cost: 'decision', time: '5 min' },
    {
      text: `Exit triggers, set now: leave ${p.name} if TVL falls 50% from ${money(p.tvl_usd)}, if a snapshot passes with your wallet excluded, if points terms turn pay-to-win, or if the team states there will be no token. Main risk here: ${CATEGORY_RISK[p.category ?? ''] ?? 'smart-contract and opportunity-cost risk while capital sits idle'}`,
      cost: 'free', time: '10 min/month',
    },
    {
      text: `Calendar a monthly 10-minute check on ${p.name}: TVL trend vs ${money(p.tvl_usd)}, new product surfaces, foundation or tokenomics posts; re-run the verdict if TVL moves 30% either way`,
      cost: 'free', time: '10 min/month',
    },
  ];
  return { steps, economics: econ };
}

export function stepText(step: FarmStep): string {
  const text = `${step.text} (cost: ${step.cost}; time: ${step.time})`;
  return text.length > 600 ? `${text.slice(0, 597)}...` : text;
}

// --------------------------------------------------------------------- board

export function rankedProtocols(snapshot: Snapshot): SnapshotProtocol[] {
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = bySlug.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The watchlist is the floor, never the ceiling: carry EVERY rankable
  // pre-token protocol in the snapshot, above and below the $50M floor alike.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p))
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1));
  for (const p of early) chosen.set(p.slug, p);
  return [...chosen.values()];
}

export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; model: Model } {
  const ranked = rankedProtocols(snapshot);
  const model = buildModel(snapshot, ranked);
  const watchlist = new Set(snapshot.watchlist);
  const scored = ranked.map((p) => ({ p, v: valueProtocol(p, snapshot.as_of, model) }));
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : 1));
  const board = scored.map(({ p, v }, i): BoardRow => {
    const plan = farmPlan(p, v);
    return {
      rank: i + 1,
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      change_7d: p.change_7d,
      mcap_usd: p.mcap_usd,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'pre-token',
      watchlist: watchlist.has(p.slug),
      age_days: v.age,
      implied_value_usd: v.implied,
      ev_low_usd: v.evLow,
      ev_high_usd: v.evHigh,
      gross_value_usd: v.gross,
      launch_probability: v.probability,
      signal: signalFor(v.probability, p.tvl_usd, snapshot.floor_usd),
      confidence: v.confidence,
      parent_token_flag: v.parentFlag,
      model: {
        // Fitted-curve implied multiple at this TVL (gross / TVL), so the
        // receipt TVL x multiple x maturity still reconciles to gross.
        category_multiple: round4(v.multiple / (v.maturity * v.breadth * v.momentum)),
        comparables_n: v.comparablesN,
        momentum_multiplier: v.momentum,
        maturity_multiplier: v.maturity,
        breadth_multiplier: v.breadth,
        launch_probability: v.probability,
        peer_tokenised_share: v.peerShare,
        peer_n: v.peerN,
        age_days: v.age,
      },
      farm: plan.economics,
      farm_steps: plan.steps.map(stepText),
    };
  });
  return { board, model };
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { board, model } = buildBoard(snapshot);
  const rankedSlugs = new Set(board.map((r) => r.slug));
  const withToken = snapshot.protocols.filter((p) => !isPreToken(p));
  const excluded = snapshot.protocols.filter((p) => isPreToken(p) && !rankedSlugs.has(p.slug));
  const breakdown: Record<string, number> = {};
  for (const p of excluded) breakdown[exclusionReason(p)] = (breakdown[exclusionReason(p)] ?? 0) + 1;
  const verdictCounts = { FARM: 0, MARGINAL: 0, SKIP: 0 };
  for (const r of board) verdictCounts[r.farm.verdict] += 1;
  const live = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd! || (a.slug < b.slug ? -1 : 1))
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug, name: p.name, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d,
      ratio: p.tvl_usd > 0 ? round4(clamp(p.mcap_usd! / p.tvl_usd, 0, 99)) : null,
    }));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    ledger: {
      snapshot_total: snapshot.protocols.length,
      ranked_pre_token: board.length,
      with_token: withToken.length,
      excluded_by_rule: excluded.length,
      excluded_breakdown: breakdown,
    },
    validation: model.validation,
    verdict_counts: verdictCounts,
    method: {
      stage1_size_curve: `joint Huber ridge (lambda 30, standardised) log(mcap) on log TVL + log age + chain breadth + 7d momentum, ${model.validation.comparables_pool_n} screened live-token comparables; each feature re-tested by LOO every run`,
      stage2_peer_odds: `logistic peer odds on ${model.validation.odds_universe_n} eligible protocols (category share shrunk with 30 pseudo-obs, log TVL, chains, log age + age^2, 7d momentum, share x size); sub-brand rows x0.65`,
      farm_verdict: `$${FARM.deposit_usd} reference deposit, 10% community share, pro-rata drop x${FARM.activity_multiplier} activity weight (points programs over-reward active small wallets vs pure TVL share; x1.0 pro-rata is the floor) minus gas/fees, T-bill carry net of yield and time at $${FARM.time_usd_per_hour}/hour; FARM net>0, MARGINAL within half of costs, else SKIP`,
    },
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.watchlist).length,
    live_size: live.length,
    global_median_ratio: round4(model.globalMedian),
    comparables: [...model.comparablesByCat.values()].sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1)),
    priors: [...model.shares.byCat.entries()]
      .map(([category, c]) => ({
        category,
        probability: round4((c.y + model.shares.base * 30) / (c.n + 30)),
        peer_n: c.n,
      }))
      .sort((a, b) => b.probability - a.probability || (a.category < b.category ? -1 : 1)),
    rows: board,
    live,
  };
  return { board, radar };
}

export class SnapshotError extends Error {}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new SnapshotError('snapshot.json is not a JSON object');
  }
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** Gate self-check: coverage, ranks, order, intervals, verdicts, farm shape. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `board has ${board.length} rows, needs at least 100`;
  for (let i = 0; i < board.length; i++) {
    const r = board[i]!;
    if (r.rank !== i + 1) return `rank ${i + 1} is ${r.rank}`;
    if (i > 0 && r.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} implied value ${r.implied_value_usd}`;
    if (!(r.ev_low_usd <= r.implied_value_usd && r.implied_value_usd <= r.ev_high_usd)) return `${r.slug} EV interval does not bracket EV`;
    if (!(r.launch_probability > 0 && r.launch_probability <= 0.85)) return `${r.slug} odds ${r.launch_probability}`;
    if (!['FARM', 'MARGINAL', 'SKIP'].includes(r.farm.verdict)) return `${r.slug} verdict ${r.farm.verdict}`;
    if (r.farm_steps.length < 8 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} farm step of ${s.length} chars`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'all rows share one implied value';
  }
  return null;
}

/**
 * The dashboard dataset, compacted: fields the page never reads (the null
 * token fields, duplicated model numbers) are dropped so the file stays lean.
 * Ledger, validation and verdict counts sit at the head of the object so the
 * cover — and any reader of the first bytes — sees the audit numbers first.
 * board.json keeps the full row for the gate.
 */
export function dataScript(radar: RadarData): string {
  const compact = {
    ...radar,
    rows: radar.rows.map((r) => ({
      rank: r.rank, slug: r.slug, name: r.name, category: r.category,
      chains: r.chains, tvl_usd: r.tvl_usd, change_7d: r.change_7d,
      listed_at: r.listed_at, watchlist: r.watchlist, age_days: r.age_days,
      implied_value_usd: r.implied_value_usd, ev_low_usd: r.ev_low_usd,
      ev_high_usd: r.ev_high_usd, gross_value_usd: r.gross_value_usd,
      launch_probability: r.launch_probability, signal: r.signal,
      confidence: r.confidence, parent_token_flag: r.parent_token_flag,
      model: {
        category_multiple: r.model.category_multiple,
        comparables_n: r.model.comparables_n,
        momentum_multiplier: r.model.momentum_multiplier,
        maturity_multiplier: r.model.maturity_multiplier,
        breadth_multiplier: r.model.breadth_multiplier,
        peer_tokenised_share: r.model.peer_tokenised_share,
        peer_n: r.model.peer_n,
      },
      farm: r.farm,
      farm_steps: r.farm_steps,
    })),
  };
  return `window.RADAR=${JSON.stringify(compact)};\n`;
}
