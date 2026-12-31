/* Extension-origin storage. Content scripts do not share this IndexedDB origin. */
'use strict';

var novaStorage = (() => {
  const keys = ['nova_settings', 'nova_profile', 'nova_conversations', 'nova_active_conv_id',
    'nova_saved_items', 'nova_quick_prompts'];
  const database = new Promise((resolve, reject) => {
    const request = indexedDB.open('nova-private', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('values');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('تعذر فتح التخزين المحلي.'));
  });

  async function transact(mode, work) {
    const db = await database;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('values', mode);
      let result;
      try { result = work(tx.objectStore('values')); } catch (err) { tx.abort(); reject(err); return; }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || new Error('فشل التخزين.'));
      tx.onabort = () => reject(tx.error || new Error('أُلغي التخزين.'));
    });
  }

  async function read(names) {
    const result = {};
    await transact('readonly', store => {
      for (const key of names) {
        const request = store.get(key);
        request.onsuccess = () => { if (request.result !== undefined) result[key] = request.result; };
      }
    });
    return result;
  }

  // Copy old values before deleting them. Concurrent extension pages only insert missing keys.
  const ready = (async () => {
    const legacy = await chrome.storage.local.get(keys);
    await transact('readwrite', store => {
      for (const [key, value] of Object.entries(legacy)) {
        const request = store.get(key);
        request.onsuccess = () => { if (request.result === undefined) store.put(value, key); };
      }
    });
    if (Object.keys(legacy).length) await chrome.storage.local.remove(Object.keys(legacy));
  })();

  return {
    async get(names) { await ready; return read(names); },
    async set(values) {
      await ready;
      await transact('readwrite', store => {
        for (const [key, value] of Object.entries(values)) {
          if (!keys.includes(key)) throw new Error('مفتاح تخزين غير معروف.');
          store.put(value, key);
        }
      });
    }
  };
})();
