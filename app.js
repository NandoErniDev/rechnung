/* Rechnung – Schweizer Rechnungsgenerator. Alles lokal, kein Netzwerk ausser jsPDF-CDN. */
(function () {
  'use strict';

  var STORE = 'ch-rechnung-v2';
  var COUNTER = 'ch-rechnung-counter';

  var $ = function (id) { return document.getElementById(id); };

  var FIELDS = {
    iCompany: 'company', iStreet: 'street', iZip: 'zip', iCity: 'city',
    iEmail: 'email', iPhone: 'phone', iWeb: 'web', iVat: 'vat', iIban: 'iban', iBank: 'bank',
    cCompany: 'cCompany', cStreet: 'cStreet', cZip: 'cZip', cCity: 'cCity', cCountry: 'cCountry',
    mNumber: 'number', mDate: 'date', mDue: 'due', mRef: 'ref',
    mVat: 'vatRate', mTerms: 'terms', mNote: 'note'
  };

  var state = {
    company: '', street: '', zip: '', city: '', email: '', phone: '', web: '', vat: '', iban: '', bank: '',
    cCompany: '', cStreet: '', cZip: '', cCity: '', cCountry: 'Schweiz',
    number: '', date: '', due: '', ref: '',
    vatRate: 8.1, round: true,
    terms: 'Zahlbar innert 30 Tagen ohne Abzug.',
    note: '',
    items: []
  };

  /* ---------- Helfer ---------- */

  function money(n) {
    var neg = n < 0;
    var s = Math.abs(n).toFixed(2);
    var parts = s.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, "'");
    return (neg ? '-' : '') + parts.join('.');
  }

  function chf(n) { return 'CHF ' + money(n); }

  function cents(v) { return Math.round((Number(v) || 0) * 100); }

  function fromCents(c) { return c / 100; }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  function isoDate(d) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }

  function prettyDate(iso) {
    if (!iso) return '–';
    var p = iso.split('-');
    if (p.length !== 3) return iso;
    return p[2] + '.' + p[1] + '.' + p[0];
  }

  function today() { return isoDate(new Date()); }

  function plusDays(iso, days) {
    var d = iso ? new Date(iso + 'T12:00:00') : new Date();
    if (isNaN(d.getTime())) d = new Date();
    d.setDate(d.getDate() + days);
    return isoDate(d);
  }

  function joinParts(parts, sep) {
    return parts.filter(function (p) { return p && String(p).trim(); }).join(sep);
  }

  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._t);
    t._t = setTimeout(function () { t.classList.remove('show'); }, 2600);
  }

  /* ---------- Rechnen ---------- */

  function lineAmountCents(it) {
    var qty = Number(it.qty) || 0;
    var price = cents(it.price);
    return Math.round(qty * price);
  }

  function totals() {
    var sub = 0;
    state.items.forEach(function (it) { sub += lineAmountCents(it); });
    var rate = Number(state.vatRate) || 0;
    var vat = Math.round(sub * rate / 100);
    var total = sub + vat;
    if (state.round) total = Math.round(total / 5) * 5;
    return { sub: sub, vat: vat, total: total, rate: rate };
  }

  /* ---------- Speichern ---------- */

  function save() {
    try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) { /* privat mode */ }
  }

  function load() {
    var raw = null;
    try { raw = localStorage.getItem(STORE); } catch (e) { return; }
    if (!raw) return;
    try {
      var obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return;
      Object.keys(state).forEach(function (k) {
        if (obj[k] !== undefined) state[k] = obj[k];
      });
      if (!Array.isArray(state.items)) state.items = [];
    } catch (e) { /* kaputte Daten ignorieren */ }
  }

  function nextNumber() {
    var year = new Date().getFullYear();
    var counter = { year: year, n: 0 };
    try {
      var raw = localStorage.getItem(COUNTER);
      if (raw) {
        var c = JSON.parse(raw);
        if (c && c.year === year && typeof c.n === 'number') counter = c;
      }
      counter.n += 1;
      localStorage.setItem(COUNTER, JSON.stringify(counter));
    } catch (e) {
      counter.n = 1;
    }
    return 'RE-' + year + '-' + ('00' + counter.n).slice(-3);
  }

  /* ---------- Formular <-> Zustand ---------- */

  function fillForm() {
    Object.keys(FIELDS).forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.value = state[FIELDS[id]] === undefined ? '' : state[FIELDS[id]];
    });
    $('mRound').checked = !!state.round;
    renderItems();
  }

  function readField(el) {
    var key = FIELDS[el.id];
    if (!key) return;
    state[key] = el.value;
  }

  /* ---------- Positionen ---------- */

  function renderItems() {
    var box = $('items');
    box.innerHTML = '';
    state.items.forEach(function (it, i) {
      var row = document.createElement('div');
      row.className = 'item';
      row.dataset.i = i;
      row.innerHTML =
        '<input class="it-desc" data-f="desc" placeholder="Leistung, z. B. Webentwicklung" value="' + esc(it.desc) + '">' +
        '<input class="it-qty" data-f="qty" type="number" step="0.25" min="0" value="' + esc(it.qty) + '" aria-label="Menge">' +
        '<input class="it-unit" data-f="unit" placeholder="Std." value="' + esc(it.unit) + '" aria-label="Einheit">' +
        '<input class="it-price" data-f="price" type="number" step="0.05" min="0" value="' + esc(it.price) + '" aria-label="Einzelpreis">' +
        '<output class="it-amount">' + money(fromCents(lineAmountCents(it))) + '</output>' +
        '<button class="it-del" type="button" title="Position entfernen" aria-label="Position entfernen">&times;</button>';
      box.appendChild(row);
    });
  }

  function esc(v) {
    if (v === undefined || v === null) return '';
    return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* ---------- Vorschau ---------- */

  function renderPreview() {
    var t = totals();

    $('pCompany').textContent = state.company || 'Firma';
    $('pIssuerAddr').textContent = joinParts([state.street, joinParts([state.zip, state.city], ' ')], '\n');
    $('pIssuerContact').textContent = joinParts([state.email, state.phone, state.web], '  ·  ');
    $('pIssuerVat').textContent = joinParts([state.vat, state.iban ? 'IBAN ' + state.iban : ''], '  ·  ');

    $('pNumber').textContent = state.number || '–';
    $('pDate').textContent = prettyDate(state.date);
    $('pDue').textContent = prettyDate(state.due);
    if (state.ref) { $('pRefRow').hidden = false; $('pRef').textContent = state.ref; }
    else { $('pRefRow').hidden = true; }

    $('pClientName').textContent = state.cCompany || 'Kundin';
    $('pClientAddr').textContent = joinParts([state.cStreet, joinParts([state.cZip, state.cCity], ' ')], '\n');
    $('pClientCountry').textContent = state.cCountry || '';

    var body = $('pItems');
    body.innerHTML = '';
    state.items.forEach(function (it) {
      if (!it.desc && !Number(it.qty) && !Number(it.price)) return;
      var tr = document.createElement('tr');
      tr.innerHTML =
        '<td class="c-desc">' + esc(it.desc || '–') + '</td>' +
        '<td class="num">' + esc(fmtQty(it.qty)) + '</td>' +
        '<td class="c-unit">' + esc(it.unit || '') + '</td>' +
        '<td class="num">' + money(fromCents(cents(it.price))) + '</td>' +
        '<td class="num">' + money(fromCents(lineAmountCents(it))) + '</td>';
      body.appendChild(tr);
    });
    if (!body.children.length) {
      var empty = document.createElement('tr');
      empty.className = 'empty';
      empty.innerHTML = '<td colspan="5">Noch keine Positionen erfasst.</td>';
      body.appendChild(empty);
    }

    $('pSub').textContent = chf(fromCents(t.sub));
    $('pVatLabel').textContent = 'MWST ' + trimNum(t.rate) + ' %';
    $('pVat').textContent = chf(fromCents(t.vat));
    $('pVatRow').style.display = t.rate > 0 ? '' : 'none';
    $('pTotal').textContent = chf(fromCents(t.total));

    $('pTerms').textContent = state.terms || '';
    var bank = joinParts([
      state.iban ? 'IBAN ' + state.iban : '',
      state.bank,
      state.vat ? 'MWST-Nr. ' + state.vat : ''
    ], '  ·  ');
    $('pBank').textContent = bank;

    $('pFoot').textContent = joinParts([
      state.company, joinParts([state.street, joinParts([state.zip, state.city], ' ')], ', '), state.web
    ], '  ·  ') + (state.note ? '  ·  ' + state.note : '');
  }

  function fmtQty(q) {
    var n = Number(q) || 0;
    if (Math.abs(n - Math.round(n)) < 0.0001) return String(Math.round(n));
    return String(n).replace('.', ',');
  }

  function trimNum(n) {
    return String(Number(n).toFixed(2)).replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1');
  }

  /* ---------- PDF ---------- */

  function buildPdf() {
    var lib = window.jspdf && window.jspdf.jsPDF;
    if (!lib) return null;

    var doc = new lib({ unit: 'mm', format: 'a4', compress: true });
    var M = 20, W = 210, RIGHT = W - M;
    var t = totals();
    var y;

    doc.setTextColor(18, 21, 26);

    // Kopf links: Absender
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(state.company || 'Firma', M, 20);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.setTextColor(108, 112, 120);
    y = 25.5;
    if (state.street) { doc.text(state.street, M, y); y += 4; }
    var cityLine = joinParts([state.zip, state.city], ' ');
    if (cityLine) { doc.text(cityLine, M, y); y += 4; }
    var contact = joinParts([state.email, state.phone], '  ·  ');
    if (contact) { doc.text(contact, M, y); y += 4; }
    if (state.web) { doc.text(state.web, M, y); y += 4; }

    // Kopf rechts: Titel + Meta
    doc.setTextColor(18, 21, 26);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text('RECHNUNG', RIGHT, 21, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    var metaY = 32;
    var rows = [
      ['Nummer', state.number || '–'],
      ['Datum', prettyDate(state.date)],
      ['Fällig', prettyDate(state.due)]
    ];
    if (state.ref) rows.push(['Referenz', state.ref]);
    rows.forEach(function (r) {
      doc.setTextColor(108, 112, 120);
      doc.text(r[0], RIGHT - 34, metaY, { align: 'right' });
      doc.setTextColor(18, 21, 26);
      doc.text(String(r[1]), RIGHT, metaY, { align: 'right' });
      metaY += 4.6;
    });

    // Kundenblock
    var cy = 62;
    doc.setFontSize(8);
    doc.setTextColor(108, 112, 120);
    doc.text('RECHNUNG AN', M, cy);
    cy += 6;
    doc.setFontSize(10.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(18, 21, 26);
    doc.text(state.cCompany || 'Kundin', M, cy);
    cy += 5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    if (state.cStreet) { doc.text(state.cStreet, M, cy); cy += 4.4; }
    var cCity = joinParts([state.cZip, state.cCity], ' ');
    if (cCity) { doc.text(cCity, M, cy); cy += 4.4; }
    if (state.cCountry) { doc.text(state.cCountry, M, cy); cy += 4.4; }

    // Tabelle
    var cols = { desc: M, qty: 122, unit: 128, price: 168, amount: RIGHT };
    var ty = 96;
    doc.setFillColor(244, 245, 247);
    doc.rect(M, ty - 5.5, RIGHT - M, 8, 'F');
    doc.setFontSize(8.4);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(70, 74, 82);
    doc.text('BESCHREIBUNG', cols.desc + 2, ty);
    doc.text('MENGE', cols.qty, ty, { align: 'right' });
    doc.text('EINHEIT', cols.unit, ty);
    doc.text('EINZELPREIS', cols.price, ty, { align: 'right' });
    doc.text('BETRAG', cols.amount - 2, ty, { align: 'right' });
    ty += 9;

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(18, 21, 26);
    var maxDesc = 90;
    var usable = state.items.filter(function (it) { return it.desc || Number(it.qty) || Number(it.price); });

    usable.forEach(function (it) {
      var lines = doc.splitTextToSize(it.desc || '–', maxDesc);
      var h = Math.max(lines.length, 1) * 4.6;

      if (ty + h > 250) { // neue Seite
        doc.addPage();
        ty = 24;
      }

      doc.setFontSize(9.4);
      doc.text(lines, cols.desc + 2, ty);
      doc.setFontSize(9.2);
      doc.text(fmtQty(it.qty), cols.qty, ty, { align: 'right' });
      doc.setTextColor(108, 112, 120);
      doc.text(it.unit || '', cols.unit, ty);
      doc.setTextColor(18, 21, 26);
      doc.text(money(fromCents(cents(it.price))), cols.price, ty, { align: 'right' });
      doc.text(money(fromCents(lineAmountCents(it))), cols.amount - 2, ty, { align: 'right' });

      ty += h + 3.4;
    });

    // Totalblock
    var totalTop = (ty + 4 > 250) ? 24 : ty + 4;
    if (ty + 34 > 262) { doc.addPage(); totalTop = 24; }

    var labelX = 150, valX = RIGHT - 2;
    doc.setFontSize(9.2);
    doc.setTextColor(70, 74, 82);

    doc.text('Zwischensumme', labelX, totalTop);
    doc.text(chf(fromCents(t.sub)), valX, totalTop, { align: 'right' });
    var ly = totalTop + 5.4;

    if (t.rate > 0) {
      doc.text('MWST ' + trimNum(t.rate) + ' %', labelX, ly);
      doc.text(chf(fromCents(t.vat)), valX, ly, { align: 'right' });
      ly += 5.4;
    }

    doc.setDrawColor(210, 213, 219);
    doc.setLineWidth(0.2);
    doc.line(labelX, ly - 3.6, valX, ly - 3.6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(18, 21, 26);
    doc.text('Total', labelX, ly + 2);
    doc.text(chf(fromCents(t.total)), valX, ly + 2, { align: 'right' });

    // Zahlung
    var py = ly + 14;
    if (state.terms) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      var termLines = doc.splitTextToSize(state.terms, 108);
      doc.text(termLines, M, py);
      py += termLines.length * 4.6 + 2;
    }
    if (state.iban) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text('IBAN ' + state.iban, M, py);
      doc.setFont('helvetica', 'normal');
      py += 4.6;
    }
    var bankLine = joinParts([state.bank, state.vat ? 'MWST-Nr. ' + state.vat : ''], '  ·  ');
    if (bankLine) {
      doc.setFontSize(8.4);
      doc.setTextColor(108, 112, 120);
      doc.text(bankLine, M, py);
    }

    // Fusszeile
    doc.setFontSize(7.6);
    doc.setTextColor(140, 144, 152);
    var foot = joinParts([state.company, cityLine, state.web], '  ·  ');
    if (foot) doc.text(foot, M, 287);
    var pages = doc.getNumberOfPages();
    if (pages > 1) doc.text('Seite ' + pages, RIGHT, 287, { align: 'right' });

    return doc;
  }

  function downloadPdf() {
    var doc = buildPdf();
    if (!doc) { toast('PDF-Bibliothek nicht geladen – nutze „Drucken“ und „Als PDF speichern“.'); return; }
    var name = (state.number || 'Rechnung').replace(/[^\w\-]+/g, '-');
    doc.save('Rechnung-' + name + '.pdf');
    toast('PDF erstellt – ' + chf(fromCents(totals().total)));
  }

  /* ---------- Beispiele ---------- */

  function loadSample() {
    state.company = 'Muster GmbH';
    state.street = 'Bahnhofstrasse 1';
    state.zip = '8001';
    state.city = 'Zürich';
    state.email = 'hallo@muster.ch';
    state.phone = '+41 44 000 00 00';
    state.web = 'muster.ch';
    state.vat = 'CHE-123.456.789 MWST';
    state.iban = 'CH93 0076 2011 6238 5295 7';
    state.bank = 'Zürcher Kantonalbank';
    state.cCompany = 'Nordwind AG';
    state.cStreet = 'Seefeldstrasse 2';
    state.cZip = '8008';
    state.cCity = 'Zürich';
    state.cCountry = 'Schweiz';
    state.ref = 'Projekt Nordwind';
    state.items = [
      { desc: 'Webentwicklung, Umsetzung Landingpage', qty: 12, unit: 'Std.', price: 110 },
      { desc: 'Konzeption und Beratung', qty: 3.5, unit: 'Std.', price: 140 },
      { desc: 'Hosting-Setup (einmalig)', qty: 1, unit: 'Pauschale', price: 250 }
    ];
    if (!state.number) state.number = nextNumber();
    if (!state.date) state.date = today();
    if (!state.due) state.due = plusDays(state.date, 30);
    fillForm(); renderPreview(); save();
    toast('Beispieldaten geladen');
  }

  function resetAll() {
    state.company = state.street = state.zip = state.city = '';
    state.email = state.phone = state.web = state.vat = state.iban = state.bank = '';
    state.cCompany = state.cStreet = state.cZip = state.cCity = '';
    state.cCountry = 'Schweiz';
    state.ref = '';
    state.items = [{ desc: '', qty: 1, unit: 'Std.', price: '' }];
    state.number = nextNumber();
    state.date = today();
    state.due = plusDays(state.date, 30);
    fillForm(); renderPreview(); save();
  }

  /* ---------- Init ---------- */

  function init() {
    load();

    if (!state.date) state.date = today();
    if (!state.due) state.due = plusDays(state.date, 30);
    if (!state.number) state.number = nextNumber();
    if (!state.items.length) state.items = [{ desc: '', qty: 1, unit: 'Std.', price: '' }];

    fillForm();
    renderPreview();

    var form = document.querySelector('.panel');
    form.addEventListener('input', function (e) {
      var el = e.target;
      if (el.id && FIELDS[el.id]) {
        readField(el);
        renderPreview(); save();
        return;
      }
      if (el.dataset && el.dataset.f) {
        var row = el.closest('.item');
        var idx = Number(row.dataset.i);
        state.items[idx][el.dataset.f] = el.value;
        var out = row.querySelector('.it-amount');
        if (out) out.textContent = money(fromCents(lineAmountCents(state.items[idx])));
        renderPreview(); save();
      }
    });

    form.addEventListener('change', function (e) {
      if (e.target.id === 'mRound') {
        state.round = e.target.checked;
        renderPreview(); save();
      }
    });

    form.addEventListener('click', function (e) {
      var del = e.target.closest('.it-del');
      if (del) {
        var row = del.closest('.item');
        state.items.splice(Number(row.dataset.i), 1);
        if (!state.items.length) state.items.push({ desc: '', qty: 1, unit: 'Std.', price: '' });
        renderItems(); renderPreview(); save();
      }
    });

    $('btnAddItem').addEventListener('click', function () {
      state.items.push({ desc: '', qty: 1, unit: 'Std.', price: '' });
      renderItems(); renderPreview(); save();
      var rows = document.querySelectorAll('.item');
      var last = rows[rows.length - 1];
      if (last) last.querySelector('.it-desc').focus();
    });

    $('btnPdf').addEventListener('click', downloadPdf);
    $('btnPrint').addEventListener('click', function () { window.print(); });
    $('btnSample').addEventListener('click', loadSample);
    $('btnReset').addEventListener('click', function () {
      if (confirm('Alle Felder leeren und eine neue Rechnungsnummer ziehen?')) resetAll();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
