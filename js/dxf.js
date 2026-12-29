/* DXF 내보내기 (18.26.0): 결함위치도의 마킹을 캐드(AutoCAD 등)에서 쓸 수 있는 DXF 로 만든다.
   - 도면 자체(PDF 를 그림으로 바꾼 것)는 선·글자로 되돌릴 수 없으므로 '마킹만' 담는다. 원본 DWG 에 삽입(INSERT)·외부참조(XREF)로 겹쳐 쓴다.
   - 좌표 맞추기
       · 기준점 2개를 지정한 층: 도면 위 두 점(예: 통심 교차점)과 그 점의 캐드 좌표로 축척·회전·위치를 계산 → 원본 DWG 와 같은 좌표.
       · 지정 안 한 층: 도곽(안쪽 굵은 테두리, plan.js detectFrame) 왼쪽 아래 = (0,0), 크기 = 실제 용지 mm(PDF 쪽 크기, 그림 파일은 긴 변 = A3 420mm).
         캐드에서 ALIGN(정렬) 명령으로 두 점을 맞추면 된다. (18.32.0 전: 도곽 긴 변 = 420)
     어느 쪽이든 도곽 사각형을 DM_FRAME 층에 함께 넣어 맞추기 쉽게 한다.
   - 형식: DXF R12(AC1009) 글자 파일. 한글은 \U+XXXX 로 넣고, 글꼴은 맑은 고딕(malgun.ttf) 글자 스타일 DM_KOR.
   - 층(레이어): 결함 범례별(DEF_CRACK 등, PC 위치도와 같은 이름) · DM_FRAME(도곽). 덮개(DEF_COVER)는 '덮개위치도' DXF 로 따로(18.40.0). 전경 화살표는 넣지 않는다(18.33.0)
   - 결과: ZIP = 층마다 DXF + 마킹좌표.csv(번호·X·Y·내용) */
