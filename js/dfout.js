/* 변위·변형(부재 처짐 · 부동침하 · 기울기) 결과를 원래 쓰던 엑셀 모양과 보고서용 한글 표로 (2026-12-29 사용자 "부동침하 점 사이 거리는 앱이 계산하는 방식으로 해줘")
   - 엑셀: 사용자가 쓰던 04 처짐 · 05 부동침하 · 06 기울기 시트와 같은 칸·색·계산식·그래프. 적은 값은 '측정값' 시트, 결과 시트는 그 값을 계산식으로 읽음 → 고치면 등급·추세선·그래프가 함께 바뀜
   - 한글: 처짐·기울기는 계룡대 보고서 표, 부동침하는 추세선·그래프가 있는 GFC 보고서 표
   - 처짐: 같은 자리의 X·Y 마킹 둘을 한 구간으로 묶음. 값은 첫 점을 0 으로 한 차이(값 − 첫 값), 1/X 는 버림
   - 부동침하: 점 사이 거리 = 도면에 찍은 자리 비율 × 경간(10mm 단위). 값은 첫 값 − 값, 추세선 = |1 ÷ 기울기|. 등급은 최대변위차로만
   - 등급 경계는 앱(보고서·해설서) 기준. 엑셀 표시는 A~E, 한글은 a~e */
