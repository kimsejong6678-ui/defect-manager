/* pdf.js 보완 코드: pdf.js 6.x 가 쓰는 최신 자바스크립트 기능이 없는 브라우저(아이폰 사파리 등)에 채워 넣음.
   이미 있는 기능은 건드리지 않음. 화면(pdf.min.mjs)과 워커(pdf.worker.compat.mjs) 양쪽에서 먼저 읽음. */
(function (G) {
  'use strict';
  function def(o, name, fn) {
    if (o && typeof o[name] !== 'function') Object.defineProperty(o, name, { value: fn, writable: true, configurable: true, enumerable: false });
  }

  // Map·WeakMap getOrInsert / getOrInsertComputed
  [G.Map, G.WeakMap].forEach(function (C) {
    if (!C) return;
    def(C.prototype, 'getOrInsert', function (k, v) { if (!this.has(k)) this.set(k, v); return this.get(k); });
    def(C.prototype, 'getOrInsertComputed', function (k, f) { if (!this.has(k)) this.set(k, f(k)); return this.get(k); });
  });

  // Promise.try / withResolvers
  def(Promise, 'try', function (f) { var a = Array.prototype.slice.call(arguments, 1); return new this(function (res) { res(f.apply(undefined, a)); }); });
  def(Promise, 'withResolvers', function () { var r = {}; r.promise = new this(function (a, b) { r.resolve = a; r.reject = b; }); return r; });

  // Math.sumPrecise (pdf.js 는 정수 크기 합에만 씀)
  def(Math, 'sumPrecise', function (it) { var s = 0; for (var x of it) s += x; return s; });

  // Array.at / findLast / findLastIndex (오래된 사파리)
  [Array.prototype, G.Int8Array && Object.getPrototypeOf(Int8Array.prototype)].forEach(function (P) {
    if (!P) return;
    def(P, 'at', function (i) { i = Math.trunc(i) || 0; if (i < 0) i += this.length; return i < 0 || i >= this.length ? undefined : this[i]; });
    def(P, 'findLast', function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return this[i]; });
    def(P, 'findLastIndex', function (f, t) { for (var i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return i; return -1; });
  });

  // ArrayBuffer.transfer / transferToFixedLength (복사로 대신함)
  function xfer(n) {
    n = n === undefined ? this.byteLength : n;
    var out = new ArrayBuffer(n);
    new Uint8Array(out).set(new Uint8Array(this, 0, Math.min(n, this.byteLength)));
    return out;
  }
  def(ArrayBuffer.prototype, 'transfer', xfer);
  def(ArrayBuffer.prototype, 'transferToFixedLength', xfer);

  // Uint8Array base64 / hex
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  def(Uint8Array.prototype, 'toBase64', function (o) {
    var s = '', i, n = this.length;
    for (i = 0; i + 2 < n; i += 3) { var v = (this[i] << 16) | (this[i + 1] << 8) | this[i + 2]; s += B64[v >> 18 & 63] + B64[v >> 12 & 63] + B64[v >> 6 & 63] + B64[v & 63]; }
    if (n - i === 1) { var a = this[i] << 16; s += B64[a >> 18 & 63] + B64[a >> 12 & 63] + '=='; }
    else if (n - i === 2) { var b = (this[i] << 16) | (this[i + 1] << 8); s += B64[b >> 18 & 63] + B64[b >> 12 & 63] + B64[b >> 6 & 63] + '='; }
    if (o && o.alphabet === 'base64url') s = s.replace(/\+/g, '-').replace(/\//g, '_');
    if (o && o.omitPadding) s = s.replace(/=+$/, '');
    return s;
  });
  def(Uint8Array, 'fromBase64', function (str) {
    str = String(str).replace(/[\s=]/g, '').replace(/-/g, '+').replace(/_/g, '/');
    var out = new Uint8Array(Math.floor(str.length * 3 / 4)), j = 0, acc = 0, bits = 0;
    for (var i = 0; i < str.length; i++) {
      var c = B64.indexOf(str[i]); if (c < 0) throw new SyntaxError('잘못된 base64');
      acc = (acc << 6) | c; bits += 6;
      if (bits >= 8) { bits -= 8; out[j++] = (acc >> bits) & 255; }
    }
    return out.subarray(0, j);
  });
  def(Uint8Array.prototype, 'toHex', function () { var s = ''; for (var i = 0; i < this.length; i++) s += (this[i] < 16 ? '0' : '') + this[i].toString(16); return s; });
  def(Uint8Array, 'fromHex', function (str) { var out = new Uint8Array(str.length >> 1); for (var i = 0; i < out.length; i++) out[i] = parseInt(str.substr(i * 2, 2), 16); return out; });

  // Response.bytes / Blob.bytes
  if (G.Response) def(Response.prototype, 'bytes', function () { return this.arrayBuffer().then(function (b) { return new Uint8Array(b); }); });
  if (G.Blob) def(Blob.prototype, 'bytes', function () { return this.arrayBuffer().then(function (b) { return new Uint8Array(b); }); });

  // Iterator 전역 + 도우미(map·filter·toArray …)
  var IP = Object.getPrototypeOf(Object.getPrototypeOf([][Symbol.iterator]()));
  if (typeof G.Iterator === 'undefined') {
    var It = function Iterator() {};
    It.prototype = IP;
    Object.defineProperty(G, 'Iterator', { value: It, writable: true, configurable: true });
  }
  function mk(next) { var o = Object.create(IP); o.next = next; o.return = function () { return { done: true, value: undefined }; }; return o; }
  def(IP, 'map', function (f) { var it = this, i = 0; return mk(function () { var r = it.next(); return r.done ? r : { done: false, value: f(r.value, i++) }; }); });
  def(IP, 'filter', function (f) { var it = this, i = 0; return mk(function () { for (;;) { var r = it.next(); if (r.done || f(r.value, i++)) return r; } }); });
  def(IP, 'take', function (n) { var it = this, k = 0; return mk(function () { if (k++ >= n) { if (it.return) it.return(); return { done: true, value: undefined }; } return it.next(); }); });
  def(IP, 'drop', function (n) { var it = this, k = 0; return mk(function () { while (k < n) { k++; if (it.next().done) return { done: true, value: undefined }; } return it.next(); }); });
  def(IP, 'flatMap', function (f) {
    var it = this, inner = null, i = 0;
    return mk(function () { for (;;) { if (inner) { var x = inner.next(); if (!x.done) return x; inner = null; } var r = it.next(); if (r.done) return r; inner = f(r.value, i++)[Symbol.iterator](); } });
  });
  def(IP, 'toArray', function () { var a = []; for (var r = this.next(); !r.done; r = this.next()) a.push(r.value); return a; });
  def(IP, 'forEach', function (f) { var i = 0; for (var r = this.next(); !r.done; r = this.next()) f(r.value, i++); });
  def(IP, 'reduce', function (f, acc) { var i = 0, r; if (arguments.length < 2) { r = this.next(); if (r.done) throw new TypeError('빈 반복자'); acc = r.value; i = 1; } for (r = this.next(); !r.done; r = this.next()) acc = f(acc, r.value, i++); return acc; });
  def(IP, 'some', function (f) { var i = 0; for (var r = this.next(); !r.done; r = this.next()) if (f(r.value, i++)) { if (this.return) this.return(); return true; } return false; });
  def(IP, 'every', function (f) { var i = 0; for (var r = this.next(); !r.done; r = this.next()) if (!f(r.value, i++)) { if (this.return) this.return(); return false; } return true; });
  def(IP, 'find', function (f) { var i = 0; for (var r = this.next(); !r.done; r = this.next()) if (f(r.value, i++)) { if (this.return) this.return(); return r.value; } });
})(typeof globalThis !== 'undefined' ? globalThis : self);
