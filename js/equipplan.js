/* 장비조사 위치도 탭 (PC equipment_cad_ui.py 이식)
   - 마킹 = 화살표 끝(조사 위치, e.x/e.y 0~1 비율) + 짧은 수평선 + 박스(흰 바탕, 마킹 색 테두리·글씨. 약칭+번호를 한 줄씩: R3 / D3 / S3).
     화살표 끝은 위치에 고정, 박스를 끌면 긴 연결선만 길이·각도가 바뀐다. 박스는 화살표 쪽 측면에 선이 붙는다.
   - 장비조사표 행과 1:1. 번호는 행 순서(seq)로만 매긴다(경로 재정렬도 순서만 바꾼다).
   - 도면: 층별 장비조사 전용 도면(plans[층].equip), 없으면 결함 위치도 도면을 함께 쓴다.
   - 뷰어(확대·축소 버튼, 두 손가락 확대, 누르는 영역 44px)는 결함 위치도와 같은 것(DM.planCore)을 쓴다. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui, C = DM.planCore;
  var NS = 'http://www.w3.org/2000/svg';
  var V = null, addMode = false, placing = null, pathMode = null, pendingFocus = null;

  /* ---------- 마킹 기하 ----------
     단위: 마킹 단위 u = 도곽 긴 변 × EQ_UNIT (도곽 기준 고정, 도곽 없으면 그림 장변). 저장 값(bx, by)은 u 단위.
     그릴 때는 글자 최소 크기 문제(안드로이드)를 피하려고 u 를 K=100 으로 키운 좌표로 그리고 화면 배율로 줄인다. */
  // 18.26.6: 사용자 샘플(클로드\장비마킹 크기\*.pdf, A3 비파괴조사 위치도)에 맞춤 — 글자 10.68pt·줄 간격 12.75pt,
  // 도곽 긴 변 769.6pt → 글자 = 도곽 긴 변 × 1.39%, 줄 간격 = 글자 × 1.19. 선·화살촉 두께는 예전 실제 크기 유지(단위가 커진 만큼 줄임).
  var K = 100, LINE_H = 0.74, PAD_Y = 0.2, CHAR_W = 0.44, PAD_X = 0.3, MIN_W = 1.5;
  // FONT 0.59: 앱 글꼴(Noto Sans KR 굵게) 대문자 높이 0.76em 이 샘플(Arial 0.72em)보다 커서 글자 높이가 같게 줄임
  var STUB = 0.65, ARROW_L = 0.46, ARROW_W = 0.2, LINE_W = 0.07, FONT = 0.59, TIP_R = 0.26, BOX_SW = 0.05;
  // 마킹 크기는 도곽 기준으로 고정: 단위 u = 도곽 긴 변 × EQ_UNIT. 화면 확대·축소와 함께 똑같이 커지고 작아진다
  // (축소해도 최소 크기로 키워 보이게 하지 않음).
  // 화살촉: 2026-12-17 사용자 "화살표 크기 좀 키워줘 너무 작다" → 0.24×0.11 에서 약 1.9배 (화면·출력 그림·DXF 모두)
  var EQ_UNIT = 0.0224; // 도곽 긴 변 대비 (글자 대문자 높이 = 샘플과 같음, 줄 간격 0.74 × 0.0224 = 1.66% = 샘플)
  // 지시선이 박스 옆면에 붙는 높이 (박스 위에서부터 비율, 0.5 = 가운데)
  var LEADER_Y = 0.4;
  function eqU(v) { return EQ_UNIT * C.frameLong(v); }
  function hasXY(e) { return typeof e.x === 'number' && typeof e.y === 'number'; }
  function labelsOf(e) { var l = DM.equipLabels(e); return l.length ? l : ['#' + e.no]; }
  function colorOf(e) { return e.color || DM.equipConf(S.project).color || DM.EQUIP_COLORS[0].hex; }
  function sizeOf(e) { // u 단위 박스 크기
    var l = labelsOf(e), mc = Math.max.apply(null, l.map(function (s) { return s.length; }));
    return { w: Math.max(MIN_W, mc * CHAR_W + PAD_X * 2), h: l.length * LINE_H + PAD_Y * 2 };
  }
  function defOff(sz) { return { x: 1.4, y: -sz.h - 0.7 }; } // 기본: 화살표 끝의 오른쪽 위
  function offOf(e, sz) { return (typeof e.bx === 'number' && typeof e.by === 'number') ? { x: e.bx, y: e.by } : defOff(sz || sizeOf(e)); }
  // 지시선: 화살표 끝(0,0) → 꺾임점 → 박스 측면 중앙. 화살표 끝이 박스 중심보다 왼쪽이면 왼쪽 측면에 붙는다.
  function leader(sz, o) {
    var left = 0 < o.x + sz.w / 2;
    var ax = left ? o.x : o.x + sz.w, ay = o.y + sz.h * LEADER_Y, ex = ax + (left ? -STUB : STUB);
    return { ax: ax, ay: ay, ex: ex, ey: ay };
  }

  // 지시선 시작점: 화살촉이 있으면 화살촉 밑동 조금 안쪽에서 시작 — 굵은 선 끝이 뾰족한 끝 밖으로 삐져나오지 않게 (18.36.4)
  function lineStart(L, dx, dy) {
    return Math.hypot(L.ex, L.ey) > ARROW_L * 1.2 ? { x: -dx * ARROW_L * 0.6, y: -dy * ARROW_L * 0.6 } : { x: 0, y: 0 };
  }
  function svgEl(tag, attrs) { var n = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function (k) { n.setAttribute(k, attrs[k]); }); return n; }
  function buildMark(v, e, o, tip) {
    var sz = sizeOf(e), off = o || offOf(e, sz), c = colorOf(e), L = leader(sz, off), lb = labelsOf(e);
    var p = tip || { x: e.x, y: e.y };
    var g = svgEl('g', { class: 'eq', 'data-id': e.id });
    g.style.transform = 'translate(' + (p.x * v.W) + 'px,' + (p.y * v.H) + 'px) scale(var(--eqS))';
    g.dataset.ox = off.x; g.dataset.oy = off.y;
    var ang = Math.atan2(-L.ey, -L.ex), dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx, s0 = lineStart(L, dx, dy);
    g.appendChild(svgEl('polyline', { class: 'eq-ln', points: s0.x * K + ',' + s0.y * K + ' ' + L.ex * K + ',' + L.ey * K + ' ' + L.ax * K + ',' + L.ay * K, stroke: c, 'stroke-width': LINE_W * K, fill: 'none', 'stroke-linejoin': 'round' }));
    if (Math.hypot(L.ex, L.ey) > ARROW_L * 1.2) {
      g.appendChild(svgEl('polygon', { class: 'eq-ar', fill: c, points: [0, 0, (-dx * ARROW_L + px * ARROW_W) * K, (-dy * ARROW_L + py * ARROW_W) * K, (-dx * ARROW_L - px * ARROW_W) * K, (-dy * ARROW_L - py * ARROW_W) * K].join(' ') }));
    }
    // 박스: 흰 바탕 + 마킹 색 테두리·글씨 (기본 빨강)
    g.appendChild(svgEl('rect', { class: 'eq-box', x: off.x * K, y: off.y * K, width: sz.w * K, height: sz.h * K, fill: '#FFFFFF', stroke: c, 'stroke-width': BOX_SW * K, rx: 6 }));
    lb.forEach(function (t, i) {
      var tx = svgEl('text', { x: (off.x + sz.w / 2) * K, y: (off.y + PAD_Y + LINE_H * (i + 0.5)) * K, fill: c, 'font-size': FONT * K, 'font-weight': 700, 'text-anchor': 'middle', 'dominant-baseline': 'central' });
      tx.textContent = t; g.appendChild(tx);
    });
    // 누르는 영역(투명): 화살표 끝(옮기기)·박스(편집/끌기). 화면에서 최소 44px 이 되게 테두리 두께를 CSS 변수로 키운다.
    g.appendChild(svgEl('circle', { class: 'eq-tip', cx: 0, cy: 0, r: TIP_R * K }));
    g.appendChild(svgEl('rect', { class: 'eq-hitbox', x: off.x * K, y: off.y * K, width: sz.w * K, height: sz.h * K }));
    return g;
  }
  function drawMarks(v) {
    if (!v.layer) return;
    v.layer.textContent = '';
    v.layer.setAttribute('width', v.W); v.layer.setAttribute('height', v.H);
    floorRows().forEach(function (e) { if (hasXY(e)) v.layer.appendChild(buildMark(v, e)); });
  }
  /* 위치도 내보내기(18.21.0): 화면 SVG(buildMark)와 같은 모양을 캔버스에 그린다. 좌표는 u 단위 그대로 */
  function drawMarksOn(ctx, W, H, frame, rows) {
    var u = EQ_UNIT * C.frameLong({ W: W, H: H, frame: frame });
    rows.forEach(function (e) {
      if (!hasXY(e)) return;
      var sz = sizeOf(e), off = offOf(e, sz), c = colorOf(e), L = leader(sz, off), lb = labelsOf(e);
      ctx.save();
      ctx.translate(e.x * W, e.y * H); ctx.scale(u, u);
      ctx.strokeStyle = c; ctx.fillStyle = c; ctx.lineWidth = LINE_W; ctx.lineJoin = 'round';
      var ang = Math.atan2(-L.ey, -L.ex), dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx, s0 = lineStart(L, dx, dy);
      ctx.beginPath(); ctx.moveTo(s0.x, s0.y); ctx.lineTo(L.ex, L.ey); ctx.lineTo(L.ax, L.ay); ctx.stroke();
      if (Math.hypot(L.ex, L.ey) > ARROW_L * 1.2) {
        ctx.beginPath(); ctx.moveTo(0, 0);
        ctx.lineTo(-dx * ARROW_L + px * ARROW_W, -dy * ARROW_L + py * ARROW_W);
        ctx.lineTo(-dx * ARROW_L - px * ARROW_W, -dy * ARROW_L - py * ARROW_W);
        ctx.closePath(); ctx.fill();
      }
      var r = 6 / K, x = off.x, y = off.y, w = sz.w, hh = sz.h;
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + hh - r); ctx.quadraticCurveTo(x + w, y + hh, x + w - r, y + hh);
      ctx.lineTo(x + r, y + hh); ctx.quadraticCurveTo(x, y + hh, x, y + hh - r);
      ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
      ctx.fillStyle = '#FFFFFF'; ctx.fill();
      ctx.lineWidth = BOX_SW; ctx.strokeStyle = c; ctx.stroke();
      ctx.fillStyle = c; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      // 캔버스 글꼴은 너무 작은 px 를 못 그리는 경우가 있어 K 배로 키워 그린다
      ctx.scale(1 / K, 1 / K);
      ctx.font = '700 ' + (FONT * K) + 'px "Noto Sans KR","Malgun Gothic",system-ui,sans-serif';
      lb.forEach(function (t, i) { ctx.fillText(t, (x + w / 2) * K, (y + PAD_Y + LINE_H * (i + 0.5)) * K); });
      ctx.restore();
    });
  }
  // DXF 내보내기(dxf.js)용 마킹 기하: 화살표 끝 기준 u 단위 값 그대로
  function geom(e) {
    var sz = sizeOf(e), off = offOf(e, sz), L = leader(sz, off), ang = Math.atan2(-L.ey, -L.ex);
    return { sz: sz, off: off, L: L, labels: labelsOf(e), color: colorOf(e), arrow: Math.hypot(L.ex, L.ey) > ARROW_L * 1.2,
      dir: { x: Math.cos(ang), y: Math.sin(ang) }, ARROW_L: ARROW_L, ARROW_W: ARROW_W, PAD_Y: PAD_Y, LINE_H: LINE_H, FONT: FONT };
  }
  DM.equipDraw = { drawMarksOn: drawMarksOn, geom: geom, EQ_UNIT: EQ_UNIT };
  function floorRows() { var f = S.project.activeFloor; return S.equips.filter(function (e) { return e.floor === f; }); }
  // 확대가 바뀔 때마다: 박스 배율(--eqS)과 누르는 영역 두께
  function onApply(v) {
    var s = eqU(v) / K, hitK = C.HIT_PX / (v.z * s);
    v.stage.style.setProperty('--eqS', String(s));
    v.stage.style.setProperty('--eqSw', Math.max(0, hitK - LINE_H * K - PAD_Y * 2 * K) + 'px');
    v.stage.style.setProperty('--eqTipSw', Math.max(0, hitK - TIP_R * 2 * K) + 'px');
  }

  /* ---------- 박스 자동 배치 (겹침 회피) ----------
     후보: 화살표 끝 기준 오른쪽 위 → 왼쪽 위 → 오른쪽 아래 → 왼쪽 아래 → 오른쪽 → 왼쪽, 거리 3단계.
     비용: 다른 박스와 겹친 면적 + 다른 화살표 끝을 가림 + 도면 밖. 직접 옮긴 박스(boxManual)는 그대로 둔다. */
  function cands(sz) {
    var c = [];
    [1.4, 2.6, 3.8].forEach(function (r) {
      c.push({ x: r, y: -sz.h - r * 0.5 }, { x: -sz.w - r, y: -sz.h - r * 0.5 }, { x: r, y: r * 0.5 }, { x: -sz.w - r, y: r * 0.5 },
        { x: r + 0.3, y: -sz.h / 2 }, { x: -sz.w - r - 0.3, y: -sz.h / 2 });
    });
    return c;
  }
  function itemOf(v, e, tip) {
    var sz = sizeOf(e), p = tip || { x: e.x, y: e.y };
    return { id: e.id, p: { x: p.x * v.W / U(v), y: p.y * v.H / U(v) }, sz: sz, o: offOf(e, sz), o0: offOf(e, sz), manual: !!e.boxManual };
  }
  function overlap(a, b, m) {
    var w = Math.min(a.x + a.w + m, b.x + b.w + m) - Math.max(a.x - m, b.x - m), hh = Math.min(a.y + a.h + m, b.y + b.h + m) - Math.max(a.y - m, b.y - m);
    return w > 0 && hh > 0 ? w * hh : 0;
  }
  function rectOf(it, o) { return { x: it.p.x + o.x, y: it.p.y + o.y, w: it.sz.w, h: it.sz.h }; }
  function costAt(v, items, it, o) {
    var R = rectOf(it, o), cost = 0, maxX = v.W / U(v), maxY = v.H / U(v), mine = segsOf(it, o);
    if (R.x < 0 || R.y < 0 || R.x + R.w > maxX || R.y + R.h > maxY) cost += 10;
    items.forEach(function (q) {
      if (q === it) return;
      if (q.ghost) { // 아직 배치 전인 마킹: 조사 위치(화살표 끝)만 피한다
        if (q.p.x > R.x - 0.35 && q.p.x < R.x + R.w + 0.35 && q.p.y > R.y - 0.35 && q.p.y < R.y + R.h + 0.35) cost += 1;
        return;
      }
      var Q = rectOf(q, q.o);
      cost += overlap(R, Q, 0.1);
      if (q.p.x > R.x - 0.35 && q.p.x < R.x + R.w + 0.35 && q.p.y > R.y - 0.35 && q.p.y < R.y + R.h + 0.35) cost += 1; // 다른 조사 위치를 가림
      // 지시선이 다른 박스를 지나가면(내 선 → 남의 박스, 남의 선 → 내 박스) 글자를 가리므로 피한다
      mine.forEach(function (s) { if (segHitsRect(s, Q, 0.08)) cost += 0.6; });
      segsOf(q, q.o).forEach(function (s) {
        if (segHitsRect(s, R, 0.08)) cost += 0.6;
        mine.forEach(function (m) { if (segsCross(m, s)) cost += 0.3; }); // 지시선끼리 엇갈림
      });
    });
    return cost;
  }
  // 지시선 두 구간(화살표 끝→꺾임점, 꺾임점→박스), u 단위 절대 좌표
  function segsOf(it, o) {
    var L = leader(it.sz, o), p = it.p, e = { x: p.x + L.ex, y: p.y + L.ey }, a = { x: p.x + L.ax, y: p.y + L.ay };
    return [[p, e], [e, a]];
  }
  function segsCross(a, b) { // 두 선분이 서로 엇갈리는지 (끝점 접촉은 제외)
    function side(p, q, r) { return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); }
    var d1 = side(b[0], b[1], a[0]), d2 = side(b[0], b[1], a[1]), d3 = side(a[0], a[1], b[0]), d4 = side(a[0], a[1], b[1]);
    return d1 * d2 < 0 && d3 * d4 < 0;
  }
  function segHitsRect(s, R, m) { // 선분-사각형 교차 (Liang–Barsky). 사각형을 m 만큼 줄여 가장자리 접촉은 무시
    var x0 = s[0].x, y0 = s[0].y, dx = s[1].x - x0, dy = s[1].y - y0, t0 = 0, t1 = 1;
    var p = [-dx, dx, -dy, dy], q = [x0 - (R.x + m), (R.x + R.w - m) - x0, y0 - (R.y + m), (R.y + R.h - m) - y0];
    for (var i = 0; i < 4; i++) {
      if (p[i] === 0) { if (q[i] < 0) return false; continue; }
      var t = q[i] / p[i];
      if (p[i] < 0) { if (t > t1) return false; if (t > t0) t0 = t; } else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
    return t0 < t1;
  }
  function bestOff(v, items, it) {
    var cs = cands(it.sz), best = cs[0], bc = Infinity;
    for (var i = 0; i < cs.length; i++) {
      var c = costAt(v, items, it, cs[i]) + i * 1e-4;
      if (c < 1e-3) return cs[i];
      if (c < bc) { bc = c; best = cs[i]; }
    }
    return best;
  }
  // target: { e(행, 새 행이면 임시 객체), tip:{x,y}, fixed: 직접 옮긴 박스 오프셋 } → { off, others:[{id, patch}] }
  function autoLayout(v, target) {
    var items = [];
    floorRows().forEach(function (e) { if (hasXY(e) && e.id !== target.e.id) items.push(itemOf(v, e)); });
    var me = itemOf(v, target.e, target.tip); me.isTarget = true; items.push(me);
    me.o = target.fixed || bestOff(v, items, me);
    relayout(v, items);
    return { off: r2(me.o), others: changedOf(items) };
  }
  // 새 마킹 자리: 고른 장비가 모두 찍힌 크기로 자리를 잡는다. full 이 아니면(철근콘크리트) 아직 적은 게 없어 한 줄이므로 위쪽 박스는 그만큼 내려 둔다
  function placeNew(tip, codes, full) {
    var tmp = { id: '_new', codes: codes, no: S.equips.length + 1 }, nl = autoLayout(V, { e: tmp, tip: tip }), o = nl.off;
    if (!full) o = r2(keepGap(o, sizeOf(tmp).h, LINE_H + PAD_Y * 2));
    return { at: { x: tip.x, y: tip.y, bx: o.x, by: o.y }, others: nl.others };
  }
  // 줄 수가 바뀌어 박스 높이가 h0 → h1 이 될 때: 화살표 끝보다 위에 있는 박스는 아래쪽을 그대로 두고 위로 늘린다(끝을 가리지 않게)
  function keepGap(o, h0, h1) { return o.y + h0 / 2 < 0 ? { x: o.x, y: o.y + h0 - h1 } : o; }
  function relayout(v, items, all) {
    for (var pass = 0; pass < 4; pass++) {
      var changed = false;
      items.forEach(function (it) {
        if (it.isTarget || (it.manual && !all) || costAt(v, items, it, it.o) < 1e-3) return;
        var nb = bestOff(v, items, it);
        if (costAt(v, items, it, nb) < costAt(v, items, it, it.o) - 1e-3) { it.o = nb; changed = true; }
      });
      if (!changed) break;
    }
  }
  function changedOf(items, force) {
    var out = [];
    items.forEach(function (it) {
      if (it.isTarget || (!force && it.o.x === it.o0.x && it.o.y === it.o0.y)) return;
      var o = r2(it.o), pt = { bx: o.x, by: o.y }; if (force) pt.boxManual = false;
      out.push({ id: it.id, patch: pt });
    });
    return out;
  }
  // 배치 계산 단위 = 마킹 단위 u (도면 기준 고정 크기). 확대와 상관없이 도면 위에서 겹치지 않게 한다.
  function U(v) { return eqU(v); }
  function r2(o) { return { x: Math.round(o.x * 100) / 100, y: Math.round(o.y * 100) / 100 }; }
  function r4(n) { return Math.round(n * 10000) / 10000; }
  function clamp01(n) { return Math.max(0, Math.min(1, n)); }
  // [겹침 자동 조정]: 이 층의 모든 박스(직접 옮긴 것 포함)를 다시 배치 (PC 와 같음). 실행 취소 가능.
  function arrangeAll() {
    if (!V || !V.W) return;
    var items = floorRows().filter(hasXY).map(function (e) { var it = itemOf(V, e); it.ghost = true; return it; });
    if (!items.length) { ui.toast('이 층에 마킹이 없습니다.'); return; }
    // 번호 순서대로 하나씩: 먼저 놓인 박스·지시선을 피해 자리를 잡고, 그 뒤 몇 번 다듬는다
    items.forEach(function (it) { it.o = bestOff(V, items, it); it.ghost = false; });
    relayout(V, items, true);
    return S.updateEquips(changedOf(items, true)).then(function () { ui.toast('박스 ' + items.length + '개를 겹치지 않게 다시 배치했습니다. 실행 취소 가능'); });
  }

  /* ---------- 화면 ---------- */
  function planIds(floor) { var p = (S.project.plans || {})[floor] || {}; return { own: p.equip || null, img: p.equip || p.base || null }; }
  function render(el) { renderBody(el); C.splitLayout(el); } // 넓은 화면: 도구 버튼을 세로 막대로 (plan.js)
  function renderBody(el) {
    el.textContent = '';
    if (!S.project) { el.appendChild(h('div', { class: 'empty' }, h('p', null, '열려 있는 프로젝트가 없습니다.'), h('p', { class: 'sub' }, '홈에서 프로젝트를 만들거나 열어 주세요.'))); return; }
    var p = S.project, floor = p.activeFloor, ids = planIds(floor), imgId = ids.img, conf = DM.equipConf(p);
    var rows = floorRows(), unplaced = rows.filter(function (e) { return !hasXY(e); });
    var fr = DM.takeFocus && DM.takeFocus('eplan');
    if (fr) pendingFocus = fr;
    var colorSel = h('select', { class: 'inp', 'aria-label': '새 마킹 박스 색상', value: conf.color, onchange: ui.guard(function (e) { return S.setEquipConf({ color: e.target.value }).then(function () { ui.toast('새 마킹의 박스 색상을 바꿨습니다. (이미 찍은 마킹은 편집창에서)'); }); }) },
      DM.EQUIP_COLORS.map(function (c) { return h('option', { value: c.hex }, '■ ' + c.name); }));
    colorSel.style.color = conf.color;
    // 막대 구성은 결함위치도와 같다 (plan.js toolBar): 자주 쓰는 것만 막대, 나머지는 [더보기]
    var picked = conf.list.filter(function (q) { return q.checked; }).map(function (q) { return q.code; }).join('·');
    el.appendChild(C.toolBar({
      jump: h('button', { class: 'btn jump', onclick: function () { cancelAll(); DM.go('esheet'); } }, '‹ 장비조사표'),
      floor: C.floorCtl(floor, function (f) { cancelAll(); V = null; return S.setActiveFloor(f); }),
      moreBadge: imgId ? unplaced.length : 0,
      more: [
        imgId && unplaced.length ? C.moreBtn('위치 미지정 ' + unplaced.length + '건 배치', function () { openUnplaced(unplaced); }) : null,
        imgId ? C.moreBtn(pathMode ? '경로 재정렬 취소' : '경로 재정렬 (번호 다시 매기기)', function () { if (pathMode) cancelPath(); else startPath(); }) : null,
        imgId ? C.moreBtn('겹침 자동 조정', arrangeAll) : null,
        h('label', { class: 'fld' }, h('span', null, '새 마킹 박스 색'), colorSel),
        imgId ? C.moreBtn('위치도 내보내기 (PDF · JPG · DXF)', function () { cancelAll(); DM.openPlanExport('equip'); }) : null,
        C.moreBtn(ids.own ? '도면 바꾸기' : imgId ? '장비용 도면 따로 불러오기' : '도면 불러오기 (PDF·이미지)', function () { C.pickPlanFile('equip'); }),
        C.moreBtn('층 관리', function () { cancelAll(); DM.openFloorManager(); }),
        ids.own ? C.moreBtn('장비 도면 삭제', removePlan, true) : null].concat(DM.extraTools && imgId ? DM.extraTools.filter(function (x) { return x.where === 'eplan'; }).map(function (x) { return C.moreBtn(x.label, function () { cancelAll(); ui.guard(x.run)(); }); }) : []), // PC 판 전용
      main: [
        h('button', { class: 'btn tb-equip', onclick: DM.openEquipList }, '장비 ' + (picked || '선택')),
        imgId ? h('button', { class: 'btn tb-undo', disabled: !S._undo.length, onclick: ui.guard(function () { return S.undo(); }) }, '↶ 취소') : null,
        imgId ? C.modeBtn('tb-add', addMode ? '마킹 추가 켜짐' : '+ 마킹 추가', addMode, function () { var on = !addMode; cancelAll(); addMode = on; render(el); })
          : h('button', { class: 'btn primary tb-add', onclick: function () { C.pickPlanFile('equip'); } }, '도면 불러오기')],
    }));

    if (!imgId) {
      if (pendingFocus) { pendingFocus = null; ui.toast(floor + ' 도면이 없어 위치를 보여 줄 수 없습니다. 먼저 도면을 불러와 주세요.', 4000); }
      el.appendChild(h('div', { class: 'empty' }, h('p', null, floor + ' 도면이 없습니다.'),
        C.loadChoice(true),
        h('p', { class: 'sub' }, '결함 위치도에 도면을 불러오면 여기서도 같은 도면을 씁니다. 장비조사용 도면이 따로 있으면 [도면 불러오기]로 여세요.')));
      return;
    }
    var hint = pathMode ? '번호를 매길 순서대로 마킹들을 지나가게 선을 그으세요. 손을 떼면 1번부터 재정렬됩니다. (두 손가락: 확대 / 뒤로가기: 취소)'
      : placing && placing.hint ? placing.hint : placing ? '도면에서 ' + placing.label + ' 조사 위치를 누르세요. (뒤로가기: 취소)'
      : addMode ? '조사 위치를 누르면 구조형식부터 고릅니다. 박스를 끌면 위치 조절.'
        : '박스를 누르면 편집, 박스를 끌면 지시선 조절, 화살표 끝을 끌면 조사 위치 이동. ' + (ids.own ? '' : '(결함 위치도 도면 사용 중)');
    var band = C.modeBand(hint, placing || addMode || pathMode, function () { cancelAll(); render(el); });

    var key = 'eq|' + p.id + '|' + floor + '|' + imgId;
    if (!V || V.key !== key) {
      V = C.makeViewer(key, imgId, { draw: drawMarks, focus: applyFocus, bind: bindGestures, onApply: onApply });
      V.layer = svgEl('svg', { class: 'eq-layer' });
      V.stage.appendChild(V.layer);
      V.el.classList.add('eq-view');
    }
    var old = V.el.querySelector('.eq-legend'); if (old) old.remove();
    V.el.appendChild(legend());
    C.setOverlay(V, [band]); // 안내 줄은 도면 위에 겹쳐 (plan.js)
    el.appendChild(V.el);
    if (V.ready && !V.fitted) C.fit(V);
    if (V.ready) { C.apply(V); drawMarks(V); applyFocus(V); }
  }
  // 범례 (PC '장비조사 범례'): 이 프로젝트에서 쓴 장비, 없으면 체크된 장비
  function legend() {
    var conf = DM.equipConf(S.project), used = {};
    S.equips.forEach(function (e) { (e.codes || []).forEach(function (c) { used[c] = 1; }); });
    var list = conf.list.filter(function (q) { return used[q.code]; });
    Object.keys(used).forEach(function (c) { if (!conf.list.some(function (q) { return q.code === c; })) list.push({ code: c, name: (DM.equipItemName && DM.equipItemName(c)) || '(목록에 없음)' }); });
    if (!list.length) list = conf.list.filter(function (q) { return q.checked; });
    return h('div', { class: 'eq-legend', 'aria-label': '장비조사 범례' }, h('b', null, '장비조사 범례'),
      list.map(function (q) { return h('div', null, h('span', { class: 'eq-code-tag' }, q.code), ' ' + q.name); }));
  }

  /* 장비조사표 → 위치도: 그 마킹을 가운데로 확대해 강조. 위치가 없으면 위치 지정 모드 */
  function applyFocus(v) {
    var f = pendingFocus; if (!f || !v.ready) return;
    pendingFocus = null;
    var e = S.equips.find(function (x) { return x.id === f.id; });
    if (!e) return;
    if (f.place || !hasXY(e)) { addMode = false; startPlacing(e.id, 'No.' + e.no + ' (' + DM.equipLabels(e).join('·') + ')'); return; }
    var r = C.rectOf(v.el), z = Math.min(v.maxZ || 50, Math.max(v.z, 60 / eqU(v)));
    v.z = z; v.tx = r.width / 2 - e.x * v.W * z; v.ty = r.height / 2 - e.y * v.H * z;
    C.apply(v);
    var g = v.layer.querySelector('.eq[data-id="' + e.id + '"]');
    if (g) { g.classList.add('focus'); setTimeout(function () { g.classList.remove('focus'); }, 2600); }
  }

  /* ---------- 제스처 (결함 위치도와 같은 규칙) ---------- */
  function bindGestures(v) {
    var el = v.el;
    el.addEventListener('pointerdown', function (e) {
      if (!v.ready) return;
      if (e.target.closest && e.target.closest('.zoom-ctl, .plan-ov')) return;
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* 캡처 없이 진행 */ }
      v.ptrs[e.pointerId] = { x: C.cX(e), y: C.cY(e) };
      var ids = Object.keys(v.ptrs), lock = ui.sideOpen(); // 입력창이 떠 있으면 도면은 이동·확대만
      if (ids.length === 1 && lock) { v.gesture = { type: 'one', sx: C.cX(e), sy: C.cY(e), lx: C.cX(e), ly: C.cY(e), moved: false, g: null, lock: true }; return; }
      if (ids.length === 1 && pathMode) {
        var r0 = C.rectOf(el);
        v.gesture = { type: 'path', pts: [C.toRatio(v, C.cX(e), C.cY(e))], scr: [{ x: C.cX(e) - r0.left, y: C.cY(e) - r0.top }], len: 0 };
        C.drawPath(v, v.gesture.scr);
        return;
      }
      if (ids.length === 1) {
        var t = e.target.closest ? e.target : null;
        var g = t && t.closest('.eq'), box = t && t.closest('.eq-hitbox'), tip = t && t.closest('.eq-tip');
        v.gesture = { type: 'one', sx: C.cX(e), sy: C.cY(e), lx: C.cX(e), ly: C.cY(e), moved: false, g: g, box: !!box, tip: !!tip };
        if (box) v.gesture.o0 = { x: parseFloat(g.dataset.ox), y: parseFloat(g.dataset.oy) };
      } else if (ids.length === 2) {
        var a = v.ptrs[ids[0]], b = v.ptrs[ids[1]];
        if (v.gesture && v.gesture.g && v.gesture.moved) drawMarks(v);
        if (v.gesture && v.gesture.type === 'path') C.clearPath(v);
        v.gesture = { type: 'pinch', d0: dist(a, b), z0: v.z };
      }
    });
    el.addEventListener('pointermove', function (e) {
      if (!v.ptrs[e.pointerId]) return;
      v.ptrs[e.pointerId] = { x: C.cX(e), y: C.cY(e) };
      var g = v.gesture; if (!g) return;
      var r = C.rectOf(el);
      if (g.type === 'pinch') {
        var ids = Object.keys(v.ptrs); if (ids.length < 2) return;
        var a = v.ptrs[ids[0]], b = v.ptrs[ids[1]];
        C.zoomAt(v, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, g.z0 * dist(a, b) / g.d0);
        g.z0 = v.z; g.d0 = dist(a, b);
        return;
      }
      if (g.type === 'path') {
        var last = g.scr[g.scr.length - 1], sp = { x: C.cX(e) - r.left, y: C.cY(e) - r.top }, step = Math.hypot(sp.x - last.x, sp.y - last.y);
        if (step < 3) return;
        g.len += step; g.scr.push(sp); g.pts.push(C.toRatio(v, C.cX(e), C.cY(e)));
        C.drawPath(v, g.scr);
        return;
      }
      if (g.type !== 'one') return;
      if (!g.moved && Math.hypot(C.cX(e) - g.sx, C.cY(e) - g.sy) > (e.pointerType === 'touch' ? C.TAP_SLOP_TOUCH : C.TAP_SLOP)) g.moved = true;
      if (!g.moved) return;
      var row = g.g && S.equips.find(function (x) { return x.id === g.g.getAttribute('data-id'); });
      if (g.box && row) { // 박스 끌기: 화살표 끝은 고정, 연결선만 바뀜
        var u = eqU(v) * v.z, no = { x: g.o0.x + (C.cX(e) - g.sx) / u, y: g.o0.y + (C.cY(e) - g.sy) / u };
        g.cur = no; replaceMark(v, g, buildMark(v, row, no));
      } else if (g.tip && row) { // 화살표 끝 끌기: 마킹 전체 이동 (미리보기)
        var q = C.toRatio(v, C.cX(e), C.cY(e));
        g.tipAt = { x: clamp01(q.x), y: clamp01(q.y) }; replaceMark(v, g, buildMark(v, row, null, g.tipAt));
      } else if (!g.g) {
        v.tx += C.cX(e) - g.lx; v.ty += C.cY(e) - g.ly; C.apply(v);
      }
      g.lx = C.cX(e); g.ly = C.cY(e);
    });
    function end(e) {
      if (!v.ptrs[e.pointerId]) return;
      delete v.ptrs[e.pointerId];
      var g = v.gesture, left = Object.keys(v.ptrs).length;
      if (g && g.type === 'pinch') { v.gesture = left ? { type: 'idle' } : null; return; }
      if (g && g.type === 'path') {
        v.gesture = null;
        if (e.type === 'pointercancel') { C.clearPath(v); return; }
        finishPath(v, g.pts, g.len);
        return;
      }
      if (!g || g.type !== 'one') { if (!left) v.gesture = null; return; }
      v.gesture = null;
      if (e.type === 'pointercancel') { if (g.g) drawMarks(v); return; }
      var id = g.g && g.g.getAttribute('data-id'), row = id && S.equips.find(function (x) { return x.id === id; });
      if (g.moved && g.box && row && g.cur) { // 박스 위치 저장. 직접 옮긴 박스는 이후 자동 조정하지 않는다
        var o = r2(g.cur);
        ui.guard(function () { return S.updateEquip(id, { bx: o.x, by: o.y, boxManual: true }); })();
        return;
      }
      if (g.moved && g.tip && row && g.tipAt) { // 조사 위치 이동 저장 (직접 옮긴 박스가 아니면 새 자리에서 자동 배치)
        var mp = { x: r4(g.tipAt.x), y: r4(g.tipAt.y) }, ml = autoLayout(v, { e: row, tip: mp, fixed: row.boxManual ? offOf(row) : null });
        if (!row.boxManual) { mp.bx = ml.off.x; mp.by = ml.off.y; }
        ui.guard(function () { return S.updateEquips([{ id: id, patch: mp }].concat(ml.others)); })();
        return;
      }
      if (g.moved) return;
      if (g.lock) { ui.lockedTap(); return; }
      var q = C.toRatio(v, C.cX(e), C.cY(e));
      if (placing && placing.hint) { // 철근콘크리트: 자리 추가(at) / 합칠 마킹 고르기(mark)
        var P = placing, out = q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1;
        if (P.mark ? !row : out) { if (P.mark) ui.toast('합칠 마킹의 박스를 누르세요.'); return; }
        cancelPlacing(true); rerender();
        if (P.mark) P.mark(row); else P.at({ x: r4(q.x), y: r4(q.y) });
        return;
      }
      if (row) { DM.openEquipEditor(id); return; }
      if (q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1) return;
      if (placing) {
        var pid = placing.id, pr = S.equips.find(function (x) { return x.id === pid; }), pp = { x: r4(q.x), y: r4(q.y) };
        cancelPlacing();
        if (!pr) return;
        var pl = autoLayout(v, { e: pr, tip: pp, fixed: pr.boxManual ? offOf(pr) : null });
        if (!pr.boxManual) { pp.bx = pl.off.x; pp.by = pl.off.y; }
        ui.guard(function () { return S.updateEquips([{ id: pid, patch: pp }].concat(pl.others)); })();
        return;
      }
      if (addMode) {
        firstCodes(function (codes, rc) {
          // 번호는 저장 뒤 정해지므로, 배치 계산은 같은 줄 수·비슷한 글자 수의 임시 행으로 한다
          var nl = placeNew({ x: r4(q.x), y: r4(q.y) }, codes, !(rc.rc || rc.sm)), np = Object.assign(nl.at, { codes: codes }, rc);
          // 찍자마자 편집창을 열어 내용을 쭉 입력 (2026-12-15 사용자: "결함 마킹처럼 마킹 누르자마자 내용 입력을 쭉 하고 마킹과 조사표에 내용이 저장되는 방식으로")
          ui.guard(function () { return S.addEquip(np, nl.others).then(function (row2) { DM.openEquipEditor(row2.id, null, null, true, row2.rc || row2.sm ? 'start' : undefined); }); })();
        });
      }
    }
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', function (e) {
      if (!v.ready) return;
      e.preventDefault();
      var r = C.rectOf(el);
      C.zoomAt(v, C.cX(e) - r.left, C.cY(e) - r.top, v.z * Math.pow(1.0015, -e.deltaY));
    }, { passive: false });
  }
  /* 장비 고르기 창: 등록된 장비(장비 목록) 버튼, 여러 개 켜기. 처음엔 바로 전에 고른 것(없으면 목록의 기본 체크)이 켜져 있다.
     [확인] → 그 장비로 마킹, [닫기] → 마킹 안 함.
     구조를 철근콘크리트로 두면 배근·강도·규격… 을 한 화면에 적는 마킹(rebar.js), 철골은 예전 화면. done(codes, 행에 더할 값) */
  function lastCodes(list) {
    return (S.eqPick || list.filter(function (x) { return x.checked; }).map(function (x) { return x.code; })).filter(function (c) { return list.some(function (x) { return x.code === c; }); });
  }
  /* 새 마킹: 철근콘크리트면 장비를 묻지 않고 바로 전 장비(처음엔 목록의 기본 체크)로 찍고 부재 이름·모양 창부터
     (2026-12-17 사용자 "처음 마킹 찍으면 이 화면 말고 부재 이름이랑 부재 그림(형태) 고르는 창이 먼저"). (2026-12-18 부터는 아래 구조형식 선택 창이 먼저) */
  // 2026-12-18 사용자 "마킹 처음 찍을 떄 이거 없애고 … 저기 뜨는 팝업이 제일 먼저 나오게 해줘": 새 마킹은 늘 구조형식 고르기 창부터.
  // 철근콘크리트면 [확인] 뒤 부재 이름·모양 창 (그 창의 '조사 장비 … 눌러서 바꾸기' 버튼은 뺌)
  function firstCodes(done) { pickCodes(done); }
  /* 구조형식 고르기 (2026-12-18 사용자 "조사장비 선택 말고 구조형식 선택으로 바꿔 / 어차피 마킹 안에 회색처리 되있다가 조사하면 하나씩 켜서 하는데 저기서 선택하는건 의미가 없는 것 같아").
     장비는 묻지 않고 목록의 기본 장비(바로 전 것)로 찍음. 누르면 바로 다음 창 */
  function pickCodes(done) {
    var list = DM.equipConf(S.project).list;
    if (!list.length) { ui.toast('[장비 목록]에 장비를 먼저 등록해 주세요.', 3500); return; }
    var codes = lastCodes(list); if (!codes.length) codes = list.map(function (x) { return x.code; });
    var kind = S.eqKind || 'rc', sh;
    var kinds = h('div', { class: 'qk-grid two eq-kind' }, [['rc', '철근콘크리트'], ['st', '철골']] /* '철골 · 기타' → '철골' (2026-12-18 사용자 "그냥 철골로 하고 나머지 구조 형식은 추가하면 버튼 새로 만들면 돼") */.map(function (k) {
      return h('button', { type: 'button', class: 'btn qk-opt' + (kind === k[0] ? ' on' : ''), 'aria-pressed': String(kind === k[0]), onclick: function () {
        S.eqKind = k[0]; sh.close(); done(codes.slice(), (k[0] === 'rc' && DM.rebar.start(codes.slice())) || (k[0] === 'st' && DM.stmark && DM.stmark.start()) || {}); // 철골 = stmark.js 화면
      } }, k[1]);
    }));
    sh = ui.sheet('구조형식 선택', h('div', { class: 'qk' }, kinds, h('p', { class: 'sub' }, '조사 항목은 마킹 안에서 조사한 것만 켜집니다')),
      [h('button', { class: 'btn grow', onclick: function () { sh.close(); } }, '닫기')], null, { side: true }); // 가운데 말고 오른쪽 탭에 (2026-12-18 사용자 "탭 오른쪽에 뜨게하고 가운데 말고")
  }
  function replaceMark(v, g, n) { if (g.g.parentNode) { g.g.parentNode.replaceChild(n, g.g); n.classList.add('drag'); g.g = n; } }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y) || 1; }

  /* ---------- 경로 재정렬 (결함 위치도와 같음) ---------- */
  function startPath() {
    cancelAll();
    pathMode = { unlayer: ui.pushLayer(function () { cancelPath(); }) };
    rerender();
  }
  function cancelPath(silent) {
    if (!pathMode) return;
    var u = pathMode.unlayer; pathMode = null; if (u) u();
    if (V) C.clearPath(V);
    if (!silent) rerender();
  }
  function finishPath(v, pts, len) {
    var floor = S.project.activeFloor, rows = floorRows().filter(hasXY);
    if (len < 30 || pts.length < 2) { C.clearPath(v); ui.toast('선을 조금 더 길게 그어 주세요.'); return; }
    if (!rows.length) { C.clearPath(v); ui.toast('이 층에 마킹이 없습니다.'); return; }
    var order = C.pathOrder(v, pts, rows).map(function (o) { return o.id; });
    var before = rows.map(function (e) { return e.id + ':' + e.no; }).join(',');
    v.svg.classList.add('fade');
    setTimeout(function () { C.clearPath(v); }, 1200);
    var u = pathMode && pathMode.unlayer; pathMode = null; if (u) u();
    ui.guard(function () {
      return S.reorderEquipFloor(floor, order).then(function () {
        var after = floorRows().filter(hasXY).map(function (e) { return e.id + ':' + e.no; }).join(',');
        ui.toast(before === after ? '이미 경로 순서와 같습니다.' : '경로 순서로 마킹 ' + rows.length + '건의 번호를 다시 매겼습니다. 실행 취소 가능', 3500);
      });
    })();
  }

  /* ---------- 위치 미지정 행 배치 ---------- */
  function openUnplaced(list) {
    var s = ui.sheet('위치 미지정 장비조사 (' + list.length + '건)', h('div', { class: 'pick-list' }, list.map(function (e) {
      return h('button', { class: 'pick', onclick: function () { s.close(); addMode = false; startPlacing(e.id, 'No.' + e.no + ' (' + DM.equipLabels(e).join('·') + ')'); } },
        DM.equipBadge(e), h('span', null, [e.member && e.member !== '-' ? e.member : '', e.gridCol, e.remark].filter(Boolean).join(' · ') || '(정보 없음)'));
    })));
  }
  function startPlacing(id, label) {
    cancelPlacing();
    placing = { id: id, label: label };
    placing.unlayer = ui.pushLayer(function () { cancelPlacing(); rerender(); });
    rerender();
  }
  function cancelPlacing(done) { if (placing) { var p = placing; placing = null; if (p.unlayer) p.unlayer(); if (done !== true && p.cancel) setTimeout(p.cancel, 0); } }
  // 도면에서 한 곳(at) 또는 마킹 하나(mark) 고르기 (rebar.js). 그만두면 cancel
  function pick(o) {
    cancelAll(); placing = o;
    placing.unlayer = ui.pushLayer(function () { cancelPlacing(); rerender(); });
    rerender();
  }
  function cancelAll() { cancelPlacing(); cancelPath(true); addMode = false; }
  function rerender() { if (DM.activeTab && DM.activeTab() === 'eplan') render(document.getElementById('main')); }

  function removePlan() {
    var f = S.project.activeFloor;
    return ui.confirm(f + ' 장비조사 전용 도면을 삭제할까요? 결함 위치도 도면이 있으면 그 도면으로 돌아갑니다. 마킹 위치는 그대로 남습니다.', '삭제', true).then(function (ok) {
      if (ok) { V = null; return S.setPlan(f, null, 'equip'); }
    });
  }

  DM.registerTab({ id: 'eplan', label: '장비위치도', order: 4, render: render, leave: function () { cancelPlacing(); cancelPath(true); } });
  DM.equipPlan = { placeNew: placeNew, keepGap: function (o, h0, h1) { return r2(keepGap(o, h0, h1)); }, pick: pick, hasPlan: function () { return !!planIds(S.project.activeFloor).img; }, pickCodes: pickCodes, firstCodes: firstCodes, autoLayout: function (t) { return autoLayout(V, t); }, sizeOf: sizeOf }; // 테스트용
})(window.DM = window.DM || {});
