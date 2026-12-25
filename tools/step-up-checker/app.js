/* Step Up Checker: reads the precomputed snapshot for one division and shows one player's result.
 * Built by step_up_checker.py, which copies this file to /tools/step-up-checker/app.js.
 * No result URLs: the page address never changes, so there is nothing per player to index. A link from a player page
 * may add ?div=<division key>&id=<player id> to open on his result; the canonical URL stays the tool page. */
(function () {
  var divSel = document.getElementById('su-div'), plSel = document.getElementById('su-player');
  var out = document.getElementById('su-result'), mail = document.getElementById('su-email');
  if (!divSel || !plSel || !out) return;
  var data = null, cache = {}, want = null, ctx = null;
  var POS = { Attacker: 'attackers', Midfielder: 'midfielders', Defender: 'defenders' };
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function f2(x) { return Number(x).toFixed(2); }
  function why(x) { var t = x.replace(/^INSUFFICIENT_DATA: /, ''); return t.charAt(0).toUpperCase() + t.slice(1); }
  function track(name, params) { if (typeof window.gtag === 'function') window.gtag('event', name, params); }
  function hideMail() { if (mail) mail.hidden = true; }
  function show(id, on) { var el = document.getElementById(id); if (el) el.hidden = !on; }

  divSel.addEventListener('change', function () {
    out.innerHTML = ''; hideMail();
    plSel.innerHTML = ''; plSel.disabled = true;
    var key = divSel.value;
    if (!key) { plSel.innerHTML = '<option value="">Choose a division first</option>'; return; }
    plSel.innerHTML = '<option value="">Loading players</option>';
    var go = function (d) {
      data = d;
      var groups = {}, order = [];
      d.players.forEach(function (p, i) {
        if (!groups[p.c]) { groups[p.c] = []; order.push(p.c); }
        groups[p.c].push('<option value="' + i + '">' + esc(p.n) + ' (' + esc(p.p) + ')</option>');
      });
      plSel.innerHTML = '<option value="">Choose a player (' + d.players.length + ')</option>' +
        order.map(function (c) { return '<optgroup label="' + esc(c) + '">' + groups[c].join('') + '</optgroup>'; }).join('');
      plSel.disabled = false;
      if (want) {
        var at = -1;
        d.players.forEach(function (p, i) { if (String(p.i) === want) at = i; });
        want = null;
        if (at >= 0) { plSel.value = String(at); plSel.dispatchEvent(new Event('change')); }
      }
    };
    if (cache[key]) return go(cache[key]);
    fetch('/tools/step-up-checker/' + key + '.json').then(function (r) { return r.json(); })
      .then(function (d) { cache[key] = d; if (divSel.value === key) go(d); })
      .catch(function () { plSel.innerHTML = '<option value="">Could not load the players, please try again</option>'; });
  });

  plSel.addEventListener('change', function () {
    if (!data || plSel.value === '') { out.innerHTML = ''; hideMail(); return; }
    var p = data.players[+plSel.value], d = data, pos = POS[p.g] || 'players';
    var h = '<h3>' + esc(p.n) + '</h3><p class="fine">' + esc(p.p.charAt(0).toUpperCase() + p.p.slice(1)) + ', ' + esc(p.c) + ', ' +
      d.the_div + esc(d.div) + ' 2025/26, ' + p.m.toLocaleString('en-GB') + ' league minutes</p>';
    var THE = { 'Premier League': 1, 'Championship': 1, 'Eredivisie': 1, 'Scottish Premiership': 1, 'Premiership': 1, 'Jupiler Pro League': 1, 'Primeira Liga': 1 };
    if (p.mv) h += '<p class="fine">' + (p.mv[2] ? esc(p.mv[0]) + ' now play in ' + (THE[p.mv[1]] ? 'the ' : '') + esc(p.mv[1]) + '.'
      : 'He is now at ' + esc(p.mv[0]) + (p.mv[1] ? ' (' + esc(p.mv[1]) + ')' : '') + '.') +
      ' The numbers below are still worked out from 2025/26.</p>';
    h += '<h4>Ratings, 1 to 20 against ' + (POS[p.rg || p.g] || 'players') + ' in ' + d.the_div + esc(d.div) + '</h4><div class="tw"><table><thead><tr><th>Measure</th>' +
      '<th class="n">Rating</th></tr></thead><tbody>' +
      p.r.map(function (x) { return '<tr><td>' + esc(d.attrs[x[0]]) + '</td><td class="n">' + x[1] + '</td></tr>'; }).join('') +
      '</tbody></table></div>';
    h += '<h4>Projection at a typical ' + esc(d.to) + ' club' + (d.provisional && !p.pr.x ? ', provisional' : '') + '</h4>';
    if (d.provisional && !p.pr.x) h += '<p class="fine">Provisional: it passed our test on past moves and is scored again on ' +
      'players stepping up this season in May 2027. <a href="' + esc(d.provisional) + '">How we tested it</a>.</p>';
    if (p.pr.x) {
      h += '<p>' + (p.pr.x === 'championship step'
        ? 'No projection: the step from the Championship to the Premier League has not passed our test, so we publish no ' +
          'Premier League number for Championship players.'
        : p.pr.x.indexOf('attackers and midfielders') === 0
        ? 'No projection: our projections are tested on attackers and midfielders only.'
        : 'No projection: INSUFFICIENT_DATA. ' + esc(why(p.pr.x)) + '.') + '</p>';
    } else {
      h += '<p>Shots per 90 minutes: <b>' + f2(p.pr.s[0]) + '</b> (80% range ' + f2(p.pr.s[1]) + ' to ' + f2(p.pr.s[2]) + '), more than ' +
        p.pr.sp + '% of ' + esc(d.to) + ' ' + pos + ' managed in 2025/26.</p>' +
        '<p>Goals plus assists per 90 minutes: <b>' + f2(p.pr.g[0]) + '</b> (80% range ' + f2(p.pr.g[1]) + ' to ' + f2(p.pr.g[2]) + '), more than ' +
        p.pr.gp + '% of ' + esc(d.to) + ' ' + pos + ' managed in 2025/26.</p>';
    }
    h += '<h4>Best-fit clubs in ' + d.the_to + esc(d.to) + '</h4>';
    if (p.d.x === 'league one') {
      h += '<p>Not shown: destination scores do not cover League One.</p>';
    } else if (p.d.x) {
      h += '<p>No destination scores: INSUFFICIENT_DATA. ' + esc(why(p.d.x)) + '.</p>';
    } else {
      h += '<div class="tw"><table><thead><tr><th>Club</th><th class="n">Destination score</th></tr></thead><tbody>' +
        p.d.map(function (x) { return '<tr><td>' + esc(x[0]) + '</td><td class="n">' + f2(x[1]) + '</td></tr>'; }).join('') +
        '</tbody></table></div>';
    }
    h += '<h4>Injury risk</h4>';
    h += p.j ? '<p>A <b>' + p.j[0] + '%</b> chance of missing five or more games injured in 2026/27, against ' + p.j[1] +
      '% typical for the Championship.</p>'
      : (d.div === 'Championship'
        ? '<p>Not shown: INSUFFICIENT_DATA. We have no injury risk score for him for 2026/27.</p>'
        : '<p>Not shown: our injury risk covers 7 leagues only, and ' + d.the_div + esc(d.div) + ' is not one of them.</p>');
    if (p.u) h += '<p><a href="/players/' + esc(p.u) + '/">' + esc(p.n) + ': full player page</a></p>';
    h += '<p class="fine">Model output only, not reported interest or advice.</p>';
    out.innerHTML = h;
    // route and result type go to GA4; the player's name and the email never do
    ctx = { route: divSel.value, result_type: p.pr.x ? 'no_projection' : (d.provisional ? 'projection_provisional' : 'projection') };
    if (mail) {
      document.getElementById('su-e-player').value = p.n + ' (' + p.i + ')';
      document.getElementById('su-e-div').value = d.div;
      document.getElementById('su-e-pos').value = p.p;
      document.getElementById('su-e-type').value = ctx.result_type;
      var role = document.getElementById('su-e-role');
      if (!role.dataset.edited) role.value = p.p.charAt(0).toUpperCase() + p.p.slice(1);
      show('su-ok', false); show('su-err', false);
      mail.querySelector('button[type=submit]').disabled = false;
      mail.hidden = false;
      track('pilot_offer_view', ctx);
    }
    track('step_up_check', { division: d.div, position: p.p });
  });

  var q = new URLSearchParams(location.search), qd = (q.get('div') || '').replace(/[^a-z0-9-]/g, ''), qi = q.get('id');
  if (qd && /^\d+$/.test(qi || '') && divSel.querySelector('option[value="' + qd + '"]')) {
    want = qi; divSel.value = qd; divSel.dispatchEvent(new Event('change'));
  }

  if (mail) {
    var role = document.getElementById('su-e-role');
    role.addEventListener('input', function () { role.dataset.edited = '1'; });
    // Submit in the page so the visitor sees success or failure next to his result. Without fetch the form posts
    // the normal way to /licensing/thanks/.
    mail.addEventListener('submit', function (e) {
      if (!window.fetch || !window.URLSearchParams) return;
      e.preventDefault();
      var btn = mail.querySelector('button[type=submit]'), c = ctx || {};
      btn.disabled = true; show('su-ok', false); show('su-err', false);
      var fail = function (reason) {
        btn.disabled = false; show('su-err', true);
        track('pilot_form_failure', { route: c.route, result_type: c.result_type, reason: reason });
      };
      fetch('/', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                   body: new URLSearchParams(new FormData(mail)).toString() })
        .then(function (r) {
          if (!r.ok) return fail('http_' + r.status);
          show('su-ok', true); btn.disabled = true;
          track('pilot_email_submit', { route: c.route, result_type: c.result_type });
        })
        .catch(function () { fail('network'); });
    });
  }
})();
