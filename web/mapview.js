/* TCS Quote - small clickable map (OpenStreetMap tiles, no outside library).
   Drag to move, + / - or double-click to zoom, single click/tap calls onClick(lat, lon). */
(function (root) {
  'use strict';
  var TILE = 256, MINZ = 3, MAXZ = 18;
  function scale(z) { return TILE * Math.pow(2, z); }
  function lon2x(lon, z) { return (lon + 180) / 360 * scale(z); }
  function lat2y(lat, z) { var r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * scale(z); }
  function x2lon(x, z) { return x / scale(z) * 360 - 180; }
  function y2lat(y, z) { var n = Math.PI - 2 * Math.PI * y / scale(z); return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); }
  function clampLat(v) { return Math.max(-85, Math.min(85, v)); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  function create(el, o) {
    o = o || {};
    var st = { lat: o.lat, lon: o.lon, z: o.z || 9, a: null, b: null, base: null, line: null };
    el.classList.add('mv');
    el.innerHTML = '<div class="mv-layer"></div><div class="mv-zoom"><button type="button" data-mvz="1" aria-label="Zoom in">+</button><button type="button" data-mvz="-1" aria-label="Zoom out">&minus;</button></div><div class="mv-cap">&copy; OpenStreetMap contributors</div>';
    var layer = el.querySelector('.mv-layer');

    function size() { return { w: el.clientWidth || 600, h: el.clientHeight || 320 }; }
    function toXY(lat, lon, ox, oy) { return [Math.round((lon2x(lon, st.z) - ox) * 10) / 10, Math.round((lat2y(lat, st.z) - oy) * 10) / 10]; }

    function render() {
      var s = size(), cx = lon2x(st.lon, st.z), cy = lat2y(st.lat, st.z), ox = cx - s.w / 2, oy = cy - s.h / 2, n = Math.pow(2, st.z), h = '';
      for (var ty = Math.floor(oy / TILE); ty <= Math.floor((oy + s.h) / TILE); ty++) {
        if (ty < 0 || ty >= n) continue;
        for (var tx = Math.floor(ox / TILE); tx <= Math.floor((ox + s.w) / TILE); tx++) {
          h += '<img alt="" draggable="false" src="https://tile.openstreetmap.org/' + st.z + '/' + (((tx % n) + n) % n) + '/' + ty + '.png" style="left:' + Math.round(tx * TILE - ox) + 'px;top:' + Math.round(ty * TILE - oy) + 'px">';
        }
      }
      var svg = '<svg width="' + s.w + '" height="' + s.h + '" viewBox="0 0 ' + s.w + ' ' + s.h + '">';
      if (st.line && st.line.length > 1) {
        var pts = st.line.map(function (q) { return toXY(q[0], q[1], ox, oy).join(','); }).join(' ');
        svg += '<polyline points="' + pts + '" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/><polyline points="' + pts + '" fill="none" stroke="#1565d8" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>';
      }
      if (st.base) { var B = toXY(st.base.lat, st.base.lon, ox, oy); svg += '<rect x="' + (B[0] - 6) + '" y="' + (B[1] - 6) + '" width="12" height="12" fill="#0b1b33" stroke="#fff" stroke-width="2"/>'; }
      function pin(p, col, t) { var P = toXY(p.lat, p.lon, ox, oy); return '<g class="mv-pin" data-pin="' + t + '" transform="translate(' + P[0] + ',' + P[1] + ')"><path d="M0,0 C-3,-9 -13,-13 -13,-24 A13,13 0 1 1 13,-24 C13,-13 3,-9 0,0Z" fill="' + col + '" stroke="#fff" stroke-width="2.5"/><text y="-19" text-anchor="middle" font-size="13" font-weight="700" fill="#fff" font-family="Arial">' + t + '</text></g>'; }
      if (st.a) svg += pin(st.a, '#17874a', 'A');
      if (st.b) svg += pin(st.b, '#d71920', 'B');
      layer.innerHTML = h + svg + '</svg>';
      layer.style.transform = '';
      if (o.onView) o.onView({ lat: st.lat, lon: st.lon, z: st.z });
    }

    function setZoom(z, atX, atY) {
      z = Math.max(MINZ, Math.min(MAXZ, z)); if (z === st.z) return;
      var s = size();
      if (atX == null) { st.z = z; render(); return; }
      // keep the point under the cursor where it is
      var cx = lon2x(st.lon, st.z), cy = lat2y(st.lat, st.z), px = cx - s.w / 2 + atX, py = cy - s.h / 2 + atY;
      var lat = y2lat(py, st.z), lon = x2lon(px, st.z);
      st.z = z;
      var nx = lon2x(lon, z) - atX + s.w / 2, ny = lat2y(lat, z) - atY + s.h / 2;
      st.lon = x2lon(nx, z); st.lat = clampLat(y2lat(ny, z)); render();
    }

    // ---- pointer handling: drag = move, short tap = click
    var down = null;
    el.addEventListener('pointerdown', function (e) {
      if (e.target.closest('[data-mvz]') || e.button > 0) return;
      down = { x: e.clientX, y: e.clientY, t: Date.now(), moved: false };
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    el.addEventListener('pointermove', function (e) {
      if (!down) return;
      var dx = e.clientX - down.x, dy = e.clientY - down.y;
      if (!down.moved && Math.abs(dx) + Math.abs(dy) > 6) down.moved = true;
      if (down.moved) layer.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    });
    function finish(e, cancel) {
      if (!down) return;
      var d = down; down = null;
      var dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (cancel) { layer.style.transform = ''; return; }
      if (d.moved) {
        var cx = lon2x(st.lon, st.z) - dx, cy = lat2y(st.lat, st.z) - dy;
        st.lon = x2lon(cx, st.z); st.lat = clampLat(y2lat(cy, st.z)); render();
      } else if (Date.now() - d.t < 700 && o.onClick) {
        var r = el.getBoundingClientRect(), s = size();
        var px = lon2x(st.lon, st.z) - s.w / 2 + (e.clientX - r.left), py = lat2y(st.lat, st.z) - s.h / 2 + (e.clientY - r.top);
        o.onClick(Math.round(y2lat(py, st.z) * 1e6) / 1e6, Math.round(x2lon(px, st.z) * 1e6) / 1e6);
      }
    }
    el.addEventListener('pointerup', function (e) { finish(e, false); });
    el.addEventListener('pointercancel', function (e) { finish(e, true); });
    el.addEventListener('dblclick', function (e) {
      if (e.target.closest('[data-mvz]')) return;
      var r = el.getBoundingClientRect(); setZoom(st.z + 1, e.clientX - r.left, e.clientY - r.top);
    });
    el.addEventListener('click', function (e) {
      var b = e.target.closest('[data-mvz]'); if (!b) return;
      e.preventDefault(); setZoom(st.z + Number(b.getAttribute('data-mvz')));
    });

    var api = {
      render: render,
      setView: function (lat, lon, z) { st.lat = clampLat(lat); st.lon = lon; if (z) st.z = Math.max(MINZ, Math.min(MAXZ, z)); render(); },
      getView: function () { return { lat: st.lat, lon: st.lon, z: st.z }; },
      setData: function (d) { st.a = d.a || null; st.b = d.b || null; st.base = d.base || null; st.line = d.line || null; },
      fit: function (pts, maxZ) {
        pts = (pts || []).filter(Boolean); if (!pts.length) return;
        var s = size(), lat0 = 90, lat1 = -90, lon0 = 180, lon1 = -180;
        pts.forEach(function (p) { lat0 = Math.min(lat0, p[0]); lat1 = Math.max(lat1, p[0]); lon0 = Math.min(lon0, p[1]); lon1 = Math.max(lon1, p[1]); });
        var z = maxZ || 16;
        for (; z > MINZ; z--) { if (lon2x(lon1, z) - lon2x(lon0, z) <= s.w - 90 && lat2y(lat0, z) - lat2y(lat1, z) <= s.h - 90) break; }
        st.z = z;
        var cy = (lat2y(lat0, z) + lat2y(lat1, z)) / 2, cx = (lon2x(lon0, z) + lon2x(lon1, z)) / 2;
        st.lat = clampLat(y2lat(cy, z)); st.lon = x2lon(cx, z); render();
      }
    };
    el.__mv = api;
    return api;
  }
  root.TCS = root.TCS || {};
  root.TCS.mapview = { create: create, _math: { lon2x: lon2x, lat2y: lat2y, x2lon: x2lon, y2lat: y2lat } };
})(typeof window !== 'undefined' ? window : globalThis);
