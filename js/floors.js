/* 층 관리 + 여러 쪽 PDF 일괄 불러오기
   - 전체 도면 PDF 를 열면 쪽 하나 = 층 하나. 쪽마다 오른쪽 아래 표제란의 도면 이름을 읽어 층 이름으로 제안한다.
     (예: '지상 3층 상부 결함조사위치도' → '지상 3층 상부'. 표제란 글자를 그대로 쓰고 끝의 '~위치도/평면도' 만 뗀다)
   - 글자 정보가 없는 PDF(스캔 도면)는 이름을 읽지 못하므로 '3쪽' 처럼 두고 사용자가 고친다.
   - 층 이름 변경·삭제·순서 변경. 층 순서는 장비조사 번호(건물 전체 연속일 때)의 기준이다. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;

  /* ---------- 표제란 도면 이름 인식 ---------- */
  var KIND = /(위치도|평면도|배치도|입면도|단면도|구조도|천장도|천정도|상세도|도면)$/;
  var KIND_ANY = /(위치도|평면도|배치도|입면도|단면도|구조도|천장도|천정도|상세도|도면)/;
  var FLOOR_WORD = /(층|지붕|옥탑|지하|지상|피트|PIT|\bB\d|\d\s*F\b|\bRF\b|\bPH\b)/i;
  function cleanName(t) {
    var s = String(t || '').replace(/\s+/g, ' ').trim();
    // 끝 단어가 도면 종류면 뗀다: '지상 3층 상부 결함조사위치도' → '지상 3층 상부', '3층평면도' → '3층'
    var parts = s.split(' '), last = parts[parts.length - 1];
    if (parts.length > 1 && KIND.test(last)) parts.pop();
    else if (KIND.test(last)) parts[parts.length - 1] = last.replace(/[가-힣A-Za-z]*(위치도|평면도|배치도|입면도|단면도|구조도|천장도|천정도|상세도|도면)$/, '');
    s = parts.join(' ').trim();
    return s;
  }
  // 한 쪽의 표제란(화면 기준 오른쪽 55% · 아래 30%)에서 도면 이름 줄을 찾는다
  function titleOf(page) {
    var vp = page.getViewport({ scale: 1 });
    return page.getTextContent().then(function (tc) {
      var items = [];
      tc.items.forEach(function (t) {
        if (!t.str || !t.str.trim()) return;
        var m = t.transform, fs = Math.hypot(m[2], m[3]) || Math.hypot(m[0], m[1]);
        var p = vp.convertToViewportPoint(m[4], m[5]);
        if (p[0] < vp.width * 0.45 || p[1] < vp.height * 0.7) return;
        items.push({ s: t.str, x: p[0], y: p[1], w: t.width || 0, fs: fs });
      });
      // 같은 줄(글자 크기 비슷, 높이 비슷)끼리 왼쪽부터 이어 붙인다
      items.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
      var lines = [];
      items.forEach(function (it) {
        var L = lines.find(function (l) { return Math.abs(l.fs - it.fs) < l.fs * 0.15 && Math.abs(l.y - it.y) < l.fs * 0.5; });
        if (!L) { L = { fs: it.fs, y: it.y, parts: [] }; lines.push(L); }
        L.parts.push(it);
      });
      var best = null;
      lines.forEach(function (l) {
        l.parts.sort(function (a, b) { return a.x - b.x; });
        var text = '', end = null;
        l.parts.forEach(function (p) { text += (end != null && p.x - end > l.fs * 0.25 ? ' ' : '') + p.s; end = p.x + p.w; });
        text = text.replace(/\s+/g, ' ').trim();
        // 도면 종류 말과 층 말이 함께 있는 줄을 가장 우선, 그다음 둘 중 하나, 같은 조건이면 큰 글자
        var score = (KIND_ANY.test(text) ? 1000 : 0) + (FLOOR_WORD.test(text) ? 500 : 0) + l.fs;
        if (score >= 500 && (!best || score > best.score)) best = { text: text, score: score };
      });
      return best ? { title: best.text, name: cleanName(best.text) || best.text } : { title: '', name: '' };
    });
  }

  /* ---------- 여러 쪽 PDF 일괄 불러오기 ---------- */
  function pickBulkPdf() {
    [].slice.call(document.querySelectorAll('input.bulk-file')).forEach(function (n) { n.remove(); });
    var inp = h('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'hidden bulk-file' });
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; inp.remove();
      if (f) ui.guard(function () { return openBulk(f); })();
    });
    inp.click();
  }
  function openBulk(file) {
    var T = DM.pdfTools;
    if (T.isCad(file)) throw new Error('CAD 파일(DWG/DXF 등)은 바로 열 수 없습니다. CAD에서 PDF로 내보낸 뒤 불러와 주세요.');
    if (!T.isPdf(file)) throw new Error('여러 층 불러오기는 PDF 파일만 됩니다. 이미지 도면은 위치도 탭의 [도면 불러오기]로 한 층씩 넣어 주세요.');
    var note = h('div', { class: 'toast sticky' }, '도면을 여는 중…'); document.body.appendChild(note);
    return T.open(file).then(function (doc) {
      note.remove();
      var pages = [];
      for (var k = 1; k <= doc.numPages; k++) pages.push({ page: k, title: '', name: '', read: false, edited: false, thumb: null, on: true });
      showBulkDialog(doc, file, pages);
    }, function (e) { note.remove(); throw e; });
  }
  /* 확인 창은 바로 띄우고, 쪽마다 도면 이름 → (모두 읽은 뒤) 미리보기 그림을 차례로 채운다.
     도면 해석이 쪽당 1초 이상 걸리므로 기다리지 않고 목록을 보면서 고칠 수 있게 한다. */
  function showBulkDialog(doc, file, pages) {
    var T = DM.pdfTools, list = h('div', { class: 'bulk-list' }), sum = h('div', { class: 'sub' }), prog = h('div', { class: 'bulk-prog' }), s, started = false;
    var loader = { stop: false, cur: Promise.resolve(), titles: 0 };
    function load() {
      var chain = Promise.resolve();
      pages.slice().sort(function (a, b) { return a.page - b.page; }).forEach(function (pg) {
        chain = chain.then(function () {
          if (loader.stop) return;
          return (loader.cur = doc.getPage(pg.page).then(function (p) {
            return titleOf(p).catch(function () { return { title: '', name: '' }; }).then(function (t) {
              pg.title = t.title; pg.read = true; loader.titles++;
              if (!pg.edited) pg.name = t.name || (pg.page + '쪽');
              refresh();
            });
          }));
        });
      });
      pages.slice().sort(function (a, b) { return a.page - b.page; }).forEach(function (pg) {
        chain = chain.then(function () {
          if (loader.stop) return;
          return (loader.cur = T.render(doc, pg.page, 360).then(function (c) { pg.thumb = c; if (!loader.stop) refresh(); }));
        });
      });
      chain.catch(function () { /* 미리보기 실패는 무시 (가져오기는 따로 변환) */ });
    }
    function refresh() { build(); }
    function status(pg) {
      if (!pg.read && !pg.edited) return pg.on ? '이름 읽는 중…' : '';
      if (!pg.on) return '';
      var nm = pg.name.trim().replace(/\s+/g, ' ');
      if (!nm) return '이름 없음';
      if (pages.some(function (o) { return o !== pg && o.on && o.name.trim().replace(/\s+/g, ' ') === nm; })) return '이름 중복';
      if (S.project.floors.indexOf(nm) >= 0) return (S.floorUsage(nm).plan ? '기존 층 · 도면 교체' : '기존 층에 도면 추가');
      return '새 층';
    }
    function build() {
      // 입력 중인 칸이 다시 그려져도 글자·커서가 날아가지 않게: 포커스된 쪽 번호와 커서 위치를 기억
      var ae = document.activeElement, fp = ae && ae.dataset && ae.dataset.page, sel = fp ? [ae.selectionStart, ae.selectionEnd] : null;
      list.textContent = '';
      pages.forEach(function (pg) {
        var st = status(pg);
        var thumb = pg.thumb ? (pg.thumb.className = 'bulk-thumb', pg.thumb) : h('div', { class: 'bulk-thumb ph' }, '미리보기');
        var inp = h('input', { class: 'inp', type: 'text', value: pg.name, placeholder: pg.read ? '층 이름' : '읽는 중…', 'data-page': pg.page, 'aria-label': pg.page + '쪽 층 이름', disabled: !pg.on,
          oninput: function (e) { pg.name = e.target.value; pg.edited = true; }, onchange: function () { build(); } });
        list.appendChild(h('div', { class: 'bulk-row' + (pg.on ? '' : ' off') },
          h('label', { class: 'bulk-chk', title: '가져오기' }, h('input', { type: 'checkbox', checked: pg.on, onchange: function (e) { pg.on = e.target.checked; build(); } })),
          thumb,
          h('div', { class: 'bulk-info' },
            h('div', { class: 'sub' }, pg.page + '쪽' + (pg.read ? (pg.title ? ' · 표제란: ' + pg.title : ' · 표제란 이름을 찾지 못함') : '')),
            inp,
            st ? h('div', { class: 'bulk-st' + (/중복|없음/.test(st) ? ' bad' : /교체/.test(st) ? ' warn' : /읽는/.test(st) ? ' wait' : '') }, st) : null)));
        if (fp && String(pg.page) === fp) { inp.focus(); try { inp.setSelectionRange(sel[0], sel[1]); } catch (_) { /* 무시 */ } }
      });
      var on = pages.filter(function (p) { return p.on; }).length, n = pages.length;
      sum.textContent = '총 ' + n + '쪽 중 ' + on + '쪽을 층으로 가져옵니다. 층 순서는 아래 목록 순서입니다. (표지·범례 쪽은 체크를 해제하세요)';
      prog.textContent = loader.titles < n ? '도면 이름 읽는 중… ' + loader.titles + '/' + n + ' (쪽마다 1~3초)' : '';
    }
    build();
    load();
    var body = h('div', { class: 'form' }, sum, prog,
      h('div', { class: 'toolbar' },
        h('button', { class: 'btn', type: 'button', onclick: function () { pages.reverse(); build(); } }, '순서 뒤집기'),
        h('button', { class: 'btn', type: 'button', onclick: function () { pages.forEach(function (p) { p.on = true; }); build(); } }, '모두 선택'),
        h('button', { class: 'btn', type: 'button', onclick: function () { pages.forEach(function (p) { p.on = false; }); build(); } }, '모두 해제')),
      list);
    s = ui.sheet(file.name + ' — 층별 도면', body, [
      h('button', { class: 'btn primary grow', onclick: ui.guard(function () {
        var sel = pages.filter(function (p) { return p.on; });
        if (!sel.length) throw new Error('가져올 쪽을 1개 이상 선택해 주세요.');
        var waiting = sel.filter(function (p) { return !p.read && !p.edited; });
        if (waiting.length) throw new Error('도면 이름을 아직 읽는 중입니다 (' + loader.titles + '/' + pages.length + '). 잠시 뒤 다시 눌러 주세요.');
        var bad = sel.filter(function (p) { return /중복|없음/.test(status(p)); });
        if (bad.length) throw new Error(bad.map(function (p) { return p.page + '쪽'; }).join(', ') + ': 층 이름이 비었거나 겹칩니다.');
        var rep = sel.filter(function (p) { return /교체/.test(status(p)); });
        var ask = rep.length ? ui.confirm('이미 도면이 있는 층 ' + rep.length + '개(' + rep.map(function (p) { return p.name.trim(); }).join(', ') + ')의 도면을 바꿉니다. 마킹 위치는 그대로 남습니다. 계속할까요?', '바꾸기') : Promise.resolve(true);
        return ask.then(function (ok) {
          if (!ok) return;
          started = true; s.close();
          // 미리보기 그리기를 멈추고, 그리던 한 쪽이 끝나면 변환 시작 (pdf.js 작업이 겹치지 않게)
          loader.stop = true;
          return loader.cur.catch(function () {}).then(function () { return convertAll(doc, file, sel); });
        });
      }) }, '가져오기')], function () { loader.stop = true; if (!started) loader.cur.catch(function () {}).then(function () { T.close(doc); }); });
  }
  // 고른 쪽을 차례로 고해상도 PNG 로 변환 → 모두 끝나면 한 번에 저장 (중간 실패 시 아무것도 저장하지 않음)
  function convertAll(doc, file, sel) {
    var T = DM.pdfTools, pid = S.project.id, n = doc.numPages, entries = [];
    var note = h('div', { class: 'toast sticky' }, '도면 변환 준비 중…'); document.body.appendChild(note);
    var block = ui.pushLayer(function () { ui.toast('도면을 변환하는 중입니다. 끝날 때까지 기다려 주세요.'); });
    function stop() { note.remove(); block(); T.close(doc); }
    var chain = Promise.resolve();
    sel.forEach(function (pg, i) {
      chain = chain.then(function () {
        note.textContent = '도면 변환 중… ' + (i + 1) + '/' + sel.length + ' (' + pg.name.trim() + ')';
        return T.render(doc, pg.page, S.settings.planMaxEdge).then(function (c) {
          return Promise.all([T.toBlob(c, 'image/png'), T.thumb(c), T.legend(doc, pg.page, c)]).then(function (b) {
            entries.push({ name: pg.name.trim().replace(/\s+/g, ' '), rec: { id: DM.uid('img_'), projectId: pid, kind: 'plan', blob: b[0], thumb: b[1], w: c.width, h: c.height, bytes: b[0].size, createdAt: Date.now(), source: { name: file.name, page: pg.page, pages: n, title: pg.title, vt: c.vt }, legend: b[2] } });
            c.width = c.height = 0;
          });
        });
      });
    });
    return chain.then(function () {
      note.textContent = '저장하는 중…';
      // 원본 PDF 도 한 번 보관 (18.34.0: 선명한 위치도 PDF·열번호 읽기에 씀 — 전에는 한 층씩 불러올 때만 보관했음)
      var src = { id: DM.uid('img_'), projectId: pid, kind: 'plansrc', blob: new Blob([file], { type: 'application/pdf' }), bytes: file.size, createdAt: Date.now(), name: file.name };
      return S.importFloorPlans(entries, src).then(function () { return S.mergeLegend([].concat.apply([], entries.map(function (e) { return e.rec.legend || []; }))); });
    }).then(function (nl) {
      stop();
      ui.toast(entries.length + '개 층 도면을 가져왔습니다.' + (nl ? ' 범례 ' + nl + '개 인식.' : '') + ' 층은 높이 순(위층 먼저)으로 놓았습니다. 순서는 [층 관리]에서 바꿀 수 있습니다.', 4500);
    }, function (e) { stop(); throw e; });
  }

  /* ---------- 층 관리 창 ---------- */
  function openFloorManager() {
    var list = h('div', { class: 'floor-list' }), s;
    function build() {
      list.textContent = '';
      var fl = S.project.floors;
      fl.forEach(function (f, i) {
        var u = S.floorUsage(f);
        list.appendChild(h('div', { class: 'floor-row' + (f === S.project.activeFloor ? ' cur' : '') },
          h('div', { class: 'floor-info' }, h('b', null, f),
            h('div', { class: 'sub' }, '결함 ' + u.defects + ' · 장비 ' + u.equips + ' · 도면 ' + (u.plan ? '있음' : '없음') + (u.equipPlan ? ' (장비용 별도)' : ''))),
          h('div', { class: 'floor-act' },
            h('button', { class: 'btn small', 'aria-label': f + ' 위로', disabled: i === 0, onclick: ui.guard(function () { return move(i, -1); }) }, '▲'),
            h('button', { class: 'btn small', 'aria-label': f + ' 아래로', disabled: i === fl.length - 1, onclick: ui.guard(function () { return move(i, 1); }) }, '▼'),
            h('button', { class: 'btn small', onclick: ui.guard(function () {
              return ui.prompt('층 이름 변경', f).then(function (n) { if (n != null) return S.renameFloor(f, n).then(build); });
            }) }, '이름'),
            h('button', { class: 'btn small danger', disabled: fl.length <= 1, onclick: ui.guard(function () {
              var msg = '"' + f + '" 층을 삭제할까요?' + (u.defects || u.equips ? ' 이 층의 결함 ' + u.defects + '건, 장비조사 ' + u.equips + '건도 함께 삭제됩니다.' : '') + ' 되돌릴 수 없습니다.';
              return ui.confirm(msg, '삭제', true).then(function (ok) { if (ok) return S.removeFloor(f).then(build); });
            }) }, '삭제'))));
      });
    }
    function move(i, d) {
      var fl = S.project.floors.slice(), t = fl[i]; fl[i] = fl[i + d]; fl[i + d] = t;
      return S.setFloorOrder(fl).then(build);
    }
    build();
    s = ui.sheet('층 관리', h('div', { class: 'form' },
      h('p', { class: 'sub' }, '층 순서는 장비조사 번호(건물 전체로 이어 매길 때)의 순서가 됩니다. 층 이름·순서를 바꾸거나 층을 지우면 실행 취소 기록은 초기화됩니다.'),
      h('div', { class: 'toolbar' }, h('button', { class: 'btn', onclick: ui.guard(function () { // 18.40.0
        var fl = S.project.floors, sorted = DM.floorsTopDown(fl);
        if (sorted.join('\n') === fl.join('\n')) { ui.toast('이미 높이 순입니다.'); return; }
        return S.setFloorOrder(sorted).then(function () { build(); ui.toast('층을 높이 순(위층 먼저, 상부는 그 층 바로 위)으로 정렬했습니다.'); });
      }) }, '높이 순 정렬 (위층 먼저)')),
      list), [
      h('button', { class: 'btn', onclick: ui.guard(function () { return ui.prompt('층 추가', '', '예: 지상 3층 상부').then(function (n) { if (n != null) return S.addFloor(n.replace(/\s+/g, ' ')).then(build); }); }) }, '+ 층 추가'),
      h('button', { class: 'btn primary grow', onclick: function () { s.close(); pickBulkPdf(); } }, 'PDF로 여러 층 불러오기')]);
  }

  DM.floors = { pickBulkPdf: pickBulkPdf };
  DM.openFloorManager = openFloorManager;
})(window.DM = window.DM || {});
