/* 블루투스 폰↔태블릿 동시 작업 (v18.10.0, DM.bt). 실제 통신은 native/android/BtPhotosPlugin.java.
   태블릿: [받기]를 켜 두면 연결된 폰에 지금 프로젝트의 마킹 목록을 보내고(바뀔 때마다 다시),
           폰이 마킹을 골라 찍은 사진을 그 마킹(결함 행 id)의 칸에 바로 저장한다 → 편집창을 열어 둘 필요 없음.
           칸에 이미 사진이 있으면 폰에 '교체하시겠습니까?'를 띄우게 하고, 폰에서 [교체]를 누르면 그때 저장한다.
           폰의 기본 카메라 앱으로 찍어 보낸 사진(마킹 지정 없음)은 열려 있는 결함 편집창의 현재 사진으로, 닫혀 있으면 '대기 사진'으로.
   폰:     [폰 촬영 모드] — 태블릿에서 받은 마킹 목록에서 고르고 [촬영] → 사진이 마킹 id 와 함께 태블릿으로.
           보내기는 안드로이드 쪽 대기열이 맡아서 연결이 잠깐 끊겨도 사진을 잃지 않고, 다시 연결되면 이어서 보낸다.
   이전 사진(전회차 조사)은 '이전 사진에 넣기'를 고른 경우에만 바뀐다. 현재 사진이 이전 사진으로 밀려나는 일은 없다.
   켜 둔 역할은 meta(btListen / btPhone)에 기억해서 앱을 다시 켜면 자동으로 이어진다. 브라우저 시험은 DM.btMock. */
