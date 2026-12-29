/* 공통 UI 헬퍼. 사용자 입력은 항상 textContent/속성으로만 넣는다(innerHTML 미사용). */
(function (DM) {
  'use strict';
  var PROPS = { value: 1, checked: 1, disabled: 1, selected: 1, multiple: 1 };
  DM.h = function (tag, attrs) {
    var el = document.createElement(tag), props = {};
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else if (PROPS[k]) props[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    });
    (function add(list) {
      list.forEach(function (c) {
        if (c == null || c === false) return;
        if (Array.isArray(c)) return add(c);
        el.appendChild(c.nodeType ? c : document.createTextNode(String(c)));
      });
    })([].slice.call(arguments, 2));
    Object.keys(props).forEach(function (k) { el[k] = props[k]; }); // select 는 option 추가 뒤에 value 지정
    return el;
  };
  var h = DM.h;

  DM.tabs = [];
  DM.registerTab = function (t) { DM.tabs.push(t); DM.tabs.sort(function (a, b) { return a.order - b.order; }); };

  var ui = DM.ui = {};
  /* [모두 선택] [모두 해제] 버튼 한 줄 (2026-12-21 사용자 "여러개 선택하는 곳에는 모두선택/모두해제 찾아서 넣어줘"). all(true/false) 를 부름 */
  ui.selAll = function (all) {
    return h('div', { class: 'sel-all' },
      h('button', { type: 'button', class: 'btn small', onclick: function () { all(true); } }, '모두 선택'),
      h('button', { type: 'button', class: 'btn small', onclick: function () { all(false); } }, '모두 해제'));
  };
  ui.toast = function (msg, ms) {
    [].slice.call(document.querySelectorAll('.toast:not(.sticky)')).forEach(function (n) { n.remove(); }); // 겹침 방지
    var t = h('div', { class: 'toast', role: 'status' }, msg);
    document.body.appendChild(t);
    setTimeout(function () { t.remove(); }, ms || 2600);
  };
  // 이벤트 핸들러용: 실패를 화면에 알린다 (조용히 삼키지 않음)
  ui.guard = function (fn) {
    return function () {
      var args = arguments, r;
      try { r = fn.apply(this, args); } catch (e) { ui.toast(DM.describeError(e), 5000); return; }
      if (r && r.catch) r.catch(function (e) { console.error(e); ui.toast(DM.describeError(e), 5000); });
    };
  };
  /* 직접 치는 칸은 누르면 내용이 전체 선택 → 치면 바로 바뀐다 (2026-12-11 사용자: "직접 입력해서 수정해야하는 칸에는 전체 적용해줘").
     한 번 더 누르면 원하는 자리에 커서. 검색 칸과 긴 글 칸(textarea, 메모)은 빼고 — 실수로 지워지지 않게 */
  var selNew = null;
  function selAll(i) { try { i.select(); i.setSelectionRange(0, i.value.length); } catch (e) { /* 지원 안 하는 칸 */ } }
  document.addEventListener('focusin', function (e) {
    var i = e.target; selNew = null;
    if (!i.matches || !i.matches('input') || !/^(text|number|tel|decimal)?$/.test(i.type) || i.readOnly || !i.value) return;
    selNew = i; selAll(i);
  });
  document.addEventListener('click', function (e) { // 마우스·손가락으로 들어온 첫 누름: 커서가 놓이며 풀린 선택을 다시
    var i = selNew; selNew = null;
    if (i && e.target === i && document.activeElement === i && i.selectionStart === i.selectionEnd) selAll(i);
  });
  document.addEventListener('input', function () { selNew = null; }, true);
  /* 열린 창(시트·확인창·사진 크게 보기) 스택. 뒤로가기는 맨 위 창부터 하나씩 닫는다. */
  var layers = [];
  ui.pushLayer = function (cancel) {
    var L = { cancel: cancel };
    layers.push(L);
    return function () { var i = layers.indexOf(L); if (i >= 0) layers.splice(i, 1); };
  };
  ui.closeTopLayer = function () { // 닫은 창이 있으면 true
    if (!layers.length) return false;
    layers[layers.length - 1].cancel();
    return true;
  };

  // onCancel: [닫기]·바깥 터치·뒤로가기로 닫힐 때 호출 (확인창은 '취소'로 처리)
  // opts.side: 넓은 화면에서 오른쪽(왼손잡이 모드면 왼쪽) 세로 패널로 띄운다. 도면이 가리지 않게.
  ui.sideSheet = function () {
    var z = parseFloat(document.documentElement.style.zoom) || 1;
    return window.innerWidth / z >= 640;
  };
  // 옆 입력창(바깥을 막지 않는 것)이 떠 있는지. 떠 있는 동안 위치도는 이동·확대만 받는다
  ui.sideOpen = function () { return !!document.querySelector('.sheet-back.side:not(.modal)'); };
  var lockToast = 0;
  ui.lockedTap = function () {
    if (Date.now() - lockToast < 2500) return;
    lockToast = Date.now();
    ui.toast('입력창을 저장하거나 닫은 뒤 누르세요. 도면 이동·확대는 그대로 됩니다.', 2500);
  };
  // opts.modal: 옆 패널이어도 바깥(도면)을 막고, 바깥을 누르면 닫는다 (더보기 같은 메뉴)
  ui.sheet = function (title, body, footer, onCancel, opts) {
    var side = opts && opts.side && ui.sideSheet(), left = side && DM.store && DM.store.settings && DM.store.settings.hand === 'left';
    // 바깥을 열어 두는 건 위치도 탭에서만 (결함표 등에서는 뒤의 행을 눌러 창이 겹치지 않게 막는다)
    var open = side && !opts.modal && DM.activeTab && /^(plan|eplan|deform|mwall)$/.test(DM.activeTab());
    var back = h('div', { class: 'sheet-back' + (side ? ' side' + (left ? ' left' : '') + (open ? '' : ' modal') : '') }), box = h('div', { class: 'sheet', role: 'dialog', 'aria-label': title }), closed = false, unlayer;
    function close() { if (closed) return; closed = true; unlayer(); back.remove(); }
    function drop() { if (closed) return; close(); if (onCancel) onCancel(); }
    // opts.ask(닫기): 고친 게 있으면 묻는 창을 띄우고 true → 바로 닫지 않음 ([닫기]·바깥·뒤로가기·Esc 모두)
    function cancel() { if (closed || (opts && opts.ask && opts.ask(drop))) return; drop(); }
    unlayer = ui.pushLayer(cancel);
    box.appendChild(h('div', { class: 'sheet-head' }, h('b', null, title), h('button', { class: 'btn ghost', onclick: cancel, 'aria-label': '닫기' }, '닫기')));
    box.appendChild(h('div', { class: 'sheet-body' }, body));
    if (footer) box.appendChild(h('div', { class: 'sheet-foot' }, footer));
    back.appendChild(box);
    // 잘못 눌림 방지: 마커를 누르고 손을 뗄 때 창이 열리면, 그 터치의 뒤따르는 mousedown·click 이
    // 같은 자리의 창 버튼에 떨어진다. 창이 열린 뒤 새로 시작한 터치(pointerdown)가 없으면 잠시 동안 무시한다.
    var armed = false, born = Date.now();
    back.addEventListener('pointerdown', function () { armed = true; }, true);
    ['mousedown', 'mouseup', 'click'].forEach(function (t) {
      back.addEventListener(t, function (e) {
        if (armed || e.detail === 0 || Date.now() - born > 800) return; // 키보드·코드로 누른 것, 충분히 지난 뒤는 그대로
        e.preventDefault(); e.stopPropagation();
      }, true);
    });
    back.addEventListener('click', function (e) { if (e.target === back) cancel(); });
    document.body.appendChild(back);
    // 옆 패널이 방금 누른 마킹을 가리면 위치도가 도면을 옆으로 민다 (plan.js 가 ui.onSideSheet 를 채움)
    if (side && ui.onSideSheet) requestAnimationFrame(function () { if (!closed) ui.onSideSheet(box, left); });
    return { close: close, cancel: cancel, box: box };
  };
  /* 프로그램 자체 숫자 키패드 (2026-12-11 사용자: "숫자를 입력할 경우 프로그램 자체 키패드를 사용할 수 있게", 배치 123⌫ / 456- / 789확 / 0(두 칸).인 — [확인]은 오른쪽 아래 두 줄, 다음 칸으로 가고 마지막 칸이면 끝냄).
     창(box)의 아래 버튼 줄 바로 위에 붙는다. DM.numInput({pad:true}) 칸만 친다.
     always: 늘 보임(단계별 입력) / 없으면 그 칸에 들어가 있는 동안만. */
  ui.ENTER_SVG = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 5v7a3 3 0 0 1-3 3H6"/><path d="M10 11l-4 4 4 4"/></svg>';
  ui.keypad = function (box, always) {
    var cur = null, pad, nextB, holdT = 0;
    function isPad(i) { return !!(i && i.matches && i.matches('input[data-pad]') && box.contains(i)); }
    function target() {
      if (isPad(document.activeElement)) return document.activeElement;
      var i = cur && box.contains(cur) ? cur : box.querySelector('input[data-pad]');
      if (i) i.focus();
      return i;
    }
    function put(i, v, at) { i.value = v; try { i.setSelectionRange(at, at); } catch (e) { /* 무시 */ } i.dispatchEvent(new Event('input', { bubbles: true })); }
    function press(k) {
      var i = target(); if (!i) return;
      var v = i.value, a = i.selectionStart == null ? v.length : i.selectionStart, b = i.selectionEnd == null ? v.length : i.selectionEnd;
      if (k === 'next') { i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); if (isPad(document.activeElement)) sync(document.activeElement); return; }
      if (k === 'clear') { put(i, '', 0); return; }
      if (k === 'back') {
        if (a === b) { if (!a) return; a--; if (v[a] === ',' && a) a--; }
        put(i, v.slice(0, a) + v.slice(b), a); return;
      }
      if (k === '-') { put(i, '-', 1); return; } // '-' = 값 없음
      if (v === '-') { v = ''; a = b = 0; }
      var l = v.slice(0, a), r = v.slice(b);
      if (k === '.') { if ((l + r).indexOf('.') >= 0) return; if (!l) l = '0'; }
      put(i, l + k + r, l.length + 1);
    }
    function key(k, label, cls, aria) {
      var b = h('button', { type: 'button', class: 'kp-k' + (cls ? ' ' + cls : ''), tabindex: '-1', 'data-k': k, 'aria-label': aria || label }, label);
      // 누르는 순간 들어가게(빠르게 쳐도 안 빠짐), 입력칸의 커서는 그대로. [다음]은 손을 뗄 때 — 바뀐 창의 버튼이 같이 눌리지 않게
      b.addEventListener('mousedown', function (e) { e.preventDefault(); });
      b.addEventListener('pointerdown', function (e) {
        if (e.button) return;
        e.preventDefault(); if (k === 'next') return;
        b.__at = Date.now(); press(k);
        if (k === 'back') { clearTimeout(holdT); holdT = setTimeout(function () { press('clear'); }, 600); }
      });
      ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (t) { b.addEventListener(t, function () { clearTimeout(holdT); }); });
      b.addEventListener('contextmenu', function (e) { e.preventDefault(); });
      b.addEventListener('click', function (e) { if (k === 'next' || e.detail === 0 && Date.now() - (b.__at || 0) > 700) press(k); });
      return b;
    }
    nextB = key('next', '확인', 'go');
    // 글자 없이 엔터의 꺾인 화살표만 (2026-12-15 사용자: "결함과 장비 모두 확인키를 엔터의 꺾인 화살표 모양만 넣어줘 글자 빼고"), 읽어 주는 이름은 '확인' 그대로
    nextB.innerHTML = ui.ENTER_SVG;
    pad = h('div', { class: 'kpad', role: 'group', 'aria-label': '숫자 키패드' },
      ['1', '2', '3'].map(function (n) { return key(n, n); }), key('back', '⌫', 'aux', '한 글자 지우기 (길게 누르면 모두)'),
      ['4', '5', '6'].map(function (n) { return key(n, n); }), key('-', '-', 'aux', '값 없음 (-)'),
      ['7', '8', '9'].map(function (n) { return key(n, n); }), nextB, key('0', '0', 'wide'), key('.', '.', '', '소수점'));
    function show(on) {
      if (on === !!pad.parentNode) return;
      if (on) box.insertBefore(pad, box.querySelector('.sheet-foot')); else pad.remove();
      box.classList.toggle('kp-on', on);
    }
    function sync(i) {
      cur = i; nextB.setAttribute('aria-label', i.getAttribute('data-pad') === 'last' ? '확인' : '확인, 다음 칸으로');
      box.querySelectorAll('input.kp-cur').forEach(function (x) { x.classList.remove('kp-cur'); }); i.classList.add('kp-cur');
    }
    box.addEventListener('focusin', function (e) {
      if (!isPad(e.target)) return;
      var was = !!pad.parentNode; sync(e.target); show(true);
      if (!was || !always) { try { (e.target.closest('.fld') || e.target).scrollIntoView({ block: 'nearest' }); e.target.scrollIntoView({ block: 'nearest' }); } catch (er) { /* 무시 */ } }
    });
    if (always) { show(true); var f = box.querySelector('input[data-pad]'); if (f) sync(f); }
    else box.addEventListener('focusout', function () { setTimeout(function () { if (!isPad(document.activeElement)) show(false); }, 150); });
    return function () { var i = document.activeElement; if (isPad(i)) sync(i); show(always || isPad(i)); }; // 창 내용을 바꾼 뒤 다시 맞추기
  };
  ui.confirm = function (msg, okLabel, danger) {
    return new Promise(function (res) {
      var s;
      function done(v) { s.close(); res(v); }
      s = ui.sheet('확인', h('p', { class: 'msg' }, msg), [
        h('button', { class: 'btn', onclick: function () { done(false); } }, '취소'),
        h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: function () { done(true); } }, okLabel || '확인'),
      ], function () { res(false); });
    });
  };
  ui.prompt = function (title, initial, placeholder) {
    return new Promise(function (res) {
      var s, inp = h('input', { type: 'text', class: 'inp', value: initial || '', placeholder: placeholder || '' });
      function done(v) { s.close(); res(v); }
      s = ui.sheet(title, inp, [
        h('button', { class: 'btn', onclick: function () { done(null); } }, '취소'),
        h('button', { class: 'btn primary', onclick: function () { done(inp.value); } }, '확인'),
      ], function () { res(null); });
      setTimeout(function () { inp.focus(); }, 50);
    });
  };
  ui.lightbox = function (imageId) {
    DM.photos.url(imageId, false).then(function (u) {
      if (!u) return;
      var unlayer, b = h('div', { class: 'lightbox', onclick: function () { close(); } }, h('img', { src: u, alt: '사진 크게 보기' }));
      function close() { unlayer(); b.remove(); }
      unlayer = ui.pushLayer(close);
      document.body.appendChild(b);
    });
  };
  ui.thumb = function (imageId, cls) { // 썸네일 <img> (비동기로 src 채움)
    var im = h('img', { class: cls || 'thumb', alt: '', loading: 'lazy' });
    DM.photos.url(imageId, true).then(function (u) { if (u) im.src = u; });
    return im;
  };
  ui.fmtBytes = function (n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.round(n / 1024) + ' KB'; };
})(window.DM = window.DM || {});
