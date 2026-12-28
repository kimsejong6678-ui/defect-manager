/* 철근콘크리트 장비 사진 (2026-12-18 사용자 "본체에 넣어줘봐" — www/dev/photo-mock.js 시안을 옮김)
   - 찍은 사진은 그 마킹 행의 e.rcPhotos = [{ id: 이미지 id, k: 항목 열쇠(R·S·D·N·RC·CL·CO), at: 찍은 시각 }]. 찍는 즉시 저장(실행 취소 가능)
   - 카메라 = 항목 수정 화면(2번)의 항목 이름 줄 오른쪽, '사진 N장' 과 함께 (2026-12-18 사용자 "촬영 버튼이 1번 화면이 아니라 2번 화면에 있어야해")
   - 요약 화면(1번) 맨 아래 = 항목별 장수 버튼 2줄, 누르면 그 항목 앨범 (사용자 "맨 아래 항목별 버튼 … 2줄로 만들고 버튼 클릭시 앨범으로")
   - 사진 이름 = 약칭 + 마킹 박스 번호 - 순번: R1-1, R1-2 / R2-1 … (사용자 "한 층에 마킹이 다수 있을 수도 있으니까")
   - 장비조사표 위 카드·항목 표의 사진 수는 DM.equipPhotoCount 로 (skin.js) */
