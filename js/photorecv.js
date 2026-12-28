/* 받은 사진 저장 규칙 (DM.photoIn, 18.33.0 — 블루투스 보조 기기를 빼면서 btlink.js 에서 옮김).
   카메라 폰(camlink.js)이 보낸 사진을 받아 저장한다.
   - 찍을 대상: 결함 편집창·새 결함 입력·전경 창이 열릴 때 setTarget 으로 등록 → 폰 화면에 그 번호.
     대상 객체: { id, label(), alive(), has(key), attach(files, confirmed, slot, remote) → Promise, view? }
     단면 규격(D) 창: { steelId, row() 지금 찍을 치수 칸, rows(), steel(), put(i, file) }. 사진의 defectId = '장비행id#치수칸'
     철근콘크리트·철골 마킹 창(rcphoto.js phoneTarget): 같은 모양, '장비행id#항목 차례' → 그 항목 사진에 더함
   - 사진에 결함 id 가 있으면 그 행으로. 그 행 편집창이 열려 있으면 편집창을 통해(편집창 [저장]이 덮어쓰지 않게).
   - 칸에 사진이 있으면 폰에 교체 확인(EXISTS) → 폰이 confirm 을 보내면 confirmHeld 로 저장.
   - 전경은 누적이라 교체 확인 없이 계속 더한다.
   - 같은 uid 는 한 번만(연결이 끊겨 다시 보낸 사진), 받은 순서대로 하나씩. */
