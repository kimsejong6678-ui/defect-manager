/* 단축키 바꾸기 (2026-12-21 사용자: "각 버튼별 단축키 지정 설정도 가능하게 해줄 수 있어? 게임들에 있는 기능처럼, 기능을 쭉 나열하고 단축키를 지정하는 느낌으로.
   이 방식 또는 단축키 설정 모드를 시작한 후 각 버튼을 누를 때마다 단축키 지정이 가능한 방식도 고려해줘")
   - 두 가지 다 만듦: ① [단축키 설정] 창 = 묶음별 기능 목록 · 키 두 벌(세트 1·2) · 칸을 누르고 키를 누르면 바뀜 · [기본값 복원]
                      ② [화면에서 눌러 지정] = 모드를 켠 뒤 화면의 버튼(위치도 편집 버튼·왼쪽 메뉴·확대 버튼)을 누르면 그 버튼의 키를 바꿈
   - 저장: S.settings.hotkeys = { 기능 id: ['Ctrl+S', ''] } (기기마다, 기본값과 다른 것만). 키보드가 있는 PC 판(DM.PC)에서만 씀.
   - 키 이름: Ctrl·Alt·Shift + 글자(A~Z, 한글 입력 상태도 같은 자리 글자) / 숫자 / F1~F12 / PageUp 등. 기호(+ - = 0)는 Shift 를 안 붙임.
   - 바꿀 수 없는 키: Esc(닫기), ↑↓(위아래 결함), Enter(편집), Delete(삭제) — 목록에 '고정' 으로 보임.
   실제 키 처리는 skin.js 가 DM.hotkeys.match 로 한다. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;
  var NAV = ['홈', '결함위치도', '결함조사지', '기타조사지', '장비위치도', '장비조사표', '변형 및 기울기', '채움벽·허리벽', '수량선정', '설정'];
  // [id, 묶음, 이름, 기본 키 두 벌, 화면 버튼(눌러 지정용)]
  var ACTIONS = [
    ['plan.add', '위치도 편집', '마킹 추가', ['1', ''], ['.planbar .tb-add']],
    ['plan.cover', '위치도 편집', '덮개 (장비위치도에서는 장비 고르기)', ['2', ''], ['.planbar .tb-cover', '.planbar .tb-equip']],
    ['plan.area', '위치도 편집', '범위 마킹', ['3', ''], ['.planbar .tb-area']],
    ['plan.line', '위치도 편집', '선 마킹', ['4', ''], ['.planbar .tb-line']],
    ['plan.view', '위치도 편집', '전경', ['5', ''], ['.planbar .tb-view']],
    ['plan.rail', '위치도 편집', '난간 높이', ['6', ''], ['.planbar .tb-rail']],
    ['plan.undo', '위치도 편집', '취소 (되돌리기 버튼, 도면 탭 모두)', ['Z', ''], ['.planbar .tb-undo']],
    // 2026-12-28 사용자 "제안대로 넣어줘": 새 탭 두 개의 버튼. 그 탭에서만 쓰는 키라 위치도 편집의 1~6 과 같아도 됨 (scope)
    ['deform.sag', '변형 및 기울기 · 채움벽·허리벽', '처짐 찍기', ['1', ''], ['.planbar .tb-sag']],
    ['deform.settle', '변형 및 기울기 · 채움벽·허리벽', '부동침하 찍기', ['2', ''], ['.planbar .tb-settle']],
    ['deform.tilt', '변형 및 기울기 · 채움벽·허리벽', '기울기 찍기', ['3', ''], ['.planbar .tb-tilt']],
    ['mwall.wall', '변형 및 기울기 · 채움벽·허리벽', '벽 긋기 (채움벽·허리벽 탭)', ['1', ''], ['.planbar .tb-wall']],
    ['dfw.table', '변형 및 기울기 · 채움벽·허리벽', '결과표 (두 탭 모두)', ['4', ''], ['.planbar .tb-table']],
    ['save', '저장 · 되돌리기', '저장', ['Ctrl+S', ''], null],
    ['undo', '저장 · 되돌리기', '되돌리기', ['Ctrl+Z', ''], null],
    ['redo', '저장 · 되돌리기', '다시 실행', ['Ctrl+Y', 'Ctrl+Shift+Z'], null],
    ['search', '찾기 · 내보내기', '결함조사지 검색', ['Ctrl+F', ''], null],
    ['export', '찾기 · 내보내기', '내보내기 (위치도·엑셀·장비조사표 PDF)', ['Ctrl+P', ''], null],
    ['guide', '찾기 · 내보내기', '가이드', ['F1', ''], ['.dmx-guide']],
    ['floor.up', '도면 보기', '윗층', ['PageUp', ''], null],
    ['floor.down', '도면 보기', '아래층', ['PageDown', ''], null],
    ['zoom.in', '도면 보기', '확대', ['+', '='], ['.plan-view .zoom-ctl .zbtn:nth-child(1)']],
    ['zoom.out', '도면 보기', '축소', ['-', ''], ['.plan-view .zoom-ctl .zbtn:nth-child(2)']],
    ['zoom.fit', '도면 보기', '전체 보기', ['0', ''], ['.plan-view .zoom-ctl .zbtn:nth-child(3)']],
  ].concat(NAV.map(function (n, i) { return ['nav.' + (i + 1), '화면 이동', n, ['Alt+' + (i + 1) % 10, ''], ['.nav-btn[aria-label="' + n + '"]']]; }));
  var FIXED = [['Esc', '창 닫기 (고친 게 있으면 저장 확인) · 변형·벽 탭에서 찍던 것 끝내기'], ['↑ ↓', '위아래 결함·장비 고르기'], ['Enter', '고른 것 편집'], ['Delete · Backspace', '고른 것 삭제 (확인 창)']];
  var BY = {}; ACTIONS.forEach(function (a) { BY[a[0]] = { id: a[0], group: a[1], name: a[2], def: a[3], sels: a[4] || [] }; });
  var GROUPS = ACTIONS.map(function (a) { return a[1]; }).filter(function (g, i, l) { return l.indexOf(g) === i; });

  function saved() { return (S.settings && S.settings.hotkeys) || {}; }
  // 키가 먹는 탭. null = 어디서나. 같은 키라도 먹는 탭이 겹치지 않으면 함께 쓸 수 있음
  var DRAW = ['plan', 'eplan', 'deform', 'mwall'], SCOPE = { plan: ['plan', 'eplan'], deform: ['deform'], mwall: ['mwall'], dfw: ['deform', 'mwall'] };
  function scope(id) { return id === 'plan.undo' ? DRAW : SCOPE[id.split('.')[0]] || null; }
  function meets(a, b) { var x = scope(a), y = scope(b); return !x || !y || x.some(function (t) { return y.indexOf(t) >= 0; }); }
  function tabIds(tab) { return Object.keys(BY).filter(function (id) { var s = scope(id); return !!s && s.indexOf(tab) >= 0; }); } // 그 탭의 편집 키
  function keys(id) {
    var all = saved(), s = all[id];
    // 기본 키를 사용자가 이미 다른 기능에 준 경우엔 비워 둠 (업데이트로 새 기본 키가 생겨도 사용자가 정한 키가 먼저)
    var l = s || BY[id].def.map(function (k) { return k && Object.keys(all).some(function (o) { return o !== id && BY[o] && all[o].indexOf(k) >= 0 && meets(o, id); }) ? '' : k; });
    return l.slice(0, 2).concat(['', '']).slice(0, 2);
  }
  function label(id) { return keys(id).filter(Boolean)[0] || ''; }
  function nice(k) { return String(k || '').replace('PageUp', 'Page Up').replace('PageDown', 'Page Down'); }
  // 눌린 키 → 'Ctrl+Shift+S' 같은 이름 (꾸밈 키만 눌렀으면 '')
  function combo(e) {
    var k = e.key, m = /^Key([A-Z])$/.exec(e.code || ''), d = /^(?:Digit|Numpad)(\d)$/.exec(e.code || ''), base;
    if (/^(Control|Alt|Shift|Meta|Process|Unidentified|Dead|HangulMode|HanjaMode)$/.test(k)) return '';
    if (m) base = m[1]; else if (d && !/^[+\-*/.]$/.test(k)) base = d[1];
    else if (/^F\d{1,2}$/.test(k)) base = k;
    else if (k === ' ') base = 'Space';
    else if (k && k.length === 1) base = k.toUpperCase();
    else base = k;
    var sym = base.length === 1 && !/[A-Z0-9]/.test(base);
    return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey && !sym ? 'Shift+' : '') + base;
  }
  function match(e, ids) {
    var c = combo(e); if (!c) return null;
    var l = ids || Object.keys(BY);
    for (var i = 0; i < l.length; i++) if (keys(l[i]).indexOf(c) >= 0) return l[i];
    return null;
  }
  function ids(group) { return ACTIONS.filter(function (a) { return a[0].indexOf(group + '.') === 0; }).map(function (a) { return a[0]; }); }
  // 글자 칸에 있을 때 막을 키 (Ctrl·Alt 없이 누르는 키, F 키 빼고)
  function plain(e) { return !(e.ctrlKey || e.metaKey || e.altKey) && !/^F\d{1,2}$/.test(e.key); }
  var BAD = /^(Escape|Enter|Tab|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Delete|Backspace)$/;

  function put(id, set, k) {
    var all = Object.assign({}, saved()), cur = keys(id).slice();
    cur[set] = k;
    // 같은 키를 쓰던 다른 기능은 그 칸을 비움 (게임처럼)
    var moved = [];
    if (k) Object.keys(BY).forEach(function (o) {
      if (!meets(o, id)) return; // 다른 탭에서만 쓰는 키는 그대로
      var ok = keys(o).slice(), ch = false;
      ok.forEach(function (x, i) { if (x === k && !(o === id && i === set)) { ok[i] = ''; ch = true; } });
      if (ch) { moved.push(BY[o].name); all[o] = ok; }
    });
    all[id] = cur;
    Object.keys(all).forEach(function (o) { if (BY[o] && all[o].join('|') === BY[o].def.join('|')) delete all[o]; });
    return S.saveSettings({ hotkeys: all }).then(function () { changed(); return moved; });
  }
  function reset() { return S.saveSettings({ hotkeys: {} }).then(changed); }
  var subs = [];
  function changed() { subs.forEach(function (f) { try { f(); } catch (e) { /* 무시 */ } }); }

  // 키 하나 받기: 작은 창 '새 키를 누르세요' (Esc = 취소, Backspace/Delete = 비우기)
  var capturing = false;
  function capture(id, set) {
    return new Promise(function (done) {
      var a = BY[id], box = h('div', { class: 'hk-cap', role: 'dialog', 'aria-label': '단축키 누르기' },
        h('b', null, a.name), h('div', { class: 'hk-cap-k' }, '새 키를 누르세요'),
        h('p', { class: 'sub' }, '지금: ' + (nice(keys(id)[set]) || '없음') + ' · Esc 취소 · Backspace 비우기'),
        h('button', { type: 'button', class: 'btn small', onclick: function () { end(null); } }, '취소'));
      var back = h('div', { class: 'hk-cap-back' }, box);
      function key(e) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.key === 'Escape') { end(null); return; }
        if (e.key === 'Backspace' || e.key === 'Delete') { end(''); return; }
        var c = combo(e); if (!c) return;
        if (BAD.test(e.key)) { box.querySelector('.hk-cap-k').textContent = nice(c) + ' 는 쓸 수 없습니다 (고정 키)'; return; }
        end(c);
      }
      function end(v) {
        window.removeEventListener('keydown', key, true); back.remove(); capturing = false;
        if (v === null) { done(null); return; }
        put(id, set, v).then(function (moved) {
          ui.toast(a.name + ': ' + (nice(v) || '없음') + (moved.length ? ' (' + moved.join(', ') + ' 에서 뺌)' : ''), 3500);
          done(v);
        });
      }
      capturing = true;
      window.addEventListener('keydown', key, true);
      document.body.appendChild(back);
    });
  }

  // ① 기능 목록 창
  function open() {
    var body = h('div', { class: 'hk' }), shut = {}, sh;
    function cell(id, set) {
      var k = keys(id)[set];
      return h('button', { type: 'button', class: 'hk-k' + (k ? '' : ' none'), 'aria-label': BY[id].name + ' 세트 ' + (set + 1) + ' 바꾸기', onclick: function () { capture(id, set).then(draw); } }, nice(k) || '—');
    }
    function draw() {
      body.textContent = '';
      body.appendChild(h('div', { class: 'hk-top' },
        h('p', { class: 'sub' }, '칸을 누르고 새 키를 누르면 바뀝니다. 다른 기능이 쓰던 키면 그 기능에서는 빠집니다. 이 PC 에만 저장됩니다.'),
        h('div', { class: 'hk-acts' },
          h('button', { type: 'button', class: 'btn small', onclick: function () { sh.close(); startPick(); } }, '화면에서 눌러 지정'),
          h('button', { type: 'button', class: 'btn small', onclick: ui.guard(function () { return ui.confirm('단축키를 모두 처음 값으로 되돌릴까요?', '기본값 복원').then(function (ok) { if (ok) return reset().then(function () { draw(); ui.toast('기본값으로 되돌렸습니다.'); }); }); }) }, '기본값 복원'))));
      GROUPS.concat(['고정 키']).forEach(function (g) {
        var sec = h('section', { class: 'hk-g' + (shut[g] ? ' shut' : '') });
        sec.appendChild(h('button', { type: 'button', class: 'hk-gh', 'aria-expanded': String(!shut[g]), onclick: function () { shut[g] = !shut[g]; draw(); } }, h('span', null, shut[g] ? '▸' : '▾'), h('b', null, g)));
        if (!shut[g]) {
          var t = h('div', { class: 'hk-t' }, h('div', { class: 'hk-r hd' }, h('span', null, '기능'), h('span', null, '세트 1'), h('span', null, '세트 2')));
          if (g === '고정 키') FIXED.forEach(function (f) { t.appendChild(h('div', { class: 'hk-r fixed' }, h('span', null, f[1]), h('span', { class: 'hk-k fx' }, f[0]), h('span', { class: 'sub' }, '고정'))); });
          else ACTIONS.filter(function (a) { return a[1] === g; }).forEach(function (a) {
            var ch = !!saved()[a[0]];
            t.appendChild(h('div', { class: 'hk-r' + (ch ? ' ch' : '') }, h('span', null, a[2]), cell(a[0], 0), cell(a[0], 1)));
          });
          sec.appendChild(t);
        }
        body.appendChild(sec);
      });
    }
    draw();
    sh = ui.sheet('단축키 설정', body, [h('button', { class: 'btn primary grow', onclick: function () { sh.close(); } }, '완료')]);
  }

  // ② 화면에서 눌러 지정 모드: 버튼을 누르면 그 버튼의 단축키를 바꿈 (모드 동안 버튼 기능은 실행 안 함)
  var pick = null;
  function actionAt(t) {
    for (var i = 0; i < ACTIONS.length; i++) {
      var a = BY[ACTIONS[i][0]];
      if (!here(a.id)) continue;
      for (var j = 0; j < a.sels.length; j++) { var n = t.closest(a.sels[j]); if (n) return { id: a.id, el: n }; }
    }
    return null;
  }
  function here(id) { var s = scope(id); return !s || s.indexOf(DM.activeTab()) >= 0; } // 지금 탭에서 먹는 키인가
  var SCR = [['plan', '결함위치도'], ['eplan', '장비위치도'], ['deform', '변형 및 기울기'], ['mwall', '채움벽·허리벽']];
  function startPick() {
    if (pick) return;
    // 모드 동안에는 왼쪽 메뉴를 눌러도 화면이 안 바뀌므로(메뉴도 키를 바꾸는 버튼) 화면은 여기서 고름
    var scr = h('select', { class: 'inp', 'aria-label': '화면 고르기', onchange: function () { DM.go(scr.value); } }, SCR.map(function (x) { return h('option', { value: x[0], selected: DM.activeTab() === x[0] }, x[1]); }));
    var bar = h('div', { class: 'hk-pick', role: 'status' },
      h('b', null, '단축키 지정 모드'), h('span', null, '바꿀 버튼을 누르세요 (노란 테두리)'), scr,
      h('button', { type: 'button', class: 'btn small', onclick: function () { stopPick(); open(); } }, '목록으로'),
      h('button', { type: 'button', class: 'btn small primary', onclick: stopPick }, '끝내기'));
    function down(e) {
      if (capturing || e.target.closest('.hk-pick, .hk-cap-back')) return;
      var a = actionAt(e.target);
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.type !== 'click') return;
      if (!a) { ui.toast('이 버튼은 단축키를 바꿀 수 없습니다. [목록으로]에서 다른 기능을 바꿀 수 있습니다.', 2500); return; }
      capture(a.id, 0).then(function () { tags(); });
    }
    function esc(e) { if (e.key === 'Escape' && !capturing) { e.preventDefault(); e.stopImmediatePropagation(); stopPick(); } }
    function tags() { // 버튼마다 지금 키를 작은 꼬리표로
      document.querySelectorAll('.hk-tag').forEach(function (x) { x.remove(); });
      ACTIONS.forEach(function (a0) {
        if (!here(a0[0])) return;
        BY[a0[0]].sels.forEach(function (s) { document.querySelectorAll(s).forEach(function (n) { n.appendChild(h('span', { class: 'hk-tag' }, nice(label(a0[0])) || '—')); n.classList.add('hk-able'); if (getComputedStyle(n).position === 'static') n.classList.add('hk-rel'); }); });
      });
    }
    pick = { bar: bar, down: down, esc: esc, tags: tags, mo: new MutationObserver(function () { if (pick && !pick.busy) { pick.busy = true; requestAnimationFrame(function () { if (pick) { tags(); pick.mo.takeRecords(); pick.busy = false; } }); } }) };
    ['pointerdown', 'mousedown', 'click'].forEach(function (t) { window.addEventListener(t, down, true); });
    window.addEventListener('keydown', esc, true);
    document.body.appendChild(bar); document.documentElement.classList.add('hk-picking');
    tags(); pick.mo.observe(document.getElementById('main') || document.body, { childList: true, subtree: true });
  }
  function stopPick() {
    if (!pick) return;
    ['pointerdown', 'mousedown', 'click'].forEach(function (t) { window.removeEventListener(t, pick.down, true); });
    window.removeEventListener('keydown', pick.esc, true);
    pick.mo.disconnect(); pick.bar.remove(); pick = null;
    document.documentElement.classList.remove('hk-picking');
    document.querySelectorAll('.hk-tag').forEach(function (x) { x.remove(); });
    document.querySelectorAll('.hk-able').forEach(function (x) { x.classList.remove('hk-able', 'hk-rel'); });
    changed();
  }

  DM.hotkeys = { ACTIONS: BY, keys: keys, label: label, nice: nice, combo: combo, match: match, ids: ids, plain: plain, tabIds: tabIds, sels: function (id) { return BY[id].sels; },
    put: put, reset: reset, open: open, startPick: startPick, stopPick: stopPick, onChange: function (f) { subs.push(f); }, capturing: function () { return capturing || !!pick; } };
})(window.DM = window.DM || {});
