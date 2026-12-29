/* 변형 및 기울기 · 채움벽·허리벽 내보내기 (2026-12-28 사용자 "너가 만들어야하는 4개부터 우선 해주고")
   1) 결과표: 화면 결과표(deform.js openTable)와 같은 칸을 엑셀(.xlsx) · PDF(A4 가로)로
   2) 조사위치도: 받은 도면처럼 종류마다 한 장씩(부재처짐 · 부동침하 · 기울기 · 채움벽 및 허리벽). PDF · JPG 는 planexport.js, DXF 는 dxf.js 가 부른다.
      화면에 그리는 SVG(deform.js svgFor)를 그대로 읽어 캔버스·캐드 도형으로 옮긴다 → 모양을 고치면 화면·PDF·DXF 가 함께 바뀜 */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui, D = DM.deform, PX = DM.planExport, CAD = DM.dxf.tools;
  var XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var MAPS = { // 조사위치도 종류 → 파일 제목, 캐드 레이어
    sag: { title: '부재처짐 조사위치도', layer: 'DF_SAG' }, settle: { title: '부동침하 조사위치도', layer: 'DF_SETTLE' },
    tilt: { title: '기울기 조사위치도', layer: 'DF_TILT' }, mwall: { title: '채움벽 및 허리벽 조사위치도', layer: 'MW_WALL' },
  };

  /* ---------- 화면 SVG → 도형 목록 (도면 px) ---------- */
  var SKIP = /(^|\s)(dw-hit|dw-hl|dp-hl|dp-guide|dp-link|dw-start|dw-pre)(\s|$)/; // 화면에서만 쓰는 강조·누르는 자리
  function mul(a, b) { return [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]]; }
  function shapes(svg, k) { // k = 마킹 크기 D (글자 흰 테두리 폭)
    var out = [];
    function nums(s) { return (String(s || '').match(/-?\d*\.?\d+(?:e-?\d+)?/gi) || []).map(Number); }
    (function walk(node, m, inh) {
      [].forEach.call(node.childNodes, function (e) {
        if (!e.getAttribute || SKIP.test(e.getAttribute('class') || '')) return;
        var tag = e.tagName.toLowerCase(), at = function (n) { return parseFloat(e.getAttribute(n)) || 0; };
        var P = function (x, y) { return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }; };
        var st = { fill: e.getAttribute('fill') || inh.fill, stroke: e.getAttribute('stroke') || inh.stroke, legend: inh.legend || /dw-lg/.test(e.getAttribute('class') || '') };
        if (tag === 'g') {
          var t = e.getAttribute('transform') || '', tr = /translate\(([^)]*)\)/.exec(t), ro = /rotate\(([^)]*)\)/.exec(t), mm = m;
          if (tr) { var a = nums(tr[1]); mm = mul(mm, [1, 0, 0, 1, a[0], a[1] || 0]); }
          if (ro) { var r = nums(ro[1])[0] * Math.PI / 180; mm = mul(mm, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]); }
          walk(e, mm, st); return;
        }
        var s = { fill: st.fill === 'none' ? null : st.fill, stroke: st.stroke === 'none' ? null : st.stroke, sw: at('stroke-width') || 1, fa: e.hasAttribute('fill-opacity') ? at('fill-opacity') : 1, legend: st.legend }, n, i;
        if (tag === 'line') Object.assign(s, { t: 'poly', pts: [P(at('x1'), at('y1')), P(at('x2'), at('y2'))], fill: null });
        else if (tag === 'polyline' || tag === 'polygon') { n = nums(e.getAttribute('points')); s.pts = []; for (i = 0; i + 1 < n.length; i += 2) s.pts.push(P(n[i], n[i + 1])); s.t = 'poly'; s.closed = tag === 'polygon'; }
        else if (tag === 'rect') { var x = at('x'), y = at('y'), w = at('width'), hh = at('height'); Object.assign(s, { t: 'poly', closed: true, pts: [P(x, y), P(x + w, y), P(x + w, y + hh), P(x, y + hh)] }); }
        else if (tag === 'path') { n = nums(e.getAttribute('d')); s.t = 'segs'; s.segs = []; s.fill = null; for (i = 0; i + 3 < n.length; i += 4) s.segs.push([P(n[i], n[i + 1]), P(n[i + 2], n[i + 3])]); }
        else if (tag === 'circle') Object.assign(s, { t: 'circle', c: P(at('cx'), at('cy')), r: at('r') });
        else if (tag === 'text') Object.assign(s, { t: 'text', p: P(at('x'), at('y')), size: at('font-size'), text: e.textContent, anchor: e.getAttribute('text-anchor') || 'start', fill: st.fill || '#111111', stroke: null, halo: /dp-tx/.test(e.getAttribute('class') || '') ? k * 0.08 : 0 });
        else return;
        out.push(s);
      });
    })(svg, [1, 0, 0, 1, 0, 0], { fill: '#000000', stroke: 'none' });
    return out;
  }
  function geo(kind, W, H, fr, floor, img) { // 그 층 마킹의 도형 목록
    var d = DM.planCore.markD({ W: W, H: H, frame: fr });
    return shapes(D.svgFor(kind, floor, { W: W, H: H, D: d, frame: fr, img: img, wide: 1.08, z: 3000 / Math.max(W, H) }), d);
  }
  function drawOn(ctx, W, H, fr, kind, floor) {
    geo(kind, W, H, fr, floor, imgs[floor]).forEach(function (s) {
      function path(pts, closed) { ctx.beginPath(); pts.forEach(function (p, i) { ctx[i ? 'lineTo' : 'moveTo'](p.x, p.y); }); if (closed) ctx.closePath(); }
      ctx.lineCap = 'butt'; ctx.lineJoin = 'miter'; ctx.lineWidth = s.sw;
      if (s.t === 'text') {
        ctx.font = s.size + 'px "Noto Sans KR","NanumGothic","Malgun Gothic",sans-serif'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = s.anchor === 'middle' ? 'center' : s.anchor;
        if (s.halo) { ctx.globalAlpha = 0.8; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = s.halo; ctx.lineJoin = 'round'; ctx.strokeText(s.text, s.p.x, s.p.y); ctx.globalAlpha = 1; }
        ctx.fillStyle = s.fill; ctx.fillText(s.text, s.p.x, s.p.y); return;
      }
      if (s.t === 'segs') { ctx.strokeStyle = s.stroke; s.segs.forEach(function (g) { path(g); ctx.stroke(); }); return; }
      if (s.t === 'circle') { ctx.beginPath(); ctx.arc(s.c.x, s.c.y, s.r, 0, Math.PI * 2); } else path(s.pts, s.closed);
      if (s.fill && (s.closed || s.t === 'circle')) { ctx.globalAlpha = s.fa; ctx.fillStyle = s.fill; ctx.fill(); ctx.globalAlpha = 1; }
      if (s.stroke) { ctx.strokeStyle = s.stroke; ctx.stroke(); }
    });
  }
  // 범례가 도면의 선·글자를 안 가리는 자리를 찾으려면 도면 그림이 있어야 함 (화면과 같은 자리)
  var imgs = {};
  function prep(kind, floor) {
    if (kind !== 'mwall') return Promise.resolve();
    return DM.photos.blob(D.planImg(floor)).then(function (b) {
      if (!b) return;
      return new Promise(function (res) {
        var u = URL.createObjectURL(b), im = new Image();
        im.onload = function () { imgs = {}; imgs[floor] = im; URL.revokeObjectURL(u); res(); };
        im.onerror = function () { URL.revokeObjectURL(u); res(); };
        im.src = u;
      });
    });
  }
  function rowsOf(kind, floor) { return kind === 'mwall' ? D.allWalls().filter(function (w) { return w.floor === floor; }) : D.all().filter(function (r) { return r.floor === floor && r.kind === kind; }); }
  Object.keys(MAPS).forEach(function (k) {
    PX.KIND[k] = {
      title: MAPS[k].title, prep: function (f) { return prep(k, f); }, rows: function (f) { return rowsOf(k, f); },
      plan: function (f) { return D.planImg(f); }, src: function (f) { return ((S.project.plans || {})[f] || {}).baseSrc || null; },
      draw: function (ctx, W, H, fr, rows, floor) { drawOn(ctx, W, H, fr, k, floor); },
    };
  });

  /* ---------- 조사위치도 DXF 한 층 ---------- */
  function floorDxf(kind, floor, rec, csv, cad) {
    var W = rec.w, H = rec.h, fr = rec.frame || null, T = CAD.transform(W, H, fr, cad, CAD.mmPerPx(rec)), w = CAD.Writer(), d = DM.planCore.markD({ W: W, H: H, frame: fr }), L0 = MAPS[kind].layer;
    function q(p) { return T.pt(p.x, p.y); }
    CAD.drawFrame(w, T, fr, W, H);
    geo(kind, W, H, fr, floor, imgs[floor]).forEach(function (s) {
      var L = s.legend ? 'MW_LEGEND' : L0, c = CAD.aciOf(hex(s.stroke || s.fill || '#000000')), i;
      if (s.t === 'text') { // 캐드 글자 높이 = 글자 크기의 0.72, 기준점 = 글자 가운데 높이
        w.text(L, CAD.aciOf(hex(s.fill)), T.pt(s.p.x, s.p.y - s.size * 0.36), T.len(s.size * (s.legend ? 0.68 : 0.72)), s.text, T.rot, s.anchor === 'middle' ? 'mc' : s.anchor === 'end' ? 'mr' : 'ml'); return;
      }
      if (s.t === 'circle') { if (s.stroke) w.circle(L, c, q(s.c), T.len(s.r)); else w.disk(L, c, q(s.c), T.len(s.r)); return; }
      if (s.t === 'segs') { s.segs.forEach(function (g) { w.line(L, c, q(g[0]), q(g[1])); }); return; }
      if (!s.stroke) { for (i = 1; i + 1 < s.pts.length; i++) w.solid(L, c, q(s.pts[0]), q(s.pts[i]), q(s.pts[i + 1])); return; }
      if (s.sw > d * 0.03) { w.pline(L, c, s.pts.map(q), T.len(s.sw), s.closed); return; } // 굵은 선은 폭 있는 폴리선
      for (i = 0; i + 1 < s.pts.length + (s.closed ? 1 : 0); i++) w.line(L, c, q(s.pts[i]), q(s.pts[(i + 1) % s.pts.length]));
    });
    rowsOf(kind, floor).forEach(function (r) {
      if (kind === 'mwall') { [[r.x1, r.y1, '시작'], [r.x2, r.y2, '끝']].forEach(function (p) { var o = T.pt(p[0] * W, p[1] * H); csv.push([floor, D.wallName(r) + ' ' + p[2], r.no, o.x.toFixed(3), o.y.toFixed(3), D.wallText(r)]); }); return; }
      var pts = kind === 'tilt' ? [{ x: r.x, y: r.y, v: (r.d ? r.d + 'mm ' : '미입력 ') + r.face + ' ' + r.arrow }] : r.p;
      pts.forEach(function (p, i) { var o = T.pt(p.x * W, p.y * H); csv.push([floor, D.KINDS[kind].name + (pts.length > 1 ? ' ' + (i + 1) : ''), r.no, o.x.toFixed(3), o.y.toFixed(3), p.v || '미입력']); });
    });
    return { text: w.done(), calibrated: T.calibrated };
  }
  function hex(c) { c = String(c); return /^#[0-9a-f]{3}$/i.test(c) ? '#' + c.slice(1).split('').map(function (x) { return x + x; }).join('') : c; }

  /* ---------- 결과표 자료: 화면 결과표와 같은 칸 ---------- */
  // cols: [이름, 폭(mm 비율), 'l'(왼쪽 맞춤)] / 칸 값은 숫자면 숫자로 (엑셀에서 계산되게)
  function num(v) { var s = String(v == null ? '' : v).replace(/,/g, '').trim(), n = parseFloat(s); return s === '' || s === '-' || !isFinite(n) ? null : n; }
  function val(v) { var n = num(v); return n == null ? '-' : n; }
  function tables(which) {
    var a = D.all(), ws = D.allWalls();
    function by(k) { return a.filter(function (r) { return r.kind === k; }); }
    function miss(rows) { return rows.filter(D.missing).length; }
    if (which === 'mwall') return [
      { name: '범례별 현황', title: '조적채움벽 및 허리벽 현황 (범례별)', cols: [['범례 (기호, 두께, 높이, 상태)', 110, 'l'], ['개수', 20], ['층', 90, 'l']], miss: 0,
        rows: D.legendRows(ws).map(function (g) { return [g.text, g.n, g.floors.join(', ')]; }), sw: D.legendRows(ws).map(function (g) { return g.color; }) },
      { name: '벽 목록', title: '조적채움벽 및 허리벽 현황 (벽마다)', cols: [['번호', 24], ['층', 16], ['종류', 24], ['기호', 16], ['두께', 16], ['높이 H (mm)', 22], ['상태', 20], ['마감 모르타르', 26], ['접합부 이격', 24], ['줄눈·사춤', 22], ['비고', 48, 'l']], miss: miss(ws),
        rows: ws.map(function (w) { return [D.wallName(w), w.floor, w.wk || '허리벽', w.code || '-', w.t || '-', val(w.H), w.st || '(' + D.defaultState(w.wk) + ')', w.fin || '-', w.gap || '-', w.joint || '-', w.memo || '-']; }),
        note: '상태의 괄호는 현장에서 고르지 않아 평가요령 기본값(채움벽 불량 · 허리벽 양호)을 적은 것입니다.' }];
    var sg = by('sag'), st = by('settle'), tl = by('tilt');
    return [
      { name: '부재 처짐', title: '부재 처짐 조사 결과', cols: [['번호', 18], ['층', 16], ['부재', 36], ['구간', 26], ['방향', 14], ['끝', 18], ['중앙', 18], ['끝', 18], ['변형량', 18], ['측정간격', 22], ['1/X', 24], ['평가등급', 20], ['비고', 32, 'l']], miss: miss(sg),
        rows: sg.map(function (r) { var c = D.calc(r), p = r.p; return [D.label(r.no, 'sag'), r.floor, [r.name, r.member].filter(Boolean).join(' ') || '-', r.span || '-', r.dir || '-'].concat([0, 1, 2].map(function (i) { return p[i] ? val(p[i].v) : '-'; }), [c.d == null ? '-' : c.d, val(r.L), D.fmtX(c.X, 'sag'), c.grade || '-', r.memo || '-']); }),
        note: '단위 mm · 변형량 = (끝 + 끝) ÷ 2 − 중앙 · 등급 기준: b L/480 이하(경미한 손상도 없으면 a), c L/240 이하, d L/150 이하, e L/150 초과' },
      { name: '부동침하', title: '부동침하 조사 결과', cols: [['번호', 18], ['위치', 36], ['구간', 26], ['방향', 14], ['측정 (mm)', 76, 'l'], ['변위 δ', 20], ['경간 l', 22], ['변형정도 δ/l', 26], ['평가등급', 20], ['비고', 28, 'l']], miss: miss(st),
        rows: st.map(function (r) { var c = D.calc(r); return [D.label(r.no, 'settle'), r.floor + ' ' + (r.member || ''), r.span || '-', r.dir || '-', r.p.filter(function (q) { return num(q.v) != null; }).map(function (q) { return num(q.v).toLocaleString('ko-KR'); }).join(', ') || '-', c.d == null ? '-' : c.d, val(r.l), D.fmtX(c.X), c.grade || '-', r.memo || '-']; }),
        note: '단위 mm · 변위 δ = 가장 큰 값 − 가장 작은 값 · 등급 기준: a 1/750 이내, b 1/500 이내, c 1/250 이내, d 1/150 이내, e 1/150 초과' },
      { name: '기울기', title: '건축물 기울기 조사 결과', cols: [['No', 16], ['층', 20], ['구분', 28], ['변위방향', 24], ['변형량', 24], ['측정높이', 28], ['1/X', 30], ['평가등급', 24], ['비고', 60, 'l']], miss: miss(tl),
        rows: tl.map(function (r) { var c = D.calc(r); return [r.no, r.floor, r.face, r.arrow, c.d == null ? '-' : c.d, val(r.H), D.fmtX(c.X), c.grade || '-', r.memo || '-']; }),
        note: '단위 mm · 변위방향은 그 면을 밖에서 볼 때 · 등급 기준: a 1/750 이내, b 1/500 이내, c 1/250 이내, d 1/150 이내, e 1/150 초과' }];
  }
  function bookName(which) { return which === 'mwall' ? '채움벽·허리벽 조사 결과표' : '변위·변형 조사 결과표'; }

  /* ---------- 엑셀 (.xlsx, 표마다 시트 하나) ---------- */
  function esc(s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function colName(i) { return String.fromCharCode(65 + i); }
  function buildXlsx(which) { // 벽 결과표용. 처짐·부동침하·기울기는 dfout.js
    var ts = tables(which).filter(function (t) { return t.rows.length; }), z = DM.zip.writer(), HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', OD = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PK = 'http://schemas.openxmlformats.org/package/2006/';
    var colors = []; ts.forEach(function (t) { (t.sw || []).forEach(function (c) { if (colors.indexOf(c) < 0) colors.push(c); }); });
    // 서식: 0 기본 · 1 제목 · 2 작은 글씨 · 3 머리글 · 4 가운데 · 5 왼쪽 · 6 정수 · 7 소수 · 8~ 범례 색(글자색)
    var f = function (sz, b, c) { return '<font>' + (b ? '<b/>' : '') + '<sz val="' + sz + '"/><color rgb="FF' + c + '"/><name val="맑은 고딕"/><family val="3"/><charset val="129"/></font>'; };
    var xf = function (font, fill, bd, nf, al) { return '<xf numFmtId="' + nf + '" fontId="' + font + '" fillId="' + fill + '" borderId="' + bd + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="' + al + '" vertical="center"' + (bd ? ' wrapText="1"' : '') + '/></xf>'; };
    var side = ['left', 'right', 'top', 'bottom'].map(function (s) { return '<' + s + ' style="thin"><color rgb="FF808080"/></' + s + '>'; }).join('');
    var styles = HEAD + '<styleSheet xmlns="' + MAIN + '"><numFmts count="1"><numFmt numFmtId="170" formatCode="#,##0.0#"/></numFmts><fonts count="' + (4 + colors.length) + '">' + f(10, 0, '000000') + f(14, 1, '000000') + f(9, 0, '595959') + f(10, 1, '000000') + colors.map(function (c) { return f(10, 1, c.slice(1)); }).join('') + '</fonts>' +
      '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9D9D9"/><bgColor indexed="64"/></patternFill></fill></fills>' +
      '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>' + side + '<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="' + (8 + colors.length) + '">' + xf(0, 0, 0, 0, 'general') + xf(1, 0, 0, 0, 'left') + xf(2, 0, 0, 0, 'left') + xf(3, 2, 1, 0, 'center') + xf(0, 0, 1, 0, 'center') + xf(0, 0, 1, 0, 'left') + xf(0, 0, 1, 3, 'center') + xf(0, 0, 1, 170, 'center') + colors.map(function (c, i) { return xf(4 + i, 0, 1, 0, 'center'); }).join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    function cell(c, r, s, v) { var ref = colName(c) + r; return typeof v === 'number' ? '<c r="' + ref + '" s="' + s + '"><v>' + v + '</v></c>' : '<c r="' + ref + '" s="' + s + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>'; }
    ts.forEach(function (t, i) {
      var cols = t.sw ? [['색', 14]].concat(t.cols) : t.cols, last = colName(cols.length - 1), r = 4, body = '';
      body += '<row r="1" ht="24" customHeight="1">' + cell(0, 1, 1, t.title) + '</row><row r="2">' + cell(0, 2, 2, S.project.name + ' · ' + new Date().toLocaleDateString('ko-KR') + ' 출력') + '</row>';
      body += '<row r="4" ht="20" customHeight="1">' + cols.map(function (c, k) { return cell(k, 4, 3, c[0]); }).join('') + '</row>';
      t.rows.forEach(function (row, n) {
        r++; var vs = t.sw ? ['■■■'].concat(row) : row;
        body += '<row r="' + r + '">' + vs.map(function (v, k) { return cell(k, r, t.sw && !k ? 8 + colors.indexOf(t.sw[n]) : typeof v === 'number' ? (v % 1 ? 7 : 6) : cols[k][2] === 'l' ? 5 : 4, v); }).join('') + '</row>';
      });
      if (t.note) body += '<row r="' + (r + 2) + '">' + cell(0, r + 2, 2, t.note) + '</row>';
      z.add('xl/worksheets/sheet' + (i + 1) + '.xml', HEAD + '<worksheet xmlns="' + MAIN + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"' + (i ? '' : ' tabSelected="1"') + '><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A5" sqref="A5"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="17"/>' +
        '<cols>' + cols.map(function (c, k) { return '<col min="' + (k + 1) + '" max="' + (k + 1) + '" width="' + Math.max(8, Math.round(c[1] * 0.58)) + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' + body + '</sheetData>' +
        '<mergeCells count="1"><mergeCell ref="A1:' + last + '1"/></mergeCells><printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/></worksheet>');
    });
    z.add('xl/styles.xml', styles);
    z.add('xl/workbook.xml', HEAD + '<workbook xmlns="' + MAIN + '" xmlns:r="' + OD + '"><sheets>' + ts.map(function (t, i) { return '<sheet name="' + esc(t.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets><definedNames>' +
      ts.map(function (t, i) { return '<definedName name="_xlnm.Print_Titles" localSheetId="' + i + '">\'' + esc(t.name) + '\'!$4:$4</definedName>'; }).join('') + '</definedNames></workbook>');
    z.add('xl/_rels/workbook.xml.rels', HEAD + '<Relationships xmlns="' + PK + 'relationships">' + ts.map(function (t, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + OD + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') + '<Relationship Id="rId' + (ts.length + 1) + '" Type="' + OD + '/styles" Target="styles.xml"/></Relationships>');
    z.add('_rels/.rels', HEAD + '<Relationships xmlns="' + PK + 'relationships"><Relationship Id="rId1" Type="' + OD + '/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    var CT = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
    z.add('[Content_Types].xml', HEAD + '<Types xmlns="' + PK + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' + CT + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + CT + 'styles+xml"/>' +
      ts.map(function (t, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + CT + 'worksheet+xml"/>'; }).join('') + '</Types>');
    return z.blob(XLSX).then(function (b) { return { blob: b, name: DM.safeName(S.project.name) + '_' + bookName(which) + '.xlsx', mime: XLSX }; });
  }

  /* ---------- PDF (A4 가로, 장비조사표 PDF 와 같은 모양) ---------- */
  var FONT = "'NanumGothic','나눔고딕','Malgun Gothic','Noto Sans KR','Noto Sans CJK KR',sans-serif";
  function pdfPages(which) {
    var MM = 200 / 25.4, PW = Math.round(297 * MM), PH = Math.round(210 * MM), M = 12 * MM, pages = [], cx, y, LH = 4.4 * MM;
    function font(sz, b) { cx.font = (b ? 'bold ' : '') + Math.round(sz * MM) + 'px ' + FONT; }
    function newPage() {
      var cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; cx = cv.getContext('2d');
      cx.fillStyle = '#fff'; cx.fillRect(0, 0, PW, PH); cx.textBaseline = 'middle'; cx.fillStyle = '#000'; font(5.6, true); cx.textAlign = 'left'; cx.fillText(bookName(which), M, M + 3 * MM);
      var tw = cx.measureText(bookName(which)).width; font(3.6); cx.fillText(S.project.name, M + tw + 6 * MM, M + 3.4 * MM);
      cx.textAlign = 'right'; cx.fillText(new Date().toLocaleDateString('ko-KR') + ' 출력', PW - M, M + 3.4 * MM);
      cx.strokeStyle = '#000'; cx.lineWidth = 0.5 * MM; cx.beginPath(); cx.moveTo(M, M + 8 * MM); cx.lineTo(PW - M, M + 8 * MM); cx.stroke();
      y = M + 13 * MM; pages.push(cv);
    }
    function wrap(t, max) { // 띄어쓰기에서 나누고, 한 낱말이 칸보다 길면 글자에서
      var out = [''];
      String(t).split(/( )/).forEach(function (w) {
        if (out[out.length - 1] && cx.measureText(out[out.length - 1] + w).width > max) out.push('');
        w.split('').forEach(function (c) { if (cx.measureText(out[out.length - 1] + c).width > max && out[out.length - 1]) out.push(''); out[out.length - 1] += c; });
      });
      return out.map(function (l) { return l.trim(); }).filter(Boolean);
    }
    function text(v) { return typeof v === 'number' ? v.toLocaleString('ko-KR', { maximumFractionDigits: 2 }) : String(v); }
    newPage();
    tables(which).forEach(function (t, ti) {
      var sum = t.cols.reduce(function (s, c) { return s + c[1]; }, 0), ws = t.cols.map(function (c) { return c[1] / sum * (PW - 2 * M); });
      function row(vals, o) {
        font(o && o.b ? 3.4 : 3.3, o && o.b);
        var ls = vals.map(function (v, i) { return wrap(text(v), ws[i] - (t.sw && !i && !o ? 16 : 3) * MM); }), hgt = Math.max(o && o.b ? 9 * MM : 7.5 * MM, Math.max.apply(null, ls.map(function (l) { return l.length; })) * LH + 2.4 * MM);
        if (y + hgt > PH - M - 6 * MM) { newPage(); if (!(o && o.b)) { head(true); font(3.3); } }
        var x = M;
        ls.forEach(function (l, i) {
          if (o && o.b) { cx.fillStyle = '#D9D9D9'; cx.fillRect(x, y, ws[i], hgt); }
          cx.strokeStyle = '#000'; cx.lineWidth = 0.18 * MM; cx.strokeRect(x, y, ws[i], hgt);
          var sw = o && o.sw && !i, left = !(o && o.b) && t.cols[i][2] === 'l';
          if (sw) { cx.fillStyle = o.sw; cx.fillRect(x + 2 * MM, y + hgt / 2 - 1.6 * MM, 10 * MM, 3.2 * MM); }
          cx.fillStyle = '#000'; cx.textAlign = left ? 'left' : 'center';
          l.forEach(function (s, k) { cx.fillText(s, left ? x + (sw ? 14 : 2) * MM : x + ws[i] / 2, y + hgt / 2 + (k - (l.length - 1) / 2) * LH); });
          x += ws[i];
        });
        y += hgt;
      }
      function head(cont) {
        font(4.4, true); cx.fillStyle = '#000'; cx.textAlign = 'left'; cx.fillText(t.title + (cont ? ' (이어서)' : '  —  ' + t.rows.length + '개'), M, y + 3 * MM); y += 7 * MM;
        row(t.cols.map(function (c) { return c[0]; }), { b: true });
      }
      if (ti && y > M + 13 * MM) y += 7 * MM;
      if (y + 32 * MM > PH - M) newPage();
      if (!t.rows.length) { font(4.4, true); cx.fillStyle = '#000'; cx.textAlign = 'left'; cx.fillText(t.title, M, y + 3 * MM); font(3.4); cx.fillText('조사한 것이 없습니다.', M, y + 10 * MM); y += 13 * MM; return; }
      head(false);
      t.rows.forEach(function (r, i) { row(r, t.sw ? { sw: t.sw[i] } : null); });
      if (t.note) { font(3); cx.fillStyle = '#444'; cx.textAlign = 'left'; wrap(t.note, PW - 2 * M).forEach(function (l) { if (y + 5 * MM > PH - M - 4 * MM) { newPage(); font(3); cx.fillStyle = '#444'; cx.textAlign = 'left'; } cx.fillText(l, M, y + 3.4 * MM); y += LH; }); }
    });
    pages.forEach(function (c, i) { var g = c.getContext('2d'); g.font = Math.round(3 * MM) + 'px ' + FONT; g.fillStyle = '#000'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText((i + 1) + ' / ' + pages.length, PW / 2, PH - M / 2); });
    return pages;
  }
  function buildPdf(which) {
    return pdfPages(which).reduce(function (ch, c) {
      return ch.then(function (arr) {
        return new Promise(function (res) { c.toBlob(res, 'image/jpeg', 0.92); }).then(function (b) { return b.arrayBuffer(); })
          .then(function (ab) { arr.push({ w: c.width, h: c.height, jpg: new Uint8Array(ab), long: 841.89 }); c.width = c.height = 0; return arr; });
      });
    }, Promise.resolve([])).then(function (p) { return { blob: PX.makePdf(p), name: DM.safeName(S.project.name) + '_' + bookName(which) + '.pdf', mime: 'application/pdf', pages: p.length }; });
  }

  /* ---------- 결과표 내보내기 창 ---------- */
  function openExport(which) {
    var ts = tables(which), n = ts.reduce(function (s, t) { return s + t.rows.length; }, 0), ms = ts.reduce(function (s, t) { return s + t.miss; }, 0);
    if (!n) { ui.toast('아직 찍은 마킹이 없습니다.'); return; }
    var fmt = 'xlsx', busy = false, sh, native = DM.fileOut.native(), status = h('p', { class: 'sub exp-status', role: 'status' }, '');
    function radio(val, title, desc) { return h('label', { class: 'exp-opt' }, h('input', { type: 'radio', name: 'dfr-f', checked: fmt === val, onchange: function () { fmt = val; } }), h('span', null, h('b', null, title), h('span', { class: 'sub' }, desc))); }
    function run(action) {
      if (busy) return; busy = true; status.textContent = '만드는 중…';
      Promise.resolve().then(function () { return fmt === 'pdf' ? buildPdf(which) : which === 'mwall' ? buildXlsx(which) : fmt === 'hwpx' ? DM.dfOut.hwpx() : DM.dfOut.xlsx(); }).then(function (out) {
        if (action === 'share' && !native && !DM.fileOut.canShare(out)) throw new Error('이 기기에서는 공유를 쓸 수 없습니다. [저장]을 눌러 주세요.');
        return DM.fileOut[action](out, function (t) { status.textContent = t; }).then(function (msg) { status.textContent = (msg || '공유 창을 열었습니다.') + ' (' + (out.pages ? out.pages + '쪽, ' : '') + ui.fmtBytes(out.blob.size) + ')'; });
      }).catch(function (e) { console.error(e); status.textContent = DM.describeError ? DM.describeError(e) : String(e && e.message || e); }).then(function () { busy = false; });
    }
    var body = h('div', { class: 'exp-body' },
      h('p', null, ts.filter(function (t) { return t.rows.length; }).map(function (t) { return t.name + ' ' + t.rows.length + '개'; }).join(' · ')),
      ms ? h('p', { class: 'dfx-miss', style: { margin: '0 0 8px' } }, '덜 적은 마킹이 ' + ms + '개 있습니다. 그 칸은 - 로 나갑니다.') : null,
      h('div', { class: 'exp-group' }, h('b', null, '형식'),
        radio('xlsx', '엑셀 (.xlsx)', which === 'mwall' ? '표마다 시트 하나. 값은 숫자로 들어가 고치거나 보고서에 붙일 수 있습니다' : '처짐·부동침하·기울기 시트. 계산식과 그래프가 들어 있어 값을 고치면 함께 바뀝니다'),
        which === 'mwall' ? null : radio('hwpx', '보고서용 한글 표 (.hwpx)', '처짐·부동침하·기울기 표와 그래프. 표를 복사해 보고서에 붙이세요 (표 번호는 보고서에 맞게 고치기)'),
        radio('pdf', 'PDF', 'A4 가로. 인쇄·확인용')), status);
    sh = ui.sheet(bookName(which) + ' 내보내기', body, [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '닫기'),
      h('button', { class: 'btn', onclick: function () { run('share'); } }, native ? '공유 (카톡·메일 등)' : '공유'),
      h('button', { class: 'btn primary grow', onclick: function () { run('save'); } }, native ? '다운로드 폴더에 저장' : '저장 (다운로드)')]);
  }
  DM.dfReport = { MAPS: MAPS, prep: prep, floorDxf: floorDxf, tables: tables, buildXlsx: buildXlsx, buildPdf: buildPdf, openExport: openExport, geo: geo };
})(window.DM = window.DM || {});
