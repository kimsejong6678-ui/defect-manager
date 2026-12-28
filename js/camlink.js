/* 카메라 폰 연결 (DM.cam, 18.24.0) — 태블릿(이 앱) ↔ 폰(결함조사 카메라 앱).
   통신은 native/android/NearbyLinkPlugin.java (구글 Nearby Connections: 블루투스로 찾고 와이파이 직접 연결로 전송).
   - 태블릿에서 [카메라 폰 연결 켜기] → 폰 카메라 앱이 찾아서 자동으로 붙는다. 인터넷·핫스팟 필요 없음.
   - 태블릿 → 폰: 결함 목록(층·번호·유형·사진 여부·사진번호)과 '찍을 대상'(태블릿에서 열린 결함 편집창).
     단면 규격(D) 창이면 대상에 그 마킹의 치수 칸(rows)도 같이 보낸다 — 저장 전이라 목록에 없을 수 있어서 (카메라 앱 1.2.0 부터 표시).
     목록은 데이터가 바뀔 때마다 다시 보낸다. 폰에서도 목록에서 대상을 직접 고를 수 있다.
   - 폰 → 태블릿: 셔터를 누를 때마다 사진(대상 결함 id 포함). 저장 규칙은 photorecv.js(DM.photoIn.receivePhoto):
     그 행의 편집창이 열려 있으면 편집창으로, 이미 사진이 있으면 폰에 교체 확인을 묻고, 같은 사진(uid)은 한 번만 저장.
   - 저장 결과(번호·사진번호)를 폰에 돌려준다. 번호는 항상 원본(태블릿)이 매기므로 위치도↔결함표 1:1 유지.
   켜 둔 상태는 meta(camListen)에 기억해 앱을 다시 켜면 이어진다. 브라우저 시험은 DM.camMock. */
