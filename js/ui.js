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
  ui.sheet = function (title, body, footer, onCancel) {
    var back = h('div', { class: 'sheet-back' }), box = h('div', { class: 'sheet', role: 'dialog', 'aria-label': title }), closed = false, unlayer;
    function close() { if (closed) return; closed = true; unlayer(); back.remove(); }
    function cancel() { if (closed) return; close(); if (onCancel) onCancel(); }
    unlayer = ui.pushLayer(cancel);
    box.appendChild(h('div', { class: 'sheet-head' }, h('b', null, title), h('button', { class: 'btn ghost', onclick: cancel, 'aria-label': '닫기' }, '닫기')));
    box.appendChild(h('div', { class: 'sheet-body' }, body));
    if (footer) box.appendChild(h('div', { class: 'sheet-foot' }, footer));
    back.appendChild(box);
    back.addEventListener('click', function (e) { if (e.target === back) cancel(); });
    document.body.appendChild(back);
    return { close: close, cancel: cancel, box: box };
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
