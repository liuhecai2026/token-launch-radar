// Token Launch Radar — valuation model.
//
// The board answers one question: if a protocol that still has no token launches
// one, what is that launch plausibly worth, and how likely is it to happen?
//
//   implied_value = TVL x category_multiple x momentum x maturity x breadth
//                   x launch_probability
//
// - category_multiple: the median market-cap / TVL ratio of live-token protocols
//   in the same DefiLlama category inside the same sealed snapshot (TVL >= $10M,
//   ratios winsorised at 3.0), shrunk toward the global median with a
//   pseudo-count of 4 so thin categories do not swing the board.
// - momentum: 1 + clamp(change_7d, -50, +100) / 100 * 0.35.
// - maturity: 0.55 + 0.45 * min(age_days, 1095) / 1095; unknown age counts as
//   one year. Older, battle-tested TVL is worth more at launch.
// - breadth: 1 + 0.02 per extra chain, capped at +20%.
// - launch_probability: a documented prior per category (below), decayed
//   mildly with age (a protocol that has run for years without a token is
//   telling you something) and lifted slightly for very large TVL.
//
// Every constant is stated on the dashboard's methodology section. The model is
// a ranking device, not a price prediction: it orders the watchlist so a farmer
// spends attention where expected launch value per hour is highest.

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

export const MODEL_VERSION = 'radar-ev-1';

/** Pre-token protocols below the watchlist floor carried on the early radar. */
export const EARLY_ROWS = 180;
/** Live-token protocols shown as the comparables reference set. */
export const LIVE_ROWS = 30;

export interface FarmStep {
  text: string;
  cost: string;
  time: string;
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
  gross_value_usd: number;
  launch_probability: number;
  signal: 'A' | 'B' | 'C' | 'D';
  model: {
    category_multiple: number;
    comparables_n: number;
    momentum_multiplier: number;
    maturity_multiplier: number;
    breadth_multiplier: number;
    launch_probability: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

export interface Comparable {
  category: string;
  n: number;
  median_ratio: number;
  shrunk_multiple: number;
  examples: { name: string; ratio: number }[];
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  global_median_ratio: number;
  comparables: Comparable[];
  priors: { category: string; probability: number }[];
  rows: BoardRow[];
  live: { slug: string; name: string; category: string | null; chains: string[]; tvl_usd: number; mcap_usd: number | null; change_7d: number | null; ratio: number | null }[];
}

/**
 * Launch-probability priors by category: the chance a pre-token protocol in
 * this category issues a tradeable token with a community allocation within
 * roughly two years. Judgment calls, stated openly so a reader can disagree:
 * points-driven trading venues (DEXs, derivatives) launch often; regulated or
 * balance-sheet businesses (RWA, payments, CeDeFi) launch rarely; curators and
 * allocators sit in between because their token would govern vault fees.
 */
export const LAUNCH_PRIORS: Record<string, number> = {
  'Dexs': 0.55,
  'Derivatives': 0.55,
  'Chain': 0.6,
  'Lending': 0.5,
  'Restaking': 0.5,
  'Collateral Markets': 0.45,
  'Yield': 0.45,
  'Yield Aggregator': 0.45,
  'Basis Trading': 0.4,
  'Governance Incentives': 0.4,
  'Options': 0.4,
  'Prediction Market': 0.5,
  'NFT Marketplace': 0.35,
  'Onchain Capital Allocator': 0.35,
  'RWA': 0.35,
  'Bridge': 0.35,
  'Cross Chain Bridge': 0.35,
  'Risk Curators': 0.3,
  'Insurance': 0.3,
  'CDP': 0.3,
  'Liquid Staking': 0.3,
  'CeDeFi': 0.25,
  'Payments': 0.2,
  'Staking Pool': 0.2,
  'Stablecoin Wrapper': 0.15,
  'Indexes': 0.3,
  'Privacy': 0.35,
  'Token Locker': 0.3,
  'Launchpad': 0.5,
  'Gaming': 0.4,
  'SocialFi': 0.45,
  'AI Agents': 0.5,
};
export const DEFAULT_PRIOR = 0.3;

const DAY_MS = 86_400_000;
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/;
const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking',
  'Restaked BTC', 'CEX',
]);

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

/**
 * Whether a protocol belongs on a launch radar at all: no token recorded, and
 * not a wrapped / staked / bridged product of a token that already trades
 * (the same exclusion the watchlist definition uses, applied to every row).
 */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIX.test(p.name)) return false;
  return true;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));