(function (DM) {
  'use strict';
  var h = DM.h, ui = DM.ui, S = DM.store;

  function N() {
    if (DM.camMock) return DM.camMock;
    var C = window.Capacitor;
    if (!C || !C.isNativePlatform || !C.isNativePlatform() || (C.getPlatform && C.getPlatform() !== 'android')) return null;
    return (C.Plugins && C.Plugins.NearbyLink) || (C.registerPlugin ? C.registerPlugin('NearbyLink') : null);
  }
  function errMsg(e) { return (e && e.message) || String(e); }

  var st = { on: false, starting: false, hooked: false, phones: {}, chip: null, timer: null, listT: null, lastTarget: '' };

  function phoneNames() { return Object.keys(st.phones).map(function (k) { return st.phones[k]; }); }

  function sendTo(id, obj) {
    var n = N();
    if (!n || !st.on) return Promise.resolve();
    var o = { text: JSON.stringify(obj) };
    if (id) o.endpointId = id;
    return Promise.resolve(n.sendText(o)).catch(function () {});
  }

  // 폰에 보내는 목록: 폰은 번호 확인·대상 고르기만 하므로 필요한 칸만
  function listPayload() {
    var p = S.project;
    if (!p) return { t: 'list', project: null, floors: [], rows: [], at: Date.now() };
    return {
      t: 'list', project: { id: p.id, name: p.name }, floors: p.floors.slice(), activeFloor: p.activeFloor, at: Date.now(),
      rows: S.defects.map(function (d) {
        return { id: d.id, no: d.no, floor: d.floor, location: d.location || '', member: d.member || '', typeShape: d.typeShape || '',
          hasNew: !!d.newPhotoId, hasOld: !!d.oldPhotoId, photoNo: d.photoNo || '', placed: typeof d.x === 'number' };
      }).concat(DM.views ? DM.views.all(p).map(function (w) { // 전경(18.26.0): 태블릿에서 전경 창을 열면 폰의 찍을 대상이 된다
        return { id: w.id, no: DM.views.name(w), floor: w.floor, view: true, typeShape: '전경 사진' + (w.memo ? ' · ' + w.memo : ''), hasNew: !!(w.photoIds && w.photoIds.length), nPhotos: (w.photoIds || []).length, hasOld: false, photoNo: '', placed: true };
      }) : []),
    };
  }
  function targetPayload() {
    var t = DM.photoIn ? DM.photoIn.curTarget() : null;
    if (t && t.steelId) { var r = t.row(); return { t: 'target', id: r ? r.id : '', rows: r ? t.rows() : [], win: t.win(), clear: !r && t.busy() }; } // win 이 바뀌면 폰도 새로 맞춤, clear = 폰에서 고른 결함도 지움
    return { t: 'target', id: t ? t.id : '' };
  }
  function sendList(id) { sendTo(id, listPayload()); sendTo(id, targetPayload()); }
  function listSoon() {
    if (!st.on || !Object.keys(st.phones).length) return;
    clearTimeout(st.listT);
    st.listT = setTimeout(function () { sendList(); }, 700);
  }
  // 태블릿에서 결함 편집창을 열고 닫을 때 폰의 '찍을 대상'을 바꾼다
  function watchTarget() {
    var t = targetPayload();
    var k = JSON.stringify(t); // 치수를 적거나 사진이 들어와 내용만 바뀌어도 다시 보냄
    if (k === st.lastTarget) return;
    st.lastTarget = k;
    if (Object.keys(st.phones).length) sendTo(null, t);
    updChip();
  }

  function hook(n) {
    if (st.hooked || !n.addListener) return;
    st.hooked = true;
    S.on(listSoon);
    n.addListener('connected', function (p) {
      st.phones[p.endpointId] = p.name || '카메라 폰'; updChip();
      ui.toast('카메라 폰 연결됨: ' + (p.name || '카메라 폰'));
      sendList(p.endpointId);
    });
    n.addListener('disconnected', function (p) {
      var nm = st.phones[p.endpointId]; delete st.phones[p.endpointId]; updChip();
      if (nm) ui.toast('카메라 폰 연결 끊김: ' + nm + ' (폰 앱을 다시 켜면 자동으로 붙습니다)', 4000);
    });
    n.addListener('text', function (m) {
      var o; try { o = JSON.parse(m.text); } catch (e) { return; }
      if (!o || !o.t) return;
      if (o.t === 'hello' || o.t === 'listReq') sendList(m.endpointId);
      else if (o.t === 'confirm' || o.t === 'cancel') DM.photoIn.confirmHeld(o.uid, o.t === 'confirm');
    });
    n.addListener('photo', function (p) {
      var hd = p.header || {};
      DM.photoIn.receivePhoto({
        uid: hd.uid, defectId: hd.defectId || '', slot: hd.slot === 'old' ? 'old' : 'new', replace: !!hd.replace,
        no: hd.no || '', name: hd.name || 'photo.jpg', date: hd.date || Date.now(), data: p.data,
        from: p.name || '카메라 폰', peer: 'cam:' + p.endpointId,
      });
    });
    n.addListener('photoFail', function (p) { reply(p.endpointId, { t: 'result', uid: p.uid, ok: false, code: 'FAIL', msg: '태블릿이 사진 파일을 읽지 못했습니다. 다시 찍어 주세요.' }); });
  }

  // photorecv 의 저장 결과(reply) → 폰. 저장됐으면 그 행의 사진번호도 함께
  function reply(endpointId, o) {
    var d = o.defectId && S.defects.find(function (x) { return x.id === o.defectId; });
    if (d && o.ok) { o.no = d.no; o.photoNo = d.photoNo || ''; o.floor = d.floor; }
    return sendTo(endpointId, o);
  }

  // 폰에 보이는 태블릿 이름 (Nearby 이름은 짧아야 해서 프로젝트명은 앞 12자만; 플러그인도 60바이트로 자름)
  function deviceName() { return '태블릿' + (S.project ? ' · ' + String(S.project.name).slice(0, 12) : ''); }

  function start(quiet) {
    var n = N();
    if (!n || st.on || st.starting) return Promise.resolve();
    hook(n);
    st.starting = true; updChip('카메라 폰 연결 준비 중…');
    return Promise.resolve(n.advertise({ name: deviceName() })).then(function () {
      st.starting = false; st.on = true;
      DM.db.setMeta('camListen', true);
      if (!st.timer) st.timer = setInterval(watchTarget, 700);
      updChip();
      if (!quiet) ui.toast('카메라 폰 연결을 켰습니다. 폰에서 결함조사 카메라 앱을 여세요.', 5000);
    }, function (e) {
      st.starting = false; updChip();
      if (!quiet) ui.toast('카메라 폰 연결을 켜지 못했습니다: ' + errMsg(e), 6000);
    });
  }
  function stop() {
    var n = N();
    st.on = false; st.phones = {};
    if (st.timer) { clearInterval(st.timer); st.timer = null; }
    DM.db.setMeta('camListen', false);
    updChip();
    if (n) return Promise.resolve(n.stopAdvertise()).catch(function () {});
    return Promise.resolve();
  }

  function updChip(msg) {
    var show = st.on || st.starting;
    if (!show) { if (st.chip) { st.chip.remove(); st.chip = null; } return; }
    if (!st.chip) { st.chip = h('button', { class: 'bt-live cam-live', type: 'button', onclick: openMenu }); document.body.appendChild(st.chip); }
    var names = phoneNames(), t = DM.photoIn ? DM.photoIn.curTarget() : null, txt;
    if (msg) txt = msg;
    else txt = '카메라 폰 · ' + (names.length ? names.join(', ') + ' 연결됨' : '폰 기다리는 중') + (t && t.label() ? ' · 대상 ' + t.label().replace(/\s*현재 사진$/, '') : '');
    st.chip.className = 'bt-live cam-live' + (st.on ? ' on' : '') + (st.on && names.length ? ' ready' : '');
    if (st.chip.textContent !== txt) st.chip.textContent = txt;
  }
  // 끄고 다시 켜기 (폰이 못 찾을 때 — 블루투스 알리기가 멈춰 있는 경우가 있음)
  function restart(quiet) {
    var n = N();
    if (!n) return Promise.resolve();
    st.on = false; st.phones = {};
    return Promise.resolve(n.stopAdvertise()).catch(function () {}).then(function () { return start(quiet); });
  }

  // 문제 찾기용: 블루투스·와이파이·위치 스위치와 권한 (18.25.0)
  function diagBox() {
    var n = N(), box = h('div', { class: 'cam-diag' }, '상태 확인 중…');
    if (!n || !n.getState) return null;
    function yn(v, yes, no) { return h('span', { class: v === true ? 'y' : v === false ? 'n' : '' }, (v === true ? '✔ ' : v === false ? '✘ ' : '? ') + (v === false ? no : yes)); }
    Promise.resolve(n.getState()).then(function (s) {
      box.textContent = '';
      [yn(s.bt, '블루투스 켜짐', '블루투스 꺼짐'), yn(s.wifi, '와이파이 켜짐', '와이파이 꺼짐'), yn(s.loc, '위치 켜짐', '위치 꺼짐'),
        yn(s.perm, '근처 기기 권한', '근처 기기 권한 없음'), yn(s.locPerm, '위치 권한', '위치 권한 없음'), yn(!!s.advertising, '폰에 알리는 중', '알리기 꺼짐')]
        .forEach(function (x) { box.appendChild(x); });
    }).catch(function () { box.textContent = ''; });
    return box;
  }
  function openMenu() {
    var names = phoneNames(), s, n = N();
    function setBtn(what, label) { return h('button', { class: 'btn small', onclick: function () { n.openSettings({ what: what }); } }, label); }
    s = ui.sheet('카메라 폰 연결', [
      h('p', { class: 'msg' }, st.on
        ? (names.length ? '연결된 카메라 폰: ' + names.join(', ') + '. ' : '카메라 폰을 기다리는 중입니다. 폰에서 결함조사 카메라 앱을 여세요. ')
          + '결함 편집창이나 단면 규격(D) 창을 열면 폰 화면에 그 번호가 뜨고, 폰에서 찍으면 바로 그 칸에 저장됩니다.'
        : '카메라 폰 연결이 꺼져 있습니다.'),
      diagBox(),
      n && n.openSettings ? h('div', { class: 'cam-btns' }, [setBtn('bt', '블루투스 설정'), setBtn('wifi', '와이파이 설정'), setBtn('loc', '위치 설정'), setBtn('app', '앱 권한')]) : null,
      h('p', { class: 'sub' }, '두 기기 모두 블루투스·와이파이·위치를 켜 두세요(공유기 연결·인터넷·핫스팟·테더링은 필요 없음). 폰이 못 찾으면 [다시 켜기]를 누르고, 폰 앱의 위쪽 연결 표시를 눌러 [다시 찾기]를 누르세요.')], [
      st.on ? h('button', { class: 'btn danger', onclick: function () { stop(); s.close(); ui.toast('카메라 폰 연결을 껐습니다.'); } }, '연결 끄기')
        : h('button', { class: 'btn primary', onclick: function () { s.close(); start(); } }, '연결 켜기'),
      st.on ? h('button', { class: 'btn', onclick: function () { s.close(); restart(); } }, '다시 켜기') : null,
      h('button', { class: 'btn grow', onclick: function () { s.close(); } }, '닫기')]);
  }
  // 앱이 다시 앞으로 왔는데 붙은 폰이 없으면 알리기를 새로 시작
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible' && st.on && !Object.keys(st.phones).length) restart(true);
  });

  function autoStart() {
    if (!N()) return;
    DM.db.getMeta('camListen', false).then(function (on) { if (on) start(true); }).catch(function () {});
  }

  DM.cam = {
    available: function () { return !!N(); },
    start: start, stop: stop, restart: restart, openMenu: openMenu, autoStart: autoStart, reply: reply,
    state: function () { return { on: st.on, starting: st.starting, phones: phoneNames() }; },
    _listPayload: listPayload, // 시험용
  };
})(window.DM = window.DM || {});
