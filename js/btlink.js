/* 블루투스 동시 작업 (DM.bt). 실제 통신은 native/android/BtPhotosPlugin.java. 기기 종류(폰/태블릿)와 상관없이 역할로 나눈다.
   원본 기기: 프로젝트를 열고 [받기]를 켠 기기. 데이터 저장·번호 매기기는 항상 여기서 한다(위치도↔결함표 1:1 유지).
     - 연결된 보조 기기에 마킹 목록(행 내용·좌표 포함)을 보내고, 바뀔 때마다 다시 보낸다. 요청하면 층 도면 그림도 보낸다.
     - 보조 기기가 보낸 사진을 그 마킹(결함 행 id)의 칸에 바로 저장. 칸에 사진이 있으면 보조 기기에 교체 확인을 띄우게 한다.
     - 보조 기기가 보낸 내용 수정(edit)·새 마킹(add)을 반영. 새 마킹 번호 원 자리는 원본이 도면 기준으로 잡는다.
     - 보조 기기의 기본 카메라 앱 사진(마킹 지정 없음)은 열린 결함 편집창의 현재 사진으로, 없으면 '대기 사진'으로.
   보조 기기: [보조 기기로 쓰기] — 원본의 위치도/목록에서 마킹을 골라 [촬영]·[내용 입력], 위치도에서 [마킹 추가].
     사진 보내기는 안드로이드 쪽 대기열이 맡아서 연결이 잠깐 끊겨도 잃지 않는다.
   이전 사진(전회차 조사)은 '이전 사진에 넣기'를 고른 경우에만 바뀐다.
   켜 둔 역할은 meta(btListen / btPhone)에 기억해 앱을 다시 켜면 자동으로 이어진다. 브라우저 시험은 DM.btMock. */
