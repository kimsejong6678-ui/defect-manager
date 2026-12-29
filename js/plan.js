/* 위치도 탭: 층별 도면(PDF/이미지) 위에 결함을 마킹한다.
   - 도면은 이미지 Blob 으로 저장(project.plans[층].base = imageId). PDF 는 pdf.js 로 고해상도 PNG 로 변환해 저장.
   - 마커 좌표는 도면 대비 0~1 비율(d.x, d.y). 결함 행(결함조사지)과 같은 데이터다.
   - 조작: 한 손가락 끌기=이동, 두 손가락=확대/축소, 마커 누르기=편집, [마킹 추가] 켠 상태에서 빈 곳 누르기=새 결함,
           마커를 끌면 위치 이동. PC: 마우스 휠 확대. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;
  var TAP_SLOP = 8;          // 이 거리(px) 이하로 움직이면 '누르기' (마우스)
  var TAP_SLOP_TOUCH = 12;   // 터치
  var MAX_PIXELS = 40e6;     // 변환 캔버스 최대 픽셀 수(메모리 보호)
  var V = null;              // 현재 뷰어 상태 (탭을 다시 그려도 확대/위치 유지)
  var addMode = false, placing = null; // placing: { id, unlayer } 위치 미지정 결함 배치 중
  var viewMode = null; // 전경 표시: { unlayer } — 누른 곳 = 선 자리, 끈 방향 = 찍는 방향
  function startView() {
    cancelPlacing(); cancelPath(true); cancelCover(true); cancelArea(true); cancelRail(true); addMode = false;
    viewMode = { unlayer: ui.pushLayer(function () { cancelView(); }) };
    rerender();
  }
  function cancelView(silent) {
    if (!viewMode) return;
    var u = viewMode.unlayer; viewMode = null; if (u) u();
    if (!silent) rerender();
  }
  // 난간 높이 마킹 (2026-12-21, rails.js): 켜고 도면을 누르면 그 자리에 생기고 편집창(사진 1장·높이)이 열림. 한 번 찍으면 꺼짐
  var railMode = null;
  function startRail() {
    cancelPlacing(); cancelPath(true); cancelCover(true); cancelView(true); cancelArea(true); addMode = false;
    railMode = { unlayer: ui.pushLayer(function () { cancelRail(); }) };
    rerender();
  }
  function cancelRail(silent) {
    if (!railMode) return;
    var u = railMode.unlayer; railMode = null; if (u) u();
    if (!silent) rerender();
  }
  /* DXF 기준점 지정: 도면에서 두 점을 차례로 누르고 그 점의 캐드 좌표(X, Y)를 넣는다 → project.plans[층].cad */
  var calibMode = null; // { pts: [{ p, c }], unlayer }
  function startCalib() {
    cancelPlacing(); cancelPath(true); cancelCover(true); cancelView(true); cancelArea(true); addMode = false;
    calibMode = { pts: [], unlayer: ui.pushLayer(function () { cancelCalib(); }) };
    if (DM.activeTab && DM.activeTab() !== 'plan') DM.go('plan'); else rerender();
  }
  function cancelCalib(silent) {
    if (!calibMode) return;
    var u = calibMode.unlayer; calibMode = null; if (u) u();
    if (!silent) rerender();
  }
  function parseXY(s) {
    var m = String(s || '').replace(/[()]/g, ' ').match(/-?\d+(?:\.\d+)?/g);
    return m && m.length >= 2 ? { x: Number(m[0]), y: Number(m[1]) } : null;
  }
  function calibTap(q) {
    var k = calibMode.pts.length + 1, floor = S.project.activeFloor, cm = calibMode;
    cm.busy = true;
    ui.prompt('기준점 ' + k + ' 의 캐드 좌표 (X, Y)', '', '예: 12500, 8400  (캐드에서 ID 명령으로 확인)').then(function (s) {
      cm.busy = false;
      if (s == null || calibMode !== cm) return;
      var c = parseXY(s);
      if (!c) { ui.toast('좌표를 "X, Y" 처럼 숫자 두 개로 넣어 주세요. 같은 점을 다시 누르세요.', 4000); return; }
      cm.pts.push({ p: { x: round4(q.x), y: round4(q.y) }, c: c });
      if (cm.pts.length < 2) { rerender(); return; }
      var a = cm.pts[0], b = cm.pts[1];
      if (Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y) < 0.02 || Math.hypot(a.c.x - b.c.x, a.c.y - b.c.y) === 0) { ui.toast('두 기준점이 너무 가깝거나 좌표가 같습니다. 멀리 떨어진 두 점으로 다시 지정해 주세요.', 4500); cm.pts = []; rerender(); return; }
      cancelCalib(true);
      ui.guard(function () { return S.setPlanCad(floor, { p1: a.p, c1: a.c, p2: b.p, c2: b.c }).then(function () { ui.toast(floor + ' DXF 기준점을 저장했습니다. [위치도 내보내기 → DXF] 에서 이 좌표로 나갑니다.', 4500); }); })();
    });
  }
  function drawCalib(v) {
    var old = v.marks.querySelector('.cal-layer'); if (old) old.remove();
    if (!calibMode) return;
    var cad = ((S.project.plans || {})[S.project.activeFloor] || {}).cad, pts = calibMode.pts.length ? calibMode.pts.map(function (o) { return o.p; }) : cad ? [cad.p1, cad.p2] : [];
    v.marks.appendChild(h('div', { class: 'cal-layer' }, pts.map(function (p, i) {
      return h('div', { class: 'cal-pt' + (calibMode.pts.length ? ' new' : ''), style: { left: (p.x * 100) + '%', top: (p.y * 100) + '%' } }, h('span', null, '기준' + (i + 1)));
    })));
  }
  function viewAngle(v, p0, q) { return Math.atan2((q.y - p0.y) * v.H, (q.x - p0.x) * v.W) * 180 / Math.PI; }
  var coverMode = null;      // 덮개 표시 중: { unlayer, first: 첫 모서리 {x,y} 또는 null }

  /* ---------- pdf.js ---------- */
  var pdfLibP = null;
  function libUrl(p) { return new URL('lib/pdfjs/' + p, document.baseURI).href; }
  function loadPdfJs() {
    if (!pdfLibP) {
      // compat.js: 아이폰 사파리 등에 없는 최신 기능(Map.getOrInsertComputed 등) 채우기 → 워커도 compat 시작점 사용
      pdfLibP = import(libUrl('compat.js')).then(function () { return import(libUrl('pdf.min.mjs')); }).then(function (lib) {
        lib.GlobalWorkerOptions.workerSrc = libUrl('pdf.worker.compat.mjs');
        return lib;
      }).catch(function (e) { pdfLibP = null; throw new Error('PDF 모듈을 불러오지 못했습니다: ' + (e.message || e)); });
    }
    return pdfLibP;
  }
  function openPdf(file) {
    return Promise.all([loadPdfJs(), file.arrayBuffer()]).then(function (r) {
      var task = r[0].getDocument({
        data: new Uint8Array(r[1]),
        cMapUrl: libUrl('cmaps/'), cMapPacked: true,          // 한글 등 CJK 글꼴
        standardFontDataUrl: libUrl('standard_fonts/'), wasmUrl: libUrl('wasm/'), iccUrl: libUrl('iccs/'),
        isEvalSupported: false, enableXfa: false,
      });
      return task.promise.then(function (doc) { doc.__task = task; return doc; });
    }).catch(function (e) {
      if (e && e.name === 'PasswordException') throw new Error('암호가 걸린 PDF는 열 수 없습니다.');
      if (e && /Invalid PDF/i.test(e.message || '')) throw new Error('PDF 파일이 손상되었거나 형식이 올바르지 않습니다.');
      throw e;
    });
  }
  // 문서 닫기(워커 메모리 해제). pdf.js 버전에 따라 destroy 위치가 다르다.
  function closePdf(doc) {
    try {
      if (doc.__task && doc.__task.destroy) doc.__task.destroy();
      else if (doc.destroy) doc.destroy();
    } catch (e) { /* 닫기 실패는 무시 (이미 닫힘) */ }
  }
  // PDF 한 페이지 → 장변 maxEdge px PNG (선 도면은 PNG 가 JPEG 보다 선명하고 용량도 작다)
  function renderPdfPage(doc, pageNo, maxEdge) {
    return doc.getPage(pageNo).then(function (page) {
      var v1 = page.getViewport({ scale: 1 });
      var scale = maxEdge / Math.max(v1.width, v1.height);
      if (v1.width * v1.height * scale * scale > MAX_PIXELS) scale = Math.sqrt(MAX_PIXELS / (v1.width * v1.height));
      var vp = page.getViewport({ scale: scale });
      var c = document.createElement('canvas');
      c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
      // intent 'print': 화면 갱신 타이머(requestAnimationFrame) 없이 한 번에 그린다.
      // (기본 'display' 는 앱이 가려지거나 화면이 꺼지면 변환이 멈춘다)
      return page.render({ canvasContext: ctx, viewport: vp, background: 'white', intent: 'print' }).promise.then(function () {
        page.cleanup();
        c.vt = vp.transform.slice(); // PDF 좌표 → 이 그림 픽셀 (선명한 PDF 내보내기에서 거꾸로 씀)
        return c;
      });
    });
  }
  /* 범례 인식: PDF 글자에서 '범례'를 찾고, 그 아래쪽 항목 글자(같은 줄에서 이어진 말 = 항목 1개)마다
     글자 바로 왼쪽의 색 칸(글자 크기의 1.5배 이상 같은 색이 이어진 구간)을 변환된 그림(canvas)에서 읽는다.
     반환: [{ label, hex }] (못 찾으면 []). 색 칸이 없는 글자(제목·설명 등)는 버린다. */
  function legendOf(doc, pageNo, c) {
    return doc.getPage(pageNo).then(function (page) {
      var vp = page.getViewport({ scale: 1 }), sc = c.width / vp.width;
      return page.getTextContent().then(function (tc) {
        var items = [];
        tc.items.forEach(function (t) {
          if (!t.str || !t.str.trim()) return;
          var m = t.transform, fs = Math.hypot(m[2], m[3]) || Math.hypot(m[0], m[1]);
          var p = vp.convertToViewportPoint(m[4], m[5]);
          items.push({ s: t.str, x: p[0], y: p[1], w: (t.width || 0), fs: fs });
        });
        var heads = items.filter(function (it) { return it.s.replace(/\s+/g, '') === '범례'; });
        if (!heads.length) return [];
        var ctx = c.getContext('2d', { willReadFrequently: true }), out = [], seen = {};
        heads.forEach(function (hd) {
          var cand = items.filter(function (it) {
            return it !== hd && it.y > hd.y && it.y - hd.y < vp.height * 0.35 && Math.abs(it.x - hd.x) < vp.width * 0.3;
          });
          // 같은 줄끼리 묶고, 줄 안에서 글자 사이가 글자 크기만큼 넘게 벌어지면 다른 항목
          cand.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
          var lines = [];
          cand.forEach(function (it) {
            var L = lines.find(function (l) { return Math.abs(l.y - it.y) < l.fs * 0.5; });
            if (!L) { L = { y: it.y, fs: it.fs, parts: [] }; lines.push(L); }
            L.parts.push(it);
          });
          lines.forEach(function (l) {
            l.parts.sort(function (a, b) { return a.x - b.x; });
            var cur = null, phrases = [];
            l.parts.forEach(function (p) {
              if (cur && p.x - cur.end <= l.fs * 1.0) { cur.s += (p.x - cur.end > l.fs * 0.2 ? ' ' : '') + p.s; cur.end = p.x + p.w; }
              else { cur = { s: p.s, x: p.x, end: p.x + p.w, y: p.y, fs: p.fs }; phrases.push(cur); }
            });
            phrases.forEach(function (ph) {
              var label = ph.s.replace(/\s+/g, ' ').trim();
              if (!label || seen[label]) return;
              var hex = swatchLeftOf(ctx, c, ph, sc);
              if (hex) { seen[label] = 1; out.push({ label: label, hex: hex }); }
            });
          });
        });
        return out;
      });
    }).catch(function () { return []; });
  }
  // 글자(ph: 기준선 y, 시작 x, 글자 크기 fs, PDF 단위) 왼쪽으로 가며 흰색이 아닌 같은 색이 길게 이어진 구간을 찾는다
  function swatchLeftOf(ctx, c, ph, sc) {
    var cy = Math.round((ph.y - ph.fs * 0.35) * sc), x1 = Math.round((ph.x - ph.fs * 0.15) * sc), x0 = Math.max(0, Math.round((ph.x - ph.fs * 10) * sc));
    if (cy < 0 || cy >= c.height || x1 <= x0) return null;
    var d = ctx.getImageData(x0, cy, x1 - x0, 1).data, need = ph.fs * 1.5 * sc, run = 0, sum = [0, 0, 0], prev = null;
    for (var i = (x1 - x0) - 1; i >= 0; i--) {
      var r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      var white = r > 230 && g > 230 && b > 230;
      var same = prev && Math.abs(r - prev[0]) < 40 && Math.abs(g - prev[1]) < 40 && Math.abs(b - prev[2]) < 40;
      if (!white && (same || !run)) { run++; sum[0] += r; sum[1] += g; sum[2] += b; prev = [r, g, b]; }
      else {
        if (run >= need) break;
        run = 0; sum = [0, 0, 0]; prev = null;
        if (!white) { run = 1; sum = [r, g, b]; prev = [r, g, b]; }
      }
    }
    if (run < need) return null;
    var hx = function (n) { return ('0' + Math.round(n / run).toString(16)).slice(-2); };
    return ('#' + hx(sum[0]) + hx(sum[1]) + hx(sum[2])).toUpperCase();
  }
  function canvasToBlob(c, type, q) {
    return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(new Error('도면 변환에 실패했습니다. 설정에서 도면 해상도를 낮춰 보세요.')); }, type, q); });
  }
  function thumbOf(c) {
    var s = 320 / Math.max(c.width, c.height), t = document.createElement('canvas');
    t.width = Math.max(1, Math.round(c.width * s)); t.height = Math.max(1, Math.round(c.height * s));
    var x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); x.imageSmoothingQuality = 'high';
    x.drawImage(c, 0, 0, t.width, t.height);
    return canvasToBlob(t, 'image/jpeg', 0.7);
  }

  /* ---------- 도면 불러오기 ---------- */
  // kind: 'base' = 결함 위치도 도면, 'equip' = 장비조사 위치도 도면
  function pickPlanFile(kind) {
    [].slice.call(document.querySelectorAll('input.plan-file')).forEach(function (n) { n.remove(); });
    var inp = h('input', { type: 'file', accept: 'application/pdf,.pdf,image/*', class: 'hidden plan-file' });
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; inp.remove();
      if (f) ui.guard(function () { return importPlan(f, kind); })();
    });
    inp.click();
  }
  function isPdf(f) { return f.type === 'application/pdf' || /\.pdf$/i.test(f.name || ''); }
  function isCad(f) { return /\.(dwg|dxf|dws|dwt|dwf)$/i.test(f.name || ''); }

  function importPlan(file, kind) {
    kind = kind === 'equip' ? 'equip' : 'base';
    var floor = S.project.activeFloor, pid = S.project.id;
    if (isCad(file)) throw new Error('CAD 파일(DWG/DXF 등)은 바로 열 수 없습니다. CAD에서 PDF로 내보낸 뒤 불러와 주세요.');
    var note = h('div', { class: 'toast sticky' }, '도면을 여는 중…'); document.body.appendChild(note);
    function done() { note.remove(); }
    var job;
    if (isPdf(file)) {
      job = openPdf(file).then(function (doc) {
        var n = doc.numPages;
        var pick = n === 1 ? Promise.resolve(1) : ui.prompt('페이지 선택 (1~' + n + ')', '1', '이 층에 쓸 페이지 번호').then(function (v) {
          if (v == null) return null;
          var k = parseInt(v, 10);
          if (!(k >= 1 && k <= n)) throw new Error('1~' + n + ' 사이의 페이지 번호를 입력해 주세요.');
          return k;
        });
        return pick.then(function (k) {
          if (!k) { closePdf(doc); return null; }
          note.textContent = '도면을 고해상도로 변환하는 중… (' + k + '/' + n + '쪽)';
          return renderPdfPage(doc, k, S.settings.planMaxEdge).then(function (c) {
            note.textContent = '도면을 저장하는 중…';
            return Promise.all([canvasToBlob(c, 'image/png'), thumbOf(c), legendOf(doc, k, c)]).then(function (b) {
              var rec = { id: DM.uid('img_'), projectId: pid, kind: 'plan', blob: b[0], thumb: b[1], w: c.width, h: c.height, bytes: b[0].size, createdAt: Date.now(), source: { name: file.name, page: k, pages: n, vt: c.vt }, legend: b[2] };
              // 원본 PDF 도 함께 보관 → 위치도 PDF 내보내기에서 도면 선·글자를 원본 그대로(벡터) 쓴다 (18.31.0)
              rec._src = { id: DM.uid('img_'), projectId: pid, kind: 'plansrc', blob: new Blob([file], { type: 'application/pdf' }), bytes: file.size, createdAt: Date.now(), name: file.name };
              c.width = c.height = 0;
              return rec;
            });
          }).then(function (rec) { closePdf(doc); return rec; }, function (e) { closePdf(doc); throw e; });
        }, function (e) { closePdf(doc); throw e; });
      });
    } else {
      job = DM.photos.prepare(file, pid, 'plan').then(function (rec) { rec.source = { name: file.name }; return rec; });
    }
    return job.then(function (rec) {
      if (!rec) { done(); return; }
      done();
      // 장비조사 도면의 범례는 결함 마킹 색 목록에 섞지 않는다
      return S.setPlan(floor, rec, kind).then(function () { return kind === 'equip' ? 0 : S.mergeLegend(rec.legend); }).then(function (nl) {
        ui.toast(floor + (kind === 'equip' ? ' 장비조사' : '') + ' 도면을 저장했습니다. (' + rec.w + '×' + rec.h + ')' + (nl ? ' · 범례 ' + nl + '개 인식' : ''), 3500);
      });
    }, function (e) { done(); throw e; });
  }

  /* ---------- 원본 PDF 로 보기 (2026-12-28 사용자 "삼성 노트처럼 PDF 원본을 들고와서 볼 수는 없는거야?") ----------
     저장된 도면 그림(긴 변 6144px)보다 크게 확대하면, 화면에 보이는 부분만 보관해 둔 원본 PDF 에서 다시 그려 그림 위에 얹는다(v.hd).
     손을 멈춘 뒤에 그리고, 그리는 동안에는 있던 그림이 그대로 보인다. 원본이 없는 도면(그림 파일·예전 도면)은 지금까지처럼 그림만. */
  var HD_WAIT = 160, HD_PAD = 0.2, HD_MAX = 9e6, HD_KEEP = 120000; // 멈춘 뒤 기다림 ms · 화면 밖 여유 · 그림 최대 화소 · 안 쓰면 PDF 닫기 ms
  var hdLast = null; // 마지막으로 원본을 얹은 뷰어
  var hdDoc = null; // 열어 둔 PDF 하나 { id, p: Promise<doc>, t }
  function hdOpen(srcId) {
    if (!hdDoc || hdDoc.id !== srcId) {
      hdClose();
      var me = hdDoc = { id: srcId, t: 0, p: DM.photos.blob(srcId).then(function (b) { if (!b) throw new Error('원본 PDF 없음'); return openPdf(b); }) };
      me.p.catch(function () { if (hdDoc === me) hdDoc = null; });
    }
    clearTimeout(hdDoc.t); hdDoc.t = setTimeout(hdClose, HD_KEEP);
    return hdDoc.p;
  }
  function hdClose() { var o = hdDoc; hdDoc = null; if (!o) return; clearTimeout(o.t); o.p.then(closePdf, function () { /* 못 연 것은 닫을 것도 없음 */ }); }
  // 이 도면 그림의 원본 PDF id (없으면 null)
  function hdSrc(imgId) {
    var pl = (S.project && S.project.plans) || {}, id = null;
    Object.keys(pl).forEach(function (f) { var e = pl[f] || {}; if (e.base === imgId && e.baseSrc) id = e.baseSrc; else if (e.equip === imgId && e.equipSrc) id = e.equipSrc; });
    return id;
  }
  function hdDrop(v) { if (v.hd) { v.hd.remove(); v.hd.width = v.hd.height = 0; v.hd = null; } }
  function hdStop(v) { clearTimeout(v.hdT); v.hdN = (v.hdN || 0) + 1; if (v.hdTask) { v.hdTask.cancel(); v.hdTask = null; } }
  function hdView(v) { // 지금 보이는 도면 범위(그림 px)와, 그림 1px 이 화면에서 차지하는 실제 화소 수
    var r = rectOf(v.el);
    return { k: v.z * pageZ() * (window.devicePixelRatio || 1), x0: Math.max(0, -v.tx / v.z), y0: Math.max(0, -v.ty / v.z), x1: Math.min(v.W, (r.width - v.tx) / v.z), y1: Math.min(v.H, (r.height - v.ty) / v.z) };
  }
  function hdKick(v) { // 확대·이동할 때마다 불림
    if (v.hdOff || !v.ready) return;
    var w = hdView(v), b = v.hd && v.hd.__box;
    if (w.k <= 1.05) { hdStop(v); hdDrop(v); return; } // 저장된 그림으로 충분한 크기
    if (b && Math.abs(w.k / b.want - 1) < 0.02 && w.x0 >= b.x0 - 0.5 && w.y0 >= b.y0 - 0.5 && w.x1 <= b.x1 + 0.5 && w.y1 <= b.y1 + 0.5) { hdStop(v); return; } // 그려 둔 범위 안
    hdStop(v); v.hdT = setTimeout(function () { hdDraw(v); }, HD_WAIT);
  }
  function hdDraw(v) {
    var srcId = hdSrc(v.imgId);
    if (!srcId) { v.hdOff = true; return; }
    if (!v.el.isConnected) return;
    var n = v.hdN, w = hdView(v), k = w.k, pw = (w.x1 - w.x0) * HD_PAD, ph = (w.y1 - w.y0) * HD_PAD;
    if (w.x1 <= w.x0 || w.y1 <= w.y0) return;
    var x0 = Math.max(0, w.x0 - pw), y0 = Math.max(0, w.y0 - ph), x1 = Math.min(v.W, w.x1 + pw), y1 = Math.min(v.H, w.y1 + ph);
    var px = (x1 - x0) * (y1 - y0) * k * k; if (px > HD_MAX) k *= Math.sqrt(HD_MAX / px);
    var f = k / v.z; // 화면 화소에 딱 맞게 시작점을 맞춤 (반 화소 어긋나면 흐려짐)
    x0 = (Math.floor(x0 * k + v.tx * f) - v.tx * f) / k; y0 = (Math.floor(y0 * k + v.ty * f) - v.ty * f) / k;
    var c = document.createElement('canvas'); c.width = Math.ceil((x1 - x0) * k); c.height = Math.ceil((y1 - y0) * k);
    c.className = 'plan-hd'; c.setAttribute('aria-hidden', 'true');
    c.__box = { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: x1, y1: y1, want: w.k };
    Promise.all([hdOpen(srcId), v.hdRec || (v.hdRec = DM.db.get('images', v.imgId).then(function (r) { return (r && r.source) || {}; }))]).then(function (a) {
      return a[0].getPage(a[1].page || 1).then(function (page) {
        if (n !== v.hdN) return;
        var v1 = page.getViewport({ scale: 1 }), vt = a[1].vt; // vt: PDF 좌표 → 저장된 그림 px
        var sc = vt ? Math.hypot(vt[0], vt[1]) / Math.hypot(v1.transform[0], v1.transform[1]) : Math.max(v.W, v.H) / Math.max(v1.width, v1.height);
        var ctx = c.getContext('2d', { alpha: false }); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        var task = v.hdTask = page.render({ canvasContext: ctx, viewport: page.getViewport({ scale: sc * k, offsetX: -x0 * k, offsetY: -y0 * k }), background: 'white', intent: 'print' });
        // 'print' = 화면 갱신을 기다리지 않아 훨씬 빠름(선 7만 8천 개: 8초 → 0.3초). 대신 조각 사이마다 쉬어서 손가락·마우스가 끊기지 않게
        task.onContinue = function (go) { setTimeout(go, 0); };
        return task.promise.then(function () {
          if (v.hdTask === task) v.hdTask = null;
          if (n !== v.hdN) return;
          c.style.left = x0 + 'px'; c.style.top = y0 + 'px'; c.style.width = c.width / k + 'px'; c.style.height = c.height / k + 'px';
          var old = v.hd; v.stage.insertBefore(c, v.marks); v.hd = c;
          if (hdLast && hdLast !== v && !hdLast.el.isConnected) hdDrop(hdLast); // 다른 탭 도면에 남은 큰 그림은 비움 (폰 메모리)
          hdLast = v;
          if (old) { old.remove(); old.width = old.height = 0; }
        });
      });
    }).catch(function (e) {
      if (n !== v.hdN || (e && e.name === 'RenderingCancelledException') || (hdDoc && hdDoc.id !== srcId)) return; // 멈췄거나 다른 도면 PDF 로 바뀐 것
      console.warn('원본 PDF 로 그리지 못해 저장된 그림으로 보여 줍니다', e); v.hdOff = true; hdDrop(v);
    });
  }

  /* ---------- 뷰어 ---------- */
  function planOf(floor) { var p = S.project.plans && S.project.plans[floor]; return p && p.base; }

  /* 넓은 화면: 위쪽 도구 버튼 줄을 도면 옆 세로 막대로 옮긴다. 기본은 왼쪽(입력창은 오른쪽),
     왼손잡이 모드면 서로 반대(도구 오른쪽, 입력창 왼쪽). render 가 만든 화면을 그대로 옮겨 담기만 한다. */
  function splitLayout(el) {
    var bar = el.firstElementChild;
    if (!ui.sideSheet() || !bar || !bar.classList.contains('toolbar')) return;
    var left = S.settings && S.settings.hand === 'left';
    var col = h('div', { class: 'plan-col' });
    while (bar.nextSibling) col.appendChild(bar.nextSibling);
    bar.classList.add('vbar');
    el.appendChild(h('div', { class: 'plan-split' + (left ? ' left' : '') }, bar, col));
  }
  function render(el) { renderBody(el); splitLayout(el); }

  /* ---- 도구 막대 부품 (장비위치도도 같이 씀) ----
     o: { jump, floor, main: [자주 쓰는 버튼, 마지막이 마킹 추가], more: [더보기 항목], moreBadge }
     DOM 순서는 좁은 화면(위쪽 한 줄) 기준, 세로 막대에서는 CSS order 로 위: 이동·더보기·층 / 아래: 자주 쓰는 버튼 */
  function toolBar(o) {
    var items = (o.more || []).filter(Boolean);
    var moreB = items.length ? h('button', { class: 'btn tb-more', 'aria-label': '더보기', onclick: function () { openMore(items); } },
      '⋯ 더보기', o.moreBadge ? h('span', { class: 'tb-badge' }, String(o.moreBadge)) : null) : null;
    return h('div', { class: 'toolbar planbar' }, o.jump, o.floor, (o.main || []).filter(Boolean), moreB, h('div', { class: 'tb-sp' }));
  }
  function moreBtn(label, fn, danger) { return { label: label, fn: fn, danger: danger }; }
  function openMore(items) {
    var s = ui.sheet('더보기', h('div', { class: 'more-list' }, items.map(function (it) {
      if (!it.fn) return it;
      return h('button', { class: 'btn more-item' + (it.danger ? ' danger-text' : ''), onclick: ui.guard(function () { s.close(); return it.fn(); }) }, it.label);
    })), null, null, { side: true, modal: true });
  }
  function modeBtn(cls, label, on, fn) {
    return h('button', { class: 'btn ' + cls + (on ? ' primary on' : ''), 'aria-pressed': on ? 'true' : 'false', onclick: fn }, label);
  }
  // 층: ▲ 윗층 / 고르기 / ▼ 아래층 (층 이름으로 높이 판단: 지하 < 지상, 같은 층은 하부 < 상부, DM.floorsBottomUp)
  function floorCtl(floor, pick) {
    var fl = S.project.floors, up = DM.floorsBottomUp(fl), i = up.indexOf(floor);
    function step(d) { var j = i + d; if (i >= 0 && j >= 0 && j < up.length) return pick(up[j]); }
    return h('div', { class: 'tb-floor' },
      h('button', { class: 'btn tb-step', 'aria-label': '윗층', title: i >= 0 && i < up.length - 1 ? up[i + 1] : '', disabled: i < 0 || i >= up.length - 1, onclick: ui.guard(function () { return step(1); }) }, '▲'),
      h('select', { class: 'inp', 'aria-label': '층 선택', value: floor, onchange: ui.guard(function (e) { return pick(e.target.value); }) },
        fl.map(function (f) { return h('option', { value: f }, f); })),
      h('button', { class: 'btn tb-step', 'aria-label': '아래층', title: i > 0 ? up[i - 1] : '', disabled: i <= 0, onclick: ui.guard(function () { return step(-1); }) }, '▼'));
  }
  // 도면 위 겹침 안내(.plan-ov): 뷰어는 다시 그려도 재사용되므로 옛 것을 바꿔 끼운다
  function setOverlay(v, nodes) {
    var old = v.el.querySelector('.plan-ov'); if (old) old.remove();
    v.el.appendChild(h('div', { class: 'plan-ov' }, nodes));
  }
  // 안내 줄. 모드가 켜져 있으면 노란 띠 + [끄기]
  function modeBand(text, on, off) {
    return h('div', { class: 'plan-hint' + (on ? ' on' : '') }, on && off ? h('button', { class: 'btn small band-off', onclick: off }, '■ 끄기') : null, text); // off 가 없으면 안내 글만 (끄기 버튼이 다른 곳에 있을 때)
  }
  function renderBody(el) {
    el.textContent = '';
    if (!S.project) { el.appendChild(h('div', { class: 'empty' }, h('p', null, '열려 있는 프로젝트가 없습니다.'), h('p', { class: 'sub' }, '홈에서 프로젝트를 만들거나 열어 주세요.'))); return; }
    var p = S.project, floor = p.activeFloor, imgId = planOf(floor);
    var rows = S.defects.filter(function (d) { return d.floor === floor; });
    var unplaced = rows.filter(function (d) { return !hasXY(d); });

    var fr = DM.takeFocus && DM.takeFocus('plan');
    if (fr) pendingFocus = fr;
    function stopAll() { addMode = false; cancelPlacing(); cancelPath(true); cancelCover(true); cancelView(true); cancelCalib(true); cancelArea(true); cancelRail(true); }
    // 자주 쓰는 것만 막대에, 나머지는 [더보기]. 넓은 화면에서는 세로 막대(아래쪽 = 엄지 자리에 자주 쓰는 버튼)
    var more = [
      imgId && unplaced.length ? moreBtn('위치 미지정 ' + unplaced.length + '건 배치', function () { openUnplaced(unplaced); }) : null,
      imgId ? moreBtn(pathMode ? '경로 재정렬 취소' : '경로 재정렬 (번호 다시 매기기)', function () { if (pathMode) cancelPath(); else startPath(); }) : null,
      imgId ? h('label', { class: 'fld' }, h('span', null, '새 마킹 색'), markColorSel()) : null,
      imgId ? moreBtn('위치도 내보내기 (PDF · JPG · DXF)', function () { stopAll(); DM.openPlanExport('defect'); }) : null,
      moreBtn(imgId ? '도면 바꾸기' : '이 층 도면 불러오기', function () { pickPlanFile('base'); }),
      moreBtn('층 관리', function () { stopAll(); DM.openFloorManager(); }),
      imgId ? moreBtn('도면 삭제', removePlan, true) : null].concat(DM.extraTools ? DM.extraTools.filter(function (x) { return x.where === 'plan' && (imgId || x.noPlan); }).map(function (x) { return moreBtn(x.label, function () { stopAll(); ui.guard(x.run)(); }); }) : []); // PC 판 전용
    el.appendChild(toolBar({
      jump: h('button', { class: 'btn jump', onclick: function () { cancelPlacing(); DM.go('sheet'); } }, '‹ 결함표'),
      floor: floorCtl(floor, function (f) { stopAll(); V = null; return S.setActiveFloor(f); }),
      more: more, moreBadge: imgId ? unplaced.length : 0,
      main: imgId ? [
        modeBtn('tb-view', '전경', viewMode, function () { if (viewMode) cancelView(); else startView(); }),
        modeBtn('tb-cover', '덮개', coverMode, function () { if (coverMode) cancelCover(); else startCover(); }),
        h('button', { class: 'btn tb-undo', disabled: !S._undo.length, onclick: ui.guard(function () { return S.undo(); }) }, '↶ 취소'),
        DM.rails ? modeBtn('tb-rail', '난간 높이', railMode, function () { if (railMode) cancelRail(); else startRail(); }) : null,
        modeBtn('tb-line', areaMode && areaMode.line ? '선 켜짐' : '선 마킹', areaMode && areaMode.line, function () { if (areaMode && areaMode.line) cancelArea(); else startArea(null, true); }),
        modeBtn('tb-area', areaMode && !areaMode.line ? '범위 켜짐' : '범위 마킹', areaMode && !areaMode.line, function () { if (areaMode && !areaMode.line) cancelArea(); else startArea(null); }),
        modeBtn('tb-add', addMode ? '마킹 추가 켜짐' : '+ 마킹 추가', addMode, function () { var on = !addMode; stopAll(); addMode = on; render(el); })]
        : [h('button', { class: 'btn primary tb-add', onclick: function () { pickPlanFile('base'); } }, '도면 불러오기')],
    }));

    if (!imgId) {
      if (pendingFocus) { pendingFocus = null; ui.toast(floor + ' 도면이 없어 위치를 보여 줄 수 없습니다. 먼저 도면을 불러와 주세요.', 4000); }
      el.appendChild(h('div', { class: 'empty' },
        h('p', null, floor + ' 도면이 없습니다.'),
        loadChoice(false),
        h('p', { class: 'sub' }, '여러 쪽 PDF를 열면 쪽마다 표제란의 도면 이름을 읽어 층으로 만듭니다. 한 층만 넣을 때는 위 [도면 불러오기]를 쓰세요.'
          + (DM.markImport ? ' [CAD]는 DWG 를 이 PC 의 ZW캐드로 읽어 층 도면과 예전 결함 마킹을 함께 가져옵니다.' : ' CAD 도면은 PDF로 내보낸 뒤 여세요(DWG 는 PC 판에서 바로 가져올 수 있습니다).')),
        h('p', { class: 'sub' }, '변환 해상도는 설정 > 도면 해상도에서 바꿀 수 있습니다.')));
      return;
    }
    var hint = calibMode ? 'DXF 기준점 ' + (calibMode.pts.length + 1) + '/2: 캐드 좌표를 아는 점(통심 교차점·도곽 모서리 등)을 크게 확대해서 정확히 누르세요. 두 점은 멀리 떨어질수록 정확합니다. (뒤로가기: 취소)'
      : railMode ? '난간 높이를 잰 자리를 누르세요. 누른 곳에 마킹이 생기고 사진·높이를 적는 창이 열립니다. (뒤로가기: 끄기)'
      : viewMode ?'사진 찍는 자리를 누른 채 찍는 방향으로 끄세요(그냥 누르면 위쪽). 손을 떼면 전경 표시가 생기고 사진을 붙일 수 있습니다. (뒤로가기: 끄기)'
      : pathMode ?'번호를 매길 순서대로 마킹들을 지나가게 선을 그으세요. 손을 떼면 1번부터 재정렬됩니다. (두 손가락: 확대 / 뒤로가기: 취소)'
      : coverMode ? (coverMode.first ? '덮개의 반대쪽 모서리를 누르세요. 같은 곳을 한 번 더 누르면 작은 정사각형이 됩니다.'
        : '덮개 사각형의 한쪽 모서리를 누르세요. 그린 덮개를 누르면 지울 수 있습니다. (뒤로가기: 끄기)')
      : areaMode && areaMode.line ? (areaMode.id ? areaMode.label + ' 선을 다시 그으세요. 그냥 누르면 그 자리 점 마킹으로 바뀝니다. (두 손가락: 확대 / 뒤로가기: 취소)'
        : '균열을 따라 선을 그으세요. 꺾어 그려도 됩니다. 손을 떼면 곧은 선으로 다듬어집니다. (두 손가락: 확대 / 뒤로가기: 끄기)')
      : areaMode ? (areaMode.id ? areaMode.label + ' 범위를 손가락으로 둘러 그리세요. 그냥 누르면 그 자리 점 마킹으로 바뀝니다. (두 손가락: 확대 / 뒤로가기: 취소)'
        : '결함 범위를 손가락으로 한 바퀴 둘러 그리세요. 손을 떼면 구름선·빗금 범위 마킹이 생깁니다. (두 손가락: 확대 / 뒤로가기: 끄기)')
      : placing ? '도면에서 ' + placing.label + ' 위치를 누르세요. (뒤로가기: 취소)'
      : addMode ? '누른 곳에 새 결함이 추가됩니다. 이미 찍힌 점의 가운데를 누르면 같은 자리에 번호 원이 이어집니다.'
        : '마커를 누르면 편집, 끌면 이동합니다. 두 손가락으로 확대하세요.';
    // 안내 줄은 도면 위에 겹쳐 띄운다 (도면 높이를 먹지 않게)
    var ov = [modeBand(hint, placing || addMode || pathMode || coverMode || viewMode || calibMode || areaMode || railMode, function () { stopAll(); render(el); })];
    // 범례가 하나도 없으면(범례 인식 전에 불러온 도면·범례 없는 도면) 다시 불러오는 방법을 알린다
    if (!(p.settings.planLegend || []).length && !p.settings.legendHintOff && !placing && !addMode && !pathMode && !coverMode && !viewMode && !calibMode && !areaMode && !railMode) {
      ov.push(h('div', { class: 'plan-hint legend-hint' },
        '도면 범례가 없어 마킹 색을 결함 유형 기본색으로 씁니다. 범례가 있는 PDF라면 [도면 바꾸기]로 다시 불러오면 범례 색을 읽습니다(마킹 위치는 그대로). ',
        h('button', { class: 'btn small', onclick: function () { DM.plan.openLegend(); } }, '범례 직접 추가'),
        h('button', { class: 'btn small ghost', onclick: ui.guard(function () { p.settings.legendHintOff = true; return S.saveProject().then(function () { render(el); }); }) }, '그만 보기')));
    }

    var key = p.id + '|' + floor + '|' + imgId;
    if (!V || V.key !== key) V = makeViewer(key, imgId);
    setOverlay(V, ov);
    el.appendChild(V.el);
    drawMarkers(V, rows); drawCovers(V); DM.views.draw(V); if (DM.rails) DM.rails.draw(V); drawLayers(V); drawCalib(V);
    if (V.ready && !V.fitted) fit(V);
    if (V.ready) { apply(V); applyFocus(V); } // 설정(마킹 크기) 변경 반영 / 결함표에서 온 강조 요청
  }

  /* 결함표 → 위치도 대조: 그 마킹을 화면 가운데로 확대해 잠시 강조. 위치가 없으면 위치 지정 모드로 */
  var pendingFocus = null;
  function applyFocus(v) {
    var f = pendingFocus; if (!f) return;
    pendingFocus = null;
    var d = S.defects.find(function (x) { return x.id === f.id; });
    if (!d) return;
    if (f.place || !hasXY(d)) { addMode = false; startPlacing(d.id, 'No.' + d.no + ' ' + (d.typeShape || '')); return; }
    var r = rectOf(v.el);
    var z = Math.min(v.maxZ || 50, Math.max(v.z, 60 / v.D)); // 번호 원이 화면에서 60px 이상 보이게
    v.z = z; v.tx = r.width / 2 - d.x * v.W * z; v.ty = r.height / 2 - d.y * v.H * z;
    apply(v);
    var mk = v.marks.querySelector('.mk[data-id="' + d.id + '"]');
    if (mk) { mk.classList.add('focus'); setTimeout(function () { mk.classList.remove('focus'); }, 2600); }
  }
  function hasXY(d) { return typeof d.x === 'number' && typeof d.y === 'number'; }

  // hooks(장비조사 위치도 등 다른 탭에서 재사용): { draw(v) 마킹 그리기, focus(v) 강조 요청 처리, bind(v) 제스처, onApply(v) 확대 변경 시 }
  function makeViewer(key, imgId, hooks) {
    hooks = hooks || {
      draw: function (v) {
        drawMarkers(v, S.defects.filter(function (d) { return d.floor === S.project.activeFloor; })); drawCovers(v); DM.views.draw(v); if (DM.rails) DM.rails.draw(v);
        drawLayers(v);
      },
      focus: applyFocus, bind: bindGestures,
    };
    var v = { key: key, imgId: imgId, hdOff: /^(data|blob):/.test(imgId), z: 1, tx: 0, ty: 0, W: 0, H: 0, ready: false, fitted: false, ptrs: {}, gesture: null, onApply: hooks.onApply };
    v.img = h('img', { class: 'plan-img', alt: '도면', draggable: 'false' });
    v.marks = h('div', { class: 'plan-marks' });
    v.stage = h('div', { class: 'plan-stage' }, v.img, v.marks);
    // 경로 재정렬용 선(화면 좌표 오버레이)
    var NS = 'http://www.w3.org/2000/svg';
    v.svg = document.createElementNS(NS, 'svg'); v.svg.setAttribute('class', 'plan-path');
    v.pathEl = document.createElementNS(NS, 'polyline'); v.svg.appendChild(v.pathEl);
    // 확대·축소 버튼 (두 손가락 확대와 함께 사용). 화면 가운데를 기준으로 1.6배씩
    function zoomBtn(f) {
      if (!v.ready) return;
      var r = rectOf(v.el);
      zoomAt(v, r.width / 2, r.height / 2, v.z * f);
    }
    var zc = h('div', { class: 'zoom-ctl', role: 'group', 'aria-label': '확대 축소' },
      h('button', { class: 'zbtn', type: 'button', 'aria-label': '확대', onclick: function () { zoomBtn(1.6); } }, '+'),
      h('button', { class: 'zbtn', type: 'button', 'aria-label': '축소', onclick: function () { zoomBtn(1 / 1.6); } }, '−'),
      h('button', { class: 'zbtn fit', type: 'button', 'aria-label': '전체 보기', title: '전체 보기', onclick: function () { if (v.ready) { fit(v); apply(v); } } }, '⤢'));
    v.el = h('div', { class: 'plan-view', tabindex: 0, 'aria-label': '도면 마킹 영역' }, v.stage, v.svg, zc);
    v.img.onload = function () {
      v.W = v.img.naturalWidth; v.H = v.img.naturalHeight; v.ready = true;
      v.frame = frameFor(imgId, v.img); // 도곽(도면 테두리) 인식 → 마킹 크기 기준
      v.stage.style.width = v.W + 'px'; v.stage.style.height = v.H + 'px';
      fit(v); apply(v); hooks.draw(v);
      hooks.focus(v);
    };
    if (/^(data|blob):/.test(imgId)) v.img.src = imgId; // 보조 기기: 원본에서 받은 도면 그림
    else DM.photos.url(imgId, false).then(function (u) { if (u) v.img.src = u; });
    hooks.bind(v);
    // 마지막으로 누른 자리 (옆 입력 패널이 그 자리를 가리면 도면을 밀어 보이게 할 때 씀)
    v.el.addEventListener('pointerdown', function (e) { lastTap = { v: v, x: cX(e), y: cY(e), t: Date.now() }; }, true);
    // 화면 크기가 바뀌면(폴드 펴기/접기, 회전, 배치 변경): 전체 보기 상태였으면 다시 맞추고, 아니면 보던 곳을 가운데에 유지
    if (window.ResizeObserver) {
      v.size = null;
      new ResizeObserver(function () {
        var r = rectOf(v.el);
        if (!r.width || !r.height) return;
        var old = v.size; v.size = { w: r.width, h: r.height };
        if (!old || !v.ready || (old.w === r.width && old.h === r.height)) return;
        var fitZ = Math.min(old.w / v.W, old.h / v.H);
        if (Math.abs(v.z - fitZ) < fitZ * 0.02) { fit(v); apply(v); return; }
        v.tx += (r.width - old.w) / 2; v.ty += (r.height - old.h) / 2;
        var f2 = Math.min(r.width / v.W, r.height / v.H); v.minZ = f2 * 0.5; v.maxZ = Math.max(f2 * 40, 4);
        apply(v);
      }).observe(v.el);
    }
    return v;
  }
  /* 옆 입력 패널이 방금 누른 마킹 자리를 덮으면, 그 자리가 보이는 쪽 도면 한가운데로 오게 도면을 민다 */
  var lastTap = null;
  ui.onSideSheet = function (box, left) {
    var t = lastTap;
    if (!t || Date.now() - t.t > 4000 || !t.v.el.isConnected || !t.v.ready) return;
    var vr = rectOf(t.v.el), br = rectOf(box), M = 48, target;
    if (!left && t.x > br.left - M) target = (vr.left + Math.min(br.left, vr.left + vr.width)) / 2;
    else if (left && t.x < br.left + br.width + M) target = (Math.max(br.left + br.width, vr.left) + vr.left + vr.width) / 2;
    if (target == null) return;
    t.v.tx += target - t.x; t.x = target;
    t.v.stage.style.transition = 'transform .18s ease-out';
    apply(t.v);
    setTimeout(function () { t.v.stage.style.transition = ''; }, 220);
  };
  function fit(v) {
    var r = rectOf(v.el);
    if (!v.W || !r.width || !r.height) return;
    v.z = Math.min(r.width / v.W, r.height / v.H);
    v.tx = (r.width - v.W * v.z) / 2; v.ty = (r.height - v.H * v.z) / 2;
    v.minZ = v.z * 0.5; v.maxZ = Math.max(v.z * 40, 4);
    v.fitted = true;
  }
  function apply(v) {
    v.stage.style.transform = 'translate(' + v.tx + 'px,' + v.ty + 'px) scale(' + v.z + ')';
    // 마킹은 도곽 기준 고정 크기(D, 도면 px). 확대·축소하면 도면과 똑같이 커지고 작아진다(최소 크기 보정 없음, --mks = 1).
    if (!v.W) return;
    v.D = markD(v);
    v.mks = 1;
    v.stage.style.setProperty('--D', v.D + 'px');
    v.stage.style.setProperty('--mks', String(v.mks));
    // 누르는 영역은 화면에서 최소 HIT_PX 가 되게 (보이는 크기는 그대로). 마커 안쪽 좌표 1px = 화면 z*mks px
    var local = HIT_PX / (v.z * v.mks);
    v.stage.style.setProperty('--hitLb', Math.max(0, (local - v.D) / 2) + 'px');
    v.stage.style.setProperty('--hitDot', Math.max(v.D * 0.25, (local - v.D * 0.42) / 2) + 'px');
    v.stage.style.setProperty('--hitLocal', local + 'px'); // 화면 HIT_PX 를 마커 안쪽 좌표로 환산한 값
    if (v.onApply) v.onApply(v);
    hdKick(v);
  }
  // 설정의 글자 크기(화면 전체 CSS zoom)를 바꾸면 터치 좌표·요소 위치는 확대된 화면 px 로 나온다.
  // 도면 계산(tx·ty·z)은 확대 전 px 기준이므로 여기서 한 번 나눠서 맞춘다.
  function pageZ() { return parseFloat(document.documentElement.style.zoom) || 1; }
  function rectOf(el) { var r = el.getBoundingClientRect(), z = pageZ(); return { left: r.left / z, top: r.top / z, width: r.width / z, height: r.height / z }; }
  function cX(e) { return e.clientX / pageZ(); }
  function cY(e) { return e.clientY / pageZ(); }
  var HIT_PX = 44;
  function unitPx(v) { return v.D * v.z * v.mks; } // 번호 원 지름 1개가 화면에서 몇 px 인지
  function zoomAt(v, cx, cy, nz) {
    nz = Math.max(v.minZ || 0.01, Math.min(v.maxZ || 50, nz));
    v.tx = cx - (cx - v.tx) * nz / v.z; v.ty = cy - (cy - v.ty) * nz / v.z; v.z = nz;
    apply(v);
  }
  function toRatio(v, clientX, clientY) {
    var r = rectOf(v.el);
    return { x: (clientX - r.left - v.tx) / v.z / v.W, y: (clientY - r.top - v.ty) / v.z / v.H };
  }

  /* 마커 디자인 (PC 위치도와 동일): 결함 위치의 채운 점 + 옆의 번호 원(테두리·번호만 범례색, 속은 비움).
     크기는 CAD 처럼 도곽 기준 고정: 번호 원 지름 D = 도곽 긴 변 × MARK_RATIO. 확대하면 함께 커진다.
     MARK_RATIO 는 CAD 결과물(천안공장 외관조사위치도: 도곽 폭 768.9pt, 번호 원 14.7pt, 점 6.3pt, 글자 8.2pt)에서 잰 값.
     아래 기하 값은 모두 'D 단위'(번호 원 지름 = 1). 번호 원 위치는 점 기준 오프셋 d.lox/d.loy (D 단위).
     d.loManual = true 면 사용자가 직접 옮긴 것이므로 자동 조정하지 않는다. */
  var MARK_RATIO = 0.0191;
  var LB_RAD = 0.5, DOT_RAD = 0.21, GAP = 0.08;
  var DEF_OFF = { x: -(LB_RAD + DOT_RAD + GAP), y: -0.16 }; // 기본: 점의 왼쪽, 살짝 위 (원과 점이 맞닿게)
  function markD(v) { return MARK_RATIO * frameLong(v); }

  /* 도곽 인식: 도면 그림의 긴 가로선·세로선(그림 폭·높이의 절반 이상 이어진 어두운 선)으로 네 변이 맞닿는 사각형을 찾아
     도곽으로 본다. 바깥 용지 테두리와 안쪽 굵은 도곽이 함께 있으면 안쪽 굵은 도곽(18.32.0, FRAME_V 2). 결과는 그림 대비 0~1 비율 { x, y, w, h }. 못 찾으면 null → 그림 전체를 도곽으로 쓴다.
     같은 그림은 다시 계산하지 않게 기억하고, 원본 그림이면 images 레코드(frame)에도 저장한다. */
  var frameCache = {}, FRAME_V = 2; // 인식 방식이 바뀌면 올림 → 저장된 rec.frame 을 다시 계산
  // 저장된 도곽이 지금 방식으로 계산된 것이면 그대로, 아니면 그림을 읽어 다시 계산 (Promise)
  function frameOf(imgId, rec) {
    if (rec && rec.frameV === FRAME_V && rec.frame !== undefined) return Promise.resolve(rec.frame);
    return DM.photos.blob(imgId).then(function (b) {
      if (!b) return rec ? rec.frame || null : null;
      var url = URL.createObjectURL(b), img = new Image();
      return new Promise(function (res) {
        img.onload = function () { var f = frameFor(imgId, img); URL.revokeObjectURL(url); res(f); };
        img.onerror = function () { URL.revokeObjectURL(url); res(rec ? rec.frame || null : null); };
        img.src = url;
      });
    });
  }
  function frameLong(v) {
    var f = v.frame;
    return f ? Math.max(f.w * v.W, f.h * v.H) : Math.max(v.W, v.H);
  }
  function frameFor(imgId, img) {
    var key = /^(data|blob):/.test(imgId) ? 'u:' + imgId.length + ':' + imgId.slice(-64) : imgId;
    if (key in frameCache) return frameCache[key];
    var f = null;
    try { f = detectFrame(img); } catch (_) { f = null; } // 그림을 못 읽으면 그림 전체 기준
    frameCache[key] = f;
    if (key === imgId) DM.db.get('images', imgId).then(function (rec) {
      if (rec && (JSON.stringify(rec.frame) !== JSON.stringify(f) || rec.frameV !== FRAME_V)) { rec.frame = f; rec.frameV = FRAME_V; return DM.db.put('images', rec); }
    }).catch(function () { /* 저장 실패해도 다음에 다시 계산하면 된다 */ });
    return f;
  }
  function detectFrame(img) {
    var W = img.naturalWidth, H = img.naturalHeight, sc = Math.min(1, 2000 / Math.max(W, H));
    var w = Math.max(1, Math.round(W * sc)), hh = Math.max(1, Math.round(H * sc));
    var cv = document.createElement('canvas'); cv.width = w; cv.height = hh;
    var cx = cv.getContext('2d', { willReadFrequently: true });
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, hh); cx.drawImage(img, 0, 0, w, hh);
    var px = cx.getImageData(0, 0, w, hh).data, dark = new Uint8Array(w * hh);
    for (var i = 0, j = 0; i < dark.length; i++, j += 4) dark[i] = (px[j] * 0.3 + px[j + 1] * 0.59 + px[j + 2] * 0.11) < 140 ? 1 : 0;
    // 18.32.0: 긴 선을 '선'(이어진 줄 묶음: 위치·굵기·시작·끝)으로 모은 뒤, 네 변이 서로 끝까지 닿는 사각형을 찾는다.
    //   여러 개면(바깥 얇은 용지 테두리 + 안쪽 굵은 도곽) 선이 굵은 쪽, 같으면 안쪽(네 변 모두 안쪽에 있는 것)을 도곽으로.
    //   한두 변만 안쪽인 사각형(표제란 구분선 등)은 고르지 않는다.
    function lines(n, m, get) { // n 줄, 줄 길이 m
      var out = [], cur = null;
      for (var i = 0; i < n; i++) {
        var r = longestAt(function (k) { return get(i, k); }, m);
        if (r.len >= m * 0.5) {
          if (cur && i === cur.e + 1 && Math.abs(r.s - cur.s) < m * 0.02) { cur.e = i; cur.end = Math.max(cur.end, r.s + r.len); }
          else { cur = { b: i, e: i, s: r.s, end: r.s + r.len }; out.push(cur); }
        }
      }
      return out;
    }
    function longestAt(get, n) {
      var best = 0, bs = 0, run = 0, gap = 0, s = 0;
      for (var k = 0; k < n; k++) {
        if (get(k)) { if (!run) s = k; run += gap + 1; gap = 0; if (run > best) { best = run; bs = s; } }
        else if (run && gap < 2) gap++;
        else { run = 0; gap = 0; }
      }
      return { len: best, s: bs };
    }
    var HL = lines(hh, w, function (y, k) { return dark[y * w + k]; });
    var VL = lines(w, hh, function (x, k) { return dark[k * w + x]; });
    if (HL.length > 12 || VL.length > 12) { // 긴 선이 너무 많으면(그림이 어두운 등) 예전 방식: 가장 바깥
      HL = [HL[0], HL[HL.length - 1]]; VL = [VL[0], VL[VL.length - 1]];
    }
    var tol = Math.max(4, Math.round(Math.max(w, hh) * 0.006)), cands = [];
    function spans(L, a, b) { return L.s <= a.b + tol && L.end >= b.e + 1 - tol; } // 선이 a 선부터 b 선까지 이어지는가
    HL.forEach(function (t, i) { HL.slice(i + 1).forEach(function (bt) {
      VL.forEach(function (l, j) { VL.slice(j + 1).forEach(function (r) {
        if (bt.b - t.e < hh * 0.5 || r.b - l.e < w * 0.5) return;
        if (!spans(t, l, r) || !spans(bt, l, r) || !spans(l, t, bt) || !spans(r, t, bt)) return;
        cands.push({ t: t, bt: bt, l: l, r: r, th: Math.min(t.e - t.b, bt.e - bt.b, l.e - l.b, r.e - r.b) + 1 });
      }); });
    }); });
    if (!cands.length) return null;
    var outer = cands.reduce(function (a, c) { return (c.r.e - c.l.b) * (c.bt.e - c.t.b) > (a.r.e - a.l.b) * (a.bt.e - a.t.b) ? c : a; });
    function nested(c) { return c === outer || (c.t !== outer.t && c.bt !== outer.bt && c.l !== outer.l && c.r !== outer.r); }
    // 안쪽 후보(네 변 모두 바깥 사각형 안쪽) 중 가장 큰 것(표제란으로 나뉜 작은 칸 말고). 바깥 선이 훨씬(1.6배 넘게) 굵을 때만 바깥.
    var inner = null;
    cands.forEach(function (c) {
      if (c === outer || !nested(c)) return;
      if (!inner || (c.r.b - c.l.e) * (c.bt.b - c.t.e) > (inner.r.b - inner.l.e) * (inner.bt.b - inner.t.e)) inner = c;
    });
    var best = inner && outer.th <= inner.th * 1.6 ? inner : outer;
    // 캐드 도곽처럼 굵은 선의 '가운데'를 도곽 선으로 (픽셀 b..e 의 가운데 = (b + e + 1) / 2)
    var r5 = function (n) { return Math.round(n * 100000) / 100000; }, mid = function (L) { return (L.b + L.e + 1) / 2; };
    var top = mid(best.t), bot = mid(best.bt), left = mid(best.l), right = mid(best.r);
    return { x: r5(left / w), y: r5(top / hh), w: r5((right - left) / w), h: r5((bot - top) / hh) };
  }
  function labelOff(d) {
    return (typeof d.lox === 'number' && typeof d.loy === 'number') ? { x: d.lox, y: d.loy } : DEF_OFF;
  }
  /* ---------- 같은 자리 마킹 (2026-12-11 사용자: "겹치는 마킹도 찍히게 해주고 / 동일 위치에 찍을 경우 번호 원을 연결하고 마킹은 하나만 남게 해줘") ----------
     이미 찍힌 점을 눌러 찍으면 x·y 가 똑같고 d.tie = true. 그릴 때 점은 하나(base: 먼저 있던 것)만, 번호 원은 base 의 번호 원 자리(slot 0)부터
     점 반대쪽으로 맞붙여 잇는다(왼쪽→오른쪽이 작은 번호→큰 번호). 자리는 저장하지 않고 늘 여기서 계산 → 화면·그림 내보내기·DXF 가 같다.
     tie 없이 우연히 좌표가 같은 것(예전 위치도 가져오기 등)은 예전처럼 따로 그린다. */
  var LB_LW = 0.055, CHAIN = 1 - LB_LW; // 번호 원 사이 거리(D): 테두리 한 줄이 겹치게
  function chainDir(o) { return o.x < 0 ? -1 : 1; }
  function ties(rows) { // { id: { list, base, slot, dir, off } } — 이어진 마킹만
    var by = {}, res = {};
    rows.forEach(function (d) { if (hasXY(d) && !hasShape(d)) { var k = d.floor + '|' + d.x + ',' + d.y; (by[k] = by[k] || []).push(d); } });
    Object.keys(by).forEach(function (k) {
      var a = by[k]; if (a.length < 2 || !a.some(function (d) { return d.tie; })) return;
      a.sort(function (p, q) { return p.no - q.no; });
      var base = a.filter(function (d) { return !d.tie; })[0] || a[0], list = a.filter(function (d) { return d.tie || d === base; }), o = labelOff(base), dir = chainDir(o);
      if (list.length < 2) return;
      list.forEach(function (d, i) {
        var slot = dir < 0 ? list.length - 1 - i : i;
        res[d.id] = { list: list, base: base, slot: slot, dir: dir, off: { x: o.x + dir * slot * CHAIN, y: o.y } };
      });
    });
    return res;
  }
  // 이어진 번호 원 하나를 끌어 놓은 자리(o) → base 번호 원의 자리
  function chainBase(t, id, o) {
    var i = t.list.findIndex(function (d) { return d.id === id; }), n = t.list.length, r = null;
    [t.dir, -t.dir].forEach(function (dir) {
      var b = { x: o.x - dir * (dir < 0 ? n - 1 - i : i) * CHAIN, y: o.y };
      if (!r && chainDir(b) === dir) r = b;
    });
    return r || { x: o.x - t.dir * t.slot * CHAIN, y: o.y };
  }
  // 누른 곳(q)에 이미 찍힌 점이 있으면 그 행 (없으면 null). skip: 지금 놓는 행
  // 범위 = 점 반지름의 0.4 배(사용자: "40%정도로 줄이고". 그 밖은 점 위라도 따로 찍힌다). 점이 작게 보일 때는 화면에서 마우스 3px·손가락 5px 까지
  var TIE_RAD = DOT_RAD * 0.4;
  function dotAt(v, q, touch, skip) {
    var best = null, bd = Math.max(TIE_RAD * v.D, (touch ? 5 : 3) / (v.z * v.mks));
    S.defects.forEach(function (d) {
      if (d.floor !== S.project.activeFloor || d.id === skip || !hasXY(d) || hasShape(d)) return;
      var k = Math.hypot((d.x - q.x) * v.W, (d.y - q.y) * v.H);
      if (k <= bd && !(best && k === bd)) { bd = k; best = d; }
    });
    return best;
  }
  /* 화면의 점·번호 원 테두리는 마커마다 SVG 하나로 그린다 (2026-12-11 사용자: "21과 22의 연결이 이상해", "28번 … 위아래가 살짝 눌린 것 같은데").
     HTML 상자로 그리면 브라우저가 자리·크기를 px 로 반올림해 점이 납작해지고(14×13) 이음 간격이 달라진다. SVG 상자를 정수 px(2×2)로 두면
     안쪽 모양은 반올림되지 않는다. .mk-dot·.mk-lb 는 누르는 자리·글자·강조용으로 남고 색은 안 칠한다(.mk.sv). 좌표 = 도면 px, 원점 = 결함 위치.
     번호 원 반지름 = 이음 간격의 반 → 선 굵기와 상관없이 이어진 원끼리 늘 한 줄로 맞닿는다 */
  // dot: 점 색 (범위·선은 null). tied: 이어 붙인 마킹 — 점은 먼저 찍은 것이 그리므로, 골랐을 때만(강조와 함께) 보인다
  function markSvg(v, color, dot, tied) {
    var NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), dpr = window.devicePixelRatio || 1, D = v.D, c;
    svg.setAttribute('class', 'mk-svg'); svg.setAttribute('viewBox', '0 0 2 2');
    if (dot) [['mk-dhl', 'none'], [tied ? 'mk-dhl' : 'mk-dsp', dot]].forEach(function (k) { // 강조 테두리 → 점
      var q = document.createElementNS(NS, 'circle'); q.setAttribute('class', k[0] + (k[1] === 'none' ? ' rim' : '')); q.setAttribute('cx', 0); q.setAttribute('cy', 0); q.setAttribute('r', DOT_RAD * D); q.setAttribute('fill', k[1]); svg.appendChild(q);
    });
    c = document.createElementNS(NS, 'circle'); c.setAttribute('class', 'mk-ring'); c.setAttribute('r', CHAIN / 2 * D); c.setAttribute('fill', 'none'); c.setAttribute('stroke', color);
    c.setAttribute('stroke-width', Math.max(1, Math.floor(LB_LW * D * dpr) / dpr)); // 예전(테두리)과 같은 굵기
    svg.appendChild(c);
    return svg;
  }
  function placeLabel(lb, off) {
    lb.dataset.ox = off.x; lb.dataset.oy = off.y;
    if (lb._ring) { lb._ring.setAttribute('cx', off.x * lb._D); lb._ring.setAttribute('cy', off.y * lb._D); }
    lb.style.left = 'calc(var(--D) * ' + (off.x - LB_RAD) + ')'; lb.style.top = 'calc(var(--D) * ' + (off.y - LB_RAD) + ')';
    // 번호 원이 점에서 떨어져 있으면 점 가장자리 → 원 가장자리로 가는 지시선을 그린다 (붙어 있으면 숨김)
    var ln = lb.previousSibling && lb.previousSibling.classList && lb.previousSibling.classList.contains('mk-ln') ? lb.previousSibling : null;
    if (!ln) return;
    if (lb._noln) { ln.style.display = 'none'; return; } // 이어진 번호 원: 점에 가장 가까운 것만 지시선
    // 범위 마킹은 지시선이 범위 가장자리에서 시작한다 (lb._start(각도, 길이) → D 단위 시작 거리)
    var len = Math.hypot(off.x, off.y), ang = Math.atan2(off.y, off.x), r0 = lb._start ? lb._start(ang, len) : DOT_RAD, gap = len - LB_RAD - r0;
    if (lb._near ? gap < 0.05 || lb._near(off) : gap < GAP + 0.12) { ln.style.display = 'none'; return; }
    ln.style.display = '';
    ln.style.left = 'calc(var(--D) * ' + (Math.cos(ang) * r0) + ')';
    ln.style.top = 'calc(var(--D) * ' + (Math.sin(ang) * r0) + ')';
    ln.style.width = 'calc(var(--D) * ' + gap + ')';
    ln.style.transform = 'rotate(' + ang + 'rad)';
  }

  /* 번호 원 자동 위치: 같은 층의 다른 번호 원·점과 겹치지 않는 자리를 찾는다.
     후보: 기본 위치 → 점 둘레 8방향(왼쪽부터 시계방향) → 더 먼 둘레 2단계. 겹침 없는 첫 후보, 없으면 가장 덜 겹치는 후보.
     새 점이 기존 번호 원 밑에 들어가면 그 기존 원(직접 옮긴 것 제외)도 다시 배치한다. */
  var DIRS = [[-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1]];
  var CANDS = (function () {
    var r0 = LB_RAD + DOT_RAD + GAP, c = [DEF_OFF];
    [r0, r0 + 1.05, r0 + 2.1].forEach(function (r) {
      DIRS.forEach(function (k) { var n = Math.hypot(k[0], k[1]); c.push({ x: k[0] / n * r, y: k[1] / n * r }); });
    });
    return c;
  })();
  // 같은 층 마킹 목록(D 단위). target: { id, x, y } 새로 찍거나 옮기는 마킹 (id 없으면 새 행)
  // 배치 계산 단위 = 화면에 실제로 보이는 번호 원 지름 (축소해서 마킹이 확대 표시될 때(--mks) 포함). 지금 화면에서 겹치지 않게 한다.
  function layoutU(v) { return v.D * (v.mks || 1); }
  function layoutItems(v, target) {
    // n: 이어진 번호 원 개수(같은 자리 마킹은 base 하나가 대표). target.ids·n: 이어진 채로 옮길 때, target.tie: 이미 찍힌 점에 잇기
    var D = layoutU(v), list = [], join = null, skip = (target && (target.ids || [target.id])) || [];
    var rows = S.defects.filter(function (d) { return d.floor === (v.floor || S.project.activeFloor) && hasXY(d) && skip.indexOf(d.id) < 0; }), T = ties(rows);
    rows.forEach(function (d) {
      var t = T[d.id]; if (t && t.base !== d) return;
      var it = { id: d.id, no: d.no, n: t ? t.list.length : 1, p: { x: d.x * v.W / D, y: d.y * v.H / D }, o: labelOff(d), manual: !!d.loManual, o0: labelOff(d) };
      list.push(it);
      if (target && target.tie && d.x === target.x && d.y === target.y && !hasShape(d) && (!join || t || (join.n < 2 && d.no < join.no))) join = it;
    });
    if (join) { join.n++; join.joined = true; }
    else if (target) list.push({ id: target.id, n: target.n || 1, p: { x: target.x * v.W / D, y: target.y * v.H / D }, o: DEF_OFF, manual: false, isTarget: true });
    return list;
  }
  function circles(it, o) { // 번호 원 가운데들 (D 단위)
    var r = [], dir = chainDir(o);
    for (var k = 0; k < it.n; k++) r.push({ x: it.p.x + o.x + dir * k * CHAIN, y: it.p.y + o.y });
    return r;
  }
  function costAt(v, items, it, o) {
    var C = circles(it, o), cost = 0, maxX = v.W / layoutU(v), maxY = v.H / layoutU(v);
    C.forEach(function (c) { if (c.x < LB_RAD || c.y < LB_RAD || c.x > maxX - LB_RAD || c.y > maxY - LB_RAD) cost += 10; }); // 도면 밖
    items.forEach(function (q) {
      if (q === it) return;
      var Q = circles(q, q.o);
      C.forEach(function (c) {
        Q.forEach(function (k) { cost += Math.max(0, 2 * LB_RAD + GAP - dist2(c, k)); }); // 다른 번호 원과 겹침
        cost += Math.max(0, LB_RAD + DOT_RAD + GAP - dist2(c, q.p));                      // 다른 점을 가림
      });
    });
    return cost;
  }
  function bestOffset(v, items, it) {
    var best = CANDS[0], bestCost = Infinity;
    for (var i = 0; i < CANDS.length; i++) {
      var cost = costAt(v, items, it, CANDS[i]) + i * 1e-4; // 동점이면 기본 위치에 가까운 후보
      if (cost < 1e-3) return CANDS[i];
      if (cost < bestCost) { bestCost = cost; best = CANDS[i]; }
    }
    return best;
  }
  // 반환: { off: 대상의 오프셋, others: [{id, patch}] 다시 배치된 기존 마킹 }
  function autoLayout(v, target) {
    if (!v || !v.D) return { off: { x: DEF_OFF.x, y: DEF_OFF.y }, others: [] };
    var items = layoutItems(v, target), me = items.filter(function (i) { return i.isTarget || i.joined; })[0];
    if (me.isTarget) me.o = target.fixedOff || bestOffset(v, items, me); // fixedOff: 직접 옮긴 번호 원은 그 위치 유지
    for (var pass = 0; pass < 3; pass++) { // 기존 마킹 중 겹치게 된 것만 다시 배치 (몇 번 반복해 안정화)
      var changed = false;
      items.forEach(function (it) {
        if (it.isTarget || it.manual || costAt(v, items, it, it.o) < 1e-3) return;
        var nb = bestOffset(v, items, it);
        if (nb !== it.o && costAt(v, items, it, nb) < costAt(v, items, it, it.o) - 1e-3) { it.o = nb; changed = true; }
      });
      if (!changed) break;
    }
    var others = [];
    items.forEach(function (it) {
      if (it.isTarget || (it.o.x === it.o0.x && it.o.y === it.o0.y)) return;
      var o = round2o(it.o); others.push({ id: it.id, patch: { lox: o.x, loy: o.y } });
    });
    return { off: round2o(me.o), others: others };
  }
  function dist2(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function round2o(o) { return { x: Math.round(o.x * 100) / 100, y: Math.round(o.y * 100) / 100 }; }
  // 그리는 순서: 범위 마킹 먼저(아래), 점 마킹 나중(위) → 점·번호가 빗금에 가리지 않는다 (18.36.3, 사용자 요청: 점 > 범위 > 도면)
  function areaFirst(rows) {
    return rows.filter(hasArea).concat(rows.filter(hasLine), rows.filter(function (d) { return !hasShape(d); }));
  }
  // PC 판 덧그림(열번호 검토선 등, www/pc 가 DM.planLayers 에 넣음). 모바일은 비어 있어 아무것도 안 함
  function drawLayers(v) { (DM.planLayers || []).forEach(function (f) { try { f(v); } catch (e) { console.warn(e); } }); }
  function drawMarkers(v, rows) {
    v.marks.textContent = '';
    var T = ties(rows);
    areaFirst(rows).forEach(function (d) {
      if (!hasXY(d)) return;
      var t = T[d.id];
      var c = d._color || DM.markColor(d), lb, ar = hasShape(d) && v.W && v.D; // _color: 보조 기기가 받은 목록(원본이 계산한 범례색)
      var mk = h('div', {
        class: 'mk' + (ar ? ' area' + (hasLine(d) ? ' line' : '') : t ? ' chain' + (t.base === d ? '' : ' tied') : ''), 'data-id': d.id, title: d.no + ' ' + (d.typeShape || ''),
        style: { left: (d.x * 100) + '%', top: (d.y * 100) + '%', color: c },
      }, ar ? areaSvg(d, v.W, v.H, v.D, c) : null,
        h('div', { class: 'mk-dot', style: { background: c } }),
        h('div', { class: 'mk-ln', style: { background: c } }),
        lb = h('div', { class: 'mk-lb', style: { borderColor: c, color: c } }, String(d.no)));
      v.marks.appendChild(mk);
      if (ar) { var gm = areaGeom(d, v.W, v.H, v.D); lb._start = function (ang, len) { return gm.exit(ang, (len - LB_RAD) * v.D) / v.D; }; lb._near = function (o) { return shapeNear(gm, d.x * v.W + o.x * v.D, d.y * v.H + o.y * v.D, v.D); }; }
      lb._noln = !!(t && t.slot);
      if (v.D) {
        var sv = markSvg(v, c, ar ? null : t ? t.base._color || DM.markColor(t.base) : c, !!(t && t.base !== d));
        lb._ring = sv.querySelector('.mk-ring'); lb._D = v.D; mk.classList.add('sv');
        mk.insertBefore(sv, mk.querySelector('.mk-dot'));
      }
      placeLabel(lb, t ? t.off : labelOff(d));
    });
  }

  /* ---------- 범위 마킹 (구름선 + 빗금) ----------
     d.area = [[x, y], …] 도면 대비 0~1 비율 다각형(꼭짓점 3개 이상). d.x·d.y = 범위 안쪽 기준점(무게중심) → 번호·경로 재정렬·
     결함표 대조·옮기기는 점 마킹과 똑같이 동작한다. 그림: 범위 둘레 구름선(바깥으로 부푼 호) + 안쪽 '/' 빗금, 결함 색.
     점은 그리지 않고, 지시선은 범위 가장자리 → 번호 원. 크기는 모두 번호 원 지름(D) 기준이라 도면과 함께 커진다. */
  var CLOUD_ARC = 0.6, CLOUD_BULGE = 0.28, HATCH_GAP = 0.22, AREA_LW = 0.045, HATCH_LW = 0.03;
  function hasArea(d) { return !!(d && d.area && d.area.length >= 3); }
  /* ---------- 선 마킹 (2026-12-11 사용자: "편집키 자리에 선 마킹 기능 추가해줘 … 보정을 통해 직선으로 그려지게 해줘") ----------
     d.line = [[x, y], …] 도면 대비 0~1 비율, 꺾은선(점 2개 이상). d.x·d.y = 선 길이의 가운데(선 위) → 번호·경로 재정렬·옮기기는 점과 똑같이.
     d.area 와 함께 쓰지 않는다. 그림은 범위 마킹과 같은 길(areaGeom → areaSvg·drawAreaOn·dxf)로 그리되 구름·빗금 대신 곧은 선만. */
  var LINE_LW = 0.09;
  function hasLine(d) { return !!(d && !hasArea(d) && d.line && d.line.length >= 2); }
  function hasShape(d) { return hasArea(d) || hasLine(d); }
  /* 번호 원이 범위·선 가까이(원 가장자리에서 NEAR_GAP·D 안) 있거나 범위 안에 있으면 점 마킹처럼 연결선을 안 그린다
     (2026-12-11 사용자: "마킹 번호 원이 가까이 있으면 기본 마킹처럼 연결선 안나오게"). 화면·그림 내보내기·DXF 가 같이 쓴다. cx·cy = 번호 원 가운데(도면 px) */
  var NEAR_GAP = 0.9;
  function shapeNear(g, cx, cy, D) {
    var P = g.cloud, n = P.length, m = g.line ? n - 1 : n, best = Infinity;
    if (!g.line && inPoly(P, cx, cy)) return true;
    for (var i = 0; i < m; i++) {
      var a = P[i], b = P[(i + 1) % n], ex = b.x - a.x, ey = b.y - a.y, L2 = ex * ex + ey * ey, t = L2 ? Math.max(0, Math.min(1, ((cx - a.x) * ex + (cy - a.y) * ey) / L2)) : 0;
      best = Math.min(best, Math.hypot(cx - a.x - ex * t, cy - a.y - ey * t));
    }
    return best / D - LB_RAD < NEAR_GAP;
  }
  function lineGeom(d, W, H) {
    var P = d.line.map(function (q) { return { x: q[0] * W, y: q[1] * H }; }), ox = d.x * W, oy = d.y * H;
    var box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    P.forEach(function (p) { box.x0 = Math.min(box.x0, p.x); box.y0 = Math.min(box.y0, p.y); box.x1 = Math.max(box.x1, p.x); box.y1 = Math.max(box.y1, p.y); });
    function exit(ang, maxPx) { // 기준점에서 그 방향으로 선과 마지막으로 만나는 곳까지 (지시선이 선 위를 겹쳐 지나가지 않게)
      var dx = Math.cos(ang), dy = Math.sin(ang), best = 0;
      for (var m = 0; m + 1 < P.length; m++) {
        var p = P[m], q = P[m + 1], ex = q.x - p.x, ey = q.y - p.y, L = Math.hypot(ex, ey) || 1, den = dx * ey - dy * ex;
        if (Math.abs(den) / L < 0.02) { // 나란한 선: 그 위에 있으면 끝점까지
          [p, q].forEach(function (k) { var t = (k.x - ox) * dx + (k.y - oy) * dy, off = Math.abs((k.x - ox) * dy - (k.y - oy) * dx); if (off < Math.max(1, t * 0.03) && t > best && t < maxPx) best = t; });
          continue;
        }
        var tt = ((p.x - ox) * ey - (p.y - oy) * ex) / den, uu = ((p.x - ox) * dy - (p.y - oy) * dx) / den;
        if (uu >= 0 && uu <= 1 && tt > best && tt < maxPx) best = tt;
      }
      return best;
    }
    return { line: true, poly: P, cloud: P, hatch: [], box: box, exit: exit };
  }
  function inPoly(P, x, y) {
    var ins = false;
    for (var i = 0, j = P.length - 1; i < P.length; j = i++) {
      if ((P[i].y > y) !== (P[j].y > y) && x < (P[j].x - P[i].x) * (y - P[i].y) / (P[j].y - P[i].y) + P[i].x) ins = !ins;
    }
    return ins;
  }
  // 도면 px 다각형 → { poly, cloud: 닫힌 점열, hatch: [[a, b]] 선분, box, exit(각도, 최대 px) = 기준점에서 그 방향 범위 가장자리까지 px }
  function areaGeom(d, W, H, D) {
    if (hasLine(d)) return lineGeom(d, W, H);
    var P = d.area.map(function (q) { return { x: q[0] * W, y: q[1] * H }; }), n = P.length, i;
    var box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    P.forEach(function (p) { box.x0 = Math.min(box.x0, p.x); box.y0 = Math.min(box.y0, p.y); box.x1 = Math.max(box.x1, p.x); box.y1 = Math.max(box.y1, p.y); });
    // 바깥쪽 법선 방향: 첫 변 가운데에서 한쪽으로 조금 나가 본 점이 안이면 반대
    var sg = 1, a0 = P[0], b0 = P[1], L0 = Math.hypot(b0.x - a0.x, b0.y - a0.y) || 1, e = Math.max(0.5, L0 * 0.01);
    if (inPoly(P, (a0.x + b0.x) / 2 + (b0.y - a0.y) / L0 * e, (a0.y + b0.y) / 2 - (b0.x - a0.x) / L0 * e)) sg = -1;
    var cloud = [], arc = CLOUD_ARC * D;
    for (i = 0; i < n; i++) {
      var a = P[i], b = P[(i + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y);
      if (L < 1e-6) continue;
      var nx = (b.y - a.y) / L * sg, ny = -(b.x - a.x) / L * sg, k = Math.max(1, Math.round(L / arc)), c = L / k;
      for (var j = 0; j < k; j++) for (var s = (cloud.length ? 1 : 0); s <= 8; s++) {
        var t = (j + s / 8) / k, bump = Math.sin(Math.PI * s / 8) * c * CLOUD_BULGE;
        cloud.push({ x: a.x + (b.x - a.x) * t + nx * bump, y: a.y + (b.y - a.y) * t + ny * bump });
      }
    }
    // '/' 빗금: x + y = k 선들을 다각형으로 자른다 (간격은 선에 수직으로 HATCH_GAP·D)
    var hatch = [], step = HATCH_GAP * D * Math.SQRT2, kmin = Infinity, kmax = -Infinity;
    P.forEach(function (p) { kmin = Math.min(kmin, p.x + p.y); kmax = Math.max(kmax, p.x + p.y); });
    for (var kk = kmin + step / 2; kk < kmax; kk += step) {
      var xs = [];
      for (i = 0; i < n; i++) {
        var p1 = P[i], p2 = P[(i + 1) % n], f1 = p1.x + p1.y - kk, f2 = p2.x + p2.y - kk;
        if ((f1 < 0) !== (f2 < 0)) { var u = f1 / (f1 - f2); xs.push(p1.x + (p2.x - p1.x) * u); }
      }
      xs.sort(function (m, q) { return m - q; });
      for (i = 0; i + 1 < xs.length; i += 2) hatch.push([{ x: xs[i], y: kk - xs[i] }, { x: xs[i + 1], y: kk - xs[i + 1] }]);
    }
    var ox = d.x * W, oy = d.y * H;
    function exit(ang, maxPx) {
      var dx = Math.cos(ang), dy = Math.sin(ang), best = 0;
      for (var m = 0; m < n; m++) {
        var p = P[m], q = P[(m + 1) % n], ex = q.x - p.x, ey = q.y - p.y, den = dx * ey - dy * ex;
        if (Math.abs(den) < 1e-9) continue;
        var tt = ((p.x - ox) * ey - (p.y - oy) * ex) / den, uu = ((p.x - ox) * dy - (p.y - oy) * dx) / den;
        if (uu >= 0 && uu <= 1 && tt > best && tt < maxPx) best = tt;
      }
      return best;
    }
    return { poly: P, cloud: cloud, hatch: hatch, box: box, exit: exit };
  }
  // 화면: 마커(기준점) 안에 넣는 SVG — 마커를 끌면 범위도 함께 움직인다. 누르기는 받지 않는다(넓은 범위 위에서도 도면 이동)
  function areaSvg(d, W, H, D, color) {
    var g = areaGeom(d, W, H, D), NS = 'http://www.w3.org/2000/svg', pad = D * CLOUD_BULGE * CLOUD_ARC + D * 0.1;
    var x0 = g.box.x0 - pad, y0 = g.box.y0 - pad, w = g.box.x1 - g.box.x0 + pad * 2, hh = g.box.y1 - g.box.y0 + pad * 2;
    var tag = g.line ? 'polyline' : 'polygon', lw = Math.max(1, D * (g.line ? LINE_LW : AREA_LW));
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'mk-area'); svg.setAttribute('viewBox', '0 0 ' + w + ' ' + hh);
    svg.style.left = (x0 - d.x * W) + 'px'; svg.style.top = (y0 - d.y * H) + 'px'; svg.style.width = w + 'px'; svg.style.height = hh + 'px';
    function P(p) { return (p.x - x0).toFixed(1) + ',' + (p.y - y0).toFixed(1); }
    var ht = document.createElementNS(NS, 'path');
    ht.setAttribute('d', g.hatch.map(function (s) { return 'M' + P(s[0]) + 'L' + P(s[1]); }).join(''));
    ht.setAttribute('stroke', color); ht.setAttribute('stroke-width', Math.max(1, D * HATCH_LW)); ht.setAttribute('fill', 'none');
    var cl = document.createElementNS(NS, tag);
    cl.setAttribute('points', g.cloud.map(P).join(' '));
    cl.setAttribute('stroke', color); cl.setAttribute('stroke-width', lw); cl.setAttribute('fill', 'none'); cl.setAttribute('stroke-linejoin', 'round');
    if (g.line) { cl.setAttribute('class', 'mk-line'); cl.setAttribute('stroke-linecap', 'round'); }
    // 잡는 띠 (18.36.3): 구름선 둘레를 누르고 끌면 범위째 이동. 안쪽은 비워 둬서 넓은 범위 위에서도 도면 이동이 된다
    var gb = document.createElementNS(NS, tag);
    gb.setAttribute('points', g.cloud.map(P).join(' ')); gb.setAttribute('class', 'mk-grab');
    gb.setAttribute('stroke', 'transparent'); gb.setAttribute('stroke-width', D * 1.0); gb.setAttribute('fill', 'none'); // 띠 너비 = 번호 원 지름 (안·밖 반씩)
    // 강조선: 평소엔 안 보이고, 고르거나 찾아갈 때만 테두리선 밑에 노랗게 (app.css .mk-hl, 화면에서만)
    var hl = document.createElementNS(NS, tag);
    hl.setAttribute('points', g.cloud.map(P).join(' ')); hl.setAttribute('class', 'mk-hl');
    svg.appendChild(ht); svg.appendChild(hl); svg.appendChild(cl); svg.appendChild(gb);
    return svg;
  }
  // 내보내기 캔버스
  function drawAreaOn(ctx, d, W, H, D, color) {
    var g = areaGeom(d, W, H, D);
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = Math.max(1, D * HATCH_LW); ctx.lineCap = 'butt';
    ctx.beginPath(); g.hatch.forEach(function (s) { ctx.moveTo(s[0].x, s[0].y); ctx.lineTo(s[1].x, s[1].y); }); ctx.stroke();
    ctx.lineWidth = Math.max(1, D * (g.line ? LINE_LW : AREA_LW)); ctx.lineJoin = 'round'; if (g.line) ctx.lineCap = 'round';
    ctx.beginPath(); g.cloud.forEach(function (p, k) { if (k) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }); if (!g.line) ctx.closePath(); ctx.stroke();
    ctx.restore();
    return g;
  }
  // 손으로 그린 선(도면 px) → 단순화한 다각형. 너무 작으면 null
  function simplify(pts, tol) {
    if (pts.length < 3) return pts.slice();
    var keep = new Array(pts.length); keep[0] = keep[pts.length - 1] = true;
    (function dp(s, e) {
      var a = pts[s], b = pts[e], L = Math.hypot(b.x - a.x, b.y - a.y), mx = 0, mi = -1;
      for (var i = s + 1; i < e; i++) {
        var p = pts[i], dd = L ? Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / L : Math.hypot(p.x - a.x, p.y - a.y);
        if (dd > mx) { mx = dd; mi = i; }
      }
      if (mx > tol && mi > 0) { keep[mi] = true; dp(s, mi); dp(mi, e); }
    })(0, pts.length - 1);
    return pts.filter(function (p, i) { return keep[i]; });
  }
  // 그린 범위 → { area, x, y } (비율) 또는 null(너무 작음)
  /* 범위 자동 보정 (18.36.3, 사용자: "둘 다 적용") — 손으로 그린 선을 모양에 따라 다듬는다
     1) 끝이 처음 선을 넘어 겹치면 겹친 자리에서 끊어 마감
     2) 누가 봐도 둥글면(꺾임 없이 고르게 휨) → 둘레를 매끄럽게
     3) 각지면(꼭짓점 몇 개, 뚜렷한 꺾임) → 가로·세로에 가까운 변은 반듯하게(네모면 직사각형)
     4) 애매하면 그린 대로(가볍게 줄이기만) */
  function segX(a, b, c, d) { // 선분 ab 와 cd 의 교점 (없으면 null)
    var r = { x: b.x - a.x, y: b.y - a.y }, s = { x: d.x - c.x, y: d.y - c.y }, den = r.x * s.y - r.y * s.x;
    if (Math.abs(den) < 1e-12) return null;
    var t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / den, u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / den;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + r.x * t, y: a.y + r.y * t } : null;
  }
  function closeLoop(pts) { // 끝 쪽 선이 앞쪽 선과 겹치면 그 교점에서 고리를 닫는다
    var n = pts.length;
    for (var i = n - 2; i >= Math.floor(n / 2); i--) {
      for (var j = 0; j < i - 2; j++) {
        var x = segX(pts[i], pts[i + 1], pts[j], pts[j + 1]);
        if (x) return [x].concat(pts.slice(j + 1, i + 1));
      }
    }
    return pts;
  }
  function polyStats(P) {
    var A = 0, per = 0;
    for (var i = 0; i < P.length; i++) { var a = P[i], b = P[(i + 1) % P.length]; A += a.x * b.y - b.x * a.y; per += Math.hypot(b.x - a.x, b.y - a.y); }
    return { A: Math.abs(A / 2), per: per };
  }
  function turns(Q) { // 꼭짓점마다 꺾인 각 (도)
    return Q.map(function (p, i) {
      var a = Q[(i - 1 + Q.length) % Q.length], b = Q[(i + 1) % Q.length];
      var t = Math.atan2(b.y - p.y, b.x - p.x) - Math.atan2(p.y - a.y, p.x - a.x);
      while (t > Math.PI) t -= 2 * Math.PI; while (t < -Math.PI) t += 2 * Math.PI;
      return Math.abs(t) * 180 / Math.PI;
    });
  }
  function convexHull(P) { // 볼록 껍질 (monotone chain)
    var p = P.slice().sort(function (a, b) { return a.x - b.x || a.y - b.y; }), lo = [], up = [];
    function cr(o, a, b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); }
    p.forEach(function (q) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); });
    for (var i = p.length - 1; i >= 0; i--) { var q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
    lo.pop(); up.pop(); return lo.concat(up);
  }
  function simplifyClosed(P, tol) { var Q = simplify(P.concat([P[0]]), tol); Q.pop(); return Q; }
  function smoothClosed(P, D) { // 고르게 다시 나눠 이웃 평균 → 둥근 둘레
    var st = polyStats(P), N = Math.max(24, Math.min(120, Math.round(st.per / (D * 0.3)))), step = st.per / N, out = [], acc = 0, k = 0;
    for (var i = 0; i < P.length && out.length < N; i++) {
      var a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b.x - a.x, b.y - a.y);
      while (acc <= L && out.length < N) { var t = L ? acc / L : 0; out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); acc += step; }
      acc -= L; k++;
    }
    for (var pass = 0; pass < 6; pass++) {
      out = out.map(function (p, i) { var a = out[(i - 1 + out.length) % out.length], b = out[(i + 1) % out.length]; return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 }; });
    }
    return simplifyClosed(out, D * 0.03);
  }
  function squareUp(Q) { // 가로·세로에 가까운(20° 안) 변은 반듯하게, 꼭짓점 = 이웃 변 직선의 교점
    var SNAP = 20 * Math.PI / 180, n = Q.length, E = [];
    for (var i = 0; i < n; i++) {
      var a = Q[i], b = Q[(i + 1) % n], ang = Math.atan2(b.y - a.y, b.x - a.x), h = Math.abs(Math.sin(ang)), w = Math.abs(Math.cos(ang));
      var kind = h < Math.sin(SNAP) ? 'H' : w < Math.sin(SNAP) ? 'V' : 'D';
      E.push({ kind: kind, a: a, b: b, c: kind === 'H' ? (a.y + b.y) / 2 : kind === 'V' ? (a.x + b.x) / 2 : 0 });
    }
    // 같은 방향(H-H, V-V)이 이어지면 한 변으로 합친다
    for (var m = 0; m < E.length && E.length > 3; m++) {
      var e1 = E[m], e2 = E[(m + 1) % E.length];
      if (e1.kind !== 'D' && e1.kind === e2.kind) { e1.b = e2.b; e1.c = (e1.c + e2.c) / 2; E.splice((m + 1) % E.length, 1); m--; }
    }
    function line(e) { return e.kind === 'H' ? { p: { x: 0, y: e.c }, d: { x: 1, y: 0 } } : e.kind === 'V' ? { p: { x: e.c, y: 0 }, d: { x: 0, y: 1 } } : { p: e.a, d: { x: e.b.x - e.a.x, y: e.b.y - e.a.y } }; }
    return E.map(function (e, i) {
      var pe = E[(i - 1 + E.length) % E.length], L1 = line(pe), L2 = line(e), den = L1.d.x * L2.d.y - L1.d.y * L2.d.x;
      if (Math.abs(den) < 1e-9) return e.a;
      var t = ((L2.p.x - L1.p.x) * L2.d.y - (L2.p.y - L1.p.y) * L2.d.x) / den;
      return { x: L1.p.x + L1.d.x * t, y: L1.p.y + L1.d.y * t };
    });
  }
  function tidyArea(px, D) {
    var pts = px.filter(function (p, i) { return !i || Math.hypot(p.x - px[i - 1].x, p.y - px[i - 1].y) > 0.5; });
    if (pts.length < 3) return { P: pts, kind: 'raw' };
    pts = closeLoop(pts);
    var bx = Math.max.apply(null, pts.map(function (p) { return p.x; })) - Math.min.apply(null, pts.map(function (p) { return p.x; }));
    var by = Math.max.apply(null, pts.map(function (p) { return p.y; })) - Math.min.apply(null, pts.map(function (p) { return p.y; }));
    var diag = Math.hypot(bx, by), Q = simplifyClosed(pts, diag * 0.06), tq = turns(Q);
    var st = polyStats(pts), circ = st.per ? 4 * Math.PI * st.A / (st.per * st.per) : 0;
    // 원래 선에서 잰 '그 자리의 꺾임': 앞뒤로 둘레의 2.5% 떨어진 점 방향 차이 → 뾰족한 모서리만 크게 나온다 (타원 끝은 작음)
    var n = pts.length, cum = [0];
    for (var i = 1; i <= n; i++) cum.push(cum[i - 1] + Math.hypot(pts[i % n].x - pts[i - 1].x, pts[i % n].y - pts[i - 1].y));
    var per = cum[n], arm = per * 0.025;
    function at(s) { s = ((s % per) + per) % per; var k = 0; while (cum[k + 1] < s) k++; var a = pts[k], b = pts[(k + 1) % n], L = cum[k + 1] - cum[k], t = L ? (s - cum[k]) / L : 0; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }
    function localTurn(s) { var p = at(s), a = at(s - arm), b = at(s + arm); var t = Math.atan2(b.y - p.y, b.x - p.x) - Math.atan2(p.y - a.y, p.x - a.x); while (t > Math.PI) t -= 2 * Math.PI; while (t < -Math.PI) t += 2 * Math.PI; return Math.abs(t) * 180 / Math.PI; }
    function sOf(q) { var bi = 0, bd = Infinity; for (var k = 0; k < n; k++) { var dd = Math.hypot(pts[k].x - q.x, pts[k].y - q.y); if (dd < bd) { bd = dd; bi = k; } } return cum[bi]; }
    var corners = Q.filter(function (q, k) { return tq[k] >= 35; }), sharp = corners.filter(function (q) { return localTurn(sOf(q)) >= 50; }).length;
    if (Q.length >= 3 && Q.length <= 8 && corners.length >= 3 && sharp >= corners.length - 1) { // 각진 모양: 큰 꺾임이 모두(하나 빼고) 뾰족
      var S2 = squareUp(Q);
      if (S2.length >= 3 && polyStats(S2).A > st.A * 0.5) return { P: S2, kind: 'square' };
    }
    var maxLocal = 0; for (var s = 0; s < per; s += per / 60) maxLocal = Math.max(maxLocal, localTurn(s));
    var hull = polyStats(convexHull(pts)).A;
    if (maxLocal < 45 && circ > 0.55 && hull && st.A / hull > 0.92) return { P: smoothClosed(pts, D), kind: 'round' }; // 둥근 모양: 뾰족한 데 없고 볼록
    var R = simplify(pts, D * 0.12);
    if (R.length > 3 && Math.hypot(R[0].x - R[R.length - 1].x, R[0].y - R[R.length - 1].y) < D * 0.3) R.pop(); // 끝점이 시작점과 거의 같으면 하나로
    return { P: R, kind: 'raw' };
  }
  function areaFromStroke(v, ratioPts) {
    var D = v.D || markD(v), px = ratioPts.map(function (q) { return { x: clamp01(q.x) * v.W, y: clamp01(q.y) * v.H }; });
    var td = tidyArea(px, D), P = td.P.map(function (p) { return { x: Math.max(0, Math.min(v.W, p.x)), y: Math.max(0, Math.min(v.H, p.y)) }; });
    if (P.length < 3) return null;
    var A = 0, cx = 0, cy = 0;
    for (var i = 0; i < P.length; i++) { var a = P[i], b = P[(i + 1) % P.length], cr = a.x * b.y - b.x * a.y; A += cr; cx += (a.x + b.x) * cr; cy += (a.y + b.y) * cr; }
    A /= 2;
    var bw = Math.max.apply(null, P.map(function (p) { return p.x; })) - Math.min.apply(null, P.map(function (p) { return p.x; }));
    var bh = Math.max.apply(null, P.map(function (p) { return p.y; })) - Math.min.apply(null, P.map(function (p) { return p.y; }));
    if (Math.abs(A) < (D * 0.5) * (D * 0.5) || bw < D * 0.5 || bh < D * 0.5) return null;
    cx /= 6 * A; cy /= 6 * A;
    if (!inPoly(P, cx, cy)) { // ㄷ자 등 무게중심이 밖이면: 그 높이에서 가장 넓은 안쪽 구간의 가운데
      var xs = [];
      for (i = 0; i < P.length; i++) { var p1 = P[i], p2 = P[(i + 1) % P.length]; if ((p1.y > cy) !== (p2.y > cy)) xs.push(p1.x + (p2.x - p1.x) * (cy - p1.y) / (p2.y - p1.y)); }
      xs.sort(function (m, q) { return m - q; });
      var best = -1; for (i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > best) { best = xs[i + 1] - xs[i]; cx = (xs[i] + xs[i + 1]) / 2; }
    }
    return { area: P.map(function (p) { return [round4(p.x / v.W), round4(p.y / v.H)]; }), x: round4(cx / v.W), y: round4(cy / v.H), kind: td.kind };
  }
  /* 선 자동 보정: 손으로 그은 선 → 꺾인 곳만 남긴 곧은 선
     1) 손떨림(화면에서 5~14px)은 버리고 크게 꺾인 곳만 꼭짓점으로  2) 시작·끝의 짧은 갈고리, 둥글게 돌린 모서리, 거의 안 꺾인 꼭짓점 정리
     3) 가로·세로에 가까운(20° 안) 토막은 딱 가로·세로로. 비스듬한 토막은 그 기울기 그대로 */
  function tidyLine(px, z) {
    var pts = px.filter(function (p, i) { return !i || Math.hypot(p.x - px[i - 1].x, p.y - px[i - 1].y) > 1e-6; }), len = 0, i;
    if (pts.length < 2) return pts;
    for (i = 1; i < pts.length; i++) len += dist2(pts[i], pts[i - 1]);
    var tol = Math.max(5, Math.min(14, len * z * 0.05)) / z, Q = simplify(pts, tol);
    function cross(a, b, c, d) { // 직선 ab 와 cd 의 교점
      var rx = b.x - a.x, ry = b.y - a.y, sx = d.x - c.x, sy = d.y - c.y, den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-9 * (Math.hypot(rx, ry) * Math.hypot(sx, sy) || 1)) return null;
      var t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den; return { x: a.x + rx * t, y: a.y + ry * t };
    }
    var small = Math.max(tol * 1.5, len * 0.07);
    if (Q.length > 2 && dist2(Q[0], Q[1]) < small) Q.shift();
    if (Q.length > 2 && dist2(Q[Q.length - 1], Q[Q.length - 2]) < small) Q.pop();
    for (i = 1; i + 2 < Q.length; i++) { // 둥글게 돌린 모서리(짧은 토막) → 모서리 하나
      var sl = dist2(Q[i], Q[i + 1]); if (sl >= small) continue;
      var mid = { x: (Q[i].x + Q[i + 1].x) / 2, y: (Q[i].y + Q[i + 1].y) / 2 }, c = cross(Q[i - 1], Q[i], Q[i + 1], Q[i + 2]);
      Q.splice(i, 2, c && dist2(c, mid) < sl * 2 ? c : mid); i--;
    }
    function ang(a, b) { return Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI; }
    function turn(k) { var t = Math.abs(ang(Q[k], Q[k + 1]) - ang(Q[k - 1], Q[k])) % 360; return t > 180 ? 360 - t : t; }
    for (i = 1; i + 1 < Q.length; i++) if (turn(i) < 15) { Q.splice(i, 1); i = 0; }
    function segs() {
      return Q.slice(1).map(function (b, k) {
        var a = Q[k], g = Math.abs(ang(a, b)), dev = Math.min(g, 180 - g, Math.abs(g - 90)), kind = dev >= 20 || Q[k].free ? 'D' : Math.abs(g - 90) < 20 ? 'V' : 'H';
        return kind === 'H' ? { k: kind, d: dev, a: { x: a.x, y: (a.y + b.y) / 2 }, b: { x: b.x, y: (a.y + b.y) / 2 } } : kind === 'V' ? { k: kind, d: dev, a: { x: (a.x + b.x) / 2, y: a.y }, b: { x: (a.x + b.x) / 2, y: b.y } } : { k: kind, d: dev, a: a, b: b };
      });
    }
    var E = segs();
    for (i = 0; i + 1 < E.length; i++) if (E[i].k !== 'D' && E[i].k === E[i + 1].k) { // 같은 방향이 이어짐: 거의 곧으면 한 토막으로, 뚜렷이 꺾였으면 더 기운 쪽은 그 기울기 그대로
      if (turn(i + 1) < 20) Q.splice(i + 1, 1); else Q[E[i].d > E[i + 1].d ? i : i + 1].free = true;
      E = segs(); i = -1;
    }
    var R = [E[0].a];
    for (i = 1; i < E.length; i++) {
      var x = cross(E[i - 1].a, E[i - 1].b, E[i].a, E[i].b);
      if (!x || dist2(x, Q[i]) > Math.max(small, Math.min(dist2(Q[i - 1], Q[i]), dist2(Q[i], Q[i + 1])) * 0.5)) { R.push(E[i - 1].b); if (dist2(E[i - 1].b, E[i].a) > 0.5) R.push(E[i].a); } // 교점이 너무 멀면 짧게 잇는다
      else R.push(x);
    }
    R.push(E[E.length - 1].b);
    return R;
  }
  // 그은 선 → { line, x, y } (비율) 또는 null(너무 짧음)
  function lineFromStroke(v, ratioPts) {
    var D = v.D || markD(v), z = v.z || 1, P = tidyLine(ratioPts.map(function (q) { return { x: clamp01(q.x) * v.W, y: clamp01(q.y) * v.H }; }), z)
      .map(function (p) { return { x: Math.max(0, Math.min(v.W, p.x)), y: Math.max(0, Math.min(v.H, p.y)) }; });
    var len = 0, i; for (i = 1; i < P.length; i++) len += dist2(P[i], P[i - 1]);
    if (P.length < 2 || len < D * 0.3) return null;
    var half = len / 2, m = P[0];
    for (i = 1; i < P.length; i++) { var L = dist2(P[i], P[i - 1]); if (half <= L) { m = { x: P[i - 1].x + (P[i].x - P[i - 1].x) * half / L, y: P[i - 1].y + (P[i].y - P[i - 1].y) * half / L }; break; } half -= L; }
    function r5(n) { return Math.round(n * 1e5) / 1e5; } // 가로·세로가 반올림으로 어긋나지 않게 네 자리보다 촘촘히
    return { line: P.map(function (p) { return [r5(p.x / v.W), r5(p.y / v.H)]; }), x: r5(m.x / v.W), y: r5(m.y / v.H) };
  }
  // 선 번호 원 기본 자리: 선 가운데에서 선과 직각 쪽. 자기 선·다른 번호 원·도면 밖과 겹치지 않는 가까운 자리
  function lineOff(v, r, id) {
    var D = layoutU(v), P = r.line.map(function (q) { return { x: q[0] * v.W / D, y: q[1] * v.H / D }; }), items = layoutItems(v, { id: id || null, x: r.x, y: r.y }), me = items[items.length - 1];
    var dir = { x: 1, y: 0 }, bd = Infinity, best = null, bc = Infinity;
    function near(p, a, b) { var ex = b.x - a.x, ey = b.y - a.y, L2 = ex * ex + ey * ey, t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * ex + (p.y - a.y) * ey) / L2)) : 0; return Math.hypot(p.x - a.x - ex * t, p.y - a.y - ey * t); }
    for (var i = 1; i < P.length; i++) { var dd = near(me.p, P[i - 1], P[i]), L = dist2(P[i], P[i - 1]); if (L && dd < bd - 1e-6) { bd = dd; dir = { x: (P[i].x - P[i - 1].x) / L, y: (P[i].y - P[i - 1].y) / L }; } }
    var n = { x: dir.y, y: -dir.x }; if (n.x > 0.01 || (Math.abs(n.x) <= 0.01 && n.y > 0)) n = { x: -n.x, y: -n.y }; // 왼쪽(가로선은 위쪽)부터
    [0.85, 1.05, 1.6, 2.4].forEach(function (R, ri) {
      [0, 180, 35, -35, 145, -145].forEach(function (a, ai) {
        var t = a * Math.PI / 180, o = { x: (n.x * Math.cos(t) - n.y * Math.sin(t)) * R, y: (n.x * Math.sin(t) + n.y * Math.cos(t)) * R }, c = { x: me.p.x + o.x, y: me.p.y + o.y }, cost = costAt(v, items, me, o) + (ri * 6 + ai) * 1e-3;
        for (var k = 1; k < P.length; k++) cost += Math.max(0, LB_RAD + 0.2 - near(c, P[k - 1], P[k]));
        if (cost < bc) { bc = cost; best = o; }
      });
    });
    return round2o(best);
  }
  // 범위 번호 원 기본 자리: 범위 왼쪽 바깥(안 되면 오른쪽·위·아래), 기준점 높이. D 단위 오프셋
  function areaOff(v, r) {
    var D = v.D || markD(v), g = areaGeom({ area: r.area, x: r.x, y: r.y }, v.W, v.H, D), ax = r.x * v.W, ay = r.y * v.H, m = LB_RAD + 0.45;
    var c = [{ x: (g.box.x0 - ax) / D - m, y: 0 }, { x: (g.box.x1 - ax) / D + m, y: 0 }, { x: 0, y: (g.box.y0 - ay) / D - m }, { x: 0, y: (g.box.y1 - ay) / D + m }];
    // 비스듬한 범위: 네모 바깥이 아니라 기준점 높이의 테두리 바로 옆에 (번호가 멀리 떨어지지 않게). 테두리를 가리면 원래 자리
    var e = [Math.PI, 0, -Math.PI / 2, Math.PI / 2].map(function (a, k) { var s = g.exit(a, Infinity) / D + m; return k === 0 ? { x: -s, y: 0 } : k === 1 ? { x: s, y: 0 } : k === 2 ? { x: 0, y: -s } : { x: 0, y: s }; });
    function clear(o) { return g.cloud.every(function (q) { return Math.hypot(q.x - ax - o.x * D, q.y - ay - o.y * D) > (LB_RAD + 0.08) * D; }); }
    c = c.map(function (o, k) { for (var s = 0; s <= 1; s += 0.1) { var q = { x: e[k].x + (o.x - e[k].x) * s, y: e[k].y + (o.y - e[k].y) * s }; if (clear(q)) return q; } return o; });
    for (var i = 0; i < c.length; i++) {
      var px = ax + c[i].x * D, py = ay + c[i].y * D;
      if (px > LB_RAD * D && py > LB_RAD * D && px < v.W - LB_RAD * D && py < v.H - LB_RAD * D) return round2o(c[i]);
    }
    return round2o(c[0]);
  }

  /* 위치도 내보내기(18.21.0): 화면 마커(drawMarkers)와 같은 모양·크기로 캔버스에 그린다.
     ctx: 도면 그림 크기(W×H) 캔버스, frame: 도곽 비율(없으면 그림 전체) */
  function drawMarksOn(ctx, W, H, frame, rows) {
    var D = markD({ W: W, H: H, frame: frame }), geo = {}, T = ties(rows);
    // 1) 모든 범위(구름선·빗금)를 먼저 → 2) 점·지시선·번호 원을 그 위에 (점 > 범위 > 도면)
    areaFirst(rows).forEach(function (d) { if (hasXY(d) && hasShape(d)) geo[d.id] = drawAreaOn(ctx, d, W, H, D, DM.markColor(d)); });
    areaFirst(rows).forEach(function (d) {
      if (!hasXY(d)) return;
      var t = T[d.id], c = DM.markColor(d), px = d.x * W, py = d.y * H, off = t ? t.off : labelOff(d), len = Math.hypot(off.x, off.y), a = Math.atan2(off.y, off.x);
      var ar = geo[d.id] || null, r0 = ar ? ar.exit(a, (len - LB_RAD) * D) / D : DOT_RAD;
      var gap = len - LB_RAD - r0;
      ctx.save();
      if (t && t.slot) { /* 이어진 번호 원: 지시선은 점에 가장 가까운 것만 */ }
      else if (ar ? gap >= 0.05 && !shapeNear(ar, px + off.x * D, py + off.y * D, D) : gap >= GAP + 0.12) { // 지시선: 점(범위) 가장자리 → 번호 원 가장자리
        ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, D * 0.045); ctx.lineCap = 'butt';
        ctx.beginPath();
        ctx.moveTo(px + Math.cos(a) * r0 * D, py + Math.sin(a) * r0 * D);
        ctx.lineTo(px + Math.cos(a) * (r0 + gap) * D, py + Math.sin(a) * (r0 + gap) * D);
        ctx.stroke();
      }
      ctx.fillStyle = c;
      if (!ar && !(t && t.base !== d)) { ctx.beginPath(); ctx.arc(px, py, DOT_RAD * D, 0, Math.PI * 2); ctx.fill(); }
      var bw = Math.max(1, D * 0.055), cx = px + off.x * D, cy = py + off.y * D;
      ctx.strokeStyle = c; ctx.lineWidth = bw;
      ctx.beginPath(); ctx.arc(cx, cy, D / 2 - bw / 2, 0, Math.PI * 2); ctx.stroke();
      ctx.font = '500 ' + (D * 0.55) + 'px "Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(d.no), cx, cy + D * 0.02);
      ctx.restore();
    });
  }

  /* ---------- 제스처 ---------- */
  function bindGestures(v) {
    var el = v.el;
    el.addEventListener('pointerdown', function (e) {
      if (!v.ready) return;
      if (e.target.closest && e.target.closest('.zoom-ctl, .plan-ov')) return; // 확대 버튼·안내 띠는 도면 조작에서 제외
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* 이미 끝난 포인터 등: 캡처 없이 진행 */ }
      v.ptrs[e.pointerId] = { x: cX(e), y: cY(e) };
      var ids = Object.keys(v.ptrs);
      // 옆 입력창이 떠 있으면 도면은 이동·확대만 (마킹 추가·옮기기·편집은 창을 닫은 뒤)
      if (ids.length === 1 && ui.sideOpen()) { v.gesture = { type: 'one', sx: cX(e), sy: cY(e), lx: cX(e), ly: cY(e), moved: false, lock: true, tx0: v.tx, ty0: v.ty }; return; }
      if (ids.length === 1 && (pathMode || areaMode)) { // 경로 재정렬·범위 그리기: 선 긋기 시작 (마커 위에서 시작해도 선)
        var r0 = rectOf(el);
        v.gesture = { type: 'path', area: !!areaMode, pts: [toRatio(v, cX(e), cY(e))], scr: [{ x: cX(e) - r0.left, y: cY(e) - r0.top }], len: 0 };
        v.svg.classList.toggle('area', !!areaMode);
        drawPath(v, v.gesture.scr);
        return;
      }
      var vwHit = e.target.closest && e.target.closest('.vw:not(.pv), .rl');
      if (ids.length === 1 && viewMode && !vwHit) { // 전경 표시: 누른 곳 = 선 자리, 끄는 방향 = 찍는 방향
        v.gesture = { type: 'view', sx: cX(e), sy: cY(e), p0: toRatio(v, cX(e), cY(e)), moved: false, a: -90 };
        return;
      }
      if (ids.length === 1) {
        var mk = e.target.closest && e.target.closest('.mk'), lb = e.target.closest && e.target.closest('.mk-lb');
        if (vwHit) { mk = null; lb = null; }
        v.gesture = { type: 'one', sx: cX(e), sy: cY(e), lx: cX(e), ly: cY(e), moved: false, mk: mk, lb: lb, tx0: v.tx, ty0: v.ty, cv: e.target.closest && e.target.closest('.cv'), vw: vwHit };
        if (mk) v.gesture.tie = ties(S.defects.filter(function (d) { return d.floor === S.project.activeFloor; }))[mk.getAttribute('data-id')] || null; // 같은 자리 마킹: 함께 움직인다
        if (lb) { // 번호 원: 손가락이 원 안의 어디를 잡았는지 기억 (끌 때 튀지 않게, D 단위)
          var a = rectOf(mk), off = curOff(lb), u = unitPx(v);
          v.gesture.grab = { x: (cX(e) - a.left) / u - off.x, y: (cY(e) - a.top) / u - off.y };
        } else if (mk) { // 점·범위 테두리: 잡은 곳과 기준점의 차이 (범위는 테두리를 잡아도 튀지 않게)
          var q0 = toRatio(v, cX(e), cY(e));
          v.gesture.mgrab = { x: q0.x - parseFloat(mk.style.left) / 100, y: q0.y - parseFloat(mk.style.top) / 100 };
        }
      } else if (ids.length === 2) {
        var a = v.ptrs[ids[0]], b = v.ptrs[ids[1]];
        if (v.gesture && v.gesture.mk && v.gesture.moved) resetMarker(v.gesture.mk);
        if (v.gesture && v.gesture.type === 'path') clearPath(v); // 두 손가락이면 긋던 선은 버리고 확대/이동
        if (v.gesture && (v.gesture.type === 'view' || v.gesture.vw)) DM.views.draw(v); // 끌던 전경 미리보기 지우기
        v.gesture = { type: 'pinch', d0: dist(a, b), z0: v.z, moved: true };
      }
    });
    el.addEventListener('pointermove', function (e) {
      if (!v.ptrs[e.pointerId]) return;
      v.ptrs[e.pointerId] = { x: cX(e), y: cY(e) };
      var g = v.gesture; if (!g) return;
      var r = rectOf(el);
      if (g.type === 'pinch') {
        var ids = Object.keys(v.ptrs); if (ids.length < 2) return;
        var a = v.ptrs[ids[0]], b = v.ptrs[ids[1]];
        zoomAt(v, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, g.z0 * dist(a, b) / g.d0);
        g.z0 = v.z; g.d0 = dist(a, b);
        return;
      }
      if (g.type === 'path') {
        var last = g.scr[g.scr.length - 1], sp = { x: cX(e) - r.left, y: cY(e) - r.top }, step = Math.hypot(sp.x - last.x, sp.y - last.y);
        if (step < 3) return;
        g.len += step; g.scr.push(sp); g.pts.push(toRatio(v, cX(e), cY(e)));
        drawPath(v, g.scr);
        return;
      }
      if (g.type === 'view') {
        if (!g.moved && Math.hypot(cX(e) - g.sx, cY(e) - g.sy) > (e.pointerType === 'touch' ? TAP_SLOP_TOUCH : TAP_SLOP)) g.moved = true;
        if (!g.moved) return;
        g.a = viewAngle(v, g.p0, toRatio(v, cX(e), cY(e)));
        DM.views.draw(v, { id: '_pv', x: g.p0.x, y: g.p0.y, a: g.a });
        return;
      }
      if (g.type !== 'one') return;
      // 손가락은 누르는 동안 조금 흔들리므로 터치는 허용 거리를 넓게 (누르기가 끌기로 바뀌지 않게)
      if (!g.moved && Math.hypot(cX(e) - g.sx, cY(e) - g.sy) > (e.pointerType === 'touch' ? TAP_SLOP_TOUCH : TAP_SLOP)) g.moved = true;
      if (!g.moved) return;
      if (g.vw) { // 전경 화살표 옮기기 (미리보기)
        var qv = toRatio(v, cX(e), cY(e));
        g.vw.style.left = (clamp01(qv.x) * 100) + '%'; g.vw.style.top = (clamp01(qv.y) * 100) + '%';
      } else if (g.lb) { // 번호 원만 끌기 (점은 그대로)
        var a = rectOf(g.mk), u = unitPx(v);
        var no = { x: (cX(e) - a.left) / u - g.grab.x, y: (cY(e) - a.top) / u - g.grab.y };
        if (g.tie) g.tie.list.forEach(function (d) { // 이어진 번호 원은 통째로
          var m2 = v.marks.querySelector('.mk[data-id="' + d.id + '"]'), w = g.tie.list.indexOf(d), n2 = g.tie.list.length, s2 = g.tie.dir < 0 ? n2 - 1 - w : w;
          if (m2) { placeLabel(m2.querySelector('.mk-lb'), { x: no.x + g.tie.dir * (s2 - g.tie.slot) * CHAIN, y: no.y }); m2.classList.add('drag'); }
        });
        else placeLabel(g.lb, no);
        g.mk.classList.add('drag');
      } else if (g.mk) { // 마커(점) 끌기: 점과 번호 원이 함께 이동 (미리보기)
        var q = toRatio(v, cX(e), cY(e));
        if (g.mgrab) q = { x: q.x - g.mgrab.x, y: q.y - g.mgrab.y };
        (g.tie ? g.tie.list.map(function (d) { return v.marks.querySelector('.mk[data-id="' + d.id + '"]'); }).filter(Boolean) : [g.mk]).forEach(function (m) {
          m.style.left = (clamp01(q.x) * 100) + '%'; m.style.top = (clamp01(q.y) * 100) + '%'; m.classList.add('drag');
        });
      } else {
        v.tx += cX(e) - g.lx; v.ty += cY(e) - g.ly; apply(v);
      }
      g.lx = cX(e); g.ly = cY(e);
    });
    function end(e) {
      if (!v.ptrs[e.pointerId]) return;
      delete v.ptrs[e.pointerId];
      var g = v.gesture, left = Object.keys(v.ptrs).length;
      if (g && g.type === 'pinch') { if (!left) v.gesture = null; else v.gesture = { type: 'idle' }; return; }
      if (g && g.type === 'path') {
        v.gesture = null;
        if (e.type === 'pointercancel') { clearPath(v); return; }
        if (g.area) finishArea(v, g.pts, g.len); else finishPath(v, g.pts, g.len);
        return;
      }
      if (g && g.type === 'view') {
        v.gesture = null;
        if (e.type === 'pointercancel') { DM.views.draw(v); return; }
        var p0 = g.p0;
        if (p0.x < 0 || p0.x > 1 || p0.y < 0 || p0.y > 1) { DM.views.draw(v); return; } // 도면 밖
        var vf = S.project.activeFloor;
        ui.guard(function () { return DM.views.add(vf, p0.x, p0.y, g.a).then(function (w) { DM.views.open(w.id, true); }); })();
        return;
      }
      if (!g || g.type !== 'one') { if (!left) v.gesture = null; return; }
      v.gesture = null;
      if (e.type === 'pointercancel') { if (g.mk) resetMarker(g.mk); if (g.vw) DM.views.draw(v); return; }
      var q = toRatio(v, cX(e), cY(e));
      if (g.vw && g.vw.classList.contains('rl')) { // 난간 높이: 끌면 이동, 누르면 편집창
        var rid = g.vw.getAttribute('data-id'), rfl = S.project.activeFloor;
        if (g.moved) ui.guard(function () { return DM.rails.update(rfl, rid, { x: round4(clamp01(q.x)), y: round4(clamp01(q.y)) }); })();
        else if (!pathMode && !coverMode) DM.rails.open(rid);
        return;
      }
      if (g.vw) { // 전경: 끌면 이동, 누르면 편집창
        var vid = g.vw.getAttribute('data-id'), vfl = S.project.activeFloor;
        if (g.moved) ui.guard(function () { return DM.views.update(vfl, vid, { x: round4(clamp01(q.x)), y: round4(clamp01(q.y)) }); })();
        else if (!pathMode && !coverMode) DM.views.open(vid);
        return;
      }
      if (g.lb && g.moved) { // 번호 원 위치 저장 (점 기준, D 단위). 직접 옮긴 것은 이후 자동 조정 안 함
        var o = round2o(curOff(g.lb));
        if (g.tie) {
          o = round2o(chainBase(g.tie, g.mk.getAttribute('data-id'), o));
          ui.guard(function () { return S.updateDefects(g.tie.list.map(function (d) { return { id: d.id, patch: { lox: o.x, loy: o.y, loManual: true } }; })); })();
          return;
        }
        ui.guard(function () { return S.updateDefect(g.mk.getAttribute('data-id'), { lox: o.x, loy: o.y, loManual: true }); })();
        return;
      }
      if (g.mk && g.moved) { // 마커 이동 저장 (번호 원을 직접 옮긴 적이 없으면 새 자리에서 자동 배치)
        if (g.mgrab) q = { x: q.x - g.mgrab.x, y: q.y - g.mgrab.y };
        var mid = g.mk.getAttribute('data-id'), md = S.defects.find(function (d) { return d.id === mid; });
        var mp = { x: round4(clamp01(q.x)), y: round4(clamp01(q.y)) }, mar = hasShape(md);
        if (mar) { // 범위 마킹: 범위째 옮기고, 번호 원은 범위에 대한 자리 그대로
          var ddx = mp.x - md.x, ddy = mp.y - md.y;
          if (hasLine(md)) { // 선: 도면 밖으로 나가면 찌그러지지 않게 통째로 멈춘다
            var lxs = md.line.map(function (k) { return k[0]; }), lys = md.line.map(function (k) { return k[1]; }), r5 = function (n) { return Math.round(n * 1e5) / 1e5; };
            ddx = Math.max(-Math.min.apply(null, lxs), Math.min(1 - Math.max.apply(null, lxs), ddx)); ddy = Math.max(-Math.min.apply(null, lys), Math.min(1 - Math.max.apply(null, lys), ddy));
            mp.x = r5(md.x + ddx); mp.y = r5(md.y + ddy); mp.line = md.line.map(function (k) { return [r5(k[0] + ddx), r5(k[1] + ddy)]; });
          } else mp.area = md.area.map(function (k) { return [round4(clamp01(k[0] + ddx)), round4(clamp01(k[1] + ddy))]; });
        }
        if (g.tie) { // 점 하나에 이어진 마킹은 함께 옮긴다
          var tb = g.tie.base, tids = g.tie.list.map(function (d) { return d.id; });
          var tl = autoLayout(v, { id: tb.id, ids: tids, n: tids.length, x: mp.x, y: mp.y, fixedOff: tb.loManual ? labelOff(tb) : null });
          if (!tb.loManual) { mp.lox = tl.off.x; mp.loy = tl.off.y; }
          ui.guard(function () { return S.updateDefects(tids.map(function (k) { return { id: k, patch: Object.assign({}, mp) }; }).concat(tl.others)); })();
          return;
        }
        var ml = autoLayout(v, { id: mid, x: mp.x, y: mp.y, fixedOff: md && (md.loManual || mar) ? labelOff(md) : null });
        if (md && !md.loManual && !mar) { mp.lox = ml.off.x; mp.loy = ml.off.y; }
        ui.guard(function () { return S.updateDefects([{ id: mid, patch: mp }].concat(ml.others)); })();
        return;
      }
      if (g.moved) return;
      if (g.lock) { ui.lockedTap(); return; }
      if (calibMode) { if (!calibMode.busy && q.x >= 0 && q.x <= 1 && q.y >= 0 && q.y <= 1) calibTap(q); return; }
      if (coverMode) { // 덮개 표시: 첫 모서리가 없을 때 그린 덮개를 누르면 지우기, 아니면 모서리 찍기
        if (!coverMode.first && g.cv) { openCover(g.cv.getAttribute('data-id')); return; }
        coverTap(v, { x: clamp01(q.x), y: clamp01(q.y) });
        return;
      }
      if (g.mk && !addMode && !placing) { DM.openDefectEditor(g.mk.getAttribute('data-id')); return; }
      if (g.cv && !addMode && !placing) { openCover(g.cv.getAttribute('data-id')); return; }
      if (q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1) return; // 도면 밖
      if (railMode) {
        var rf = S.project.activeFloor; cancelRail(true);
        ui.guard(function () { return DM.rails.add(rf, q.x, q.y).then(function (r) { rerender(); DM.rails.open(r.id, true); }); })();
        return;
      }
      if (placing) {
        var id = placing.id, pp = { x: round4(q.x), y: round4(q.y) }, pd = S.defects.find(function (d) { return d.id === id; }), pt = dotAt(v, q, e.pointerType === 'touch', id);
        cancelPlacing();
        pp.tie = !!pt; if (pt) { pp.x = pt.x; pp.y = pt.y; pp.loManual = false; }
        var pl = autoLayout(v, { id: id, x: pp.x, y: pp.y, tie: !!pt });
        if (pd && (pt || !pd.loManual)) { pp.lox = pl.off.x; pp.loy = pl.off.y; }
        ui.guard(function () { return S.updateDefects([{ id: id, patch: pp }].concat(pl.others)); })();
        return;
      }
      if (addMode) {
        var np = { x: round4(q.x), y: round4(q.y) }, at = dotAt(v, q, e.pointerType === 'touch', null);
        if (at) { np.x = at.x; np.y = at.y; np.tie = true; } // 이미 찍힌 점 위: 점은 하나, 번호 원만 잇는다
        var nl = autoLayout(v, { id: null, x: np.x, y: np.y, tie: !!at });
        np.lox = nl.off.x; np.loy = nl.off.y; np.markColor = S.project.settings.newMarkColor || '';
        ui.guard(function () { return S.addDefect(np, nl.others).then(function (d) { if (at) ui.toast('No.' + at.no + ' 과 같은 자리에 이어 붙였습니다.', 2500); DM.quickDefect(d.id); }); })();
      }
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', function (e) {
      if (!v.ready) return;
      e.preventDefault();
      var r = rectOf(el);
      zoomAt(v, cX(e) - r.left, cY(e) - r.top, v.z * Math.pow(1.0015, -e.deltaY));
    }, { passive: false });
  }
  function curOff(lb) { return { x: parseFloat(lb.dataset.ox), y: parseFloat(lb.dataset.oy) }; }
  function resetMarker(mk) { mk.classList.remove('drag'); if (V) { drawMarkers(V, S.defects.filter(function (d) { return d.floor === S.project.activeFloor; })); drawCovers(V); DM.views.draw(V); if (DM.rails) DM.rails.draw(V); drawLayers(V); } }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y) || 1; }
  function clamp01(n) { return Math.max(0, Math.min(1, n)); }
  function round4(n) { return Math.round(n * 10000) / 10000; }

  /* ---------- 덮개 위치 (외부 환기구 등의 덮개) ----------
     CAD 위치도처럼 빨간 빗금 사각형으로 표시한다(작은 정사각형, 벽을 따라 긴 띠 등). 결함 번호·결함표와는 따로 저장
     (project.plans[층].covers = [{id, x, y, w, h}], 도면 대비 0~1 비율). [덮개 표시]를 켜고 두 모서리를 차례로 누르면 생긴다.
     색: 도면 범례에 '덮개' 가 들어간 항목이 있으면 그 색, 없으면 빨강. 선 굵기·빗금 간격은 번호 원 지름(D) 기준이라 도면과 함께 커진다. */
  var COVER_LABEL = '외부 환기구 등의 덮개', COVER_MIN = 0.12, COVER_SQ = 0.6; // D 단위: 최소 두께, 같은 곳 두 번 = 정사각형 한 변
  function coverColor() {
    var l = ((S.project && S.project.settings.planLegend) || []).find(function (x) { return /덮개/.test(x.label || ''); });
    return l ? l.hex : '#FF0000';
  }
  function coversOf(floor) { var p = S.project.plans && S.project.plans[floor]; return (p && p.covers) || []; }
  function drawCovers(v) {
    var old = v.marks.querySelector('.cv-layer'); if (old) old.remove();
    var list = coversOf(S.project.activeFloor), c = coverColor();
    if (!list.length && !(coverMode && coverMode.first)) return;
    var layer = h('div', { class: 'cv-layer', style: { color: c } }, list.map(function (cv) {
      return h('div', { class: 'cv', 'data-id': cv.id, title: COVER_LABEL,
        style: { left: (cv.x * 100) + '%', top: (cv.y * 100) + '%', width: (cv.w * 100) + '%', height: (cv.h * 100) + '%' } });
    }));
    if (coverMode && coverMode.first) layer.appendChild(h('div', { class: 'cv-pt', style: { left: (coverMode.first.x * 100) + '%', top: (coverMode.first.y * 100) + '%' } }));
    v.marks.insertBefore(layer, v.marks.firstChild); // 결함 마커 아래에
  }
  function coverTap(v, q) {
    if (!coverMode.first) { coverMode.first = q; rerender(); return; }
    var a = coverMode.first, D = v.D || markD(v), minX = COVER_MIN * D / v.W, minY = COVER_MIN * D / v.H, r;
    coverMode.first = null;
    if (Math.hypot((q.x - a.x) * v.W, (q.y - a.y) * v.H) < D * 0.3) { // 같은 곳 두 번: 작은 정사각형
      var sw = COVER_SQ * D / v.W, shh = COVER_SQ * D / v.H;
      r = { x: (a.x + q.x) / 2 - sw / 2, y: (a.y + q.y) / 2 - shh / 2, w: sw, h: shh };
    } else {
      r = { x: Math.min(a.x, q.x), y: Math.min(a.y, q.y), w: Math.abs(q.x - a.x), h: Math.abs(q.y - a.y) };
      if (r.w < minX) { r.x -= (minX - r.w) / 2; r.w = minX; } // 벽 따라 긴 띠: 너무 얇으면 최소 두께
      if (r.h < minY) { r.y -= (minY - r.h) / 2; r.h = minY; }
    }
    var cv = { id: 'cv' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), x: round4(clamp01(r.x)), y: round4(clamp01(r.y)), w: round4(r.w), h: round4(r.h) };
    var floor = S.project.activeFloor;
    ui.guard(function () { return S.setCovers(floor, coversOf(floor).concat([cv])).then(function () { ui.toast('덮개를 표시했습니다. (실행 취소 가능)'); }); })();
  }
  function openCover(id) {
    var floor = S.project.activeFloor, list = coversOf(floor), i = list.findIndex(function (c) { return c.id === id; });
    if (i < 0) return;
    var s = ui.sheet('덮개 위치', h('p', null, COVER_LABEL + ' 표시입니다. 위치나 크기를 바꾸려면 지우고 다시 그려 주세요.'), [
      h('button', { class: 'btn danger grow', onclick: ui.guard(function () {
        s.close();
        return S.setCovers(floor, list.filter(function (c) { return c.id !== id; })).then(function () { ui.toast('덮개를 지웠습니다. (실행 취소 가능)'); });
      }) }, '덮개 지우기')]);
  }
  function startCover() {
    cancelPlacing(); cancelPath(true); cancelView(true); cancelArea(true); addMode = false;
    coverMode = { first: null, unlayer: ui.pushLayer(function () { cancelCover(); }) }; // 뒤로가기로 끄기
    rerender();
  }
  function cancelCover(silent) {
    if (!coverMode) return;
    var u = coverMode.unlayer; coverMode = null; if (u) u();
    if (!silent) rerender();
  }
  // 위치도 내보내기: 화면과 같은 빗금 사각형을 캔버스에 그린다
  function drawCoversOn(ctx, W, H, frame, covers) {
    if (!covers || !covers.length) return;
    var D = markD({ W: W, H: H, frame: frame }), c = coverColor(), lw = Math.max(1, D * 0.04), gap = D * 0.2;
    covers.forEach(function (cv) {
      var x = cv.x * W, y = cv.y * H, w = cv.w * W, hh = cv.h * H;
      ctx.save();
      ctx.strokeStyle = c; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.rect(x, y, w, hh); ctx.clip();
      ctx.lineWidth = Math.max(1, D * 0.035);
      ctx.beginPath();
      for (var k = -hh; k < w + hh; k += gap) { ctx.moveTo(x + k, y + hh); ctx.lineTo(x + k + hh, y); } // '/' 방향 빗금
      ctx.stroke();
      ctx.restore();
      ctx.save(); ctx.strokeStyle = c; ctx.lineWidth = lw; ctx.strokeRect(x + lw / 2, y + lw / 2, Math.max(0, w - lw), Math.max(0, hh - lw)); ctx.restore();
    });
  }

  /* ---------- 경로 재정렬 ----------
     선을 그으면 이 층의 모든 마킹을 '선 위에 가장 가까운 점의 진행 거리' 순서로 정렬해 1번부터 다시 매긴다.
     번호는 행 순서(seq)로 정해지므로(S.reorderFloor → DM.renumber) 결함표 No 와 그대로 일치한다.
     위치 미지정 행은 마킹 뒤에 기존 순서대로 붙는다. '같은 층 내 위치별 번호 분리'가 켜져 있으면 천장/그 외 각각 경로 순서. */
  var pathMode = null; // { unlayer }
  function startPath() {
    cancelPlacing(); cancelCover(true); cancelView(true); cancelArea(true); addMode = false;
    pathMode = { unlayer: ui.pushLayer(function () { cancelPath(); }) }; // 뒤로가기로 취소
    rerender();
  }
  function cancelPath(silent) {
    if (!pathMode) return;
    var u = pathMode.unlayer; pathMode = null; if (u) u();
    if (V) clearPath(V);
    if (!silent) rerender();
  }
  function drawPath(v, scr) {
    v.pathEl.setAttribute('points', scr.map(function (p) { return p.x + ',' + p.y; }).join(' '));
    v.svg.classList.remove('fade');
  }
  function clearPath(v) { v.pathEl.setAttribute('points', ''); }
  // 각 마킹을 경로에 투영: 경로 시작부터 가장 가까운 지점까지의 거리(t)와 경로까지의 거리(dist), 도면 px 기준
  function pathOrder(v, ratioPts, rows) {
    var P = ratioPts.map(function (p) { return { x: p.x * v.W, y: p.y * v.H }; });
    var cum = [0];
    for (var i = 1; i < P.length; i++) cum.push(cum[i - 1] + Math.hypot(P[i].x - P[i - 1].x, P[i].y - P[i - 1].y));
    return rows.map(function (d) {
      var q = { x: d.x * v.W, y: d.y * v.H }, best = { t: 0, dist: Infinity };
      for (var k = 1; k < P.length; k++) {
        var a = P[k - 1], b = P[k], dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
        var u = L2 ? Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.y - a.y) * dy) / L2)) : 0;
        var px = a.x + u * dx, py = a.y + u * dy, dd = Math.hypot(q.x - px, q.y - py);
        if (dd < best.dist) best = { t: cum[k - 1] + u * Math.sqrt(L2), dist: dd };
      }
      return { id: d.id, t: best.t, dist: best.dist };
    }).sort(function (a, b) { return a.t - b.t || a.dist - b.dist; });
  }
  function finishPath(v, ratioPts, scrLen) {
    var floor = S.project.activeFloor;
    var rows = S.defects.filter(function (d) { return d.floor === floor && hasXY(d); });
    if (scrLen < 30 || ratioPts.length < 2) { clearPath(v); ui.toast('선을 조금 더 길게 그어 주세요.'); return; }
    if (!rows.length) { clearPath(v); ui.toast('이 층에 마킹이 없습니다.'); return; }
    var order = pathOrder(v, ratioPts, rows).map(function (o) { return o.id; });
    var before = rows.map(function (d) { return d.id + ':' + d.no; }).join(',');
    v.svg.classList.add('fade');
    setTimeout(function () { clearPath(v); }, 1200);
    var u = pathMode && pathMode.unlayer; pathMode = null; if (u) u();
    ui.guard(function () {
      return S.reorderFloor(floor, order).then(function () {
        var after = S.defects.filter(function (d) { return d.floor === floor && hasXY(d); }).map(function (d) { return d.id + ':' + d.no; }).join(',');
        var split = S.project.settings.splitByLocation ? ' (천장/그 외 위치는 각각 번호)' : '';
        ui.toast(before === after ? '이미 경로 순서와 같습니다.' : '경로 순서로 마킹 ' + rows.length + '건의 번호를 다시 매겼습니다' + split + '. 실행 취소 가능', 3500);
      });
    })();
  }

  /* ---------- 범위 마킹 그리기 ----------
     [범위 마킹] 을 켜고 한 손가락으로 결함 범위를 둘러 그리면 손을 뗄 때 새 결함(범위 마킹)이 생기고 단계별 입력이 뜬다.
     켜 둔 채 여러 개를 이어 그릴 수 있다. 편집창의 [범위 다시 그리기] 는 그 결함 하나만(그냥 누르면 점 마킹으로 바꿈). */
  var areaMode = null; // { unlayer, id: 다시 그릴 결함 id 또는 null(새 결함), label }
  function startArea(id, line) { // line: 선 마킹
    cancelPlacing(); cancelPath(true); cancelCover(true); cancelView(true); cancelCalib(true); addMode = false;
    var d = id && S.defects.find(function (x) { return x.id === id; });
    if (areaMode) cancelArea(true); // 범위 ↔ 선 바꿔 누르기
    areaMode = { id: d ? d.id : null, line: !!line, label: d ? 'No.' + d.no + ' ' + (d.typeShape || '') : '', unlayer: ui.pushLayer(function () { cancelArea(); }) };
    rerender();
  }
  function cancelArea(silent) {
    if (!areaMode) return;
    var u = areaMode.unlayer; areaMode = null; if (u) u();
    if (V) clearPath(V);
    if (!silent) rerender();
  }
  function finishArea(v, ratioPts, scrLen) {
    var redo = areaMode && areaMode.id, line = !!(areaMode && areaMode.line), floor = S.project.activeFloor;
    v.svg.classList.add('fade'); setTimeout(function () { clearPath(v); v.svg.classList.remove('area'); }, 400);
    if (redo && scrLen < 12) { // 다시 그리기에서 그냥 누르기: 점 마킹으로
      var q = ratioPts[0]; if (q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1) return;
      var p0 = { x: round4(q.x), y: round4(q.y), area: null, line: null, tie: false }, l0 = autoLayout(v, { id: redo, x: p0.x, y: p0.y });
      p0.lox = l0.off.x; p0.loy = l0.off.y; p0.loManual = false;
      cancelArea(true);
      ui.guard(function () { return S.updateDefects([{ id: redo, patch: p0 }].concat(l0.others)).then(function () { ui.toast('점 마킹으로 바꿨습니다. (실행 취소 가능)'); }); })();
      return;
    }
    var r = scrLen < (line ? 15 : 30) ? null : line ? lineFromStroke(v, ratioPts) : areaFromStroke(v, ratioPts);
    if (!r) { ui.toast(line ? '선을 조금 더 길게 그어 주세요.' : '범위를 조금 더 크게 둘러 그려 주세요.'); return; }
    var off = line ? lineOff(v, r, redo) : areaOff(v, r), lay = autoLayout(v, { id: redo || null, x: r.x, y: r.y, fixedOff: off });
    var patch = { x: r.x, y: r.y, area: r.area || null, line: r.line || null, lox: off.x, loy: off.y, loManual: false };
    if (redo) {
      cancelArea(true);
      ui.guard(function () { return S.updateDefects([{ id: redo, patch: patch }].concat(lay.others)).then(function () { ui.toast((line ? '선을' : '범위를') + ' 다시 그렸습니다. (실행 취소 가능)'); }); })();
      return;
    }
    patch.floor = floor; patch.markColor = S.project.settings.newMarkColor || '';
    ui.guard(function () { return S.addDefect(patch, lay.others).then(function (d) { DM.quickDefect(d.id); }); })();
  }

  /* ---------- 마킹 색 (도면 범례) ----------
     PDF 도면을 불러올 때 인식한 범례(project.settings.planLegend)에서 새 마킹의 색을 고른다. '자동' = 결함 유형 범례색.
     이미 찍은 마킹은 편집창의 [마킹 색]에서 바꾼다. 범례가 없으면 [범례] 창에서 직접 추가할 수 있다. */
  function markColorSel() {
    // '덮개' 범례는 결함 마킹 색이 아니라 덮개 표시 색으로 쓰므로 목록에서 뺀다
    var lg = (S.project.settings.planLegend || []).filter(function (l) { return !/덮개/.test(l.label || ''); }), cur = S.project.settings.newMarkColor || '';
    if (cur && !lg.some(function (l) { return l.hex === cur; })) cur = '';
    var sel = h('select', { class: 'inp mk-color-sel', 'aria-label': '새 마킹 색', value: cur, onchange: ui.guard(function (e) {
      if (e.target.value === '__edit') { e.target.value = cur; openLegend(); return; }
      return S.setNewMarkColor(e.target.value).then(function () { ui.toast('새 마킹 색: ' + (e.target.selectedOptions[0] || {}).textContent); });
    }) },
      h('option', { value: '' }, '● 색: 자동 (결함 내용에 맞는 범례)'),
      lg.map(function (l) { return h('option', { value: l.hex, style: { color: l.hex } }, '● ' + l.label); }),
      h('option', { value: '__edit' }, lg.length ? '범례 정리…' : '범례 추가…'));
    if (cur) sel.style.color = cur;
    return sel;
  }
  function openLegend() {
    var list = (S.project.settings.planLegend || []).map(function (l) { return { label: l.label, hex: l.hex }; });
    var body = h('div', { class: 'form' }), nameIn, colIn;
    function build() {
      body.textContent = '';
      body.appendChild(h('p', { class: 'sub' }, 'PDF 도면을 불러올 때 왼쪽 아래 범례(범례 글자 아래의 색 칸 + 이름)를 자동으로 읽어 여기에 넣습니다. 이미 불러온 도면은 [도면 바꾸기]로 다시 불러오면 읽습니다.'));
      body.appendChild(list.length ? h('div', { class: 'eq-list' }, list.map(function (l, i) {
        return h('div', { class: 'eq-item' },
          h('label', { class: 'lg-row' }, h('input', { type: 'color', value: l.hex.toLowerCase(), 'aria-label': l.label + ' 색', oninput: function (e) { l.hex = e.target.value.toUpperCase(); } }),
            h('input', { class: 'inp', type: 'text', value: l.label, 'aria-label': '범례 이름', oninput: function (e) { l.label = e.target.value; } })),
          h('button', { class: 'btn small danger', type: 'button', onclick: function () { list.splice(i, 1); build(); } }, '삭제'));
      })) : h('p', { class: 'sub' }, '인식된 범례가 없습니다.'));
      nameIn = h('input', { class: 'inp', type: 'text', placeholder: '범례 이름 (예: 구조 균열)' });
      colIn = h('input', { type: 'color', value: '#ff0000', 'aria-label': '새 범례 색' });
      body.appendChild(h('div', { class: 'eq-add' }, colIn, nameIn, h('button', { class: 'btn', type: 'button', onclick: ui.guard(function () {
        var n = nameIn.value.trim();
        if (!n) throw new Error('범례 이름을 입력해 주세요.');
        list.push({ label: n, hex: colIn.value.toUpperCase() }); build();
      }) }, '추가')));
    }
    build();
    var s = ui.sheet('도면 범례 (마킹 색)', body, [
      h('button', { class: 'btn primary grow', onclick: ui.guard(function () {
        var clean = list.map(function (l) { return { label: l.label.trim(), hex: l.hex }; }).filter(function (l) { return l.label; });
        s.close(); return S.setPlanLegend(clean).then(function () { ui.toast('범례를 저장했습니다.'); });
      }) }, '저장')]);
  }

  /* ---------- 위치 미지정 결함 배치 ---------- */
  function openUnplaced(list) {
    var s = ui.sheet('위치 미지정 결함 (' + list.length + '건)', h('div', { class: 'pick-list' }, list.map(function (d) {
      var mc = DM.markColor(d);
      return h('button', { class: 'pick', onclick: function () {
        s.close(); addMode = false;
        startPlacing(d.id, 'No.' + d.no + ' ' + (d.typeShape || ''));
      } }, h('span', { class: 'badge', style: { background: mc, color: DM.textOn(mc) } }, String(d.no)),
        h('span', null, (d.typeShape || '(유형 없음)') + ' · ' + (d.member || '') + (d.location && d.location !== '-' ? ' · ' + d.location : '')));
    })));
  }
  function startPlacing(id, label) {
    cancelPlacing(); cancelCover(true); cancelView(true);
    placing = { id: id, label: label };
    placing.unlayer = ui.pushLayer(function () { cancelPlacing(); rerender(); }); // 뒤로가기로 취소
    rerender();
  }
  function cancelPlacing() { if (placing) { var u = placing.unlayer; placing = null; if (u) u(); } }
  function rerender() { if (DM.activeTab && DM.activeTab() === 'plan') render(document.getElementById('main')); }

  function removePlan() {
    var f = S.project.activeFloor;
    return ui.confirm(f + ' 도면을 삭제할까요? 마킹 위치(좌표)는 결함 행에 그대로 남습니다.', '삭제', true).then(function (ok) {
      if (ok) { V = null; return S.setPlan(f, null); }
    });
  }

  /* 도면이 없을 때 큰 버튼 두 칸 [PDF] | [CAD] (18.40.0, 2026-12-10 사용자 그림)
     PDF = 전체 도면 PDF 불러오기(쪽마다 층). CAD = PC 판 'DWG 가져오기'(DM.markImport, 숨은 ZW캐드로 분석) — 모바일엔 없어서 PDF 한 칸만.
     equip: 장비위치도 화면 → CAD 는 도면만 가져온다(결함 마킹은 넣지 않음) */
  function loadChoice(equip) {
    var cad = !!DM.markImport;
    function big(cls, title, desc, fn) {
      return h('button', { class: 'btn load-big ' + cls, type: 'button', onclick: ui.guard(fn) }, h('b', null, title), h('span', null, desc));
    }
    return h('div', { class: 'load-choice' + (cad ? '' : ' one') },
      big('pdf', 'PDF', '전체 도면 PDF 불러오기 (쪽마다 층)', function () { return DM.floors.pickBulkPdf(); }),
      cad ? big('cad', 'CAD', equip ? 'DWG 도면 가져오기 (도면만)' : 'DWG 도면 가져오기 (마킹 포함)', function () { return DM.markImport.open(equip ? { plansOnly: true } : null); }) : null);
  }

  DM.registerTab({ id: 'plan', label: '결함위치도', order: 2, render: render, leave: function () { cancelPlacing(); cancelPath(true); cancelCover(true); cancelView(true); cancelCalib(true); cancelArea(true); cancelRail(true); } });
  DM.plan = { importPlan: importPlan, loadPdfJs: loadPdfJs, openLegend: openLegend, startCalib: startCalib, startArea: startArea, areaFromStroke: areaFromStroke, areaOff: areaOff, lineFromStroke: lineFromStroke, lineOff: lineOff }; // 테스트·후속 단계용
  // 장비조사 위치도(equipplan.js)가 같은 뷰어·확대·도면 불러오기·경로 계산을 쓴다
  DM.planCore = {
    loadChoice: loadChoice, splitLayout: splitLayout, setOverlay: setOverlay, toolBar: toolBar, moreBtn: moreBtn, modeBtn: modeBtn, floorCtl: floorCtl, modeBand: modeBand,
    makeViewer: makeViewer, fit: fit, apply: apply, zoomAt: zoomAt, toRatio: toRatio, unitPx: unitPx,
    pickPlanFile: pickPlanFile, pathOrder: pathOrder, drawPath: drawPath, clearPath: clearPath,
    TAP_SLOP: TAP_SLOP, TAP_SLOP_TOUCH: TAP_SLOP_TOUCH, HIT_PX: HIT_PX,
    rectOf: rectOf, cX: cX, cY: cY, drawMarkers: drawMarkers,
    // 보조 기기가 요청한 새 마킹: 화면 없이 그 층 도면 크기 기준으로 번호 원 자리를 잡는다 → { off, others }
    layoutNew: function (floor, x, y) {
      var id = planOf(floor);
      if (!id) return Promise.resolve(null);
      return DM.db.get('images', id).then(function (rec) {
        if (!rec || !rec.w) return null;
        var v = { W: rec.w, H: rec.h, floor: floor, mks: 1, frame: rec.frame || frameCache[id] || null }; v.D = markD(v);
        return autoLayout(v, { id: null, x: x, y: y });
      });
    },
    planOf: planOf, frameLong: frameLong, detectFrame: detectFrame, frameFor: frameFor, frameOf: frameOf, FRAME_V: FRAME_V, drawMarksOn: drawMarksOn,
    coversOf: coversOf, drawCoversOn: drawCoversOn, COVER_LABEL: COVER_LABEL, markD: markD, labelOff: labelOff, ties: ties, CHAIN: CHAIN, hasArea: hasArea, hasLine: hasLine, hasShape: hasShape, shapeNear: shapeNear, areaFirst: areaFirst, areaGeom: areaGeom, LB_RAD: LB_RAD, DOT_RAD: DOT_RAD, GAP: GAP,
  };
  // 여러 쪽 PDF 일괄 불러오기(floors.js)용
  DM.pdfTools = { open: openPdf, close: closePdf, render: renderPdfPage, toBlob: canvasToBlob, thumb: thumbOf, isPdf: isPdf, isCad: isCad, legend: legendOf };
})(window.DM = window.DM || {});
