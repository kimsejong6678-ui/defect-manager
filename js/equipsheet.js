/* 장비조사표 탭: 장비조사 위치도의 마킹 1개 = 표 1행 (1:1).
   No 는 행 순서(seq)로만 매기며(DM.renumberEquips) 기본은 건물 전체에서 이어지고, '층마다 번호 새로 시작'을 켜면 층별 1번부터. 위치도 박스의 'R3·D3·S3' 의 3 이 이 No 다. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;
  var MEMBER_OPTS = ['-'].concat(DM.MEMBERS);

  function hasXY(e) { return typeof e.x === 'number' && typeof e.y === 'number'; }
  // 이 장비의 다음 조사 번호 = 프로젝트 전체(편집 중인 행은 입력 중인 값)에서 가장 큰 번호 + 1
  function nextNum(code, editing) {
    var mx = 0;
    S.equips.forEach(function (x) {
      var v = x.id === editing.id ? (editing.nums || {})[code] : (x.nums || {})[code];
      DM.parseNums(v).forEach(function (n) { if (n > mx) mx = n; });
    });
    return mx + 1;
  }
  function colorOf(e) { return e.color || DM.equipConf(S.project).color || DM.EQUIP_COLORS[0].hex; }
  function nameOf(code) {
    var q = DM.equipConf(S.project).list.find(function (x) { return x.code === code; });
    return q ? q.name : '(목록에 없음)';
  }
  // 장비조사 박스 모양 배지 (표·편집창 공용)
  DM.equipBadge = function (e, big) {
    var c = colorOf(e), labels = DM.equipLabels(e);
    return h('span', { class: 'eq-badge' + (big ? ' big' : ''), style: { background: c, color: DM.textOn(c) } },
      labels.length ? labels.map(function (t) { return h('span', null, t); }) : h('span', null, '#' + e.no));
  };

  function render(el) {
    el.textContent = '';
    if (!S.project) { el.appendChild(h('div', { class: 'empty' }, h('p', null, '열려 있는 프로젝트가 없습니다.'), h('p', { class: 'sub' }, '홈에서 프로젝트를 만들거나 열어 주세요.'))); return; }
    var p = S.project, floor = p.activeFloor;
    var rows = S.equips.filter(function (e) { return e.floor === floor; });
    var placed = rows.filter(hasXY).length;

    el.appendChild(h('div', { class: 'toolbar' },
      h('button', { class: 'btn jump', onclick: function () { DM.go('eplan'); } }, '장비위치도로 가기 ›'),
      h('select', { class: 'inp', 'aria-label': '층 선택', value: floor, onchange: ui.guard(function (e) { return S.setActiveFloor(e.target.value); }) },
        p.floors.map(function (f) { return h('option', { value: f }, f); })),
      h('button', { class: 'btn', onclick: function () { DM.openFloorManager(); } }, '층 관리'),
      h('button', { class: 'btn primary', onclick: ui.guard(function () { return S.addEquip().then(function (e) { openEditor(e.id); }); }) }, '+ 행 추가'),
      h('button', { class: 'btn', onclick: openEquipList }, '장비 목록'),
      h('button', { class: 'btn ghost', disabled: !S._undo.length, onclick: ui.guard(function () { return S.undo(); }) }, '실행 취소'),
      h('button', { class: 'btn ghost', disabled: !S._redo.length, onclick: ui.guard(function () { return S.redo(); }) }, '다시 실행')));
    el.appendChild(h('div', { class: 'toolbar sub-bar' },
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!p.settings.equipPerFloor, onchange: ui.guard(function (e) { return S.setEquipPerFloor(e.target.checked); }) }), '층마다 번호 새로 시작 (끄면 건물 전체로 이어짐)'),
      h('span', { class: 'sub' }, floor + ' · ' + rows.length + '건 (전체 ' + S.equips.length + '건) · 위치도 마킹 ' + placed + '건',
        rows.length - placed ? h('b', { class: 'warn' }, ' · 위치 미지정 ' + (rows.length - placed) + '건') : null),
      h('button', { class: 'btn danger small', disabled: !rows.length, onclick: ui.guard(function () {
        return ui.confirm(floor + ' 장비조사 ' + rows.length + '건을 모두 삭제할까요? (실행 취소 가능)', '삭제', true).then(function (ok) { if (ok) return S.removeEquips(rows.map(function (e) { return e.id; })); });
      }) }, floor + ' 전체 삭제')));

    if (!rows.length) {
      el.appendChild(h('div', { class: 'empty' }, h('p', null, floor + '에 등록된 장비조사가 없습니다.'),
        h('p', { class: 'sub' }, '[+ 행 추가]로 입력하거나, 장비위치도에서 [마킹 추가]를 켜고 도면을 누르세요.')));
      return;
    }
    var thead = h('tr', null, h('th', { class: 'stick' }, 'No'), h('th', null, '조사 항목'), h('th', { style: { minWidth: '140px' } }, '조사 번호'), h('th', null, '조사 장비'), h('th', null, '부재'), h('th', null, '열번호'), h('th', { style: { minWidth: '120px' } }, '비고'));
    var tbody = rows.map(function (e) {
      var pin = hasXY(e) ? h('span', { class: 'pin on', title: '위치도에 마킹됨' }, '●') : h('span', { class: 'pin off', title: '위치도에 위치 미지정' }, '미지정');
      return h('tr', { tabindex: 0, 'data-id': e.id, onclick: function () { openEditor(e.id); }, onkeydown: function (ev) { if (ev.key === 'Enter') openEditor(e.id); } },
        h('td', { class: 'stick' }, h('div', { class: 'nocell' }, h('b', { class: 'eq-no' }, String(e.no)), pin)),
        h('td', null, DM.equipBadge(e)),
        h('td', { class: 'eq-numcell' }, (e.codes || []).map(function (c) {
          var v = (e.nums || {})[c];
          return h('div', null, h('b', null, c + e.no), ' ', v ? v : h('span', { class: 'warn' }, '미입력'));
        })),
        h('td', { class: 'sub' }, (e.codes || []).map(function (c) { return c + ' ' + nameOf(c); }).join(', ') || '(없음)'),
        h('td', null, e.member && e.member !== '-' ? e.member : ''), h('td', null, e.gridCol || ''), h('td', null, e.remark || ''));
    });
    el.appendChild(h('div', { class: 'table-wrap' }, h('table', { class: 'sheet-table' }, h('thead', null, thead), h('tbody', null, tbody))));
    focusRow(el);
  }
  function focusRow(el) {
    var id = DM.takeFocus('esheet');
    if (!id) return;
    var tr = el.querySelector('tr[data-id="' + id + '"]');
    if (!tr) return;
    tr.classList.add('focus');
    tr.scrollIntoView({ block: 'center', inline: 'nearest' });
    setTimeout(function () { tr.classList.remove('focus'); }, 2500);
  }

  /* ---- 장비조사 편집창 (장비조사표·장비위치도 공용) ---- */
  function openEditor(id) {
    var src = S.equips.find(function (e) { return e.id === id; });
    if (!src) return;
    var e = JSON.parse(JSON.stringify(src)), body = h('div', { class: 'form' }), sh;
    function build() {
      body.textContent = '';
      body.appendChild(h('div', { class: 'row-head' }, DM.equipBadge(e, true),
        h('div', null, h('b', null, '장비조사 No.' + e.no), h('div', { class: 'sub' }, '위치도: ' + (hasXY(src) ? '지정됨' : '미지정') + ' · 박스 글자는 약칭+번호로 자동 표기됩니다'))));
      // 조사 장비: 프로젝트 장비 목록 + 목록에서 지워졌지만 이 행에 남아 있는 약칭
      var list = DM.equipConf(S.project).list.slice();
      (e.codes || []).forEach(function (c) { if (!list.some(function (q) { return q.code === c; })) list.push({ code: c, name: '(목록에 없음)' }); });
      body.appendChild(h('div', { class: 'fld full' }, h('span', null, '조사 장비'),
        h('div', { class: 'eq-codes' }, list.map(function (q) {
          var on = e.codes.indexOf(q.code) >= 0;
          return h('button', { type: 'button', class: 'eq-code' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: function () {
            var all = list.map(function (x) { return x.code; });
            if (on) e.codes = e.codes.filter(function (c) { return c !== q.code; });
            else e.codes = all.filter(function (c) { return c === q.code || e.codes.indexOf(c) >= 0; }); // 목록 순서 유지
            build();
          } }, h('b', null, q.code), ' ' + q.name);
        }))));
      // 장비별 조사 번호 (장비에 저장된 측정 번호). 예: R4 → 1, 2  /  S4 → 1
      if (!e.nums) e.nums = {};
      if (e.codes.length) {
        body.appendChild(h('div', { class: 'fld full' }, h('span', null, '조사 번호 (장비에 저장된 측정 번호)'),
          h('div', { class: 'eq-nums' }, e.codes.map(function (c) {
            var inp = h('input', { class: 'inp', type: 'text', inputmode: 'numeric', value: e.nums[c] || '', placeholder: '예: 1, 2  또는  3~5', 'aria-label': c + e.no + ' 조사 번호',
              oninput: function (ev) { e.nums[c] = ev.target.value; }, onchange: function (ev) { e.nums[c] = DM.normNums(ev.target.value); ev.target.value = e.nums[c]; } });
            var nx = nextNum(c, e);
            return h('div', { class: 'eq-num-row' },
              h('span', { class: 'eq-badge', style: { background: colorOf(e), color: DM.textOn(colorOf(e)) } }, h('span', null, c + e.no)),
              h('span', { class: 'eq-num-name sub' }, nameOf(c)),
              inp,
              h('button', { type: 'button', class: 'btn small', title: '이 장비의 다음 번호 추가', onclick: function () {
                var n = nextNum(c, e), cur = DM.normNums(e.nums[c]);
                e.nums[c] = cur ? cur + ', ' + n : String(n); build();
              } }, '+' + nx));
          }))));
      }
      var g = h('div', { class: 'grid' });
      g.appendChild(h('label', { class: 'fld' }, h('span', null, '층'),
        h('select', { class: 'inp', value: e.floor, onchange: function (ev) { e.floor = ev.target.value; } }, S.project.floors.map(function (f) { return h('option', { value: f }, f); }))));
      var mOpts = MEMBER_OPTS.slice(); if (e.member && mOpts.indexOf(e.member) < 0) mOpts.unshift(e.member);
      g.appendChild(h('label', { class: 'fld' }, h('span', null, '부재'),
        h('select', { class: 'inp', value: e.member || '-', onchange: function (ev) { e.member = ev.target.value; } }, mOpts.map(function (m) { return h('option', { value: m }, m); }))));
      g.appendChild(h('label', { class: 'fld' }, h('span', null, '열번호'), h('input', { class: 'inp', type: 'text', value: e.gridCol || '', oninput: function (ev) { e.gridCol = ev.target.value; } })));
      g.appendChild(h('label', { class: 'fld full' }, h('span', null, '비고'), h('input', { class: 'inp', type: 'text', value: e.remark || '', oninput: function (ev) { e.remark = ev.target.value; } })));
      body.appendChild(g);
      body.appendChild(h('div', { class: 'fld full' }, h('span', null, '박스 색상'),
        h('div', { class: 'eq-colors' }, DM.EQUIP_COLORS.map(function (c) {
          var on = colorOf(e) === c.hex;
          return h('button', { type: 'button', class: 'eq-color' + (on ? ' on' : ''), title: c.name, 'aria-label': c.name, 'aria-pressed': on ? 'true' : 'false', style: { background: c.hex }, onclick: function () { e.color = c.hex; build(); } });
        }))));
    }
    build();
    function save() {
      if (!e.codes.length) throw new Error('조사 장비를 1개 이상 선택해 주세요.');
      var nums = {}; // 선택된 장비의 번호만 남긴다
      e.codes.forEach(function (c) { var v = DM.normNums(e.nums && e.nums[c]); if (v) nums[c] = v; });
      var patch = { floor: e.floor, codes: e.codes, nums: nums, member: e.member, gridCol: e.gridCol, remark: e.remark, color: e.color };
      sh.close(); return S.updateEquip(e.id, patch);
    }
    var inPlan = DM.activeTab && DM.activeTab() === 'eplan';
    var jump = inPlan
      ? h('button', { class: 'btn', onclick: ui.guard(function () { return save().then(function () { return DM.showEquip(e.id, 'esheet'); }); }) }, '장비조사표에서 보기')
      : h('button', { class: 'btn', onclick: ui.guard(function () {
        return save().then(function () {
          var cur = S.equips.find(function (x) { return x.id === e.id; });
          return DM.showEquip(e.id, 'eplan', { place: !(cur && hasXY(cur)) });
        });
      }) }, hasXY(src) ? '위치도에서 보기' : '위치도에서 위치 지정');
    sh = ui.sheet('장비조사 편집', body, [
      h('button', { class: 'btn danger', onclick: ui.guard(function () {
        return ui.confirm('이 장비조사 행을 삭제할까요? (위치도 마킹도 함께 삭제, 실행 취소 가능)', '삭제', true).then(function (ok) { if (ok) { sh.close(); return S.removeEquips([e.id]); } });
      }) }, '삭제'),
      jump,
      h('button', { class: 'btn primary grow', onclick: ui.guard(save) }, '저장')], null, { side: true });
  }

  /* ---- 장비 목록: 약칭·이름 등록/삭제, 체크 = 새 마킹에 기본으로 넣을 장비 (PC '장비 이름 및 약칭') ---- */
  function openEquipList() {
    var conf = DM.equipConf(S.project), list = conf.list.map(function (q) { return Object.assign({}, q); });
    var body = h('div', { class: 'form' }), nameIn, codeIn;
    function build() {
      body.textContent = '';
      body.appendChild(h('p', { class: 'sub' }, '체크한 장비가 새 마킹에 기본으로 들어갑니다. 이미 입력한 행은 바뀌지 않습니다.'));
      body.appendChild(h('div', { class: 'eq-list' }, list.map(function (q, i) {
        return h('div', { class: 'eq-item' },
          h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!q.checked, onchange: function (ev) { q.checked = ev.target.checked; } }), h('b', { class: 'eq-code-tag' }, q.code), ' ' + q.name),
          h('button', { class: 'btn small danger', type: 'button', onclick: function () { list.splice(i, 1); build(); } }, '삭제'));
      })));
      nameIn = h('input', { class: 'inp', type: 'text', placeholder: '장비 이름 (예: 탄산화 시험)' });
      codeIn = h('input', { class: 'inp', type: 'text', placeholder: '약칭 (예: C)', maxlength: 4, style: { width: '90px' } });
      body.appendChild(h('div', { class: 'eq-add' }, nameIn, codeIn, h('button', { class: 'btn', type: 'button', onclick: ui.guard(function () {
        var n = nameIn.value.trim(), c = codeIn.value.trim().toUpperCase();
        if (!n || !c) throw new Error('장비 이름과 약칭을 모두 입력해 주세요.');
        if (!/^[A-Z]{1,4}$/.test(c)) throw new Error('약칭은 영문 1~4자로 입력해 주세요. (번호가 뒤에 붙습니다)');
        if (list.some(function (q) { return q.code === c; })) throw new Error('이미 있는 약칭입니다: ' + c);
        list.push({ code: c, name: n, desc: n, checked: true }); build();
      }) }, '등록')));
    }
    build();
    var s = ui.sheet('장비 목록', body, [
      h('button', { class: 'btn primary grow', onclick: ui.guard(function () {
        if (!list.length) throw new Error('장비를 1개 이상 남겨 주세요.');
        s.close(); return S.setEquipConf({ list: list }).then(function () { ui.toast('장비 목록을 저장했습니다.'); });
      }) }, '저장')]);
  }

  DM.registerTab({ id: 'esheet', label: '장비조사표', order: 5, render: render });
  DM.openEquipEditor = openEditor;
  DM.openEquipList = openEquipList;
})(window.DM = window.DM || {});
