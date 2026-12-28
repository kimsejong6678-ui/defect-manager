/* 기타조사지 (2026-12-21 사용자: "지금 덮개 전경 난간을 따로 볼 수 있는 기능이 없잖아 / 이거 분리해서 볼 수 있는 조사지를 하나 더 제작해줘")
   결함위치도에 찍는 결함 말고의 마킹 세 가지를 결함조사지처럼 표로 본다. 위쪽 [덮개 · 전경 · 난간 높이] 로 나눠 보고, 층 고르기(모든 층 / 한 층).
   - 덮개: plans[층].covers (번호가 없어서 층 순서 → 그린 순서로 덮개1, 2 … 를 여기서 매김) · 모양(정사각형 / 띠) · 도면에서 보기
   - 전경: DM.views (이름 · 사진 수 · 메모) — 줄을 누르면 결함위치도에서 그 전경 입력창
   - 난간 높이: DM.rails (높이 mm · 사진) — 줄을 누르면 결함위치도에서 그 난간 입력창
   줄을 누르면 오른쪽 칸에 간략 보기(사진·높이·이름·메모·도면 위치 자르기, 12-21 사용자 "결함조사지처럼"). 고치기·지우기는 [수정] → 결함위치도 입력창. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;
  var KIND = [['cover', '덮개'], ['view', '전경'], ['rail', '난간 높이']];
  var st = { kind: 'cover', floor: '', sel: null }; // floor '' = 모든 층

  function covers() {
    var p = S.project, out = [], n = 0;
    (p.floors || []).forEach(function (f) {
      ((p.plans && p.plans[f] && p.plans[f].covers) || []).forEach(function (c) { out.push(Object.assign({ floor: f, no: ++n }, c)); });
    });
    return out;
  }
  function rows(kind) {
    var a = kind === 'cover' ? covers() : kind === 'view' ? (DM.views ? DM.views.all() : []) : (DM.rails ? DM.rails.all() : []);
    return st.floor ? a.filter(function (r) { return r.floor === st.floor; }) : a;
  }
  function count(kind) { var f = st.floor; st.floor = ''; var n = rows(kind).length; st.floor = f; return n; }
  function photoCell(ids) {
    ids = (ids || []).filter(Boolean);
    if (!ids.length) return h('span', { class: 'sub' }, '없음');
    return h('div', { class: 'xs-ph' }, ids.slice(0, 3).map(function (id) {
      return h('span', { class: 'xs-th', onclick: function (e) { e.stopPropagation(); ui.lightbox(id); } }, ui.thumb(id, 'thumb'));
    }), ids.length > 3 ? h('span', { class: 'sub' }, '+' + (ids.length - 3)) : null);
  }
  // 결함위치도로 가서 그 층을 열고, 입력창이 있으면 연다
  function goPlan(r, openFn) {
    var go = function () {
      DM.go('plan');
      if (openFn) setTimeout(function () { openFn(r.id); }, 250);
      else ui.toast(r.floor + ' 덮개' + r.no + ' — 빨간 빗금 사각형입니다. 지우려면 결함위치도에서 누르세요.', 3500);
    };
    if (S.project.activeFloor !== r.floor) S.setActiveFloor(r.floor).then(go); else go();
  }
  function shape(c) { // 도면 비율이 아닌 대략의 모양만
    var r = c.w && c.h ? Math.max(c.w, c.h) / Math.min(c.w, c.h) : 1;
    return r < 1.6 ? '정사각형' : (c.w > c.h ? '가로 띠' : '세로 띠');
  }

  // 위치: 도면에서 그 자리 둘레를 잘라 보여 줌 (덮개는 빗금 사각형, 나머지는 점)
  function locBox(r, kind) {
    var box = h('div', { class: 'xs-loc' }, h('span', { class: 'sub' }, '도면 불러오는 중…'));
    var pid = DM.planCore.planOf(r.floor);
    if (!pid) { box.textContent = ''; box.appendChild(h('span', { class: 'sub' }, r.floor + ' 도면이 없습니다.')); return box; }
    DM.photos.url(pid, false).then(function (u) {
      if (!u) throw new Error('없음');
      var img = new Image();
      img.onload = function () {
        var W = img.naturalWidth, H = img.naturalHeight, side = Math.max(W, H) * 0.2;
        var cx = (kind === 'cover' ? r.x + r.w / 2 : r.x) * W, cy = (kind === 'cover' ? r.y + r.h / 2 : r.y) * H;
        if (kind === 'cover') side = Math.max(side, r.w * W * 1.6, r.h * H * 1.6);
        var sw = side * 4 / 3, sh = side, sx = cx - sw / 2, sy = cy - sh / 2;
        var c = document.createElement('canvas'); c.width = 480; c.height = 360;
        var g = c.getContext('2d'), k = c.width / sw;
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
        g.lineWidth = 3;
        if (kind === 'cover') {
          g.strokeStyle = '#DC2626'; g.fillStyle = 'rgba(220,38,38,.18)';
          var rx = (r.x * W - sx) * k, ry = (r.y * H - sy) * k, rw = Math.max(6, r.w * W * k), rh = Math.max(6, r.h * H * k);
          g.fillRect(rx, ry, rw, rh); g.strokeRect(rx, ry, rw, rh);
        } else {
          var px = (cx - sx) * k, py = (cy - sy) * k;
          g.strokeStyle = kind === 'view' ? '#1E3A8A' : '#0F766E'; g.fillStyle = g.strokeStyle;
          g.beginPath(); g.arc(px, py, 9, 0, Math.PI * 2); g.fill();
          g.beginPath(); g.arc(px, py, 20, 0, Math.PI * 2); g.stroke();
        }
        box.textContent = ''; box.appendChild(c);
      };
      img.onerror = function () { box.textContent = ''; box.appendChild(h('span', { class: 'sub' }, '도면을 읽지 못했습니다.')); };
      img.src = u;
    }).catch(function () { box.textContent = ''; box.appendChild(h('span', { class: 'sub' }, '도면을 읽지 못했습니다.')); });
    return box;
  }
  function badge(kind, r) {
    return kind === 'cover' ? h('span', { class: 'xs-badge x-cv' }, '덮개' + r.no) : kind === 'view' ? h('span', { class: 'xs-badge x-vw' }, DM.views.label(r.no))
      : h('span', { class: 'xs-badge x-rl' }, DM.rails.label(r.no));
  }
  // 오른쪽 간략 보기 (결함조사지 오른쪽 칸처럼). 좁은 화면은 창으로
  function detail(kind, r) {
    var info = [['층', r.floor]], ph = [], edit = null;
    if (kind === 'cover') { info.push(['모양', shape(r)], ['구분', '외부 환기구 등의 덮개']); }
    else if (kind === 'view') { info.push(['이름', DM.views.name(r)], ['사진', (r.photoIds || []).length + '장']); if (r.memo) info.push(['메모', r.memo]); ph = r.photoIds || []; edit = DM.views.open; }
    else { var t = DM.rails.hTxt(r); info.push(['난간 높이', t ? t + ' mm' : '안 적음']); ph = r.photoId ? [r.photoId] : []; edit = DM.rails.open; }
    var phEl = kind === 'cover' ? null : ph.length
      ? h('div', { class: 'xs-dph' + (ph.length > 1 ? ' many' : '') }, ph.slice(0, 4).map(function (id) { return h('div', { class: 'xs-dimg', onclick: function () { ui.lightbox(id); } }, ui.thumb(id, 'thumb lg')); }))
      : h('div', { class: 'xs-dnone' }, '사진 없음');
    return h('div', { class: 'xs-det-in' },
      h('div', { class: 'xs-dhead' }, badge(kind, r), h('b', null, r.floor)),
      phEl,
      h('dl', { class: 'xs-dl' }, info.map(function (x) { return [h('dt', null, x[0]), h('dd', { class: x[0] === '난간 높이' ? 'big' : '' }, x[1])]; })),
      h('div', { class: 'xs-dsec' }, h('span', { class: 'sub' }, '위치'), locBox(r, kind)),
      h('div', { class: 'xs-dacts' },
        h('button', { class: 'btn', onclick: function () { goPlan(r); } }, '위치도에서 보기'),
        edit ? h('button', { class: 'btn primary', onclick: function () { goPlan(r, edit); } }, '수정') : null));
  }

  function table(kind, el) {
    var list = rows(kind);
    if (!list.length) return h('div', { class: 'empty' }, h('p', null, (st.floor ? st.floor + ' 에 ' : '') + KIND.filter(function (k) { return k[0] === kind; })[0][1] + ' 마킹이 없습니다.'),
      h('p', { class: 'sub' }, '결함위치도의 ' + (kind === 'cover' ? '[덮개]' : kind === 'view' ? '[전경]' : '[난간 높이]') + ' 버튼으로 찍습니다.'));
    var side = ui.sideSheet ? ui.sideSheet() : window.innerWidth >= 768;
    if (!list.some(function (r) { return r.id === st.sel; })) st.sel = side ? list[0].id : null;
    var det = side ? h('div', { class: 'xs-det' }) : null;
    function pick(r, tr) {
      st.sel = r.id;
      [].forEach.call(tr.parentNode.children, function (x) { x.classList.toggle('sel', x === tr); });
      if (det) { det.textContent = ''; det.appendChild(detail(kind, r)); }
      else { var s = ui.sheet(kind === 'cover' ? '덮개' + r.no : kind === 'view' ? DM.views.label(r.no) : DM.rails.label(r.no), detail(kind, r), [h('button', { class: 'btn grow', onclick: function () { s.close(); } }, '닫기')]); }
    }
    function row(r, cells) {
      var tr = h('tr', { tabindex: 0, class: r.id === st.sel ? 'sel' : '', onclick: function () { pick(r, tr); }, onkeydown: function (e) { if (e.key === 'Enter') pick(r, tr); } }, h('td', { class: 'xs-no' }, badge(kind, r)), h('td', null, r.floor), cells);
      return tr;
    }
    var head, body;
    if (kind === 'cover') {
      head = ['번호', '층', '모양'];
      body = list.map(function (c) { return row(c, [h('td', null, shape(c) + ' · 외부 환기구 등의 덮개')]); });
    } else if (kind === 'view') {
      head = ['번호', '층', '이름', '사진', '메모'];
      body = list.map(function (w) { return row(w, [h('td', null, DM.views.name(w)), h('td', null, photoCell(w.photoIds)), h('td', { class: 'xs-memo' }, w.memo || '')]); });
    } else {
      head = ['번호', '층', '난간 높이 (mm)', '사진'];
      body = list.map(function (r) { var t = DM.rails.hTxt(r); return row(r, [h('td', { class: 'xs-num' + (t ? '' : ' none') }, t || '안 적음'), h('td', null, photoCell([r.photoId]))]); });
    }
    if (det) { var cur = list.find(function (r) { return r.id === st.sel; }); if (cur) det.appendChild(detail(kind, cur)); }
    return h('div', { class: 'xs-split' }, h('div', { class: 'xs-wrap' }, h('table', { class: 'xs-t xs-' + kind },
      h('thead', null, h('tr', null, head.map(function (x) { return h('th', null, x); }))), h('tbody', null, body))), det);
  }

  function render(el) {
    el.textContent = '';
    if (!S.project) { el.appendChild(h('div', { class: 'empty' }, h('p', null, '열려 있는 프로젝트가 없습니다.'), h('p', { class: 'sub' }, '홈에서 프로젝트를 만들거나 열어 주세요.'))); return; }
    var fl = S.project.floors || [];
    if (st.floor && fl.indexOf(st.floor) < 0) st.floor = '';
    var seg = h('div', { class: 'xs-seg', role: 'tablist' }, KIND.map(function (k) {
      var on = st.kind === k[0];
      return h('button', { type: 'button', role: 'tab', class: 'xs-tab' + (on ? ' on' : ''), 'aria-selected': String(on), onclick: function () { st.kind = k[0]; st.sel = null; render(el); } },
        k[1], h('span', { class: 'xs-cnt' }, String(count(k[0]))));
    }));
    var fsel = h('select', { class: 'inp xs-floor', 'aria-label': '층 고르기', onchange: function (e) { st.floor = e.target.value; render(el); } },
      [h('option', { value: '' }, '모든 층')].concat(fl.map(function (f) { return h('option', { value: f }, f); })));
    fsel.value = st.floor;
    el.appendChild(h('div', { class: 'xs' },
      h('div', { class: 'xs-top' }, seg, fsel),
      h('p', { class: 'sub xs-hint' }, '줄을 누르면 오른쪽에 사진·내용·위치를 보여 줍니다. 고치려면 [수정] (결함위치도의 입력창).'),
      table(st.kind, el)));
  }

  DM.registerTab({ id: 'extra', label: '기타조사지', order: 3.5, render: render });
  DM.extras = { covers: covers, rows: rows };
})(window.DM = window.DM || {});