/** Category multiples from the snapshot's own live-token protocols. */
export function buildComparables(snapshot: Snapshot): { globalMedian: number; byCategory: Map<string, Comparable> } {
  const live = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd >= 10_000_000,
  );
  const ratio = (p: SnapshotProtocol): number => clamp(p.mcap_usd! / p.tvl_usd, 0, 2);
  const globalMedian = live.length > 0 ? median(live.map(ratio)) : 0.17;
  const groups = new Map<string, SnapshotProtocol[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorised';
    const list = groups.get(key) ?? [];
    list.push(p);
    groups.set(key, list);
  }
  const byCategory = new Map<string, Comparable>();
  for (const [category, list] of groups) {
    const ratios = list.map(ratio);
    const med = median(ratios);
    // Shrink toward the global median (6 pseudo-observations of prior weight)
    // and cap at 2.5x the global median: a category with one small live token
    // must not hand every pre-token peer a bubble multiple.
    const shrunk = Math.min(
      (med * list.length + globalMedian * 6) / (list.length + 6),
      globalMedian * 2.5,
    );
    const examples = [...list]
      .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
      .slice(0, 3)
      .map((p) => ({ name: p.name, ratio: round4(ratio(p)) }));
    byCategory.set(category, {
      category,
      n: list.length,
      median_ratio: round4(med),
      shrunk_multiple: round4(shrunk),
      examples,
    });
  }
  return { globalMedian, byCategory };
}

export interface Valuation {
  implied: number;
  gross: number;
  probability: number;
  multiple: number;
  comparablesN: number;
  momentum: number;
  maturity: number;
  breadth: number;
  age: number | null;
}

