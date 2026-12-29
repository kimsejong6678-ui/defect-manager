/* 화면 디자인 '시안 D' (18.42.0, 2026-12-11 사용자: "d시안으로 모바일, pc 모두 기능과 ui 적용해줘 / pc 전용 기능은 pc에만 넣고 모바일엔 안보이게")
   - 앱 화면(app.js·plan.js·sheet.js·equip*.js)이 그린 것 위에 얹는다: 위치도 옆 칸(결함표·범례·도구), 결함조사지 목록+상세,
     마킹 종류만 보기, 전경 이름, 덮개 끌어 그리기·옮기기, 한 번 쓰면 꺼지는 도구, 저장 확인, 가이드.
   - index.html 에서 app.js 뒤에 읽는다. 모양은 css/skin.css (html[data-skin="d"]).
   - html 속성: data-w = n(좁은 화면: 폰 세로, 아래 메뉴) / w(넓은 화면: 왼쪽 메뉴 + 옆 칸), data-dev = pc / touch, data-hand, data-dmsheet, data-mkv
   - PC 전용(DM.PC, www/pc/00flag.js 가 켬 — PC 묶음에만 들어감): 단축키 전부, 버튼의 단축키 글자, 가이드의 [단축키] */
(function () {
  'use strict';
  var W = window, DM = W.DM, S = DM && DM.store;
  if (!DM || !S || W.__dmxPanel) return;
  W.__dmxPanel = true;
  var PC = !!DM.PC, ROOT = document.documentElement;
  function narrow() { return !DM.ui.sideSheet(); }
  function pageZ() { return parseFloat(ROOT.style.zoom) || 1; } // 설정의 글자 크기(화면 전체 배율)
  function drawTab() { var a = DM.activeTab && DM.activeTab(); return /^(plan|eplan|deform|mwall)$/.test(a) ? a : null; } // 도면이 있는 탭 (screen 은 위치도 둘만)
  function planBar() { return document.querySelector('.main .toolbar.planbar'); }
  ROOT.setAttribute('data-dev', PC ? 'pc' : 'touch');
  function syncW() { var w = narrow() ? 'n' : 'w'; if (ROOT.getAttribute('data-w') === w) return false; ROOT.setAttribute('data-w', w); return true; }
  syncW();
  var tab = { plan: 'list', eplan: 'list' }, scroll = {}, sel = {};

  function el(tag, cls, kids, attrs) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]); else e.setAttribute(k, attrs[k]); });
    [].concat(kids || []).forEach(function (k) { if (k == null || k === false) return; e.appendChild(typeof k === 'string' || typeof k === 'number' ? document.createTextNode(String(k)) : k); });
    return e;
  }
  function screen() { var a = DM.activeTab && DM.activeTab(); return a === 'plan' || a === 'eplan' ? a : null; }
  function floorRows() { var f = S.project.activeFloor; return S.defects.filter(function (d) { return d.floor === f; }).sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); }); }
  function floorEquips() { var f = S.project.activeFloor; return S.equips.filter(function (e) { return e.floor === f; }).sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); }); }
  function hex(d) { try { return String(d._color || DM.markColor(d) || '#E11D48').toUpperCase(); } catch (e) { return '#E11D48'; } }
  var pulseT = 0;
  function hlSize(m) { // --dmxh = 화면에서 4px 이 되는 길이 (멀리서 봐도 강조가 보이게)
    var lb = m.querySelector('.mk-lb'), z = lb && lb.offsetWidth ? lb.getBoundingClientRect().width / lb.offsetWidth : 1;
    m.style.setProperty('--dmxh', (4 / (z || 1)).toFixed(2) + 'px');
  }
  function pulse(sel) { // 마지막에 고른 것만 깜빡이게
    var v = document.querySelector('.plan-view'); if (!v) return;
    if (/^\.mk/.test(sel)) needMk('d');
    function clear() { v.querySelectorAll('.focus').forEach(function (m) { m.classList.remove('focus'); }); }
    clearTimeout(pulseT); clear(); void v.offsetWidth;
    v.querySelectorAll(sel).forEach(function (m) { if (m.classList.contains('area')) hlSize(m); m.classList.add('focus'); });
    pulseT = setTimeout(clear, 2600);
  }

  /* ---------- 결함표 ---------- */
  function defectList(scr) {
    var rows = floorRows();
    if (!rows.length) return el('div', 'dmx-empty', ['이 층에 결함이 없습니다.', el('br'), '[+ 마킹 추가] 를 누르고 도면을 누르세요.']);
    return el('div', 'dmx-list', rows.map(function (d) {
      var c = hex(d), place = !(typeof d.x === 'number' && typeof d.y === 'number');
      var sub = [d.member, d.width ? '폭 ' + d.width + 'mm' : '', d.length ? d.length + 'mm' : '', d.qty && d.qty !== '1' ? d.qty + '개소' : ''].filter(Boolean).join(' · ');
      var row = el('div', 'dmx-row' + (sel[scr] === d.id ? ' sel' : ''), [
        el('span', 'dmx-num', String(d.no), { style: 'color:' + c + ';border-color:' + c }),
        el('div', 'dmx-txt', [el('div', 'dmx-t', d.typeShape || '(내용 없음)'), el('div', 'dmx-s', place ? '위치 미지정' : (sub || ' '))]),
        d.progress && d.progress !== '-' ? el('span', 'dmx-chip', d.progress) : null,
        el('button', 'dmx-ed', '✎', { title: '편집', 'aria-label': 'No.' + d.no + ' 편집', onclick: function (e) { e.stopPropagation(); switchTo('d', d.id, 'edit'); } })
      ], {
        role: 'button', tabindex: '0', 'data-id': d.id, title: '누르기: 마킹 강조 · 두 번 누르기: 내용과 사진 보기',
        onclick: function () { sel[scr] = d.id; markSel(row); if (place) DM.showDefect(d.id, 'plan', { place: true }); else pulse('.mk[data-id="' + d.id + '"]'); },
        ondblclick: function () { switchTo('d', d.id); },
        onkeydown: function (e) { if (e.key === 'Enter') switchTo('d', d.id); }
      });
      return row;
    }));
  }
  /* ---------- 범례 ---------- */
  function legendPane() {
    var rows = floorRows(), lg = (S.project.settings.planLegend || []), by = {}, order = [];
    rows.forEach(function (d) { var c = hex(d); if (!by[c]) { by[c] = { hex: c, n: 0, name: null, key: (!lg.length && baseLg(c) || { key: d.markColor ? '직접 고른 색' : DM.legendKeyFor(d) }).key }; order.push(c); } by[c].n++; });
    lg.forEach(function (l) { var c = String(l.hex || '').toUpperCase(); if (!c) return; if (!by[c]) { by[c] = { hex: c, n: 0, key: '' }; order.push(c); } by[c].name = l.label; });
    if (!lg.length) { LG6.forEach(function (l) { if (!by[l.hex]) by[l.hex] = { hex: l.hex, n: 0, key: l.key }; }); order = LG6.map(function (l) { return l.hex; }).concat(order.filter(function (c) { return !baseLg(c); })); }
    var items = order.map(function (c) {
      var o = by[c];
      return el('div', 'dmx-lg' + (o.n ? '' : ' none'), [el('span', 'dmx-sw', null, { style: 'border-color:' + c }), el('span', 'dmx-lgn', o.name || o.key || c), el('span', 'dmx-lgc', o.n + '건')], {
        role: 'button', tabindex: '0', title: '이 색 마킹 잠깐 강조',
        onclick: function () { var ids = rows.filter(function (d) { return hex(d) === c; }).map(function (d) { return '.mk[data-id="' + d.id + '"]'; }); if (ids.length) pulse(ids.join(',')); }
      });
    });
    return el('div', null, [
      items.length ? el('div', 'dmx-list', items) : el('div', 'dmx-empty', '이 층에 마킹이 없습니다.'),
      el('div', 'dmx-note', lg.length ? '도면 범례 ' + lg.length + '개 · 누르면 그 색 마킹이 깜빡입니다.' : '도면 범례가 없어 기본 범례 색으로 표시합니다.'),
      el('div', 'dmx-tools one', [el('button', 'btn', '범례 편집', { onclick: function () { DM.plan.openLegend(); } })])
    ]);
  }
  /* ---------- 장비표 ---------- */
  // 줄 아래 작은 글씨: 장비별 조사 번호 'R-1, 2 / D-1 / S-1' (2026-12-10 사용자). 번호를 안 넣은 장비는 '미입력'
  function eqSum(e) {
    var out = [];
    (e.codes || []).forEach(function (c, i) { var v = DM.equipVal(e, c); if (i) out.push(' / '); out.push(c + '-'); out.push(v ? String(v) : el('span', 'miss', '미입력')); });
    [txt(e.member), e.noDup ? '번호 겹침' : ''].filter(Boolean).forEach(function (x) { out.push((out.length ? ' · ' : '') + x); });
    return out.length ? out : ' ';
  }
  function equipList(scr) {
    var rows = floorEquips();
    if (!rows.length) return el('div', 'dmx-empty', ['이 층에 장비 마킹이 없습니다.', el('br'), '[+ 마킹 추가] 를 누르고 도면을 누르세요.']);
    return el('div', 'dmx-list', rows.map(function (e) {
      var labels = DM.equipLabels(e), col = e.color || '#DC2626';
      var row = el('div', 'dmx-row' + (sel[scr] === e.id ? ' sel' : ''), [
        el('span', 'dmx-eqno', String(e.no)),
        el('div', 'dmx-txt', [el('div', 'dmx-t', labels.length ? labels.map(function (l) { return el('span', 'dmx-code', l, { style: 'color:' + col + ';border-color:' + col }); }) : e.rc || e.sm ? el('span', 'miss', '아직 입력 안 함') : '(장비 없음)'),
          el('div', 'dmx-s', eqSum(e))]),
        el('button', 'dmx-ed', '✎', { title: '편집', 'aria-label': 'No.' + e.no + ' 편집', onclick: function (ev) { ev.stopPropagation(); switchTo('e', e.id); } })
      ], {
        role: 'button', tabindex: '0', 'data-id': e.id, title: '누르기: 마킹 강조 · 두 번 누르기: 편집',
        onclick: function () { sel[scr] = e.id; markSel(row); if (typeof e.x === 'number' && typeof e.y === 'number') pulse('.eq[data-id="' + e.id + '"]'); else DM.showEquip(e.id, 'eplan'); },
        ondblclick: function () { switchTo('e', e.id); },
        onkeydown: function (ev) { if (ev.key === 'Enter') switchTo('e', e.id); }
      });
      return row;
    }));
  }
  /* ---------- 도구 ---------- */
  /* 더보기 항목 그대로 가져오기 (2026-12-10 사용자: "도구에 더보기 기능 다 넣어버리고 더보기 키 없애")
     앱의 [⋯ 더보기] 를 안 보이게 눌러 열린 창의 항목(버튼·마킹 색 고르기)을 그대로 옮겨 오고 창은 닫는다.
     항목을 누르면 앱이 원래 하던 일(창 닫기 → 그 기능)을 그대로 한다. 상태(경로 재정렬 켜짐 등)는 화면이 다시 그려질 때마다 새로 가져옴. */
  function harvestMore() {
    var m = document.querySelector('.planbar .tb-more');
    if (!m) return [];
    document.documentElement.classList.add('dmx-harvest');
    var before = document.querySelectorAll('.sheet-back').length, items = [];
    try {
      m.click();
      var backs = document.querySelectorAll('.sheet-back'), back = backs.length > before ? backs[backs.length - 1] : null;
      var list = back && back.querySelector('.more-list');
      if (list) items = [].slice.call(list.children);
      items.forEach(function (n) { list.removeChild(n); });
      var x = back && back.querySelector('.sheet-head .btn'); if (x) x.click(); else if (back) back.remove();
    } finally { document.documentElement.classList.remove('dmx-harvest'); }
    return items;
  }
  function moreBadge() { var b = document.querySelector('.planbar .tb-more .tb-badge'); return b ? +b.textContent || 0 : 0; }
  /* 순서 (2026-12-11 사용자): 새 마킹 색 → 경로 재정렬 → 위치도 내보내기 → 도면 바꾸기 → 층 관리 → 도면 삭제. '바로 가기'(범례 편집·결함조사지로)는 뺌.
     '위치 미지정 N건 배치'는 있을 때만 맨 위, 도면 삭제는 늘 맨 아래, 나머지는 앱 순서 그대로 */
  function toolRank(n) { var s = n.textContent; return /^위치 미지정/.test(s) ? 0 : /^새 마킹/.test(s) ? 1 : /도면 삭제$/.test(s) ? 3 : 2; }
  function toolsPane() {
    var items = harvestMore().map(function (n, i) { return { n: n, i: i, r: toolRank(n) }; })
      .sort(function (a, b) { return a.r - b.r || a.i - b.i; }).map(function (x) { return x.n; });
    return el('div', 'dmx-toolsw', items.length ? el('div', 'dmx-tools one more-list', items) : el('div', 'dmx-empty', '도구가 없습니다.'));
  }
  function markSel(row) { row.parentNode && row.parentNode.querySelectorAll('.dmx-row.sel').forEach(function (r) { r.classList.remove('sel'); }); row.classList.add('sel'); }

  function build(scr) {
    var mb = moreBadge(); // 더보기에 붙던 숫자(위치 미지정 건수)는 [도구] 탭에
    var tabs = scr === 'plan' ? [['list', '결함표', floorRows().length], ['legend', '범례', null], ['tools', '도구', mb || null, 1]]
      : [['list', '장비표', floorEquips().length], ['tools', '도구', mb || null, 1]];
    if (!tabs.some(function (t) { return t[0] === tab[scr]; })) tab[scr] = 'list';
    var body = el('div', 'dmx-body');
    var t = tab[scr];
    body.appendChild(t === 'list' ? (scr === 'plan' ? defectList(scr) : equipList(scr)) : t === 'legend' ? legendPane() : toolsPane());
    body.addEventListener('scroll', function () { scroll[scr + t] = body.scrollTop; });
    var p = el('div', 'dmx-panel', [
      el('div', 'dmx-tabs', tabs.map(function (x) {
        return el('button', x[0] === t ? 'on' : '', [x[1], x[2] != null ? el('span', x[3] ? 'tb-badge' : 'n', String(x[2])) : null], { onclick: function () { tab[scr] = x[0]; refresh(true); } });
      })), body]);
    p.setAttribute('data-scr', scr);
    setTimeout(function () { body.scrollTop = scroll[scr + t] || 0; }, 0);
    return p;
  }
  function on() { return document.documentElement.getAttribute('data-skin') === 'd'; }
  /* 편집 버튼 단축키 (2026-12-10 사용자 펜 표시: "단축키 1번처럼 바꿔줘" — PC 화면 시안 편집 칸)
     1 마킹 추가 · 2 덮개(장비: 장비 고르기) · 3 범위 · 4 선 · 5 전경 · Z 취소 (2026-12-11 버튼 순서대로). 누르면 그 버튼을 누른 것과 같다 */
  // 2026-12-21: 키는 사용자가 바꿀 수 있음 (hotkeys.js, 설정 > 단축키). 기본 1 마킹 추가 · 2 덮개 · 3 범위 · 4 선 · 5 전경 · 6 난간 높이 · Z 취소
  var HK = DM.hotkeys;
  function edBtns(bar) { // [[키, 버튼]…]
    var out = [];
    HK.tabIds(drawTab()).forEach(function (id) { HK.sels(id).forEach(function (s) { var b = bar.querySelector(s.replace(/^\.planbar /, '')); if (b) out.push([HK.nice(HK.label(id)), b]); }); });
    return out;
  }
  function decorate(bar) {
    edBtns(bar).forEach(function (k) {
      var b = k[1];
      if (PC) {
        if (k[0]) b.setAttribute('data-key', k[0]); else b.removeAttribute('data-key');
        var tt = (b.getAttribute('title') || '').replace(/( · )?단축키 \S+$/, '');
        b.setAttribute('title', k[0] ? (tt ? tt + ' · ' : '') + '단축키 ' + k[0] : tt);
      }
      // 아이콘과 겹치는 글머리 기호(↶ · +)만 뗀다 (글은 앱 그대로)
      b.childNodes.forEach(function (n) { if (n.nodeType === 3) n.nodeValue = n.nodeValue.replace(/^\s*(↶|\+)\s*/, ''); });
    });
    if (PC && screen() && !bar.querySelector('.dmx-edhead') && bar.querySelector('.tb-add')) bar.appendChild(el('div', 'dmx-edhead', [el('span', null, '편집'), el('span', null, '단축키')]));
  }
  /* ---------- 편집 창이 열린 채로 다른 마킹 누르기 (2026-12-10 사용자: "변경사항 없으면 다른 마킹 바로 볼 수 있게 / 변경사항 있는 경우엔 저장 경고창") ----------
     앱은 옆 편집 창이 떠 있으면 도면 탭을 막고 '입력창을 저장하거나 닫은 뒤 누르세요' 안내만 띄운다(plan.js·equipplan.js g.lock).
     시안 D: 그 탭이 다른 마킹 위였으면 → 고친 게 없으면 지금 창을 닫고 그 마킹 편집 창을 바로 연다.
     고친 게 있으면 [저장하고 열기 / 저장 안 함 / 취소] 를 묻는다. 저장은 창의 [저장] 버튼을 그대로 누른다(앱 저장 그대로).
     '고친 것' = 창을 연 직후와 지금의 입력칸 값·체크·눌린 선택 버튼·사진 수 비교. 앱 코드는 안 바꿈. */
  var edCur = null, tapMk = null, quietLock = 0;
  function formSnap(back) {
    var b = back.querySelector('.sheet-body'); if (!b) return '';
    return [].map.call(b.querySelectorAll('input,select,textarea'), function (x) { return x.type === 'checkbox' || x.type === 'radio' ? (x.checked ? 1 : 0) : x.value; }).join('\u0001')
      + '|' + [].map.call(b.querySelectorAll('button'), function (x) { return x.className + ':' + (x.getAttribute('aria-pressed') || '') + ':' + x.textContent; }).join('\u0001') // 글자 없는 색 버튼도 구분되게 전부
      + '|' + b.querySelectorAll('img').length;
  }
  /* ---------- 마킹 색 고르기 (2026-12-10 사용자: "마킹 색 자동을 기본값으로 두고 선택도 가능하게 / 범례에 등록된 색상들로") ----------
     도면 범례가 있으면 앱이 이미 [자동 + 범례 색]을 보여준다(그대로). 도면 범례가 없으면 앱은 [자동]만 → 기본 범례 6색(LG6)을 붙인다.
     고른 색은 앱 편집 창의 값(d.markColor)에 넣어 [저장]·[저장 안 함]이 그대로 통한다: 앱의 [자동] 칩을 눌러 다시 그리게 하고, 그리기 시작(DM.refreshType)에 색을 넣는다. */
  var wantMark = null;
  function planLg() { return (S.project && S.project.settings.planLegend) || []; }
  /* 기본 범례 6색 (2026-12-10 사용자: "구조체 비구조체 / 습식 철근노출 / 기타 보수 — 빨간색 연두색 / 파란색 선홍색 / 주황색 검은색").
     도면 범례가 없는 현장에서만. 자동도 이 6색으로 정한다(순서는 앱 DM.autoLegend 와 같게):
     보수 → 철근노출·박리·박락 → 누수·백태(누수여부 포함) → 마감재 = 기타 → 균열은 비구조요소면 비구조체, 아니면 구조체 → 그 밖 = 기타 */
  var LG6 = [{ key: '구조체', hex: '#FF2A2A', aci: 1 }, { key: '비구조체', hex: '#7CDB1A', aci: 80 }, { key: '습식', hex: '#1E5BFF', aci: 5 },
    { key: '철근노출', hex: '#FF1F8F', aci: 220 }, { key: '기타', hex: '#FF7A00', aci: 30 }, { key: '보수', hex: '#000000', aci: 7 }];
  function key6(d) {
    var st = String(d.progress || ''), lk = String(d.leak || '').trim(), s = [d.typeShape, d.defectType, d.defectSub, d.customType].join('').replace(/\s+/g, '');
    if (/보수/.test(st)) return '보수';
    if (/철근|박리|박락/.test(s)) return '철근노출';
    if (/누수|백태/.test(s) || lk === '흔적있음' || lk === '진행중') return '습식';
    if (/마감재/.test(s)) return '기타';
    if (/균열/.test(s)) return d.member === '비구조요소' || /비구조/.test(s) ? '비구조체' : '구조체';
    return '기타';
  }
  function use6() { return on() && !planLg().length; }
  if (!DM.legendKeyFor.__dmx) {
    var lkf = DM.legendKeyFor, lgf = DM.legendFor;
    DM.legendKeyFor = function (d) { return use6() ? key6(d) : lkf.apply(this, arguments); };
    DM.legendKeyFor.__dmx = 1;
    DM.legendFor = function (d) {
      if (!use6()) return lgf.apply(this, arguments);
      var k = key6(d), l = LG6.filter(function (x) { return x.key === k; })[0], k0 = lkf(d), o = DM.LEGEND.filter(function (x) { return x.key === k0; })[0] || DM.LEGEND[0];
      return { key: l.key, hex: l.hex, aci: l.aci, layer: o.layer }; // DXF 레이어 이름은 앱 그대로
    };
  }
  function baseLg(h) { h = String(h || '').toUpperCase(); return LG6.filter(function (l) { return l.hex === h; })[0]; }
  function cssHex(v) { var m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(v || ''); return m ? '#' + [1, 2, 3].map(function (i) { return ('0' + (+m[i]).toString(16)).slice(-2); }).join('').toUpperCase() : String(v || '').toUpperCase(); }
  if (DM.refreshType && !DM.refreshType.__dmx) {
    var rt = DM.refreshType;
    DM.refreshType = function (d) { if (wantMark != null && d) { d.markColor = wantMark; wantMark = null; } return rt.apply(this, arguments); };
    DM.refreshType.__dmx = 1;
    var mn = DM.markColorName; // 고른 기본 범례색은 색 번호 대신 이름으로
    DM.markColorName = function (d) { var b = on() && d && d.markColor && !planLg().length && baseLg(d.markColor); return b ? b.key : mn.apply(this, arguments); };
  }
  function markPick(back) {
    var t = back.querySelector('.sheet-head b'), row = back.querySelector('.mc-row');
    if (!on() || !row || row.__dmx || !t || t.textContent !== '결함 편집' || planLg().length) return;
    row.__dmx = 1;
    var box = row.querySelector('.mc-chips'), auto = box && box.querySelector('.mc-chip'); if (!auto) return;
    var now = box.querySelectorAll('.mc-chip')[1], cur = now ? cssHex(now.querySelector('.mc-dot').style.backgroundColor) : ''; // 앱이 붙인 '(지금 색)'
    if (now && baseLg(cur)) now.remove();
    LG6.forEach(function (l) {
      var sel = cur === l.hex.toUpperCase();
      box.appendChild(el('button', 'mc-chip' + (sel ? ' on' : ''), [el('span', 'mc-dot', null, { style: 'background:' + l.hex }), l.key], { type: 'button', 'aria-pressed': sel ? 'true' : 'false', onclick: function () {
        var sb = back.querySelector('.sheet-body'), top = sb.scrollTop;
        wantMark = l.hex; try { auto.click(); } finally { wantMark = null; }
        markPick(back); sb.scrollTop = top;
      } }));
    });
    var note = row.querySelector('.sub'); if (note) note.textContent = '자동: 결함 내용에 맞는 색으로 정해집니다. 다른 색을 누르면 그 색으로 고정됩니다.';
  }
  function watchMark(n) {
    if (n.nodeType !== 1 || !n.matches('.sheet-back') || n.__dmxM) return;
    var t = n.querySelector('.sheet-head b'); if (!t || t.textContent !== '결함 편집') return;
    n.__dmxM = 1; markPick(n);
    new MutationObserver(function () { markPick(n); }).observe(n.querySelector('.sheet-body'), { childList: true, subtree: true }); // 앱이 칸을 다시 그릴 때마다
  }
  new MutationObserver(function (ms) { ms.forEach(function (m) { [].forEach.call(m.addedNodes, watchMark); }); }).observe(document.body, { childList: true });

  // 도면 왼쪽 아래 '장비조사 범례': [장비 목록]에서 체크한 장비 + 이 현장에서 쓴 장비 모두 (사용자: "왼쪽 아래 범례도 선택한 장비들 다 나와야지"). 앱은 쓴 장비만 나옴
  function eqLegend() {
    var b = on() && S.project && document.querySelector('.plan-view .eq-legend'); if (!b || b.__dmx) return;
    b.__dmx = 1;
    var conf = DM.equipConf(S.project).list, used = {};
    S.equips.forEach(function (e) { (e.codes || []).forEach(function (c) { used[c] = 1; }); });
    var list = conf.filter(function (q) { return q.checked || used[q.code]; });
    Object.keys(used).forEach(function (c) { if (!conf.some(function (q) { return q.code === c; })) list.push({ code: c, name: (DM.equipItemName && DM.equipItemName(c)) || '(목록에 없음)' }); });
    [].slice.call(b.children, 1).forEach(function (x) { x.remove(); });
    list.forEach(function (q) { b.appendChild(el('div', null, [el('span', 'eq-code-tag', q.code), ' ' + q.name])); });
  }
  /* ---------- 보기: 전체 | 결함 | 전경 | 덮개 (2026-12-11 사용자: "출력 말고 프로그램에서 전경 마킹만, 덮개 마킹만 확인할 수 있는 기능도") ----------
     결함위치도 도면 아래쪽 버튼. 화면에서만 가리고(html[data-mkv], skin-d.css) 자료·출력은 그대로. 가린 마킹은 눌리지도 않는다.
     가려진 종류를 새로 찍거나 결함표에서 고르면 [전체]로 돌아오고, 다른 화면에 다녀와도 [전체]부터 */
  var MV = 'all', MV_NAME = [['all', '전체'], ['d', '결함'], ['v', '전경'], ['c', '덮개']];
  function setMv(k) { MV = k; viewBar(); }
  function needMk(k) { if (MV !== 'all' && MV !== k) setMv('all'); }
  var lastTab = null;
  function viewBar() {
    var tab = DM.activeTab && DM.activeTab(); if (tab !== lastTab) { lastTab = tab; once('.tb-add'); } // 켜 둔 채 다른 화면에 다녀오면 꺼진 상태로
    var plan = on() && S.project && screen() === 'plan'; if (!plan) MV = 'all';
    var root = document.documentElement, v = plan && document.querySelector('.plan-view'), old = document.querySelector('.dmx-mkv');
    var want = MV === 'all' ? '' : MV; if ((root.getAttribute('data-mkv') || '') !== want) root.setAttribute('data-mkv', want);
    var p = plan && S.project.plans && S.project.plans[S.project.activeFloor];
    if (!v || !p) { if (old) old.remove(); return; }
    var n = { d: floorRows().filter(function (d) { return typeof d.x === 'number' && typeof d.y === 'number'; }).length, v: (p.views || []).length, c: (p.covers || []).length };
    var key = MV + '/' + n.d + '/' + n.v + '/' + n.c;
    if (old && old.parentNode === v && old.getAttribute('data-key') === key) return;
    if (old) old.remove();
    var bar = el('div', 'dmx-mkv', MV_NAME.map(function (x) {
      return el('button', x[0] === MV ? 'on' : '', [x[1], x[0] === 'all' ? null : el('span', 'n', String(n[x[0]]))], { type: 'button', 'aria-pressed': x[0] === MV ? 'true' : 'false', title: x[0] === 'all' ? '마킹 모두 보기' : x[1] + ' 마킹만 보기', onclick: function () {
        var k = x[0], c = edOpen();
        if (c && c.kind === 'd' && k !== 'all' && k !== 'd') leaveEd(function () { setMv(k); }, '저장하고 보기'); else setMv(k);
      } });
    }), { role: 'group', 'aria-label': '볼 마킹 고르기', 'data-key': key });
    ['pointerdown', 'pointerup', 'dblclick'].forEach(function (t) { bar.addEventListener(t, function (e) { e.stopPropagation(); }); }); // 도면 누르기로 안 들어가게
    v.appendChild(bar);
  }
  document.addEventListener('click', function (e) {
    if (MV === 'all' || !e.target.closest) return;
    if (e.target.closest('.tb-add, .tb-area, .tb-line')) needMk('d');
    else if (e.target.closest('.tb-view')) needMk('v');
    else if (e.target.closest('.tb-cover')) needMk('c');
    else { var m = e.target.closest('.more-item'); if (m && /경로/.test(m.textContent)) needMk('d'); }
  }, true);

  /* 전경 이름 (2026-12-11 사용자: "전경1~100 이렇게 말고 기계실 전기실 이런식으로 입력 가능하게")
     - 찍으면 열리는 전경 창 맨 위 [이름] 칸. project.plans[층].views[].name 에 저장, 비우면 '전경1'(앱의 '전1?' → '전경1').
     - 앱의 '?' 는 사진이 아직 없다는 표시 — 글자에서는 떼고 마우스를 올리면 나오는 '(사진 없음)' 은 그대로.
     - 이름 길이에 맞춰 화살표 점과 겹치지 않게 글자를 바깥으로 민다 */
  /* 한 번 쓰면 꺼지는 기능 (2026-12-11 사용자: "눌러두면 계속 유지되는거 말고 사용할때마다 누르는 방식으로 … 마킹 한번찍고 다음거 찍으려면 다시 마킹추가 눌러야되는걸로")
     마킹 추가·범위 마킹·전경·덮개·(장비위치도)마킹 추가: 실제로 하나 찍힌 순간 앱의 켜진 버튼을 눌러 끈다. 못 찍었으면(너무 작게 그림, 장비 고르기에서 닫기) 켜진 채 */
  function once(sel) {
    if (!on() || !screen()) return;
    [].forEach.call(document.querySelectorAll(sel), function (b) { if (b.classList.contains('on')) b.click(); });
  }
  function grew(floor, key, list) { var p = S.project.plans && S.project.plans[floor]; return ((list || []).length) > ((p && p[key]) || []).length; }
  var setCovers0 = S.setCovers;
  S.setCovers = function (floor, list) { var g = grew(floor, 'covers', list), r = setCovers0.call(this, floor, list); if (g) once('.tb-cover'); return r; };
  var vwPend = null;
  function vwFind(id) { return id && S.project && DM.views.find(id); }
  function vwText(w) { return DM.views.name(w); }
  var setViews0 = S.setViews;
  S.setViews = function (floor, list) { // 이름도 방향·메모와 한 번에 저장(실행 취소 한 번)
    var p = vwPend;
    if (p && list && list.some(function (w) { return w.id === p.id; })) { vwPend = null; list = list.map(function (w) { return w.id === p.id ? Object.assign({}, w, { name: p.name }) : w; }); }
    var g = grew(floor, 'views', list), r = setViews0.call(this, floor, list); if (g) once('.tb-view'); return r;
  };
  function viewNames() {
    if (!on()) return;
    [].forEach.call(document.querySelectorAll('.plan-view .vw'), function (v) {
      var b = v.querySelector('.vw-lb'); if (!b || b.__dmx) return; b.__dmx = 1;
      var w = vwFind(v.getAttribute('data-id')), n = w ? vwText(w) : '전경';
      b.textContent = n; if (w) v.title = v.title.replace(/^전경-\d+/, function () { return n; });
      var re = /\*\s*(-?[\d.]+(?:e-?\d+)?)/, x = re.exec(b.style.left), y = re.exec(b.style.top); if (!x || !y) return;
      var r0 = Math.hypot(+x[1], +y[1]) || 1, ux = +x[1] / r0, uy = +y[1] / r0, half = 0;
      n.split('').forEach(function (c) { half += c.charCodeAt(0) > 255 ? 0.21 : 0.13; });
      var r = Math.max(r0, Math.min((half + 0.32) / Math.max(Math.abs(ux), 0.001), 0.53 / Math.max(Math.abs(uy), 0.001)));
      b.style.left = 'calc(var(--D) * ' + (ux * r).toFixed(3) + ')'; b.style.top = 'calc(var(--D) * ' + (uy * r).toFixed(3) + ')';
    });
  }
  function viewSheet(back) { // 전경 창: 제목·동그라미 글자를 이름으로, 맨 위에 [이름] 칸
    var head = back.querySelector('.sheet-head b'), no = /^전경-(\d+)/.exec(head.textContent); if (!on() || !no) return;
    var w = DM.views.all().find(function (x) { return x.no === +no[1]; }); if (!w) return;
    var isNew = /새 전경/.test(head.textContent), val = w.name || '', inp, body = back.querySelector('.sheet-body'), save = back.querySelector('.sheet-foot .btn.primary');
    head.textContent = vwText(w) + (isNew ? ' (새 전경)' : '');
    function fill() { // 방향을 돌리거나 사진을 넣으면 앱이 창 안을 다시 그린다
      var rh = body.querySelector('.row-head'); if (!rh || body.querySelector('.dmx-vwn')) return;
      var b = rh.querySelector('.badge'), t = rh.querySelector('b');
      if (b) { b.textContent = vwText(w); b.classList.add('dmx-vwb'); }
      if (t) t.textContent = w.floor;
      inp = el('input', 'inp', null, { type: 'text', value: val, maxlength: '30', placeholder: '예: 기계실, 전기실 (비우면 전경' + w.no + ')' });
      inp.addEventListener('input', function () { val = inp.value; });
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save.click(); } });
      rh.parentNode.insertBefore(el('label', 'fld full dmx-vwn', [el('span', '', '이름'), inp]), rh.nextSibling);
    }
    fill(); new MutationObserver(fill).observe(body, { childList: true, subtree: true });
    if (isNew && inp) inp.focus();
    back.addEventListener('click', function (e) {
      if (e.defaultPrevented || !save.contains(e.target)) return;
      var name = val.trim(); if (name === (w.name || '')) return;
      vwPend = { id: w.id, name: name };
      setTimeout(function () { if (!vwPend || vwPend.id !== w.id) return; if (vwFind(w.id)) DM.ui.guard(function () { return DM.views.update(w.floor, w.id, {}); })(); vwPend = null; }, 0); // 이름만 고쳤을 때
    }, true);
  }
  new MutationObserver(function (ms) { ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) {
    if (n.nodeType !== 1 || !n.matches('.sheet-back') || !on()) return;
    if (n.querySelector('.vw-dir')) { viewSheet(n); return; }
    var cp = /^덮개 위치/.test((n.querySelector('.sheet-head b') || {}).textContent || '') && n.querySelector('.sheet-body p');
    if (cp) cp.textContent = cp.textContent.replace('위치나 크기를 바꾸려면 지우고', '끌면 자리가 옮겨집니다. 크기를 바꾸려면 지우고');
    var q = n.querySelector('p.msg'), k = q && /^전경-(\d+)/.exec(q.textContent), w = k && DM.views.all().find(function (x) { return x.no === +k[1]; });
    if (w) q.textContent = q.textContent.replace(/^전경-\d+/, function () { return "'" + vwText(w) + "'"; });
  }); }); }).observe(document.body, { childList: true });
  function codeFirst(back) { // 등록 칸: 약칭 → 이름 순서
    var r = back.querySelector('.eq-add'), i = r && r.querySelectorAll('input'); if (!on() || !r || r.__dmx || i.length !== 2) return;
    r.__dmx = 1; r.insertBefore(i[1], i[0]); i[1].placeholder = '약칭 (예: CM)'; i[0].placeholder = '장비 이름 (예: 코어 채취)';
  }
  new MutationObserver(function (ms) { ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) {
    if (n.nodeType !== 1 || !n.matches('.sheet-back') || !n.querySelector('.eq-add')) return;
    codeFirst(n); new MutationObserver(function () { codeFirst(n); }).observe(n.querySelector('.sheet-body'), { childList: true, subtree: true });
  }); }); }).observe(document.body, { childList: true });
  function track(kind, id, back) {
    watchMark(back); if (kind === 'd') needMk('d');
    var c = edCur = { kind: kind, id: id, back: back, snap: formSnap(back) };
    back.__dmxT = 1;
    setTimeout(function () { if (edCur === c && c.back.isConnected && !c.touched) c.snap = formSnap(c.back); }, 600); // 사진 등 늦게 그려지는 것까지
    syncSel(); dock(back);
    back.addEventListener('input', function () { c.touched = true; }, true);
    back.addEventListener('click', function () { c.touched = true; }, true);
  }
  function wrapOpen(name, kind) {
    var f = DM[name]; if (!f || f.__dmx) return;
    var w = function (id, remote, preset) {
      var before = document.querySelectorAll('.sheet-back').length, r = f.apply(this, arguments);
      var backs = document.querySelectorAll('.sheet-back'), back = backs.length > before ? backs[backs.length - 1] : null;
      if (back && !remote && !preset) { // 새 마킹 단계 입력(preset) 창은 앱 그대로 (닫으면 행을 지울지 묻는 창이라)
        track(kind, id, back);
      }
      return r;
    };
    w.__dmx = 1; DM[name] = w;
  }
  wrapOpen('openDefectEditor', 'd'); wrapOpen('openEquipEditor', 'e');
  if (DM.ui && DM.ui.lockedTap && !DM.ui.lockedTap.__dmx) {
    var lt = DM.ui.lockedTap;
    DM.ui.lockedTap = function () { if (Date.now() < quietLock) return; return lt.apply(this, arguments); };
    DM.ui.lockedTap.__dmx = 1;
  }
  /* 마킹을 누르면 도면이 옆으로 밀리지 않게 (2026-12-10 사용자: "이동 없이 선택만 되게 해줘")
     앱(plan.js ui.onSideSheet)은 옆 창 가까이(48px)의 마킹을 누르면 도면을 민다. 시안 D 는 창이 도구 칸 자리에 떠서 도면을 안 가리므로 건너뜀.
     창이 도면을 실제로 덮는 화면이면 앱 그대로 민다. */
  if (DM.ui && DM.ui.onSideSheet && !DM.ui.onSideSheet.__dmx) {
    var oss = DM.ui.onSideSheet;
    DM.ui.onSideSheet = function (box) {
      var pv = document.querySelector('.plan-view');
      if (on() && pv && box) {
        var a = pv.getBoundingClientRect(), b = box.getBoundingClientRect();
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) < 8) return;
      }
      return oss.apply(this, arguments);
    };
    DM.ui.onSideSheet.__dmx = 1;
  }
  /* 편집 창에 열린 마킹 강조 (2026-12-10 사용자: "도면 위 3번 마킹이 강조되게 표시해줘") — 창이 열려 있는 동안만, 화면에서만(출력물은 앱이 따로 그림).
     도면이 다시 그려지거나 확대·축소돼도 유지되게 창이 열린 동안 0.2초마다 맞춘다. --dmxh = 화면에서 최소 4px 이 되는 테두리 두께 */
  var selTimer = 0;
  function syncSel() {
    var c = on() && screen() ? edOpen() : null, sel = c && (c.kind === 'd' ? '.mk' : '.eq') + '[data-id="' + c.id + '"]';
    var m = sel && document.querySelector('.plan-view ' + sel);
    [].forEach.call(document.querySelectorAll('.dmx-sel'), function (x) {
      if (x === m) return;
      x.classList.remove('dmx-sel'); var h = x.querySelector('.dmx-eqh'); if (h) h.remove();
    });
    if (m) {
      if (!m.classList.contains('dmx-sel')) m.classList.add('dmx-sel');
      if (c.kind === 'd') {
        hlSize(m);
      } else {
        var bx = m.querySelector('.eq-box'), w = bx && +bx.getAttribute('width'), ez = w ? bx.getBoundingClientRect().width / w : 1, h = m.querySelector('.dmx-eqh');
        if (bx) {
          if (!h) { h = bx.cloneNode(false); h.setAttribute('class', 'dmx-eqh'); m.insertBefore(h, m.firstChild); }
          ['x', 'y', 'width', 'height'].forEach(function (k) { if (h.getAttribute(k) !== bx.getAttribute(k)) h.setAttribute(k, bx.getAttribute(k)); });
          h.style.strokeWidth = (10 / (ez || 1)).toFixed(1) + 'px'; // 절반은 박스 뒤로 가려짐
          m.style.setProperty('--mc', bx.getAttribute('stroke'));
        }
      }
    }
    // 함께 쓰는 묶음의 다른 마킹도 같이 강조 (rebar.js)
    var mt = c && c.kind === 'e' && c.back.__dm && c.back.__dm.mates ? c.back.__dm.mates() : [];
    [].forEach.call(document.querySelectorAll('.plan-view .eq'), function (x) { x.classList.toggle('dmx-mate', x !== m && mt.indexOf(x.getAttribute('data-id')) >= 0); });
    strip();
    if (c && !selTimer) selTimer = setInterval(syncSel, 200);
    if (!c && selTimer) { clearInterval(selTimer); selTimer = 0; }
  }
  /* 도면 아래 결함 줄 (2026-12-11 사용자 펜 4번: "결함조사지의 결함 내용 행을 가져와서 하단에 띄우면 돼. … 폭 0.3을 누를 경우 균열 폭을 수정하는 편집창이 우측에 바로")
     창이 열린 결함의 한 줄. 칸을 누르면 오른쪽 창이 그 칸만 고치는 창으로(sheet.js setMode). 고치는 동안 값도 바로 바뀜. 폰 세로는 창 안에 나옴 */
  var STRIP_L = { width: '폭', progress: '진행', leak: '누수', cause: '원인', typeShape: '유형', origNo: '기존No' };
  var STRIP_W = { no: 0.75, origNo: 0.9, floor: 0.7, location: 0.8, gridCol: 0.95, member: 1.1, typeShape: 1.9, width: 0.75, length: 1.05, qty: 0.65, progress: 1.2, leak: 1.2, cause: 1.9, remark: 1.1 };
  function strip() {
    var c = on() && screen() === 'plan' && !narrow() ? edOpen() : null, m = c && c.kind === 'd' && c.back.__dm;
    var v = m && document.querySelector('.plan-view'), old = document.querySelector('.dmx-strip');
    if (!v) { if (old) { old.parentNode.classList.remove('dmx-hasst'); old.remove(); } return; }
    var cells = DM.defectCells(m.row).filter(function (x) { return x.edit !== 'view'; }), two = v.clientWidth < 560; // 좁으면 두 줄로 (스크롤 없이 다 보이게)
    var key = (two ? '2' : '1') + m.id + '|' + m.mode() + '|' + hex(m.row) + '|' + JSON.stringify(cells);
    if (old && old.parentNode === v && old.__key === key) return;
    if (old) old.remove();
    var kids = cells.map(function (x) {
      if (x.key === 'no') return el('div', 'c no', [el('span', '', 'No'), el('b', '', x.text, { style: 'color:' + hex(m.row) })]);
      return el('button', 'c k-' + x.key + (x.edit === m.mode() ? ' on' : ''), [el('span', '', STRIP_L[x.key] || x.label), el('b', '', x.text || '-')], { type: 'button', title: x.label + (x.text ? ': ' + x.text : '') + ' (눌러서 수정)', onclick: function () { m.setMode(x.edit); } });
    });
    var h = two ? Math.ceil(cells.length / 2) : cells.length;
    var bar = el('div', 'dmx-strip' + (two ? ' two' : ''), [[0, h], [h, cells.length]].filter(function (r) { return r[1] > r[0]; }).map(function (r) {
      return el('div', 'r', kids.slice(r[0], r[1]), { style: 'grid-template-columns:' + cells.slice(r[0], r[1]).map(function (x) { return 'minmax(0,' + (STRIP_W[x.key] || 1) + 'fr)'; }).join(' ') });
    }), { role: 'group', 'aria-label': 'No.' + m.row.no + ' 결함 줄' });
    bar.__key = key;
    ['pointerdown', 'pointerup', 'dblclick'].forEach(function (t) { bar.addEventListener(t, function (e) { e.stopPropagation(); }); });
    v.appendChild(bar); v.style.setProperty('--sth', bar.offsetHeight + 'px'); v.classList.add('dmx-hasst');
  }
  document.addEventListener('dm-editor', function (e) {
    var c = edOpen(); if (!c || c.back !== e.detail.back) return;
    if (e.detail.kind === 'id') { c.id = e.detail.id; syncSel(); return; } // 철근콘크리트: 창 안에서 다른 자리(마킹)로
    if (e.detail.kind === 'mode') { watchMark(c.back); c.snap = formSnap(c.back); }
    strip();
  });
  /* ---------- 휠 버튼 누른 채 끌기 = 화면 이동만 (2026-12-11 사용자: "휠버튼 홀딩으로 화면 움직일 때는 마킹 위를 클릭해도 위치 조정 안되게 해줘") ----------
     앱은 어느 버튼이든 똑같이 받아 마킹 위에서 누르면 마킹이 끌렸다. 휠 버튼은 여기서 받아 도면만 움직이고 앱에는 안 넘긴다
     (마킹·번호 원·전경·덮개·장비 박스 위에서도, 마킹 추가·범위 등이 켜져 있어도). 앱 뷰어 상태(v)는 그릴 때 넘어오는 것을 기억해 쓴다 */
  var pan = null, vwDraw = DM.views.draw, mkViewer = DM.planCore.makeViewer;
  DM.views.draw = function (v) { if (v && v.el) v.el.__dmxV = v; return vwDraw.apply(this, arguments); };
  DM.planCore.makeViewer = function () { var v = mkViewer.apply(this, arguments); if (v && v.el) v.el.__dmxV = v; return v; };
  function wheelAt(e) { return e.button === 1 && on() && e.target.closest ? e.target.closest('.plan-view') : null; } // 도면이 있는 탭 모두 (변형·채움벽 탭 포함, 2026-12-28)
  function panEnd() { if (pan) { pan.el.classList.remove('dmx-pan'); pan = null; } }
  document.addEventListener('pointerdown', function (e) {
    var el0 = wheelAt(e); if (!el0) return;
    e.preventDefault(); e.stopImmediatePropagation(); panEnd();
    if (!el0.__dmxV || !el0.__dmxV.ready) return;
    pan = { id: e.pointerId, el: el0, x: DM.planCore.cX(e), y: DM.planCore.cY(e) }; el0.classList.add('dmx-pan');
    try { el0.setPointerCapture(e.pointerId); } catch (_) { /* 캡처 없이 진행 */ }
  }, true);
  document.addEventListener('mousedown', function (e) { if (wheelAt(e)) e.preventDefault(); }, true); // 브라우저의 자동 스크롤 표시 막기
  window.addEventListener('pointermove', function (e) {
    if (!pan || e.pointerId !== pan.id) return;
    e.stopImmediatePropagation();
    if (!(e.buttons & 4)) { panEnd(); return; } // 창 밖에서 손을 뗀 경우
    var v = pan.el.__dmxV, x = DM.planCore.cX(e), y = DM.planCore.cY(e);
    v.tx += x - pan.x; v.ty += y - pan.y; pan.x = x; pan.y = y; DM.planCore.apply(v);
  }, true);
  ['pointerup', 'pointercancel'].forEach(function (t) { window.addEventListener(t, function (e) { if (pan && e.pointerId === pan.id) { e.stopImmediatePropagation(); panEnd(); } }, true); });
  /* ---------- 덮개 끌어서 옮기기 (2026-12-11 사용자: "덮개 마킹은 이동이 안돼?") ----------
     누름은 앱으로 그대로 흘려보내고(그냥 누르면 덮개 창), 조금이라도 끌기 시작하면 앱의 화면 이동을 떼고 덮개를 옮긴다.
     크기는 그대로, 도면 밖으로는 안 나감, 실행 취소 가능. 기능이 켜져 있거나(안내 띠 켜짐) 창이 열려 있으면 앱 그대로 */
  var cvMv = null;
  function cvBack() { if (cvMv && cvMv.on) { cvMv.n.style.left = cvMv.c.x * 100 + '%'; cvMv.n.style.top = cvMv.c.y * 100 + '%'; cvMv.n.classList.remove('dmx-cvmv'); cvMv.v.el.classList.remove('dmx-move'); } cvMv = null; }
  document.addEventListener('pointerdown', function (e) {
    if (cvMv) { cvBack(); return; } // 두 번째 손가락: 옮기기 그만
    var n = e.button === 0 && e.isPrimary && on() && screen() === 'plan' && e.target.closest && e.target.closest('.plan-view .cv[data-id]');
    if (!n || document.querySelector('.sheet-back') || document.querySelector('.plan-ov .plan-hint.on')) return;
    var fl = S.project.activeFloor, c = ((S.project.plans[fl] || {}).covers || []).filter(function (x) { return x.id === n.getAttribute('data-id'); })[0], v = n.closest('.plan-view').__dmxV;
    if (c && v && v.ready) cvMv = { id: e.pointerId, n: n, c: c, v: v, fl: fl, x: e.clientX, y: e.clientY, slop: e.pointerType === 'touch' ? DM.planCore.TAP_SLOP_TOUCH : DM.planCore.TAP_SLOP };
  }, true);
  window.addEventListener('pointermove', function (e) {
    var m = cvMv; if (!m || e.pointerId !== m.id) return;
    if (!m.on) {
      if (Math.hypot(DM.planCore.cX(e) - DM.planCore.cX({ clientX: m.x }), DM.planCore.cY(e) - DM.planCore.cY({ clientY: m.y })) <= m.slop) return;
      m.on = true; m.v.gesture = null; delete m.v.ptrs[e.pointerId]; m.n.classList.add('dmx-cvmv'); m.v.el.classList.add('dmx-move');
    }
    e.stopImmediatePropagation();
    var r = m.v.el.querySelector('.plan-img').getBoundingClientRect();
    m.nx = r4(Math.max(0, Math.min(Math.max(0, 1 - m.c.w), m.c.x + (e.clientX - m.x) / r.width)));
    m.ny = r4(Math.max(0, Math.min(Math.max(0, 1 - m.c.h), m.c.y + (e.clientY - m.y) / r.height)));
    m.n.style.left = m.nx * 100 + '%'; m.n.style.top = m.ny * 100 + '%';
  }, true);
  window.addEventListener('pointerup', function (e) {
    var m = cvMv; if (!m || e.pointerId !== m.id) return;
    if (!m.on) { cvMv = null; return; }
    e.stopImmediatePropagation(); cvMv = null; m.n.classList.remove('dmx-cvmv'); m.v.el.classList.remove('dmx-move');
    if (m.nx === m.c.x && m.ny === m.c.y) return;
    DM.ui.guard(function () { return S.setCovers(m.fl, S.project.plans[m.fl].covers.map(function (x) { return x.id === m.c.id ? Object.assign({}, x, { x: m.nx, y: m.ny }) : x; })); })();
  }, true);
  window.addEventListener('pointercancel', function (e) { if (cvMv && e.pointerId === cvMv.id) cvBack(); }, true);
  /* 뒤로가기(안드로이드)·Esc 로 편집 창을 닫을 때: 고친 게 있으면 '저장 확인' (앱은 묻지 않고 닫았다) */
  var dnT = null; document.addEventListener('pointerdown', function (e) { dnT = e.target; }, true);
  var ctl = DM.ui.closeTopLayer;
  DM.ui.closeTopLayer = function () {
    var p = document.querySelector('.dmx-pop.open'); if (p) { p.classList.remove('open'); return true; }
    var c = onlyEd() && !document.querySelector('.lightbox') && edOpen();
    if (c && stepBack(c)) return true;
    if (c && edDirty(c)) { leaveEd(null, '저장하고 닫기'); return true; }
    return ctl.apply(this, arguments);
  };
  /* [내용 수정]·한 칸 수정에서 ESC·뒤로가기(안드로이드) = 닫지 않고 결함 내용(보기)으로 한 단계 뒤로 (2026-12-11 사용자). 고친 게 있으면 '저장 확인' */
  function stepBack(c) {
    var m = c.back.__dm; if (!m || !m.canBack()) return false;
    if (!edDirty(c)) { m.setMode('view'); return true; }
    if (c.kind === 'e') { leaveEd(function () { if (S.equips.some(function (x) { return x.id === c.id; })) DM.openEquipEditor(c.id); }, '저장하고 뒤로'); return true; }
    leaveEd(function () { if (screen() === 'plan' && floorRows().some(function (d) { return d.id === c.id; })) DM.openDefectEditor(c.id); }, '저장하고 뒤로');
    return true;
  }
  function edOpen() { return edCur && edCur.back.isConnected ? edCur : null; }
  /* 편집 창이 열린 채로 다른 행동 (2026-12-10 사용자: "변경사항이 없는 경우 그냥 다른 행동 다 되게 / 도면 빈 곳 단발성 클릭이면 상세 창이 꺼지게")
     고친 게 없으면 창을 닫고 그 행동을 바로 한다: 다른 마킹 · 아래(옆) 메뉴 탭 · [좌우] · 편집 단축키 · Ctrl+Z · 전경·덮개 누르기.
     도면 빈 곳을 짧게 한 번 누르면 창만 닫는다(누른 채 끌면 도면 이동, 두 손가락은 확대 — 그대로). 고친 게 있으면 모두 '저장 확인'. */
  var TAP_MS = 500;
  document.addEventListener('pointerdown', function (e) {
    tapMk = null;
    var c = edOpen(), q = e.target.closest ? e.target : null;
    if (!c || !q || !on() || !screen() || !e.isPrimary || e.button > 0) return;
    if (!q.closest('.plan-view') || q.closest('.zoom-ctl, .plan-ov, button, .sheet-back, .dmx-strip')) return;
    var m = q.closest(c.kind === 'd' ? '.mk[data-id]' : '.eq[data-id]'), o = m ? null : q.closest('.vw[data-id]:not(.pv), .cv[data-id], .rl[data-id]');
    tapMk = { id: m && m.getAttribute('data-id'), other: o && (o.classList.contains('cv') ? '.cv' : o.classList.contains('rl') ? '.rl' : '.vw') + '[data-id="' + o.getAttribute('data-id') + '"]', x: e.clientX, y: e.clientY, pid: e.pointerId, at: Date.now() };
  }, true);
  window.addEventListener('pointermove', function (e) { if (tapMk && e.pointerId === tapMk.pid && Math.hypot(e.clientX - tapMk.x, e.clientY - tapMk.y) > 8) tapMk = null; }, true);
  window.addEventListener('pointerup', function (e) {
    var t = tapMk; tapMk = null;
    if (!t || e.pointerId !== t.pid || Math.hypot(e.clientX - t.x, e.clientY - t.y) > 8) return;
    var c = edOpen(); if (!c) return;
    quietLock = Date.now() + 400; // 앱의 '닫은 뒤 누르세요' 안내 대신
    if (t.id) { if (t.id !== c.id) setTimeout(function () { switchTo(c.kind, t.id); }, 0); return; }
    if (Date.now() - t.at > TAP_MS) return; // 오래 누르고 있던 것은 '짧게 한 번'이 아님
    setTimeout(function () { leaveEd(t.other ? function () { tapOn(t.other); } : null, t.other ? '저장하고 열기' : '저장하고 닫기'); }, 0);
  }, true);
  // 전경 사진·덮개: 창을 닫은 뒤 그것을 누른 것과 같게 (앱이 하던 일 그대로)
  function tapOn(sel) {
    var n = document.querySelector('.plan-view ' + sel); if (!n) return;
    var r = n.getBoundingClientRect(), o = { bubbles: true, cancelable: true, composed: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, isPrimary: true, pointerType: 'mouse', button: 0 };
    n.dispatchEvent(new PointerEvent('pointerdown', o)); n.dispatchEvent(new PointerEvent('pointerup', o));
  }
  // 메뉴 탭·[좌우]: 고친 게 없으면 창만 먼저 닫고 누름은 그대로 흘려보낸다
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.nav-btn, .dmx-hand:not(.dmx-guide)'), c = b && on() && (screen() || inList()) && edOpen();
    if (!c) return;
    if (!edDirty(c)) { closeBack(c.back); return; }
    e.preventDefault(); e.stopPropagation();
    var name = b.getAttribute('aria-label');
    leaveEd(function () { // 저장하면 메뉴가 다시 그려질 수 있어 이름으로 다시 찾는다
      var n = b.isConnected ? b : [].slice.call(document.querySelectorAll('.nav-btn, .dmx-hand')).filter(function (x) { return x.getAttribute('aria-label') === name; })[0];
      if (n) n.click();
    }, '저장하고 이동');
  }, true);
  function closeBack(back) { var x = back.querySelector('.sheet-head .btn'); if (x) x.click(); else back.remove(); }
  function edDirty(c) { var m = c.back.__dm; if (m && m.own) return m.dirty(); return (m && m.dirty()) || (!(m && m.mode() === 'view') && formSnap(c.back) !== c.snap); }
  // 열린 창이 편집 창 하나뿐인가 (그 위에 다른 창이 떠 있으면 단축키는 안 함)
  function onlyEd() { var b = document.querySelectorAll('.sheet-back'), c = edOpen(); return !b.length || (b.length === 1 && !!c && b[0] === c.back); }
  function saveBtn(c) { return [].slice.call(c.back.querySelectorAll('.sheet-foot .btn.primary')).pop(); }
  // 편집 창을 떠나 act 하기 (창이 없으면 바로, 고친 게 없으면 닫고 바로, 고친 게 있으면 묻기)
  function leaveEd(act, saveLabel) {
    var c = edOpen(), go = act || function () {};
    if (!c) { go(); return; }
    if (!edDirty(c)) { closeBack(c.back); go(); return; }
    var no = (c.kind === 'd' ? S.defects : S.equips).find(function (x) { return x.id === c.id; });
    var s = DM.ui.sheet('저장 확인', el('p', 'msg', 'No.' + (no ? no.no : '?') + ' 편집 창에 저장하지 않은 내용이 있습니다. 저장할까요?'), [
      el('button', 'btn', '취소', { onclick: function () { s.close(); } }),
      el('button', 'btn', '저장 안 함', { onclick: function () { s.close(); closeBack(c.back); go(); } }),
      el('button', 'btn primary grow', saveLabel || '저장하고 계속', { onclick: function () {
        s.close();
        var sv = saveBtn(c); if (!sv) return;
        c.back.__dmLeave = true; // 저장 뒤 보기 창으로 돌아오지 않게
        sv.click();
        var t0 = Date.now();
        (function wait() { // 앱 저장이 창을 닫고 저장을 마치면 다음 행동
          if (!c.back.isConnected) { setTimeout(function () { Promise.resolve(S._q).then(go, go); }, 50); return; }
          if (Date.now() - t0 < 4000) setTimeout(wait, 50);
        })();
      } })]);
  }
  function switchTo(kind, id, mode) {
    var c = edOpen(); if (c && c.id === id) { if (mode && c.back.__dm) c.back.__dm.setMode(mode); return; }
    if (c && kind === 'e' && c.back.__dm && c.back.__dm.goTo && c.back.__dm.goTo(id)) return; // 같은 부재의 다른 자리: 창은 그대로
    leaveEd(function () { if (kind === 'd') DM.openDefectEditor(id, null, null, mode); else DM.openEquipEditor(id); }, '저장하고 열기');
  }

  /* ---------- 덮개: 누른 채 끌어서 네모 (2026-12-10 사용자: "덮개 마킹 꼭짓점 클릭 클릭 방식 말고 홀딩 범위 선택으로 바꿔줘") ----------
     [덮개] 켜진 동안 도면을 누르면 앱의 '두 모서리 누르기' 대신 끄는 대로 네모가 보이고, 손을 떼면 그 네모로 덮개 저장.
     저장 모양·규칙은 앱(plan.js coverTap)과 같다: {id,x,y,w,h} 0~1 비율, 너무 얇으면 최소 두께(번호 원 지름 × 0.12),
     거의 안 끌고 떼면 작은 정사각형(번호 원 지름 × 0.6), S.setCovers(실행 취소 가능). 그린 덮개를 누르면 지우기 창은 그대로. */
  var COVER_MIN = 0.12, COVER_SQ = 0.6, cvDrag = null;
  function coverOn() { var b = document.querySelector('.planbar .tb-cover'); return !!(b && b.classList.contains('on')); }
  function coverColor() { var l = (S.project.settings.planLegend || []).find(function (x) { return /덮개/.test(x.label || ''); }); return l ? l.hex : '#FF0000'; }
  function r4(v) { return Math.round(v * 10000) / 10000; }
  function c01(v) { return Math.max(0, Math.min(1, v)); }
  document.addEventListener('pointerdown', function (e) {
    if (cvDrag) { endCover(null); return; } // 두 손가락(확대)이면 그리기 그만, 이번 손가락은 도면으로
    if (!on() || screen() !== 'plan' || !coverOn() || e.button > 0 || !e.isPrimary) return;
    var view = e.target.closest && e.target.closest('.plan-view');
    if (!view || e.target.closest('.cv, .zoom-ctl, .plan-ov, button, .mk')) return;
    var img = view.querySelector('.plan-img'), stage = view.querySelector('.plan-stage');
    if (!img || !stage) return;
    e.preventDefault(); e.stopPropagation();
    var box = el('div', 'dmx-cvdrag', null, { style: 'color:' + coverColor() });
    view.appendChild(box);
    cvDrag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, view: view, img: img, stage: stage, box: box };
    drawDrag();
  }, true);
  function drawDrag() {
    var d = cvDrag, vr = d.view.getBoundingClientRect();
    var z = pageZ(), l = (Math.min(d.x0, d.x1) - vr.left) / z, t = (Math.min(d.y0, d.y1) - vr.top) / z;
    d.box.style.cssText += ';left:' + l + 'px;top:' + t + 'px;width:' + Math.abs(d.x1 - d.x0) / z + 'px;height:' + Math.abs(d.y1 - d.y0) / z + 'px';
  }
  window.addEventListener('pointermove', function (e) {
    if (!cvDrag || e.pointerId !== cvDrag.id) return;
    e.preventDefault(); e.stopPropagation();
    cvDrag.x1 = e.clientX; cvDrag.y1 = e.clientY; drawDrag();
  }, true);
  window.addEventListener('pointerup', function (e) { if (cvDrag && e.pointerId === cvDrag.id) { e.preventDefault(); e.stopPropagation(); endCover(e); } }, true);
  window.addEventListener('pointercancel', function (e) { if (cvDrag && e.pointerId === cvDrag.id) endCover(null); }, true);
  function endCover(e) {
    var d = cvDrag; cvDrag = null; d.box.remove();
    if (!e) return;
    var r = d.img.getBoundingClientRect(); if (!r.width || !r.height) return;
    var W = d.img.offsetWidth || 1, H = d.img.offsetHeight || 1, D = parseFloat(getComputedStyle(d.stage).getPropertyValue('--D')) || 40;
    var ax = (d.x0 - r.left) / r.width, ay = (d.y0 - r.top) / r.height, bx = (d.x1 - r.left) / r.width, by = (d.y1 - r.top) / r.height, q;
    if (Math.hypot((bx - ax) * W, (by - ay) * H) < D * 0.3) { // 거의 안 끌었으면 작은 정사각형 (앱의 '같은 곳 두 번'과 같음)
      var sw = COVER_SQ * D / W, sh = COVER_SQ * D / H;
      q = { x: (ax + bx) / 2 - sw / 2, y: (ay + by) / 2 - sh / 2, w: sw, h: sh };
    } else {
      var minX = COVER_MIN * D / W, minY = COVER_MIN * D / H;
      q = { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
      if (q.w < minX) { q.x -= (minX - q.w) / 2; q.w = minX; }
      if (q.h < minY) { q.y -= (minY - q.h) / 2; q.h = minY; }
    }
    var cv = { id: 'cv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), x: r4(c01(q.x)), y: r4(c01(q.y)), w: r4(q.w), h: r4(q.h) };
    var floor = S.project.activeFloor, p = S.project.plans && S.project.plans[floor], list = (p && p.covers) || [];
    S.setCovers(floor, list.concat([cv])).then(function () { toast('덮개를 표시했습니다. (실행 취소 가능)'); }, function (err) { toast('덮개를 저장하지 못했습니다: ' + (err && err.message || err)); });
  }
  // [덮개] 켜졌을 때 도면 위 안내 글을 끄는 방식으로
  function coverHint() {
    if (!coverOn()) return;
    var hint = document.querySelector('.plan-ov .plan-hint.on'); if (!hint) return;
    hint.childNodes.forEach(function (n) { if (n.nodeType === 3 && /모서리/.test(n.nodeValue)) n.nodeValue = '덮개 자리를 누른 채 끌어서 네모를 그리세요. 그냥 누르면 작은 정사각형이 됩니다. 그린 덮개를 누르면 지울 수 있습니다. (뒤로가기: 끄기)'; });
  }

  /* ---------- 결함조사지: 카드(전체 · 사진 없음 · 표 보기) + 간단 목록 (2026-12-10 사용자 펜 표시: "전체랑 사진 없음 버튼 가져오고 제일 오른쪽에 표 보기 …
     누르면 지금처럼 엑셀 나오는걸로 / 안누른 기본 상태는 2번 영역처럼") ----------
     - 기본 = 목록(No·위치(천장 / -)·부재·유형·폭·길이·누수·진행·사진). 줄을 누르면 앱 편집 창. [표 보기] = 앱의 엑셀 모양 표(그대로 두고 보이기만 바꿈)
     - 지금 고른 층의 결함만(앱 표와 같은 기준), [특이결함만 보기]도 따른다. 미조사 결함 = unsurveyed. 데이터는 읽기만 */
  var SV = { mode: 'list', f: 'all', sel: null, top: 0, q: '', spec: false, fill: null };
  /* 미조사 결함 (2026-12-10 사용자: "이유 없이 조사되지 않은 미조사 결함만"): 이번 조사 사진(현재 사진)이 없고, 진행상황이 보수·조사불가·삭제도 아닌 행 */
  function excused(d) { return /보수|조사불가|삭제/.test(String(d.progress || '')); }
  function unsurveyed(d) { return !d.newPhotoId && !excused(d); }
  function txt(v) { v = String(v == null ? '' : v).trim(); return v === '-' || v === '없음' ? '' : v; }
  // 이번에 찍은 사진(현재 사진)만 작게. 이전 사진은 목록에 안 띄움(2026-12-10 사용자). 누르면 앱의 크게 보기
  function photo(d) {
    var id = d.newPhotoId, im = DM.ui.thumb(id, 'dmx-ph');
    im.alt = 'No.' + d.no + ' 사진'; im.title = '현재 사진 · 눌러서 크게 보기';
    im.addEventListener('click', function (e) { e.stopPropagation(); DM.ui.lightbox(id); });
    return im;
  }
  function inSheet() { return !!(DM.activeTab && DM.activeTab() === 'sheet'); }
  function rmAll(main, s) { [].forEach.call(main.querySelectorAll(s), function (x) { x.remove(); }); }
  function sheetView() {
    var root = document.documentElement, main = document.getElementById('main');
    var show = on() && S.project && inSheet() && main.querySelector('.toolbar');
    root.setAttribute('data-dmsheet', show ? SV.mode : '');
    var bar = main.querySelector('.dmx-bar');
    if (!show) { if (bar && !inEq()) { rmAll(main, '.dmx-bar,.dmx-cards,.dmx-split'); if (inSheet()) DM.go('sheet'); } return; } // 다른 시안으로 바꾸면 앱 버튼을 옮겨 왔으므로 앱이 다시 그리게
    if (bar) return; // 앱이 화면을 다시 그리면 함께 지워지므로 그때 새로 만든다
    sheetBar(main, SV); sheetDraw(main);
  }
  /* 위 한 줄: 검색 · 층 · (위치 미지정 경고) … + 행 추가 · 엑셀 내보내기 · 도구 ▾ (2026-12-10 사용자 펜 표시: "지금 펜 영역이 더 깔끔한 것 같아 이 UI로 바꿔줘")
     앱 막대의 버튼·체크칸을 그대로 옮겨 온다(동작은 앱 것). 나머지는 모두 [도구] 안에. */
  function sheetBar(main, V) {
    var tbs = [].slice.call(main.querySelectorAll('.toolbar')), btns = [], main2 = [], pop = el('div', 'dmx-pop'), last = [];
    var sel = null, cnt = null, spec = false;
    tbs.forEach(function (tb) {
      [].slice.call(tb.children).forEach(function (n) {
        var s = n.textContent.trim();
        if (n.matches('select')) { sel = n; return; }
        if (n.matches('.sub')) { cnt = n; return; }
        if (s === '번호 재정렬') return; // 번호는 자동으로 정리되고 순서는 위치도 경로 재정렬로만 바뀌어 필요 없음
        if (s === '+ 행 추가' || s === '엑셀·한글 내보내기' || s === 'PDF 출력' || s === '사진 내보내기' || s === '데이터 내보내기') { main2.push(n); return; }
        if (/^(컬럼 선택|기존 No 보기)$/.test(s)) n.classList.add('dmx-xlonly');
        if (/특이결함만/.test(s) && n.querySelector('input').checked) spec = true;
        if (n.matches('.danger')) { last.push(n); return; }
        btns.push(n);
      });
      tb.classList.add('dmx-gone');
    });
    var chks = btns.filter(function (n) { return n.matches('.chk'); });
    btns.filter(function (n) { return !n.matches('.chk'); }).concat(chks, last).forEach(function (n) { pop.appendChild(n); });
    var tool = el('button', 'btn dmx-toolb' + (spec ? ' on' : ''), spec ? '★ 특이결함만 · 도구 ▾' : '도구 ▾', { type: 'button', 'aria-expanded': 'false', onclick: function () { var o = pop.classList.toggle('open'); tool.setAttribute('aria-expanded', o ? 'true' : 'false'); } });
    pop.addEventListener('click', function (e) { if (e.target.closest('.btn')) pop.classList.remove('open'); });
    var q = el('input', 'inp dmx-q', null, { type: 'search', placeholder: narrow() ? '검색' : V === EV ? '장비·열번호·부재 검색 (입력 즉시)' : '부재·유형·비고 검색 (입력 즉시)', 'aria-label': V === EV ? '장비조사 검색' : '결함 검색', oninput: function () { V.q = q.value; V.top = 0; if (V === EV && EV.mode === 'sum') { EV.mode = 'list'; eqDraw(main); } else if (V.fill) V.fill(); } });
    q.value = V.q || '';
    var warn = cnt && cnt.querySelector('.warn');
    main.insertBefore(el('div', 'dmx-bar', [q, sel, warn ? el('span', 'dmx-warn', warn.textContent.replace(/^[\s·]+/, '')) : null, el('span', 'sp'), main2, el('div', 'dmx-popw', [tool, pop])].reduce(function (a, x) { return a.concat(x); }, [])), main.firstChild);
    V.spec = spec;
  }
  document.addEventListener('pointerdown', function (e) { var p = document.querySelector('.dmx-pop.open'); if (p && !(e.target.closest && e.target.closest('.dmx-popw'))) p.classList.remove('open'); }, true);
  // 표 아홉 칸이 안 들어가는 폭(폰, 세로로 든 태블릿)이면 한 줄 카드로
  function cardRows(main) { return narrow() || main.clientWidth < 900; }
  function sheetDraw(main) {
    rmAll(main, '.dmx-cards,.dmx-split'); SV.fill = null;
    document.documentElement.setAttribute('data-dmsheet', SV.mode);
    var base = floorRows(); if (SV.spec) base = base.filter(DM.isSpecial);
    var np = base.filter(unsurveyed), foc = main.querySelector('.xl tr.focus'), isL = SV.mode === 'list'; // focus: 위치도 [결함표에서 보기] 로 온 행
    if (foc) { SV.sel = foc.getAttribute('data-id'); SV.q = ''; main.querySelector('.dmx-q').value = ''; if (SV.f === 'np' && !np.some(function (d) { return d.id === SV.sel; })) SV.f = 'all'; }
    function card(onNow, v, label, fn, cls) { return el('button', 'dmx-card' + (cls || '') + (onNow ? ' on' : ''), [el('span', 'v', v), el('span', 'l', label)], { type: 'button', 'aria-pressed': onNow ? 'true' : 'false', onclick: fn }); }
    function pick(f) { return function () { SV.mode = 'list'; SV.f = f; SV.top = 0; sheetDraw(main); }; }
    main.insertBefore(el('div', 'dmx-cards', [
      card(isL && SV.f === 'all', String(base.length), '전체', pick('all')),
      card(isL && SV.f === 'np', String(np.length), '미조사 결함', pick('np')),
      card(!isL, el('i', 'dmx-xlic'), '표 보기', function () { SV.mode = isL ? 'xl' : 'list'; sheetDraw(main); }, ' xl')
    ]), main.firstChild);
    if (!isL || !base.length) return;
    var rows = SV.f === 'np' ? np : base, tb = el('tbody'), nar = cardRows(main);
    function hay(d) { return ['No.' + d.no, d.location, d.member, d.typeShape, d.gridCol, d.origNo, d.progress, d.leak, d.cause, d.remark, d.memo].join(' ').toLowerCase(); }
    function fill() {
      var ws = String(SV.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      var list = ws.length ? rows.filter(function (d) { var h = hay(d); return ws.every(function (x) { return h.indexOf(x) >= 0; }); }) : rows;
      tb.textContent = '';
      list.forEach(function (d) {
        var c = hex(d), leak = txt(d.leak), pr = txt(d.progress);
        var open = function () { switchTo('d', d.id); };
        if (nar) { // 폰 세로: 번호 · 유형 · (위치 부재 크기 누수 진행) · 사진
          var size = [txt(DM.formatNum(d.width)) ? '폭 ' + DM.formatNum(d.width) : '', txt(DM.formatNum(d.length)) ? '길이 ' + DM.formatNum(d.length) : ''].filter(Boolean).join(' · ');
          tb.appendChild(el('tr', 'r', el('td', 'dmx-nr', el('div', 'dmx-nrw', [
            el('b', 'no1', String(d.no)),
            el('div', 'tx', [el('span', 'dmx-ty', d.typeShape || '(내용 없음)', { style: '--c:' + c }),
              el('div', 's', [[txt(d.location), txt(d.member)].filter(Boolean).join(' · ') || '-', size].filter(Boolean).join('  |  ')),
              leak || pr ? el('div', 's', [leak ? '누수 ' + leak : '', pr].filter(Boolean).join(' · ')) : null]),
            el('div', 'ph', d.newPhotoId ? photo(d) : excused(d) ? el('span', 'why', '없음') : el('span', 'miss', '미조사'))
          ])), { 'data-id': d.id, tabindex: '0', onclick: open, onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); open(); } } }));
          return;
        }
        tb.appendChild(el('tr', 'r', [
          el('td', '', el('b', '', String(d.no))),
          el('td', '', txt(d.location) || '-'), el('td', '', txt(d.member) || '-'),
          el('td', '', el('span', 'dmx-ty', d.typeShape || '-', { style: '--c:' + c })),
          el('td', 'c', DM.formatNum(d.width) || '-'), el('td', 'c', DM.formatNum(d.length) || '-'),
          el('td', 'c', leak ? el('span', 'dmx-ty', leak.replace('흔적있음', '흔적').replace('진행중', '진행'), { style: '--c:#2563EB' }) : el('span', 'no', '없음')),
          el('td', 'c', pr || '-'),
          el('td', 'ph', d.newPhotoId ? photo(d) : excused(d) ? el('span', 'why', '없음', { title: '사진 없는 이유: ' + d.progress }) : el('span', 'miss', '미조사'))
        ], { 'data-id': d.id, tabindex: '0', title: '눌러서 오른쪽에서 고치기', onclick: open, onkeydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); open(); } } }));
      });
      if (!list.length) tb.appendChild(el('tr', '', el('td', 'no', ws.length ? '찾는 결함이 없습니다.' : '미조사 결함이 없습니다.', { colspan: '9' })));
      markRow();
    }
    SV.fill = fill; fill();
    var w = el('div', 'dmx-dl', el('table', nar ? 'nar' : '', [nar ? null : el('thead', '', el('tr', '', ['No', '위치', '부재', '유형', '폭', '길이', '누수', '진행', '사진'].map(function (x) { return el('th', /폭|길이|누수|진행/.test(x) ? 'c' : '', x); }))), tb]));
    w.addEventListener('scroll', function () { SV.top = w.scrollTop; });
    var det = DM.ui.sideSheet() ? el('div', 'dmx-det') : null; // 좁은 화면은 앱처럼 창으로
    main.appendChild(el('div', 'dmx-split', [w, det])); w.scrollTop = SV.top;
    if (det) { if (window.ResizeObserver) new ResizeObserver(placeDock).observe(det); placeDock(); }
    if (foc) { var r = w.querySelector('tr.sel'); if (r) r.scrollIntoView({ block: 'center' }); }
  }
  function markRow() { [].forEach.call(document.querySelectorAll('.dmx-dl tr.r'), function (x) { x.classList.toggle('sel', !!LV().sel && x.getAttribute('data-id') === LV().sel); }); }

  /* ---------- 장비조사표: 장비별 수량 카드 + 목록 + 오른쪽 편집 칸 (2026-12-11 사용자: "장비 조사 총 수량(장비별 수량)을 확인할 수 있게 결함조사지와 비슷한 UI로 제작해봐") ----------
     - 카드 = 건물 전체 개소 수(마킹 1개 = 1개소, DM.equipCounts). 작은 글씨 = 지금 층. 장비 카드를 누르면 그 장비가 있는 행만
     - [층별 수량](검색과 층 고르기 사이) = 층 × 장비 표(아래에 합계). 층 줄·숫자를 누르면 그 층(그 장비) 목록으로
     - 앱 표(.table-wrap)는 숨기기만 하고, 편집은 앱 편집 창을 오른쪽 칸에 붙인다. 데이터는 읽기만 */
  var EV = { mode: 'list', f: 'all', sel: null, top: 0, q: '', fill: null, all: false, fl: null, cl: 0 }; // all = [모든 층] 을 고름
  function inEq() { return !!(DM.activeTab && DM.activeTab() === 'esheet'); }
  function inList() { return inSheet() || inEq(); }
  function LV() { return inEq() ? EV : SV; }
  function eqView() {
    var main = document.getElementById('main');
    if (!on() || !S.project || !inEq() || main.querySelector('.dmx-bar') || !main.querySelector('.toolbar')) return;
    sheetBar(main, EV); eqDraw(main);
  }
  function eqFloor(v) { // 층 고르기: '*' = 모든 층 (보기만 바꿈, 앱의 지금 층은 그대로)
    EV.all = v === '*'; EV.top = 0; EV.mode = 'list';
    if (!EV.all && v !== S.project.activeFloor) { EV.fl = v; sayLast(S.setActiveFloor(v)); } else eqDraw(document.getElementById('main'));
  }
  function eqName(c) { var q = DM.equipConf(S.project).list.find(function (x) { return x.code === c; }); if (q) return DM.equipShort(q.name); return DM.equipItemName ? DM.equipItemName(c) : ''; } // 조사표 화면은 짧은 이름. 목록에 없는 철근콘크리트·철골 항목은 그 이름
  function eqDraw(main) {
    rmAll(main, '.dmx-cards,.dmx-split'); EV.fill = null;
    var cur = S.project.activeFloor; if (EV.fl !== cur) { EV.fl = cur; EV.all = false; }
    var foc = main.querySelector('.sheet-table tr.focus'); // 위치도 [장비조사표에서 보기] 로 온 행
    if (foc) { foc.classList.remove('focus'); EV.sel = foc.getAttribute('data-id'); EV.mode = 'list'; EV.f = 'all'; EV.q = ''; main.querySelector('.dmx-q').value = ''; }
    var Q = DM.equipCounts(), here = Q.floors.filter(function (x) { return x.floor === cur; })[0] || { n: 0, by: {} }, isL = EV.mode === 'list';
    // 특이 마킹 = 비고가 적힌 조사 마킹, 건물 전체에서 모아 봄 (2026-12-15 사용자: "비고에 내용이 적인 조사 마킹은 장비조사표에서 특이마킹으로 따로 볼 수 있게 해주고")
    function isOdd(e) { return !!(e.remark && String(e.remark).trim()); }
    var oddAll = S.equips.filter(isOdd), oddHere = oddAll.filter(function (e) { return e.floor === cur; }).length;
    if (EV.f === 'odd' && !oddAll.length) EV.f = 'all';
    if (EV.f !== 'all' && EV.f !== 'odd' && Q.cols.indexOf(EV.f) < 0) EV.f = 'all';
    var bar = main.querySelector('.dmx-bar'), s = bar.querySelector('select'), app = main.querySelector('.table-wrap'), emp = main.querySelector('.empty');
    bar.classList.toggle('sum', !isL);
    if (!s.querySelector('option[value="*"]')) s.insertBefore(el('option', '', '모든 층', { value: '*' }), s.firstChild);
    s.value = EV.all ? '*' : cur;
    if (app) app.classList.add('dmx-gone');
    if (emp) emp.classList.toggle('dmx-gone', !isL || (EV.all && !!Q.total.n));
    // 카드 오른쪽 아래 = 그 항목 사진 총 장수, 철근콘크리트 마킹이 있을 때 (2026-12-18 사용자 "조사표 탭의 상단에 항목별 수량 있지? 거기 우측 하단에 항목별로 촬영된 총 수량을 보여줘")
    var rcOn = !!DM.equipPhotoCount && S.equips.some(function (e) { return e.rc || e.sm; }); // 철골 마킹도
    function pcOf(f) { return S.equips.reduce(function (n, e) { return n + (f === 'all' ? DM.equipPhotoTotal(e) : f === 'odd' ? (isOdd(e) ? DM.equipPhotoTotal(e) : 0) : DM.equipPhotoCount(e, f)); }, 0); }
    function card(onNow, v, label, fn, sub, f) {
      var pc = rcOn ? pcOf(f) : null;
      return el('button', 'dmx-card' + (onNow ? ' on' : '') + (rcOn ? ' pcd' : ''), [el('span', 'v', [v, el('small', '', sub)]), el('span', 'l', label), rcOn ? el('span', 'dmx-pcn' + (pc ? '' : ' z'), '사진 ' + pc) : null], { type: 'button', 'aria-pressed': onNow ? 'true' : 'false', onclick: fn });
    }
    function pick(f) { return function () { EV.mode = 'list'; EV.f = f; EV.top = 0; eqDraw(main); }; }
    var oc = card(isL && EV.f === 'odd', String(oddAll.length), '특이 마킹 (비고)', oddAll.length ? pick('odd') : function () {}, cur + ' ' + oddHere, 'odd'); oc.classList.add('odd'); if (!oddAll.length) oc.disabled = true;
    main.insertBefore(el('div', 'dmx-cards eq', [card(isL && EV.f === 'all', String(Q.total.n), '전체 개소', pick('all'), cur + ' ' + here.n, 'all')]
      .concat(Q.cols.map(function (c) { return card(isL && EV.f === c, String(Q.total.by[c]), [el('b', '', c), ' ' + eqName(c)], pick(c), cur + ' ' + (here.by[c] || 0), c); }), [oc])), main.firstChild);
    // [층별 수량] = 검색과 층 고르기 사이 (2026-12-11 사용자: "큰 버튼으로 두지 말고 … 검색이랑 층버튼 사이로")
    var sb = bar.querySelector('.dmx-sumb'); if (!sb) { sb = el('button', 'btn dmx-sumb', '층별 수량', { type: 'button', onclick: function () { EV.mode = EV.mode === 'sum' ? 'list' : 'sum'; EV.top = 0; eqDraw(main); } }); bar.insertBefore(sb, s); }
    sb.classList.toggle('on', !isL); sb.setAttribute('aria-pressed', isL ? 'false' : 'true');
    var box = main.firstChild; eqCards(box);
    box.addEventListener('scroll', function () { EV.cl = box.scrollLeft; });
    if (window.ResizeObserver) { var bw = box.clientWidth; new ResizeObserver(function () { if (box.clientWidth !== bw) { bw = box.clientWidth; eqCards(box); } }).observe(box); }
    if (!isL) { eqSumTable(main, Q); return; }
    var fOrd = DM.floorsTopDown(S.project.floors);
    var base = EV.f === 'odd' ? oddAll.slice().sort(function (a, b) { return (fOrd.indexOf(a.floor) - fOrd.indexOf(b.floor)) || ((a.no || 0) - (b.no || 0)); }) // 특이 마킹은 층 고르기와 상관없이 건물 전체
      : EV.all ? S.equips.slice() : floorEquips(); if (!base.length) return;
    var rows = EV.f === 'all' || EV.f === 'odd' ? base : base.filter(function (e) { return DM.equipShown(e).indexOf(EV.f) >= 0; });
    // 위 카드에서 항목 하나를 고르면 그 항목 칸만, 다른 항목 칸 자리에 그 항목의 사진 수 (2026-12-18 사용자 "선택된거 말고 다른건 안보여도 돼 전체에서 보면 되니까 나머지 항목들 자리에 사진 촬영된 사진 수 보이게 해줘")
    var one = Q.cols.indexOf(EV.f) >= 0, vcols = one ? [EV.f] : Q.cols;
    function pics(e, c) { return DM.equipPhotoCount ? DM.equipPhotoCount(e, c) : 0; } // 장비 사진 수 (rcphoto.js)
    var tb = el('tbody'), nar = cardRows(main), stCol = Q.cols.indexOf(DM.steelCode()) >= 0 || base.some(DM.steelText), n = vcols.length + (one ? 1 : 0) + (stCol ? 6 : 5);
    function tag(e, c) { return el('span', 'dmx-code', c + DM.equipNo(e, c), { style: 'color:' + (e.color || '#DC2626') + ';border-color:' + (e.color || '#DC2626') }); }
    function placed(e) { return typeof e.x === 'number' && typeof e.y === 'number'; }
    function notes(e) { return [placed(e) ? '' : '위치 미지정', e.noDup ? '번호 겹침' : ''].filter(Boolean).join(' · '); }
    function hay(e) { return ['No.' + e.no, DM.equipLabels(e).join(' '), (e.codes || []).map(eqName).join(' '), Object.keys(e.nums || {}).map(function (c) { return c + '-' + e.nums[c]; }).join(' '), e.floor, e.gridCol, DM.memberText(e), (e.codes || []).map(function (c) { return DM.equipVal(e, c) + ' ' + DM.equipFull(e, c).replace(/ /g, ' '); }).join(' '), DM.steelText(e), e.remark, notes(e)].join(' ').toLowerCase(); }
    function fill() {
      var ws = String(EV.q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
      var list = ws.length ? rows.filter(function (e) { var h = hay(e); return ws.every(function (x) { return h.indexOf(x) >= 0; }); }) : rows;
      tb.textContent = '';
      list.forEach(function (e) {
        var open = function () { switchTo('e', e.id); }, w = notes(e);
        var at = { 'data-id': e.id, tabindex: '0', title: '눌러서 고치기', onclick: open, onkeydown: function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); open(); } } };
        if (nar) {
          tb.appendChild(el('tr', 'r', el('td', 'dmx-nr', el('div', 'dmx-nrw', [
            el('b', 'no1', String(e.no)), isOdd(e) ? el('span', 'eq-odd', '특이') : null,
            el('div', 'tx', [el('div', 'dmx-tags', DM.equipShown(e).map(function (c) { return tag(e, c); })),
              el('div', 's', ['조사 번호 '].concat(eqNums(e))),
              el('div', 's', [e.floor, txt(e.gridCol), txt(DM.memberText(e)), DM.steelText(e), txt(e.remark)].filter(Boolean).join(' · '))]),
            w ? el('div', 'ph miss', w) : null
          ])), at));
          return;
        }
        tb.appendChild(el('tr', 'r', [el('td', '', [el('b', '', String(e.no)), isOdd(e) ? el('div', 'eq-odd', '특이') : null, w ? el('div', 'miss dmx-nt', w) : null])].concat(
          vcols.map(function (c) {
            if ((e.codes || []).indexOf(c) < 0) return el('td', 'no', '-');
            var v = DM.equipFull(e, c); return el('td', '', [DM.equipShown(e).indexOf(c) >= 0 ? tag(e, c) : null, ' ', v ? String(v) : el('span', 'miss', '미입력')]);
          }).concat(one ? [(function () { var k = pics(e, EV.f); return el('td', 'dmx-pc' + (k ? '' : ' z'), k + '장'); })()] : []),
          [el('td', '', e.floor || '-'), el('td', '', txt(e.gridCol) || '-'), el('td', '', txt(DM.memberText(e)) || '-')].concat(stCol ? [el('td', '', DM.steelText(e) || '-')] : [], [el('td', 'dmx-rm', txt(e.remark) || '-')])), at));
      });
      if (!list.length) tb.appendChild(el('tr', '', el('td', 'no', ws.length ? '찾는 장비조사가 없습니다.' : (EV.all ? '' : cur + '에 ') + EV.f + ' 조사가 없습니다.', { colspan: String(n) })));
      markRow();
    }
    EV.fill = fill; fill();
    var head = nar ? null : el('thead', '', el('tr', '', [el('th', '', 'No')].concat(vcols.map(function (c) { return el('th', '', [c, el('div', 'dmx-hn', eqName(c))]); }), one ? [el('th', '', [EV.f, el('div', 'dmx-hn', '사진')])] : [], ['층', '열번호', '부재'].concat(stCol ? [base.some(function (e) { return e.rc; }) ? '단면 규격 · 배근' : '단면 규격'] : [], ['비고']).map(function (x) { return el('th', '', x); }))));
    eqSplit(main, el('table', nar ? 'nar' : '', [head, tb]), true);
    if (foc) { var r = main.querySelector('.dmx-dl tr.sel'); if (r) r.scrollIntoView({ block: 'center' }); }
  }
  /* 카드 줄 나누기 (2026-12-11 사용자: "너무 많아서 가독성이 안좋아지면 2줄로 내려"): 이름이 안 잘리는 폭으로 한 줄에 다 들어가면 한 줄, 아니면 두 줄로 고르게.
     두 줄에도 안 들어가면(폰, 장비가 아주 많을 때) 두 줄인 채로 옆으로 민다 */
  function eqCards(box) {
    if (!box || !box.clientWidth) return;
    var n = box.children.length, short = document.body.classList.contains('short') && !narrow(), g = narrow() ? 6 : 10, W = box.clientWidth;
    box.classList.remove('sw'); box.style.gridTemplateColumns = '';
    if (short) { box.classList.toggle('sw', box.scrollWidth > box.clientWidth + 1); }
    else {
      var need = 104; // 이름이 다 보이는 카드 폭 (글자 폭 + 안쪽 여백·테두리)
      [].forEach.call(box.querySelectorAll('.l'), function (l) { var r = document.createRange(); r.selectNodeContents(l); need = Math.max(need, Math.ceil(r.getBoundingClientRect().width / pageZ()) + (narrow() ? 23 : 29) + (l.parentNode.classList.contains('pcd') ? 44 : 0)); }); // 사진 장수 자리
      need = Math.min(need, 170);
      var fit = function (w) { return Math.floor((W + g) / (w + g)); }, half = Math.ceil(n / 2);
      var per = n <= fit(need) ? n : half <= fit(need) || half <= fit(narrow() ? 96 : 104) ? half : 0;
      if (per) box.style.gridTemplateColumns = 'repeat(' + per + ',minmax(0,1fr))'; else box.classList.add('sw');
    }
    if (box.classList.contains('sw')) {
      box.scrollLeft = EV.cl || 0;
      var c = box.querySelector('.dmx-card.on'), a = c && c.getBoundingClientRect(), b = box.getBoundingClientRect();
      if (c && (a.left < b.left || a.right > b.right)) box.scrollLeft += (a.left < b.left ? a.left - b.left : a.right - b.right) / pageZ();
    }
  }
  function eqSplit(main, table, withDet) {
    var w = el('div', 'dmx-dl eq', table), det = withDet && DM.ui.sideSheet() ? el('div', 'dmx-det') : null;
    w.addEventListener('scroll', function () { EV.top = w.scrollTop; });
    main.appendChild(el('div', 'dmx-split', [w, det])); w.scrollTop = EV.top;
    if (det) { if (window.ResizeObserver) new ResizeObserver(placeDock).observe(det); placeDock(); }
  }
  // 조사 번호 'R-1, 2 / D-1 / S-미입력'
  function eqNums(e) {
    var out = [];
    (e.codes || []).forEach(function (c, i) { var v = DM.equipFull(e, c).replace(/ \/ /g, ' · '); if (i) out.push(' / '); out.push(c + '-'); out.push(v ? String(v) : el('span', 'miss', '미입력')); });
    return out;
  }
  function eqSumTable(main, Q) {
    function go(f, c) { EV.mode = 'list'; EV.f = c || 'all'; eqFloor(f); }
    function all(o) { return Q.cols.reduce(function (a, c) { return a + o.by[c]; }, 0); }
    function row(o, name, f) {
      function td(v, c, cls) { return el('td', (cls || '') + (v ? '' : ' no'), v ? String(v) : '-', v ? { onclick: function (ev) { ev.stopPropagation(); go(f, c); } } : null); }
      return el('tr', 'r', [el('td', '', el('b', '', name)), td(o.n, null)].concat(Q.cols.map(function (c) { return td(o.by[c], c); }), el('td', 'dmx-sumc', String(all(o)))),
        { tabindex: '0', title: name + ' 목록 보기', onclick: function () { go(f); }, onkeydown: function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); go(f); } } });
    }
    if (!Q.total.n) { eqSplit(main, el('table', '', el('tbody', '', el('tr', '', el('td', 'no', '장비조사 행이 없습니다.')))), false); return; }
    eqSplit(main, el('table', 'sum', [
      el('thead', '', el('tr', '', [el('th', '', '층'), el('th', '', '개소')].concat(Q.cols.map(function (c) { return el('th', '', [c, el('div', 'dmx-hn', eqName(c))]); }), el('th', '', '장비 합계')))),
      el('tbody', '', Q.floors.map(function (o) { return row(o, o.floor, o.floor); })),
      el('tfoot', '', row(Q.total, '합계', '*'))]), false);
  }
  /* 편집 창을 오른쪽 칸 자리에 붙이기: 앱 창을 옮기지 않고 자리·크기만 맞춘다(앱이 화면을 다시 그려도 창이 안 지워지게) */
  function placeDock() {
    var d = document.querySelector('.dmx-det'); if (!d) return;
    var b = d.getBoundingClientRect(), z = pageZ(), r = { left: b.left / z, top: b.top / z, width: b.width / z, height: b.height / z }, s = ROOT.style;
    s.setProperty('--dx', r.left + 'px'); s.setProperty('--dy', r.top + 'px'); s.setProperty('--dw', r.width + 'px'); s.setProperty('--dh', r.height + 'px');
  }
  window.addEventListener('resize', placeDock);
  document.getElementById('main').addEventListener('scroll', placeDock);
  function dock(back) {
    if (!on() || !inList() || !edCur || edCur.back !== back || edCur.kind !== (inEq() ? 'e' : 'd')) return;
    LV().sel = edCur.id; markRow();
    if (LV().mode === 'list' && back.matches('.side') && document.querySelector('.dmx-det')) { placeDock(); back.classList.add('dmx-dock'); }
  }
  // [+ 행 추가]·엑셀 표 두 번 누르기는 앱 안에서 바로 편집 창을 연다 → 그 창도 같은 방식으로 다루게 알아낸다
  if (S.addDefect && !S.addDefect.__dmx) {
    var ad = S.addDefect;
    S.addDefect = function () { var r = ad.apply(S, arguments); once('.tb-add, .tb-area, .tb-line'); return r; };
    S.addDefect.__dmx = 1;
  }
  new MutationObserver(function (ms) {
    if (!on() || !inSheet()) return;
    ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) {
      if (n.nodeType !== 1 || n.__dmxT || !n.matches('.sheet-back') || !n.isConnected) return;
      var hd = n.querySelector('.sheet-head b');
      if (!hd || hd.textContent !== '결함 편집' || !n.__dm) return;
      track('d', n.__dm.id, n);
    }); });
  }).observe(document.body, { childList: true });
  // 오른쪽 칸에 편집 창이 있는 채로 위쪽 버튼·카드·체크칸을 누르면: 고친 게 없으면 닫고 그대로, 있으면 '저장 확인'
  document.addEventListener('click', function (e) {
    var c = on() && inList() && edOpen(), b = c && e.target.closest && e.target.closest('.dmx-card, .dmx-bar .btn:not(.dmx-toolb), .dmx-bar .chk');
    if (!b || b.disabled) return;
    if (!edDirty(c)) { closeBack(c.back); return; }
    e.preventDefault(); e.stopPropagation();
    var s = b.textContent;
    leaveEd(function () { var n = b.isConnected ? b : [].filter.call(document.querySelectorAll('.dmx-card, .dmx-bar .btn, .dmx-bar .chk'), function (x) { return x.textContent === s; })[0]; if (n) n.click(); });
  }, true);
  document.addEventListener('change', function (e) {
    if (!on() || !inList() || !e.target.matches('.dmx-bar select')) return;
    var c = edOpen(), eq = inEq(), v = e.target.value;
    if (!eq && !c) return;
    if (!eq && !edDirty(c)) { closeBack(c.back); return; }
    e.stopPropagation(); // 장비조사표는 [모든 층] 이 있어 앱 대신 처리
    if (c && edDirty(c)) e.target.value = eq && EV.all ? '*' : S.project.activeFloor;
    leaveEd(function () { if (eq) eqFloor(v); else S.setActiveFloor(v); }, '저장하고 이동');
  }, true);
  // 목록에서 연 편집 창 바깥(흐린 곳)을 누르면: 그 자리의 다른 줄·메뉴로 바로 (고친 게 있으면 '저장 확인'). 앱은 묻지 않고 닫기만 함
  document.addEventListener('click', function (e) {
    var c = on() && edOpen();
    if (!c || e.target !== c.back || dnT !== c.back) return; // 창을 연 그 터치의 뒤따르는 누름은 아님
    e.preventDefault(); e.stopPropagation();
    var u = document.elementsFromPoint(e.clientX, e.clientY).map(function (x) { return x.closest('.dmx-dl tr.r, .nav-btn, .dmx-hand'); }).filter(Boolean)[0];
    var id = u && u.getAttribute('data-id'), name = u && u.getAttribute('aria-label');
    if (id) { if (id !== c.id) leaveEd(function () { var r = document.querySelector('.dmx-dl tr[data-id="' + id + '"]'); if (r) r.click(); else switchTo(c.kind, id); }, '저장하고 열기'); return; }
    leaveEd(name ? function () { var n = [].filter.call(document.querySelectorAll('.nav-btn, .dmx-hand'), function (x) { return x.getAttribute('aria-label') === name; })[0]; if (n) n.click(); } : null, name ? '저장하고 이동' : '저장하고 닫기');
  }, true);

  /* 좁은 화면: 도면 아래 막대에 [결함표 N] [도구] 버튼 → 옆 칸과 같은 내용이 아래에서 올라오는 창으로.
     줄·범례·도구를 누르면 창이 닫히고 도면에서 바로 보인다 */
  var ps = null;
  function psOpen() { return ps && ps.hold.isConnected ? ps : null; }
  function psFill() { var p = psOpen(), scr = screen(); if (!p || !scr) return; p.hold.textContent = ''; p.hold.appendChild(build(scr)); }
  function openPs(t) {
    var scr = screen(); if (!scr || psOpen()) return;
    tab[scr] = t;
    var hold = el('div', 'dmx-hold');
    var s = DM.ui.sheet(S.project.activeFloor + (scr === 'plan' ? ' 결함위치도' : ' 장비위치도'), hold);
    ps = { hold: hold, s: s }; s.box.parentNode.classList.add('dmx-ps');
    hold.addEventListener('click', function (e) { if (e.target.closest('.dmx-row, .dmx-lg, .dmx-tools .btn')) s.close(); }, true);
    psFill();
  }
  function narrowBar(bar, scr) {
    var n = scr === 'plan' ? floorRows().length : floorEquips().length, mb = moreBadge(), key = scr + n + '/' + mb;
    var old = bar.querySelector('.dmx-pb'); if (old && old.getAttribute('data-k') === key) return;
    [].forEach.call(bar.querySelectorAll('.dmx-pb'), function (x) { x.remove(); });
    bar.appendChild(el('button', 'btn dmx-pb list', [scr === 'plan' ? '결함표' : '장비표', el('span', 'n', String(n))], { type: 'button', 'data-k': key, onclick: function () { openPs('list'); } }));
    bar.appendChild(el('button', 'btn dmx-pb tools', ['도구', mb ? el('span', 'tb-badge', String(mb)) : null], { type: 'button', onclick: function () { openPs('tools'); } }));
  }
  function refresh(force) {
    syncHand(); // 설정은 앱이 켜진 뒤에 읽혀 온다
    if (syncW() && inList() && S.project) { DM.go(tabNow()); return; } // 접고 펴기·회전: 목록 모양이 달라 다시 그린다
    var bar = planBar();
    if (on()) coverHint();
    viewBar();
    var old = document.querySelector('.vbar > .dmx-panel');
    var scr = screen();
    if (bar && drawTab() && on()) decorate(bar);
    if (bar && scr && on() && S.project && !bar.classList.contains('vbar')) { if (old) old.remove(); narrowBar(bar, scr); if (force) psFill(); return; }
    if (!bar || !scr || !on() || !S.project) { if (old) old.remove(); return; }
    if (old && !force && old.parentNode === bar && old.getAttribute('data-scr') === scr) return;
    if (old) old.remove();
    bar.appendChild(build(scr));
  }
  var rzT = 0;
  window.addEventListener('resize', function () { clearTimeout(rzT); rzT = setTimeout(function () { refresh(false); var m = document.getElementById('main'), l = inList() && LV().mode === 'list' && m.querySelector('.dmx-dl table'); if (l && l.classList.contains('nar') !== cardRows(m)) (inEq() ? eqDraw : sheetDraw)(m); placeDock(); }, 160); });
  /* ---------- [좌우] (2026-12-10 사용자: "좌우 기능 넣어줘") ----------
     앱 설정 '도구 막대 · 입력창 위치'(S.settings.hand = right/left, 설정 화면에 있는 것)를 한 번에 바꾼다.
     시안처럼 아이콘 줄도 반대쪽으로(html[data-hand="left"], skin-d.css). */
  var handB = el('button', 'dmx-hand', '좌우', { title: '도구 막대 · 입력창 위치 바꾸기 (설정의 왼손잡이 모드와 같음)', 'aria-label': '좌우 바꾸기', onclick: function () {
    var next = S.settings.hand === 'left' ? 'right' : 'left';
    S.saveSettings({ hand: next }).then(function () {
      syncHand();
      if (DM.go && DM.activeTab) DM.go(DM.activeTab());
      if (DM.ui && DM.ui.toast) DM.ui.toast(next === 'left' ? '도구·입력창을 왼쪽으로 옮겼습니다 (왼손잡이 모드).' : '도구·입력창을 오른쪽으로 옮겼습니다.');
    });
  } });
  document.body.appendChild(handB);
  /* ---------- [가이드] (2026-12-10 사용자: "설정과 좌우 버튼 사이에 가이드 버튼 만들어줘") ----------
     화면별 사용법 안내창. 지금 보고 있는 화면 것부터 연다. 글만 있고 데이터·기능은 건드리지 않음. 앱 기능이 바뀌면 GUIDE 글도 고칠 것 */
  var GUIDE = [
    ['home', '홈', [
      ['+ 새 프로젝트', '현장을 새로 만듭니다.'],
      ['현장 이름 줄', '누르면 그 현장을 열어 이어서 작업합니다.'],
      ['내보내기', '조사표·위치도·사진·도면을 파일 하나로 저장합니다. 자료는 이 기기에만 있으니 자주 해 두세요.'],
      ['불러오기', '내보낸 파일로 현장을 되살립니다. [데이터 내보내기]로 만든 JSON 이나 ZIP 도 고를 수 있습니다. 새 현장으로 추가되고, 도면은 들어 있지 않으니 결함위치도에서 다시 넣으세요. 마킹은 원래 자리에 나옵니다.']]],
    ['plan', '결함위치도', [
      ['마킹 추가', '누른 뒤 도면에서 결함 자리를 누르고 내용을 입력합니다. 한 번 찍으면 꺼지니 다음 것은 다시 누르세요. 범위 마킹·선 마킹·전경·덮개도 같습니다.'],
      ['범위 마킹', '결함이 넓게 퍼진 곳을 범위로 그립니다.'],
      ['난간 높이', '누른 뒤 도면에서 난간 높이를 잰 자리를 누르면 마킹(난1 1,100)이 생기고 사진 1장과 높이(mm, 숫자 키패드)를 적는 창이 열립니다. 결함 번호와 따로 매기고, 끌어서 옮깁니다.'],
      ['선 마킹', '균열을 따라 선을 긋습니다. 꺾어 그려도 되고, 손을 떼면 곧은 선으로 다듬어집니다. 이미 찍은 마킹은 [내용 수정] 아래의 [선으로]로 바꿉니다.'],
      ['전경', '도면을 눌러 사진 찍은 자리를 표시합니다. 누른 채 끄는 쪽이 찍는 방향입니다. 이어서 열리는 창에서 이름(예: 기계실)을 적습니다.'],
      ['덮개', '도면을 누른 채 끌어서 네모를 그립니다. 그린 덮개를 끌면 옮겨지고, 누르면 지울 수 있습니다.'],
      ['마킹 누르기', '결함 내용과 사진(위 이전, 아래 현재)이 나옵니다. [내용 수정]을 누르면 모두 고칠 수 있고, ESC·뒤로가기를 누르면 앞 화면으로 돌아옵니다. 마킹을 끌면 자리가 옮겨지고, 도면 빈 곳을 짧게 누르면 창이 닫힙니다.'],
      ['결함 줄', '마킹을 누르면 도면 아래에 결함조사지의 그 줄이 나옵니다. 폭·길이 같은 칸을 누르면 그 칸만 바로 고칩니다. 폰에서는 창 안에 나옵니다.'],
      ['결함표', '줄을 누르면 그 마킹이 깜빡이고, 두 번 누르면 내용과 사진이 나옵니다. ✎ 를 누르면 바로 편집합니다.'],
      ['범례', '마킹 색별 개수를 봅니다. 누르면 그 색 마킹이 깜빡입니다.'],
      ['전체 · 결함 · 전경 · 덮개', '도면 아래쪽 버튼입니다. 고른 종류의 마킹만 보입니다. 출력에는 영향이 없습니다.'],
      ['도구', '경로 재정렬, 위치도 내보내기, 도면 바꾸기, 층 관리가 있습니다.']]],
    ['sheet', '결함조사지', [
      ['엑셀·한글 내보내기', '엑셀 결함표(사진첩 포함)와 보고서에 붙일 결함 현황표 한글 파일 중에서 고릅니다. 한글 표는 하나에 20개씩 들어갑니다.'],
      ['목록', '줄을 누르면 사진을 넣고 내용을 고칠 수 있습니다. 고친 뒤 [저장]을 누르세요.'],
      ['검색', '부재·유형·비고 등을 치면 바로 걸러집니다. 띄어 쓰면 모두 들어 있는 줄만 나옵니다.'],
      ['미조사 결함', '현재 사진이 없고 보수·조사불가·삭제도 아닌 결함만 봅니다.'],
      ['표 보기', '엑셀 모양의 표로 봅니다.'],
      ['번호', '번호는 자동으로 정리됩니다. 순서는 결함위치도 [도구]의 경로 재정렬로 바꿉니다.'],
      ['도구', '층 관리, 실행 취소, 번호 분리, 특이결함만 보기, 층 전체 삭제가 있습니다.']]],
    ['extra', '기타조사지', [
      ['덮개 · 전경 · 난간 높이', '결함위치도에 찍은 결함 말고의 마킹을 종류별 표로 봅니다. 층을 골라 볼 수 있습니다.'],
      ['줄 누르기', '사진·내용·도면 위치가 나옵니다. [위치도에서 보기]로 그 자리로 가고, 전경과 난간 높이는 [수정]으로 고칩니다.']]],
    ['eplan', '장비위치도', [
      ['장비', '쓸 장비를 먼저 고릅니다.'],
      ['마킹 추가', '누른 뒤 도면에서 조사한 자리를 누릅니다. 한 번 찍으면 꺼지니 다음 것은 다시 누르세요.'],
      ['철근콘크리트', '마킹을 찍으면 오른쪽에 구조형식(철근콘크리트 / 철골) 고르기가 먼저 나옵니다. 철근콘크리트를 누르면 부재 이름·종류·자리(중앙부·단부)·모양을 고르는 창이 나옵니다. 조사 항목은 처음엔 회색이고 수치를 적은 것만 켜집니다. [다음]을 누르면 요약 화면이 나오고, 항목을 누르면 그 항목만 적습니다. 한꺼번에 적으려면 [내용 수정]을 누르세요. 값을 적은 항목만 도면에 R1·D1 처럼 나옵니다.'],
      ['규격 기호', 'B 보 폭 · H 보 춤(슬래브나 마감재 아래만, 한쪽 슬래브는 전체 높이. 조사표에는 두께와 전체 H 까지 모두 나옴) · ts 슬래브 두께 · tf 마감재 두께 · X, Y 기둥 치수 · tw 벽체 두께(한쪽 벽) · t1, t2 모서리 벽 기둥의 두 벽 두께(따로 잼) · THK 두께 · Landing 계단참 두께. 단위는 mm 입니다.'],
      ['다른 자리 추가 · 연결 · 분리', '요약 화면에서 부재 이름을 누르면 있습니다. [다른 자리 추가]에서 자리를 고르고 도면을 누르면 같은 부재의 다른 자리가 생기고 규격·탄산화·철근부식도·염화물·코어 채취는 함께 씁니다. [연결]은 이미 찍은 마킹을 합치고, [분리]는 지금 자리만 따로 뗍니다.'],
      ['마킹 고치기', '박스를 누르면 편집, 박스를 끌면 지시선 조절, 화살표 끝을 끌면 조사 위치가 옮겨집니다.'],
      ['장비표', '줄을 누르면 그 마킹이 깜빡이고, 두 번 누르거나 ✎ 를 누르면 편집합니다.']]],
    ['esheet', '장비조사표', [
      ['장비별 수량', '위 카드가 건물 전체의 장비별 개소 수입니다. 작은 글씨는 지금 층입니다. 누르면 그 장비만 봅니다.'],
      ['층별 수량', '검색 옆 버튼입니다. 층마다 장비별 개소 수와 합계를 표로 봅니다. 층이나 숫자를 누르면 그 목록으로 갑니다.'],
      ['목록', '줄을 누르면 고칠 수 있습니다. 층 고르기에서 [모든 층]을 고르면 건물 전체가 나옵니다.'],
      ['+ 행 추가', '장비조사 내용을 새로 입력합니다.'],
      ['장비 목록', '[도구]에 있습니다. 이 현장에서 쓸 장비를 정합니다. 약칭과 이름도 여기서 고치며, 약칭을 고치면 이미 찍은 마킹도 함께 바뀝니다.'],
      ['PDF 출력', '장비조사표를 PDF 로 저장하거나 공유합니다.'],
      ['사진 내보내기', '철근콘크리트 장비 사진을 ZIP 으로 저장합니다. 항목 폴더(배근·강도…) 안에 층 폴더(위층부터 1. 2. …)가 있고, 사진 이름은 R1-1 처럼 약칭+마킹 번호-순번입니다. json 은 고를 때만 넣습니다.'],
      ['데이터 내보내기', '프로젝트·수량선정·결함·전경·장비조사 값을 JSON 파일 하나로 저장합니다. 보고서 프로그램이 읽는 용도입니다. [사진 함께 넣기]를 켜면 JSON 과 \'사진\' 폴더(결함·전경·녹음·장비 항목별)를 ZIP 하나로 묶습니다.'],
      ['층마다 번호 새로 시작', '[도구]에 있습니다. 끄면 건물 전체로 번호가 이어집니다.']]],
    ['deform', '변형 및 기울기', [
      ['처짐', '상부 슬래브와 보에서 잽니다. [처짐]을 켜고 끝·중앙·끝 3점을 차례로 누릅니다. 점을 찍을 때마다 도면 아래 칸에 값을 바로 적습니다. 점은 가로나 세로 한 줄로 맞춰집니다. [완료]를 누르면 측정 부재의 길이와 부재를 적는 창이 열립니다.'],
      ['부동침하', '최하층 바닥에서 잽니다. 점을 두 개 이상 원하는 만큼 이어 찍고 값을 적은 뒤 [완료]를 누릅니다. 변위는 가장 큰 값에서 가장 작은 값을 뺀 것입니다. 장변·단변 방향 각각 2개소 이상 찍습니다. 그만 찍으려면 [완료] 옆 [끄기]를 누릅니다.'],
      ['기울기', '건물 외벽 모서리를 누르면 화살표가 생깁니다. 도면에서 기울어진 쪽의 화살표 하나만 고르면 면(정면·배면·좌측면·우측면)은 자동으로 정해집니다. 같은 모서리를 한 번 더 누르면 다른 방향이 생깁니다. 변형량과 측정높이를 적습니다.'],
      ['글자 옮기기', '측정값 글자와 기울기 번호는 결함 번호처럼 끌어서 따로 옮깁니다. 처짐과 부동침하는 멀리 옮기면 지시선이 생깁니다. 입력창의 [글자를 처음 자리로]를 누르면 되돌아갑니다.'],
      ['계산과 등급', '변형량, 1/X, 평가등급은 자동으로 나옵니다. 처짐은 표 6.34, 기울기와 부동침하는 표 6.35 기준입니다. 처짐은 a 범위여도 b 로 나옵니다. 경미한 손상도 없으면 처짐 입력창에서 [경미한 손상도 없음]을 체크하면 a 가 됩니다.'],
      ['덜 적은 마킹', '값이 빠진 마킹이 있으면 개수가 나옵니다. 누르면 그 마킹으로 갑니다.'],
      ['마킹 고치기', '마킹을 누르면 입력창이 열리고, 끌면 자리가 옮겨집니다. 저장하지 않고 닫으면 저장할지 묻습니다.'],
      ['결과표', '보고서와 같은 칸의 표입니다. 줄을 누르면 그 마킹으로 갑니다. [엑셀·한글 내보내기]에서 엑셀(계산식 · 그래프), 보고서용 한글 표, PDF 중에서 고릅니다. 한글 표 번호는 보고서에 맞게 고치세요.'],
      ['위치도 내보내기', '부재처짐·부동침하·기울기 조사위치도를 종류마다 파일 하나로 만듭니다. PDF·JPG·DXF 중에서 고릅니다.']]],
    ['mwall', '채움벽·허리벽', [
      ['벽 긋기', '[벽 긋기]를 켜고 벽의 시작과 끝을 누르거나 끌어서 긋습니다. 거의 가로·세로면 곧게 맞춰집니다. 저장하면 바로 다음 벽을 그을 수 있고, 끝내려면 [끄기]를 누릅니다.'],
      ['적는 내용', '종류(허리벽·채움벽·상부 채움벽), 기호(P-1, F-1 …), 두께, 높이, 상태를 고릅니다. 이미 쓴 기호를 누르면 두께와 높이까지 같이 들어갑니다. 바로 앞 벽의 값도 이어받습니다.'],
      ['상태', '고르지 않으면 평가요령 기본값(채움벽 불량, 허리벽 양호)으로 보고 결과표에 괄호로 적습니다.'],
      ['색과 범례', '색은 종류와 기호에 따라 정해지고, 도면 왼쪽 아래에 범례가 자동으로 생깁니다.'],
      ['고치기', '벽을 누르면 입력창이 열립니다. 벽을 끌면 옮겨지고, 끝을 끌면 길이가 바뀝니다.'],
      ['결과표 · 위치도 내보내기', '범례별 개수와 벽 목록을 엑셀이나 PDF 로 만들고, 범례가 든 조사위치도를 PDF·JPG·DXF 로 만듭니다.']]],
    ['eqty', '수량선정', [
      ['건물 조건', '과업, 층수, 대장 연면적, 구조형식을 적으면 표본층 수와 시험별 최소 수량이 나옵니다.'],
      ['시험 고르기', '체크한 시험만 셉니다.'],
      ['찍은 마킹', '장비위치도에 찍은 개수입니다. 모자라면 빨간 글씨로 몇 개 부족한지, 다 찍었으면 [채움]으로 나옵니다. 위쪽 줄에 모자란 시험을 모아 보여 줍니다.'],
      ['고르게 찍기', '건물 전체 합으로 견주므로, 표본층마다 고르게 찍었는지는 따로 확인하세요.'],
      ['기울기 · 부동침하 · 처짐', '변형 및 기울기에서 찍은 개수가 나옵니다. 부동침하는 X·Y 방향 각각 2개소가 안 되면 부족하다고 나옵니다.']]],
    ['keys', '단축키', [
      ['', '어디서나'],
      ['Ctrl + S', '저장. 편집 창에 고친 내용이 있으면 그 창을 저장합니다.'],
      ['Ctrl + Z', '되돌리기'], ['Ctrl + Y', '되돌린 것 다시 실행 (Ctrl + Shift + Z 도 같음)'],
      ['Ctrl + F', '결함조사지 · 장비조사표 검색'], ['Ctrl + P', '내보내기. 위치도, 결함조사지 엑셀, 장비조사표 PDF'],
      ['Alt + 1~7', '홈 · 결함위치도 · 결함조사지 · 장비위치도 · 장비조사표 · 변형 및 기울기 · 수량선정'],
      ['PgUp · PgDn', '윗층 · 아래층'], ['Esc', '열린 창 닫기. 고친 내용이 있으면 저장할지 묻습니다.'], ['F1', '가이드'],
      ['', '목록에서'],
      ['↑ · ↓', '위아래 줄 고르기. 편집 창이 열려 있으면 그 결함으로 바뀝니다.'], ['Enter', '고른 줄 편집'], ['Delete · ←', '고른 줄 삭제 (← 는 백스페이스). 지우기 전에 묻습니다.'],
      ['', '위치도에서'],
      ['1', '마킹 추가'], ['2', '덮개 (장비위치도에서는 장비 고르기)'], ['3', '범위 마킹'], ['4', '선 마킹'], ['5', '전경'], ['Z', '취소 (되돌리기)'],
      ['+ · − · 0', '도면 확대 · 축소 · 전체 보기'],
      ['', '글자를 치는 중에는 글자 입력이 먼저입니다.']]]
  ];
  if (!PC) GUIDE = GUIDE.filter(function (g) { return g[0] !== 'keys'; }); // 단축키는 PC 판에만
  // 단축키 목록은 지금 쓰는 키로 만든다 (설정 > 단축키 에서 바꿀 수 있음, 2026-12-21)
  function keyItems() {
    function k(id) { return HK.keys(id).filter(Boolean).map(HK.nice).join(' · ') || '(없음)'; }
    function row(id, txt) { return [k(id), txt || HK.ACTIONS[id].name]; }
    var out = [['', '어디서나'], row('save', '저장. 편집 창에 고친 내용이 있으면 그 창을 저장합니다.'), row('undo'), row('redo', '되돌린 것 다시 실행'),
      row('search', '결함조사지 · 장비조사표 검색'), row('export', '내보내기. 위치도, 결함조사지 엑셀, 장비조사표 PDF')];
    HK.ids('nav').forEach(function (id) { if (HK.label(id)) out.push(row(id, HK.ACTIONS[id].name + ' 화면으로')); });
    out.push(row('floor.up'), row('floor.down'), ['Esc', '열린 창 닫기. 고친 내용이 있으면 저장할지 묻습니다.'], row('guide'),
      ['', '목록에서'], ['↑ · ↓', '위아래 줄 고르기. 편집 창이 열려 있으면 그 결함으로 바뀝니다.'], ['Enter', '고른 줄 편집'], ['Delete · ←', '고른 줄 삭제 (← 는 백스페이스). 지우기 전에 묻습니다.'],
      ['', '위치도에서']);
    HK.ids('plan').forEach(function (id) { out.push(row(id)); });
    out.push(['', '변형 및 기울기 · 채움벽·허리벽에서']);
    ['deform.sag', 'deform.settle', 'deform.tilt', 'mwall.wall', 'dfw.table'].forEach(function (id) { out.push(row(id)); });
    out.push([k('plan.undo'), '바로 전 것 취소. 처짐·부동침하를 찍는 중에도 됩니다.'], ['Esc', '찍던 것 끝내기. 적던 값은 저장됩니다.']);
    if (DM.cadMouse && DM.cadMouse.on()) out.push(['', '도면에서 마우스 (CAD 방식)'], ['휠', '돌리면 확대·축소, 누른 채 끌면 이동'],
      ['왼쪽 버튼', '빈 곳에서 끌거나, 한 번 누르고 다른 곳을 또 누르면 영역 선택. 왼쪽→오른쪽(파랑)은 다 들어온 것만, 오른쪽→왼쪽(초록)은 걸친 것도 고릅니다.'],
      ['Shift + 고르기', '고른 것에서 빼기. 마킹 하나를 Shift 나 Ctrl 과 함께 누르면 하나씩 고릅니다.'], ['고른 뒤', '하나를 끌면 모두 이동, Delete 삭제, Esc 해제. Ctrl+A 는 이 층 모두'],
      ['오른쪽 버튼', '하던 것 끝내기. 하던 것이 없으면 바로 전에 쓴 도구 다시 켜기'], ['포인터 모양', '[설정 > 마우스]에서 화살표와 십자선(CAD) 중에 고릅니다.'], ['', '도면 보기']);
    out.push(row('zoom.in', '도면 확대'), row('zoom.out', '도면 축소'), row('zoom.fit', '도면 전체 보기'),
      ['', '키는 [설정 > 단축키]에서 바꿀 수 있습니다. 글자를 치는 중에는 글자 입력이 먼저입니다.']);
    return out;
  }
  HK.onChange(function () { var bar = planBar(); if (bar && drawTab()) decorate(bar); });
  var guideS = null;
  function openGuide() {
    if (guideS && guideS.box.isConnected) return;
    GUIDE.forEach(function (g) { if (g[0] === 'keys') g[2] = keyItems(); }); // 바꾼 키로 (2026-12-21)
    var now = DM.activeTab && DM.activeTab(), cur = GUIDE.some(function (g) { return g[0] === now; }) ? now : 'home';
    var tabs = el('div', 'dmx-gtabs', null, { role: 'tablist' }), list = el('div', 'dmx-glist');
    function draw() {
      tabs.textContent = ''; list.textContent = '';
      GUIDE.forEach(function (g) {
        tabs.appendChild(el('button', g[0] === cur ? 'on' : '', g[1], { type: 'button', role: 'tab', 'aria-selected': g[0] === cur ? 'true' : 'false', onclick: function () { cur = g[0]; draw(); } }));
        if (g[0] === cur) g[2].forEach(function (x) { list.appendChild(el('div', 'dmx-gi' + (cur === 'keys' ? ' key' : '') + (x[0] ? '' : ' note'), [x[0] ? el('b', '', x[0]) : null, el('span', '', x[1])])); });
      });
      list.scrollTop = 0; var onT = tabs.querySelector('.on'); if (onT && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = onT.offsetLeft - (tabs.clientWidth - onT.offsetWidth) / 2; // 탭이 많아 넘치면 고른 탭이 가운데로 (2026-12-28)
    }
    draw();
    guideS = DM.ui.sheet('가이드', el('div', 'dmx-guidebox', [tabs, list]));
    guideS.box.parentNode.classList.add('modal', 'dmx-guidew');
    draw(); // 창이 뜬 뒤라야 탭 폭을 잴 수 있음
  }
  var guideB = el('button', 'dmx-hand dmx-guide', '가이드', { title: '화면별 사용법 보기', 'aria-label': '가이드', onclick: openGuide });
  document.body.appendChild(guideB);
  function syncHand() {
    var left = S.settings && S.settings.hand === 'left';
    document.documentElement.setAttribute('data-hand', left ? 'left' : 'right');
    handB.classList.toggle('on', !!left);
    handB.style.display = guideB.style.display = on() ? '' : 'none';
  }
  syncHand();
  var sset = S.saveSettings; // 설정 화면에서 바꿔도 바로 맞춘다
  S.saveSettings = function () { var r = sset.apply(S, arguments); syncHand(); return r; };

  /* ---------- 단축키 (2026-12-10 사용자: "CTRL S 누르면 저장 / CTRL Z 누르면 되돌리기") ----------
     Ctrl+S: 앱은 바뀔 때마다 자동 저장한다. 저장이 실패해 있으면 [다시 저장](S.retrySave)과 같고, 아니면 진행 중인 저장을 기다려 '저장됨' 안내.
             브라우저의 '페이지 저장' 창은 막는다.
     Ctrl+Z: 위치도 [↶ 취소]·결함조사지 [실행 취소]와 같은 S.undo. 글자 입력칸에 있을 때는 그 칸의 글자 되돌리기(브라우저 기본)로 둔다.
             입력창(편집 시트)이 열려 있으면 하지 않는다(열린 창 내용과 어긋나지 않게). */
  function toast(m) { if (DM.ui && DM.ui.toast) DM.ui.toast(m); }
  function typing(e) { var t = e.target; return t && (t.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t.tagName) || (t.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file)$/.test(t.type))); }
  document.addEventListener('keydown', function (e) {
    if (!PC) return;
    if (HK.capturing()) return; // 단축키 바꾸는 중
    // 처짐·부동침하를 찍는 중: 버튼 대신 입력판이 떠 있으므로 취소 키는 입력판의 [취소]로 (값 칸에 있어도. 숫자로 바꿔 둔 키는 값으로)
    var ub = document.querySelector('#main .df-ent .df-undo');
    if (ub && onlyEd() && !e.isComposing && HK.match(e, ['plan.undo']) && !(typing(e) && (!e.target.closest('.df-ent') || /^[\d.\-]$/.test(e.key)))) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat && !ub.disabled) ub.click();
      return;
    }
    // 편집 단축키 (위치도에서만, 입력 중에는 안 함. 편집 창이 열려 있으면 leaveEd 로)
    var pid = !e.repeat && on() && drawTab() && !typing(e) && onlyEd() ? HK.match(e, HK.tabIds(drawTab())) : null;
    if (pid) {
      var find = function () {
        var bar = planBar();
        return bar && HK.sels(pid).map(function (s) { return bar.querySelector(s.replace(/^\.planbar /, '')); }).filter(Boolean)[0];
      };
      var hit = find();
      if (hit) { e.preventDefault(); if (!hit.disabled) leaveEd(function () { var b = find(); if (b && !b.disabled) b.click(); }); return; }
    }
    var k = HK.match(e, ['save', 'undo']);
    if (k && typing(e) && HK.plain(e)) return; // 글자 칸에서는 꾸밈 키 없는 키를 글자로
    if (k === 'save') {
      e.preventDefault();
      if (e.repeat || !S.project) return;
      var ed = onlyEd() && edOpen(); // 편집 창에 고친 게 있으면 그 창의 [저장]
      if (ed && edDirty(ed) && saveBtn(ed)) { saveBtn(ed).click(); setTimeout(function () { var ok = function () { toast(S.unsaved ? '저장하지 못했습니다. 화면 위 안내를 확인해 주세요.' : '저장했습니다.'); }; Promise.resolve(S._q).then(ok, ok); }, 100); return; }
      if (S.unsaved) { S.retrySave().then(function () { toast(S.unsaved ? '저장하지 못했습니다. 화면 위 안내를 확인해 주세요.' : '저장했습니다.'); }); return; }
      (S._q || Promise.resolve()).then(function () { toast('저장됨 — 바뀐 내용은 자동으로 저장됩니다.'); });
      return;
    }
    if (k === 'undo') {
      if (typing(e)) return;
      e.preventDefault();
      if (e.repeat || !S.project) return;
      if (!(on() && (screen() || inSheet()) ? onlyEd() : !document.querySelector('.sheet-back'))) { toast('입력창을 닫은 뒤 되돌려 주세요.'); return; }
      if (!S._undo || !S._undo.length) { toast('되돌릴 것이 없습니다.'); return; }
      leaveEd(function () { S.undo().then(function () { toast('되돌렸습니다.'); }); });
    }
  }, true);

  /* ---------- 단축키 더 (2026-12-10 사용자: "추천이랑 있으면 편한 것 단축키들은 추가하자 / ESC도 추가하고 경고창 띄우는 방식으로") ----------
     Ctrl+Y·Ctrl+Shift+Z 다시 실행 · Ctrl+F 결함조사지 검색 · ↑↓ 위아래 결함 · Enter 편집 · Delete·Backspace 삭제(앱 확인창) · + − 0 확대·축소·전체 보기
     PageUp/Down 윗층·아래층 · Alt+1~5 화면 바꾸기 · F1 가이드 · Ctrl+P 내보내기 · Esc 닫기(고친 게 있으면 '저장 확인')
     모두 앱에 있는 버튼·함수를 부른다. 글자 칸에 있을 때는 ↑↓·Enter·Delete·+−0·PageUp/Down 을 쓰지 않는다. 다른 창이 떠 있으면(편집 창 하나만 빼고) 안 한다. */
  function tabNow() { return DM.activeTab ? DM.activeTab() : ''; }
  function letter(e) { var m = /^Key([A-Z])$/.exec(e.code || ''); return m ? m[1].toLowerCase() : String(e.key || '').toLowerCase(); } // 한글 입력 상태에서도 되게
  function calm() { return onlyEd() && !document.querySelector('.lightbox'); } // 편집 창 말고 다른 창이 없음
  function sayLast(p, m) { Promise.resolve(p).then(function () { if (m) toast(m); }, function (err) { toast('하지 못했습니다: ' + (err && err.message || err)); }); }
  // 지금 화면의 목록: ids = 보이는 순서, sel = 고른 것, row(id) = 그 줄
  function listNow() {
    var a = tabNow(), q = inList() ? (LV().mode === 'list' ? '.dmx-dl tr.r' : null) : screen() ? '.dmx-panel .dmx-row' : null;
    if (!q || !S.project) return null;
    var ids = [].map.call(document.querySelectorAll(q + '[data-id]'), function (x) { return x.getAttribute('data-id'); }), c = edOpen();
    if (!ids.length && c && screen()) ids = (a === 'plan' ? floorRows() : floorEquips()).map(function (x) { return x.id; }); // 다른 탭(범례·도구)을 보는 중에 마킹을 눌러 연 창
    if (!ids.length) return null;
    var row = function (id) { return document.querySelector(q + '[data-id="' + id + '"]'); };
    var f = document.activeElement && document.activeElement.closest ? document.activeElement.closest(q + '[data-id]') : null;
    var cur = c ? c.id : f ? f.getAttribute('data-id') : inList() ? LV().sel : sel[a];
    return { kind: a === 'plan' || a === 'sheet' ? 'd' : 'e', ids: ids, cur: ids.indexOf(cur) >= 0 ? cur : null, row: row, tab: a };
  }
  function selectIn(L, id) { // 고르기만 (도면은 안 움직이고 깜빡이기만)
    if (inList()) { LV().sel = id; markRow(); } else sel[L.tab] = id;
    var r = L.row(id); if (!r) return;
    if (screen()) { markSel(r); if (!edOpen()) pulse((L.kind === 'd' ? '.mk' : '.eq') + '[data-id="' + id + '"]'); }
    r.focus({ preventScroll: true }); r.scrollIntoView({ block: 'nearest' });
  }
  function openIn(L, id) { switchTo(L.kind, id); }
  function moveSel(d) {
    var L = listNow(); if (!L) return false;
    var i = L.ids.indexOf(L.cur), j = i < 0 ? (d > 0 ? 0 : L.ids.length - 1) : i + d;
    if (j < 0 || j >= L.ids.length) return true;
    var id = L.ids[j];
    if (edOpen()) leaveEd(function () { openIn(L, id); selectIn(L, id); }, '저장하고 열기'); // 창이 열려 있으면 그 자리에서 다음 결함으로
    else selectIn(L, id);
    return true;
  }
  function delSel() {
    var c = edOpen(), b = c && c.back.querySelector('.sheet-foot .btn.danger');
    if (b) { b.click(); return true; } // 편집 창의 [삭제] (앱이 확인을 물음)
    var L = listNow(); if (!L || !L.cur) return false;
    var x = (L.kind === 'd' ? S.defects : S.equips).find(function (y) { return y.id === L.cur; }); if (!x) return false;
    DM.ui.confirm('No.' + x.no + (L.kind === 'd' ? ' 결함 행을' : ' 장비조사 행을') + ' 삭제할까요? ' + (L.kind === 'd' ? '(실행 취소 가능)' : '(위치도 마킹도 함께 삭제, 실행 취소 가능)'), '삭제', true).then(function (ok) {
      if (ok && edOpen()) closeBack(edOpen().back);
      if (ok) sayLast(L.kind === 'd' ? S.removeDefects([x.id]) : S.removeEquips([x.id]), '삭제했습니다. Ctrl+Z 로 되돌릴 수 있습니다.');
    });
    return true;
  }
  function stepFloor(d) {
    var up = DM.floorsBottomUp(S.project.floors), i = up.indexOf(S.project.activeFloor), to = up[i + d];
    if (i < 0 || !to) { toast(d > 0 ? '맨 위층입니다.' : '맨 아래층입니다.'); return; }
    leaveEd(function () {
      var b = screen() && document.querySelectorAll('.planbar .tb-step')[d > 0 ? 0 : 1]; // 위치도는 앱의 ▲▼ 그대로
      if (b && !b.disabled) b.click(); else sayLast(S.setActiveFloor(to));
    }, '저장하고 이동');
  }
  function goSearch() {
    function focusQ() {
      var main = document.getElementById('main');
      if (LV().mode !== 'list') { LV().mode = 'list'; (inEq() ? eqDraw : sheetDraw)(main); }
      var q = main.querySelector('.dmx-q'); if (q) { q.focus(); q.select(); }
    }
    if (inList() && LV().mode === 'list') { focusQ(); return; } // 편집 창은 그대로 두고 검색만
    leaveEd(function () { if (!inList()) DM.go('sheet'); setTimeout(focusQ, 60); }, '저장하고 이동');
  }
  function doExport() {
    leaveEd(function () {
      var a = tabNow(), b = null;
      function by(list, re) { return [].filter.call(list, function (x) { return re.test(x.textContent.trim()); })[0]; }
      if (/^(deform|mwall)$/.test(a)) b = document.querySelector('.tb-dfx');
      else if (screen()) b = by(harvestMore(), /^위치도 내보내기/); // 옮겨 온 항목이 아니라 새로 하나 가져와 누른다
      else if (a === 'sheet') b = by(document.querySelectorAll('.dmx-bar .btn'), /^엑셀·한글 내보내기/);
      else if (a === 'esheet') b = by(document.querySelectorAll('.dmx-bar .btn'), /^PDF 출력/);
      if (b && !b.disabled) b.click(); else toast(screen() ? '도면을 불러온 뒤 내보낼 수 있습니다.' : '이 화면에는 내보낼 것이 없습니다.');
    });
  }
  document.addEventListener('keydown', function (e) {
    if (!PC || !on() || e.isComposing || e.defaultPrevented) return;
    var ctrl = e.ctrlKey || e.metaKey, k = e.key, ty = typing(e), hit = false;
    function eat() { e.preventDefault(); e.stopImmediatePropagation(); }
    if (k === 'Escape') {
      var p = document.querySelector('.dmx-pop.open'); if (p) { p.classList.remove('open'); eat(); return; }
      var c = calm() && edOpen();
      if (c && c.back.__dm && c.back.__dm.canBack()) { eat(); if (!e.repeat) stepBack(c); return; }
      var band = !c && calm() && /^(deform|mwall)$/.test(tabNow()) && document.querySelector('#main .plan-ov .plan-hint.on'); // 찍던 것 끝내기 (오른쪽 버튼과 같음: 적던 값은 저장)
      if (band) { eat(); var fb = document.querySelector('.df-ent .df-eb.go:not(:disabled)') || document.querySelector('.df-ent .df-off') || band.querySelector('.band-off'); if (!e.repeat && fb) fb.click(); return; }
      if (c && edDirty(c)) { eat(); if (!e.repeat) leaveEd(null, '저장하고 닫기'); } // 고친 게 없으면 앱이 하던 대로 닫힘
      return;
    }
    if (HK.capturing()) return; // 단축키 바꾸는 중
    var id = HK.match(e, ['guide', 'search', 'export', 'redo', 'floor.up', 'floor.down', 'zoom.in', 'zoom.out', 'zoom.fit'].concat(HK.ids('nav')));
    if (id && ty && HK.plain(e)) id = null; // 글자 칸에서는 꾸밈 키 없는 키를 글자로
    if (id === 'guide') { eat(); if (!e.repeat && calm()) openGuide(); return; }
    var nm = /^nav\.(\d+)$/.exec(id || '');
    if (nm) {
      eat(); if (e.repeat || !calm()) return;
      var lb = HK.ACTIONS[id].name;
      leaveEd(function () { var b = [].filter.call(document.querySelectorAll('.nav-btn'), function (x) { return x.getAttribute('aria-label') === lb; })[0]; if (b) b.click(); }, '저장하고 이동');
      return;
    }
    if (id === 'search') { eat(); if (!e.repeat && S.project && calm()) goSearch(); return; }
    if (id === 'export') { eat(); if (!e.repeat && calm()) { if (S.project) doExport(); else toast('프로젝트를 먼저 열어 주세요.'); } return; }
    if (id !== 'redo' && (e.altKey || ctrl) && !/^(floor|zoom)\./.test(id || '')) return;
    if (id === 'redo') {
      {
        if (ty) return; // 글자 칸은 그 칸의 글자 다시 실행
        eat(); if (e.repeat || !S.project) return;
        if (!calm()) { toast('입력창을 닫은 뒤 다시 실행해 주세요.'); return; }
        if (!S._redo || !S._redo.length) { toast('다시 실행할 것이 없습니다.'); return; }
        leaveEd(function () { if (S._redo.length) sayLast(S.redo(), '다시 실행했습니다.'); else toast('저장한 내용이 있어 다시 실행할 것이 없습니다.'); });
      }
      return;
    }
    if (ty || !S.project || !calm()) return;
    if (id === 'floor.up' || id === 'floor.down') { if (!/^(home|settings|eqty)$/.test(tabNow())) { hit = true; if (!e.repeat) stepFloor(id === 'floor.up' ? 1 : -1); } }
    else if (id && /^zoom\./.test(id)) { var z = drawTab() && document.querySelectorAll('.plan-view .zoom-ctl .zbtn')[{ 'zoom.in': 0, 'zoom.out': 1, 'zoom.fit': 2 }[id]]; if (z) { hit = true; z.click(); } }
    else if (ctrl || e.altKey) { /* 고정 키는 꾸밈 키 없이만 */ }
    else if (k === 'ArrowDown' || k === 'ArrowUp') { if (!e.shiftKey) hit = moveSel(k === 'ArrowDown' ? 1 : -1); }
    else if (k === 'Enter') {
      if (e.target.closest && e.target.closest('button, a, [role="button"], tr[data-id], table')) return; // 줄·버튼에 놓인 Enter 는 원래대로
      var L = listNow(); if (L && L.cur && !edOpen() && !e.repeat) { hit = true; openIn(L, L.cur); }
    }
    else if (k === 'Delete' || k === 'Backspace') { if (!e.repeat) hit = delSel(); }
    if (hit) eat();
  }, true);
  // 장비조사표 [+ 행 추가] 의 편집 창도 '고친 것'을 알 수 있게 (앱 안에서 바로 여는 창이라 방금 추가한 행으로 알아낸다)
  var lastEq = null;
  if (S.addEquip && !S.addEquip.__dmx) {
    var ae = S.addEquip;
    S.addEquip = function () { var r = ae.apply(S, arguments); once('.tb-add'); return r.then(function (x) { if (x) lastEq = { id: x.id, t: Date.now() }; return x; }); };
    S.addEquip.__dmx = 1;
  }
  new MutationObserver(function (ms) {
    if (!on() || tabNow() !== 'esheet') return;
    ms.forEach(function (m) { [].forEach.call(m.addedNodes, function (n) {
      if (n.nodeType !== 1 || n.__dmxT || !n.isConnected || !n.matches('.sheet-back')) return;
      var b = n.querySelector('.sheet-head b');
      if (b && b.textContent === '장비조사 편집' && lastEq && Date.now() - lastEq.t < 3000) track('e', lastEq.id, n);
    }); });
  }).observe(document.body, { childList: true });

  var t = 0;
  new MutationObserver(function () { sheetView(); eqView(); eqLegend(); viewNames(); viewBar(); if (planBar() && !document.querySelector('.vbar > .dmx-panel, .planbar > .dmx-pb')) refresh(false); clearTimeout(t); t = setTimeout(function () { refresh(false); }, 30); })
    .observe(document.getElementById('main'), { childList: true, subtree: true });
  new MutationObserver(function () { syncHand(); sheetView(); refresh(true); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-skin'] });
  // 데이터가 바뀌면(편집·추가·층 바꾸기) 앱이 화면을 다시 그리므로 위 관찰로 다시 만든다. 같은 화면 그대로일 때를 위해 한 번 더
  if (S.on) S.on(function () { setTimeout(function () { refresh(true); }, 60); });
  sheetView(); eqView(); eqLegend(); viewNames(); viewBar(); refresh(true);
})();
