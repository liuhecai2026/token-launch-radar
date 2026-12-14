// Token Launch Radar dashboard — renders window.RADAR from zz-data.js, no network.
// Layout is evidence-first: universe accounting and validation in the top band,
// farm-first strip, then a dense ranked board. Optional data fields (meta,
// validation, per-row verdict) are read defensively: when the generator emits
// them they light up here; until then the band shows what the snapshot proves.
(function () {
  'use strict';
  var R = window.RADAR;
  if (!R) { document.getElementById('hero-sub').textContent = 'zz-data.js failed to load.'; return; }

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var money = function (n) {
    if (n == null || !isFinite(n)) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  };
  var signed = function (n) { return (n >= 0 ? '+' : '−') + money(Math.abs(n)); };
  var pct = function (n) {
    if (n == null) return '<span class="proto-sub">n/a</span>';
    var cls = n >= 0 ? 'pos' : 'neg';
    return '<span class="' + cls + '">' + (n >= 0 ? '+' : '') + n.toFixed(1) + '%</span>';
  };
  var ageText = function (days) {
    if (days == null) return 'unknown';
    if (days < 60) return days + ' days';
    if (days < 730) return Math.round(days / 30.4) + ' months';
    return (days / 365).toFixed(1) + ' years';
  };
  // First defined value among candidate field names (generator schema may grow).
  var pick = function (obj, keys) {
    if (!obj) return undefined;
    for (var i = 0; i < keys.length; i++) if (obj[keys[i]] != null) return obj[keys[i]];
    return undefined;
  };

  var rows = R.rows;
  var meta = R.meta || {};
  var validation = pick(meta, ['validation']) || R.validation || {};
  var watchRows = rows.filter(function (r) { return r.watchlist; });
  var watchTvl = watchRows.reduce(function (a, r) { return a + r.tvl_usd; }, 0);
  var totalEv = rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
  var signalWord = { A: 'FARM', B: 'STRONG', C: 'WATCH', D: 'LONG SHOT' };
  var verdictOf = function (r) {
    var v = pick(r, ['verdict', 'decision', 'action']) || (r.farm && r.farm.verdict);
    return v ? String(v).toUpperCase() : null;
  };
  var hasVerdicts = rows.some(function (r) { return verdictOf(r); });
  var countBy = function (fn) {
    var out = {};
    rows.forEach(function (r) { var k = fn(r); if (k) out[k] = (out[k] || 0) + 1; });
    return out;
  };
  var verdictCounts = hasVerdicts ? countBy(verdictOf) : null;
  var signalCounts = countBy(function (r) { return r.signal; });
  var farmCount = hasVerdicts ? (verdictCounts.FARM || 0) : (signalCounts.A || 0);

  // ---- header: one-line thesis + evidence band --------------------------------
  $('title-meta').innerHTML = 'Snapshot <b>' + esc(R.as_of) + '</b> · DefiLlama<br>model <b>' + esc(R.model_version) + '</b> · static, offline';
  $('hero-sub').innerHTML =
    'All <strong>' + R.board_size + ' snapshot protocols with no token</strong> — ' + R.watchlist_size +
    '-protocol watchlist (≥ ' + money(R.floor_usd) + ' TVL) + ' + R.early_size +
    ' early-radar — valued from live peers’ mcap/TVL × launch odds, each with a costed farm plan.';

  // Evidence cells, best first. Universe/validation cells appear only when the
  // data carries them; the fallbacks are counts this snapshot itself proves.
  var uni = pick(meta, ['universe']) || R.universe || R.ledger || {};
  var uniTotal = pick(uni, ['total', 'protocols', 'n', 'snapshot_total']) || pick(meta, ['universe_total', 'total_protocols', 'snapshot_size']);
  var uniLive = pick(uni, ['live', 'launched', 'with_token', 'with_token_count']) || pick(meta, ['live_count', 'launched_count']);
  var uniExcluded = pick(uni, ['excluded', 'dropped', 'excluded_by_rule']) || pick(meta, ['excluded_count']);
  var wfErr = pick(validation, ['walk_forward_median_error_x', 'walk_forward_median_error', 'wf_median_error', 'median_abs_error', 'median_error', 'wf_error']);
  var brier = pick(validation, ['brier', 'brier_score', 'odds_brier']);
  var auc = pick(validation, ['auc', 'odds_auc', 'roc_auc']);
  var checks = pick(meta, ['self_checks', 'checks']) || pick(validation, ['self_checks', 'checks']);
  var checksText = null;
  if (typeof checks === 'string') checksText = checks;
  else if (checks && checks.passed != null && checks.total != null) checksText = checks.passed + '/' + checks.total;
  else if (pick(meta, ['self_checks_passed']) != null) checksText = meta.self_checks_passed + '/' + (meta.self_checks_total || meta.self_checks_passed);

  var cells = [];
  if (uniTotal != null) {
    cells.push([uniTotal, R.board_size + ' ranked' +
      (uniLive != null ? ' · ' + uniLive + ' live' : '') +
      (uniExcluded != null ? ' · ' + uniExcluded + ' excl.' : ''), 'accent']);
  } else {
    cells.push([R.board_size, 'pre-token ranked', 'accent']);
  }
  cells.push([watchRows.length + '/' + R.watchlist_size + ' · ' + money(watchTvl),
    'watchlist ≥ ' + money(R.floor_usd) + ' covered · TVL', '', 'md']);
  var wfFlat = pick(validation, ['walk_forward_flat_median_error_x', 'walk_forward_flat_error']);
  if (wfErr != null) cells.push([typeof wfErr === 'number' ? ('×' + wfErr.toFixed(2)) : wfErr,
    'walk-forward error' + (wfFlat != null ? ' · flat ×' + (+wfFlat).toFixed(2) : ''), 'accent']);
  var brierBase = pick(validation, ['odds_brier_base_rate', 'brier_base_rate', 'brier_base']);
  if (brier != null || auc != null) {
    cells.push([(brier != null ? 'Brier ' + (+brier).toFixed(3) : '') + (brier != null && auc != null ? ' · ' : '') +
      (auc != null ? 'AUC ' + (+auc).toFixed(3) : ''),
      'odds calibration' + (brierBase != null ? ' · base ' + (+brierBase).toFixed(3) : ''), '', 'sm']);
  }
  cells.push([farmCount, hasVerdicts
    ? 'FARM verdicts · ' + (verdictCounts.MARGINAL || 0) + ' marginal'
    : 'signal-A farms · P ≥ 45%', 'accent']);
  if (checksText) cells.push([checksText, 'self-checks passed', '']);
  cells.push([money(totalEv), 'total expected value', '']);
  if (cells.length < 6) cells.push([R.global_median_ratio.toFixed(2) + '×', 'median live mcap/TVL', '']);
  if (cells.length < 6) cells.push([(R.comparables || []).length, 'comparable categories', '']);
  $('evidence').innerHTML = cells.slice(0, 6).map(function (c) {
    return '<div class="ev-cell"><div class="v ' + c[2] + (c[3] ? ' ' + c[3] : '') + '">' + esc(c[0]) + '</div><div class="k">' + esc(c[1]) + '</div></div>';
  }).join('');

  // ---- farm first: best expected value among high-probability (signal A) ----
  var farmFirst = rows.filter(function (r) {
    return hasVerdicts ? verdictOf(r) === 'FARM' : r.signal === 'A';
  }).slice(0, 5);
  $('farm-first').innerHTML = farmFirst.map(function (r) {
    var f = r.farm;
    return '<button type="button" class="ff-card" data-slug="' + esc(r.slug) + '">' +
      '<span class="ff-rank">FARM FIRST · #' + r.rank + ' · TVL ' + money(r.tvl_usd) + '</span>' +
      '<span class="ff-name">' + esc(r.name) + '</span>' +
      '<span class="ff-meta">' + esc(r.category || '—') + ' · odds ' + Math.round(r.launch_probability * 100) +
      '% · <b>' + money(r.implied_value_usd) + ' EV</b></span>' +
      (f && f.net_usd != null
        ? '<span class="ff-meta ff-net">net ' + signed(f.net_usd) + ' (' + signed(f.net_per_hour_usd) +
          '/h) · break-even ' + (f.break_even_drop_share * 100).toFixed(1) + '%</span>'
        : '') + '</button>';
  }).join('');

  // ---- filters -------------------------------------------------------------
  var cats = {}, chains = {};
  rows.forEach(function (r) {
    if (r.category) cats[r.category] = (cats[r.category] || 0) + 1;
    r.chains.forEach(function (c) { chains[c] = (chains[c] || 0) + 1; });
  });
  var fill = function (id, obj) {
    var sel = $(id);
    Object.keys(obj).sort(function (a, b) { return obj[b] - obj[a]; }).forEach(function (k) {
      var o = document.createElement('option');
      o.value = k; o.textContent = k + ' (' + obj[k] + ')';
      sel.appendChild(o);
    });
  };
  fill('f-category', cats);
  fill('f-chain', chains);
  if (hasVerdicts) { $('ctl-verdict').hidden = false; fill('f-verdict', verdictCounts); }

  var PAGE = 40, shown = PAGE;
  var maxEv = rows.length ? rows[0].implied_value_usd : 1;
  // Board-wide verdict/signal tally, shown next to every result count.
  var tally = hasVerdicts
    ? Object.keys(verdictCounts).sort().map(function (k) { return verdictCounts[k] + ' ' + k; }).join(' · ')
    : ['A', 'B', 'C', 'D'].map(function (s) { return (signalCounts[s] || 0) + ' ' + s + ' ' + signalWord[s]; }).join(' · ');

  function current() {
    var q = $('q').value.trim().toLowerCase();
    var cat = $('f-category').value, chain = $('f-chain').value;
    var sig = $('f-signal').value, watch = $('f-watch').checked;
    var verd = hasVerdicts ? $('f-verdict').value : '';
    var out = rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.indexOf(q) === -1) return false;
      if (cat && r.category !== cat) return false;
      if (chain && r.chains.indexOf(chain) === -1) return false;
      if (sig && r.signal !== sig) return false;
      if (verd && verdictOf(r) !== verd) return false;
      if (watch && !r.watchlist) return false;
      return true;
    });
    var sort = $('f-sort').value;
    var key = {
      rank: function (r) { return -r.implied_value_usd; },
      tvl: function (r) { return -r.tvl_usd; },
      prob: function (r) { return -r.launch_probability; },
      growth: function (r) { return -(r.change_7d == null ? -999 : r.change_7d); },
      age: function (r) { return -(r.age_days == null ? -1 : r.age_days); },
    }[sort];
    return out.sort(function (a, b) { return key(a) - key(b) || a.rank - b.rank; });
  }

  function badge(r) {
    var v = verdictOf(r);
    if (v) return '<span class="signal ' + r.signal + '">' + r.signal + '</span>' +
      '<span class="verdict ' + esc(v) + '">' + esc(v) + '</span>';
    return '<span class="signal ' + r.signal + '">' + r.signal + '</span>' +
      '<span class="verdict ' + (r.signal === 'A' ? 'FARM' : r.signal === 'C' ? 'WATCH' : 'SKIP') + '">' +
      signalWord[r.signal] + '</span>';
  }

  function render() {
    var list = current();
    var slice = list.slice(0, shown);
    $('board-body').innerHTML = slice.map(function (r) {
      var cls = (r.rank <= 3 ? 'top3 ' : '') + (verdictOf(r) === 'FARM' ? 'v-farm' : '');
      return '<tr data-slug="' + esc(r.slug) + '"' + (cls ? ' class="' + cls.trim() + '"' : '') + '>' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td><span class="proto-name">' + esc(r.name) + '</span>' +
          (r.watchlist ? ' <span class="watch-dot" title="Watchlist: ≥ $50M TVL">●</span>' : '') +
          '<span class="proto-sub">' + esc(r.chains.slice(0, 3).join(' · ') || '—') +
          (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + ' · ' + ageText(r.age_days) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + money(r.gross_value_usd) + '</td>' +
        '<td class="num odds">' + Math.round(r.launch_probability * 100) + '%</td>' +
        '<td class="num"><span class="ev">' + money(r.implied_value_usd) + '</span>' +
          '<span class="bar" title="EV vs board max (sqrt scale)"><i style="width:' +
          Math.max(3, Math.round(100 * Math.sqrt(r.implied_value_usd / maxEv))) + '%"></i></span></td>' +
        '<td>' + badge(r) + '</td></tr>';
    }).join('');
    $('result-line').innerHTML =
      'Showing <b>' + slice.length + ' of ' + list.length + '</b>' +
      (list.length !== rows.length ? ' (filtered from ' + rows.length + ')' : ' protocols') +
      ' · combined EV ' + money(list.reduce(function (a, r) { return a + r.implied_value_usd; }, 0)) +
      '<br>Board: ' + esc(tally);
    $('more').hidden = shown >= list.length;
    Array.prototype.forEach.call($('board-body').rows, function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug')); });
    });
  }

  ['q', 'f-category', 'f-chain', 'f-signal', 'f-verdict', 'f-sort', 'f-watch'].forEach(function (id) {
    $(id).addEventListener('input', function () { shown = PAGE; render(); });
    $(id).addEventListener('change', function () { shown = PAGE; render(); });
  });
  $('more').addEventListener('click', function () { shown += 60; render(); });

  // ---- detail drawer ---------------------------------------------------------
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });
  Array.prototype.forEach.call($('farm-first').children, function (card) {
    card.addEventListener('click', function () { openDetail(card.getAttribute('data-slug')); });
  });

  function whyRanked(r) {
    var bits = [];
    bits.push(money(r.tvl_usd) + ' of TVL in ' + (r.category || 'an uncategorised market'));
    bits.push('fitted multiple ' + r.model.category_multiple.toFixed(3) + '× from the size curve' +
      (r.model.comparables_n > 0 ? ' (' + r.model.comparables_n + ' live ' + r.category + ' comparables)' : ''));
    if (r.model.peer_tokenised_share != null) {
      bits.push(Math.round(r.model.peer_tokenised_share * 100) + '% of its ' +
        (r.model.peer_n || '') + ' category peers already have a token');
    }
    if (r.change_7d != null && Math.abs(r.change_7d) >= 5) {
      bits.push('TVL ' + (r.change_7d >= 0 ? 'grew' : 'shrank') + ' ' + Math.abs(r.change_7d).toFixed(1) + '% in 7 days');
    }
    bits.push('tracked for ' + ageText(r.age_days) + ' across ' + r.chains.length +
      ' chain' + (r.chains.length === 1 ? '' : 's'));
    bits.push('model launch probability ' + Math.round(r.launch_probability * 100) + '%');
    return bits.join('; ') + '.';
  }

  function openDetail(slug) {
    var r = bySlug[slug];
    if (!r) return;
    var steps = r.farm_steps.map(function (s) {
      var m = s.match(/^(.*) \(cost: (.*); time: (.*)\)$/);
      if (!m) return '<li><span>' + esc(s) + '</span><span class="cost"><b>Cost · time</b>—</span></li>';
      return '<li><span>' + esc(m[1]) + '</span><span class="cost"><b>Cost</b>' + esc(m[2]) +
        '<br><b>Time</b>' + esc(m[3]) + '</span></li>';
    }).join('');
    // Receipt: running value after each multiplier, ending at expected value.
    var run = r.tvl_usd;
    var wf = [['TVL today', '', run]];
    [['× fitted size curve (log TVL)', r.model.category_multiple],
     ['× 7d momentum (fitted)', r.model.momentum_multiplier],
     ['× maturity (fitted log age)', r.model.maturity_multiplier],
     ['× chain breadth (fitted)', r.model.breadth_multiplier]].forEach(function (w) {
      run *= w[1];
      wf.push([w[0], w[1].toFixed(2) + '×', run]);
    });
    wf.push(['= implied value if it launches', '', r.gross_value_usd]);
    wf.push(['× P(launch) — the odds', Math.round(r.launch_probability * 100) + '%', r.implied_value_usd]);
    var wfMax = Math.max.apply(null, wf.map(function (w) { return w[2]; }).concat([1]));
    var wfHtml = wf.map(function (w, i) {
      var last = i === wf.length - 1;
      return '<div class="wf-row' + (last ? ' total' : '') + '"><span>' + esc(w[0]) + '</span>' +
        '<span class="wf-mult">' + esc(w[1]) + '</span>' +
        '<span class="wf-bar"><i style="width:' + Math.max(2, Math.round(100 * w[2] / wfMax)) + '%"></i></span>' +
        '<span class="wf-val">' + money(w[2]) + '</span></div>';
    }).join('');

    var bear = r.ev_low_usd != null ? r.ev_low_usd
      : r.gross_value_usd * Math.max(0.02, r.launch_probability * 0.5);
    var bull = r.ev_high_usd != null ? r.ev_high_usd
      : r.gross_value_usd * Math.min(0.9, r.launch_probability * 1.6);
    var lo = Math.log(Math.max(1, Math.min(bear, r.implied_value_usd)));
    var hi = Math.log(Math.max(bull, r.implied_value_usd));
    var rangePos = function (v) {
      return hi > lo ? Math.min(98, Math.max(2, Math.round(100 * (Math.log(Math.max(1, v)) - lo) / (hi - lo)))) : 50;
    };
    var f = r.farm, verdictHtml = '';
    if (f && f.verdict) {
      var stat = function (k, v, cls) {
        return '<div class="dv-stat"><span class="k">' + k + '</span><span class="v ' + (cls || '') + '">' + v + '</span></div>';
      };
      verdictHtml = '<div class="d-verdict ' + esc(f.verdict) + '">' +
        '<span class="dv-pill">' + esc(f.verdict) + '</span>' +
        stat('Net · ' + money(f.deposit_usd) + ' deposit', signed(f.net_usd), f.net_usd >= 0 ? 'pos' : 'neg') +
        stat('Net / hour', signed(f.net_per_hour_usd), f.net_per_hour_usd >= 0 ? 'pos' : 'neg') +
        stat('Expected drop vs cost', money(f.expected_drop_usd) + ' vs ' + money(f.total_cost_usd)) +
        stat('Break-even drop share', (f.break_even_drop_share * 100).toFixed(1) + '%') +
        '</div>';
    }
    $('drawer-body').innerHTML =
      '<div class="d-rank">RANK #' + r.rank + ' OF ' + R.board_size + (r.watchlist ? ' · WATCHLIST' : ' · EARLY RADAR') + '</div>' +
      '<h2>' + esc(r.name) + ' ' + badge(r) + '</h2>' +
      '<div class="d-meta">' + esc(r.category || 'Uncategorised') + ' · no token recorded · tracked since ' +
        esc(r.listed_at || 'unknown') + ' (' + ageText(r.age_days) + ')' +
        '<span class="chain-tags">' + r.chains.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') + '</span></div>' +
      '<div class="d-ev"><div><div class="lbl">Expected launch value</div>' +
        '<div class="big">' + money(r.implied_value_usd) + '</div>' +
        '<div class="lbl">Implied if it launches: ' + money(r.gross_value_usd) +
        ' · odds ' + Math.round(r.launch_probability * 100) + '%</div></div>' +
        '<div class="scenario" title="EV range from curve residual quartiles × odds sensitivity">' +
          '<div class="sc-bear"><div class="sc-k">Bear</div><div class="sc-v">' + money(bear) + '</div></div>' +
          '<div class="sc-base"><div class="sc-k">Base</div><div class="sc-v">' + money(r.implied_value_usd) + '</div></div>' +
          '<div class="sc-bull"><div class="sc-k">Bull</div><div class="sc-v">' + money(bull) + '</div></div>' +
        '</div>' +
        '<div class="range" title="Bear / base / bull on a log scale"><span class="track"></span>' +
          '<i style="left:' + rangePos(bear) + '%"></i>' +
          '<i class="base" style="left:' + rangePos(r.implied_value_usd) + '%"></i>' +
          '<i class="bull" style="left:' + rangePos(bull) + '%"></i></div></div>' +
      verdictHtml +
      '<p class="d-why">' + esc(whyRanked(r)) + '</p>' +
      '<dl class="kv">' +
        '<div><dt>TVL</dt><dd>' + money(r.tvl_usd) + '</dd></div>' +
        '<div><dt>TVL 7d</dt><dd>' + (r.change_7d == null ? 'n/a' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') + '</dd></div>' +
        '<div><dt>Chains</dt><dd>' + r.chains.length + '</dd></div>' +
        '<div><dt>Multiple</dt><dd>' + r.model.category_multiple.toFixed(3) + '× · ' + r.model.comparables_n + ' comps</dd></div>' +
        '<div><dt>Confidence</dt><dd>' + esc(r.confidence || '—') +
          (r.parent_token_flag ? ' · sub-brand ×0.65' : '') + '</dd></div>' +
      '</dl>' +
      '<h3>Valuation receipt<span class="h3-note">running value after each multiplier</span></h3>' +
      '<div class="waterfall">' + wfHtml + '</div>' +
      '<h3>Farm plan<span class="h3-note">' + r.farm_steps.length + ' steps, each costed</span></h3><ol class="farm">' + steps + '</ol>' +
      '<p class="fineprint">Plan assumes genuine use from one wallet. Points and snapshot rules change without notice; ' +
      'never farm with capital you cannot leave in place, and check regional eligibility before depositing.</p>';
    $('drawer').hidden = false;
    $('drawer-backdrop').hidden = false;
    $('drawer').scrollTop = 0;
    if (location.hash !== '#/p/' + slug) history.replaceState(null, '', '#/p/' + slug);
  }
  function closeDetail() {
    $('drawer').hidden = true;
    $('drawer-backdrop').hidden = true;
    history.replaceState(null, '', location.pathname + location.search);
  }
  $('drawer-close').addEventListener('click', closeDetail);
  $('drawer-backdrop').addEventListener('click', closeDetail);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDetail(); });

  // ---- methodology tables ------------------------------------------------------
  $('comps-body').innerHTML = R.comparables.map(function (c) {
    return '<tr><td>' + esc(c.category) + '</td><td class="num">' + c.n + '</td>' +
      '<td class="num">' + c.median_ratio.toFixed(3) + '×</td>' +
      '<td class="num"><strong>' + c.shrunk_multiple.toFixed(3) + '×</strong></td>' +
      '<td>' + c.examples.map(function (e) { return esc(e.name) + ' (' + e.ratio.toFixed(2) + '×)'; }).join(' · ') + '</td></tr>';
  }).join('');
  $('prior-cloud').innerHTML = R.priors.map(function (p) {
    return '<span class="prior">' + esc(p.category) + ' <b>' + Math.round(p.probability * 100) + '%</b></span>';
  }).join('');
  $('source-line').textContent = 'Data: ' + R.source + '. Watchlist floor ' + money(R.floor_usd) +
    ' TVL; wrapped, staked, bridged and exchange products of tokens that already trade are excluded from every row.';
  $('model-version').textContent = R.model_version;

  $('live-body').innerHTML = R.live.map(function (p) {
    return '<tr><td><span class="proto-name">' + esc(p.name) + '</span></td><td>' + esc(p.category || '—') + '</td>' +
      '<td class="num">' + money(p.tvl_usd) + '</td><td class="num">' + money(p.mcap_usd) + '</td>' +
      '<td class="num">' + (p.ratio == null ? '—' : p.ratio.toFixed(2) + '×') + '</td>' +
      '<td class="num">' + pct(p.change_7d) + '</td></tr>';
  }).join('');


  // ---- methodology numbers: bound to the data file, never retyped ----------
  // Static text in index.html is the fallback; when validation/ledger fields
  // are present they overwrite it, so a model refit cannot leave stale claims.
  (function bindMethod() {
    var x2 = function (v) { return v == null ? null : '×' + (+v).toFixed(2); };
    var d3 = function (v) { return v == null ? null : (+v).toFixed(3); };
    var term = function (kw) {
      var t = (validation.term_tests || []).filter(function (e) {
        return e.term && e.term.toLowerCase().indexOf(kw) !== -1;
      })[0];
      return t ? x2(t.loo_median_error_x) : null;
    };
    var vals = {
      pool: validation.comparables_pool_n, loo: x2(validation.loo_median_error_x),
      flat: x2(validation.flat_multiple_loo_median_error_x),
      placebo: x2(validation.placebo_loo_median_error_x),
      wf: x2(wfErr), wfFlat: x2(validation.walk_forward_flat_median_error_x),
      brier: d3(brier), brierBase: d3(brierBase), auc: d3(auc),
      placeboAuc: d3(validation.odds_placebo_auc),
      placeboBrier: d3(validation.odds_placebo_brier),
      oddsN: validation.odds_universe_n,
      oddsPeers: validation.odds_universe_n != null ? validation.odds_universe_n - R.board_size : null,
      board: R.board_size, watch: R.watchlist_size, early: R.early_size,
      uniTotal: uniTotal, uniLive: uniLive, uniExcl: uniExcluded,
      parentFlagged: rows.filter(function (r) { return r.parent_token_flag; }).length,
      termBaseline: term('baseline'), termAge: term('age'),
      termChains: term('chain'), termMomentum: term('momentum'),
      verdicts: hasVerdicts
        ? ['FARM', 'MARGINAL', 'SKIP'].filter(function (k) { return verdictCounts[k]; })
            .map(function (k) { return verdictCounts[k] + ' ' + k; }).join(' · ')
        : null,
    };
    Array.prototype.forEach.call(document.querySelectorAll('[data-v]'), function (el) {
      var v = vals[el.getAttribute('data-v')];
      if (v != null && v !== '') el.textContent = v;
    });
  })();

  // ---- deep links / screenshot presets ------------------------------------------
  // ?view=filtered = FARM-only: verdict filter when verdicts exist, else the
  // signal-A set those verdicts are derived from. Counts stay in the header.
  var params = new URLSearchParams(location.search);
  if (params.get('view') === 'filtered') {
    if (hasVerdicts) $('f-verdict').value = 'FARM'; else $('f-signal').value = 'A';
    $('f-sort').value = 'rank';
  }
  if (params.get('category')) $('f-category').value = params.get('category');
  render();
  var m = location.hash.match(/^#\/p\/(.+)$/);
  if (m) openDetail(decodeURIComponent(m[1]));
})();
