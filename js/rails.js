/* 난간 높이 마킹 (2026-12-21 사용자: "결함위치도에서 마킹 추가 한칸 줄이고 난간 높이 마킹 추가해줘 / 사진 1장이랑 난간높이 입력이 가능한 칸과 키패드를 추가하면 돼")
   - 저장: project.plans[층].rails = [{ id, x, y (도면 대비 0~1), h (높이 mm, 글자 '1,100'), photoId }]
   - 결함 번호·전경 번호와 따로: 층 순서(project.floors) → 그 층에서 찍은 순서로 난간1, 난간2 … (건물 전체 연속)
   - 도면에는 점 + '난간1' 꼬리표(높이는 안 씀, 12-21). 크기는 결함 번호 원 지름(D) 기준(도면과 함께 커지고 작아짐)
   - 색: 도면 범례에 '난간' 이 들어간 항목이 있으면 그 색, 없으면 청록
   - 위치도 내보내기(PDF·JPG·DXF)에는 아직 안 넣음. 데이터 내보내기(JSON·ZIP '난간높이' 폴더)로 나감 */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;
  var DEF_COLOR = '#0F766E';

  function color() {
    var l = ((S.project && S.project.settings.planLegend) || []).find(function (x) { return /난간/.test(x.label || ''); });
    return l ? l.hex : DEF_COLOR;
  }
  function list(floor) { var p = S.project && S.project.plans && S.project.plans[floor]; return (p && p.rails) || []; }
  function numbers(p) {
    p = p || S.project; var out = {}, n = 0;
    if (!p) return out;
    (p.floors || []).forEach(function (f) { ((p.plans && p.plans[f] && p.plans[f].rails) || []).forEach(function (r) { out[r.id] = ++n; }); });
    return out;
  }
  function all(p) {
    p = p || S.project; var out = [], nos = numbers(p);
    if (!p) return out;
    (p.floors || []).forEach(function (f) { ((p.plans && p.plans[f] && p.plans[f].rails) || []).forEach(function (r) { out.push(Object.assign({ floor: f, no: nos[r.id] }, r)); }); });
    return out;
  }
  function find(id) { return all().find(function (r) { return r.id === id; }) || null; }
  function label(no) { return '난간' + no; }
  function hTxt(r) { var v = String((r && r.h) || '').trim(); return v && v !== '-' ? DM.commaNum(v) : ''; }

  /* ---------- 도면 위 ---------- */
  function makeEl(r, no, c) {
    var t = hTxt(r);
    var el = h('div', { class: 'rl' + (r.photoId ? ' has' : ''), 'data-id': r.id, title: label(no) + (t ? ' · ' + t + 'mm' : ' · 높이 안 적음') + (r.photoId ? '' : ' · 사진 없음'),
      style: { left: (r.x * 100) + '%', top: (r.y * 100) + '%', color: c } },
      h('i', { class: 'rl-dot' }),
      h('b', { class: 'rl-lb' }, label(no))); // 2026-12-21 사용자 "이거 뒤에 난간 높이 안떠도 돼 / 그냥 난간1, 2, 3... 이렇게만"
    return el;
  }
  function draw(v) {
    var old = v.marks.querySelector('.rl-layer'); if (old) old.remove();
    var floor = S.project.activeFloor, rs = list(floor), nos = numbers(), c = color();
    if (!rs.length) return;
    var layer = h('div', { class: 'rl-layer' }, rs.map(function (r) { return makeEl(r, nos[r.id], c); }));
    var mk = v.marks.querySelector('.mk');
    v.marks.insertBefore(layer, mk || null);
  }

  /* ---------- 추가·편집 ---------- */
  function r4(n) { return Math.round(n * 10000) / 10000; }
  function newId() { return 'rl' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function add(floor, x, y) {
    var r = { id: newId(), x: r4(x), y: r4(y), h: '', photoId: '' };
    return S.setRails(floor, list(floor).concat([r])).then(function () { return r; });
  }
  function update(floor, id, patch) { return S.setRails(floor, list(floor).map(function (r) { return r.id === id ? Object.assign({}, r, patch) : r; })); }
  function remove(floor, id) { return S.setRails(floor, list(floor).filter(function (r) { return r.id !== id; })); }
  function savePhoto(file) {
    return DM.photos.prepare(file, S.project.id, 'photo').then(function (rec) {
      return S._write(function () { return DM.db.put('images', rec); }).then(function () { return rec.id; });
    });
  }

  // 편집창: 사진 1장(촬영·갤러리·교체·빼기) + 난간 높이(mm, 프로그램 숫자 키패드)
  function open(id, isNew) {
    var r0 = find(id); if (!r0) return;
    var floor = r0.floor, val = hTxt(r0), body = h('div', { class: 'form rl-form' }), sh, inp;
    var cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden', onchange: pick }),
      gal = h('input', { type: 'file', accept: 'image/*', class: 'hidden', onchange: pick });
    function alive() { return !!(sh && document.body.contains(sh.box)); }
    function pick(e) {
      var f = (e.target.files || [])[0]; e.target.value = '';
      if (f) ui.guard(function () { return setPhoto(f); })();
    }
    // 사진은 붙이는 즉시 저장 (창을 [저장] 없이 닫아도 남게). 한 장만: 새로 찍으면 바꿈
    function setPhoto(file) {
      ui.toast('사진을 압축해 저장하는 중…');
      return savePhoto(file).then(function (pid) {
        if (!find(id)) throw new Error('난간 높이 마킹이 지워졌습니다.');
        return update(floor, id, { photoId: pid });
      }).then(function () { if (alive()) drawPhoto(); ui.toast(label(r0.no) + ' 사진을 넣었습니다.'); });
    }
    var phBox = h('div', { class: 'rl-ph' });
    function drawPhoto() {
      var pid = (find(id) || {}).photoId;
      phBox.textContent = '';
      phBox.appendChild(pid ? h('div', { class: 'ph-img', onclick: function () { ui.lightbox(pid); } }, ui.thumb(pid, 'thumb lg'))
        : h('button', { type: 'button', class: 'rl-ph-none', onclick: function () { cam.click(); } }, h('span', null, '눌러서 촬영')));
      phBox.appendChild(h('div', { class: 'ph-slot-acts' },
        h('button', { type: 'button', class: 'btn small primary', onclick: function () { cam.click(); } }, pid ? '다시 찍기' : '촬영'),
        h('button', { type: 'button', class: 'btn small', onclick: function () { gal.click(); } }, '갤러리'),
        pid ? h('button', { type: 'button', class: 'btn small danger', onclick: ui.guard(function () {
          return ui.confirm(label(r0.no) + ' 사진을 뺄까요? (실행 취소 가능)', '빼기', true).then(function (ok) { if (ok) return update(floor, id, { photoId: '' }).then(function () { if (alive()) drawPhoto(); }); });
        }) }, '빼기') : null));
    }
    body.appendChild(h('div', { class: 'row-head' },
      h('span', { class: 'badge big', style: { background: color(), color: '#fff' } }, label(r0.no)),
      h('div', null, h('b', null, label(r0.no) + ' · ' + floor), h('div', { class: 'sub' }, '난간 높이 번호는 결함 번호와 따로 매깁니다. 위치는 도면에서 끌어 옮깁니다.'))));
    body.appendChild(h('div', { class: 'rl-sec' }, h('b', null, '사진'), phBox));
    inp = h('input', { class: 'inp rl-h', type: 'text', value: val, placeholder: '0', 'aria-label': '난간 높이 (mm)' });
    DM.numInput(inp, { pad: true, last: true, onValue: function (v) { val = v; }, onDone: function () { ui.guard(save)(); } });
    body.appendChild(h('label', { class: 'fld full rl-sec' }, h('span', null, '난간 높이 (mm)'), h('div', { class: 'rl-hrow' }, inp, h('span', { class: 'sub' }, 'mm'))));
    body.appendChild(cam); body.appendChild(gal);
    drawPhoto();
    // 카메라 폰 사진: 이 창이 열려 있는 동안 이 마킹 사진으로 (한 장, 바꿈)
    if (DM.photoIn) DM.photoIn.setTarget({ id: id, view: true, label: function () { return label(r0.no); }, alive: alive, has: function () { return false; },
      attach: function (files) { return files.length ? setPhoto(files[files.length - 1]) : Promise.resolve(); } });
    function save() {
      if (!alive()) return Promise.resolve();
      sh.close();
      var c = find(id); if (!c) return Promise.resolve();
      var v = String(val || '').replace(/,/g, '').trim();
      if (v === (String(c.h || '').replace(/,/g, '').trim())) return Promise.resolve();
      return update(floor, id, { h: v });
    }
    sh = ui.sheet(label(r0.no) + (isNew ? ' (새 난간 높이)' : ''), body, [
      h('button', { class: 'btn danger', onclick: ui.guard(function () {
        return ui.confirm(label(r0.no) + ' 마킹을 지울까요? (실행 취소 가능)', '지우기', true).then(function (ok) { if (ok) { sh.close(); return remove(floor, id).then(function () { ui.toast('난간 높이 마킹을 지웠습니다.'); }); } });
      }) }, '지우기'),
      h('button', { class: 'btn primary grow', onclick: ui.guard(save) }, '저장')], null, { side: true });
    ui.keypad(sh.box);
    if (isNew || !val) setTimeout(function () { if (alive()) { inp.focus(); try { inp.select(); } catch (e) { /* 무시 */ } } }, 60);
  }

  // 사진 정리(안 쓰는 사진 지우기)가 난간 사진을 지우지 않게
  DM.imageRefProviders.push(function (p) {
    var ids = [];
    Object.keys((p && p.plans) || {}).forEach(function (f) { ((p.plans[f] || {}).rails || []).forEach(function (r) { if (r.photoId) ids.push(r.photoId); }); });
    return ids;
  });

  DM.rails = { color: color, list: list, all: all, numbers: numbers, label: label, hTxt: hTxt, find: find, draw: draw, add: add, update: update, remove: remove, open: open };
})(window.DM = window.DM || {});
