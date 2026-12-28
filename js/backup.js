/* 프로젝트 백업·복원 (18.20.0).
   백업 파일 = ZIP(압축 없음): backup.json(프로젝트·결함 행·장비 행·이미지 정보) + images/<이미지id>/<칸>(사진·도면·썸네일 원본 그대로) + 읽어주세요.txt
   복원: 항상 새 id 로 들여온다(같은 기기에 있는 프로젝트·사진과 절대 겹치지 않게).
     - '바꾸기': 백업 내용을 새 프로젝트로 다 쓴 뒤에야 기존 프로젝트를 지운다 → 중간에 실패해도 기존 자료는 남는다.
     - '따로 추가': 이름 뒤 '(복원)'. 쓰다가 실패하면 쓰던 것만 지운다.
   마지막 백업 시각은 meta 'backupAt:<프로젝트id>' (홈 화면에 표시, 수정 후 백업 안 했으면 경고). */
(function (DM) {
  'use strict';
  var h = DM.h, S = DM.store, ui = DM.ui;
  var FORMAT = 'defect-manager-backup', FVER = 1;
  var README = [
    '결함조사 매니저 프로젝트 백업 파일입니다.',
    '',
    '불러오기: 이 파일을 압축 풀지 말고 그대로 폰(또는 태블릿)에 옮긴 뒤,',
    '      앱 홈 화면의 [불러오기] 를 눌러 이 파일을 고르세요.',
    '',
    '안에 든 것: 결함조사표·장비조사표 전체, 위치도 마킹, 사진(이전·현재), 도면.',
  ].join('\r\n');

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function stamp(d) { return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '_' + pad(d.getHours()) + pad(d.getMinutes()); }
  function safeName(s) { return String(s || '프로젝트').replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) || '프로젝트'; }
  function noop() {}
  function flush() { return S._q.then(noop, noop); } // 저장 대기 중인 쓰기가 끝난 뒤 읽는다

  /* ---------- 백업 만들기 ---------- */
  function make(pid, prog) {
    prog = prog || noop;
    return flush().then(function () {
      return Promise.all([DM.db.get('projects', pid), DM.db.byProject('defects', pid), DM.db.byProject('equips', pid), DM.db.keysByProject('images', pid)]);
    }).then(function (r) {
      var p = r[0];
      if (!p) throw new Error('프로젝트를 찾을 수 없습니다.');
      var w = DM.zip.writer(), imgs = [], keys = r[3], done = 0;
      return keys.reduce(function (pr, k) {
        return pr.then(function () { return DM.db.get('images', k); }).then(function (rec) {
          if (!rec) return;
          var meta = {};
          Object.keys(rec).forEach(function (f) {
            var v = rec[f];
            if (v instanceof Blob) {
              var path = 'images/' + rec.id + '/' + f;
              meta[f] = { $blob: path, type: v.type || '' };
              w.add(path, v);
            } else meta[f] = v;
          });
          imgs.push(meta);
          done++;
          if (done % 5 === 0 || done === keys.length) prog('사진·도면 묶는 중… ' + done + ' / ' + keys.length);
        });
      }, Promise.resolve()).then(function () {
        // syncId: 처음 만든 기기의 프로젝트 id. 복원해도 바뀌지 않아서 PC → 폰 → PC 로 돌아와도 '같은 프로젝트'로 알아본다 (18.38.2)
        var man = { format: FORMAT, version: FVER, app: DM.VERSION, createdAt: Date.now(), project: Object.assign({}, p, { syncId: p.syncId || p.id }), defects: r[1], equips: r[2], images: imgs };
        w.add('backup.json', JSON.stringify(man));
        w.add('읽어주세요.txt', '﻿' + README);
        prog('파일 마무리 중…');
        return w.blob('application/zip');
      }).then(function (blob) {
        return { blob: blob, mime: 'application/zip', name: safeName(p.name) + '_백업_' + stamp(new Date()) + '.zip',
          counts: { d: r[1].length, e: r[2].length, i: imgs.length } };
      });
    });
  }

  /* ---------- 백업 파일 읽기 ---------- */
  function inspect(file) {
    return DM.zip.readBlob(file).then(function (ent) {
      if (!ent['backup.json']) throw new Error('결함조사 매니저 백업 파일이 아닙니다. (엑셀 내보내기 ZIP 은 복원할 수 없습니다)');
      return ent['backup.json'].blob().then(function (b) { return b.text(); }).then(function (t) {
        var man = JSON.parse(t);
        if (!man || man.format !== FORMAT || !man.project) throw new Error('결함조사 매니저 백업 파일이 아닙니다.');
        if (man.version > FVER) throw new Error('더 새 버전 앱에서 만든 백업입니다. 앱을 업데이트한 뒤 복원해 주세요.');
        man.defects = man.defects || []; man.equips = man.equips || []; man.images = man.images || [];
        var missing = [];
        man.images.forEach(function (im) { Object.keys(im).forEach(function (f) { var v = im[f]; if (v && v.$blob && !ent[v.$blob]) missing.push(v.$blob); }); });
        if (missing.length) throw new Error('백업 파일에 사진 ' + missing.length + '개가 빠져 있습니다(파일 손상).');
        return { man: man, ent: ent };
      });
    });
  }

  /* ---------- 복원 ----------
     mode: 'add'(새 프로젝트로 추가) | 'replace'(같은 프로젝트를 백업 내용으로 교체) */
  function originOf(p) { return (p && (p.syncId || p.id)) || ''; }
  // 이 기기에서 백업과 같은 프로젝트 찾기: id 가 같거나(같은 기기에서 만든 백업) 처음 만든 프로젝트(syncId)가 같으면
  function findSame(man) {
    var o = originOf(man.project);
    return DM.db.all('projects').then(function (ps) {
      // 이름: 18.38.2 전에 옮긴 프로젝트(syncId 없음)도 알아보게. 이름이 같은 것이 하나뿐일 때만 (사용자가 [바꾸기]/[따로 추가]를 고름)
      var nm = function (s) { return String(s || '').replace(/\s*\(복원\)\s*$/, '').trim(); };
      var byName = ps.filter(function (p) { return nm(p.name) === nm(man.project.name); });
      return ps.find(function (p) { return p.id === man.project.id; }) || ps.find(function (p) { return originOf(p) === o; }) || (byName.length === 1 ? byName[0] : null);
    });
  }
  // targetId: '바꾸기' 때 지울 이 기기의 프로젝트 id (없으면 백업과 같은 id)
  function restore(info, mode, prog, targetId) {
    prog = prog || noop;
    var man = info.man, ent = info.ent, oldPid = targetId || man.project.id, origin = originOf(man.project);
    // id 전부 새로: JSON 안의 "옛id" 를 "새id" 로 (id 는 따옴표로 둘러싸인 값·키로만 나온다)
    var ids = [man.project.id].concat(man.defects.map(function (d) { return d.id; }), man.equips.map(function (e) { return e.id; }), man.images.map(function (i) { return i.id; }));
    var json = JSON.stringify({ project: man.project, defects: man.defects, equips: man.equips, images: man.images });
    ids.forEach(function (old) {
      if (!old) return;
      var m = String(old).match(/^[A-Za-z]+_/), nu = DM.uid(m ? m[0] : 'x_');
      json = json.split('"' + old + '"').join('"' + nu + '"');
    });
    var data = JSON.parse(json), pid = data.project.id;
    data.project.syncId = origin; // id 바꾸기에 휩쓸리지 않게 마지막에 다시 넣는다 ('따로 추가'도 같은 프로젝트 계열)
    var done = 0, total = data.images.length;
    function putImages() {
      var i = 0;
      function batch() {
        if (i >= data.images.length) return Promise.resolve();
        var part = data.images.slice(i, i + 8); i += 8;
        return Promise.all(part.map(function (im) {
          var rec = {}, jobs = [];
          Object.keys(im).forEach(function (f) {
            var v = im[f];
            if (v && v.$blob) {
              jobs.push(ent[v.$blob].blob().then(function (b) { return b.arrayBuffer(); }).then(function (ab) { rec[f] = new Blob([ab], { type: v.type || '' }); }));
            } else rec[f] = v;
          });
          return Promise.all(jobs).then(function () { return rec; });
        })).then(function (recs) {
          return DM.db.putMany('images', recs);
        }).then(function () {
          done += part.length; prog('사진·도면 넣는 중… ' + done + ' / ' + total);
          return batch();
        });
      }
      return batch();
    }
    return flush().then(function () {
      if (mode !== 'replace') {
        return DM.db.all('projects').then(function (ps) {
          var names = {}; ps.forEach(function (p) { names[p.name] = 1; });
          if (names[data.project.name]) data.project.name += ' (복원)';
        });
      }
    }).then(putImages).then(function () {
      prog('조사표 넣는 중…');
      return DM.db.putMany('defects', data.defects);
    }).then(function () { return DM.db.putMany('equips', data.equips); })
      .then(function () { return DM.db.put('projects', data.project); })
      .catch(function (e) { // 쓰던 것만 지우고 알린다(기존 프로젝트는 그대로)
        return DM.db.deleteProject(pid).then(function () { throw e; }, function () { throw e; });
      }).then(function () {
        if (mode !== 'replace') return;
        prog('기존 프로젝트 정리 중…');
        return DM.db.get('projects', oldPid).then(function (old) { if (old) return S.deleteProject(oldPid); });
      }).then(function () { return S.openProject(pid); })
      .then(function () { return DM.db.setMeta('backupAt:' + pid, Date.now()); }) // 방금 백업 파일에서 되살렸으므로 '백업됨'
      .then(function () { return data.project; });
  }

  /* ---------- 화면 ---------- */
  function fmtTime(t) { return t ? new Date(t).toLocaleString('ko-KR') : ''; }
  DM.backupInfo = function (p) { // 홈 카드용: { text, warn }
    return Promise.all([DM.db.getMeta('backupAt:' + p.id, 0), DM.db.getMeta('changedAt:' + p.id, 0)]).then(function (r) {
      var t = r[0];
      if (!t) return { text: '아직 내보내지 않음', warn: true };
      var changed = Math.max(p.updatedAt || 0, r[1] || 0) > t;
      return { text: '마지막 내보내기 ' + fmtTime(t) + (changed ? ' · 그 뒤 바뀐 내용 있음' : ''), warn: changed };
    });
  };

  DM.openBackup = function (pid, name) {
    var out = null, busy = false, sh;
    var status = h('p', { class: 'sub exp-status', role: 'status' }, '');
    var native = DM.fileOut.native();
    function run(action) {
      if (busy) return; busy = true; bS.disabled = bH.disabled = true;
      var prog = function (t) { status.textContent = t; };
      (out ? Promise.resolve(out) : make(pid, prog).then(function (o) { out = o; return o; })).then(function (o) {
        if (action === 'share' && !native && !DM.fileOut.canShare(o)) throw new Error('이 기기에서는 공유를 쓸 수 없습니다. [저장]을 눌러 주세요.');
        return (action === 'share' ? DM.fileOut.share : DM.fileOut.save)(o, prog).then(function (msg) {
          return DM.db.setMeta('backupAt:' + pid, Date.now()).then(function () {
            status.textContent = (msg || '공유 창을 열었습니다.') + ' (' + ui.fmtBytes(o.blob.size) + ' · 결함 ' + o.counts.d + '건 · 장비 ' + o.counts.e + '건 · 사진·도면 ' + o.counts.i + '개)';
            S.emit();
          });
        });
      }).catch(function (e) { console.error(e); status.textContent = DM.describeError(e); })
        .then(function () { busy = false; bS.disabled = bH.disabled = false; });
    }
    var bS = h('button', { class: 'btn primary grow', onclick: function () { run('save'); } }, native ? '다운로드 폴더에 저장' : '저장 (다운로드)');
    var bH = h('button', { class: 'btn', onclick: function () { run('share'); } }, native ? '공유 (카톡·드라이브 등)' : '공유');
    var body = h('div', { class: 'exp-body' },
      h('p', null, h('b', null, name)),
      h('p', { class: 'sub' }, '조사표·장비조사표·위치도 마킹·사진(이전·현재)·도면을 파일 하나(ZIP)로 저장합니다. 폰을 바꾸거나 앱을 지워도 이 파일로 그대로 되살릴 수 있습니다.'),
      h('p', { class: 'sub' }, '권장: 현장 작업이 끝날 때마다 내보내서 PC·드라이브에 옮겨 두세요. 다른 기기에서는 홈 → [불러오기].'),
      status);
    sh = ui.sheet('프로젝트 내보내기', body, [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '닫기'), bH, bS]);
  };

  DM.openRestore = function () {
    // 종류로 거르지 않는다 (2026-12-09 사용자: 회사 서버에서 받은 백업 ZIP 이 폰 파일 고르기 창에 '아예 뜨지 않음'.
    // 안드로이드는 accept 를 MIME 거르기로 쓰는데, 서버·앱에 따라 ZIP 이 application/octet-stream 등으로 기록돼 숨겨진다).
    // 백업이 아닌 파일을 고르면 inspect 가 'backup.json 없음' 으로 알려 준다.
    var inp = h('input', { type: 'file', class: 'hidden' });
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; inp.remove();
      if (f) restoreFile(f);
    });
    inp.click();
  };
  // 파일 하나 → 백업인지 확인 → 복원 확인 창 (백업이 아니면 inspect 가 '결함조사 매니저 백업 파일이 아닙니다' 로 알려 줌)
  function restoreFile(f) {
    ui.toast('파일 확인 중…');
    // [데이터 내보내기] 파일(JSON 또는 JSON+사진 ZIP)이면 데이터 불러오기 창으로 (dataimport.js, 2026-12-28)
    return DM.dataImport.sniff(f).then(function (data) {
      if (data) { DM.dataImport.ask(data); return; }
      return inspect(f).then(function (info) { return findSame(info.man).then(function (same) { askRestore(info, same); }); });
    }).catch(function (e) { console.error(e); ui.toast(DM.describeError(e), 6000); });
  }

  /* 폰 파일 관리자에서 ZIP 을 눌러 이 앱으로 연 경우 (18.40.0, 안드로이드 앱만: native\android\OpenFilePlugin.java)
     앱을 켤 때 받은 파일(pending)과, 켜져 있을 때 받은 파일('fileOpened')을 조각으로 읽어 백업 복원 확인 창을 띄운다.
     백업이 아닌 ZIP 은 안내만 하고 아무것도 하지 않는다. */
  function openedFilePlugin() {
    var C = window.Capacitor;
    if (!C || !C.isNativePlatform || !C.isNativePlatform() || (C.getPlatform && C.getPlatform() !== 'android')) return null;
    return (C.Plugins && C.Plugins.OpenFile) || (C.registerPlugin ? C.registerPlugin('OpenFile') : null);
  }
  function b64Bytes(s) { var bin = atob(s), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  function takeOpened(P, info) {
    if (!info || !info.name) return Promise.resolve();
    var size = +info.size || 0, parts = [], CH = 3 * 1024 * 1024;
    if (!/\.zip$/i.test(info.name) && size === 0) return P.clear();
    ui.toast('받은 파일 읽는 중… (' + info.name + ')');
    function next(off) {
      if (off >= size) return Promise.resolve();
      return P.read({ offset: off, length: CH }).then(function (r) { var u = b64Bytes(r.data || ''); if (!u.length) return; parts.push(u); return next(off + u.length); });
    }
    return next(0).then(function () {
      P.clear().catch(function () {});
      var go = function () { return restoreFile(new File(parts, info.name, { type: 'application/zip' })); };
      // 프로젝트 화면 등 어디서든 복원 확인 창이 뜬다
      return go();
    }).catch(function (e) { console.error(e); ui.toast(DM.describeError(e), 6000); });
  }
  DM.watchOpenedFiles = function () {
    var P = openedFilePlugin(); if (!P || !P.pending) return;
    try { P.addListener('fileOpened', function (info) { takeOpened(P, info); }); } catch (e) { console.warn(e); }
    P.pending().then(function (info) { return takeOpened(P, info); }).catch(function (e) { console.warn('열린 파일 확인 실패', e); });
  };
  function askRestore(info, same) {
    var man = info.man, sh, busy = false;
    var photos = man.defects.filter(function (d) { return d.newPhotoId || d.oldPhotoId; }).length;
    var status = h('p', { class: 'sub exp-status', role: 'status' }, '');
    function go(mode) {
      if (busy) return; busy = true;
      [].slice.call(sh.box.querySelectorAll('.sheet-foot .btn')).forEach(function (b) { b.disabled = true; });
      restore(info, mode, function (t) { status.textContent = t; }, same && same.id).then(function (p) {
        sh.close(); ui.toast('"' + p.name + '" 을(를) 불러왔습니다.', 4000); DM.go('home');
      }).catch(function (e) {
        console.error(e); status.textContent = '불러오지 못했습니다: ' + DM.describeError(e) + (mode === 'replace' ? ' (기존 프로젝트는 그대로입니다)' : '');
        busy = false; [].slice.call(sh.box.querySelectorAll('.sheet-foot .btn')).forEach(function (b) { b.disabled = false; });
      });
    }
    var body = h('div', { class: 'exp-body' },
      h('p', null, h('b', null, man.project.name)),
      h('p', { class: 'sub' }, '내보낸 때: ' + fmtTime(man.createdAt) + ' (앱 v' + (man.app || '?') + ')'),
      h('p', null, '결함 ' + man.defects.length + '건 · 장비조사 ' + man.equips.length + '건 · 사진 있는 결함 ' + photos + '건 · 층 ' + (man.project.floors || []).join(', ')),
      same ? h('p', { class: 'warn' }, '이 기기에 같은 프로젝트("' + same.name + '", 마지막 수정 ' + fmtTime(same.updatedAt) + ')가 있습니다. [바꾸기]는 지금 기기의 내용을 지우고 파일 내용으로 바꿉니다(되돌릴 수 없음). [따로 추가]는 둘 다 남깁니다.') : null,
      status);
    var foot = [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '취소')];
    if (same) {
      foot.push(h('button', { class: 'btn', onclick: function () { go('add'); } }, '따로 추가'));
      foot.push(h('button', { class: 'btn danger grow', onclick: function () {
        ui.confirm('지금 기기의 "' + same.name + '" 내용을 지우고 파일 내용으로 바꿀까요? 되돌릴 수 없습니다.', '바꾸기', true).then(function (ok) { if (ok) go('replace'); });
      } }, '바꾸기'));
    } else foot.push(h('button', { class: 'btn primary grow', onclick: function () { go('add'); } }, '불러오기'));
    sh = ui.sheet('프로젝트 불러오기', body, foot);
  }

  DM.backup = { make: make, inspect: inspect, restore: restore, findSame: findSame, restoreFile: restoreFile };
})(window.DM = window.DM || {});
