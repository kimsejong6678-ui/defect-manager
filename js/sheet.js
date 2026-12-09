/* 결함조사지 탭: PC 결함표(17컬럼) 조회·편집. 엑셀처럼 보이는 표(칸 고르기·복사), 행 열기 = 두 번 누르기 · 왼쪽 No 칸. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;

  function visibleCols() {
    var vis = (S.project.settings.visibleColumns || []);
    var cs = DM.COLUMNS.filter(function (c) { return c.key !== 'no' && vis.indexOf(c.key) >= 0; });
    // 기존 No 는 맨 왼쪽 (2026-12-09 사용자)
    return cs.filter(function (c) { return c.key === 'origNo'; }).concat(cs.filter(function (c) { return c.key !== 'origNo'; }));
  }
  function cellText(d, key) {
    if (key === 'width' || key === 'length') return DM.formatNum(d[key]);
    if (key === 'qty') return d.qty && d.qty !== '0' ? DM.formatNum(d.qty) : '-';
    var v = d[key]; return v == null || v === '' ? '' : String(v);
  }

  var onlySpecial = false; // '특이결함만 보기' (이 화면에서만, 저장 안 함)
  function render(el) {
    el.textContent = '';
    if (!S.project) { el.appendChild(h('div', { class: 'empty' }, h('p', null, '열려 있는 프로젝트가 없습니다.'), h('p', { class: 'sub' }, '홈에서 프로젝트를 만들거나 열어 주세요.'))); return; }
    var p = S.project, floor = p.activeFloor, cols = visibleCols();
    var allRows = S.defects.filter(function (d) { return d.floor === floor; });
    var rows = onlySpecial ? allRows.filter(DM.isSpecial) : allRows;

    var floorSel = h('select', { class: 'inp', 'aria-label': '층 선택', value: floor, onchange: ui.guard(function (e) { return S.setActiveFloor(e.target.value); }) },
      p.floors.map(function (f) { return h('option', { value: f }, f); }));
    var placed = allRows.filter(hasXY).length;
    var bar = h('div', { class: 'toolbar' },
      h('button', { class: 'btn jump', onclick: function () { DM.go('plan'); } }, '위치도로 가기 ›'),
      floorSel,
      h('button', { class: 'btn', onclick: function () { DM.openFloorManager(); } }, '층 관리'),
      h('button', { class: 'btn primary', onclick: ui.guard(function () { return S.addDefect().then(function (d) { openEditor(d.id); }); }) }, '+ 행 추가'),
      h('button', { class: 'btn', onclick: ui.guard(function () { return S.renumber().then(function () { ui.toast('번호를 재정렬했습니다.'); }); }) }, '번호 재정렬'),
      h('button', { class: 'btn', onclick: ui.guard(openColumnPicker) }, '컬럼 선택'),
      h('button', { class: 'btn', onclick: ui.guard(DM.openExport) }, '엑셀 내보내기'),
      DM.extraTools ? DM.extraTools.filter(function (x) { return x.where === 'sheet'; }).map(function (x) { return h('button', { class: 'btn', onclick: ui.guard(x.run) }, x.label); }) : null, // PC 판 전용 버튼 (모바일엔 없음)
      h('button', { class: 'btn ghost', disabled: !S._undo.length, onclick: ui.guard(function () { return S.undo(); }) }, '실행 취소'),
      h('button', { class: 'btn ghost', disabled: !S._redo.length, onclick: ui.guard(function () { return S.redo(); }) }, '다시 실행'));
    var opts = h('div', { class: 'toolbar sub-bar' },
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!p.settings.splitByLocation, onchange: ui.guard(function (e) { return S.setSplitByLocation(e.target.checked); }) }), '같은 층 내 위치(천장 / -)별 번호 분리'),
      // 기존 No 열 바로 끄고 켜기 (컬럼 선택과 같은 설정)
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: (p.settings.visibleColumns || []).indexOf('origNo') >= 0, onchange: ui.guard(function (e) {
        var v = (p.settings.visibleColumns || []).filter(function (k) { return k !== 'origNo'; });
        if (!e.target.checked) delete xfilter.origNo; // 안 보이는 열의 필터는 풀어 둔다
        return S.setVisibleColumns(e.target.checked ? v.concat(['origNo']) : v);
      }) }), '기존 No 보기'),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: onlySpecial, onchange: function (e) { onlySpecial = e.target.checked; render(el); } }),
        '★ 특이결함만 보기 (전체 ' + S.defects.filter(DM.isSpecial).length + '건)'),
      h('span', { class: 'sub' }, floor + ' · ' + allRows.length + '건 (전체 ' + S.defects.length + '건) · 위치도 마킹 ' + placed + '건',
        allRows.length - placed ? h('b', { class: 'warn' }, ' · 위치 미지정 ' + (allRows.length - placed) + '건') : null),
      h('button', { class: 'btn danger small', disabled: !allRows.length, onclick: ui.guard(function () {
        return ui.confirm(floor + ' 결함 ' + allRows.length + '건을 모두 삭제할까요? (실행 취소 가능)', '삭제', true).then(function (ok) { if (ok) return S.removeDefects(allRows.map(function (d) { return d.id; })); });
      }) }, floor + ' 전체 삭제'));
    el.appendChild(bar); el.appendChild(opts);

    if (onlySpecial && !rows.length) { el.appendChild(h('div', { class: 'empty' }, h('p', null, floor + '에 특이결함이 없습니다.'), h('p', { class: 'sub' }, '결함 편집창에서 녹음하거나 메모를 쓰면 여기에 모입니다.'))); return; }
    if (!rows.length) { el.appendChild(h('div', { class: 'empty' }, h('p', null, floor + '에 등록된 결함이 없습니다.'), h('p', { class: 'sub' }, '[+ 행 추가]로 첫 결함을 입력하세요.'))); return; }

    xlTable(el, rows, cols, function () { render(el); });
    focusRow(el);
  }

  /* 엑셀처럼 보이는 결함표 (2026-12-09 사용자: '결함조사지 탭 UI 를 최대한 엑셀과 비슷하게')
     - 회사 엑셀 양식 색: 머리글 = 청회색(엑셀 '텍스트 2, 40% 밝게' #8497B0, 굵게), No 칸 = 연한 청회색(#D6DCE4), 칸 선 = 가는 검은 선, 나눔고딕
     - 위쪽 이름 상자 + 수식 줄(고른 칸 주소·내용), 열 머리 A B C …, 엑셀 행 번호(머리글 2줄 → 결함은 3행부터)
     - 폭·길이·수량이 모두 보이면 머리글 2줄: '크기(mm×mm)' 아래 폭(너비)/길이/수량
     - 칸 누르기 = 고르기, Shift+누르기·끌기 = 범위, Ctrl+C / [복사] = 엑셀·한글에 붙는 탭 구분 글자, 방향키 이동
     - 행 열기(편집창) = 두 번 누르기 · Enter · 왼쪽 No 칸 누르기 */
  var xsel = null; // { r0, c0, r1, c1 } 행·열 번호(표시 순서)
  var SIZE = ['width', 'length', 'qty'];
  function colName(i) { var s = ''; i++; while (i > 0) { var m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = (i - m - 1) / 26; } return s; }
  /* 필터 (엑셀 자동 필터처럼, 2026-12-09 사용자): 머리글 칸의 ▾ → 그 열의 값 목록에서 끄고 켜기. 이 화면에서만(저장 안 함), 층을 바꿔도 유지.
     xfilter[열 key] = { 숨길 값: true } */
  var xfilter = {};
  function fval(d, key) { var v = cellText(d, key).trim(); return v === '' ? '(빈 칸)' : v; }
  function passes(d, skipKey) { return Object.keys(xfilter).every(function (k) { return k === skipKey || !xfilter[k][fval(d, k)]; }); }
  function filterOn(key) { return !!(xfilter[key] && Object.keys(xfilter[key]).length); }
  function openFilter(c, allRows, rerender) {
    // 값 목록 = 다른 열 필터를 통과한 행의 값 (엑셀과 같음)
    var cnt = {}, order = [];
    allRows.filter(function (d) { return passes(d, c.key); }).forEach(function (d) { var v = fval(d, c.key); if (!cnt[v]) { cnt[v] = 0; order.push(v); } cnt[v]++; });
    var num = order.every(function (v) { return v === '(빈 칸)' || v === '-' || !isNaN(parseFloat(v.replace(/,/g, ''))); });
    order.sort(function (a, b) { if (a === '(빈 칸)') return 1; if (b === '(빈 칸)') return -1; return num ? (parseFloat(a.replace(/,/g, '')) || 0) - (parseFloat(b.replace(/,/g, '')) || 0) : a.localeCompare(b, 'ko'); });
    var hid = Object.assign({}, xfilter[c.key] || {}), boxes = {};
    var all = h('input', { type: 'checkbox', onchange: function (e) { order.forEach(function (v) { boxes[v].checked = e.target.checked; }); } });
    function syncAll() { var n = order.filter(function (v) { return boxes[v].checked; }).length; all.checked = n === order.length; all.indeterminate = n > 0 && n < order.length; }
    var list = h('div', { class: 'xf-list' }, order.map(function (v) {
      var cb = h('input', { type: 'checkbox', checked: !hid[v], onchange: syncAll }); boxes[v] = cb;
      return h('label', { class: 'chk xf-item' }, cb, h('span', { class: 'xf-v' }, v), h('span', { class: 'sub' }, cnt[v] + '건'));
    }));
    syncAll();
    var s = ui.sheet((c.key === 'photoNo' ? '사진번호' : c.label) + ' 필터', [h('label', { class: 'chk xf-item xf-all' }, all, h('b', null, '(모두 선택)')), list], [
      h('button', { class: 'btn', onclick: function () { delete xfilter[c.key]; s.close(); rerender(); } }, '이 열 필터 해제'),
      h('button', { class: 'btn primary grow', onclick: function () {
        var nh = {}; order.forEach(function (v) { if (!boxes[v].checked) nh[v] = true; });
        // 목록에 안 보였던(다른 필터로 숨은) 값의 예전 설정은 그대로 둔다
        Object.keys(hid).forEach(function (v) { if (!(v in cnt)) nh[v] = true; });
        if (Object.keys(nh).length) xfilter[c.key] = nh; else delete xfilter[c.key];
        s.close(); rerender();
      } }, '확인')]);
  }
  function xlTable(el, allRows, cols, rerender) {
    Object.keys(xfilter).forEach(function (k) { if (!cols.some(function (c) { return c.key === k; })) delete xfilter[k]; }); // 숨긴 열의 필터는 풂
    var rows = allRows.filter(function (d) { return passes(d); });
    var nC = cols.length, nR = rows.length;
    var anyF = Object.keys(xfilter).some(filterOn);
    if (!nR) xsel = null;
    var orig = rows.map(function (d) { return allRows.indexOf(d); }); // 엑셀 행 번호는 필터로 숨겨도 원래 번호 (엑셀처럼)
    if (xsel) { xsel.r0 = Math.min(xsel.r0, nR - 1); xsel.r1 = Math.min(xsel.r1, nR - 1); xsel.c0 = Math.min(xsel.c0, nC - 1); xsel.c1 = Math.min(xsel.c1, nC - 1); }
    var keys = cols.map(function (c) { return c.key; });
    var si = keys.indexOf('width'), grouped = si >= 0 && keys[si + 1] === 'length' && keys[si + 2] === 'qty';
    // 이름 상자 · 수식 줄
    var nameBox = h('div', { class: 'xl-name' }, ''), fx = h('div', { class: 'xl-fx' }, '');
    var copyBtn = h('button', { class: 'btn small', type: 'button', onclick: function () { copySel(); } }, '복사');
    var fInfo = anyF ? h('span', { class: 'xl-finfo' }, '필터: ' + nR + ' / ' + allRows.length + '건', h('button', { class: 'btn small', type: 'button', onclick: function () { xfilter = {}; rerender(); } }, '필터 모두 해제')) : null;
    var bar = h('div', { class: 'xl-bar' }, nameBox, h('span', { class: 'xl-fxlab' }, 'fx'), fx, fInfo, copyBtn);
    function fbtn(c) {
      var on = filterOn(c.key);
      return h('button', { type: 'button', class: 'xf-btn' + (on ? ' on' : ''), title: on ? '필터 켜짐 — 눌러서 바꾸기' : '필터', 'aria-label': c.label + ' 필터', onclick: function (e) { e.stopPropagation(); openFilter(c, allRows, rerender); } }, on ? '⏷' : '▾');
    }
    // 머리글: 열 문자 줄 + 양식 머리글 (1~2줄)
    var letters = h('tr', { class: 'xl-letters' }, h('th', { class: 'stick xl-corner' }, ''), cols.map(function (c, i) {
      return h('th', { 'data-c': i, onclick: function (e) { pick(0, i, e.shiftKey, nR - 1); } }, colName(i));
    }));
    var h1 = h('tr', { class: 'xl-h1' }, h('th', { class: 'stick xl-rowh', rowspan: grouped ? 2 : 1 }, '1' + (grouped ? '\n2' : '')));
    var h2 = grouped ? h('tr', { class: 'xl-h2' }) : null;
    cols.forEach(function (c, i) {
      var lab = c.key === 'photoNo' ? '사진\n번호' : c.label;
      var light = /^(no|origNo|gridCol|fileName|folderName)$/.test(c.key);
      if (grouped && i === si) h1.appendChild(h('th', { colspan: 3, class: 'xl-hd' }, '크기(mm×mm)'));
      if (grouped && i >= si && i <= si + 2) { h2.appendChild(h('th', { class: 'xl-hd', style: { minWidth: Math.round(c.w * 1.1) + 'px' } }, h('div', { class: 'xf-cell' }, h('span', null, c.label), fbtn(c)))); return; }
      h1.appendChild(h('th', { rowspan: grouped ? 2 : 1, class: 'xl-hd' + (light ? ' light' : ''), style: { minWidth: Math.round(c.w * 1.1) + 'px' } }, h('div', { class: 'xf-cell' }, h('span', null, lab), fbtn(c))));
    });
    var first = grouped ? 3 : 2;
    var tbody = rows.map(function (d, r) {
      var mc = DM.markColor(d);
      var badge = h('span', { class: 'badge', style: { background: mc, color: DM.textOn(mc) }, title: DM.markColorName(d, S.project.settings.planLegend) }, String(d.no));
      // 위치도 마킹 여부: 핀(마킹됨) / '미지정' 표시. 위치도의 번호와 이 No 는 같은 값이다.
      var pin = hasXY(d) ? h('span', { class: 'pin on', title: '위치도에 마킹됨' }, '●')
        : h('span', { class: 'pin off', title: '위치도에 위치 미지정' }, '미지정');
      return h('tr', { 'data-id': d.id, 'data-r': r },
        h('td', { class: 'stick xl-rowh', title: '눌러서 이 행 열기 (엑셀 ' + (first + orig[r]) + '행)', onclick: function () { openEditor(d.id); } },
          h('div', { class: 'nocell' }, h('span', { class: 'xl-rn' }, String(first + orig[r])), badge, pin,
            DM.isSpecial(d) ? h('span', { class: 'spec', title: '특이결함' + ((d.audioIds || []).length ? ' · 녹음 ' + d.audioIds.length + '개' : '') + (String(d.memo || '').trim() ? ' · 메모: ' + d.memo : '') }, '★' + ((d.audioIds || []).length ? '🎙' : '') + (String(d.memo || '').trim() ? '📝' : '')) : null,
            d.newPhotoId ? ui.thumb(d.newPhotoId, 'thumb sm') : null)),
        cols.map(function (c, i) { return h('td', { class: 'c-' + c.key + (/^(no|origNo|gridCol|fileName|folderName)$/.test(c.key) ? ' light' : ''), 'data-r': r, 'data-c': i }, cellText(d, c.key)); }));
    });
    var table = h('table', { class: 'sheet-table xl', tabindex: 0 }, h('thead', null, letters, h1, h2), h('tbody', null, tbody));
    var wrap = h('div', { class: 'table-wrap xl-wrap' }, table);
    el.appendChild(bar); el.appendChild(wrap);

    function cellOf(e) { var td = e.target.closest && e.target.closest('td[data-c]'); return td && table.contains(td) ? { r: +td.getAttribute('data-r'), c: +td.getAttribute('data-c') } : null; }
    function pick(r, c, extend, r1) {
      if (extend && xsel) { xsel.r1 = r1 == null ? r : r1; xsel.c1 = c; }
      else xsel = { r0: r, c0: c, r1: r1 == null ? r : r1, c1: c };
      paint();
    }
    function box() { return xsel && { r0: Math.min(xsel.r0, xsel.r1), r1: Math.max(xsel.r0, xsel.r1), c0: Math.min(xsel.c0, xsel.c1), c1: Math.max(xsel.c0, xsel.c1) }; }
    function paint() {
      [].forEach.call(table.querySelectorAll('.sel,.sel-a,.sel-h'), function (x) { x.classList.remove('sel', 'sel-a', 'sel-h'); });
      var b = box();
      if (!b) { nameBox.textContent = ''; fx.textContent = ''; copyBtn.disabled = true; return; }
      for (var r = b.r0; r <= b.r1; r++) for (var c = b.c0; c <= b.c1; c++) {
        var td = tbody[r] && tbody[r].children[c + 1]; if (td) td.classList.add('sel');
      }
      var a = tbody[xsel.r0] && tbody[xsel.r0].children[xsel.c0 + 1]; if (a) a.classList.add('sel-a');
      for (var c2 = b.c0; c2 <= b.c1; c2++) { var lt = letters.children[c2 + 1]; if (lt) lt.classList.add('sel-h'); }
      for (var r2 = b.r0; r2 <= b.r1; r2++) if (tbody[r2]) tbody[r2].children[0].classList.add('sel-h');
      var ref = colName(b.c0) + (first + orig[b.r0]) + (b.r0 !== b.r1 || b.c0 !== b.c1 ? ':' + colName(b.c1) + (first + orig[b.r1]) : '');
      nameBox.textContent = ref + (b.r0 !== b.r1 || b.c0 !== b.c1 ? '  (' + (b.r1 - b.r0 + 1) + '행 × ' + (b.c1 - b.c0 + 1) + '열)' : '');
      fx.textContent = cellText(rows[xsel.r0], cols[xsel.c0].key);
      copyBtn.disabled = false;
    }
    // 엑셀·한글에 붙여 넣는 글자: 칸은 탭, 줄은 줄바꿈 (탭·줄바꿈이 든 내용은 빈칸으로)
    function copySel() {
      var b = box(); if (!b) return;
      var lines = [];
      for (var r = b.r0; r <= b.r1; r++) {
        var line = [];
        for (var c = b.c0; c <= b.c1; c++) line.push(cellText(rows[r], cols[c].key).replace(/[\t\r\n]+/g, ' '));
        lines.push(line.join('\t'));
      }
      var txt = lines.join('\r\n'), n = (b.r1 - b.r0 + 1) * (b.c1 - b.c0 + 1);
      function done() { ui.toast(n + '칸을 복사했습니다. 엑셀·한글 표에서 붙여 넣으세요.'); }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback); else fallback();
      function fallback() {
        var ta = h('textarea', { style: { position: 'fixed', left: '-9999px' } }); ta.value = txt; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); done(); } catch (e) { ui.toast('복사하지 못했습니다.'); } ta.remove();
      }
    }
    var drag = null;
    table.addEventListener('pointerdown', function (e) {
      var p = cellOf(e); if (!p) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      pick(p.r, p.c, e.shiftKey);
      drag = e.pointerType === 'mouse' ? p : null; // 손가락은 끌면 화면 이동 (손가락 범위 고르기 = 열 문자 누르기 · 키보드 Shift)
      if (drag) window.addEventListener('pointerup', function () { drag = null; }, { once: true });
      table.focus({ preventScroll: true });
    });
    table.addEventListener('pointermove', function (e) {
      if (!drag) return; var p = cellOf(e); if (!p) return;
      if (xsel.r1 !== p.r || xsel.c1 !== p.c) { xsel.r1 = p.r; xsel.c1 = p.c; paint(); }
    });
    table.addEventListener('dblclick', function (e) { var p = cellOf(e); if (p) openEditor(rows[p.r].id); });
    table.addEventListener('keydown', function (e) {
      if (!xsel) return;
      var mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key];
      if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) { e.preventDefault(); copySel(); return; }
      if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) { e.preventDefault(); xsel = { r0: 0, c0: 0, r1: nR - 1, c1: nC - 1 }; paint(); return; }
      if (e.key === 'Enter') { e.preventDefault(); openEditor(rows[xsel.r0].id); return; }
      if (e.key === 'Escape') { xsel = null; paint(); return; }
      if (!mv) return;
      e.preventDefault();
      if (e.shiftKey) { xsel.r1 = clamp(xsel.r1 + mv[0], nR); xsel.c1 = clamp(xsel.c1 + mv[1], nC); }
      else { var r = clamp(xsel.r0 + mv[0], nR), c = clamp(xsel.c0 + mv[1], nC); xsel = { r0: r, c0: c, r1: r, c1: c }; }
      paint();
      var t = tbody[xsel.r1] && tbody[xsel.r1].children[xsel.c1 + 1]; if (t) t.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    function clamp(v, n) { return Math.max(0, Math.min(n - 1, v)); }
    paint();
  }
  function hasXY(d) { return typeof d.x === 'number' && typeof d.y === 'number'; }
  // 위치도에서 [결함표에서 보기]로 왔을 때: 그 행으로 스크롤하고 잠시 강조
  function focusRow(el) {
    var id = DM.takeFocus('sheet');
    if (!id) return;
    var tr = el.querySelector('tr[data-id="' + id + '"]');
    if (!tr) return;
    tr.classList.add('focus');
    tr.scrollIntoView({ block: 'center', inline: 'nearest' });
    setTimeout(function () { tr.classList.remove('focus'); }, 2500);
  }

  function openColumnPicker() {
    var cur = S.project.settings.visibleColumns.slice(), boxes = {};
    var list = h('div', { class: 'col-list' }, DM.COLUMNS.filter(function (c) { return c.key !== 'no'; }).map(function (c) {
      var cb = h('input', { type: 'checkbox', checked: cur.indexOf(c.key) >= 0 }); boxes[c.key] = cb;
      return h('label', { class: 'chk' }, cb, c.label);
    }));
    var s = ui.sheet('표시할 컬럼', [h('p', { class: 'sub' }, 'No는 항상 표시됩니다.'), list], [
      h('button', { class: 'btn', onclick: function () { Object.keys(boxes).forEach(function (k) { boxes[k].checked = true; }); } }, '모두 선택'),
      h('button', { class: 'btn primary', onclick: ui.guard(function () {
        var keys = ['no'].concat(Object.keys(boxes).filter(function (k) { return boxes[k].checked; }));
        s.close(); return S.setVisibleColumns(keys);
      }) }, '적용')]);
  }

  // remote(보조 기기): { row: 원본에서 받은 행, floors, onSave(patch) → Promise } — 같은 입력 화면으로 원본 기기의 행을 고친다
  // preset: 단계별 입력(quickDefect)에서 고른 값. 편집창에 미리 채워 두고, [저장]을 눌러야 반영된다
  function openEditor(id, remote, preset) {
    var src = remote ? remote.row : S.defects.find(function (d) { return d.id === id; });
    if (!src) return;
    var d = Object.assign({}, src, preset || {}), body = h('div', { class: 'form' }), sh;
    if (!(d.typeVer >= DM.TYPE_VER)) DM.migrateType(d); // 예전 행: 결함표 글자는 그대로 두고 새 값으로 옮김
    // 현장 전용 항목: 단계별 입력에서 [이 현장 목록에 추가] 한 것 + 이 창의 체크 → 저장할 때 현장 목록에
    var addCustom = (d._addCustom || []).slice(), addOn = {}; delete d._addCustom;
    function custItems() { return (remote ? remote.customItems : S.project.settings.customItems) || {}; }
    function takeAdds() {
      var l = addCustom.slice();
      Object.keys(addOn).forEach(function (key) { if (addOn[key] && String(d[key] || '').trim()) l.push({ k: addOn[key], t: String(d[key]).trim() }); });
      return l;
    }
    function addChk(key, ck) {
      var cb = h('input', { type: 'checkbox', checked: !!addOn[key], onchange: function (e) { addOn[key] = e.target.checked ? ck : null; } });
      return h('label', { class: 'chk fld full' }, cb, '이 현장 목록에 추가 (다음부터 ★ 버튼으로)');
    }
    var causeOwn = d.cause && DM.CAUSES.indexOf(d.cause) < 0;
    function causeField() {
      var sel = h('select', { class: 'inp', onchange: function (e) {
        causeOwn = e.target.value === '+입력';
        d.cause = causeOwn ? '' : e.target.value; build();
      } }, DM.CAUSE_RANKS.map(function (r) {
        return h('optgroup', { label: r.label }, r.list.map(function (x) { return h('option', { value: x }, x); }));
      }).concat([h('option', { value: '+입력' }, '직접 입력')]));
      sel.value = causeOwn ? '+입력' : (d.cause || DM.DEFAULT_CAUSE);
      return [h('label', { class: 'fld full' }, h('span', null, '발생원인'), sel), causeOwn ? field('발생원인 직접 입력', 'cause', { full: true }) : null];
    }
    // 부재·구분·기본 결함을 바꾸면 그 아래 고른 값을 비운다
    function typeReset(level) {
      return function () {
        if (level === 'member') d.nonStructSub = DM.isNS(d) ? DM.nsOptions(d.location)[0] : '없음';
        if (level !== 'base') { d.defectType = DM.fixedBase(d) || DM.baseOptions(d)[0]; d.customType = ''; }
        d.defectSub = d.defectType === '균열' || d.defectType === '누수흔적' ? '-' : ''; d.customSub = ''; d.crackSub = ''; d.customCrack = '';
        if (d.nonStructSub === '이질접합부 이격' && DM.isNS(d) && !d.width) d.width = '-';
      };
    }
    function crackOfFinish() { return d.defectType === '마감재' && d.location !== '천장' && DM.splitSub(d.defectSub).indexOf('균열') >= 0; }
    // 추가 결함: 버튼 불 켜기 (수직·수평·경사만 함께, 그 밖 규칙은 DM.toggleSub)
    function subChips(key, label, opts, mode) {
      if (!opts) return null;
      var cur = DM.splitSub(d[key]);
      return h('div', { class: 'fld full' }, h('span', null, label + (mode === 'one' ? '' : ' (여러 개)')),
        h('div', { class: 'qk-row' }, opts.map(function (o) {
          var on = cur.indexOf(o) >= 0;
          return h('button', { type: 'button', class: 'btn small qk-opt' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: function () {
            d[key] = DM.toggleSub(mode, cur, o).join('|');
            if (/누수/.test(o) && !on && (!d.leak || d.leak === '-')) d.leak = '흔적있음';
            build();
          } }, DM.optLabel(o));
        })));
    }

    function field(label, key, o) {
      o = o || {};
      var ctl;
      if (o.options) {
        // 선택지에 없는 기존 값(가져온 데이터 등)은 맨 앞에 넣어 그대로 보이게 한다
        var opts = o.options.slice(), v = d[key] == null ? '' : String(d[key]);
        if (v && opts.indexOf(v) < 0) opts.unshift(v);
        ctl = h('select', { class: 'inp', value: v, onchange: function (e) { var was = d[key]; d[key] = e.target.value; if (o.onset && was !== d[key]) o.onset(); if (o.rebuild) build(); } },
          opts.map(function (x) { return h('option', { value: x }, DM.optLabel(x)); }));
      } else if (o.num) {
        // 폭·길이·수량: 치는 대로 1,000 처럼 쉼표, 키패드 [다음]으로 다음 칸, 수량에서 [완료]
        ctl = DM.numInput(h('input', { class: 'inp', type: 'text', value: d[key] == null ? '' : d[key], placeholder: o.ph || '' }), {
          last: !o.next,
          next: o.next ? function () { return body.querySelector('input[data-k="' + o.next + '"]'); } : null,
          onValue: function (v) { d[key] = v; if (o.live) liveColor(); },
        });
        ctl.setAttribute('data-k', key);
      } else {
        ctl = h('input', { class: 'inp', type: 'text', value: d[key] == null ? '' : d[key], inputmode: 'text', placeholder: o.ph || '', oninput: function (e) { d[key] = e.target.value; if (o.live) liveColor(); } });
      }
      return h('label', { class: 'fld' + (o.full ? ' full' : '') }, h('span', null, label), ctl);
    }
    var headEl = null, colorEl = null;
    function rowHead() {
      return h('div', { class: 'row-head' },
        h('span', { class: 'badge big', style: { background: DM.markColor(d, lgOf()), color: DM.textOn(DM.markColor(d, lgOf())) } }, String(d.no)),
        h('div', null, h('b', null, d.typeShape || '(유형 미입력)'), h('div', { class: 'sub' }, '마킹 색: ' + DM.markColorName(d, lgOf()) + ' · 위치도: ' + (typeof d.x === 'number' ? '지정됨' : '미지정') + ' · 번호는 저장 시 층별로 자동 정리됩니다')));
    }
    // 폭을 입력하는 동안에도 자동 마킹 색(머리 배지·색 칩)을 바로 바꾼다 (입력칸은 그대로 두어 글자 입력이 끊기지 않게)
    function liveColor() {
      if (!headEl || !colorEl) return;
      DM.refreshType(d);
      var nh = rowHead(), nc = colorRow();
      headEl.replaceWith(nh); colorEl.replaceWith(nc); headEl = nh; colorEl = nc;
    }
    function build() {
      DM.refreshType(d);
      var f = field;
      body.textContent = '';
      headEl = rowHead();
      body.appendChild(headEl);
      var g = h('div', { class: 'grid' });
      [
        f('층', 'floor', { options: remote ? remote.floors : S.project.floors }), f('위치', 'location', { options: DM.LOCATIONS, rebuild: true, onset: function () {
          if (DM.memberOptions(d.location).indexOf(d.member) < 0) { d.member = DM.memberOptions(d.location)[0]; typeReset('member')(); }
          else if (DM.isNS(d) && DM.nsOptions(d.location).indexOf(d.nonStructSub) < 0) typeReset('member')();
          else if (d.defectType === '마감재') typeReset('base')();
        } }),
        f('부재', 'member', { options: DM.memberOptions(d.location), rebuild: true, onset: typeReset('member') }),
        DM.isNS(d) ? f('비구조요소 구분', 'nonStructSub', { options: DM.nsOptions(d.location), rebuild: true, onset: typeReset('ns') }) : null,
        DM.isNS(d) && d.nonStructSub === '+입력' ? f('구분 직접 입력', 'customType', { full: true, live: true }) : null,
        DM.isNS(d) && d.nonStructSub === '+입력' ? addChk('customType', 'ns') : null,
        !DM.fixedBase(d) ? f('기본 결함', 'defectType', { options: DM.baseOptions(d), rebuild: true, full: true, onset: typeReset('base') }) : null,
        !DM.fixedBase(d) && d.defectType === '+입력' ? f('기본 결함 직접 입력', 'customType', { full: true, live: true }) : null,
        !DM.fixedBase(d) && d.defectType === '+입력' ? addChk('customType', 'base') : null,
        subChips('defectSub', '추가 결함', DM.withCustom(DM.subOptions(d), DM.customList(custItems(), DM.customKey('sub', d))), DM.subMode(d.defectType)),
        DM.splitSub(d.defectSub).indexOf('+입력') >= 0 ? f('추가 결함 직접 입력', 'customSub', { full: true, live: true }) : null,
        DM.splitSub(d.defectSub).indexOf('+입력') >= 0 ? addChk('customSub', DM.customKey('sub', d)) : null,
        crackOfFinish() ? subChips('crackSub', '마감재 균열 모양', DM.withCustom(DM.CRACK_SUBS, DM.customList(custItems(), 'sub:균열')), 'crack') : null,
        crackOfFinish() && DM.splitSub(d.crackSub).indexOf('+입력') >= 0 ? f('균열 직접 입력', 'customCrack', { full: true, live: true }) : null,
        crackOfFinish() && DM.splitSub(d.crackSub).indexOf('+입력') >= 0 ? addChk('customCrack', 'sub:균열') : null,
        f('폭(너비) mm', 'width', { num: true, live: true, next: 'length' }), f('길이 mm', 'length', { num: true, next: 'qty' }), f('수량', 'qty', { num: true }),
        f('진행상황', 'progress', { options: DM.PROGRESS, rebuild: true }), f('누수여부', 'leak', { options: DM.LEAK, rebuild: true }),
        causeField(), f('열번호', 'gridCol'), f('기존 No', 'origNo'),
        f('비고', 'remark', { full: true }),
      ].forEach(function add(x) { if (Array.isArray(x)) x.forEach(add); else if (x) g.appendChild(x); });
      body.appendChild(g);
      colorEl = colorRow();
      body.appendChild(colorEl);
      body.appendChild(h('p', { class: 'sub' }, '사진번호: ' + (d.photoNo || '-') + ' (현재 사진이 있는 행만 건물 전체 1, 2, 3… 자동)'));
      body.appendChild(remote ? h('p', { class: 'sub' }, '사진은 촬영 화면의 [촬영]·[갤러리]로 보내세요.') : photoBlock());
      if (!remote && DM.audio) body.appendChild(DM.audio.block(d, build, function () { return !!(sh && document.body.contains(sh.box)); }));
    }
    // 마킹 색: 자동(결함 유형 범례색) 또는 도면 범례에서 인식한 색 중 하나
    function lgOf() { return (remote ? remote.legend : S.project.settings.planLegend) || []; }
    function colorRow() {
      var lg = lgOf(), auto = DM.autoLegend(d, lg), autoHex = auto ? auto.hex : DM.legendFor(d).hex;
      if (d.markColor && !lg.some(function (l) { return l.hex === d.markColor; })) lg = lg.concat([{ label: '(지금 색)', hex: d.markColor }]);
      function chip(hex, label) {
        var on = (d.markColor || '') === hex, c = hex || autoHex;
        return h('button', { type: 'button', class: 'mc-chip' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: function () { d.markColor = hex; build(); } },
          h('span', { class: 'mc-dot', style: { background: c } }), label);
      }
      return h('div', { class: 'fld full mc-row' }, h('span', null, '마킹 색 (위치도)'),
        h('div', { class: 'mc-chips' }, chip('', '자동 · ' + (auto ? auto.label : DM.legendKeyFor(d))), lg.map(function (l) { return chip(l.hex, l.label); })),
        h('div', { class: 'sub' }, lg.length ? '자동: 유형·부재·폭·진행상황·누수여부를 보고 도면 범례에서 맞는 색을 고릅니다(저장하면 다시 계산). 다른 색을 누르면 그 색으로 고정됩니다.' : 'PDF 도면을 불러오면 도면의 범례를 읽어 여기서 고를 수 있습니다.'));
    }
    /* 사진: '이전 사진'(전회차 조사 확인용)과 '현재 사진'은 완전히 따로다.
       새로 찍거나 가져온 사진은 고른 칸에만 들어가고, 칸에 사진이 있으면 교체할지 먼저 묻는다. */
    var SLOT_NAME = { oldPhotoId: '이전 사진', newPhotoId: '현재 사진' };
    // fromRemote: 보조 기기에서 온 사진 → 원본 기기 실행 취소 대상에서 뺀다
    function setPhoto(key, file, fromRemote) {
      return S.attachPhoto(d.id, file, key === 'oldPhotoId' ? 'old' : 'new', fromRemote ? { remote: true } : null).then(function (x) {
        d[key] = x[key];
        if (key === 'newPhotoId') { d.photoNo = x.photoNo; d.fileName = x.fileName; }
        build();
      });
    }
    function askReplace(key) {
      if (!d[key]) return Promise.resolve(true);
      return ui.confirm(SLOT_NAME[key] + '을 교체하시겠습니까? 지금 있는 ' + SLOT_NAME[key] + '은 이 행에서 빠집니다.', '교체');
    }
    function photoBlock() {
      var target = 'newPhotoId';
      var cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden', onchange: pick }),
        gal = h('input', { type: 'file', accept: 'image/*', class: 'hidden', onchange: pick });
      function pick(e) {
        var f = e.target.files && e.target.files[0]; e.target.value = '';
        if (!f) return;
        ui.toast('사진을 압축해 저장하는 중…');
        ui.guard(function () { return setPhoto(target, f).then(function () { ui.toast(SLOT_NAME[target] + '을 저장했습니다.'); }); })();
      }
      function choose(key, input) { askReplace(key).then(function (ok) { if (ok) { target = key; input.click(); } }); }
      function slot(key) {
        var has = !!d[key], isNew = key === 'newPhotoId';
        return h('div', { class: 'ph-slot' },
          h('div', { class: 'sub' }, SLOT_NAME[key] + (isNew ? '' : ' (전회차 조사)')),
          has ? h('div', { class: 'ph-img', onclick: function () { ui.lightbox(d[key]); } }, ui.thumb(d[key], 'thumb lg')) : h('div', { class: 'ph-none' }, '없음'),
          h('div', { class: 'ph-slot-acts' },
            h('button', { class: 'btn small' + (isNew ? ' primary' : ''), onclick: function () { choose(key, cam); } }, '촬영'),
            h('button', { class: 'btn small', onclick: function () { choose(key, gal); } }, '갤러리'),
            has ? h('button', { class: 'btn small danger', onclick: function () {
              ui.confirm(SLOT_NAME[key] + '을 이 행에서 뺄까요? (저장을 눌러야 반영)', '빼기', true).then(function (ok) { if (ok) { d[key] = null; build(); } });
            } }, '삭제') : null));
      }
      var after = function (p) { Promise.resolve(p).then(function () { if (document.body.contains(sh.box)) build(); }); };
      // 카메라 폰(결함조사 카메라 앱): 이 편집창이 열려 있으면 폰 화면에 이 번호가 뜨고, 찍으면 이 행으로
      var camBar = null;
      if (DM.cam && DM.cam.available()) {
        var cs = DM.cam.state();
        camBar = h('div', { class: 'ph-live' + (cs.on && cs.phones.length ? ' on' : '') },
          h('span', { class: 'sub' }, cs.on
            ? (cs.phones.length ? '카메라 폰(' + cs.phones.join(', ') + ') 화면에 지금 No.' + d.no + ' 표시 중 — 폰에서 찍으면 이 행에 들어옵니다.' : '카메라 폰 연결 켜짐 · 폰 앱을 기다리는 중')
            : '카메라 폰으로 찍어 바로 받으려면 연결을 켜세요.'),
          cs.on ? null : h('button', { class: 'btn small primary', onclick: function () { after(DM.cam.start()); } }, '카메라 폰 연결 켜기'));
      }
      return h('div', { class: 'photos' }, camBar, cam, gal,
        h('div', { class: 'ph-row' }, slot('oldPhotoId'), slot('newPhotoId')));
    }
    // 촬영 즉시 연동: 이 편집창이 열려 있는 동안 폰에서 찍은 사진은 이 행의 '현재 사진'으로 (있으면 교체 확인)
    var liveTarget = {
      id: id,
      label: function () { return 'No.' + d.no + ' 현재 사진'; },
      alive: function () { return !!(sh && document.body.contains(sh.box)); },
      has: function (key) { return !!d[key]; },
      // slot: 'new'(기본) | 'old'. 폰에서 이 행을 골라 보낸 사진도 편집창이 열려 있으면 여기로 (편집창 [저장]이 덮어쓰지 않게)
      attach: function (files, confirmed, slot, fromRemote) {
        var key = slot === 'old' ? 'oldPhotoId' : 'newPhotoId';
        return (confirmed ? Promise.resolve(true) : askReplace(key)).then(function (ok) {
          if (!ok) throw Object.assign(new Error('교체하지 않았습니다.'), { code: 'CANCEL' });
          return setPhoto(key, files[files.length - 1], fromRemote);
        });
      },
    };
    if (remote) {
      build();
      sh = ui.sheet('결함 내용 입력 → 원본 기기', body, [
        h('button', { class: 'btn', onclick: function () { sh.cancel(); } }, '취소'),
        h('button', { class: 'btn primary grow', onclick: ui.guard(function () {
          var patch = {};
          Object.keys(d).forEach(function (k) { if (JSON.stringify(d[k]) !== JSON.stringify(src[k])) patch[k] = d[k]; });
          var adds = takeAdds(); if (adds.length) patch._addCustom = adds; // 원본 기기가 현장 목록에 넣는다
          if (!Object.keys(patch).length) { sh.close(); return; }
          return Promise.resolve(remote.onSave(patch)).then(function () { sh.close(); });
        }) }, '원본에 저장')], preset ? function () { askDrop(id, remote); } : null, { side: true });
      return;
    }
    if (DM.photoIn) DM.photoIn.setTarget(liveTarget);
    build();
    // 이 편집창에서 실제로 바꾼 칸만 저장한다. 편집창이 열려 있는 동안 다른 곳(보조 기기 사진·위치도 이동 등)에서
    // 바뀐 칸을 편집창을 열 때의 옛 값으로 덮어쓰지 않게.
    var orig = JSON.parse(JSON.stringify(src));
    function save() {
      var patch = {};
      Object.keys(d).forEach(function (k) {
        if (['id', 'projectId', 'no', 'seq', 'createdAt', 'updatedAt'].indexOf(k) >= 0) return;
        if (JSON.stringify(d[k]) !== JSON.stringify(orig[k])) patch[k] = d[k];
      });
      sh.close();
      var adds = takeAdds();
      return S.addCustomItems(adds).then(function () {
        if (!Object.keys(patch).length) return;
        return S.updateDefect(d.id, patch);
      });
    }
    // 대조 버튼: 결함표에서 열었으면 위치도로, 위치도에서 열었으면 결함표로 (편집 내용은 저장 후 이동)
    var inPlan = DM.activeTab && DM.activeTab() === 'plan', placed = typeof src.x === 'number' && typeof src.y === 'number';
    var jump = inPlan
      ? h('button', { class: 'btn', onclick: ui.guard(function () { return save().then(function () { return DM.showDefect(d.id, 'sheet'); }); }) }, '결함표에서 보기')
      : h('button', { class: 'btn', onclick: ui.guard(function () {
        return save().then(function () {
          var cur = S.defects.find(function (x) { return x.id === d.id; }); // 저장 뒤 상태 (층을 바꾸면 위치 미지정이 된다)
          return DM.showDefect(d.id, 'plan', { place: !(cur && hasXY(cur)) });
        });
      }) }, placed ? '위치도에서 보기' : '위치도에서 위치 지정');
    // 위치도에서 연 결함: 범위 마킹으로 그리기 / 범위 다시 그리기 (그리기 화면에서 그냥 누르면 점 마킹으로)
    var areaBtn = inPlan && placed && DM.plan && DM.plan.startArea ? h('button', { class: 'btn', onclick: ui.guard(function () {
      return save().then(function () { DM.plan.startArea(d.id); });
    }) }, src.area && src.area.length >= 3 ? '범위 다시 그리기' : '범위로 그리기') : null;
    sh = ui.sheet('결함 편집', body, [
      h('button', { class: 'btn danger', onclick: ui.guard(function () {
        return ui.confirm('이 결함 행을 삭제할까요? (실행 취소 가능)', '삭제', true).then(function (ok) { if (ok) { sh.close(); return S.removeDefects([d.id]); } });
      }) }, '삭제'),
      areaBtn,
      jump,
      h('button', { class: 'btn primary grow', onclick: ui.guard(save) }, '저장')], preset ? function () { askDrop(id); } : null, { side: true });
  }

  /* 단계별 입력: 마킹을 찍은 직후 위치 → 부재 → (비구조요소 구분) → 결함 유형 → 유형 세부 → 폭·길이·수량 → 누수여부·진행상황을
     하나씩 큰 버튼 창으로 바로바로 묻고, 끝나면 전체 편집창(사진 등)을 그 값으로 채워 연다.
     [이전]으로 되돌아가고, [전체 입력창]으로 언제든 건너뛴다. 창을 닫으면 그때까지 고른 값은 버린다(행은 기본값으로 남음). */
  function quickDefect(id, remote) {
    var src = remote ? remote.row : S.defects.find(function (x) { return x.id === id; });
    if (!src) return;
    var v = { typeVer: DM.TYPE_VER }, hist = [], cur = null;
    /* 사진 먼저 (18.30.0): 마킹을 찍는 순간 이 행을 카메라 폰·보조 기기의 '찍을 대상'으로 → 폰에서 먼저 찍고,
       사진이 넘어오는 동안 결함 내용을 고른다. 받은 사진은 바로 행에 저장(편집창이 열리면 편집창이 이어받음). */
    var photoEl = null;
    function rowNow() { return S.defects.find(function (x) { return x.id === id; }) || src; }
    function photoLine() {
      var has = !!rowNow().newPhotoId, camOn = DM.cam && DM.cam.available() && DM.cam.state().on && DM.cam.state().phones.length;
      var file = h('input', { type: 'file', accept: 'image/*', capture: 'environment', style: { display: 'none' }, onchange: function (e) {
        var f = e.target.files && e.target.files[0]; e.target.value = '';
        if (f) ui.guard(function () { ui.toast('사진을 저장하는 중…'); return S.attachPhoto(id, f, 'new').then(paintPhoto); })();
      } });
      return h('div', { class: 'ph-live qk-photo' + (has ? ' on' : '') },
        h('span', { class: 'sub' }, has ? '📷 No.' + src.no + ' 현재 사진 받음 ✓'
          : camOn ? '📷 카메라 폰에 No.' + src.no + ' 표시 중 — 먼저 찍고, 사진이 오는 동안 아래 내용을 고르세요'
          : '📷 사진 없음'),
        file, h('button', { type: 'button', class: 'btn qk-cam' + (has ? '' : ' primary'), onclick: function () {
          (has ? ui.confirm('이미 현재 사진이 있습니다. 새로 찍은 사진으로 바꿀까요?', '바꾸기') : Promise.resolve(true)).then(function (ok) { if (ok) file.click(); });
        } }, has ? '📷 다시 찍기' : '📷 사진 촬영'));
    }
    function paintPhoto() { if (photoEl && photoEl.parentNode) { var n = photoLine(); photoEl.replaceWith(n); photoEl = n; } }
    var quickTarget = !remote && {
      id: id,
      label: function () { return 'No.' + rowNow().no + ' 현재 사진'; },
      alive: function () { return !!(cur && document.body.contains(cur.box)); },
      has: function (key) { return !!rowNow()[key]; },
      attach: function (files, confirmed, slot) {
        return S.attachPhoto(id, files[files.length - 1], slot === 'old' ? 'old' : 'new', { remote: true }).then(function () { paintPhoto(); });
      },
    };
    var fromList = {}, addList = []; // 현장 전용 항목: 구분·기본 결함을 목록에서 골랐는지 / [이 현장 목록에 추가] 한 글자
    function ci() { return remote ? remote.customItems : (S.project && S.project.settings.customItems); }
    function val(k) { return k in v ? v[k] : src[k]; }
    function now() { return Object.assign({}, src, v); }
    function steps() {
      var c = now(), list = [
        { key: 'location', label: '위치', options: ['천장'].concat(DM.LOCATIONS.filter(function (o) { return o !== '천장'; })) }, // 빠른 입력: 천장 왼쪽, - 오른쪽 (사용자 요청)
        { key: 'member', label: '부재', options: DM.memberOptions(c.location) },
      ];
      if (DM.isNS(c)) {
        list.push({ key: 'nonStructSub', label: '비구조요소 구분', options: DM.nsOptions(c.location), cust: DM.customList(ci(), 'ns') });
        if (c.nonStructSub === '+입력' && !fromList.nonStructSub) list.push({ key: 'customType', label: '구분 직접 입력', text: true, ck: 'ns' });
      }
      if (!DM.fixedBase(c)) {
        list.push({ key: 'defectType', label: '기본 결함', options: DM.baseOptions(c), cust: DM.customList(ci(), 'base') });
        if (c.defectType === '+입력' && !fromList.defectType) list.push({ key: 'customType', label: '기본 결함 직접 입력', text: true, ck: 'base' });
      }
      var so = DM.withCustom(DM.subOptions(c), DM.customList(ci(), DM.customKey('sub', c)));
      if (so) {
        var mode = DM.subMode(c.defectType);
        list.push({ key: 'defectSub', label: c.defectType + ' 추가 결함', options: so, multi: mode !== 'one' ? mode : null });
        if (DM.splitSub(c.defectSub).indexOf('+입력') >= 0) list.push({ key: 'customSub', label: '추가 결함 직접 입력', text: true, ck: DM.customKey('sub', c) });
        if (c.defectType === '마감재' && c.location !== '천장' && DM.splitSub(c.defectSub).indexOf('균열') >= 0) {
          list.push({ key: 'crackSub', label: '마감재 균열 모양', options: DM.withCustom(DM.CRACK_SUBS, DM.customList(ci(), 'sub:균열')), multi: 'crack' });
          if (DM.splitSub(c.crackSub).indexOf('+입력') >= 0) list.push({ key: 'customCrack', label: '균열 직접 입력', text: true, ck: 'sub:균열' });
        }
      }
      list.push({ key: 'size', label: '폭 · 길이 · 수량', size: true });
      list.push({ key: 'state', label: '누수여부 · 진행상황', state: true }); // 18.36.0: 크기 창에서 분리, 진행상황 추가
      return list;
    }
    // 고른 값이 바뀌면 그 아래 단계 값을 비운다 (처음 누를 때도 새 행의 기본값을 비움)
    function pick(key, o) {
      var first = !(key in v), was = val(key);
      v[key] = o;
      if (key === 'nonStructSub' || key === 'defectType') delete fromList[key];
      if (key === 'location' && DM.memberOptions(o).indexOf(val('member')) < 0) { delete v.member; }
      if (key === 'member' || key === 'nonStructSub' || key === 'defectType' || key === 'location') {
        if (first || was !== o) {
          if (key === 'member') v.nonStructSub = DM.isNS(now()) ? '' : '없음';
          if (key === 'member' || key === 'nonStructSub') { var fb = DM.fixedBase(now()); v.defectType = fb || ''; v.customType = ''; }
          if (key !== 'location') { v.defectSub = ''; v.customSub = ''; v.crackSub = ''; v.customCrack = ''; }
          if (key === 'location' && val('defectType') === '마감재') { v.defectSub = ''; v.crackSub = ''; }
        }
      }
      if (key === 'nonStructSub' && o === '이질접합부 이격' && !val('width')) v.width = '-';
      if ((key === 'defectType' || key === 'defectSub') && /누수/.test(o) && (!val('leak') || val('leak') === '-')) v.leak = '흔적있음';
    }
    function full() { if (cur) cur.close(); openEditor(id, remote, addList.length ? Object.assign({}, v, { _addCustom: addList.slice() }) : v); }
    function show(i) {
      var list = steps(), st = list[i];
      if (!st) { full(); return; }
      cur = null;
      var preview = DM.refreshType(Object.assign({}, src, v));
      var body = h('div', { class: 'qk' }, h('div', { class: 'sub qk-sum' }, 'No.' + src.no + ' · ' + [val('location'), val('member'), preview.typeShape].filter(function (x) { return x && x !== '-'; }).join(' · ')));
      if (quickTarget) { photoEl = photoLine(); body.insertBefore(photoEl, body.firstChild.nextSibling); }
      function go(next) { hist.push(i); cur.close(); show(next); }
      if (st.multi) {
        // 여러 개: 버튼 불 켜기 → 위 미리보기 → [다음]. 처음 들어오면 새 행 기본값(수직)은 꺼 둔다
        if (!(st.key in v)) v[st.key] = '';
        var sum = body.firstChild, grid = h('div', { class: 'qk-grid' });
        var paint = function () {
          var curL = DM.splitSub(v[st.key]);
          grid.textContent = '';
          st.options.forEach(function (o) {
            var on = curL.indexOf(o) >= 0;
            grid.appendChild(h('button', { type: 'button', class: 'btn qk-opt' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: function () {
              v[st.key] = DM.toggleSub(st.multi, curL, o).join('|');
              if (!on && /누수/.test(o) && (!val('leak') || val('leak') === '-')) v.leak = '흔적있음';
              paint();
            } }, DM.optLabel(o)));
          });
          sum.textContent = 'No.' + src.no + ' · 미리보기: ' + DM.refreshType(now()).typeShape;
        };
        body.appendChild(grid); paint();
      } else if (st.options) {
        // 현장 전용 항목(st.cust)은 직접 입력 앞에. 여러 개 불 켜고 [다음] → 직접 입력 '+입력' 에 "A, B 및 C" 로
        var csel = [], cbtn = [];
        // 위치·부재·기본 결함은 두 칸씩 줄 맞춤 (넓은 창에서도) — 2026-12-09 사용자 순서와 같이
        body.appendChild(h('div', { class: 'qk-grid' + (/^(location|member|defectType)$/.test(st.key) ? ' two' : '') }, DM.withCustom(st.options, st.cust).map(function (o) {
          if (st.cust && st.cust.indexOf(o) >= 0 && st.options.indexOf(o) < 0) {
            var cb = h('button', { type: 'button', class: 'btn qk-opt qk-cust', onclick: function () {
              var at = csel.indexOf(o); if (at >= 0) csel.splice(at, 1); else csel.push(o);
              cb.classList.toggle('on', at < 0);
            } }, '★ ' + o);
            cbtn.push(cb); return cb;
          }
          var on = (st.key in v || st.key === 'location') && String(val(st.key) || '') === o
            || st.key === 'defectSub' && DM.splitSub(val(st.key)).indexOf(o) >= 0;
          return h('button', { type: 'button', class: 'btn qk-opt' + (on ? ' on' : ''), onclick: function () {
            pick(st.key, o);
            go(i + 1);
          } }, DM.optLabel(o));
        })));
        if (cbtn.length) st.custNext = function () {
          if (!csel.length) { ui.toast('★ 현장 전용 항목을 고르거나, 다른 버튼을 누르세요.'); return; }
          pick(st.key, '+입력'); fromList[st.key] = true; v.customType = DM.joinAnd(csel);
          go(i + 1);
        };
      } else if (st.text) {
        var ti = h('input', { class: 'inp', type: 'text', value: val(st.key) || '', placeholder: st.label, onkeydown: function (e) { if (e.key === 'Enter') st.textNext(); } });
        var addCb = h('input', { type: 'checkbox' });
        st.textNext = function () {
          v[st.key] = ti.value.trim();
          if (addCb.checked && v[st.key]) addList.push({ k: st.ck, t: v[st.key] });
          go(i + 1);
        };
        body.appendChild(ti);
        if (st.ck) body.appendChild(h('label', { class: 'chk' }, addCb, '이 현장 목록에 추가 (다음부터 ★ 버튼으로)'));
        setTimeout(function () { ti.focus(); }, 60);
      } else if (st.state) {
        // 누수여부(엑셀 J열) · 진행상황: 한 화면에서 각각 하나씩 고르고 [다음] = 전체 입력창
        var row = function (key, opts, label, none) {
          var btns = opts.map(function (o) {
            return h('button', { type: 'button', class: 'btn qk-opt' + (String(val(key) || '-') === o ? ' on' : ''), 'data-v': o, onclick: function () {
              v[key] = o;
              btns.forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === o); });
            } }, o === '-' ? none : o);
          });
          return h('div', { class: 'fld full qk-state' }, h('span', null, label), h('div', { class: 'qk-grid' }, btns));
        };
        body.appendChild(row('leak', DM.LEAK, '누수여부', '누수 없음'));
        body.appendChild(row('progress', DM.PROGRESS, '진행상황', '해당 없음'));
      } else {
        var ins = {};
        // 키패드 [다음]: 폭 → 길이 → 수량, 수량에서 [완료] = 다음 단계(전체 입력창)
        var mkIn = function (k, label, ph, next) {
          ins[k] = DM.numInput(h('input', { class: 'inp', type: 'text', value: val(k) || '', placeholder: ph }), {
            last: !next, next: next ? function () { return ins[next]; } : null, onDone: function () { done(); },
          });
          return h('label', { class: 'fld' }, h('span', null, label), ins[k]);
        };
        var done = function () { Object.keys(ins).forEach(function (k) { v[k] = ins[k].value.trim(); }); go(i + 1); };
        body.appendChild(h('div', { class: 'grid' }, mkIn('width', '폭(너비) mm', '예: 0.3', 'length'), mkIn('length', '길이 mm', '예: 1,500', 'qty'), mkIn('qty', '수량', '1')));
        // 이질접합부 이격은 폭이 '-' 로 들어가 있으므로 길이부터
        setTimeout(function () { (val('nonStructSub') === '이질접합부 이격' && DM.isNS(now()) ? ins.length : ins.width).focus(); }, 60);
      }
      var foot = [
        hist.length ? h('button', { class: 'btn', onclick: function () { cur.close(); show(hist.pop()); } }, '‹ 이전') : null,
        h('button', { class: 'btn', onclick: full }, '전체 입력창'),
        st.multi ? h('button', { class: 'btn primary grow', onclick: function () { go(i + 1); } }, '다음 ›') : null,
        st.text ? h('button', { class: 'btn primary grow', onclick: function () { st.textNext(); } }, '다음 ›') : null,
        st.custNext ? h('button', { class: 'btn primary grow', onclick: function () { st.custNext(); } }, '★ 고른 것으로 다음 ›') : null,
        st.size ? h('button', { class: 'btn primary grow', onclick: function () { done(); } }, '다음 ›') : null,
        st.state ? h('button', { class: 'btn primary grow', onclick: function () { hist.push(i); full(); } }, '다음 ›') : null,
      ].filter(Boolean);
      // [닫기]·뒤로가기·바깥 누름 = 입력 그만두기 → 방금 찍은 마킹을 지울지 묻는다
      cur = ui.sheet('새 결함 입력 ' + (i + 1) + '/' + list.length + ' · ' + st.label, body, foot, function () { askDrop(id, remote); }, { side: true });
      if (quickTarget && DM.photoIn) DM.photoIn.setTarget(quickTarget); // 폰 화면에 이 번호
    }
    show(0);
  }
  // 새 마킹 입력을 중간에 그만둘 때: 마킹(행)을 지울지, 기본값으로 남길지
  function askDrop(id, remote) {
    var d = remote ? remote.row : S.defects.find(function (x) { return x.id === id; });
    if (!d || d.newPhotoId || d.oldPhotoId) return; // 사진이 붙은 행은 묻지 않고 그대로 둔다
    ui.confirm('입력을 그만둡니다. 방금 찍은 마킹도 지울까요? 남기면 기본값 행으로 남고, 나중에 고칠 수 있습니다.', '마킹 지우기', true).then(function (ok) {
      if (!ok) return;
      if (remote) { if (remote.onDelete) ui.guard(remote.onDelete)(); return; }
      if (S.defects.some(function (x) { return x.id === id; })) ui.guard(function () { return S.removeDefects([id]).then(function () { ui.toast('마킹을 지웠습니다. (실행 취소 가능)'); }); })();
    });
  }

  DM.registerTab({ id: 'sheet', label: '결함조사지', order: 3, render: render });
  DM.quickDefect = quickDefect; // 위치도에서 새 마킹을 찍은 직후 (보조 기기도)
  DM.openDefectEditor = openEditor; // 위치도 탭에서 마커를 누를 때 같은 편집창을 쓴다
})(window.DM = window.DM || {});
