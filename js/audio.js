/* 결함 녹음 (18.26.0): 결함 편집창에서 음성을 녹음해 그 행에 붙인다. 글자 변환은 하지 않는다.
   - 녹음 파일은 사진과 같은 'images' 저장소에 { id:'aud_…', projectId, kind:'audio', blob, dur, createdAt } 로 저장
     → 백업·복원·프로젝트 삭제가 사진과 똑같이 처리된다. 행에는 d.audioIds = [id…]
   - 녹음이나 메모(d.memo)가 있는 결함은 자동으로 특이결함(DM.isSpecial). 체크박스는 없앰(2026-12-09).
   - 결함 번호는 그대로 (위치도↔결함표 1:1). 특이결함은 표시·거르기·엑셀 ZIP 의 '특이결함' 폴더로 따로 뺀다. */
(function (DM) {
  'use strict';
  var h = DM.h;

  function pickMime() {
    if (!window.MediaRecorder) return null;
    var c = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < c.length; i++) { try { if (MediaRecorder.isTypeSupported(c[i])) return c[i]; } catch (e) {} }
    return '';
  }
  function supported() { return !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia); }
  function ext(type) {
    type = String(type || '');
    if (/mp4|aac|m4a/.test(type)) return 'm4a';
    if (/ogg/.test(type)) return 'ogg';
    return 'webm';
  }
  function fmtDur(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + (s % 60); }

  // 녹음기 하나 (동시에 하나만)
  var active = null;
  function start() {
    if (active) return Promise.reject(new Error('이미 녹음 중입니다.'));
    if (!supported()) return Promise.reject(new Error('이 기기에서는 녹음을 쓸 수 없습니다.'));
    return navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(function (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw new Error('마이크 권한이 없습니다. 설정 → 애플리케이션 → 결함조사 매니저 → 권한 → 마이크를 허용해 주세요.');
      if (e && e.name === 'NotFoundError') throw new Error('마이크를 찾지 못했습니다.');
      throw e;
    }).then(function (stream) {
      var mime = pickMime(), rec, chunks = [];
      try { rec = mime ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 64000 }) : new MediaRecorder(stream); }
      catch (e) { rec = new MediaRecorder(stream); }
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      active = { rec: rec, stream: stream, chunks: chunks, at: Date.now() };
      rec.start(1000);
      return active;
    });
  }
  // → Promise<{ blob, dur }>
  function stop() {
    var a = active;
    if (!a) return Promise.resolve(null);
    active = null;
    return new Promise(function (res) {
      var done = function () {
        a.stream.getTracks().forEach(function (t) { t.stop(); });
        var type = (a.rec.mimeType || (a.chunks[0] && a.chunks[0].type) || 'audio/webm').split(';')[0];
        res({ blob: new Blob(a.chunks, { type: type }), dur: (Date.now() - a.at) / 1000 });
      };
      if (a.rec.state === 'inactive') { done(); return; }
      a.rec.onstop = done;
      try { a.rec.stop(); } catch (e) { done(); }
    });
  }
  function cancel() { var a = active; active = null; if (a) { try { a.rec.stop(); } catch (e) {} a.stream.getTracks().forEach(function (t) { t.stop(); }); } }

  function save(blob, dur) {
    var S = DM.store, rec = { id: DM.uid('aud_'), projectId: S.project.id, kind: 'audio', blob: blob, dur: Math.round(dur * 10) / 10, createdAt: Date.now() };
    return S._write(function () { return DM.db.put('images', rec); }).then(function () { return rec; });
  }
  function get(id) { return DM.db.get('images', id); }

  /* 특이결함 = 녹음이나 메모가 있는 결함 (체크박스 없음, 사용자 2026-12-09). d.memo = 현장 메모(비고와 다른 칸, 엑셀 결함표엔 안 나감) */
  function isSpecial(d) { return DM.isSpecial(d); }
  /* 편집창 블록. d: 편집 중인 행 사본(d.audioIds·d.memo·d.special 을 바꾼다), rebuild(): 창 다시 그리기, alive(): 창이 열려 있나 */
  function block(d, rebuild, alive) {
    var ids = (d.audioIds || []).slice();
    d.special = isSpecial(d);
    var list = h('div', { class: 'au-list' });
    ids.forEach(function (id, i) {
      var row = h('div', { class: 'au-row' }, h('b', null, '녹음 ' + (i + 1)), h('span', { class: 'sub' }, '불러오는 중…'));
      list.appendChild(row);
      get(id).then(function (r) {
        row.textContent = '';
        if (!r || !r.blob) { row.appendChild(h('span', { class: 'sub warn' }, '녹음 ' + (i + 1) + ': 파일을 찾지 못했습니다.')); return; }
        var url = URL.createObjectURL(r.blob);
        row.appendChild(h('b', null, '녹음 ' + (i + 1)));
        row.appendChild(h('span', { class: 'sub' }, fmtDur(r.dur)));
        row.appendChild(h('audio', { controls: true, preload: 'metadata', src: url }));
        row.appendChild(h('button', { type: 'button', class: 'btn small danger', onclick: function () {
          DM.ui.confirm('녹음 ' + (i + 1) + '을 이 행에서 뺄까요? ([저장]을 눌러야 반영)', '빼기', true).then(function (ok) {
            if (!ok) return;
            d.audioIds = (d.audioIds || []).filter(function (x) { return x !== id; });
            d.special = isSpecial(d);
            rebuild();
          });
        } }, '삭제'));
      });
    });
    var timer = null, recBtn = h('button', { type: 'button', class: 'btn primary au-rec' }, '● 녹음 시작');
    var stat = h('span', { class: 'sub' }, supported() ? '녹음이나 메모가 있으면 특이결함(★)으로 모입니다.' : '이 기기(브라우저)에서는 녹음을 쓸 수 없습니다. 메모는 쓸 수 있습니다.');
    // 메모: [📝 메모] 를 누르면 글 칸이 열림 (메모가 있으면 처음부터 열려 있음)
    var memoOpen = !!String(d.memo || '').trim();
    var memoBox = h('textarea', { class: 'inp au-memo', rows: 3, placeholder: '현장 메모 (비고와 따로 · 앱 안 기록, 엑셀 ZIP 의 특이결함 목록에 들어감)', oninput: function (e) {
      var was = d.special; d.memo = e.target.value; d.special = isSpecial(d);
      if (was !== d.special) markLab.textContent = d.special ? '★ 특이결함' : '';
    } });
    memoBox.value = d.memo || '';
    var memoBtn = h('button', { type: 'button', class: 'btn au-memo-btn' + (memoOpen ? ' on' : ''), onclick: function () {
      memoOpen = !memoOpen; memoBox.style.display = memoOpen ? '' : 'none'; memoBtn.classList.toggle('on', memoOpen);
      if (memoOpen) memoBox.focus();
    } }, '📝 메모');
    if (!memoOpen) memoBox.style.display = 'none';
    var markLab = h('b', { class: 'au-spec' }, d.special ? '★ 특이결함' : '');
    if (!supported()) recBtn.disabled = true;
    // 녹음 중 표시. 창 내용이 다시 그려져도(다른 칸 변경) 녹음은 이어지고, 창이 닫히면(alive() 거짓) 녹음을 버린다
    function showRec(a) {
      recBtn.disabled = false; recBtn.textContent = '■ 정지 · 저장'; recBtn.classList.add('on');
      timer = setInterval(function () {
        if (!alive()) { clearInterval(timer); if (active === a) cancel(); return; }
        if (!document.body.contains(recBtn)) { clearInterval(timer); return; } // 새로 그린 블록이 이어받는다
        stat.textContent = '녹음 중 ' + fmtDur((Date.now() - a.at) / 1000);
      }, 300);
    }
    if (active) showRec(active);
    recBtn.onclick = function () {
      if (!active) {
        recBtn.disabled = true;
        start().then(showRec).catch(function (e) { recBtn.disabled = false; stat.textContent = DM.describeError(e); });
        return;
      }
      clearInterval(timer); recBtn.disabled = true; stat.textContent = '저장하는 중…';
      stop().then(function (r) {
        if (!r || !r.blob.size) throw new Error('녹음된 소리가 없습니다.');
        return save(r.blob, r.dur);
      }).then(function (rec) {
        d.audioIds = (d.audioIds || []).concat([rec.id]);
        d.special = true;
        DM.ui.toast('녹음을 붙였습니다. [저장]을 눌러야 이 행에 반영됩니다.');
        rebuild();
      }).catch(function (e) { recBtn.disabled = false; recBtn.textContent = '● 녹음 시작'; recBtn.classList.remove('on'); stat.textContent = DM.describeError(e); });
    };
    return h('div', { class: 'fld full au-box' },
      h('span', null, '녹음 · 메모 (특이결함) ', markLab),
      list,
      h('div', { class: 'au-ctl' }, recBtn, memoBtn, stat),
      memoBox);
  }

  DM.audio = { supported: supported, start: start, stop: stop, cancel: cancel, get: get, ext: ext, fmtDur: fmtDur, block: block, isSpecial: isSpecial };
})(window.DM = window.DM || {});
