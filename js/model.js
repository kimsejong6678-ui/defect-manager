/* 데이터 모델: PC v12 결함표(17컬럼)와 1:1 대응. 순수 로직만 있고 DOM/DB 의존 없음. */
(function (DM) {
  'use strict';
  DM.VERSION = '18.52.0';
  DM.uid = function (p) { return (p || '') + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  // PC app.py COLUMNS / COL_WIDTHS 와 동일한 순서·이름
  DM.COLUMNS = [
    { key: 'floor', label: '층', w: 56 }, { key: 'location', label: '위치', w: 54 },
    { key: 'no', label: 'No', w: 44 }, { key: 'origNo', label: '기존 No', w: 58 },
    { key: 'gridCol', label: '열번호', w: 96 }, { key: 'member', label: '부재', w: 84 },
    { key: 'typeShape', label: '유형 및 형상', w: 165 }, { key: 'width', label: '폭(너비)', w: 66 },
    { key: 'length', label: '길이', w: 70 }, { key: 'qty', label: '수량', w: 46 },
    { key: 'progress', label: '진행상황', w: 64 }, { key: 'leak', label: '누수여부', w: 72 },
    { key: 'cause', label: '발생원인', w: 150 }, { key: 'photoNo', label: '사진번호', w: 56 },
    { key: 'remark', label: '비고', w: 74 }, { key: 'fileName', label: '파일명', w: 70 },
    { key: 'folderName', label: '폴더명', w: 70 },
  ];

  // 선택지 (v17 모바일 + PC 기본값)
  /* 결함 입력 규칙 (18.28.0, 앱반영_명세_결함입력.md): 위치 → 부재 → (비구조요소면) 구분 → 기본 결함 → 추가 결함.
     typeVer 2 인 행만 새 규칙으로 글자를 만든다. 예전 행(typeVer 없음)은 예전 글자 그대로 (편집창을 열면 migrateType 으로 옮김).
     여러 개 고른 추가 결함은 defectSub 에 '|' 로 이어 저장. '+입력' = 직접 입력(글자는 customType/customSub/customCrack). */
  DM.TYPE_VER = 2;
  DM.LOCATIONS = ['-', '천장'];
  DM.MEMBERS = ['슬래브', '큰보', '작은보', '드롭패널', '철골보', '벽체', '기둥', '비구조요소'];
  // 두 칸씩 줄: 천장 = 슬래브 비구조 / 큰보 작은보 / 드롭패널 철골보(2026-12-11 사용자), - = 벽체 비구조 / 기둥 (2026-12-09 사용자)
  DM.MEMBERS_BY_LOC = { '천장': ['슬래브', '비구조요소', '큰보', '작은보', '드롭패널', '철골보'], '-': ['벽체', '비구조요소', '기둥'] };
  DM.NS_BY_LOC = { '천장': ['마감재', '+입력'], '-': ['조적벽체', '바닥', '벽체', '파라펫', '난간', '마감재', '이질접합부 이격', '+입력'] };
  DM.NONSTRUCT_SUBS = DM.NS_BY_LOC['-'];
  DM.PROGRESS = ['-', '신규', '보수', '재균열', '진행성', '삭제', '조사불가'];
  DM.LEAK = ['-', '흔적있음', '진행중'];
  DM.DEFAULT_CAUSE = '건조수축에 의한 노후화';
  // 발생원인 목록 (같은 순위 = 같은 묶음, 묶음 안은 빈도순 — 결함_종류_정리.xlsx 시트 5)
  DM.CAUSE_RANKS = [
    { label: '기본값', list: ['건조수축에 의한 노후화'] },
    { label: '2순위', list: ['외부 우수유입', '외부 수분유입'] },
    { label: '3순위', list: ['외기에 노출 및 노후화', '외기 노출 및 환경 변화'] },
    { label: '4순위', list: ['온·습도변화', '결로현상 및 습기', '외력에 의한 파손'] },
    { label: '5순위', list: ['초기 타설불량'] },
  ];
  DM.CAUSES = DM.CAUSE_RANKS.reduce(function (a, r) { return a.concat(r.list); }, []);
  var BASE_STRUCT = ['균열', '누수흔적', '콘크리트', '철근노출', '+입력']; // 균열 누수흔적 / 콘크리트 철근노출 / 직접 입력 (2026-12-09 사용자, 천장·- 같음)
  var BASE_STEEL = ['부식', '접합부 고정상태 불량', '누수흔적', '+입력']; // 철골보: 균열·콘크리트·철근노출 없음 (2026-12-11 사용자)
  var BASE_BY_NS = { '조적벽체': ['균열', '마감재', '누수흔적', '+입력'], '바닥': ['균열', '마감재', '물고임', '타일', '방수층 들뜸', '+입력'],
    '벽체': ['마감재', '타일', '+입력'], '파라펫': ['균열', '누수흔적', '+입력'], '마감재': ['마감재', '+입력'] };
  var FIXED_BASE = { '난간': '난간', '이질접합부 이격': '이질접합부 이격', '+입력': '+입력' }; // 기본 결함 화면 없음
  DM.CRACK_DIRS = ['수직', '수평', '경사'];
  DM.CRACK_SUBS = ['-', '수직', '수평', '경사', '망상', '층간', '개구부', '휨', '+입력'];
  var SUB_BY_BASE = { '균열': DM.CRACK_SUBS,
    '마감재': ['균열', '누수흔적', '박리', '박락', '탈락', '파손', '이격', '들뜸', '고정불량', '+입력'],
    '콘크리트': ['재료 분리', '박리', '박락', '철근노출', '+입력'], '누수흔적': ['-', '백태', '+입력'],
    '타일': ['파손', '들뜸', '균열', '+입력'], '난간': ['부식', '파손', '+입력'] };
  DM.optLabel = function (o) { return o === '+입력' ? '직접 입력' : o; };
  // 특이결함 = 녹음이나 메모가 있는 결함 (체크박스 없음, 2026-12-09 사용자). d.memo 는 비고와 다른 현장 메모
  DM.isSpecial = function (d) { return !!(d && (((d.audioIds || []).length) || String(d.memo || '').trim())); };
  DM.splitSub = function (s) { return String(s || '').split('|').filter(function (x) { return x && x !== '없음'; }); };
  DM.isNS = function (d) { return d.member === '비구조요소'; };
  DM.memberOptions = function (loc) { return DM.MEMBERS_BY_LOC[loc === '천장' ? '천장' : '-']; };
  DM.nsOptions = function (loc) { return DM.NS_BY_LOC[loc === '천장' ? '천장' : '-']; };
  DM.fixedBase = function (d) { return DM.isNS(d) ? (FIXED_BASE[d.nonStructSub] || null) : null; };
  DM.baseOptions = function (d) {
    if (DM.isNS(d)) return BASE_BY_NS[d.nonStructSub] || ['균열', '마감재', '누수흔적', '+입력'];
    if (d.member === '철골보') return BASE_STEEL;
    return d.member === '드롭패널' ? ['균열', '누수흔적', '+입력'] : BASE_STRUCT;
  };
  // 추가 결함 선택지 (없으면 null). 천장 마감재의 균열 = '균열'·'망상 균열' 두 버튼
  DM.subOptions = function (d) {
    var o = SUB_BY_BASE[d.defectType];
    if (!o) return null;
    if (d.defectType === '마감재' && d.location === '천장') o = ['균열', '망상 균열'].concat(o.slice(1));
    return o;
  };
  // 고르는 방식: crack(수직·수평·경사만 함께, 나머지는 하나만) · multi(여러 개) · one(하나만)
  DM.subMode = function (base) { return base === '균열' ? 'crack' : base === '누수흔적' ? 'one' : 'multi'; };
  DM.toggleSub = function (mode, list, o) {
    list = list.slice(); var at = list.indexOf(o);
    if (mode === 'one') return at >= 0 ? [] : [o];
    if (mode === 'crack' && DM.CRACK_DIRS.indexOf(o) < 0) return at >= 0 ? [] : [o];
    if (mode === 'crack') list = list.filter(function (x) { return DM.CRACK_DIRS.indexOf(x) >= 0; });
    if (at >= 0) list.splice(list.indexOf(o), 1); else list.push(o);
    return list;
  };
  function trimS(s) { return String(s || '').trim(); }
  DM.joinAnd = function (a) { return a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' 및 ' + a[a.length - 1]; };
  // 균열 글자: 수직, 수평 균열 / 망상 균열 / '-' = 균열 / 직접 입력은 친 그대로
  /* 현장 전용 항목 (project.settings.customItems = { 화면 키: ['글자', …] }).
     화면 키: 'member' 부재(친 글자를 d.member 에 그대로) / 'ns' 구분 / 'base' 기본 결함 / 'sub:<기본 결함>' 추가 결함 (마감재의 균열 모양 = 'sub:균열').
     구분·기본 결함 화면에서 고르면 '+입력' + 글자(여러 개면 "A, B 및 C"), 추가 결함 화면에서는 그 글자가 defectSub 항목. */
  DM.customKey = function (screen, d) { return screen === 'sub' ? 'sub:' + (d.defectType || '') : screen === 'crack' ? 'sub:균열' : screen; };
  DM.customList = function (items, key) { return ((items || {})[key] || []).slice(); };
  // 선택지 끝(직접 입력 앞)에 현장 전용 항목을 넣는다
  DM.withCustom = function (opts, extra) {
    if (!opts || !extra || !extra.length) return opts;
    var at = opts.indexOf('+입력'), add = extra.filter(function (x) { return opts.indexOf(x) < 0; });
    return at < 0 ? opts.concat(add) : opts.slice(0, at).concat(add, opts.slice(at));
  };
  function knownSub(base, x) { var o = SUB_BY_BASE[base] || []; return o.indexOf(x) >= 0 || x === '망상 균열'; }
  DM.crackText = function (list, custom) {
    if (list.indexOf('+입력') >= 0) return trimS(custom) || '균열';
    var own = list.filter(function (x) { return DM.CRACK_SUBS.indexOf(x) < 0; });
    if (own.length) return own[0]; // 현장 전용 항목: 친 그대로
    var dirs = DM.CRACK_DIRS.filter(function (x) { return list.indexOf(x) >= 0; });
    if (dirs.length) return dirs.join(', ') + ' 균열';
    var ex = list.filter(function (x) { return x !== '-'; })[0];
    return ex ? ex + ' 균열' : '균열';
  };
  DM.combineV2 = function (d) {
    var ns = DM.isNS(d) ? trimS(d.nonStructSub) : '', base = d.defectType || '';
    if (ns === '+입력') return trimS(d.customType) || '직접입력';
    var subs = DM.splitSub(d.defectSub), cs = trimS(d.customSub), core;
    if (base === '+입력') core = trimS(d.customType) || '직접입력';
    else if (base === '균열') core = DM.crackText(subs, cs);
    else if (base === '누수흔적') {
      var lk = subs.map(function (x) { return x === '+입력' ? cs : x; }).filter(function (x) { return x && x !== '-'; });
      core = '누수흔적' + (lk.length ? ' 및 ' + DM.joinAnd(lk) : '');
    }
    else if (base === '마감재') {
      var it = [], leak = false, pb = false;
      subs.forEach(function (x) {
        if (x === '누수흔적') leak = true;
        else if (x === '박리' || x === '박락') { if (!pb) { pb = true; it.push(subs.indexOf('박리') >= 0 && subs.indexOf('박락') >= 0 ? '박리·박락' : x); } }
        else if (x === '균열' && d.location !== '천장') it.push(DM.crackText(DM.splitSub(d.crackSub), d.customCrack));
        else if (x === '+입력') { if (cs) it.push(cs); }
        else it.push(x);
      });
      var s = it.join(', ');
      if (leak) s = s ? s + ' 및 누수흔적' : '누수흔적';
      core = '마감재' + (s ? ' ' + s : '');
    } else if (base === '콘크리트') {
      var a = [], hb = subs.indexOf('박리') >= 0, hk = subs.indexOf('박락') >= 0;
      if (hb || hk) a.push(hb && hk ? '박리·박락' : hb ? '박리' : '박락');
      ['재료 분리', '철근노출'].forEach(function (x) { if (subs.indexOf(x) >= 0) a.push(x); });
      subs.forEach(function (x) { if (!knownSub('콘크리트', x)) a.push(x); }); // 현장 전용 항목
      if (subs.indexOf('+입력') >= 0 && cs) a.push(cs);
      core = '콘크리트' + (a.length ? ' ' + DM.joinAnd(a) : '');
    } else {
      var b = subs.map(function (x) { return x === '+입력' ? cs : x; }).filter(function (x) { return x && x !== '-'; });
      core = base + (b.length ? ' ' + DM.joinAnd(b) : '');
    }
    // 구분 이름을 앞에 (마감재·이질접합부 이격은 겹치지 않게, 이미 그 이름으로 시작하면 그대로)
    if (ns && ns !== '없음' && ns !== '마감재' && ns !== '이질접합부 이격' && core.indexOf(ns) !== 0) core = ns + ' ' + core;
    return core;
  };
  /* 예전 행(typeVer 없음) → 새 값. 새 규칙으로 만든 글자가 예전 결함표 글자(비구조 앞말 포함)와 똑같을 때만 옮기고,
     아니면 글자를 그대로 직접 입력으로 둔다 → 결함표 글자는 절대 바뀌지 않는다. */
  DM.migrateType = function (d) {
    if (d.typeVer >= DM.TYPE_VER) return d;
    var old = DM.combineTypeText(d).replace(/\s*\(보수완료\)\s*$/, '').trim();
    var ns = DM.isNS(d) && d.nonStructSub && d.nonStructSub !== '없음' ? d.nonStructSub : '';
    var want = ns && old.indexOf(ns) !== 0 ? ns + ' ' + old : old;
    var core = ns && old.indexOf(ns + ' ') === 0 ? old.slice(ns.length + 1) : old;
    var c = Object.assign({}, d, { typeVer: DM.TYPE_VER, defectSub: '', customType: '', customSub: '', crackSub: '', customCrack: '' });
    if (DM.isNS(d) && !ns && core === '이질접합부 이격') { c.nonStructSub = '이질접합부 이격'; c.defectType = core; }
    else {
      var m = core.match(/^(.*?)\s*균열$/), w = core.split(' ');
      if (m && !/[·및]/.test(m[1])) {
        c.defectType = '균열';
        var p = m[1] ? m[1].split(/,\s*/) : ['-'];
        c.defectSub = p.join('|');
      } else if (core === '누수흔적 및 백태') { c.defectType = '누수흔적'; c.defectSub = '백태'; }
      else if (w[0] === '마감재' || w[0] === '콘크리트') {
        c.defectType = w[0];
        var rest = w.slice(1).join(' ');
        c.defectSub = rest ? rest.replace(/ 및 /g, ', ').split(', ').reduce(function (a, x) { return a.concat(x === '박리·박락' ? ['박리', '박락'] : [x]); }, []).join('|') : '';
      } else c.defectType = core;
      if (c.defectType === '누수흔적' && !c.defectSub) c.defectSub = '-';
    }
    var ok = DM.combineV2(c) === want;
    if (ok && !DM.fixedBase(c) && DM.baseOptions(c).indexOf(c.defectType) < 0) ok = false;
    var so = DM.subOptions(c) || [];
    if (ok && DM.splitSub(c.defectSub).some(function (x) { return so.indexOf(x) < 0; })) ok = false;
    if (!ok) { c = Object.assign({}, d, { typeVer: DM.TYPE_VER, defectType: '+입력', defectSub: '', customType: ns && want.indexOf(ns + ' ') === 0 ? want.slice(ns.length + 1) : want, customSub: '', crackSub: '', customCrack: '' }); }
    Object.assign(d, c);
    return DM.refreshType(d);
  };

  // PC drawing_cad.py DEFECT_LEGEND (위치도 마킹 범례 9종)
  DM.LEGEND = [
    { key: '균열', layer: 'DEF_CRACK', hex: '#FF2A2A', aci: 1 }, { key: '망상균열', layer: 'DEF_MAP_CRACK', hex: '#FF7A00', aci: 30 },
    { key: '누수/백태', layer: 'DEF_LEAK', hex: '#00E5FF', aci: 4 }, { key: '박리/박락', layer: 'DEF_SPALL', hex: '#00FF66', aci: 3 },
    { key: '이격', layer: 'DEF_GAP', hex: '#2979FF', aci: 5 }, { key: '철근노출', layer: 'DEF_REBAR', hex: '#FF00AA', aci: 6 },
    { key: '들뜸/처짐', layer: 'DEF_DELAM', hex: '#A855F7', aci: 200 }, { key: '파손', layer: 'DEF_DAMAGE', hex: '#A3E635', aci: 70 },
    { key: '보수완료', layer: 'DEF_REPAIRED', hex: '#14B8A6', aci: 130 },
  ];
  // PC infer_legend_type_from_text 와 동일 규칙
  DM.legendKeyFor = function (d) {
    const st = String(d.progress || '').trim(), desc = String(d.typeShape || '').trim(), lk = String(d.leak || '').trim();
    if (st.indexOf('보수') >= 0) return '보수완료';
    if (desc.indexOf('망상') >= 0) return '망상균열';
    if (desc.indexOf('철근') >= 0) return '철근노출';
    if (desc.indexOf('박리') >= 0 || desc.indexOf('박락') >= 0) return '박리/박락';
    if (desc.indexOf('누수') >= 0 || desc.indexOf('백태') >= 0 || lk === '흔적있음' || lk === '진행중') return '누수/백태';
    if (desc.indexOf('이격') >= 0) return '이격';
    if (desc.indexOf('들뜸') >= 0 || desc.indexOf('처짐') >= 0) return '들뜸/처짐';
    if (desc.indexOf('파손') >= 0 || desc.indexOf('탈락') >= 0) return '파손';
    return '균열';
  };
  DM.legendFor = function (d) {
    const k = DM.legendKeyFor(d);
    return DM.LEGEND.find(function (l) { return l.key === k; }) || DM.LEGEND[0];
  };
  /* 도면 범례 자동 지정: 결함 내용(진행상황·유형·부재·폭·누수)으로 도면 범례(이름은 자유 글자) 중 맞는 항목을 고른다.
     규칙(위에서부터 먼저 맞는 것): 보수 완료 → 철근노출·박리·박락 → 습식(누수·백태) → 마감재(기타 결함)
       → 균열: 비구조요소면 '비구조' 항목, 폭이 기준(범례 글자의 mm 숫자, 없으면 0.3mm) 이상이면 '이상' 항목 / 미만(또는 폭 미입력)이면 '미만'·'미세' 항목.
     맞는 항목이 없으면 null (→ 기본 유형 범례색). 사용자가 편집창에서 고른 색(markColor)이 항상 우선. */
  function lgNorm(s) { return String(s || '').replace(/\s+/g, ''); }
  /* 균열 폭 기준(mm): 범례 글자의 숫자를 읽는다. 예) '구조 균열 0.2mm 이상', '미세 균열(0.2mm 미만)', '0.3mm↑'.
     '이상'·'미만'이 붙은 균열 항목의 숫자를 먼저, 없으면 균열 항목의 mm 숫자, 그래도 없으면 0.3 */
  DM.CRACK_LIMIT_DEFAULT = 0.3;
  DM.crackLimit = function (legend) {
    var best = null, any = null;
    (legend || []).forEach(function (l) {
      var s = lgNorm(l && l.label);
      if (!/균열/.test(s) || /습식|누수|백태/.test(s)) return;
      var m = s.match(/(\d+(?:\.\d+)?)mm/i) || s.match(/(\d*\.\d+)/);
      if (!m) return;
      var n = parseFloat(m[1]);
      if (!(n > 0 && n < 10)) return;
      if (best == null && /이상|미만|초과|이하|↑|↓/.test(s)) best = n;
      if (any == null) any = n;
    });
    return best != null ? best : any != null ? any : DM.CRACK_LIMIT_DEFAULT;
  };
  DM.autoLegend = function (d, legend) {
    if (!legend || !legend.length || !d) return null;
    var L = legend.map(function (l) { return { l: l, s: lgNorm(l.label) }; });
    function find(test) { var x = L.find(function (o) { return test(o.s); }); return x ? x.l : null; }
    var st = String(d.progress || ''), desc = lgNorm(d.typeShape) + lgNorm(d.defectType) + lgNorm(d.defectSub) + lgNorm(d.customType),
      lk = String(d.leak || '').trim(), ns = d.member === '비구조요소' || desc.indexOf('비구조') >= 0;
    var isCrack = function (s) { return /균열/.test(s) && !/습식|누수|백태/.test(s); };
    var w = parseFloat(String(d.width || '').replace(/[^0-9.]/g, '')), wide = w >= DM.crackLimit(legend);
    var wideT = function (s) { return /이상/.test(s) || (!/미만/.test(s) && !/미세/.test(s)); };
    var narrowT = function (s) { return /미만|미세/.test(s); };
    if (st.indexOf('보수') >= 0) return find(function (s) { return /보수/.test(s); });
    if (/철근|박리|박락/.test(desc)) { var r = find(function (s) { return /철근|박리|박락/.test(s); }); if (r) return r; }
    if (/누수|백태/.test(desc) || lk === '흔적있음' || lk === '진행중') { var wt = find(function (s) { return /습식|누수|백태/.test(s); }); if (wt) return wt; }
    if (/마감재/.test(desc)) { var fn = find(function (s) { return /마감|기타/.test(s); }); if (fn) return fn; }
    if (/균열/.test(desc)) {
      var size = wide ? wideT : narrowT;
      return (ns ? find(function (s) { return isCrack(s) && /비구조/.test(s) && size(s); }) : null)
        || find(function (s) { return isCrack(s) && !/비구조/.test(s) && size(s); })
        || find(function (s) { return isCrack(s) && size(s); })
        || find(function (s) { return isCrack(s) && !/비구조/.test(s); });
    }
    return find(function (s) { return /기타/.test(s); });
  };
  function projLegend() { var p = DM.store && DM.store.project; return (p && p.settings && p.settings.planLegend) || []; }
  // 위치도 마킹 색: 직접 고른 색(markColor) → 도면 범례 자동 지정 → 결함 유형 기본 범례색
  DM.markColor = function (d, legend) {
    if (d && d.markColor) return d.markColor;
    var a = DM.autoLegend(d, legend || projLegend());
    return a ? a.hex : DM.legendFor(d).hex;
  };
  // 그 색의 이름 (자동이면 '(자동)' 표시)
  DM.markColorName = function (d, legend) {
    legend = legend || projLegend();
    if (!d.markColor) { var a = DM.autoLegend(d, legend); return (a ? a.label : DM.legendKeyFor(d)) + ' (자동)'; }
    var l = legend.find(function (x) { return x.hex === d.markColor; });
    return l ? l.label : d.markColor;
  };
  DM.textOn = function (hex) { // 배경색 위 글자색 (밝은 범례색에서도 읽히게)
    const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#14202B' : '#FFFFFF';
  };

  DM.formatNum = function (raw) { // v17 formatCommaNum
    const s = String(raw == null ? '' : raw).trim();
    if (!s || s === '-' || s === '0') return '-';
    const clean = s.replace(/,/g, ''), num = Number(clean);
    if (isNaN(num) || num === 0) return '-';
    const p = clean.split('.');
    p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return p.join('.');
  };

  // 입력 중인 숫자에 천 단위 쉼표를 넣는다: '1000' → '1,000', '12345.6' → '12,345.6'. 숫자가 아닌 글자가 섞이면 그대로 둔다
  DM.commaNum = function (raw) {
    var s = String(raw == null ? '' : raw).replace(/,/g, '');
    if (!/^\d+(\.\d*)?$/.test(s)) return String(raw == null ? '' : raw);
    var p = s.split('.');
    p[0] = p[0].replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    return p.join('.');
  };
  // 숫자 입력칸: 치는 대로 쉼표를 넣고(커서 위치 유지), 키패드에 [다음]/[완료] 키를 띄운다.
  // next: Enter([다음]) 때 넘어갈 입력칸을 돌려주는 함수, 없으면 onDone 을 부른다
  DM.numInput = function (inp, o) {
    o = o || {};
    // pad: 프로그램 자체 키패드(ui.keypad)로 치는 칸 → 기기 키보드는 안 올라오게. 진짜 키보드로 치는 것은 그대로 된다
    inp.setAttribute('inputmode', o.pad ? 'none' : 'decimal');
    if (o.pad) inp.setAttribute('data-pad', o.last ? 'last' : 'next');
    inp.setAttribute('enterkeyhint', o.last ? 'done' : 'next');
    inp.addEventListener('input', function () {
      var v = inp.value, pos = inp.selectionStart == null ? v.length : inp.selectionStart;
      var digits = v.slice(0, pos).replace(/,/g, '').length, nv = DM.commaNum(v);
      if (nv !== v) {
        inp.value = nv;
        var i = 0, n = 0;
        while (i < nv.length && n < digits) { if (nv[i] !== ',') n++; i++; }
        try { inp.setSelectionRange(i, i); } catch (e) { /* 지원 안 하는 입력칸 */ }
      }
      if (o.onValue) o.onValue(nv);
    });
    inp.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.keyCode !== 13) return;
      e.preventDefault();
      var nx = o.next && o.next();
      if (nx) { nx.focus(); try { nx.select(); } catch (er) { /* 무시 */ } }
      else if (o.onDone) o.onDone();
      else inp.blur();
    });
    if (inp.value) inp.value = DM.commaNum(inp.value);
    return inp;
  };

  DM.combineTypeText = function (d) { // typeVer 2 = 새 규칙, 그 밖은 v17 combineDefectTypeText
    if (d.typeVer >= DM.TYPE_VER) return DM.combineV2(d);
    const t = d.defectType || '수직 균열', sub = d.defectSub || '없음';
    if (t === '+입력') return String(d.customType || '직접입력').trim();
    if (!sub || sub === '없음') return t;
    if (sub === '+입력') return (t + ' ' + String(d.customSub || '').trim()).trim();
    if (t === '수직 균열') {
      if (sub === '+수평') return '수직, 수평 균열';
      if (sub === '+경사') return '수직, 경사 균열';
      if (sub === '+수평, 경사') return '수직, 수평, 경사 균열';
    }
    if (t === '수평 균열' && sub === '+경사') return '수평, 경사 균열';
    return (t + ' ' + sub.replace(/^\+/, '').trim()).trim();
  };
  // 진행상황이 '보수'면 유형 뒤에 ' (보수완료)' (엑셀 결함표 표기: '수직 균열 (보수완료)')
  DM.refreshType = function (d) {
    var t = DM.combineTypeText(d).replace(/\s*\(보수완료\)\s*$/, '');
    if (String(d.progress || '').indexOf('보수') >= 0) t += ' (보수완료)';
    d.typeShape = t; return d;
  };

  DM.newDefect = function (projectId, o) {
    const now = Date.now();
    const d = Object.assign({
      id: DM.uid('d_'), projectId: projectId, seq: 1e9,
      floor: '1F', location: '-', no: 0, origNo: '', gridCol: '',
      member: '벽체', nonStructSub: '없음',
      typeVer: DM.TYPE_VER, defectType: '균열', defectSub: '수직', customType: '', customSub: '', crackSub: '', customCrack: '', typeShape: '',
      width: '', length: '', qty: '1', progress: '-', leak: '-',
      cause: DM.DEFAULT_CAUSE, photoNo: '', remark: '', fileName: '', folderName: '',
      x: null, y: null,                    // 위치도 좌표(0~1 비율). 3단계에서 사용
      markColor: '',                       // 위치도 마킹 색(도면 범례에서 고름). '' = 결함 유형 범례색 자동
      oldPhotoId: null, newPhotoId: null,
      createdAt: now, updatedAt: now,
    }, o || {});
    return DM.refreshType(d);
  };

  DM.newProject = function (name, floors) {
    const now = Date.now(), fl = (floors && floors.length) ? floors : ['1F'];
    return {
      id: DM.uid('p_'), name: name || '새 프로젝트', createdAt: now, updatedAt: now,
      floors: fl.slice(), activeFloor: fl[0],
      plans: {},                           // { '1F': { base: 결함 위치도 imageId, equip: 장비 위치도 imageId(없으면 base 사용) } }
      settings: { visibleColumns: DM.COLUMNS.map(function (c) { return c.key; }), splitByLocation: false },
    };
  };

  /* ---------- 장비조사 (PC equipment_cad_ui.py) ----------
     장비조사 행 1개 = 장비조사 위치도 마킹 1개(1:1). 마킹 박스 안의 글자는 '약칭+번호'(예: R3, D2, S1)이고
     행 No 는 결함과 같이 행 순서(seq)로만 매긴다. 박스 번호는 18.41.0 부터 약칭마다 따로 센다(DM.equipNo). 기본은 결함과 달리 층별로 다시 시작하지 않고 건물 전체에서 이어진다(설정 equipPerFloor 로 층별 선택 가능)
     (층 순서 = 프로젝트 층 목록 순서). */
  DM.EQUIP_DEFAULTS = [ // 새 프로젝트의 장비 목록 (14개, 체크는 D·S·N·R). 이미 만든 프로젝트는 저장된 목록 그대로. checked = 새 마킹에 기본으로 넣을 장비
    { code: 'D', name: '단면 규격', desc: '부재규격조사', checked: true },
    { code: 'S', name: '반발경도', desc: '콘크리트 강도조사 (반발경도법)', checked: true }, // 2026-12-21 사용자 "기존 S는 압축강도에서 반발경도로 바꾸자"
    { code: 'N', name: '탄산화', desc: '탄산화조사', checked: true },
    { code: 'R', name: '철근 배근', desc: '철근배근조사', checked: true },
    // 아래는 2026-12-28 사용자 "최초설정을 지금 우측 범례 기준으로 바꿔줄 수 있어?" (18.52.0): 목록·순서는 시험 프로젝트 범례 그대로, 체크는 D·S·N·R 만
    { code: 'TS', name: '강재 강도', desc: '강재 강도', checked: false },
    { code: 'MT', name: '용접접합부', desc: '용접접합부', checked: false },
    { code: 'SJ', name: '볼트접합부', desc: '볼트접합부', checked: false },
    { code: 'RC', name: '철근부식도', desc: '철근부식도', checked: false },
    { code: 'CL', name: '염화물', desc: '염화물', checked: false },
    { code: 'CC', name: '코어 채취', desc: '코어 채취', checked: false },
    { code: 'SC', name: '강재 부식', desc: '강재 부식', checked: false },
    { code: 'BC', name: '볼트접합부 부식', desc: '볼트접합부 부식', checked: false },
    { code: 'FC', name: '내화피복', desc: '내화피복', checked: false },
    { code: 'V', name: '초음파', desc: '초음파', checked: false },
  ];
  DM.EQUIP_MORE = [ // [장비 목록]에서 눌러서 바로 넣는 시험 (2026-12-16 사용자가 정한 약칭)
    ['V', '초음파'] /* 콘크리트 강도 초음파법 (2026-12-21 사용자 "기호는 V로 해줘") */, ['RC', '철근부식도'], ['CL', '염화물'], ['CC', '코어 채취'] /* CC = Concrete Core, 아직 확정 아님 (2026-12-18 사용자, 그 전 임시 AA) */, ['TS', '강재 강도'] /* TS = Tensile Strength (2026-12-18 사용자 "TS로 하고") */, ['MT', '용접접합부'], ['SJ', '볼트접합부'], ['SC', '강재 부식'], ['BC', '볼트접합부 부식'], ['FC', '내화피복'],
  ];
  DM.EQUIP_COLORS = [ // PC COLOR_PALETTE
    { name: '레드', hex: '#DC2626' }, { name: '블루', hex: '#0284C7' }, { name: '그린', hex: '#16A34A' },
    { name: '퍼플', hex: '#7C3AED' }, { name: '앰버', hex: '#D97706' }, { name: '슬레이트', hex: '#334155' },
  ];
  DM.equipConf = function (p) { // 프로젝트의 장비 목록·기본 색 (없으면 기본값으로 만든다)
    if (!p.equip) p.equip = { list: DM.EQUIP_DEFAULTS.map(function (e) { return Object.assign({}, e); }), color: DM.EQUIP_COLORS[0].hex };
    return p.equip;
  };
  // 장비조사표 화면(위 카드·표 머리)에서만 쓰는 짧은 이름. 장비 이름 자체는 그대로 (2026-12-18 사용자 "장비조사표에서만 바꾸라는거였는데 … 조사표만 압축강도로 바꿔")
  DM.equipShort = function (name) { return name === '콘크리트 압축강도' ? '압축강도' : name; };
  // 단면 규격(치수·사진 화면이 열리는 장비)의 약칭. 처음엔 D, [장비 목록]에서 약칭을 바꾸면 conf.steelCode 에 남는다
  DM.steelCode = function () { return (DM.store.project && DM.equipConf(DM.store.project).steelCode) || 'D'; };
  DM.newEquip = function (projectId, o) {
    const now = Date.now();
    return Object.assign({
      id: DM.uid('e_'), projectId: projectId, seq: 1e9, floor: '1F', no: 0,
      codes: ['D', 'S', 'R'],              // 이 위치에서 조사한 장비 약칭
      nums: {},                            // 장비별 조사 번호(장비에 저장된 측정 번호) { R: '1, 2', S: '1' }
      member: '', gridCol: '', remark: '', color: '',
      x: null, y: null,                    // 화살표 끝(조사 위치), 도면 대비 0~1 비율
      bx: null, by: null, boxManual: false, // 박스 왼쪽 위 위치(화살표 끝 기준, 마킹 단위)
      createdAt: now, updatedAt: now,
    }, o || {});
  };
  /* 박스 글자 번호 (18.41.0, 2026-12-10 사용자): 장비 코드마다 따로 센다 — 그 코드를 고른 마킹만 1, 2, 3…
     (R1 D1 / R2 / R3 D2: 두 번째에 D 가 없어도 D 번호가 비지 않음). e.codeNo = { R: 3, D: 2 } 는 DM.renumberEquips 가 계산.
     e.labelNo = { R: 5 } 는 사용자가 직접 정한 번호(편집창 '박스 번호') — 그 값을 쓰고, 뒤의 자동 번호는 거기서 이어진다. */
  DM.equipNo = function (e, c) {
    if (e.labelNo && e.labelNo[c] > 0) return e.labelNo[c];
    if (e.codeNo && e.codeNo[c] > 0) return e.codeNo[c];
    return e.no;
  };
  // 도면 박스·번호·수량에 들어가는 약칭. 철근콘크리트 마킹은 값을 적은 항목만 (2026-12-17 사용자 "조사안된 장비는 … 아예 안뜨게 해줘",
  // R1 D1 다음 마킹은 R2 S1 D2). 다른 마킹은 고른 장비 그대로
  DM.equipShown = function (e) { return (e.codes || []).filter(function (c) { return !((e.rc || e.sm) && DM.equipOff && DM.equipOff(e, c)); }); };
  DM.equipLabels = function (e) { return DM.equipShown(e).map(function (c) { return c + DM.equipNo(e, c); }); };
  /* 조사 번호: 자유 입력('1, 2', '3~5'). 숫자 목록으로 풀기 / 보기 좋게 정리 */
  DM.parseNums = function (s) {
    const out = [];
    String(s || '').split(/[,\s/·]+/).forEach(function (t) {
      const m = t.match(/^(\d+)\s*[~\-]\s*(\d+)$/);
      if (m) { const a = +m[1], b = +m[2]; if (b >= a && b - a < 500) for (let i = a; i <= b; i++) out.push(i); return; }
      const n = t.match(/^\d+$/); if (n) out.push(+t);
    });
    return out;
  };
  DM.normNums = function (s) {
    return String(s || '').replace(/\s*[~\-]\s*/g, '~').split(/[,\s/·]+/).filter(Boolean).join(', ');
  };
  /* 층 이름 → 높이 값 (위치도 층 ▲▼ 이동용, 2026-12-08 사용자: ▲ = 윗층, 같은 층의 상부가 하부보다 위).
     지하 N층·BN → -N, 지상 N층·N층·NF → N, 상부 +0.25 / 하부 -0.25, 피트·PIT → -99, 옥탑 N·PH N → 1000+N,
     지붕·옥상·RF → 2000. 못 읽으면 NaN */
  DM.floorLevel = function (name) {
    const s = String(name || '').replace(/\s+/g, ''), up = /상부/.test(s) ? 0.25 : /하부/.test(s) ? -0.25 : 0;
    let m;
    if (/피트|PIT/i.test(s)) return -99 + up;
    if (/지붕|옥상|^RF|R\.?F$/i.test(s)) return 2000 + up;
    if ((m = s.match(/(?:옥탑|PH)(\d*)/i))) return 1000 + (+m[1] || 1) + up;
    if ((m = s.match(/(?:지하|B)(\d+)/i))) return -(+m[1]) + up;
    if ((m = s.match(/(\d+)(?:층|F)/i)) || (m = s.match(/^(?:지상)?(\d+)/))) return +m[1] + up;
    return NaN;
  };
  // 층 목록을 아래 → 위 순서로. 이름을 못 읽는 층은 목록에서 바로 앞 층 바로 위에 둔다(원래 순서 유지)
  DM.floorsBottomUp = function (floors) {
    let last = -1e6, k = 0;
    return floors.map(function (f, i) {
      const L = DM.floorLevel(f);
      if (isNaN(L)) { k++; return { f: f, lv: last + k * 1e-3, i: i }; }
      last = L; k = 0; return { f: f, lv: L, i: i };
    }).sort(function (a, b) { return a.lv - b.lv || a.i - b.i; }).map(function (x) { return x.f; });
  };
  /* 층 목록을 위 → 아래 순서로 (18.40.0, 층 고르기·층 관리 목록용): 지붕 > 옥탑 > 3층 상부 > 3층 > 2층 상부 > … > 지하 1층 > PIT.
     높이가 같으면 원래 순서. 이름을 못 읽는 층은 목록에서 바로 앞 층 바로 아래(다음)에 둔다 */
  DM.floorsTopDown = function (floors) {
    let last = 1e6, k = 0;
    return floors.map(function (f, i) {
      const L = DM.floorLevel(f);
      if (isNaN(L)) { k++; return { f: f, lv: last - k * 1e-3, i: i }; }
      last = L; k = 0; return { f: f, lv: L, i: i };
    }).sort(function (a, b) { return b.lv - a.lv || a.i - b.i; }).map(function (x) { return x.f; });
  };
  // 장비 번호: 층 목록 순서 → 같은 층 안에서는 seq 순서로 1..N
  // perFloor 거짓(기본) = 건물 전체 연속, 참 = 층마다 1번부터 다시 (프로젝트 설정 equipPerFloor)
  DM.renumberEquips = function (rows, floors, perFloor) {
    const fi = function (f) { const i = floors.indexOf(f); return i < 0 ? floors.length : i; };
    const list = rows.slice().sort(function (a, b) { return fi(a.floor) - fi(b.floor) || (a.seq || 0) - (b.seq || 0); });
    const changed = [];
    let n = 0, prev = null, cnt = {}, seen = {};
    list.forEach(function (e, i) {
      if (perFloor && e.floor !== prev) { n = 0; cnt = {}; seen = {}; }
      prev = e.floor; n++;
      // 코드별 박스 번호: 직접 정한 번호(labelNo)가 있으면 그 값, 아니면 지금까지 그 코드의 가장 큰 번호 + 1
      const cn = {}, dup = [];
      DM.equipShown(e).forEach(function (c) {
        const man = e.labelNo && e.labelNo[c] > 0 ? +e.labelNo[c] : 0;
        const v = man || (cnt[c] || 0) + 1;
        cnt[c] = Math.max(cnt[c] || 0, v); cn[c] = v;
        const k = c + v; if (seen[k]) dup.push(c); else seen[k] = 1;
      });
      const dupS = dup.join(',') || undefined;
      if (e.no !== n || e.seq !== i || JSON.stringify(e.codeNo || {}) !== JSON.stringify(cn) || e.noDup !== dupS) {
        e.no = n; e.seq = i; e.codeNo = cn; if (dupS) e.noDup = dupS; else delete e.noDup; changed.push(e);
      }
    });
    return { list: list, changed: changed };
  };
  // 같은 번호 범위(건물 전체 또는 층)에서 같은 박스 글자가 두 번 이상 나오는 목록 (예: ['R3', 'D5'])
  DM.equipDupLabels = function (rows) {
    const out = [];
    rows.forEach(function (e) { if (e.noDup) e.noDup.split(',').forEach(function (c) { const t = c + DM.equipNo(e, c); if (out.indexOf(t) < 0) out.push(t); }); });
    return out;
  };

  /* PC sheet_analyzer.renumber_defect_rows 규칙:
     1) 층별로 1번부터 재시작(층은 처음 등장한 순서 유지)
     2) splitByLocation: 같은 층에서 '천장'을 먼저 1~N, 이어서 그 외를 1~M
     배열 순서(seq)가 곧 행 순서. 번호/순서가 바뀐 항목을 changed 로 돌려준다. */
  DM.renumber = function (defects, splitByLocation) {
    const sorted = defects.slice().sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); });
    const order = [], groups = {};
    sorted.forEach(function (d) {
      const f = d.floor || '';
      if (!groups[f]) { groups[f] = []; order.push(f); }
      groups[f].push(d);
    });
    const list = [], changed = [];
    order.forEach(function (f) {
      let rows = groups[f];
      if (splitByLocation) {
        const c = rows.filter(function (d) { return d.location === '천장'; });
        const o = rows.filter(function (d) { return d.location !== '천장'; });
        rows = c.concat(o);
        [c, o].forEach(function (g) { g.forEach(function (d, i) { d._n = i + 1; }); });
      } else {
        rows.forEach(function (d, i) { d._n = i + 1; });
      }
      rows.forEach(function (d) { list.push(d); });
    });
    // 사진번호: 현재 사진이 있는 행만 행 순서대로 건물 전체 1, 2, 3… (엑셀 결함표 '사진번호'와 같은 규칙). 없으면 빈 값.
    // 파일명도 같은 번호(내보낼 때 사진 파일 이름 = 사진번호.jpg)
    let pn = 0;
    list.forEach(function (d, i) {
      const p = d.newPhotoId ? String(++pn) : '';
      if (d.no !== d._n || d.seq !== i || (d.photoNo || '') !== p || (d.fileName || '') !== p) {
        d.no = d._n; d.seq = i; d.photoNo = p; d.fileName = p; changed.push(d);
      }
      delete d._n;
    });
    return { list: list, changed: changed };
  };
})(window.DM = window.DM || {});
