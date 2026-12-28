/* 철골 조사 입력·보기 (DM.stmark). 장비조사 편집창(equipsheet.js openEditor)이 e.sm 이 있는 마킹이면 부른다.
   흐름은 철근콘크리트(rebar.js)와 같음 (2026-12-18 사용자 "마킹의 기본적인 진행방식은 RC구조랑 동일한 흐름으로 갈거야
   마킹찍고 부재 이름 및 부재 선택, 그리고 조사 항목별 탭, 탭 누르면 항목별 수정, 최하단에 사진 칸"):
     'start' 새 마킹의 첫 창(조사한 부재·부재 이름·형강 모양) → [다음] → 'view' 요약(단면 그림 + 항목 줄 + 사진 칸)
     항목 줄을 누르면 그 항목만 고침('edit' + only), [내용 수정] = 전부, [세부 수정] = 층·색·박스 번호(equipsheet.js)
   항목 (건축물편 해설서 표 6.17·6.19 강구조 재료시험, 2026-12-18 확인): D 단면 규격, TS 강재 강도, MT 용접접합부, SJ 볼트접합부,
     SC 강재 부식, BC 볼트접합부 부식, FC 내화피복. D 는 형강 치수(steel.js), 나머지는 우선 번호만 (사용자 "강재 강도는 우선 번호 적는 칸만")
   저장: e.sm = { v: { TS: '1·2', MT: '3' … }, pk: [] }, 형강은 e.steel(steel.js), 부재 종류는 e.member, 사진은 e.rcPhotos(rcphoto.js)
   조사 안 한 항목은 회색(도면 박스·번호에서 빠짐). 번호를 적거나 사진을 찍으면 켜짐 */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;

  // 순서 = 화면 위→아래 (2026-12-21 사용자 "단면 규격 / 강재 부식 / 용접접합부 / 볼트접합부 / 볼트접합부 부식 / 내화피복 / 강재 강도 순서로 바꿔줘")
  var ITEMS = [
    { k: 'D', n: '단면 규격' },
    { k: 'SC', n: '강재 부식', re: /강재 ?부식/ },
    { k: 'MT', n: '용접접합부', re: /용접/ },
    { k: 'SJ', n: '볼트접합부', re: /^볼트 ?접합부$/ },
    { k: 'BC', n: '볼트접합부 부식', re: /볼트.*부식/ },
    { k: 'FC', n: '내화피복', re: /내화/ },
    { k: 'TS', n: '강재 강도', re: /강재 ?강도|인장/ }]; // TS = Tensile Strength (2026-12-18 사용자 "TS로 하고")
  /* 부재 칸 (2026-12-21 사용자): 용접접합부·볼트접합부·볼트접합부 부식 = (부재)(이름) + (부재)(이름), 강재 부식 = (부재)(이름) 하나에 [+] 로 더,
     내화피복 = (부재)(이름) + 피복두께 3칸(mm). 부재 = 기둥·큰보·작은보·브레이스, 이름은 부재 이름 자판. 저장 sm.m = { MT: [{ t, n }, …] }, sm.fc = ['25', …] */
  var PART = ['기둥', '큰보', '작은보', '브레이스'], JOINT = ['MT', 'SJ', 'BC'], PARTS = ['SC', 'MT', 'SJ', 'BC', 'FC'];
  function cleanM(l) { return (l || []).map(function (p) { return { t: p.t || '', n: String(p.n || '').trim() }; }); }
  function hasP(p) { return !!(p && (p.t || p.n)); }
  function mText(l) { return (l || []).filter(hasP).map(function (p) { return [p.t, p.n].filter(Boolean).join(' '); }).join(' + '); }
  function fcVals(l) { return (l || []).map(function (x) { return String(x || '').replace(/,/g, '').trim(); }); }
  var KEYS = ITEMS.map(function (i) { return i.k; }), NOS = KEYS.slice(1);
  function item(k) { return ITEMS.filter(function (i) { return i.k === k; })[0]; }
  // 약칭은 [장비 목록]에서 바꿀 수 있으므로 이름으로 찾음 (rebar.js 와 같음)
  function codeOf(k) {
    if (k === 'D') return DM.steelCode();
    var it = item(k), l = DM.equipConf(S.project).list, q = l.filter(function (x) { return it.re.test(x.name || ''); })[0];
    return q ? q.code : l.some(function (x) { return x.code === k; }) ? k + 'X' : k;
  }
  function keyOf(c) { var i = ITEMS.filter(function (x) { return codeOf(x.k) === c; })[0]; return i ? i.k : ''; }

  function some(x) { return !!x && x !== '-'; }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function row(id) { return S.equips.find(function (x) { return x.id === id; }); }
  function dFilled(st) { return !!st && ((st.dims || []).some(DM.steel.has) || !!st.spec); }
  function phK(e, k) { return !!e && (e.rcPhotos || []).some(function (p) { return p.k === k; }); }
  function more(sm, k) { return (sm.m && (sm.m[k] || []).some(hasP)) || (k === 'FC' && fcVals(sm.fc).some(some)); } // 부재·두께만 적어도 조사한 것
  function filled(e, k) { var sm = e.sm || {}; return k === 'D' ? dFilled(e.steel) : some((sm.v || {})[k]) || more(sm, k); }

  /* ---------- 다른 화면(도면·표)에서 쓰는 글자 ---------- */
  var off0 = DM.equipOff, val0 = DM.equipVal, full0 = DM.equipFull, mem0 = DM.memberText;
  DM.equipOff = function (e, c) { if (!e.sm) return off0(e, c); var k = keyOf(c); return k ? !(filled(e, k) || phK(e, k)) : !(e.nums || {})[c]; };
  DM.equipVal = function (e, c) {
    if (!e.sm) return val0(e, c);
    var k = keyOf(c); if (!k) return (e.nums || {})[c] || '';
    return k === 'D' ? (dFilled(e.steel) ? DM.steel.size(e.steel) : '') : String((e.sm.v || {})[k] || '');
  };
  DM.equipFull = function (e, c) { return e.sm ? DM.equipVal(e, c) : full0(e, c); };
  DM.memberText = function (e) { if (!e.sm) return mem0(e); return [e.member && e.member !== '-' ? e.member : '', (e.steel || {}).name].filter(Boolean).join(' '); };

  /* ---------- 저장할 모양 ---------- */
  function draft(e) { var sm = e.sm || {}; return { member: e.member && e.member !== '-' ? e.member : '', steel: copy(e.steel || {}), v: copy(sm.v || {}), m: copy(sm.m || {}), fc: (sm.fc || []).slice(), pk: (sm.pk || []).slice(), remark: e.remark || '' }; }
  function patchOf(e, d) {
    var v = {}; NOS.forEach(function (k) { var x = String(d.v[k] || '').trim(); if (x) v[k] = x; });
    var sm = { v: v, pk: d.pk || [] }, r0 = e.id && row(e.id), m = {}, fc = fcVals(d.fc);
    PARTS.forEach(function (k) { var l = cleanM((d.m || {})[k]); if (l.some(hasP)) m[k] = l.filter(hasP); });
    if (Object.keys(m).length) sm.m = m;
    if (fc.some(some)) sm.fc = fc.slice(0, 3);
    var keys = KEYS.filter(function (k) { return sm.pk.indexOf(k) >= 0 || (k === 'D' ? dFilled(d.steel) : !!v[k] || more(sm, k)) || phK(r0, k); });
    var others = (e.codes || []).filter(function (c) { return !keyOf(c) && !(DM.rebar && DM.rebar.keyOf(c)); }); // 처음 찍을 때 딸려 온 철근콘크리트 항목은 뺌
    if (!keys.length && !others.length) keys = ['D'];
    var nums = {}, old = e.nums || {}; others.forEach(function (c) { if (old[c]) nums[c] = old[c]; });
    NOS.forEach(function (k) { var x = v[k] ? DM.normNums(v[k]) : ''; if (x) nums[codeOf(k)] = x; });
    return { sm: sm, steel: DM.steel.clean(d.steel), member: d.member, remark: d.remark || '', codes: keys.map(codeOf).concat(others), nums: nums };
  }
  function start() { return patchOf({ codes: [], nums: {} }, { member: '', steel: {}, v: {}, m: {}, fc: [], pk: [], remark: '' }); }
  function repick(e, codes) { // [세부 수정]에서 고른 조사 장비를 항목에 반영
    var d = draft(e), ks = codes.map(keyOf); d.pk = KEYS.filter(function (k) { return ks.indexOf(k) >= 0; });
    return patchOf(Object.assign({}, e, { codes: codes }), d);
  }

  /* ---------- 창 ---------- */
  function open(id, fresh, mode) {
    var src = row(id); if (!src || !src.sm) return;
    var first1 = mode === 'start', only = first1 || mode === 'name' ? 'name' : null, fromView = mode !== 'edit' && !first1; mode = only ? 'edit' : mode || 'view';
    var d = draft(src), color = src.color || DM.equipConf(S.project).color || DM.EQUIP_COLORS[0].hex, sh, padSync, headEl, stlEl = null, figEl = null, plus = [];
    function me() { return row(id) || src; }
    var base = JSON.stringify(patchOf(src, d));
    function dirty() { return JSON.stringify(patchOf(me(), d)) !== base; }
    var ctx = { e: d, slot: null, box: function () { return sh.box; }, changed: changed };

    /* 저장 */
    function persist() {
      var x = me(), p = patchOf(x, d), conf = DM.equipConf(S.project), miss = [];
      var ch = Object.keys(p).some(function (k) { return JSON.stringify(x[k]) !== JSON.stringify(p[k]); });
      p.codes.forEach(function (c) { var k = keyOf(c); if (k && !conf.list.concat(miss).some(function (q) { return q.code === c; })) miss.push({ code: c, name: item(k).n, desc: item(k).n, checked: false }); }); // 목록에 없던 시험이면 장비 목록에도
      base = JSON.stringify(p); fresh = false;
      return (miss.length ? S.setEquipConf({ list: conf.list.concat(miss) }) : Promise.resolve()).then(function () { return ch ? S.updateEquip(id, p) : null; });
    }
    function reopen(m) { if (!document.querySelector('.sheet-back') && row(id)) DM.openEquipEditor(id, null, null, false, m || 'edit'); }
    function away(fn) { return persist().then(function () { sh.close(); return fn(id); }); }
    function save(leave) { leave = leave === true || sh.box.parentNode.__dmLeave; return away(function () { if (!leave) reopen('view'); return id; }); }
    function reload() { d = draft(me()); ctx.e = d; base = JSON.stringify(patchOf(me(), d)); }
    function saveOne() { return sh.box.parentNode.__dmLeave ? save(true) : persist().then(function () { reload(); setMode('view'); }); }

    /* 그리기 */
    function name() { return [d.member, d.steel.name].filter(Boolean).join(' ') || '장비조사 No.' + src.no; }
    function on(k) { return (k === 'D' ? dFilled(d.steel) : some(d.v[k]) || more(d, k)) || phK(me(), k); }
    function badge(k) { var e = me(), c = codeOf(k), has = DM.equipShown(e).indexOf(c) >= 0; return h('span', { class: 'stl-bdg' + (on(k) ? '' : ' off'), 'data-c': k }, c + (has ? DM.equipNo(e, c) : '')); } // 번호는 저장할 때 정해짐
    function badges() { body.querySelectorAll('[data-c]').forEach(function (b) { b.replaceWith(badge(b.getAttribute('data-c'))); }); }
    function label(k) { // 고치는 화면에서는 항목 이름 줄 오른쪽에 '사진 N장' + 카메라 (철근콘크리트와 같음)
      var cam = mode === 'edit' && DM.rcPhoto && row(id) ? DM.rcPhoto.camRow(id, k) : null;
      return h('div', { class: 'rb-n' + (cam ? ' rcp-rn' : '') }, badge(k), h('span', null, item(k).n), cam);
    }
    function fig() { var f = DM.steel.view(ctx)[0]; f.classList.add('sm-fig'); return f; }
    function changed() { plus.forEach(function (p) { p.draw(); }); badges(); drawHead(); if (figEl) { var n = fig(); figEl.replaceWith(n); figEl = n; } }
    function drawHead() {
      var b = sh && sh.box.querySelector('.sheet-head b');
      if (b) { b.className = mode === 'edit' ? 'stl-tt' : ''; b.textContent = mode === 'edit' ? name() : '장비조사 내용'; }
      if (headEl) headEl.querySelector('b').textContent = name();
    }
    var body = h('div', { class: 'form rb sm' }); body.style.setProperty('--rbc', color);
    function w(c, kids) { return h('div', { class: c }, kids); }
    function build() {
      body.textContent = ''; stlEl = figEl = null; plus = []; nameIns = [];
      body.classList.toggle('rb-sum', mode === 'view'); body.classList.toggle('rb-one', mode === 'edit' && !!only);
      headEl = h('div', { class: 'row-head stl-rh stl-dk' }, h('b')); body.appendChild(headEl);
      (mode === 'view' ? view() : edit()).forEach(function add(n) { if (Array.isArray(n)) n.forEach(add); else if (n) body.appendChild(n); });
      drawHead(); if (sh && stlEl) stlEl.__bind(); bindNames();
    }
    function redraw() { build(); if (padSync) padSync(); }
    // 요약 = 단면 그림 + 항목 줄(누르면 그 항목만 고침) + 비고 + 사진 칸
    function view() {
      function line(a, b, k) { return h('button', { type: 'button', class: 'rb-l', title: '눌러서 수정', 'data-k': k, onclick: function () { setMode('edit', k); } }, a, h('div', { class: 'x' }, b), h('i', { class: 'go', 'aria-hidden': 'true' }, '›')); }
      var other = (me().codes || []).filter(function (c) { return !keyOf(c); });
      return [fig(),
        h('div', { class: 'rb-h' }, h('button', { type: 'button', 'data-k': 'name', title: '눌러서 부재·이름·형강 모양 수정', onclick: function () { setMode('edit', 'name'); } }, name(), d.steel.name ? null : h('small', null, '이름 적기'))),
        line(label('D'), dFilled(d.steel) ? h('b', { class: 'cs' }, DM.steel.size(d.steel)) : '-', 'D'),
        NOS.map(function (k) { return line(label(k), sumOf(k), k); }),
        other.length ? h('div', { class: 'rb-l' }, h('div', { class: 'rm' }, '함께 조사'), h('div', { class: 'x' }, other.map(function (c) { return c + ((me().nums || {})[c] ? ' ' + me().nums[c] : ''); }).join(' · '))) : null,
        line(h('div', { class: 'rm' }, '비고'), d.remark || '-', 'memo'),
        DM.rcPhoto && row(id) ? DM.rcPhoto.block(id) : null];
    }
    // 요약 줄: 번호 · 부재 · 두께
    function sumOf(k) {
      var a = [], mt = mText(d.m[k]), f = k === 'FC' ? fcVals(d.fc).filter(some) : [];
      if (some(d.v[k])) a.push(['번호', h('b', { class: 'cs' }, d.v[k])]);
      if (mt) a.push(h('span', { class: 'sm-mt' }, mt));
      if (f.length) a.push(h('span', { class: 'sm-mt' }, '피복 ' + f.join('·') + 'mm'));
      return a.length ? a.reduce(function (o, x, i) { return o.concat(i ? [' · ', x] : [x]); }, []) : '-';
    }
    /* 부재 칸: (부재 고르기)(부재 이름). 이름 칸은 부재 이름 자판 (창이 생긴 뒤 bindNames 로 붙임) */
    var nameIns = [];
    function bindNames() { if (sh) nameIns.forEach(function (x) { if (!x.__np) { x.__np = 1; DM.steel.namePad(sh.box, x); } }); }
    function partSel(p, aria) {
      return h('select', { class: 'inp sm-ps', 'aria-label': aria, onchange: function (ev) { p.t = ev.target.value; changed(); } },
        [h('option', { value: '', selected: !p.t }, '부재')].concat(PART.map(function (t) { return h('option', { value: t, selected: p.t === t }, t); })));
    }
    function partName(p, aria) {
      var x = h('input', { class: 'inp sm-pn', type: 'text', inputmode: 'none', autocomplete: 'off', value: p.n || '', placeholder: '이름', 'aria-label': aria, oninput: function () { p.n = x.value; changed(); } });
      nameIns.push(x); return x;
    }
    function list(k, n) { var l = d.m[k] || (d.m[k] = []); while (l.length < n) l.push({ t: '', n: '' }); return l; }
    function joint(k) { // (부재)(이름) + (부재)(이름)
      var l = list(k, 2), nm = item(k).n;
      return [w('sm-hd', '접합 부재'), w('sm-jn', [partSel(l[0], nm + ' 부재 1'), partName(l[0], nm + ' 부재 1 이름'), h('span', { class: 'sm-plus' }, '+'), partSel(l[1], nm + ' 부재 2'), partName(l[1], nm + ' 부재 2 이름')])];
    }
    function multi(k) { // (부재)(이름) 하나, [+] 로 줄 더
      var l = list(k, 1), nm = item(k).n, box = w('sm-ml');
      function draw(focus) {
        box.textContent = '';
        l.forEach(function (p, i) {
          var last = i === l.length - 1;
          box.appendChild(w('sm-mr', [h('span', { class: 'sm-plus' }, i ? '+' : ''), partSel(p, nm + ' 부재 ' + (i + 1)), partName(p, nm + ' 부재 ' + (i + 1) + ' 이름'),
            w('sm-bt', [i ? h('button', { type: 'button', class: 'btn small ghost', title: '이 부재 빼기', 'aria-label': nm + ' 부재 ' + (i + 1) + ' 빼기', onclick: function () { l.splice(i, 1); draw(); changed(); } }, '×') : null,
              last ? h('button', { type: 'button', class: 'btn small', title: '부재 더하기', 'aria-label': nm + ' 부재 더하기', onclick: function () { l.push({ t: '', n: '' }); draw(true); } }, '+') : null])]));
        });
        bindNames(); if (padSync) padSync();
        if (focus) { var s = box.querySelectorAll('select'); s[s.length - 1].focus(); }
      }
      draw(); return [w('sm-hd', '부식 부재'), box];
    }
    function fcBox() { // (부재)(이름) + 피복두께 3줄 (숫자 키패드)
      var l = list('FC', 1), ins = [];
      while (d.fc.length < 3) d.fc.push('');
      var rows = [0, 1, 2].map(function (i) {
        var x = DM.numInput(h('input', { class: 'inp', type: 'text', autocomplete: 'off', value: d.fc[i] || '', placeholder: '0', 'aria-label': '내화피복 두께 ' + (i + 1) + ' mm' }),
          { pad: true, last: i === 2, next: i < 2 ? function () { return ins[i + 1]; } : null, onValue: function () { d.fc[i] = x.value.replace(/,/g, '').trim(); changed(); } });
        ins[i] = x; return w('sm-t', [h('span', null, '피복두께 ' + (i + 1)), x, h('i', null, 'mm')]);
      });
      return [w('sm-hd', '부재'), w('sm-mr one', [partSel(l[0], '내화피복 부재'), partName(l[0], '내화피복 부재 이름')]), rows];
    }
    function extra(k) { return JOINT.indexOf(k) >= 0 ? joint(k) : k === 'SC' ? multi(k) : k === 'FC' ? fcBox() : null; }
    // 이 항목의 다음 번호 = 프로젝트 전체에서 가장 큰 번호 + 1 (적는 중인 값 포함)
    function nextNo(k) {
      var mx = 0, c = codeOf(k);
      function see(s) { DM.parseNums(s).forEach(function (n) { if (n > mx) mx = n; }); }
      S.equips.forEach(function (x) { if (x.id !== id) see((x.nums || {})[c]); });
      see(d.v[k]); return mx + 1;
    }
    function noBox(k) { // 번호 칸 + [+다음 번호]. 여러 개는 · (키패드의 . 도 ·)
      var x = h('input', { class: 'inp', type: 'text', inputmode: 'none', autocomplete: 'off', 'data-pad': 'last', enterkeyhint: 'done', value: d.v[k] || '', 'aria-label': item(k).n + ' 번호',
        oninput: function () { var p = x.selectionStart; if (x.value.indexOf('.') >= 0) { x.value = x.value.replace(/^0\./, '').replace(/\./g, '·'); try { x.setSelectionRange(p, p); } catch (e) { /* 무시 */ } } d.v[k] = x.value.trim(); changed(); },
        onkeydown: function (ev) { if (ev.key !== 'Enter') return; ev.preventDefault(); x.blur(); } });
      var b = h('button', { type: 'button', class: 'btn small', title: '다음 번호 넣기', 'aria-label': item(k).n + ' 다음 번호 넣기', onmousedown: function (ev) { ev.preventDefault(); }, onclick: function () { x.value = (some(d.v[k]) ? d.v[k] + '·' : '') + nextNo(k); d.v[k] = x.value; changed(); } });
      b.draw = function () { b.textContent = '+' + nextNo(k); }; b.draw(); plus.push(b);
      return [x, b];
    }
    function edit() {
      var out = {};
      if (!only || only === 'name') { stlEl = DM.steel.edit(ctx, only ? 'name' : 'both'); out.name = [stlEl]; }
      if (only === 'D') { stlEl = DM.steel.edit(ctx, 'dims'); out.D = [label('D'), stlEl]; } else if (!only) { var t = [].filter.call(stlEl.querySelectorAll('.stl-lb'), function (x) { return x.textContent === '치수'; })[0]; if (t) stlEl.insertBefore(label('D'), t); } // 전체 수정: 치수 위에 D 줄
      NOS.forEach(function (k) { out[k] = [label(k), w('rb-a no', [w('hd', '번호'), noBox(k)]), extra(k)]; });
      var rm = h('input', { class: 'inp', type: 'text', value: d.remark, 'aria-label': '비고', oninput: function () { d.remark = rm.value; } });
      out.memo = [w('rb-r', ['비고', rm])];
      if (only === 'D' || !only) { figEl = fig(); }
      return (figEl ? [figEl] : []).concat(only ? out[only] : ['name'].concat(NOS, 'memo').map(function (k) { return out[k]; }));
    }

    /* 아래 버튼 */
    var inPlan = DM.activeTab && DM.activeTab() === 'eplan';
    function placed() { var e = row(id); return !!e && typeof e.x === 'number'; }
    function foot() {
      if (mode === 'view') return [h('button', { class: 'btn', onclick: ui.guard(function () { var p = placed(); sh.close(); return inPlan ? DM.showEquip(id, 'esheet') : DM.showEquip(id, 'eplan', { place: !p }); }) }, inPlan ? '장비조사표에서 보기' : placed() ? '위치도에서 보기' : '위치도에서 위치 지정'),
        h('button', { class: 'btn primary grow', onclick: function () { setMode('edit'); } }, '내용 수정')];
      if (first1) return [h('button', { class: 'btn primary grow', onclick: ui.guard(saveOne) }, '다음')];
      if (only) return [h('button', { class: 'btn', onclick: function () { reload(); setMode('view'); } }, '취소'), h('button', { class: 'btn primary grow', onclick: ui.guard(saveOne) }, '확인')];
      return [h('button', { class: 'btn danger', onclick: ui.guard(del) }, '삭제'),
        h('button', { class: 'btn', onclick: ui.guard(function () { return away(function () { DM.openEquipEditor(id, null, null, false, 'detail'); }); }) }, '세부 수정'),
        h('button', { class: 'btn primary grow', onclick: ui.guard(function () { return save(); }) }, '저장')];
    }
    function del() {
      return ui.confirm('이 장비조사 행을 삭제할까요? (위치도 마킹도 함께 삭제) 실행 취소 가능', '삭제', true).then(function (ok) { if (ok) { sh.close(); return S.removeEquips([id]); } });
    }
    function setMode(x, k) {
      first1 = false; mode = x; only = (x === 'edit' && k) || null; if (x === 'view') fromView = true;
      if (document.activeElement && sh.box.contains(document.activeElement)) document.activeElement.blur();
      redraw();
      var ft = sh.box.querySelector('.sheet-foot'); ft.textContent = ''; foot().forEach(function (b) { ft.appendChild(b); });
      sh.box.querySelector('.sheet-body').scrollTop = 0;
      document.dispatchEvent(new CustomEvent('dm-editor', { detail: { back: sh.box.parentNode, kind: 'mode' } }));
      var i1 = only && only !== 'name' && body.querySelector('input:not([disabled])'); if (i1) i1.focus(); // 바로 적게
    }
    build();
    sh = ui.sheet('장비조사 내용', body, foot(), fresh ? function () {
      if (!fresh) return;
      ui.confirm('방금 찍은 장비 마킹 No.' + src.no + ' 를 지울까요? [취소]를 누르면 마킹만 남습니다.', '지우기', true).then(function (ok) { if (ok) return S.removeEquips([id]); });
    } : null, { side: true });
    padSync = ui.keypad(sh.box); if (stlEl) stlEl.__bind(); bindNames(); drawHead();
    if (DM.rcPhoto) DM.rcPhoto.phoneTarget(function () { return id; }, sh.box); // 카메라 폰: 이 마킹의 항목 (2026-12-21)
    // skin.js: 저장 확인·뒤로가기·마킹 강조용
    sh.box.parentNode.__dm = { own: true, mode: function () { return mode; }, setMode: setMode, dirty: dirty, canBack: function () { return fromView && mode !== 'view'; },
      mates: function () { return []; }, goTo: function (i) { return i === id; } };
  }

  // 철골 조사 항목 전부의 [약칭, 이름] (장비조사표 칸용)
  function allCols() { return ITEMS.map(function (i) { return [codeOf(i.k), i.n]; }); }
  // 장비 목록에 아직 없는 철근콘크리트·철골 항목의 이름 (범례·조사표·세부 수정 공용). 모르는 약칭이면 ''
  DM.equipItemName = function (c) {
    var r = (DM.rebar && DM.rebar.allCols ? DM.rebar.allCols() : []).concat(allCols()).filter(function (x) { return x[0] === c; })[0];
    return r ? r[1] : '';
  };
  DM.stmark = { open: open, start: start, repick: repick, codeOf: codeOf, keyOf: keyOf, allCols: allCols, KEYS: KEYS, NAME: ITEMS.reduce(function (o, i) { o[i.k] = i.n; return o; }, {}) };
})(window.DM = window.DM || {});
