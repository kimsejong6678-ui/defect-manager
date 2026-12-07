/* 위치도 내보내기 (18.21.0)
   결함 위치도·장비조사 위치도를 마킹이 그려진 그림으로 내보낸다.
   - 형식: PDF(층마다 한 쪽, A3 크기 비율) 또는 JPG 이미지(한 층 = 파일 하나, 여러 층 = ZIP)
   - 범위: 지금 보는 층 / 도면이 있는 모든 층
   - 마킹 모양·크기는 화면과 같다(도곽 기준 고정 크기). 도면 원본 해상도 그대로 그린다.
   저장·공유는 엑셀 내보내기와 같은 DM.fileOut 을 쓴다. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;

  var KIND = {
    defect: { title: '결함위치도', rows: function (f) { return S.defects.filter(function (d) { return d.floor === f; }); },
      plan: function (f) { var p = (S.project.plans || {})[f] || {}; return p.base || null; },
      draw: function (ctx, W, H, fr, rows, floor) { // 덮개(빗금 사각형) → 전경 화살표 → 결함 마킹
        DM.planCore.drawCoversOn(ctx, W, H, fr, DM.planCore.coversOf(floor));
        if (DM.views) DM.views.drawOn(ctx, W, H, DM.planCore.markD({ W: W, H: H, frame: fr }), floor);
        DM.planCore.drawMarksOn(ctx, W, H, fr, rows);
      } },
    equip: { title: '장비조사위치도', rows: function (f) { return S.equips.filter(function (e) { return e.floor === f; }); },
      plan: function (f) { var p = (S.project.plans || {})[f] || {}; return p.equip || p.base || null; },
      draw: function (ctx, W, H, fr, rows) { DM.equipDraw.drawMarksOn(ctx, W, H, fr, rows); } },
  };

  function safe(s) { return String(s || '').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim() || '이름없음'; }
  function hasXY(d) { return typeof d.x === 'number' && typeof d.y === 'number'; }

  function loadImg(blob) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(blob), im = new Image();
      im.onload = function () { res({ img: im, url: u }); };
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error('도면 그림을 읽지 못했습니다.')); };
      im.src = u;
    });
  }
  function toBlob(c, type, q) {
    return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(new Error('그림을 만들지 못했습니다. 메모리가 부족할 수 있습니다(설정에서 도면 해상도를 낮춰 보세요).')); }, type, q); });
  }

  // 한 층: 도면 + 마킹 → JPG Blob { blob, w, h }
  function renderFloor(kind, floor) {
    var K = KIND[kind], imgId = K.plan(floor);
    return Promise.all([DM.photos.blob(imgId), DM.db.get('images', imgId)]).then(function (r) {
      if (!r[0]) throw new Error(floor + ' 도면 그림을 찾지 못했습니다.');
      return loadImg(r[0]).then(function (o) {
        var img = o.img, W = img.naturalWidth, H = img.naturalHeight;
        var fr = (r[1] && r[1].frame !== undefined) ? r[1].frame : DM.planCore.frameFor(imgId, img);
        var c = document.createElement('canvas'); c.width = W; c.height = H;
        var ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(o.url);
        K.draw(ctx, W, H, fr, K.rows(floor), floor);
        return toBlob(c, 'image/jpeg', 0.92).then(function (b) { c.width = c.height = 0; return { blob: b, w: W, h: H }; });
      });
    });
  }

  /* 아주 작은 PDF 작성기: 쪽마다 JPG 그림 하나(DCTDecode). 쪽 크기는 긴 변 = A3 긴 변(420mm) */
  function makePdf(pages) {
    var enc = new TextEncoder(), parts = [], pos = 0, offs = [];
    function push(x) { var u = typeof x === 'string' ? enc.encode(x) : x; parts.push(u); pos += u.length; }
    function start(n) { offs[n] = pos; push(n + ' 0 obj\n'); }
    push('%PDF-1.4\n'); push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
    var n = pages.length, kids = [];
    for (var i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
    start(1); push('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
    start(2); push('<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>\nendobj\n');
    pages.forEach(function (p, i) {
      var pn = 3 + i * 3, cn = pn + 1, im = pn + 2, s = 1190.55 / Math.max(p.w, p.h);
      var pw = (p.w * s).toFixed(2), ph = (p.h * s).toFixed(2);
      var content = 'q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q\n';
      start(pn); push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 ' + im + ' 0 R >> >> /Contents ' + cn + ' 0 R >>\nendobj\n');
      start(cn); push('<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream\nendobj\n');
      start(im); push('<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpg.length + ' >>\nstream\n');
      push(p.jpg); push('\nendstream\nendobj\n');
    });
    var total = 3 + n * 3, xref = pos;
    var x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
    for (var k = 1; k < total; k++) x += ('0000000000' + offs[k]).slice(-10) + ' 00000 n \n';
    push(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    return new Blob(parts, { type: 'application/pdf' });
  }

  // floors 를 차례로 그려 { blob, name, mime } (prog: 진행 글)
  function build(kind, floors, fmt, prog) {
    if (fmt === 'dxf') return DM.dxf.build(floors, prog, kind); // 마킹만 담은 캐드 파일 (dxf.js)
    var K = KIND[kind], base = safe(S.project.name) + '_' + K.title, outs = [], chain = Promise.resolve();
    floors.forEach(function (f, i) {
      chain = chain.then(function () {
        prog('그리는 중… ' + (i + 1) + '/' + floors.length + ' (' + f + ')');
        return renderFloor(kind, f).then(function (r) { outs.push({ floor: f, r: r }); });
      });
    });
    return chain.then(function () {
      prog('파일 만드는 중…');
      if (fmt === 'pdf') {
        return Promise.all(outs.map(function (o) { return o.r.blob.arrayBuffer().then(function (b) { return { jpg: new Uint8Array(b), w: o.r.w, h: o.r.h }; }); }))
          .then(function (pages) {
            var name = base + (floors.length === 1 ? '_' + safe(floors[0]) : '') + '.pdf';
            return { blob: makePdf(pages), name: name, mime: 'application/pdf' };
          });
      }
      if (outs.length === 1) return { blob: outs[0].r.blob, name: base + '_' + safe(outs[0].floor) + '.jpg', mime: 'image/jpeg' };
      var w = DM.zip.writer();
      outs.forEach(function (o, i) { w.add(base + '/' + String(i + 1).padStart(2, '0') + '_' + safe(o.floor) + '.jpg', o.r.blob); });
      return w.blob('application/zip').then(function (b) { return { blob: b, name: base + '.zip', mime: 'application/zip' }; });
    });
  }

  /* ---------- 창 ---------- */
  DM.openPlanExport = function (kind) {
    kind = kind === 'equip' ? 'equip' : 'defect';
    if (!S.project) { ui.toast('열려 있는 프로젝트가 없습니다.'); return; }
    var K = KIND[kind], cur = S.project.activeFloor;
    var withPlan = S.project.floors.filter(function (f) { return !!K.plan(f); });
    if (!withPlan.length) { ui.toast('도면이 있는 층이 없습니다.'); return; }
    var scope = withPlan.indexOf(cur) >= 0 ? 'cur' : 'all', fmt = 'pdf', busy = false, cache = {}, sh;
    var status = h('p', { class: 'sub exp-status', role: 'status' }, '');
    function cnt(f) { return K.rows(f).filter(hasXY).length; }
    function radio(group, val, get, set, title, desc) {
      return h('label', { class: 'exp-opt' },
        h('input', { type: 'radio', name: 'pe-' + group, value: val, checked: get() === val, onchange: function () { set(val); } }),
        h('span', null, h('b', null, title), desc ? h('span', { class: 'sub' }, desc) : null));
    }
    function floorsOf() { return scope === 'cur' ? [cur] : withPlan; }
    var native = DM.fileOut.native();
    function run(action) {
      if (busy) return; busy = true; setBtns(true);
      var prog = function (t) { status.textContent = t; }, key = scope + '|' + fmt;
      var got = cache[key] ? Promise.resolve(cache[key]) : build(kind, floorsOf(), fmt, prog).then(function (o) { cache[key] = o; return o; });
      got.then(function (out) {
        if (action === 'share' && !native && !DM.fileOut.canShare(out)) throw new Error('이 기기에서는 공유를 쓸 수 없습니다. [저장]을 눌러 주세요.');
        return DM.fileOut[action === 'share' ? 'share' : 'save'](out, prog).then(function (msg) {
          status.textContent = (msg || '공유 창을 열었습니다.') + ' (' + ui.fmtBytes(out.blob.size) + ')'
            + (out.uncal && out.uncal.length ? ' · 기준점 없는 층(' + out.uncal.join(', ') + ')은 도곽 기준이라 캐드에서 ALIGN 으로 맞춰 주세요.' : '');
        });
      }).catch(function (e) { console.error(e); status.textContent = DM.describeError ? DM.describeError(e) : String(e && e.message || e); })
        .then(function () { busy = false; setBtns(false); });
    }
    var bSave = h('button', { class: 'btn primary grow', onclick: function () { run('save'); } }, native ? '다운로드 폴더에 저장' : '저장 (다운로드)');
    var bShare = h('button', { class: 'btn', onclick: function () { run('share'); } }, native ? '공유 (카톡·메일 등)' : '공유');
    function setBtns(dis) { bSave.disabled = dis; bShare.disabled = dis; }
    var total = withPlan.reduce(function (s, f) { return s + cnt(f); }, 0);
    var body = h('div', { class: 'exp-body' },
      h('p', null, K.title + ' — 도면 있는 층 ' + withPlan.length + '개 · 마킹 ' + total + '개'),
      h('p', { class: 'sub' }, '도면 원본 해상도에 화면과 같은 마킹(번호·색·지시선)을 그려 만듭니다. 위치 미지정 행은 빠집니다.'),
      h('div', { class: 'exp-group' }, h('b', null, '범위'),
        withPlan.indexOf(cur) >= 0 ? radio('scope', 'cur', function () { return scope; }, function (v) { scope = v; }, '지금 층만 (' + cur + ')', '마킹 ' + cnt(cur) + '개') : null,
        radio('scope', 'all', function () { return scope; }, function (v) { scope = v; }, '도면 있는 모든 층 (' + withPlan.length + '개)', withPlan.join(', '))),
      h('div', { class: 'exp-group' }, h('b', null, '형식'),
        radio('fmt', 'pdf', function () { return fmt; }, function (v) { fmt = v; }, 'PDF', '층마다 한 쪽(A3 비율). 인쇄·보고서용'),
        radio('fmt', 'jpg', function () { return fmt; }, function (v) { fmt = v; }, '이미지 (JPG)', '층마다 그림 파일 하나. 여러 층이면 ZIP 으로 묶습니다'),
        radio('fmt', 'dxf', function () { return fmt; }, function (v) { fmt = v; }, 'DXF (캐드, 마킹만)', kind === 'equip' ? '화살표·지시선·박스·장비 번호(R3 등)를 캐드 선과 글자로. 원본 DWG 에 삽입(INSERT)해서 겹쳐 씁니다. 마킹 좌표 CSV 포함' : '번호 원·점·지시선·덮개·전경을 캐드 선과 글자로. 원본 DWG 에 삽입(INSERT)해서 겹쳐 씁니다. 마킹 좌표 CSV 포함')),
      calibBox(),
      status);
    // DXF 기준점: 층마다 도면 위 두 점 ↔ 캐드 좌표. 없으면 도곽 기준(캐드에서 ALIGN)
    function calibBox() {
      var has = withPlan.filter(function (f) { return ((S.project.plans || {})[f] || {}).cad; }), curCad = ((S.project.plans || {})[cur] || {}).cad;
      return h('div', { class: 'exp-group' }, h('b', null, 'DXF 기준점 (캐드 좌표 맞추기)'),
        h('p', { class: 'sub' }, (kind === 'equip' ? '기준점은 결함위치도 도면에서 지정하고 장비위치도도 같이 씁니다(장비 도면을 따로 불러왔으면 그림 크기가 같을 때만). ' : '') + '지정한 층: ' + (has.length ? has.join(', ') : '없음') + '. 기준점을 지정하면 원본 DWG 와 같은 좌표로 나가 삽입점 0,0 에 그대로 겹칩니다. 없으면 도곽 왼쪽 아래 = 0,0 (도곽 긴 변 420)으로 나가므로 캐드에서 ALIGN(정렬)로 맞추세요.'),
        withPlan.indexOf(cur) >= 0 && ((S.project.plans || {})[cur] || {}).base ? h('div', { class: 'toolbar' },
          h('button', { class: 'btn', onclick: function () { sh.close(); DM.plan.startCalib(); } }, (curCad ? cur + ' 기준점 다시 지정' : cur + ' 기준점 지정')),
          curCad ? h('button', { class: 'btn ghost danger-text', onclick: ui.guard(function () { return S.setPlanCad(cur, null).then(function () { sh.close(); ui.toast(cur + ' 기준점을 지웠습니다.'); }); }) }, '기준점 지우기') : null) : null);
    }
    sh = ui.sheet(K.title + ' 내보내기', body, [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '닫기'), bShare, bSave]);
  };
  DM.planExport = { build: build, makePdf: makePdf }; // 테스트용
})(window.DM = window.DM || {});
