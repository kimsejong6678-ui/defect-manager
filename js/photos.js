/* 사진/도면 이미지: 장변 기준으로 줄이고 JPEG 로 압축해 Blob 으로 저장. 원본 해상도 base64 를 상태에 넣던 v17 방식을 대체. */
(function (DM) {
  'use strict';
  var urlCache = {};

  function decode(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return decodeViaImg(file); });
    }
    return decodeViaImg(file);
  }
  function decodeViaImg(file) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file), img = new Image();
      img.onload = function () { URL.revokeObjectURL(u); res(img); };
      img.onerror = function () { URL.revokeObjectURL(u); rej(new Error('이미지를 읽을 수 없습니다. JPG/PNG/WEBP 파일인지 확인해 주세요.')); };
      img.src = u;
    });
  }
  function render(src, sw, sh, maxEdge) {
    var s = Math.min(1, maxEdge / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * s)), h = Math.max(1, Math.round(sh * s));
    var c = document.createElement('canvas'); c.width = w; c.height = h;
    var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
    x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, w, h);
    return c;
  }
  function toBlob(c, q) {
    return new Promise(function (res, rej) { c.toBlob(function (b) { b ? res(b) : rej(new Error('이미지 변환에 실패했습니다.')); }, 'image/jpeg', q); });
  }

  DM.photos = {
    compress: function (file, o) {
      return decode(file).then(function (src) {
        var c = render(src, src.width, src.height, o.maxEdge);
        if (src.close) src.close();
        return toBlob(c, o.quality).then(function (blob) {
          return toBlob(render(c, c.width, c.height, 320), 0.7).then(function (thumb) {
            return { blob: blob, thumb: thumb, w: c.width, h: c.height };
          });
        });
      });
    },
    // 압축만 하고 저장 레코드를 만든다 (DB 쓰기 없음). 이미지 해석 실패는 '저장 실패'가 아니므로 저장과 분리한다.
    prepare: function (file, projectId, kind) {
      var s = DM.store.settings, isPlan = kind !== 'photo';
      return DM.photos.compress(file, {
        maxEdge: isPlan ? s.planMaxEdge : s.photoMaxEdge, quality: isPlan ? s.planQuality : s.photoQuality,
      }).then(function (r) {
        return { id: DM.uid('img_'), projectId: projectId, kind: kind || 'photo', blob: r.blob, thumb: r.thumb, w: r.w, h: r.h, bytes: r.blob.size, createdAt: Date.now() };
      });
    },
    // kind: 'photo' | 'plan' | 'field'  → 저장된 이미지 id 반환
    add: function (file, projectId, kind) {
      return DM.photos.prepare(file, projectId, kind).then(function (rec) {
        return DM.db.put('images', rec).then(function () { return rec.id; });
      });
    },
    url: function (id, thumb) {
      if (!id) return Promise.resolve('');
      var k = id + (thumb ? '|t' : '|f');
      if (urlCache[k]) return Promise.resolve(urlCache[k]);
      return DM.db.get('images', id).then(function (r) {
        if (!r) return '';
        urlCache[k] = URL.createObjectURL(thumb ? r.thumb : r.blob);
        return urlCache[k];
      });
    },
    blob: function (id) { return DM.db.get('images', id).then(function (r) { return r ? r.blob : null; }); },
    revokeAll: function () { Object.keys(urlCache).forEach(function (k) { URL.revokeObjectURL(urlCache[k]); }); urlCache = {}; },
  };
})(window.DM = window.DM || {});
