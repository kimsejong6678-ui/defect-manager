/* 장비조사표 탭: 장비조사 위치도의 마킹 1개 = 표 1행 (1:1).
   No 는 행 순서(seq)로만 매기며(DM.renumberEquips) 기본은 건물 전체에서 이어지고, '층마다 번호 새로 시작'을 켜면 층별 1번부터.
   위치도 박스 글자(R3·D2)의 번호는 18.41.0 부터 약칭마다 따로 센다(DM.equipNo). 편집창 '박스 번호'로 직접 정할 수 있다(비우면 자동). */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;
  var MEMBER_OPTS = ['-'].concat(DM.MEMBERS.filter(function (m) { return m !== '철골보'; })); // 철골보는 결함 입력에만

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
  // 표의 장비 칸: 프로젝트 장비 목록 순서로, 새 마킹 기본 장비(체크)이거나 어느 행에서든 쓴 장비만 (+ 목록에서 지워졌지만 행에 남은 약칭)
  function equipCols() {
    var conf = DM.equipConf(S.project).list, used = {};
    S.equips.forEach(function (e) { (e.codes || []).forEach(function (c) { used[c] = 1; }); });
    var cols = conf.filter(function (q) { return q.checked || used[q.code]; }).map(function (q) { return q.code; });
    Object.keys(used).forEach(function (c) { if (cols.indexOf(c) < 0) cols.push(c); });
    // 철근콘크리트 마킹이 있으면 그 조사 항목(철근부식도·염화물·코어 채취 …)도 수치가 없어도 칸을 둠 (2026-12-18 사용자 "여기 나머지 장비도 다 추가해서 보여줘")
    if (DM.rebar && DM.rebar.allCols && S.equips.some(function (e) { return e.rc; })) DM.rebar.allCols().forEach(function (x) { if (cols.indexOf(x[0]) < 0) cols.push(x[0]); });
    if (DM.stmark && S.equips.some(function (e) { return e.sm; })) DM.stmark.allCols().forEach(function (x) { if (cols.indexOf(x[0]) < 0) cols.push(x[0]); }); // 철골 마킹이 있으면 철골 항목 칸도
    return cols;
  }

  /* ---------- 장비조사표 PDF (2026-12-09 사용자 견본 1: No | R·D·S … | 층 | 열번호 | 부재 | 비고) ----------
     A4 가로, 층마다 제목(층 · 개소 · 장비별 횟수) + 표. 쪽이 넘치면 다음 쪽에 머리글을 다시 그리고 '(이어서)'.
     캔버스에 200dpi 로 그려 JPG 쪽으로 묶는다(DM.planExport.makePdf). 글꼴은 기기 한글 글꼴(나눔고딕 → 맑은 고딕 → 기본) */
  var FONT = "'NanumGothic','나눔고딕','Malgun Gothic','Noto Sans KR','Noto Sans CJK KR',sans-serif";
  function reportPages(floors) {
    var MM = 200 / 25.4, PW = Math.round(297 * MM), PH = Math.round(210 * MM), M = 12 * MM;
    var cols = equipCols(), pages = [], cv, cx, y, pageNo = 0;
    var wNo = 13 * MM, wEq = 27 * MM, wFl = 26 * MM, wGr = 40 * MM, wMem = 24 * MM;
    var wRem = PW - 2 * M - wNo - wEq * cols.length - wFl - wGr - wMem;
    if (wRem < 30 * MM) { wEq = Math.max(16 * MM, (PW - 2 * M - wNo - wFl - wGr - wMem - 30 * MM) / Math.max(1, cols.length)); wRem = PW - 2 * M - wNo - wEq * cols.length - wFl - wGr - wMem; }
    var wide = cols.filter(function (c) { return S.equips.some(function (e) { return floors.indexOf(e.floor) >= 0 && (e.codes || []).indexOf(c) >= 0 && DM.equipFull(e, c).indexOf(' / ') > 0; }); })[0], wAdd = wide ? 14 * MM : 0; // 치수를 모두 적는 규격 칸은 열번호 칸에서 폭을 가져옴
    function colW(c) { return wEq + (c === wide ? wAdd : 0); }
    var widths = [wNo].concat(cols.map(colW), [wFl, wGr - wAdd, wMem, wRem]);
    var RH = 8 * MM, HH = 12 * MM;
    function font(sz, b) { cx.font = (b ? 'bold ' : '') + Math.round(sz * MM) + 'px ' + FONT; }
    function newPage() {
      cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; cx = cv.getContext('2d');
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, PW, PH); cx.textBaseline = 'middle'; pageNo++;
      cx.fillStyle = '#000'; font(6, true); cx.textAlign = 'left'; cx.fillText('장비조사표', M, M + 3 * MM);
      font(3.6); cx.fillStyle = '#000'; cx.fillText(S.project.name, M + 40 * MM, M + 3.4 * MM);
      cx.textAlign = 'right'; cx.fillText(new Date().toLocaleDateString('ko-KR') + ' 출력', PW - M, M + 3.4 * MM);
      cx.strokeStyle = '#000'; cx.lineWidth = 0.5 * MM; cx.beginPath(); cx.moveTo(M, M + 8 * MM); cx.lineTo(PW - M, M + 8 * MM); cx.stroke();
      y = M + 13 * MM; pages.push(cv);
    }
    function cell(x, w, hgt, text, o) {
      o = o || {};
      if (o.bg) { cx.fillStyle = o.bg; cx.fillRect(x, y, w, hgt); }
      cx.strokeStyle = '#000'; cx.lineWidth = 0.18 * MM; cx.strokeRect(x, y, w, hgt);
      cx.fillStyle = o.color || '#000'; cx.textAlign = 'center';
      var lines = String(text == null ? '' : text).split('\n');
      lines.forEach(function (ln, i) {
        if (i === 1) font(2.6); 
        var s = ln, max = w - 2 * MM;
        while (s.length > 1 && cx.measureText(s).width > max) s = s.slice(0, -1);
        if (s !== ln) s = s.slice(0, -1) + '…';
        cx.fillText(s, x + w / 2, y + hgt / 2 + (i - (lines.length - 1) / 2) * 4.2 * MM);
      });
    }
    function wrap(t, max) {
      var out = [''];
      String(t).split(/( )/).forEach(function (w) { var k = out.length - 1; if (out[k] && cx.measureText(out[k] + w).width > max) out.push(w.trim()); else out[k] += w; });
      return out.map(function (l) { return l.trim(); }).filter(Boolean).join('\n');
    }
    function size(t, c) { if (t.indexOf(' / ') < 0) return t.replace(' · ', '\n'); font(2.6); return wrap(t.replace(/ \/ /g, ' / '), colW(c) - 2 * MM); } // 치수가 여럿이면 작은 글씨로 줄을 나눔
    function head(title, cont) {
      font(4.4, true); cx.fillStyle = '#000'; cx.textAlign = 'left';
      cx.fillText(title + (cont ? ' (이어서)' : ''), M, y + 3 * MM); y += 7 * MM;
      var x = M, names = ['No'].concat(cols.map(function (c) { return c + '\n' + nameOfEq(c); }), ['층', '열번호', '부재', '비고']);
      names.forEach(function (n, i) {
        font(3.4, true);
        cell(x, widths[i], HH, n, { bg: '#D9D9D9' }); x += widths[i]; // 흑백 (2026-12-09 사용자)
      });
      y += HH;
    }
    newPage();
    floors.forEach(function (f, fi) {
      var rows = S.equips.filter(function (e) { return e.floor === f; });
      if (!rows.length) return;
      var cnt = cols.map(function (c) { return c + ' ' + rows.filter(function (e) { return DM.equipShown(e).indexOf(c) >= 0; }).length; }).join(' · ');
      var title = f + '  —  ' + rows.length + '개소 · ' + cnt;
      if (y + 7 * MM + HH + RH * 2 > PH - M) newPage();
      else if (fi && y > M + 13 * MM) y += 6 * MM;
      head(title, false);
      rows.forEach(function (e) {
        var x = M, vals = [String(e.no)];
        cols.forEach(function (c) { vals.push((e.codes || []).indexOf(c) < 0 ? '-' : size(DM.equipFull(e, c), c) || '미입력'); });
        vals.push(e.floor || '', e.gridCol || '', DM.memberText(e).replace(' (', '\n('), [DM.steelText(e), e.remark].filter(Boolean).join(' · ')); // 단면 규격(철골)은 비고 앞에
        // 비고가 길면(철근콘크리트 배근 수치 등) 잘라 버리지 않고 줄을 나눔, 줄 수만큼 행을 높임
        var last = vals.length - 1; font(3.4); vals[last] = wrap(vals[last], widths[last] - 2 * MM);
        vals[last - 1] = String(vals[last - 1]).split('\n').map(function (t) { return wrap(t, widths[last - 1] - 2 * MM); }).join('\n'); // 부재 이름·자리도 안 잘리게
        var n = Math.max.apply(null, vals.map(function (v) { return String(v).split('\n').length; })), rh = Math.max(RH, (n * 4.2 + 2) * MM);
        if (y + rh > PH - M - 6 * MM) { newPage(); head(title, true); }
        vals.forEach(function (v, i) {
          font(String(v).indexOf(' ') >= 0 || i === last && String(v).indexOf('\n') > 0 ? 2.6 : 3.4, i === 0);
          cell(x, widths[i], rh, v); x += widths[i];
        });
        y += rh;
      });
    });
    pages.forEach(function (c, i) { var g = c.getContext('2d'); g.font = Math.round(3 * MM) + 'px ' + FONT; g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((i + 1) + ' / ' + pages.length, PW / 2, PH - M / 2); });
    return pages;
  }
  function nameOfEq(c) { return nameOf(c); }
  function buildReport(floors) {
    var cvs = reportPages(floors);
    return cvs.reduce(function (ch, c) {
      return ch.then(function (arr) {
        return new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.92); }).then(function (b) { return b.arrayBuffer(); })
          .then(function (ab) { arr.push({ w: c.width, h: c.height, jpg: new Uint8Array(ab), long: 841.89 }); c.width = c.height = 0; return arr; });
      });
    }, Promise.resolve([])).then(function (pages) {
      var one = floors.length === 1 ? '_' + DM.safeName(floors[0]) : '';
      return { blob: DM.planExport.makePdf(pages), name: DM.safeName(S.project.name) + '_장비조사표' + one + '.pdf', mime: 'application/pdf', pages: pages.length };
    });
  }
  function openReport() {
    if (!S.project) return;
    var cur = S.project.activeFloor, has = S.project.floors.filter(function (f) { return S.equips.some(function (e) { return e.floor === f; }); });
    if (!has.length) { ui.toast('장비조사 행이 없습니다.'); return; }
    var scope = has.indexOf(cur) >= 0 ? 'cur' : 'all', sh, busy = false, native = DM.fileOut.native();
    var status = h('p', { class: 'sub exp-status', role: 'status' }, '');
    function radio(val, title, desc) {
      return h('label', { class: 'exp-opt' }, h('input', { type: 'radio', name: 'er-s', checked: scope === val, onchange: function () { scope = val; } }), h('span', null, h('b', null, title), h('span', { class: 'sub' }, desc)));
    }
    function run(action) {
      if (busy) return; busy = true;
      var floors = scope === 'cur' ? [cur] : has;
      status.textContent = '만드는 중…';
      buildReport(floors).then(function (out) {
        return DM.fileOut[action](out, function (t) { status.textContent = t; }).then(function (msg) { status.textContent = (msg || '공유 창을 열었습니다.') + ' (' + out.pages + '쪽, ' + ui.fmtBytes(out.blob.size) + ')'; });
      }).catch(function (e) { console.error(e); status.textContent = DM.describeError ? DM.describeError(e) : String(e && e.message || e); })
        .then(function () { busy = false; });
    }
    var body = h('div', { class: 'exp-body' },
      h('p', { class: 'sub' }, 'A4 가로 · 층마다 표 (No | ' + equipCols().join(' · ') + ' | 층 | 열번호 | 부재 | 비고). 흑백. 장비를 안 쓴 칸은 -, 번호를 안 적은 칸은 \'미입력\'.'),
      h('div', { class: 'exp-group' }, h('b', null, '범위'),
        has.indexOf(cur) >= 0 ? radio('cur', '지금 층만 (' + cur + ')', S.equips.filter(function (e) { return e.floor === cur; }).length + '개소') : null,
        radio('all', '장비조사가 있는 모든 층 (' + has.length + '개)', has.join(', '))),
      status);
    sh = ui.sheet('장비조사표 PDF', body, [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '닫기'),
      h('button', { class: 'btn', onclick: function () { run('share'); } }, native ? '공유 (카톡·메일 등)' : '공유'),
      h('button', { class: 'btn primary grow', onclick: function () { run('save'); } }, native ? '다운로드 폴더에 저장' : '저장 (다운로드)')]);
  }
  function colorOf(e) { return e.color || DM.equipConf(S.project).color || DM.EQUIP_COLORS[0].hex; }
  function nameOf(code) {
    var q = DM.equipConf(S.project).list.find(function (x) { return x.code === code; });
    if (q) return q.name;
    return (DM.equipItemName && DM.equipItemName(code)) || '(목록에 없음)'; // 목록에 아직 없는 철근콘크리트·철골 항목은 그 이름
  }
  // 장비조사 박스 모양 배지 (표·편집창 공용)
  DM.equipBadge = function (e, big) {
    var c = colorOf(e), labels = DM.equipLabels(e);
    return h('span', { class: 'eq-badge' + (big ? ' big' : ''), style: { background: c, color: DM.textOn(c) } },
      labels.length ? labels.map(function (t) { return h('span', null, t); }) : h('span', null, '#' + e.no));
  };

  var oddOnly = false; // 장비조사표 '특이 마킹만' 보기
  function isOdd(e) { return !!(e.remark && String(e.remark).trim()); }
  function render(el) {
    el.textContent = '';
    if (!S.project) { el.appendChild(h('div', { class: 'empty' }, h('p', null, '열려 있는 프로젝트가 없습니다.'), h('p', { class: 'sub' }, '홈에서 프로젝트를 만들거나 열어 주세요.'))); return; }
    var p = S.project, floor = p.activeFloor;
    var rows = S.equips.filter(function (e) { return e.floor === floor; });
    var placed = rows.filter(hasXY).length;
    // 특이 마킹 = 비고가 적힌 조사 마킹. 켜면 건물 전체에서 그것만 층 위→아래, 번호 순으로 (2026-12-15 사용자: "비고에 내용이 적인 조사 마킹은 장비조사표에서 특이마킹으로 따로 볼 수 있게 해주고")
    var odd = S.equips.filter(isOdd), fOrd = DM.floorsTopDown(p.floors);
    if (!odd.length) oddOnly = false;
    if (oddOnly) rows = odd.slice().sort(function (a, b) { return (fOrd.indexOf(a.floor) - fOrd.indexOf(b.floor)) || ((a.no || 0) - (b.no || 0)); });

    el.appendChild(h('div', { class: 'toolbar' },
      h('button', { class: 'btn jump', onclick: function () { DM.go('eplan'); } }, '장비위치도로 가기 ›'),
      h('select', { class: 'inp', 'aria-label': '층 선택', value: floor, onchange: ui.guard(function (e) { return S.setActiveFloor(e.target.value); }) },
        p.floors.map(function (f) { return h('option', { value: f }, f); })),
      h('button', { class: 'btn', onclick: function () { DM.openFloorManager(); } }, '층 관리'),
      h('button', { class: 'btn primary', onclick: ui.guard(function () { DM.equipPlan.firstCodes(ui.guard(function (codes, rc) { return S.addEquip(Object.assign({ codes: codes }, rc)).then(function (e) { DM.openEquipEditor(e.id, null, null, false, e.rc || e.sm ? 'start' : 'edit'); }); })); }) }, '+ 행 추가'),
      h('button', { class: 'btn', onclick: openEquipList }, '장비 목록'),
      h('button', { class: 'btn', onclick: openReport }, 'PDF 출력'),
      DM.rcPhoto ? h('button', { class: 'btn', onclick: function () { DM.rcPhoto.openExport(); } }, '사진 내보내기') : null, // 장비 사진 ZIP (rcphoto.js, 2026-12-18)
      DM.dataExport ? h('button', { class: 'btn', onclick: function () { DM.dataExport.open(); } }, '데이터 내보내기') : null, // 사진 뺀 JSON (dataexport.js, 2026-12-21)
      DM.extraTools ? DM.extraTools.filter(function (x) { return x.where === 'esheet'; }).map(function (x) { return h('button', { class: 'btn', onclick: ui.guard(x.run) }, x.label); }) : null, // PC 판 전용 버튼
      h('button', { class: 'btn ghost', disabled: !S._undo.length, onclick: ui.guard(function () { return S.undo(); }) }, '실행 취소'),
      h('button', { class: 'btn ghost', disabled: !S._redo.length, onclick: ui.guard(function () { return S.redo(); }) }, '다시 실행')));
    el.appendChild(h('div', { class: 'toolbar sub-bar' },
      h('label', { class: 'chk' }, h('input', { type: 'checkbox', checked: !!p.settings.equipPerFloor, onchange: ui.guard(function (e) { return S.setEquipPerFloor(e.target.checked); }) }), '층마다 번호 새로 시작 (끄면 건물 전체로 이어짐)'),
      h('button', { class: 'btn small eq-odd-btn' + (oddOnly ? ' on' : ''), 'aria-pressed': String(oddOnly), disabled: !odd.length, title: '비고가 적힌 조사 마킹만 건물 전체에서 모아 봅니다', onclick: function () { oddOnly = !oddOnly; DM.go('esheet'); } },
        oddOnly ? '특이 마킹만 보는 중 · 전체 보기' : '특이 마킹 ' + odd.length + '건'),
      oddOnly ? h('span', { class: 'sub' }, '건물 전체 · 비고가 적힌 마킹 ' + rows.length + '건') :
      h('span', { class: 'sub' }, floor + ' · ' + rows.length + '건 (전체 ' + S.equips.length + '건) · 위치도 마킹 ' + placed + '건',
        rows.length - placed ? h('b', { class: 'warn' }, ' · 위치 미지정 ' + (rows.length - placed) + '건') : null),
      oddOnly ? null : h('button', { class: 'btn danger small', disabled: !rows.length, onclick: ui.guard(function () {
        return ui.confirm(floor + ' 장비조사 ' + rows.length + '건을 모두 삭제할까요? (실행 취소 가능)', '삭제', true).then(function (ok) { if (ok) return S.removeEquips(rows.map(function (e) { return e.id; })); });
      }) }, floor + ' 전체 삭제')));

    if (!rows.length) {
      el.appendChild(h('div', { class: 'empty' }, h('p', null, floor + '에 등록된 장비조사가 없습니다.'),
        h('p', { class: 'sub' }, '[+ 행 추가]로 입력하거나, 장비위치도에서 [마킹 추가]를 켜고 도면을 누르세요.')));
      return;
    }
    // 칸 순서 (2026-12-09 사용자 견본 1): No | 장비별 조사 번호(R·D·S … 맨 앞) | 층 | 열번호 | 부재 | 비고
    // 장비 칸 = 프로젝트 장비 목록 순서로, 새 마킹 기본 장비(체크)이거나 어느 행에서든 쓴 장비만
    var cols = equipCols();
    var stCol = cols.indexOf(DM.steelCode()) >= 0 || rows.some(function (e) { return DM.steelText(e); }); // 단면 규격(철골) 칸

    var tint = { background: DM.equipConf(p).color + '22' };
    var thead = h('tr', null, h('th', { class: 'stick' }, 'No'),
      cols.map(function (c) { return h('th', { class: 'eq-col', style: tint, title: c + ' ' + nameOf(c) }, h('b', null, c), h('div', { class: 'eq-col-name' }, DM.equipShort(nameOf(c)))); }),
      h('th', null, '층'), h('th', null, '열번호'), h('th', null, '부재'), stCol ? h('th', { style: { minWidth: '150px' } }, rows.some(function (e) { return e.rc; }) ? '단면 규격 · 배근' : '단면 규격') : null, h('th', { style: { minWidth: '120px' } }, '비고'));
    var tbody = rows.map(function (e) {
      var pin = hasXY(e) ? h('span', { class: 'pin on', title: '위치도에 마킹됨' }, '●') : h('span', { class: 'pin off', title: '위치도에 위치 미지정' }, '미지정');
      return h('tr', { tabindex: 0, 'data-id': e.id, onclick: function () { openEditor(e.id); }, onkeydown: function (ev) { if (ev.key === 'Enter') openEditor(e.id); } },
        h('td', { class: 'stick' }, h('div', { class: 'nocell' }, h('b', { class: 'eq-no' }, String(e.no)), pin,
          e.noDup ? h('span', { class: 'warn', title: '같은 박스 번호가 앞에도 있음' }, '번호 겹침') : null,
          isOdd(e) ? h('span', { class: 'eq-odd', title: '비고가 적힌 특이 마킹' }, '특이') : null)),
        cols.map(function (c) {
          if ((e.codes || []).indexOf(c) < 0) return h('td', { class: 'eq-numcell none' }, '-');
          var v = DM.equipFull(e, c);
          return h('td', { class: 'eq-numcell', title: DM.equipShown(e).indexOf(c) >= 0 ? c + DM.equipNo(e, c) : c }, v ? v : h('span', { class: 'warn' }, '미입력'));
        }),
        h('td', null, e.floor || ''), h('td', null, e.gridCol || ''), h('td', null, DM.memberText(e)), stCol ? h('td', null, DM.steelText(e)) : null, h('td', null, e.remark || ''));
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
  /* fresh: 위치도에서 방금 찍은 마킹 (저장 없이 닫으면 그 마킹을 지울지 묻는다)
     화면 세 가지 (2026-12-16 사용자: "마킹 찍자마자는 1번 화면이 나오고 나중에 마킹을 눌러서 확인할 때는 2번 화면"):
       'view'   단면 규격(D) 보기 = 단면 그림·치수 + 한 줄 칸 5개 (steel.js view). 측정 사진은 'edit' 에서 봄
       'edit'   단면 규격(D) 입력 (steel.js edit). 저장하면 보기로
       'detail' 조사 장비·박스 번호·조사 번호·층·열번호·색. D 가 없는 마킹은 늘 이 화면 */
  function openEditor(id, remote, preset, fresh, mode) {
    var src = S.equips.find(function (e) { return e.id === id; });
    if (!src) return;
    var RC = !!src.rc; // 철근콘크리트 마킹: 보기·입력은 rebar.js, 여기서는 세부 수정만
    if (RC && mode !== 'detail') { DM.rebar.open(id, fresh, mode); return; }
    var SM = !RC && !!src.sm && !!DM.stmark; // 철골 마킹: 보기·입력은 stmark.js, 여기서는 세부 수정만
    if (SM && mode !== 'detail') { DM.stmark.open(id, fresh, mode); return; }
    var e = JSON.parse(JSON.stringify(src)), body = h('div', { class: 'form' }), sh;
    if (!e.labelNo) e.labelNo = {};
    if (!e.nums) e.nums = {};
    if (!e.steel) e.steel = {};
    var DC = DM.steelCode(); // 단면 규격의 약칭 (기본 D)
    function hasD() { return !RC && !SM && e.codes.indexOf(DC) >= 0; }
    mode = !hasD() ? 'detail' : mode || (fresh ? 'edit' : 'view');
    var startD = hasD(), fromView = mode === 'view', headEl = null, steelEl = null, padSync = null;
    var ctx = { e: e, slot: null, big: null, box: function () { return sh.box; }, changed: drawHead };
    function putPhoto(i, file) { // 카메라 폰에서 받은 측정 사진은 바로 저장 (예전 철골 마킹)
      return S.attachEquipPhoto(e.id, file, i).then(function () {
        e.steel.photos = JSON.parse(JSON.stringify(cur().steel.photos));
      });
    }
    function cur() { return S.equips.find(function (x) { return x.id === e.id; }) || src; }
    function badge() { return h('span', { class: 'stl-bdg', style: { color: colorOf(e), borderColor: colorOf(e) } }, DC + DM.equipNo(e, DC)); }
    // 제목 = 'D1 기둥 C1 H-200X100X5.5X8' (입력하는 대로 바뀜). 장비조사표 옆 칸에서는 창 머리가 안 보여 본문 첫 줄에
    function drawHead() {
      if (headEl) { var n = rowHead(); headEl.replaceWith(n); headEl = n; }
      if (!sh) return;
      var b = sh.box.querySelector('.sheet-head b'); b.textContent = '';
      if (mode === 'edit') { b.className = 'stl-tt'; b.appendChild(badge()); b.appendChild(document.createTextNode(' ' + DM.steel.title(e))); } else { b.className = ''; b.textContent = titleOf(); }
    }
    function titleOf() { return mode === 'view' ? '장비조사 내용' : startD || RC || SM ? '장비조사 세부 수정' : '장비조사 편집'; }
    function rowHead() { return h('div', { class: 'row-head stl-rh' + (mode === 'edit' ? ' stl-dk' : '') }, badge(), h('b', null, DM.steel.title(e))); }
    // 지금 입력(장비·층·박스 번호)대로 매기면 이 행의 박스 번호가 어떻게 되는지 미리 계산 (저장 전 표시용)
    function preview() {
      var copy = S.equips.map(function (x) { return JSON.parse(JSON.stringify(x.id === e.id ? Object.assign({}, x, { codes: e.codes, floor: e.floor, labelNo: e.labelNo, seq: e.floor !== x.floor ? 1e9 : x.seq }) : x)); });
      var r = DM.renumberEquips(copy, S.project.floors, !!S.project.settings.equipPerFloor);
      var me = r.list.find(function (x) { return x.id === e.id; });
      e.codeNo = me ? me.codeNo : {}; if (me && me.noDup) e.noDup = me.noDup; else delete e.noDup;
      var auto = {}; // 직접 정한 번호를 비웠을 때의 자동 번호
      e.codes.forEach(function (c) {
        if (!(e.labelNo[c] > 0)) { auto[c] = e.codeNo[c]; return; }
        var c2 = copy.map(function (x) { var y = JSON.parse(JSON.stringify(x)); if (y.id === e.id) { y.labelNo = Object.assign({}, y.labelNo); delete y.labelNo[c]; } return y; });
        var m2 = DM.renumberEquips(c2, S.project.floors, !!S.project.settings.equipPerFloor).list.find(function (x) { return x.id === e.id; });
        auto[c] = m2 ? m2.codeNo[c] : '';
      });
      return auto;
    }
    function build() {
      body.textContent = ''; headEl = steelEl = null;
      body.classList.toggle('stl-v', mode === 'view');
      var auto = preview();
      if (mode !== 'detail') {
        headEl = rowHead(); body.appendChild(headEl);
        if (mode === 'view') {
          var rest = e.codes.filter(function (c) { return c !== DC; }).map(function (c) { return c + DM.equipNo(e, c) + ' ' + nameOf(c) + (e.nums[c] ? ' ' + e.nums[c] : ''); });
          if (rest.length) body.appendChild(h('div', { class: 'stl-vm' }, h('span', null, '함께 조사'), rest.join(' · ')));
          if (isOdd(e)) body.appendChild(h('div', { class: 'stl-vm' }, h('span', null, '비고'), e.remark));
          DM.steel.view(ctx).forEach(function (n) { body.appendChild(n); });
        } else { steelEl = DM.steel.edit(ctx); body.appendChild(steelEl); if (sh) steelEl.__bind(); }
        return;
      }
      body.appendChild(h('div', { class: 'row-head' }, DM.equipBadge(e, true),
        h('div', null, h('b', null, '장비조사 No.' + e.no), h('div', { class: 'sub' }, '위치도: ' + (hasXY(src) ? '지정됨' : '미지정') + ' · 박스 글자는 약칭+번호로 자동 표기됩니다'))));
      // 조사 장비: 프로젝트 장비 목록 + 목록에서 지워졌지만 이 행에 남아 있는 약칭
      var list = DM.equipConf(S.project).list.slice();
      (e.codes || []).forEach(function (c) { if (!list.some(function (q) { return q.code === c; })) list.push({ code: c, name: nameOf(c) }); });
      body.appendChild(h('div', { class: 'fld full' }, h('span', null, '조사 장비'),
        h('div', { class: 'eq-codes' }, list.map(function (q) {
          var on = e.codes.indexOf(q.code) >= 0;
          return h('button', { type: 'button', class: 'eq-code' + (on ? ' on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: function () {
            var all = list.map(function (x) { return x.code; });
            if (on) e.codes = e.codes.filter(function (c) { return c !== q.code; });
            else e.codes = all.filter(function (c) { return c === q.code || e.codes.indexOf(c) >= 0; }); // 목록 순서 유지
            build();
          } }, h('b', null, q.code), ' ' + q.name);
        })), ui.selAll(function (on) { e.codes = on ? list.map(function (x) { return x.code; }) : []; build(); })));
      // 박스 번호 (18.41.0): 약칭마다 따로 자동으로 매김. 직접 넣으면 그 번호, 뒤 마킹의 자동 번호는 거기서 이어짐
      var shown = DM.equipShown(e);
      if (shown.length) {
        var dups = (e.noDup || '').split(',').filter(Boolean);
        body.appendChild(h('div', { class: 'fld full' }, h('span', null, '박스 번호 (비우면 자동 · 약칭마다 따로 셈)'),
          h('div', { class: 'eq-nums' }, shown.map(function (c) {
            var inp = h('input', { class: 'inp', type: 'number', min: 1, step: 1, inputmode: 'numeric', value: e.labelNo[c] > 0 ? e.labelNo[c] : '', placeholder: '자동 ' + c + auto[c], 'aria-label': c + ' 박스 번호',
              onchange: function (ev) { var v = parseInt(ev.target.value, 10); if (v > 0) e.labelNo[c] = v; else delete e.labelNo[c]; build(); } });
            return h('div', { class: 'eq-num-row' },
              h('span', { class: 'eq-badge', style: { background: colorOf(e), color: DM.textOn(colorOf(e)) } }, h('span', null, c + DM.equipNo(e, c))),
              h('span', { class: 'eq-num-name sub' }, e.labelNo[c] > 0 ? '직접 정함 (자동이면 ' + c + auto[c] + ')' : '자동'),
              inp,
              dups.indexOf(c) >= 0 ? h('span', { class: 'warn' }, '앞에 같은 번호 있음') : null);
          }))));
      }
      // 장비별 조사 번호 (장비에 저장된 측정 번호). 예: R4 → 1, 2  /  S4 → 1
      var nc = e.codes.filter(function (c) { return !(RC && DM.rebar.keyOf(c)) && !(SM && DM.stmark.keyOf(c)); }); // 철근콘크리트 항목의 번호는 입력 화면에
      if (nc.length) {
        body.appendChild(h('div', { class: 'fld full' }, h('span', null, '조사 번호 (장비에 저장된 측정 번호)'),
          h('div', { class: 'eq-nums' }, nc.map(function (c) {
            var inp = h('input', { class: 'inp', type: 'text', inputmode: 'numeric', value: e.nums[c] || '', placeholder: '예: 1, 2  또는  3~5', 'aria-label': c + DM.equipNo(e, c) + ' 조사 번호',
              oninput: function (ev) { e.nums[c] = ev.target.value; }, onchange: function (ev) { e.nums[c] = DM.normNums(ev.target.value); ev.target.value = e.nums[c]; } });
            var nx = nextNum(c, e);
            return h('div', { class: 'eq-num-row' },
              h('span', { class: 'eq-badge', style: { background: colorOf(e), color: DM.textOn(colorOf(e)) } }, h('span', null, c + (shown.indexOf(c) >= 0 ? DM.equipNo(e, c) : ''))),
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
      if (!hasD() && !RC && !SM) { // 단면 규격(D)이 있으면 부재·비고는 입력 화면에
        var mOpts = MEMBER_OPTS.slice(); if (e.member && mOpts.indexOf(e.member) < 0) mOpts.unshift(e.member);
        g.appendChild(h('label', { class: 'fld' }, h('span', null, '부재'),
          h('select', { class: 'inp', value: e.member || '-', onchange: function (ev) { e.member = ev.target.value; } }, mOpts.map(function (m) { return h('option', { value: m }, m); }))));
      }
      g.appendChild(h('label', { class: 'fld' }, h('span', null, '열번호'), h('input', { class: 'inp', type: 'text', value: e.gridCol || '', oninput: function (ev) { e.gridCol = ev.target.value; } })));
      if (!hasD() && !RC && !SM) g.appendChild(h('label', { class: 'fld full' }, h('span', null, '비고'), h('input', { class: 'inp', type: 'text', value: e.remark || '', oninput: function (ev) { e.remark = ev.target.value; } })));
      body.appendChild(g);
      if (!RC && !SM && !DM.steel.clean(e.steel) && e.codes.some(DM.rebar.keyOf)) body.appendChild(h('div', { class: 'fld full' }, h('button', { type: 'button', class: 'btn', onclick: ui.guard(toRc) }, '철근콘크리트 조사 화면으로 바꾸기')));
      body.appendChild(h('div', { class: 'fld full' }, h('span', null, '박스 색상'),
        h('div', { class: 'eq-colors' }, DM.EQUIP_COLORS.map(function (c) {
          var on = colorOf(e) === c.hex;
          return h('button', { type: 'button', class: 'eq-color' + (on ? ' on' : ''), title: c.name, 'aria-label': c.name, 'aria-pressed': on ? 'true' : 'false', style: { background: c.hex }, onclick: function () { e.color = c.hex; build(); } });
        }))));
    }
    // 예전에 찍은 마킹을 철근콘크리트 화면으로: 적어 둔 R·S 번호는 그대로 옮김 (실행 취소 가능)
    function toRc() {
      var p = Object.assign(patchOf(), {}), n = DM.rebar.start(e.codes, Object.assign({}, e, p)); if (!n) return;
      sh.close(); return S.updateEquip(e.id, Object.assign(p, n)).then(function () { DM.openEquipEditor(e.id, null, null, false, 'edit'); });
    }
    build();
    // '고친 것' 판단: 사진은 바로 저장되므로 따로
    function snap() { var s = DM.steel.clean(e.steel) || {}; delete s.photos; return JSON.stringify([e.floor, e.codes, e.nums, e.labelNo, e.member || '', e.gridCol || '', String(e.remark || ''), e.color || '', s]); }
    var base = { v: snap() };
    function dirty() { return snap() !== base.v; }
    function patchOf() {
      if (!e.codes.length) throw new Error('조사 장비를 1개 이상 선택해 주세요.');
      var nums = {}; // 선택된 장비의 번호만 남긴다
      e.codes.forEach(function (c) { var v = DM.normNums(e.nums[c]); if (v) nums[c] = v; });
      var labelNo = {}; // 선택된 장비의 직접 정한 박스 번호만 남긴다
      e.codes.forEach(function (c) { if (e.labelNo[c] > 0) labelNo[c] = e.labelNo[c]; });
      var patch = { floor: e.floor, codes: e.codes, nums: nums, labelNo: labelNo, member: e.member, gridCol: e.gridCol, remark: e.remark, color: e.color };
      if (!src.labelNo && !Object.keys(labelNo).length) delete patch.labelNo; // 예전 행은 바뀐 게 없으면 그대로
      var st = hasD() ? DM.steel.clean(e.steel) : null;
      if (st || cur().steel) patch.steel = st; // 단면 규격(D)을 뺐으면 철골 규격도 지움
      if (RC) {
        if (patch.floor !== src.floor && src.rc.grp && S.equips.some(function (x) { return x !== src && x.rc && x.rc.grp && x.rc.set === src.rc.set; })) throw new Error('묶인 마킹은 층을 바꿀 수 없습니다. 먼저 [분리]해 주세요.');
        var r = DM.rebar.repick(e, e.codes); patch.codes = r.codes; patch.rc = r.rc; patch.nums = Object.assign(r.nums, nums, r.nums); delete patch.member; delete patch.remark;
      }
      if (SM) { // 철골: 형강·부재·비고는 입력 화면 것 그대로, 고른 장비만 항목에 반영
        var q = DM.stmark.repick(e, e.codes); patch.codes = q.codes; patch.sm = q.sm; patch.nums = Object.assign(q.nums, nums, q.nums); delete patch.member; delete patch.remark; delete patch.steel;
      }
      return patch;
    }
    function save(leave) { // leave: 저장 뒤 다른 곳으로 감 (보기로 안 돌아옴)
      var patch = patchOf(), back = sh.box.parentNode, lose = startD && !hasD() && DM.steel.clean(e.steel);
      leave = leave === true || back.__dmLeave;
      return (lose ? ui.confirm('단면 규격(' + DC + ')을 빼면 적어 둔 치수·규격과 측정 사진도 이 마킹에서 빠집니다. 저장할까요? (실행 취소 가능)', '빼고 저장', true) : Promise.resolve(true)).then(function (ok) {
        if (!ok) return;
        sh.close();
        return S.updateEquip(e.id, patch).then(function () {
          var c = cur();
          if (c.noDup) ui.toast('박스 번호 ' + DM.equipDupLabels([c]).join(', ') + ' 가 앞에도 있습니다 — 번호를 확인해 주세요.');
          if (!leave && (hasD() || RC || SM) && c.floor === S.project.activeFloor && !document.querySelector('.sheet-back')) DM.openEquipEditor(e.id, null, null, false, startD ? 'view' : 'edit'); // RC 는 입력 화면으로
          return true;
        });
      });
    }
    var inPlan = DM.activeTab && DM.activeTab() === 'eplan';
    var jump = h('button', { class: 'btn', onclick: ui.guard(function () {
      return save(true).then(function (ok) {
        if (ok) return inPlan ? DM.showEquip(e.id, 'esheet') : DM.showEquip(e.id, 'eplan', { place: !hasXY(cur()) });
      });
    }) }, inPlan ? '장비조사표에서 보기' : hasXY(src) ? '위치도에서 보기' : '위치도에서 위치 지정');
    var delB = h('button', { class: 'btn danger', onclick: ui.guard(function () {
      return ui.confirm('이 장비조사 행을 삭제할까요? (위치도 마킹도 함께 삭제, 실행 취소 가능)', '삭제', true).then(function (ok) { if (ok) { sh.close(); return S.removeEquips([e.id]); } });
    }) }, '삭제');
    var saveB = h('button', { class: 'btn primary grow', onclick: ui.guard(function () { return save(); }) }, '저장');
    function go(label, m, cls) { return h('button', { class: 'btn' + (cls || ''), onclick: function () { setMode(m); } }, label); }
    function foot() {
      if (mode === 'view') return [jump, go('내용 수정', 'edit', ' primary grow')];
      var others = e.codes.filter(function (c) { return c !== DC; });
      if (mode === 'edit') return [delB, go(others.length ? others.join('·') + ' 번호 · 세부' : '세부 수정', 'detail'), saveB]; // 함께 조사한 장비의 조사 번호도 세부에
      if (RC || SM) return [h('button', { class: 'btn', onclick: ui.guard(function () { return (dirty() ? ui.confirm('고친 내용을 저장하지 않고 돌아갈까요?', '돌아가기', true) : Promise.resolve(true)).then(function (ok) { if (ok) { sh.close(); DM.openEquipEditor(e.id, null, null, false, 'edit'); } }); }) }, '뒤로'), saveB];
      return startD ? [go('뒤로', 'edit'), saveB] : [delB, jump, saveB];
    }
    function setMode(m) {
      if (m !== 'detail' && !hasD()) { ui.toast('단면 규격(' + DC + ')을 켜야 치수를 적을 수 있습니다. 빼려면 [저장]을 누르세요.', 4000); return; }
      mode = m; ctx.slot = null; if (m === 'view') fromView = true;
      if (document.activeElement && sh.box.contains(document.activeElement)) document.activeElement.blur();
      build(); drawHead();
      var ft = sh.box.querySelector('.sheet-foot'); ft.textContent = ''; foot().forEach(function (b) { ft.appendChild(b); });
      sh.box.querySelector('.sheet-body').scrollTop = 0; padSync();
      document.dispatchEvent(new CustomEvent('dm-editor', { detail: { back: sh.box.parentNode, kind: 'mode' } }));
    }
    sh = ui.sheet(titleOf(), body, foot(), fresh ? function () {
      ui.confirm('방금 찍은 장비 마킹 No.' + e.no + ' 를 지울까요? [취소]를 누르면 고른 장비로 마킹만 남습니다.', '지우기', true).then(function (ok) {
        if (ok) return S.removeEquips([e.id]);
      });
    } : null, { side: true });
    // 카메라 폰: 지금 찍을 치수 칸(예: D1 · H)을 폰에 띄우고, 받은 사진은 이 창을 거쳐 저장 (창의 [저장]이 덮어쓰지 않게)
    var winId = e.id + Date.now().toString(36);
    if (DM.photoIn) DM.photoIn.setTarget({
      id: '', steelId: e.id,
      alive: function () { return sh.box.isConnected; },
      win: function () { return winId + mode; },
      busy: function () { return mode !== 'detail'; },
      rows: function () { return mode !== 'detail' && hasD() ? DM.steel.camRows(e, DC + DM.equipNo(e, DC)) : []; },
      row: function () { return this.rows()[DM.steel.camSlot(ctx)] || null; },
      label: function () { var r = this.row(); return r ? r.no : ''; },
      steel: function () { return e.steel; },
      put: putPhoto,
    });
    padSync = ui.keypad(sh.box); drawHead(); if (steelEl) steelEl.__bind();
    // skin.js: 저장 확인·뒤로가기(입력·세부 → 보기)용
    sh.box.parentNode.__dm = { own: true, mode: function () { return mode; }, setMode: setMode, dirty: dirty, canBack: function () { return fromView && mode !== 'view'; } };
  }
  /* ---- 장비 목록: 약칭·이름 등록/수정/삭제, 체크 = 새 마킹에 기본으로 넣을 장비 (PC '장비 이름 및 약칭') ----
     약칭을 고치면 이미 찍은 마킹도 함께 바뀐다 (2026-12-16 사용자: "이미 등록해둔 장비 마킹 및 이름들을 수정할 수 있게 변경") */
  function openEquipList() {
    var conf = DM.equipConf(S.project), list = conf.list.map(function (q) { return Object.assign({ from: q.code }, q); }); // from = 열 때의 약칭
    var body = h('div', { class: 'form' }), nameIn, codeIn;
    function normCode(v) { return String(v || '').trim().toUpperCase(); }
    function checkCode(c) { if (!/^[A-Z]{1,4}$/.test(c)) throw new Error('약칭은 영문 1~4자로 입력해 주세요. (번호가 뒤에 붙습니다)'); }
    function has(c) { return list.some(function (q) { return normCode(q.code) === c; }); }
    function build() {
      body.textContent = '';
      body.appendChild(h('p', { class: 'sub' }, '약칭과 이름은 칸을 눌러 고칩니다. 약칭을 고치면 이미 찍은 마킹도 함께 바뀝니다. 체크한 장비는 새 마킹에 기본으로 들어갑니다.'));
      body.appendChild(ui.selAll(function (on) { list.forEach(function (q) { q.checked = on; }); build(); })); // 2026-12-21 사용자 "여기 모두선택 버튼 만들어줘"
      body.appendChild(h('div', { class: 'eq-list' }, list.map(function (q, i) {
        return h('div', { class: 'eq-item' },
          h('input', { type: 'checkbox', checked: !!q.checked, 'aria-label': q.name + ' 새 마킹에 기본으로', onchange: function (ev) { q.checked = ev.target.checked; } }),
          h('input', { class: 'inp eq-cd', type: 'text', value: q.code, maxlength: 4, autocapitalize: 'characters', autocomplete: 'off', spellcheck: 'false', 'aria-label': q.name + ' 약칭', oninput: function (ev) { q.code = ev.target.value; }, onchange: function (ev) { ev.target.value = q.code = normCode(q.code); } }),
          h('input', { class: 'inp eq-nm', type: 'text', value: q.name, autocomplete: 'off', 'aria-label': q.code + ' 장비 이름', oninput: function (ev) { q.name = ev.target.value; } }),
          h('button', { class: 'btn small danger', type: 'button', onclick: function () { list.splice(i, 1); build(); } }, '삭제'));
      })));
      var more = DM.EQUIP_MORE.filter(function (m) { return !has(m[0]); });
      if (more.length) body.appendChild(h('div', { class: 'fld full' }, h('span', null, '눌러서 추가'), h('div', { class: 'eq-codes' }, more.map(function (m) {
        return h('button', { type: 'button', class: 'eq-code', onclick: function () { list.push({ code: m[0], name: m[1], desc: m[1], checked: false }); build(); } }, h('b', null, m[0]), ' ' + m[1]);
      }))));
      nameIn = h('input', { class: 'inp', type: 'text', placeholder: '장비 이름 (예: 초음파)' });
      codeIn = h('input', { class: 'inp', type: 'text', placeholder: '약칭 (예: U)', maxlength: 4, style: { width: '90px' } });
      body.appendChild(h('div', { class: 'eq-add' }, nameIn, codeIn, h('button', { class: 'btn', type: 'button', onclick: ui.guard(function () {
        var n = nameIn.value.trim(), c = normCode(codeIn.value);
        if (!n || !c) throw new Error('장비 이름과 약칭을 모두 입력해 주세요.');
        checkCode(c);
        if (has(c)) throw new Error('이미 있는 약칭입니다: ' + c);
        list.push({ code: c, name: n, desc: n, checked: true }); build();
      }) }, '등록')));
    }
    build();
    var s = ui.sheet('장비 목록', body, [
      h('button', { class: 'btn primary grow', onclick: ui.guard(function () {
        if (!list.length) throw new Error('장비를 1개 이상 남겨 주세요.');
        var seen = {}, ren = {}, used = {};
        list.forEach(function (q) {
          q.code = normCode(q.code); q.name = String(q.name || '').trim();
          checkCode(q.code);
          if (!q.name) throw new Error(q.code + ' 의 장비 이름을 입력해 주세요.');
          if (seen[q.code]) throw new Error('약칭이 겹칩니다: ' + q.code);
          seen[q.code] = 1;
          if (q.from && q.from !== q.code) ren[q.from] = q.code;
        });
        S.equips.forEach(function (e) { (e.codes || []).forEach(function (c) { used[c] = (used[c] || 0) + 1; }); });
        var olds = Object.keys(ren);
        // 목록에서 지운 장비가 아직 마킹에 남아 있는데 다른 장비를 그 약칭으로 바꾸면 두 장비가 섞인다
        olds.forEach(function (o) { if (used[ren[o]] && !ren[ren[o]]) throw new Error('약칭 ' + ren[o] + ' 는 목록에서 지운 장비의 마킹 ' + used[ren[o]] + '개에 남아 있어 쓸 수 없습니다.'); });
        if (olds.length && ui.sideOpen()) throw new Error('열려 있는 장비조사 편집창을 먼저 닫아 주세요.');
        var out = list.map(function (q) { var c = Object.assign({}, q); delete c.from; return c; });
        if (JSON.stringify(out) === JSON.stringify(conf.list)) { s.close(); return; }
        var n = S.equips.filter(function (e) { return (e.codes || []).some(function (c) { return ren[c]; }); }).length;
        return (n ? ui.confirm('약칭을 ' + olds.map(function (o) { return o + ' → ' + ren[o]; }).join(', ') + ' 로 바꿉니다. 이미 찍은 마킹 ' + n + '개도 함께 바뀝니다. (실행 취소 가능)', '바꾸기') : Promise.resolve(true)).then(function (ok) {
          if (!ok) return;
          s.close();
          return S.saveEquipList(out, ren).then(function (k) { ui.toast('장비 목록을 저장했습니다.' + (k ? ' 마킹 ' + k + '개도 바꿨습니다.' : '')); });
        });
      }) }, '저장')]);
  }

  DM.registerTab({ id: 'esheet', label: '장비조사표', order: 5, render: render });
  DM.openEquipEditor = openEditor;
  /* 장비별 조사 수량 (2026-12-11): 개소 = 그 장비를 고른 마킹(행) 수. { cols, floors: [{ floor, n, by: { R: 3 } }] (위층 먼저, 행이 있는 층만), total: { n, by } } */
  DM.equipCounts = function () {
    var cols = equipCols();
    function count(rows) { var by = {}; cols.forEach(function (c) { by[c] = rows.filter(function (e) { return DM.equipShown(e).indexOf(c) >= 0; }).length; }); return { n: rows.length, by: by }; }
    var fl = DM.floorsTopDown(S.project.floors).map(function (f) { var o = count(S.equips.filter(function (e) { return e.floor === f; })); o.floor = f; return o; }).filter(function (o) { return o.n; });
    return { cols: cols, floors: fl, total: count(S.equips) };
  };
  DM.equipReport = { pages: reportPages, build: buildReport, open: openReport, cols: equipCols };
  DM.openEquipList = openEquipList;
})(window.DM = window.DM || {});