(function (DM) {
  'use strict';
  var h = DM.h, ui = DM.ui, S = DM.store;
  var KEYS = ['R', 'S', 'V', 'D', 'N', 'RC', 'CL', 'CO'];
  var NAME = { R: '배근', S: '반발경도', V: '초음파', D: '규격', N: '탄산화', RC: '철근부식도', CL: '염화물', CO: '코어 채취' };
  // 철골 마킹(e.sm, stmark.js)도 같은 사진 칸 (2026-12-18 사용자 "RC구조랑 동일한 흐름 … 최하단에 사진 칸"). 항목·약칭은 마킹 종류마다
  function SM(e) { return !!(e && e.sm && DM.stmark); }
  function keys(e) { return SM(e) ? DM.stmark.KEYS : KEYS; }
  function nameOf(e, k) { return SM(e) ? DM.stmark.NAME[k] : NAME[k]; }
  function keyOf(e, c) { return SM(e) ? DM.stmark.keyOf(c) : DM.rebar.keyOf(c); }
  var CAM = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="14" r="3.5"/></svg>';

  function row(id) { return S.equips.find(function (x) { return x.id === id; }); }
  function code(k, e) { return SM(e) ? DM.stmark.codeOf(k) : DM.rebar.codeOf(k); }
  function all(e) { return (e && e.rcPhotos) || []; }
  function list(e, k) { return all(e).filter(function (p) { return p.k === k; }); }
  // 박스 번호가 아직 없으면(수치를 안 적음) 행 No 로 — 내보낼 때 다시 매김
  // 박스 번호는 도면에 그 약칭이 보일 때(수치를 적었을 때)만. 없으면 '(No.행 번호)'
  // 함께 쓰는 항목(규격·탄산화…)은 묶음에서 값을 든 마킹의 박스 번호로
  function owner(e, k) {
    if (SM(e) || DM.rebar.isOwn(k) || !e.rc || !e.rc.grp) return e;
    return DM.rebar.mates(e).filter(function (x) { return x.rc.sv; })[0] || e;
  }
  function boxNo(e, c) { var o = owner(e, keyOf(e, c)); return DM.equipShown(o).indexOf(c) >= 0 ? DM.equipNo(o, c) : ''; }
  function tagOf(e, k) { var c = code(k, e), n = boxNo(e, c); return c + (n ? n : '(No.' + e.no + ')'); }
  function picName(e, k, i) { return tagOf(e, k) + '-' + (i + 1); }

  // '사진 정리'가 지우지 않게
  DM.imageRefProviders.push(function () {
    var ids = []; S.equips.forEach(function (e) { all(e).forEach(function (p) { if (p.id) ids.push(p.id); }); }); return ids;
  });
  DM.equipPhotoCount = function (e, c) { var k = keyOf(e, c); return k ? list(e, k).length : 0; };
  DM.equipPhotoTotal = function (e) { return all(e).length; };

  /* 저장 */
  function setList(id, l) { return S.updateEquip(id, { rcPhotos: l }); }
  function add(id, k, file) {
    return DM.photos.prepare(file, S.project.id, 'photo').then(function (rec) {
      return S._write(function () { return DM.db.put('images', rec); }).then(function () {
        var e = row(id); if (!e) throw new Error('장비조사 행을 찾을 수 없습니다.');
        return setList(id, all(e).concat([{ id: rec.id, k: k, at: Date.now() }])).then(function () { return turnOn(id, k); });
      });
    });
  }
  // 사진을 찍으면 그 항목을 조사한 것으로 켬 → 도면 박스에 번호 (사용자 "응 그렇게 바꿔줘", 2026-12-18)
  function turnOn(id, k) {
    var o = owner(row(id), k), c = code(k, o), conf = DM.equipConf(S.project);
    if ((o.codes || []).indexOf(c) >= 0) return Promise.resolve();
    // 장비 목록에 없던 항목이면 목록에도 넣음 (범례에 '목록에 없음' 이 안 뜨게, 번호 적고 저장할 때와 같음)
    var miss = conf.list.some(function (q) { return q.code === c; }) ? null : { code: c, name: nameOf(o, k), desc: nameOf(o, k), checked: false };
    return (miss ? S.setEquipConf({ list: conf.list.concat([miss]) }) : Promise.resolve()).then(function () { return S.updateEquip(o.id, { codes: (o.codes || []).concat([c]) }); });
  }
  // cam = 카메라로 한 장, 아니면 갤러리·파일에서 여러 장 (차례로 저장)
  function files(id, k, done, cam) {
    document.querySelectorAll('input.rcp-file').forEach(function (n) { n.remove(); });
    var f = h('input', cam ? { type: 'file', accept: 'image/*', capture: 'environment', class: 'hidden rcp-file' } : { type: 'file', accept: 'image/*', multiple: true, class: 'hidden rcp-file' });
    f.addEventListener('change', function () {
      var l = Array.prototype.slice.call(f.files || []); f.remove(); if (!l.length) return;
      ui.toast('사진을 압축해 저장하는 중…');
      ui.guard(function () {
        return l.reduce(function (p, x) { return p.then(function () { return add(id, k, x); }); }, Promise.resolve())
          .then(function () { ui.toast(code(k, row(id)) + ' 사진 ' + l.length + '장을 저장했습니다.'); refresh(id); if (done) done(); });
      })();
    });
    document.body.appendChild(f); f.click();
  }
  /* 카메라 단추 (2026-12-21 사용자 "3번 진행해줘" = 갤러리에서 고르기): 폰·태블릿은 [카메라로 찍기] / [갤러리에서 고르기] 를 고름.
     PC 는 바로 사진 파일 고르기(여러 장) */
  function touch() { var C = window.Capacitor; return !!(C && C.isNativePlatform && C.isNativePlatform()) || (window.matchMedia && matchMedia('(pointer: coarse)').matches); }
  function pick(id, k, done) {
    if (!touch()) { files(id, k, done, false); return; }
    var e = row(id), back = h('div', { class: 'rcp-back' }), un = ui.pushLayer(shut);
    function shut() { un(); back.remove(); }
    function go(cam) { shut(); files(id, k, done, cam); }
    back.addEventListener('click', function (ev) { if (ev.target === back) shut(); });
    back.appendChild(h('div', { class: 'rcp-pop rcp-pick', role: 'dialog', 'aria-label': nameOf(e, k) + ' 사진 넣기' },
      h('p', null, tagOf(e, k) + ' ' + nameOf(e, k) + ' 사진'),
      h('button', { type: 'button', class: 'btn primary', onclick: function () { go(true); } }, '카메라로 찍기'),
      h('button', { type: 'button', class: 'btn', onclick: function () { go(false); } }, '갤러리에서 고르기 (여러 장)'),
      h('button', { type: 'button', class: 'btn ghost', onclick: shut }, '닫기')));
    document.body.appendChild(back);
  }

  /* 항목 수정 화면: 항목 이름 줄 오른쪽 '사진 N장' + 카메라 */
  function camRow(id, k) {
    var c = code(k, row(id)), n = h('span', { class: 'rcp-n' }), b = h('button', { type: 'button', class: 'rcp-cam', title: c + ' 사진 찍기', 'aria-label': c + ' 사진 찍기' });
    b.innerHTML = CAM;
    function paint() { var e = row(id); if (e) n.textContent = '사진 ' + list(e, k).length + '장'; }
    n.setAttribute('data-id', id); n.setAttribute('data-k', k); n.paint = paint;
    b.addEventListener('mousedown', function (ev) { ev.preventDefault(); }); // 적던 칸의 자판이 닫히지 않게
    b.addEventListener('click', function (ev) { ev.stopPropagation(); camK[id] = k; pick(id, k, paint); });
    paint();
    return [n, b];
  }

  // 사진이 들어오면(폰 카메라·갤러리) 열린 창의 장수 표시를 다시 그림
  function refresh(id) {
    document.querySelectorAll('.rcp-n[data-id="' + id + '"]').forEach(function (n) { if (n.paint) n.paint(); });
    document.querySelectorAll('.rcp[data-id="' + id + '"]').forEach(function (b) { if (!b.closest('.rcp-al')) b.replaceWith(block(id)); });
    document.querySelectorAll('.rcp-al').forEach(function (a) { if (a.redraw && a.getAttribute('data-id') === id) a.redraw(); });
  }

  /* ---------- 카메라 폰 (camlink.js·photorecv.js, 2026-12-21 사용자 "2번 진행해줘" = 철골 새 마킹 폰 카메라 연결) ----------
     철근콘크리트·철골 마킹 창이 열리면 그 마킹의 항목(D·TS·MT… / R·S·D…)을 폰의 '찍을 칸' 으로 보냄. 처음 칸 = 지금 연 항목(없으면 맨 앞),
     폰의 ‹ › 로 다른 항목. 사진의 defectId = '행id#항목 차례' (예전 철골 치수 칸과 같은 모양 → 카메라 앱 1.2.0 그대로 됨). 받으면 그 항목 사진에 더함(교체 없음) */
  var camK = {};
  function phoneTarget(getId, box) {
    if (!DM.photoIn) return;
    var win = Date.now().toString(36);
    DM.photoIn.setTarget({
      id: '', steelId: 'rc', rc: true,
      alive: function () { return box.isConnected && !!row(getId()); },
      win: function () { return win + getId(); },
      busy: function () { return true; },
      rows: function () {
        var id = getId(), e = row(id); if (!e) return [];
        return keys(e).map(function (k, i) {
          var n = list(e, k).length;
          return { id: id + '#' + i, grp: id, steel: true, lbl: nameOf(e, k) + ' 사진', no: tagOf(e, k), floor: e.floor, typeShape: nameOf(e, k) + ' · 사진 ' + n + '장', member: DM.memberText(e), hasNew: n > 0, hasOld: false, photoNo: '' };
        });
      },
      row: function () { // 창에 보이는 항목(항목 수정 화면) → 마지막으로 카메라를 누른 항목 → 맨 앞
        var e = row(getId()); if (!e) return null;
        var l = this.rows(), n = box.querySelector('.rcp-n[data-id="' + e.id + '"]'), i = keys(e).indexOf(n ? n.getAttribute('data-k') : camK[e.id]);
        return l[i < 0 ? 0 : i] || null;
      },
      label: function () { var r = this.row(); return r ? r.no : ''; },
    });
  }
  // 폰에서 받은 사진 (photorecv.js). 돌려주는 값 = 저장한 항목 이름, 못 찾으면 null
  function fromPhone(id, i, file) {
    var e = row(id), k = e && keys(e)[i]; if (!k) return null;
    return add(id, k, file).then(function () { refresh(id); return tagOf(row(id), k) + ' ' + nameOf(e, k); });
  }

  /* 요약 화면 맨 아래: 항목별 장수 버튼 */
  function block(id) {
    var e = row(id), t = all(e).length;
    return h('div', { class: 'rcp', 'data-id': id },
      h('div', { class: 'rcp-hd' }, h('b', null, '사진'), h('span', null, t ? t + '장' : '아직 없음')),
      h('div', { class: 'rcp-cnt' }, keys(e).map(function (k) {
        var c = list(e, k).length;
        return h('button', { type: 'button', class: c ? '' : 'z', 'aria-label': nameOf(e, k) + ' 사진 ' + c + '장 보기', onclick: function (ev) { album(ev.currentTarget, id, k); } }, h('b', null, code(k, e)), h('i', null, String(c)));
      })));
  }

  /* 앨범: 오른쪽 탭을 덮는 화면. 위 = 항목 줄, 가운데 = 2칸 격자, 사진 누르면 크게(다른 항목으로 옮기기·빼기) */
  function img(pid, thumb) { var im = h('img', { alt: '' }); DM.photos.url(pid, thumb).then(function (u) { if (u) im.src = u; }); return im; }
  function album(from, id, k) {
    var sheet = from.closest('.sheet'); if (!sheet) return;
    var old = sheet.querySelector('.rcp-al'); if (old) old.remove();
    var box = h('div', { class: 'rcp-al', role: 'dialog', 'aria-label': '사진 앨범', 'data-id': id }), unlayer = ui.pushLayer(close);
    box.redraw = function () { draw(); };
    function close() { unlayer(); box.remove(); var w = sheet.querySelector('.rcp'); if (w && row(id)) w.replaceWith(block(id)); }
    function draw() {
      var e = row(id); if (!e) { close(); return; }
      var l = list(e, k);
      box.textContent = '';
      box.appendChild(h('div', { class: 'rcp-al-hd' }, h('b', null, tagOf(e, k) + ' ' + nameOf(e, k) + ' 사진 ' + l.length + '장'), h('button', { type: 'button', class: 'btn small', onclick: function () { pick(id, k, draw); } }, '사진 넣기'), h('button', { type: 'button', class: 'btn ghost', onclick: close }, '닫기')));
      box.appendChild(h('div', { class: 'rcp-al-tabs' }, keys(e).map(function (x) {
        return h('button', { type: 'button', class: x === k ? 'on' : '', onclick: function () { k = x; draw(); } }, code(x, e), h('i', null, String(list(e, x).length)));
      })));
      box.appendChild(l.length ? h('div', { class: 'rcp-al-grid' }, l.map(function (p, i) {
        return h('button', { type: 'button', class: 'rcp-th', onclick: function () { big(p); } }, img(p.id, true), h('span', null, picName(e, k, i)));
      })) : h('p', { class: 'rcp-al-none' }, '아직 사진이 없습니다. 아래 [사진 넣기] 나 ' + nameOf(e, k) + ' 항목의 카메라로 넣으세요.'));
    }
    function big(p) {
      var back = h('div', { class: 'rcp-back' }), pop = h('div', { class: 'rcp-pop' }), un = ui.pushLayer(shut);
      function shut() { un(); back.remove(); }
      function change(fn, to) { var e = row(id); ui.guard(function () { return setList(id, fn(all(e).slice())).then(function () { return to ? turnOn(id, to) : null; }).then(function () { shut(); draw(); }); })(); }
      back.addEventListener('click', function (ev) { if (ev.target === back) shut(); });
      pop.appendChild(h('div', { class: 'rcp-ph' }, img(p.id, false)));
      pop.appendChild(h('p', null, '다른 항목으로 옮기기'));
      pop.appendChild(h('div', { class: 'rcp-tags' }, keys(row(id)).map(function (x) {
        return h('button', { type: 'button', class: x === p.k ? 'on' : '', onclick: function () { if (x !== p.k) change(function (l) { return l.map(function (q) { return q.id === p.id ? Object.assign({}, q, { k: x }) : q; }); }, x); } }, code(x, row(id)));
      })));
      pop.appendChild(h('div', { class: 'rcp-act' },
        h('button', { type: 'button', class: 'btn danger', onclick: function () {
          ui.confirm('이 사진을 마킹에서 뺄까요? (실행 취소 가능)', '빼기', true).then(function (ok) { if (ok) change(function (l) { return l.filter(function (q) { return q.id !== p.id; }); }); });
        } }, '빼기'),
        h('button', { type: 'button', class: 'btn primary grow', onclick: shut }, '닫기')));
      back.appendChild(pop); document.body.appendChild(back);
    }
    draw(); sheet.appendChild(box);
  }

  /* ---------- 내보내기 (2026-12-18 사용자 "응 내보내기 만들자") ----------
     ZIP: <프로젝트>_장비사진 / 항목 이름 / 순번. 층 / 약칭+박스 번호-순번.jpg  (+ 고르면 장비사진.json)
     - 폴더 순서 = 항목 → 층 (사용자 "항목 > 층 순서로 하고 폴더 앞에 1. RF / 2. 3F 이렇게 하자"), 항목 폴더엔 번호 없음
     - 층 순번 = 프로젝트 층 목록을 위층부터 센 번호(사진 없는 층도 셈), 폴더는 사진 있는 층만 (사용자 "사진 있는 층만")
     - 수치를 아직 안 적어 박스 번호가 없는 마킹은 'R(No.3)-1' 처럼 행 No 로 (이름 겹침 방지)
     - json 은 고를 때만 (사용자 "json 파일은 필요시에만 내보내면 돼 / 굳이 필요없으면 사진만 내보내도 되고") */
  function floorNo(fl) { var l = DM.floorsBottomUp((S.project.floors || []).slice()).reverse(), i = l.indexOf(fl); return (i < 0 ? l.length + 1 : i + 1) + '. ' + (fl || '-'); }
  var fileBase = picName;
  function plan() { // [{ e, k, p, dir, file }]
    var out = [], used = {};
    S.equips.slice().sort(function (a, b) { return (a.seq || 0) - (b.seq || 0); }).forEach(function (e) {
      keys(e).forEach(function (k) {
        list(e, k).forEach(function (p, i) {
          var dir = nameOf(e, k) + '/' + floorNo(e.floor), f = fileBase(e, k, i), x = f, n = 2;
          while (used[dir + '/' + x]) x = f + '_' + n++; used[dir + '/' + x] = 1;
          out.push({ e: e, k: k, p: p, dir: dir, file: x + '.jpg' });
        });
      });
    });
    return out;
  }
  function build(withJson, prog) {
    prog = prog || function () {};
    var l = plan(), base = DM.safeName(S.project.name) + '_장비사진', w = DM.zip.writer(), done = 0, lost = 0, rows = [];
    if (!l.length) return Promise.reject(new Error('내보낼 장비 사진이 없습니다.'));
    return l.reduce(function (pr, x) {
      return pr.then(function () { return DM.photos.blob(x.p.id); }).then(function (b) {
        done++; if (done % 5 === 0 || done === l.length) prog('사진 묶는 중… ' + done + ' / ' + l.length);
        if (!b) { lost++; return; }
        w.add(base + '/' + x.dir + '/' + x.file, b);
        var e = x.e, c = code(x.k, e);
        rows.push({ file: x.dir + '/' + x.file, no: e.no, floor: e.floor, structure: SM(e) ? '철골' : '철근콘크리트', member: e.member, name: (e.rc && e.rc.name) || (e.steel && e.steel.name) || '', spot: (e.rc && e.rc.spot) || '', item: nameOf(e, x.k), code: c, box: boxNo(e, c) || null, value: DM.equipFull(e, c) || '', shotAt: x.p.at ? new Date(x.p.at).toISOString() : '' });
      });
    }, Promise.resolve()).then(function () {
      if (withJson) w.add(base + '/장비사진.json', JSON.stringify({ project: S.project.name, exportedAt: new Date().toISOString(), version: DM.VERSION, photos: rows }, null, 2));
      prog('파일 마무리 중…');
      return w.blob('application/zip');
    }).then(function (b) { return { blob: b, name: base + (withJson ? '' : '_사진만') + '.zip', mime: 'application/zip', photos: rows.length, missing: lost }; });
  }
  function openExport() {
    if (!S.project) return;
    var l = plan(); if (!l.length) { ui.toast('찍은 장비 사진이 없습니다.', 3000); return; }
    var fl = {}, it = {}; l.forEach(function (x) { fl[x.e.floor] = 1; it[x.k] = 1; });
    var json = false, cache = {}, busy = false, sh, status = h('p', { class: 'sub exp-status', role: 'status' }, '');
    var native = DM.fileOut.native();
    function run(action) {
      if (busy) return; busy = true; bSave.disabled = bShare.disabled = true;
      var prog = function (t) { status.textContent = t; }, key = json ? 'j' : 'p';
      (cache[key] ? Promise.resolve(cache[key]) : build(json, prog).then(function (o) { cache[key] = o; return o; })).then(function (out) {
        if (action === 'share' && !native && !DM.fileOut.canShare(out)) throw new Error('이 기기에서는 공유를 쓸 수 없습니다. [저장]을 눌러 주세요.');
        return DM.fileOut[action](out, prog).then(function (msg) { status.textContent = (out.missing ? '사진 ' + out.missing + '장을 찾지 못해 빠졌습니다. ' : '') + (msg || '공유 창을 열었습니다.') + ' (' + ui.fmtBytes(out.blob.size) + ')'; });
      }).catch(function (e) { console.error(e); status.textContent = DM.describeError ? DM.describeError(e) : String(e && e.message || e); })
        .then(function () { busy = false; bSave.disabled = bShare.disabled = false; });
    }
    var bSave = h('button', { class: 'btn primary grow', onclick: function () { run('save'); } }, native ? '다운로드 폴더에 저장' : '저장 (다운로드)');
    var bShare = h('button', { class: 'btn', onclick: function () { run('share'); } }, native ? '공유 (카톡·메일 등)' : '공유');
    var ex = l[0];
    sh = ui.sheet('장비 사진 내보내기', h('div', { class: 'exp-body' },
      h('p', null, '사진 ' + l.length + '장 · 항목 ' + Object.keys(it).length + '개 · 층 ' + Object.keys(fl).length + '개'),
      h('p', { class: 'sub' }, '압축을 풀면 항목 폴더 안에 층 폴더(위층부터 1. 2. …)가 있고, 사진 이름은 약칭+마킹 번호-순번입니다. 예: ' + nameOf(ex.e, ex.k) + ' / ' + ex.dir.split('/')[1] + ' / ' + ex.file),
      h('label', { class: 'exp-opt' }, h('input', { type: 'checkbox', onchange: function (ev) { json = ev.target.checked; } }),
        h('span', null, h('b', null, '장비사진.json 같이 넣기'), h('span', { class: 'sub' }, '보고서 프로그램이 읽을 때만. 사진 파일마다 마킹 No·층·부재·자리·항목·번호·수치가 들어갑니다.'))),
      status), [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '닫기'), bShare, bSave]);
  }

  DM.rcPhoto = { phoneTarget: phoneTarget, fromPhone: fromPhone, refresh: refresh, pick: pick, turnOn: turnOn, KEYS: KEYS, list: list, all: all, picName: picName, camRow: camRow, block: block, album: album, add: add, plan: plan, build: build, openExport: openExport };
})(window.DM = window.DM || {});
