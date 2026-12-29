/* 데이터 불러오기 (2026-12-28 사용자 "json 파일을 불러오는 기능도 추가해줘")
   [데이터 내보내기](dataexport.js)로 만든 파일을 새 프로젝트로 되살린다. 홈 [불러오기] 에서 고르면 backup.js restoreFile 이 여기로 넘긴다.
     - <현장>_데이터.json : 값만. 사진은 [사진 폴더 고르기]로 압축 푼 '사진' 폴더를 이어 줄 수 있다
     - <현장>_데이터.zip  : JSON + 사진·녹음
   JSON 에 없는 것 = 도면 그림, 이전 사진 → 불러온 뒤 도면만 다시 넣으면 마킹은 원래 자리(0~1 비율)에 보인다.
   raw 칸이 있으면 그대로 쓰고, raw 가 없던 파일(18.48.0 까지)은 보이는 값으로 되살린다.
   기존 프로젝트는 건드리지 않고 항상 새로 추가한다. 실패하면 쓰던 것만 지운다. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;

  function arr(v) { return Array.isArray(v) ? v.filter(function (x) { return x && typeof x === 'object'; }) : []; }
  function str(v) { return v == null ? '' : String(v); }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? JSON.parse(JSON.stringify(v)) : null; }
  function ms(v, d) { var t = Date.parse(v || ''); return isNaN(t) ? d : t; }
  function pos(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function hex(v) { return /^#[0-9a-f]{6}$/i.test(str(v)) ? v : ''; }
  function nid(pre) { return pre + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  function nfc(s) { return s.normalize ? s.normalize('NFC') : s; }

  /* ---------- 파일 읽기 ---------- */
  function parse(text) {
    var d; try { d = JSON.parse(String(text).replace(/^\uFEFF/, '')); } catch (e) { return null; }
    return d && d.format === DM.dataExport.FORMAT && d.project ? d : null;
  }
  // 파일 → { data, find } (데이터 내보내기 파일이 아니면 null). find(사진 경로) → Promise<Blob> | null
  function sniff(file) {
    if (/\.json$/i.test(file.name || '')) return file.text().then(function (t) {
      var d = parse(t);
      if (!d) throw new Error('[데이터 내보내기]로 만든 JSON 파일이 아닙니다. (프로젝트 내보내기 파일은 압축을 풀지 말고 ZIP 그대로 고르세요)');
      return { data: d, find: null };
    });
    return DM.zip.readBlob(file).catch(function () { return null; }).then(function (ent) { // ZIP 이 아니면 백업 쪽에서 안내
      if (!ent || ent['backup.json']) return null;
      var names = Object.keys(ent).filter(function (n) { return /\.json$/i.test(n); }).sort(function (a, b) { return a.split('/').length - b.split('/').length; });
      return names.reduce(function (p, n) {
        return p.then(function (got) { return got || ent[n].blob().then(function (b) { return b.text(); }).then(parse); });
      }, Promise.resolve(null)).then(function (d) {
        return d ? { data: d, find: finder(Object.keys(ent).map(function (n) { return { name: n, get: function () { return ent[n].blob(); } }; }), d) } : null;
      });
    });
  }
  function finder(list, d) { // 경로 끝이 '사진/결함/1.jpg' 와 같은 파일
    var root = '/' + nfc(str(d.photoRoot) || '사진') + '/', map = {};
    list.forEach(function (x) { var n = '/' + nfc(x.name), i = n.indexOf(root); if (i >= 0) map[n.slice(i + root.length)] = x.get; });
    var f = function (path) { var g = map[nfc(path)]; return g ? g() : null; };
    f.has = function (path) { return !!map[nfc(path)]; };
    return f;
  }
  function paths(d) { // JSON 이 가리키는 사진·녹음
    var out = [];
    arr(d.defects).forEach(function (x) { if (x.photoFile) out.push(x.photoFile); out = out.concat(x.audioFiles || []); });
    arr(d.views).forEach(function (x) { out = out.concat(x.photoFiles || []); });
    [d.rails, d.deforms, d.walls].forEach(function (l) { arr(l).forEach(function (x) { if (x.photoFile) out.push(x.photoFile); }); });
    arr(d.equips).forEach(function (e) { arr(e.items).forEach(function (i) { out = out.concat(i.photos || []); }); });
    return out;
  }

  /* ---------- 값 되살리기 ---------- */
  function defect(pid, x, i, pics) {
    var t = Date.now(), pl = x.plan || {}, o = {
      seq: i, floor: str(x.floor), location: x.location || '-', origNo: str(x.origNo), gridCol: str(x.gridCol), member: str(x.member), nonStructSub: x.nonStructSub || '없음',
      width: str(x.width), length: str(x.length), qty: str(x.qty || 1), progress: x.progress || '-', leak: x.leak || '-', cause: str(x.cause), remark: str(x.remark), memo: str(x.memo),
      x: pos(pl.x), y: pos(pl.y), markColor: hex(x.markColor), newPhotoId: pics[x.photoFile] || null, createdAt: ms(x.createdAt, t), updatedAt: ms(x.updatedAt, t) };
    if (Array.isArray(pl.line)) o.line = pl.line;
    if (Array.isArray(pl.area)) o.area = pl.area;
    var au = (x.audioFiles || []).map(function (p) { return pics[p]; }).filter(Boolean); if (au.length) o.audioIds = au;
    var raw = obj(x.raw);
    if (raw) return DM.newDefect(pid, Object.assign(o, raw));
    // 글자만 있는 파일: 앱 버튼 값으로 옮기되 결함표 글자가 달라지면 직접 입력으로
    var want = str(x.typeShape).replace(/\s*\(보수완료\)\s*$/, '').trim();
    var d = DM.migrateType(DM.newDefect(pid, Object.assign({}, o, { typeVer: 1, defectType: '+입력', defectSub: '없음', customType: want })));
    if (DM.excelRow(d)[4].replace(/\s*\(보수완료\)\s*$/, '') !== want) {
      var ns = DM.isNS(d) && o.nonStructSub !== '없음' ? o.nonStructSub + ' ' : '';
      d = DM.newDefect(pid, Object.assign({}, o, { defectType: '+입력', defectSub: '', customType: ns && want.indexOf(ns) === 0 ? want.slice(ns.length) : want }));
    }
    return d;
  }
  function deform(x, pics) {
    var K = DM.deform.KINDS, kind = Object.keys(K).filter(function (k) { return K[k].name === x.kind; })[0], pl = x.plan || {};
    if (!kind) return null;
    var r = { id: nid('df'), kind: kind, x: pos(pl.x), y: pos(pl.y), memo: str(x.remark), photoId: pics[x.photoFile] || '' }, raw = obj(x.raw);
    if (raw) return DM.deform.norm(Object.assign(raw, { id: r.id, kind: kind, x: r.x, y: r.y, photoId: r.photoId }));
    var ps = arr(x.points).map(function (q) { return { x: pos(q.x), y: pos(q.y), v: str(q.reading) }; });
    if (ps.length && kind === 'sag') Object.assign(r, { name: str(x.memberName), member: str(x.member), span: str(x.span), dir: x.dir || 'X', L: str(x.interval), sound: x.minorDamage === false && x.grade === 'a', p: ps });
    else if (ps.length && kind === 'settle') Object.assign(r, { member: str(x.member), dir: x.dir || 'X', span: str(x.span), l: str(x.spanLength), p: ps });
    else if (kind === 'sag') { // 옛 파일: 점 하나에 X·Y 값
      var side = function (a) { var q = arr(x.directions).filter(function (v) { return v.dir === a; })[0] || {}; return { e1: str(q.end1), c: str(q.center), e2: str(q.end2), L: str(q.interval) }; };
      Object.assign(r, { member: str(x.member), span: str(x.span), sound: x.minorDamage === false && x.grade === 'a', dx: side('X'), dy: side('Y') });
    } else if (kind === 'settle') Object.assign(r, { member: str(x.member), dir: x.dir || 'X', span: str(x.span), pts: (x.readings || []).map(str), l: str(x.spanLength) });
    else Object.assign(r, { face: str(x.face), arrow: x.arrow || '←', d: str(x.deformation), H: str(x.height) });
    if (x.grade && DM.deform.calc(r).grade !== x.grade) r.grade = x.grade; // 직접 정한 등급
    return DM.deform.norm(r);
  }
  function qty(q) {
    if (!q) return null;
    var raw = obj(q.raw); if (raw) return raw;
    var o = { kind: q.kind === '정밀안전점검' ? 'insp' : 'diag', up: str(q.aboveground), down: str(q.underground), reg: str(q.registryArea), built: str(q.built), survey: str(q.survey) };
    o.forms = arr(q.forms).map(function (f) { var x = DM.qty.forms.filter(function (y) { return y[1] === f.type; })[0]; return x ? { t: x[0], area: str(f.area) } : null; }).filter(Boolean);
    arr(q.tests).forEach(function (x) { // 기본값과 다르게 켜고 끈 시험만
      var t = DM.qty.tests.filter(function (y) { return y.k === x.key; })[0];
      if (t && !!x.on !== (t.on.split(' ').indexOf(o.kind) >= 0)) (o.use = o.use || {})[t.k] = !!x.on;
    });
    return o;
  }
  // JSON → 저장할 프로젝트·행. pics = { 사진 경로: 이미지 id }
  function convert(d, pics) {
    var j = d.project, floors = (j.floors || []).map(str).filter(Boolean);
    [d.defects, d.equips, d.views, d.rails, d.deforms, d.walls].forEach(function (l) { arr(l).forEach(function (x) { var f = str(x.floor); if (f && floors.indexOf(f) < 0) floors.push(f); }); });
    var p = DM.newProject(str(j.name).trim() || '불러온 프로젝트', floors), pid = p.id;
    p.createdAt = ms(j.createdAt, p.createdAt);
    if (j.settings) Object.assign(p.settings, obj(j.settings));
    p.settings.equipPerFloor = !!j.equipPerFloor;
    if (!j.settings) { // 예전 파일: 같은 층에 같은 번호가 있으면 천장/그 밖을 따로 매긴 현장
      var seen = {}; p.settings.splitByLocation = arr(d.defects).some(function (x) { var k = x.floor + '#' + x.no; if (seen[k]) return true; seen[k] = 1; return false; });
    }
    var list = arr(j.equipList).filter(function (x) { return x.code; }).map(function (x) {
      return { code: str(x.code), name: str(x.name), desc: str(x.desc), checked: 'checked' in x ? !!x.checked : DM.EQUIP_DEFAULTS.some(function (q) { return q.checked && q.code === x.code; }) };
    });
    var conf = DM.equipConf(p); if (list.length) conf.list = list;
    if (hex(j.equipColor)) conf.color = j.equipColor;
    if (j.sectionCode && j.sectionCode !== 'D') conf.steelCode = str(j.sectionCode);
    var q = qty(d.quantity); if (q) p.qty = q;

    function put(l, key, make) { arr(l).forEach(function (x) { var r = make(x), f = str(x.floor); if (!r || !f) return; var e = p.plans[f] = p.plans[f] || {}; (e[key] = e[key] || []).push(r); }); }
    Object.keys(j.covers || {}).forEach(function (f) { if (p.floors.indexOf(f) >= 0) (p.plans[f] = p.plans[f] || {}).covers = arr(j.covers[f]); });
    put(d.views, 'views', function (x) {
      var pl = x.plan || {}, w = { id: nid('vw'), x: pos(pl.x), y: pos(pl.y), a: pos(x.angle) || 0, photoIds: (x.photoFiles || []).map(function (f) { return pics[f]; }).filter(Boolean), memo: str(x.memo) };
      if (x.name && x.name !== '전경' + x.no) w.name = str(x.name);
      return w;
    });
    put(d.rails, 'rails', function (x) { return { id: nid('rl'), x: pos(x.x), y: pos(x.y), h: str(x.heightMm), photoId: pics[x.photoFile] || '' }; });
    put(d.deforms, 'deforms', function (x) { return deform(x, pics); });
    put(d.walls, 'walls', function (x) {
      var pl = x.plan || {};
      return { id: nid('mw'), x1: pos(pl.x1), y1: pos(pl.y1), x2: pos(pl.x2), y2: pos(pl.y2), wk: x.type || '허리벽', code: str(x.code), t: str(x.thickness), H: str(x.height), st: str(x.state),
        fin: str(x.mortar), gap: str(x.gap), joint: str(x.joint), memo: str(x.remark), photoId: pics[x.photoFile] || '' };
    });

    var defects = arr(d.defects).map(function (x, i) { return defect(pid, x, i, pics); });
    // 항목 열쇠·박스 번호는 '지금 연 프로젝트' 기준 함수라 잠깐 이 프로젝트를 연 것으로 두고 계산한다 (기다림 없이 끝남)
    var keepP = S.project, keepE = S.equips, equips, src = arr(d.equips);
    try {
      S.project = p;
      equips = S.equips = src.map(function (x, i) {
        var pl = x.plan || {}, b = pl.box || {}, raw = x.raw || {}, t = Date.now(), nums = {}, its = arr(x.items);
        its.forEach(function (it) { if (it.numbers && !x.structure) nums[it.code] = str(it.numbers); });
        var e = DM.newEquip(pid, { seq: i, floor: str(x.floor), codes: its.map(function (it) { return str(it.code); }), nums: nums, member: str(x.member), gridCol: str(x.gridCol), remark: str(x.remark), color: hex(x.color) || conf.color,
          x: pos(pl.x), y: pos(pl.y), bx: pos(b.x), by: pos(b.y), boxManual: !!b.manual, createdAt: ms(x.createdAt, t), updatedAt: ms(x.updatedAt, t) });
        if (obj(raw.nums)) e.nums = obj(raw.nums);
        ['rc', 'sm', 'steel'].forEach(function (k) { var v = obj(raw[k]); if (v) e[k] = v; });
        var ph = [];
        its.forEach(function (it) { var k = e.sm ? DM.stmark.keyOf(it.code) : DM.rebar.keyOf(it.code); (it.photos || []).forEach(function (f) { if (k && pics[f]) ph.push({ id: pics[f], k: k, at: t }); }); });
        if (ph.length) e.rcPhotos = ph;
        return e;
      });
      // 내보낸 박스 번호와 다르면 직접 정한 번호로 (앞에서부터 하나씩: 뒤 번호는 거기서 이어짐)
      DM.renumberEquips(equips, p.floors, p.settings.equipPerFloor);
      equips.slice().sort(function (a, b) { return a.seq - b.seq; }).forEach(function (e) {
        var x = src[equips.indexOf(e)], ch = false;
        arr(x.items).forEach(function (it) { if (it.box > 0 && e.codeNo && e.codeNo[it.code] && e.codeNo[it.code] !== it.box) { (e.labelNo = e.labelNo || {})[it.code] = it.box; ch = true; } });
        if (ch) DM.renumberEquips(equips, p.floors, p.settings.equipPerFloor);
      });
    } finally { S.project = keepP; S.equips = keepE; }
    return { project: p, defects: defects, equips: equips };
  }

  /* ---------- 저장 ---------- */
  function imageRec(path, b, pid) {
    if (/^특이결함\//.test(path)) {
      var ex = (path.match(/\.(\w+)$/) || [])[1], ty = { m4a: 'audio/mp4', mp4: 'audio/mp4', webm: 'audio/webm', ogg: 'audio/ogg', wav: 'audio/wav', mp3: 'audio/mpeg' }[ex] || 'audio/mp4';
      return Promise.resolve({ id: DM.uid('aud_'), projectId: pid, kind: 'audio', blob: new Blob([b], { type: ty }), dur: 0, createdAt: Date.now() });
    }
    var jpg = new Blob([b], { type: 'image/jpeg' }), MAX = 4096;
    return DM.photos.compress(jpg, { maxEdge: MAX, quality: 0.9 }).then(function (r) { // 이미 줄여 둔 사진이라 원본 그대로 두고 작은 그림만 만든다
      var big = Math.max(r.w, r.h) >= MAX ? r.blob : jpg;
      return { id: DM.uid('img_'), projectId: pid, kind: 'photo', blob: big, thumb: r.thumb, w: r.w, h: r.h, bytes: big.size, createdAt: Date.now() };
    });
  }
  function run(info, prog) {
    prog = prog || function () {};
    var d = info.data, all = paths(d), pics = {}, made = null, tmpPid = 'p_import_' + Date.now(), recs = [], miss = 0, n = 0;
    return S._q.then(null, function () {}).then(function () {
      return all.reduce(function (pr, path) {
        return pr.then(function () {
          var g = info.find && info.find(path); n++;
          if (!g) { miss++; return; }
          return g.then(function (b) { return imageRec(path, b, tmpPid); }).then(function (r) {
            pics[path] = r.id; recs.push(r.id);
            return DM.db.put('images', r);
          }, function () { miss++; }).then(function () { if (n % 3 === 0 || n === all.length) prog('사진 넣는 중… ' + n + ' / ' + all.length); });
        });
      }, Promise.resolve());
    }).then(function () {
      prog('조사표 넣는 중…');
      made = convert(d, pics);
      return DM.db.all('projects');
    }).then(function (ps) {
      var base = made.project.name, nm = base, i = 1;
      while (ps.some(function (p) { return p.name === nm; })) nm = base + ' (불러옴' + (i > 1 ? ' ' + i : '') + ')', i++;
      made.project.name = nm;
      return recs.reduce(function (pr, id) { // 임시 주인 → 새 프로젝트
        return pr.then(function () { return DM.db.get('images', id); }).then(function (r) { r.projectId = made.project.id; return DM.db.put('images', r); });
      }, Promise.resolve());
    }).then(function () { return DM.db.putMany('defects', made.defects); })
      .then(function () { return DM.db.putMany('equips', made.equips); })
      .then(function () { return DM.db.put('projects', made.project); })
      .catch(function (e) {
        var no = function () {};
        return DM.db.deleteProject(tmpPid).then(no, no).then(function () { return made && DM.db.deleteProject(made.project.id).then(no, no); }).then(function () { throw e; });
      }).then(function () { return S.openProject(made.project.id); })
      .then(function () { return { project: S.project, photos: recs.length, missing: miss }; });
  }

  /* ---------- 화면 ---------- */
  function ask(info) {
    var d = info.data, all = paths(d), sh, busy = false, status = h('p', { class: 'sub exp-status', role: 'status' }, ''), ph = h('p', null, '');
    function cnt(l) { return arr(l).length; }
    function paint() {
      var ok = info.find ? all.filter(info.find.has).length : 0;
      ph.textContent = !all.length ? '사진 없음' : '사진·녹음 ' + all.length + '개 중 ' + ok + '개 찾음' + (ok < all.length ? ' — 나머지는 사진 없이 값만 들어갑니다.' : '');
    }
    function pickDir() {
      var inp = h('input', { type: 'file', multiple: true, class: 'hidden' }); inp.webkitdirectory = true;
      document.body.appendChild(inp);
      inp.addEventListener('change', function () {
        var l = [].slice.call(inp.files || []); inp.remove(); if (!l.length) return;
        info.find = finder(l.map(function (f) { return { name: f.webkitRelativePath || f.name, get: function () { return Promise.resolve(f); } }; }), d); paint();
        if (!all.some(info.find.has)) status.textContent = '고른 폴더에서 사진을 찾지 못했습니다. \'' + (d.photoRoot || '사진') + '\' 폴더나 그 위 폴더를 골라 주세요.'; else status.textContent = '';
      });
      inp.click();
    }
    function go() {
      if (busy) return; busy = true; btns(true);
      run(info, function (t) { status.textContent = t; }).then(function (r) {
        sh.close(); ui.toast('"' + r.project.name + '" 을(를) 불러왔습니다.' + (r.missing ? ' 사진 ' + r.missing + '개는 없어서 빠졌습니다.' : '') + ' 도면은 위치도에서 다시 넣어 주세요.', 6000); DM.go('home');
      }).catch(function (e) { console.error(e); status.textContent = '불러오지 못했습니다: ' + DM.describeError(e); busy = false; btns(false); });
    }
    function btns(off) { [].slice.call(sh.box.querySelectorAll('.btn')).forEach(function (b) { b.disabled = off; }); }
    var C = window.Capacitor, native = C && C.isNativePlatform && C.isNativePlatform(), canDir = !native && all.length && 'webkitdirectory' in document.createElement('input');
    var extra = [['전경', d.views], ['난간', d.rails], ['변위·변형', d.deforms], ['채움벽·허리벽', d.walls]].filter(function (x) { return cnt(x[1]); }).map(function (x) { return ' · ' + x[0] + ' ' + cnt(x[1]) + '곳'; }).join('');
    paint();
    sh = ui.sheet('데이터 불러오기', h('div', { class: 'exp-body' },
      h('p', null, h('b', null, str(d.project.name))),
      h('p', { class: 'sub' }, '내보낸 때: ' + (ms(d.exportedAt, 0) ? new Date(ms(d.exportedAt)).toLocaleString('ko-KR') : '-') + ' (앱 v' + (d.app || '?') + ')'),
      h('p', null, '결함 ' + cnt(d.defects) + '건 · 장비조사 ' + cnt(d.equips) + '곳' + extra + ' · 층 ' + (d.project.floors || []).join(', ')),
      ph,
      canDir ? h('button', { class: 'btn small', onclick: pickDir }, '사진 폴더 고르기') : null,
      h('p', { class: 'sub' }, '새 프로젝트로 추가하고, 지금 있는 프로젝트는 그대로 둡니다. 도면 그림과 이전 사진은 이 파일에 없으므로, 불러온 뒤 위치도에서 도면을 다시 넣어 주세요. 마킹 자리는 그대로 들어 있습니다.'),
      status), [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '취소'), h('button', { class: 'btn primary grow', onclick: go }, '불러오기')]);
  }

  DM.dataImport = { sniff: sniff, run: run, ask: ask };
})(window.DM = window.DM || {});
