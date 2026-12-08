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

  var onlySpecial = false; // '특이결함만 보기' (이 화면에서만, 저장 안 함)
  function render(el) {
    el.textContent = '';
    if (!S.project) { el.appendChild(h('div', { class: 'empty' }, h('p', null, '열려 있는 프로젝트가 없습니다.'), h('p', { class: 'sub' }, '홈에서 프로젝트를 만들거나 열어 주세요.'))); return; }
    var p = S.project, floor = p.activeFloor, cols = visibleCols();
    var allRows = S.defects.filter(function (d) { return d.floor === floor; });
    var rows = onlySpecial ? allRows.filter(function (d) { return d.special; }) : allRows;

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
      h('button', { class: 'btn ghost', disabled: !S._undo.length, onclick: ui.guard(function () { return S.undo(); }) }, '실행 취소'),
      h('button', { class: 'btn ghost', disabled: !S._redo.length, onclick: ui.guard(function () { return S.redo(); }) }, '다시 실행'));
    var opts = h('div', { class: 'toolbar sub-bar' },
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!p.settings.splitByLocation, onchange: ui.guard(function (e) { return S.setSplitByLocation(e.target.checked); }) }), '같은 층 내 위치(천장 / -)별 번호 분리'),
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: onlySpecial, onchange: function (e) { onlySpecial = e.target.checked; render(el); } }),
        '★ 특이결함만 보기 (전체 ' + S.defects.filter(function (d) { return d.special; }).length + '건)'),
      h('span', { class: 'sub' }, floor + ' · ' + allRows.length + '건 (전체 ' + S.defects.length + '건) · 위치도 마킹 ' + placed + '건',
        allRows.length - placed ? h('b', { class: 'warn' }, ' · 위치 미지정 ' + (allRows.length - placed) + '건') : null),
      h('button', { class: 'btn danger small', disabled: !allRows.length, onclick: ui.guard(function () {
        return ui.confirm(floor + ' 결함 ' + allRows.length + '건을 모두 삭제할까요? (실행 취소 가능)', '삭제', true).then(function (ok) { if (ok) return S.removeDefects(allRows.map(function (d) { return d.id; })); });
      }) }, floor + ' 전체 삭제'));
    el.appendChild(bar); el.appendChild(opts);

    if (onlySpecial && !rows.length) { el.appendChild(h('div', { class: 'empty' }, h('p', null, floor + '에 특이결함이 없습니다.'), h('p', { class: 'sub' }, '결함 편집창에서 녹음하거나 [특이결함]을 체크하면 여기에 모입니다.'))); return; }
    if (!rows.length) { el.appendChild(h('div', { class: 'empty' }, h('p', null, floor + '에 등록된 결함이 없습니다.'), h('p', { class: 'sub' }, '[+ 행 추가]로 첫 결함을 입력하세요.'))); return; }

    var thead = h('tr', null, h('th', { class: 'stick' }, 'No'), cols.map(function (c) { return h('th', { style: { minWidth: Math.round(c.w * 1.25) + 'px' } }, c.label); }));
    var tbody = rows.map(function (d) {
      var mc = DM.markColor(d);
      var badge = h('span', { class: 'badge', style: { background: mc, color: DM.textOn(mc) }, title: DM.markColorName(d, S.project.settings.planLegend) }, String(d.no));
      // 위치도 마킹 여부: 핀(마킹됨) / '미지정' 표시. 위치도의 번호와 이 No 는 같은 값이다.
      var pin = hasXY(d) ? h('span', { class: 'pin on', title: '위치도에 마킹됨' }, '●')
        : h('span', { class: 'pin off', title: '위치도에 위치 미지정' }, '미지정');
      return h('tr', { tabindex: 0, 'data-id': d.id, onclick: function () { openEditor(d.id); }, onkeydown: function (e) { if (e.key === 'Enter') openEditor(d.id); } },
        h('td', { class: 'stick' }, h('div', { class: 'nocell' }, badge, pin,
          d.special ? h('span', { class: 'spec', title: '특이결함' + ((d.audioIds || []).length ? ' · 녹음 ' + d.audioIds.length + '개' : '') }, (d.audioIds || []).length ? '★🎙' : '★') : null,
          d.newPhotoId ? ui.thumb(d.newPhotoId, 'thumb sm') : null)),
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
      // 블루투스 받기(태블릿): 폰 촬영 모드에서 이 마킹을 고르거나 폰 기본 카메라로 찍으면 이 행으로 들어온다
      var liveBar = null;
      var after = function (p) { Promise.resolve(p).then(function () { if (document.body.contains(sh.box)) build(); }); };
      if (DM.bt && DM.bt.available()) {
        var lv = DM.bt.tabletState();
        liveBar = h('div', { class: 'ph-live' + (lv.on ? ' on' : '') },
          h('span', { class: 'sub' }, lv.on
            ? '원본 기기(받기 켜짐)' + (lv.peers.length ? ' · 보조: ' + lv.peers.join(', ') : ' · 보조 기기 기다리는 중') + ' — 보조 기기에서 No.' + d.no + '을 골라 찍으면 이 행에 들어옵니다.'
            : '다른 기기(보조)로 찍어 이 기기로 바로 받으려면 블루투스 받기를 켜세요.'),
          lv.pending ? h('button', { class: 'btn small primary', onclick: ui.guard(function () {
            return askReplace('newPhotoId').then(function (ok) { if (ok) return DM.bt.attachPending(liveTarget, true); });
          }) }, '대기 사진 붙이기 (' + lv.pending + '장 중 최신)') : null,
          lv.on ? null : h('button', { class: 'btn small primary', onclick: function () { after(DM.bt.startTablet()); } }, '블루투스 받기 켜기'));
      }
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
      return h('div', { class: 'photos' }, camBar, liveBar, cam, gal,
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
    if (DM.bt && DM.bt.available()) DM.bt.setTarget(liveTarget);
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
    sh = ui.sheet('결함 편집', body, [
      h('button', { class: 'btn danger', onclick: ui.guard(function () {
        return ui.confirm('이 결함 행을 삭제할까요? (실행 취소 가능)', '삭제', true).then(function (ok) { if (ok) { sh.close(); return S.removeDefects([d.id]); } });
      }) }, '삭제'),
      jump,
      h('button', { class: 'btn primary grow', onclick: ui.guard(save) }, '저장')], preset ? function () { askDrop(id); } : null, { side: true });
  }

  /* 단계별 입력: 마킹을 찍은 직후 위치 → 부재 → (비구조요소 구분) → 결함 유형 → 유형 세부 → 폭·길이·수량을
     하나씩 큰 버튼 창으로 바로바로 묻고, 끝나면 전체 편집창(진행상황·사진 등)을 그 값으로 채워 연다.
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
        file, h('button', { type: 'button', class: 'btn small', onclick: function () {
          (has ? ui.confirm('이미 현재 사진이 있습니다. 새로 찍은 사진으로 바꿀까요?', '바꾸기') : Promise.resolve(true)).then(function (ok) { if (ok) file.click(); });
        } }, has ? '다시 찍기' : '이 기기로 촬영'));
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
        { key: 'location', label: '위치', options: DM.LOCATIONS },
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
      list.push({ key: 'size', label: '폭 · 길이 · 수량 · 누수', size: true });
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
        body.appendChild(h('div', { class: 'qk-grid' }, DM.withCustom(st.options, st.cust).map(function (o) {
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
          } }, o === '-' && st.key === 'location' ? '- (천장 아님)' : DM.optLabel(o));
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
      } else {
        var ins = {};
        // 키패드 [다음]: 폭 → 길이 → 수량, 수량에서 [완료] = 다음 단계(전체 입력창)
        var mkIn = function (k, label, ph, next) {
          ins[k] = DM.numInput(h('input', { class: 'inp', type: 'text', value: val(k) || '', placeholder: ph }), {
            last: !next, next: next ? function () { return ins[next]; } : null, onDone: function () { done(); },
          });
          return h('label', { class: 'fld' }, h('span', null, label), ins[k]);
        };
        var done = function () { Object.keys(ins).forEach(function (k) { v[k] = ins[k].value.trim(); }); hist.push(i); full(); };
        body.appendChild(h('div', { class: 'grid' }, mkIn('width', '폭(너비) mm', '예: 0.3', 'length'), mkIn('length', '길이 mm', '예: 1,500', 'qty'), mkIn('qty', '수량', '1')));
        // 누수여부: 결함 유형과 따로 고른다 (엑셀 J열)
        var lkBtns = DM.LEAK.map(function (o) {
          return h('button', { type: 'button', class: 'btn qk-opt qk-leak' + (String(val('leak') || '-') === o ? ' on' : ''), 'data-v': o, onclick: function () {
            v.leak = o;
            lkBtns.forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === o); });
          } }, o === '-' ? '누수 없음' : o);
        });
        body.appendChild(h('div', { class: 'fld full' }, h('span', null, '누수여부'), h('div', { class: 'qk-row' }, lkBtns)));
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
      ].filter(Boolean);
      // [닫기]·뒤로가기·바깥 누름 = 입력 그만두기 → 방금 찍은 마킹을 지울지 묻는다
      cur = ui.sheet('새 결함 입력 ' + (i + 1) + '/' + list.length + ' · ' + st.label, body, foot, function () { askDrop(id, remote); }, { side: true });
      if (quickTarget && DM.bt && DM.bt.available()) DM.bt.setTarget(quickTarget); // 폰 화면에 이 번호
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
