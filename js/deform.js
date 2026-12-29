/* '변형 및 기울기' 탭 · '채움벽·허리벽' 탭 (2026-12-21 사용자: "장비조사표랑 수량선정 탭 사이에 '변형 및 기울기' 탭 추가해둬"
   → "변형 및 기울기는 장비조사 위치도처럼 도면은 같은걸 사용하되 마킹은 따로 찍혀야해"
   → "허리벽 채움벽, 변위 변형 이 폴더에 보고서 샘플 넣어뒀어 분석하고 … 프로그램에 반영해줘. 기호는 그냥 보고서에 사용된거 쓰면 돼")
   → 2026-12-28 조사위치도 4장(기울기·부동침하·부재처짐·허리벽 채움벽)을 받고 "도면대로 바꿔줘": 표시 방식을 그 도면과 같게.
   보고서 샘플(변위·변형 조사 3.8 / 조적채움벽 및 허리벽 현황 조사 3.6)과 해설서 6.3 차·표 6.34·6.35 기준.
   - 도면: 결함위치도 도면(plans[층].base). 보기는 DM.planCore
   - 마킹: project.plans[층].deforms = [{ id, kind, x, y, memo, photoId, …항목별 값 }]
       kind 'sag'    부재 처짐   : name(부재 이름 RG1), member(보/천장 슬래브), span(구간), dir(X/Y), L(측정간격), p = [{ x, y, v }] 끝·중앙·끝 3점 (읽은 값 그대로)
                                  변형량 δ = (끝+끝)/2 − 중앙 (음수 = 가운데가 위로), 1/X = L/|δ|, 등급 표6.34 (L/480 이하 … e L/150 초과)
                                  처짐만 a 범위여도 기본 b ("기울기는 등급표를 따라가는게 맞아 / 기본값 b는 부재처짐을 말한거야"): 2026-12-28 사용자 "신축 건물이라도 경미한 손상은 필연적으로 존재하기 때문에, 기본값은 b로 할거야". sound(경미한 손상도 없음)를 체크한 것만 a
       kind 'settle' 부동침하     : member, dir(X/Y), span, l(경간), p = [{ x, y, v }] 측정점마다 하나  δ = 최대 − 최소, 1/X = l/δ, 등급 표6.35
                                  도면: 점 + 읽은 값, X방향 파랑 · Y방향 빨강 (처짐도 같음)
       kind 'tilt'   건축물 기울기 : 모서리 x·y, face(정면/우측면/배면/좌측면 = 도면 아래/오른쪽/위/왼쪽), arrow(그 면을 밖에서 볼 때 ←/→), d(변형량 δ), H(측정높이)  1/X = H/δ, 등급 표6.35
                                  도면: 모서리에서 그 면 쪽으로 나간 ㄱ자 화살표 + 동그라미 번호 + 'n.nnmm'
       글자 자리를 끌어서 옮긴 것 (2026-12-28 사용자 "번호 마킹이랑 측정값 위치를 옮길 수 있게 해줘 / 결함마킹 옮기는 것 처럼"), 모두 마킹 크기 D 단위라 도면과 함께 커짐:
         p[i].at = [dx, dy] 점 → 값 글자 가운데 · 기울기 nAt = 번호 원, vAt = 값 글자 (둘 다 자동 자리에서 옮긴 만큼, 값은 번호를 따라감)
       (kind 없는 옛 마킹은 'sag', 점 하나에 값을 모은 옛 마킹 dx/dy·pts 는 norm() 이 점으로 펼침)
   - 선 마킹(조적벽): project.plans[층].walls = [{ id, x1, y1, x2, y2, wk(허리벽/채움벽/상부 채움벽), code(P-1/F-1), t(1.0B), H, st(양호/보통/불량),
       fin(마감 모르타르 양쪽면/한쪽면/없음), gap(골조 이격 없음/있음), joint(줄눈·사춤 양호/불충분), memo, photoId }]
       도면: 기호마다 정해진 색 띠 + 왼쪽 아래 범례 '조적 허리벽 P-1, 1.0B, H : 1950, 양호' (채움벽은 H 없음) — 같은 기호는 같은 벽 종류
   - 번호: 종류마다 층 순서 → 찍은 순서 (건물 전체 연속). 끌어서 옮기고 누르면 입력창. 실행 취소 됨 */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui, C = DM.planCore;
  var RED = '#FF0000', BLUE = '#0000FF';
  var KINDS = {
    sag: { name: '부재 처짐', short: '처짐', color: '#7C3AED', btn: '처짐' },
    settle: { name: '부동침하', short: '침하', color: '#0E7490', btn: '부동침하' },
    tilt: { name: '건축물 기울기', short: '기울기', color: '#B45309', btn: '기울기' },
  };
  var OUT = { 정면: [0, 1], 우측면: [1, 0], 배면: [0, -1], 좌측면: [-1, 0] }; // 도면에서 그 면이 있는 쪽 (정면 = 아래)
  var WKS = ['허리벽', '채움벽', '상부 채움벽'];
  // 기호 색: 도면 범례 그대로 (P-1 분홍 · P-2 주황 · P-3 초록 · P-4 파랑 · 채움벽 F-1 빨강 · 상부 채움벽 F-1 하늘), 그 뒤 번호는 겹치지 않는 색
  var WCOL = {
    허리벽: ['#FF00FF', '#FF8000', '#00FF00', '#0000FF', '#7F00FF', '#827717', '#795548', '#FFC400'],
    채움벽: ['#FF0000', '#8B0000', '#FF7F9F', '#B23A00'],
    '상부 채움벽': ['#00FFFF', '#008B8B', '#5B9BD5', '#00695C'],
  };
  var THICK = ['0.5B', '1.0B', '1.5B', '2.0B'], STATES = ['양호', '보통', '불량'];
  var mode = null, wallStart = null; // mode: null | 'sag' | 'settle' | 'tilt' | 'wall'
  var cur = null;    // 점을 이어 찍는 중인 마킹 { floor, id }
  var ed = null;     // 이어 찍는 중 값을 적고 있는 점 { x, y, v(적는 중인 값), v0(저장된 값) }
  var view = null;   // 도면에 보일 종류 (null = 모두). 위치도가 종류마다 한 장씩이라 따로 볼 수 있게
  var sheetNow = null; // 열려 있는 입력창 { save } — 다른 탭으로 가면 저장하고 닫음
  var missAt = null; // '덜 적은 마킹' 에서 마지막에 연 것
  var draft = null;  // 입력창에서 고치는 중 / 끄는 중인 값 { id, r } → 도면에 바로 보임

  /* ---------- 자료 ---------- */
  function plan(floor, p) { p = p || S.project; return p && p.plans && p.plans[floor]; }
  function kindOf(r) { return KINDS[r.kind] ? r.kind : 'sag'; }
  function norm(r) { // 옛 모양(점 하나에 값 모음) → 측정점 목록
    var k = kindOf(r), o, vs, d, memo;
    if (k === 'tilt' || Array.isArray(r.p)) return r;
    function pts(vals, dir) { return vals.map(function (v, i) { var s = (i - (vals.length - 1) / 2) * 0.03; return { x: r4(r.x + (dir === 'Y' ? 0 : s)), y: r4(r.y + (dir === 'Y' ? s : 0)), v: v == null ? '' : String(v) }; }); }
    function any(q) { return q && [q.e1, q.c, q.e2].some(function (v) { return num(v) != null; }); }
    if (k === 'settle') { o = Object.assign({}, r, { p: pts(r.pts || [''], r.dir) }); delete o.pts; return o; }
    d = any(r.dx) || !any(r.dy) ? 'X' : 'Y'; vs = (d === 'X' ? r.dx : r.dy) || null; memo = r.memo || '';
    if (d === 'X' && any(r.dy)) memo = [memo, 'Y방향 ' + [r.dy.e1, r.dy.c, r.dy.e2].join('/') + (r.dy.L ? ' (L ' + r.dy.L + ')' : '')].filter(Boolean).join(', ');
    o = Object.assign({}, r, { kind: 'sag', dir: d, name: r.name || '', L: (vs && vs.L) || '', memo: memo, p: any(vs) ? pts([vs.e1, vs.c, vs.e2], d) : [{ x: r.x, y: r.y, v: '' }] });
    delete o.dx; delete o.dy;
    return o;
  }
  function list(floor, p) { var e = plan(floor, p); return ((e && e.deforms) || []).map(norm); }
  function wallList(floor) { var e = plan(floor); return (e && e.walls) || []; }
  function wkOf(w) { return WKS.indexOf(w.wk) >= 0 ? w.wk : '허리벽'; }
  function numbers(p) { // { id: 종류 안 번호 }
    p = p || S.project; var out = {}, n = {};
    if (!p) return out;
    (p.floors || []).forEach(function (f) {
      var e = plan(f, p) || {};
      (e.deforms || []).forEach(function (r) { var k = kindOf(r); out[r.id] = n[k] = (n[k] || 0) + 1; });
      (e.walls || []).forEach(function (w) { var k = wkOf(w); out[w.id] = n[k] = (n[k] || 0) + 1; });
    });
    return out;
  }
  function all(p) {
    p = p || S.project; var out = [], nos = numbers(p);
    if (!p) return out;
    (p.floors || []).forEach(function (f) { list(f, p).forEach(function (r) { out.push(Object.assign({ floor: f, no: nos[r.id] }, r, { kind: kindOf(r) })); }); });
    return out;
  }
  function allWalls(p) {
    p = p || S.project; var out = [], nos = numbers(p);
    if (!p) return out;
    (p.floors || []).forEach(function (f) { ((plan(f, p) || {}).walls || []).forEach(function (w) { out.push(Object.assign({ floor: f, no: nos[w.id] }, w)); }); });
    return out;
  }
  function find(id) { return all().find(function (r) { return r.id === id; }) || null; }
  function findWall(id) { return allWalls().find(function (r) { return r.id === id; }) || null; }
  function label(no, kind) { return (KINDS[kind] || KINDS.sag).short + no; }
  function wallName(w) { return wkOf(w).replace(' ', '') + w.no; }
  function r4(n) { return Math.round(n * 10000) / 10000; }
  function newId(pre) { return pre + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  /* 측정점 줄 맞추기: 방향(처음·끝 점이 더 벌어진 쪽)을 정하고 그 방향 순서로. asp = 도면 가로/세로 */
  function lineUp(r, asp) {
    var p = r.p.slice(), a = p[0], w = 0, ht = 0;
    p.forEach(function (q) { p.forEach(function (s) { w = Math.max(w, Math.abs(q.x - s.x)); ht = Math.max(ht, Math.abs(q.y - s.y)); }); });
    if (a && p.length > 1 && !r.dirFix) r.dir = w * (asp || 1) >= ht ? 'X' : 'Y';
    p.sort(function (q, s) { return r.dir === 'Y' ? q.y - s.y : q.x - s.x; });
    r.p = p; if (p[0]) { r.x = p[0].x; r.y = p[0].y; }
    return r;
  }
  // 찍힌 점들이 놓인 줄: 가로 'X' / 세로 'Y' (점 하나면 null)
  function lineDir(p, asp) {
    if (p.length < 2) return null;
    var xs = p.map(function (q) { return q.x; }), ys = p.map(function (q) { return q.y; });
    return (Math.max.apply(null, xs) - Math.min.apply(null, xs)) * (asp || 1) >= Math.max.apply(null, ys) - Math.min.apply(null, ys) ? 'X' : 'Y';
  }
  /* 2026-12-28 사용자 "처짐이랑 부동침하는 수직, 수평으로 마킹을 연달아 찍을 수 있게": 둘째 점에서 가로·세로가 정해지고, 그다음 점은 모두 첫 점과 같은 줄에 맞춤 */
  function snapLine(p, x, y, asp) {
    var d = lineDir(p, asp) || (Math.abs(x - p[0].x) * (asp || 1) >= Math.abs(y - p[0].y) ? 'X' : 'Y');
    return d === 'X' ? { x: r4(x), y: p[0].y } : { x: p[0].x, y: r4(y) };
  }
  function lastOf(floor, kind) { // 이 층에서 바로 앞에 찍은 같은 종류, 없으면 다른 층
    function k(r) { return kindOf(r) === kind; }
    return list(floor).filter(k).slice(-1)[0] || all().filter(k).slice(-1)[0] || null;
  }
  function add(floor, kind, x, y, more) { // 처짐·침하는 첫 측정점, 기울기는 모서리
    var r = { id: newId('df'), kind: kind, x: r4(x), y: r4(y), memo: '', photoId: '' };
    var pv = lastOf(floor, kind) || {}; // 측정높이·측정간격·부재는 바로 앞 마킹 값을 이어받음 (2026-12-28 개선점 '오류·불편 먼저')
    if (kind === 'sag') Object.assign(r, { member: pv.member || '보', name: '', span: '', dir: 'X', L: pv.L || '', p: [{ x: r.x, y: r.y, v: '' }] });
    if (kind === 'settle') Object.assign(r, { member: '바닥 슬래브', dir: 'X', span: '', l: '', p: [{ x: r.x, y: r.y, v: '' }] });
    if (kind === 'tilt') Object.assign(r, { d: '', H: pv.H || '' }, tiltSide(floor, r));
    Object.assign(r, more || {});
    return S.setDeforms(floor, list(floor).concat([r])).then(function () { return r; });
  }
  function addPoint(floor, id, x, y, asp) { // 처짐·침하에 측정점 하나 더
    var r = list(floor).find(function (q) { return q.id === id; });
    if (!r || (r.kind === 'sag' && r.p.length >= 3)) return Promise.resolve();
    var s = snapLine(r.p, x, y, asp), n = lineUp(Object.assign({}, r, { p: r.p.concat([{ x: s.x, y: s.y, v: '' }]) }), asp);
    return update(floor, id, n);
  }
  // 기울기: 도면처럼 화살표는 건물 바깥쪽이 기본. 같은 모서리에 이미 있으면 남은 방향으로
  function sides(floor, r) { // 건물의 오른쪽·아래쪽 모서리인가 (같은 줄에 찍힌 옆 모서리와 비교, 없으면 찍은 모서리들의 가운데, 아직 한 곳뿐이면 도면 가운데)
    var ts = list(floor).filter(function (q) { return kindOf(q) === 'tilt' && q.id !== r.id; });
    var xs = ts.map(function (q) { return q.x; }).concat([r.x]), ys = ts.map(function (q) { return q.y; }).concat([r.y]);
    function mid(v) { var a = Math.min.apply(null, v), b = Math.max.apply(null, v); return b - a > 0.03 ? (a + b) / 2 : 0.5; }
    function beside(a, b) { // 축 b 로 나란한(3% 안) 모서리 중 가장 나란하고 가까운 것 → 그보다 a 가 큰가
      var c = ts.filter(function (q) { return Math.abs(q[b] - r[b]) < 0.03 && Math.abs(q[a] - r[a]) > 0.02; })
        .sort(function (p, q) { return Math.round((Math.abs(p[b] - r[b]) - Math.abs(q[b] - r[b])) * 200) || Math.abs(p[a] - r[a]) - Math.abs(q[a] - r[a]); })[0];
      return c ? r[a] > c[a] : null;
    }
    var rt = beside('x', 'y'), dn = beside('y', 'x');
    return { right: rt == null ? r.x >= mid(xs) : rt, down: dn == null ? r.y >= mid(ys) : dn };
  }
  function frontal(f) { return f === '정면' || f === '배면'; }
  function corner(floor, r) { return list(floor).filter(function (q) { return kindOf(q) === 'tilt' && q.id !== r.id && Math.abs(q.x - r.x) < 0.002 && Math.abs(q.y - r.y) < 0.002; }); } // 같은 모서리에 찍힌 것
  function cornerFull(ts) { return ts.some(function (q) { return frontal(q.face); }) && ts.some(function (q) { return !frontal(q.face); }); } // 좌우·앞뒤 두 방향이 다 있음
  function tiltSide(floor, r) {
    var s = sides(floor, r), ud = s.down ? '정면' : '배면', lr = s.right ? '우측면' : '좌측면';
    var here = corner(floor, r);
    // 새 모서리는 바로 앞에 찍은 면이 이어지면 그 면부터 → 건물을 한 바퀴 돌며 찍으면 도면처럼 ①~⑧
    var last = list(floor).filter(function (q) { return kindOf(q) === 'tilt' && q.id !== r.id; }).slice(-1)[0];
    var face = here.length ? (here.some(function (q) { return frontal(q.face); }) ? lr : ud) : last && last.face === lr ? lr : ud;
    return { face: face, arrow: outward(face, s.right, s.down) };
  }
  function outward(face, right, down) { return (face === '정면' ? right : face === '배면' ? !right : face === '우측면' ? !down : down) ? '→' : '←'; }
  function arrowVec(r) { // 그 면을 밖에서 볼 때 왼쪽/오른쪽 → 도면에서의 방향
    var o = OUT[r.face] || OUT['정면'], s = r.arrow === '→' ? 1 : -1;
    return [o[1] * s, -o[0] * s];
  }
  function arrowSign(r) { var a = arrowVec(r); return a[0] > 0 ? '→' : a[0] < 0 ? '←' : a[1] > 0 ? '↓' : '↑'; }
  /* 기운 쪽(도면의 ←→↑↓) 하나로 정하기: 좌우로 기운 값은 정면·배면에서, 위아래(앞뒤)로 기운 값은 좌·우측면에서 잰 것 → 모서리가 건물 어느 쪽이냐로 면이 정해짐 */
  var OPP = { 정면: '배면', 배면: '정면', 우측면: '좌측면', 좌측면: '우측면' };
  function faceFor(floor, r, sign) {
    var lr = sign === '←' || sign === '→', s;
    if (lr === (r.face === '정면' || r.face === '배면')) return r.face; // 같은 축이면 고른 면 그대로
    s = sides(floor, r);
    return lr ? (s.down ? '정면' : '배면') : (s.right ? '우측면' : '좌측면');
  }
  function turn(r, sign, face) {
    var a = arrowSign({ face: face, arrow: '←' }) === sign ? '←' : '→';
    if (r.face !== face || r.arrow !== a) { if (r.nAt) r.nAt = null; if (r.vAt) r.vAt = null; } // 화살표가 바뀌면 옮겨 둔 글자 자리는 맞지 않음
    r.face = face; r.arrow = a; return r;
  }
  function update(floor, id, patch) { return S.setDeforms(floor, list(floor).map(function (r) { return r.id === id ? Object.assign({}, r, patch) : r; })); }
  function remove(floor, id) { return S.setDeforms(floor, list(floor).filter(function (r) { return r.id !== id; })); }
  function addWall(floor, a, b, asp) {
    var last = allWalls().slice(-1)[0], dx = Math.abs(b.x - a.x) * (asp || 1), dy = Math.abs(b.y - a.y);
    b = { x: b.x, y: b.y };
    if (dy < dx * 0.1) b.y = a.y; else if (dx < dy * 0.1) b.x = a.x; // 거의 가로·세로면 곧게
    var w = { id: newId('mw'), x1: r4(a.x), y1: r4(a.y), x2: r4(b.x), y2: r4(b.y), wk: last ? wkOf(last) : '허리벽', code: last ? last.code : 'P-1',
      t: last ? last.t : '1.0B', H: last ? last.H : '', st: last ? last.st : '', fin: last ? last.fin : '', gap: '', joint: '', memo: '', photoId: '' };
    return S.setWalls(floor, wallList(floor).concat([w])).then(function () { return w; });
  }
  function updateWall(floor, id, patch) { return S.setWalls(floor, wallList(floor).map(function (r) { return r.id === id ? Object.assign({}, r, patch) : r; })); }
  function removeWall(floor, id) { return S.setWalls(floor, wallList(floor).filter(function (r) { return r.id !== id; })); }

  /* ---------- 계산 (보고서 표와 같은 식) ---------- */
  function num(v) { var s = String(v == null ? '' : v).replace(/,/g, '').trim(); if (s === '' || s === '-') return null; var n = parseFloat(s); return isFinite(n) ? n : null; }
  function round1(n) { var k = Math.round(Math.abs(n) * 10 + 1e-7) / 10; return n < 0 && k ? -k : k; } // 엑셀 ROUND 와 같게 (-2.75 → -2.8)
  function gradeTilt(X) { if (X == null) return ''; return X >= 750 ? 'a' : X >= 500 ? 'b' : X >= 250 ? 'c' : X >= 150 ? 'd' : 'e'; } // 표6.35 '이내'
  function gradeSag(X, sound) { if (X == null) return ''; return X >= 480 ? (sound ? 'a' : 'b') : X >= 240 ? 'c' : X >= 150 ? 'd' : 'e'; } // 표6.34
  function ratio(L, d) { if (L == null || d == null) return null; if (!d) return Infinity; return L / Math.abs(d); }
  function fmtX(X, k) { if (X == null) return '-'; if (X === Infinity) return '변위 없음'; return '1/' + (k === 'sag' ? Math.floor(X + 1e-9) : Math.round(X)).toLocaleString('ko-KR'); }
  function sagDir(o) { // { e1, c, e2, L } → { d, X }
    o = o || {}; var e1 = num(o.e1), c = num(o.c), e2 = num(o.e2), L = num(o.L);
    if (e1 == null || c == null || e2 == null) return { d: null, X: null };
    var d = round1((e1 + e2) / 2 - c);
    return { d: d, X: ratio(L, d) };
  }
  // 결과가 안 나오는(덜 적은) 마킹인가
  function missing(r) {
    if (r.x1 != null) return !r.code || (wkOf(r) === '허리벽' && num(r.H) == null);
    r = norm(r); var k = kindOf(r);
    if (k === 'tilt') return num(r.d) == null || num(r.H) == null;
    return r.p.length < (k === 'sag' ? 3 : 2) || num(k === 'sag' ? r.L : r.l) == null || r.p.some(function (q) { return num(q.v) == null; });
  }
  function gx(X) { return X === Infinity ? 1e9 : X; }
  function calc(r) {
    r = norm(r);
    var k = kindOf(r), out = { grade: '', X: null, d: null };
    if (k === 'sag') {
      var p = r.p || [], q = p.length === 3 ? sagDir({ e1: p[0].v, c: p[1].v, e2: p[2].v, L: r.L }) : { d: null, X: null };
      out.d = q.d; out.X = q.X; out.grade = gradeSag(gx(q.X), r.sound);
    } else if (k === 'settle') {
      var ps = (r.p || []).map(function (o) { return num(o.v); }).filter(function (v) { return v != null; });
      out.n = ps.length;
      out.d = ps.length >= 2 ? round1(Math.max.apply(null, ps) - Math.min.apply(null, ps)) : null;
      out.X = ratio(num(r.l), out.d); out.grade = gradeTilt(gx(out.X));
    } else {
      out.d = num(r.d); out.X = ratio(num(r.H), out.d); out.grade = gradeTilt(gx(out.X));
    }
    if (r.grade) out.grade = r.grade; // 책임기술자 판단으로 바꾼 등급
    return out;
  }
  function wallText(w) { // 위치도 범례와 같은 줄: '조적 허리벽 P-1, 1.0B, H : 800, 양호' · '조적 채움벽 F-1, 1.0B, 양호' · '상부 조적 채움벽 F-1, 1.0B, 양호'
    var k = wkOf(w);
    return (k === '상부 채움벽' ? '상부 조적 채움벽' : '조적 ' + k) + ' ' + (w.code || '-') + ', ' + (w.t || '-') + (k === '허리벽' ? ', H : ' + (num(w.H) != null ? num(w.H) : '-') : '') + ', ' + (w.st || '-');
  }
  function wallColor(w) { // 종류 + 기호 번호 → 색 (늘 같음)
    var pal = WCOL[wkOf(w)], m = /(\d+)\s*$/.exec(w.code || ''), n = m ? parseInt(m[1], 10) : 1;
    return pal[(Math.max(1, n) - 1) % pal.length];
  }
  function legendRows(ws) { // [{ text, color, n, floors }] 허리벽 → 채움벽 → 상부, 기호 번호 순
    var by = {}, out = [];
    ws.forEach(function (w) {
      var t = wallText(w), o = by[t];
      if (!o) { var m = /(\d+)/.exec(w.code || ''); out.push(o = by[t] = { text: t, color: wallColor(w), n: 0, floors: [], k: WKS.indexOf(wkOf(w)) * 1000 + (m ? +m[1] : 999) }); }
      o.n++; if (w.floor && o.floors.indexOf(w.floor) < 0) o.floors.push(w.floor);
    });
    return out.sort(function (a, b) { return a.k - b.k; });
  }
  function defaultState(wk) { return wk && wk !== '허리벽' ? '불량' : '양호'; } // 현장 근거 없을 때 (평가요령)

  /* ---------- 도면 위 마킹 (조사위치도 모양, 크기는 마킹 크기 D 기준) ---------- */
  var NS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, at, txt) { var e = document.createElementNS(NS, tag); Object.keys(at || {}).forEach(function (k) { e.setAttribute(k, at[k]); }); if (txt != null) e.textContent = txt; return e; }
  function shownList() { // 지금 층에서 도면에 보일 마킹 (고치는 중인 값 반영)
    var k = mode && mode !== 'wall' ? mode : view;
    return list(S.project.activeFloor).map(function (r) { return draft && draft.id === r.id ? draft.r : ed && cur && cur.id === r.id ? withVal(r) : r; })
      .filter(function (r) { return (!k || kindOf(r) === k) || (draft && draft.id === r.id); });
  }
  function dirColor(r) { return r.dir === 'Y' ? RED : BLUE; }
  function tiltGeo(r, W, H, D) { // ㄱ자 화살표 자리
    var o = OUT[r.face] || OUT['정면'], a = arrowVec(r), x = r.x * W, y = r.y * H, leg = 1.5 * D, ar = 0.85 * D;
    var kx = x + o[0] * leg, ky = y + o[1] * leg, tx = kx + a[0] * ar, ty = ky + a[1] * ar;
    return { x: x, y: y, kx: kx, ky: ky, tx: tx, ty: ty, a: a, o: o, cx: kx + a[0] * ar * 0.5 + o[0] * 0.78 * D + (r.nAt ? r.nAt[0] * D : 0), cy: ky + a[1] * ar * 0.5 + o[1] * 0.78 * D + (r.nAt ? r.nAt[1] * D : 0) };
  }
  /* 처짐·부동침하: 값 글자를 멀리 옮기면 (x, y) 에서 글자까지 가는 지시선. r0·r1 = 시작·끝에서 뗄 거리, min = 이보다 가까우면 안 그림 */
  function leader(g, x, y, r0, tx, ty, r1, col, D, min) {
    var L = Math.hypot(tx - x, ty - y); if (L - r0 - r1 < min) return;
    var ux = (tx - x) / L, uy = (ty - y) / L;
    g.appendChild(svgEl('line', { x1: x + ux * r0, y1: y + uy * r0, x2: tx - ux * r1, y2: ty - uy * r1, stroke: col, 'stroke-width': D * 0.025 }));
  }
  function toBox(b, x, y) { return [Math.max(b[0], Math.min(b[2], x)), Math.max(b[1], Math.min(b[3], y))]; } // 상자에서 (x, y) 에 가장 가까운 곳
  var LAB = []; // 지금 화면에 그린 글자 자리 [{ id, i, part: 'num' | 'val', b: [x0, y0, x1, y1] }] → 끌어서 옮길 때 씀
  function drawTilt(svg, r, no, W, H, D, lab) {
    var q = tiltGeo(r, W, H, D), g = svgEl('g', { class: 'dt', 'data-id': r.id }), s = D * 0.09, hd = D * 0.16, a = q.a;
    if (draft && draft.id === r.id) g.appendChild(svgEl('circle', { class: 'dp-hl', cx: q.cx, cy: q.cy, r: D * 0.62 }));
    g.appendChild(svgEl('line', { x1: q.x, y1: q.y, x2: q.tx, y2: q.ty, stroke: RED, 'stroke-width': D * 0.014 }));
    g.appendChild(svgEl('polyline', { points: [q.x, q.y, q.kx, q.ky, q.tx - a[0] * hd, q.ty - a[1] * hd].join(' '), fill: 'none', stroke: RED, 'stroke-width': s, 'stroke-linejoin': 'miter' }));
    var bx = q.tx - a[0] * hd * 1.5, by = q.ty - a[1] * hd * 1.5, nx = -a[1] * hd * 0.8, ny = a[0] * hd * 0.8;
    g.appendChild(svgEl('polygon', { points: [q.tx, q.ty, bx + nx, by + ny, bx - nx, by - ny].join(' '), fill: RED }));
    g.appendChild(svgEl('circle', { cx: q.cx, cy: q.cy, r: D * 0.43, fill: '#fff', 'fill-opacity': 0.85, stroke: RED, 'stroke-width': D * 0.02 }));
    g.appendChild(svgEl('text', { class: 'dp-tx', x: q.cx, y: q.cy + D * 0.22, 'font-size': D * 0.6, 'text-anchor': 'middle', fill: RED }, no));
    var t = (r.d == null || r.d === '' ? '-' : r.d) + 'mm', at = { class: 'dp-tx', 'font-size': D * 0.6, fill: RED };
    if (q.o[1]) Object.assign(at, { x: q.cx + a[0] * D * 0.55, y: q.cy + D * 0.2, 'text-anchor': a[0] > 0 ? 'start' : 'end' }); // 위·아래 면: 번호 옆
    else Object.assign(at, { x: q.cx, y: q.cy + D * 1.02, 'text-anchor': 'middle' });                                         // 왼쪽·오른쪽 면: 번호 아래
    if (r.vAt) { at.x += r.vAt[0] * D; at.y += r.vAt[1] * D; }
    var tw = t.length * D * 0.33, x0 = at['text-anchor'] === 'start' ? at.x : at['text-anchor'] === 'end' ? at.x - tw : at.x - tw / 2, b = [x0, at.y - D * 0.46, x0 + tw, at.y + D * 0.06]; // 옮겨도 연결선은 안 그림 (2026-12-28 사용자 "기울기 마킹은 연결선 없애줘 / 이동만 가능하면 돼")
    if (lab) lab.push({ id: r.id, i: 0, part: 'num', b: [q.cx - D * 0.43, q.cy - D * 0.43, q.cx + D * 0.43, q.cy + D * 0.43] }, { id: r.id, i: 0, part: 'val', b: b });
    g.appendChild(svgEl('text', at, t));
    svg.appendChild(g);
  }
  // 측정점: 점 + 읽은 값. 값 글자는 위 → 아래 → 오른쪽 → 왼쪽 중 다른 점·글자와 안 겹치는 자리
  function drawPoints(svg, rs, W, H, D, lab) {
    var R = D * 0.16, F = D * 0.42, boxes = [];
    function valTx(q) { return q.v === '' || q.v == null ? '-' : String(q.v).replace(/,/g, ''); }
    function setBox(q) { var w = valTx(q).length * F * 0.58, x = q.x * W + q.at[0] * D, y = q.y * H + q.at[1] * D; return [x - w / 2, y - F * 0.4, x + w / 2, y + F * 0.4]; } // 직접 옮긴 글자
    rs.forEach(function (r) { r.p.forEach(function (q) { if (q.at) boxes.push(setBox(q)); }); }); // 자동 글자는 옮겨 둔 글자도 피함
    rs.forEach(function (r) { r.p.forEach(function (q) { boxes.push([q.x * W - R, q.y * H - R, q.x * W + R, q.y * H + R]); }); });
    rs.forEach(function (r) {
      var col = dirColor(r), g = svgEl('g', { class: 'dp', 'data-id': r.id });
      if (cur && cur.id === r.id && r.p[0]) { // 이어 찍는 중: 다음 점이 놓일 줄 (첫 점만 있으면 가로·세로 둘 다)
        var ld = lineDir(r.p, W / H), gx0 = r.p[0].x * W, gy0 = r.p[0].y * H, gs = { class: 'dp-guide', 'stroke-width': D * 0.04, 'stroke-dasharray': D * 0.25 + ' ' + D * 0.18 };
        if (ld !== 'Y') g.appendChild(svgEl('line', Object.assign({ x1: 0, x2: W, y1: gy0, y2: gy0 }, gs)));
        if (ld !== 'X') g.appendChild(svgEl('line', Object.assign({ x1: gx0, x2: gx0, y1: 0, y2: H }, gs)));
      }
      if ((draft && draft.id === r.id) || (cur && cur.id === r.id)) { // 고치는 중: 어느 점들이 한 줄인지
        g.appendChild(svgEl('polyline', { class: 'dp-link', points: r.p.map(function (q) { return q.x * W + ' ' + q.y * H; }).join(' '), 'stroke-width': D * 0.05 }));
        r.p.forEach(function (q) { g.appendChild(svgEl('circle', { class: 'dp-hl' + (cur && cur.id === r.id && isEd(q) ? ' now' : ''), cx: q.x * W, cy: q.y * H, r: R * (cur && cur.id === r.id && isEd(q) ? 2.6 : 1.9) })); });
      }
      r.p.forEach(function (q, i) {
        var x = q.x * W, y = q.y * H, t = valTx(q), w = t.length * F * 0.58, best = q.at ? { b: setBox(q), hit: 0 } : null;
        if (!best) [[x - w / 2, y - R * 1.35 - F * 0.8], [x - w / 2, y + R * 1.45], [x + R * 1.5, y - F * 0.4], [x - R * 1.5 - w, y - F * 0.4]].forEach(function (c) {
          if (best && !best.hit) return;
          var b = [c[0], c[1], c[0] + w, c[1] + F * 0.8];
          var hit = boxes.filter(function (o) { return b[0] < o[2] && b[2] > o[0] && b[1] < o[3] && b[3] > o[1]; }).length;
          if (!best || hit < best.hit) best = { b: b, hit: hit };
        });
        if (!q.at) boxes.push(best.b);
        else { var n = toBox(best.b, x, y); leader(g, x, y, R, n[0], n[1], 0, col, D, F); }
        if (lab) lab.push({ id: r.id, i: i, part: 'val', b: best.b });
        g.appendChild(svgEl('circle', { cx: x, cy: y, r: R, fill: col }));
        g.appendChild(svgEl('text', { class: 'dp-tx', x: (best.b[0] + best.b[2]) / 2, y: best.b[1] + F * 0.76, 'font-size': F, 'text-anchor': 'middle', fill: col }, t));
      });
      svg.appendChild(g);
    });
  }
  /* 벽 띠: 끝이 막힌 테두리 + 안쪽은 배경 없이 사선만 (2026-12-28 사용자 CAD 그림 "끝은 막고, 내부 해치는 배경 색 없이 사선 해치만").
     멀리서 보면(전체 보기) 선이 너무 가늘어 안 보이므로 화면에서 1.2px 밑으로는 안 가늘어지게 */
  function wallBand(g, at, sw, col, z) {
    var a = at, b; if (a.x2 < a.x1 || (a.x2 === a.x1 && a.y2 < a.y1)) a = { x1: at.x2, y1: at.y2, x2: at.x1, y2: at.y1 }; // 어느 쪽부터 그어도 사선 방향이 같게
    var len = Math.hypot(a.x2 - a.x1, a.y2 - a.y1), px = 1 / (z || 1);
    b = Math.min(sw / 2, len / 2, Math.max(sw * 0.18, 1.2 * px));
    var q = svgEl('g', { class: 'dw-ln', transform: 'translate(' + a.x1 + ' ' + a.y1 + ') rotate(' + Math.atan2(a.y2 - a.y1, a.x2 - a.x1) * 180 / Math.PI + ')', fill: 'none', stroke: col });
    q.appendChild(svgEl('rect', { x: b / 2, y: -sw / 2 + b / 2, width: Math.max(0, len - b), height: Math.max(0, sw - b), 'stroke-width': b, 'stroke-linejoin': 'miter' }));
    var hh = sw / 2 - b, p = '', x, s, e; // 안쪽 반 높이. 사선 ＼ 간격 = 띠 폭의 1.2배
    if (hh > sw * 0.12) {
      for (x = b - hh; x < len - b; x += sw * 1.2) { s = Math.max(x, b); e = Math.min(x + 2 * hh, len - b); if (e > s) p += 'M' + s + ' ' + (s - x - hh) + 'L' + e + ' ' + (e - x - hh); }
      q.appendChild(svgEl('path', { d: p, 'stroke-width': Math.max(sw * 0.05, 0.8 * px) }));
    }
    g.appendChild(q);
  }
  function drawWalls(v, svg, floor) { // floor: 내보내기에서 다른 층을 그릴 때
    var W = v.W, H = v.H, D = v.D || 20, sw = D * 0.2, ws = wallList(floor || S.project.activeFloor).map(function (w) { return draft && draft.id === w.id ? draft.r : w; });
    ws.forEach(function (w) {
      var g = svgEl('g', { class: 'dw', 'data-id': w.id }), col = wallColor(w), at = { x1: w.x1 * W, y1: w.y1 * H, x2: w.x2 * W, y2: w.y2 * H };
      g.appendChild(svgEl('line', Object.assign({ class: 'dw-hit', 'stroke-width': Math.max(D * 1.1, 1) }, at)));
      if (draft && draft.id === w.id) g.appendChild(svgEl('line', Object.assign({ class: 'dw-hl', 'stroke-width': sw * 2.6 }, at)));
      wallBand(g, at, sw, col, v.z);
      svg.appendChild(g);
    });
    drawLegend(v, svg, legendRows(ws));
    if (!floor && wallStart && wallStart.floor === S.project.activeFloor) svg.appendChild(svgEl('circle', { class: 'dw-start', cx: wallStart.x * W, cy: wallStart.y * H, r: sw * 1.6 }));
  }
  // 범례를 놓을 빈자리: 도곽 왼쪽 아래부터 오른쪽으로, 없으면 위로. 도면에 이미 있는 범례·표제를 가리지 않게
  function legendSpot(v, f, w, ht, gap) {
    var x0 = f.x * v.W + gap, y0 = (f.y + f.h) * v.H - gap * 0.75 - ht, x1 = (f.x + f.w) * v.W - gap - w, key = [Math.round(w), Math.round(ht), Math.round(gap)].join();
    if (v.__lg && v.__lg.key === key) return v.__lg.at;
    var at = { x: x0, y: y0 };
    try {
      var sc = 500 / v.W, cw = 500, ch = Math.max(1, Math.round(v.H * sc)), cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
      var cx = cv.getContext('2d', { willReadFrequently: true }); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cw, ch); cx.drawImage(v.img, 0, 0, cw, ch);
      var px = cx.getImageData(0, 0, cw, ch).data, sum = new Int32Array((cw + 1) * (ch + 1)), i, j, a;
      for (j = 0; j < ch; j++) for (i = 0, a = 0; i < cw; i++) { if (px[(j * cw + i) * 4 + 1] < 225) a++; sum[(j + 1) * (cw + 1) + i + 1] = sum[j * (cw + 1) + i + 1] + a; }
      var ink = function (x, y) { // 그 자리에 있는 선·글자
        var l = Math.max(0, Math.floor(x * sc) - 1), t = Math.max(0, Math.floor(y * sc) - 1), r = Math.min(cw, Math.ceil((x + w) * sc) + 1), b = Math.min(ch, Math.ceil((y + ht) * sc) + 1), W1 = cw + 1;
        return sum[b * W1 + r] - sum[t * W1 + r] - sum[b * W1 + l] + sum[t * W1 + l];
      };
      var best = null, step = gap * 0.6;
      for (var y = y0; y > f.y * v.H + gap && !(best && !best.n); y -= step) for (var x = x0; x <= x1; x += step) { var n = ink(x, y); if (!best || n < best.n) best = { n: n, x: x, y: y }; if (!n) break; }
      if (best) at = best;
    } catch (e) { /* 그림을 못 읽으면 왼쪽 아래 */ }
    v.__lg = { key: key, at: at };
    return at;
  }
  function drawLegend(v, svg, rows) { // 도곽 왼쪽 아래 (도면과 같은 자리·모양)
    if (!rows.length) return;
    var D = v.D || 20, f = v.frame || { x: 0, y: 0, w: 1, h: 1 }, rh = D * 0.7, F = D * 0.42, sx = D * 1.55, th = D * 0.82;
    var cv = drawLegend.cx = drawLegend.cx || document.createElement('canvas').getContext('2d');
    cv.font = '100px "Noto Sans KR","Malgun Gothic",sans-serif';
    var tw = Math.max.apply(null, rows.map(function (r) { return cv.measureText(r.text).width; })) / 100 * F;
    var w = Math.max(D * 6, sx + tw * (v.wide || 1) + D * 0.5), ht = th + rh * rows.length, spot = legendSpot(v, f, w, ht, D * 1.2), x = spot.x, y = spot.y;
    var g = svgEl('g', { class: 'dw-lg' }), ln = { stroke: '#808080', 'stroke-width': D * 0.02 };
    g.appendChild(svgEl('rect', Object.assign({ x: x, y: y, width: w, height: ht, fill: '#fff' }, ln)));
    g.appendChild(svgEl('text', { x: x + w / 2, y: y + th * 0.72, 'font-size': D * 0.58, 'text-anchor': 'middle' }, '범례'));
    g.appendChild(svgEl('line', Object.assign({ x1: x + sx, x2: x + sx, y1: y + th, y2: y + ht }, ln)));
    rows.forEach(function (r, i) {
      var ry = y + th + rh * i;
      g.appendChild(svgEl('line', Object.assign({ x1: x, x2: x + w, y1: ry, y2: ry }, ln)));
      g.appendChild(svgEl('rect', { x: x + D * 0.25, y: ry + rh * 0.17, width: sx - D * 0.5, height: rh * 0.66, fill: r.color }));
      g.appendChild(svgEl('text', { x: x + sx + D * 0.12, y: ry + rh * 0.7, 'font-size': F }, r.text));
    });
    svg.appendChild(g);
  }
  function draw(v) {
    v.marks.textContent = '';
    var svg = svgEl('svg', { class: 'dw-svg', viewBox: '0 0 ' + v.W + ' ' + v.H, preserveAspectRatio: 'none' });
    if (v.tab === 'mwall') drawWalls(v, svg);
    else {
      var rs = shownList(), nos = numbers(), D = v.D || 20; LAB = [];
      drawPoints(svg, rs.filter(function (r) { return kindOf(r) !== 'tilt'; }), v.W, v.H, D, LAB);
      rs.forEach(function (r) { if (kindOf(r) === 'tilt') drawTilt(svg, r, nos[r.id], v.W, v.H, D, LAB); });
    }
    v.marks.appendChild(svg);
  }
  // 내보내기용: 그 층의 한 종류만 화면과 똑같이 그린 SVG (dfreport.js 가 PDF·DXF 도형으로 옮김). v = { W, H, D, frame, img, z }
  function svgFor(kind, floor, v) {
    var svg = svgEl('svg'), rs = kind === 'mwall' ? [] : list(floor).filter(function (r) { return kindOf(r) === kind; }), nos = numbers();
    if (kind === 'mwall') drawWalls(v, svg, floor);
    else if (kind === 'tilt') rs.forEach(function (r) { drawTilt(svg, r, nos[r.id], v.W, v.H, v.D); });
    else drawPoints(svg, rs, v.W, v.H, v.D);
    return svg;
  }
  function redraw() { var v = Vs[TAB]; if (v && v.ready) draw(v); }
  // 누른 자리에서 가장 가까운 마킹 { id, i(몇 번째 점), part(번호 'num' · 값 'val' 글자를 잡았으면), b(그 글자 상자) } — 점이 작아 손가락 크기로 찾음
  function hitAt(v, q) {
    var W = v.W, H = v.H, D = v.D || 20, x = q.x * W, y = q.y * H, lim = Math.max(D * 0.6, 20 / v.z), best = null;
    function put(d, id, i, l) { if (d <= lim && (!best || d < best.d)) best = { d: d, id: id, i: i, part: l && l.part, b: l && l.b }; }
    function seg(ax, ay, bx, by) { var dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - ax - t * dx, y - ay - t * dy); }
    shownList().forEach(function (r) {
      if (kindOf(r) !== 'tilt') { r.p.forEach(function (p, i) { put(Math.max(0, Math.hypot(p.x * W - x, p.y * H - y) - D * 0.16), r.id, i); }); return; }
      var g = tiltGeo(r, W, H, D);
      put(Math.min(seg((g.x + g.kx) / 2, (g.y + g.ky) / 2, g.kx, g.ky), seg(g.kx, g.ky, g.tx, g.ty)), r.id, 0);
    });
    LAB.forEach(function (l) { var n = toBox(l.b, x, y); put(Math.hypot(n[0] - x, n[1] - y), l.id, l.i, l); }); // 점·화살표와 똑같이 가까우면 점·화살표
    return best;
  }

  /* ---------- 화면 ---------- */
  // 탭 둘이 이 화면을 같이 씀: 'deform' 변형 및 기울기 / 'mwall' 채움벽·허리벽(벽 띠) — 2026-12-21 사용자 조적벽 "따로 탭으로 빼기"
  var TAB = 'deform', Vs = {};
  function rerender() { if (DM.activeTab && DM.activeTab() === TAB) render(document.getElementById('main'), TAB); }
  function render(el, tab) { TAB = tab || TAB; renderBody(el); if (S.project && C.planOf(S.project.activeFloor)) C.splitLayout(el); }
  /* 2026-12-28 사용자 "마킹 하나의 수치 입력 > 그 다음 마킹의 수치 입력 … 한 점마다 조사를 진행하면서 넘어가는데": 점을 누르면 바로 그 점 값을 적고, 다음 점을 누르면(또는 ↵) 저장되고 넘어감 */
  function isEd(q) { return !!ed && q.x === ed.x && q.y === ed.y; }
  function withVal(r) { return Object.assign({}, r, { p: r.p.map(function (q) { return isEd(q) ? Object.assign({}, q, { v: ed.v }) : q; }) }); }
  function pick(q) { ed = q ? { x: q.x, y: q.y, v: q.v || '', v0: q.v || '' } : null; }
  function flush() { // 적던 값 저장
    if (!ed || !cur || ed.v === ed.v0) return Promise.resolve();
    var c = cur, r = list(c.floor).find(function (q) { return q.id === c.id; }); if (!r) return Promise.resolve();
    var p = withVal(r).p; ed.v0 = ed.v;
    return update(c.floor, c.id, { p: p });
  }
  function undoTop() { return S._undo[S._undo.length - 1]; }
  function blank(r) { return r.p.filter(function (q) { return !q.v; })[0] || null; }
  function enter() { // ↵: 안 적은 점이 있으면 그 점으로, 처짐 3점을 다 적었으면 끝, 아니면 다음 점을 기다림
    return flush().then(function () {
      var r = curRec(), b = r && blank(r); if (!r) return;
      if (!b && r.kind === 'sag' && r.p.length >= 3) return finish();
      pick(b); rerender();
    });
  }
  function entryPanel() {
    var r = curRec(), no = r ? numbers()[r.id] : 0, inp = null, k = KINDS[mode];
    if (ed && !(r && r.p.some(isEd))) ed = null; // 취소로 없어진 점
    function bt(cls, t, fn, off) { return h('button', { type: 'button', class: 'df-eb ' + cls, disabled: !!off, onclick: ui.guard(fn) }, t); }
    if (ed) { inp = h('input', { class: 'inp df-ev', type: 'text', value: ed.v, placeholder: '-', 'aria-label': '측정값' }); DM.numInput(inp, { pad: true, last: true, onValue: function (v) { ed.v = v; redraw(); var c = box.querySelector('.df-chips .on'); if (c) c.lastChild.textContent = v || '-'; }, onDone: ui.guard(enter) }); }
    var i = ed ? r.p.findIndex(isEd) : -1, tri = r && r.kind === 'sag' && r.p.length === 3 ? ['끝', '중앙', '끝'] : null;
    var box = h('div', { class: 'df-ent' },
      h('div', { class: 'df-eh' }, h('b', null, r ? label(no, mode) + (ed ? ' · ' + (tri ? tri[i] : (i + 1) + '번째') : '') : k.name),
        bt('df-undo', '취소', function () { // 이 줄에서 한 것만 되돌림 (전에 찍은 마킹은 안 건드림)
          if (ed && ed.v0 && ed.v !== ed.v0) { ed.v = ed.v0; rerender(); return; } // 적어 둔 값을 고치던 중이면 그 값으로
          if (!curRec() || undoTop() === cur.base) return;
          ed = null; return S.undo();
        }, !r || !S._undo.length || (undoTop() === cur.base && !(ed && ed.v0))), 
        bt('df-off', '끄기', function () { return flush().then(function () { stop(); rerender(); }); }), // 2026-12-28 사용자 "부동침하는 중간에 중단하려면 좌상단의 버튼을 누르는게 좀 불편해 우측으로 위치를 옮기고"
        bt('go', '완료', finish, !r)),
      inp || h('div', { class: 'df-ev none' }, !r ? '첫 측정점을 누르세요' : r.kind === 'sag' && r.p.length >= 3 ? '고칠 점을 누르거나 [완료]' : '다음 측정점을 누르세요'),
      h('div', { class: 'df-chips' }, r ? r.p.map(function (q, n) {
        return h('button', { type: 'button', class: isEd(q) ? 'on' : '', 'aria-label': (n + 1) + '번째 점 고치기', onclick: ui.guard(function () { return flush().then(function () { pick(curRec().p[n]); rerender(); }); }) }, h('i', null, n + 1), q.v || '-');
      }) : null));
    ui.keypad(box, true);
    if (inp) setTimeout(function () { if (inp.isConnected && !ui.sideOpen()) { inp.focus({ preventScroll: true }); try { inp.select(); } catch (e) { /* 무시 */ } } var on = box.querySelector('.df-chips .on'); if (on) on.parentNode.scrollLeft = on.offsetLeft - 60; }, 0);
    return box;
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) flush(); }); // 앱을 내려도 적던 값이 남게
  function stop() { flush(); ed = null; mode = null; wallStart = null; cur = null; draft = null; }
  function setMode(m) { var on = mode !== m; stop(); if (on) { mode = m; if (view && view !== m && m !== 'wall') view = m; } rerender(); }
  function setView(k) { view = k; if (mode && k && mode !== k) stop(); rerender(); }
  function missBtn(rows) { // '덜 적은 마킹 n개' → 누르면 하나씩 차례로 열림
    var ms = rows.filter(missing); if (!ms.length) return null;
    return h('button', { type: 'button', class: 'df-miss', onclick: ui.guard(function () {
      var i = ms.findIndex(function (r) { return r.id === missAt; }), r = ms[(i + 1) % ms.length]; missAt = r.id;
      stop();
      return Promise.resolve(r.floor !== S.project.activeFloor ? S.setActiveFloor(r.floor) : null).then(function () { rerender(); if (r.x1 != null) openWall(r.id); else open(r.id); });
    }) }, '덜 적은 마킹 ' + ms.length + '개 — 눌러서 차례로 열기');
  }
  function info() { // 넓은 화면 막대의 둘째 줄: 종류별 개수. 변형 및 기울기는 눌러서 그 종류만 보기
    var c = {};
    if (TAB === 'mwall') {
      allWalls().forEach(function (w) { var k = wkOf(w); c[k] = (c[k] || 0) + 1; });
      return h('div', { class: 'jump df-info' }, WKS.map(function (k) { return k.replace(' 채움벽', '') + ' ' + (c[k] || 0); }).join(' · '), missBtn(allWalls()));
    }
    all().forEach(function (r) { c[r.kind] = (c[r.kind] || 0) + 1; });
    return h('div', { class: 'jump df-info df-views', role: 'group', 'aria-label': '도면에 볼 종류' }, [null, 'sag', 'settle', 'tilt'].map(function (k) {
      return h('button', { type: 'button', class: view === k ? 'on' : '', 'aria-pressed': String(view === k), onclick: function () { setView(k); } }, k ? KINDS[k].short + ' ' + (c[k] || 0) : '모두');
    }), missBtn(all().filter(function (r) { return !view || r.kind === view; })));
  }
  function curRec() { return cur && cur.floor === S.project.activeFloor ? list(cur.floor).find(function (r) { return r.id === cur.id; }) || null : null; }
  function lowest() { return DM.floorsBottomUp(S.project.floors)[0]; } // 부동침하를 재는 층 (2026-12-28 사용자: 처짐 = 상부 슬래브·보, 부동침하 = 최하층 바닥)
  function hintText() {
    if (mode === 'wall') return wallStart ? '벽 끝을 누르세요. (끌어서 그어도 됩니다)' : '조적벽을 따라 끌어서 긋거나, 시작과 끝을 차례로 누르세요.';
    var r = curRec(), n = r ? r.p.length : 0;
    if (mode === 'sag') return '처짐: 보·천장 슬래브의 끝 → 중앙 → 끝. 점을 누르고 값을 적은 뒤 다음 점으로. (' + n + '/3)';
    if (mode === 'settle') return n ? '침하: 값을 적고 다음 측정점을 누르세요. 줄이 끝나면 [완료]' : S.project.activeFloor !== lowest() ? '부동침하는 최하층(' + lowest() + ') 바닥에서 잽니다. 지금은 ' + S.project.activeFloor + ' 도면입니다.' : '부동침하: 측정점을 누르고 값을 적은 뒤 다음 점으로 넘어가세요. (한 줄씩)';
    if (mode === 'tilt') return '기울기: 건물 모서리를 누르세요. 화살표는 기운 쪽으로 고르세요. 같은 모서리를 한 번 더 누르면 다른 방향.';
    if (TAB === 'mwall') return '색 띠를 누르면 편집, 가운데를 끌면 이동, 끝을 끌면 길이를 고칩니다.';
    return (view ? KINDS[view].name + '만 보는 중. ' : '') + '누르면 편집, 끌면 이동합니다. 번호·값 글자는 따로 끌어 옮깁니다.';
  }
  function finish() {
    return flush().then(function () {
      var r = curRec(), id = cur && cur.id, need = r ? (r.kind === 'sag' ? 3 : 2) : 0, bl = r ? r.p.filter(function (q) { return num(q.v) == null; }).length : 0;
      var why = !r ? '' : r.p.length < need ? KINDS[r.kind].short + (r.kind === 'sag' ? '은 끝·중앙·끝 3점' : '는 2점 이상') + '이 있어야 계산됩니다. 지금은 ' + r.p.length + '점입니다.' : bl ? '값을 안 적은 점이 ' + bl + '개 있습니다.' : '';
      return (why ? ui.confirm(why + ' 이대로 끝낼까요?', '끝내기') : Promise.resolve(true)).then(function (ok) {
        if (!ok) { if (!ed && r) { pick(blank(r)); rerender(); } return; }
        stop(); rerender(); if (id && find(id)) open(id, true);
      });
    });
  } // 한 줄 끝 → 간격·부재 이름 입력창
  function exportMap() { var t = TAB, k = view; return flush().then(function () { stop(); rerender(); DM.openPlanExport(t, k); }); }
  function renderBody(el) {
    el.textContent = '';
    if (!S.project) { el.appendChild(h('div', { class: 'empty' }, h('p', null, '열려 있는 프로젝트가 없습니다.'), h('p', { class: 'sub' }, '홈에서 프로젝트를 만들거나 열어 주세요.'))); return; }
    var p = S.project, floor = p.activeFloor, imgId = C.planOf(floor), wide = TAB === 'mwall';
    if (cur && !curRec()) cur = null; // 실행 취소로 없어짐
    var views = wide ? [] : [null, 'sag', 'settle', 'tilt'].filter(function (k) { return k !== view; }).map(function (k) { return C.moreBtn('도면에 ' + (k ? KINDS[k].name + '만' : '모두') + ' 보기', function () { setView(k); }); });
    function tb(cls, k) { return C.modeBtn(cls, KINDS[k].btn, mode === k, function () { setMode(k); }); }
    var undo = h('button', { class: 'btn tb-undo', disabled: !S._undo.length, onclick: ui.guard(function () { return S.undo(); }) }, '취소'),
      tbl = h('button', { class: 'btn tb-table', onclick: function () { stop(); openTable(); } }, '결과표'),
      exp = h('button', { class: 'btn tb-dfx', 'aria-label': '위치도 내보내기', title: '위치도 내보내기', onclick: exportMap }, h('span', null, '위치도 '), '내보내기');
    el.appendChild(C.toolBar({
      jump: info(),
      floor: C.floorCtl(floor, function (f) { return flush().then(function () { stop(); Vs[TAB] = null; return S.setActiveFloor(f); }); }),
      more: [C.moreBtn('조사 결과표', function () { stop(); openTable(); }), imgId ? C.moreBtn('위치도 내보내기 (PDF · JPG · DXF)', exportMap) : null].filter(Boolean).concat(views, [C.moreBtn('층 관리', function () { stop(); DM.openFloorManager(); })]),
      main: !imgId ? [h('button', { class: 'btn primary tb-add', onclick: function () { DM.go('plan'); } }, '결함위치도로')]
        : wide ? [C.modeBtn('tb-wall', '벽 긋기', mode === 'wall', function () { setMode('wall'); }), undo, tbl, exp]
        : mode === 'sag' || mode === 'settle' ? [entryPanel()]
        : [tb('tb-sag', 'sag'), tb('tb-settle', 'settle'), tb('tb-tilt', 'tilt'), undo, tbl, exp],
    }));
    if (!imgId) {
      el.appendChild(h('div', { class: 'empty' }, h('p', null, floor + ' 도면이 없습니다.'),
        h('p', { class: 'sub' }, '결함위치도에 도면을 불러오면 여기서도 같은 도면을 씁니다. 마킹은 따로 찍힙니다.')));
      return;
    }
    var pad = mode === 'sag' || mode === 'settle', band = C.modeBand(hintText(), !!mode, pad ? null : function () { stop(); rerender(); }); // 처짐·부동침하의 [끄기]는 입력판에
    if (pad) band.classList.add('soft');
    var key = TAB + '|' + p.id + '|' + floor + '|' + imgId, V = Vs[TAB];
    if (!V || V.key !== key) {
      V = Vs[TAB] = C.makeViewer(key, imgId, { draw: draw, focus: function () {}, bind: bindGestures, onApply: function (v) { var zk = v.tab === 'mwall' ? Math.round(Math.log(v.z || 1) * 5) : 0; if (v.ready && (v.__wD !== v.D || v.__wz !== zk)) { v.__wD = v.D; v.__wz = zk; draw(v); } } });
      V.el.classList.add('df-view'); V.tab = TAB;
    }
    C.setOverlay(V, [band]);
    el.appendChild(V.el);
    if (V.ready && !V.fitted) C.fit(V);
    if (V.ready) { C.apply(V); draw(V); }
  }

  /* ---------- 누르기·끌기·확대 ---------- */
  function bindGestures(v) {
    var el = v.el, preview = null, tapQ = Promise.resolve();
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y) || 1; }
    function clamp(q) { return { x: Math.max(0, Math.min(1, q.x)), y: Math.max(0, Math.min(1, q.y)) }; }
    function asp() { return v.W / v.H; }
    function showPreview(a, b) {
      var svg = v.marks.querySelector('.dw-svg'); if (!svg) return;
      if (!preview || !preview.isConnected) { preview = svgEl('line', { class: 'dw-pre', 'stroke-width': (v.D || 20) * 0.2 }); svg.appendChild(preview); }
      preview.setAttribute('x1', a.x * v.W); preview.setAttribute('y1', a.y * v.H); preview.setAttribute('x2', b.x * v.W); preview.setAttribute('y2', b.y * v.H);
    }
    function dragged(mk, at) { // 끌고 있는 점(또는 모서리)을 옮긴 값
      var r = list(S.project.activeFloor).find(function (q) { return q.id === mk.id; }); if (!r) return null;
      if (mk.part) { // 번호·값 글자만 옮김 (점·모서리는 그대로)
        var D = v.D || 20, lc = [(mk.b[0] + mk.b[2]) / 2, (mk.b[1] + mk.b[3]) / 2], r2 = function (n) { return Math.round(n * 100) / 100; };
        var mx = Math.max(-lc[0], Math.min(v.W - lc[0], at.dx * v.W)), my = Math.max(-lc[1], Math.min(v.H - lc[1], at.dy * v.H)); // 도면 밖으로 안 나가게
        if (kindOf(r) === 'tilt') { var f = mk.part === 'num' ? 'nAt' : 'vAt', o = r[f] || [0, 0], pt = {}; pt[f] = [r2(o[0] + mx / D), r2(o[1] + my / D)]; return Object.assign({}, r, pt); }
        return Object.assign({}, r, { p: r.p.map(function (p, i) { return i === mk.i ? Object.assign({}, p, { at: [r2((lc[0] + mx - p.x * v.W) / D), r2((lc[1] + my - p.y * v.H) / D)] }) : p; }) });
      }
      if (kindOf(r) === 'tilt') return Object.assign({}, r, clamp({ x: r4(r.x + at.dx), y: r4(r.y + at.dy) }));
      var ld = lineDir(r.p, asp()); // 줄 방향으로는 그 점만, 줄 옆으로는 줄 전체가 같이 → 한 줄이 흐트러지지 않게
      return Object.assign({}, r, { p: r.p.map(function (p, i) { var me = i === mk.i; return Object.assign({}, p, clamp({ x: r4(p.x + (me || ld === 'Y' ? at.dx : 0)), y: r4(p.y + (me || ld === 'X' ? at.dy : 0)) })); }) });
    }
    // 벽: 끝 가까이를 누르면 그 끝만(길이 고치기), 가운데면 통째로 → 0 가운데 · 1 시작 · 2 끝
    function wallEnd(w, q) {
      function d(x, y) { return Math.hypot((x - q.x) * v.W, (y - q.y) * v.H); }
      var a = d(w.x1, w.y1), b = d(w.x2, w.y2), len = Math.hypot((w.x2 - w.x1) * v.W, (w.y2 - w.y1) * v.H);
      return Math.min(a, b) > Math.min(len * 0.3, Math.max((v.D || 20) * 0.7, 18 / v.z)) ? 0 : a <= b ? 1 : 2;
    }
    function pullEnd(w, n, q) { // 한쪽 끝을 q 로. 거의 가로·세로면 곧게
      var fx = n === 1 ? w.x2 : w.x1, fy = n === 1 ? w.y2 : w.y1, dx = Math.abs(q.x - fx) * asp(), dy = Math.abs(q.y - fy);
      q = clamp(q); if (dy < dx * 0.1) q.y = fy; else if (dx < dy * 0.1) q.x = fx;
      if (Math.hypot((q.x - fx) * v.W, (q.y - fy) * v.H) < (v.D || 20) * 0.5) return null; // 너무 짧음
      return Object.assign({}, w, n === 1 ? { x1: r4(q.x), y1: r4(q.y) } : { x2: r4(q.x), y2: r4(q.y) });
    }
    function inPlan(a, b, d) { return Math.max(Math.min(0, -Math.min(a, b)), Math.min(Math.max(0, 1 - Math.max(a, b)), d)); } // 도면 밖으로 안 나가는 만큼만
    el.addEventListener('pointerdown', function (e) {
      if (!v.ready || (e.target.closest && e.target.closest('.zoom-ctl, .plan-ov'))) return;
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* 캡처 없이 */ }
      v.ptrs[e.pointerId] = { x: C.cX(e), y: C.cY(e) };
      var ids = Object.keys(v.ptrs), q0 = C.toRatio(v, C.cX(e), C.cY(e));
      if (ids.length === 1) {
        var side = ui.sideOpen(), mk = !side && !mode && v.tab !== 'mwall' ? hitAt(v, q0) : null; // 찍는 중에는 있던 점 위에도 새로 찍힘
        var wl = !side && v.tab === 'mwall' && e.target.closest ? e.target.closest('.dw') : null;
        var drawWall = mode === 'wall' && !side; if (drawWall) wl = null;
        v.gesture = { type: 'one', sx: C.cX(e), sy: C.cY(e), lx: C.cX(e), ly: C.cY(e), moved: false, mk: mk, wl: wl, lock: side, q0: q0, drawWall: drawWall, a: drawWall ? clamp(q0) : null };
        if (wl) { v.gesture.w0 = findWall(wl.getAttribute('data-id')); v.gesture.end = v.gesture.w0 ? wallEnd(v.gesture.w0, q0) : 0; }
      } else if (ids.length === 2) {
        if (v.gesture && (v.gesture.mk || v.gesture.wl || v.gesture.drawWall) && v.gesture.moved) { draft = null; draw(v); }
        var a = v.ptrs[ids[0]], b = v.ptrs[ids[1]];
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
      if (g.type !== 'one') return;
      if (!g.moved && Math.hypot(C.cX(e) - g.sx, C.cY(e) - g.sy) > (e.pointerType === 'touch' ? C.TAP_SLOP_TOUCH : C.TAP_SLOP)) g.moved = true;
      if (!g.moved) return;
      var q = C.toRatio(v, C.cX(e), C.cY(e));
      if (g.drawWall) { g.at = clamp(q); showPreview(g.a, g.at); }
      else if (g.mk) { g.nr = dragged(g.mk, { dx: q.x - g.q0.x, dy: q.y - g.q0.y }); if (g.nr) { draft = { id: g.mk.id, r: g.nr }; draw(v); } }
      else if (g.wl && g.w0 && g.end) { g.nw = pullEnd(g.w0, g.end, q) || g.nw; if (g.nw) { draft = { id: g.w0.id, r: g.nw }; draw(v); } } // 끝 끌기 = 길이
      else if (g.wl && g.w0) { // 벽 띠 통째로 옮기기 (미리보기)
        g.dx = inPlan(g.w0.x1, g.w0.x2, q.x - g.q0.x); g.dy = inPlan(g.w0.y1, g.w0.y2, q.y - g.q0.y);
        g.wl.setAttribute('transform', 'translate(' + (g.dx * v.W) + ' ' + (g.dy * v.H) + ')');
      } else { v.tx += C.cX(e) - g.lx; v.ty += C.cY(e) - g.ly; C.apply(v); }
      g.lx = C.cX(e); g.ly = C.cY(e);
    });
    function end(e) {
      if (!v.ptrs[e.pointerId]) return;
      delete v.ptrs[e.pointerId];
      var g = v.gesture, left = Object.keys(v.ptrs).length;
      if (g && g.type === 'pinch') { v.gesture = left ? { type: 'idle' } : null; return; }
      if (!g || g.type !== 'one') { if (!left) v.gesture = null; return; }
      v.gesture = null;
      var floor = S.project.activeFloor, wid = g.wl && g.wl.getAttribute('data-id');
      if (e.type === 'pointercancel') { if (g.moved) { draft = null; draw(v); } return; }
      if (g.drawWall) {
        if (g.moved && g.at) { // 끌어서 그음
          if (Math.hypot((g.at.x - g.a.x) * v.W, (g.at.y - g.a.y) * v.H) < (v.D || 20) * 0.5) { draw(v); return; }
          drawn(floor, g.a, g.at); return;
        }
        var q0 = clamp(C.toRatio(v, C.cX(e), C.cY(e)));
        if (!wallStart || wallStart.floor !== floor) { wallStart = { floor: floor, x: q0.x, y: q0.y }; rerender(); return; }
        drawn(floor, { x: wallStart.x, y: wallStart.y }, q0);
        return;
      }
      if (g.moved) {
        if (g.mk && g.nr) { draft = null; var nr = g.mk.part || kindOf(g.nr) === 'tilt' ? g.nr : lineUp(g.nr, asp()); ui.guard(function () { return update(floor, g.mk.id, nr); })(); }
        else if (wid && g.nw) { draft = null; var nw = g.nw; ui.guard(function () { return updateWall(floor, wid, { x1: nw.x1, y1: nw.y1, x2: nw.x2, y2: nw.y2 }); })(); }
        else if (wid && g.w0 && g.dx != null) {
          var w0 = g.w0, dx = g.dx, dy = g.dy;
          ui.guard(function () { return updateWall(floor, wid, { x1: r4(w0.x1 + dx), y1: r4(w0.y1 + dy), x2: r4(w0.x2 + dx), y2: r4(w0.y2 + dy) }); })();
        }
        return;
      }
      if (g.lock) { ui.lockedTap(); return; }
      if (g.mk) { open(g.mk.id, false, g.mk.i); return; }
      if (wid) { openWall(wid); return; }
      if (!mode || mode === 'wall') return;
      var q = C.toRatio(v, C.cX(e), C.cY(e));
      if (q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1) return;
      tap(floor, q);
    }
    function drawn(floor, a, b) { ui.guard(function () { return addWall(floor, a, b, asp()).then(function (w) { stop(); rerender(); openWall(w.id, true); }); })(); }
    function tap(floor, q) {
      if (mode === 'tilt') { // 이미 찍힌 모서리 가까이면 그 모서리에 맞춤
        var near = list(floor).filter(function (r) { return kindOf(r) === 'tilt' && Math.hypot((r.x - q.x) * v.W, (r.y - q.y) * v.H) < Math.max((v.D || 20) * 0.7, 18 / v.z); })[0];
        if (near) q = { x: near.x, y: near.y };
        var here = near ? corner(floor, { x: q.x, y: q.y }) : [];
        if (cornerFull(here)) { // 두 방향이 다 있으면 겹쳐 찍지 않음: 덜 적은 것이 있으면 그것을 열기
          var rest = here.filter(missing)[0];
          if (rest) { stop(); rerender(); open(rest.id, true); }
          else ui.toast('이 모서리는 두 방향을 모두 찍었습니다. 고치려면 [끄기] 후 화살표를 누르세요.', 3000);
          return;
        }
        stop();
        ui.guard(function () { return add(floor, 'tilt', q.x, q.y).then(function (r) { rerender(); open(r.id, true); }); })();
        return;
      }
      var k = mode;
      tapQ = tapQ.then(ui.guard(function () { // 빨리 이어 눌러도 차례로
        if (mode !== k) return;
        var c = curRec();
        var base = undoTop();
        if (!c) return add(floor, k, q.x, q.y).then(function (r) { cur = { floor: floor, id: r.id, base: base }; pick(r.p[0]); rerender(); });
        return flush().then(function () { // 앞 점의 값 저장 → 있던 점이면 고치기, 아니면 새 점
          c = curRec(); if (!c) return;
          var s = snapLine(c.p, q.x, q.y, asp()), lim = Math.max((v.D || 20) * 0.25, 8 / v.z), full = k === 'sag' && c.p.length >= 3, best = null;
          c.p.forEach(function (p) { var d = Math.hypot((p.x - s.x) * v.W, (p.y - s.y) * v.H); if (d <= (full ? lim * 3 : lim) && (!best || d < best.d)) best = { d: d, p: p }; });
          if (best) { pick(best.p); rerender(); return; }
          if (full) { ui.toast('처짐은 3점입니다. 값을 적고 [완료]를 누르세요.'); rerender(); return; }
          return addPoint(floor, c.id, s.x, s.y, asp()).then(function () { pick({ x: s.x, y: s.y, v: '' }); rerender(); });
        });
      }));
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

  /* ---------- 입력창 공통 ---------- */
  function askSave(nm, dirty, save) { // [닫기]·뒤로가기: 고친 게 있으면 '저장 확인' (결함·장비 창과 같게)
    return function (drop) {
      if (!dirty()) return false;
      var s = ui.sheet('저장 확인', h('p', { class: 'msg' }, nm() + ' 입력창에 저장하지 않은 내용이 있습니다. 저장할까요?'), [
        h('button', { class: 'btn', onclick: function () { s.close(); } }, '취소'),
        h('button', { class: 'btn', onclick: function () { s.close(); drop(); } }, '저장 안 함'),
        h('button', { class: 'btn primary grow', onclick: ui.guard(function () { s.close(); return save(true); }) }, '저장하고 닫기')]);
      return true;
    };
  }
  function savePhoto(file) {
    return DM.photos.prepare(file, S.project.id, 'photo').then(function (rec) {
      return S._write(function () { return DM.db.put('images', rec); }).then(function () { return rec.id; });
    });
  }
  function seg(opts, cur, onPick, cls) { // 버튼 고르기 (다시 누르면 그대로)
    var box = h('div', { class: 'dfx-seg' + (cls ? ' ' + cls : '') });
    function paint() { box.querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-v') === cur); }); }
    opts.forEach(function (o) {
      box.appendChild(h('button', { type: 'button', class: 'btn small', 'data-v': o, onclick: function () { cur = o; paint(); onPick(o); } }, o));
    });
    paint();
    box.set = function (v) { cur = v; paint(); };
    return box;
  }
  function numBox(val, onVal, aria, o) {
    var inp = h('input', { class: 'inp dfx-n', type: 'text', value: val == null ? '' : String(val), placeholder: (o && o.ph) || '-', 'aria-label': aria });
    DM.numInput(inp, { pad: true, last: !!(o && o.last), onValue: onVal, next: o && o.next, onDone: o && o.done });
    return inp;
  }
  function photoBlock(getPid, setPid, name) {
    var cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden', onchange: pick }),
      gal = h('input', { type: 'file', accept: 'image/*', class: 'hidden', onchange: pick });
    var box = h('div', { class: 'rl-ph dfx-ph' });
    function pick(e) { var f = (e.target.files || [])[0]; e.target.value = ''; if (f) ui.guard(function () { return attach(f); })(); }
    function attach(file) {
      ui.toast('사진을 압축해 저장하는 중…');
      return savePhoto(file).then(function (pid) { return setPid(pid); }).then(function () { if (box.isConnected) paint(); ui.toast(name() + ' 사진을 넣었습니다.'); });
    }
    function paint() {
      var pid = getPid();
      box.textContent = '';
      box.appendChild(pid ? h('div', { class: 'ph-img', onclick: function () { ui.lightbox(pid); } }, ui.thumb(pid, 'thumb lg'))
        : h('button', { type: 'button', class: 'rl-ph-none', onclick: function () { cam.click(); } }, h('span', null, '눌러서 촬영')));
      box.appendChild(h('div', { class: 'ph-slot-acts' },
        h('button', { type: 'button', class: 'btn small primary', onclick: function () { cam.click(); } }, pid ? '다시 찍기' : '촬영'),
        h('button', { type: 'button', class: 'btn small', onclick: function () { gal.click(); } }, '갤러리'),
        pid ? h('button', { type: 'button', class: 'btn small danger', onclick: ui.guard(function () {
          return ui.confirm(name() + ' 사진을 뺄까요? (실행 취소 가능)', '빼기', true).then(function (ok) { if (ok) return setPid('').then(function () { if (box.isConnected) paint(); }); });
        }) }, '빼기') : null, cam, gal));
    }
    paint();
    return { el: box, attach: attach };
  }
  function sec(title, body, extra) { return h('div', { class: 'rl-sec dfx-sec' }, h('b', null, title, extra || null), body); }
  function gradeBadge(gr) { return h('span', { class: 'dfx-gr g-' + (gr || 'none') }, gr || '-'); }

  function txtIn(val, ph, aria, on) { var i = h('input', { class: 'inp', type: 'text', value: val || '', placeholder: ph, 'aria-label': aria }); i.addEventListener('input', function () { on(i.value.trim()); }); return i; }

  /* ---------- 마킹 입력창 (처짐 · 부동침하 · 기울기) ----------
     at: 그 측정점 칸으로 바로 들어감 */
  function open(id, isNew, at) {
    var r0 = find(id); if (!r0) return;
    var floor = r0.floor, k = r0.kind, K = KINDS[k], nm = label(r0.no, k), sh, first = null, names = [];
    var d = JSON.parse(JSON.stringify(r0)); // 고치는 중인 값 (저장 누르면 반영)
    var body = h('div', { class: 'form rl-form dfx' });
    function alive() { return !!(sh && document.body.contains(sh.box)); }
    function live() { draft = { id: id, r: d }; redraw(); } // 도면에도 바로
    function done() { draft = null; redraw(); }
    var out = h('div', { class: 'dfx-out' });
    function paintOut() {
      var c = calc(d); out.textContent = '';
      out.appendChild(h('div', { class: 'dfx-or' }, h('span', null, k === 'settle' ? '변위 δ (최대−최소)' : k === 'sag' ? '처짐 δ (양끝 평균−중앙)' : '변형량 δ'),
        h('span', null, c.d == null ? '-' : c.d + ' mm' + (k === 'sag' && c.d < 0 ? ' (위로)' : '')), h('span', null, fmtX(c.X, k)), gradeBadge(c.grade)));
      gsel.value = d.grade || '';
      gsel.options[0].textContent = '자동 (' + (calc(Object.assign({}, d, { grade: '' })).grade || '-') + ')';
      live();
    }
    var gsel = h('select', { class: 'inp dfx-gsel', 'aria-label': '평가등급', onchange: function () { d.grade = gsel.value; paintOut(); } },
      [h('option', { value: '' }, '자동')].concat(['a', 'b', 'c', 'd', 'e'].map(function (g) { return h('option', { value: g }, g); })));

    body.appendChild(h('div', { class: 'row-head' },
      h('span', { class: 'badge big', style: { background: K.color, color: '#fff' } }, nm),
      h('div', null, h('b', null, K.name + ' · ' + floor), h('div', { class: 'sub' }, k === 'tilt' ? '측정 가능한 외벽 모서리 전체 (데오도라이트)' : k === 'settle' ? '최하층 바닥 슬래브, 장변·단변 각 2개소 이상 (수평레이저레벨기)' + (floor !== lowest() ? ' — 이 층은 최하층(' + lowest() + ')이 아닙니다' : '') : '상부 슬래브·보에서 균열·손상(처짐 등)이 있거나 생길 수 있는 곳 (수평레이저레벨기)'))));

    var dirSeg = null;
    function dirRow() { return sec('방향 (X 파랑 · Y 빨강)', dirSeg = seg(['X', 'Y'], d.dir, function (v) { d.dir = v; d.dirFix = true; paintOut(); }, 'dfx-xy')); }
    // 측정점 칸: 도면의 점 순서대로. lastIn = 마지막 뒤에 갈 칸(간격·경간)
    function pointRow(names3, lastIn) {
      var box = h('div', { class: 'dfx-pts' + (names3 ? ' three' : '') });
      function paint() {
        box.textContent = '';
        var ins = d.p.map(function (q, n) { return numBox(q.v, function (v) { q.v = v; paintOut(); }, '측정 ' + (n + 1), { next: function () { return ins[n + 1] || lastIn; } }); });
        ins.forEach(function (i, n) {
          box.appendChild(h('label', { class: 'dfx-pt' }, h('span', null, names3 ? names3[n] || String(n + 1) : String(n + 1)), i,
            !names3 && d.p.length > 2 ? h('button', { type: 'button', class: 'dfx-x', 'aria-label': '측정점 ' + (n + 1) + ' 빼기', onclick: function (e) { e.preventDefault(); d.p.splice(n, 1); paint(); paintOut(); } }, '×') : null));
        });
        first = at == null && d.p.every(function (q) { return q.v; }) ? lastIn : ins[at || 0] || ins[0]; // 점마다 다 적고 왔으면 간격·경간부터
        if (!names3 || d.p.length < 3) box.appendChild(h('div', { class: 'dfx-pt-acts' }, h('button', { type: 'button', class: 'btn small', onclick: ui.guard(function () {
          return Promise.resolve(save()).then(function () { stop(); mode = k; cur = { floor: floor, id: id, base: undoTop() }; pick(blank(curRec())); rerender(); });
        }) }, '+ 도면에 점 더 찍기')));
      }
      paint();
      return sec('측정값 (mm) — 읽은 값 그대로', box);
    }
    if (k === 'sag') {
      var nmIn = txtIn(d.name, '예: RG1', '부재 이름', function (v) { d.name = v; }); names.push(nmIn);
      var lIn = numBox(d.L, function (v) { d.L = v; paintOut(); }, '측정 부재의 길이 L', { last: true });
      body.appendChild(pointRow(['끝', '중앙', '끝'], lIn));
      body.appendChild(sec('측정 부재의 길이 L (mm)', lIn));
      body.appendChild(sec('결과', out, h('span', { class: 'dfx-gwrap' }, '평가등급 ', gsel)));
      var snd = h('input', { type: 'checkbox', checked: !!d.sound, onchange: function () { d.sound = snd.checked; paintOut(); } }); // a 범위일 때만 등급이 달라짐
      body.appendChild(h('label', { class: 'dfx-chk' }, snd, ' 경미한 손상도 없음 (L/480 이내면 a, 체크 안 하면 b)'));
      body.appendChild(sec('부재 이름', nmIn));
      body.appendChild(sec('부재', seg(['보', '천장 슬래브'], d.member, function (v) { d.member = v; })));
      body.appendChild(dirRow());
      body.appendChild(sec('구간', txtIn(d.span, '예: X7 / Y1~3', '구간', function (v) { d.span = v; })));
    } else if (k === 'settle') {
      var l2 = numBox(d.l, function (v) { d.l = v; paintOut(); }, '경간 l', { last: true });
      body.appendChild(pointRow(null, l2));
      body.appendChild(sec('경간 l (mm)', l2));
      body.appendChild(sec('결과', out, h('span', { class: 'dfx-gwrap' }, '평가등급 ', gsel)));
      body.appendChild(dirRow());
      body.appendChild(sec('구간', txtIn(d.span, '예: X4~12 / Y1', '구간', function (v) { d.span = v; })));
    } else {
      var hInp, dInp = numBox(d.d, function (v) { d.d = v; paintOut(); }, '변형량', { next: function () { return hInp; } });
      first = dInp;
      hInp = numBox(d.H, function (v) { d.H = v; paintOut(); }, '측정높이', { last: true });
      body.appendChild(h('div', { class: 'dfx-two' }, sec('변형량 δ (mm)', dInp), sec('측정높이 H (mm)', hInp)));
      body.appendChild(sec('결과', out, h('span', { class: 'dfx-gwrap' }, '평가등급 ', gsel)));
      // 2026-12-28 사용자 "방향 설정이 너무 복잡한데?" → 도면에서 기운 쪽 화살표 하나만 고름. 잰 면은 모서리 자리로 자동(다르면 [반대쪽 면])
      var faceTx = h('span'), faceB = h('button', { type: 'button', class: 'btn small', onclick: function () { turn(d, arrowSign(d), OPP[d.face]); paintFace(); paintOut(); } }, '반대쪽 면'),
        paintFace = function () { faceTx.textContent = '잰 면: ' + d.face + ' (보고서 표에 들어감)'; };
      body.appendChild(sec('기운 쪽 (도면에서 보이는 방향)', h('div', null, seg(['←', '→', '↑', '↓'], arrowSign(d), function (g) {
        turn(d, g, faceFor(floor, d, g)); paintFace(); paintOut();
      }, 'dfx-arr four'), h('div', { class: 'dfx-face' }, faceTx, faceB))));
      paintFace();
      if (!cornerFull(corner(floor, d).concat([d]))) body.appendChild(h('button', { type: 'button', class: 'btn', onclick: ui.guard(function () {
        return Promise.resolve(save()).then(function () { return add(floor, 'tilt', d.x, d.y, { H: d.H }); }).then(function (r) { rerender(); open(r.id, true); });
      }) }, '+ 이 모서리의 다른 방향'));
    }
    if (d.nAt || d.vAt || (d.p || []).some(function (q) { return q.at; })) {
      var rst = h('button', { type: 'button', class: 'btn', onclick: function () { if (d.nAt) d.nAt = null; if (d.vAt) d.vAt = null; (d.p || []).forEach(function (q) { delete q.at; }); rst.remove(); paintOut(); } }, k === 'tilt' ? '번호·값 글자를 처음 자리로' : '값 글자를 처음 자리로');
      body.appendChild(sec('도면 글자', rst));
    }
    var ph = photoBlock(function () { return (find(id) || {}).photoId; }, function (pid) { if (!find(id)) return Promise.reject(new Error('마킹이 지워졌습니다.')); return update(floor, id, { photoId: pid }).then(live); }, function () { return nm; });
    body.appendChild(sec('사진', ph.el));
    var memo = h('textarea', { class: 'inp', rows: 2, placeholder: '비고', 'aria-label': '비고' }); memo.value = d.memo || '';
    body.appendChild(h('label', { class: 'fld full rl-sec' }, h('span', null, '비고'), memo));
    paintOut();
    if (DM.photoIn) DM.photoIn.setTarget({ id: id, view: true, label: function () { return nm; }, alive: alive, has: function () { return false; },
      attach: function (files) { return files.length ? ph.attach(files[files.length - 1]) : Promise.resolve(); } });
    function patchOf(c) {
      var patch = {}; d.memo = memo.value.trim();
      ['x', 'y', 'p', 'name', 'member', 'span', 'L', 'sound', 'dir', 'dirFix', 'l', 'face', 'arrow', 'd', 'H', 'nAt', 'vAt', 'grade', 'memo'].forEach(function (f) { if (f in d && JSON.stringify(d[f]) !== JSON.stringify(c[f])) patch[f] = d[f]; });
      return patch;
    }
    function dirty() { return Object.keys(patchOf(r0)).some(function (f) { return (d[f] || '') !== (r0[f] || ''); }); }
    function save(quiet) { // quiet: 닫으면서 저장 (다음 것 찍기로 안 이어짐)
      if (!alive()) return Promise.resolve();
      sh.close(); draft = null; sheetNow = null;
      var c = find(id); if (!c) { redraw(); return Promise.resolve(); }
      if (d.p) { d.p.sort(function (a, b) { return d.dir === 'Y' ? a.y - b.y : a.x - b.x; }); if (d.p[0]) { d.x = d.p[0].x; d.y = d.p[0].y; } }
      var patch = patchOf(c);
      var next = function () { if (isNew && !mode && quiet !== true) { mode = k; rerender(); } else redraw(); }; // 새 마킹을 저장하면 바로 다음 것을 찍을 수 있게 (끝내려면 [끄기])
      return (Object.keys(patch).length ? update(floor, id, patch) : Promise.resolve()).then(next);
    }
    sh = ui.sheet(nm + (isNew ? ' (새 마킹)' : ''), body, [
      h('button', { class: 'btn danger', onclick: ui.guard(function () {
        return ui.confirm(nm + ' 마킹을 지울까요? (실행 취소 가능)', '지우기', true).then(function (ok) { if (ok) { sh.close(); draft = null; return remove(floor, id).then(function () { ui.toast(nm + ' 마킹을 지웠습니다.'); }); } });
      }) }, '지우기'),
      h('button', { class: 'btn primary grow', onclick: ui.guard(function () { return save(); }) }, '저장')], done, { side: true, ask: askSave(function () { return nm; }, dirty, save) });
    sheetNow = { save: save, alive: alive };
    ui.keypad(sh.box);
    names.forEach(function (i) { if (DM.steel && DM.steel.namePad) DM.steel.namePad(sh.box, i); });
    if (first && (isNew || at != null)) setTimeout(function () { if (alive()) { first.focus(); try { first.select(); } catch (e) { /* 무시 */ } } }, 60);
  }

  /* ---------- 조적벽 입력창 (허리벽 · 채움벽 · 상부 채움벽) ---------- */
  function openWall(id, isNew) {
    var w0 = findWall(id); if (!w0) return;
    var floor = w0.floor, sh, d = Object.assign(JSON.parse(JSON.stringify(w0)), { wk: wkOf(w0) }), nm = function () { return wallName(Object.assign({}, w0, d)); };
    var body = h('div', { class: 'form rl-form dfx' });
    function alive() { return !!(sh && document.body.contains(sh.box)); }
    var badge = h('span', { class: 'badge big' });
    var legend = h('div', { class: 'dfx-legend' });
    function paintHead() { badge.textContent = d.code || nm(); badge.style.background = wallColor(d); badge.style.color = /^#(FF00FF|FF8000|0000FF|7F00FF|FF0000|8B0000|B23A00|795548|827717|008B8B|00695C)$/.test(wallColor(d)) ? '#fff' : '#111'; legend.textContent = wallText(d); legend.style.borderLeftColor = wallColor(d); stHint.textContent = d.st ? '' : '상태를 고르지 않으면 평가요령 기본값: ' + d.wk + ' "' + defaultState(d.wk) + '"'; draft = { id: id, r: d }; redraw(); }
    var stHint = h('div', { class: 'sub dfx-hint' });
    body.appendChild(h('div', { class: 'row-head' }, badge,
      h('div', null, h('b', null, '조적벽 · ' + floor), h('div', { class: 'sub' }, '모든 채움벽·허리벽의 위치·높이·두께, 상태는 조사단위별 2개소 이상'))));
    body.appendChild(legend);
    var ph = photoBlock(function () { return (findWall(id) || {}).photoId; }, function (pid) { if (!findWall(id)) return Promise.reject(new Error('벽이 지워졌습니다.')); return updateWall(floor, id, { photoId: pid }); }, nm);
    var wkSeg = seg(WKS, d.wk, function (v) { // 허리벽 = P-, 채움벽·상부 채움벽 = F-
      d.wk = v; if (!d.code || /^[PF]-\d+$/.test(d.code)) { var c = Object.keys(codes()); d.code = c[0] || pre() + '1'; codeInp.value = d.code; if (c[0]) take(c[0]); }
      paintChips(); paintHead();
    });
    body.appendChild(sec('종류', wkSeg));
    // 기호: 같은 기호 = 같은 벽 종류 → 고르면 두께·높이·상태를 그대로 가져옴
    function pre() { return d.wk === '허리벽' ? 'P-' : 'F-'; }
    function codes() { var o = {}; allWalls().forEach(function (x) { if (x.code && x.id !== id && wkOf(x) === d.wk && !o[x.code]) o[x.code] = x; }); return o; }
    var codeInp = h('input', { class: 'inp dfx-code', type: 'text', value: d.code || '', placeholder: 'P-1', 'aria-label': '기호' });
    codeInp.addEventListener('input', function () { d.code = codeInp.value.trim(); paintHead(); });
    var tSeg, hInp, stSeg, finSeg, chips = h('div', { class: 'dfx-seg' });
    function take(cd) {
      var s = codes()[cd]; d.code = cd; codeInp.value = cd; d.t = s.t; d.H = s.H; d.st = s.st; d.fin = s.fin;
      tSeg.set(d.t); hInp.value = DM.commaNum(String(d.H || '')); stSeg.set(d.st); finSeg.set(d.fin); paintHead();
    }
    function paintChips() {
      chips.textContent = ''; var cs = codes();
      Object.keys(cs).sort().forEach(function (cd) {
        chips.appendChild(h('button', { type: 'button', class: 'btn small', onclick: function () { take(cd); } }, h('i', { class: 'dfx-sw', style: { background: wallColor(cs[cd]) } }), cd));
      });
      chips.appendChild(h('button', { type: 'button', class: 'btn small', onclick: function () {
        var n = 1; while (cs[pre() + n]) n++; d.code = pre() + n; codeInp.value = d.code; paintHead();
      } }, '+ 새 기호'));
    }
    paintChips();
    body.appendChild(sec('기호', h('div', null, codeInp, chips)));
    tSeg = seg(THICK, d.t, function (v) { d.t = v; paintHead(); });
    body.appendChild(sec('두께', tSeg));
    hInp = numBox(d.H, function (v) { d.H = v; paintHead(); }, '높이 H', { last: true });
    body.appendChild(sec('높이 H (mm) — 범례에는 허리벽만', h('div', { class: 'rl-hrow' }, hInp, h('span', { class: 'sub' }, 'mm'))));
    stSeg = seg(STATES, d.st, function (v) { d.st = d.st === v ? v : v; paintHead(); });
    body.appendChild(sec('조적 상태', h('div', null, stSeg, stHint,
      h('div', { class: 'sub dfx-hint' }, '양호: 열화·균열 없음 / 보통: 열화 없고 미세 균열 / 불량: 열화 또는 심각한 균열'))));
    finSeg = seg(['양쪽면', '한쪽면', '없음'], d.fin, function (v) { d.fin = v; });
    body.appendChild(sec('마감 모르타르', h('div', null, finSeg, h('div', { class: 'sub dfx-hint' }, '양쪽면 양호 → 양호, 한쪽면 → 보통으로 볼 수 있음 (골조와 틈새 없고 벽 전체일 때)'))));
    body.appendChild(sec('골조와 접합부 이격', seg(['없음', '있음'], d.gap, function (v) { d.gap = v; })));
    body.appendChild(sec('줄눈·사춤 (상단부·수직줄눈)', seg(['양호', '불충분'], d.joint, function (v) { d.joint = v; })));
    body.appendChild(sec('사진', ph.el)); // 치수·상태를 먼저 적고 사진은 뒤에 (폰에서 덜 내리게)
    var memo = h('textarea', { class: 'inp', rows: 2, placeholder: '비고', 'aria-label': '비고' }); memo.value = d.memo || '';
    body.appendChild(h('label', { class: 'fld full rl-sec' }, h('span', null, '비고'), memo));
    paintHead();
    if (DM.photoIn) DM.photoIn.setTarget({ id: id, view: true, label: nm, alive: alive, has: function () { return false; },
      attach: function (files) { return files.length ? ph.attach(files[files.length - 1]) : Promise.resolve(); } });
    function patchOf(c) {
      var patch = {}; d.memo = memo.value.trim();
      ['wk', 'code', 't', 'H', 'st', 'fin', 'gap', 'joint', 'memo'].forEach(function (f) { if ((d[f] || '') !== (c[f] || '')) patch[f] = d[f] || ''; });
      return patch;
    }
    function save(quiet) {
      if (!alive()) return Promise.resolve();
      sh.close(); draft = null; sheetNow = null; redraw();
      var c = findWall(id); if (!c) return Promise.resolve();
      var patch = patchOf(c);
      return (Object.keys(patch).length ? updateWall(floor, id, patch) : Promise.resolve()).then(function () { if (isNew && !mode && quiet !== true) { mode = 'wall'; rerender(); } }); // 새 벽을 저장하면 바로 다음 벽을 긋게 (끝내려면 [끄기])
    }
    sh = ui.sheet(nm() + (isNew ? ' (새 벽)' : ''), body, [
      h('button', { class: 'btn danger', onclick: ui.guard(function () {
        return ui.confirm(nm() + ' 선을 지울까요? (실행 취소 가능)', '지우기', true).then(function (ok) { if (ok) { sh.close(); draft = null; return removeWall(floor, id).then(function () { ui.toast('조적벽 선을 지웠습니다.'); }); } });
      }) }, '지우기'),
      h('button', { class: 'btn primary grow', onclick: ui.guard(function () { return save(); }) }, '저장')], function () { draft = null; redraw(); }, { side: true, ask: askSave(nm, function () { return Object.keys(patchOf(w0)).length > 0; }, save) });
    sheetNow = { save: save, alive: alive };
    ui.keypad(sh.box);
  }

  /* ---------- 조사 결과표 (보고서 표 3.8.4~3.8.6 · 조적벽 범례와 같은 칸) ---------- */
  function cell(v, cls) { return h('td', cls ? { class: cls } : null, v == null || v === '' ? '-' : String(v)); }
  function n0(v) { var x = num(v); return x == null ? '-' : x.toLocaleString('ko-KR'); }
  function tableSag(rows, go) {
    return h('table', { class: 'dfx-tb' },
      h('thead', null, h('tr', null, ['번호', '층', '부재', '구간', '방향', '끝', '중앙', '끝', '변형량', '측정간격', '1/X', '평가등급', '비고'].map(function (t) { return h('th', null, t); }))),
      h('tbody', null, rows.map(function (r) {
        var c = calc(r), p = r.p;
        return h('tr', { class: missing(r) ? 'miss' : '', onclick: function () { go(r); } }, cell(label(r.no, 'sag')), cell(r.floor), cell([r.name, r.member].filter(Boolean).join(' ')), cell(r.span), cell(r.dir),
          cell(p[0] ? n0(p[0].v) : ''), cell(p[1] ? n0(p[1].v) : ''), cell(p[2] ? n0(p[2].v) : ''), cell(c.d == null ? '-' : c.d.toFixed(1)), cell(n0(r.L)), cell(fmtX(c.X, 'sag')), cell(c.grade, 'gr'), cell(r.memo));
      })));
  }
  function tableSettle(rows, go) {
    return h('table', { class: 'dfx-tb' },
      h('thead', null, h('tr', null, ['번호', '위치', '구간', '방향', '측정 (mm)', '변위 δ', '경간 l', '변형정도 δ/l', '평가등급'].map(function (t) { return h('th', null, t); }))),
      h('tbody', null, rows.map(function (r) {
        var c = calc(r);
        return h('tr', { class: missing(r) ? 'miss' : '', onclick: function () { go(r); } }, cell(label(r.no, 'settle')), cell(r.floor + ' ' + (r.member || '')), cell(r.span), cell(r.dir),
          cell(r.p.filter(function (q) { return num(q.v) != null; }).map(function (q) { return n0(q.v); }).join(', '), 'pts'), cell(c.d), cell(n0(r.l)), cell(fmtX(c.X)), cell(c.grade, 'gr'));
      })));
  }
  function tableTilt(rows, go) {
    return h('table', { class: 'dfx-tb' },
      h('thead', null, h('tr', null, ['No', '층', '구분', '변위방향', '변형량', '측정높이', '1/X', '평가등급', '비고'].map(function (t) { return h('th', null, t); }))),
      h('tbody', null, rows.map(function (r) {
        var c = calc(r);
        return h('tr', { class: missing(r) ? 'miss' : '', onclick: function () { go(r); } }, cell(r.no), cell(r.floor), cell(r.face), cell(r.arrow), cell(c.d), cell(n0(r.H)), cell(fmtX(c.X)), cell(c.grade, 'gr'), cell(r.memo));
      })));
  }
  function tableWalls(rows, go) {
    return h('div', null,
      h('table', { class: 'dfx-tb' },
        h('thead', null, h('tr', null, ['범례 (기호, 두께, 높이, 상태)', '개수', '층'].map(function (t) { return h('th', null, t); }))),
        h('tbody', null, legendRows(rows).map(function (g) {
          return h('tr', null, h('td', { class: 'lg' }, h('i', { class: 'dfx-sw', style: { background: g.color } }), g.text), cell(g.n), cell(g.floors.join(', ')));
        }))),
      h('table', { class: 'dfx-tb' },
        h('thead', null, h('tr', null, ['번호', '층', '종류', '기호', '두께', '높이 H', '상태', '마감 모르타르', '접합부 이격', '줄눈·사춤', '비고'].map(function (t) { return h('th', null, t); }))),
        h('tbody', null, rows.map(function (w) {
          return h('tr', { class: missing(w) ? 'miss' : '', onclick: function () { go(w); } }, cell(wallName(w)), cell(w.floor), cell(wkOf(w)), cell(w.code), cell(w.t), cell(n0(w.H)),
            cell(w.st || ('(' + defaultState(wkOf(w)) + ')')), cell(w.fin), cell(w.gap), cell(w.joint), cell(w.memo));
        }))));
  }
  function openTable(which) {
    which = which || TAB;
    var a = all(), ws = allWalls(), s;
    function by(k) { return a.filter(function (r) { return r.kind === k; }); }
    function go(r) { s.close(); var f = r.floor; Promise.resolve(f !== S.project.activeFloor ? S.setActiveFloor(f) : null).then(function () { if (r.x1 != null) openWall(r.id); else open(r.id); }); }
    function part(title, rows, need, tb) {
      var n = rows.length, m = rows.filter(missing).length;
      return h('div', { class: 'dfx-part' }, h('h4', null, title + ' ', h('span', { class: 'sub' }, n + '개' + (need ? ' · ' + need : '')), m ? h('span', { class: 'dfx-miss' }, '덜 적음 ' + m + '개') : null), n ? tb : h('p', { class: 'sub' }, '아직 없습니다.'));
    }
    var box = which === 'mwall' ? h('div', { class: 'dfx-table' },
      h('p', { class: 'sub' }, '위치도 범례와 같은 글자로 묶어 셉니다. 줄을 누르면 그 벽 입력창이 열립니다. 상태를 안 고른 벽은 평가요령 기본값을 괄호로 보여 줍니다 (채움벽 불량 · 허리벽 양호).'),
      part('조적채움벽 및 허리벽 현황', ws, '모든 벽 위치·높이·두께, 상태는 조사단위별 2개소 이상', tableWalls(ws, go)))
      : h('div', { class: 'dfx-table' },
      h('p', { class: 'sub' }, '보고서 표와 같은 칸입니다. 줄을 누르면 그 마킹 입력창이 열립니다. 등급: 처짐 표6.34 (L/480·L/240·L/150), 기울기·부동침하 표6.35 (1/750·1/500·1/250·1/150), 시공오차 제외 순값으로 판단. 처짐은 a 범위여도 기본 b 입니다.'),
      part('부재 처짐 조사 결과', by('sag'), '상부 슬래브·보, 외관조사에서 처짐 등 손상 부위', tableSag(by('sag'), go)),
      part('부동침하 조사 결과', by('settle'), '최하층 바닥, 장변·단변 각 2개소 이상', tableSettle(by('settle'), go)),
      part('건축물 기울기 조사 결과', by('tilt'), '측정 가능한 외벽 모서리 전체', tableTilt(by('tilt'), go)));
    s = ui.sheet(which === 'mwall' ? '조적채움벽 및 허리벽 현황 조사 결과표' : '변위·변형 조사 결과표', box, [h('button', { class: 'btn', onclick: function () { s.close(); } }, '닫기'),
      h('button', { class: 'btn primary grow', onclick: function () { DM.dfReport.openExport(which); } }, which === 'mwall' ? '엑셀 · PDF 로 내보내기' : '엑셀·한글 내보내기')]);
    s.box.classList.add('dfx-wide');
  }

  DM.imageRefProviders.push(function (p) {
    var ids = [];
    Object.keys((p && p.plans) || {}).forEach(function (f) {
      var e = p.plans[f] || {};
      (e.deforms || []).forEach(function (r) { if (r.photoId) ids.push(r.photoId); });
      (e.walls || []).forEach(function (r) { if (r.photoId) ids.push(r.photoId); });
    });
    return ids;
  });
  function leave() { stop(); var s = sheetNow; sheetNow = null; if (s && s.alive()) s.save(true); } // 입력창을 연 채 다른 탭으로: 저장하고 닫음

  DM.registerTab({ id: 'deform', label: '변형 및 기울기', lines: ['변형 및', '기울기'], order: 5.5, render: function (el) { render(el, 'deform'); }, leave: leave });
  // 2026-12-21 사용자 '따로 탭으로 빼기' → 조적벽은 자기 탭 (변형 및 기울기 다음)
  DM.registerTab({ id: 'mwall', label: '채움벽·허리벽', lines: ['채움벽·', '허리벽'], order: 5.6, render: function (el) { render(el, 'mwall'); }, leave: leave });
  DM.deform = { KINDS: KINDS, list: list, all: all, allWalls: allWalls, numbers: numbers, label: label, wallName: wallName, wallText: wallText, calc: calc, fmtX: fmtX, norm: norm, wallColor: wallColor, legendRows: legendRows, arrowSign: arrowSign, hit: hitAt, faceFor: faceFor, turn: turn, missing: missing, svgFor: svgFor, defaultState: function (wk) { return defaultState(wk || '허리벽'); }, planImg: function (f) { return C.planOf(f) || null; }, addPoint: addPoint,
    find: find, findWall: findWall, add: add, update: update, remove: remove, addWall: addWall, updateWall: updateWall, removeWall: removeWall, open: open, openWall: openWall, openTable: openTable };
})(window.DM = window.DM || {});
