/* 철근콘크리트 조사 입력·보기 (DM.rebar). 장비조사 편집창(equipsheet.js openEditor)이 e.rc 가 있는 마킹이면 부른다.
   화면은 2026-12-16~17 사용자 확정 시안(지금은 OLD\시안_보관_2026-12-21\rebar-mock.html)을 옮긴 것. 그림은 2026-12-17 사용자 CAD(AA.pdf) 단면·입면 모양.
   저장: e.rc = { set, spot, name, grp, pk, v[], q[], s, sv? }, 부재 종류는 e.member
     form·rot 그림 모양(보: 슬래브 양쪽·한쪽·마감, 기둥: 벽 없음·모서리·한쪽)과 기둥 회전(0·90·180·270) — 부재 하나에 하나(이름과 같음)
     set  같은 부재의 마킹들(중앙부·단부 …)을 잇는 열쇠, grp = 값을 함께 쓰는 묶음에 들어 있음
     v 배근 번호, q 배근 수치, s 강도 번호 — 마킹마다
     sv   { D: 보 [폭,춤,,,슬래브 두께,마감재 두께] | 기둥 [X,Y,,,벽체 두께] (벽이 붙은 쪽은 벽을 뺀 치수) | 슬래브·벽체 [두께] | 계단 [참,두께], N:[피복두께, 탄산화 깊이 1점, 2점 …], RC:[번호, 상태평가 a~e], CL:[번호], CO:[코어 채취 번호], pk } — 묶음에서 한 마킹만 들고 있고 나머지는 그 값을 함께 봄(복사 아님)
     pk   마킹할 때 고른 항목(안 적으면 도면에는 안 보이고 표에 '미입력'). 값을 적은 항목은 저절로 들어감
   e.codes(도면 글자·수량)와 e.nums(조사 번호)는 여기서 계산해 함께 저장 → 함께 쓰는 항목은 한 번만 셈 */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;

  /* ---------- 항목과 약칭 ---------- */
  // 약칭은 [장비 목록]에서 바꿀 수 있고 예전 현장은 뜻이 다르므로 이름으로 찾는다
  var ITEMS = [
    { k: 'R', n: '배근', full: '철근 배근', re: /배근|철근 ?탐사/ }, { k: 'S', n: '반발경도', full: '반발경도', re: /^(?!.*(강재|초음파)).*(강도|슈미트|반발)/ }, { k: 'V', n: '초음파', full: '초음파', re: /초음파/ }, { k: 'D', n: '규격', full: '단면 규격' }, // 강도 = 반발경도 S + 초음파 V (2026-12-21 사용자 "강도엔 초음파도 만들고 / 기호는 V로 해줘, 기존 S는 압축강도에서 반발경도로 바꾸자"). 예전 현장의 '콘크리트 압축강도'도 S
    { k: 'N', n: '탄산화', full: '탄산화', re: /탄산화|중성화/ }, { k: 'RC', n: '철근부식도', full: '철근부식도', re: /철근 ?부식/ }, { k: 'CL', n: '염화물', full: '염화물', re: /염화/ },
    { k: 'CO', n: '코어 채취', full: '코어 채취', re: /코어/, code: 'CC' }]; // code = 기본 약칭이 열쇠와 다를 때. CC = Concrete Core (2026-12-18 사용자 "코어채취는 CC로 하자 … 확정은 아직이야", 그 전 임시 AA)
  var OWN = ['R', 'S', 'V'], NOS = ['RC', 'CL', 'CO'], SHARED = ['D', 'N'].concat(NOS), SPOTS = { '보': ['중앙부', '단부', '외단부', '내단부'], '기둥': ['중앙부', '단부'], '슬래브': ['중앙부', '단부'], '벽체': ['중앙부', '단부'], '계단': ['중앙부', '단부'] };
  var SIZE = { '보': ['B', 'H'], '기둥': ['X', 'Y'], '슬래브': ['THK'], '벽체': ['THK'], '계단': ['Landing', 'THK'] }; // B 폭 · H 춤 · ts 슬래브 · tf 마감재 · tw 벽체 두께 (2026-12-17 사용자 "영어로 바꿔줘")
  var NAMES = { '보': ['주근', '주근의 단 수', '스터럽'], /* 2026-12-21 사용자 "top bot str 저거 원래 주근, 주근의 단수, 스터럽 이거였잖아" */ '기둥': ['주근(X)', '주근(Y)', '띠철근'], '슬래브': ['주근', '부근'], '벽체': ['수직근', '수평근'], '계단': ['주근', '부근'] };
  // 그림 모양과, 그 모양에서 더 적는 두께 [D 안의 자리, 이름, 그림 속 이름] (2026-12-17 사용자 "보는 폭, 춤, 슬래브 두께, 마감재 두께 / 벽체 붙은 기둥은 그냥 X Y 벽체 두께")
  // 모서리 벽 기둥은 두 벽 두께를 따로 t1(왼쪽 벽)·t2(아래 벽) (2026-12-21 사용자 "여기 분리해줘 / 규격 따로 측정해야돼"). 예전에 tw 로 적은 값(D[4])은 t1 로 보임
  var FORMS = { '보': ['양쪽 슬래브', '한쪽 슬래브', '슬래브+마감'], '기둥': ['벽 없음', '모서리 벽', '한쪽 벽'] };
  var SLAB = [4, 'ts', 'ts'], WALL = [4, 'tw', 'tw'], EXTRA = { '보': [[SLAB], [SLAB], [SLAB, [5, 'tf', 'tf']]], '기둥': [[], [[4, 't1', 't1'], [5, 't2', 't2']], [WALL]] }, DN = 6;
  function extraOf(st) { return (EXTRA[st.member] || [])[st.form || 0] || []; }
  function sizesOf(st) { return SIZE[st.member].map(function (n, i) { return [i, n, n]; }).concat(extraOf(st)); }
  var UNIT = { '보': ['EA', 'EA', '@'], '기둥': ['EA', 'EA', '@'], '슬래브': ['@', '@'], '벽체': ['@', '@'], '계단': ['@', '@'] };
  function item(k) { return ITEMS.filter(function (i) { return i.k === k; })[0]; }
  function codeOf(k) {
    if (k === 'D') return DM.steelCode();
    var it = item(k), d = it.code || k, l = DM.equipConf(S.project).list, q = l.filter(function (x) { return it.re.test(x.name || ''); })[0];
    return q ? q.code : l.some(function (x) { return x.code === d; }) ? d + 'X' : d; // 같은 글자를 다른 장비가 쓰면 X 를 붙임
  }
  function keyOf(c) { var i = ITEMS.filter(function (x) { return codeOf(x.k) === c; })[0]; return i ? i.k : ''; }

  /* ---------- 값 ---------- */
  function some(x) { return !!x && x !== '-'; }
  function blank() { return { D: [], N: [], RC: [], CL: [], CO: [], pk: [] }; }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function num(x) { return some(x) ? DM.commaNum(x) : '(-)'; }
  function short(s) { // '1, 80, 81, 82' → 1·80~82
    var a = DM.parseNums(s).sort(function (x, y) { return x - y; }), o = [], i = 0, j;
    if (!a.length) return some(s) ? String(s) : '';
    for (; i < a.length; i = j) { for (j = i + 1; j < a.length && a[j] === a[j - 1] + 1;) j++; o = o.concat(j - i > 2 ? a[i] + '~' + a[j - 1] : a.slice(i, j)); }
    return o.join('·');
  }
  // 보의 H 는 PDF 처럼 슬래브(마감재) 아래만 잰 값, 한쪽 슬래브는 전체 (2026-12-17 사용자). 글자로는 두께를 더한 전체 춤, 두께가 빠졌으면 '(슬래브 아래)'
  function depthTxt(a, f) {
    if (f === 1 || !some(a[1])) return num(a[1]);
    var l = [a[1], a[4]].concat(f === 2 ? [a[5]] : []).map(function (x) { return some(x) ? parseFloat(String(x).replace(/,/g, '')) : NaN; }), s = l.reduce(function (x, y) { return x + y; }, 0);
    return isNaN(s) ? num(a[1]) + (f === 2 ? ' (마감재 아래)' : ' (슬래브 아래)') : num(String(+s.toFixed(2)));
  }
  function sizeTxt(a, m, f) { return !a.some(some) ? '' : m === '보' ? num(a[0]) + ' × ' + depthTxt(a, f || 0) : m === '계단' ? SIZE[m].map(function (n, i) { return some(a[i]) ? n + ' ' + num(a[i]) : ''; }).filter(Boolean).join(' · ') : (SIZE[m] || SIZE['보']).length < 2 ? 'THK ' + num(a[0]) : num(a[0]) + ' × ' + num(a[1]); }
  // 조사표용: 적은 치수를 모두 '폭 300 / 슬래브 120 / 마감 37 / 보 춤 255 / 전체 H 412' (2026-12-17 사용자 "조사표는 전부 다 보여줘"). 줄은 / 에서만 나뉘게 안쪽은 붙는 빈칸
  function sizeAll(a, m, f) {
    f = f || 0;
    var t = depthTxt(a, f), l = m === '보' ? [['폭', a[0]], ['슬래브', a[4]], f === 2 && ['마감', a[5]], f !== 1 && ['보 춤', a[1]], /^[\d.,]+$/.test(t) && ['전체 H', t.replace(/,/g, '')]] : m === '기둥' && f && (some(a[4]) || f === 1 && some(a[5])) ? [[sizeTxt(a, m, f), ''], [f === 1 ? '벽체 t1' : '벽체', a[4]], f === 1 && ['벽체 t2', a[5]]] : null;
    if (!l) return sizeTxt(a, m, f);
    return l.filter(function (x) { return x && (x[1] === '' || some(x[1])) && x[0]; }).map(function (x) { return (x[0] + (x[1] === '' ? '' : ' ' + DM.commaNum(x[1]))).replace(/ /g, ' '); }).join(' / ');
  }
  function carbTxt(a) { return a.some(some) ? '피복 ' + num(a[0]) + ' · 깊이 ' + (a.slice(1).filter(some).map(DM.commaNum).join('·') || '(-)') + ' mm' : ''; }
  /* 탄산화 등급·잔존수명 (2026-12-17 사용자 "저거 이식해서 만들어주고 … 기본은 1점, 추가하면 1점씩")
     해설서 건축물편 [표 6.27] 6-61쪽: 깊이(여러 점이면 평균) ÷ 측정 피복두께 25·50·75·100% → a~e, 점수 1·3·5·7·9
     6-42쪽: 속도계수 = 깊이 ÷ √재령, 예상 수명 = (피복 ÷ 속도계수)², 잔존수명 = 예상 수명 − 경과년수. 재령은 수량선정 탭의 꽉 찬 해 */
  var GRADE = ['a', 'b', 'c', 'd', 'e'], CARB_MAX = 10;
  function carb(a) {
    function f(x) { return some(x) ? parseFloat(String(x).replace(/,/g, '')) : NaN; }
    var D = f((a || [])[0]), d = (a || []).slice(1).map(f).filter(function (x) { return x >= 0; }), q = S.project.qty || {}, ag = DM.qty && DM.qty.age(q.built, q.survey), r = { D: D > 0 ? D : 0, n: d.length, t: ag ? ag.y : null };
    if (!d.length) return r;
    r.avg = d.reduce(function (x, y) { return x + y; }, 0) / d.length;
    if (!r.D) return r;
    r.ratio = r.avg / D; var i = [0.25, 0.5, 0.75, 1].findIndex(function (l) { return r.ratio <= l + 1e-9; }); r.i = i < 0 ? 4 : i; r.g = GRADE[r.i]; r.pt = r.i * 2 + 1;
    if (r.t > 0) { r.A = r.avg / Math.sqrt(r.t); if (r.avg > 0) { r.life = Math.pow(D / r.A, 2); r.left = r.life - r.t; } }
    return r;
  }
  // 철근부식도 상태평가 <표 3.6.1> 콘크리트 내부의 철근부식에 대한 상태평가 기준 (2026-12-17 사용자가 준 표)
  var RUST = ['녹이 발생하지 않았거나 약간의 점녹이 발생한 상태', '점녹이 광범위하게 발생한 상태', '면녹이 발생하였고 부분적으로 들뜬녹이 발생한 상태', '들뜬 녹이 광범위하게 발생하였거나, 20% 이하의 단면결손이 발생한 상태', '두꺼운 층상의 녹이 발생하였거나, 20% 이상의 단면결손이 발생한 상태'];
  function fix(x, n) { return DM.commaNum(String(+x.toFixed(n))); }
  function leftTxt(c) { return c.life == null ? '' : c.left > 0 ? fix(c.left, 1) + '년' : '지남'; }
  function svTxt(k, sv, m, f) { var a = (sv && sv[k]) || []; return k === 'D' ? sizeTxt(a, m, f) : k === 'N' ? carbTxt(a) : short(a[0]) + (k === 'RC' && some(a[1]) ? (some(a[0]) ? ' ' : '') + '(' + a[1] + ')' : ''); }
  function qtyTxt(m, i, x) { var u = m === '보' && i === 1 ? '단' : UNIT[m][i]; /* 단 수는 '2단' (2026-12-16 사용자 "단 수 2EA에서 2단으로 바꾸고") */ return !some(x) ? '' : u === '@' ? u + DM.commaNum(x) : DM.commaNum(x) + u; }
  /* 사진을 찍은 항목도 조사한 것으로 → 도면에 켜지고 박스 번호가 생김, 수치는 '미입력' (2026-12-18 사용자: 사진 이름 통일 "응 그렇게 바꿔줘").
     배근·강도는 그 마킹의 사진, 함께 쓰는 항목(규격·탄산화·부식도·염화물·코어)은 묶인 마킹 어느 것의 사진이든 */
  function phK(id, k) { var r = S.equips.find(function (x) { return x.id === id; }); return !!r && (r.rcPhotos || []).some(function (p) { return p.k === k; }); }
  function photoOn(e, k) {
    if (!e) return false; if (OWN.indexOf(k) >= 0) return phK(e.id, k);
    var g = e.rc && e.rc.grp ? mates(e) : []; if (!g.length) g = [e];
    return g.some(function (x) { return phK(x.id, k); });
  }
  function rcFilled(rc, sv, k) { return k === 'R' ? (rc.v || []).some(some) || (rc.q || []).some(some) : k === 'S' ? some(rc.s) : k === 'V' ? some(rc.u) : !!sv && (sv[k] || []).some(some); }

  /* ---------- 다른 화면(도면·표·PDF)에서 쓰는 글자 ---------- */
  function mates(e) { return e.rc && e.rc.grp ? S.equips.filter(function (x) { return x.rc && x.rc.grp && x.rc.set === e.rc.set; }) : []; }
  // 아직 안 적은 항목인지 → 도면 글자·번호·수량에서 뺌 (model.js equipShown). 표에는 '미입력'으로 남음
  DM.equipOff = function (e, c) { if (!e.rc) return false; var k = keyOf(c); return k ? !(rcFilled(e.rc, e.rc.sv, k) || ((OWN.indexOf(k) >= 0 || e.rc.sv) && photoOn(e, k))) : !(e.nums || {})[c]; };
  // 표의 장비 칸에 넣을 값
  DM.equipVal = function (e, c) {
    var k = e.rc && keyOf(c); if (!k) return (e.nums || {})[c] || '';
    if (SHARED.indexOf(k) >= 0) { var g = k === 'N' && e.rc.sv && carb(e.rc.sv.N).g; return svTxt(k, e.rc.sv, e.member, e.rc.form) + (g ? ' (' + g + ')' : ''); }
    return short((e.nums || {})[c]) || (rcFilled(e.rc, null, k) ? '수치만' : '');
  };
  DM.equipFull = function (e, c) { return e.rc && keyOf(c) === 'D' ? sizeAll((e.rc.sv && e.rc.sv.D) || [], e.member, e.rc.form) : DM.equipVal(e, c); };
  DM.memberText = function (e) {
    var m = e.member && e.member !== '-' ? e.member : ''; if (!e.rc) return m;
    var g = mates(e).filter(function (x) { return x.id !== e.id; }).map(function (x) { return x.no; });
    return [m, e.rc.name, e.rc.spot].filter(Boolean).join(' ') + (g.length ? ' (No.' + g.join('·') + ' 함께)' : '');
  };
  var steelText = DM.steelText;
  DM.steelText = function (e) { // 철근콘크리트는 배근 수치: '주근 4EA · 주근의 단 수 2단 · 스터럽 @200'
    if (!e || !e.rc) return steelText(e);
    if (!NAMES[e.member]) return '';
    return NAMES[e.member].map(function (t, i) { var x = qtyTxt(e.member, i, (e.rc.q || [])[i]); return x ? t + ' ' + x : ''; }).filter(Boolean).join(' · ');
  };

  /* ---------- 사진 이름 (2026-12-17 사용자가 정함) ----------
     배근 R1-#1 · R1-#3~5(줄마다) / 강도 S1-#8 / 규격 D1-B · D1-ts · D1-X · D1-THK(치수마다) / 탄산화 N1 / 철근부식도 RC1-#2~3 / 염화물 CL1-#2~3 / 코어 채취 CC1-#2~3
     폴더는 '사진 분류\rc' 의 항목 이름. 값을 적은 항목만 나옴. 함께 쓰는 항목은 값을 들고 있는 마킹의 번호로 */
  var DIRS = { R: '배근', S: '반발경도', V: '초음파', D: '규격', N: '탄산화', RC: '철근 부식', CL: '염화물', CO: '코어 채취' };
  function shots(x) { // '2, 3, 7' → '#2~3·7'
    var a = DM.parseNums(x).sort(function (p, q) { return p - q; }).filter(function (n, i, l) { return !i || n !== l[i - 1]; }), o = [], i = 0, j;
    for (; i < a.length; i = j) { for (j = i + 1; j < a.length && a[j] === a[j - 1] + 1;) j++; o.push(j - i > 1 ? a[i] + '~' + a[j - 1] : a[i]); }
    return o.length ? '#' + o.join('·') : '';
  }
  function photoNames(e) { // → [{ k 항목, i 줄·치수 자리, dir 폴더, name 파일 이름(확장자 없이) }]
    if (!e.rc || !NAMES[e.member]) return [];
    var out = [], used = {}, o = e.rc.sv ? e : mates(e).filter(function (x) { return x.rc.sv; })[0], sv = o && o.rc.sv;
    function put(k, i, from, tail, spare) {
      var n = codeOf(k) + DM.equipNo(from, codeOf(k)) + (tail ? '-' + tail : '');
      if (used[n] && spare) n += '-' + spare; // 두 줄에 같은 배근 번호를 적었을 때
      used[n] = 1; out.push({ k: k, i: i, dir: DIRS[k], name: n });
    }
    NAMES[e.member].forEach(function (n, i) { var v = (e.rc.v || [])[i]; if (some(v) || some((e.rc.q || [])[i])) put('R', i, e, shots(v) || n, n); });
    if (some(e.rc.s)) put('S', 0, e, shots(e.rc.s));
    if (some(e.rc.u)) put('V', 0, e, shots(e.rc.u));
    if (!sv) return out;
    sizesOf({ member: e.member, form: e.rc.form || 0 }).forEach(function (c) { if (some((sv.D || [])[c[0]])) put('D', c[0], o, c[1]); });
    if (rcFilled(e.rc, sv, 'N')) put('N', 0, o, '');
    NOS.forEach(function (k) { if (rcFilled(e.rc, sv, k)) put(k, 0, o, shots(sv[k][0])); });
    return out;
  }

  /* ---------- 저장할 모양 ---------- */
  function stOf(e) { return { set: e.rc.set, member: e.member, name: e.rc.name, form: e.rc.form || 0, rot: e.rc.rot || 0 }; }
  // m = 편집 중인 마킹(draft) → 행에 쓸 patch
  function patchOf(m, st) {
    var e = m.e, n = NAMES[st.member].length, sn = FORMS[st.member] ? DN : SIZE[st.member].length, sv = m.sh ? m.sv : null, rc = { set: st.set, spot: m.spot, grp: !!m.grp, pk: m.pk };
    function arr(a, k) { a = (a || []).slice(0, k).map(function (x) { return String(x || '').trim(); }); while (a.length && !a[a.length - 1]) a.pop(); return a; }
    if (String(st.name || '').trim()) rc.name = String(st.name).trim();
    if (st.form) rc.form = st.form; if (st.form && st.rot) rc.rot = st.rot;
    rc.v = arr(m.v, n); rc.q = arr(m.q, n); rc.s = String(m.s || '').trim(); if (String(m.u || '').trim()) rc.u = String(m.u).trim();
    if (sv) rc.sv = { D: arr(sv.D, sn), N: arr([(sv.N || [])[0]].concat((sv.N || []).slice(1).filter(function (x) { return String(x || '').trim(); })), CARB_MAX + 1), RC: arr(sv.RC, 2), CL: arr(sv.CL, 1), CO: arr(sv.CO, 1), pk: sv.pk || [] };
    var r0 = S.equips.find(function (x) { return x.id === m.id; }); // 사진 있는 항목도 남김
    var keys = OWN.filter(function (k) { return m.pk.indexOf(k) >= 0 || rcFilled(rc, null, k) || phK(m.id, k); });
    if (rc.sv) keys = keys.concat(SHARED.filter(function (k) { return rc.sv.pk.indexOf(k) >= 0 || rcFilled(rc, rc.sv, k) || photoOn(r0, k); }));
    var others = (e.codes || []).filter(function (c) { return !keyOf(c); });
    if (!keys.length && !others.length) keys = ['R'];
    var nums = {}, old = e.nums || {}; others.forEach(function (c) { if (old[c]) nums[c] = old[c]; });
    var no = { R: rc.v.filter(some).join(','), S: rc.s, V: rc.u, RC: rc.sv && rc.sv.RC[0], CL: rc.sv && rc.sv.CL[0], CO: rc.sv && rc.sv.CO[0] };
    Object.keys(no).forEach(function (k) { var x = some(no[k]) ? DM.normNums(no[k]) : ''; if (x) nums[codeOf(k)] = x; });
    return { rc: rc, member: st.member, remark: m.remark || '', codes: keys.map(codeOf).concat(others), nums: nums };
  }
  // 새 마킹(또는 예전 행)을 철근콘크리트로: 고른 약칭에서 항목을, 예전 번호·부재에서 값을
  function start(codes, e) {
    var ks = codes.map(keyOf).filter(Boolean), nums = (e && e.nums) || {}, sv = blank(), pick = function (l) { return l.filter(function (k) { return ks.indexOf(k) >= 0; }); };
    if (!ks.length) return null;
    sv.pk = pick(SHARED); NOS.forEach(function (k) { if (nums[codeOf(k)]) sv[k] = [nums[codeOf(k)]]; });
    var member = e && SPOTS[e.member] ? e.member : '보';
    var m = { e: e || { codes: codes, nums: {} }, spot: '중앙부', grp: true, sh: true, pk: pick(OWN), v: nums[codeOf('R')] ? [nums[codeOf('R')]] : [], q: [], s: nums[codeOf('S')] || '', u: nums[codeOf('V')] || '', sv: sv, remark: (e && e.remark) || '' };
    return patchOf(m, { set: DM.uid('rs_'), member: member, name: '' });
  }
  // 행을 지우기 전에: 함께 쓰던 값을 들고 있던 마킹이 지워지면 남은 마킹에 넘긴다 (store.js removeEquips)
  function handOver(ids) {
    var out = [];
    S.equips.forEach(function (e) {
      if (ids.indexOf(e.id) < 0 || !e.rc || !e.rc.grp || !e.rc.sv) return;
      var to = mates(e).filter(function (x) { return ids.indexOf(x.id) < 0; })[0]; if (!to) return;
      var m = toDraft(to); m.sh = true; m.sv = copy(e.rc.sv); m.remark = e.remark || to.remark;
      out.push({ id: to.id, patch: patchOf(m, stOf(to)) });
    });
    return out;
  }
  function toDraft(e) { var r = copy(e.rc); return { id: e.id, e: e, spot: r.spot || '중앙부', grp: !!r.grp, sh: !!r.sv, pk: r.pk || [], v: r.v || [], q: r.q || [], s: r.s || '', u: r.u || '', sv: Object.assign(blank(), r.sv), remark: e.remark || '' }; }
  // [세부 수정]에서 고른 조사 장비를 항목에 반영한 patch
  function repick(e, codes) {
    var m = toDraft(Object.assign({}, e, { codes: codes })), ks = codes.map(keyOf);
    m.pk = OWN.filter(function (k) { return ks.indexOf(k) >= 0; }); if (m.sh) m.sv.pk = SHARED.filter(function (k) { return ks.indexOf(k) >= 0; });
    return patchOf(m, stOf(e));
  }

  /* ---------- 그림 ----------
     2026-12-17 사용자 AA.pdf(CAD) "장비 요약화면 이걸로 바꿔줘". 340×196 칸에 그림. 수치마다 data-i 묶음(0·1·2 = 배근 항목, d0… = D 안의 치수 자리) */
  function cls(m, i) { return (m === '기둥' ? ['c0', 'c2', 'c1'] : ['c0', 'c1', 'c2'])[i]; }
  function esc(v) { return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  function tx(x, y, s, an) { return '<text x="' + x + '" y="' + y + '" dy=".35em" text-anchor="' + (an || 'middle') + '">' + esc(s).replace(/^t([sfw12])$/, 't<tspan font-size="10" dy="3">$1</tspan>').replace('Landing', '<tspan font-size="12.5">Landing</tspan>') + '</text>'; }
  function ln(d, c) { return '<path class="' + (c || 'o') + '" d="' + d + '"/>'; }
  function dots(l, r) { return l.map(function (p) { return '<circle class="t" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (r || 2.6) + '"/>'; }).join(''); }
  function fit(w, n) { return Math.min(2.6, w / Math.max(1, n - 1) * 0.42); } // 개수가 많으면 점을 작게
  // 간격 p 로 a~b 를 가운데 맞춰 채움 (적은 @ 간격대로 촘촘·성글게)
  function fill(a, b, p) { var n = Math.max(1, Math.floor((b - a) / p + 1e-6)), s = (a + b - n * p) / 2, o = []; for (var i = 0; i <= n; i++) o.push(s + i * p); return o; }
  function near(l, x) { var k = 0; for (var i = 1; i < l.length - 1; i++) if (Math.abs(l[i] + l[i + 1] - 2 * x) < Math.abs(l[k] + l[k + 1] - 2 * x)) k = i; return k; } // 간격을 표시할 이웃 두 개
  function span(a, b, n) { var o = []; for (var i = 0; i < n; i++) o.push(n > 1 ? a + (b - a) * i / (n - 1) : (a + b) / 2); return o; }
  function head(x, y, u, w, l, b) { var bx = x - u * l, by = y - w * l; return '<polygon class="t" points="' + x + ',' + y + ' ' + (bx - w * b) + ',' + (by + u * b) + ' ' + (bx + w * b) + ',' + (by - u * b) + '"/>'; }
  function grp(i, c, s) { return '<g class="i ' + c + '" data-i="' + i + '">' + s + '</g>'; }
  // 치수선: 글자는 모두 수평 (2026-12-17 사용자 "수평으로 하자"). 가로면 선 위, 세로면 그림 바깥쪽 옆, 비스듬하면(계단) 끝점 바깥
  function dim(i, x1, y1, x2, y2, s) {
    if (!s) return '';
    var L = Math.hypot(x2 - x1, y2 - y1), u = (x2 - x1) / L, w = (y2 - y1) / L, mx = (x1 + x2) / 2, my = (y1 + y2) / 2, ver = Math.abs(u) < 0.01, hor = Math.abs(w) < 0.01;
    function end(x, y) { return 'M' + (x - w * 6) + ' ' + (y + u * 6) + 'L' + (x + w * 6) + ' ' + (y - u * 6); }
    return grp('d' + i, 'dm', ln('M' + x1 + ' ' + y1 + 'L' + x2 + ' ' + y2 + end(x1, y1) + end(x2, y2), 'l') + dots([[x1, y1], [x2, y2]]) +
      (hor ? tx(mx, my - 10, s) : !ver ? tx(x2 + 17, y2 - 10, s, 'start') : mx > 100 ? tx(mx + 7, my, s, 'start') : tx(mx - 7, my, s, 'end')));
  }
  function ring(p, r) { return '<circle class="l" cx="' + p[0] + '" cy="' + p[1] + '" r="' + r + '"/>'; }
  var DRAW = {
    '보': function (s) {
      var f = s.form, one = f === 1, b = 64, e = 162, o = s.n(0, 4), up = Math.max(0, s.n(1, 0) - 1), gap = Math.min(14, 88 / Math.max(1, up)); // 단 수: 아랫줄이 1단(0·-·1 은 아랫줄만), 2단부터 한 단마다 양 끝에 두 개씩 위로 (2026-12-17 사용자)
      return '<g transform="translate(0 -20)">' + ln(one ? 'M50 48H142V' + e + 'H78V76H50' : 'M50 48H170M50 76H78V' + e + 'H142V76H170') +
        (f === 2 ? ln('M50 76H78V88H50ZM142 76H170V88H142ZM52 88l10-12M62 88l10-12M144 88l10-12M154 88l10-12', 'l') : '') +
        grp(2, 'c2', '<rect class="r" x="84" y="54" width="52" height="102" rx="3"/>' + (one ? ln('M84 112L68 120', 'l') + tx(65, 122, s.v(2), 'end') : ln('M136 112L152 120', 'l') + tx(155, 122, s.v(2), 'start'))) +
        grp(0, 'c0', dots(span(88, 132, o).map(function (x) { return [x, 152]; }), fit(44, o))) + grp(1, 'c1', dots(span(1, up, up).reduce(function (a, i) { return a.concat([[88, 152 - gap * i], [132, 152 - gap * i]]); }, []), Math.min(2.6, gap * 0.42))) +
        dim(0, 78, 188, 78 + b, 188, s.d(0)) + // 폭은 보 아래 (2026-12-17 사용자)
        dim(4, 30, 48, 30, 76, s.d(4)) + dim(5, 30, 76, 30, 88, s.d(5)) + (one ? dim(1, 172, 48, 172, e, s.d(1)) : dim(1, 30, f === 2 ? 88 : 76, 30, e, s.d(1))) + '</g>';
    },
    '기둥': function (s) {
      var k = s.rot / 90, nx = s.n(0, 5), ny = s.n(1, 5), f = s.form, R = 36, W = 12, sd = k < 2 ? 1 : -1, ud = k === 2 ? -1 : 1; // sd·ud = 띠철근 글자를 빼는 쪽 (돌려도 치수·벽과 안 겹치는 쪽)
      function p(x, y) { for (var i = 0; i < k; i++) { var t = x; x = -y; y = t; } return [x + 100, y + 98]; } // 통째로 돌림 (글자는 바로 읽히게)
      function path(l) { return l.map(function (a) { return 'M' + p(a[0], a[1]).join(' ') + 'L' + p(a[2], a[3]).join(' '); }).join(''); }
      function dm(i, x1, y1, x2, y2) { var a = p(x1, y1), b = p(x2, y2); return dim(i, a[0], a[1], b[0], b[1], s.d(i)); }
      var wall = f === 1 ? [[-R, -R, -R - 18, -R], [-R, -W, -R - 18, -W], [W, R, W, R + 18], [R, R, R, R + 18]] : f === 2 ? [[-R, -R, -R - 18, -R], [-R, -W, -R - 18, -W], [R, -R, R + 18, -R], [R, -W, R + 18, -W]] : [];
      return '<rect class="o" x="64" y="62" width="72" height="72"/>' + ln(path(wall)) + grp(2, 'c1', '<rect class="r" x="69" y="67" width="62" height="62"/>' + ln('M' + (100 + 31 * sd) + ' ' + (98 + 8 * ud) + 'L' + (100 + 48 * sd) + ' ' + (98 + 17 * ud), 'l') + tx(100 + 51 * sd, 98 + 19 * ud, s.v(2), sd > 0 ? 'start' : 'end')) +
        grp(0, 'c0', dots([-27, 27].reduce(function (o, y) { return o.concat(span(-27, 27, nx).map(function (x) { return p(x, y); })); }, []), fit(54, nx))) +
        grp(1, 'c2', dots([-27, 27].reduce(function (o, x) { return o.concat(span(-27, 27, ny).slice(1, -1).map(function (y) { return p(x, y); })); }, []), fit(54, ny))) +
        dm(0, -R, 60, f === 1 ? W : R, 60) + dm(4, -60, -R, -60, -W) + (f === 1 ? dm(5, W, 60, R, 60) : '') + dm(1, -60, f ? -W : -R, -60, R); // 벽 붙은 쪽은 벽을 뺀 부분만, 벽 두께와 한 줄로 (2026-12-17 사용자)
    },
    '벽체': function (s) { // 세로 단면만 (2026-12-17 사용자가 입면 그림을 지움)
      var ph = s.p(1, 300, 0.08, 9, 56), ys = fill(48, 168, ph), k = near(ys, 132), y1 = ys[k], y2 = ys[k + 1], r = Math.min(6.5, ph * 0.42), x = 112;
      return ln('M78 42V174M118 42V174') + ln('M70 42H95l3 6l0-12l3 6H126M70 174H95l3-6l0 12l3-6H126', 'l') +
        grp(0, 'c0', ln('M88 42V174M108 42V174', 'r') + ln('M138 84H117', 'l') + head(109, 84, -1, 0, 8, 4) + tx(142, 84, s.v(0, '(V)'), 'start')) +
        grp(1, 'c1', dots(ys.map(function (y) { return [84, y]; }).concat(ys.map(function (y) { return [x, y]; })), Math.min(2.8, ph * 0.2)) + ring([x, y1], r) + ring([x, y2], r) + ln('M' + x + ' ' + (y1 + r) + 'V' + (y2 - r) + 'M' + x + ' ' + (y1 + y2) / 2 + 'H138', 'l') + tx(142, (y1 + y2) / 2, s.v(1, '(H)'), 'start')) +
        dim(0, 78, 24, 118, 24, s.d(0));
    },
    // 단면만 (2026-12-17 사용자 CAD 그림): 바깥쪽 긴 철근 @(S) = 부근, 점 @(L) = 주근 (같은 날 "슬래브 주근 부근 바꿔줘")
    '슬래브': function (s) {
      var pv = s.p(0, 200, 0.13, 9, 60), xs = fill(52, 226, pv), k = near(xs, 182), x1 = xs[k], x2 = xs[k + 1], m = (x1 + x2) / 2, r = Math.min(5, pv * 0.42);
      return ln('M44 30H234M44 66H234') + ln('M44 22V45l-5 2h10l-5 2V74M234 22V45l-5 2h10l-5 2V74', 'l') +
        grp(1, 'c1', ln('M44 34.5H234M44 61.5H234', 'r') + ln('M92 86V66', 'l') + head(92, 62, 0, -1, 7, 3.5) + tx(92, 95, s.v(1, '(S)'))) +
        grp(0, 'c0', dots(xs.map(function (x) { return [x, 38.5]; }).concat(xs.map(function (x) { return [x, 57.5]; })), Math.min(2.6, pv * 0.2)) + ring([x1, 57.5], r) + ring([x2, 57.5], r) + ln('M' + (x1 + r) + ' 57.5H' + (x2 - r) + 'M' + m + ' 57.5V86', 'l') + tx(m, 95, s.v(0, '(L)'))) +
        dim(0, 28, 30, 28, 66, s.d(0));
    },
    '계단': function (s) { // 점 = 주근, 경사를 따라 긴 철근 = 부근 (2026-12-17 사용자 "계단 주근 부근 바꼈고"). 철근이 잘 보이게 계단 두 칸만 크게 ("조금 더 키워도 돼")
      function c(x, y) { return [(x - 330) * 0.44 + 60, (y - 80) * 0.44 + 24]; } // CAD 좌표 → 그림
      function pl(l) { return 'M' + l.map(function (q) { return c(q[0], q[1]).join(' '); }).join('L'); }
      var pr = s.p(0, 150, 0.415, 24, 126), tt = fill(0, 384, pr), k = near(tt, 320), r = Math.min(8, pr * 0.19), d = Math.min(3.4, pr * 0.13); // 경사를 따라 (가로 길이로 잼)
      function at(x, y, t) { return c(x + t, y + t * 0.659); }
      function row(x, y) { return tt.map(function (t) { return at(x, y, t); }); }
      var r1 = at(523, 233, tt[k]), r2 = at(523, 233, tt[k + 1]), mid = at(523, 233, (tt[k] + tt[k + 1]) / 2), t = c(811, 295), u = c(743, 398), L = c(354, 80), M = c(354, 204), h1 = c(656, 331), w1 = c(570, 462);
      return ln(pl([[390, 80], [660, 80], [660, 195], [836, 195], [836, 311], [1011, 311], [1011, 427], [1060, 427]]) + pl([[1060, 551], [974, 551], [448, 204], [390, 204]])) +
        grp(1, 'c1', ln(pl([[545, 128], [1007, 433]]) + pl([[485, 218], [949, 524]]), 'r') + ln(pl([[584, 439], [646, 346]]), 'l') + head(h1[0], h1[1], 0.55, -0.83, 10, 5) + tx(w1[0], w1[1], s.v(1))) +
        grp(0, 'c0', dots(row(572, 158).concat(row(523, 233)), d) + ring(r1, r) + ring(r2, r) + ln('M' + r1.join(' ') + 'L' + r2.join(' ') + 'M' + mid.join(' ') + 'l-18 36', 'l') + tx(mid[0] - 22, mid[1] + 48, s.v(0))) +
        dim(0, L[0], L[1], M[0], M[1], s.d(0)) + dim(1, u[0], u[1], t[0], t[1], s.d(1));
    },
  };
  // st = 부재·모양·회전, m = 마킹, D = 치수. edit 이면 빈 칸 자리에 이름을 보임
  function svg(st, q, D, edit) {
    var m = st.member, nm = NAMES[m], lab = {}, txt = nm.map(function (_, i) { return qtyTxt(m, i, q[i]); });
    sizesOf(st).forEach(function (c) { lab[c[0]] = c[2]; });
    return '<svg viewBox="' + ({ '보': '-12 19 240 157', '기둥': st.form ? '-6 18 212 150' : '-6 36 212 132', '슬래브': '-18 8 264 100', '벽체': '4 1 257 182', '계단': '9 8 396 248' }[m] || '0 0 340 196') /* 옆 이름 없이 그림만 크게 (2026-12-17 사용자) */ + '"' + (m === '계단' ? ' class="st"' : '') + ' role="img" aria-label="' + m + ' 배근 조사">' + DRAW[m]({ form: st.form || 0, rot: (st.form && st.rot) || 0, q: txt,
      v: function (i, x) { return txt[i] ? txt[i] + (x || '') : edit ? nm[i] : '-' + (x || ''); },
      n: function (i, d) { return Math.max(d ? 1 : 0, Math.min(30, parseInt(q[i], 10) || d)); }, // 적은 개수 (없으면 기본 그림)
      p: function (i, d, k, lo, hi) { var x = parseFloat(q[i]); return Math.max(lo, Math.min(hi, (x > 0 ? x : d) * k)); }, // 적은 @ 간격 → 그림 간격
      d: function (i) { return lab[i] == null ? '' : some(D[i]) ? DM.commaNum(D[i]) : edit ? lab[i] : ''; } }) + '</svg>';
  }
  function fig(st, q, D, edit) { var b = h('div', { class: 'rb-fig' }); b.draw = function () { b.innerHTML = svg(st, q, D, edit); if (b.mark) b.mark(); }; b.draw(); return b; }
  // 모양 고르기 버튼의 작은 그림
  var ICON = { '보': ['M2 3H34M2 8H12V21H24V8H34', 'M2 3H24V21H12V8H2', 'M2 3H34M2 8H12V21H24V8H34M2 12H12M24 12H34M4 12l4-4M27 12l4-4'], '기둥': ['M11 5H25V19H11Z', 'M11 3H25V17H11ZM11 3H3M11 8H3M20 17V23M25 17V23', 'M11 5H25V19H11ZM11 5H3M11 10H3M25 5H33M25 10H33'] };

  /* ---------- 창 ---------- */
  function open(id, fresh, mode) {
    var src = S.equips.find(function (x) { return x.id === id; }); if (!src || !src.rc) return;
    /* 화면 (2026-12-17 사용자 "마킹 찍으면 이 화면이 나오게 … 항목을 클릭하면 항목마다 수정이 가능하게"):
         'view' 요약 — 찍은 직후에도 이 화면 / 'edit' + only = 요약에서 누른 항목 하나만 / 'edit' = [내용 수정] 전체 */
    // 'start' = 새 마킹의 첫 창: 부재 이름·종류·모양 → [다음] → 요약
    var first1 = mode === 'start', only = first1 || mode === 'name' ? 'name' : null, fromView = mode !== 'edit' && !first1; mode = only ? 'edit' : mode || 'view'; // 'name' = 요약에서 이름을 누른 것과 같은 창
    var st = { set: src.rc.set, member: SPOTS[src.member] ? src.member : '보', name: src.rc.name || '', form: src.rc.form || 0, rot: src.rc.rot || 0 }, color = src.color || DM.equipConf(S.project).color || DM.EQUIP_COLORS[0].hex;
    function load() { var order = SPOTS[st.member]; return S.equips.filter(function (x) { return x.rc && x.rc.set === st.set; }).map(toDraft).sort(function (a, b) { return order.indexOf(a.spot) - order.indexOf(b.spot); }); }
    var marks = load();
    var cur = marks.findIndex(function (m) { return m.id === id; }), alt = {}, altFm = {}, sh, padSync, headEl;
    function me() { return marks[cur]; }
    function group() { return marks.filter(function (m) { return m.grp; }); }
    function holdFix() { if (group().length && !group().some(function (m) { return m.sh; })) group()[0].sh = true; } // 들고 있던 행이 다른 길로 지워진 경우
    holdFix();
    function linked(m) { return m.grp && group().length > 1; }
    function holder(m) { return linked(m) ? group().filter(function (x) { return x.sh; })[0] : m.sh ? m : null; }
    function remarkOf(m) { return holder(m) || m; } // 비고도 묶음에서 하나
    function filled(m, k) { var o = holder(m); return rcFilled(m, o && o.sv, k) || photoOn(rowOf(m.id), k); }
    function patches() { return marks.map(function (m) { return { id: m.id, patch: patchOf(m, st) }; }); }
    var base = JSON.stringify(patches());
    function dirty() { return JSON.stringify(patches()) !== base; }

    /* 저장 */
    function persist() {
      var list = patches().filter(function (u) {
        var x = S.equips.find(function (r) { return r.id === u.id; });
        return x && Object.keys(u.patch).some(function (k) { return JSON.stringify(x[k]) !== JSON.stringify(u.patch[k]); });
      });
      base = JSON.stringify(patches()); fresh = false;
      var conf = DM.equipConf(S.project), miss = []; // 목록에 없던 시험을 적었으면 장비 목록에도 (예: 철근부식도)
      list.forEach(function (u) { u.patch.codes.forEach(function (c) { var k = keyOf(c); if (k && !conf.list.concat(miss).some(function (q) { return q.code === c; })) miss.push({ code: c, name: item(k).full, desc: item(k).full, checked: false }); }); });
      return (miss.length ? S.setEquipConf({ list: conf.list.concat(miss) }) : Promise.resolve()).then(function () { return S.updateEquips(list); });
    }
    function reopen(i, m) { if (!document.querySelector('.sheet-back') && S.equips.some(function (x) { return x.id === i; })) DM.openEquipEditor(i, null, null, false, m || 'edit'); }
    function away(fn) { var i = me().id; return persist().then(function () { sh.close(); return fn(i); }); } // 저장하고 창을 내린 뒤
    function save(leave) {
      leave = leave === true || sh.box.parentNode.__dmLeave;
      return away(function (i) { if (!leave) reopen(i, 'view'); return i; });
    }

    function reload() { // 저장된 값으로 다시 (한 항목 고치기를 끝내거나 취소했을 때)
      var e = rowOf(me().id); st.set = e.rc.set; st.member = SPOTS[e.member] ? e.member : '보'; st.name = e.rc.name || ''; st.form = e.rc.form || 0; st.rot = e.rc.rot || 0;
      marks = load(); cur = marks.findIndex(function (m) { return m.id === e.id; }); alt = {}; altFm = {}; give = null; holdFix(); base = JSON.stringify(patches());
    }
    function saveOne() { return sh.box.parentNode.__dmLeave ? save(true) : persist().then(function () { reload(); setMode('view'); }); }

    /* 자리 추가·연결·분리 */
    function rowOf(i) { return S.equips.find(function (x) { return x.id === i; }); }
    function toPlan(i) { // 그 마킹의 층 도면으로. 도면이 없으면 false
      var e = rowOf(i);
      return (e.floor !== S.project.activeFloor ? S.setActiveFloor(e.floor) : Promise.resolve()).then(function () {
        if (!DM.equipPlan.hasPlan()) return false;
        if (DM.activeTab() !== 'eplan') DM.go('eplan');
        return true;
      });
    }
    function back(i) { return function () { var e = rowOf(i); if (e && DM.activeTab() === 'eplan' && e.floor === S.project.activeFloor) reopen(i, 'view'); }; }
    function addSpot(sp) {
      return away(function (i) {
        function add(q) {
          var e = rowOf(i), g = mates(e), p = { floor: e.floor, codes: [codeOf('R')], color: e.color, gridCol: e.gridCol }, others = [];
          var all = S.equips.filter(function (x) { return x.rc && x.rc.set === e.rc.set; }), fix = [];
          if (!e.rc.grp) { // 떨어져 있던 마킹에서 추가하면 그 마킹과 새 묶음
            all.forEach(function (x) { if (x.rc.grp && g.indexOf(x) < 0) fix.push({ id: x.id, patch: { rc: Object.assign({}, x.rc, { grp: false }) } }); });
            fix.push({ id: i, patch: { rc: Object.assign({}, e.rc, { grp: true, sv: e.rc.sv || blank() }) } });
            var held = all.filter(function (x) { return x.rc.grp && x.rc.sv; })[0]; // 흩어지는 묶음은 값을 나눠 가짐(잃지 않게)
            if (held) fix.forEach(function (u) { if (u.id !== i && !u.patch.rc.sv) u.patch.rc.sv = copy(held.rc.sv); });
          }
          p = Object.assign(p, patchOf({ e: { codes: [], nums: {} }, spot: sp, grp: true, sh: false, pk: [], v: [], q: [], s: '', u: '' }, stOf(e)));
          if (q) { var L = DM.equipPlan.placeNew(q, OWN.map(codeOf)); Object.assign(p, L.at); others = L.others; }
          return S.addEquip(p, others.concat(fix)).then(function (n) { reopen(n.id, 'view'); });
        }
        return toPlan(i).then(function (ok) {
          if (!ok) { ui.toast('이 층에 도면이 없어 위치 없이 추가했습니다.', 3500); return add(null); }
          DM.equipPlan.pick({ label: sp, hint: st.member + (st.name ? ' ' + st.name : '') + ' ' + sp + ' 위치를 누르세요. (뒤로가기: 취소)', at: ui.guard(add), cancel: back(i) });
        });
      });
    }
    function cutAsk() { // 지금 열린 마킹 하나만 묶음에서 뗀다
      var m = me(), rest = group().filter(function (x) { return x !== m; }), names = rest.map(function (x) { return x.spot; }).join('·'), box;
      function go(both) {
        var o = holder(m), v = o.sv;
        if (m.sh) { rest[0].sh = true; rest[0].sv = v; rest[0].remark = m.remark; }
        m.sh = both; m.sv = both ? copy(v) : blank(); m.grp = false; box.remove(); redraw();
      }
      box = ask(m.spot + '를 분리할까요?', '배근·강도는 그대로 있습니다. 함께 쓰던 규격·탄산화·철근부식도·염화물·코어 채취는 어떻게 할까요?', [[names + '에만 남기기', function () { go(false); }, 'primary'], [m.spot + '에도 복사하기', function () { go(true); }]]);
    }
    function ask(t, msg, btns, onCancel) {
      var box = h('div', { class: 'rb-ask' }, h('div', { role: 'alertdialog', 'aria-label': t }, h('b', null, t), msg, btns.map(function (b) { return h('button', { type: 'button', class: 'btn ' + (b[2] || ''), onclick: b[1] }, b[0]); }),
        h('button', { type: 'button', class: 'btn ghost', onclick: function () { box.remove(); if (onCancel) onCancel(); } }, '취소')));
      sh.box.appendChild(box); return box;
    }
    function link() { // 같은 부재에서 떨어져 있던 마킹이면 바로 묶음으로, 아니면 도면에서 고르기
      var m = me(), g = group().filter(function (x) { return x !== m; });
      if (linked(m) || marks.length < 2) return pickMate();
      if (!g.length) { var f = marks.filter(function (x) { return x !== m; })[0]; f.grp = true; g = [f]; }
      join(m, g, redraw, function () { m.grp = false; redraw(); });
    }
    // m 을 묶음 g 에 넣는다. 값이 다르면 항목마다 어느 쪽을 쓸지 묻는다(말없이 지우지 않음)
    function join(m, g, done, undo) {
      var o = g.filter(function (x) { return x.sh; })[0], sv, todo = [];
      function end() {
        if (!o) { if (!m.sh) { m.sh = true; m.sv = blank(); } } else {
          if (sv) o.sv = sv;
          if (m.remark && m.remark !== o.remark) o.remark = [o.remark, m.remark].filter(Boolean).join(' / ');
          m.sh = false; m.sv = blank(); m.remark = '';
        }
        m.grp = true; done();
      }
      if (!o || !m.sh) return end();
      sv = { pk: SHARED.filter(function (k) { return o.sv.pk.indexOf(k) >= 0 || m.sv.pk.indexOf(k) >= 0; }) };
      SHARED.forEach(function (k) { var all = function (sv) { return k === 'D' ? sizeAll(sv.D, st.member, st.form) : svTxt(k, sv, st.member); }, a = all(o.sv), b = all(m.sv); sv[k] = a ? o.sv[k] : m.sv[k]; if (a && b && a !== b) todo.push([k, a, b]); });
      (function next() {
        var t = todo.shift(), box; if (!t) return end();
        function pick(x, n, txt) { return [n + ': ' + txt, function () { sv[t[0]] = x.sv[t[0]]; box.remove(); next(); }]; }
        box = ask(item(t[0]).n + ' 값이 서로 다릅니다', '연결하면 하나로 함께 씁니다. 어느 값을 쓸까요?', [pick(o, o.spot + ' (No.' + o.e.no + ')', t[1]), pick(m, m.spot + ' (No.' + m.e.no + ')', t[2])], undo || redraw);
      })();
    }
    // 이미 찍힌 다른 마킹 합치기 (2026-12-16 사용자 "합칠 수 없는 경우 넣는건 좋네 네 의견대로 하자")
    function pickMate() {
      return away(function (i) {
        return toPlan(i).then(function (ok) {
          if (!ok) { ui.toast('이 층에 도면이 없어 마킹을 고를 수 없습니다.', 3500); reopen(i, 'name'); return; }
          DM.equipPlan.pick({ label: '합치기', hint: st.member + (st.name ? ' ' + st.name : '') + ' 와 합칠 마킹을 누르세요. (뒤로가기: 취소)', cancel: back(i), mark: function (b) {
            var a = rowOf(i), no = whyNot(a, b);
            if (no) { ui.toast(no, 4500); reopen(i, 'name'); return; }
            DM.openEquipEditor(i, null, null, false, 'name'); var d = last; if (d) d.merge(b);
          } });
        });
      });
    }
    function whyNot(a, b) {
      if (a.id === b.id) return '지금 열었던 마킹입니다. 다른 마킹을 골라 주세요.';
      if (!b.rc) return 'No.' + b.no + ' 는 철근콘크리트 조사 마킹이 아니라서 합칠 수 없습니다.';
      if (a.member !== b.member) return '부재 종류가 달라 합칠 수 없습니다. (' + a.member + ' · ' + b.member + ')';
      if (a.floor !== b.floor) return '층이 달라 합칠 수 없습니다.';
      if (a.rc.set === b.rc.set) return b.rc.grp ? '이미 같은 묶음입니다.' : '';
      if (marksLeft(a) < 1) return '빈 자리가 없어 합칠 수 없습니다. (' + SPOTS[a.member].join('·') + ' 모두 있음)';
      return '';
    }
    function marksLeft(a) { return SPOTS[a.member].length - S.equips.filter(function (x) { return x.rc && x.rc.set === a.rc.set; }).length; }
    function merge(b) {
      var m = marks.filter(function (x) { return x.id === b.id; })[0], fresh2 = !m, name0 = st.name, names = [st.name, b.rc.name].filter(Boolean);
      function undo() { if (fresh2) { marks = marks.filter(function (x) { return x !== m; }); give = null; st.name = name0; } redraw(); }
      function into() { me().grp = true; join(m, group().filter(function (x) { return x !== m; }), redraw, undo); }
      if (m) { into(); return; } // 같은 부재에서 떨어져 있던 마킹
      m = toDraft(b); var other = mates(b).filter(function (x) { return x.id !== b.id; });
      function add(sp) {
        m.spot = sp; m.grp = false;
        if (other.length) { if (m.sh) give = { id: other[0].id, sv: m.sv, remark: m.remark }; m.sh = false; m.sv = blank(); m.remark = ''; } // 저쪽 묶음의 값은 저쪽에 남김
        marks.push(m); into();
      }
      function spot() {
        var free = SPOTS[st.member].filter(function (s) { return !marks.some(function (x) { return x.spot === s; }); }), box;
        if (free.indexOf(m.spot) >= 0) { add(m.spot); return; }
        box = ask('No.' + b.no + ' 는 어느 자리인가요?', m.spot + '는 이미 있습니다.', free.map(function (s) { return [s, function () { box.remove(); add(s); }]; }));
      }
      function leaveOld() {
        if (!other.length) { spot(); return; }
        var box = ask('다른 묶음의 마킹입니다', 'No.' + b.no + ' 는 No.' + other.map(function (x) { return x.no; }).join('·') + '와 묶여 있습니다. 거기서 떼어 이 묶음으로 옮길까요? 저쪽의 규격·탄산화 등은 저쪽에 남습니다.', [['옮기기', function () { box.remove(); spot(); }, 'primary']]);
      }
      if (names.length === 2 && names[0] !== names[1]) {
        var bx = ask('부재 이름이 다릅니다', names[0] + ' 와 ' + names[1] + ' 입니다. ' + names[0] + ' 로 합칠까요?', [['합치기', function () { bx.remove(); leaveOld(); }, 'primary']]);
      } else { st.name = names[0] || ''; leaveOld(); }
    }
    var give = null, patches0 = patches;
    patches = function () { // 다른 묶음에서 떼어 온 마킹이 들고 있던 값은 그쪽 마킹에 돌려준다
      var l = patches0(); if (!give) return l;
      var to = rowOf(give.id); if (!to) return l;
      var d = toDraft(to); d.sh = true; d.sv = give.sv; d.remark = give.remark || d.remark;
      return l.concat([{ id: to.id, patch: patchOf(d, stOf(to)) }]);
    };

    /* 그리기 */
    function name() { return st.member + (st.name ? ' ' + st.name : ''); }
    function badge(k) {
      var m = me(), o = holder(m), c = codeOf(k), row = OWN.indexOf(k) >= 0 ? m : o, e = row && rowOf(row.id), has = e && DM.equipShown(e).indexOf(c) >= 0;
      return h('span', { class: 'stl-bdg' + (filled(m, k) ? '' : ' off'), 'data-c': k }, c + (has ? DM.equipNo(e, c) : '')); // 번호는 저장할 때 정해짐
    }
    function label(k) { // 고치는 화면에서는 항목 이름 줄 오른쪽에 '사진 N장' + 카메라 (rcphoto.js, 2026-12-18 사용자 "본체에 넣어줘봐")
      var cam = mode === 'edit' && DM.rcPhoto && rowOf(me().id) ? DM.rcPhoto.camRow(me().id, k) : null;
      return h('div', { class: 'rb-n' + (cam ? ' rcp-rn' : '') }, badge(k), h('span', null, item(k).n), cam);
    }
    function goTo(i) { cur = i; redraw(); document.dispatchEvent(new CustomEvent('dm-editor', { detail: { back: sh.box.parentNode, kind: 'id', id: me().id } })); }
    // 이 마킹의 자리 고르기. 이름·형태 창에만 있음 (2026-12-17 사용자 "이 화면에서 중앙부 단부 선택 가능하게 하고 다른곳에서는 다 빼버려")
    function seg() {
      return h('div', { class: 'rb-seg' }, SPOTS[st.member].map(function (sp) {
        var o = marks.filter(function (m) { return m.spot === sp; })[0], on = o === me();
        return h('button', { type: 'button', class: on ? 'on' : o ? 'used' : '', 'aria-pressed': String(on), onclick: function () {
          if (on) return;
          if (o) { ui.toast(sp + '는 No.' + o.e.no + ' 마킹이 쓰고 있습니다.', 3000); return; }
          me().spot = sp; redraw();
        } }, sp);
      }));
    }
    function moreSpot() { // 같은 부재의 다른 자리를 새 마킹으로 (규격·탄산화 등은 함께 씀)
      var free = SPOTS[st.member].filter(function (s) { return !marks.some(function (m) { return m.spot === s; }); });
      if (!free.length) { ui.toast('이 부재는 모든 자리에 마킹이 있습니다.', 3000); return; }
      var box = ask('어느 자리를 추가할까요?', '도면에 마킹을 하나 더 찍습니다. 규격·탄산화·철근부식도·염화물·코어 채취는 함께 씁니다.', free.map(function (s) { return [s, ui.guard(function () { box.remove(); return addSpot(s); })]; }));
    }
    function drawHead() {
      var t = name() + ' ' + me().spot, b = sh && sh.box.querySelector('.sheet-head b');
      if (b) { b.className = mode === 'edit' ? 'stl-tt' : ''; b.textContent = mode === 'edit' ? t : '장비조사 내용'; }
      if (headEl) headEl.querySelector('b').textContent = t;
    }
    function badges() { body.querySelectorAll('[data-c]').forEach(function (b) { b.replaceWith(badge(b.getAttribute('data-c'))); }); }
    var body = h('div', { class: 'form rb' }); body.style.setProperty('--rbc', color);
    function build() {
      body.textContent = ''; body.classList.toggle('rb-sum', mode === 'view'); body.classList.toggle('rb-one', mode === 'edit' && !!only);
      headEl = h('div', { class: 'row-head stl-rh stl-dk' }, h('b')); body.appendChild(headEl);
      (mode === 'view' ? view() : edit()).forEach(function add(n) { if (Array.isArray(n)) n.forEach(add); else if (n) body.appendChild(n); });
      drawHead();
    }
    function redraw() { build(); if (padSync) padSync(); }
    // 첫 화면 = 큰 그림 하나 + 요약
    function view() {
      var m = me(), o = holder(m), sv = o && o.sv, rm = remarkOf(m).remark, other = (rowOf(m.id) || m.e).codes.filter(function (c) { return !keyOf(c); });
      function row(a, b, k) { // k = 누르면 그 항목만 고침
        return k ? h('button', { type: 'button', class: 'rb-l', title: '눌러서 수정', 'data-k': k, onclick: function () { setMode('edit', k); } }, a, h('div', { class: 'x' }, b), h('i', { class: 'go', 'aria-hidden': 'true' }, '›')) : h('div', { class: 'rb-l' }, a, h('div', { class: 'x' }, b));
      }
      var cb = carb(sv && sv.N);
      var no = NAMES[st.member].map(function (_, i) { var x = short(m.v[i]); return x ? h('b', { class: cls(st.member, i) }, x) : null; }).filter(Boolean);
      return [fig(st, m.q, (sv && sv.D) || [], false),
        h('div', { class: 'rb-h' }, h('button', { type: 'button', 'data-k': 'name', title: '눌러서 부재 이름·종류 수정', onclick: function () { setMode('edit', 'name'); } }, name(), st.name ? null : h('small', null, '이름 적기'))),
        row(label('R'), no.length ? ['번호', no] : '-', 'R'),
        row(label('S'), some(m.s) ? ['번호', h('b', { class: 'cs' }, short(m.s))] : '-', 'S'),
        row(label('V'), some(m.u) ? ['번호', h('b', { class: 'cs' }, short(m.u))] : '-', 'V'),
        SHARED.map(function (k) {
          var rg = k === 'RC' && sv && some(sv.RC[1]) ? sv.RC[1] : '', t = rg ? short(sv.RC[0]) : svTxt(k, sv, st.member, st.form), w = linked(m) ? group().length + '곳 함께' : o ? '' : '조사 안 함';
          return row(label(k), [w && !(k === 'N' && t) ? h('em', null, w) : null, t && NOS.indexOf(k) >= 0 ? '번호' : null, t ? h('b', { class: 'cs' }, t) : rg ? null : '-', rg ? h('b', { class: 'rb-g g' + rg, title: '상태평가: ' + RUST[GRADE.indexOf(rg)] }, rg) : null, k === 'N' && cb.g ? [h('b', { class: 'rb-g g' + cb.g, title: '탄산화 등급' }, cb.g), leftTxt(cb) ? h('em', null, '잔존수명 ' + leftTxt(cb)) : null] : null], k); // 탄산화는 길어서 값이 있으면 'N곳 함께' 생략
        }),
        other.length ? row(h('div', { class: 'rm' }, '함께 조사'), other.map(function (c) { return c + (m.e.nums && m.e.nums[c] ? ' ' + m.e.nums[c] : ''); }).join(' · ')) : null,
        row(h('div', { class: 'rm' }, '비고'), rm || '-', 'memo'),
        DM.rcPhoto && rowOf(m.id) ? DM.rcPhoto.block(m.id) : null]; // 맨 아래 항목별 사진 장수 → 앨범
    }
    // 이 항목의 다음 조사 번호 = 프로젝트 전체에서 가장 큰 번호 + 1 (적는 중인 값 포함)
    function nextNo(k) {
      var mx = 0, c = codeOf(k);
      function see(s) { DM.parseNums(s).forEach(function (n) { if (n > mx) mx = n; }); }
      S.equips.forEach(function (x) { if (!marks.some(function (m) { return m.id === x.id; })) see((x.nums || {})[c]); });
      marks.forEach(function (m) { if (k === 'R') see(m.v.join(',')); else if (k === 'S') see(m.s); else if (k === 'V') see(m.u); else if (m.sh) see(m.sv[k][0]); });
      return mx + 1;
    }
    function edit() {
      var m = me(), o = holder(m), sv = o && o.sv, it = NAMES[st.member], f = fig(st, m.q, (sv && sv.D) || [], true), hot = null, plus = [f], pic = f;
      f.mark = function () { f.classList.toggle('sel', hot != null); if (hot != null) f.querySelectorAll('g.i').forEach(function (g) { g.classList.toggle('on', g.getAttribute('data-i') === hot); }); };
      function changed() { plus.forEach(function (p) { p.draw(); }); badges(); }
      function hl(x, key) { // 적는 칸에 해당하는 철근·치수선만 진하게
        x.addEventListener('focus', function () { hot = String(key); f.mark(); });
        x.addEventListener('blur', function () { hot = null; f.mark(); });
      }
      // 확인 키는 조사 항목 안에서만 다음 칸으로, 마지막 칸이면 키패드를 닫음 (2026-12-17 사용자 "조사단위별로 끊어줘")
      function val(get, set, aria, next) { // 수치 칸 (세 자리 쉼표)
        var x = DM.numInput(h('input', { class: 'inp', type: 'text', autocomplete: 'off', value: get() || '', placeholder: '0', 'aria-label': aria }), { pad: true, last: !next, next: next, onValue: function () { set(x.value.replace(/,/g, '').trim()); changed(); } });
        return x;
      }
      function noBox(k, get, set, aria, next) { // 번호 칸 + [+다음 번호]. 여러 개는 · (키패드의 . 도 ·), 기기 키보드로 '3~5' 도 됨
        var x = h('input', { class: 'inp', type: 'text', inputmode: 'none', autocomplete: 'off', 'data-pad': next ? 'next' : 'last', enterkeyhint: next ? 'next' : 'done', value: get() || '', 'aria-label': aria,
          oninput: function () { var p = x.selectionStart; if (x.value.indexOf('.') >= 0) { x.value = x.value.replace(/^0\./, '').replace(/\./g, '·'); try { x.setSelectionRange(p, p); } catch (e) { /* 무시 */ } } set(x.value.trim()); changed(); },
          onkeydown: function (ev) { if (ev.key !== 'Enter') return; ev.preventDefault(); var n = next && next(); if (n) n.focus(); else x.blur(); } });
        var b = h('button', { type: 'button', class: 'btn small', title: '다음 번호 넣기', 'aria-label': aria + ' 다음 번호 넣기', onmousedown: function (ev) { ev.preventDefault(); }, onclick: function () { x.value = (some(get()) ? get() + '·' : '') + nextNo(k); set(x.value); changed(); } });
        b.draw = function () { b.textContent = '+' + nextNo(k); }; b.draw(); plus.push(b);
        return [x, b];
      }
      function put(a, k) { return function (x) { a[k] = x; for (var j = 0; j < k; j++) a[j] = a[j] || ''; }; }
      function getter(a, k) { return function () { return a[k]; }; }
      function carbEdit(sv) { // 피복두께 1칸 + 탄산화 깊이 1점부터, [+] 로 한 점씩
        var N = sv.N, grid = w('rb-d rb-c'), res = w('rb-cr'), ci;
        function unit(x) { return w('rb-u mm', [x, h('i', null, 'mm')]); }
        function mini(t, aria, fn) { return h('button', { type: 'button', class: 'btn small', title: aria, 'aria-label': aria, onmousedown: function (ev) { ev.preventDefault(); }, onclick: fn }, t); }
        function draw(at) {
          var n = Math.max(1, N.length - 1), last = n;
          ci = []; grid.textContent = '';
          for (var i = 0; i <= n; i++) (function (i) { ci[i] = val(getter(N, i), put(N, i), (i ? '탄산화 깊이' + (i > 1 ? ' ' + i + '점' : '') : '피복두께') + ' mm', i < last ? function () { return ci[i + 1]; } : null); })(i);
          [w('hd', '피복두께'), w('hd', n > 1 ? '탄산화 깊이 (' + n + '점)' : '탄산화 깊이'), h('i'), unit(ci[0]), unit(ci[1]),
            n < CARB_MAX ? mini('+', '탄산화 깊이 한 점 추가', function () { while (N.length < 2) N.push(''); N.push(''); draw(N.length - 1); changed(); }) : h('i')].forEach(function (x) { grid.appendChild(x); });
          for (i = 2; i <= n; i++) (function (i) { [w('hd pt', i + '점'), unit(ci[i]), mini('×', i + '점 빼기', function () { N.splice(i, 1); draw(); changed(); })].forEach(function (x) { grid.appendChild(x); }); })(i);
          if (at) ci[at].focus();
        }
        function result() {
          var c = carb(N);
          res.textContent = '';
          function row(a, b) { res.appendChild(h('div', { class: 'r' }, h('span', null, a), h('b', null, b))); }
          if (c.n > 1) row('탄산화 깊이 평균', fix(c.avg, 1) + ' mm');
          row('깊이 ÷ 피복두께', c.g ? fix(c.ratio * 100, 1) + '%' : '-');
          row('등급 (점수)', c.g ? c.g + ' (' + c.pt + '점)' : '-');
          row('탄산화 속도계수', c.A != null ? fix(c.A, 2) + ' mm/√년' : '-');
          row('예상 수명', c.life != null ? fix(c.life, 1) + '년' : '-');
          row('잔존수명', leftTxt(c) || '-');
          var msg = c.t == null ? '수량선정 탭에 준공년도와 현장조사일을 적으면 수명이 계산됩니다.' : c.t < 1 ? '재령이 1년이 안 되어 수명은 계산하지 않습니다.' : '재령 ' + c.t + '년으로 계산했습니다.';
          if (c.g === 'e') msg = '탄산화가 철근까지 들어갔습니다. 철근부식도 e이면 중대한 결함입니다. ' + msg;
          res.appendChild(h('p', null, msg));
        }
        draw(); result(); plus.push({ draw: result });
        return [grid, res];
      }
      function rustEdit(a) { // 상태평가: 작은 칸 a~e + 큰 칸 부식상태. 어느 칸을 눌러도 목록이 열리고, 고른 줄을 다시 누르면 지움
        var box = w('rb-rs'), open = false;
        function draw() {
          var g = some(a[1]) ? a[1] : '', i = GRADE.indexOf(g);
          function tog() { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); open = !open; draw(); if (open) box.lastChild.scrollIntoView({ block: 'nearest' }); }
          box.textContent = '';
          box.appendChild(w('rb-rr', [w('hd', '상태평가'),
            h('button', { type: 'button', class: 'g' + (g ? ' rb-g g' + g : ''), 'aria-label': '상태평가 ' + (g || '안 고름'), 'aria-expanded': String(open), onclick: tog }, g || '-'),
            h('button', { type: 'button', class: 't' + (g ? '' : ' no'), 'aria-label': '부식상태 고르기', 'aria-expanded': String(open), onclick: tog }, h('span', null, g ? RUST[i] : '부식상태 선택'), h('i', { 'aria-hidden': 'true' }, open ? '▲' : '▼'))]));
          if (open) box.appendChild(h('div', { class: 'rb-rl', role: 'listbox', 'aria-label': '부식상태' }, RUST.map(function (t, j) {
            var k = GRADE[j];
            return h('button', { type: 'button', role: 'option', class: k === g ? 'on' : '', 'aria-selected': String(k === g), onclick: function () { a[0] = a[0] || ''; a[1] = k === g ? '' : k; open = false; draw(); changed(); } }, h('b', { class: 'rb-g g' + k }, k), h('span', null, t));
          })));
          else if (g === 'e') box.appendChild(h('p', null, '누수를 동반하면 중대한 결함입니다.'));
        }
        draw(); return box;
      }
      var nm = h('input', { class: 'inp', type: 'text', inputmode: 'none', autocomplete: 'off', value: st.name, placeholder: '부재 이름', 'aria-label': '부재 이름', oninput: function () { st.name = nm.value; drawHead(); } });
      var qi = [], ni = [];
      it.forEach(function (t, i) {
        qi[i] = val(getter(m.q, i), put(m.q, i), t + ' 수치', function () { return ni[i][0]; });
        ni[i] = noBox('R', getter(m.v, i), put(m.v, i), t + ' 배근 번호', i < it.length - 1 ? function () { return qi[i + 1]; } : null);
        hl(qi[i], i); hl(ni[i][0], i);
      });
      function w(c, kids) { return h('div', { class: c }, kids); }
      // 모양 고르기(보·기둥)와 회전 (2026-12-17 사용자 "회전 버튼은 수정 창 안에서만 … 통째로 돌아가서 도면의 부재 방향에 맞게")
      var forms = FORMS[st.member] && w('rb-fm', FORMS[st.member].map(function (n, i) {
        var b = h('button', { type: 'button', class: i === st.form ? 'on' : '', 'aria-pressed': String(i === st.form), onclick: function () { if (i === st.form) return; st.form = i; redraw(); } }), s = h('i'); s.innerHTML = '<svg viewBox="0 0 36 24" aria-hidden="true"><path d="' + ICON[st.member][i] + '"/></svg>'; b.appendChild(s); b.appendChild(h('span', null, n)); return b;
      }));
      // 슬래브 안에 계단: 슬래브를 고르면 보·기둥 모양처럼 '슬래브 / 계단' 을 고름 (2026-12-18 사용자 "슬래브 안에 계단을 포함시키고 … 슬래브인지 계단인지 고를 수 있게")
      if (st.member === '슬래브' || st.member === '계단') forms = w('rb-fm two', [['슬래브', 'M5 8H31M5 16H31M5 5V11l-1.5 1h3l-1.5 1V19M31 5V11l-1.5 1h3l-1.5 1V19'], ['계단', 'M0.5 1H15V6.4H21.5V11.8H28V17.2H35.5M35.5 23H27.8L8.3 6.8H0.5']] /* 위 큰 그림의 테두리를 줄인 것 (2026-12-18 사용자 "미리보기 화면에 뜨는 것처럼 깔끔하게") */.map(function (x) {
        var on = x[0] === st.member, b = h('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), onclick: function () { setMember(x[0]); } }), s = h('i'); s.innerHTML = '<svg viewBox="0 0 36 24" aria-hidden="true"><path d="' + x[1] + '"/></svg>'; b.appendChild(s); b.appendChild(h('span', null, x[0])); return b;
      }));
      function turn(d, t) { var b = h('button', { type: 'button', title: t, 'aria-label': t, onmousedown: function (ev) { ev.preventDefault(); }, onclick: function () { st.rot = (st.rot + d + 360) % 360; f.draw(); } }); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><g' + (d > 0 ? ' transform="matrix(-1 0 0 1 24 0)"' : '') + '><path d="M18.5 12a6.5 6.5 0 1 0-11 4.7"/><polygon points="10.5,19.5 4.2,18.4 8.6,13.6"/></g></svg>'; return b; }
      if (st.member === '기둥' && st.form) pic = w( /* 벽 없는 사각 기둥은 돌릴 필요 없음 (2026-12-17 사용자) */ 'rb-tw', [f, w('rb-tn', [turn(-90, '왼쪽으로 90° 회전'), turn(90, '오른쪽으로 90° 회전')])]);
      var out = { name: [w('rb-m', [nm, ['보', '기둥', '슬래브', '벽체'].map(function (x) { var on = x === st.member || (x === '슬래브' && st.member === '계단'); return h('button', { type: 'button', class: on ? 'on' : '', 'aria-pressed': String(on), onclick: function () { if (!on) setMember(x); } }, x); })]), only ? w('rb-sg', seg()) : null, forms,
        only && !first1 ? w('rb-seg rb-lk', [h('button', { type: 'button', class: 'cut', onclick: moreSpot }, '다른 자리 추가'), h('button', { type: 'button', class: 'cut', title: '이미 찍은 마킹과 합쳐 규격·탄산화 등을 함께 씁니다', onclick: ui.guard(link) }, '연결'), linked(m) ? h('button', { type: 'button', class: 'cut', onclick: cutAsk }, '분리') : null]) : null],
        R: [label('R'),
        w('rb-a nm', [h('i'), w('hd', '수치'), w('hd', '배근 번호')]),
        it.map(function (t, i) { var u = UNIT[st.member][i]; return h('div', { class: 'rb-a nm ' + cls(st.member, i) }, h('b', null, t), w('rb-u ' + (u === '@' ? 'at' : 'ea'), [qi[i], h('i', null, u)]), ni[i]); })],
        S: [label('S'), w('rb-a', [h('i'), w('hd', '강도 번호'), noBox('S', function () { return m.s; }, function (x) { m.s = x; }, '반발경도 번호')])],
        V: [label('V'), w('rb-a', [h('i'), w('hd', '초음파 번호'), noBox('V', function () { return m.u; }, function (x) { m.u = x; }, '초음파 번호')])] };
      if (!sv) out[only && SHARED.indexOf(only) >= 0 ? only : 'D'] = [h('button', { type: 'button', class: 'rb-s', onclick: function () { m.sh = true; m.sv = blank(); redraw(); } }, '규격 · 탄산화 · 철근부식도 · 염화물 · 코어 채취 : 이 자리는 조사 안 함', h('b', null, '눌러서 따로 적기'))];
      else {
        var D = sv.D, ch = sizesOf(st), boxes = {}, two = extraOf(st).length || st.member === '계단'; // two = 이름을 칸 위에
        var cells = ch.map(function (c, at) { // [D 안의 자리, 이름]. 확인 키는 차례로
          var x = val(getter(D, c[0]), put(D, c[0]), '규격 ' + c[1], at < ch.length - 1 ? function () { return boxes[ch[at + 1][0]]; } : null); hl(x, 'd' + c[0]); boxes[c[0]] = x;
          return two ? w('', [w('hd', /^t[sfw12]$/.test(c[1]) ? ['t', h('sub', { class: 'stl-sub' }, c[1][1])] : c[1]), x]) : w('rb-u' + (c[1].length > 1 ? ' w' : ''), [h('i', null, c[1]), x]);
        });
        out.D = [label('D'), w('rb-d', cells.slice(0, 2)), ch.length > 2 ? w('rb-d', cells.slice(2)) : null];
        out.N = [label('N')].concat(carbEdit(sv));
        NOS.forEach(function (k) { var n = item(k).n; out[k] = [label(k), w('rb-a no', [w('hd', n.replace('철근부식도', '부식도').replace('코어 채취', '코어') + ' 번호'), noBox(k, getter(sv[k], 0), put(sv[k], 0), n + ' 번호')])]; });
        out.RC.push(rustEdit(sv.RC));
      }
      var ro = remarkOf(m), rm = h('input', { class: 'inp', type: 'text', value: ro.remark, 'aria-label': '비고', oninput: function () { ro.remark = rm.value; } });
      out.memo = [w('rb-r', ['비고', rm])];
      if (sh) DM.steel.namePad(sh.box, nm); else first = nm;
      return (only === 'N' || only === 'name' ? [] : [pic]) /* 이름·형태 창은 그림 없음 (2026-12-17 사용자 "화면이 왔다갔다 하는게 불편하네") */.concat(only ? out[only] : ['name', 'R', 'S', 'V'].concat(SHARED, 'memo').map(function (k) { return out[k] || []; }));
    }
    var first = null;
    function setMember(x) { // 부재마다 칸이 다르므로 적던 값은 부재별로 기억해 둠(다시 누르면 돌아옴)
      if (x === st.member) return;
      if (marks.length === 1 && SPOTS[x].indexOf(me().spot) < 0) me().spot = '단부'; // 보의 외단부·내단부 → 단부
      var bad = marks.filter(function (m) { return SPOTS[x].indexOf(m.spot) < 0; }).map(function (m) { return m.spot; });
      if (bad.length) { ui.toast(x + '에는 ' + bad.join('·') + ' 자리가 없습니다. 그 마킹을 먼저 지우거나 자리를 바꿔 주세요.', 4500); return; }
      alt[st.member] = marks.map(function (m) { return { m: m, v: m.v, q: m.q, D: m.sv.D }; });
      altFm[st.member] = [st.form, st.rot]; st.form = (altFm[x] || [0])[0]; st.rot = (altFm[x] || [0, 0])[1];
      var was = alt[x] || []; st.member = x;
      marks.forEach(function (m) { var a = was.filter(function (y) { return y.m === m; })[0]; m.v = a ? a.v : []; m.q = a ? a.q : []; m.sv.D = a ? a.D : []; });
      redraw();
    }

    /* 아래 버튼 */
    var inPlan = DM.activeTab && DM.activeTab() === 'eplan';
    function placed() { var e = rowOf(me().id); return !!e && typeof e.x === 'number'; }
    function foot() {
      if (mode === 'view') return [h('button', { class: 'btn', onclick: ui.guard(function () { var i = me().id, p = placed(); sh.close(); return inPlan ? DM.showEquip(i, 'esheet') : DM.showEquip(i, 'eplan', { place: !p }); }) }, inPlan ? '장비조사표에서 보기' : placed() ? '위치도에서 보기' : '위치도에서 위치 지정'),
        h('button', { class: 'btn primary grow', onclick: function () { setMode('edit'); } }, '내용 수정')];
      if (first1) return [h('button', { class: 'btn primary grow', onclick: ui.guard(saveOne) }, '다음')];
      if (only) return [h('button', { class: 'btn', onclick: function () { reload(); setMode('view'); } }, '취소'), h('button', { class: 'btn primary grow', onclick: ui.guard(saveOne) }, '확인')];
      return [h('button', { class: 'btn danger', onclick: ui.guard(del) }, '삭제'),
        h('button', { class: 'btn', onclick: ui.guard(function () { return away(function (i) { DM.openEquipEditor(i, null, null, false, 'detail'); }); }) }, '세부 수정'),
        h('button', { class: 'btn primary grow', onclick: ui.guard(function () { return save(); }) }, '저장')];
    }
    function del() {
      var m = me(), n = marks.length > 1;
      return ui.confirm((n ? name() + ' ' + m.spot + ' 마킹만 삭제할까요?' + (linked(m) ? ' 함께 쓰던 값은 남은 마킹에 남습니다.' : '') : '이 장비조사 행을 삭제할까요? (위치도 마킹도 함께 삭제)') + ' 실행 취소 가능', '삭제', true).then(function (ok) {
        if (!ok) return;
        return (n && dirty() ? persist() : Promise.resolve()).then(function () { sh.close(); return S.removeEquips([m.id]); });
      });
    }
    function setMode(x, k) {
      first1 = false; mode = x; only = (x === 'edit' && k) || null; if (x === 'view') fromView = true;
      if (document.activeElement && sh.box.contains(document.activeElement)) document.activeElement.blur();
      redraw();
      var ft = sh.box.querySelector('.sheet-foot'); ft.textContent = ''; foot().forEach(function (b) { ft.appendChild(b); });
      sh.box.querySelector('.sheet-body').scrollTop = 0;
      document.dispatchEvent(new CustomEvent('dm-editor', { detail: { back: sh.box.parentNode, kind: 'mode' } }));
      var i1 = only && body.querySelector('input'); if (i1) i1.focus(); // 바로 적게
    }
    build();
    sh = ui.sheet('장비조사 내용', body, foot(), fresh ? function () {
      if (!fresh) return;
      ui.confirm('방금 찍은 장비 마킹 No.' + src.no + ' 를 지울까요? [취소]를 누르면 고른 장비로 마킹만 남습니다.', '지우기', true).then(function (ok) { if (ok) return S.removeEquips([id]); });
    } : null, { side: true });
    padSync = ui.keypad(sh.box); if (first) DM.steel.namePad(sh.box, first); drawHead();
    if (DM.rcPhoto) DM.rcPhoto.phoneTarget(function () { return me().id; }, sh.box); // 카메라 폰: 이 마킹의 항목 (함께 묶은 마킹으로 옮기면 그 마킹)
    last = { merge: merge };
    // skin.js: 저장 확인·뒤로가기·마킹 강조용
    sh.box.parentNode.__dm = { own: true, mode: function () { return mode; }, setMode: setMode, dirty: dirty, canBack: function () { return fromView && mode !== 'view'; },
      mates: function () { return linked(me()) ? group().map(function (m) { return m.id; }) : []; },
      goTo: function (i) { var k = marks.findIndex(function (m) { return m.id === i; }); if (k >= 0) goTo(k); return k >= 0; } };
  }
  var last = null;

  // 철근콘크리트 조사 항목 전부의 [약칭, 이름] (장비조사표 칸용, 2026-12-18 사용자 "여기 나머지 장비도 다 추가해서 보여줘")
  function allCols() { return ITEMS.map(function (i) { return [codeOf(i.k), i.full]; }); }
  DM.rebar = { open: open, start: start, handOver: handOver, repick: repick, codeOf: codeOf, keyOf: keyOf, carb: carb, photoNames: photoNames, allCols: allCols, isOwn: function (k) { return OWN.indexOf(k) >= 0; }, mates: mates };
})(window.DM = window.DM || {});
