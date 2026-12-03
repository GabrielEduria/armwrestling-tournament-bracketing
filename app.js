'use strict';
/* Heavyweight double elimination: 2 losses and you are out.
   Round by round pairing. Undefeated players meet undefeated players,
   one-loss players meet one-loss players. Odd group: fewest byes so far gets the bye. */

var KEY = 'armtourney-v1';
var PRACTICE = ['Marco', 'Jun', 'Rico', 'Bong', 'Dante', 'Ken', 'Paolo', 'Migs', 'Rey'];

function freshState() {
  return { v: 0, started: false, players: [], results: [], round: 0, matches: [], byes: [] };
}
var S = freshState();

/* ---------- logic ---------- */
function nm(id) { return S.players[id - 1].name; }

function lossCount(id) {
  var n = 0;
  for (var i = 0; i < S.results.length; i++) if (S.results[i].l === id) n++;
  return n;
}

function played(a, b) {
  for (var i = 0; i < S.results.length; i++) {
    var r = S.results[i];
    if ((r.w === a && r.l === b) || (r.w === b && r.l === a)) return true;
  }
  return false;
}

function aliveIds() {
  var out = [];
  for (var i = 0; i < S.players.length; i++) {
    var id = S.players[i].id;
    if (lossCount(id) < 2) out.push(id);
  }
  return out;
}

function champion() {
  if (!S.started || !S.results.length) return null;
  var a = aliveIds();
  return a.length === 1 ? a[0] : null;
}

function pairPool(pool, kind) {
  var list = pool.slice();
  if (list.length % 2 === 1) {
    var cand = list.slice().sort(function (x, y) {
      return (S.players[x - 1].byes - S.players[y - 1].byes) || (x - y);
    })[0];
    list = list.filter(function (i) { return i !== cand; });
    S.players[cand - 1].byes++;
    S.byes.push({ id: cand, kind: kind });
  }
  var m = list.length, pairs = [], k;
  for (k = 0; k < m / 2; k++) pairs.push([list[k], list[m - 1 - k]]);
  for (var i = 0; i < pairs.length; i++) {
    if (!played(pairs[i][0], pairs[i][1])) continue;
    var fixed = false;
    for (var j = 0; j < pairs.length && !fixed; j++) {
      if (j === i) continue;
      var a = pairs[i][0], b = pairs[i][1], c = pairs[j][0], d = pairs[j][1];
      if (!played(a, d) && !played(c, b)) { pairs[i] = [a, d]; pairs[j] = [c, b]; fixed = true; }
      else if (!played(a, c) && !played(b, d)) { pairs[i] = [a, c]; pairs[j] = [b, d]; fixed = true; }
    }
  }
  return pairs.map(function (p) { return { kind: kind, a: p[0], b: p[1] }; });
}

function nextRound() {
  var alive = aliveIds();
  S.round++;
  S.matches = [];
  S.byes = [];
  var W = alive.filter(function (i) { return lossCount(i) === 0; });
  var L = alive.filter(function (i) { return lossCount(i) === 1; });
  var list = [];
  if (W.length === 1 && L.length === 1) list.push({ kind: 'GF', a: W[0], b: L[0] });
  else list = pairPool(W, 'W').concat(pairPool(L, 'L'));
  list.forEach(function (m, idx) {
    m.id = S.round + '-' + (idx + 1);
    m.winner = null;
    m.rematch = played(m.a, m.b);
    if (m.kind === 'GF') m.label = 'Grand final';
    else if (alive.length === 2) m.label = W.length === 2 ? 'Winners final' : 'Championship match';
    else m.label = m.kind === 'W' ? 'Winners bracket' : 'Losers bracket';
    S.matches.push(m);
  });
}

function startTournament(names) {
  S = freshState();
  S.players = names.map(function (n, i) { return { id: i + 1, name: n, byes: 0 }; });
  S.started = true;
  nextRound();
}

function findMatch(mid) {
  for (var i = 0; i < S.matches.length; i++) if (S.matches[i].id === mid) return S.matches[i];
  return null;
}

function clearResult(mid) {
  S.results = S.results.filter(function (r) { return r.m !== mid; });
}

function pickWinner(mid, side) {
  var m = findMatch(mid);
  if (!m) return;
  var w = side === 'a' ? m.a : m.b;
  var l = side === 'a' ? m.b : m.a;
  clearResult(mid);
  S.results.push({ r: S.round, w: w, l: l, m: mid });
  m.winner = w;
}

function undoWinner(mid) {
  var m = findMatch(mid);
  if (!m) return;
  clearResult(mid);
  m.winner = null;
}

