// HPSメニュー計算アプリ用サービスワーカー：オフラインでも開けるようキャッシュする
const CACHE = 'hps-v10';
const FILES = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== 'hps-reminder-data'; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  // キャッシュ優先＋裏で更新（オフラインでも起動でき、オンライン時は次回に最新化）
  e.respondWith(caches.match(e.request).then(function (r) {
    var net = fetch(e.request).then(function (res) {
      if (res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); });
      }
      return res;
    }).catch(function () { return r; });
    return r || net;
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) {
      if ('focus' in list[i]) return list[i].focus();
    }
    return clients.openWindow('index.html');
  }));
});
// Periodic Background Sync（対応ブラウザのみ）：予定日の指定時刻を過ぎていれば通知する。
// 実行間隔はブラウザ任せのため、指定時刻ちょうどの通知は保証されない。
self.addEventListener('periodicsync', function (e) {
  if (e.tag !== 'hps-reminder') return;
  e.waitUntil(caches.open('hps-reminder-data').then(function (c) { return c.match('reminder.json'); }).then(function (r) {
    if (!r) return;
    return r.json().then(function (data) {
      if (!data.enabled) return;
      var now = new Date();
      var today = now.getFullYear() + '-' + ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2);
      var hhmm = ('0' + now.getHours()).slice(-2) + ':' + ('0' + now.getMinutes()).slice(-2);
      if (hhmm < data.time) return;
      // 種目ごとに保管されるため、今日の未完了セッションをまとめて1回通知する
      var todays = [];
      for (var i = 0; i < data.sessions.length; i++) {
        var s = data.sessions[i];
        var done = (s.done !== undefined) ? s.done : (data.done && data.done[i]);
        if (s.date === today && !done) todays.push(s);
      }
      if (todays.length) {
        var key = todays.map(function (s) { return s.key || (today + '#' + data.sessions.indexOf(s)); }).join('|');
        if (data.lastNotified !== key) {
          var body = todays.map(function (s) { return s.text; }).join(' / ');
          return self.registration.showNotification('今日はトレーニングの日', { body: body, icon: 'icon-192.png', tag: 'hps-reminder' });
        }
      }
    });
  }).catch(function () {}));
});
