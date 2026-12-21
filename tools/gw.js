// Liest die Daten von bskv.sportwinner.de so aus, wie die Seite sie anzeigt.
// Läuft in einem unsichtbaren WebView; Ergebnis geht über window.GW (Android) zurück.
(function () {
  if (window.__gwRunning) return;
  window.__gwRunning = true;

  var CLUB = 'Grün Weiß Niederwinkling';
  var A = window.GW;
  function log(s) { try { A.progress(s); } catch (e) {} }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function norm(s) { return (s || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim(); }
  function low(s) { return norm(s).toLowerCase(); }

  function allLinks() { return Array.prototype.slice.call(document.querySelectorAll('a')); }
  // Eintrag in einem aufgeklappten Menü (Link in einer Liste, die selbst in einem Listenpunkt steckt)
  function isItem(a) { var ul = a.closest('ul'); return !!(ul && ul.parentElement && ul.parentElement.closest('li')); }
  function toggles() {
    // nur aufklappbare Menüs mit Text (nicht Home- oder Einstellungs-Symbol)
    return allLinks().filter(function (a) { return !isItem(a) && a.closest('nav, .navbar') && norm(a.textContent) !== '' && a.parentElement && a.parentElement.tagName === 'LI'; });
  }
  function findItem(text) {
    var t = low(text);
    return allLinks().filter(function (a) { return isItem(a) && low(a.textContent) === t; })[0] || null;
  }
  // Menüs werden von der Seite erst beim Aufklappen gefüllt: nötigenfalls jedes Menü kurz öffnen
  async function item(text) {
    var a = findItem(text);
    if (a) return a;
    var tg = toggles();
    for (var i = 0; i < tg.length; i++) {
      tg[i].click();
      await sleep(400);
      a = findItem(text);
      if (a) return a;
      tg[i].click();
      await sleep(150);
    }
    return null;
  }
  async function openAllMenus() {
    var tg = toggles();
    log('Öffne Menüs: ' + tg.map(function (a) { return norm(a.textContent); }).join(', '));
    for (var i = 0; i < tg.length; i++) { tg[i].click(); await sleep(400); tg[i].click(); await sleep(150); }
  }
  function toggleTexts() {
    return allLinks().filter(function (a) { return !isItem(a) && a.closest('nav, .navbar'); })
      .map(function (a) { return low(a.textContent); });
  }
  function hasToggle(text) { return toggleTexts().indexOf(low(text)) >= 0; }

  function cellText(td) {
    if (td.querySelector('table')) return norm((td.innerText || td.textContent).replace(/\t/g, ' '));
    var ps = td.querySelectorAll('p');
    if (ps.length) return Array.prototype.slice.call(ps).map(function (p) { return norm(p.innerText || p.textContent); })
      .filter(function (x) { return x; }).join('\n');
    var kids = Array.prototype.slice.call(td.children).filter(function (e) { return norm(e.textContent); });
    if (kids.length >= 2) return kids.map(function (e) { return norm(e.textContent); }).join(' | ');
    var t = norm(td.textContent);
    if (!t) { var ti = td.querySelector('[title]'); if (ti) t = '@' + ti.getAttribute('title'); }
    return t;
  }
  function topTables() {
    return Array.prototype.slice.call(document.querySelectorAll('table'))
      .filter(function (t) { return !t.parentElement.closest('table'); });
  }
  function rows(t) {
    var out = [];
    Array.prototype.slice.call(t.rows).forEach(function (tr) {
      if (tr.closest('table') !== t) return;
      out.push(Array.prototype.slice.call(tr.cells).map(cellText));
    });
    return out;
  }
  function head(t) { return low(t.rows.length ? t.rows[0].textContent : ''); }
  function bodyText() { return (document.body.innerText || '').length + ':' + norm((document.body.innerText || '').slice(0, 3000)); }

  async function waitFor(fn, ms) {
    var t0 = Date.now();
    while (Date.now() - t0 < (ms || 15000)) {
      try { var v = fn(); if (v) return v; } catch (e) {}
      await sleep(250);
    }
    return null;
  }
  // nach einem Klick warten, bis sich die Seite geändert hat und ruhig ist
  async function clickAndWait(a, ok) {
    var before = bodyText();
    a.click();
    var changed = await waitFor(function () { return bodyText() !== before && ok(); }, 15000);
    if (!changed) { if (!ok()) return false; }
    var last = bodyText(), stable = 0;
    for (var i = 0; i < 20 && stable < 2; i++) { await sleep(300); var now = bodyText(); if (now === last) stable++; else { stable = 0; last = now; } }
    return true;
  }

  function overview() {
    var o = { tabelle: [], best: [], rekord: [], schnitt: [], aktuell: [] };
    topTables().forEach(function (t) {
      var h = head(t);
      if (h.indexOf('tabelle') >= 0) o.tabelle = rows(t);
      else if (h.indexOf('spieltagbester') >= 0) o.best = rows(t);
      else if (h.indexOf('rekord') >= 0) o.rekord = rows(t);
      else if (h.indexOf('schnittliste') >= 0) o.schnitt = rows(t);
      else o.aktuell = o.aktuell.concat(rows(t));
    });
    return o;
  }

  async function ensureClub() {
    if (hasToggle(CLUB)) return true;
    log('Stelle Verein ein …');
    var navLinks = allLinks().filter(function (a) { return a.closest('nav, .navbar') && !isItem(a); });
    var gear = navLinks[1];
    if (!gear) return false;
    gear.click();
    var inp = await waitFor(function () {
      return Array.prototype.slice.call(document.querySelectorAll('input'))
        .filter(function (i) { return (i.placeholder || '').indexOf('Betzigau') >= 0; })[0];
    }, 8000);
    if (!inp) return false;
    var setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    inp.focus();
    setter.call(inp, '');
    // Buchstabe für Buchstabe tippen – wie ein Mensch
    for (var ci = 0; ci < CLUB.length; ci++) {
      var ch = CLUB[ci];
      inp.dispatchEvent(new KeyboardEvent('keydown', { key: ch, bubbles: true }));
      inp.dispatchEvent(new KeyboardEvent('keypress', { key: ch, bubbles: true }));
      setter.call(inp, inp.value + ch);
      inp.dispatchEvent(new Event('input', { bubbles: true }));
      inp.dispatchEvent(new KeyboardEvent('keyup', { key: ch, bubbles: true }));
      await sleep(15);
    }
    ['change', 'blur'].forEach(function (ev) { inp.dispatchEvent(new Event(ev, { bubbles: true })); });
    try { if (window.jQuery) window.jQuery(inp).val(CLUB).trigger('input').trigger('keyup').trigger('change'); } catch (e) {}
    var cb = Array.prototype.slice.call(document.querySelectorAll('input[type=checkbox]'))
      .filter(function (c) { return low((c.closest('label') || c.parentElement).textContent).indexOf('hervorheben') >= 0; })[0];
    if (cb && !cb.checked) cb.click();
    await sleep(300);
    var ok = Array.prototype.slice.call(document.querySelectorAll('button'))
      .filter(function (b) { return low(b.textContent) === 'ok'; })[0];
    if (ok) ok.click();
    return !!(await waitFor(function () { return hasToggle(CLUB); }, 10000));
  }

  function leagueItems() {
    var seen = {};
    return allLinks().filter(isItem).map(function (a) { return norm(a.textContent); })
      .filter(function (t) {
        if (seen[t] || t.indexOf(' - ') < 0 || /spieltag/i.test(t)) return false;
        seen[t] = 1; return true;
      });
  }

  async function scrapeLeague(name) {
    var L = { name: name };
    var a = await item(name);
    if (!a) return null;
    await clickAndWait(a, function () { return hasToggle(name) && topTables().some(function (t) { return head(t).indexOf('tabelle') >= 0; }); });
    var o = overview();
    L.tabelle = o.tabelle; L.best = o.best; L.rekord = o.rekord; L.schnitt = o.schnitt; L.aktuell = o.aktuell;
    var sp = await item('Spielplan');
    if (sp && await clickAndWait(sp, function () { return hasToggle('Spielplan') && topTables().some(function (t) { return head(t).indexOf('nr.') === 0; }); })) {
      var t = topTables().filter(function (t) { return head(t).indexOf('nr.') === 0; })[0];
      L.spielplan = t ? rows(t) : [];
    }
    var ba = await item('Bahnanlagen');
    if (ba && await clickAndWait(ba, function () { return hasToggle('Bahnanlagen') && /spielzeit/i.test(document.body.innerText); })) {
      L.bahnen = [];
      topTables().forEach(function (t) { L.bahnen = L.bahnen.concat(rows(t)); });
    }
    return L;
  }

  async function run() {
    var res = { ok: false, leagues: [], club: {}, mode: '', stand: new Date().toISOString() };
    try {
      log('Verbinde mit bskv.sportwinner.de …');
      await waitFor(function () { return allLinks().filter(function (a) { return a.closest('nav, .navbar'); }).length > 3 && toggleTexts().some(function (t) { return /\d{4}/.test(t); }); }, 20000);
      await sleep(800);
      var club = await ensureClub();
      var names = [];
      if (club) {
        res.mode = 'club';
        await openAllMenus();
        names = leagueItems();
        if (!names.length) { await sleep(1500); await openAllMenus(); names = leagueItems(); }
      } else {
        // Notweg: über Bezirk Niederbayern → Bezirksligen / Donau
        res.mode = 'region';
        var nb = await item('Niederbayern');
        if (nb) await clickAndWait(nb, function () { return hasToggle('Niederbayern'); });
        var all = [];
        for (var k of ['Bezirksligen', 'Donau']) {
          var b = await item(k);
          if (b && await clickAndWait(b, function () { return hasToggle(k); })) {
            await openAllMenus();
            leagueItems().forEach(function (n) { all.push(n); });
          }
        }
        names = all.filter(function (v, i) { return all.indexOf(v) === i; });
      }
      for (var i = 0; i < names.length; i++) {
        log('Lade ' + names[i] + ' (' + (i + 1) + '/' + names.length + ') …');
        var L = await scrapeLeague(names[i]);
        if (!L) continue;
        var mine = JSON.stringify(L.tabelle || []).indexOf('Niederwinkling') >= 0;
        if (club || mine) res.leagues.push(L);
      }
      if (club) {
        var s = await item('Schnittliste');
        if (s && await clickAndWait(s, function () { return hasToggle('Schnittliste') && !topTables().some(function (t) { return head(t).indexOf('tabelle') >= 0; }); })) {
          var st = topTables().filter(function (t) { return head(t).indexOf('schnittliste') >= 0; })[0];
          res.club.schnitt = st ? rows(st) : [];
        }
      }
      res.ok = res.leagues.length > 0;
      if (!res.ok) res.debug = norm((document.querySelector('nav, .navbar') || document.body).innerText).slice(0, 600) + ' || items: ' +
        allLinks().filter(isItem).map(function (a) { return norm(a.textContent); }).join(' ; ').slice(0, 800);
      if (!res.ok) res.error = 'Keine Ligen gefunden (Modus ' + res.mode + ')';
    } catch (e) {
      res.error = String(e && e.message || e);
    }
    A.result(JSON.stringify(res));
  }
  run();
})();
