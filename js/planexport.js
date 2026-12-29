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
      src: function (f) { var p = (S.project.plans || {})[f] || {}; return p.baseSrc || null; },
      draw: function (ctx, W, H, fr, rows) { // 결함 마킹만. 덮개는 '덮개위치도' 파일로 따로(18.40.0). 전경 화살표는 넣지 않는다(18.33.0)
        DM.planCore.drawMarksOn(ctx, W, H, fr, rows);
      } },
    // 덮개 위치도 (18.40.0): 결함위치도를 내보낼 때 덮개가 있는 층이 있으면 자동으로 파일을 하나 더 만든다(도면 + 덮개만)
    cover: { title: '덮개위치도', rows: function () { return []; },
      plan: function (f) { var p = (S.project.plans || {})[f] || {}; return p.base || null; },
      src: function (f) { var p = (S.project.plans || {})[f] || {}; return p.baseSrc || null; },
      draw: function (ctx, W, H, fr, rows, floor) { DM.planCore.drawCoversOn(ctx, W, H, fr, DM.planCore.coversOf(floor)); } },
    equip: { title: '장비조사위치도', rows: function (f) { return S.equips.filter(function (e) { return e.floor === f; }); },
      plan: function (f) { var p = (S.project.plans || {})[f] || {}; return p.equip || p.base || null; },
      src: function (f) { var p = (S.project.plans || {})[f] || {}; return p.equip ? p.equipSrc || null : p.baseSrc || null; },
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
    return Promise.all([DM.photos.blob(imgId), DM.db.get('images', imgId), K.prep && K.prep(floor)]).then(function (r) {
      if (!r[0]) throw new Error(floor + ' 도면 그림을 찾지 못했습니다.');
      return loadImg(r[0]).then(function (o) {
        var img = o.img, W = img.naturalWidth, H = img.naturalHeight;
        var fr = (r[1] && r[1].frameV === DM.planCore.FRAME_V) ? r[1].frame : DM.planCore.frameFor(imgId, img);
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
      var pn = 3 + i * 3, cn = pn + 1, im = pn + 2, s = (p.long || 1190.55) / Math.max(p.w, p.h); // p.long: 쪽 긴 변(pt). 없으면 A3, 장비조사표는 A4(841.89)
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

  /* ---------- 선명한 PDF (18.31.0) ----------
     바탕 = 원본 도면 PDF 페이지 그대로(벡터: 선·글자 확대해도 깨끗). 원본이 없는 도면(예전에 불러온 것·그림 파일)은 도면 그림.
     마킹 = 화면·그림 내보내기와 같은 그리기 함수(KIND.draw)를 '기록용 캔버스'에 그리게 해서 PDF 도형 명령으로 옮긴다
     → 모양·크기·위치가 그림 내보내기와 똑같고, 도형이라 확대해도 깨끗하다.
     글꼴: 번호 = DejaVu Sans(Verdana 계열), 굵은 영문(장비 박스) = Helvetica-Bold(Arial 계열, PDF 기본 글꼴), 한글 = 나눔고딕 Bold(글자 윤곽선을 도형으로).
     라이브러리: pdf-lib + fontkit (www/lib/pdflib, MIT) — 내보낼 때만 불러온다. 라이선스: www/오픈소스_라이선스.txt */
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement('script'); s.src = src; s.onload = res;
      s.onerror = function () { rej(new Error('PDF 도구를 불러오지 못했습니다 (' + src + ').')); };
      document.head.appendChild(s);
    });
  }
  function pdfLibs() {
    if (!pdfLibs.p) pdfLibs.p = (window.PDFLib ? Promise.resolve() : loadScript('lib/pdflib/pdf-lib.min.js'))
      .then(function () { return window.fontkit ? null : loadScript('lib/pdflib/fontkit.umd.min.js'); });
    return pdfLibs.p.catch(function (e) { pdfLibs.p = null; throw e; });
  }
  function fetchBytes(path) {
    return fetch(path).then(function (r) { if (!r.ok) throw new Error('글꼴 파일을 읽지 못했습니다 (' + path + ').'); return r.arrayBuffer(); });
  }
  function nf(v) { var s = (Math.round(v * 1000) / 1000).toFixed(3); return s.replace(/\.?0+$/, '') || '0'; }
  function mul(a, b) { return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; }
  function inv(m) { var d = m[0] * m[3] - m[1] * m[2]; return [m[3] / d, -m[1] / d, -m[2] / d, m[0] / d, (m[2] * m[5] - m[3] * m[4]) / d, (m[1] * m[4] - m[0] * m[5]) / d]; }
  function rgbOf(c) {
    c = String(c || '#000').trim(); var m;
    if ((m = /^#([0-9a-f]{3})$/i.exec(c))) c = '#' + m[1].split('').map(function (x) { return x + x; }).join('');
    if ((m = /^#([0-9a-f]{6})/i.exec(c))) return [0, 2, 4].map(function (i) { return parseInt(m[1].substr(i, 2), 16) / 255; });
    if ((m = /rgba?\(([^)]+)\)/i.exec(c))) return m[1].split(',').slice(0, 3).map(function (x) { return Math.max(0, Math.min(255, parseFloat(x))) / 255; });
    return c === 'white' ? [1, 1, 1] : [0, 0, 0];
  }
  // 글꼴의 위(asc)·아래(desc) 높이, em 비율 (넣은 글꼴 = fontkit, PDF 기본 글꼴 = AFM 수치)
  function emBox(f) {
    var e = f.embedder || {}, ft = e.font || {};
    if (ft.unitsPerEm) return { asc: ft.ascent / ft.unitsPerEm, desc: Math.abs(ft.descent) / ft.unitsPerEm };
    if (ft.Ascender) return { asc: ft.Ascender / 1000, desc: Math.abs(ft.Descender) / 1000 };
    return { asc: 0.8, desc: 0.2 };
  }
  // 캔버스 2D 그리기 명령을 PDF 내용 명령으로 기록 (마킹 그리기에 쓰는 것만)
  function recorder(doc, page, F) {
    var PROPS = ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'globalAlpha', 'font', 'textAlign', 'textBaseline'];
    var ops = [], m = [1, 0, 0, 1, 0, 0], stack = [], path = [], cp = [0, 0], gsKeys = {}, fKeys = {};
    var ctx = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineCap: 'butt', lineJoin: 'miter', globalAlpha: 1, font: '10px sans-serif', textAlign: 'start', textBaseline: 'alphabetic' };
    function P(x, y) { return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
    function pt(x, y, op) { var p = P(x, y); path.push(nf(p[0]) + ' ' + nf(p[1]) + ' ' + op); }
    function bez(c1, c2, e) { var a = P(c1[0], c1[1]), b = P(c2[0], c2[1]), c = P(e[0], e[1]); path.push([a, b, c].map(function (p) { return nf(p[0]) + ' ' + nf(p[1]); }).join(' ') + ' c'); cp = e; }
    function scl() { return Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])); }
    function alpha() {
      var a = Math.round(Math.max(0, Math.min(1, ctx.globalAlpha)) * 1000) / 1000;
      if (a >= 1) return '';
      if (!gsKeys[a]) gsKeys[a] = page.node.newExtGState('GS', doc.context.register(doc.context.obj({ Type: 'ExtGState', ca: a, CA: a }))).toString();
      return gsKeys[a] + ' gs ';
    }
    function col(c, op) { return rgbOf(c).map(nf).join(' ') + ' ' + op; }
    function lineSt() { return nf(Math.max(0.01, ctx.lineWidth * scl())) + ' w ' + ({ round: 1, square: 2 }[ctx.lineCap] || 0) + ' J ' + ({ round: 1, bevel: 2 }[ctx.lineJoin] || 0) + ' j'; }
    function fontKey(f) { var k = f.name; if (!fKeys[k]) fKeys[k] = page.node.newFontDictionary(f.name, f.ref).toString(); return fKeys[k]; }
    function text(t, x, y, halo) {
      t = String(t); if (!t) return;
      var size = parseFloat((/([\d.]+)px/.exec(ctx.font) || [])[1]) || 10, bold = /(^|\s)(bold|[6-9]00)(\s|$)/.test(ctx.font);
      var ko = /[^\x00-\x7e·]/.test(t), f = ko ? F.ko : bold ? F.box : F.num;
      // 캔버스와 같은 기준: 글꼴 위·아래 높이(em 상자)의 가운데 = 'middle'. (pdf-lib heightAtSize 는 descender:false 계산이 틀려 직접 계산)
      var run = ko ? f.layout(t) : null, ku = ko ? size / f.unitsPerEm : 0;
      var w = ko ? run.advanceWidth * ku : f.widthOfTextAtSize(t, size), em = ko ? { asc: f.ascent / f.unitsPerEm, desc: Math.abs(f.descent) / f.unitsPerEm } : emBox(f), A = em.asc / (em.asc + em.desc) * size;
      var dx = ctx.textAlign === 'center' ? -w / 2 : (ctx.textAlign === 'right' || ctx.textAlign === 'end') ? -w : 0;
      var by = ctx.textBaseline === 'middle' ? A - size / 2 : (ctx.textBaseline === 'top' || ctx.textBaseline === 'hanging') ? A : 0;
      if (ko) { // 한글: 글자 모양(윤곽선)을 도형으로 그린다 — pdf-lib 글꼴 줄이기(subset)가 한글 글자를 빠뜨리는 문제가 있어서
        var sv = { path: path, cp: cp }, ox0 = x + dx, oy0 = y + by, pen = 0;
        path = [];
        run.glyphs.forEach(function (g, gi) {
          var px = ox0 + pen * ku; pen += run.positions[gi].xAdvance;
          var Q = function (a, b) { return [px + a * ku, oy0 - b * ku]; };
          g.path.commands.forEach(function (c) {
            var a = c.args;
            if (c.command === 'moveTo') { var p0 = Q(a[0], a[1]); pt(p0[0], p0[1], 'm'); cp = p0; }
            else if (c.command === 'lineTo') { var p1 = Q(a[0], a[1]); pt(p1[0], p1[1], 'l'); cp = p1; }
            else if (c.command === 'quadraticCurveTo') { var q = Q(a[0], a[1]), e = Q(a[2], a[3]); ctx.quadraticCurveTo(q[0], q[1], e[0], e[1]); }
            else if (c.command === 'bezierCurveTo') bez(Q(a[0], a[1]), Q(a[2], a[3]), Q(a[4], a[5]));
            else if (c.command === 'closePath') path.push('h');
          });
        });
        if (halo) ops.push('q ' + alpha() + col(ctx.strokeStyle, 'RG') + ' ' + nf(Math.max(0.01, ctx.lineWidth * scl())) + ' w 1 J 1 j\n' + path.join('\n') + '\nS Q');
        else ops.push('q ' + alpha() + col(ctx.fillStyle, 'rg') + '\n' + path.join('\n') + '\nf Q');
        path = sv.path; cp = sv.cp; return;
      }
      var enc = f.encodeText(t).toString(), key = fontKey(f);
      function one(ox, oy, c) { var tm = mul(m, [size, 0, 0, -size, x + dx + ox, y + by + oy]); ops.push('q ' + alpha() + col(c, 'rg') + ' BT ' + key + ' 1 Tf ' + tm.map(nf).join(' ') + ' Tm ' + enc + ' Tj ET Q'); }
      if (halo) { var r = ctx.lineWidth / 2; for (var k = 0; k < 8; k++) one(Math.cos(k * Math.PI / 4) * r, Math.sin(k * Math.PI / 4) * r, ctx.strokeStyle); }
      else one(0, 0, ctx.fillStyle);
    }
    Object.assign(ctx, {
      save: function () { var s = { m: m.slice() }; PROPS.forEach(function (k) { s[k] = ctx[k]; }); stack.push(s); ops.push('q'); },
      restore: function () { var s = stack.pop(); if (!s) return; m = s.m; PROPS.forEach(function (k) { ctx[k] = s[k]; }); ops.push('Q'); },
      translate: function (x, y) { m = mul(m, [1, 0, 0, 1, x, y]); },
      scale: function (a, b) { m = mul(m, [a, 0, 0, b, 0, 0]); },
      rotate: function (r) { var c = Math.cos(r), s = Math.sin(r); m = mul(m, [c, s, -s, c, 0, 0]); },
      beginPath: function () { path = []; },
      moveTo: function (x, y) { pt(x, y, 'm'); cp = [x, y]; },
      lineTo: function (x, y) { pt(x, y, path.length ? 'l' : 'm'); cp = [x, y]; },
      quadraticCurveTo: function (qx, qy, x, y) { bez([cp[0] + 2 / 3 * (qx - cp[0]), cp[1] + 2 / 3 * (qy - cp[1])], [x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y)], [x, y]); },
      arc: function (cx, cy, r, a0, a1, ccw) {
        var sw = a1 - a0;
        if (!ccw && sw < 0) sw += Math.PI * 2; if (ccw && sw > 0) sw -= Math.PI * 2;
        if (Math.abs(sw) > Math.PI * 2) sw = sw > 0 ? Math.PI * 2 : -Math.PI * 2;
        ctx.lineTo(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
        var n = Math.max(1, Math.ceil(Math.abs(sw) / (Math.PI / 2) - 1e-9)), sg = sw / n, k = 4 / 3 * Math.tan(sg / 4), t = a0;
        for (var i = 0; i < n; i++) {
          var t2 = t + sg, c0 = Math.cos(t), s0 = Math.sin(t), c2 = Math.cos(t2), s2 = Math.sin(t2);
          bez([cx + r * (c0 - k * s0), cy + r * (s0 + k * c0)], [cx + r * (c2 + k * s2), cy + r * (s2 - k * c2)], [cx + r * c2, cy + r * s2]);
          t = t2;
        }
      },
      rect: function (x, y, w, hh) { ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + hh); ctx.lineTo(x, y + hh); ctx.closePath(); },
      closePath: function () { if (path.length) path.push('h'); },
      fill: function () { if (path.length) ops.push('q ' + alpha() + col(ctx.fillStyle, 'rg') + '\n' + path.join('\n') + '\nf Q'); },
      stroke: function () { if (path.length) ops.push('q ' + alpha() + col(ctx.strokeStyle, 'RG') + ' ' + lineSt() + '\n' + path.join('\n') + '\nS Q'); },
      clip: function () { if (path.length) ops.push(path.join('\n') + '\nW n'); },
      fillRect: function (x, y, w, hh) { ctx.beginPath(); ctx.rect(x, y, w, hh); ctx.fill(); },
      strokeRect: function (x, y, w, hh) { ctx.beginPath(); ctx.rect(x, y, w, hh); ctx.stroke(); },
      fillText: function (t, x, y) { text(t, x, y, false); },
      strokeText: function (t, x, y) { text(t, x, y, true); },
      setLineDash: function () {}, drawImage: function () {}, measureText: function (t) { return { width: F.num.widthOfTextAtSize(String(t), parseFloat((/([\d.]+)px/.exec(ctx.font) || [])[1]) || 10) }; },
    });
    return {
      ctx: ctx,
      finish: function (cm) {
        while (stack.length) ctx.restore();
        var str = 'q ' + cm.map(nf).join(' ') + ' cm\n' + ops.join('\n') + '\nQ\n';
        page.node.addContentStream(doc.context.register(doc.context.flateStream(str)));
      },
    };
  }
  function vectorPdf(kind, floors, prog) {
    var K = KIND[kind], P, doc, F = {}, srcDocs = {}, nVec = 0;
    return pdfLibs().then(function () {
      P = window.PDFLib;
      return P.PDFDocument.create();
    }).then(function (d) {
      doc = d; doc.registerFontkit(window.fontkit);
      doc.setTitle(S.project.name + ' ' + K.title); doc.setCreator('결함조사 매니저 ' + DM.VERSION);
      return Promise.all([fetchBytes('fonts/DejaVuSans.ttf'), fetchBytes('fonts/NanumGothic-Bold.ttf')]);
    }).then(function (fb) {
      F.ko = window.fontkit.create(new Uint8Array(fb[1])); // 한글은 윤곽선으로 그림(글꼴을 PDF 에 넣지 않음)
      return Promise.all([doc.embedFont(fb[0], { subset: true }), doc.embedFont(P.StandardFonts.HelveticaBold)]);
    }).then(function (fs) {
      F.num = fs[0]; F.box = fs[1];
      var chain = Promise.resolve();
      floors.forEach(function (f, i) {
        chain = chain.then(function () { prog('그리는 중… ' + (i + 1) + '/' + floors.length + ' (' + f + ')'); return addFloor(f); });
      });
      return chain;
    }).then(function () {
      prog('파일 만드는 중…');
      return doc.save();
    }).then(function (bytes) { return { blob: new Blob([bytes], { type: 'application/pdf' }), vec: nVec }; });

    function srcDoc(id) {
      if (!srcDocs[id]) srcDocs[id] = DM.db.get('images', id).then(function (r) {
        if (!r || !r.blob) return null;
        return r.blob.arrayBuffer().then(function (ab) { return P.PDFDocument.load(ab, { ignoreEncryption: true }); });
      }).catch(function (e) { console.warn('원본 PDF 를 읽지 못함', e); return null; });
      return srcDocs[id];
    }
    function addFloor(floor) {
      var imgId = K.plan(floor), srcId = K.src(floor);
      return Promise.resolve(K.prep && K.prep(floor)).then(function () { return DM.db.get('images', imgId); }).then(function (rec) {
        if (!rec) throw new Error(floor + ' 도면 그림을 찾지 못했습니다.');
        var W = rec.w, H = rec.h, vt = rec.source && rec.source.vt;
        var needImg = rec.frameV !== DM.planCore.FRAME_V; // 도곽을 지금 방식으로 계산한 적 없으면 그림을 읽어 계산
        var bg = srcId && vt ? srcDoc(srcId) : Promise.resolve(null);
        return bg.then(function (sd) {
          if (sd && rec.source.page >= 1 && rec.source.page <= sd.getPageCount()) {
            return doc.copyPages(sd, [rec.source.page - 1]).then(function (pp) {
              var page = doc.addPage(pp[0]);
              // 원본 페이지 내용을 q…Q 로 감싸 마킹이 원본의 그리기 상태에 영향받지 않게
              page.node.wrapContentStreams(doc.context.register(doc.context.stream('q\n')), doc.context.register(doc.context.stream('\nQ\n')));
              nVec++;
              if (!needImg) return { page: page, cm: inv(vt), fr: rec.frame };
              return DM.photos.blob(imgId).then(loadImg).then(function (o) { var fr = DM.planCore.frameFor(imgId, o.img); URL.revokeObjectURL(o.url); return { page: page, cm: inv(vt), fr: fr }; });
            });
          }
          // 원본 PDF 가 없는 도면: 도면 그림(마킹 없이)을 바탕으로, 쪽 긴 변 = A3(420mm)
          return DM.photos.blob(imgId).then(loadImg).then(function (o) {
            var fr = needImg ? DM.planCore.frameFor(imgId, o.img) : rec.frame;
            var c = document.createElement('canvas'); c.width = W; c.height = H;
            var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.drawImage(o.img, 0, 0, W, H);
            URL.revokeObjectURL(o.url);
            return toBlob(c, 'image/jpeg', 0.92).then(function (b) { c.width = c.height = 0; return b.arrayBuffer(); }).then(function (ab) { return doc.embedJpg(ab); }).then(function (img) {
              var s = 1190.55 / Math.max(W, H), page = doc.addPage([W * s, H * s]);
              page.drawImage(img, { x: 0, y: 0, width: W * s, height: H * s });
              return { page: page, cm: [s, 0, 0, -s, 0, H * s], fr: fr };
            });
          });
        }).then(function (pg) {
          var rc = recorder(doc, pg.page, F);
          K.draw(rc.ctx, W, H, pg.fr, K.rows(floor), floor);
          rc.finish(pg.cm);
        });
      });
    }
  }

  // 덮개가 있는 층 (덮개위치도를 따로 만들 층)
  function coverFloors(floors) { return floors.filter(function (f) { return DM.planCore.coversOf(f).length > 0; }); }
  /* floors 를 차례로 그려 { blob, name, mime, extra:[{ blob, name, mime }] } (prog: 진행 글)
     결함위치도는 덮개가 있는 층이 있으면 '덮개위치도' 파일을 extra 로 하나 더 만든다(18.40.0, PDF·JPG·DXF 모두) */
  // 변형·벽 조사위치도 (2026-12-28): 받은 도면처럼 종류마다 파일 하나. 그 종류 마킹이 있는 층만
  var SETS = { deform: ['sag', 'settle', 'tilt'], mwall: ['mwall'] };
  function buildSet(kinds, floors, fmt, prog) {
    var outs = [];
    return kinds.reduce(function (pr, k) {
      return pr.then(function () {
        var fs = floors.filter(function (f) { return KIND[k].rows(f).length; });
        if (!fs.length) return;
        prog(KIND[k].title + ' 만드는 중…');
        return buildOne(k, fs, fmt, prog).then(function (o) { outs.push(o); });
      });
    }, Promise.resolve()).then(function () {
      if (!outs.length) throw new Error('고른 종류의 마킹이 없습니다.');
      var o = outs[0], all = outs.slice(); o.extra = outs.slice(1);
      if (o.total) { o.vec = all.reduce(function (s, x) { return s + x.vec; }, 0); o.total = all.reduce(function (s, x) { return s + x.total; }, 0); }
      o.note = ' (종류마다 파일 하나씩 만들었습니다)'; o.zipName = safe(S.project.name) + '_변위변형 조사위치도.zip';
      return o;
    });
  }
  function build(kind, floors, fmt, prog) {
    return buildOne(kind, floors, fmt, prog).then(function (out) {
      var cf = kind === 'defect' ? coverFloors(floors) : [];
      if (!cf.length) return out;
      prog('덮개위치도 만드는 중…');
      return buildOne('cover', cf, fmt, prog).then(function (c) { out.extra = [c]; return out; });
    });
  }
  function buildOne(kind, floors, fmt, prog) {
    if (fmt === 'pdf') {
      var nameP = safe(S.project.name) + '_' + KIND[kind].title + (floors.length === 1 ? '_' + safe(floors[0]) : '') + '.pdf';
      return vectorPdf(kind, floors, prog).then(function (r) {
        return { blob: r.blob, name: nameP, mime: 'application/pdf', vec: r.vec, total: floors.length };
      }, function (e) { // 선명한 PDF 를 못 만들면 예전 그림 방식으로
        console.error(e); prog('선명한 PDF 를 만들지 못해 그림 방식으로 만듭니다…');
        return buildOne(kind, floors, 'pdf-img', prog);
      });
    }
    if (fmt === 'pdf-img') fmt = 'pdf';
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

  // 여러 파일 → ZIP 하나 (공유용)
  function bundle(files, name) {
    var w = DM.zip.writer();
    files.forEach(function (f) { w.add(f.name, f.blob); });
    return w.blob('application/zip').then(function (b) { return { blob: b, name: name || files[0].name.replace(/\.[^.]+$/, '') + '_덮개위치도포함.zip', mime: 'application/zip' }; });
  }

  /* ---------- 창 ---------- */
  DM.openPlanExport = function (kind, only) { // only: 변형 및 기울기에서 지금 보고 있는 종류
    var set = SETS[kind];
    kind = set ? kind : kind === 'equip' ? 'equip' : 'defect';
    if (!S.project) { ui.toast('열려 있는 프로젝트가 없습니다.'); return; }
    var K = kind !== 'deform' ? KIND[kind] : { title: '변위·변형 조사위치도', plan: KIND.sag.plan, rows: function (f) { return set.reduce(function (a, k) { return a.concat(KIND[k].rows(f)); }, []); } }, cur = S.project.activeFloor;
    var pick = set ? set.filter(function (k) { return only ? k === only : S.project.floors.some(function (f) { return K.plan(f) && KIND[k].rows(f).length; }); }) : null;
    var withPlan = S.project.floors.filter(function (f) { return !!K.plan(f) && (!set || K.rows(f).length); });
    if (set && !withPlan.length) { ui.toast('이 탭에서 찍은 마킹이 없습니다.'); return; }
    if (!withPlan.length) { ui.toast('도면이 있는 층이 없습니다.'); return; }
    var scope = withPlan.indexOf(cur) >= 0 ? 'cur' : 'all', fmt = 'pdf', busy = false, cache = {}, sh;
    var status = h('p', { class: 'sub exp-status', role: 'status' }, '');
    function cnt(f) { return set ? K.rows(f).length : K.rows(f).filter(hasXY).length; }
    function radio(group, val, get, set, title, desc) {
      return h('label', { class: 'exp-opt' },
        h('input', { type: 'radio', name: 'pe-' + group, value: val, checked: get() === val, onchange: function () { set(val); } }),
        h('span', null, h('b', null, title), desc ? h('span', { class: 'sub' }, desc) : null));
    }
    function floorsOf() { return scope === 'cur' ? [cur] : withPlan; }
    var native = DM.fileOut.native();
    function run(action) {
      if (busy) return; busy = true; setBtns(true);
      var prog = function (t) { status.textContent = t; }, key = scope + '|' + fmt + '|' + (pick || '');
      var got = cache[key] ? Promise.resolve(cache[key]) : (set ? buildSet(pick, floorsOf(), fmt, prog) : build(kind, floorsOf(), fmt, prog)).then(function (o) { cache[key] = o; return o; });
      got.then(function (out) {
        var files = [out].concat(out.extra || []);
        // 공유는 파일 하나만 넘길 수 있어서, 덮개위치도가 같이 있으면 ZIP 하나로 묶는다
        var one = files.length > 1 && action === 'share' ? bundle(files, out.zipName) : Promise.resolve(null);
        return one.then(function (z) {
          var target = z || out;
          if (action === 'share' && !native && !DM.fileOut.canShare(target)) throw new Error('이 기기에서는 공유를 쓸 수 없습니다. [저장]을 눌러 주세요.');
          if (z || files.length === 1) return DM.fileOut[action === 'share' ? 'share' : 'save'](target, prog).then(function (msg) { return [msg, target.blob.size]; });
          var msgs = [], size = 0; // 저장: 파일마다 따로
          return files.reduce(function (pr, f) { return pr.then(function () { size += f.blob.size; return DM.fileOut.save(f, prog).then(function (m) { msgs.push(m); }); }); }, Promise.resolve())
            .then(function () { return [msgs.join(' / ') + (out.note || ' (덮개가 있는 층이 있어 덮개위치도도 따로 만들었습니다)'), size]; });
        }).then(function (r) {
          var msg = r[0];
          status.textContent = (msg || '공유 창을 열었습니다.') + ' (' + ui.fmtBytes(r[1]) + ')'
            + (out.total && out.vec < out.total ? ' · ' + (out.total - out.vec) + '개 층은 원본 PDF 가 없어 도면이 그림으로 들어갔습니다(18.31.0 전에 불러온 도면·그림 파일). 그 층 도면을 PDF 로 다시 불러오면 선명해집니다.' : '')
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
      h('p', null, K.title + ' — ' + (set ? '마킹' : '도면') + ' 있는 층 ' + withPlan.length + '개 · 마킹 ' + total + '개'),
      h('p', { class: 'sub' }, set ? '도면에 화면과 같은 마킹' + (kind === 'mwall' ? '과 범례를' : '을') + ' 그려 만듭니다.' : '도면 원본 해상도에 화면과 같은 마킹(번호·색·지시선)을 그려 만듭니다. 위치 미지정 행은 빠집니다.'),
      kind === 'deform' ? h('div', { class: 'exp-group' }, h('b', null, '종류 (종류마다 파일 하나)'), set.map(function (k) {
        var n = withPlan.reduce(function (s, f) { return s + KIND[k].rows(f).length; }, 0);
        return h('label', { class: 'exp-opt' }, h('input', { type: 'checkbox', checked: pick.indexOf(k) >= 0 && n > 0, disabled: !n, onchange: function (e) { pick = set.filter(function (x) { return x === k ? e.target.checked : pick.indexOf(x) >= 0; }); } }), h('span', null, h('b', null, KIND[k].title), h('span', { class: 'sub' }, '마킹 ' + n + '개')));
      })) : null,
      kind === 'defect' && coverFloors(withPlan).length ? h('p', { class: 'sub' }, '덮개가 있는 층(' + coverFloors(withPlan).join(', ') + ')이 있어 덮개위치도 파일을 하나 더 만듭니다(결함위치도에는 덮개를 넣지 않음).') : null,
      h('div', { class: 'exp-group' }, h('b', null, '범위'),
        withPlan.indexOf(cur) >= 0 ? radio('scope', 'cur', function () { return scope; }, function (v) { scope = v; }, '지금 층만 (' + cur + ')', '마킹 ' + cnt(cur) + '개') : null,
        radio('scope', 'all', function () { return scope; }, function (v) { scope = v; }, (set ? '마킹' : '도면') + ' 있는 모든 층 (' + withPlan.length + '개)', withPlan.join(', '))),
      h('div', { class: 'exp-group' }, h('b', null, '형식'),
        radio('fmt', 'pdf', function () { return fmt; }, function (v) { fmt = v; }, 'PDF (선명)', '층마다 한 쪽. 도면은 원본 PDF 그대로, 마킹은 도형으로 — 확대해도 깨끗합니다. 인쇄·보고서용'),
        radio('fmt', 'jpg', function () { return fmt; }, function (v) { fmt = v; }, '이미지 (JPG)', '층마다 그림 파일 하나. 여러 층이면 ZIP 으로 묶습니다'),
        radio('fmt', 'dxf', function () { return fmt; }, function (v) { fmt = v; }, 'DXF (캐드, 마킹만)', set ? '화면의 마킹과 글자를 캐드 선과 글자로. 원본 DWG 에 삽입(INSERT)해서 겹쳐 씁니다. 마킹 좌표 CSV 포함' : kind === 'equip' ? '화살표·지시선·박스·장비 번호(R3 등)를 캐드 선과 글자로. 원본 DWG 에 삽입(INSERT)해서 겹쳐 씁니다. 마킹 좌표 CSV 포함' : '번호 원·점·지시선을 캐드 선과 글자로(전경 표시는 빠짐, 덮개는 덮개위치도 DXF 로 따로). 원본 DWG 에 삽입(INSERT)해서 겹쳐 씁니다. 마킹 좌표 CSV 포함')),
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
  DM.planExport = { KIND: KIND, buildSet: buildSet, build: build, makePdf: makePdf, coverFloors: coverFloors }; // 테스트용
})(window.DM = window.DM || {});
