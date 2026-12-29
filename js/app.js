/* 앱 셸: 헤더/하단 탭/저장 상태 표시 + 홈·설정 탭. 새 기능 탭은 DM.registerTab 으로 추가한다. */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui, active = 'home';
  var PRESETS = [
    { id: 'std', label: '표준 (장변 1920px · 권장)', v: { photoMaxEdge: 1920, photoQuality: 0.82 } },
    { id: 'hi', label: '고화질 (장변 2560px)', v: { photoMaxEdge: 2560, photoQuality: 0.88 } },
    { id: 'lo', label: '절약 (장변 1280px)', v: { photoMaxEdge: 1280, photoQuality: 0.75 } },
  ];

  // 아이폰·아이패드 사파리에서 '홈 화면에 추가' 하지 않고 브라우저 탭으로 열었는지
  function iosBrowserTab() {
    var C = window.Capacitor;
    if (C && C.isNativePlatform && C.isNativePlatform()) return false;
    var ua = navigator.userAgent || '', ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var standalone = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
    return ios && !standalone;
  }

  /* ---------- 홈 ---------- */
  function renderHome(el) {
    el.textContent = '';
    var wrap = h('div', { class: 'home' });
    el.appendChild(wrap);
    S.listProjects().then(function (ps) {
      if (iosBrowserTab()) wrap.appendChild(h('div', { class: 'ios-hint' },
        h('b', null, '아이폰: 홈 화면에 추가해서 쓰세요. '),
        '사파리 아래쪽 공유 버튼(□↑) → \'홈 화면에 추가\'. 그러면 전체 화면으로 열리고 인터넷 없이도 열리며, 사파리가 오래 안 쓴 사이트 데이터를 지우는 대상에서도 빠집니다. 조사 데이터는 이 아이폰 안에만 저장됩니다.'));
      wrap.appendChild(h('div', { class: 'toolbar' },
        h('button', { class: 'btn primary', onclick: ui.guard(function () {
          return ui.prompt('새 프로젝트', '', '현장명 (예: OO빌딩 정밀안전점검)').then(function (n) {
            if (n != null && n.trim()) return S.createProject(n.trim()).then(function () { go('plan'); });
          });
        }) }, '+ 새 프로젝트'),
        h('button', { class: 'btn', onclick: function () { DM.openRestore(); } }, '불러오기')));
      if (!ps.length) { wrap.appendChild(h('div', { class: 'empty' }, h('p', null, '프로젝트가 없습니다.'), h('p', { class: 'sub' }, '[+ 새 프로젝트]로 현장을 만드세요.'))); return; }
      wrap.appendChild(h('div', { class: 'plist' }, ps.map(function (p) {
        var cur = S.project && S.project.id === p.id;
        var bk = h('div', { class: 'sub bk-info' }, '');
        DM.backupInfo(p).then(function (b) { bk.textContent = b.text; if (b.warn) bk.classList.add('warn'); });
        return h('div', { class: 'pcard' + (cur ? ' cur' : '') },
          h('div', { class: 'pinfo' }, h('b', null, p.name), h('div', { class: 'sub' }, '결함 ' + p.defectCount + '건 · 장비조사 ' + (p.equipCount || 0) + '건 · 층 ' + p.floors.join(', ') + ' · ' + new Date(p.updatedAt).toLocaleString('ko-KR')), bk),
          h('div', { class: 'pact' },
            h('button', { class: 'btn ' + (cur ? '' : 'primary'), onclick: ui.guard(function () { return (cur ? Promise.resolve() : S.openProject(p.id)).then(function () { go('plan'); }); }) }, cur ? '이어서 작업' : '열기'),
            h('button', { class: 'btn small', onclick: function () { DM.openBackup(p.id, p.name); } }, '내보내기'),
            h('button', { class: 'btn danger small', onclick: ui.guard(function () {
              return ui.confirm('"' + p.name + '" 프로젝트와 사진을 모두 삭제할까요? 되돌릴 수 없습니다.', '삭제', true).then(function (ok) { if (ok) return S.deleteProject(p.id); });
            }) }, '삭제')));
      })));
    }).catch(function (e) { ui.toast(DM.describeError(e), 5000); });
  }

  /* ---------- 설정 ---------- */
  function renderSettings(el) {
    el.textContent = '';
    var box = h('div', { class: 'settings' });
    el.appendChild(box);
    var cur = PRESETS.filter(function (p) { return p.v.photoMaxEdge === S.settings.photoMaxEdge; })[0] || PRESETS[0];
    box.appendChild(h('section', { class: 'card' }, h('h3', null, '사진 저장 품질'),
      h('p', { class: 'sub' }, '촬영·선택한 사진은 이 설정으로 줄여서 저장합니다. 이미 저장된 사진은 바뀌지 않습니다.'),
      h('select', { class: 'inp', value: cur.id, onchange: ui.guard(function (e) {
        var p = PRESETS.filter(function (x) { return x.id === e.target.value; })[0]; return S.saveSettings(p.v).then(function () { ui.toast('적용했습니다.'); });
      }) }, PRESETS.map(function (p) { return h('option', { value: p.id }, p.label); }))));

    var PLAN_RES = [
      { v: 6144, label: '고화질 (장변 6144px · 권장)' },
      { v: 4096, label: '표준 (장변 4096px · 저사양 폰)' },
    ];
    box.appendChild(h('section', { class: 'card' }, h('h3', null, '도면 해상도'),
      h('p', { class: 'sub' }, 'PDF·이미지 도면을 이 크기로 변환해 저장합니다. 높을수록 확대 시 선명하지만 용량과 메모리를 더 씁니다. 이미 불러온 도면은 바뀌지 않습니다.'),
      h('select', { class: 'inp', value: String(S.settings.planMaxEdge === 4096 ? 4096 : 6144), onchange: ui.guard(function (e) {
        return S.saveSettings({ planMaxEdge: Number(e.target.value) }).then(function () { ui.toast('적용했습니다.'); });
      }) }, PLAN_RES.map(function (o) { return h('option', { value: String(o.v) }, o.label); }))));

    box.appendChild(h('section', { class: 'card' }, h('h3', null, '위치도 마킹 크기'),
      h('p', { class: 'sub' }, '도면의 도곽(테두리)을 자동으로 찾아 그 크기에 맞춰 고정합니다. CAD 위치도와 같은 비율(번호 원 = 도곽 긴 변의 1.91%)이며, 확대·축소하면 도면과 함께 커지고 작아집니다. 도곽이 없는 그림은 그림 전체를 기준으로 합니다.')));

    var LAYOUTS = [{ v: 'auto', label: '자동 (화면 크기에 맞춤 · 권장)' }, { v: 'phone', label: '좁은 화면 배치 (버튼 한 줄, 도면 크게)' }, { v: 'wide', label: '넓은 화면 배치 (버튼 모두 펼침)' }];
    var SCALES = [{ v: 0.9, label: '작게 (90%)' }, { v: 1, label: '보통 (100%)' }, { v: 1.1, label: '크게 (110%)' }, { v: 1.2, label: '아주 크게 (120%)' }];
    box.appendChild(h('section', { class: 'card' }, h('h3', null, '화면 배치 · 글자 크기'),
      h('p', { class: 'sub' }, '자동이면 폴드 펼친 화면·태블릿은 넓은 배치, 플립·S 시리즈 같은 길쭉한 폰은 좁은 배치로 바뀝니다. 지금 화면: ' + window.innerWidth + '×' + window.innerHeight + ' → ' + (document.body.classList.contains('compact') ? '좁은 배치' : '넓은 배치')),
      h('label', { class: 'fld' }, h('span', null, '화면 배치'),
        h('select', { class: 'inp', value: S.settings.layout || 'auto', onchange: ui.guard(function (e) {
          return S.saveSettings({ layout: e.target.value }).then(function () { applyLayout(); renderActive(); ui.toast('적용했습니다.'); });
        }) }, LAYOUTS.map(function (o) { return h('option', { value: o.v }, o.label); }))),
      h('label', { class: 'fld' }, h('span', null, '글자·버튼 크기'),
        h('select', { class: 'inp', value: String(S.settings.uiScale || 1), onchange: ui.guard(function (e) {
          return S.saveSettings({ uiScale: Number(e.target.value) }).then(function () { applyLayout(); renderActive(); ui.toast('적용했습니다.'); });
        }) }, SCALES.map(function (o) { return h('option', { value: String(o.v) }, o.label); }))),
      h('label', { class: 'fld' }, h('span', null, '도구 막대 · 입력창 위치 (넓은 화면)'),
        h('select', { class: 'inp', value: S.settings.hand === 'left' ? 'left' : 'right', onchange: ui.guard(function (e) {
          return S.saveSettings({ hand: e.target.value }).then(function () { ui.toast('적용했습니다.'); });
        }) }, [h('option', { value: 'right' }, '오른쪽 (기본)'), h('option', { value: 'left' }, '왼쪽 (왼손잡이 모드)')])),
      h('p', { class: 'sub' }, '위치도의 도구 버튼을 도면 옆 세로 막대로 두고, 마킹을 찍거나 누르면 나오는 결함·장비·전경 입력창은 그 막대 위로 겹쳐 띄웁니다(화면 폭의 30%). 폭이 좁은 화면(폰 세로)에서는 입력창은 아래에서, 도구는 위쪽 한 줄입니다.')));

    // 단축키 (PC 판만, 2026-12-21 사용자: "각 버튼별 단축키 지정 설정도 가능하게 … 게임들에 있는 기능처럼")
    if (DM.PC && DM.hotkeys) box.appendChild(h('section', { class: 'card' }, h('h3', null, '단축키'),
      h('p', { class: 'sub' }, '기능마다 키를 두 개까지 정할 수 있습니다. [단축키 설정]은 기능 목록에서 고르고, [화면에서 눌러 지정]은 화면의 버튼을 직접 눌러 바꿉니다. 이 PC 에만 저장됩니다.'),
      h('div', { class: 'toolbar' },
        h('button', { class: 'btn', onclick: function () { DM.hotkeys.open(); } }, '단축키 설정'),
        h('button', { class: 'btn', onclick: function () { DM.go('plan'); setTimeout(DM.hotkeys.startPick, 150); } }, '화면에서 눌러 지정'))));

    if (DM.cadMouse) { // PC 판만 (www/pc/cadmouse.js, 2026-12-28)
      var cadC = h('input', { type: 'checkbox', checked: DM.cadMouse.on(), onchange: ui.guard(function () { return S.saveSettings({ cadMouse: cadC.checked }).then(function () { DM.cadMouse.sync(); ui.toast(cadC.checked ? 'CAD 방식 마우스를 켰습니다.' : '예전 방식으로 바꿨습니다. (왼쪽 버튼으로 끌면 도면 이동)'); }); }) });
      box.appendChild(h('section', { class: 'card' }, h('h3', null, '마우스'), 
        h('div', { class: 'cur-pick', role: 'group', 'aria-label': '포인터 모양' }, [['arrow', '화살표'], ['cross', '십자선 (CAD)']].map(function (o) {
          var now = DM.cadMouse.cross() ? 'cross' : 'arrow';
          return h('button', { type: 'button', class: now === o[0] ? 'on' : '', 'aria-pressed': String(now === o[0]), onclick: ui.guard(function (e) {
            var me = e.currentTarget; return S.saveSettings({ cursor: o[0] }).then(function () { DM.cadMouse.sync(); [].forEach.call(me.parentNode.children, function (b) { b.classList.toggle('on', b === me); b.setAttribute('aria-pressed', String(b === me)); }); ui.toast('포인터를 ' + o[1] + '로 바꿨습니다.'); });
          }) }, h('i', { class: 'cur-pv ' + o[0] }), h('span', null, o[1]));
        })),
        h('p', { class: 'sub' }, '십자선은 도면 위에서만 나옵니다. 버튼과 입력창 위에서는 화살표입니다.'),
        h('div', { class: 'toolbar' }, h('button', { class: 'btn', onclick: function () { DM.cursorLook.open(); } }, '포인터 꾸미기')),
        h('p', { class: 'sub' }, '모양·색·크기를 바꾸거나, 가지고 있는 윈도우 커서 파일을 쓸 수 있습니다. 십자선의 색·굵기도 여기서 바꿉니다.'),
        h('label', { class: 'dfx-chk' }, cadC, ' CAD 방식 마우스'),
        h('p', { class: 'sub' }, '왼쪽 버튼으로 끌면 영역 선택, 휠을 누른 채 끌면 도면 이동, 오른쪽 버튼은 끝내기·다시 하기입니다. 끄면 왼쪽 버튼으로 끌어 도면을 움직입니다. (휠 버튼이 없는 노트북)')));
    }
    // 현장 전용 항목 (지금 연 현장만): 직접 입력에서 [이 현장 목록에 추가] 한 것. 순서 바꾸기·지우기
    if (S.project) {
      var ciCard = h('section', { class: 'card' });
      var ciName = function (k) { return k === 'member' ? '부재' : k === 'ns' ? '비구조요소 구분' : k === 'base' ? '기본 결함' : k === 'sub:균열' ? '균열 모양 (추가 결함)' : k.replace(/^sub:/, '') + ' 추가 결함'; };
      var ciPaint = function () {
        var all = S.project.settings.customItems || {}, keys = Object.keys(all).filter(function (k) { return (all[k] || []).length; });
        ciCard.textContent = '';
        ciCard.appendChild(h('h3', null, '현장 전용 항목 — ' + S.project.name));
        ciCard.appendChild(h('p', { class: 'sub' }, '결함 입력의 직접 입력 칸에서 [이 현장 목록에 추가]를 체크하면 다음부터 그 화면 끝(직접 입력 앞)에 ★ 버튼으로 나옵니다. 이 현장에서만 쓰이고, 내보낸 파일에도 같이 갑니다.'));
        if (!keys.length) { ciCard.appendChild(h('p', { class: 'sub' }, '아직 없습니다.')); return; }
        keys.forEach(function (k) {
          var a = all[k].slice();
          var mv = function (i, to) { var b = a.slice(), x = b.splice(i, 1)[0]; if (to !== null) b.splice(to, 0, x); return S.setCustomItems(k, b).then(ciPaint); };
          ciCard.appendChild(h('div', { class: 'fld full' }, h('span', null, ciName(k)),
            h('div', null, a.map(function (t, i) {
              return h('div', { class: 'toolbar' }, h('span', { class: 'grow' }, '★ ' + t),
                h('button', { class: 'btn small', disabled: i === 0, onclick: ui.guard(function () { return mv(i, i - 1); }) }, '▲'),
                h('button', { class: 'btn small', disabled: i === a.length - 1, onclick: ui.guard(function () { return mv(i, i + 1); }) }, '▼'),
                h('button', { class: 'btn small danger', onclick: ui.guard(function () {
                  return ui.confirm('"' + t + '" 을(를) 이 현장 목록에서 지울까요? (이미 입력한 결함 글자는 그대로)', '지우기', true).then(function (ok) { if (ok) return mv(i, null); });
                }) }, '지우기'));
            }))));
        });
      };
      ciPaint(); box.appendChild(ciCard);
    }

    if (DM.cam && DM.cam.available()) {
      var cs = DM.cam.state();
      box.appendChild(h('section', { class: 'card' }, h('h3', null, '카메라 폰 연결 (폰: 결함조사 카메라 앱)'),
        h('p', { class: 'sub' }, '폰에 "결함조사 카메라" 앱을 깔고, 이 기기(태블릿)에서 연결을 켜 두세요. 폰 앱을 열면 자동으로 찾아 붙습니다. 결함 편집창을 열면 폰 화면에 그 번호가 뜨고, 폰에서 셔터를 누르면 1~2초 안에 이 행의 현재 사진으로 저장됩니다. 두 기기 모두 블루투스·와이파이 스위치만 켜 두면 되고, 인터넷·핫스팟은 필요 없습니다.'),
        h('p', null, h('b', null, '상태: '), cs.on ? '켜짐' + (cs.phones.length ? ' · 연결된 폰: ' + cs.phones.join(', ') : ' · 폰 기다리는 중') : cs.starting ? '켜는 중…' : '꺼져 있음'),
        h('div', { class: 'toolbar' },
          h('button', { class: 'btn' + (cs.on ? '' : ' primary'), onclick: ui.guard(function () {
            return Promise.resolve(cs.on ? DM.cam.stop() : DM.cam.start()).then(function () { renderActive(); });
          }) }, cs.on ? '카메라 폰 연결 끄기' : '카메라 폰 연결 켜기'))));
    }

    var stor = h('div', { class: 'sub' }, '확인 중…');
    box.appendChild(h('section', { class: 'card' }, h('h3', null, '저장 공간'), stor,
      h('div', { class: 'toolbar' },
        h('button', { class: 'btn', onclick: ui.guard(function () { return S.estimate().then(function (e) { paintStorage(stor, e); }); }) }, '새로고침'),
        h('button', { class: 'btn', disabled: !S.project, onclick: ui.guard(cleanImages) }, '사용하지 않는 사진 정리'))));
    S.estimate().then(function (e) { paintStorage(stor, e); });

    box.appendChild(h('section', { class: 'card' }, h('h3', null, '프로젝트'),
      S.project ? h('div', null, h('p', null, h('b', null, S.project.name)),
        h('button', { class: 'btn', onclick: ui.guard(function () {
          return ui.prompt('프로젝트 이름', S.project.name).then(function (n) { if (n != null && n.trim()) { S.project.name = n.trim(); return S.saveProject().then(renderActive); } });
        }) }, '이름 변경'),
        h('button', { class: 'btn', onclick: function () { DM.openBackup(S.project.id, S.project.name); } }, '이 프로젝트 내보내기')) : h('p', { class: 'sub' }, '열린 프로젝트 없음'),
      h('p', { class: 'sub' }, '내보낸 파일 하나에 조사표·위치도·사진·도면이 모두 들어갑니다. 다른 기기나 앱을 다시 깐 뒤에는 홈 → [불러오기].')));
    box.appendChild(h('section', { class: 'card' }, h('h3', null, '정보'), h('p', { class: 'sub' }, '결함조사 매니저 모바일 v' + DM.VERSION + ' · 모든 데이터는 이 기기에만 저장됩니다.')));
  }
  function paintStorage(el, e) {
    el.textContent = e ? '사용 ' + ui.fmtBytes(e.usage) + ' / 가능 ' + ui.fmtBytes(e.quota) + ' · 영구 저장: ' + (e.persisted ? '허용됨' : '요청 안 됨(브라우저/앱이 정리할 수 있음)') : '이 환경에서는 저장 공간 정보를 제공하지 않습니다.';
  }
  function cleanImages() {
    return S.unusedImages().then(function (keys) {
      if (!keys.length) { ui.toast('정리할 사진이 없습니다.'); return; }
      return ui.confirm('어디에도 쓰이지 않는 사진 ' + keys.length + '장을 삭제할까요? (실행 취소 기록도 초기화됩니다)', '정리', true).then(function (ok) {
        if (ok) return S.gcImages().then(function (n) { ui.toast(n + '장을 정리했습니다.'); renderActive(); });
      });
    });
  }

  DM.registerTab({ id: 'home', label: '홈', order: 1, render: renderHome });
  DM.registerTab({ id: 'settings', label: '설정', order: 99, render: renderSettings });

  /* ---------- 셸 ---------- */
  // 탭 이동 기록: 뒤로가기 때 이전 탭으로 돌아간다. 홈으로 가면 기록을 비운다(홈이 출발점).
  var hist = [];
  function go(id, fromBack) {
    if (!fromBack && id !== active) {
      if (id === 'home') hist = [];
      else { hist = hist.filter(function (x) { return x !== active && x !== id; }); hist.push(active); }
    }
    lastBackAt = 0; // 탭을 옮기면 '한 번 더 누르면 종료' 대기를 취소
    if (id !== active) { var cur = DM.tabs.filter(function (t) { return t.id === active; })[0]; if (cur && cur.leave) cur.leave(); }
    active = id; DM.db.setMeta('activeTab', id).catch(function () {}); renderNav(); renderActive();
  }
  /* 뒤로가기(안드로이드 버튼): 열린 창 닫기 → 이전 탭 → 홈 → 앱 종료 */
  function back() {
    if (ui.closeTopLayer()) return 'layer';
    if (active !== 'home') {
      var prev = hist.pop();
      while (prev && (prev === active || !DM.tabs.some(function (t) { return t.id === prev; }))) prev = hist.pop();
      go(prev || 'home', true);
      return 'tab';
    }
    if (busy) { ui.toast('가져오는 중입니다. 끝날 때까지 기다려 주세요.'); return 'busy'; }
    // 홈: 2초 안에 한 번 더 눌러야 종료 (실수로 앱이 꺼지지 않게)
    var now = Date.now();
    if (now - lastBackAt < EXIT_WINDOW) { lastBackAt = 0; exitApp(); return 'exit'; }
    lastBackAt = now;
    ui.toast('한 번 더 누르면 종료됩니다.', EXIT_WINDOW);
    return 'armed';
  }
  var EXIT_WINDOW = 2000, lastBackAt = 0;
  var busy = false; // 가져오기 등 진행 중에는 홈에서 뒤로가기로 종료하지 않는다
  function nativeApp() {
    var C = window.Capacitor;
    if (!C || !(C.isNativePlatform ? C.isNativePlatform() : C.isNative)) return null;
    return (C.Plugins && C.Plugins.App) || (C.registerPlugin ? C.registerPlugin('App') : null);
  }
  function exitApp() {
    var A = nativeApp();
    if (A && A.exitApp) A.exitApp();
  }
  function renderNav() {
    var nav = document.getElementById('nav'); nav.textContent = '';
    // 좁은 화면·큰 글자에서는 '결함/위치도'처럼 앞 두 글자 뒤에서만 줄바꿈 (글자가 서로 붙지 않게)
    DM.tabs.forEach(function (t) {
      var L = t.label, lab = t.lines ? [t.lines[0], h('br')].concat(t.lines[1].split('|').reduce(function (a, x) { return a.concat(a.length ? h('wbr') : [], x); }, [])) : L.length > 3 ? [L.slice(0, 2), h('wbr'), L.slice(2)] : [L]; // lines = 두 줄로 보일 이름 (변형 및 / 기울기), '|' = 좁은 폰에서만 한 번 더 접는 자리
      if (t.sep) nav.appendChild(h('span', { class: 'nav-sep', 'aria-hidden': 'true' }));
      nav.appendChild(h.apply(null, ['button', { class: 'nav-btn' + (t.id === active ? ' on' : ''), 'aria-label': L, onclick: function () { if (ui.sideOpen()) { ui.lockedTap(); return; } go(t.id); } }, h.apply(null, ['span', { class: 'nav-lb' }].concat(lab))])); // 이름을 span 에 넣어야 좁은 폰에서 두 줄로 접힘 // 입력창이 떠 있으면 탭 이동 막음
    });
    var pr = document.getElementById('hdrProject');
    pr.textContent = S.project ? S.project.name : '프로젝트 없음';
  }
  // 같은 탭을 다시 그릴 때는 스크롤 자리를 그대로 (설정에서 버튼 누를 때마다 맨 위로 튀던 것, 2026-12-09 사용자)
  var lastTab = null;
  function renderActive() {
    var main = document.getElementById('main'), t = DM.tabs.filter(function (x) { return x.id === active; })[0];
    var same = lastTab === active, top = same ? main.scrollTop : 0, wtop = same ? (document.scrollingElement || document.documentElement).scrollTop : 0;
    lastTab = active;
    if (t) t.render(main);
    if (same) { main.scrollTop = top; if (wtop) (document.scrollingElement || document.documentElement).scrollTop = wtop; }
  }

  /* ---------- 화면 크기별 배치 ----------
     좁은 화면(폭 < 600px, 예: 플립·S 시리즈 세로) 또는 낮은 화면(높이 < 500px, 폰 가로)이면 body.compact.
     폴드를 펴고 접을 때도 즉시 다시 판단한다. 글자·버튼 크기는 화면 전체 배율(zoom). */
  function applyLayout() {
    var z = Number(S.settings.uiScale) || 1;
    document.documentElement.style.zoom = z === 1 ? '' : String(z);
    var w = window.innerWidth / z, hh = window.innerHeight / z, mode = S.settings.layout || 'auto';
    var compact = mode === 'phone' || (mode === 'auto' && (w < 600 || hh < 500));
    document.body.classList.toggle('compact', compact);
    document.body.classList.toggle('short', hh < 500);
    updHints();
  }
  // 옆으로 밀리는 버튼 줄: 더 있는 쪽 가장자리를 흐리게 (.more-l / .more-r)
  function updHints() {
    [].slice.call(document.querySelectorAll('.main > .toolbar')).forEach(function (tb) {
      var over = document.body.classList.contains('compact') && tb.scrollWidth > tb.clientWidth + 2;
      tb.classList.toggle('more-l', over && tb.scrollLeft > 2);
      tb.classList.toggle('more-r', over && tb.scrollLeft + tb.clientWidth < tb.scrollWidth - 2);
    });
  }
  function paintStatus(st) {
    var pill = document.getElementById('pill'), ban = document.getElementById('banner');
    var t = { saved: '저장됨', saving: '저장 중…', error: '저장 실패', idle: '준비' }[st.state] || '';
    pill.textContent = st.state === 'saved' ? '저장됨 ' + new Date(st.at).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : t;
    pill.className = 'pill ' + st.state;
    ban.textContent = '';
    if (st.state === 'error') {
      ban.appendChild(h('div', { class: 'banner-err', role: 'alert' }, h('b', null, '데이터가 저장되지 않았습니다. '), st.msg + ' ',
        h('button', { class: 'btn small', onclick: ui.guard(function () { return S.retrySave(); }) }, '다시 저장')));
    }
  }

  window.addEventListener('DOMContentLoaded', function () {
    S.onStatus(paintStatus);
    S.on(function () { renderNav(); if (active !== 'settings') renderActive(); });
    window.addEventListener('error', function (e) { if (/ResizeObserver loop/.test(e.message || '')) return; /* 화면 돌릴 때 나는 해 없는 알림 (2026-12-28) */ ui.toast('오류: ' + (e.message || e), 6000); });
    window.addEventListener('unhandledrejection', function (e) { ui.toast('오류: ' + DM.describeError(e.reason), 6000); });
    window.addEventListener('beforeunload', function (e) { if (S.unsaved) { e.preventDefault(); e.returnValue = ''; } });
    // 안드로이드 하드웨어/제스처 뒤로가기. 리스너를 등록하면 기본 동작(즉시 종료)이 꺼진다.
    var A = nativeApp();
    if (A && A.addListener) A.addListener('backButton', function () { back(); });
    // PC 브라우저 확인용: Esc 로 열린 창 닫기
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') ui.closeTopLayer(); });
    applyLayout();
    var rz = null;
    // 넓은/좁은 화면이 바뀌면(폴드 접기·회전) 위치도 도구 막대 배치도 다시 그린다
    var wasSide = ui.sideSheet();
    window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () {
      applyLayout();
      var side = ui.sideSheet();
      if (side !== wasSide) { wasSide = side; if (['plan', 'eplan', 'deform', 'mwall'].indexOf(active) >= 0) renderActive(); }
    }, 120); });
    document.addEventListener('scroll', function (e) { if (e.target && e.target.classList && e.target.classList.contains('toolbar')) updHints(); }, true);
    new MutationObserver(function () { updHints(); }).observe(document.getElementById('main'), { childList: true });
    S.init().then(function () { applyLayout(); return DM.db.getMeta('activeTab', 'home'); }).then(function (t) {
      active = DM.tabs.some(function (x) { return x.id === t; }) ? t : 'home';
      if (!S.project && ['sheet', 'plan', 'esheet', 'eplan', 'eqty', 'deform', 'mwall', 'extra'].indexOf(active) >= 0) active = 'home';
      renderNav(); renderActive();
      if (DM.cam) DM.cam.autoStart(); // 켜 두었던 카메라 폰 연결 다시 켜기
      if (DM.watchOpenedFiles) DM.watchOpenedFiles(); // 파일 관리자에서 백업 ZIP 을 눌러 연 경우 (18.40.0, 안드로이드)
    }).catch(function (e) {
      document.getElementById('main').appendChild(h('div', { class: 'banner-err' }, '저장소를 열 수 없습니다: ' + DM.describeError(e)));
    });
  });
  DM.go = go;
  /* 결함표 ↔ 위치도 대조: 특정 결함을 다른 탭에서 찾아 강조한다.
     opts.place: 위치도에서 위치 지정 모드로 시작 (위치 미지정 결함) */
  var focusReq = null;
  DM.showDefect = function (id, tab, opts) {
    var d = S.defects.find(function (x) { return x.id === id; });
    if (!d) return Promise.resolve();
    focusReq = { id: id, tab: tab, place: !!(opts && opts.place) };
    var p = d.floor !== S.project.activeFloor ? S.setActiveFloor(d.floor) : Promise.resolve();
    return p.then(function () { go(tab); });
  };
  // 장비조사표 ↔ 장비위치도 대조 (결함과 같은 방식)
  DM.showEquip = function (id, tab, opts) {
    var e = S.equips.find(function (x) { return x.id === id; });
    if (!e) return Promise.resolve();
    focusReq = { id: id, tab: tab, place: !!(opts && opts.place) };
    var p = e.floor !== S.project.activeFloor ? S.setActiveFloor(e.floor) : Promise.resolve();
    return p.then(function () { go(tab); });
  };
  DM.takeFocus = function (tab) { // 해당 탭이 그릴 때 한 번 가져간다
    if (!focusReq || focusReq.tab !== tab) return null;
    var r = focusReq; focusReq = null;
    return tab === 'plan' || tab === 'eplan' ? r : r.id;
  };
  DM.activeTab = function () { return active; };
})(window.DM = window.DM || {});
