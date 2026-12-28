/* 전경 사진 위치 (18.26.0): 결함위치도 위에 '어디에서 어느 쪽을 보고 찍었는지' 화살표로 남기고, 그 화살표에 사진을 붙인다.
   - 저장: project.plans[층].views = [{ id, x, y (도면 대비 0~1), a (방향, 도. 0 = 오른쪽, 90 = 아래), photoIds: [사진 id…], memo }]
     (18.33.0: 사진 여러 장 누적. 그 전 데이터는 photoId 한 장 → photos(w) 로 읽고, 고칠 때 photoIds 로 바꿔 저장)
   - 위치도 내보내기(PDF·JPG·DXF)에는 넣지 않는다(18.33.0, 보고서 작성용). 엑셀 ZIP '전경' 폴더로만 나간다.
   - 번호: 결함 번호와 따로. 층 순서(project.floors) → 그 층에서 찍은 순서로 전경-1, 전경-2 … (건물 전체 연속)
   - 크기: 결함 번호 원 지름(D) 기준이라 도면과 함께 커지고 작아진다.
   - 색: 도면 범례에 '전경' 이 들어간 항목이 있으면 그 색, 없으면 남색. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui, NS = 'http://www.w3.org/2000/svg';
  var DEF_COLOR = '#1E3A8A';
  // 화살표 모양 (D 단위, 오른쪽 방향 기준): 점 → 선 → 화살촉, 뒤로 보는 범위(부채꼴)
  var G = { dot: 0.2, len: 1.35, head: 0.42, headW: 0.3, line: 0.09, fan: 1.25, fanW: 0.5 };

  function color() {
    var l = ((S.project && S.project.settings.planLegend) || []).find(function (x) { return /전경/.test(x.label || ''); });
    return l ? l.hex : DEF_COLOR;
  }
  function list(floor) { var p = S.project && S.project.plans && S.project.plans[floor]; return (p && p.views) || []; }
  // { id: 번호 } 건물 전체 연속
  function numbers(p) {
    p = p || S.project; var out = {}, n = 0;
    if (!p) return out;
    (p.floors || []).forEach(function (f) { ((p.plans && p.plans[f] && p.plans[f].views) || []).forEach(function (w) { out[w.id] = ++n; }); });
    return out;
  }
  function all(p) {
    p = p || S.project; var out = [], nos = numbers(p);
    (p.floors || []).forEach(function (f) { ((p.plans && p.plans[f] && p.plans[f].views) || []).forEach(function (w) { out.push(Object.assign({ floor: f, no: nos[w.id] }, w, { photoIds: photos(w) })); }); });
    return out;
  }
  function label(no) { return '전경-' + no; }
  // 보이는 이름 (18.42.0): 직접 적은 이름(예: 기계실), 없으면 전경1
  function name(w) { return String((w && w.name) || '').trim() || '전경' + w.no; }
  // 파일 이름용: 같은 이름이 둘 이상이면 기계실(1), 기계실(2) …
  function uniqNames(vs) {
    var n = {}, i = {}, out = {};
    vs.forEach(function (w) { var k = name(w); n[k] = (n[k] || 0) + 1; });
    vs.forEach(function (w) { var k = name(w); i[k] = (i[k] || 0) + 1; out[w.id] = n[k] > 1 ? k + '(' + i[k] + ')' : k; });
    return out;
  }
  // 그 전경의 사진 id 목록 (예전 한 장짜리 photoId 도 읽는다)
  function photos(w) { return (w && w.photoIds) ? w.photoIds.slice() : (w && w.photoId ? [w.photoId] : []); }
  function find(id) { var a = all().find(function (w) { return w.id === id; }); return a || null; }

  /* ---------- 화면 ---------- */
  function svg(tag, attrs) { var e = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
  function arrowSvg(a, c) {
    var s = svg('svg', { class: 'vw-svg', viewBox: '-2 -2 4 4' });
    var g = svg('g', { transform: 'rotate(' + a + ')' });
    g.appendChild(svg('polygon', { class: 'vw-fan', points: '0,0 ' + G.fan + ',' + (-G.fanW) + ' ' + G.fan + ',' + G.fanW, fill: c, 'fill-opacity': '0.16' }));
    g.appendChild(svg('line', { x1: G.dot, y1: 0, x2: G.len, y2: 0, stroke: c, 'stroke-width': G.line }));
    g.appendChild(svg('polygon', { points: (G.len + G.head) + ',0 ' + G.len + ',' + (-G.headW) + ' ' + G.len + ',' + G.headW, fill: c }));
    g.appendChild(svg('circle', { r: G.dot, fill: c }));
    g.appendChild(svg('circle', { class: 'vw-hit', r: 0.75, fill: 'transparent' }));
    s.appendChild(g);
    return s;
  }
  // 번호 글자: 화살표 반대쪽 (사진 찍은 사람이 선 쪽)
  function labelPos(a) { var r = a * Math.PI / 180; return { x: -Math.cos(r) * 0.75, y: -Math.sin(r) * 0.75 }; }
  function makeEl(w, no, c) {
    var lp = labelPos(w.a), n = photos(w).length;
    var el = h('div', { class: 'vw' + (n ? ' has' : ''), 'data-id': w.id, title: label(no) + (n ? ' (사진 ' + n + '장)' : ' (사진 없음)'),
      style: { left: (w.x * 100) + '%', top: (w.y * 100) + '%', color: c } });
    el.appendChild(arrowSvg(w.a, c));
    el.appendChild(h('div', { class: 'vw-lb', style: { left: 'calc(var(--D) * ' + lp.x + ')', top: 'calc(var(--D) * ' + lp.y + ')' } }, '전' + no + (n ? '' : '?')));
    return el;
  }
  // 도면 위에 그리기 (결함 마커 아래, 덮개 위)
  function draw(v, preview) {
    var old = v.marks.querySelector('.vw-layer'); if (old) old.remove();
    var floor = S.project.activeFloor, ws = list(floor), nos = numbers(), c = color();
    if (!ws.length && !preview) return;
    var layer = h('div', { class: 'vw-layer' }, ws.map(function (w) { return makeEl(w, nos[w.id], c); }));
    if (preview) { var pe = makeEl(preview, '+', c); pe.classList.add('pv'); layer.appendChild(pe); }
    var mk = v.marks.querySelector('.mk');
    v.marks.insertBefore(layer, mk || null);
  }
  // 그림으로 그리기 (지금은 위치도 내보내기에 쓰지 않음 — 18.33.0 부터 전경은 내보내기에서 뺌)
  function drawOn(ctx, W, H, D, floor) {
    var ws = list(floor), nos = numbers(), c = color();
    ws.forEach(function (w) {
      var px = w.x * W, py = w.y * H, r = w.a * Math.PI / 180;
      ctx.save(); ctx.translate(px, py); ctx.rotate(r); ctx.scale(D, D);
      ctx.fillStyle = c; ctx.globalAlpha = 0.16;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(G.fan, -G.fanW); ctx.lineTo(G.fan, G.fanW); ctx.closePath(); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = c; ctx.lineWidth = G.line;
      ctx.beginPath(); ctx.moveTo(G.dot, 0); ctx.lineTo(G.len, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(G.len + G.head, 0); ctx.lineTo(G.len, -G.headW); ctx.lineTo(G.len, G.headW); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, G.dot, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      var lp = labelPos(w.a);
      ctx.save(); ctx.fillStyle = c; ctx.font = '700 ' + (D * 0.42) + 'px "Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = D * 0.12; ctx.strokeStyle = '#fff'; ctx.strokeText('전' + nos[w.id], px + lp.x * D, py + lp.y * D);
      ctx.fillText('전' + nos[w.id], px + lp.x * D, py + lp.y * D); ctx.restore();
    });
  }

  /* ---------- 추가·편집 ---------- */
  function r4(n) { return Math.round(n * 10000) / 10000; }
  function newId() { return 'vw' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function add(floor, x, y, a) {
    var w = { id: newId(), x: r4(x), y: r4(y), a: Math.round(a), photoIds: [], memo: '' };
    return S.setViews(floor, list(floor).concat([w])).then(function () { return w; });
  }
  function update(floor, id, patch) {
    return S.setViews(floor, list(floor).map(function (w) {
      if (w.id !== id) return w;
      var o = Object.assign({}, w, patch);
      if ('photoIds' in patch) delete o.photoId; // 예전 한 장짜리 칸은 지운다
      return o;
    }));
  }
  function remove(floor, id) { return S.setViews(floor, list(floor).filter(function (w) { return w.id !== id; })); }
  var photoChain = Promise.resolve();
  function savePhoto(file) {
    return DM.photos.prepare(file, S.project.id, 'photo').then(function (rec) {
      return S._write(function () { return DM.db.put('images', rec); }).then(function () { return rec.id; });
    });
  }

  // 전경 편집창: 사진(촬영·갤러리·카메라 폰), 방향 돌리기, 메모, 삭제
  function open(id, isNew) {
    var w0 = find(id); if (!w0) return;
    var floor = w0.floor, w = { a: w0.a, memo: w0.memo || '' }, body = h('div', { class: 'form' }), sh;
    var cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden', onchange: pick }),
      gal = h('input', { type: 'file', accept: 'image/*', multiple: true, class: 'hidden', onchange: pick });
    function pick(e) {
      var fs = Array.prototype.slice.call(e.target.files || []); e.target.value = '';
      if (!fs.length) return;
      ui.toast('사진을 압축해 저장하는 중…');
      ui.guard(function () { return addPhotos(fs); })();
    }
    function cur() { return photos(find(id)); }
    // 사진은 누적: 붙이는 즉시 저장한다 (창을 [저장] 없이 닫아도 사진은 남게). 방향·메모만 [저장]으로.
    function addPhotos(files) {
      var ids = [];
      return files.reduce(function (p, f) { return p.then(function () { return savePhoto(f).then(function (pid) { ids.push(pid); }); }); }, Promise.resolve())
        .then(function () {
          // 카메라 폰·갤러리에서 동시에 와도 목록을 덮어쓰지 않게 차례로
          var job = photoChain.then(function () {
            if (!find(id)) throw new Error('전경 표시가 지워졌습니다.');
            return update(floor, id, { photoIds: cur().concat(ids) });
          });
          photoChain = job.catch(function () {});
          return job;
        }).then(function () {
          if (alive()) build();
          ui.toast(label(w0.no) + ' 사진 ' + ids.length + '장 추가 (모두 ' + cur().length + '장)');
        });
    }
    function dropPhoto(pid) {
      return ui.confirm(label(w0.no) + ' 사진 한 장을 뺄까요? (실행 취소 가능)', '빼기', true).then(function (ok) {
        if (!ok) return;
        return update(floor, id, { photoIds: cur().filter(function (x) { return x !== pid; }) }).then(function () { if (alive()) build(); });
      });
    }
    function alive() { return !!(sh && document.body.contains(sh.box)); }
    function build() {
      body.textContent = '';
      body.appendChild(h('div', { class: 'row-head' },
        h('span', { class: 'badge big', style: { background: color(), color: '#fff' } }, '전' + w0.no),
        h('div', null, h('b', null, label(w0.no) + ' · ' + floor), h('div', { class: 'sub' }, '전경 사진 번호는 결함 번호와 따로 매깁니다. 화살표 = 찍은 방향'))));
      body.appendChild(h('div', { class: 'vw-dir' },
        h('span', null, '방향'),
        h('button', { type: 'button', class: 'btn small', onclick: function () { w.a = (w.a - 45 + 360) % 360; build(); } }, '⟲ 45°'),
        h('span', { class: 'vw-dir-pv', style: { color: color() } }, arrowSvg(w.a, color())),
        h('button', { type: 'button', class: 'btn small', onclick: function () { w.a = (w.a + 45) % 360; build(); } }, '⟳ 45°'),
        h('span', { class: 'sub' }, '위치는 도면에서 화살표를 끌어 옮깁니다.')));
      var ps = cur();
      body.appendChild(h('div', { class: 'ph-slot' },
        h('div', { class: 'sub' }, '전경 사진 ' + ps.length + '장 — 찍을 때마다 더해집니다(교체 아님). 엑셀 ZIP 의 \'전경\' 폴더로 나갑니다.'),
        ps.length ? h('div', { class: 'vw-photos' }, ps.map(function (pid, i) {
          return h('div', { class: 'vw-ph' },
            h('div', { class: 'ph-img', onclick: function () { ui.lightbox(pid); } }, ui.thumb(pid, 'thumb lg')),
            h('div', { class: 'vw-ph-foot' }, h('span', { class: 'sub' }, (i + 1) + '/' + ps.length),
              h('button', { class: 'btn small danger', onclick: ui.guard(function () { return dropPhoto(pid); }) }, '빼기')));
        })) : h('div', { class: 'ph-none' }, '없음'),
        h('div', { class: 'ph-slot-acts' },
          h('button', { class: 'btn small primary', onclick: function () { cam.click(); } }, '촬영'),
          h('button', { class: 'btn small', onclick: function () { gal.click(); } }, '갤러리'))));
      if (DM.cam && DM.cam.available()) {
        var cs = DM.cam.state();
        body.appendChild(h('p', { class: 'sub' }, cs.on && cs.phones.length ? '카메라 폰 화면에 지금 ' + label(w0.no) + ' 표시 중 — 폰에서 찍으면 여기로 들어옵니다.' : '카메라 폰 연결이 켜져 있으면 폰으로 찍어 바로 받을 수 있습니다.'));
      }
      body.appendChild(h('label', { class: 'fld full' }, h('span', null, '메모'), h('input', { class: 'inp', type: 'text', value: w.memo, placeholder: '예: 남측 전경, 정문에서', oninput: function (e) { w.memo = e.target.value; } })));
      body.appendChild(cam); body.appendChild(gal);
    }
    build();
    // 카메라 폰 사진: 이 창이 열려 있는 동안 이 전경에 한 장씩 더한다 (교체 확인 없음)
    var target = {
      id: id, view: true,
      label: function () { return label(w0.no); },
      alive: alive,
      has: function () { return false; },
      attach: function (files) { return addPhotos(files); },
    };
    if (DM.photoIn) DM.photoIn.setTarget(target);
    function save() {
      sh.close();
      var c = find(id); if (!c) return Promise.resolve();
      var patch = {};
      ['a', 'memo'].forEach(function (k) { if ((c[k] || null) !== (w[k] || null)) patch[k] = w[k]; });
      if (!Object.keys(patch).length) return Promise.resolve();
      return update(floor, id, patch);
    }
    sh = ui.sheet(label(w0.no) + (isNew ? ' (새 전경)' : ''), body, [
      h('button', { class: 'btn danger', onclick: ui.guard(function () {
        return ui.confirm(label(w0.no) + ' 표시를 지울까요? (실행 취소 가능)', '지우기', true).then(function (ok) { if (ok) { sh.close(); return remove(floor, id).then(function () { ui.toast('전경 표시를 지웠습니다.'); }); } });
      }) }, '지우기'),
      h('button', { class: 'btn primary grow', onclick: ui.guard(save) }, '저장')], null, { side: true });
  }

  DM.views = { color: color, list: list, all: all, photos: photos, numbers: numbers, label: label, name: name, uniqNames: uniqNames, find: find, draw: draw, drawOn: drawOn, add: add, update: update, remove: remove, open: open };
})(window.DM = window.DM || {});
