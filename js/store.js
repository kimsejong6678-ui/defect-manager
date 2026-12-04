/* 앱 상태 + 저장. 변경된 행만 IndexedDB 에 기록하며, 저장 실패는 절대 삼키지 않고 status 로 UI 에 알린다. */
(function (DM) {
  'use strict';
  // layout: 'auto'(화면 크기로 판단) | 'phone'(좁은 화면 배치) | 'wide'(넓은 화면 배치), uiScale: 글자·버튼 배율
  var DEFAULTS = { photoMaxEdge: 1920, photoQuality: 0.82, planMaxEdge: 6144, planQuality: 0.9, markSize: 'm', layout: 'auto', uiScale: 1 };
  var S = DM.store = {
    settings: Object.assign({}, DEFAULTS), project: null, defects: [], equips: [], persisted: false,
    status: { state: 'idle', msg: '', at: 0 }, unsaved: false,
    _undo: [], _redo: [], _q: Promise.resolve(), _subs: [], _statusSubs: [],
  };
  // 이미지를 참조하는 모듈은 여기에 등록해야 '사진 정리'에서 지워지지 않는다. fn(project, defects) → imageId 배열
  DM.imageRefProviders = [function (p, ds) {
    var ids = [];
    ds.forEach(function (d) { if (d.oldPhotoId) ids.push(d.oldPhotoId); if (d.newPhotoId) ids.push(d.newPhotoId); });
    Object.keys(p.plans || {}).forEach(function (f) { var v = p.plans[f] || {}; ['base', 'field', 'equip'].forEach(function (k) { if (v[k]) ids.push(v[k]); }); });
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
  S._write = function (fn) {
    if (!S.unsaved) S.setStatus('saving');
    var p = S._q.then(fn);
    S._q = p.then(function () {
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
      S.equips = r[2].sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); });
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
    var r = DM.renumberEquips(S.equips, S.project.floors); S.equips = r.list; // 장비 번호는 층 순서를 따른다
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
  S.importFloorPlans = function (entries) {
    var p = S.project;
    return entries.reduce(function (ch, en) {
      return ch.then(function () { return S._write(function () { return DM.db.put('images', en.rec); }); });
    }, Promise.resolve()).then(function () {
      var names = entries.map(function (en) { return en.name; });
      var empty = p.floors.filter(function (f) { var u = S.floorUsage(f); return names.indexOf(f) < 0 && !u.defects && !u.equips && !u.plan && !u.equipPlan; });
      if (empty.length === p.floors.length) { p.floors = []; if (p.plans) empty.forEach(function (f) { delete p.plans[f]; }); }
      p.plans = p.plans || {};
      entries.forEach(function (en) {
        if (p.floors.indexOf(en.name) < 0) p.floors.push(en.name);
        (p.plans[en.name] = p.plans[en.name] || {}).base = en.rec.id;
      });
      if (p.floors.indexOf(p.activeFloor) < 0) p.activeFloor = entries[0].name;
      return floorChanged([], []);
    });
  };
  // 층 도면 지정/삭제. rec: 저장할 이미지 레코드(null 이면 도면 해제). 이전 도면 이미지는 '사진 정리'에서 지워진다.
  // kind: 'base' = 결함 위치도 도면, 'equip' = 장비조사 위치도 전용 도면(없으면 결함 위치도 도면을 함께 쓴다)
  S.setPlan = function (floor, rec, kind) {
    var p = S.project, k = kind || 'base';
    var put = rec ? S._write(function () { return DM.db.put('images', rec); }) : Promise.resolve();
    return put.then(function () {
      p.plans = p.plans || {};
      var e = p.plans[floor] = p.plans[floor] || {};
      if (rec) e[k] = rec.id; else delete e[k];
      return S.saveProject();
    });
  };

  /* ---- 결함 행 ---- */
  // 실행 취소 스냅샷: 결함 행 + 장비조사 행 + 번호 매기기에 영향을 주는 프로젝트 설정(위치별 번호 분리)
  // 결함·장비가 한 실행 취소 기록을 함께 쓴다(어느 탭에서 눌러도 마지막 작업부터 되돌린다).
  S._snap = function () { return JSON.stringify({ d: S.defects, e: S.equips, split: !!S.project.settings.splitByLocation }); };
  S.pushSnapshot = function () { S._undo.push(S._snap()); if (S._undo.length > 30) S._undo.shift(); S._redo = []; };
  S._restore = function (json) {
    var s = JSON.parse(json), proj = S.project, pid = proj.id;
    if (Array.isArray(s)) s = { d: s, split: !!proj.settings.splitByLocation }; // 이전 형식 호환
    var splitChanged = !!proj.settings.splitByLocation !== s.split;
    var sets = { defects: s.d };
    S.defects = s.d; proj.settings.splitByLocation = s.split;
    if (s.e) { S.equips = s.e; sets.equips = s.e; }
    if (splitChanged) proj.updatedAt = Date.now();
    S.emit();
    return S._write(function () {
      return (splitChanged ? DM.db.put('projects', proj) : Promise.resolve()).then(function () { return DM.db.replaceMany(pid, sets); });
    }).catch(keepGoing);
  };
  S.undo = function () { if (!S._undo.length) return Promise.resolve(); S._redo.push(S._snap()); return S._restore(S._undo.pop()); };
  S.redo = function () { if (!S._redo.length) return Promise.resolve(); S._undo.push(S._snap()); return S._restore(S._redo.pop()); };

  S._commit = function (touched) { // 번호 재정렬 후 바뀐 행만 저장
    var r = DM.renumber(S.defects, !!S.project.settings.splitByLocation);
    S.defects = r.list;
    var set = r.changed.slice();
    touched.forEach(function (d) { if (set.indexOf(d) < 0) set.push(d); });
    S.emit();
    return S._write(function () { return DM.db.putMany('defects', set); }).catch(keepGoing);
  };
  // others: 함께 바꿀 다른 행 [{id, patch}] (예: 위치도 번호 원 자동 재배치) — 실행 취소 한 번에 함께 되돌아간다
  S.addDefect = function (patch, others) {
    S.pushSnapshot();
    var d = DM.newDefect(S.project.id, Object.assign({ floor: S.project.activeFloor }, patch || {})), at = -1;
    S.defects.forEach(function (x, i) { if (x.floor === d.floor) at = i; });
    S.defects.splice(at < 0 ? S.defects.length : at + 1, 0, d);
    d.seq = at < 0 ? 1e9 : S.defects[at].seq + 0.5;
    return S._commit([d].concat(applyPatches(others))).then(function () { return d; });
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
  S.updateDefect = function (id, patch) {
    var d = S.defects.find(function (x) { return x.id === id; });
    if (!d) return Promise.resolve();
    var differs = Object.keys(patch).some(function (k) { return JSON.stringify(d[k]) !== JSON.stringify(patch[k]); });
    if (!differs) return Promise.resolve(); // 바뀐 게 없으면 실행 취소 기록도 쓰기도 하지 않는다
    S.pushSnapshot();
    var floorChanged = patch.floor != null && patch.floor !== d.floor;
    // 다른 층으로 옮기면 이전 층 도면 기준 좌표는 의미가 없으므로 '위치 미지정'으로 (새 좌표를 함께 준 경우 제외)
    if (floorChanged && (!('x' in patch) || (patch.x === d.x && patch.y === d.y))) { patch = Object.assign({}, patch, { x: null, y: null, lox: null, loy: null, loManual: false }); }
    Object.assign(d, patch); DM.refreshType(d); d.updatedAt = Date.now();
    if (floorChanged) d.seq = 1e9; // 옮겨간 층의 맨 아래에 붙인다
    return S._commit([d]);
  };
  S.removeDefects = function (ids) {
    S.pushSnapshot();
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
  S.setVisibleColumns = function (keys) { S.project.settings.visibleColumns = keys; return S.saveProject(); };

  /* ---- 장비조사 행 ----
     결함 행과 같은 원칙: 번호는 행 순서(seq)로만 매긴다(DM.renumberEquips) → 장비조사표 No = 위치도 박스 번호. */
  S._commitE = function (touched) {
    var r = DM.renumberEquips(S.equips, S.project.floors);
    S.equips = r.list;
    var set = r.changed.slice();
    touched.forEach(function (e) { if (set.indexOf(e) < 0) set.push(e); });
    S.emit();
    return S._write(function () { return DM.db.putMany('equips', set); }).catch(keepGoing);
  };
  function patchEquips(list) {
    var now = Date.now(), out = [];
    (list || []).forEach(function (u) {
      var x = S.equips.find(function (r) { return r.id === u.id; });
      if (x) { Object.assign(x, u.patch); x.updatedAt = now; out.push(x); }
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
    Object.assign(e, patch); e.updatedAt = Date.now();
    if (floorChanged) e.seq = 1e9; // 옮겨간 층의 맨 뒤
    return S._commitE([e]);
  };
  S.removeEquips = function (ids) {
    S.pushSnapshot();
    S.equips = S.equips.filter(function (e) { return ids.indexOf(e.id) < 0; });
    var p = S._commitE([]);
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

  // 사진 등록: slot 'new'(현재 사진, 기본) 또는 'old'(이전 사진) 칸 하나만 바꾼다.
  // 이전 사진은 전회차 조사 확인용이라 현재 사진을 새로 찍어도 절대 밀려나지 않는다 (v18.9.0 부터. v17 의 '밀어내기' 폐지)
  S.attachPhoto = function (id, file, slot) {
    var d = S.defects.find(function (x) { return x.id === id; });
    if (!d) return Promise.reject(new Error('결함 행을 찾을 수 없습니다.'));
    var key = slot === 'old' ? 'oldPhotoId' : 'newPhotoId';
    return DM.photos.prepare(file, S.project.id, 'photo').then(function (rec) { // 해석 실패는 토스트만(저장 실패 아님)
      return S._write(function () { return DM.db.put('images', rec); }).then(function () { return rec.id; });
    }).then(function (imgId) {
      var patch = {}; patch[key] = imgId;
      if (key === 'newPhotoId') {
        if (!d.photoNo) patch.photoNo = 'P-' + String(d.no).padStart(3, '0');
        if (!d.fileName) patch.fileName = (patch.photoNo || d.photoNo) + '.jpg';
      }
      return S.updateDefect(id, patch);
    }).then(function () { return S.defects.find(function (x) { return x.id === id; }); });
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