(function (DM) {
  'use strict';
  var h = DM.h, ui = DM.ui, S = DM.store;
  var SLOT_NAME = { 'new': '현재 사진', old: '이전 사진' };
  // 보조 기기가 바꿀 수 있는 칸 (그 밖의 값은 무시)
  var EDIT_KEYS = ['floor', 'location', 'member', 'nonStructSub', 'defectType', 'defectSub', 'customType', 'customSub',
    'typeVer', 'crackSub', 'customCrack', 'width', 'length', 'qty', 'progress', 'leak', 'cause', 'gridCol', 'origNo', 'remark', 'markColor'];
  // (사진번호·파일명은 원본이 자동으로 매기므로 보조 기기가 바꾸지 않는다)

  function B() {
    if (DM.btMock) return DM.btMock;
    var C = window.Capacitor;
    if (!C || !C.isNativePlatform || !C.isNativePlatform() || (C.getPlatform && C.getPlatform() !== 'android')) return null;
    return (C.Plugins && C.Plugins.BtPhotos) || (C.registerPlugin ? C.registerPlugin('BtPhotos') : null);
  }
  function errMsg(e) { return (e && e.message) || String(e); }
  function pick(o, keys) { var r = {}; keys.forEach(function (k) { if (o && Object.prototype.hasOwnProperty.call(o, k)) r[k] = o[k] == null ? '' : String(o[k]); }); return r; }
  function b64ToFile(b64, name) {
    var bin = atob(b64), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    var blob = new Blob([u], { type: 'image/jpeg' });
    try { return new File([blob], String(name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }); } catch (e) { return blob; }
  }
  function blobToB64(blob) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); res(s.slice(s.indexOf(',') + 1)); };
      r.onerror = function () { rej(new Error('사진을 읽지 못했습니다.')); };
      r.readAsDataURL(blob);
    });
  }
  function round4(n) { return Math.round(n * 10000) / 10000; }

  /* ════════════ 원본 기기 ════════════ */
  var tab = { on: false, starting: false, hooked: false, peers: {}, target: null, pending: [], gq: [], gbusy: false,
    chip: null, timer: null, seen: {}, held: {}, chain: Promise.resolve(), listT: null, planCache: {} };

  function peerNames() { return Object.keys(tab.peers).map(function (k) { return tab.peers[k]; }); }

  // 결함 편집창이 열릴 때 등록: { id, label(), alive(), has(key), attach(files, confirmed, slot) → Promise }
  function setTarget(t) { tab.target = t; updChip(); }
  function curTarget() { var t = tab.target; return t && t.alive() ? t : null; }

  function listPayload() {
    var p = S.project;
    if (!p) return { project: null, rows: [], floors: [], plans: {} };
    var plans = {};
    p.floors.forEach(function (f) { var id = DM.planCore && DM.planCore.planOf(f); if (id) plans[f] = id; });
    return {
      project: { id: p.id, name: p.name }, floors: p.floors.slice(), plans: plans, at: Date.now(), legend: p.settings.planLegend || [],
      customItems: p.settings.customItems || {}, // 현장 전용 항목 (보조 기기 단계별 입력에도 같은 버튼)
      rows: S.defects.map(function (d) {
        var r = pick(d, EDIT_KEYS);
        r.id = d.id; r.no = d.no; r.typeShape = d.typeShape || '';
        r.x = d.x; r.y = d.y; r.lox = d.lox; r.loy = d.loy; r.loManual = !!d.loManual;
        r._color = DM.markColor(d); // 자동이면 원본의 도면 범례로 계산한 색
        r.hasOld = !!d.oldPhotoId; r.hasNew = !!d.newPhotoId;
        return r;
      }),
    };
  }
  function send(o) {
    var b = B();
    if (!b || !b.send || !tab.on) return Promise.resolve();
    return Promise.resolve(b.send(o)).catch(function () {});
  }
  function sendList(peer) {
    var o = { header: { t: 'list' }, text: JSON.stringify(listPayload()) };
    if (peer) o.peer = peer;
    send(o);
  }
  function listSoon() {
    if (!tab.on || !Object.keys(tab.peers).length) return;
    clearTimeout(tab.listT);
    tab.listT = setTimeout(function () { sendList(); }, 800);
  }
  // 'cam:' 으로 시작하는 peer 는 카메라 폰(DM.cam, Nearby 연결) — 결과도 그쪽으로 돌려준다
  function reply(peer, o) {
    if (String(peer || '').indexOf('cam:') === 0) { if (DM.cam) DM.cam.reply(peer.slice(4), Object.assign({ t: 'result' }, o)); return; }
    send({ peer: peer, header: Object.assign({ t: 'result' }, o) });
  }

  // 층 도면 그림: 보조 기기 화면용으로 줄여서(장변 2400) 보낸다. 좌표는 비율이라 크기가 달라도 같다.
  function sendPlan(peer, floor) {
    var id = S.project && DM.planCore.planOf(floor);
    if (!id) { send({ peer: peer, header: { t: 'plan', floor: floor, none: true } }); return; }
    var c = tab.planCache[id];
    var p = c ? Promise.resolve(c) : DM.photos.blob(id).then(function (blob) {
      if (!blob) throw new Error('no plan');
      return DM.photos.compress(blob, { maxEdge: 2400, quality: 0.75 });
    }).then(function (r) { return blobToB64(r.blob); }).then(function (b64) { tab.planCache = {}; tab.planCache[id] = b64; return b64; });
    p.then(function (b64) { send({ peer: peer, header: { t: 'plan', floor: floor, imgId: id }, text: b64 }); },
      function () { send({ peer: peer, header: { t: 'plan', floor: floor, none: true } }); });
  }

  function hookTablet(b) {
    if (tab.hooked || !b.addListener) return;
    tab.hooked = true;
    S.on(listSoon);
    b.addListener('photo', function (p) {
      if (p.defectId) onPhoto(p);
      else addGallery({ uid: p.uid, name: p.name || 'photo.jpg', date: p.date || Date.now(), data: p.data });
    });
    b.addListener('btConnected', function (p) {
      tab.peers[p.peer || p.name] = p.name || '보조 기기'; updChip();
      ui.toast('블루투스로 ' + (p.name || '보조 기기') + ' 연결됨');
      sendList(p.peer);
    });
    b.addListener('btDisconnected', function (p) { delete tab.peers[p.peer || p.name]; updChip(); });
    b.addListener('message', function (m) {
      var hd = m.header || {};
      if (hd.t === 'hello' || hd.t === 'listReq') sendList(m.peer);
      else if (hd.t === 'planReq') sendPlan(m.peer, hd.floor);
      else if (hd.t === 'confirm') { var it = tab.held[hd.uid]; delete tab.held[hd.uid]; if (it) queue(Object.assign(it, { replace: true })); }
      else if (hd.t === 'cancel') delete tab.held[hd.uid];
      else if (hd.t === 'edit' || hd.t === 'add' || hd.t === 'del') { if (!tab.seen[hd.uid]) { m.header = hd; queueJob(function () { return hd.t === 'edit' ? handleEdit(m) : hd.t === 'del' ? handleDel(m) : handleAdd(m); }); } }
    });
    DM.db.getMeta('btSeen', []).then(function (a) { (a || []).forEach(function (u) { tab.seen[u] = 1; }); });
  }

  function startTablet(quiet) {
    var b = B();
    if (!b || tab.on || tab.starting) return Promise.resolve();
    hookTablet(b);
    tab.starting = true; updChip('블루투스 받기 준비 중…');
    return Promise.resolve(b.listen()).then(function () {
      tab.starting = false; tab.on = true;
      DM.db.setMeta('btListen', true);
      if (!tab.timer) tab.timer = setInterval(function () { updChip(); }, 1000); // 편집창 열림/닫힘 반영
      updChip();
      if (!quiet) ui.toast('원본 기기로 켰습니다. 다른 기기에서 설정 → [보조 기기로 쓰기]를 누르세요.', 5000);
    }, function (e) {
      tab.starting = false; updChip();
      if (!quiet) ui.toast('블루투스 받기를 켜지 못했습니다: ' + errMsg(e), 6000);
    });
  }
  function stopTablet() {
    var b = B();
    tab.on = false; tab.peers = {}; tab.gq = [];
    if (tab.timer) { clearInterval(tab.timer); tab.timer = null; }
    DM.db.setMeta('btListen', false);
    updChip();
    if (b) return Promise.resolve(b.stopListen()).catch(function () {});
    return Promise.resolve();
  }

  function remember(uid) {
    if (!uid) return;
    tab.seen[uid] = 1;
    var keys = Object.keys(tab.seen);
    if (keys.length > 400) keys.slice(0, keys.length - 300).forEach(function (k) { delete tab.seen[k]; });
    DM.db.setMeta('btSeen', Object.keys(tab.seen)).catch(function () {});
  }

  // 받은 순서대로 하나씩 처리 (사진·수정·추가가 섞여도 순서 유지)
  function queueJob(fn) { tab.chain = tab.chain.then(fn).catch(function (e) { console.error(e); }); }
  function onPhoto(p) {
    if (p.uid && tab.seen[p.uid]) { reply(p.peer, { uid: p.uid, ok: true, dup: true, defectId: p.defectId }); return; } // 연결이 끊겨 다시 보낸 사진
    queue(p);
  }
  function queue(p) { queueJob(function () { return handle(p); }); }

  function handle(p) {
    var slot = p.slot === 'old' ? 'old' : 'new', key = slot === 'old' ? 'oldPhotoId' : 'newPhotoId';
    var d = S.project && S.defects.find(function (x) { return x.id === p.defectId; });
    var vt = curTarget();
    if (!d && vt && vt.view && vt.id === p.defectId) { // 전경 편집창이 열려 있을 때 그 전경으로 (18.26.0)
      if (vt.has() && !p.replace) {
        tab.held[p.uid] = p;
        reply(p.peer, { uid: p.uid, ok: false, code: 'EXISTS', defectId: p.defectId, no: vt.label(), slot: 'new' });
        return;
      }
      return Promise.resolve(vt.attach([b64ToFile(p.data, p.name)], true)).then(function () {
        remember(p.uid);
        reply(p.peer, { uid: p.uid, ok: true, defectId: p.defectId, no: vt.label(), slot: 'new' });
        ui.toast('카메라 사진 → ' + vt.label() + (p.from ? ' (' + p.from + ')' : ''));
      }, function (e) { reply(p.peer, { uid: p.uid, ok: false, code: 'FAIL', defectId: p.defectId, msg: '저장하지 못했습니다: ' + errMsg(e) }); });
    }
    if (!d) {
      // 원본에서 그 마킹을 지웠거나 다른 프로젝트를 열었다 → 잃지 않게 대기 사진으로
      tab.pending.push({ uid: p.uid, name: p.name, date: p.date || Date.now(), data: p.data });
      remember(p.uid); updChip();
      reply(p.peer, { uid: p.uid, ok: false, code: 'NOT_FOUND', defectId: p.defectId, msg: '원본 기기에서 그 마킹을 찾지 못해 대기 사진으로 두었습니다.' });
      ui.toast('보조 기기 사진: 마킹을 찾지 못해 대기 사진으로 두었습니다 (No.' + (p.no || '?') + ').', 5000);
      return;
    }
    var t = curTarget(), editing = t && t.id === d.id;
    var has = editing && t.has ? t.has(key) : !!d[key];
    if (has && !p.replace) {
      tab.held[p.uid] = p; // 보조 기기에서 [교체]를 누르면 저장
      var keys = Object.keys(tab.held); if (keys.length > 20) delete tab.held[keys[0]];
      reply(p.peer, { uid: p.uid, ok: false, code: 'EXISTS', defectId: d.id, no: d.no, slot: slot });
      return;
    }
    var file = b64ToFile(p.data, p.name);
    // 그 행의 편집창이 열려 있으면 편집창을 통해 넣는다(편집창의 [저장]이 새 사진을 덮어쓰지 않게)
    var job = editing ? t.attach([file], true, slot, true) : S.attachPhoto(d.id, file, slot, { remote: true });
    return Promise.resolve(job).then(function () {
      remember(p.uid);
      reply(p.peer, { uid: p.uid, ok: true, defectId: d.id, no: d.no, slot: slot });
      ui.toast('보조 기기 사진 → No.' + d.no + ' ' + SLOT_NAME[slot] + ' 저장' + (p.from ? ' (' + p.from + ')' : ''));
    }, function (e) {
      reply(p.peer, { uid: p.uid, ok: false, code: 'FAIL', defectId: d.id, no: d.no, msg: '원본 기기에서 저장하지 못했습니다: ' + errMsg(e) });
      ui.toast('보조 기기 사진을 저장하지 못했습니다: ' + errMsg(e), 5000);
    });
  }

  // 보조 기기의 내용 수정. 원본에서 같은 행 편집창이 열려 있으면 거절(편집창 [저장]이 덮어쓰므로)
  function handleEdit(m) {
    var hd = m.header, from = m.from || '보조 기기';
    var d = S.project && S.defects.find(function (x) { return x.id === hd.id; });
    var base = { uid: hd.uid, kind: 'edit', defectId: hd.id };
    if (!d) { reply(m.peer, Object.assign(base, { ok: false, code: 'NOT_FOUND', msg: '원본 기기에서 그 마킹을 찾지 못했습니다.' })); return; }
    var t = curTarget();
    if (t && t.id === d.id) { reply(m.peer, Object.assign(base, { ok: false, code: 'EDITING', no: d.no, msg: '원본 기기에서 No.' + d.no + ' 편집창이 열려 있어 저장하지 못했습니다. 원본에서 편집창을 닫은 뒤 다시 저장하세요.' })); return; }
    var patch = pick(hd.patch || {}, EDIT_KEYS), adds = Array.isArray((hd.patch || {})._addCustom) ? hd.patch._addCustom : [];
    if (patch.floor && S.project.floors.indexOf(patch.floor) < 0) delete patch.floor;
    return S.addCustomItems(adds).then(function () { return S.updateDefect(d.id, patch, { remote: true }); }).then(function () {
      remember(hd.uid);
      var cur = S.defects.find(function (x) { return x.id === d.id; }) || d;
      reply(m.peer, Object.assign(base, { ok: true, no: cur.no }));
      ui.toast(from + ': No.' + cur.no + ' 내용 수정');
    }, function (e) { reply(m.peer, Object.assign(base, { ok: false, code: 'FAIL', msg: '저장하지 못했습니다: ' + errMsg(e) })); });
  }

  // 보조 기기에서 방금 찍고 단계별 입력을 닫은 마킹 지우기. 사진이 붙었거나 원본에서 편집 중이면 지우지 않는다.
  function handleDel(m) {
    var hd = m.header, from = m.from || '보조 기기', base = { uid: hd.uid, kind: 'del', defectId: hd.id };
    var d = S.project && S.defects.find(function (x) { return x.id === hd.id; });
    if (!d) { remember(hd.uid); reply(m.peer, Object.assign(base, { ok: true })); return; }
    var t = curTarget();
    if ((t && t.id === d.id) || d.newPhotoId || d.oldPhotoId) {
      reply(m.peer, Object.assign(base, { ok: false, code: 'KEEP', no: d.no, msg: '원본 기기에서 No.' + d.no + '에 사진이 있거나 편집 중이라 지우지 않았습니다.' }));
      return;
    }
    var no = d.no, floor = d.floor;
    return S.removeDefects([d.id], { remote: true }).then(function () {
      remember(hd.uid);
      reply(m.peer, Object.assign(base, { ok: true, no: no }));
      ui.toast(from + ': ' + floor + ' No.' + no + ' 마킹 지움');
      sendList();
    }, function (e) { reply(m.peer, Object.assign(base, { ok: false, code: 'FAIL', msg: errMsg(e) })); });
  }

  // 보조 기기의 새 마킹: 번호·번호 원 자리는 원본이 정한다
  function handleAdd(m) {
    var hd = m.header, from = m.from || '보조 기기', base = { uid: hd.uid, kind: 'add' };
    if (!S.project || S.project.floors.indexOf(hd.floor) < 0) { reply(m.peer, Object.assign(base, { ok: false, code: 'NO_FLOOR', msg: '원본 기기에 그 층이 없습니다.' })); return; }
    var x = Math.max(0, Math.min(1, Number(hd.x))), y = Math.max(0, Math.min(1, Number(hd.y)));
    if (isNaN(x) || isNaN(y)) { reply(m.peer, Object.assign(base, { ok: false, code: 'BAD', msg: '위치가 잘못되었습니다.' })); return; }
    return DM.planCore.layoutNew(hd.floor, x, y).then(function (lay) {
      if (!lay) throw Object.assign(new Error('원본 기기에 ' + hd.floor + ' 도면이 없습니다.'), { code: 'NO_PLAN' });
      var patch = Object.assign({ markColor: S.project.settings.newMarkColor || '' }, pick(hd.fields || {}, EDIT_KEYS), { floor: hd.floor, x: round4(x), y: round4(y), lox: lay.off.x, loy: lay.off.y });
      return S.addDefect(patch, lay.others, { remote: true });
    }).then(function (d) {
      remember(hd.uid);
      reply(m.peer, Object.assign(base, { ok: true, defectId: d.id, no: d.no, floor: d.floor }));
      ui.toast(from + ': ' + d.floor + ' No.' + d.no + ' 마킹 추가');
      sendList(); // 보조 기기가 새 행을 바로 열 수 있게 목록을 곧바로
    }, function (e) { reply(m.peer, Object.assign(base, { ok: false, code: e.code || 'FAIL', msg: errMsg(e) })); });
  }

  // 마킹 지정 없이 온 사진(보조 기기의 기본 카메라): 열린 편집창의 현재 사진으로, 없으면 대기 사진
  function addGallery(it) {
    if (it.uid && tab.seen[it.uid]) return;
    remember(it.uid);
    tab.gq.push(it); pumpGallery();
  }
  function pumpGallery() {
    if (tab.gbusy || !tab.gq.length) return;
    var it = tab.gq.shift(), t = curTarget();
    if (!t) {
      tab.pending.push(it); updChip();
      ui.toast('보조 기기 사진이 왔습니다. 결함 편집창을 열면 붙일 수 있습니다 (대기 ' + tab.pending.length + '장).', 3500);
      pumpGallery(); return;
    }
    tab.gbusy = true;
    Promise.resolve(t.attach([b64ToFile(it.data, it.name)], false, 'new', true)).then(function () {
      ui.toast('사진이 ' + t.label() + '에 붙었습니다.');
    }, function (e) {
      tab.pending.push(it);
      ui.toast(e && e.code === 'CANCEL' ? '교체하지 않고 대기 사진으로 두었습니다.' : '사진을 붙이지 못해 대기 사진으로 두었습니다: ' + errMsg(e), 5000);
    }).then(function () { tab.gbusy = false; updChip(); pumpGallery(); });
  }
  // 편집창의 [대기 사진 붙이기]: 가장 최근 1장을 현재 사진으로 (confirmed: 교체 확인을 이미 받음)
  function attachPending(t, confirmed) {
    if (!tab.pending.length) return Promise.resolve();
    var it = tab.pending.slice().sort(function (a, b) { return (a.date || 0) - (b.date || 0); }).pop();
    return Promise.resolve(t.attach([b64ToFile(it.data, it.name)], confirmed, 'new')).then(function () {
      tab.pending = tab.pending.filter(function (x) { return x !== it; });
      updChip();
      ui.toast('대기 사진을 ' + t.label() + '에 붙였습니다.');
    });
  }

  function updChip(msg) {
    var show = tab.on || tab.starting || tab.pending.length;
    if (!show) { if (tab.chip) { tab.chip.remove(); tab.chip = null; } return; }
    if (!tab.chip) { tab.chip = h('button', { class: 'bt-live', type: 'button', onclick: openTabletMenu }); document.body.appendChild(tab.chip); }
    var names = peerNames(), t = curTarget(), txt;
    if (msg) txt = msg;
    else if (tab.on) txt = '원본 기기 · ' + (names.length ? names.join(', ') + ' 연결됨' : '보조 기기 기다리는 중') + (t ? ' · 편집창 ' + t.label() : '');
    else txt = '블루투스 받기 꺼짐';
    if (!msg && tab.pending.length) txt += ' · 대기 ' + tab.pending.length + '장';
    tab.chip.className = 'bt-live' + (tab.on ? ' on' : '') + (tab.on && names.length ? ' ready' : '');
    if (tab.chip.textContent !== txt) tab.chip.textContent = txt;
  }
  function openTabletMenu() {
    var names = peerNames(), s;
    var body = [h('p', { class: 'msg' }, tab.on
      ? (names.length ? '연결된 보조 기기: ' + names.join(', ') + '. ' : '보조 기기를 기다리는 중입니다. ') + '보조 기기에서 찍은 사진, 고친 내용, 추가한 마킹이 이 기기에 바로 저장됩니다.'
      : '블루투스 받기가 꺼져 있습니다.'),
      tab.pending.length ? h('p', { class: 'sub' }, '대기 사진 ' + tab.pending.length + '장 — 결함 편집창의 [대기 사진 붙이기]로 붙일 수 있습니다.') : null];
    s = ui.sheet('원본 기기 (블루투스 받기)', body, [
      tab.pending.length ? h('button', { class: 'btn', onclick: function () { tab.pending = []; updChip(); s.close(); } }, '대기 사진 비우기') : null,
      tab.on ? h('button', { class: 'btn danger', onclick: function () { stopTablet(); s.close(); ui.toast('블루투스 받기를 껐습니다.'); } }, '받기 끄기')
        : h('button', { class: 'btn primary', onclick: function () { s.close(); startTablet(); } }, '받기 켜기'),
      h('button', { class: 'btn grow', onclick: function () { s.close(); } }, '닫기')].filter(Boolean));
  }

  /* ════════════ 보조 기기 ════════════ */
  var ph = { hooked: false, on: false, connected: false, name: '', address: '', queued: 0, msg: '',
    list: null, sel: null, slot: 'new', floor: '', q: '', mode: 'plan', addMode: false, items: {}, reqs: {},
    plans: {}, planAsked: {}, view: null, openAfter: null, chip: null, sheet: null, redraw: null, gallery: false };

  function hookPhone(b) {
    if (ph.hooked || !b.addListener) return;
    ph.hooked = true;
    b.addListener('sendStatus', function (p) {
      var was = ph.connected;
      ph.connected = p.state === 'connected' || p.state === 'sending';
      if (p.name) ph.name = p.name;
      if (p.queued != null) ph.queued = p.queued;
      ph.msg = p.state === 'waiting' || p.state === 'error' ? (p.message || '') : '';
      if (ph.connected && !was) { ph.planAsked = {}; ui.toast('원본 기기(' + ph.name + ')와 연결되었습니다.'); }
      paint();
    });
    b.addListener('sent', function (p) {
      ph.queued = p.queued != null ? p.queued : Math.max(0, ph.queued - 1);
      var it = ph.items[p.uid]; if (it && it.state === 'queued') it.state = 'sent';
      paint();
    });
    b.addListener('message', function (m) {
      var hd = m.header || {};
      if (hd.t === 'list') {
        try { ph.list = JSON.parse(m.text || '{}'); } catch (e) { return; }
        DM.db.setMeta('btPhoneList', ph.list).catch(function () {});
        paint();
        if (ph.openAfter && rowOf(ph.openAfter)) { var id = ph.openAfter; ph.openAfter = null; openRemoteEditor(rowOf(id), true); }
      } else if (hd.t === 'plan') {
        ph.plans[hd.floor] = hd.none ? { none: true } : { imgId: hd.imgId, src: 'data:image/jpeg;base64,' + (m.text || '') };
        paint();
      } else if (hd.t === 'result') onResult(hd);
    });
  }

  function rowOf(id) { return ph.list && (ph.list.rows || []).find(function (r) { return r.id === id; }); }

  function onResult(r) {
    if (r.kind === 'edit' || r.kind === 'add' || r.kind === 'del') {
      delete ph.reqs[r.uid];
      if (r.kind === 'del') { ui.toast(r.ok ? '원본에서 마킹을 지웠습니다.' : (r.msg || '원본 기기에서 지우지 못했습니다.'), r.ok ? 2500 : 6000); if (r.ok && ph.sel === r.defectId) ph.sel = null; }
      else if (r.kind === 'add' && r.ok) {
        ph.sel = r.defectId; ph.openAfter = r.defectId; ph.addMode = false;
        ui.toast(r.floor + ' No.' + r.no + ' 마킹을 추가했습니다. 내용을 입력하세요.');
        if (rowOf(r.defectId)) { ph.openAfter = null; openRemoteEditor(rowOf(r.defectId), true); }
      } else if (r.ok) ui.toast('원본에 저장됨: No.' + (r.no || ''));
      else ui.toast(r.msg || '원본 기기에서 처리하지 못했습니다.', 6000);
      paint();
      return;
    }
    var it = ph.items[r.uid] || {}, slot = r.slot || it.slot || 'new';
    var row = rowOf(r.defectId), no = r.no || (row && row.no) || it.no || '';
    if (r.ok) {
      it.state = 'saved';
      if (row) { if (slot === 'old') row.hasOld = true; else row.hasNew = true; }
      if (!r.dup) ui.toast('원본에 저장됨: No.' + no + ' ' + SLOT_NAME[slot]);
    } else if (r.code === 'EXISTS') {
      it.state = 'ask';
      ui.confirm('No.' + no + '의 ' + SLOT_NAME[slot] + '을 교체하시겠습니까? 지금 있는 ' + SLOT_NAME[slot] + '은 그 행에서 빠집니다.', '교체').then(function (ok) {
        var b = B(); if (!b) return;
        it.state = ok ? 'sent' : 'cancel'; paint();
        Promise.resolve(b.request({ header: { t: ok ? 'confirm' : 'cancel', uid: r.uid } })).catch(function () {
          if (ok) { it.state = 'fail'; ui.toast('원본 기기와 연결이 끊겨 전하지 못했습니다. 다시 찍어 주세요.', 5000); paint(); }
        });
      });
    } else {
      it.state = 'fail';
      ui.toast(r.msg || '원본 기기에서 저장하지 못했습니다.', 5000);
    }
    paint();
  }

  // 원본에 요청 보내기 (수정·추가·도면). 연결이 없으면 오류
  function request(header) {
    var b = B(), uid = DM.uid('rq_');
    if (!b || !ph.on) return Promise.reject(new Error('원본 기기와 연결되어 있지 않습니다.'));
    var hd = Object.assign({ uid: uid }, header);
    ph.reqs[uid] = hd;
    return Promise.resolve(b.request({ header: hd })).then(function () { return uid; }, function () {
      delete ph.reqs[uid];
      throw new Error('원본 기기와 연결되어 있지 않습니다. 연결된 뒤 다시 해 주세요.');
    });
  }

  // quick: 새로 추가한 마킹이면 단계별 입력부터 (원본 기기에서 찍을 때와 같은 흐름)
  function openRemoteEditor(row, quick) {
    if (!row || !ph.list) return;
    var copy = JSON.parse(JSON.stringify(row));
    (quick ? DM.quickDefect : DM.openDefectEditor)(row.id, {
      row: copy, floors: ph.list.floors || [], legend: ph.list.legend || [], customItems: ph.list.customItems || {},
      onSave: function (patch) {
        var p = {}; Object.keys(patch).forEach(function (k) { if (EDIT_KEYS.indexOf(k) >= 0 || k === '_addCustom') p[k] = patch[k]; });
        // 새로 넣은 현장 전용 항목은 다음 목록을 받기 전에도 이 기기에서 바로 보이게
        (p._addCustom || []).forEach(function (x) { var ci = ph.list.customItems = ph.list.customItems || {}, a = ci[x.k] = ci[x.k] || []; if (a.indexOf(x.t) < 0) a.push(x.t); });
        if (!Object.keys(p).length) return;
        return request({ t: 'edit', id: row.id, patch: p }).then(function () { ui.toast('원본 기기로 보냈습니다…'); });
      },
      onDelete: function () {
        return request({ t: 'del', id: row.id }).then(function () { ui.toast('원본 기기에 마킹 삭제를 보냈습니다…'); });
      },
    });
  }

  function connect(address, quiet) {
    var b = B();
    if (!b) return Promise.reject(new Error('안드로이드 앱에서만 쓸 수 있습니다.'));
    hookPhone(b);
    var st = S.settings || {};
    return Promise.resolve(b.connect({ address: address, maxEdge: st.photoMaxEdge || 1920, watchGallery: ph.gallery })).then(function () {
      ph.on = true; ph.address = address;
      DM.db.setMeta('btPhone', { address: address, gallery: ph.gallery });
      if (!quiet) ui.toast('원본 기기에 연결하는 중… (원본 기기에서 받기를 켜 두세요)', 4000);
      paint();
    });
  }
  function disconnect() {
    var b = B();
    if (b) Promise.resolve(b.disconnect()).catch(function () {});
    ph.on = false; ph.connected = false;
    DM.db.setMeta('btPhone', null);
    paint();
  }

  // 찍은(고른) 사진을 저장 설정대로 줄여서 원본으로. replace: 보조 기기에서 이미 교체 확인을 받음
  function shoot(file, replace) {
    var row = rowOf(ph.sel), slot = ph.slot, b = B();
    if (!row || !b) return Promise.resolve();
    var st = S.settings || {}, uid = DM.uid('ph_');
    ph.items[uid] = { uid: uid, id: row.id, no: row.no, slot: slot, state: 'prep', at: Date.now() };
    paint();
    return DM.photos.compress(file, { maxEdge: st.photoMaxEdge || 1920, quality: st.photoQuality || 0.82 }).then(function (r) {
      return blobToB64(r.blob);
    }).then(function (b64) {
      return b.sendPhoto({ uid: uid, defectId: row.id, slot: slot, replace: !!replace, no: String(row.no), name: 'No' + row.no + '_' + Date.now() + '.jpg', data: b64 });
    }).then(function (r) {
      ph.items[uid].state = 'queued';
      if (r && r.queued != null) ph.queued = r.queued;
      if (!ph.connected) ui.toast('원본 기기와 연결되면 바로 보냅니다 (대기 ' + ph.queued + '장).', 3500);
      paint();
    }, function (e) {
      ph.items[uid].state = 'fail'; paint();
      throw e;
    });
  }

  function statusText() {
    if (!ph.on) return '원본 기기와 연결되어 있지 않습니다. 아래에서 원본 기기를 고르세요.';
    var s = ph.connected ? '연결됨 → ' + (ph.name || '원본 기기') : '연결 중… ' + (ph.msg || '');
    if (ph.queued) s += ' · 보낼 사진 ' + ph.queued + '장';
    return s;
  }
  function paint() { phoneChip(); if (ph.redraw) ph.redraw(); }
  function phoneChip() {
    if (!ph.on || ph.sheet) { if (ph.chip) { ph.chip.remove(); ph.chip = null; } return; }
    if (!ph.chip) { ph.chip = h('button', { class: 'bt-live on', type: 'button', onclick: openPhoneMode }); document.body.appendChild(ph.chip); }
    ph.chip.className = 'bt-live on' + (ph.connected ? ' ready' : '');
    var txt = '보조 기기 · ' + (ph.connected ? (ph.name || '원본') + ' 연결됨' : '원본 기다리는 중') + (ph.queued ? ' · 대기 ' + ph.queued + '장' : '') + ' (열기)';
    if (ph.chip.textContent !== txt) ph.chip.textContent = txt;
  }

  var STATE_TXT = { prep: '줄이는 중', queued: '보내는 중', sent: '원본 저장 중', saved: '저장됨', ask: '교체 확인', cancel: '취소함', fail: '실패' };
  function lastItem(id) {
    var best = null;
    Object.keys(ph.items).forEach(function (k) { var it = ph.items[k]; if (it.id === id && (!best || it.at > best.at)) best = it; });
    return best;
  }

  function devicePicker(onPick) {
    var box = h('div', { class: 'bt-list' }, h('p', { class: 'sub' }, '페어링된 기기 확인 중…'));
    Promise.resolve(B().paired()).then(function (r) {
      var devs = (r && r.devices) || [];
      box.textContent = '';
      if (!devs.length) { box.appendChild(h('p', { class: 'sub err' }, '페어링된 기기가 없습니다. 안드로이드 설정 → 연결 → 블루투스에서 원본 기기와 먼저 페어링해 주세요.')); return; }
      box.appendChild(h('div', { class: 'sub' }, '원본 기기(프로젝트를 열고 받기를 켠 기기)를 누르세요'));
      devs.forEach(function (d) {
        box.appendChild(h('button', { class: 'btn bt-dev' + (d.address === ph.address ? ' primary' : ''), type: 'button', onclick: function () { onPick(d); } },
          d.name + ' ', h('span', { class: 'sub' }, d.address)));
      });
    }, function (e) { box.textContent = ''; box.appendChild(h('p', { class: 'sub err' }, errMsg(e))); });
    return box;
  }

  /* 보조 기기 위치도: 원본에서 받은 도면 그림 위에 마킹을 같은 모양으로. 누르면 고르기, [마킹 추가]면 빈 곳을 눌러 추가 요청 */
  function planFloor() { var fl = (ph.list && ph.list.floors) || []; return ph.floor && fl.indexOf(ph.floor) >= 0 ? ph.floor : fl[0]; }
  function helperView(floor) {
    var C = DM.planCore, pl = ph.plans[floor];
    if (!pl || pl.none) return null;
    var key = floor + '|' + pl.imgId;
    if (ph.view && ph.view.key === key) return ph.view;
    ph.view = C.makeViewer(key, pl.src, { draw: drawHelperMarks, focus: function () {}, bind: bindHelper });
    return ph.view;
  }
  function drawHelperMarks(v) {
    var fl = v.key.split('|')[0];
    var rows = ((ph.list && ph.list.rows) || []).filter(function (r) { return r.floor === fl && typeof r.x === 'number' && typeof r.y === 'number'; });
    DM.planCore.drawMarkers(v, rows);
    var mk = ph.sel && v.marks.querySelector('.mk[data-id="' + ph.sel + '"]');
    if (mk) mk.classList.add('pick');
    v.el.classList.toggle('adding', !!ph.addMode);
  }
  function bindHelper(v) {
    var C = DM.planCore, el = v.el;
    el.addEventListener('pointerdown', function (e) {
      if (!v.ready || (e.target.closest && e.target.closest('.zoom-ctl'))) return;
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* 무시 */ }
      v.ptrs[e.pointerId] = { x: C.cX(e), y: C.cY(e) };
      var ids = Object.keys(v.ptrs);
      if (ids.length === 1) v.gesture = { type: 'one', sx: C.cX(e), sy: C.cY(e), lx: C.cX(e), ly: C.cY(e), moved: false, mk: e.target.closest && e.target.closest('.mk') };
      else if (ids.length === 2) { var a = v.ptrs[ids[0]], b = v.ptrs[ids[1]]; v.gesture = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), z0: v.z }; }
    });
    el.addEventListener('pointermove', function (e) {
      if (!v.ptrs[e.pointerId]) return;
      v.ptrs[e.pointerId] = { x: C.cX(e), y: C.cY(e) };
      var g = v.gesture; if (!g) return;
      var r = C.rectOf(el);
      if (g.type === 'pinch') {
        var ids = Object.keys(v.ptrs); if (ids.length < 2) return;
        var a = v.ptrs[ids[0]], b = v.ptrs[ids[1]], dd = Math.hypot(a.x - b.x, a.y - b.y);
        C.zoomAt(v, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top, g.z0 * dd / g.d0);
        g.z0 = v.z; g.d0 = dd; return;
      }
      if (g.type !== 'one') return;
      if (!g.moved && Math.hypot(C.cX(e) - g.sx, C.cY(e) - g.sy) > (e.pointerType === 'touch' ? C.TAP_SLOP_TOUCH : C.TAP_SLOP)) g.moved = true;
      if (!g.moved) return;
      v.tx += C.cX(e) - g.lx; v.ty += C.cY(e) - g.ly; C.apply(v);
      g.lx = C.cX(e); g.ly = C.cY(e);
    });
    function end(e) {
      if (!v.ptrs[e.pointerId]) return;
      delete v.ptrs[e.pointerId];
      var g = v.gesture, left = Object.keys(v.ptrs).length;
      if (!g || g.type !== 'one') { if (!left) v.gesture = null; return; }
      v.gesture = null;
      if (e.type === 'pointercancel' || g.moved) return;
      if (g.mk) { ph.sel = g.mk.getAttribute('data-id'); paint(); return; }
      var q = C.toRatio(v, C.cX(e), C.cY(e));
      if (!ph.addMode || q.x < 0 || q.x > 1 || q.y < 0 || q.y > 1) return;
      var fl = v.key.split('|')[0];
      ui.guard(function () {
        return request({ t: 'add', floor: fl, x: round4(q.x), y: round4(q.y), fields: {} }).then(function () { ui.toast('마킹 추가를 원본 기기로 보냈습니다…'); });
      })();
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

  function openPhoneMode() {
    var b = B();
    if (!b) { ui.toast('안드로이드 앱에서만 쓸 수 있는 기능입니다.'); return; }
    hookPhone(b);
    if (ph.sheet) return;
    var replaceNext = false;
    var cam = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden', onchange: picked }),
      gal = h('input', { type: 'file', accept: 'image/*', class: 'hidden', onchange: picked });
    function picked(e) {
      var f = e.target.files && e.target.files[0]; e.target.value = '';
      var rep = replaceNext; replaceNext = false;
      if (f) ui.guard(function () { return shoot(f, rep); })();
    }
    var head = h('div', { class: 'pm-head' }), bodyBox = h('div', { class: 'pm-body' }), selBar = h('div', { class: 'pm-selbar' });
    var shootBtn = h('button', { class: 'btn primary grow pm-shoot', onclick: function () { go(cam); } }, '촬영');
    var galBtn = h('button', { class: 'btn', onclick: function () { go(gal); } }, '갤러리');
    function go(input) {
      var row = rowOf(ph.sel);
      if (!row) { ui.toast('먼저 마킹을 고르세요.'); return; }
      var has = ph.slot === 'old' ? row.hasOld : row.hasNew;
      (has ? ui.confirm('No.' + row.no + '의 ' + SLOT_NAME[ph.slot] + '을 교체하시겠습니까? 지금 있는 ' + SLOT_NAME[ph.slot] + '은 그 행에서 빠집니다.', '교체') : Promise.resolve(true)).then(function (ok) {
        if (!ok) return;
        replaceNext = !!has; // 이미 물어봤으므로 원본에 교체 허락을 함께 보낸다
        input.click();
      });
    }

    function drawHead() {
      head.textContent = '';
      head.appendChild(h('div', { class: 'pm-st' + (ph.connected ? ' ok' : '') }, h('span', null, statusText()),
        ph.on ? h('button', { class: 'btn small', onclick: function () {
          ui.confirm('원본 기기와의 연결을 끊을까요? 아직 못 보낸 사진은 다시 연결하면 이어서 보냅니다.', '끊기').then(function (ok) { if (ok) disconnect(); });
        } }, '연결 끊기') : null));
      if (!ph.on) { head.appendChild(devicePicker(function (d) { ui.guard(function () { return connect(d.address); })(); })); return; }
      var L = ph.list;
      if (!L) { head.appendChild(h('p', { class: 'sub' }, ph.connected ? '원본 기기에서 마킹 목록을 받는 중…' : '연결되면 원본 기기의 마킹 목록을 받아 옵니다.')); return; }
      if (!L.project) { head.appendChild(h('p', { class: 'sub err' }, '원본 기기에 열린 프로젝트가 없습니다. 원본 기기에서 프로젝트를 여세요.')); return; }
      var isPlan = ph.mode === 'plan';
      var floors = (isPlan ? [] : ['']).concat(L.floors || []), cur = isPlan ? planFloor() : ph.floor;
      var fsel = h('select', { class: 'inp', onchange: function (e) { ph.floor = e.target.value; ph.addMode = false; ph.redraw(); } },
        floors.map(function (f) { var o = h('option', { value: f }, f || '전체 층'); if (f === cur) o.selected = true; return o; }));
      var tabs = h('div', { class: 'pm-seg' }, [['plan', '위치도'], ['list', '목록']].map(function (m) {
        return h('button', { class: 'btn small' + (ph.mode === m[0] ? ' primary' : ''), type: 'button', onclick: function () { ph.mode = m[0]; ph.addMode = false; ph.redraw(); } }, m[1]);
      }));
      head.appendChild(h('div', { class: 'pm-proj' }, h('b', null, L.project.name), h('span', { class: 'sub' }, ' · 마킹 ' + (L.rows || []).length + '개')));
      head.appendChild(h('div', { class: 'pm-filter' }, tabs, fsel,
        isPlan ? h('button', { class: 'btn small' + (ph.addMode ? ' primary on' : ''), type: 'button', onclick: function () { ph.addMode = !ph.addMode; ph.redraw(); } }, ph.addMode ? '마킹 추가 켜짐' : '마킹 추가')
          : h('input', { class: 'inp', type: 'search', placeholder: '번호·위치·부재 찾기', value: ph.q, oninput: function (e) { ph.q = e.target.value; drawBody(); } })));
    }

    function drawBody() {
      var L = ph.list;
      if (!ph.on || !L || !L.project) { bodyBox.textContent = ''; return; }
      if (ph.mode === 'plan') {
        var fl = planFloor(), pl = ph.plans[fl], want = (L.plans || {})[fl];
        if (pl && (pl.none ? !!want : want && want !== pl.imgId)) { delete ph.plans[fl]; ph.planAsked[fl] = 0; pl = null; } // 원본에서 도면을 바꿈
        if (!pl) {
          if (!ph.planAsked[fl] && ph.connected) { ph.planAsked[fl] = 1; request({ t: 'planReq', floor: fl }).catch(function () { ph.planAsked[fl] = 0; }); }
          bodyBox.textContent = ''; bodyBox.appendChild(h('p', { class: 'sub' }, fl + ' 도면을 원본 기기에서 받는 중…'));
          return;
        }
        if (pl.none) { bodyBox.textContent = ''; bodyBox.appendChild(h('p', { class: 'sub err' }, '원본 기기에 ' + fl + ' 도면이 없습니다. [목록]에서 고르세요.')); return; }
        var v = helperView(fl);
        if (v.el.parentNode !== bodyBox) { bodyBox.textContent = ''; bodyBox.appendChild(v.el); }
        bodyBox.appendChild(h('p', { class: 'sub pm-hint' + (ph.addMode ? ' on' : '') }, ph.addMode ? '도면의 빈 곳을 누르면 새 마킹을 원본 기기에 추가합니다.' : '마킹을 눌러 고르세요. 두 손가락으로 확대합니다.'));
        while (bodyBox.children.length > 2) bodyBox.removeChild(bodyBox.children[1]);
        if (v.ready) { DM.planCore.apply(v); drawHelperMarks(v); }
        return;
      }
      var sc = bodyBox.scrollTop;
      bodyBox.textContent = '';
      var list = h('div', { class: 'pm-list' }); bodyBox.appendChild(list);
      var q = ph.q.trim().toLowerCase();
      var rows = (L.rows || []).filter(function (r) {
        if (ph.floor && r.floor !== ph.floor) return false;
        if (!q) return true;
        return String(r.no) === q || [r.floor, r.location, r.member, r.gridCol, r.typeShape, r.origNo].join(' ').toLowerCase().indexOf(q) >= 0;
      });
      if (!rows.length) { list.appendChild(h('p', { class: 'sub' }, (L.rows || []).length ? '해당하는 마킹이 없습니다.' : '원본 프로젝트에 마킹이 없습니다.')); return; }
      var lastFloor = null;
      rows.forEach(function (r) {
        if (!ph.floor && r.floor !== lastFloor) { list.appendChild(h('div', { class: 'pm-floor' }, r.floor)); lastFloor = r.floor; }
        var it = lastItem(r.id);
        list.appendChild(h('button', { class: 'pm-row' + (ph.sel === r.id ? ' on' : ''), type: 'button', onclick: function () { ph.sel = r.id; drawBody(); updFoot(); } },
          h('span', { class: 'pm-no', style: { borderColor: r._color || '', color: r._color || '' } }, String(r.no)),
          h('span', { class: 'pm-txt' },
            h('span', { class: 'pm-t1' }, [r.location, r.member, r.gridCol].filter(function (x) { return x && x !== '-'; }).join(' · ') || r.floor),
            h('span', { class: 'pm-t2' }, r.typeShape || '(유형 미입력)')),
          it ? h('span', { class: 'pm-state s-' + it.state }, STATE_TXT[it.state] || '') : null,
          h('span', { class: 'pm-ph' + (r.hasOld ? ' y' : '') }, '이전'),
          h('span', { class: 'pm-ph' + (r.hasNew ? ' y' : '') }, '현재')));
      });
      bodyBox.scrollTop = sc;
    }
    function updFoot() {
      var row = rowOf(ph.sel);
      shootBtn.disabled = galBtn.disabled = !row || !ph.on;
      shootBtn.textContent = row ? SLOT_NAME[ph.slot] + ' 촬영' : '마킹을 고르세요';
      selBar.textContent = '';
      if (!ph.on || !ph.list || !ph.list.project) return;
      if (!row) { selBar.appendChild(h('span', { class: 'sub' }, '고른 마킹 없음')); return; }
      var it = lastItem(row.id);
      selBar.appendChild(h('span', { class: 'pm-no', style: { borderColor: row._color || '', color: row._color || '' } }, String(row.no)));
      selBar.appendChild(h('span', { class: 'pm-txt' },
        h('span', { class: 'pm-t1' }, row.floor + ' · ' + (row.typeShape || '(유형 미입력)')),
        h('span', { class: 'pm-t2' }, '사진: 이전 ' + (row.hasOld ? '있음' : '없음') + ' · 현재 ' + (row.hasNew ? '있음' : '없음') + (it ? ' · ' + (STATE_TXT[it.state] || '') : ''))));
      selBar.appendChild(h('button', { class: 'btn small', onclick: function () { openRemoteEditor(rowOf(ph.sel)); } }, '내용 입력'));
      selBar.appendChild(h('div', { class: 'pm-seg pm-slot' }, ['new', 'old'].map(function (k) {
        return h('button', { class: 'btn small' + (ph.slot === k ? ' primary' : ''), type: 'button', onclick: function () { ph.slot = k; updFoot(); } }, k === 'new' ? '현재 사진에' : '이전 사진에');
      })));
    }
    var galChk = h('label', { class: 'chk pm-gal' },
      h('input', { type: 'checkbox', checked: ph.gallery, onchange: function (e) {
        var on = e.target.checked, bb = B();
        ph.gallery = on;
        if (!ph.on || !bb.setWatchGallery) { DM.db.setMeta('btPhone', ph.on ? { address: ph.address, gallery: on } : null); return; }
        Promise.resolve(bb.setWatchGallery({ on: on })).then(function () {
          DM.db.setMeta('btPhone', { address: ph.address, gallery: on });
        }, function (er) { ph.gallery = false; e.target.checked = false; ui.toast(errMsg(er), 5000); });
      } }), ' 기본 카메라 앱으로 찍은 사진도 보내기 (원본 기기에 열린 편집창으로)');

    var s = ui.sheet('보조 기기 (촬영·입력)', [head, bodyBox, selBar, galChk, cam, gal], [
      h('button', { class: 'btn', onclick: function () { s.close(); } }, '닫기'),
      galBtn, shootBtn], function () { ph.sheet = null; ph.redraw = null; phoneChip(); });
    s.box.classList.add('pm-sheet');
    var close0 = s.close;
    s.close = function () { ph.sheet = null; ph.redraw = null; close0(); phoneChip(); };
    ph.sheet = s;
    ph.redraw = function () { drawHead(); drawBody(); updFoot(); };
    paint();
    if (ph.on && ph.connected && b.request) Promise.resolve(b.request({ header: { t: 'listReq' } })).catch(function () {});
  }

  // 앱 시작: 예전에 켜 두었던 역할을 다시 켠다
  function autoStart() {
    if (!B()) return;
    DM.db.getMeta('btListen', false).then(function (on) { if (on) startTablet(true); });
    DM.db.getMeta('btPhone', null).then(function (c) {
      if (!c || !c.address) return;
      ph.gallery = !!c.gallery;
      return DM.db.getMeta('btPhoneList', null).then(function (L) { if (L && !ph.list) ph.list = L; return connect(c.address, true); });
    }).catch(function () {});
  }

  DM.bt = {
    available: function () { return !!B(); },
    // 원본 기기
    startTablet: startTablet, stopTablet: stopTablet, setTarget: setTarget, attachPending: attachPending,
    tabletState: function () { return { on: tab.on, starting: tab.starting, peers: peerNames(), pending: tab.pending.length }; },
    // 보조 기기
    openPhoneMode: openPhoneMode, disconnectPhone: disconnect,
    phoneState: function () { return { on: ph.on, connected: ph.connected, name: ph.name, queued: ph.queued }; },
    autoStart: autoStart,
    // 카메라 폰(camlink.js)이 같은 사진 저장 규칙(교체 확인·중복 거르기·편집창 우선)을 쓰게
    curTarget: curTarget,
    receivePhoto: function (p) {
      if (!tab.seenLoaded) { tab.seenLoaded = true; DM.db.getMeta('btSeen', []).then(function (a) { (a || []).forEach(function (u) { tab.seen[u] = 1; }); }); }
      onPhoto(p);
    },
    confirmHeld: function (uid, yes) { var it = tab.held[uid]; delete tab.held[uid]; if (it && yes) queue(Object.assign(it, { replace: true })); },
  };
})(window.DM = window.DM || {});
