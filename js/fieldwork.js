/* 도서 현장작업 탭 — 자리만 만들어 둠 (2026-12-29 사용자 "도서 현장작업 탭 만들어둬 / 작업은 나중에 할거야") */
(function (DM) {
  'use strict';
  var h = DM.h;
  function render(el) {
    el.textContent = '';
    el.appendChild(h('div', { class: 'empty' }, h('p', null, '도서 현장작업'), h('p', { class: 'sub' }, '준비 중입니다.')));
  }
  // sep: 메뉴에서 이 탭 앞에 구분선
  DM.registerTab({ id: 'fieldwork', label: '도서 현장작업', lines: ['도서', '현장|작업'], order: 7, sep: true, render: render });
})(window.DM = window.DM || {});