(function (DM) {
  'use strict';
  var S = DM.store, D = DM.deform, XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  var TITLE = { sag: '<표 3.8.4> 부재 처짐 조사 결과', settle: '<표 3.8.5> 부동침하 조사 결과', tilt: '<표 3.8.6> 건축물 기울기 조사 결과' };
  function num(v) { var s = String(v == null ? '' : v).replace(/,/g, '').trim(), n = parseFloat(s); return s === '' || s === '-' || !isFinite(n) ? null : n; }
  function rd(n) { return Math.round(n * 1000) / 1000; }
  function big(n) { return n == null ? '-' : n.toLocaleString('ko-KR', { maximumFractionDigits: 3 }); }

  /* ---------- 자료 ---------- */
  function box(r) { var x = r.p.map(function (q) { return q.x; }), y = r.p.map(function (q) { return q.y; }); return [Math.min.apply(null, x), Math.min.apply(null, y), Math.max.apply(null, x), Math.max.apply(null, y)]; }
  function pairScore(a, b) { // 같은 구간의 X·Y 인가: 2 이름·구간이 같음, 1 두 선이 만남, 0 아님
    if (a.floor !== b.floor || a.dir === b.dir) return 0;
    if ((a.name || '') !== (b.name || '') && a.name && b.name) return 0;
    if ((a.member || '') !== (b.member || '')) return 0;
    if ((a.span && a.span === b.span) || (a.name && a.name === b.name)) return 2;
    var p = box(a), q = box(b), e = 0.004;
    return p[0] <= q[2] + e && q[0] <= p[2] + e && p[1] <= q[3] + e && q[1] <= p[3] + e ? 1 : 0;
  }
  function uniq(a) { return a.filter(function (v, i) { return v && a.indexOf(v) === i; }); }
  function sagLine(r) {
    if (!r) return null;
    var c = D.calc(r), v = [0, 1, 2].map(function (i) { return r.p[i] ? num(r.p[i].v) : null; }), full = v.every(function (x) { return x != null; });
    return { r: r, v: v, full: full, rel: v.map(function (x) { return x == null || v[0] == null ? null : rd(x - v[0]); }), d: c.d, L: num(r.L), X: c.X, grade: c.grade, fixed: r.grade || '', sound: !!r.sound, memo: r.memo || '' };
  }
  function data() {
    var all = D.all(), top = DM.floorsTopDown((S.project.floors || []).slice()), used = {}, sag = [];
    var rows = all.filter(function (r) { return r.kind === 'sag'; }).map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) { return top.indexOf(a.r.floor) - top.indexOf(b.r.floor) || a.i - b.i; }).map(function (o) { return o.r; });
    [2, 1].forEach(function (lv) { rows.forEach(function (a, i) { if (used[a.id]) return; for (var k = i + 1; k < rows.length; k++) if (!used[rows[k].id] && pairScore(a, rows[k]) === lv) { used[a.id] = rows[k]; used[rows[k].id] = 'x'; return; } }); });
    rows.forEach(function (a) {
      if (used[a.id] === 'x') return;
      var b = used[a.id] || null, x = a.dir === 'Y' ? b : a, y = a.dir === 'Y' ? a : b, two = [x, y].filter(Boolean);
      sag.push({ floor: a.floor, member: uniq(two.map(function (r) { return [r.name, r.member].filter(Boolean).join(' '); })).join(', '), span: uniq(two.map(function (r) { return r.span; })).join(' / '), lines: [sagLine(x), sagLine(y)] });
    });
    var settle = all.filter(function (r) { return r.kind === 'settle'; }).map(function (r) {
      var c = D.calc(r), l = num(r.l), n = r.p.length, k = r.dir === 'Y' ? 'y' : 'x', a = n ? r.p[0][k] : 0, w = n > 1 ? r.p[n - 1][k] - a : 0;
      var base = null, p = r.p.map(function (q, i) {
        var v = num(q.v), x = l == null || n < 2 ? null : i === n - 1 ? l : Math.min(l, Math.round((w > 0 ? (q[k] - a) / w : i / (n - 1)) * l / 10) * 10);
        if (v != null && base == null) base = v;
        return { x: x, v: v, rel: v == null ? null : rd(base - v) };
      });
      var ok = p.filter(function (q) { return q.x != null && q.v != null; }), mx = 0, my = 0, a1 = 0, a2 = 0;
      ok.forEach(function (q) { mx += q.x / ok.length; my += q.rel / ok.length; }); ok.forEach(function (q) { a1 += (q.x - mx) * (q.rel - my); a2 += (q.x - mx) * (q.x - mx); });
      var sl = ok.length > 1 && a2 ? a1 / a2 : null; if (sl != null && Math.abs(sl) < 1e-9) sl = 0;
      return { r: r, floor: r.floor, member: r.member || '', span: r.span || '', p: p, d: c.d, l: l, X: c.X, trend: sl ? Math.abs(1 / sl) : null, sl: sl, b0: my - (sl || 0) * mx, grade: c.grade, fixed: r.grade || '', memo: r.memo || '' };
    });
    var tilt = all.filter(function (r) { return r.kind === 'tilt'; }).map(function (r) { var c = D.calc(r); return { no: r.no, face: r.face, arrow: r.arrow, d: c.d, H: num(r.H), X: c.X, grade: c.grade, fixed: r.grade || '', memo: r.memo || '' }; });
    return { sag: sag, settle: settle, tilt: tilt };
  }
  function limit(vs) { var m = 0; vs.forEach(function (v) { if (v != null) m = Math.max(m, Math.abs(v)); }); return Math.max(30, Math.ceil(m / 30) * 30); } // 그래프 세로 눈금: ±30, 넘으면 ±60 · ±90 …
  function step(lim) { return lim / 3; }
  function tall(t, mm) { var n = 0; String(t || '').split('\n').forEach(function (s) { n += Math.max(1, Math.ceil((s.length * 1.9 + s.replace(/[^\u3131-\uD79D]/g, '').length * 1.4) / mm)); }); return n * 5.3; } // 엑셀 줄 높이 어림 (10pt 한글 3.3 · 영문 1.9mm)

  /* ---------- 엑셀 ---------- */
  var HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', OX = 'http://schemas.openxmlformats.org/', MAIN = OX + 'spreadsheetml/2006/main', OD = OX + 'officeDocument/2006/relationships', PK = OX + 'package/2006/', DR = OX + 'drawingml/2006/';
  function esc(s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function A(c, r) { return String.fromCharCode(65 + c) + r; }
  function Book() {
    var fonts = [], fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], nfs = [], xfs = [], sheets = [], names = [];
    function idx(a, v) { var i = a.indexOf(v); return i < 0 ? a.push(v) - 1 : i; }
    function font(b, sz, c) { return idx(fonts, '<font>' + (b ? '<b/>' : '') + '<sz val="' + sz + '"/><color rgb="FF' + c + '"/><name val="나눔고딕"/><family val="3"/><charset val="129"/></font>'); }
    function style(o) { // { b 굵게, f 바탕색, nf 숫자 모양, al, nb 테두리 없음, sz, c }
      o = o || {};
      var fi = o.f ? idx(fills, '<fill><patternFill patternType="solid"><fgColor rgb="FF' + o.f + '"/><bgColor indexed="64"/></patternFill></fill>') : 0, n = o.nf ? 170 + idx(nfs, o.nf) : 0;
      return idx(xfs, '<xf numFmtId="' + n + '" fontId="' + font(o.b, o.sz || 10, o.c || '000000') + '" fillId="' + fi + '" borderId="' + (o.nb ? 0 : 1) + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="' + (o.al || 'center') + '" vertical="center" wrapText="1"/></xf>');
    }
    font(0, 10, '000000'); style({ nb: 1, al: 'general' });
    function Sheet(name, cols, o) { // cols: 폭(mm)
      var cells = {}, hs = {}, mg = [], charts = [], brk = [], q = "'" + name + "'!";
      var sh = {
        name: name, q: q, charts: charts,
        // v: 숫자·글자·null(빈칸) / { f: 계산식, v: 계산된 값 }
        set: function (c, r, v, st) { (cells[r] = cells[r] || {})[c] = { v: v, s: style(st) }; return sh; },
        merge: function (c, r, cs, rs, v, st) { for (var i = 0; i < rs; i++) for (var k = 0; k < cs; k++) sh.set(c + k, r + i, i || k ? null : v, st); if (cs * rs > 1) mg.push(A(c, r) + ':' + A(c + cs - 1, r + rs - 1)); return sh; },
        cut: function (r) { brk.push(r); return sh; }, // 이 줄 아래에서 쪽 나누기
        height: function (r, mm) { hs[r] = mm; return sh; },
        xml: function (first) {
          var rows = Object.keys(cells).map(Number).sort(function (a, b) { return a - b; });
          return HEAD + '<worksheet xmlns="' + MAIN + '" xmlns:r="' + OD + '"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"' + (first ? ' tabSelected="1"' : '') + '>' + (o.freeze ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/>' : '') + '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15" customHeight="1"/>' +
            '<cols>' + cols.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + rd(Math.round(w * 96 / 25.4) / 7) + '" customWidth="1"/>'; }).join('') + '</cols><sheetData>' +
            rows.map(function (r) {
              return '<row r="' + r + '" ht="' + (hs[r] ? rd(hs[r] * 72 / 25.4) : 15) + '" customHeight="1">' + Object.keys(cells[r]).map(Number).sort(function (a, b) { return a - b; }).map(function (c) {
                var e = cells[r][c], v = e.v, at = '<c r="' + A(c, r) + '" s="' + e.s + '"', f = '';
                if (v && typeof v === 'object') { f = '<f>' + esc(v.f) + '</f>'; v = v.v; if (typeof v !== 'number') return at + ' t="str">' + f + '<v>' + esc(v == null ? '' : v) + '</v></c>'; }
                return v == null ? at + '/>' : typeof v === 'number' ? at + '>' + f + '<v>' + v + '</v></c>' : at + ' t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
              }).join('') + '</row>';
            }).join('') + '</sheetData>' + (mg.length ? '<mergeCells count="' + mg.length + '">' + mg.map(function (m) { return '<mergeCell ref="' + m + '"/>'; }).join('') + '</mergeCells>' : '') +
            '<printOptions horizontalCentered="1"/><pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="' + (o.wide ? 'landscape' : 'portrait') + '" fitToHeight="0"/>' + (brk.length ? '<rowBreaks count="' + brk.length + '" manualBreakCount="' + brk.length + '">' + brk.map(function (b) { return '<brk id="' + b + '" max="16383" man="1"/>'; }).join('') + '</rowBreaks>' : '') + (charts.length ? '<drawing r:id="rId1"/>' : '') + '</worksheet>';
        },
      };
      if (o.freeze) names.push('<definedName name="_xlnm.Print_Titles" localSheetId="' + sheets.length + '">' + esc(q) + '$1:$1</definedName>');
      sheets.push(sh); return sh;
    }
    function done() {
      var z = DM.zip.writer(), CT = 'application/vnd.openxmlformats-officedocument.', over = '', nd = 0, nc = 0, rel = function (list) { return HEAD + '<Relationships xmlns="' + PK + 'relationships">' + list.map(function (l, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + OD + '/' + l[0] + '" Target="' + l[1] + '"/>'; }).join('') + '</Relationships>'; };
      var put = function (n, x, ct) { z.add(n, x); over += '<Override PartName="/' + n + '" ContentType="' + CT + ct + '+xml"/>'; };
      sheets.forEach(function (sh, i) {
        put('xl/worksheets/sheet' + (i + 1) + '.xml', sh.xml(!i), 'spreadsheetml.worksheet');
        if (!sh.charts.length) return;
        nd++; z.add('xl/worksheets/_rels/sheet' + (i + 1) + '.xml.rels', rel([['drawing', '../drawings/drawing' + nd + '.xml']]));
        put('xl/drawings/drawing' + nd + '.xml', HEAD + '<xdr:wsDr xmlns:xdr="' + DR + 'spreadsheetDrawing" xmlns:a="' + DR + 'main">' + sh.charts.map(function (c, k) {
          var pt = function (t, p) { return '<xdr:' + t + '><xdr:col>' + p[0] + '</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>' + p[1] + '</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:' + t + '>'; };
          return '<xdr:twoCellAnchor>' + pt('from', c.from) + pt('to', c.to) + '<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="' + (k + 2) + '" name="그래프 ' + (k + 1) + '"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="' + DR + 'chart"><c:chart xmlns:c="' + DR + 'chart" xmlns:r="' + OD + '" r:id="rId' + (k + 1) + '"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>';
        }).join('') + '</xdr:wsDr>', 'drawing');
        z.add('xl/drawings/_rels/drawing' + nd + '.xml.rels', rel(sh.charts.map(function (c) { nc++; put('xl/charts/chart' + nc + '.xml', c.xml, 'drawingml.chart'); return ['chart', '../charts/chart' + nc + '.xml']; })));
      });
      put('xl/styles.xml', HEAD + '<styleSheet xmlns="' + MAIN + '"><numFmts count="' + nfs.length + '">' + nfs.map(function (f, i) { return '<numFmt numFmtId="' + (170 + i) + '" formatCode="' + esc(f) + '"/>'; }).join('') + '</numFmts><fonts count="' + fonts.length + '">' + fonts.join('') + '</fonts><fills count="' + fills.length + '">' + fills.join('') + '</fills>' +
        '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>' + ['left', 'right', 'top', 'bottom'].map(function (s) { return '<' + s + ' style="thin"><color auto="1"/></' + s + '>'; }).join('') + '<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="' + xfs.length + '">' + xfs.join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>', 'spreadsheetml.styles');
      put('xl/workbook.xml', HEAD + '<workbook xmlns="' + MAIN + '" xmlns:r="' + OD + '"><sheets>' + sheets.map(function (s, i) { return '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets><definedNames>' + names.join('') + '</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>', 'spreadsheetml.sheet.main');
      z.add('xl/_rels/workbook.xml.rels', rel(sheets.map(function (s, i) { return ['worksheet', 'worksheets/sheet' + (i + 1) + '.xml']; }).concat([['styles', 'styles.xml']])));
      z.add('_rels/.rels', rel([['officeDocument', 'xl/workbook.xml']]));
      z.add('[Content_Types].xml', HEAD + '<Types xmlns="' + PK + 'content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' + over + '</Types>');
      return z.blob(XLSX);
    }
    return { sheet: Sheet, name: function (n, ref) { names.push('<definedName name="' + n + '">' + esc(ref) + '</definedName>'); }, done: done };
  }

  /* 엑셀 그래프 (진짜 차트 — 값을 고치면 따라 바뀜) */
  function numRef(tag, f, vs) { return '<c:' + tag + '><c:numRef><c:f>' + esc(f) + '</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="' + vs.length + '"/>' + vs.map(function (v, i) { return v == null ? '' : '<c:pt idx="' + i + '"><c:v>' + v + '</c:v></c:pt>'; }).join('') + '</c:numCache></c:numRef></c:' + tag + '>'; }
  function ln(c, w) { return '<c:spPr><a:ln w="' + w + '" cap="rnd"><a:solidFill><a:srgbClr val="' + c + '"/></a:solidFill><a:round/></a:ln></c:spPr>'; }
  function mark(c) { return '<c:marker><c:symbol val="circle"/><c:size val="5"/><c:spPr><a:solidFill><a:srgbClr val="' + c + '"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="' + c + '"/></a:solidFill></a:ln></c:spPr></c:marker>'; }
  function axis(tag, id, cross, pos, o) {
    var tx = '<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="595959"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="ko-KR"/></a:p></c:txPr>';
    return '<c:' + tag + '><c:axId val="' + id + '"/><c:scaling><c:orientation val="minMax"/>' + (o.max != null ? '<c:max val="' + o.max + '"/><c:min val="' + o.min + '"/>' : '') + '</c:scaling><c:delete val="0"/><c:axPos val="' + pos + '"/>' + (o.grid ? '<c:majorGridlines>' + ln('D9D9D9', 9525) + '</c:majorGridlines>' : '') +
      (o.title ? '<c:title><c:tx><c:rich><a:bodyPr' + (pos === 'l' ? ' rot="-5400000" vert="horz"' : '') + '/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900" b="0"/></a:pPr><a:r><a:rPr lang="ko-KR" sz="900" b="0"/><a:t>' + o.title + '</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title>' : '') +
      '<c:numFmt formatCode="#,##0" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="' + (pos === 'b' && tag === 'valAx' ? 'low' : 'nextTo') + '"/>' + ln('BFBFBF', 9525) + tx + '<c:crossAx val="' + cross + '"/><c:crosses val="autoZero"/>' +
      (tag === 'catAx' ? '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/>' : '<c:crossBetween val="' + (o.between || 'midCat') + '"/>' + (o.unit ? '<c:majorUnit val="' + o.unit + '"/>' : '')) + '</c:' + tag + '>';
  }
  function chart(plot, lay) { // lay: 그림 안에서 그래프 자리 [왼, 위, 폭, 높이] (0~1)
    return HEAD + '<c:chartSpace xmlns:c="' + DR + 'chart" xmlns:a="' + DR + 'main" xmlns:r="' + OD + '"><c:roundedCorners val="0"/><c:chart><c:autoTitleDeleted val="1"/><c:plotArea>' + (lay ? '<c:layout><c:manualLayout><c:layoutTarget val="inner"/><c:xMode val="edge"/><c:yMode val="edge"/>' + ['x', 'y', 'w', 'h'].map(function (k, i) { return '<c:' + k + ' val="' + lay[i] + '"/>'; }).join('') + '</c:manualLayout></c:layout>' : '<c:layout/>') + plot + '</c:plotArea><c:legend><c:legendPos val="r"/><c:overlay val="0"/></c:legend><c:plotVisOnly val="0"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:chartSpace>';
  }
  var BLUE = '4472C4', ORANGE = 'ED7D31';
  function sagChart(sh, r, g) {
    var lim = limit(g.lines[0] && g.lines[0].full ? g.lines[0].rel : []); if (g.lines[1] && g.lines[1].full) lim = Math.max(lim, limit(g.lines[1].rel));
    return chart('<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>' + g.lines.map(function (l, i) {
      if (!l || !l.full) return ''; var c = i ? ORANGE : BLUE;
      return '<c:ser><c:idx val="' + i + '"/><c:order val="' + i + '"/><c:tx><c:v>' + 'XY'[i] + '</c:v></c:tx>' + ln(c, 28575) + mark(c) + numRef('val', sh.q + '$E$' + (r + i) + ':$G$' + (r + i), l.rel) + '<c:smooth val="0"/></c:ser>';
    }).join('') + '<c:marker val="1"/><c:axId val="101"/><c:axId val="102"/></c:lineChart>' + axis('catAx', 101, 102, 'b', {}) + axis('valAx', 102, 101, 'l', { max: lim, min: -lim, unit: step(lim), grid: 1, between: 'between' }), [0.07, 0.1, 0.8, 0.8]);
  }
  function settleChart(sh, r, g) {
    var n = g.p.length, lim = limit(g.p.map(function (q) { return q.rel; })), f = function (c) { return sh.q + '$' + c + '$' + r + ':$' + c + '$' + (r + n - 1); };
    return chart('<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/><c:ser><c:idx val="0"/><c:order val="0"/><c:tx><c:v>측정값</c:v></c:tx>' + ln('0000FF', 19050) + mark('0000FF') +
      '<c:trendline><c:name>추세선</c:name>' + ln('7F7F7F', 9525) + '<c:trendlineType val="linear"/><c:dispRSqr val="0"/><c:dispEq val="0"/></c:trendline>' + numRef('xVal', f('C'), g.p.map(function (q) { return q.x; })) + numRef('yVal', f('D'), g.p.map(function (q) { return q.rel; })) + '<c:smooth val="0"/></c:ser><c:axId val="101"/><c:axId val="102"/></c:scatterChart>' +
      axis('valAx', 101, 102, 'b', { grid: 1, title: '측정거리(mm)', max: g.l || undefined, min: 0 }) + axis('valAx', 102, 101, 'l', { max: lim, min: -lim, unit: step(lim), grid: 1, title: '상대 변위(mm)' }));
  }

  function xlsx() {
    var d = data(), B = Book(), up = function (g) { return String(g || '').toUpperCase(); }, big3 = function (v) { return v != null && v % 1 ? '#,##0.0##' : '#,##0'; }, N = '#,##0_ ', V = 'General', F1 = '"1/"#,##0';
    if (!d.sag.length && !d.settle.length && !d.tilt.length) throw new Error('아직 찍은 마킹이 없습니다.');
    // 결과 시트를 먼저, 적은 값은 뒤에
    var s1 = d.sag.length && B.sheet('처짐', [14, 26, 33, 14, 14, 14, 14, 14, 18.3, 18.3, 14, 26], { freeze: 1 }), s2 = d.settle.length && B.sheet('부동침하', [30, 9.8, 22.5, 22.5, 22.5, 22.5, 22.5, 5.6, 18.3].concat([0, 0, 0, 0, 0, 0, 0, 0, 0, 0].map(function () { return 18.3; })), { wide: 1 }), s3 = d.tilt.length && B.sheet('기울기', [18.3, 9.8, 18.3, 18.5, 18.5, 19.8, 18.3, 40], { freeze: 1 });
    var i1 = s1 && B.sheet('처짐 측정값', [16, 14, 26, 33, 14, 16, 16, 16, 20], { freeze: 1 }), i2 = s2 && B.sheet('부동침하 측정값', [16, 40, 12, 20, 20, 20, 40], { freeze: 1 }), S0 = B.sheet('평가기준', [48, 30, 30, 30, 30, 30], {});
    var IN = 'FFF2CC'; // 노란 칸 = 고쳐도 되는 칸 (앱에서 적은 값)

    if (s1) {
      [['층', 'FF0000'], ['부재', 'A162D0'], ['구간', 'FFC000'], ['방향', 'FFFF00'], ['in', '92D050'], ['center', '00B050'], ['out', 'B4C6E7'], ['변형량', 'F8CBAD'], ['측정간격', 'FFE699'], ['1/X(X값)', 'C6E0B4'], ['판정', 'FFCC99'], ['비고', '70AD47']].forEach(function (c, i) { s1.set(i, 1, c[0], { b: 1, f: c[1] }); }); s1.height(1, 10.6);
      ['번호', '층', '부재', '구간', '방향', 'in', 'center', 'out', '측정간격'].forEach(function (t, i) { i1.set(i, 1, t, { b: 1, f: 'D9D9D9' }); }); i1.height(1, 8);
      var r = 2, w = 2;
      d.sag.forEach(function (g, gi) {
        if (gi && gi % 8 === 0) s1.cut(r - 1); // 한 쪽에 8구간
        s1.merge(0, r, 1, 7, g.floor).merge(1, r, 1, 7, g.member || '-').merge(2, r, 1, 7, g.span || '-');
        g.lines.forEach(function (l, k) {
          var y = r + k, x = 'XY'[k];
          s1.set(3, y, x);
          if (!l) { for (var c = 4; c < 11; c++) s1.set(c, y, '-'); return; }
          var q = i1.q, H = A(7, y), J = A(9, y);
          i1.set(0, w, D.label(l.r.no, 'sag')).set(1, w, g.floor).set(2, w, g.member || '-').set(3, w, l.r.span || g.span || '-').set(4, w, x);
          l.v.forEach(function (v, i) {
            i1.set(5 + i, w, v, { f: IN, nf: V });
            s1.set(4 + i, y, { f: 'IF(OR(' + q + '$F' + w + '="",' + q + A(5 + i, w) + '=""),"",ROUND(' + q + A(5 + i, w) + '-' + q + '$F' + w + ',3))', v: l.rel[i] });
          });
          i1.set(8, w, l.L, { f: IN, nf: big3(l.L) });
          s1.set(7, y, { f: 'IF(OR(E' + y + '="",F' + y + '="",G' + y + '=""),"",ROUND((E' + y + '+G' + y + ')/2-F' + y + ',1))', v: l.d }, { nf: '0.0' });
          s1.set(8, y, { f: 'IF(' + q + 'I' + w + '="","",' + q + 'I' + w + ')', v: l.L }, { nf: N });
          s1.set(9, y, { f: 'IF(OR(' + H + '="",I' + y + '=""),"",IF(' + H + '=0,"-",ROUNDDOWN(ABS(I' + y + '/' + H + '),0)))', v: l.X == null ? null : l.X === Infinity ? '-' : Math.floor(l.X + 1e-9) }, { nf: N });
          var ok = l.sound ? 'A' : 'B';
          s1.set(10, y, l.fixed ? up(l.fixed) : { f: 'IF(' + J + '="","",IF(' + J + '="-","' + ok + '",' + (l.sound ? 'IF(' + J + '>=480,"A",VLOOKUP(' + J + ',판정,2))' : 'VLOOKUP(' + J + ',판정,2)') + '))', v: up(l.grade) });
          w++;
        });
        s1.merge(3, r + 2, 8, 5, null).merge(11, r, 1, 7, uniq(g.lines.map(function (l) { return l && l.memo; })).join('\n') || null);
        if (g.lines.some(function (l) { return l && l.full; })) s1.charts.push({ from: [3, r + 1], to: [11, r + 6], xml: sagChart(s1, r, g) });
        r += 7;
      });
    }
    if (s2) {
      ['번호', '위치', 'No.', '측정간격', '측정거리', '측정값', '비고'].forEach(function (t, i) { i2.set(i, 1, t, { b: 1, f: 'D9D9D9' }); }); i2.height(1, 8);
      var y0 = 1, z0 = 2, G = '92D050', Y = 'FFD966', used = 0;
      d.settle.forEach(function (g) {
        var n = g.p.length, tl = (Math.max(3 + n, 12) + 2) * 5.3;
        if (used && used + tl > 300) { s2.cut(y0 - 1); used = 0; } used += tl; // 구간 중간에서 쪽이 나뉘지 않게
        var t = y0 + 3, e = t + n - 1, q = i2.q, vs = q + '$F$' + z0 + ':$F$' + (z0 + n - 1), C = 'C' + t + ':C' + e, DD = 'D' + t + ':D' + e, at = [g.floor + ' ' + g.member, g.span].filter(Boolean).join('\n');
        s2.merge(0, y0, 1, 3, '구분', { b: 1, f: 'FF0000' }).merge(1, y0, 1, 3, 'No.', { b: 1, f: 'FFC000' }).merge(2, y0, 1, 3, '측정거리', { b: 1, f: 'FFFF00' }).merge(3, y0, 4, 1, '경사 또는 부동침하', { b: 1, f: '00B0F0' })
          .merge(3, y0 + 1, 1, 2, '측정값', { b: 1, f: G }).merge(4, y0 + 1, 2, 1, '침하기울기', { b: 1, f: G }).set(4, y0 + 2, '최대변위차', { b: 1, f: G }).set(5, y0 + 2, '추세선', { b: 1, f: G }).merge(6, y0 + 1, 1, 2, '평가등급', { b: 1, f: G });
        s2.merge(8, y0, 11, 2, '기초 및 지반침하 측정결과 그래프', { b: 1, f: Y }).merge(8, y0 + 2, 1, 10, '측정\n결과', { b: 1, f: Y }).merge(9, y0 + 2, 10, 10, null);
        i2.merge(6, z0, 1, n, g.memo || null).merge(0, z0, 1, n, D.label(g.r.no, 'settle')).merge(1, z0, 1, n, at || '-');
        s2.merge(0, t, 1, n, at || '-');
        var need = Math.max(5.3, tall(at, 28) / n), nd2 = Math.max(5.3, tall(at, 38) / n, tall(g.memo, 38) / n);
        g.p.forEach(function (p, i) {
          s2.height(t + i, need); i2.height(z0 + i, nd2);
          var a = z0 + i, b = t + i, x0 = i ? g.p[i - 1].x : 0;
          i2.set(2, a, i + 1).set(3, a, p.x == null ? null : rd(p.x - x0), { f: IN, nf: big3(p.x) }).set(4, a, { f: 'IF(D' + a + '="","",' + (i ? 'N(E' + (a - 1) + ')+' : '') + 'D' + a + ')', v: p.x }, { nf: big3(p.x) }).set(5, a, p.v, { f: IN, nf: V });
          s2.set(1, b, i + 1).set(2, b, { f: q + 'E' + a, v: p.x }, { nf: N }).set(3, b, { f: 'IF(' + q + 'F' + a + '="","",ROUND(INDEX(' + vs + ',MATCH(TRUE,INDEX(ISNUMBER(' + vs + '),0),0))-' + q + 'F' + a + ',3))', v: p.rel });
        });
        var gap = 'ROUND(MAX(' + DD + ')-MIN(' + DD + '),1)', few = 'OR(COUNT(' + DD + ')<2,MAX(' + C + ')=0)';
        s2.merge(4, t, 1, n, { f: 'IF(' + few + ',"",IF(' + gap + '=0,"-",MAX(' + C + ')/' + gap + '))', v: g.X == null ? null : g.X === Infinity ? '-' : g.X }, { nf: F1 })
          .merge(5, t, 1, n, { f: 'IF(' + few + ',"",IFERROR(ABS(1/ROUND(SLOPE(' + DD + ',' + C + '),9)),"-"))', v: g.sl == null ? null : g.trend == null ? '-' : g.trend }, { nf: F1 })
          .merge(6, t, 1, n, g.fixed ? up(g.fixed) : { f: 'IF(E' + t + '="","",IF(E' + t + '="-","A",VLOOKUP(E' + t + ',기울기기준,2)))', v: up(g.grade) });
        if (g.p.filter(function (p) { return p.x != null && p.v != null; }).length > 1) s2.charts.push({ from: [9, y0 + 1], to: [19, y0 + 11], xml: settleChart(s2, t, g) });
        y0 += Math.max(3 + n, 12) + 2; z0 += n;
      });
    }
    if (s3) {
      ['위치', 'No.', '변위방향', '변형량', '측정높이', '1/X(X값)', '판정', '비고'].forEach(function (t, i) { s3.set(i, 1, t, { b: 1, f: '8497B0' }); }); s3.height(1, 10.6);
      d.tilt.forEach(function (g, i) {
        var y = i + 2, f = 'D6DCE4';
        s3.set(0, y, g.face).set(1, y, g.no, { f: f }).set(2, y, g.arrow).set(3, y, g.d, { nf: V }).set(4, y, g.H, { nf: N })
          .set(5, y, { f: 'IF(OR(D' + y + '="",E' + y + '=""),"",IF(D' + y + '=0,"-",ABS(E' + y + '/D' + y + ')))', v: g.X == null ? null : g.X === Infinity ? '-' : g.X }, { f: f, nf: N })
          .set(6, y, g.fixed ? up(g.fixed) : { f: 'IF(F' + y + '="","",IF(F' + y + '="-","A",VLOOKUP(F' + y + ',기울기기준,2)))', v: up(g.grade) }, { f: f }).set(7, y, g.memo || null).height(y, Math.max(5.3, tall(g.memo, 38)));
      });
    }
    // 평가기준: 결과 시트가 읽는 표 (보고서·해설서 표 6.34, 6.35)
    var hd = { b: 1, f: 'D9D9D9' };
    ['평가등급', 'A', 'B', 'C', 'D', 'E'].forEach(function (t, i) { S0.set(i, 1, t, hd); });
    ['부재 처짐', 'L/480 이하\n(경미한 손상도 없음)', 'L/480 이하\n(기본)', 'L/480 초과\nL/240 이하', 'L/240 초과\nL/150 이하', 'L/150 초과'].forEach(function (t, i) { S0.set(i, 2, t); });
    ['기울기 · 부동침하', '1/750 이내', '1/750 초과\n1/500 이내', '1/500 초과\n1/250 이내', '1/250 초과\n1/150 이내', '1/150 초과'].forEach(function (t, i) { S0.set(i, 3, t); }); S0.height(2, 12).height(3, 12);
    S0.set(0, 5, '처짐 1/X 의 X (이상)', hd).set(1, 5, '판정', hd); [[0, 'E'], [150, 'D'], [240, 'C'], [480, 'B']].forEach(function (v, i) { S0.set(0, 6 + i, v[0]).set(1, 6 + i, v[1]); });
    S0.set(0, 11, '기울기 · 부동침하 X (이상)', hd).set(1, 11, '판정', hd); [[0, 'E'], [150, 'D'], [250, 'C'], [500, 'B'], [750, 'A']].forEach(function (v, i) { S0.set(0, 12 + i, v[0]).set(1, 12 + i, v[1]); });
    var note = { nb: 1, al: 'left' };
    ['노란 칸(측정값 시트)과 기울기 시트의 변형량·측정높이를 고치면 결과와 그래프가 함께 바뀝니다.', '부동침하의 측정간격은 도면에 찍은 자리로 앱이 계산한 값입니다(10mm 단위). 실제 거리를 알면 고쳐 적으세요.', '부동침하 등급은 최대변위차로만 정합니다. 앱에서 등급을 직접 고른 것은 계산식 대신 그 등급이 들어갑니다.'].forEach(function (t, i) { S0.merge(0, 18 + i, 6, 1, t, note); });
    B.name('판정', S0.q + '$A$6:$B$9'); B.name('기울기기준', S0.q + '$A$12:$B$16');
    return B.done().then(function (b) { return { blob: b, name: DM.safeName(S.project.name) + '_변위·변형 조사.xlsx', mime: XLSX }; });
  }

  /* ---------- 한글 ---------- */
  function draw(wmm, hmm, fn) { // 그래프 그림 (1mm = 12px)
    var K = 12, cv = document.createElement('canvas'); cv.width = Math.round(wmm * K); cv.height = Math.round(hmm * K);
    var g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.scale(K, K); g.lineJoin = 'round'; g.textBaseline = 'middle';
    g.tx = function (t, x, y, al, sz, c) { g.font = (sz || 2.8) + "px 'NanumGothic','나눔고딕','Malgun Gothic',sans-serif"; g.textAlign = al || 'center'; g.fillStyle = c || '#595959'; g.fillText(t, x, y); };
    g.ln = function (pts, c, w) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach(function (p, i) { g[i ? 'lineTo' : 'moveTo'](p[0], p[1]); }); g.stroke(); };
    g.dot = function (p, r, c) { g.fillStyle = c; g.beginPath(); g.arc(p[0], p[1], r, 0, Math.PI * 2); g.fill(); };
    fn(g, wmm, hmm);
    var s = atob(cv.toDataURL('image/jpeg', 0.95).split(',')[1]), a = new Uint8Array(s.length), i; // toBlob 은 그림마다 0.3~1초씩 기다려서 바로 만드는 쪽으로
    for (i = 0; i < s.length; i++) a[i] = s.charCodeAt(i);
    return { data: a, w: cv.width, h: cv.height };
  }
  function sagPic(g0, w, h) {
    var ls = g0.lines.map(function (l) { return l && l.full ? l.rel : null; }), lim = Math.max(limit(ls[0] || []), limit(ls[1] || []));
    return draw(w, h, function (g) {
      var x0 = 10, x1 = w - 16, y = function (v) { return h / 2 - v / lim * (h / 2 - 2.6); }, xs = [x0 + 1, (x0 + x1) / 2, x1 - 1];
      [1, 1 / 3, -1 / 3, -1].forEach(function (k) { var v = Math.round(lim * k); g.ln([[x0, y(v)], [x1, y(v)]], '#D9D9D9', 0.2); g.tx(String(v), x0 - 1.5, y(v), 'right'); });
      g.ln([[x0, y(0)], [x1, y(0)]], '#BFBFBF', 0.2);
      ls.forEach(function (v, i) {
        if (!v) return; var c = i ? '#ED7D31' : '#4472C4', p = v.map(function (q, k) { return [xs[k], y(q)]; }), ly = h / 2 + (i ? 2.6 : -2.6);
        g.ln(p, c, 0.75); p.forEach(function (q) { g.dot(q, 0.85, c); });
        g.ln([[w - 13, ly], [w - 7, ly]], c, 0.75); g.dot([w - 10, ly], 0.85, c); g.tx('XY'[i], w - 5.5, ly, 'left');
      });
      ['1', '2', '3'].forEach(function (t, k) { var lo = Math.min.apply(null, ls.map(function (v) { return v ? v[k] : 0; }).concat([0])); g.tx(t, xs[k], Math.min(h - 1.6, y(lo) + 3), 'center', 2.5); });
    });
  }
  function settlePic(s, w, h) {
    var lim = limit(s.p.map(function (q) { return q.rel; })), L = s.l || 1;
    return draw(w, h, function (g) {
      var x0 = 14, x1 = w - 5, y0 = 8, y1 = h - 10, x = function (v) { return x0 + v / L * (x1 - x0); }, y = function (v) { return (y0 + y1) / 2 - v / lim * (y1 - y0) / 2; }, st = step(lim), v, u = Math.pow(10, Math.floor(Math.log(L) / Math.LN10)), ux = [u / 10, u / 5, u / 2, u, u * 2].filter(function (k) { return L / k <= 7; })[0];
      for (v = -Math.floor(lim / st) * st; v <= lim; v += st) { g.ln([[x0, y(v)], [x1, y(v)]], v ? '#C8C8C8' : '#7F7F7F', v ? 0.18 : 0.25); g.tx(String(v), x0 - 1.5, y(v), 'right', 2.6); }
      for (v = 0; v <= L + 1; v += ux) { g.ln([[x(v), y0], [x(v), y1]], '#C8C8C8', 0.18); g.tx(big(v), x(v), y1 + 2.6, 'center', 2.6); }
      g.save(); g.translate(3, (y0 + y1) / 2); g.rotate(-Math.PI / 2); g.tx('상대 변위(mm)', 0, 0, 'center', 2.8, '#000'); g.restore(); g.tx('측정거리(mm)', x1, h - 2.4, 'right', 2.8, '#000');
      if (s.sl != null) g.ln([[x(0), y(s.b0)], [x(L), y(s.b0 + s.sl * L)]], '#8C8C8C', 0.3);
      var p = s.p.filter(function (q) { return q.x != null && q.rel != null; }).map(function (q) { return [x(q.x), y(q.rel)]; });
      g.ln(p, '#000', 0.5); p.forEach(function (q) { g.dot(q, 0.9, '#000'); });
      g.ln([[x1 - 48, 3.6], [x1 - 41, 3.6]], '#000', 0.5); g.dot([x1 - 44.5, 3.6], 0.9, '#000'); g.tx('측정값', x1 - 39.5, 3.6, 'left', 2.8, '#000'); g.ln([[x1 - 21, 3.6], [x1 - 14, 3.6]], '#8C8C8C', 0.3); g.tx('추세선', x1 - 12.5, 3.6, 'left', 2.8, '#000');
    });
  }
  var GRAY = '#D9D9D9';
  function titleRow(t, n) { return { h: 6.5, head: true, cells: [{ c: 0, cs: n - 2, t: t, big: 1, al: 'l', bd: ['', '', '', 'T'] }, { c: n - 2, cs: 2, t: '(단위 : mm)', big: 1, al: 'r', bd: ['', '', '', 'T'] }] }; }
  function lineUp(cells, n, top, bot) { cells.forEach(function (c) { var e = c.c + (c.cs || 1); c.bd = [c.c ? 't' : '', e < n ? 't' : '', top, c.bot || bot]; delete c.bot; }); return cells; }
  function hx(X) { return X == null || X === Infinity ? '-' : '1/' + Math.round(X).toLocaleString('ko-KR'); }
  function blocks() {
    var d = data(), out = [], ch = Promise.resolve(), T = DM.hwpx, one = function (rows, cols) { out.push({ table: { cols: cols, rows: rows }, newPage: out.length > 0 }); };
    // 부재 처짐: 구간 하나 = X·Y 두 줄 + 그래프. 한 쪽(표 하나)에 5구간
    var SC = [12.1, 21.7, 12.7, 16.8, 16.8, 16.8, 16.8, 16.8, 16.8, 16.9], GH = 27;
    ch = d.sag.reduce(function (p, g, i) {
      return p.then(function () { return g.lines.some(function (l) { return l && l.full; }) ? sagPic(g, 126, GH - 1) : null; }).then(function (im) {
        var first = i % 5 === 0;
        if (first) one([titleRow(TITLE.sag, 10), { h: 6, head: true, cells: lineUp(['층', '구간', '방향', 'END', 'CENTER', 'END', '변형량', '측정간격', '1/X(X값)', '평가등급'].map(function (t, c) { return { c: c, t: t, b: 1, fill: GRAY }; }), 10, 'T', 'D') }], SC);
        var rows = out[out.length - 1].table.rows, at = [g.span, g.member].filter(Boolean).join('\n') || '-';
        g.lines.forEach(function (l, k) {
          var v = l ? l.rel.map(big).concat([l.d == null ? '-' : l.d.toFixed(1), big(l.L), l.X == null || l.X === Infinity ? '-' : big(Math.floor(l.X + 1e-9)), l.grade || '-']) : ['-', '-', '-', '-', '-', '-', '-'];
          var cs = ['XY'[k]].concat(v).map(function (t, c) { return { c: c + 2, t: t }; });
          if (!k) cs = [{ c: 0, rs: 3, t: g.floor, bot: 'T' }, T.fit({ c: 1, rs: 3, t: at, bot: 'T' }, SC[1], 8)].concat(cs);
          rows.push({ h: 6, cells: lineUp(cs, 10, !k ? (first ? 'D' : 'T') : 't', 't') });
        });
        rows.push({ h: GH, cells: lineUp([im ? { c: 2, cs: 8, img: im, inset: 0.5, pad: 0 } : { c: 2, cs: 8, t: '' }], 10, 't', 'T') });
      });
    }, ch);
    // 부동침하: 위치 하나 = 점마다 한 줄 + 그래프
    var EC = [24.9, 18.7, 18.6, 20.9, 20.9, 20.9, 20.9, 17.7], EH = 42, y = 0;
    ch = d.settle.reduce(function (p, g, i) {
      var okp = g.p.filter(function (q) { return q.x != null && q.v != null; }).length > 1, n = Math.max(1, g.p.length), rh = okp ? 6 : Math.max(6, 16 / n), hgt = n * rh + (okp ? EH : 0);
      return p.then(function () { return okp ? settlePic(g, 119.9, EH - 1) : null; }).then(function (im) {
        var first = !i || y + hgt > 210;
        if (first) {
          y = 0;
          var H = function (c, t, o) { return Object.assign({ c: c, t: t, b: 1, fill: GRAY }, o); }, h1 = lineUp([H(0, '위  치', { rs: 2, bot: 'D' }), H(1, '시험결과', { cs: 6 }), H(7, '평가\n등급', { rs: 2, bot: 'D' })], 8, 'T', 't');
          one([titleRow(TITLE.settle, 8), { h: 6, head: true, cells: h1 }, { h: 6, head: true, cells: lineUp([H(1, '측 정(mm)', { cs: 2 }), H(3, '변위-δ'), H(4, '경 간-l'), H(5, '변형정도(δ/l)'), H(6, '추세선')], 8, 't', 'D') }], EC);
        }
        y += hgt;
        var rows = out[out.length - 1].table.rows, top = first ? 'D' : 'T', at = [T.floorName(g.floor), g.member, g.span].filter(Boolean).join('\n');
        g.p.forEach(function (q, k) {
          var end = k === n - 1, cs = [{ c: 1, t: String(k + 1) }, { c: 2, t: big(q.v) }], bot = okp ? 't' : 'T';
          if (!k) cs = [T.fit({ c: 0, rs: n + (okp ? 1 : 0), t: at, bot: 'T' }, EC[0], 8)].concat(cs, [big(g.d), big(g.l), hx(g.X), hx(g.trend)].map(function (t, j) { return { c: 3 + j, rs: n, t: t, bot: bot }; }), [{ c: 7, rs: n + (okp ? 1 : 0), t: g.grade || '-', bot: 'T' }]);
          rows.push({ h: rh, cells: lineUp(cs, 8, k ? 't' : top, end ? bot : 't') });
        });
        if (okp) rows.push({ h: EH, cells: lineUp([{ c: 1, cs: 6, img: im, inset: 0.5, pad: 0 }], 8, 't', 'T') });
      });
    }, ch);
    // 건축물 기울기
    var TC = [20.6, 20.6, 20.6, 20.6, 20.6, 20.6, 20.6, 20.6];
    return ch.then(function () {
      var yy = 0;
      d.tilt.forEach(function (g, i) {
        var memo = T.fit({ c: 7, t: g.memo || '-' }, TC[7], 1), hgt = Math.max(8, (1 + memo.over) * 4.6 + 1), first = !i || yy + hgt > 212, nx = d.tilt[i + 1];
        if (first) { if (i) out[out.length - 1].table.rows.slice(-1)[0].cells.forEach(function (c) { c.bd[3] = 'T'; }); yy = 0; one([titleRow(TITLE.tilt, 8), { h: 7, head: true, cells: lineUp(['구분', 'No', '변위방향', '변형량', '측정높이', '1/X(X값)', '평가등급', '비고'].map(function (t, c) { return { c: c, t: t, b: 1, fill: GRAY }; }), 8, 'T', 'D') }], TC); }
        yy += hgt;
        out[out.length - 1].table.rows.push({ h: hgt, cells: lineUp([g.face, String(g.no), g.arrow, big(g.d), big(g.H), hx(g.X), g.grade || '-'].map(function (t, c) { return { c: c, t: t }; }).concat([memo]), 8, first ? 'D' : 't', nx ? 't' : 'T') });
      });
      return out;
    });
  }
  function hwpx() {
    return blocks().then(function (b) {
      if (!b.length) throw new Error('아직 찍은 마킹이 없습니다.');
      return DM.hwpx.build({ title: S.project.name + ' 변위·변형 조사 결과', blocks: b }).then(function (f) { return { blob: f, name: DM.safeName(S.project.name) + '_변위·변형 조사.hwpx', mime: DM.hwpx.MIME }; });
    });
  }
  DM.dfOut = { data: data, xlsx: xlsx, hwpx: hwpx, blocks: blocks };
})(window.DM = window.DM || {});
