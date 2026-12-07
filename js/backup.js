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
    '복원: 이 파일을 압축 풀지 말고 그대로 폰(또는 태블릿)에 옮긴 뒤,',
    '      앱 홈 화면의 [백업에서 복원] 을 눌러 이 파일을 고르세요.',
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
        var man = { format: FORMAT, version: FVER, app: DM.VERSION, createdAt: Date.now(), project: p, defects: r[1], equips: r[2], images: imgs };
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
  function restore(info, mode, prog) {
    prog = prog || noop;
    var man = info.man, ent = info.ent, oldPid = man.project.id;
    // id 전부 새로: JSON 안의 "옛id" 를 "새id" 로 (id 는 따옴표로 둘러싸인 값·키로만 나온다)
    var ids = [man.project.id].concat(man.defects.map(function (d) { return d.id; }), man.equips.map(function (e) { return e.id; }), man.images.map(function (i) { return i.id; }));
    var json = JSON.stringify({ project: man.project, defects: man.defects, equips: man.equips, images: man.images });
    ids.forEach(function (old) {
      if (!old) return;
      var m = String(old).match(/^[A-Za-z]+_/), nu = DM.uid(m ? m[0] : 'x_');
      json = json.split('"' + old + '"').join('"' + nu + '"');
    });
    var data = JSON.parse(json), pid = data.project.id;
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
      if (!t) return { text: '아직 백업 안 함', warn: true };
      var changed = Math.max(p.updatedAt || 0, r[1] || 0) > t;
      return { text: '마지막 백업 ' + fmtTime(t) + (changed ? ' · 그 뒤 바뀐 내용 있음' : ''), warn: changed };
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
      h('p', { class: 'sub' }, '권장: 현장 작업이 끝날 때마다 백업해서 PC·드라이브에 옮겨 두세요. 다른 기기에서는 홈 → [백업에서 복원].'),
      status);
    sh = ui.sheet('프로젝트 백업', body, [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '닫기'), bH, bS]);
  };

  DM.openRestore = function () {
    var inp = h('input', { type: 'file', accept: '.zip,application/zip,application/x-zip-compressed', class: 'hidden' });
    document.body.appendChild(inp);
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0]; inp.remove();
      if (!f) return;
      ui.toast('백업 파일 확인 중…');
      inspect(f).then(function (info) {
        return DM.db.get('projects', info.man.project.id).then(function (same) { askRestore(info, same); });
      }).catch(function (e) { console.error(e); ui.toast(DM.describeError(e), 6000); });
    });
    inp.click();
  };
  function askRestore(info, same) {
    var man = info.man, sh, busy = false;
    var photos = man.defects.filter(function (d) { return d.newPhotoId || d.oldPhotoId; }).length;
    var status = h('p', { class: 'sub exp-status', role: 'status' }, '');
    function go(mode) {
      if (busy) return; busy = true;
      [].slice.call(sh.box.querySelectorAll('.sheet-foot .btn')).forEach(function (b) { b.disabled = true; });
      restore(info, mode, function (t) { status.textContent = t; }).then(function (p) {
        sh.close(); ui.toast('"' + p.name + '" 을(를) 복원했습니다.', 4000); DM.go('home');
      }).catch(function (e) {
        console.error(e); status.textContent = '복원하지 못했습니다: ' + DM.describeError(e) + (mode === 'replace' ? ' (기존 프로젝트는 그대로입니다)' : '');
        busy = false; [].slice.call(sh.box.querySelectorAll('.sheet-foot .btn')).forEach(function (b) { b.disabled = false; });
      });
    }
    var body = h('div', { class: 'exp-body' },
      h('p', null, h('b', null, man.project.name)),
      h('p', { class: 'sub' }, '백업한 때: ' + fmtTime(man.createdAt) + ' (앱 v' + (man.app || '?') + ')'),
      h('p', null, '결함 ' + man.defects.length + '건 · 장비조사 ' + man.equips.length + '건 · 사진 있는 결함 ' + photos + '건 · 층 ' + (man.project.floors || []).join(', ')),
      same ? h('p', { class: 'warn' }, '이 기기에 같은 프로젝트("' + same.name + '", 마지막 수정 ' + fmtTime(same.updatedAt) + ')가 있습니다. [바꾸기]는 지금 기기의 내용을 지우고 백업 내용으로 바꿉니다(되돌릴 수 없음). [따로 추가]는 둘 다 남깁니다.') : null,
      status);
    var foot = [h('button', { class: 'btn', onclick: function () { sh.close(); } }, '취소')];
    if (same) {
      foot.push(h('button', { class: 'btn', onclick: function () { go('add'); } }, '따로 추가'));
      foot.push(h('button', { class: 'btn danger grow', onclick: function () {
        ui.confirm('지금 기기의 "' + same.name + '" 내용을 지우고 백업 내용으로 바꿀까요? 되돌릴 수 없습니다.', '바꾸기', true).then(function (ok) { if (ok) go('replace'); });
      } }, '바꾸기'));
    } else foot.push(h('button', { class: 'btn primary grow', onclick: function () { go('add'); } }, '복원'));
    sh = ui.sheet('백업에서 복원', body, foot);
  }

  DM.backup = { make: make, inspect: inspect, restore: restore };
})(window.DM = window.DM || {});