(function (DM) {
  'use strict';
  var S = DM.store;
  var A3 = 420;

  /* ---------- 좌표 변환 (복소수: 회전+축척+이동) ---------- */
  function cmul(a, b) { return { x: a.x * b.x - a.y * b.y, y: a.x * b.y + a.y * b.x }; }
  function cdiv(a, b) { var d = b.x * b.x + b.y * b.y; return { x: (a.x * b.x + a.y * b.y) / d, y: (a.y * b.x - a.x * b.y) / d }; }
  function csub(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
  function cadd(a, b) { return { x: a.x + b.x, y: a.y + b.y }; }
  // 도면 그림(W×H px, frame 비율)의 변환기. cad = { p1:{x,y}(0~1), c1:{x,y}(캐드), p2, c2 } 또는 null
  // mmPx: 그림 1px = 실제 용지 몇 mm (PDF 에서 불러온 도면은 PDF 쪽 크기로 계산, 아니면 그림 긴 변 = A3 420mm 로 봄)
  function transform(W, H, frame, cad, mmPx) {
    var raw = function (px, py) { return { x: px, y: -py }; }; // 그림은 y 가 아래로, 캐드는 위로
    var a, b;
    if (cad && cad.p1 && cad.p2 && cad.c1 && cad.c2) {
      var z1 = raw(cad.p1.x * W, cad.p1.y * H), z2 = raw(cad.p2.x * W, cad.p2.y * H);
      a = cdiv(csub(cad.c2, cad.c1), csub(z2, z1)); b = csub(cad.c1, cmul(a, z1));
    } else {
      var f = frame || { x: 0, y: 0, w: 1, h: 1 };
      a = { x: mmPx || A3 / Math.max(W, H), y: 0 }; b = csub({ x: 0, y: 0 }, cmul(a, raw(f.x * W, (f.y + f.h) * H)));
    }
    var s = Math.hypot(a.x, a.y), rot = Math.atan2(a.y, a.x) * 180 / Math.PI;
    return { pt: function (px, py) { return cadd(cmul(a, raw(px, py)), b); }, len: function (l) { return l * s; }, rot: rot, scale: s, calibrated: !!(cad && cad.p2) };
  }

  /* ---------- DXF 글자 ---------- */
  function uni(s) { // 한글 등 ASCII 밖 글자 → \U+XXXX
    return String(s == null ? '' : s).replace(/[\r\n]+/g, ' ').replace(/[^\x20-\x7E]/g, function (ch) { return '\\U+' + ('0000' + ch.charCodeAt(0).toString(16).toUpperCase()).slice(-4); });
  }
  function n(v) { return (Math.round(v * 10000) / 10000).toString(); }
  var ACI = [[1, '#FF0000'], [2, '#FFFF00'], [3, '#00FF00'], [4, '#00FFFF'], [5, '#0000FF'], [6, '#FF00FF'], [7, '#000000'], [8, '#808080'], [9, '#C0C0C0'],
    [30, '#FF7F00'], [70, '#7FFF00'], [130, '#00FF7F'], [150, '#007FFF'], [170, '#0000A5'], [200, '#7F00FF'], [210, '#FF00BF'], [40, '#FFBF00'], [10, '#FF0000'], [14, '#810000']];
  function rgb(hex) { var v = parseInt(String(hex || '#000000').slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255]; }
  function aciOf(hex) {
    var l = DM.LEGEND.find(function (x) { return x.hex.toUpperCase() === String(hex).toUpperCase(); });
    if (l) return l.aci;
    var c = rgb(hex), best = 7, bd = Infinity;
    ACI.forEach(function (p) { var q = rgb(p[1]), d = Math.pow(c[0] - q[0], 2) + Math.pow(c[1] - q[1], 2) + Math.pow(c[2] - q[2], 2); if (d < bd) { bd = d; best = p[0]; } });
    return best;
  }

  function Writer() {
    var out = [], layers = {};
    function g(code, val) { out.push(String(code), String(val)); }
    function ent(type, layer, color) { layers[layer] = layers[layer] || color || 7; g(0, type); g(8, layer); if (color) g(62, color); }
    return {
      layer: function (name, color) { layers[name] = layers[name] || color; },
      line: function (L, c, p, q) { ent('LINE', L, c); g(10, n(p.x)); g(20, n(p.y)); g(30, 0); g(11, n(q.x)); g(21, n(q.y)); g(31, 0); },
      circle: function (L, c, p, r) { ent('CIRCLE', L, c); g(10, n(p.x)); g(20, n(p.y)); g(30, 0); g(40, n(r)); },
      disk: function (L, c, p, r) { // 속이 찬 원(반지름 r)
        // ① 도넛: 폭 r, 중심선 반지름 r/2 인 닫힌 폴리선. 폭은 꼭짓점마다도 적는다(머리의 기본 폭만 읽는 캐드는 빈 원으로 보임 — 18.32.0)
        ent('POLYLINE', L, c); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, 1); g(40, n(r)); g(41, n(r));
        [[-r / 2, 0], [r / 2, 0]].forEach(function (o) { g(0, 'VERTEX'); g(8, L); if (c) g(62, c); g(10, n(p.x + o[0])); g(20, n(p.y + o[1])); g(30, 0); g(40, n(r)); g(41, n(r)); g(42, 1); });
        g(0, 'SEQEND'); g(8, L);
        // ② 같은 크기의 채운 다각형(SOLID 삼각형 24개) — 폴리선 폭을 아예 무시하는 프로그램에서도 속이 차 보이게
        var N = 24;
        for (var i = 0; i < N; i++) {
          var a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2, q0 = { x: p.x + r * Math.cos(a0), y: p.y + r * Math.sin(a0) }, q1 = { x: p.x + r * Math.cos(a1), y: p.y + r * Math.sin(a1) };
          ent('SOLID', L, c); g(10, n(p.x)); g(20, n(p.y)); g(30, 0); g(11, n(q0.x)); g(21, n(q0.y)); g(31, 0); g(12, n(q1.x)); g(22, n(q1.y)); g(32, 0); g(13, n(q1.x)); g(23, n(q1.y)); g(33, 0);
        }
      },
      solid: function (L, c, a, b, d) { ent('SOLID', L, c); g(10, n(a.x)); g(20, n(a.y)); g(30, 0); g(11, n(b.x)); g(21, n(b.y)); g(31, 0); g(12, n(d.x)); g(22, n(d.y)); g(32, 0); g(13, n(d.x)); g(23, n(d.y)); g(33, 0); },
      pline: function (L, c, pts, wd, closed) { // 폭 있는 폴리선
        ent('POLYLINE', L, c); g(66, 1); g(10, 0); g(20, 0); g(30, 0); g(70, closed ? 1 : 0); g(40, n(wd)); g(41, n(wd));
        pts.forEach(function (p) { g(0, 'VERTEX'); g(8, L); if (c) g(62, c); g(10, n(p.x)); g(20, n(p.y)); g(30, 0); g(40, n(wd)); g(41, n(wd)); });
        g(0, 'SEQEND'); g(8, L);
      },
      text: function (L, c, p, hgt, s, rot, align) { // align: 'mc'(가운데) · 'ml'(왼쪽 가운데) · 'mr'(오른쪽 가운데)
        ent('TEXT', L, c); g(10, n(p.x)); g(20, n(p.y)); g(30, 0); g(40, n(hgt)); g(1, uni(s)); if (rot) g(50, n(rot)); g(7, 'DM_KOR');
        g(72, align === 'ml' ? 0 : align === 'mr' ? 2 : 1); g(11, n(p.x)); g(21, n(p.y)); g(31, 0); g(73, 2);
      },
      done: function () {
        var head = [];
        function hg(code, val) { head.push(String(code), String(val)); }
        hg(0, 'SECTION'); hg(2, 'HEADER'); hg(9, '$ACADVER'); hg(1, 'AC1009'); hg(9, '$DWGCODEPAGE'); hg(3, 'ANSI_949'); hg(9, '$FILLMODE'); hg(70, 1); hg(0, 'ENDSEC');
        hg(0, 'SECTION'); hg(2, 'TABLES');
        hg(0, 'TABLE'); hg(2, 'LTYPE'); hg(70, 1); hg(0, 'LTYPE'); hg(2, 'CONTINUOUS'); hg(70, 0); hg(3, 'Solid line'); hg(72, 65); hg(73, 0); hg(40, 0); hg(0, 'ENDTAB');
        var names = Object.keys(layers);
        hg(0, 'TABLE'); hg(2, 'LAYER'); hg(70, names.length);
        names.forEach(function (k) { hg(0, 'LAYER'); hg(2, k); hg(70, 0); hg(62, layers[k] || 7); hg(6, 'CONTINUOUS'); });
        hg(0, 'ENDTAB');
        hg(0, 'TABLE'); hg(2, 'STYLE'); hg(70, 2);
        hg(0, 'STYLE'); hg(2, 'STANDARD'); hg(70, 0); hg(40, 0); hg(41, 1); hg(50, 0); hg(71, 0); hg(42, 2.5); hg(3, 'txt'); hg(4, '');
        hg(0, 'STYLE'); hg(2, 'DM_KOR'); hg(70, 0); hg(40, 0); hg(41, 1); hg(50, 0); hg(71, 0); hg(42, 2.5); hg(3, 'malgun.ttf'); hg(4, '');
        hg(0, 'ENDTAB'); hg(0, 'ENDSEC');
        hg(0, 'SECTION'); hg(2, 'ENTITIES');
        var tail = ['0', 'ENDSEC', '0', 'EOF'];
        return head.concat(out, tail).join('\r\n') + '\r\n';
      },
    };
  }

  /* ---------- 한 층 ---------- */
  // covers: true = 덮개위치도(덮개만), 아니면 결함 마킹만 (18.40.0 부터 덮개는 따로)
  function floorDxf(floor, rec, csv, cad, covers) {
    var p = S.project, plan = (p.plans || {})[floor] || {}, PC = DM.planCore;
    var W = rec.w, H = rec.h, fr = rec.frame || null, D = PC.markD({ W: W, H: H, frame: fr });
    var T = transform(W, H, fr, cad, mmPerPx(rec)), w = Writer(), LBR = PC.LB_RAD, DOT = PC.DOT_RAD;
    drawFrame(w, T, fr, W, H);
    if (covers) {
      (plan.covers || []).forEach(function (cv, i) {
        var q = [[cv.x, cv.y], [cv.x + cv.w, cv.y], [cv.x + cv.w, cv.y + cv.h], [cv.x, cv.y + cv.h]].map(function (k) { return T.pt(k[0] * W, k[1] * H); });
        for (var k = 0; k < 4; k++) w.line('DEF_COVER', 1, q[k], q[(k + 1) % 4]);
        w.line('DEF_COVER', 1, q[0], q[2]); w.line('DEF_COVER', 1, q[1], q[3]);
        var c = T.pt((cv.x + cv.w / 2) * W, (cv.y + cv.h / 2) * H);
        csv.push([floor, '덮개', i + 1, n(c.x), n(c.y), '']);
      });
      return { text: w.done(), calibrated: T.calibrated };
    }
    // 결함 마킹: 점 + 지시선 + 번호 원 + 번호
    // 범위 마킹을 먼저 써서 캐드에서도 점(채운 원)이 빗금 위에 그려지게 (18.36.3)
    var rowsF = S.defects.filter(function (d) { return d.floor === floor && typeof d.x === 'number' && typeof d.y === 'number'; });
    var TIE = PC.ties(rowsF); // 같은 자리 마킹: 점 하나 + 맞붙은 번호 원 (plan.js ties)
    PC.areaFirst(rowsF).forEach(function (d) {
      var lg = DM.legendFor(d), hex = DM.markColor(d), col = aciOf(hex), L = lg.layer;
      w.layer(L, lg.aci);
      var tie = TIE[d.id], px = d.x * W, py = d.y * H, off = tie ? tie.off : PC.labelOff(d), cx = px + off.x * D, cy = py + off.y * D;
      var dot = T.pt(px, py), ctr = T.pt(cx, cy), len = Math.hypot(off.x, off.y), ang = Math.atan2(off.y, off.x), r0 = DOT, near = false;
      if (PC.hasShape(d)) { // 범위 마킹: 구름선 + 빗금 · 선 마킹: 꺾은선 (점 없음, 지시선은 가장자리·선부터)
        var ag = PC.areaGeom(d, W, H, D);
        ag.cloud.forEach(function (q, k) { if (ag.line && k === ag.cloud.length - 1) return; var q2 = ag.cloud[(k + 1) % ag.cloud.length]; w.line(L, col, T.pt(q.x, q.y), T.pt(q2.x, q2.y)); });
        ag.hatch.forEach(function (s) { w.line(L, col, T.pt(s[0].x, s[0].y), T.pt(s[1].x, s[1].y)); });
        r0 = ag.exit(ang, (len - LBR) * D) / D; near = PC.shapeNear(ag, cx, cy, D);
      } else if (!tie || tie.base === d) w.disk(L, col, dot, T.len(DOT * D));
      var gap = len - LBR - r0;
      if (!(tie && tie.slot) && (PC.hasShape(d) ? gap >= 0.05 && !near : gap >= PC.GAP + 0.12)) {
        w.line(L, col, T.pt(px + Math.cos(ang) * r0 * D, py + Math.sin(ang) * r0 * D), T.pt(px + Math.cos(ang) * (r0 + gap) * D, py + Math.sin(ang) * (r0 + gap) * D));
      }
      w.circle(L, col, ctr, T.len(LBR * D));
      w.text(L, col, ctr, T.len(0.4 * D), String(d.no), T.rot, 'mc');
      csv.push([floor, '결함', d.no, n(dot.x), n(dot.y), [d.location && d.location !== '-' ? d.location : '', d.member, d.typeShape, d.width && d.width !== '-' ? '폭 ' + d.width : '', DM.isSpecial(d) ? '특이결함' : ''].filter(Boolean).join(' / ')]);
    });
    return { text: w.done(), calibrated: T.calibrated };
  }

  // 그림 1px = 용지 몇 mm: PDF 에서 불러온 도면은 pdf.js 변환(vt: px/pt)으로 실제 쪽 크기, 아니면 null(그림 긴 변 = A3)
  function mmPerPx(rec) {
    var vt = rec.source && rec.source.vt, s = vt ? Math.hypot(vt[0], vt[1]) : 0;
    return s > 0 ? 25.4 / 72 / s : null;
  }
  // 도곽 사각형 (캐드에서 ALIGN 으로 맞출 때 기준)
  function drawFrame(w, T, fr, W, H) {
    var f = fr || { x: 0, y: 0, w: 1, h: 1 }, c4 = [[f.x, f.y], [f.x + f.w, f.y], [f.x + f.w, f.y + f.h], [f.x, f.y + f.h]].map(function (q) { return T.pt(q[0] * W, q[1] * H); });
    for (var i = 0; i < 4; i++) w.line('DM_FRAME', 8, c4[i], c4[(i + 1) % 4]);
  }

  /* 장비위치도 한 층: 화살표(끝 = 조사 위치) + 꺾인 지시선 + 박스 + 박스 글자(R3·D3 …). 모양은 화면·그림 내보내기와 같다(equipplan.js geom) */
  function equipFloorDxf(floor, rec, csv, cad) {
    var W = rec.w, H = rec.h, fr = rec.frame || null, ED = DM.equipDraw;
    var u = ED.EQ_UNIT * DM.planCore.frameLong({ W: W, H: H, frame: fr });
    var T = transform(W, H, fr, cad, mmPerPx(rec)), w = Writer(), L = 'EQ_MARK';
    drawFrame(w, T, fr, W, H);
    S.equips.filter(function (e) { return e.floor === floor && typeof e.x === 'number' && typeof e.y === 'number'; }).forEach(function (e) {
      var g = ED.geom(e), col = aciOf(g.color), px = e.x * W, py = e.y * H;
      var P = function (x, y) { return T.pt(px + x * u, py + y * u); };
      w.layer(L, col);
      w.line(L, col, P(0, 0), P(g.L.ex, g.L.ey));
      w.line(L, col, P(g.L.ex, g.L.ey), P(g.L.ax, g.L.ay));
      if (g.arrow) {
        var dx = g.dir.x, dy = g.dir.y, qx = -dy, qy = dx;
        w.solid(L, col, P(-dx * g.ARROW_L + qx * g.ARROW_W, -dy * g.ARROW_L + qy * g.ARROW_W), P(-dx * g.ARROW_L - qx * g.ARROW_W, -dy * g.ARROW_L - qy * g.ARROW_W), P(0, 0));
      }
      var o = g.off, s = g.sz, b = [P(o.x, o.y), P(o.x + s.w, o.y), P(o.x + s.w, o.y + s.h), P(o.x, o.y + s.h)];
      for (var i = 0; i < 4; i++) w.line(L, col, b[i], b[(i + 1) % 4]);
      g.labels.forEach(function (t, k) { w.text(L, col, P(o.x + s.w / 2, o.y + g.PAD_Y + g.LINE_H * (k + 0.5)), T.len(g.FONT * 0.72 * u), t, T.rot, 'mc'); });
      var tip = T.pt(px, py), nums = Object.keys(e.nums || {}).map(function (k) { return k + ': ' + e.nums[k]; }).join(' / ');
      csv.push([floor, '장비', e.no, n(tip.x), n(tip.y), [g.labels.join(' · '), e.member && e.member !== '-' ? e.member : '', nums ? '조사 번호 ' + nums : '', e.remark || ''].filter(Boolean).join(' / ')]);
    });
    return { text: w.done(), calibrated: T.calibrated };
  }

  function safe(s) { return String(s || '').replace(/[\\/:*?"<>|]+/g, '_').replace(/\s+/g, ' ').trim() || '이름없음'; }
  function csvCell(v) { var s = String(v == null ? '' : v); return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }

  /* floors → ZIP { blob, name, mime, calibrated: [층], uncal: [층] }. kind: 'defect'(결함위치도, 기본) | 'equip'(장비위치도)
     기준점(plans[층].cad)은 결함위치도 도면에서 지정한다. 장비위치도가 따로 불러온 도면이면 그림 크기가 결함 도면과 같을 때만
     같은 도면으로 보고 기준점을 쓰고, 다르면 도곽 기준으로 낸다. */
  function build(floors, prog, kind) {
    var eq = kind === 'equip', cov = kind === 'cover', df = DM.dfReport && DM.dfReport.MAPS[kind], title = df ? df.title : eq ? '장비위치도' : cov ? '덮개위치도' : '결함위치도';
    var base = safe(S.project.name) + '_' + title + '_DXF', w = DM.zip.writer(), csv = [], cal = [], uncal = [];
    return floors.reduce(function (pr, f, i) {
      var pl = (S.project.plans || {})[f] || {}, cad = pl.cad || null;
      return pr.then(function () {
        prog('DXF 만드는 중… ' + (i + 1) + '/' + floors.length + ' (' + f + ')');
        var id = eq ? (pl.equip || pl.base) : pl.base;
        if (!id) return [null, null];
        return Promise.all([DM.db.get('images', id), eq && pl.equip && pl.base && cad ? DM.db.get('images', pl.base) : null]);
      }).then(function (r) {
        var rec = r[0];
        if (!rec || !rec.w) return;
        return Promise.all([DM.planCore.frameOf(rec.id, rec), df && DM.dfReport.prep(kind, f)]).then(function (o) { var fr = o[0]; return [Object.assign({}, rec, { frame: fr }), r[1]]; });
      }).then(function (r) {
        var rec = r && r[0], baseRec = r && r[1];
        if (!rec || !rec.w) return;
        if (eq && pl.equip && cad && !(baseRec && baseRec.w === rec.w && baseRec.h === rec.h)) cad = null; // 다른 도면 → 기준점 안 씀
        var out = df ? DM.dfReport.floorDxf(kind, f, rec, csv, cad) : eq ? equipFloorDxf(f, rec, csv, cad) : floorDxf(f, rec, csv, cad, cov);
        (out.calibrated ? cal : uncal).push(f);
        w.add(base + '/' + String(i + 1).padStart(2, '0') + '_' + safe(f) + '.dxf', out.text);
      });
    }, Promise.resolve()).then(function () {
      var head = ['층', '구분', '번호', 'X', 'Y', '내용'].join(',');
      w.add(base + '/마킹좌표.csv', '﻿' + [head].concat(csv.map(function (r) { return r.map(csvCell).join(','); })).join('\r\n'));
      w.add(base + '/읽어주세요.txt', '﻿' + [
        '결함조사 매니저 - ' + title + ' DXF (마킹만)',
        '',
        '1. 캐드에서 원본 도면(DWG)을 열고, 이 DXF 를 INSERT(삽입) 또는 XREF(외부참조)로 넣으세요.',
        '2. 기준점을 지정한 층(' + (cal.join(', ') || '없음') + '): 원본 도면과 같은 좌표라 삽입점 0,0 / 축척 1 이면 그대로 겹칩니다.',
        '3. 기준점이 없는 층(' + (uncal.join(', ') || '없음') + '): 도곽(안쪽 굵은 테두리) 왼쪽 아래 = 0,0, 크기 = 실제 용지 mm(PDF 쪽 크기 기준) 입니다.',
        '   ALIGN(정렬) 명령으로 DM_FRAME 층의 도곽 모서리 두 점을 원본 도면의 안쪽 굵은 도곽 모서리에 맞추고 "축척 맞춤 = 예" 를 고르세요.',
        '   (점이 빈 원으로 보이면 캐드에서 FILL 을 켜고(FILLMODE 1) REGEN 하세요.)',
        df ? '4. 층(레이어): ' + df.layer + ' 마킹' + (kind === 'mwall' ? ', MW_LEGEND 범례' : '') + ', DM_FRAME 도곽(맞춘 뒤 지워도 됨).'
          : eq ? '4. 층(레이어): EQ_MARK 장비 마킹(화살표·지시선·박스·글자), DM_FRAME 도곽(맞춘 뒤 지워도 됨). 기준점은 결함위치도에서 지정한 것을 씁니다(장비 도면이 따로면 그림 크기가 같을 때만).'
          : cov ? '4. 층(레이어): DEF_COVER 덮개(사각형 + X), DM_FRAME 도곽(맞춘 뒤 지워도 됨). 결함 마킹은 결함위치도 DXF 에 있습니다.'
          : '4. 층(레이어): DEF_CRACK 등 결함 범례별, DM_FRAME 도곽(맞춘 뒤 지워도 됨). 덮개는 덮개위치도 DXF 로 따로 나갑니다. 전경 표시는 들어가지 않습니다.',
        '5. 한글 글자는 맑은 고딕(malgun.ttf) 스타일 DM_KOR 입니다.',
        '6. 마킹좌표.csv: 마킹 점의 X, Y 좌표 목록(엑셀로 열림).',
      ].join('\r\n'));
      prog('파일 마무리 중…');
      return w.blob('application/zip');
    }).then(function (b) { return { blob: b, name: base + '.zip', mime: 'application/zip', calibrated: cal, uncal: uncal }; });
  }

  DM.dxf = { tools: { Writer: Writer, transform: transform, mmPerPx: mmPerPx, drawFrame: drawFrame, aciOf: aciOf }, build: build, floorDxf: floorDxf, equipFloorDxf: equipFloorDxf, transform: transform, uni: uni, aciOf: aciOf };
})(window.DM = window.DM || {});