(function (DM) {
  'use strict';
  var h = DM.h, ui = DM.ui, S = DM.store;
  var SLOT_NAME = { 'new': '현재 사진', old: '이전 사진' };

  function B() {
    if (DM.btMock) return DM.btMock;
    var C = window.Capacitor;
    if (!C || !C.isNativePlatform || !C.isNativePlatform() || (C.getPlatform && C.getPlatform() !== 'android')) return null;
    return (C.Plugins && C.Plugins.BtPhotos) || (C.registerPlugin ? C.registerPlugin('BtPhotos') : null);
  }
  function errMsg(e) { return (e && e.message) || String(e); }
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

  /* ════════════ 태블릿 ════════════ */
  var tab = { on: false, starting: false, hooked: false, peers: {}, target: null, pending: [], gq: [], gbusy: false,
    chip: null, timer: null, seen: {}, held: {}, chain: Promise.resolve(), listT: null };

  function peerNames() { return Object.keys(tab.peers).map(function (k) { return tab.peers[k]; }); }

  // 결함 편집창이 열릴 때 등록: { id, label(), alive(), has(key), attach(files, confirmed, slot) → Promise }
  function setTarget(t) { tab.target = t; updChip(); }
  function curTarget() { var t = tab.target; return t && t.alive() ? t : null; }

  function listPayload() {
    var p = S.project;
    if (!p) return { project: null, rows: [], floors: [] };
    return {
      project: { id: p.id, name: p.name }, floors: p.floors.slice(), at: Date.now(),
      rows: S.defects.map(function (d) {
        return { id: d.id, no: d.no, floor: d.floor, location: d.location || '', member: d.member || '', gridCol: d.gridCol || '',
          typeShape: d.typeShape || '', origNo: d.origNo || '', hasOld: !!d.oldPhotoId, hasNew: !!d.newPhotoId };
      }),
    };
  }
  function sendList(peer) {
    var b = B();
    if (!b || !b.send || !tab.on) return;
    var o = { header: { t: 'list' }, text: JSON.stringify(listPayload()) };
    if (peer) o.peer = peer;
    Promise.resolve(b.send(o)).catch(function () {});
  }
  function listSoon() {
    if (!tab.on || !Object.keys(tab.peers).length) return;
    clearTimeout(tab.listT);
    tab.listT = setTimeout(function () { sendList(); }, 800);
  }
  function reply(peer, o) {
    var b = B();
    if (b && b.send && tab.on) Promise.resolve(b.send({ peer: peer, header: Object.assign({ t: 'result' }, o) })).catch(function () {});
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
      tab.peers[p.peer || p.name] = p.name || '폰'; updChip();
      ui.toast('블루투스로 ' + (p.name || '폰') + ' 연결됨');
      sendList(p.peer);
    });
    b.addListener('btDisconnected', function (p) { delete tab.peers[p.peer || p.name]; updChip(); });
    b.addListener('message', function (m) {
      var hd = m.header || {};
      if (hd.t === 'hello' || hd.t === 'listReq') sendList(m.peer);
      else if (hd.t === 'confirm') { var it = tab.held[hd.uid]; delete tab.held[hd.uid]; if (it) queue(Object.assign(it, { replace: true })); }
      else if (hd.t === 'cancel') delete tab.held[hd.uid];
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
      if (!quiet) ui.toast('블루투스 받기를 켰습니다. 폰 앱에서 설정 → [이 기기 = 폰 (촬영 모드)]를 여세요.', 5000);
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

  // 마킹(defectId)이 지정된 사진. 받은 순서대로 하나씩 처리한다.
  function onPhoto(p) {
    if (p.uid && tab.seen[p.uid]) { reply(p.peer, { uid: p.uid, ok: true, dup: true, defectId: p.defectId }); return; } // 연결이 끊겨 다시 보낸 사진
    queue(p);
  }
  function queue(p) { tab.chain = tab.chain.then(function () { return handle(p); }).catch(function (e) { console.error(e); }); }

  function handle(p) {
    var slot = p.slot === 'old' ? 'old' : 'new', key = slot === 'old' ? 'oldPhotoId' : 'newPhotoId';
    var d = S.project && S.defects.find(function (x) { return x.id === p.defectId; });
    if (!d) {
      // 태블릿에서 그 마킹을 지웠거나 다른 프로젝트를 열었다 → 잃지 않게 대기 사진으로
      tab.pending.push({ uid: p.uid, name: p.name, date: p.date || Date.now(), data: p.data });
      remember(p.uid); updChip();
      reply(p.peer, { uid: p.uid, ok: false, code: 'NOT_FOUND', defectId: p.defectId, msg: '태블릿에서 그 마킹을 찾지 못해 대기 사진으로 두었습니다.' });
      ui.toast('폰 사진: 마킹을 찾지 못해 대기 사진으로 두었습니다 (No.' + (p.no || '?') + ').', 5000);
      return;
    }
    var t = curTarget(), editing = t && t.id === d.id;
    var has = editing && t.has ? t.has(key) : !!d[key];
    if (has && !p.replace) {
      tab.held[p.uid] = p; // 폰에서 [교체]를 누르면 저장
      var keys = Object.keys(tab.held); if (keys.length > 20) delete tab.held[keys[0]];
      reply(p.peer, { uid: p.uid, ok: false, code: 'EXISTS', defectId: d.id, no: d.no, slot: slot });
      return;
    }
    var file = b64ToFile(p.data, p.name);
    // 그 행의 편집창이 열려 있으면 편집창을 통해 넣는다(편집창의 [저장]이 새 사진을 덮어쓰지 않게)
    var job = editing ? t.attach([file], true, slot) : S.attachPhoto(d.id, file, slot);
    return Promise.resolve(job).then(function () {
      remember(p.uid);
      reply(p.peer, { uid: p.uid, ok: true, defectId: d.id, no: d.no, slot: slot });
      ui.toast('폰 사진 → No.' + d.no + ' ' + SLOT_NAME[slot] + ' 저장' + (p.from ? ' (' + p.from + ')' : ''));
    }, function (e) {
      reply(p.peer, { uid: p.uid, ok: false, code: 'FAIL', defectId: d.id, no: d.no, msg: '태블릿에서 저장하지 못했습니다: ' + errMsg(e) });
      ui.toast('폰 사진을 저장하지 못했습니다: ' + errMsg(e), 5000);
    });
  }

  // 마킹 지정 없이 온 사진(폰 기본 카메라): 열려 있는 편집창의 현재 사진으로, 없으면 대기 사진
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
      ui.toast('폰 사진이 왔습니다. 결함 편집창을 열면 붙일 수 있습니다 (대기 ' + tab.pending.length + '장).', 3500);
      pumpGallery(); return;
    }
    tab.gbusy = true;
    Promise.resolve(t.attach([b64ToFile(it.data, it.name)], false, 'new')).then(function () {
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
    if (!tab.chip) { tab.chip = h('button', { class: 'usb-live', type: 'button', onclick: openTabletMenu }); document.body.appendChild(tab.chip); }
    var names = peerNames(), t = curTarget(), txt;
    if (msg) txt = msg;
    else if (tab.on) txt = '블루투스 받기 · ' + (names.length ? names.join(', ') + ' 연결됨' : '폰 기다리는 중') + (t ? ' · 편집창 ' + t.label() : '');
    else txt = '블루투스 받기 꺼짐';
    if (!msg && tab.pending.length) txt += ' · 대기 ' + tab.pending.length + '장';
    tab.chip.className = 'usb-live' + (tab.on ? ' on' : '') + (tab.on && names.length ? ' ready' : '');
    if (tab.chip.textContent !== txt) tab.chip.textContent = txt;
  }
  function openTabletMenu() {
    var names = peerNames(), s;
    var body = [h('p', { class: 'msg' }, tab.on
      ? (names.length ? '연결된 폰: ' + names.join(', ') + '. ' : '폰을 기다리는 중입니다. ') + '폰에서 마킹을 골라 찍으면 그 마킹에 바로 저장됩니다. 편집창은 열어 두지 않아도 됩니다.'
      : '블루투스 받기가 꺼져 있습니다.'),
      tab.pending.length ? h('p', { class: 'sub' }, '대기 사진 ' + tab.pending.length + '장 — 결함 편집창의 [대기 사진 붙이기]로 붙일 수 있습니다.') : null];
    s = ui.sheet('블루투스 받기 (태블릿)', body, [
      tab.pending.length ? h('button', { class: 'btn', onclick: function () { tab.pending = []; updChip(); s.close(); } }, '대기 사진 비우기') : null,
      tab.on ? h('button', { class: 'btn danger', onclick: function () { stopTablet(); s.close(); ui.toast('블루투스 받기를 껐습니다.'); } }, '받기 끄기')
        : h('button', { class: 'btn primary', onclick: function () { s.close(); startTablet(); } }, '받기 켜기'),
      h('button', { class: 'btn grow', onclick: function () { s.close(); } }, '닫기')].filter(Boolean));
  }

  /* ════════════ 폰 ════════════ */
  var ph = { hooked: false, on: false, connected: false, name: '', address: '', queued: 0, msg: '',
    list: null, sel: null, slot: 'new', floor: '', q: '', items: {}, chip: null, sheet: null, redraw: null, gallery: false };

  function hookPhone(b) {
    if (ph.hooked || !b.addListener) return;
    ph.hooked = true;
    b.addListener('sendStatus', function (p) {
      var was = ph.connected;
      ph.connected = p.state === 'connected' || p.state === 'sending';
      if (p.name) ph.name = p.name;
      if (p.queued != null) ph.queued = p.queued;
      ph.msg = p.state === 'waiting' || p.state === 'error' ? (p.message || '') : '';
      if (ph.connected && !was) ui.toast('태블릿(' + ph.name + ')과 연결되었습니다.');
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
      } else if (hd.t === 'result') onResult(hd);
    });
  }

  function rowOf(id) { return ph.list && (ph.list.rows || []).find(function (r) { return r.id === id; }); }

  function onResult(r) {
    var it = ph.items[r.uid] || {}, slot = r.slot || it.slot || 'new';
    var row = rowOf(r.defectId), no = r.no || (row && row.no) || it.no || '';
    if (r.ok) {
      it.state = 'saved';
      if (row) { if (slot === 'old') row.hasOld = true; else row.hasNew = true; }
      if (!r.dup) ui.toast('태블릿에 저장됨: No.' + no + ' ' + SLOT_NAME[slot]);
    } else if (r.code === 'EXISTS') {
      it.state = 'ask';
      ui.confirm('No.' + no + '의 ' + SLOT_NAME[slot] + '을 교체하시겠습니까? 지금 있는 ' + SLOT_NAME[slot] + '은 그 행에서 빠집니다.', '교체').then(function (ok) {
        var b = B(); if (!b) return;
        it.state = ok ? 'sent' : 'cancel'; paint();
        Promise.resolve(b.request({ header: { t: ok ? 'confirm' : 'cancel', uid: r.uid } })).catch(function () {
          if (ok) { it.state = 'fail'; ui.toast('태블릿과 연결이 끊겨 전하지 못했습니다. 다시 찍어 주세요.', 5000); paint(); }
        });
      });
    } else {
      it.state = 'fail';
      ui.toast(r.msg || '태블릿에서 저장하지 못했습니다.', 5000);
    }
    paint();
  }

  function connect(address, quiet) {
    var b = B();
    if (!b) return Promise.reject(new Error('안드로이드 앱에서만 쓸 수 있습니다.'));
    hookPhone(b);
    var st = S.settings || {};
    return Promise.resolve(b.connect({ address: address, maxEdge: st.photoMaxEdge || 1920, watchGallery: ph.gallery })).then(function () {
      ph.on = true; ph.address = address;
      DM.db.setMeta('btPhone', { address: address, gallery: ph.gallery });
      if (!quiet) ui.toast('태블릿에 연결하는 중… (태블릿에서 블루투스 받기를 켜 두세요)', 4000);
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

  // 찍은(고른) 사진을 저장 설정대로 줄여서 태블릿으로. replace: 폰에서 이미 교체 확인을 받음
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
      if (!ph.connected) ui.toast('태블릿과 연결되면 바로 보냅니다 (대기 ' + ph.queued + '장).', 3500);
      paint();
    }, function (e) {
      ph.items[uid].state = 'fail'; paint();
      throw e;
    });
  }

  function statusText() {
    if (!ph.on) return '태블릿과 연결되어 있지 않습니다. 아래에서 태블릿을 고르세요.';
    var s = ph.connected ? '연결됨 → ' + (ph.name || '태블릿') : '연결 중… ' + (ph.msg || '');
    if (ph.queued) s += ' · 보낼 사진 ' + ph.queued + '장';
    return s;
  }
  function paint() { phoneChip(); if (ph.redraw) ph.redraw(); }
  function phoneChip() {
    if (!ph.on || ph.sheet) { if (ph.chip) { ph.chip.remove(); ph.chip = null; } return; }
    if (!ph.chip) { ph.chip = h('button', { class: 'usb-live on', type: 'button', onclick: openPhoneMode }); document.body.appendChild(ph.chip); }
    ph.chip.className = 'usb-live on' + (ph.connected ? ' ready' : '');
    var txt = '폰 촬영 모드 · ' + (ph.connected ? (ph.name || '태블릿') + ' 연결됨' : '태블릿 기다리는 중') + (ph.queued ? ' · 대기 ' + ph.queued + '장' : '') + ' (열기)';
    if (ph.chip.textContent !== txt) ph.chip.textContent = txt;
  }

  var STATE_TXT = { prep: '줄이는 중', queued: '보내는 중', sent: '태블릿 저장 중', saved: '저장됨', ask: '교체 확인', cancel: '취소함', fail: '실패' };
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
      if (!devs.length) { box.appendChild(h('p', { class: 'sub err' }, '페어링된 기기가 없습니다. 안드로이드 설정 → 연결 → 블루투스에서 태블릿과 먼저 페어링해 주세요.')); return; }
      box.appendChild(h('div', { class: 'sub' }, '연결할 태블릿을 누르세요'));
      devs.forEach(function (d) {
        box.appendChild(h('button', { class: 'btn bt-dev' + (d.address === ph.address ? ' primary' : ''), type: 'button', onclick: function () { onPick(d); } },
          d.name + ' ', h('span', { class: 'sub' }, d.address)));
      });
    }, function (e) { box.textContent = ''; box.appendChild(h('p', { class: 'sub err' }, errMsg(e))); });
    return box;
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
    var head = h('div', { class: 'pm-head' }), listBox = h('div', { class: 'pm-list' });
    var shootBtn = h('button', { class: 'btn primary grow pm-shoot', onclick: function () { go(cam); } }, '촬영');
    var galBtn = h('button', { class: 'btn', onclick: function () { go(gal); } }, '갤러리');
    function go(input) {
      var row = rowOf(ph.sel);
      if (!row) { ui.toast('먼저 마킹을 고르세요.'); return; }
      var has = ph.slot === 'old' ? row.hasOld : row.hasNew;
      (has ? ui.confirm('No.' + row.no + '의 ' + SLOT_NAME[ph.slot] + '을 교체하시겠습니까? 지금 있는 ' + SLOT_NAME[ph.slot] + '은 그 행에서 빠집니다.', '교체') : Promise.resolve(true)).then(function (ok) {
        if (!ok) return;
        replaceNext = !!has; // 이미 물어봤으므로 태블릿에 교체 허락을 함께 보낸다
        input.click();
      });
    }

    function drawHead() {
      head.textContent = '';
      head.appendChild(h('div', { class: 'pm-st' + (ph.connected ? ' ok' : '') }, statusText()));
      if (!ph.on) {
        head.appendChild(devicePicker(function (d) { ui.guard(function () { return connect(d.address); })(); }));
        return;
      }
      var L = ph.list;
      if (!L) { head.appendChild(h('p', { class: 'sub' }, ph.connected ? '태블릿에서 마킹 목록을 받는 중…' : '연결되면 태블릿의 마킹 목록을 받아 옵니다.')); return; }
      if (!L.project) { head.appendChild(h('p', { class: 'sub err' }, '태블릿에 열린 프로젝트가 없습니다. 태블릿에서 프로젝트를 여세요.')); return; }
      var floors = [''].concat(L.floors || []);
      if (ph.floor && floors.indexOf(ph.floor) < 0) ph.floor = '';
      var fsel = h('select', { class: 'inp', onchange: function (e) { ph.floor = e.target.value; drawList(); } },
        floors.map(function (f) { var o = h('option', { value: f }, f || '전체 층'); if (f === ph.floor) o.selected = true; return o; }));
      var qin = h('input', { class: 'inp', type: 'search', placeholder: '번호·위치·부재 찾기', value: ph.q, oninput: function (e) { ph.q = e.target.value; drawList(); } });
      var seg = h('div', { class: 'pm-seg' },
        ['new', 'old'].map(function (k) {
          return h('button', { class: 'btn small' + (ph.slot === k ? ' primary' : ''), type: 'button', onclick: function () { ph.slot = k; drawHead(); updFoot(); } }, k === 'new' ? '현재 사진에 넣기' : '이전 사진에 넣기');
        }));
      head.appendChild(h('div', { class: 'pm-proj' }, h('b', null, L.project.name), h('span', { class: 'sub' }, ' · 마킹 ' + (L.rows || []).length + '개')));
      head.appendChild(h('div', { class: 'pm-filter' }, fsel, qin));
      head.appendChild(seg);
    }

    function drawList() {
      var sc = listBox.scrollTop;
      listBox.textContent = '';
      var L = ph.list;
      if (!ph.on || !L || !L.project) return;
      var q = ph.q.trim().toLowerCase();
      var rows = (L.rows || []).filter(function (r) {
        if (ph.floor && r.floor !== ph.floor) return false;
        if (!q) return true;
        return String(r.no) === q || [r.floor, r.location, r.member, r.gridCol, r.typeShape, r.origNo].join(' ').toLowerCase().indexOf(q) >= 0;
      });
      if (!rows.length) { listBox.appendChild(h('p', { class: 'sub' }, (L.rows || []).length ? '해당하는 마킹이 없습니다.' : '태블릿 프로젝트에 마킹이 없습니다.')); return; }
      var lastFloor = null;
      rows.forEach(function (r) {
        if (!ph.floor && r.floor !== lastFloor) { listBox.appendChild(h('div', { class: 'pm-floor' }, r.floor)); lastFloor = r.floor; }
        var it = lastItem(r.id);
        listBox.appendChild(h('button', { class: 'pm-row' + (ph.sel === r.id ? ' on' : ''), type: 'button', onclick: function () { ph.sel = r.id; drawList(); updFoot(); } },
          h('span', { class: 'pm-no' }, String(r.no)),
          h('span', { class: 'pm-txt' },
            h('span', { class: 'pm-t1' }, [r.location, r.member, r.gridCol].filter(function (x) { return x && x !== '-'; }).join(' · ') || r.floor),
            h('span', { class: 'pm-t2' }, r.typeShape || '(유형 미입력)')),
          it ? h('span', { class: 'pm-state s-' + it.state }, STATE_TXT[it.state] || '') : null,
          h('span', { class: 'pm-ph' + (r.hasOld ? ' y' : '') }, '이전'),
          h('span', { class: 'pm-ph' + (r.hasNew ? ' y' : '') }, '현재')));
      });
      listBox.scrollTop = sc;
    }
    function updFoot() {
      var row = rowOf(ph.sel);
      shootBtn.disabled = galBtn.disabled = !row || !ph.on;
      discBtn.style.display = ph.on ? '' : 'none';
      shootBtn.textContent = row ? 'No.' + row.no + ' ' + SLOT_NAME[ph.slot] + ' 촬영' : '마킹을 고르세요';
    }
    var galChk = h('label', { class: 'chk pm-gal' },
      h('input', { type: 'checkbox', checked: ph.gallery, onchange: function (e) {
        var on = e.target.checked, bb = B();
        ph.gallery = on;
        if (!ph.on || !bb.setWatchGallery) { DM.db.setMeta('btPhone', ph.on ? { address: ph.address, gallery: on } : null); return; }
        Promise.resolve(bb.setWatchGallery({ on: on })).then(function () {
          DM.db.setMeta('btPhone', { address: ph.address, gallery: on });
        }, function (er) { ph.gallery = false; e.target.checked = false; ui.toast(errMsg(er), 5000); });
      } }), ' 기본 카메라 앱으로 찍은 사진도 보내기 (태블릿에 열린 편집창으로)');

    var discBtn = h('button', { class: 'btn', onclick: function () {
      ui.confirm('태블릿과의 연결을 끊을까요? 아직 못 보낸 사진은 다시 연결하면 이어서 보냅니다.', '끊기').then(function (ok) { if (ok) disconnect(); });
    } }, '연결 끊기');
    var s = ui.sheet('폰 촬영 모드', [head, listBox, galChk, cam, gal], [
      discBtn,
      h('button', { class: 'btn', onclick: function () { s.close(); } }, '닫기'),
      galBtn, shootBtn], function () { ph.sheet = null; ph.redraw = null; phoneChip(); });
    s.box.classList.add('pm-sheet');
    var close0 = s.close;
    s.close = function () { ph.sheet = null; ph.redraw = null; close0(); phoneChip(); };
    ph.sheet = s;
    ph.redraw = function () { drawHead(); drawList(); updFoot(); };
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
    // 태블릿
    startTablet: startTablet, stopTablet: stopTablet, setTarget: setTarget, attachPending: attachPending,
    tabletState: function () { return { on: tab.on, starting: tab.starting, peers: peerNames(), pending: tab.pending.length }; },
    // 폰
    openPhoneMode: openPhoneMode, disconnectPhone: disconnect,
    phoneState: function () { return { on: ph.on, connected: ph.connected, name: ph.name, queued: ph.queued }; },
    autoStart: autoStart,
  };
})(window.DM = window.DM || {});
