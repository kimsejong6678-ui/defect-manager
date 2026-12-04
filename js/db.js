/* IndexedDB 래퍼. 트랜잭션이 '완료'된 뒤에야 성공으로 처리하므로 저장 실패(용량 초과 등)가 반드시 reject 로 드러난다. */
(function (DM) {
  'use strict';
  // VER 2: 장비조사 행(equips) 저장소 추가. 기존 데이터는 그대로 두고 없는 저장소만 만든다.
  var NAME = 'defect_manager', VER = 2, dbp = null;
  var PROJECT_STORES = ['defects', 'equips', 'images']; // 프로젝트에 딸린 저장소(프로젝트 삭제 시 함께 삭제)

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var rq = indexedDB.open(NAME, VER);
      rq.onupgradeneeded = function () {
        var db = rq.result, has = function (n) { return db.objectStoreNames.contains(n); };
        if (!has('projects')) db.createObjectStore('projects', { keyPath: 'id' });
        if (!has('defects')) db.createObjectStore('defects', { keyPath: 'id' }).createIndex('byProject', 'projectId');
        if (!has('images')) db.createObjectStore('images', { keyPath: 'id' }).createIndex('byProject', 'projectId');
        if (!has('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        if (!has('equips')) db.createObjectStore('equips', { keyPath: 'id' }).createIndex('byProject', 'projectId');
      };
      rq.onsuccess = function () {
        var db = rq.result;
        // 다른 창(새 버전)이 DB 구조를 올리려 하면 연결을 닫아 업그레이드를 막지 않는다. 다음 호출 때 다시 연다.
        db.onversionchange = function () { db.close(); dbp = null; };
        res(db);
      };
      rq.onerror = function () { dbp = null; rej(rq.error); };
      rq.onblocked = function () { dbp = null; rej(new Error('다른 창에서 데이터베이스를 사용 중입니다.')); };
    });
    return dbp;
  }

  // fn(tx, set): set(v) 로 결과를 지정하면 트랜잭션 완료 후 resolve 값이 된다.
  function run(stores, mode, fn) {
    return open().then(function (db) {
      return new Promise(function (res, rej) {
        var out, tx = db.transaction(stores, mode);
        tx.oncomplete = function () { res(out); };
        tx.onabort = function () { rej(tx.error || new Error('저장이 중단되었습니다.')); };
        try { fn(tx, function (v) { out = v; }); } catch (e) { try { tx.abort(); } catch (_) {} rej(e); }
      });
    });
  }
  function req(r, set, map) { r.onsuccess = function () { set(map ? map(r.result) : r.result); }; }

  DM.db = {
    open: open,
    get: function (s, k) { return run(s, 'readonly', function (tx, set) { req(tx.objectStore(s).get(k), set); }); },
    all: function (s) { return run(s, 'readonly', function (tx, set) { req(tx.objectStore(s).getAll(), set); }); },
    put: function (s, v) { return run(s, 'readwrite', function (tx) { tx.objectStore(s).put(v); }); },
    putMany: function (s, arr) {
      if (!arr.length) return Promise.resolve();
      return run(s, 'readwrite', function (tx) { var os = tx.objectStore(s); arr.forEach(function (v) { os.put(v); }); });
    },
    del: function (s, k) { return run(s, 'readwrite', function (tx) { tx.objectStore(s).delete(k); }); },
    delMany: function (s, keys) {
      if (!keys.length) return Promise.resolve();
      return run(s, 'readwrite', function (tx) { var os = tx.objectStore(s); keys.forEach(function (k) { os.delete(k); }); });
    },
    byProject: function (s, pid) { return run(s, 'readonly', function (tx, set) { req(tx.objectStore(s).index('byProject').getAll(pid), set); }); },
    keysByProject: function (s, pid) { return run(s, 'readonly', function (tx, set) { req(tx.objectStore(s).index('byProject').getAllKeys(pid), set); }); },
    count: function (s, pid) { return run(s, 'readonly', function (tx, set) { req(tx.objectStore(s).index('byProject').count(pid), set); }); },
    // 프로젝트의 결함 행 전체를 한 트랜잭션으로 교체 (실행취소/재시도 저장용)
    replaceDefects: function (pid, arr) { return DM.db.replaceRows('defects', pid, arr); },
    // 프로젝트의 행(결함·장비) 전체를 한 트랜잭션으로 교체. sets: { 저장소: 행 배열 }
    replaceRows: function (s, pid, arr) { var o = {}; o[s] = arr; return DM.db.replaceMany(pid, o); },
    replaceMany: function (pid, sets) {
      var stores = Object.keys(sets);
      return run(stores, 'readwrite', function (tx) {
        stores.forEach(function (s) {
          var os = tx.objectStore(s);
          os.index('byProject').getAllKeys(pid).onsuccess = function (e) {
            e.target.result.forEach(function (k) { os.delete(k); });
            sets[s].forEach(function (v) { os.put(v); });
          };
        });
      });
    },
    deleteProject: function (pid) {
      return run(['projects'].concat(PROJECT_STORES), 'readwrite', function (tx) {
        tx.objectStore('projects').delete(pid);
        PROJECT_STORES.forEach(function (s) {
          var os = tx.objectStore(s);
          os.index('byProject').getAllKeys(pid).onsuccess = function (e) { e.target.result.forEach(function (k) { os.delete(k); }); };
        });
      });
    },
    getMeta: function (key, def) { return DM.db.get('meta', key).then(function (r) { return r ? r.value : def; }); },
    setMeta: function (key, value) { return DM.db.put('meta', { key: key, value: value }); },
  };

  DM.describeError = function (e) {
    var n = e && e.name, m = (e && e.message) || String(e);
    if (n === 'QuotaExceededError' || /quota/i.test(m)) return '저장 공간이 부족합니다. 설정에서 사진 해상도를 낮추거나 불필요한 프로젝트·사진을 정리해 주세요.';
    return m;
  };
})(window.DM = window.DM || {});