(function (DM) {
  'use strict';
  var ui = DM.ui, S = DM.store;
  var SLOT_NAME = { 'new': '현재 사진', old: '이전 사진' };
  var st = { target: null, seen: {}, seenLoaded: false, held: {}, chain: Promise.resolve() };

  function errMsg(e) { return (e && e.message) || String(e); }
  function b64ToFile(b64, name) {
    var bin = atob(b64), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    var blob = new Blob([u], { type: 'image/jpeg' });
    try { return new File([blob], String(name || 'photo').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }); } catch (e) { return blob; }
  }

  function setTarget(t) { st.target = t; }
  function curTarget() { var t = st.target; return t && t.alive() ? t : null; }

  // 'cam:' + 카메라 폰 endpoint
  function reply(peer, o) {
    if (String(peer || '').indexOf('cam:') === 0 && DM.cam) DM.cam.reply(peer.slice(4), Object.assign({ t: 'result' }, o));
  }
  function remember(uid) {
    if (!uid) return;
    st.seen[uid] = 1;
    var keys = Object.keys(st.seen);
    if (keys.length > 400) keys.slice(0, keys.length - 300).forEach(function (k) { delete st.seen[k]; });
    DM.db.setMeta('btSeen', Object.keys(st.seen)).catch(function () {});
  }
  function queue(p) { st.chain = st.chain.then(function () { return handle(p); }).catch(function (e) { console.error(e); }); }

  // 단면 규격(D) 측정 사진: 창이 열려 있으면 창을 거쳐, 닫혔으면 그 행에 바로
  function handleSteel(p, eid, i) {
    var e = S.project && S.equips.find(function (x) { return x.id === eid; }), t = curTarget(), live = t && t.steelId === eid ? t : null;
    if (e && (e.rc || e.sm) && DM.rcPhoto) { // 철근콘크리트·철골 마킹: '행id#항목 차례' → 그 항목 사진에 더함 (교체 확인 없음, 2026-12-21)
      var job = DM.rcPhoto.fromPhone(eid, i, b64ToFile(p.data, p.name));
      if (!job) { remember(p.uid); reply(p.peer, { uid: p.uid, ok: false, code: 'NOT_FOUND', defectId: p.defectId, msg: '태블릿에서 그 조사 항목을 찾지 못했습니다.' }); return; }
      return job.then(function (what) {
        remember(p.uid); reply(p.peer, { uid: p.uid, ok: true, defectId: p.defectId, no: what, slot: 'new' });
        ui.toast('카메라 사진 → ' + what + (p.from ? ' (' + p.from + ')' : ''));
      }, function (err) {
        reply(p.peer, { uid: p.uid, ok: false, code: 'FAIL', defectId: p.defectId, msg: '태블릿에서 저장하지 못했습니다: ' + errMsg(err) });
        ui.toast('카메라 사진을 저장하지 못했습니다: ' + errMsg(err), 5000);
      });
    }
    var s = live ? live.steel() : (e && e.steel) || {}, n = DM.steel.count(s.shape), what = p.no || '단면 규격';
    if (!e || (s.shape && i >= n)) {
      remember(p.uid);
      reply(p.peer, { uid: p.uid, ok: false, code: 'NOT_FOUND', defectId: p.defectId, msg: e ? '태블릿에서 형강 모양이 바뀌어 그 치수 칸이 없습니다.' : '태블릿에서 그 장비 마킹을 찾지 못했습니다 (지워졌거나 다른 프로젝트).' });
      ui.toast('카메라 사진: ' + what + ' 칸을 찾지 못해 저장하지 않았습니다.', 5000);
      return;
    }
    if ((s.photos || [])[i] && !p.replace) { hold(p, { defectId: p.defectId, no: what, slot: 'new' }); return; }
    var file = b64ToFile(p.data, p.name);
    return Promise.resolve(live ? live.put(i, file) : S.attachEquipPhoto(eid, file, i)).then(function () {
      remember(p.uid);
      reply(p.peer, { uid: p.uid, ok: true, defectId: p.defectId, no: what, slot: 'new' });
      ui.toast('카메라 사진 → ' + what + ' 저장' + (p.from ? ' (' + p.from + ')' : ''));
    }, function (err) {
      reply(p.peer, { uid: p.uid, ok: false, code: 'FAIL', defectId: p.defectId, msg: '태블릿에서 저장하지 못했습니다: ' + errMsg(err) });
      ui.toast('카메라 사진을 저장하지 못했습니다: ' + errMsg(err), 5000);
    });
  }
  function hold(p, o) { // 폰에서 [교체]를 누르면 저장
    st.held[p.uid] = p;
    var keys = Object.keys(st.held); if (keys.length > 20) delete st.held[keys[0]];
    reply(p.peer, Object.assign({ uid: p.uid, ok: false, code: 'EXISTS' }, o));
  }

  function handle(p) {
    var m = /^(.+)#(\d)$/.exec(p.defectId || '');
    if (m) return handleSteel(p, m[1], +m[2]);
    var slot = p.slot === 'old' ? 'old' : 'new', key = slot === 'old' ? 'oldPhotoId' : 'newPhotoId';
    var d = S.project && S.defects.find(function (x) { return x.id === p.defectId; });
    var vt = curTarget();
    if (!d && vt && vt.view && vt.id === p.defectId) { // 전경 창이 열려 있으면 그 전경에 한 장 더 (누적)
      return Promise.resolve(vt.attach([b64ToFile(p.data, p.name)], true)).then(function () {
        remember(p.uid);
        reply(p.peer, { uid: p.uid, ok: true, defectId: p.defectId, no: vt.label(), slot: 'new' });
        ui.toast('카메라 사진 → ' + vt.label() + (p.from ? ' (' + p.from + ')' : ''));
      }, function (e) { reply(p.peer, { uid: p.uid, ok: false, code: 'FAIL', defectId: p.defectId, msg: '저장하지 못했습니다: ' + errMsg(e) }); });
    }
    if (!d) {
      remember(p.uid);
      reply(p.peer, { uid: p.uid, ok: false, code: 'NOT_FOUND', defectId: p.defectId, msg: '태블릿에서 그 결함을 찾지 못했습니다 (지워졌거나 다른 프로젝트). 태블릿에서 대상을 다시 연 뒤 찍어 주세요.' });
      ui.toast('카메라 사진: 결함을 찾지 못해 저장하지 않았습니다 (No.' + (p.no || '?') + ').', 5000);
      return;
    }
    var t = curTarget(), editing = t && t.id === d.id;
    var has = editing && t.has ? t.has(key) : !!d[key];
    if (has && !p.replace) { hold(p, { defectId: d.id, no: d.no, slot: slot }); return; }
    var file = b64ToFile(p.data, p.name);
    var job = editing ? t.attach([file], true, slot, true) : S.attachPhoto(d.id, file, slot, { remote: true });
    return Promise.resolve(job).then(function () {
      remember(p.uid);
      reply(p.peer, { uid: p.uid, ok: true, defectId: d.id, no: d.no, slot: slot });
      ui.toast('카메라 사진 → No.' + d.no + ' ' + SLOT_NAME[slot] + ' 저장' + (p.from ? ' (' + p.from + ')' : ''));
    }, function (e) {
      reply(p.peer, { uid: p.uid, ok: false, code: 'FAIL', defectId: d.id, no: d.no, msg: '태블릿에서 저장하지 못했습니다: ' + errMsg(e) });
      ui.toast('카메라 사진을 저장하지 못했습니다: ' + errMsg(e), 5000);
    });
  }

  DM.photoIn = {
    setTarget: setTarget, curTarget: curTarget,
    receivePhoto: function (p) {
      var go = function () {
        if (p.uid && st.seen[p.uid]) { reply(p.peer, { uid: p.uid, ok: true, dup: true, defectId: p.defectId }); return; }
        queue(p);
      };
      if (!st.seenLoaded) st.seenLoaded = DM.db.getMeta('btSeen', []).then(function (a) { (a || []).forEach(function (u) { st.seen[u] = 1; }); }, function () {});
      st.seenLoaded.then(go);
    },
    confirmHeld: function (uid, yes) { var it = st.held[uid]; delete st.held[uid]; if (it && yes) queue(Object.assign(it, { replace: true })); },
  };
})(window.DM = window.DM || {});