function roundDone() {
  return S.matches.length > 0 && S.matches.every(function (m) { return !!m.winner; });
}

function parseNames(text) {
  var seen = {}, out = [];
  text.split(/\r?\n/).forEach(function (line) {
    var n = line.replace(/^\s*\d+\s*[\.\)\-:]\s*/, '').trim();
    if (!n) return;
    var base = n, c = 2;
    while (seen[n.toLowerCase()]) { n = base + ' (' + c + ')'; c++; }
    seen[n.toLowerCase()] = true;
    out.push(n);
  });
  return out;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    get S() { return S; },
    startTournament: startTournament, nextRound: nextRound, pickWinner: pickWinner,
    undoWinner: undoWinner, roundDone: roundDone, champion: champion, aliveIds: aliveIds,
    lossCount: lossCount, parseNames: parseNames
  };
}

/* ---------- interface ---------- */
if (typeof document !== 'undefined' && document.getElementById('view')) (function () {
  var tab = 'round';
  var status = 'device';
  var confirmNew = false;
  var backupText = '';
  var restoreMsg = '';
  var dbRef = null, writing = false, dirty = false;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }

  /* ----- saving ----- */
  function localSave() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function localLoad() {
    try {
      var t = localStorage.getItem(KEY);
      if (t) { var o = JSON.parse(t); if (o && o.players) S = o; }
    } catch (e) {}
  }
  function pushDb() {
    if (!dbRef) return Promise.resolve();
    if (writing) { dirty = true; return Promise.resolve(); }
    writing = true;
    status = 'syncing'; paintStatus();
    var run = function () {
      dirty = false;
      return dbRef.set({ json: JSON.stringify(S), v: S.v }).then(function () {
        if (dirty) return run();
      });
    };
    return run().then(function () { status = 'synced'; }, function () { status = 'device'; })
      .then(function () { writing = false; paintStatus(); });
  }
  function save() { S.v++; localSave(); pushDb(); paintStatus(); }

  function paintStatus() {
    var el = document.getElementById('status');
    if (!el) return;
    var t = { device: 'Saved on this device', syncing: 'Saving…', synced: 'Saved online' }[status] || '';
    el.textContent = t;
  }

  /* ----- views ----- */
  function sideBtn(m, side) {
    var id = side === 'a' ? m.a : m.b;
    var cls = 'side';
    if (m.winner) cls += m.winner === id ? ' won' : ' lost';
    return '<button class="' + cls + '" data-act="win" data-m="' + m.id + '" data-side="' + side + '">' +
      '<span class="who">' + esc(nm(id)) + '</span>' +
      '<span class="hint">' + (m.winner === id ? 'Winner' : (m.winner ? 'Tap to switch' : 'Tap if wins')) + '</span></button>';
  }

  function matchCard(m, nowId) {
    var cls = 'match' + (m.winner ? ' done' : '') + (m.id === nowId ? ' now' : '');
    var h = '<article class="' + cls + '"><div class="mtop"><span class="tag">' + esc(m.label) + '</span>';
    if (m.rematch) h += '<span class="tag warn">Played before</span>';
    if (m.id === nowId) h += '<span class="tag live">Now calling</span>';
    h += '</div><div class="faceoff">' + sideBtn(m, 'a') + '<span class="vs">vs</span>' + sideBtn(m, 'b') + '</div>';
    if (m.winner) {
      var lo = m.winner === m.a ? m.b : m.a;
      var n = lossCount(lo);
      h += '<div class="mfoot"><span>' + esc(nm(m.winner)) + ' wins. ' + esc(nm(lo)) + ' has ' + plural(n, 'loss') +
        (n >= 2 ? ' and is out.' : '.') + '</span><button class="link" data-act="undo" data-m="' + m.id + '">Undo</button></div>';
    }
    return h + '</article>';
  }

  function counts() {
    var c = { w: 0, l: 0, o: 0 };
    S.players.forEach(function (p) {
      var n = lossCount(p.id);
      if (n === 0) c.w++; else if (n === 1) c.l++; else c.o++;
    });
    return c;
  }

  function viewRound() {
    var c = counts();
    var h = '<div class="chips"><span class="chip win"><b>' + c.w + '</b> undefeated</span>' +
      '<span class="chip lose"><b>' + c.l + '</b> one loss</span>' +
      '<span class="chip out"><b>' + c.o + '</b> out</span></div>';
    var champ = champion();
    if (champ) {
      return h + '<section class="champ"><p class="eyebrow">Champion</p><h2>' + esc(nm(champ)) + '</h2>' +
        '<p>' + plural(S.results.length, 'match') + ' played over ' + plural(S.round, 'round') + '.</p></section>' +
        '<div class="stack">' + S.matches.map(function (m) { return matchCard(m, null); }).join('') + '</div>';
    }
    var pending = S.matches.filter(function (m) { return !m.winner; });
    var nowId = pending.length ? pending[0].id : null;
    var doneN = S.matches.length - pending.length;
    h += '<div class="roundbar"><h2>Round ' + S.round + '</h2><span class="muted">' + doneN + ' of ' + S.matches.length + ' matches done</span></div>';
    if (nowId) {
      var cur = pending[0];
      h += '<section class="callout"><p class="eyebrow">Call out</p><p class="names">' + esc(nm(cur.a)) +
        ' <span>vs</span> ' + esc(nm(cur.b)) + '</p></section>';
    }
    if (S.byes.length) {
      h += '<p class="byes"><b>Bye this round:</b> ' + S.byes.map(function (b) {
        return esc(nm(b.id)) + (b.kind === 'W' ? ' (undefeated)' : ' (one loss)');
      }).join(', ') + '. No match needed, they move on.</p>';
    }
    h += '<div class="stack">' + S.matches.map(function (m) { return matchCard(m, nowId); }).join('') + '</div>';
    if (roundDone()) {
      h += '<button class="primary big" data-act="next">Start round ' + (S.round + 1) + '</button>';
    } else {
      h += '<p class="muted center">Finish every match to unlock the next round.</p>';
    }
    return h;
  }

  function dots(n) { return '<span class="dots" aria-label="' + plural(n, 'loss') + '">' + (n >= 1 ? '●' : '○') + (n >= 2 ? '●' : '○') + '</span>'; }

  function group(title, cls, ids) {
    var h = '<section class="group ' + cls + '"><h3>' + title + ' <span>' + ids.length + '</span></h3>';
    if (!ids.length) return h + '<p class="muted">Nobody here.</p></section>';
    h += '<ul>' + ids.map(function (id) {
      return '<li><span class="seed">' + id + '</span><span class="nm">' + esc(nm(id)) + '</span>' + dots(lossCount(id)) + '</li>';
    }).join('') + '</ul></section>';
    return h;
  }

  function viewStandings() {
    var ids = S.players.map(function (p) { return p.id; });
    return group('Undefeated', 'win', ids.filter(function (i) { return lossCount(i) === 0; })) +
      group('One loss', 'lose', ids.filter(function (i) { return lossCount(i) === 1; })) +
      group('Out', 'out', ids.filter(function (i) { return lossCount(i) >= 2; }));
  }

  function viewResults() {
    if (!S.results.length) return '<p class="muted">No results yet. Tap a winner on the Round tab.</p>';
    return '<ul class="log">' + S.results.slice().reverse().map(function (r) {
      return '<li><span class="rd">R' + r.r + '</span><span><b>' + esc(nm(r.w)) + '</b> beat ' + esc(nm(r.l)) + '</span></li>';
    }).join('') + '</ul>';
  }

  function viewSetup() {
    var h = '';
    if (!S.started) {
      h += '<section class="panel"><h2>Add the fighters</h2>' +
        '<p class="muted">One name per line. Put the strongest first. Seed order decides byes and who meets who in round 1.</p>' +
        '<label for="names" class="sr">Names</label>' +
        '<textarea id="names" rows="12" placeholder="Example, replace with your names:&#10;Marco&#10;Jun&#10;Rico"></textarea>' +
        '<p id="namecount" class="muted">0 players</p>' +
        '<div class="row"><button class="primary" data-act="start">Start tournament</button>' +
        '<button class="ghost" data-act="practice">Fill 9 practice names</button></div>' +
        '<p id="setupmsg" class="err" role="alert"></p></section>';
    } else {
      h += '<section class="panel"><h2>Tournament running</h2><p class="muted">' + plural(S.players.length, 'player') +
        ', round ' + S.round + '. This page saves every tap.</p></section>';
      h += '<section class="panel"><h2>Backup</h2><p class="muted">Copy this text somewhere safe. Paste it back here to restore.</p>' +
        '<div class="row"><button class="ghost" data-act="copy">Copy backup</button></div>' +
        (backupText ? '<textarea id="backupbox" rows="4" readonly>' + esc(backupText) + '</textarea>' : '') +
        '<label for="restore" class="sr">Paste backup</label><textarea id="restore" rows="3" placeholder="Paste a backup here"></textarea>' +
        '<div class="row"><button class="ghost" data-act="restore">Restore from backup</button></div>' +
        (restoreMsg ? '<p class="err" role="alert">' + esc(restoreMsg) + '</p>' : '') + '</section>';
      h += '<section class="panel danger"><h2>Start over</h2>';
      if (!confirmNew) h += '<p class="muted">Clears all players and results.</p><button class="ghost" data-act="newt">New tournament</button>';
      else h += '<p>This erases everything. Copy a backup first if unsure.</p><div class="row"><button class="danger-btn" data-act="newt-yes">Yes, erase</button><button class="ghost" data-act="newt-no">Cancel</button></div>';
      h += '</section>';
    }
    return h;
  }

  function render() {
    var nav = document.getElementById('tabs');
    var tabs = S.started ? [['round', 'Round'], ['standings', 'Standings'], ['results', 'Results'], ['setup', 'Setup']] : [['setup', 'Setup']];
    if (!S.started) tab = 'setup';
    nav.innerHTML = tabs.map(function (t) {
      return '<button role="tab" aria-selected="' + (tab === t[0]) + '" class="' + (tab === t[0] ? 'on' : '') + '" data-act="tab" data-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    var v = document.getElementById('view');
    var keepNames = document.getElementById('names');
    var typed = keepNames ? keepNames.value : '';
    v.innerHTML = tab === 'round' ? viewRound() : tab === 'standings' ? viewStandings() : tab === 'results' ? viewResults() : viewSetup();
    var nb = document.getElementById('names');
    if (nb) { nb.value = typed; updateCount(); }
    document.getElementById('roundchip').textContent = S.started ? 'Round ' + S.round : 'Not started';
    paintStatus();
  }

  function updateCount() {
    var nb = document.getElementById('names'), c = document.getElementById('namecount');
    if (nb && c) c.textContent = plural(parseNames(nb.value).length, 'player');
  }

  /* ----- events ----- */
  document.addEventListener('input', function (e) { if (e.target.id === 'names') updateCount(); });

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var act = el.getAttribute('data-act');
    if (act === 'tab') { tab = el.getAttribute('data-tab'); confirmNew = false; render(); return; }
    if (act === 'practice') { document.getElementById('names').value = PRACTICE.join('\n'); updateCount(); return; }
    if (act === 'start') {
      var names = parseNames(document.getElementById('names').value);
      if (names.length < 2) { document.getElementById('setupmsg').textContent = 'Add at least 2 names, one per line.'; return; }
      startTournament(names); tab = 'round'; save(); render(); return;
    }
    if (act === 'win') { pickWinner(el.getAttribute('data-m'), el.getAttribute('data-side')); save(); render(); return; }
    if (act === 'undo') { undoWinner(el.getAttribute('data-m')); save(); render(); return; }
    if (act === 'next') { nextRound(); save(); render(); window.scrollTo(0, 0); return; }
    if (act === 'copy') {
      backupText = JSON.stringify(S);
      try { navigator.clipboard.writeText(backupText).then(function () { restoreMsg = ''; }, function () {}); } catch (err) {}
      render(); return;
    }
    if (act === 'restore') {
      try {
        var o = JSON.parse(document.getElementById('restore').value);
        if (!o || !Array.isArray(o.players) || !Array.isArray(o.results)) throw new Error('bad');
        o.v = Math.max(S.v, o.v || 0) + 1; S = o; restoreMsg = ''; localSave(); pushDb(); tab = 'round';
      } catch (err) { restoreMsg = 'That text is not a valid backup. Copy the whole backup and try again.'; }
      render(); return;
    }
    if (act === 'newt') { confirmNew = true; render(); return; }
    if (act === 'newt-no') { confirmNew = false; render(); return; }
    if (act === 'newt-yes') {
      var v = S.v; S = freshState(); S.v = v + 1; confirmNew = false; backupText = ''; localSave(); pushDb(); tab = 'setup'; render(); return;
    }
  });

  /* ----- start ----- */
  localLoad();
  render();

  if (window.claude && window.claude.use) {
    window.claude.use('db').then(function (db) {
      if (!db) return;
      dbRef = db.doc('tournament/main');
      dbRef.onSnapshot(function (snap) {
        if (!snap.exists) { if (S.started) pushDb(); return; }
        if (snap.metadata && snap.metadata.hasPendingWrites) return;
        var r;
        try { r = JSON.parse(snap.data().json); } catch (err) { return; }
        if (!r || !r.players) return;
        if ((r.v || 0) > S.v) { S = r; localSave(); status = 'synced'; render(); }
        else if ((r.v || 0) < S.v) pushDb();
        else { status = 'synced'; paintStatus(); }
      }, function () { status = 'device'; paintStatus(); });
    }, function () {});
  }
})();