export function valueProtocol(
  p: SnapshotProtocol,
  asOf: string,
  comparables: { globalMedian: number; byCategory: Map<string, Comparable> },
): Valuation {
  const comp = p.category !== null ? comparables.byCategory.get(p.category) : undefined;
  const multiple = comp !== undefined ? comp.shrunk_multiple : comparables.globalMedian;
  const age = ageDays(asOf, p.listed_at);
  const growth = clamp(typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : 0, -50, 100);
  const momentum = 1 + (growth / 100) * 0.35;
  const ageForModel = age ?? 365;
  const maturity = 0.55 + 0.45 * (Math.min(ageForModel, 1095) / 1095);
  const breadth = 1 + Math.min(Math.max(p.chains.length - 1, 0), 10) * 0.02;
  const gross = p.tvl_usd * multiple * momentum * maturity * breadth;

  const prior = (p.category !== null ? LAUNCH_PRIORS[p.category] : undefined) ?? DEFAULT_PRIOR;
  const ageYears = ageForModel / 365;
  const ageDecay = Math.exp(-Math.max(ageYears - 1, 0) / 8);
  const sizeLift = p.tvl_usd >= 500_000_000 ? 1.15 : p.tvl_usd >= 100_000_000 ? 1.07 : 1;
  const probability = clamp(prior * ageDecay * sizeLift, 0.03, 0.85);

  return {
    implied: Math.max(1, Math.round(gross * probability)),
    gross: Math.round(gross),
    probability: round4(probability),
    multiple: round4(multiple),
    comparablesN: comp?.n ?? 0,
    momentum: round4(momentum),
    maturity: round4(maturity),
    breadth: round4(breadth),
    age,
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

/** Category-specific farming playbooks; every step names an action, a cost and a cadence. */
function categoryPlaybook(p: SnapshotProtocol): { action: string; cost: string; time: string }[] {
  const chains = p.chains.slice(0, 3).join(', ') || 'its home chain';
  const size = p.tvl_usd >= 500_000_000 ? 'a mid four-figure position' : p.tvl_usd >= 100_000_000 ? 'a low four-figure position' : 'a three-figure position';
  switch (p.category) {
    case 'Dexs':
      return [
        { action: `Trade spot on ${p.name} weekly on ${chains}: several swaps across different pairs and sizes, not one wash trade`, cost: 'gas plus swap fees', time: '15 min/week' },
        { action: `Provide liquidity in one ${p.name} pool and leave it in place; LP duration is the metric points programs weight most`, cost: size + ' of LP capital', time: '30 min setup' },
        { action: `Use limit orders and any perps or launchpad surface ${p.name} ships; breadth of product use beats raw volume`, cost: 'small test size', time: '20 min once' },
      ];
    case 'Derivatives':
      return [
        { action: `Trade perps on ${p.name} with real directional size across at least three markets; avoid same-block open/close volume farming`, cost: 'margin plus funding', time: '30 min/week' },
        { action: `Deposit into the ${p.name} liquidity / insurance vault if one exists and hold through a full epoch`, cost: size, time: '15 min setup' },
        { action: `Keep open interest through volatility events rather than only farming quiet weeks; snapshots often land on stress days`, cost: 'risk-managed margin', time: 'ongoing' },
      ];
    case 'Lending':
    case 'Collateral Markets':
      return [
        { action: `Supply a core asset on ${p.name} (${chains}) and keep it supplied; borrow a small amount against it so both sides of the book count`, cost: size + ' supplied', time: '20 min setup' },
        { action: `Maintain the position for 60+ days and top up after any points or campaign announcement`, cost: 'opportunity cost of capital', time: '5 min/week check' },
        { action: `Try every market ${p.name} lists, including newer collateral types, with small amounts first`, cost: 'gas', time: '30 min once' },
      ];
    case 'Risk Curators':
    case 'Onchain Capital Allocator':
      return [
        { action: `Deposit into ${p.name}-curated vaults on ${chains}; curator tokens, if they come, reward vault depositors first`, cost: size + ' in vaults', time: '20 min setup' },
        { action: `Spread across two or three ${p.name} vaults with different risk profiles instead of one max-size deposit`, cost: 'gas per vault', time: '30 min once' },
        { action: `Hold through at least one full quarter and re-deposit yield rather than withdrawing it`, cost: 'locked capital', time: '5 min/month check' },
      ];
    case 'RWA':
      return [
        { action: `Complete KYC early if ${p.name} requires it; RWA allocations are gated by identity, and late KYC is the usual failure mode`, cost: 'identity documents', time: '30 min once' },
        { action: `Hold ${p.name} yield-bearing positions through a full distribution cycle so your balance is seasoned, not just parked`, cost: size, time: '20 min setup' },
        { action: `Use any secondary market or redemption flow ${p.name} offers once, to register as an active holder`, cost: 'fees', time: '20 min once' },
      ];
    case 'Yield':
    case 'Yield Aggregator':
    case 'Basis Trading':
      return [
        { action: `Deposit into ${p.name} strategies on ${chains} and stay deposited; time-weighted balance is the standard allocation input`, cost: size, time: '20 min setup' },
        { action: `Use the native stablecoin or receipt token ${p.name} issues in a second protocol (LP or lending) to stack eligibility`, cost: 'gas', time: '30 min once' },
        { action: `Rotate a small amount into each new strategy ${p.name} launches in its first week`, cost: 'small test size', time: '15 min per launch' },
      ];
    case 'Restaking':
      return [
        { action: `Restake through ${p.name} and delegate to an operator; undelegated balances rarely count in snapshots`, cost: size + ' restaked', time: '30 min setup' },
        { action: `Hold through slashing-condition updates and keep the position for 90+ days`, cost: 'lockup risk', time: '5 min/week check' },
        { action: `Use ${p.name} liquid receipt tokens in one DeFi venue to register secondary activity`, cost: 'gas', time: '20 min once' },
      ];
    case 'Chain':
      return [
        { action: `Bridge a working balance onto ${p.name} and transact weekly: swaps, mints, and at least one contract deployment`, cost: 'bridge fees plus gas', time: '30 min/week' },
        { action: `Use the top five native apps on ${p.name}; chain airdrops reward ecosystem breadth, not one app`, cost: size + ' working capital', time: '1 hour once' },
        { action: `Hold the chain's native gas asset and stake or vote if a staking surface exists`, cost: 'small balance', time: '15 min setup' },
      ];
    case 'CDP':
    case 'Stablecoin Wrapper':
      return [
        { action: `Mint or hold the ${p.name} stablecoin and use it in one lending or LP venue on ${chains}`, cost: size + ' of stablecoin', time: '20 min setup' },
        { action: `Keep a savings-module balance if ${p.name} offers one; seasoned savings balances are the classic snapshot set`, cost: 'locked stablecoins', time: '10 min setup' },
        { action: `Repay and re-mint once so the account shows a full credit cycle, not a single static position`, cost: 'gas plus fees', time: '20 min once' },
      ];
    case 'Payments':
      return [
        { action: `Route real payments through ${p.name} regularly; payment networks reward transaction count and distinct counterparties`, cost: 'network fees', time: 'ongoing' },
        { action: `Run or fund a routing / liquidity node for ${p.name} if the network supports it`, cost: 'node capital', time: '2 hours setup' },
        { action: `Keep channels or balances open through month-end snapshots rather than closing after each use`, cost: 'locked liquidity', time: '5 min/week check' },
      ];
    default:
      return [
        { action: `Use ${p.name} the way its core user does on ${chains}, weekly, with ${size}; genuine recurring use is what snapshots measure`, cost: size, time: '30 min/week' },
        { action: `Touch every product surface ${p.name} ships (app, API, mobile, governance forum) at least once`, cost: 'gas and time', time: '1 hour once' },
        { action: `Keep the position in place for 60+ days instead of rotating out after the first campaign`, cost: 'locked capital', time: '5 min/week check' },
      ];
  }
}

export function farmSteps(p: SnapshotProtocol, v: Valuation): FarmStep[] {
  const steps: FarmStep[] = [
    {
      text: `Confirm eligibility basics for ${p.name}: one wallet you control, no VPN exit in a blocked region, and follow its official channels for a points or testnet announcement`,
      cost: 'free',
      time: '15 min once',
    },
    ...categoryPlaybook(p).map((s) => ({ text: s.action, cost: s.cost, time: s.time })),
    {
      text: `Size the farm to the prize: the model puts ${p.name}'s expected launch value at ${money(v.implied)} across all farmers, so cap total fees and slippage at a small fraction of your realistic share`,
      cost: 'budget discipline',
      time: '10 min planning',
    },
    {
      text: `Calendar a monthly check on ${p.name}: TVL trend, new product surfaces, and any foundation or tokenomics post; exit if TVL halves or the team rules out a token`,
      cost: 'free',
      time: '10 min/month',
    },
  ];
  return steps.slice(0, 8);
}

export function stepText(step: FarmStep): string {
  const text = `${step.text} (cost: ${step.cost}; time: ${step.time})`;
  return text.length > 600 ? `${text.slice(0, 597)}...` : text;
}

export function buildBoard(snapshot: Snapshot): { board: BoardRow[]; comparables: { globalMedian: number; byCategory: Map<string, Comparable> } } {
  const comparables = buildComparables(snapshot);
  const bySlug = new Map(snapshot.protocols.map((p) => [p.slug, p]));
  const watchlist = new Set(snapshot.watchlist);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = bySlug.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : 1))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, v: valueProtocol(p, snapshot.as_of, comparables) }));
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : 1));
  const board = scored.map(({ p, v }, i): BoardRow => ({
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
    gross_value_usd: v.gross,
    launch_probability: v.probability,
    signal: signalFor(v.probability, p.tvl_usd, snapshot.floor_usd),
    model: {
      category_multiple: v.multiple,
      comparables_n: v.comparablesN,
      momentum_multiplier: v.momentum,
      maturity_multiplier: v.maturity,
      breadth_multiplier: v.breadth,
      launch_probability: v.probability,
      age_days: v.age,
    },
    farm_steps: farmSteps(p, v).map(stepText),
  }));
  return { board, comparables };
}

export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const { board, comparables } = buildBoard(snapshot);
  const live = snapshot.protocols
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      ratio: p.tvl_usd > 0 ? round4(clamp(p.mcap_usd! / p.tvl_usd, 0, 99)) : null,
    }));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.watchlist).length,
    live_size: live.length,
    global_median_ratio: round4(comparables.globalMedian),
    comparables: [...comparables.byCategory.values()].sort((a, b) => b.n - a.n || (a.category < b.category ? -1 : 1)),
    priors: Object.entries(LAUNCH_PRIORS)
      .map(([category, probability]) => ({ category, probability }))
      .sort((a, b) => b.probability - a.probability),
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

/** Gate self-check: coverage, ranks, order, value spread, farm-step shape. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  if (board.length < 100) return `board has ${board.length} rows, needs at least 100`;
  for (let i = 0; i < board.length; i++) {
    if (board[i]!.rank !== i + 1) return `rank ${i + 1} is ${board[i]!.rank}`;
    if (i > 0 && board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i}`;
    const r = board[i]!;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} implied value ${r.implied_value_usd}`;
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} farm step of ${s.length} chars`;
  }
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return 'all rows share one implied value';
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
