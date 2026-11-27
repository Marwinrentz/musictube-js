// MusicTube: bei Musikvideos das Video stumm zeigen und den Ton aus Apple Music
// spielen. Läuft im YouTube-TV-Webapp (Cobalt), spricht mit der nativen Bridge.
(function () {
  if (window.__musictube) return;
  window.__musictube = true;

  var B = 'http://127.0.0.1:47800';
  var MAX_LEN_DIFF = 6;   // Sekunden: Video- und Songlänge dürfen so weit abweichen
  var DRIFT = 0.6;        // Sekunden: ab hier wird Apple Music nachgezogen
  var DEBUG = true;      // Diagnose-Build: jeden Schritt am TV anzeigen
  var log = function () {
    var a = [].slice.call(arguments);
    try { console.log.apply(console, ['[MusicTube]'].concat(a)); } catch (e) {}
    if (DEBUG) toast('MT: ' + a.map(function (x) { try { return typeof x === 'string' ? x : JSON.stringify(x); } catch (e) { return String(x); } }).join(' ').slice(0, 200));
  };

  function api(p) {
    return fetch(B + p).then(function (r) { return r.json(); });
  }

  // ------------------------------------------------------------------ UI
  var toastEl = null, toastTimer = 0;
  function toast(msg) {
    var root = document.body || document.documentElement;
    if (!root) { setTimeout(function () { toast(msg); }, 500); return; }
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;left:40px;top:40px;z-index:2147483647;padding:16px 24px;' +
        'background:#c00000;color:#fff;font-size:30px;width:900px';
      root.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.style.display = 'none'; }, 30000);
  }

  // ------------------------------------------------------------------ YouTube
  function currentVideoId() {
    var m = (location.hash + location.search).match(/[?&]v=([\w-]{11})/);
    return m ? m[1] : null;
  }
  function videoEl() { return document.querySelector('video'); }

  // 1) Daten direkt aus dem TV-Player, 2) Fallback Innertube.
  function pageMeta(vid) {
    var p = document.querySelector('.html5-video-player') || document.getElementById('movie_player');
    var d = p && p.getVideoData && p.getVideoData();
    var v = videoEl();
    if (!d || d.video_id !== vid || !d.title) return null;
    return { title: d.title, author: d.author || '', len: Math.round((p.getDuration && p.getDuration()) || (v && v.duration) || 0),
      category: '', isLive: !!d.isLive, src: 'player' };
  }
  function ytMeta(vid) {
    var pm = pageMeta(vid);
    if (pm && pm.len) return Promise.resolve(pm);
    return innerMeta(vid).catch(function (e) {
      log('innertube fehlgeschlagen', e && e.message);
      var pm2 = pageMeta(vid);
      if (pm2) return pm2;
      throw e;
    });
  }
  function innerMeta(vid) {
    return fetch('/youtubei/v1/player?prettyPrint=false', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ videoId: vid, context: { client: { clientName: 'WEB', clientVersion: '2.20250312.04.00', hl: 'de', gl: 'DE' } } })
    }).then(function (r) { return r.json(); }).then(function (j) {
      var d = j.videoDetails || {}, mf = (j.microformat && j.microformat.playerMicroformatRenderer) || {};
      return {
        title: d.title || '', author: d.author || '', len: +d.lengthSeconds || 0,
        category: mf.category || '', isLive: !!d.isLive, src: 'innertube'
      };
    });
  }

  // Grober Vorfilter; der strenge Apple-Music-Abgleich (Titel, Künstler, Länge) entscheidet.
  function isMusic(m) {
    if (m.len > 900) return false;
    if (!m.category) return true; // ohne Kategorie entscheidet der Apple-Music-Abgleich
    return m.category === 'Music' || /\s-\sTopic$/.test(m.author) || /VEVO$/i.test(m.author) ||
      /(official|music|lyric|musik)[^)\]]*(video|audio|visuali[sz]er)|lyrics|\s[-–—]\s/i.test(m.title);
  }

  // ------------------------------------------------------------------ matching
  var JUNK = /\s*[\(\[][^\)\]]*(official|video|audio|lyric|visuali[sz]er|hd|4k|hq|remaster|m\/?v|clip|musikvideo|live performance)[^\)\]]*[\)\]]/ig;
  function norm(s) {
    return (s || '').toLowerCase()
      .replace(/[\(\[].*?[\)\]]/g, ' ')
      .replace(/\b(feat|ft|featuring|with)\.?\b.*$/, ' ')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/&/g, ' and ').replace(/[^a-z0-9äöüß]+/g, ' ').trim();
  }
  function parseTitle(m) {
    var t = m.title.replace(JUNK, '').replace(/\s*[|｜].*$/, '').replace(/["“”]/g, '').trim();
    var channel = m.author.replace(/\s-\sTopic$/, '').replace(/VEVO$/i, '').trim();
    var parts = t.split(/\s+[-–—]\s+/);
    if (parts.length >= 2) return { artist: parts[0], title: parts.slice(1).join(' '), channel: channel };
    return { artist: channel, title: t, channel: channel };
  }
  var VARIANTS = [/\blive\b/, /remix|\bmix\b/, /acoustic|akustik|unplugged/, /sped ?up|slowed|nightcore/,
    /instrumental|karaoke/, /wedding|version|edit\b/, /cover/];
  function contains(a, b) { a = norm(a); b = norm(b); return !!a && !!b && (a.indexOf(b) >= 0 || b.indexOf(a) >= 0); }

  function itunes(term) {
    var url = 'https://itunes.apple.com/search?entity=song&limit=25&country=de&term=' + encodeURIComponent(term);
    return api('/fetch?url=' + encodeURIComponent(url)).then(function (j) { return j.results || []; }).catch(function () { return []; });
  }
  // Mehrere Suchen, lockerer Abgleich: Titel muss passen, Künstler gibt Bonus.
  function findSong(meta) {
    var p = parseTitle(meta);
    var terms = [p.artist + ' ' + p.title, p.title + ' ' + p.channel, p.title];
    var seen = {}, best = null, bestScore = -1e9;
    function rate(list) {
      list.forEach(function (r) {
        if (seen[r.trackId]) return; seen[r.trackId] = 1;
        if (!contains(r.trackName, p.title)) return;
        var tr = r.trackName.toLowerCase(), vt = meta.title.toLowerCase();
        for (var i = 0; i < VARIANTS.length; i++) if (VARIANTS[i].test(tr) !== VARIANTS[i].test(vt)) return;
        var art = contains(r.artistName, p.artist) || contains(r.artistName, p.channel) ||
          contains(meta.title, r.artistName);
        var diff = Math.abs(r.trackTimeMillis / 1000 - meta.len);
        var score = (art ? 1000 : 0) + (norm(r.trackName) === norm(p.title) ? 200 : 0) - Math.min(diff, 300);
        if (score > bestScore) { bestScore = score; best = r; best._art = art; }
      });
    }
    var i = 0;
    function next() {
      if (i >= terms.length || (best && best._art)) return Promise.resolve();
      return itunes(terms[i++]).then(rate).then(next);
    }
    return next().then(function () {
      if (!best) return null;
      best._diff = Math.abs(best.trackTimeMillis / 1000 - meta.len);
      if (!best._art && (norm(best.trackName) !== norm(p.title) || best._diff > 15)) return null;
      best._diff = Math.abs(best.trackTimeMillis / 1000 - meta.len);
      return best;
    });
  }

  // ------------------------------------------------------------------ session
  var S = null;        // aktive Apple-Music-Session {vid, id, offset}
  var lastVid = null, checking = null, savedVolume = 1, syncing = false;

  function mute(v, on) {
    if (!v) return;
    if (on) { if (v.volume > 0) savedVolume = v.volume; v.muted = true; v.volume = 0; }
    else { v.muted = false; v.volume = savedVolume || 1; }
  }

  function stopSession(reason) {
    if (!S) return;
    log('stop', reason);
    S = null;
    mute(videoEl(), false);
    api('/stop').catch(function () {});
  }

  function startSession(vid, song) {
    var v = videoEl();
    S = { vid: vid, id: String(song.trackId), offset: 0, loose: !!song._loose };
    mute(v, true);
    var t = (v && !S.loose) ? Math.max(0, v.currentTime - S.offset) : 0;
    S.lastPlay = Date.now();
    api('/play?id=' + S.id + '&t=' + t.toFixed(2)).catch(function () {});
    toast('🎵 Apple Music: ' + song.artistName + ' – ' + song.trackName + (S.loose ? ' (Videofassung, ohne Sync)' : ''));
    log('start', S, song.trackName);
  }

  function onVideo(vid) {
    stopSession('video changed');
    if (localStorage.getItem('musictube_off') === '1') return;
    var token = checking = {};
    ytMeta(vid).then(function (meta) {
      if (checking !== token) return;
      log('meta', meta);
      if (!isMusic(meta) || !meta.len || meta.isLive) { log('keine Musik / live – YouTube-Ton'); return null; }
      return findSong(meta).then(function (song) {
        if (checking !== token) return;
        if (!song) { toast('Kein Apple-Music-Treffer – YouTube-Ton'); return; }
        song._loose = song._diff > MAX_LEN_DIFF; // Musikvideo mit Intro/Outro: trotzdem spielen, nur grob mitlaufen
        return api('/status').then(function (st) {
          if (checking !== token) return;
          if (st.auth !== 3) { api('/auth'); toast('Bitte Zugriff auf Apple Music erlauben'); return; }
          startSession(vid, song);
        });
      });
    }).catch(function (e) { log('Fehler', e && e.message); });
  }

  // Höchstens alle 10 s neu laden, sonst unterbricht jede Anfrage die vorige.
  function playOnce(st, t) {
    if (st.id === S.id) { api('/resume'); return; }
    var now = Date.now();
    if (S.lastPlay && now - S.lastPlay < 10000) return;
    S.lastPlay = now;
    api('/play?id=' + S.id + '&t=' + Math.max(0, t).toFixed(2));
  }
  // Wiedergabe von Apple Music am Video ausrichten.
  function sync() {
    var v = videoEl();
    if (!S || !v || syncing) return;
    if (!v.muted && v.volume > 0) mute(v, true);
    syncing = true;
    api('/status').then(function (st) {
      if (!S) return;
      var k = st.state + '|' + st.id + '|' + (v.paused ? 'P' : 'L') + '|' + (st.id === S.id);
      if (k !== S.lastK) { S.lastK = k; var m0 = 'MT AM-Status ' + st.state + ', id ' + (st.id || 'leer') + (st.id === S.id ? ' (passt)' : ' (FREMD)'); api('/diag').then(function (d) { toast(m0 + ' | ' + d.diag); }).catch(function () { toast(m0); }); }
      if (S.loose) {
        if (v.paused || v.ended) { if (st.state === 1) api('/pause'); }
        else if (st.state !== 1) playOnce(st, 0);
        return;
      }
      var want = v.currentTime - S.offset;
      // state: 1 playing, 2 paused, 0 stopped
      if (v.paused || v.ended) { if (st.state === 1) api('/pause'); return; }
      if (want < 0) { if (st.state === 1) api('/pause'); return; }
      if (st.state !== 1) { playOnce(st, want); return; }
      if (Math.abs(st.time - want) > DRIFT) api('/seek?t=' + (want + 0.15).toFixed(2));
    }).catch(function () {}).then(function () { syncing = false; });
  }

  function tick() {
    var vid = currentVideoId();
    if (vid !== lastVid) {
      lastVid = vid;
      log('Video', vid);
      if (vid) onVideo(vid); else { checking = null; stopSession('left player'); }
    }
    var v = videoEl();
    if (S && v && v.ended) stopSession('ended');
    sync();
  }

  // Sofort reagieren bei Pause/Seek.
  document.addEventListener('pause', function () { if (S) api('/pause'); }, true);
  document.addEventListener('play', function () { setTimeout(sync, 50); }, true);
  document.addEventListener('seeked', function () { if (S && !S.loose) setTimeout(sync, 50); }, true);

  // Ein/Aus: Farbtaste Rot oder 5x schnell "hoch" im Player.
  var ups = [];
  document.addEventListener('keydown', function (e) {
    var k = e.keyCode;
    var now = Date.now();
    if (k === 38) { ups = ups.filter(function (t) { return now - t < 1500; }); ups.push(now); }
    if (k === 403 || ups.length >= 5) {
      ups = [];
      var off = localStorage.getItem('musictube_off') === '1';
      localStorage.setItem('musictube_off', off ? '0' : '1');
      toast(off ? '🎵 MusicTube an' : 'MusicTube aus – YouTube-Ton');
      lastVid = null; // neu bewerten
      if (!off) stopSession('disabled');
    }
  }, true);

  var diag = [];
  function dshow() { toast(diag.join(' | ')); if (toastEl) toastEl.style.fontSize = '22px'; }
  function dadd(t) { diag.push(t); dshow(); }
  document.addEventListener('securitypolicyviolation', function (e) {
    dadd('CSP blockt ' + e.blockedURI + ' (' + (e.violatedDirective || e.effectiveDirective) + ')');
  });
  function probe(name, url) {
    var t0 = Date.now();
    try {
      var x = new XMLHttpRequest();
      x.timeout = 4000;
      x.onload = function () { dadd(name + ': OK ' + x.status); };
      x.onerror = function () { dadd(name + ': Fehler nach ' + (Date.now() - t0) + 'ms'); };
      x.ontimeout = function () { dadd(name + ': Timeout'); };
      x.open('GET', url); x.send();
    } catch (e) { dadd(name + ': Ausnahme ' + e); }
  }
  dadd('MT v14 geladen');
  probe('A 127', 'http://127.0.0.1:47800/ping');
  probe('B localhost', 'http://localhost:47800/ping');
  probe('C sponsor', 'https://sponsor.ajay.app/api/status');
  setTimeout(function () {
    api('/ping').then(function () {
      B = B; dadd('BEREIT');
      setInterval(tick, 1000);
    }).catch(function () {
      B = 'http://localhost:47800';
      api('/ping').then(function () { dadd('BEREIT (localhost)'); setInterval(tick, 1000); }).catch(function () {});
    });
  }, 4500);
})();
