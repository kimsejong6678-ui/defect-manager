/* 결함조사지 탭: PC 결함표(17컬럼) 조회·편집. 행을 누르면 편집 시트가 열린다. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;

  function visibleCols() {
    var vis = (S.project.settings.visibleColumns || []);
    return DM.COLUMNS.filter(function (c) { return c.key !== 'no' && vis.indexOf(c.key) >= 0; });
  }
  function cellText(d, key) {
    if (key === 'width' || key === 'length') return DM.formatNum(d[key]);
    if (key === 'qty') return d.qty && d.qty !== '0' ? DM.formatNum(d.qty) : '-';
    var v = d[key]; return v == null || v === '' ? '' : String(v);
  }

  function render(el) {
    el.textContent = '';
    if (!S.project) { el.appendChild(h('div', { class: 'empty' }, h('p', null, '열려 있는 프로젝트가 없습니다.'), h('p', { class: 'sub' }, '홈에서 프로젝트를 만들거나 열어 주세요.'))); return; }
    var p = S.project, floor = p.activeFloor, cols = visibleCols();
    var rows = S.defects.filter(function (d) { return d.floor === floor; });

    var floorSel = h('select', { class: 'inp', 'aria-label': '층 선택', value: floor, onchange: ui.guard(function (e) { return S.setActiveFloor(e.target.value); }) },
      p.floors.map(function (f) { return h('option', { value: f }, f); }));
    var placed = rows.filter(hasXY).length;
    var bar = h('div', { class: 'toolbar' },
      h('button', { class: 'btn jump', onclick: function () { DM.go('plan'); } }, '위치도로 가기 ›'),
      floorSel,
      h('button', { class: 'btn', onclick: function () { DM.openFloorManager(); } }, '층 관리'),
      h('button', { class: 'btn primary', onclick: ui.guard(function () { return S.addDefect().then(function (d) { openEditor(d.id); }); }) }, '+ 행 추가'),
      h('button', { class: 'btn', onclick: ui.guard(function () { return S.renumber().then(function () { ui.toast('번호를 재정렬했습니다.'); }); }) }, '번호 재정렬'),
      h('button', { class: 'btn', onclick: ui.guard(openColumnPicker) }, '컬럼 선택'),
      h('button', { class: 'btn ghost', disabled: !S._undo.length, onclick: ui.guard(function () { return S.undo(); }) }, '실행 취소'),
      h('button', { class: 'btn ghost', disabled: !S._redo.length, onclick: ui.guard(function () { return S.redo(); }) }, '다시 실행'));
    var opts = h('div', { class: 'toolbar sub-bar' },
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!p.settings.splitByLocation, onchange: ui.guard(function (e) { return S.setSplitByLocation(e.target.checked); }) }), '같은 층 내 위치(천장 / -)별 번호 분리'),
      h('span', { class: 'sub' }, floor + ' · ' + rows.length + '건 (전체 ' + S.defects.length + '건) · 위치도 마킹 ' + placed + '건',
        rows.length - placed ? h('b', { class: 'warn' }, ' · 위치 미지정 ' + (rows.length - placed) + '건') : null),
      h('button', { class: 'btn danger small', disabled: !rows.length, onclick: ui.guard(function () {
        return ui.confirm(floor + ' 결함 ' + rows.length + '건을 모두 삭제할까요? (실행 취소 가능)', '삭제', true).then(function (ok) { if (ok) return S.removeDefects(rows.map(function (d) { return d.id; })); });
      }) }, floor + ' 전체 삭제'));
    el.appendChild(bar); el.appendChild(opts);

    if (!rows.length) { el.appendChild(h('div', { class: 'empty' }, h('p', null, floor + '에 등록된 결함이 없습니다.'), h('p', { class: 'sub' }, '[+ 행 추가]로 첫 결함을 입력하세요.'))); return; }

    var thead = h('tr', null, h('th', { class: 'stick' }, 'No'), cols.map(function (c) { return h('th', { style: { minWidth: Math.round(c.w * 1.25) + 'px' } }, c.label); }));
    var tbody = rows.map(function (d) {
      var lg = DM.legendFor(d);
      var badge = h('span', { class: 'badge', style: { background: lg.hex, color: DM.textOn(lg.hex) }, title: lg.key }, String(d.no));
      // 위치도 마킹 여부: 핀(마킹됨) / '미지정' 표시. 위치도의 번호와 이 No 는 같은 값이다.
      var pin = hasXY(d) ? h('span', { class: 'pin on', title: '위치도에 마킹됨' }, '●')
        : h('span', { class: 'pin off', title: '위치도에 위치 미지정' }, '미지정');
      return h('tr', { tabindex: 0, 'data-id': d.id, onclick: function () { openEditor(d.id); }, onkeydown: function (e) { if (e.key === 'Enter') openEditor(d.id); } },
        h('td', { class: 'stick' }, h('div', { class: 'nocell' }, badge, pin, d.newPhotoId ? ui.thumb(d.newPhotoId, 'thumb sm') : null)),
        cols.map(function (c) { return h('td', { class: 'c-' + c.key }, cellText(d, c.key)); }));
    });
    el.appendChild(h('div', { class: 'table-wrap' }, h('table', { class: 'sheet-table' }, h('thead', null, thead), h('tbody', null, tbody))));
    focusRow(el);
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

  function openEditor(id) {
    var src = S.defects.find(function (d) { return d.id === id; });
    if (!src) return;
    var d = Object.assign({}, src), body = h('div', { class: 'form' }), sh;

    function field(label, key, o) {
      o = o || {};
      var ctl;
      if (o.options) {
        // 선택지에 없는 기존 값(가져온 데이터 등)은 맨 앞에 넣어 그대로 보이게 한다
        var opts = o.options.slice(), v = d[key] == null ? '' : String(d[key]);
        if (v && opts.indexOf(v) < 0) opts.unshift(v);
        ctl = h('select', { class: 'inp', value: v, onchange: function (e) { d[key] = e.target.value; if (o.rebuild) build(); } },
          opts.map(function (x) { return h('option', { value: x }, x); }));
      } else {
        ctl = h('input', { class: 'inp', type: 'text', value: d[key] == null ? '' : d[key], inputmode: o.num ? 'decimal' : 'text', placeholder: o.ph || '', oninput: function (e) { d[key] = e.target.value; } });
      }
      return h('label', { class: 'fld' + (o.full ? ' full' : '') }, h('span', null, label), ctl);
    }
    function build() {
      DM.refreshType(d);
      var f = field;
      body.textContent = '';
      body.appendChild(h('div', { class: 'row-head' },
        h('span', { class: 'badge big', style: { background: DM.legendFor(d).hex, color: DM.textOn(DM.legendFor(d).hex) } }, String(d.no)),
        h('div', null, h('b', null, d.typeShape || '(유형 미입력)'), h('div', { class: 'sub' }, '범례: ' + DM.legendKeyFor(d) + ' · 위치도: ' + (typeof d.x === 'number' ? '지정됨' : '미지정') + ' · 번호는 저장 시 층별로 자동 정리됩니다'))));
      var g = h('div', { class: 'grid' });
      [
        f('층', 'floor', { options: S.project.floors }), f('위치', 'location', { options: DM.LOCATIONS }),
        f('부재', 'member', { options: DM.MEMBERS, rebuild: true }),
        d.member === '비구조요소' ? f('비구조요소 구분', 'nonStructSub', { options: DM.NONSTRUCT_SUBS }) : null,
        f('결함 유형', 'defectType', { options: DM.DEFECT_TYPES, rebuild: true, full: true }),
        d.defectType === '+입력' ? f('유형 직접 입력', 'customType', { full: true }) : f('유형 세부', 'defectSub', { options: DM.subOptions(d.defectType), rebuild: true, full: true }),
        d.defectType !== '+입력' && d.defectSub === '+입력' ? f('세부 직접 입력', 'customSub', { full: true }) : null,
        f('폭(너비) mm', 'width', { num: true }), f('길이 mm', 'length', { num: true }), f('수량', 'qty', { num: true }),
        f('진행상황', 'progress', { options: DM.PROGRESS, rebuild: true }), f('누수여부', 'leak', { options: DM.LEAK, rebuild: true }),
        f('발생원인', 'cause', { full: true }), f('열번호', 'gridCol'), f('기존 No', 'origNo'),
        f('비고', 'remark', { full: true }),
      ].forEach(function (x) { if (x) g.appendChild(x); });
      body.appendChild(g);
      body.appendChild(h('details', { class: 'adv' }, h('summary', null, '사진번호 · 파일명 · 폴더명'),
        h('div', { class: 'grid' }, f('사진번호', 'photoNo'), f('파일명', 'fileName'), f('폴더명', 'folderName'))));
      body.appendChild(photoBlock());
    }
    /* 사진: '이전 사진'(전회차 조사 확인용)과 '현재 사진'은 완전히 따로다.
       새로 찍거나 가져온 사진은 고른 칸에만 들어가고, 칸에 사진이 있으면 교체할지 먼저 묻는다. */
    var SLOT_NAME = { oldPhotoId: '이전 사진', newPhotoId: '현재 사진' };
    function setPhoto(key, file) {
      return S.attachPhoto(d.id, file, key === 'oldPhotoId' ? 'old' : 'new').then(function (x) {
        d[key] = x[key];
        if (key === 'newPhotoId') { if (!d.photoNo) d.photoNo = x.photoNo; if (!d.fileName) d.fileName = x.fileName; }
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
      // 블루투스 받기(태블릿): 폰 촬영 모드에서 이 마킹을 고르거나 폰 기본 카메라로 찍으면 이 행으로 들어온다
      var liveBar = null;
      if (DM.bt && DM.bt.available()) {
        var lv = DM.bt.tabletState();
        var after = function (p) { Promise.resolve(p).then(function () { if (document.body.contains(sh.box)) build(); }); };
        liveBar = h('div', { class: 'ph-live' + (lv.on ? ' on' : '') },
          h('span', { class: 'sub' }, lv.on
            ? '블루투스 받기 중' + (lv.peers.length ? '(' + lv.peers.join(', ') + ')' : ' · 폰 기다리는 중') + ' — 폰에서 No.' + d.no + '을 골라 찍으면 이 행에 들어옵니다.'
            : '폰으로 찍어 이 태블릿으로 바로 받으려면 블루투스 받기를 켜세요.'),
          lv.pending ? h('button', { class: 'btn small primary', onclick: ui.guard(function () {
            return askReplace('newPhotoId').then(function (ok) { if (ok) return DM.bt.attachPending(liveTarget, true); });
          }) }, '대기 사진 붙이기 (' + lv.pending + '장 중 최신)') : null,
          lv.on ? null : h('button', { class: 'btn small primary', onclick: function () { after(DM.bt.startTablet()); } }, '블루투스 받기 켜기'));
      }
      return h('div', { class: 'photos' }, liveBar, cam, gal,
        h('div', { class: 'ph-row' }, slot('oldPhotoId'), slot('newPhotoId')));
    }
    // 촬영 즉시 연동: 이 편집창이 열려 있는 동안 폰에서 찍은 사진은 이 행의 '현재 사진'으로 (있으면 교체 확인)
    var liveTarget = {
      id: id,
      label: function () { return 'No.' + d.no + ' 현재 사진'; },
      alive: function () { return !!(sh && document.body.contains(sh.box)); },
      has: function (key) { return !!d[key]; },
      // slot: 'new'(기본) | 'old'. 폰에서 이 행을 골라 보낸 사진도 편집창이 열려 있으면 여기로 (편집창 [저장]이 덮어쓰지 않게)
      attach: function (files, confirmed, slot) {
        var key = slot === 'old' ? 'oldPhotoId' : 'newPhotoId';
        return (confirmed ? Promise.resolve(true) : askReplace(key)).then(function (ok) {
          if (!ok) throw Object.assign(new Error('교체하지 않았습니다.'), { code: 'CANCEL' });
          return setPhoto(key, files[files.length - 1]);
        });
      },
    };
    if (DM.bt && DM.bt.available()) DM.bt.setTarget(liveTarget);
    build();
    function save() {
      var patch = Object.assign({}, d); delete patch.id; delete patch.projectId; delete patch.no; delete patch.seq; delete patch.createdAt;
      sh.close(); return S.updateDefect(d.id, patch);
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
    sh = ui.sheet('결함 편집', body, [
      h('button', { class: 'btn danger', onclick: ui.guard(function () {
        return ui.confirm('이 결함 행을 삭제할까요? (실행 취소 가능)', '삭제', true).then(function (ok) { if (ok) { sh.close(); return S.removeDefects([d.id]); } });
      }) }, '삭제'),
      jump,
      h('button', { class: 'btn primary grow', onclick: ui.guard(save) }, '저장')]);
  }

  DM.registerTab({ id: 'sheet', label: '결함조사지', order: 2, render: render });
  DM.openDefectEditor = openEditor; // 위치도 탭에서 마커를 누를 때 같은 편집창을 쓴다
})(window.DM = window.DM || {});
