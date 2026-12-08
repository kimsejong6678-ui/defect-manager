/* 데이터 모델: PC v12 결함표(17컬럼)와 1:1 대응. 순수 로직만 있고 DOM/DB 의존 없음. */
(function (DM) {
  'use strict';
  DM.VERSION = '18.26.5';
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
  DM.LOCATIONS = ['-', '천장'];
  DM.MEMBERS = ['슬래브', '큰보', '작은보', '벽체', '기둥', '비구조요소'];
  DM.NONSTRUCT_SUBS = ['없음', '조적벽체', '파라펫', '바닥'];
  DM.PROGRESS = ['-', '신규', '보수', '재균열', '진행성', '삭제', '조사불가'];
  DM.LEAK = ['-', '흔적있음', '진행중'];
  DM.DEFECT_TYPES = ['수직 균열', '수평 균열', '경사 균열', '누수흔적', '철근노출', '콘크리트', '마감재', '균열', '이질접합부 이격', '층간 균열', '+입력'];
  DM.DEFAULT_CAUSE = '건조수축에 의한 노후화';
  DM.subOptions = function (t) {
    if (t === '수직 균열') return ['없음', '+수평', '+경사', '+수평, 경사'];
    if (t === '수평 균열') return ['없음', '+경사'];
    if (t === '콘크리트') return ['없음', '+박리·박락', '+박리', '+박락', '+박리·박락 및 철근노출', '+박리 및 철근노출', '+박락 및 철근노출'];
    if (t === '마감재') return ['없음', '+박리·박락', '+박리', '+박락', '+누수흔적', '+균열', '+이격', '+탈락', '+파손', '+고정불량', '+들뜸', '+입력'];
    return ['없음'];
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
    inp.setAttribute('inputmode', 'decimal');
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

  DM.combineTypeText = function (d) { // v17 combineDefectTypeText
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
      defectType: '수직 균열', defectSub: '없음', customType: '', customSub: '', typeShape: '',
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
     장비조사 행 1개 = 장비조사 위치도 마킹 1개(1:1). 마킹 박스 안의 글자는 '약칭+번호'(예: R3, D3, S3)이고
     번호는 결함과 같이 행 순서(seq)로만 매긴다. 기본은 결함과 달리 층별로 다시 시작하지 않고 건물 전체에서 이어진다(설정 equipPerFloor 로 층별 선택 가능)
     (층 순서 = 프로젝트 층 목록 순서). */
  DM.EQUIP_DEFAULTS = [ // PC DEFAULT_EQUIPMENT_LIST. checked = 새 마킹에 기본으로 넣을 장비
    { code: 'R', name: '슈미트 해머', desc: '콘크리트 강도조사', checked: true },
    { code: 'D', name: '단면 규격', desc: '부재규격조사', checked: true },
    { code: 'S', name: '철근 배근', desc: '철근배근조사', checked: true },
    { code: 'CM', name: '콘크리트 코어 채취', desc: '코어 강도 시험', checked: false },
    { code: 'OI', name: '철근 탐사', desc: '피복두께·배근 탐사', checked: false },
  ];
  DM.EQUIP_COLORS = [ // PC COLOR_PALETTE
    { name: '레드', hex: '#DC2626' }, { name: '블루', hex: '#0284C7' }, { name: '그린', hex: '#16A34A' },
    { name: '퍼플', hex: '#7C3AED' }, { name: '앰버', hex: '#D97706' }, { name: '슬레이트', hex: '#334155' },
  ];
  DM.equipConf = function (p) { // 프로젝트의 장비 목록·기본 색 (없으면 기본값으로 만든다)
    if (!p.equip) p.equip = { list: DM.EQUIP_DEFAULTS.map(function (e) { return Object.assign({}, e); }), color: DM.EQUIP_COLORS[0].hex };
    return p.equip;
  };
  DM.newEquip = function (projectId, o) {
    const now = Date.now();
    return Object.assign({
      id: DM.uid('e_'), projectId: projectId, seq: 1e9, floor: '1F', no: 0,
      codes: ['R', 'D', 'S'],              // 이 위치에서 조사한 장비 약칭
      nums: {},                            // 장비별 조사 번호(장비에 저장된 측정 번호) { R: '1, 2', S: '1' }
      member: '', gridCol: '', remark: '', color: '',
      x: null, y: null,                    // 화살표 끝(조사 위치), 도면 대비 0~1 비율
      bx: null, by: null, boxManual: false, // 박스 왼쪽 위 위치(화살표 끝 기준, 마킹 단위)
      createdAt: now, updatedAt: now,
    }, o || {});
  };
  DM.equipLabels = function (e) { return (e.codes || []).map(function (c) { return c + e.no; }); };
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
  // 장비 번호: 층 목록 순서 → 같은 층 안에서는 seq 순서로 1..N
  // perFloor 거짓(기본) = 건물 전체 연속, 참 = 층마다 1번부터 다시 (프로젝트 설정 equipPerFloor)
  DM.renumberEquips = function (rows, floors, perFloor) {
    const fi = function (f) { const i = floors.indexOf(f); return i < 0 ? floors.length : i; };
    const list = rows.slice().sort(function (a, b) { return fi(a.floor) - fi(b.floor) || (a.seq || 0) - (b.seq || 0); });
    const changed = [];
    let n = 0, prev = null;
    list.forEach(function (e, i) {
      if (perFloor && e.floor !== prev) n = 0;
      prev = e.floor; n++;
      if (e.no !== n || e.seq !== i) { e.no = n; e.seq = i; changed.push(e); }
    });
    return { list: list, changed: changed };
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
