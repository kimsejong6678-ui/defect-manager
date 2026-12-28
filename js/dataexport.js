/* 데이터 내보내기 (JSON 하나, 사진 제외) — 2026-12-21 사용자 "사진 제외하고 나머지는 전부 다 JSON 파일로 내보낼 수 있어?" → "만들어 줘"
   보고서를 쓰는 다른 프로그램이 읽는 용도. 백업(backup.json)과 달리 앱 안 저장 모양이 아니라 사람이 읽는 값 + 계산된 값(등급·전체 높이 등)을 담는다.
   칸 이름은 영어, 한글 이름은 labels 에. 사진·녹음은 파일 이름으로만 이어 둔다. 경로는 모두 '사진' 폴더(photoRoot) 기준 —
   사진 폴더 + JSON 두 갈래로 나눠 넘김 (2026-12-21 사용자 "사진/JSON 파일 2개로 구분해서"):
     결함 사진  = 결함/<사진번호>.jpg            (엑셀 ZIP 에서는 사진/<사진번호>.jpg)
     전경 사진  = 전경/<이름>.jpg (여러 장이면 이름_1.jpg …)
     녹음       = 특이결함/<층>_No<번호>_녹음<n>.<확장자>
     장비 사진  = <항목>/<n. 층>/<약칭+박스 번호-순번>.jpg  (사진 내보내기 ZIP 과 같음)
   [사진 함께 넣기] 를 고르면 ZIP 하나: <현장>_데이터/<현장>_데이터.json + <현장>_데이터/사진/… (위 경로 그대로)
   (2026-12-21 사용자 "오른쪽 창 앱에 기능 넣어줘" — 샘플_내보내기 폴더 모양)
   format/version 은 칸을 바꿀 때 올린다. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;
  var FORMAT = 'defect-manager-data', FVER = 1;

  function iso(t) { return t ? new Date(t).toISOString() : null; }
  function num(v) { var s = String(v == null ? '' : v).replace(/,/g, '').trim(); return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null; }
  function str(v) { return v == null ? '' : String(v); }
  function copy(o) { return o == null ? null : JSON.parse(JSON.stringify(o)); }
  function fileSafe(s) { return String(s || '').replace(/[\\/:*?"<>|\s]/g, '_'); }
  function seqSort(l) { return l.slice().sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); }); }

  var LABELS = {
    project: '프로젝트', floors: '층(위층부터)', quantity: '수량선정', defects: '결함', views: '전경', rails: '난간 높이', deforms: '변위·변형 (처짐·부동침하·기울기)', walls: '조적채움벽 및 허리벽', equips: '장비조사 마킹',
    floor: '층', no: 'No', location: '위치', member: '부재', typeShape: '유형 및 형상', width: '폭(너비)', length: '길이', qty: '수량',
    progress: '진행상황', leak: '누수여부', cause: '발생원인', photoNo: '사진번호', photoFile: '사진 파일', remark: '비고', memo: '현장 메모',
    special: '특이결함', audioFiles: '녹음 파일', gridCol: '열번호', origNo: '기존 No', plan: '도면 위치(0~1 비율)', structure: '구조형식',
    name: '부재 이름', spot: '자리(중앙부·단부…)', labels: '도면 박스 글자', items: '조사 항목', code: '약칭', box: '박스 번호',
    numbers: '조사 번호(장비에 저장된 측정 번호)', value: '값(짧게)', full: '값(모두)', photos: '사진 파일', raw: '입력값 원본',
    surveyed: '조사함(값이나 사진이 있음)', rebarText: '배근 수치', memberText: '부재 글자', parts: '철골 부재 칸(부재·이름)', photoRoot: '사진 폴더 이름(사진 경로의 기준)', thickness: '내화피복 두께(mm)',
  };

  /* ---------- 결함 ---------- */
  function defectRow(d, audio) {
    var r = DM.excelRow(d), plan = { x: d.x, y: d.y };
    if (d.line) plan.line = copy(d.line);
    if (d.area) plan.area = copy(d.area);
    return {
      floor: d.floor, no: Number(d.no) || 0, origNo: str(d.origNo), location: d.location || '-', gridCol: str(d.gridCol),
      member: d.member || '', nonStructSub: d.member === '비구조요소' && d.nonStructSub !== '없음' ? str(d.nonStructSub) : '',
      typeShape: r[4], width: str(d.width), widthNum: num(d.width), length: str(d.length), lengthNum: num(d.length), qty: num(d.qty) || 1,
      progress: r[8], leak: d.leak || '-', cause: d.cause || '', photoNo: d.newPhotoId && d.photoNo ? str(d.photoNo) : '',
      photoFile: d.newPhotoId && d.photoNo ? '결함/' + d.photoNo + '.jpg' : null, hasOldPhoto: !!d.oldPhotoId,
      remark: d.remark || '', memo: d.memo || '', special: DM.isSpecial(d), audioFiles: audio || [],
      markColor: d.markColor || '', plan: plan, raw: typeRaw(d), createdAt: iso(d.createdAt), updatedAt: iso(d.updatedAt),
    };
  }
  function typeRaw(d) { // 유형 버튼 값 (다시 불러올 때 dataimport.js 가 그대로 씀)
    var o = {}; ['typeVer', 'nonStructSub', 'defectType', 'defectSub', 'customType', 'customSub', 'crackSub', 'customCrack'].forEach(function (k) { if (d[k] != null) o[k] = d[k]; }); return o;
  }
  function audioNames(d, files) { // 결함 ZIP 의 특이결함 폴더와 같은 이름 (확장자는 녹음 파일 종류로)
    return (d.audioIds || []).reduce(function (p, aid, k) {
      return p.then(function (out) {
        return DM.db.get('images', aid).then(function (r) {
          if (r && r.blob) { var f = '특이결함/' + fileSafe(d.floor) + '_No' + d.no + '_녹음' + (k + 1) + '.' + DM.audio.ext(r.blob.type); out.push(f); files.push({ path: f, blob: r.blob }); }
          return out;
        });
      });
    }, Promise.resolve([]));
  }

  /* ---------- 전경 ---------- */
  var DIRS8 = ['오른쪽', '오른쪽 아래', '아래', '왼쪽 아래', '왼쪽', '왼쪽 위', '위', '오른쪽 위'];
  function views(files) {
    var vs = DM.views ? DM.views.all() : [], un = vs.length ? DM.views.uniqNames(vs) : {};
    return vs.map(function (v) {
      var ids = DM.views.photos(v), base = '전경/' + fileSafe(un[v.id]);
      ids.forEach(function (id, i) { files.push({ path: base + (ids.length > 1 ? '_' + (i + 1) : '') + '.jpg', id: id }); });
      return { no: v.no, name: DM.views.name(v), floor: v.floor, direction: typeof v.a === 'number' ? DIRS8[Math.round((((v.a % 360) + 360) % 360) / 45) % 8] : '', angle: typeof v.a === 'number' ? v.a : null,
        memo: v.memo || '', plan: { x: v.x, y: v.y }, photoFiles: ids.map(function (_, i) { return base + (ids.length > 1 ? '_' + (i + 1) : '') + '.jpg'; }) };
    });
  }

  /* ---------- 장비 ---------- */
  function itemName(c) {
    var q = DM.equipConf(S.project).list.filter(function (x) { return x.code === c; })[0];
    return (q && q.name) || (DM.equipItemName ? DM.equipItemName(c) : '') || c;
  }
  function rails(files) { // 난간 높이 마킹 (2026-12-21): 사진 = 난간높이/난간1.jpg
    if (!DM.rails) return [];
    return DM.rails.all().map(function (r) {
      var f = r.photoId ? '난간높이/' + DM.rails.label(r.no) + '.jpg' : null;
      if (f) files.push({ path: f, id: r.photoId });
      var hv = String(r.h || '').replace(/,/g, '');
      return { no: r.no, name: DM.rails.label(r.no), floor: r.floor, heightMm: /^\d+(\.\d+)?$/.test(hv) ? Number(hv) : null, heightText: DM.rails.hTxt(r), photoFile: f, x: r.x, y: r.y };
    });
  }
  function deforms(files) { // 변위·변형 (2026-12-21 보고서 표 3.8.4~3.8.6 칸): 사진 = 변위변형/처짐1.jpg · 침하1 · 기울기1
    if (!DM.deform) return [];
    var D = DM.deform;
    function xs(X) { return X == null ? null : X === Infinity ? null : Math.round(X); }
    return D.all().map(function (r) {
      var nm = D.label(r.no, r.kind), f = r.photoId ? '변위변형/' + nm + '.jpg' : null, c = D.calc(r);
      if (f) files.push({ path: f, id: r.photoId });
      var o = { kind: D.KINDS[r.kind].name, no: r.no, name: nm, floor: r.floor, grade: c.grade || '', ratioText: D.fmtX(c.X), ratioX: xs(c.X), remark: r.memo || '', photoFile: f, plan: { x: r.x, y: r.y }, raw: copy(r) };
      ['id', 'photoId', 'floor', 'no'].forEach(function (k) { delete o.raw[k]; });
      if (r.kind === 'sag') {
        var q = r.p.map(function (s) { return num(s.v); });
        o.memberName = r.name || ''; o.member = r.member || ''; o.dir = r.dir || ''; o.span = r.span || ''; o.minorDamage = !!r.minor;
        o.end1 = q[0] == null ? null : q[0]; o.center = q[1] == null ? null : q[1]; o.end2 = q[2] == null ? null : q[2]; o.deflection = c.d; o.interval = num(r.L);
      } else if (r.kind === 'settle') {
        o.member = r.member || ''; o.dir = r.dir || ''; o.span = r.span || ''; o.readings = r.p.map(function (s) { return num(s.v); }).filter(function (v) { return v != null; }); o.delta = c.d; o.spanLength = num(r.l);
      } else {
        o.face = r.face || ''; o.arrow = r.arrow || ''; o.planArrow = D.arrowSign(r); o.deformation = c.d; o.height = num(r.H);
      }
      if (r.p) o.points = r.p.map(function (s) { return { x: s.x, y: s.y, reading: num(s.v) }; }); // 도면의 측정점마다 (2026-12-28 조사위치도 방식)
      return o;
    });
  }
  function walls(files) { // 조적채움벽 및 허리벽 (2026-12-21): 사진 = 조적벽/허리벽1.jpg
    if (!DM.deform) return [];
    var D = DM.deform;
    return D.allWalls().map(function (w) {
      var nm = D.wallName(w), f = w.photoId ? '조적벽/' + nm + '.jpg' : null;
      if (f) files.push({ path: f, id: w.photoId });
      return { no: w.no, name: nm, floor: w.floor, type: w.wk || '', code: w.code || '', thickness: w.t || '', height: num(w.H), state: w.st || '', stateDefault: !w.st,
        mortar: w.fin || '', gap: w.gap || '', joint: w.joint || '', legend: D.wallText(w), color: D.wallColor(w), remark: w.memo || '', photoFile: f, plan: { x1: w.x1, y1: w.y1, x2: w.x2, y2: w.y2 } };
    });
  }
  function equipPhotos(files) { // 약칭 → 파일 목록 (장비 사진 ZIP 과 같은 경로)
    var by = {};
    if (!DM.rcPhoto || !DM.rcPhoto.plan) return by;
    DM.rcPhoto.plan().forEach(function (x) {
      var c = x.e.sm ? DM.stmark.codeOf(x.k) : DM.rebar.codeOf(x.k), k = x.e.id + '|' + c;
      (by[k] = by[k] || []).push(x.dir + '/' + x.file);
      files.push({ path: x.dir + '/' + x.file, id: x.p.id });
    });
    return by;
  }
  function equipRow(e, pics) {
    var shown = DM.equipShown(e), st = e.steel ? copy(e.steel) : null;
    if (st) delete st.photos; // 단면 규격 측정 사진 id (앱 안에서만 씀)
    var kind = e.rc ? '철근콘크리트' : e.sm ? '철골' : '';
    return {
      no: e.no, floor: e.floor, structure: kind, member: e.member && e.member !== '-' ? e.member : '',
      name: (e.rc && e.rc.name) || (e.steel && e.steel.name) || '', spot: (e.rc && e.rc.spot) || '', gridCol: str(e.gridCol), remark: e.remark || '',
      memberText: DM.memberText ? DM.memberText(e) : '', rebarText: e.rc && DM.steelText ? DM.steelText(e) : '',
      labels: DM.equipLabels(e), color: e.color || '', plan: { x: e.x, y: e.y, box: { x: e.bx, y: e.by, manual: !!e.boxManual } },
      items: (e.codes || []).map(function (c) {
        var on = shown.indexOf(c) >= 0, nos = str((e.nums || {})[c]);
        var it = { code: c, name: itemName(c), surveyed: on, box: on ? DM.equipNo(e, c) : null, numbers: nos, numberList: DM.parseNums(nos),
          value: DM.equipVal(e, c) || '', full: DM.equipFull(e, c) || '', photos: pics[e.id + '|' + c] || [] };
        if (e.sm) { // 철골: 접합·부식 부재 칸, 내화피복 두께 (stmark.js)
          var k = DM.stmark.keyOf(c), m = ((e.sm.m || {})[k] || []).map(function (p) { return { type: p.t || '', name: p.n || '' }; });
          if (m.length) it.parts = m;
          if (k === 'FC' && (e.sm.fc || []).length) it.thickness = e.sm.fc.map(num);
        }
        return it;
      }),
      raw: { rc: copy(e.rc), sm: copy(e.sm), steel: st, nums: copy(e.nums) },
      createdAt: iso(e.createdAt), updatedAt: iso(e.updatedAt),
    };
  }

  /* ---------- 프로젝트·수량선정 ---------- */
  function quantity() {
    var q = S.project.qty; if (!q || !DM.qty) return null;
    var forms = (q.forms || []).filter(function (f) { return f && f.t; }), out = { kind: q.kind === 'insp' ? '정밀안전점검' : '정밀안전진단', underground: num(q.down), aboveground: num(q.up), registryArea: num(q.reg), raw: copy(q),
      forms: forms.map(function (f) { var x = DM.qty.forms.filter(function (y) { return y[0] === f.t; })[0]; return { type: x ? x[1] : f.t, area: num(f.area) }; }) };
    var a = DM.qty.age(q.built, q.survey);
    out.built = q.built || ''; out.survey = q.survey || ''; out.age = a ? { days: a.days, years: a.y, months: a.m } : null;
    if (!forms.length) return out;
    var r = DM.qty.calc(Object.assign({}, q, { forms: forms })), b = r.base;
    out.sample = { byFloor: b.byFloor || null, byArea: b.byArea || null, total: b.n || null, forms: b.forms.map(function (f, i) { return { type: out.forms[i].type, count: f.n || null }; }) };
    out.tests = r.tests.filter(function (x) { return x.fits; }).map(function (x) {
      var c = DM.qty.codesOf ? DM.qty.codesOf(x.t).codes : x.t.codes;
      return { key: x.t.k, codes: c, name: x.t.n, perSampleFloor: x.t.per || null, rule: x.t.how || '', page: x.t.pg, on: x.on, minimum: x.sum, marked: DM.qty.marked ? DM.qty.marked(c) : null };
    });
    return out;
  }
  function project() {
    var p = S.project, conf = DM.equipConf(p), cov = {};
    (p.floors || []).forEach(function (f) { var c = p.plans && p.plans[f] && p.plans[f].covers; if (c && c.length) cov[f] = copy(c); });
    return { name: p.name, floors: DM.floorsTopDown ? DM.floorsTopDown((p.floors || []).slice()) : (p.floors || []).slice(),
      equipList: conf.list.map(function (x) { return { code: x.code, name: x.name, desc: x.desc || '', checked: !!x.checked }; }), equipColor: conf.color || '', settings: copy(p.settings), sectionCode: DM.steelCode(),
      equipPerFloor: !!(p.settings && p.settings.equipPerFloor), covers: cov, createdAt: iso(p.createdAt), updatedAt: iso(p.updatedAt) };
  }

  // 내보낼 사진·녹음 목록 [{ path, id | blob }] (경로는 '사진' 폴더 기준)
  function collect() {
    var files = [], list = seqSort(S.defects);
    list.forEach(function (d) { if (d.newPhotoId && d.photoNo) files.push({ path: '결함/' + d.photoNo + '.jpg', id: d.newPhotoId }); });
    var pics = equipPhotos(files);
    return list.reduce(function (pr, d) {
      return pr.then(function (rows) { return (DM.isSpecial(d) ? audioNames(d, files) : Promise.resolve([])).then(function (a) { rows.push(defectRow(d, a)); return rows; }); });
    }, Promise.resolve([])).then(function (defects) {
      var data = { format: FORMAT, version: FVER, app: DM.VERSION, exportedAt: new Date().toISOString(), photoRoot: '사진', labels: LABELS,
        project: project(), quantity: quantity(), defects: defects, views: views(files), rails: rails(files), deforms: deforms(files), walls: walls(files), equips: seqSort(S.equips).map(function (e) { return equipRow(e, pics); }) };
      return { data: data, files: files };
    });
  }
  function build(withPhotos, prog) {
    prog = prog || function () {};
    var nm = DM.safeName(S.project.name) + '_데이터';
    return collect().then(function (c) {
      var text = JSON.stringify(c.data, null, 2);
      if (!withPhotos) return { blob: new Blob([text], { type: 'application/json' }), name: nm + '.json', mime: 'application/json', data: c.data, photos: 0, missing: 0 };
      var w = DM.zip.writer(), done = 0, lost = [], n = c.files.length;
      w.add(nm + '/' + nm + '.json', text);
      return c.files.reduce(function (pr, f) {
        return pr.then(function () { return f.blob ? f.blob : DM.photos.blob(f.id); }).then(function (b) {
          done++; if (done % 5 === 0 || done === n) prog('사진 묶는 중… ' + done + ' / ' + n);
          if (b) w.add(nm + '/사진/' + f.path, b); else lost.push(f.path);
        });
      }, Promise.resolve()).then(function () {
        prog('파일 마무리 중…');
        return w.blob('application/zip');
      }).then(function (b) { return { blob: b, name: nm + '.zip', mime: 'application/zip', data: c.data, photos: n - lost.length, missing: lost.length, lost: lost }; });
    });
  }
  function photoCount() { // 창에 보일 사진·녹음 수 (녹음은 파일을 열지 않고 id 수로)
    var n = S.defects.filter(function (d) { return d.newPhotoId && d.photoNo; }).length;
    S.defects.forEach(function (d) { if (DM.isSpecial(d)) n += (d.audioIds || []).length; });
    if (DM.views) DM.views.all().forEach(function (v) { n += DM.views.photos(v).length; });
    if (DM.rcPhoto && DM.rcPhoto.plan) n += DM.rcPhoto.plan().length;
    if (DM.rails) n += DM.rails.all().filter(function (r) { return r.photoId; }).length;
    if (DM.deform) n += DM.deform.all().filter(function (r) { return r.photoId; }).length + DM.deform.allWalls().filter(function (r) { return r.photoId; }).length;
    return n;
  }

  function open() {
    if (!S.project) { ui.toast('열려 있는 프로젝트가 없습니다.'); return; }
    var np = photoCount(), withP = np > 0, busy = false, cache = {}, sh, native = DM.fileOut.native(), status = h('p', { class: 'sub exp-status', role: 'status' }, '');
    function run(action) {
      if (busy) return; busy = true; bSave.disabled = bShare.disabled = true;
      var prog = function (t) { status.textContent = t; }, key = withP ? 'z' : 'j';
      prog('만드는 중…');
      (cache[key] ? Promise.resolve(cache[key]) : build(withP, prog).then(function (o) { cache[key] = o; return o; })).then(function (out) {
        if (action === 'share' && !native && !DM.fileOut.canShare(out)) throw new Error('이 기기에서는 공유를 쓸 수 없습니다. [저장]을 눌러 주세요.');
        return DM.fileOut[action](out, prog).then(function (msg) { status.textContent = (out.missing ? '사진 ' + out.missing + '장을 찾지 못해 빠졌습니다. ' : '') + (msg || '공유 창을 열었습니다.') + ' (' + ui.fmtBytes(out.blob.size) + ')'; });
      }).catch(function (e) { console.error(e); status.textContent = DM.describeError ? DM.describeError(e) : String(e && e.message || e); })
        .then(function () { busy = false; bSave.disabled = bShare.disabled = false; });
    }
    var bSave = h('button', { class: 'btn primary grow', onclick: function () { run('save'); } }, native ? '다운로드 폴더에 저장' : '저장 (다운로드)');
    var bShare = h('button', { class: 'btn', onclick: function () { run('share'); } }, native ? '공유 (카톡·메일 등)' : '공유');
    var nv = DM.views ? DM.views.all().length : 0;
    var opt = h('input', { type: 'checkbox', checked: withP, disabled: !np, onchange: function (ev) { withP = ev.target.checked; status.textContent = ''; } });
    sh = ui.sheet('데이터 내보내기', h('div', { class: 'exp-body' },
      h('p', null, '결함 ' + S.defects.length + '건 · 장비조사 ' + S.equips.length + '곳' + (nv ? ' · 전경 ' + nv + '곳' : '') + ' · 사진·녹음 ' + np + '개'),
      h('p', { class: 'sub' }, '프로젝트·수량선정·결함·전경·장비조사 값을 JSON 파일 하나로 내보냅니다. 보고서 프로그램이 읽는 용도입니다.'),
      h('label', { class: 'exp-opt' }, opt,
        h('span', null, h('b', null, '사진 함께 넣기 (ZIP)'),
          h('span', { class: 'sub' }, np ? '압축을 풀면 JSON 파일과 \'사진\' 폴더 두 가지가 나옵니다. 사진 폴더 안: 결함 · 전경 · 특이결함(녹음) · 장비 항목별(배근/1. 3F/R1-1.jpg). JSON 의 사진 이름이 이 폴더 기준입니다.' : '찍은 사진이 없어 JSON 만 내보냅니다.'))),
      status), [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '닫기'), bShare, bSave]);
  }

  DM.dataExport = { build: build, open: open, FORMAT: FORMAT, VERSION: FVER };
})(window.DM = window.DM || {});
