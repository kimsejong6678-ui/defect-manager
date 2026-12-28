/* 앱 상태 + 저장. 변경된 행만 IndexedDB 에 기록하며, 저장 실패는 절대 삼키지 않고 status 로 UI 에 알린다. */
(function (DM) {
  'use strict';
  // layout: 'auto'(화면 크기로 판단) | 'phone'(좁은 화면 배치) | 'wide'(넓은 화면 배치), uiScale: 글자·버튼 배율
  var DEFAULTS = { photoMaxEdge: 1920, photoQuality: 0.82, planMaxEdge: 6144, planQuality: 0.9, layout: 'auto', uiScale: 1 };
  var S = DM.store = {
    settings: Object.assign({}, DEFAULTS), project: null, defects: [], equips: [], persisted: false,
    status: { state: 'idle', msg: '', at: 0 }, unsaved: false,
    _undo: [], _redo: [], _q: Promise.resolve(), _subs: [], _statusSubs: [],
  };
  // 이미지를 참조하는 모듈은 여기에 등록해야 '사진 정리'에서 지워지지 않는다. fn(project, defects) → imageId 배열
  DM.imageRefProviders = [function (p, ds) {
    var ids = [];
    ds.forEach(function (d) { if (d.oldPhotoId) ids.push(d.oldPhotoId); if (d.newPhotoId) ids.push(d.newPhotoId); (d.audioIds || []).forEach(function (a) { ids.push(a); }); });
    Object.keys(p.plans || {}).forEach(function (f) {
      var v = p.plans[f] || {}; ['base', 'equip', 'baseSrc', 'equipSrc'].forEach(function (k) { if (v[k]) ids.push(v[k]); });
      // PC 판 '실 명 숨기기' 전 원래 도면 (되돌리기용, 18.35.0) — 태블릿에서 백업을 열어도 지우지 않는다
      if (v.hideOrig) ['base', 'baseSrc'].forEach(function (k) { if (v.hideOrig[k]) ids.push(v.hideOrig[k]); });
      (v.views || []).forEach(function (w) { if (w.photoId) ids.push(w.photoId); (w.photoIds || []).forEach(function (x) { ids.push(x); }); });
    });
    return ids;
  }];

  S.on = function (fn) { S._subs.push(fn); };
  S.onStatus = function (fn) { S._statusSubs.push(fn); };
  S.emit = function () { S._subs.forEach(function (f) { try { f(); } catch (e) { console.error(e); } }); };
  S.setStatus = function (state, msg) {
    S.status = { state: state, msg: msg || '', at: Date.now() };
    S._statusSubs.forEach(function (f) { try { f(S.status); } catch (e) { console.error(e); } });
  };
  // 쓰기 직렬화. 실패하면 unsaved 표시 → [다시 저장]이 성공할 때까지 오류 상태(배너)를 유지한다.
  // (이후 다른 쓰기가 성공해도 '저장 중…'/'저장됨'으로 덮어써 배너가 사라지면 안 된다)
  var keepGoing = function () {}; // 실패는 _write 가 status(배너)로 이미 알렸다
  S._lastErr = '';
  // 프로젝트 마지막 변경 시각(행 수정·삭제 포함) → meta 'changedAt:<id>'. 홈의 '백업 뒤 바뀐 내용' 표시용
  // (연속 저장은 1.5초 모아서 마지막 변경 시각 하나만 기록)
  var lastMark = {}, markTimer = {};
  function markChanged(pid) {
    lastMark[pid] = Date.now();
    if (markTimer[pid]) return;
    markTimer[pid] = setTimeout(function () {
      markTimer[pid] = null;
      DM.db.setMeta('changedAt:' + pid, lastMark[pid]).catch(function () {});
    }, 1500);
  }
  S._write = function (fn) {
    if (!S.unsaved) S.setStatus('saving');
    var p = S._q.then(fn), pid = S.project && S.project.id;
    S._q = p.then(function () {
      if (pid) markChanged(pid);
      if (S.unsaved) S.setStatus('error', S._lastErr); else S.setStatus('saved');
    }, function (err) {
      S.unsaved = true; S._lastErr = DM.describeError(err); S.setStatus('error', S._lastErr);
    });
    return p;
  };
  S.retrySave = function () {
    if (!S.project) return Promise.resolve();
    S.unsaved = false; // 이번 쓰기가 성공하면 '저장됨', 실패하면 _write 가 다시 unsaved/오류로 표시
    var pid = S.project.id, proj = S.project, rows = S.defects, eqs = S.equips;
    return S._write(function () {
      return DM.db.put('projects', proj).then(function () { return DM.db.replaceMany(pid, { defects: rows, equips: eqs }); });
    });
  };

  S.init = function () {
    return DM.db.open().then(function () { return DM.db.getMeta('settings', null); }).then(function (s) {
      if (s) Object.assign(S.settings, s);
      if (navigator.storage && navigator.storage.persist) {
        return navigator.storage.persist().then(function (ok) { S.persisted = !!ok; }, function () {});
      }
    }).then(function () { return DM.db.getMeta('lastProjectId', null); }).then(function (id) {
      return id ? S.openProject(id).catch(function () { S.project = null; }) : null;
    }).then(function () { S.setStatus('saved'); });
  };
  S.saveSettings = function (patch) { Object.assign(S.settings, patch); return S._write(function () { return DM.db.setMeta('settings', S.settings); }); };
  S.estimate = function () {
    if (!(navigator.storage && navigator.storage.estimate)) return Promise.resolve(null);
    return navigator.storage.estimate().then(function (e) { return { usage: e.usage || 0, quota: e.quota || 0, persisted: S.persisted }; });
  };

  /* ---- 프로젝트 ---- */
  S.listProjects = function () {
    return DM.db.all('projects').then(function (ps) {
      return Promise.all(ps.map(function (p) {
        return Promise.all([DM.db.count('defects', p.id), DM.db.count('equips', p.id)]).then(function (n) { return Object.assign({}, p, { defectCount: n[0], equipCount: n[1] }); });
      }));
    }).then(function (ps) { return ps.sort(function (a, b) { return b.updatedAt - a.updatedAt; }); });
  };
  S.createProject = function (name, floors) {
    var p = DM.newProject(name, floors);
    return S._write(function () { return DM.db.put('projects', p); }).then(function () { return S.openProject(p.id); });
  };
  S.openProject = function (id) {
    return Promise.all([DM.db.get('projects', id), DM.db.byProject('defects', id), DM.db.byProject('equips', id)]).then(function (r) {
      if (!r[0]) throw new Error('프로젝트를 찾을 수 없습니다.');
      DM.photos.revokeAll();
      S.project = r[0]; S._undo = []; S._redo = [];
      DM.equipConf(S.project); // 이전 버전 프로젝트에는 장비 목록이 없으므로 기본값 (다음 저장 때 함께 저장)
      S.defects = r[1].sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); });
      // 이전 버전에서 매긴 사진번호(P-001 방식) 등을 지금 규칙으로 정리해 둔다 (바뀐 행만 저장, 실행 취소 기록 없음)
      var rn = DM.renumber(S.defects, !!(S.project.settings && S.project.settings.splitByLocation));
      S.defects = rn.list;
      S.defects.forEach(function (d) { var old = d.typeShape; DM.refreshType(d); if (d.typeShape !== old && rn.changed.indexOf(d) < 0) rn.changed.push(d); }); // 유형 문구 규칙 변경 반영 (예: 보수완료)
      if (rn.changed.length) S._write(function () { return DM.db.putMany('defects', rn.changed); }).catch(keepGoing);
      S.equips = r[2].sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); });
      // 장비 박스 번호(코드별, 18.41.0)를 지금 규칙으로 계산해 둔다 (바뀐 행만 저장)
      var re = DM.renumberEquips(S.equips, S.project.floors, !!S.project.settings.equipPerFloor); S.equips = re.list;
      if (re.changed.length) S._write(function () { return DM.db.putMany('equips', re.changed); }).catch(keepGoing);
      return DM.db.setMeta('lastProjectId', id);
    }).then(function () { S.emit(); });
  };
  S.saveProject = function () {
    S.project.updatedAt = Date.now();
    var snap = S.project; S.emit();
    return S._write(function () { return DM.db.put('projects', snap); }).catch(keepGoing);
  };
  S.deleteProject = function (id) {
    var cur = S.project && S.project.id === id;
    return S._write(function () { return DM.db.deleteProject(id); }).then(function () {
      if (cur) { S.project = null; S.defects = []; S.equips = []; DM.photos.revokeAll(); return DM.db.setMeta('lastProjectId', null); }
    }).then(function () { S.emit(); });
  };
  S.addFloor = function (name) {
    name = String(name || '').trim();
    if (!name) throw new Error('층 이름을 입력해 주세요.');
    if (S.project.floors.indexOf(name) >= 0) throw new Error('이미 있는 층입니다.');
    S.project.floors.push(name); S.project.activeFloor = name;
    return S.saveProject();
  };
  S.setActiveFloor = function (f) { S.project.activeFloor = f; return S.saveProject(); };

  /* ---- 층 관리 ----
     층 이름은 결함·장비 행의 floor 값과 도면(plans) 키에 함께 쓰이므로 반드시 여기서 한꺼번에 바꾼다.
     층 구조를 바꾸면 실행 취소 기록은 비운다(이전 기록을 되돌리면 없는 층의 행이 생기므로). */
  function floorCheck(name) {
    name = String(name || '').trim().replace(/\s+/g, ' ');
    if (!name) throw new Error('층 이름을 입력해 주세요.');
    return name;
  }
  function floorChanged(rowsD, rowsE) {
    S._undo = []; S._redo = [];
    S.project.updatedAt = Date.now();
    var r = DM.renumberEquips(S.equips, S.project.floors, !!S.project.settings.equipPerFloor); S.equips = r.list; // 장비 번호는 층 순서를 따른다
    var proj = S.project, eqs = rowsE.concat(r.changed.filter(function (e) { return rowsE.indexOf(e) < 0; }));
    S.emit();
    return S._write(function () {
      return DM.db.put('projects', proj).then(function () { return DM.db.putMany('defects', rowsD); }).then(function () { return DM.db.putMany('equips', eqs); });
    }).catch(keepGoing);
  }
  S.renameFloor = function (from, to) {
    to = floorCheck(to);
    var p = S.project;
    if (from === to) return Promise.resolve();
    if (p.floors.indexOf(to) >= 0) throw new Error('이미 있는 층 이름입니다: ' + to);
    p.floors[p.floors.indexOf(from)] = to;
    if (p.activeFloor === from) p.activeFloor = to;
    if (p.plans && p.plans[from]) { p.plans[to] = p.plans[from]; delete p.plans[from]; }
    var now = Date.now();
    var ds = S.defects.filter(function (d) { return d.floor === from; }), es = S.equips.filter(function (e) { return e.floor === from; });
    ds.concat(es).forEach(function (x) { x.floor = to; x.updatedAt = now; });
    return floorChanged(ds, es);
  };
  // 층 삭제: 그 층의 결함·장비 행도 함께 삭제 (도면 이미지는 '사진 정리'에서 지워진다)
  S.removeFloor = function (name) {
    var p = S.project;
    if (p.floors.length <= 1) throw new Error('층은 1개 이상 있어야 합니다.');
    var dIds = S.defects.filter(function (d) { return d.floor === name; }).map(function (d) { return d.id; });
    var eIds = S.equips.filter(function (e) { return e.floor === name; }).map(function (e) { return e.id; });
    p.floors = p.floors.filter(function (f) { return f !== name; });
    if (p.plans) delete p.plans[name];
    if (p.activeFloor === name) p.activeFloor = p.floors[0];
    S.defects = S.defects.filter(function (d) { return d.floor !== name; });
    S.equips = S.equips.filter(function (e) { return e.floor !== name; });
    var done = floorChanged([], []);
    return S._write(function () { return DM.db.delMany('defects', dIds).then(function () { return DM.db.delMany('equips', eIds); }); }).catch(keepGoing).then(function () { return done; });
  };
  S.setFloorOrder = function (list) {
    var p = S.project;
    if (list.length !== p.floors.length || list.some(function (f) { return p.floors.indexOf(f) < 0; })) throw new Error('층 목록이 맞지 않습니다.');
    p.floors = list.slice();
    return floorChanged([], []);
  };
  S.floorUsage = function (name) {
    var pl = (S.project.plans || {})[name] || {};
    return {
      defects: S.defects.filter(function (d) { return d.floor === name; }).length,
      equips: S.equips.filter(function (e) { return e.floor === name; }).length,
      plan: !!pl.base, equipPlan: !!pl.equip,
    };
  };
  // 여러 쪽 도면 일괄 등록: entries [{name, rec}] 순서대로 층을 만들거나(없으면 뒤에 추가) 그 층 도면을 바꾼다.
  // 새 프로젝트의 비어 있는 기본 층(행·도면 없음)은 도면 층으로 대체한다.
  // src: 원본 PDF 레코드(kind 'plansrc', 18.34.0) — 같은 파일을 이미 보관 중이면 그것을 다시 쓴다
  S.importFloorPlans = function (entries, src) {
    var p = S.project;
    var same = src && Object.keys(p.plans || {}).map(function (f) { var v = p.plans[f] || {}; return [v.baseSrcInfo, v.equipSrcInfo]; })
      .reduce(function (a, x) { return a.concat(x); }, []).filter(function (x) { return x && x.name === src.name && x.bytes === src.bytes; })[0];
    var srcId = src ? (same ? same.id : src.id) : null;
    return entries.reduce(function (ch, en) {
      return ch.then(function () { return S._write(function () { return DM.db.put('images', en.rec); }); });
    }, src && !same ? S._write(function () { return DM.db.put('images', src); }) : Promise.resolve()).then(function () {
      var names = entries.map(function (en) { return en.name; });
      var empty = p.floors.filter(function (f) { var u = S.floorUsage(f); return names.indexOf(f) < 0 && !u.defects && !u.equips && !u.plan && !u.equipPlan; });
      if (empty.length === p.floors.length) { p.floors = []; if (p.plans) empty.forEach(function (f) { delete p.plans[f]; }); }
      p.plans = p.plans || {};
      var added = entries.some(function (en) { return p.floors.indexOf(en.name) < 0; });
      entries.forEach(function (en) {
        if (p.floors.indexOf(en.name) < 0) p.floors.push(en.name);
        var e = p.plans[en.name] = p.plans[en.name] || {};
        e.base = en.rec.id;
        if (srcId) { e.baseSrc = srcId; e.baseSrcInfo = { id: srcId, name: src.name, bytes: src.bytes }; } else { delete e.baseSrc; delete e.baseSrcInfo; }
      });
      if (added) p.floors = DM.floorsTopDown(p.floors); // 새 층이 생기면 높이 순(위층 먼저, 상부는 그 층 바로 위) — 18.40.0. 캐드 도면 순서는 상관없음
      if (p.floors.indexOf(p.activeFloor) < 0) p.activeFloor = entries[0].name;
      return floorChanged([], []);
    });
  };
  // 층 도면 지정/삭제. rec: 저장할 이미지 레코드(null 이면 도면 해제). 이전 도면 이미지는 '사진 정리'에서 지워진다.
  // kind: 'base' = 결함 위치도 도면, 'equip' = 장비조사 위치도 전용 도면(없으면 결함 위치도 도면을 함께 쓴다)
  S.setPlan = function (floor, rec, kind) {
    var p = S.project, k = kind || 'base', src = rec && rec._src;
    if (rec) delete rec._src;
    // 원본 PDF (rec._src): 같은 파일을 여러 층에 쓰면 한 번만 저장 (이름·크기가 같고 아직 쓰는 것)
    var same = src && Object.keys(p.plans || {}).map(function (f) { var v = p.plans[f] || {}; return [v.baseSrcInfo, v.equipSrcInfo]; })
      .reduce(function (a, x) { return a.concat(x); }, []).filter(function (x) { return x && x.name === src.name && x.bytes === src.bytes; })[0];
    var put = rec ? S._write(function () {
      return DM.db.put('images', rec).then(function () { return src && !same ? DM.db.put('images', src) : null; });
    }) : Promise.resolve();
    return put.then(function () {
      p.plans = p.plans || {};
      var e = p.plans[floor] = p.plans[floor] || {};
      if (rec) e[k] = rec.id; else delete e[k];
      if (src) { e[k + 'Src'] = same ? same.id : src.id; e[k + 'SrcInfo'] = { id: e[k + 'Src'], name: src.name, bytes: src.bytes }; }
      else { delete e[k + 'Src']; delete e[k + 'SrcInfo']; }
      return S.saveProject();
    });
  };

  /* ---- 결함 행 ---- */
  // 실행 취소 스냅샷: 결함 행 + 장비조사 행 + 번호 매기기에 영향을 주는 프로젝트 설정(위치별 번호 분리)
  // 결함·장비가 한 실행 취소 기록을 함께 쓴다(어느 탭에서 눌러도 마지막 작업부터 되돌린다).
  /* 보조 기기(블루투스)에서 들어온 변경(내용 수정·마킹 추가·사진)은 원본 기기의 실행 취소 대상이 아니다.
     - 원격 변경은 스냅샷을 남기지 않고(opt.remote), 바뀐 행 id 와 시각을 S._rt 에 적는다.
     - 되돌릴 때 스냅샷 시각 뒤에 원격으로 바뀐 행은 지금 상태 그대로 둔다(원격 추가 행도 유지). */
  S._rt = {};
  S.markRemote = function (ids) { var t = Date.now(); (ids || []).forEach(function (id) { if (id) S._rt[id] = t; }); };
  // 층 도면에 붙은 값(덮개 covers · 전경 views · DXF 기준점 cad)도 실행 취소 스냅샷에 넣는다
  function planAll(key) { var o = {}, pl = S.project.plans || {}; Object.keys(pl).forEach(function (f) { var v = pl[f] && pl[f][key]; if (v && (!Array.isArray(v) || v.length)) o[f] = v; }); return o; }
  function coversAll() { return planAll('covers'); }
  S._snap = function (conf) { var q = conf ? DM.equipConf(S.project) : null; return JSON.stringify({ q: q ? { list: q.list, steelCode: q.steelCode } : undefined, t: Date.now(), d: S.defects, e: S.equips, c: coversAll(), v: planAll('views'), k: planAll('cad'), r: planAll('rails'), f: planAll('deforms'), w: planAll('walls'), split: !!S.project.settings.splitByLocation, eqf: !!S.project.settings.equipPerFloor }); };
  S.pushSnapshot = function (opt) { if (opt && opt.remote) return; S._undo.push(S._snap()); if (S._undo.length > 30) S._undo.shift(); S._redo = []; };
  // 스냅샷 행 목록에 그 뒤의 원격 변경을 얹는다
  function keepRemote(snapRows, t) {
    var hot = Object.keys(S._rt).filter(function (id) { return S._rt[id] > t; });
    if (!hot.length) return snapRows;
    var cur = {}; S.defects.forEach(function (d) { cur[d.id] = d; });
    var out = [], seen = {};
    snapRows.forEach(function (d) {
      seen[d.id] = 1;
      if (hot.indexOf(d.id) < 0) out.push(d);
      else if (cur[d.id]) out.push(JSON.parse(JSON.stringify(cur[d.id])));
    });
    hot.forEach(function (id) { if (!seen[id] && cur[id]) out.push(JSON.parse(JSON.stringify(cur[id]))); });
    out.sort(function (a, b) { return a.seq - b.seq; });
    return out;
  }
  S._restore = function (json) {
    var s = JSON.parse(json), proj = S.project, pid = proj.id;
    if (Array.isArray(s)) s = { d: s, split: !!proj.settings.splitByLocation }; // 이전 형식 호환
    var splitChanged = !!proj.settings.splitByLocation !== s.split || (s.eqf != null && !!proj.settings.equipPerFloor !== s.eqf);
    var merged = keepRemote(s.d, s.t || 0);
    if (merged !== s.d) merged = DM.renumber(merged, !!s.split).list;
    s.d = merged;
    var sets = { defects: s.d };
    S.defects = s.d; proj.settings.splitByLocation = s.split; if (s.eqf != null) proj.settings.equipPerFloor = s.eqf;
    if (s.e) { S.equips = s.e; sets.equips = s.e; }
    if (s.c && JSON.stringify(s.c) !== JSON.stringify(coversAll())) { // 덮개 위치(층별 사각형)도 함께 되돌린다
      proj.plans = proj.plans || {};
      Object.keys(proj.plans).forEach(function (f) { if (proj.plans[f]) delete proj.plans[f].covers; });
      Object.keys(s.c).forEach(function (f) { (proj.plans[f] = proj.plans[f] || {}).covers = s.c[f]; });
      splitChanged = true;
    }
    [['v', 'views'], ['k', 'cad'], ['r', 'rails'], ['f', 'deforms'], ['w', 'walls']].forEach(function (kk) { // 전경·DXF 기준점 (18.26.0 이전 스냅샷에는 없음 → 그대로), 난간·변형·조적벽 (2026-12-28: 빠져 있어 취소가 안 들었음)
      var sv = s[kk[0]];
      if (!sv || JSON.stringify(sv) === JSON.stringify(planAll(kk[1]))) return;
      proj.plans = proj.plans || {};
      Object.keys(proj.plans).forEach(function (f) { if (proj.plans[f]) delete proj.plans[f][kk[1]]; });
      Object.keys(sv).forEach(function (f) { (proj.plans[f] = proj.plans[f] || {})[kk[1]] = sv[f]; });
      splitChanged = true;
    });
    if (s.q) { var qc = DM.equipConf(proj); qc.list = s.q.list; if (s.q.steelCode) qc.steelCode = s.q.steelCode; else delete qc.steelCode; splitChanged = true; } // 장비 목록 저장을 되돌림
    if (splitChanged) proj.updatedAt = Date.now();
    S.emit();
    return S._write(function () {
      return (splitChanged ? DM.db.put('projects', proj) : Promise.resolve()).then(function () { return DM.db.replaceMany(pid, sets); });
    }).catch(keepGoing);
  };
  function step(from, to) { if (!from.length) return Promise.resolve(); var s = from.pop(); to.push(S._snap(!!JSON.parse(s).q)); return S._restore(s); }
  S.undo = function () { return step(S._undo, S._redo); };
  S.redo = function () { return step(S._redo, S._undo); };

  S._commit = function (touched) { // 번호 재정렬 후 바뀐 행만 저장
    var r = DM.renumber(S.defects, !!S.project.settings.splitByLocation);
    S.defects = r.list;
    var set = r.changed.slice();
    touched.forEach(function (d) { if (set.indexOf(d) < 0) set.push(d); });
    S.emit();
    return S._write(function () { return DM.db.putMany('defects', set); }).catch(keepGoing);
  };
  // others: 함께 바꿀 다른 행 [{id, patch}] (예: 위치도 번호 원 자동 재배치) — 실행 취소 한 번에 함께 되돌아간다
  // opt.remote: 보조 기기에서 온 변경 → 실행 취소 기록 없이, 원격 변경으로 표시
  S.addDefect = function (patch, others, opt) {
    S.pushSnapshot(opt);
    var d = DM.newDefect(S.project.id, Object.assign({ floor: S.project.activeFloor }, patch || {})), at = -1;
    S.defects.forEach(function (x, i) { if (x.floor === d.floor) at = i; });
    S.defects.splice(at < 0 ? S.defects.length : at + 1, 0, d);
    d.seq = at < 0 ? 1e9 : S.defects[at].seq + 0.5;
    if (opt && opt.remote) S.markRemote([d.id].concat((others || []).map(function (u) { return u.id; })));
    return S._commit([d].concat(applyPatches(others))).then(function () { return d; });
  };
  // 여러 행 한꺼번에 추가 (예전 위치도 마킹 가져오기, PC 판) — 층마다 그 층의 마지막 행 뒤에 주어진 순서대로. 실행 취소 한 번.
  S.addDefects = function (patches) {
    if (!patches || !patches.length) return Promise.resolve([]);
    S.pushSnapshot();
    var out = [], tick = 0;
    patches.forEach(function (patch) {
      var d = DM.newDefect(S.project.id, Object.assign({ floor: S.project.activeFloor }, patch)), at = -1;
      S.defects.forEach(function (x, i) { if (x.floor === d.floor) at = i; });
      S.defects.splice(at < 0 ? S.defects.length : at + 1, 0, d);
      d.seq = (at < 0 ? 1e9 : S.defects[at].seq) + 1e-4 * (++tick);
      out.push(d);
    });
    return S._commit(out).then(function () { return out; });
  };
  function applyPatches(list) {
    var now = Date.now(), out = [];
    (list || []).forEach(function (u) {
      var x = S.defects.find(function (r) { return r.id === u.id; });
      if (x) { Object.assign(x, u.patch); x.updatedAt = now; out.push(x); }
    });
    return out;
  }
  // 여러 행의 위치 관련 값만 한 번에 바꾼다(층·유형 변경용 아님). 실행 취소 한 번.
  S.updateDefects = function (list) {
    if (!list || !list.length) return Promise.resolve();
    S.pushSnapshot();
    return S._commit(applyPatches(list));
  };
  S.updateDefect = function (id, patch, opt) {
    var d = S.defects.find(function (x) { return x.id === id; });
    if (!d) return Promise.resolve();
    var differs = Object.keys(patch).some(function (k) { return JSON.stringify(d[k]) !== JSON.stringify(patch[k]); });
    if (!differs) return Promise.resolve(); // 바뀐 게 없으면 실행 취소 기록도 쓰기도 하지 않는다
    S.pushSnapshot(opt);
    if (opt && opt.remote) S.markRemote([id]);
    var floorChanged = patch.floor != null && patch.floor !== d.floor;
    // 다른 층으로 옮기면 이전 층 도면 기준 좌표는 의미가 없으므로 '위치 미지정'으로 (새 좌표를 함께 준 경우 제외)
    if (floorChanged && (!('x' in patch) || (patch.x === d.x && patch.y === d.y))) { patch = Object.assign({}, patch, { x: null, y: null, lox: null, loy: null, loManual: false, area: null, line: null, tie: false }); }
    Object.assign(d, patch); DM.refreshType(d); d.updatedAt = Date.now();
    if (floorChanged) d.seq = 1e9; // 옮겨간 층의 맨 아래에 붙인다
    return S._commit([d]);
  };
  S.removeDefects = function (ids, opt) {
    S.pushSnapshot(opt);
    if (opt && opt.remote) S.markRemote(ids);
    S.defects = S.defects.filter(function (d) { return ids.indexOf(d.id) < 0; });
    var p = S._commit([]);
    return S._write(function () { return DM.db.delMany('defects', ids); }).catch(keepGoing).then(function () { return p; });
  };
  S.renumber = function () { S.pushSnapshot(); return S._commit([]); };
  // 한 층의 행 순서를 ids 순서로 바꾼다(위치도 경로 재정렬 등). 번호는 순서(seq)에서 DM.renumber 가 매기므로
  // 결함표 No 와 위치도 번호가 항상 같다. ids 에 없는 그 층의 행은 기존 순서대로 뒤에 붙는다. 실행 취소 한 번.
  S.reorderFloor = function (floor, ids) {
    var rows = S.defects.filter(function (d) { return d.floor === floor; });
    if (!rows.length) return Promise.resolve();
    var seqs = rows.map(function (d) { return d.seq; }).sort(function (a, b) { return a - b; }); // 층이 차지하던 자리 유지
    var byId = {}; rows.forEach(function (d) { byId[d.id] = d; });
    var ordered = ids.map(function (id) { return byId[id]; }).filter(Boolean);
    rows.forEach(function (d) { if (ordered.indexOf(d) < 0) ordered.push(d); });
    S.pushSnapshot();
    ordered.forEach(function (d, i) { d.seq = seqs[i]; });
    S.defects.sort(function (a, b) { return a.seq - b.seq; });
    return S._commit([]);
  };
  S.setSplitByLocation = function (on) { S.pushSnapshot(); S.project.settings.splitByLocation = !!on; return S._commit([]).then(function () { return S.saveProject(); }); };
  // 장비 번호 매기기: 참 = 층마다 1번부터, 거짓 = 건물 전체 연속. 실행 취소 가능
  S.setEquipPerFloor = function (on) { S.pushSnapshot(); S.project.settings.equipPerFloor = !!on; return S._commitE([]).then(function () { return S.saveProject(); }); };
  /* 도면 범례(PDF 불러올 때 인식): project.settings.planLegend = [{ label, hex }]. 같은 이름은 새 색으로 바꾸고 새 이름은 뒤에 붙인다.
     반환: 이번에 받은 항목 수 */
  S.mergeLegend = function (list) {
    list = (list || []).filter(function (l) { return l && l.label && /^#[0-9A-F]{6}$/i.test(l.hex); });
    if (!list.length || !S.project) return Promise.resolve(0);
    var cur = (S.project.settings.planLegend || []).slice();
    list.forEach(function (l) {
      var i = cur.findIndex(function (x) { return x.label === l.label; });
      if (i >= 0) cur[i] = { label: l.label, hex: l.hex.toUpperCase() }; else cur.push({ label: l.label, hex: l.hex.toUpperCase() });
    });
    S.project.settings.planLegend = cur;
    return S.saveProject().then(function () { return list.length; });
  };
  // 덮개 위치(외부 환기구 등의 덮개): 층별 빗금 사각형 [{id, x, y, w, h}] (도면 대비 0~1 비율). 결함 번호와 무관, 실행 취소 가능
  S.setCovers = function (floor, list) {
    var p = S.project;
    S.pushSnapshot();
    p.plans = p.plans || {};
    var e = p.plans[floor] = p.plans[floor] || {};
    if (list && list.length) e.covers = list; else delete e.covers;
    return S.saveProject();
  };
  // 전경 사진 위치(화살표): project.plans[층].views = [{ id, x, y, a(도), photoIds: [], memo }] (18.33.0 전: photoId 한 장). 결함 번호와 따로 (전경-1, 2 …)
  S.setViews = function (floor, list) {
    var p = S.project;
    S.pushSnapshot();
    p.plans = p.plans || {};
    var e = p.plans[floor] = p.plans[floor] || {};
    if (list && list.length) e.views = list; else delete e.views;
    return S.saveProject();
  };
  // 난간 높이 마킹: project.plans[층].rails = [{ id, x, y, h(mm), photoId }] (2026-12-21, rails.js). 결함 번호와 따로, 실행 취소 가능
  S.setRails = function (floor, list) {
    var p = S.project;
    S.pushSnapshot();
    p.plans = p.plans || {};
    var e = p.plans[floor] = p.plans[floor] || {};
    if (list && list.length) e.rails = list; else delete e.rails;
    return S.saveProject();
  };
  // 변형 및 기울기 마킹 (deform.js, 2026-12-21): 결함위치도 도면 위에 따로
  S.setDeforms = function (floor, list) {
    var p = S.project;
    S.pushSnapshot();
    p.plans = p.plans || {};
    var e = p.plans[floor] = p.plans[floor] || {};
    if (list && list.length) e.deforms = list; else delete e.deforms;
    return S.saveProject();
  };
  // 조적벽(채움벽·허리벽) 선 마킹 (deform.js, 2026-12-21): project.plans[층].walls = [{ id, x1, y1, x2, y2, wk, code, t, H, st, … }]
  S.setWalls = function (floor, list) {
    var p = S.project;
    S.pushSnapshot();
    p.plans = p.plans || {};
    var e = p.plans[floor] = p.plans[floor] || {};
    if (list && list.length) e.walls = list; else delete e.walls;
    return S.saveProject();
  };
  // DXF 기준점: project.plans[층].cad = { p1:{x,y}(도면 0~1), c1:{x,y}(캐드 좌표), p2, c2 } (null 이면 지움)
  S.setPlanCad = function (floor, cad) {
    var p = S.project;
    S.pushSnapshot();
    p.plans = p.plans || {};
    var e = p.plans[floor] = p.plans[floor] || {};
    if (cad) e.cad = cad; else delete e.cad;
    return S.saveProject();
  };
  S.setPlanLegend = function (list) { S.project.settings.planLegend = list || []; return S.saveProject(); };
  // 위치도에서 새로 찍는 마킹의 색 ('' = 자동: 결함 유형 범례색)
  S.setNewMarkColor = function (hex) { S.project.settings.newMarkColor = hex || ''; return S.saveProject(); };
  // 현장 전용 항목 (DM.customKey 참고): 추가 [{k, t}] (같은 글자는 한 번만) / 한 화면 목록 바꾸기 (순서·지우기)
  S.addCustomItems = function (list) {
    if (!S.project || !list || !list.length) return Promise.resolve();
    var all = S.project.settings.customItems = Object.assign({}, S.project.settings.customItems || {}), ch = false;
    list.forEach(function (x) {
      var t = String(x.t || '').trim(); if (!t || !x.k) return;
      var a = all[x.k] = (all[x.k] || []).slice();
      if (a.indexOf(t) < 0) { a.push(t); ch = true; }
    });
    return ch ? S.saveProject() : Promise.resolve();
  };
  S.setCustomItems = function (k, arr) {
    var all = S.project.settings.customItems = Object.assign({}, S.project.settings.customItems || {});
    if (arr && arr.length) all[k] = arr.slice(); else delete all[k];
    return S.saveProject();
  };
  S.setVisibleColumns = function (keys) { S.project.settings.visibleColumns = keys; return S.saveProject(); };

  /* ---- 장비조사 행 ----
     결함 행과 같은 원칙: 행 No 는 행 순서(seq)로만 매긴다(DM.renumberEquips). 박스 번호(R3·D2)는 같은 순서로 약칭마다 따로 센다(18.41.0). */
  S._commitE = function (touched) {
    var r = DM.renumberEquips(S.equips, S.project.floors, !!S.project.settings.equipPerFloor);
    S.equips = r.list;
    var set = r.changed.slice();
    touched.forEach(function (e) { if (set.indexOf(e) < 0) set.push(e); });
    S.emit();
    return S._write(function () { return DM.db.putMany('equips', set); }).catch(keepGoing);
  };
  // 철근콘크리트 마킹은 값을 적으면 도면 글자 줄 수가 바뀜 → 박스가 화살표 끝을 덮지 않게 높이를 맞춘다
  function putEquip(x, patch) {
    var P = DM.equipPlan, h0 = x.rc && patch.rc && P && typeof x.by === 'number' && !('by' in patch) ? P.sizeOf(x).h : 0;
    Object.assign(x, patch);
    if (h0) x.by = P.keepGap({ x: x.bx, y: x.by }, h0, P.sizeOf(x).h).y;
  }
  function patchEquips(list) {
    var now = Date.now(), out = [];
    (list || []).forEach(function (u) {
      var x = S.equips.find(function (r) { return r.id === u.id; });
      if (x) { putEquip(x, u.patch); x.updatedAt = now; out.push(x); }
    });
    return out;
  }
  // 새 장비조사 행: 현재 층의 맨 뒤. 조사 장비(codes)를 주지 않으면 장비 목록에서 체크된 장비
  S.addEquip = function (patch, others) {
    var conf = DM.equipConf(S.project);
    var codes = conf.list.filter(function (q) { return q.checked; }).map(function (q) { return q.code; });
    S.pushSnapshot();
    var e = DM.newEquip(S.project.id, Object.assign({ floor: S.project.activeFloor, codes: codes, color: conf.color }, patch || {})), at = -1;
    S.equips.forEach(function (x, i) { if (x.floor === e.floor) at = i; });
    S.equips.splice(at < 0 ? S.equips.length : at + 1, 0, e);
    e.seq = at < 0 ? 1e9 : S.equips[at].seq + 0.5;
    return S._commitE([e].concat(patchEquips(others))).then(function () { return e; });
  };
  S.updateEquips = function (list) {
    if (!list || !list.length) return Promise.resolve();
    S.pushSnapshot();
    return S._commitE(patchEquips(list));
  };
  S.updateEquip = function (id, patch) {
    var e = S.equips.find(function (x) { return x.id === id; });
    if (!e) return Promise.resolve();
    var differs = Object.keys(patch).some(function (k) { return JSON.stringify(e[k]) !== JSON.stringify(patch[k]); });
    if (!differs) return Promise.resolve();
    S.pushSnapshot();
    var floorChanged = patch.floor != null && patch.floor !== e.floor;
    if (floorChanged && !('x' in patch)) patch = Object.assign({}, patch, { x: null, y: null, bx: null, by: null, boxManual: false }); // 다른 층 도면에서는 위치 미지정
    putEquip(e, patch); e.updatedAt = Date.now();
    if (floorChanged) e.seq = 1e9; // 옮겨간 층의 맨 뒤
    return S._commitE([e]);
  };
  S.removeEquips = function (ids) {
    S.pushSnapshot();
    var fix = patchEquips(DM.rebar ? DM.rebar.handOver(ids) : []); // 철근콘크리트 묶음: 함께 쓰던 값을 남은 마킹으로
    S.equips = S.equips.filter(function (e) { return ids.indexOf(e.id) < 0; });
    var p = S._commitE(fix);
    return S._write(function () { return DM.db.delMany('equips', ids); }).catch(keepGoing).then(function () { return p; });
  };
  // 한 층의 장비 행 순서를 ids 순서로 (경로 재정렬). ids 에 없는 행은 기존 순서대로 뒤에. 실행 취소 한 번.
  S.reorderEquipFloor = function (floor, ids) {
    var rows = S.equips.filter(function (e) { return e.floor === floor; });
    if (!rows.length) return Promise.resolve();
    var seqs = rows.map(function (e) { return e.seq; }).sort(function (a, b) { return a - b; });
    var byId = {}; rows.forEach(function (e) { byId[e.id] = e; });
    var ordered = ids.map(function (id) { return byId[id]; }).filter(Boolean);
    rows.forEach(function (e) { if (ordered.indexOf(e) < 0) ordered.push(e); });
    S.pushSnapshot();
    ordered.forEach(function (e, i) { e.seq = seqs[i]; });
    return S._commitE([]);
  };
  // 장비 목록(약칭·이름·기본 체크)과 새 마킹 기본 색. 행에 이미 들어간 약칭은 목록에서 지워도 그대로 남는다.
  S.setEquipConf = function (patch) { Object.assign(DM.equipConf(S.project), patch); return S.saveProject(); };
  /* [장비 목록] 저장. ren = { 옛 약칭: 새 약칭 } 이면 이미 찍은 마킹의 약칭·조사 번호·박스 번호도 함께 바꾼다(서로 맞바꾸기 가능).
     목록과 행을 한 번에 저장하고 실행 취소 한 번으로 함께 되돌린다. */
  S.saveEquipList = function (list, ren) {
    var conf = DM.equipConf(S.project), sc = DM.steelCode(), now = Date.now(), hit = [];
    ren = ren || {};
    function to(c) { return Object.prototype.hasOwnProperty.call(ren, c) ? ren[c] : c; }
    function keys(o) { var r = {}; Object.keys(o).forEach(function (c) { r[to(c)] = o[c]; }); return r; }
    if (S._undo.push(S._snap(true)) > 30) S._undo.shift();
    S._redo = [];
    conf.list = list;
    sc = to(sc);
    if (!list.some(function (q) { return q.code === sc; }) && list.some(function (q) { return q.code === 'D'; })) sc = 'D';
    if (sc === 'D') delete conf.steelCode; else conf.steelCode = sc;
    if (S.eqPick) S.eqPick = S.eqPick.map(to);
    S.equips.forEach(function (e) {
      if (!(e.codes || []).some(function (c) { return to(c) !== c; })) return;
      e.codes = e.codes.map(to);
      if (e.nums) e.nums = keys(e.nums);
      if (e.labelNo) e.labelNo = keys(e.labelNo);
      e.updatedAt = now; hit.push(e);
    });
    S.equips = DM.renumberEquips(S.equips, S.project.floors, !!S.project.settings.equipPerFloor).list;
    S.project.updatedAt = now;
    S.emit();
    var proj = S.project;
    return S._write(function () { return (hit.length ? DM.db.replaceMany(proj.id, { equips: S.equips }) : Promise.resolve()).then(function () { return DM.db.put('projects', proj); }); })
      .catch(keepGoing).then(function () { return hit.length; });
  };

  // 사진 등록: slot 'new'(현재 사진, 기본) 또는 'old'(이전 사진) 칸 하나만 바꾼다.
  // 이전 사진은 전회차 조사 확인용이라 현재 사진을 새로 찍어도 절대 밀려나지 않는다 (v18.9.0 부터. v17 의 '밀어내기' 폐지)
  S.attachPhoto = function (id, file, slot, opt) {
    var d = S.defects.find(function (x) { return x.id === id; });
    if (!d) return Promise.reject(new Error('결함 행을 찾을 수 없습니다.'));
    var key = slot === 'old' ? 'oldPhotoId' : 'newPhotoId';
    return DM.photos.prepare(file, S.project.id, 'photo').then(function (rec) { // 해석 실패는 토스트만(저장 실패 아님)
      return S._write(function () { return DM.db.put('images', rec); }).then(function () { return rec.id; });
    }).then(function (imgId) {
      var patch = {}; patch[key] = imgId; // 사진번호·파일명은 번호 정리(DM.renumber)가 자동으로 매긴다
      return S.updateDefect(id, patch, opt);
    }).then(function () { return S.defects.find(function (x) { return x.id === id; }); });
  };

  // 단면 규격(D) 부위별 측정 사진: i = 치수 칸 순서(0~3). 바로 저장(실행 취소 가능)
  S.attachEquipPhoto = function (id, file, i) {
    return DM.photos.prepare(file, S.project.id, 'photo').then(function (rec) {
      return S._write(function () { return DM.db.put('images', rec); }).then(function () {
        var e = S.equips.find(function (x) { return x.id === id; });
        if (!e) throw new Error('장비조사 행을 찾을 수 없습니다.');
        var st = JSON.parse(JSON.stringify(e.steel || {})), ph = st.photos || [];
        while (ph.length < i) ph.push(null);
        ph[i] = rec.id; st.photos = ph;
        return S.updateEquip(id, { steel: st }).then(function () { return rec.id; });
      });
    });
  };

  // 어디에서도 참조되지 않는 이미지 정리 (실행 취소 기록도 함께 비운다)
  S.unusedImages = function () {
    var used = {};
    DM.imageRefProviders.forEach(function (fn) { fn(S.project, S.defects).forEach(function (i) { used[i] = 1; }); });
    return DM.db.keysByProject('images', S.project.id).then(function (keys) { return keys.filter(function (k) { return !used[k]; }); });
  };
  S.gcImages = function () {
    return S.unusedImages().then(function (keys) {
      S._undo = []; S._redo = [];
      return S._write(function () { return DM.db.delMany('images', keys); }).then(function () { return keys.length; });
    });
  };
})(window.DM = window.DM || {});
