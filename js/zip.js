/* ZIP 읽기·쓰기 (외부 라이브러리 없이).
   - 읽기: 엑셀 양식(xlsm = ZIP)의 부품을 꺼낸다. 압축 안 함(stored)과 deflate(브라우저 DecompressionStream) 지원.
   - 쓰기: 압축 없이(stored) 묶는다. 사진(JPEG)·xlsm 은 이미 압축돼 있어 다시 압축해도 거의 안 줄어든다.
     파일 이름은 UTF-8 표시(플래그 0x0800)를 켜서 한글 이름이 윈도우 탐색기에서도 깨지지 않게 한다. */
(function (DM) {
  'use strict';
  var CRC = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();
  function crc32(u8, crc) {
    var c = (crc === undefined ? 0 : crc) ^ 0xFFFFFFFF;
    for (var i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  var enc = new TextEncoder();
  function toU8(data) {
    if (data instanceof Uint8Array) return Promise.resolve(data);
    if (typeof data === 'string') return Promise.resolve(enc.encode(data));
    if (data instanceof ArrayBuffer) return Promise.resolve(new Uint8Array(data));
    return data.arrayBuffer().then(function (b) { return new Uint8Array(b); }); // Blob
  }

  /* 읽기: ArrayBuffer → { 이름: Uint8Array } (Promise) */
  function read(buf) {
    var u8 = new Uint8Array(buf), dv = new DataView(buf), dec = new TextDecoder('utf-8');
    var e = u8.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) return Promise.reject(new Error('ZIP 파일이 아닙니다.'));
    var count = dv.getUint16(e + 10, true), p = dv.getUint32(e + 16, true), jobs = [], out = {};
    for (var i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) return Promise.reject(new Error('ZIP 목록이 손상되었습니다.'));
      var method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true),
        nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true),
        off = dv.getUint32(p + 42, true), name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
      var start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      var raw = u8.subarray(start, start + csize);
      jobs.push(unpack(name, method, raw, out));
      p += 46 + nlen + xlen + clen;
    }
    return Promise.all(jobs).then(function () { return out; });
  }
  function unpack(name, method, raw, out) {
    if (method === 0) { out[name] = raw.slice(); return Promise.resolve(); }
    if (method !== 8) return Promise.reject(new Error('지원하지 않는 압축 방식: ' + name));
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('이 기기에서 양식 압축을 풀 수 없습니다.'));
    var s = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(s).arrayBuffer().then(function (b) { out[name] = new Uint8Array(b); });
  }

  /* 쓰기: var w = DM.zip.writer(); w.add('a/b.jpg', blob) … ; w.blob() → Promise<Blob> */
  function writer() {
    var parts = [], central = [], offset = 0, chain = Promise.resolve();
    var d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    function add(name, data) {
      chain = chain.then(function () { return toU8(data); }).then(function (u8) {
        var nm = enc.encode(name), crc = crc32(u8), size = u8.length;
        var lh = new Uint8Array(30 + nm.length), lv = new DataView(lh.buffer);
        lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(8, 0, true);
        lv.setUint16(10, time, true); lv.setUint16(12, date, true); lv.setUint32(14, crc, true);
        lv.setUint32(18, size, true); lv.setUint32(22, size, true); lv.setUint16(26, nm.length, true); lv.setUint16(28, 0, true);
        lh.set(nm, 30);
        var ch = new Uint8Array(46 + nm.length), cv = new DataView(ch.buffer);
        cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true);
        cv.setUint16(10, 0, true); cv.setUint16(12, time, true); cv.setUint16(14, date, true); cv.setUint32(16, crc, true);
        cv.setUint32(20, size, true); cv.setUint32(24, size, true); cv.setUint16(28, nm.length, true);
        cv.setUint32(42, offset, true); ch.set(nm, 46);
        parts.push(lh, new Blob([u8])); central.push(ch);
        offset += lh.length + size;
      });
      return chain;
    }
    function blob(type) {
      return chain.then(function () {
        var csize = central.reduce(function (s, c) { return s + c.length; }, 0);
        var end = new Uint8Array(22), ev = new DataView(end.buffer);
        ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true);
        ev.setUint32(12, csize, true); ev.setUint32(16, offset, true);
        return new Blob(parts.concat(central, [end]), { type: type || 'application/zip' });
      });
    }
    return { add: add, blob: blob };
  }

  /* 큰 파일(백업) 읽기: 파일 전체를 메모리에 올리지 않고 목록만 읽는다.
     → { 이름: { size, blob(): Promise<Blob> } }  (압축 없음(stored)만 조각으로 바로, deflate 는 풀어서) */
  function readBlob(file) {
    var tail = Math.min(file.size, 65557);
    return file.slice(file.size - tail).arrayBuffer().then(function (tb) {
      var dv = new DataView(tb), e = tb.byteLength - 22;
      while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
      if (e < 0) throw new Error('백업 파일(ZIP)이 아니거나 손상되었습니다.');
      var count = dv.getUint16(e + 10, true), csize = dv.getUint32(e + 12, true), coff = dv.getUint32(e + 16, true);
      return file.slice(coff, coff + csize).arrayBuffer().then(function (cb) { return { cb: cb, count: count }; });
    }).then(function (o) {
      var u8 = new Uint8Array(o.cb), dv = new DataView(o.cb), dec = new TextDecoder('utf-8'), p = 0, out = {};
      for (var i = 0; i < o.count; i++) {
        if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('백업 파일 목록이 손상되었습니다.');
        var method = dv.getUint16(p + 10, true), cs = dv.getUint32(p + 20, true), us = dv.getUint32(p + 24, true),
          nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true),
          off = dv.getUint32(p + 42, true), name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
        out[name] = entry(file, method, off, cs, us, name);
        p += 46 + nlen + xlen + clen;
      }
      return out;
    });
  }
  function entry(file, method, off, cs, us, name) {
    return {
      size: us,
      blob: function () {
        return file.slice(off, off + 30).arrayBuffer().then(function (hb) {
          var hv = new DataView(hb);
          if (hv.getUint32(0, true) !== 0x04034b50) throw new Error('백업 파일이 손상되었습니다: ' + name);
          var start = off + 30 + hv.getUint16(26, true) + hv.getUint16(28, true), raw = file.slice(start, start + cs);
          if (method === 0) return raw;
          var tmp = {};
          return raw.arrayBuffer().then(function (b) { return unpack(name, method, new Uint8Array(b), tmp); }).then(function () { return new Blob([tmp[name]]); });
        });
      },
    };
  }

  DM.zip = { read: read, readBlob: readBlob, writer: writer, crc32: crc32 };
})(window.DM = window.DM || {});
