/* 수량선정 탭 (2026-12-16 사용자: "수량 선정부터 오른쪽 프로그램 창에 적용해줘")
   기준: 시설물의 안전 및 유지관리 실시 세부지침(안전점검·진단 편) 건축물편 6.3.3 재료시험 기준수량 (해설서 6-46~6-56쪽).
   순서: 전체 표본층 수 = 층수 기준 [표 6.21]과 연면적 기준 [표 6.22] 중 큰 값
         → 구조형식마다 전체 표본층 수 × 그 연면적 ÷ 전체 연면적 (올림, 최소 1)
         → 그 구조형식이 대상인 시험만 표본층 수 × 표본층당 개소
   연면적 (2026-12-21 사용자 "연면적은 건축물대장 및 시설물관리대장에 표기된 연면적이 기본사항이고, 층별 합계는 일일이 더한거야"):
     표본층 수(연면적 기준)는 대장 연면적 reg, 구조형식 나누는 비율은 구조형식별 연면적(층별 합). reg 가 비면 구조형식별 합으로
   저장: project.qty = { kind, up, down, reg, forms: [{ t, area }], use: { 시험: true/false }, why: { tilt, settle }, built: 준공, survey: 현장조사일 ('2001-07-30') } */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store;

  var KINDS = [['insp', '정밀안전점검'], ['diag', '정밀안전진단']];
  var FORMS = [ // [열쇠, 이름, 표에 쓰는 짧은 이름]
    ['rc', '철근콘크리트 라멘', 'RC'], ['s', '철골', '철골'], ['src', '철골철근콘크리트', 'SRC'], ['wall', '철근콘크리트 벽식', '벽식'],
    ['flat', '무량판', '무량판'], ['pc', '프리캐스트콘크리트', 'PC'], ['mas', '조적조', '조적'],
  ];
  var CONC = ['rc', 'src', 'wall', 'flat', 'pc', 'mas'], STEEL = ['s', 'src'];
  /* per 표본층당 개소, how 그 식, on = 기본으로 켜는 조사(insp 점검 / diag 진단), opt 선택과업, dg = 점검에서도 진단 표본층 수를 쓰는 시험,
     least = 표본층과 관계없이 전체 층수(층당 1개)와 이 개수 중 큰 값, offPc = PC 는 대상구조에 안 적혀 있어 빼고 셈, codes 기본 약칭, re = 프로젝트 장비 목록에서 같은 시험을 이름으로 찾기(예전 현장은 약칭이 다름) */
  var TESTS = [
    { k: 'D', n: '단면 규격', per: 6, how: '부재 2종 × 3개소', pg: '6-49', to: CONC.concat('s'), on: 'insp diag', codes: ['D'] },
    { k: 'S', n: '반발경도', per: 4, how: '부재 2종 × 2개소(단부·중앙부)', pg: '6-48', to: CONC, on: 'insp diag', codes: ['S'], re: /^(?!.*(강재|초음파)).*(강도|슈미트|반발)/ }, // 강재 강도(TS)·초음파는 빼고
    // 진단의 비파괴강도 = 반발경도법 + 초음파법 (기존 GFC 수량산출 엑셀도 따로 셈). 2026-12-21 사용자 "강도엔 초음파도 만들고 / 기호는 V로 해줘"
    { k: 'V', n: '초음파', per: 4, how: '부재 2종 × 2개소(단부·중앙부)', pg: '6-48', to: CONC, on: 'diag', codes: ['V'], re: /초음파/ },
    { k: 'N', n: '탄산화', per: 2, how: '부재 2종 × 1개소', pg: '6-50', to: CONC, on: 'insp diag', codes: ['N'], re: /탄산화|중성화/ },
    { k: 'R', n: '철근 배근', per: 8, how: '부재 2종 × 2개 × 2개소(단부·중앙부)', pg: '6-51', to: CONC, on: 'diag', dg: true, codes: ['R'], re: /배근|철근 ?탐사/ },
    { k: 'RC', n: '철근부식도', per: 1, how: '1개 부재', pg: '6-52', to: CONC, offPc: true, on: 'diag', codes: ['RC'], re: /철근 ?부식/ },
    { k: 'CL', n: '염화물', per: 1, how: '1개 부재', pg: '6-53', to: CONC, offPc: true, on: 'diag', dg: true, codes: ['CL'], re: /염화/ },
    // 안전점검·진단 편에는 개수가 없어(6-56쪽 '과업의 내용에 따라') 내진성능평가편 해설서 161쪽: 조사단위 수(층당 1개)와 6개소 중 큰 값 (2026-12-17 사용자 "내진 기준으로")
    { k: 'K', n: '코어 채취', least: 6, pg: '161', to: CONC, on: '', opt: true, codes: ['CC'], re: /코어/ },
    // 해설서는 접합부 검사 3개소, 부식·내화피복 3개 부재로 묶어 적었지만 하나씩 따로 셈 (2026-12-21 사용자 조사항목_추가_정리.xlsx 4·5번 "② 각각")
    { k: 'MT', n: '용접접합부', per: 3, how: '3개소', pg: '6-54', to: STEEL, on: 'diag', joint: true, codes: ['MT'], re: /용접/ },
    { k: 'SJ', n: '볼트접합부', per: 3, how: '3개소', pg: '6-54', to: STEEL, on: 'diag', joint: true, codes: ['SJ'], re: /^볼트 ?접합부$/ },
    { k: 'SC', n: '강재 부식', per: 3, how: '3개 부재', pg: '6-55', to: STEEL, on: '', opt: true, codes: ['SC'], re: /(강재|철골) ?부식/ },
    { k: 'BC', n: '볼트접합부 부식', per: 3, how: '3개 부재', pg: '6-55', to: STEEL, on: '', opt: true, codes: ['BC'], re: /볼트.*부식/ },
    { k: 'FC', n: '내화피복', per: 3, how: '3개 부재', pg: '6-55', to: STEEL, on: '', opt: true, codes: ['FC'], re: /내화/ },
  ];

  /* ---------- 계산 (화면과 따로: 자동 점검에서도 씀) ---------- */
  function step(v, size, kind) { // size = 층은 10, 연면적은 25,000. 세 구간 뒤로는 같은 폭마다 점검 1·진단 2씩 늘어남
    var i = size === 10 ? Math.ceil(v / 10) - 1 : Math.floor(v / size), d = kind === 'diag';
    return i < 2 ? (d ? 3 : 2) + i : (d ? 6 + 2 * (i - 2) : 4 + (i - 2));
  }
  function num(v) { var n = parseFloat(String(v == null ? '' : v).replace(/,/g, '')); return n > 0 ? n : 0; }
  function total(q, kind) { // 건물 전체 표본층
    var fl = num(q.up) + num(q.down), sum = q.forms.reduce(function (a, f) { return a + num(f.area); }, 0), reg = num(q.reg), area = reg || sum;
    var a = fl ? step(fl, 10, kind) : 0, b = area ? step(area, 25000, kind) : 0;
    return { floors: fl, area: area, reg: !!reg, sum: sum, byFloor: a, byArea: b, n: Math.max(a, b) };
  }
  function split(q, kind) { // 구조형식별 표본층
    var t = total(q, kind), one = q.forms.length === 1;
    t.forms = q.forms.map(function (f) {
      var a = num(f.area), raw = one ? t.n : t.sum ? t.n * a / t.sum : 0;
      return { t: f.t, area: a, raw: raw, n: one ? t.n : a ? Math.max(1, Math.ceil(raw - 1e-9)) : 0 };
    });
    t.ready = t.n > 0 && (one || t.forms.every(function (f) { return f.area > 0; }));
    return t;
  }
  function isOn(q, t) { return q.use && q.use[t.k] != null ? !!q.use[t.k] : t.on.split(' ').indexOf(q.kind) >= 0; }
  function calc(q) {
    var base = split(q, q.kind), dg = q.kind === 'diag' ? base : split(q, 'diag');
    return { base: base, tests: TESTS.map(function (t) {
      if (t.least) { // 구조형식으로 나누지 않고 건물 전체로
        var fit = q.forms.some(function (f) { return t.to.indexOf(f.t) >= 0; });
        return { t: t, on: isOn(q, t), by: base.forms.map(function () { return null; }), fits: fit, sum: base.floors ? Math.max(base.floors, t.least) : null };
      }
      var src = t.dg ? dg : base;
      var by = src.forms.map(function (f) { return t.to.indexOf(f.t) >= 0 && !(t.offPc && f.t === 'pc') ? f.n * t.per : null; });
      return { t: t, on: isOn(q, t), by: by, fits: by.some(function (n) { return n != null; }), sum: by.reduce(function (a, n) { return a + (n || 0); }, 0), other: t.dg && q.kind !== 'diag' };
    }) };
  }
  // 날짜 (2026-12-17 사용자: "준공년도랑 현장조사일 … 경과일수, 경과년수(0년 0개월), 재령(년)")
  function day(s) { // 있는 날짜만
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''), d = m && new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
    return d && +m[1] >= 1000 && d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3] ? d : null;
  }
  // 경과일수 = 준공 다음 날부터 조사일까지, 개월 = 꽉 찬 달만, 재령 = 꽉 찬 해만
  function age(built, survey) {
    var a = day(built), b = day(survey);
    if (!a || !b || b < a) return null;
    var m = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
    var end = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() + 1, 0)).getUTCDate();
    if (b.getUTCDate() < Math.min(a.getUTCDate(), end)) m--; // 31일 준공이고 그달이 30일까지면 30일에 한 달이 참
    return { days: Math.round((b - a) / 86400000), y: Math.floor(m / 12), m: m % 12 };
  }
  // 치는 대로 '-' 를 넣는다: 20010730 → 2001-07-30. 2001-7-30 처럼 직접 끊어 적으면 칸을 나갈 때(done) 맞춘다
  function dateText(v, done) {
    var p = String(v).trim().split(/\D+/).filter(Boolean);
    if (p.length > 1 && p[0].length === 4 && p[1].length === 1 && (p.length > 2 || /\D$/.test(v))) return done && p.length === 3 ? p[0] + '-0' + p[1] + '-' + ('0' + p[2]).slice(-2) : v;
    if (done && p.length === 3 && p[2].length === 1) p[2] = '0' + p[2];
    var d = p.join('').slice(0, 8);
    return d.slice(0, 4) + (d.length > 4 ? '-' + d.slice(4, 6) : '') + (d.length > 6 ? '-' + d.slice(6) : '');
  }
  DM.qty = { calc: calc, tests: TESTS, forms: FORMS, age: age, dateText: dateText, codesOf: codesOf, marked: marked }; // codesOf·marked = 데이터 내보내기(dataexport.js)도 씀

  /* ---------- 화면 ---------- */
  function conf() {
    var q = S.project.qty || (S.project.qty = {});
    if (!q.kind) q.kind = 'diag';
    if (!q.forms || !q.forms.length) q.forms = [{ t: 'rc', area: '' }];
    return q;
  }
  function form(k) { return FORMS.filter(function (f) { return f[0] === k; })[0] || FORMS[0]; }
  function fmt(n) { return DM.commaNum(String(Math.round(n * 100) / 100)); }
  // 프로젝트 장비 목록에서 이 시험의 약칭. 목록에 없으면 기본 약칭을 흐리게
  function codesOf(t) {
    var list = DM.equipConf(S.project).list;
    var c = t.k === 'D' ? list.filter(function (x) { return x.code === DM.steelCode(); }) : list.filter(function (x) { return t.re.test(x.name || ''); });
    return c.length ? { has: true, codes: c.map(function (x) { return x.code; }) } : { has: false, codes: t.codes };
  }
  function marked(codes) { return S.equips.filter(function (e) { return DM.equipShown(e).some(function (c) { return codes.indexOf(c) >= 0; }); }).length; }

  /* 필요 개소 ↔ 찍은 마킹 (2026-12-28 사용자 "너가 만들어야하는 4개"): 조사하기로 한 시험마다 모자란 개수. 수량이 아직 안 나왔으면 null */
  function lack(x, ready) { return x.on && x.fits && x.sum != null && (ready || x.t.least) ? Math.max(0, x.sum - marked(codesOf(x.t).codes)) : null; }
  function deformCount() { // 변형 및 기울기 탭에서 찍은 개수. 부동침하는 방향마다 2개소
    var o = { tilt: 0, sag: 0, settle: { X: 0, Y: 0 } };
    if (DM.deform) DM.deform.all().forEach(function (r) { if (r.kind === 'settle') o.settle[r.dir === 'Y' ? 'Y' : 'X']++; else o[r.kind]++; });
    o.settleLack = Math.max(0, 2 - o.settle.X) + Math.max(0, 2 - o.settle.Y);
    return o;
  }
  DM.qty.lack = lack; DM.qty.deformCount = deformCount;

  var CAL = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>';
  var timer = 0;
  function save() { clearTimeout(timer); timer = 0; return S.saveProject(); }
  function soon() { clearTimeout(timer); var p = S.project; timer = setTimeout(function () { timer = 0; if (S.project === p) S.saveProject(); }, 500); }
  function flush() { if (timer) save(); }

  function render(el) {
    var root = el.firstElementChild;
    // 저장할 때마다 다시 불려 온다: 적던 칸이 사라지지 않게 결과만 새로
    if (root && root.__qty === S.project && el.children.length === 1) { root.__draw(); return; }
    el.textContent = '';
    if (!S.project) { el.appendChild(h('div', { class: 'empty' }, h('p', null, '프로젝트를 먼저 열어 주세요.'))); return; }
    var q = conf(), dBox = h('section', { class: 'card qty-d' }), inBox = h('section', { class: 'card qty-in' }), sBox = h('section', { class: 'card qty-s' }), tBox = h('section', { class: 'card qty-t' }), eBox = h('section', { class: 'card qty-e' });
    root = h('div', { class: 'qty' }, h('div', { class: 'qty-l' }, dBox, inBox, sBox), h('div', { class: 'qty-r' }, tBox, eBox));
    root.__qty = S.project; root.__draw = draw;
    var ageBox = h('div', { class: 'qty-age', 'aria-live': 'polite' }), dates = [dateRow('built', '준공년도', '2001-07-30'), dateRow('survey', '현장조사일', '2026-12-17')];
    dBox.appendChild(h('h3', null, '경과 기간'));
    dates.forEach(function (x) { dBox.appendChild(x); });
    dBox.appendChild(ageBox);
    el.appendChild(root); drawIn(); drawAge(); draw();

    // 숫자로 치거나(기기 숫자 키보드) 오른쪽 달력에서 고른다. 달력 칸은 버튼 위에 투명하게 덮어 둔다(아이폰은 직접 눌러야 열림)
    function dateRow(key, label, ph) {
      var t = h('input', { class: 'inp', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: q[key] || '', placeholder: ph, 'aria-label': label, onfocus: function () { t.select(); } });
      var c = h('input', { type: 'date', tabindex: '-1', 'aria-label': label + ' 달력에서 고르기', min: '1900-01-01', max: '2999-12-31' });
      function put(v) { q[key] = v; if (day(v)) c.value = v; else c.value = ''; drawAge(); }
      t.addEventListener('input', function () {
        var v = t.value, at = t.selectionStart == null ? v.length : t.selectionStart, n = v.slice(0, at).replace(/\D/g, '').length, nv = dateText(v);
        if (nv !== v) { t.value = nv; var i = 0; while (i < nv.length && n > 0) { if (/\d/.test(nv[i])) n--; i++; } try { t.setSelectionRange(i, i); } catch (e) { /* 무시 */ } }
        put(nv); soon();
      });
      t.addEventListener('change', function () { t.value = dateText(t.value, true); put(t.value); save(); });
      t.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.keyCode !== 13) return;
        e.preventDefault();
        if (key === 'built') dates[1].querySelector('input').focus(); else t.blur();
      });
      c.addEventListener('click', function () { try { c.showPicker(); } catch (e) { /* 눌러서 열리는 기기 */ } });
      c.addEventListener('change', function () { t.value = c.value; put(c.value); save(); });
      if (day(q[key])) c.value = q[key];
      var ic = h('span', { class: 'ic' }); ic.innerHTML = CAL;
      return h('div', { class: 'qty-dr' }, h('span', { class: 'a' }, label), t, h('span', { class: 'cal' }, ic, c));
    }
    function drawAge() {
      var r = age(q.built, q.survey), bad = function (v) { return (v || '').length >= 10 && !day(v); };
      var msg = bad(q.built) ? '준공년도가 없는 날짜입니다.' : bad(q.survey) ? '현장조사일이 없는 날짜입니다.' : !r && day(q.built) && day(q.survey) ? '현장조사일이 준공년도보다 빠릅니다.' : '';
      ageBox.textContent = '';
      if (msg) ageBox.appendChild(h('p', { class: 'qty-no' }, msg));
      [['경과일수', r ? fmt(r.days) + '일' : '-'], ['경과년수', r ? r.y + '년 ' + r.m + '개월' : '-'], ['재령(년)', r ? String(r.y) : '-']].forEach(function (x) {
        ageBox.appendChild(h('div', { class: 'qty-ar' }, h('span', null, x[0]), h('b', null, x[1])));
      });
    }

    function numBox(val, label, on) {
      return DM.numInput(h('input', { class: 'inp', type: 'text', autocomplete: 'off', value: val || '', placeholder: '0', 'aria-label': label, onfocus: function (e) { e.target.select(); }, onchange: flush }), {
        next: function () { var a = [].slice.call(inBox.querySelectorAll('input')), i = a.indexOf(document.activeElement); return a[i + 1]; },
        onValue: function (v) { on(v.replace(/,/g, '').trim()); draw(); soon(); },
      });
    }
    function drawIn() {
      inBox.textContent = '';
      inBox.appendChild(h('h3', null, '건물 조건'));
      inBox.appendChild(h('div', { class: 'qty-seg', role: 'group', 'aria-label': '과업' }, KINDS.map(function (k) {
        var on = q.kind === k[0];
        return h('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), onclick: function () { q.kind = k[0]; drawIn(); draw(); save(); } }, k[1]);
      })));
      inBox.appendChild(h('div', { class: 'qty-fl' },
        h('label', { class: 'fld' }, h('span', null, '지하 (층)'), numBox(q.down, '지하 층수', function (v) { q.down = v; })),
        h('label', { class: 'fld' }, h('span', null, '지상 (층)'), numBox(q.up, '지상 층수', function (v) { q.up = v; }))));
      inBox.appendChild(h('label', { class: 'fld qty-reg' }, h('span', null, '연면적 (㎡, 건축물대장·시설물관리대장)'), numBox(q.reg, '대장 연면적', function (v) { q.reg = v; })));
      inBox.appendChild(h('div', { class: 'qty-lb' }, h('span', null, '구조형식'), h('span', null, q.forms.length > 1 ? '연면적 (㎡, 층별 합)' : '연면적 (㎡)')));
      q.forms.forEach(function (f, i) {
        inBox.appendChild(h('div', { class: 'qty-f' },
          h('select', { class: 'inp', value: f.t, 'aria-label': '구조형식 ' + (i + 1), onchange: function (e) { f.t = e.target.value; drawIn(); draw(); save(); } }, FORMS.filter(function (x) {
            return x[0] === f.t || !q.forms.some(function (o) { return o.t === x[0]; });
          }).map(function (x) { return h('option', { value: x[0] }, x[1]); })),
          numBox(f.area, form(f.t)[1] + ' 연면적', function (v) { f.area = v; }),
          q.forms.length > 1 ? h('button', { type: 'button', class: 'qty-x', 'aria-label': form(f.t)[1] + ' 빼기', title: '빼기', onclick: function () { q.forms.splice(i, 1); drawIn(); draw(); save(); } }, '×') : null));
      });
      if (q.forms.length < FORMS.length) inBox.appendChild(h('button', { type: 'button', class: 'btn small qty-add', onclick: function () {
        var left = FORMS.filter(function (x) { return !q.forms.some(function (o) { return o.t === x[0]; }); })[0];
        q.forms.push({ t: left[0], area: '' }); drawIn(); draw(); save();
        var s = inBox.querySelectorAll('select'); s[s.length - 1].focus();
      } }, '+ 구조형식 추가 (복합구조)'));
    }
    function draw() {
      var r = calc(q), b = r.base, many = q.forms.length > 1, kn = KINDS.filter(function (k) { return k[0] === q.kind; })[0][1];
      // 표본층
      function line(a, m, v, cls) { return h('div', { class: 'qty-ln' + (cls ? ' ' + cls : '') }, h('span', { class: 'a' }, a), h('span', { class: 'm' }, m), h('b', null, v)); }
      sBox.textContent = '';
      sBox.appendChild(h('h3', null, '표본층 수'));
      sBox.appendChild(line('층수 기준', b.floors ? '전체 ' + fmt(b.floors) + '층' : '층수를 적어 주세요', b.byFloor || '-', b.n && b.byFloor === b.n ? 'hit' : ''));
      sBox.appendChild(line('연면적 기준', b.area ? (b.reg ? '대장 ' : '전체 ') + fmt(b.area) + '㎡' : '연면적을 적어 주세요', b.byArea || '-', b.n && b.byArea === b.n ? 'hit' : ''));
      sBox.appendChild(line('전체 표본층', '둘 중 큰 값', b.n || '-', 'sum'));
      if (many) {
        b.forms.forEach(function (f) { sBox.appendChild(line(form(f.t)[2], f.area && b.n ? b.n + ' × ' + (f.area / b.sum * 100).toFixed(2) + '% = ' + f.raw.toFixed(2) : '연면적을 적어 주세요', f.n || '-')); });
        sBox.appendChild(h('p', { class: 'sub' }, '구조형식마다 올림하고 최소 1개로 잡습니다. 그래서 합이 전체 표본층보다 많을 수 있습니다.'));
      }
      // 시험별 수량
      tBox.textContent = '';
      tBox.appendChild(h('h3', null, '시험별 최소 수량', h('small', null, kn)));
      tBox.appendChild(DM.ui.selAll(function (on) { // 체크 = 그 시험을 조사함. 기본값과 같으면 지움 (아래 칸 체크와 같은 규칙)
        q.use = q.use || {}; r.tests.filter(function (x) { return x.fits; }).forEach(function (x) { var t = x.t; q.use[t.k] = on; if (on === (t.on.split(' ').indexOf(q.kind) >= 0)) delete q.use[t.k]; }); draw(); save();
      }));
      if (!b.ready) tBox.appendChild(h('p', { class: 'qty-no' }, many && b.n ? '구조형식마다 연면적을 적으면 수량이 나옵니다.' : '층수나 연면적을 적으면 수량이 나옵니다.'));
      // 모자란 것 한 줄로 모아 보기
      var ls = r.tests.map(function (x) { return { x: x, n: lack(x, b.ready) }; }), need = ls.filter(function (o) { return o.n; }), known = ls.some(function (o) { return o.n != null; });
      if (known) tBox.appendChild(need.length ? h('div', { class: 'qty-lack', role: 'status' }, h('b', null, '아직 모자란 시험 ' + need.length + '가지'),
        h('span', null, need.map(function (o) { return codesOf(o.x.t).codes[0] + ' ' + o.x.t.n + ' ' + fmt(o.n) + '개소'; }).join(' · '))) : h('div', { class: 'qty-lack ok', role: 'status' }, h('b', null, '고른 시험은 최소 수량을 모두 채웠습니다.')));
      tBox.appendChild(h('table', { class: 'qty-tb' }, h('thead', null, h('tr', null, h('th', { class: 'n' }, '시험'),
        many ? q.forms.map(function (f) { return h('th', { class: 'by' }, form(f.t)[2]); }) : null, h('th', null, '최소 수량'), h('th', null, '찍은 마킹'))),
      h('tbody', null, r.tests.filter(function (x) { return x.fits; }).map(function (x) {
        var t = x.t, c = codesOf(t), on = x.on, lk = lack(x, b.ready);
        var tag = t.opt || (q.kind === 'insp' && (t.joint || t.k === 'CL')) ? '선택' : q.kind === 'insp' && (t.k === 'R' || t.k === 'RC') ? '필요할 때' : '';
        var note = on && x.other ? '표본층 수는 진단 기준' : q.kind === 'insp' && t.joint ? '준공 30년이 지난 철골조 등은 필수' : '';
        function cell(n) { return n == null ? '-' : on && (b.ready || t.least) ? fmt(n) : '-'; }
        return h('tr', { class: on ? '' : 'off' },
          h('td', { class: 'n' }, h('label', null, h('input', { type: 'checkbox', checked: on, 'aria-label': t.n + ' 조사함', onchange: function (e) { q.use = q.use || {}; var v = e.target.checked; q.use[t.k] = v; if (v === (t.on.split(' ').indexOf(q.kind) >= 0)) delete q.use[t.k]; draw(); save(); } }),
            h('span', { class: 'w' },
              h('span', { class: 'nm' }, h('b', { class: 'cd' + (c.has ? '' : ' no') }, c.codes.join('·')), t.n, tag ? h('i', null, tag) : null),
              t.least ? [h('span', { class: 'sub' }, '층당 1개와 ' + t.least + '개소 중 큰 값' + (b.floors ? ' = max(' + fmt(b.floors) + ', ' + t.least + ')' : on ? ' · 층수를 적어 주세요' : '')),
                h('span', { class: 'sub qty-eq' }, h('b', null, '내진성능평가 기준'), ' · 신축이음·증축으로 나뉜 부분은 따로 셈 · ', h('span', { class: 'nb' }, '내진편 ' + t.pg + '쪽'))] :
              h('span', { class: 'sub' }, '표본층마다 ' + t.how + (/×/.test(t.how) ? ' = ' + t.per : '') + (note ? ' · ' + note : '') + ' · ', h('span', { class: 'nb' }, t.pg + '쪽')),
              many && on && b.ready && !t.least ? h('span', { class: 'sub byt' }, q.forms.map(function (f, i) { return x.by[i] == null ? '' : form(f.t)[2] + ' ' + fmt(x.by[i]); }).filter(Boolean).join(' + ')) : null))),
          many ? x.by.map(function (n) { return h('td', { class: 'by' }, cell(n)); }) : null,
          h('td', { class: 'v' }, cell(x.sum)), h('td', { class: 'm' }, c.has || lk != null ? marked(c.codes) : '-', lk ? h('small', { class: 'lk' }, fmt(lk) + '개 부족') : lk === 0 ? h('small', { class: 'lk ok' }, '채움') : null));
      }))));
      tBox.appendChild(h('p', { class: 'sub' }, '체크를 끄면 그 시험은 빠집니다. 찍은 마킹은 장비위치도에 찍은 마킹 수입니다. 건물 전체 합으로 견주니 표본층마다 고르게 찍었는지는 따로 확인하세요. 흐린 기호는 이 현장의 장비 목록에 없는 시험입니다.'));
      // 표본층으로 정하지 않는 조사. 사유를 적는 중이면 그대로 둠
      if (!eBox.contains(document.activeElement) || document.activeElement.type !== 'text') drawEtc();
    }
    function drawEtc() {
      var dc = deformCount(), use = q.use || {}, why = q.why || {}, crack = q.forms.some(function (f) { return f.t !== 's' && f.t !== 'mas'; });
      eBox.textContent = '';
      eBox.appendChild(h('h3', null, '표본층과 관계없는 조사'));
      [['tilt', '건물 기울기', '외벽 모서리 전체', '6-56'], ['settle', '부동침하 기울기', '장변·단변 방향 각각 2개소 (4개소)', '6-56']].forEach(function (x) {
        var on = use[x[0]] !== false, st = x[0] === 'settle', lk = st && dc.settleLack;
        var cnt = st ? '찍은 것 X방향 ' + dc.settle.X + ' · Y방향 ' + dc.settle.Y : '찍은 것 ' + dc.tilt + '개';
        eBox.appendChild(h('div', { class: 'qty-er' + (on ? '' : ' off') }, h('label', null,
          h('input', { type: 'checkbox', checked: on, 'aria-label': x[1] + ' 조사함', onchange: function (e) { q.use = q.use || {}; if (e.target.checked) delete q.use[x[0]]; else q.use[x[0]] = false; drawEtc(); save(); } }),
          h('b', null, x[1]), h('span', { class: 'sub' }, x[2] + ' · ' + x[3] + '쪽')),
        on ? h('span', { class: 'qty-dc' }, cnt, st ? h('small', { class: 'lk' + (lk ? '' : ' ok') }, lk ? lk + '개소 부족' : '채움') : null) : null,
        on ? null : h('input', { class: 'inp', type: 'text', value: why[x[0]] || '', placeholder: '조사하지 않는 사유', 'aria-label': x[1] + ' 조사하지 않는 사유', oninput: function (e) { q.why = q.why || {}; q.why[x[0]] = e.target.value; soon(); }, onchange: flush })));
      });
      if (use.tilt === false && use.settle === false) eBox.appendChild(h('p', { class: 'qty-no' }, '건물 기울기와 부동침하 기울기 중 하나는 해야 합니다.'));
      eBox.appendChild(h('div', { class: 'qty-er' }, h('b', null, '부재 변형(처짐)'), h('span', { class: 'sub' }, '현장 상태를 보고 정함 · 6-56쪽'), h('span', { class: 'qty-dc' }, '찍은 것 ' + dc.sag + '개')));
      if (q.kind === 'diag' && crack) eBox.appendChild(h('div', { class: 'qty-er' }, h('b', null, '균열깊이'), h('span', { class: 'sub' }, '책임기술자가 정함 · 6-43쪽')));
    }
  }
  DM.registerTab({ id: 'eqty', label: '수량선정', order: 6, render: render, leave: flush });
})(window.DM = window.DM || {});
