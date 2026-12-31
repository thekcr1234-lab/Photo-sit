/* Local storage for the photo site. Photos, tabs, names, categories and the password
   hash are kept in this browser's IndexedDB. Nothing is sent anywhere.
   Inside Claude, the page uses Claude's own storage and this file does nothing. */
(function () {
  if (window.claude && window.claude.use) return;
  var DB_NAME = 'photo-site', dbp = null, urls = {};

  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      var r = indexedDB.open(DB_NAME, 1);
      r.onupgradeneeded = function () {
        r.result.createObjectStore('docs');
        r.result.createObjectStore('assets', { keyPath: 'id' });
      };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  // Runs one request and resolves with its result once the transaction finishes.
  function run(store, mode, fn) {
    return open().then(function (d) {
      return new Promise(function (res, rej) {
        var t = d.transaction(store, mode), req = fn(t.objectStore(store));
        t.oncomplete = function () { res(req ? req.result : undefined); };
        t.onerror = t.onabort = function () { rej(t.error || new Error('storage error')); };
      });
    });
  }

  var db = {
    doc: function (path) {
      return {
        get: function () {
          return run('docs', 'readonly', function (s) { return s.get(path); }).then(function (v) {
            return { exists: v !== undefined, data: function () { return v; } };
          });
        },
        set: function (v) { return run('docs', 'readwrite', function (s) { return s.put(v, path); }).then(function () {}); },
        delete: function () { return run('docs', 'readwrite', function (s) { return s.delete(path); }).then(function () {}); }
      };
    },
    collection: function (name) {
      var range = IDBKeyRange.bound(name + '/', name + '/\uffff');
      return {
        get: function () {
          return run('docs', 'readonly', function (s) { return s.getAll(range); }).then(function (vals) {
            return { docs: vals.map(function (v) { return { data: function () { return v; } }; }) };
          });
        }
      };
    }
  };

  function uuid() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function urlFor(id, blob) { return urls[id] || (urls[id] = URL.createObjectURL(blob)); }

  var assets = {
    upload: function (blob) {
      var rec = { id: uuid(), blob: blob, contentType: blob.type || 'application/octet-stream', createdAt: new Date().toISOString(), sizeBytes: blob.size };
      return run('assets', 'readwrite', function (s) { return s.put(rec); }).then(function () {
        return { id: rec.id, url: urlFor(rec.id, blob), sizeBytes: rec.sizeBytes, contentType: rec.contentType };
      });
    },
    list: function () {
      return run('assets', 'readonly', function (s) { return s.getAll(); }).then(function (all) {
        return {
          assets: all.map(function (r) {
            return { id: r.id, url: urlFor(r.id, r.blob), contentType: r.contentType, createdAt: r.createdAt, sizeBytes: r.sizeBytes };
          }),
          usage: {}
        };
      });
    },
    delete: function (id) {
      return run('assets', 'readwrite', function (s) { return s.delete(id); }).then(function () {
        if (urls[id]) { URL.revokeObjectURL(urls[id]); delete urls[id]; }
      });
    }
  };

  var ok = !!window.indexedDB;
  window.claude = {
    use: function (name) {
      if (!ok) return Promise.resolve(null);
      return Promise.resolve(name === 'db' ? db : name === 'assets' ? assets : null);
    }
  };
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
})();
