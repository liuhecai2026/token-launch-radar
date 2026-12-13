// Token Launch Radar dashboard — renders window.RADAR from data.js, no network.
(function () {
  'use strict';
  var R = window.RADAR;
  if (!R) { document.getElementById('hero-sub').textContent = 'data.js failed to load.'; return; }

  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var money = function (n) {
    if (n == null) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  };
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

  var rows = R.rows;
  var watchTvl = rows.filter(function (r) { return r.watchlist; })
    .reduce(function (a, r) { return a + r.tvl_usd; }, 0);
  var totalEv = rows.reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
  var aCount = rows.filter(function (r) { return r.signal === 'A'; }).length;

  $('hero-sub').innerHTML =
    'We valued <strong>' + R.board_size + ' protocols that still have no token</strong> — the full ' +
    R.watchlist_size + '-protocol watchlist (≥ ' + money(R.floor_usd) + ' TVL) plus ' + R.early_size +
    ' early-radar protocols below the floor — using the market-cap/TVL ratios of their already-launched peers, ' +
    'then weighted each by how likely a launch actually is. Snapshot: <strong>' + esc(R.as_of) + '</strong>.';

  $('stat-grid').innerHTML = [
    [R.board_size, 'pre-token protocols ranked', ''],
    [R.watchlist_size + ' · ' + money(watchTvl), 'watchlist protocols · their TVL', ''],
    [money(totalEv), 'total expected launch value', 'accent'],
    [aCount, 'signal-A farms (P ≥ 45%, ≥ $50M)', ''],
    [R.global_median_ratio.toFixed(2) + '×', 'median live mcap/TVL', ''],
  ].map(function (s) {
    return '<div class="stat"><div class="v ' + s[2] + '">' + esc(s[0]) + '</div><div class="k">' + esc(s[1]) + '</div></div>';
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

  var PAGE = 40, shown = PAGE;
  var maxEv = rows.length ? rows[0].implied_value_usd : 1;

  function current() {
    var q = $('q').value.trim().toLowerCase();
    var cat = $('f-category').value, chain = $('f-chain').value;
    var sig = $('f-signal').value, watch = $('f-watch').checked;
    var out = rows.filter(function (r) {
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.indexOf(q) === -1) return false;
      if (cat && r.category !== cat) return false;
      if (chain && r.chains.indexOf(chain) === -1) return false;
      if (sig && r.signal !== sig) return false;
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

  function render() {
    var list = current();
    var slice = list.slice(0, shown);
    $('board-body').innerHTML = slice.map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' + (r.rank <= 3 ? ' class="top3"' : '') + '>' +
        '<td class="num rank">' + r.rank + '</td>' +
        '<td><span class="proto-name">' + esc(r.name) + '</span>' +
          (r.watchlist ? ' <span class="watch-dot">● WATCHLIST</span>' : '') +
          '<span class="proto-sub">' + esc(r.chains.slice(0, 3).join(' · ') || '—') +
          (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + ' · tracked ' + ageText(r.age_days) + '</span></td>' +
        '<td>' + esc(r.category || '—') + '</td>' +
        '<td class="num">' + money(r.tvl_usd) + '</td>' +
        '<td class="num">' + pct(r.change_7d) + '</td>' +
        '<td class="num">' + money(r.gross_value_usd) + '</td>' +
        '<td class="num">' + Math.round(r.launch_probability * 100) + '%</td>' +
        '<td class="num"><span class="ev">' + money(r.implied_value_usd) + '</span>' +
          '<div class="bar"><i style="width:' + Math.max(2, Math.round(100 * r.implied_value_usd / maxEv)) + '%"></i></div></td>' +
        '<td><span class="signal ' + r.signal + '">' + r.signal + '</span></td></tr>';
    }).join('');
    $('result-line').textContent =
      'Showing ' + slice.length + ' of ' + list.length + ' protocols' +
      (list.length !== rows.length ? ' (filtered from ' + rows.length + ')' : '') +
      ' · combined expected value ' + money(list.reduce(function (a, r) { return a + r.implied_value_usd; }, 0));
    $('more').hidden = shown >= list.length;
    Array.prototype.forEach.call($('board-body').rows, function (tr) {
      tr.addEventListener('click', function () { openDetail(tr.getAttribute('data-slug')); });
    });
  }

  ['q', 'f-category', 'f-chain', 'f-signal', 'f-sort', 'f-watch'].forEach(function (id) {
    $(id).addEventListener('input', function () { shown = PAGE; render(); });
    $(id).addEventListener('change', function () { shown = PAGE; render(); });
  });
  $('more').addEventListener('click', function () { shown += 60; render(); });

  // ---- detail drawer ---------------------------------------------------------
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });

  function whyRanked(r) {
    var bits = [];
    bits.push(money(r.tvl_usd) + ' of TVL in ' + (r.category || 'an uncategorised market'));
    if (r.model.comparables_n > 0) {
      bits.push('live ' + r.category + ' peers trade at a ' + r.model.category_multiple.toFixed(2) +
        '× mcap/TVL multiple (' + r.model.comparables_n + ' comparables)');
    } else {
      bits.push('no live category comparables, so the global ' + R.global_median_ratio.toFixed(2) + '× median applies');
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
      if (!m) return '<li>' + esc(s) + '</li>';
      return '<li>' + esc(m[1]) + '<span class="cost">Cost: ' + esc(m[2]) + ' · Time: ' + esc(m[3]) + '</span></li>';
    }).join('');
    var wf = [
      ['TVL', r.tvl_usd, money(r.tvl_usd)],
      ['× category multiple', r.tvl_usd * r.model.category_multiple, r.model.category_multiple.toFixed(2) + '×'],
      ['× momentum', null, r.model.momentum_multiplier.toFixed(2) + '×'],
      ['× maturity', null, r.model.maturity_multiplier.toFixed(2) + '×'],
      ['× breadth', null, r.model.breadth_multiplier.toFixed(2) + '×'],
      ['= gross launch value', r.gross_value_usd, money(r.gross_value_usd)],
      ['× P(launch)', r.implied_value_usd, Math.round(r.launch_probability * 100) + '%'],
    ];
    var wfMax = Math.max(r.tvl_usd, r.gross_value_usd, 1);
    var wfHtml = wf.map(function (w) {
      var width = w[1] == null ? 0 : Math.max(2, Math.round(100 * w[1] / wfMax));
      return '<div class="wf-row"><span>' + esc(w[0]) + '</span>' +
        '<span class="wf-bar"><i style="width:' + width + '%"></i></span>' +
        '<span class="wf-val">' + esc(w[2]) + '</span></div>';
    }).join('');

    $('drawer-body').innerHTML =
      '<div class="d-rank">RANK #' + r.rank + ' OF ' + R.board_size + (r.watchlist ? ' · WATCHLIST' : ' · EARLY RADAR') + '</div>' +
      '<h2>' + esc(r.name) + ' <span class="signal ' + r.signal + '">' + r.signal + '</span></h2>' +
      '<div class="d-meta">' + esc(r.category || 'Uncategorised') + ' · no token recorded · tracked since ' +
        esc(r.listed_at || 'unknown') + ' (' + ageText(r.age_days) + ')' +
        '<div class="chain-tags">' + r.chains.map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') + '</div></div>' +
      '<div class="d-ev"><div class="lbl">Expected launch value (probability-weighted)</div>' +
        '<div class="big">' + money(r.implied_value_usd) + '</div>' +
        '<div class="lbl">Gross value if it launches: ' + money(r.gross_value_usd) +
        ' · P(launch) ' + Math.round(r.launch_probability * 100) + '%</div></div>' +
      '<p>' + esc(whyRanked(r)) + '</p>' +
      '<dl class="kv">' +
        '<dt>TVL</dt><dd>' + money(r.tvl_usd) + '</dd>' +
        '<dt>TVL change, 7 days</dt><dd>' + (r.change_7d == null ? 'n/a' : (r.change_7d >= 0 ? '+' : '') + r.change_7d.toFixed(1) + '%') + '</dd>' +
        '<dt>Chains</dt><dd>' + r.chains.length + '</dd>' +
        '<dt>Category multiple</dt><dd>' + r.model.category_multiple.toFixed(3) + '× (' + r.model.comparables_n + ' live comps)</dd>' +
        '<dt>Token</dt><dd>none recorded</dd>' +
      '</dl>' +
      '<h3>Valuation build-up</h3><div class="waterfall">' + wfHtml + '</div>' +
      '<h3>Farm plan</h3><ol class="farm">' + steps + '</ol>' +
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
  }).join('') + '<span class="prior">anything else <b>30%</b></span>';
  $('source-line').textContent = 'Data: ' + R.source + '. Watchlist floor ' + money(R.floor_usd) +
    ' TVL; wrapped, staked, bridged and exchange products of tokens that already trade are excluded from every row.';
  $('model-version').textContent = R.model_version;

  $('live-body').innerHTML = R.live.map(function (p) {
    return '<tr><td><span class="proto-name">' + esc(p.name) + '</span></td><td>' + esc(p.category || '—') + '</td>' +
      '<td class="num">' + money(p.tvl_usd) + '</td><td class="num">' + money(p.mcap_usd) + '</td>' +
      '<td class="num">' + (p.ratio == null ? '—' : p.ratio.toFixed(2) + '×') + '</td>' +
      '<td class="num">' + pct(p.change_7d) + '</td></tr>';
  }).join('');

  // ---- deep links / screenshot presets ------------------------------------------
  var params = new URLSearchParams(location.search);
  if (params.get('view') === 'filtered') {
    $('f-signal').value = 'A';
    $('f-watch').checked = true;
    $('f-sort').value = 'prob';
  }
  if (params.get('category')) $('f-category').value = params.get('category');
  render();
  var m = location.hash.match(/^#\/p\/(.+)$/);
  if (m) openDetail(decodeURIComponent(m[1]));
})();
