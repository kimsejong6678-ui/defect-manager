/* 단면 규격(D) 입력·보기 (DM.steel). 장비조사 편집창(equipsheet.js)이 부른다.
   저장: e.steel = { shape: 'H형강', dims: ['200','100','-','8'], spec: '200×100×5.5×8', name: 'C1', photos: [사진id|null ×4] }, 부재 종류는 e.member.
     dims = 현장에서 잰 값(쉼표 없이, '-'·'' = 안 잼), spec = 고른 규격(치수만). 예전 기록 { shape, spec } 도 그대로 읽는다.
     photos 순서 = 치수 칸 순서. 모양을 바꿔 칸이 줄면 남는 사진은 안 보이기만 하고 지우지 않는다.
   규격 목록: 철골부재.xlsx(js/steeldata.js) + Z·립 Z형강은 KS D 3530. 빌트업·조합은 정해진 규격이 없어 잰 치수만.
   화면 규칙은 2026-12-15~16 사용자 확정 시안을 옮긴 것 (작업내역 7장). */
(function (DM) {
  'use strict';
  var h = DM.h, ui = DM.ui;

  /* ---------- 형강 18가지 ---------- */
  var SF = 'fill="#8aa4bf" stroke="#33506e" stroke-width="3" stroke-linejoin="round"';
  function sp(d, eo) { return '<path d="' + d + '" ' + SF + (eo ? ' fill-rule="evenodd"' : '') + '/>'; }
  var HS = 'M35 18H105V30H75V98H105V110H35V98H65V30H35Z';
  // KS D 3530:2026 표 5(경 Z형강 H×A×B×t), 표 8(립 Z형강 H×A×C×t)
  var KS_Z = [['100', '50', '50', '3.2'], ['100', '50', '50', '2.3'], ['75', '30', '30', '3.2'], ['60', '30', '30', '2.3'], ['40', '20', '20', '2.3'], ['75', '40', '30', '2.3'], ['75', '30', '20', '2.3']];
  var KS_LZ = [['100', '50', '20', '3.2'], ['100', '50', '20', '2.3']];
  function xl(sheet, f) { return function () { return ((DM.STEEL_XL || {})[sheet] || []).filter(function (d) { return !f || f(d); }); }; }
  function eqA(d) { return d.length === 3 && d[0] === d[1]; }
  var D4 = [['H', '높이'], ['B', '플랜지 너비'], ['t1', '웨브 두께'], ['t2', '플랜지 두께']];
  // k: 저장 이름, sym: 제목 기호(사용자가 적은 형강_버튼_이름.xlsx), n: 버튼 글자(k 와 다를 때), dim: 치수 칸, spec: 규격 목록(없으면 규격 없음)
  var GROUPS = [
    ['', [
      { k: 'H형강', sym: 'H', g: sp(HS), spec: xl('H형강') },
      { k: 'ㄷ형강', sym: 'ㄷ', g: sp('M42 18H98V29H54V99H98V110H42Z'), spec: xl('channel') },
      { k: '원형강관', sym: 'ø', g: sp('M24 64a46 46 0 1 0 92 0a46 46 0 1 0-92 0ZM31 64a39 39 0 1 1 78 0a39 39 0 1 1-78 0Z', 1), dim: [['D', '바깥지름'], ['t', '두께']], spec: xl('pipe') }]],
    ['열간압연', [
      { k: 'I형강', sym: 'I', g: sp('M42 18H98V25L76 32V96L98 103V110H42V103L64 96V32L42 25Z'), spec: xl('I형강') },
      { k: 'ㄱ형강', sym: 'L', g: sp('M38 20H50V98H112V110H38Z'), dim: [['A', '변'], ['B', '변'], ['t', '두께']], spec: xl('angle', eqA) },
      { k: '부등변 ㄱ', sym: 'L', g: sp('M44 14H56V98H104V110H44Z'), dim: [['A', '긴 변'], ['B', '짧은 변'], ['t1', '두께'], ['t2', '두께']], spec: xl('angle', function (d) { return !eqA(d); }) },
      { k: 'T형강', sym: 'T', g: sp('M33 30H107V43H76V110H64V43H33Z'), spec: xl('T형') }]],
    ['빌트업 · 조합', [
      { k: 'BH', sym: 'BH', g: sp(HS) + '<path d="M65 30h-8L65 38ZM75 30h8L75 38ZM65 98h-8L65 90ZM75 98h8L75 90Z" fill="#e08a00"/>' },
      { k: 'Ⅲ', sym: 'Ⅲ', g: sp('M20 18H120V30H106V98H120V110H20V98H34V30H20ZM42 30H66V98H42ZM74 30H98V98H74Z', 1) },
      { k: 'ㅍ', sym: 'ㅍ', g: sp('M30 18H110V30H94V98H110V110H30V98H46V30H30ZM54 30H86V98H54Z', 1) },
      { k: 'ㄷ형강 웨브 맞댐', sym: '⊐⊏', n: 'ㄷ형강\n웨브 맞댐', g: sp('M30 18H66V110H30V100H58V28H30Z') + sp('M110 18H74V110H110V100H82V28H110Z') },
      { k: 'ㄷ형강 플랜지 맞댐', sym: '⊏⊐', n: 'ㄷ형강\n플랜지 맞댐', g: sp('M30 18H70V28H38V100H70V110H30Z') + sp('M110 18H70V28H102V100H70V110H110Z') }]],
    ['경량', [
      { k: '경량 H형강', sym: 'LH', g: sp('M35 22H105V28H72V100H105V106H35V100H68V28H35Z'), spec: xl('경량형강') },
      { k: '립 ㄷ형강', sym: 'LC', g: sp('M44 18H98V36H92V24H50V104H92V92H98V110H44Z'), dim: [['H', '높이'], ['A', '플랜지 너비'], ['C', '립 길이'], ['t', '두께']], spec: xl('cold formed Channel') },
      { k: 'Z형강', sym: 'Z', g: sp('M30 18H76V104H110V110H70V24H30Z'), dim: [['H', '높이'], ['A', '위 플랜지'], ['B', '아래 플랜지'], ['t', '두께']], spec: function () { return KS_Z; } },
      { k: '립 Z형강', sym: 'LZ', g: sp('M28 18H76V104H106V88H112V110H70V24H34V40H28Z'), dim: [['H', '높이'], ['A', '플랜지 너비'], ['C', '립 길이'], ['t', '두께']], spec: function () { return KS_LZ; } }]],
    ['강관 · 봉', [
      { k: '각형강관', sym: '□', g: sp('M43 18H97Q105 18 105 26V102Q105 110 97 110H43Q35 110 35 102V26Q35 18 43 18ZM46 25Q42 25 42 29V99Q42 103 46 103H94Q98 103 98 99V29Q98 25 94 25Z', 1), dim: [['H', '높이'], ['B', '너비'], ['t', '두께']], spec: xl('Box') },
      { k: '환봉', sym: 'ø', n: '봉강', g: sp('M44 64a26 26 0 1 0 52 0a26 26 0 1 0-52 0Z'), dim: [['D', '지름']], spec: xl('solid Round') }]],
  ];
  var BY = {};
  GROUPS.forEach(function (g) { g[1].forEach(function (s) { BY[s.k] = s; }); });
  function labelsOf(k) { return k && BY[k] ? BY[k].dim || D4 : []; }
  function nameOf(k) { var s = BY[k]; return s && s.n ? s.n.replace('\n', ' ') : k || ''; }
  function specsOf(k) { var s = BY[k]; return s && s.spec ? s.spec().map(function (d) { return d.join('×'); }) : []; }

  /* ---------- 값 다루기 ---------- */
  function has(v) { return !!v && v !== '-'; }
  function num(v) { return has(v) ? DM.commaNum(v) : '(-)'; }
  // 저장할 모양으로 다듬기 (빈 값 빼고, 아무것도 없으면 null)
  function clean(st) {
    if (!st) return null;
    var o = {}, n = labelsOf(st.shape).length, d = (st.dims || []).slice(0, n || 4).map(function (v) { return String(v || '').trim(); }), ph = (st.photos || []).slice(0, 4);
    while (d.length && !d[d.length - 1]) d.pop();
    while (ph.length && !ph[ph.length - 1]) ph.pop();
    if (st.shape) o.shape = st.shape;
    if (d.length) o.dims = d;
    if (st.spec) o.spec = st.spec;
    if (String(st.name || '').trim()) o.name = String(st.name).trim();
    if (ph.length) o.photos = ph.map(function (x) { return x || null; });
    return Object.keys(o).length ? o : null;
  }
  // 'H-200X100X(-)X8' — 잰 치수. 안 쟀으면 고른 규격, 그것도 없으면 모양 이름
  function sizeText(st) {
    if (!st || !st.shape) return '';
    var lb = labelsOf(st.shape), pre = BY[st.shape] ? BY[st.shape].sym + '-' : st.shape + ' ', d = st.dims || [];
    if (d.some(has)) return pre + lb.map(function (_, i) { return num(d[i]); }).join('X');
    return st.spec ? pre + st.spec.split('×').map(DM.commaNum).join('X') : nameOf(st.shape);
  }
  // 표·PDF 의 한 줄: 'C1 H-198X99X4.5X7 (규격 200×100×5.5×8)'. 규격은 잰 값과 다를 때만
  DM.steelText = function (e) {
    var s = e && e.steel; if (!s) return '';
    var m = (s.dims || []).join('×'), sz = sizeText(s);
    return [s.name, sz, s.spec && (s.dims || []).some(has) && s.spec !== m ? '(규격 ' + s.spec + ')' : ''].filter(Boolean).join(' ');
  };
  // 편집창·보기 제목: '기둥 C1 H-200X100X5.5X8'
  function title(e) {
    var s = e.steel || {};
    return [e.member && e.member !== '-' ? e.member : '', s.name, sizeText(s)].filter(Boolean).join(' ') || '장비조사 No.' + e.no;
  }
  function dimName(n) { var m = /^t(\d)$/.exec(n); return m ? ['t', h('sub', { class: 'stl-sub' }, m[1])] : n; }

  // 보는 화면에서 '사진 정리'가 측정 사진을 지우지 않게
  DM.imageRefProviders.push(function () {
    var ids = [];
    DM.store.equips.forEach(function (e) { ((e.steel && e.steel.photos) || []).forEach(function (p) { if (p) ids.push(p); }); });
    return ids;
  });

  /* ---------- 부재 이름 자판 (부재이름_키보드.xlsx) ----------
     글자는 몇 개든 이어 적음(2026-12-16 사용자: "중복입력도 전부 가능하게 해줘"). 2026-12-16 사용자: BR → R, TB → A, 0 은 한 칸, 7 아래 [키보드 열기] = 기기 자체 키보드(칸을 벗어나면 다시 이 자판).
     2026-12-17 사용자: 위로 두 줄 늘려 D E F H I J K L */
  var NAME_KEYS = ['W', 'C', 'G', 'B', 'S', 'A', 'D', 'E', 'F', 'H', 'I', 'J', 'K', 'L', 'R', 'T', '1', '2', '3', 'back', '4', '5', '6', '-', '7', '8', '9', 'ok', 'kbd', '0', '.'];
  var KB_SVG = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2.5"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 12h.01M10 12h.01M14 12h.01M18 12h.01M8 15.5h8"/></svg>';
  function isAlpha(k) { return /^[A-Z]+$/.test(k); }
  function namePad(box, inp) {
    var pad, native = false;
    inp.setAttribute('inputmode', 'none'); inp.setAttribute('autocapitalize', 'characters');
    // 입력 방식은 칸에 들어갈 때 정해지므로 나갔다가 다시 들어간다 (누른 그 순간에 해야 아이폰도 키보드가 뜬다)
    function openKeyboard() { inp.blur(); native = true; inp.setAttribute('inputmode', 'text'); inp.focus(); }
    function allSel() { return !!inp.value && inp.selectionStart === 0 && inp.selectionEnd === inp.value.length; }
    function press(k) {
      if (k === 'ok') { inp.blur(); return; }
      if (k === 'kbd') { openKeyboard(); return; }
      var v = allSel() ? '' : inp.value;
      inp.value = k === 'back' ? v.slice(0, -1) : v + k;
      try { inp.setSelectionRange(inp.value.length, inp.value.length); } catch (e) { /* 무시 */ }
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
    pad = h('div', { class: 'kpad stl-npad', role: 'group', 'aria-label': '부재 이름 자판' }, NAME_KEYS.map(function (k) {
      var b = h('button', { type: 'button', tabindex: '-1', 'data-k': k, 'aria-label': k === 'back' ? '지우기' : k === 'ok' ? '확인' : k === 'kbd' ? '키보드 열기 (기기 키보드)' : k,
        class: 'kp-k' + (isAlpha(k) ? ' al' : k === 'back' || k === '-' || k === 'kbd' ? ' aux' : k === 'ok' ? ' go' : '') }, k === 'back' ? '⌫' : k === 'ok' || k === 'kbd' ? '' : k);
      if (k === 'ok') b.innerHTML = ui.ENTER_SVG; else if (k === 'kbd') b.innerHTML = KB_SVG;
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('pointerdown', function (e) { if (e.button) return; e.preventDefault(); if (k !== 'ok' && k !== 'kbd') press(k); });
      b.addEventListener('click', function () { if (k === 'ok' || k === 'kbd') press(k); });
      return b;
    }));
    inp.addEventListener('focus', function () { if (native) return; box.insertBefore(pad, box.querySelector('.sheet-foot')); box.classList.add('kp-on'); inp.scrollIntoView({ block: 'nearest' }); });
    inp.addEventListener('blur', function () { native = false; inp.setAttribute('inputmode', 'none'); pad.remove(); if (!box.querySelector('.kpad')) box.classList.remove('kp-on'); });
    inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
  }

  /* ---------- 입력 화면 ----------
     c: { e, box() 창 요소, changed() 값이 바뀜, slot 카메라 폰이 찍을 칸 } */
  var MEMBERS = ['기둥', '큰보', '작은보', '브레이스', '트러스'], OWN = '직접 입력'; // 턴버클은 뺌 (2026-12-21 사용자 "턴버클은 그냥 빼버려")
  function lb(t) { return h('div', { class: 'stl-lb' }, t); }
  /* part (2026-12-18 사용자 "마킹의 기본적인 진행방식은 RC구조랑 동일한 흐름" — stmark.js): 'name' = 조사한 부재·부재 이름·형강 모양, 'dims' = 치수·규격, 'both' = 둘 다, 없으면 예전처럼 비고까지 */
  function edit(c, part) {
    var e = c.e, st = e.steel, wrap = h('div', { class: 'stl' });
    st.dims = (st.dims || []).slice();
    // 조사한 부재
    var mOwn = !!e.member && e.member !== '-' && MEMBERS.indexOf(e.member) < 0, mBox = h('div', { class: 'stl-m' });
    function drawMember(focus) {
      mBox.textContent = '';
      MEMBERS.forEach(function (m) {
        var on = !mOwn && e.member === m;
        mBox.appendChild(h('button', { type: 'button', class: 'stl-c' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: function () { mOwn = false; e.member = m; drawMember(); c.changed(); } }, m));
      });
      if (!mOwn) { mBox.appendChild(h('button', { type: 'button', class: 'stl-c own', 'aria-pressed': 'false', onclick: function () { mOwn = true; e.member = ''; drawMember(true); c.changed(); } }, OWN)); return; }
      var i = h('input', { class: 'inp stl-c', type: 'text', value: e.member || '', placeholder: OWN, 'aria-label': '조사한 부재 직접 입력', oninput: function (ev) { e.member = ev.target.value.trim(); c.changed(); } });
      mBox.appendChild(i); if (focus) i.focus();
    }
    // 부재 이름 (전용 자판)
    var nm = h('input', { class: 'inp', type: 'text', inputmode: 'none', autocomplete: 'off', value: st.name || '', placeholder: '예: C1, G2 (도면 부재 이름)', 'aria-label': '부재 이름', oninput: function () { st.name = nm.value; c.changed(); } });
    // 형강 모양
    var shBox = h('div', { class: 'stl-s' }), rest = h('div', { class: 'stl-s stl-rest', hidden: '' });
    function shapeBtn(s, onclick) {
      var on = st.shape === s.k, b = h('button', { type: 'button', class: 'stl-b' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: onclick || function () { pick(s.k); } });
      b.innerHTML = '<svg viewBox="14 8 112 112" aria-hidden="true">' + s.g + '</svg>'; b.appendChild(h('span', null, s.n || s.k)); return b;
    }
    // 네 번째 칸: 더보기 → 거기서 고른 형강이 있으면 그 버튼(파랑). 다시 누르면 고른 것은 그대로 두고 더보기가 열림
    function drawShapes() {
      shBox.textContent = ''; rest.textContent = '';
      GROUPS[0][1].forEach(function (s) { shBox.appendChild(shapeBtn(s)); });
      var inTop = GROUPS[0][1].some(function (s) { return s.k === st.shape; });
      function more() { rest.hidden = !rest.hidden; drawShapes(); }
      var open = !rest.hidden;
      if (!open && BY[st.shape] && !inTop) { var b = shapeBtn(BY[st.shape], more); b.title = '다시 누르면 더보기가 열립니다 (고른 것은 그대로)'; b.setAttribute('aria-expanded', 'false'); shBox.appendChild(b); }
      else shBox.appendChild(h('button', { type: 'button', class: 'stl-b more', 'aria-expanded': String(open), onclick: more }, open ? '접기 ▴' : '더보기 ▾'));
      GROUPS.slice(1).forEach(function (g) { rest.appendChild(h('div', { class: 'stl-g' }, g[0])); g[1].forEach(function (s) { rest.appendChild(shapeBtn(s)); }); });
    }
    function pick(k) {
      if (st.shape !== k) { st.shape = k; st.spec = ''; st.dims = (st.dims || []).slice(0, labelsOf(k).length); c.slot = null; }
      rest.hidden = true; drawShapes(); drawDims(); calc(); c.changed();
      var ins = dBox.querySelectorAll('input'), em = [].filter.call(ins, function (x) { return !x.value; })[0]; if (ins[0]) (em || ins[0]).focus();
    }
    // 치수 칸: 이름 → 칸 → 설명
    var dBox = h('div', { class: 'stl-d' });
    function drawDims() {
      var L = st.shape ? labelsOf(st.shape) : [['1', ''], ['2', ''], ['3', ''], ['4', '']], off = !st.shape; dBox.textContent = '';
      L.forEach(function (l, i) {
        var inp = DM.numInput(h('input', { class: 'inp', type: 'text', autocomplete: 'off', value: st.dims[i] || '', disabled: off, 'aria-label': l[0] + ' ' + l[1] }), {
          pad: true, last: i === L.length - 1, next: function () { return dBox.querySelectorAll('input')[i + 1]; },
          onValue: function () { st.dims[i] = inp.value.replace(/,/g, '').trim(); for (var j = 0; j < i; j++) st.dims[j] = st.dims[j] || ''; calc(true); c.changed(); },
        });
        inp.addEventListener('focus', function () { c.slot = i; });
        dBox.appendChild(h('div', { class: 'stl-dc' }, h('b', null, dimName(l[0])), inp, h('span', null, l[1]))); // 치수마다 있던 측정 사진 칸은 뺌 — 촬영은 항목 줄의 카메라 하나로 (2026-12-18 사용자 "버튼은 통일시켜줘")
      });
      wrap.classList.toggle('nospec', !!st.shape && !(BY[st.shape] && BY[st.shape].spec));
    }
    /* 규격 = 한 칸: 기본 '-', 치수를 적으면 앞에서부터 맞는 규격이 그 칸 아래로. 고르면 그 줄만 남고 ▾,
       ▾(또는 그 줄)를 누르면 다시 펼쳐 재선택(선택 유지), 다시 누르면 닫힘. 하나뿐이거나 치수와 똑같으면 저절로 고름 */
    var spBox = h('div', { class: 'stl-sp' }), q = { list: [], v: '', open: false };
    function calc(typed) {
      var vals = []; (st.dims || []).some(function (v) { if (!has(v)) return true; vals.push(v); });
      q.v = vals.join('×');
      if (!q.v) { q.list = []; if (typed) st.spec = ''; q.open = false; drawSpec(); return; }
      q.list = specsOf(st.shape).filter(function (d) { var a = d.split('×'); return vals.every(function (x, j) { return a[j] != null && a[j].indexOf(x) === 0; }); });
      if (typed) st.spec = q.list.indexOf(q.v) >= 0 ? q.v : q.list.length === 1 ? q.list[0] : q.list.indexOf(st.spec) >= 0 ? st.spec : '';
      q.open = !st.spec; drawSpec();
    }
    function specRow(d, head) {
      return h('button', { type: 'button', class: 'stl-r' + (d === st.spec ? ' on' : '') + (head ? ' hd' : ''), onclick: function () {
        if (d === st.spec) q.open = !q.open; else { st.spec = d; q.open = false; c.changed(); }
        drawSpec();
      } }, h('b', null, d), d === q.v ? h('i', null, '일치') : null, head && q.list.length ? h('span', { class: 'ar' }, q.open ? '▴' : '▾') : null);
    }
    function drawSpec() {
      spBox.textContent = ''; spBox.classList.toggle('shut', !!st.spec && !q.open);
      function none(t) { spBox.appendChild(h('div', { class: 'stl-r none' }, h('b', null, '-'), t ? h('i', null, t) : null)); }
      if (st.spec) spBox.appendChild(specRow(st.spec, true));
      else if (!q.v) none(); else none(q.list.length ? q.list.length + '개 중 고르세요' : '관련 규격 없음 · 치수를 다시 확인');
      if (!q.open || !q.list.length) return;
      var l = h('div', { class: 'stl-l' }, q.list.map(function (d) { return specRow(d, false); })); spBox.appendChild(l);
      var on = l.querySelector('.on'); if (on) l.scrollTop = on.offsetTop - l.offsetTop;
    }
    var rm = h('input', { class: 'inp', type: 'text', value: e.remark || '', placeholder: '특이 사항이 있을 때만', 'aria-label': '비고', oninput: function () { e.remark = rm.value; c.changed(); } });
    var P1 = [lb('조사한 부재'), mBox, lb('부재 이름'), nm, lb('형강 모양'), shBox, rest], P2 = [lb('치수'), dBox,
      h('div', { class: 'stl-bu' }, '빌트업·조합은 정해진 규격이 없어 잰 치수만 기록합니다.'),
      h('div', { class: 'stl-spw' }, lb('규격'), spBox)];
    (part === 'name' ? P1 : part === 'dims' ? P2 : part === 'both' ? P1.concat(P2) : P1.concat(P2, [h('div', { class: 'stl-rm' }, lb('비고'), rm)])).forEach(function (n) { wrap.appendChild(n); });
    drawMember(); drawShapes(); drawDims(); calc();
    wrap.__bind = function () { if (part !== 'dims') namePad(c.box(), nm); };       // 창이 만들어진 뒤 자판 붙이기
    return wrap;
  }

  /* ---------- 보기 화면: 단면 그림 + 치수, 한 줄 칸 5개(들어갈 내용은 아직 안 정함). 측정 사진은 입력 화면에서 ---------- */
  function view(c) {
    var st = c.e.steel, fig = h('div', { class: 'stl-fig' }), g = figure(st);
    if (g) { fig.innerHTML = g; center(fig); } else fig.appendChild(h('p', { class: 'sub' }, '형강 모양을 고르면', h('br'), '단면 그림과 치수가 나옵니다'));
    return [fig, h('div', { class: 'stl-rows' }, [1, 2, 3, 4, 5].map(function () { return h('div', { class: 'stl-row' }); }))];
  }
  // 그림 비율은 고정(실제 비율 아님). 부재는 x 60~180, y 30~190 안. 값은 치수 칸 그대로, 안 잰 것은 (-)
  function figure(st) {
    var s = st.shape, lbs = labelsOf(s), vs = st.dims || [], o = [], p = '', HR = 260;
    if (!BY[s]) return '';
    function nm(i) { return lbs[i][0].replace(/(\d)$/, '<tspan class="fs" dy="3">$1</tspan>'); }
    function esc(v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
    function val(i, at) { return '<tspan' + (at || '') + ' class="fv">' + esc(num(vs[i])) + '</tspan>'; }
    function ln(a, b, x, y, k) { o.push('<path class="' + (k || 'fl') + '" d="M' + a + ' ' + b + 'L' + x + ' ' + y + '"/>'); }
    function ah(a, b, dx, dy) { o.push('<path class="fa" d="' + (dx ? 'M' + a + ' ' + b + 'l' + (-7 * dx) + ' -3v6Z' : 'M' + a + ' ' + b + 'l-3 ' + (-7 * dy) + 'h6Z') + '"/>'); }
    function text(a, b, an, t) { o.push('<text x="' + a + '" y="' + b + '" text-anchor="' + (an || 'start') + '">' + t + '</text>'); }
    function two(i, a, b, an) { text(a, b - 4, an, nm(i)); text(a, b + 12, an, val(i)); }
    function one(i, a, b, an) { text(a, b, an, nm(i) + val(i, ' dx="4"' + (/\d$/.test(lbs[i][0]) ? ' dy="-3"' : ''))); }
    // V 세로 치수, B 가로 치수, T 가로 방향 얇은 두께(웨브), F 세로 방향 얇은 두께(플랜지)
    function V(i, a, y1, y2, e, e2) { var r = a > e; ln(e + (r ? 3 : -3), y1, a + (r ? 4 : -4), y1, 'fe'); ln((e2 || e) + (r ? 3 : -3), y2, a + (r ? 4 : -4), y2, 'fe'); ln(a, y1, a, y2); ah(a, y1, 0, -1); ah(a, y2, 0, 1); two(i, a + (r ? 7 : -7), (y1 + y2) / 2, r ? 'start' : 'end'); }
    function B(i, b, x1, x2, e) { var u = b < e; ln(x1, e + (u ? -3 : 3), x1, b + (u ? -4 : 4), 'fe'); ln(x2, e + (u ? -3 : 3), x2, b + (u ? -4 : 4), 'fe'); ln(x1, b, x2, b); ah(x1, b, -1, 0); ah(x2, b, 1, 0); one(i, (x1 + x2) / 2, u ? b - 7 : b + 18, 'middle'); }
    function T(i, b, x1, x2) { ln(x1 - 15, b, x1, b); ln(x2, b, x2 + 15, b); ah(x1, b, 1, 0); ah(x2, b, -1, 0); one(i, x2 + 19, b + 5); }
    function F(i, a, y1, y2, e) { ln(e + 3, y1, a + 4, y1, 'fe'); ln(e + 3, y2, a + 4, y2, 'fe'); ln(a, y1 - 15, a, y1); ln(a, y2, a, y2 + 15); ah(a, y1, 0, 1); ah(a, y2, 0, -1); one(i, a + 7, (y1 + y2) / 2 + 5); }
    function std(d, t1, t2, e) { p = d; V(0, HR, 30, 190, 180); B(1, 212, 60, 180, 190); T(2, 104, t1[0], t1[1]); F(3, 196, t2[0], t2[1], e || 180); }
    if (s === 'H형강') std('M60 30H180V46H134Q126 46 126 54V166Q126 174 134 174H180V190H60V174H106Q114 174 114 166V54Q114 46 106 46H60Z', [114, 126], [174, 190]);
    else if (s === 'BH') std('M60 30H180V46H126V174H180V190H60V174H114V46H60Z', [114, 126], [174, 190]);
    else if (s === '경량 H형강') std('M60 30H180V39H124V181H180V190H60V181H116V39H60Z', [116, 124], [181, 190]);
    else if (s === 'I형강') std('M60 30H180V36Q180 41 174 42L134 49Q126 51 126 59V161Q126 169 134 171L174 178Q180 179 180 184V190H60V184Q60 179 66 178L106 171Q114 169 114 161V59Q114 51 106 49L66 42Q60 41 60 36Z', [114, 126], [175, 190], 154);
    else if (s === 'ㅍ') std('M60 30H180V46H156V174H180V190H60V174H84V46H60ZM94 46H146V174H94Z', [146, 156], [174, 190]);
    else if (s === 'Ⅲ') std('M60 30H180V46H162V174H180V190H60V174H78V46H60ZM88 46H115V174H88ZM125 46H152V174H125Z', [152, 162], [174, 190]);
    else if (s === 'ㄷ형강') { p = 'M66 30H174V36Q174 41 168 42L86 49Q78 51 78 59V161Q78 169 86 171L168 178Q174 179 174 184V190H66Z'; V(0, HR, 30, 190, 174); B(1, 212, 66, 174, 190); T(2, 104, 66, 78); F(3, 196, 174, 190, 126); }
    else if (s === 'T형강') { p = 'M60 30H180V46H134Q126 46 126 54V190H114V54Q114 46 106 46H60Z'; V(0, HR, 30, 190, 180, 126); B(1, 212, 60, 180, 190); T(2, 118, 114, 126); F(3, 196, 30, 46, 180); }
    else if (s === 'ㄷ형강 웨브 맞댐') { p = 'M60 30H118V190H60V174H106V46H60ZM180 30H122V190H180V174H134V46H180Z'; V(0, HR, 30, 190, 180); B(1, 212, 122, 180, 190); T(2, 104, 122, 134); F(3, 196, 174, 190, 180); }
    else if (s === 'ㄷ형강 플랜지 맞댐') { p = 'M60 30H119V46H72V174H119V190H60ZM180 30H121V46H168V174H121V190H180Z'; V(0, HR, 30, 190, 180); B(1, 212, 121, 180, 190); T(2, 104, 168, 180); F(3, 196, 174, 190, 180); }
    else if (s === 'ㄱ형강' || s === '부등변 ㄱ') { var un = s !== 'ㄱ형강', R = un ? 156 : 192; p = 'M72 30H80Q88 30 88 38V166Q88 174 96 174H' + (R - 8) + 'Q' + R + ' 174 ' + R + ' 182V190H72Z'; V(0, 56, 30, 190, 72); B(1, 212, 72, R, 190); T(2, 104, 72, 88); F(un ? 3 : 2, R + 16, 174, 190, R); }
    else if (s === '립 ㄷ형강') { p = 'M66 30H174V68H165V39H75V181H165V152H174V190H66Z'; V(0, HR, 30, 190, 174); B(1, 212, 66, 174, 190); V(2, 196, 30, 68, 174); T(3, 110, 66, 75); }
    else if (s === 'Z형강') { p = 'M60 30H125V181H180V190H116V39H60Z'; B(1, 16, 60, 125, 30); B(2, 212, 116, 180, 190); V(0, HR, 30, 190, 125, 180); T(3, 110, 116, 125); }
    else if (s === '립 Z형강') { p = 'M60 30H125V181H171V152H180V190H116V39H69V68H60Z'; B(1, 212, 116, 180, 190); V(2, 196, 152, 190, 180); V(0, HR, 30, 190, 125, 180); T(3, 110, 116, 125); }
    else if (s === '각형강관') { p = 'M74 30H166Q180 30 180 44V176Q180 190 166 190H74Q60 190 60 176V44Q60 30 74 30ZM76 40Q70 40 70 46V174Q70 180 76 180H164Q170 180 170 174V46Q170 40 164 40Z'; V(0, HR, 30, 190, 180); B(1, 212, 60, 180, 190); T(2, 110, 170, 180); }
    else if (s === '원형강관') { p = 'M40 110a80 80 0 1 0 160 0a80 80 0 1 0-160 0ZM51 110a69 69 0 1 1 138 0a69 69 0 1 1-138 0Z'; B(0, 212, 40, 200, 110); T(1, 110, 189, 200); }
    else { p = 'M55 110a65 65 0 1 0 130 0a65 65 0 1 0-130 0Z'; B(0, 206, 55, 185, 110); } // 환봉
    return '<svg viewBox="0 0 284 240" role="img" aria-label="단면 그림"><path class="fp" fill-rule="evenodd" d="' + p + '"/>' + o.join('') + '</svg>';
  }
  // 그림 + 치수 전체를 칸 한가운데로: 실제로 그려진 범위를 재서 맞춤 (모양·숫자 길이가 달라도)
  function center(box) {
    function go() {
      var g = box.querySelector('svg'), b = g && g.isConnected && g.getBBox(); if (!b || !b.width) return;
      var W = Math.max(284, b.width + 12), H = Math.max(240, b.height + 12);
      g.setAttribute('viewBox', [b.x + b.width / 2 - W / 2, b.y + b.height / 2 - H / 2, W, H].map(function (n) { return n.toFixed(1); }).join(' '));
    }
    setTimeout(go, 0); requestAnimationFrame(go); if (document.fonts && document.fonts.status !== 'loaded') document.fonts.ready.then(go);
  }

  /* ---------- 카메라 폰 (camlink.js·photorecv.js) ----------
     찍을 칸 = 고른 치수 칸(c.slot), 없으면 사진이 비어 있는 첫 칸. 보기 화면은 찍을 때마다 다음 빈 칸으로 */
  function camSlot(c) {
    var ph = c.e.steel.photos || [], n = labelsOf(c.e.steel.shape).length, i;
    if (c.slot != null && c.slot < n) return c.slot;
    for (i = 0; i < n; i++) if (!ph[i]) return i;
    return -1;
  }
  // 폰에 보내는 치수 칸 목록. id = '행id#칸'
  function camRows(e, label) {
    return labelsOf(e.steel.shape).map(function (l, i) {
      return { id: e.id + '#' + i, grp: e.id, steel: true, no: label + ' · ' + l[0], floor: e.floor, typeShape: title(e), member: '', hasNew: !!(e.steel.photos || [])[i], hasOld: false, photoNo: '' };
    });
  }

  DM.steel = { namePad: namePad, camSlot: camSlot, camRows: camRows, count: function (k) { return labelsOf(k).length; }, edit: edit, view: view, title: title, size: sizeText, has: has, clean: clean, shapes: Object.keys(BY), specs: specsOf };
})(window.DM = window.DM || {});
