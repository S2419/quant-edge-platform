/* Scout Pro tool. Talks to the licensing API (/licensing/v1) with the user's Scout Pro key.
 * The key is sent only in the X-Licence-Key header, never in a URL. It is kept for this tab
 * (sessionStorage) unless the user ticks "remember" (localStorage). */
(function () {
  var host = location.hostname;
  var local = host === 'localhost' || host === '127.0.0.1';
  var override = local && new URLSearchParams(location.search).get('api');
  var API = (override || document.querySelector('meta[name=qes-api]').content || '').replace(/\/$/, '');
  var KEY_NAME = 'qes_scout_key';
  var MAX_COMPARE = 3;
  var key = null, compare = [], club = null;

  var $ = function (id) { return document.getElementById(id); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c];
    });
  }
  function say(el, text, err) { el.textContent = text || ''; el.className = 'msg' + (err ? ' err' : ''); }
  function num(v, d) { return v == null ? '' : Number(v).toFixed(d == null ? 2 : d); }
  function pct(v) { return v == null ? '' : Math.round(v * 100) + '%'; }
  function plain(st) {
    var m = /^INSUFFICIENT_DATA:?\s*(.*)$/.exec(st || '');
    return m ? 'Not enough data' + (m[1] ? ': ' + m[1] : '') + '.' : st;
  }
  function rng(r) { return r ? num(r[0]) + ' to ' + num(r[1]) : 'not available'; }

  function api(path) {
    if (!API) return Promise.reject(new Error('Scout Pro is not switched on yet. Please check back soon.'));
    return fetch(API + '/licensing/v1' + path, {headers: {'X-Licence-Key': key}}).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (b) {
        if (r.ok) return b;
        var m = b.detail && typeof b.detail === 'string' ? b.detail :
          r.status === 401 ? 'That key was not recognised.' : r.status === 429 ? 'Too many requests, try again in a minute.' :
          'Something went wrong (' + r.status + ').';
        throw new Error(m);
      });
    }, function () { throw new Error('Could not reach the Scout Pro service.'); });
  }

  /* the club he was rated at, and where he plays now when that differs */
  function clubNow(r) {
    if (!r.current_club) return r.club + ' (2025/26)';
    return r.current_club === r.club ? r.club : r.current_club + ' (rated at ' + r.club + ')';
  }
  /* the 2025/26 club or clubs the forecast is built from */
  function fcFrom(pr) { return String(pr.club || '').split(' + ').join(' and '); }
  function fcMoved(id, pr) { return id.current_club && String(pr.club || '').split(' + ').indexOf(id.current_club) < 0; }

  /* the row for the division he is rated in; some players have one row per division */
  function own(rows, id) { return rows.filter(function (x) { return x.league === id.league; })[0] || rows[0]; }
  function fcNotes(id, pr) {
    if (!PROJ.some(function (k) { return pr.projections[k[0]].estimate != null; })) return '';
    var lm = pr.league_move, h = '';
    if (fcMoved(id, pr)) h += '<p class="fine">The forecast above does not allow for his move to ' + esc(id.current_club) + '.</p>';
    else if (id.current_league && id.current_league !== pr.league) h += '<p class="fine">The forecast above does not allow for his club changing division, to ' + esc(id.current_league) + '.</p>';
    if (lm && lm.shot_volume_range80 && lm.to === id.current_league) h += '<p class="fine">Allowing for the change of division to ' + esc(lm.to) + ': shots per 90 expected ' + rng(lm.shot_volume_range80) + ' (' + esc(STATUS[lm.status] || lm.status) + ').</p>';
    return h;
  }

  /* ---------- key ---------- */
  function stored() {
    try { return sessionStorage.getItem(KEY_NAME) || localStorage.getItem(KEY_NAME); } catch (e) { return null; }
  }
  function useKey(k, remember) {
    key = k;
    api('/meta').then(function (m) {
      try {
        sessionStorage.setItem(KEY_NAME, k);
        if (remember) localStorage.setItem(KEY_NAME, k); else localStorage.removeItem(KEY_NAME);
      } catch (e) {}
      say($('key-msg'), 'Key accepted. Data built ' + String(m.built_utc || '').slice(0, 10) + '.');
      $('tool').hidden = false;
    }).catch(function (e) { key = null; $('tool').hidden = true; say($('key-msg'), e.message, true); });
  }
  $('key-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var k = $('key').value.trim();
    if (!/^qes_lic_[A-Za-z0-9_-]{20,}$/.test(k)) { say($('key-msg'), 'That does not look like a Scout Pro key.', true); return; }
    useKey(k, $('key-remember').checked);
  });
  $('key-forget').addEventListener('click', function () {
    try { sessionStorage.removeItem(KEY_NAME); localStorage.removeItem(KEY_NAME); } catch (e) {}
    key = null; $('key').value = ''; $('tool').hidden = true; say($('key-msg'), 'Key removed from this browser.');
  });

  /* ---------- tabs ---------- */
  document.querySelectorAll('[role=tab]').forEach(function (b) {
    b.addEventListener('click', function () {
      document.querySelectorAll('[role=tab]').forEach(function (x) { x.setAttribute('aria-selected', x === b); });
      document.querySelectorAll('[data-pane]').forEach(function (p) { p.hidden = p.dataset.pane !== b.dataset.tab; });
      if (b.dataset.tab === 'compare') renderCompare();
    });
  });

  /* ---------- CSV (the current view only) ---------- */
  function csv(name, rows) {
    var text = rows.map(function (r) {
      return r.map(function (v) {
        v = v == null ? '' : String(v);
        if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
        return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
      }).join(',');
    }).join('\n');
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], {type: 'text/csv'}));
    a.download = name.replace(/[^\w.-]+/g, '_') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }
  function table(head, rows, numeric) {
    return '<div class="tw"><table><thead><tr>' + head.map(function (h, i) {
      return '<th' + (numeric && numeric[i] ? ' class="n"' : '') + '>' + esc(h) + '</th>';
    }).join('') + '</tr></thead><tbody>' + rows.map(function (r) {
      return '<tr>' + r.map(function (v, i) { return '<td' + (numeric && numeric[i] ? ' class="n"' : '') + '>' + esc(v) + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table></div>';
  }

  /* ---------- player lookup ---------- */
  function search(input, path, hitsEl, label, pick) {
    var q = $(input).value.trim();
    if (q.length < 2) return;
    api(path + '?q=' + encodeURIComponent(q)).then(function (b) {
      hitsEl.innerHTML = b.data.length ? '' : '<li class="muted">No match.</li>';
      b.data.forEach(function (r) {
        var li = document.createElement('li'), bt = document.createElement('button');
        bt.innerHTML = label(r);
        bt.addEventListener('click', function () { hitsEl.innerHTML = ''; pick(r); });
        li.appendChild(bt); hitsEl.appendChild(li);
      });
    }).catch(function (e) { say($('msg'), e.message, true); });
  }
  $('p-go').addEventListener('click', function () {
    search('p-q', '/players/search', $('p-hits'), function (r) {
      return esc(r.name) + ' <small>' + esc(clubNow(r)) + ', ' + esc(r.league) + ' in 2025/26, ' + esc(r.position_group) + '</small>';
    }, loadProfile);
  });
  $('p-q').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('p-go').click(); });

  var PROJ = [['shot_volume', 'Shots per 90'], ['on_target_volume', 'Shots on target per 90'], ['finishing', 'Goals per shot on target']];
  var STATUS = {CALIBRATED: 'range passed the test', NOT_CALIBRATED: 'range failed the test', INSUFFICIENT_DATA: 'not enough data'};

  function loadProfile(r) {
    api('/players/profile?qe_player_id=' + r.qe_player_id).then(function (p) {
      renderProfile(p); say($('msg'), '');
    }).catch(function (e) { say($('msg'), e.message, true); });
  }
  function profileRows(p) {
    var id = p.player_ratings[0], out = [['Player', id.name], ['Current club', id.current_club || 'not available'], ['Rated at (2025/26)', id.club], ['Rated in', id.league], ['Position', id.position_group]];
    id.attributes.forEach(function (a) { out.push(['Rating: ' + a.attribute, a.rating, a.persistence]); });
    var pr = own(p.player_projections, id);
    if (pr) PROJ.forEach(function (k) {
      var x = pr.projections[k[0]]; out.push(['2026/27 forecast, on his record up to 2025/26, when he was at ' + fcFrom(pr) + ': ' + k[1], num(x.estimate), rng(x.range80), STATUS[x.status] || x.status]);
    });
    var inj = own(p.injury_risk, id);
    out.push(['Injury risk (5+ league games missed)', inj ? pct(inj.risk) : 'not covered', inj ? 'base ' + pct(inj.base_rate) : '', inj ? inj.label : '']);
    var d = p.destinations[0];
    if (d) d.destinations.forEach(function (x) { out.push(['Destination ' + x.rank, x.club, num(x.destination_score, 4), 'level fit ' + num(x.level_fit)]); });
    return out;
  }
  function renderProfile(p) {
    var id = p.player_ratings[0], pr = own(p.player_projections, id), inj = own(p.injury_risk, id), d = p.destinations[0];
    var h = '<h3>' + esc(id.name) + '</h3><p class="muted" style="margin:0">' + esc(clubNow(id)) + ', ' +
      esc(id.position_group) + '. Rated in ' + esc(id.league) + ', against his position group in his own division, ' + esc(id.season) + '/' + (Number(id.season) + 1 - 2000) + '.</p>';
    h += '<div class="row" style="margin-top:12px"><button class="btn" id="p-add">Add to compare</button><button class="btn ghost" id="p-csv">Download CSV</button></div>';
    h += '<div class="grid2"><div><h3>Ratings, 1 to 20</h3>' + table(['Attribute', 'Rating', 'Carries into next season'],
      id.attributes.map(function (a) { return [a.attribute, a.rating, a.persistence]; }), [0, 1, 0]) + '</div><div>';
    h += '<h3>2026/27 forecast' + (pr ? ', on his record up to 2025/26, when he was at ' + esc(fcFrom(pr)) : '') + '</h3>' + (pr ? table(['Measure', 'Estimate', '80% range', 'Test'],
      PROJ.map(function (k) { var x = pr.projections[k[0]]; return [k[1], num(x.estimate), rng(x.range80), STATUS[x.status] || x.status]; }), [0, 1, 0, 0]) +
      fcNotes(id, pr)
      : '<p class="muted">No projection: his division is rated but not projected.</p>');
    h += '<h3>Injury risk</h3>' + (inj ? '<p class="muted">' + pct(inj.risk) + ' chance of missing 5 or more league games injured in 2026/27, against a base rate of ' + pct(inj.base_rate) + ' (' + esc(inj.label.replace('_', ' ').toLowerCase()) + ').</p>'
      : '<p class="muted">Not covered. Injury risk covers 7 leagues: Premier League, Championship, Serie A, Bundesliga, La Liga, Ligue 1 and Eredivisie.</p>');
    h += '</div></div><h3>Most natural destinations</h3>';
    h += d && d.status === 'OK' ? table(['#', 'Club', 'Destination score', 'Level fit', 'Role need'],
      d.destinations.map(function (x) { return [x.rank, x.club, num(x.destination_score, 4), num(x.level_fit), num(x.role_need)]; }), [1, 0, 1, 1, 1]) +
      '<p class="fine">Clubs he most naturally moves to from the club he played most games for in 2025/26, by league flow and level. Scores compare within his list only. Role need is context; it did not predict moves.</p>'
      : '<p class="muted">' + esc(d ? plain(d.status) : 'Not available') + '</p>';
    $('p-out').innerHTML = h;
    $('p-add').addEventListener('click', function () {
      if (compare.some(function (c) { return c.qe_player_id === p.qe_player_id; })) { say($('msg'), 'Already in the comparison.'); return; }
      if (compare.length >= MAX_COMPARE) { say($('msg'), 'Scout Pro compares up to three players. Remove one first.', true); return; }
      compare.push(p); $('cmp-n').textContent = compare.length; say($('msg'), id.name + ' added to the comparison.');
    });
    $('p-csv').addEventListener('click', function () { csv(id.name, [['Item', 'Value', 'Detail', 'Note']].concat(profileRows(p))); });
  }

  /* ---------- club and role shortlist ---------- */
  $('c-go').addEventListener('click', function () {
    search('c-q', '/clubs/search', $('c-hits'), function (r) {
      return esc(r.club) + ' <small>' + esc(r.league) + '</small>';
    }, function (r) { club = r; $('c-picked').textContent = r.club + ', ' + r.league; $('c-run').disabled = false; });
  });
  $('c-q').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('c-go').click(); });
  var SL = [['shot_volume', 'Shots'], ['chance_creation', 'Key passes'], ['dribbling', 'Dribbles'], ['goal_involvement', 'Goals + assists']];
  function slRows(s) {
    return s.targets.map(function (t) {
      var r = [t.name, t.club, t.league, num(t.fit, 3), num(t.realism)];
      SL.forEach(function (k) { var x = t.projection[k[0]]; r.push(x ? num(x.estimate) + ' (' + rng(x.range80) + ')' : ''); });
      r.push(t.injury ? pct(t.injury.risk) + ', ' + t.injury.label.replace('_', ' ').toLowerCase() : 'not covered');
      return r;
    });
  }
  $('c-run').addEventListener('click', function () {
    if (!club) return;
    var role = $('c-role').value;
    api('/role-shortlists?qe_club_id=' + club.qe_club_id + '&role=' + encodeURIComponent(role)).then(function (b) {
      var s = b.data[0];
      if (!s) { $('c-out').innerHTML = '<p class="muted">No shortlist for this club and role.</p>'; return; }
      var h = '<h3>' + esc(s.club) + ', ' + esc($('c-role').selectedOptions[0].text) + '</h3>';
      if (s.status !== 'OK') { $('c-out').innerHTML = h + '<p class="muted">' + esc(plain(s.status)) + '</p>'; return; }
      h += '<p class="muted" style="margin:0">' + esc(s.club) + '\'s current output in the role is measured on ' + esc(s.measured_on) + (s.measured_on === 1 ? ' player, so fit figures can run large.' : ' players.') +
        ' From ' + esc(s.pool_size) + ' players in the role, ' + esc(s.passing) + ' passed every filter' + (s.passing > 3 ? '; the top three are shown. ' : '. ') +
        (s.gap_metrics.length ? 'Where the current squad falls short of the division\'s six highest-rated clubs: ' + esc(s.gap_metrics.join(', ').replace(/_/g, ' ')) + '.' : 'No gap against the division\'s six highest-rated clubs on the measures that carry over.') + '</p>';
      if (!s.targets.length) {
        h += '<p class="muted">Nobody passed every filter for this club and role.</p>';
      } else {
        h += table(['Player', 'Current club', 'Division', 'Fit', 'Realism'].concat(SL.map(function (k) { return k[1] + ' per 90 (80% range)'; })).concat(['Injury risk']),
          slRows(s), [0, 0, 0, 1, 1, 1, 1, 1, 1, 0]);
        h += '<p class="fine">Fit above 1 means he projects to replace what the club has in the role. Realism, 0 to 1, is how natural a next step the club is for him. Projections are per 90 after a move to the club. Tested on ' + esc(s.model_test_moves) + ' moves the model had not seen. Built ' + esc(s.built) + '.</p>';
        h += '<button class="btn ghost" id="c-csv">Download CSV</button>';
      }
      $('c-out').innerHTML = h;
      var b2 = $('c-csv');
      if (b2) b2.addEventListener('click', function () {
        csv(s.club + '_' + s.role + '_shortlist', [['Player', 'Current club', 'Division', 'Fit', 'Realism'].concat(SL.map(function (k) { return k[1] + ' per 90 (80% range)'; })).concat(['Injury risk'])].concat(slRows(s)));
      });
      say($('msg'), '');
    }).catch(function (e) { say($('msg'), e.message, true); });
  });

  /* ---------- compare ---------- */
  function cmpRows() {
    var names = {};
    compare.forEach(function (p) { p.player_ratings[0].attributes.forEach(function (a) { names[a.attribute] = 1; }); });
    var rows = Object.keys(names).map(function (n) {
      return [n].concat(compare.map(function (p) {
        var a = p.player_ratings[0].attributes.filter(function (x) { return x.attribute === n; })[0];
        return a ? a.rating : '';
      }));
    });
    rows.push(['Shots per 90, 2026/27 forecast on his record up to 2025/26'].concat(compare.map(function (p) {
      var x = own(p.player_projections, p.player_ratings[0]); return x && x.projections.shot_volume.estimate != null ? num(x.projections.shot_volume.estimate) : 'not available';
    })));
    rows.push(['Injury risk'].concat(compare.map(function (p) { var x = own(p.injury_risk, p.player_ratings[0]); return x ? pct(x.risk) : 'not covered'; })));
    return rows;
  }
  function renderCompare() {
    if (!compare.length) { $('cmp-out').innerHTML = '<p class="muted">Nothing to compare yet.</p>'; return; }
    var head = [''].concat(compare.map(function (p) { var i = p.player_ratings[0]; return i.name + ', ' + clubNow(i); }));
    var h = table(head, cmpRows(), [0, 1, 1, 1]) +
      '<p class="fine">Ratings are against each player\'s position in his own division, so a 15 in one division is not the same level as a 15 in another.</p>' +
      '<div class="row">' + compare.map(function (p, i) { return '<button class="btn ghost" data-rm="' + i + '">Remove ' + esc(p.player_ratings[0].name) + '</button>'; }).join('') +
      '<button class="btn ghost" id="cmp-csv">Download CSV</button></div>';
    $('cmp-out').innerHTML = h;
    $('cmp-out').querySelectorAll('[data-rm]').forEach(function (b) {
      b.addEventListener('click', function () { compare.splice(+b.dataset.rm, 1); $('cmp-n').textContent = compare.length; renderCompare(); });
    });
    $('cmp-csv').addEventListener('click', function () { csv('comparison', [head].concat(cmpRows())); });
  }

  if (!API) say($('key-msg'), 'Scout Pro is not switched on yet. Please check back soon.');
  var k = stored(), kept = false;
  try { kept = !!localStorage.getItem(KEY_NAME); } catch (e) {}
  if (k && API) { $('key').value = k; $('key-remember').checked = kept; useKey(k, kept); }
})();
