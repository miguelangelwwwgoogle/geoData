/* ==========================================================================
   geoData GPS — Live Multi-User Route Sharing & Tracking Engine
   - Zero-config real-time pub/sub over Secure WebSocket MQTT 3.1.1 (with
     retained messages for instant late-joiner route & position hydration)
     + optional custom Firebase Realtime Database URL fallback.
   - 3 Visibility Modes:
       * 'private' -> secret high-entropy link only (never listed publicly)
       * 'room'    -> shared group room code (multiple users, same or different routes)
       * 'public'  -> listed in live public directory on GitHub Pages live.html & app
   - Shared markers:
       * Viewer ("me") -> directional Arrow (flecha)
       * Other participants -> Person figure (muñequito) with click popup showing
         user identifier from Ajustes + live speed/avg/alt/distance/progress/route.
   ========================================================================== */

(function (global) {
  'use strict';

  const TOPIC_PREFIX = 'geodata_live_v1';
  const DEFAULT_BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];
  const LIVE_WEB_BASE_URL = 'https://miguelangelwwwgoogle.github.io/geoData/live.html';
  const STALE_WARN_MS = 3 * 60 * 1000;
  const STALE_HIDE_MS = 45 * 60 * 1000;
  const PUBLIC_EXPIRE_MS = 60 * 60 * 1000;
  const STORAGE_KEY = 'geodata_live_share_cfg_v1';
  const CLIENT_ID_KEY = 'geodata_live_client_id_v1';

  const PEER_PALETTE = [
    '#e11d48', '#2563eb', '#059669', '#d97706', '#7c3aed',
    '#0891b2', '#db2777', '#65a30d', '#ea580c', '#4f46e5',
    '#0d9488', '#be123c'
  ];

  let mockTransportFactory = null;

  /* ========================================================================
     Utilities
     ======================================================================== */

  function getOrCreateClientId() {
    try {
      const existing = localStorage.getItem(CLIENT_ID_KEY);
      if (existing && /^[a-zA-Z0-9_-]{8,24}$/.test(existing)) return existing;
    } catch (_) {}
    const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let id = 'gd_';
    try {
      const buf = new Uint8Array(12);
      if (global.crypto && global.crypto.getRandomValues) {
        global.crypto.getRandomValues(buf);
        for (let i = 0; i < buf.length; i++) id += chars[buf[i] % chars.length];
      } else {
        for (let i = 0; i < 12; i++) id += chars[Math.floor(Math.random() * chars.length)];
      }
    } catch (_) {
      for (let i = 0; i < 12; i++) id += chars[Math.floor(Math.random() * chars.length)];
    }
    try { localStorage.setItem(CLIENT_ID_KEY, id); } catch (_) {}
    return id;
  }

  function generateRoomCode(mode) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const len = mode === 'private' ? 12 : 6;
    let code = mode === 'private' ? 'P' : '';
    try {
      const buf = new Uint8Array(len);
      if (global.crypto && global.crypto.getRandomValues) {
        global.crypto.getRandomValues(buf);
        for (let i = 0; i < buf.length; i++) code += chars[buf[i] % chars.length];
        return code;
      }
    } catch (_) {}
    for (let i = 0; i < len; i++) code += chars[Math.floor(Math.random() * chars.length)];
    return code;
  }

  function sanitizeRoomCode(raw) {
    const str = String(raw || '').trim();
    if (!str) return '';
    // Allow pasting a full live.html?sala=... URL directly
    try {
      if (str.includes('sala=')) {
        const m = str.match(/[?&#]sala=([^&#\s]+)/i);
        if (m && m[1]) {
          return decodeURIComponent(m[1]).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32).toUpperCase();
        }
      }
    } catch (_) {}
    return str
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 32)
      .toUpperCase();
  }

  function hashColorForId(id) {
    const s = String(id || 'user');
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return PEER_PALETTE[(h >>> 0) % PEER_PALETTE.length];
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatAge(ts) {
    const diffSec = Math.max(0, Math.round((Date.now() - (Number(ts) || 0)) / 1000));
    if (diffSec < 15) return 'ahora';
    if (diffSec < 60) return `hace ${diffSec} s`;
    const mins = Math.round(diffSec / 60);
    if (mins < 60) return `hace ${mins} min`;
    const hrs = Math.round(mins / 60);
    return `hace ${hrs} h`;
  }

  function simplifyPointsForLive(points, maxPts = 240) {
    if (!Array.isArray(points) || !points.length) return [];
    const clean = [];
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      const lat = Array.isArray(p) ? Number(p[0]) : Number(p && p.lat);
      const lon = Array.isArray(p) ? Number(p[1]) : Number(p && (p.lon !== undefined ? p.lon : p.lng));
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
      clean.push([Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5]);
    }
    if (clean.length <= maxPts) return clean;
    const step = (clean.length - 1) / (maxPts - 1);
    const sampled = [];
    for (let i = 0; i < maxPts; i++) {
      sampled.push(clean[Math.min(clean.length - 1, Math.round(i * step))]);
    }
    return sampled;
  }

  function buildShareUrl(roomCode, mode, customFirebaseUrl) {
    const code = sanitizeRoomCode(roomCode);
    const base = (global.location && /^https?:/i.test(global.location.protocol) && global.location.pathname.includes('/geoData'))
      ? `${global.location.origin}/geoData/live.html`
      : LIVE_WEB_BASE_URL;
    const params = new URLSearchParams();
    if (code) params.set('sala', code);
    if (mode && mode !== 'room') params.set('m', mode);
    if (customFirebaseUrl) params.set('fb', customFirebaseUrl);
    const qs = params.toString();
    return qs ? `${base}?${qs}` : base;
  }

  function loadSavedConfig() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            mode: ['private', 'room', 'public'].includes(parsed.mode) ? parsed.mode : 'room',
            roomCode: sanitizeRoomCode(parsed.roomCode || ''),
            shareRouteTrack: parsed.shareRouteTrack !== false,
            shareTrailTrack: parsed.shareTrailTrack !== false,
            intervalSec: Math.max(5, Math.min(60, Number(parsed.intervalSec) || 10)),
            firebaseUrl: String(parsed.firebaseUrl || '').trim().replace(/\/+$/, '')
          };
        }
      }
    } catch (_) {}
    return {
      mode: 'room',
      roomCode: '',
      shareRouteTrack: true,
      shareTrailTrack: true,
      intervalSec: 10,
      firebaseUrl: ''
    };
  }

  function saveConfig(cfg) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        mode: cfg.mode || 'room',
        roomCode: sanitizeRoomCode(cfg.roomCode || ''),
        shareRouteTrack: cfg.shareRouteTrack !== false,
        shareTrailTrack: cfg.shareTrailTrack !== false,
        intervalSec: Math.max(5, Math.min(60, Number(cfg.intervalSec) || 10)),
        firebaseUrl: String(cfg.firebaseUrl || '').trim().replace(/\/+$/, '')
      }));
    } catch (_) {}
  }

  /* ========================================================================
     Shared Leaflet Marker Icons (Arrow for viewer / Person figure for peers)
     ======================================================================== */

  function createSelfArrowIcon(L, headingDeg, color) {
    const h = Number.isFinite(Number(headingDeg)) ? Math.round(Number(headingDeg)) : 0;
    const fill = color || '#2563eb';
    const html = `
      <div class="live-self-arrow-wrap" style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;inset:2px;border-radius:50%;background:${fill};opacity:0.22;border:2px solid ${fill};"></div>
        <svg viewBox="0 0 36 36" width="32" height="32" style="position:relative;z-index:2;transform:rotate(${h}deg);transition:transform 0.25s linear;filter:drop-shadow(0 2px 3px rgba(0,0,0,0.45));">
          <path d="M18 3 L29 30 L18 24 L7 30 Z" fill="${fill}" stroke="#ffffff" stroke-width="2.4" stroke-linejoin="round"/>
        </svg>
      </div>`;
    return L.divIcon({
      className: 'geodata-live-self-icon',
      html,
      iconSize: [36, 36],
      iconAnchor: [18, 18],
      popupAnchor: [0, -18]
    });
  }

  function createPeerPersonIcon(L, userName, color, isStale) {
    const bg = color || '#e11d48';
    const dotColor = isStale ? '#f59e0b' : '#22c55e';
    const safeTitle = escapeHtml(userName || 'Usuario');
    const html = `
      <div class="live-peer-marker-wrap" title="${safeTitle}" style="position:relative;width:34px;height:38px;display:flex;flex-direction:column;align-items:center;">
        <div style="position:relative;width:30px;height:30px;border-radius:50%;background:${bg};border:2.5px solid #ffffff;box-shadow:0 2px 6px rgba(0,0,0,0.45);display:flex;align-items:center;justify-content:center;">
          <svg viewBox="0 0 24 24" width="19" height="19" fill="#ffffff" aria-hidden="true">
            <circle cx="12" cy="5.5" r="2.7"/>
            <path d="M9.5 9.2 C8.3 9.4 7.5 10.4 7.2 11.7 L6.3 15.1 C6.1 15.7 6.6 16.3 7.2 16.3 C7.7 16.3 8.1 16 8.3 15.5 L9.1 12.6 L9.6 12.6 L8.8 20.3 C8.7 21 9.2 21.6 9.9 21.6 C10.5 21.6 11 21.1 11.1 20.5 L11.8 16 L12.2 16 L12.9 20.5 C13 21.1 13.5 21.6 14.1 21.6 C14.8 21.6 15.3 21 15.2 20.3 L14.4 12.6 L14.9 12.6 L15.7 15.5 C15.9 16 16.3 16.3 16.8 16.3 C17.4 16.3 17.9 15.7 17.7 15.1 L16.8 11.7 C16.5 10.4 15.7 9.4 14.5 9.2 Z"/>
          </svg>
          <span style="position:absolute;right:-2px;bottom:-2px;width:9px;height:9px;border-radius:50%;background:${dotColor};border:1.8px solid #ffffff;"></span>
        </div>
        <div style="width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-top:7px solid #ffffff;margin-top:-2px;filter:drop-shadow(0 1px 1px rgba(0,0,0,0.3));"></div>
      </div>`;
    return L.divIcon({
      className: 'geodata-live-peer-icon',
      html,
      iconSize: [34, 38],
      iconAnchor: [17, 36],
      popupAnchor: [0, -34]
    });
  }

  function buildPeerPopupHtml(peer, opts = {}) {
    const name = escapeHtml(peer.name || 'Usuario');
    const ageMs = Date.now() - (Number(peer.updatedAt) || 0);
    const isStale = ageMs > STALE_WARN_MS;
    const statusBadge = isStale
      ? `<span style="color:#d97706;font-weight:700">🟡 ${escapeHtml(formatAge(peer.updatedAt))}</span>`
      : `<span style="color:#16a34a;font-weight:700">🟢 En vivo · ${escapeHtml(formatAge(peer.updatedAt))}</span>`;
    const spd = Number.isFinite(Number(peer.speedKmh)) ? `${Number(peer.speedKmh).toFixed(1)} km/h` : '—';
    const avg = Number.isFinite(Number(peer.avgSpeedKmh)) && Number(peer.avgSpeedKmh) > 0 ? `${Number(peer.avgSpeedKmh).toFixed(1)} km/h` : '—';
    const ele = Number.isFinite(Number(peer.eleM)) ? `${Math.round(Number(peer.eleM))} m` : '—';
    const dist = Number.isFinite(Number(peer.distKm)) && Number(peer.distKm) > 0 ? `${Number(peer.distKm).toFixed(2)} km` : '—';
    const rem = Number.isFinite(Number(peer.remKm)) && Number(peer.remKm) >= 0 ? `${Number(peer.remKm).toFixed(2)} km` : '';
    const prog = Number.isFinite(Number(peer.progressPct)) && Number(peer.progressPct) >= 0 ? `${Math.round(Number(peer.progressPct))}%` : '';
    const routeLine = peer.routeName
      ? `<div style="margin-top:4px;font-size:11px;color:#334155">🥾 <strong>${escapeHtml(peer.routeName)}</strong>${prog ? ` · ${prog}` : ''}</div>`
      : '';
    const followBtn = opts.showFollowBtn !== false
      ? `<button type="button" data-live-follow-peer="${escapeHtml(peer.clientId)}" style="padding:4px 8px;border-radius:6px;border:1px solid #cbd5e1;background:#f8fafc;color:#0f172a;font-size:11px;font-weight:600;cursor:pointer">🎯 Seguir</button>`
      : '';
    const loadRouteBtn = opts.showLoadRouteBtn && Array.isArray(peer.routePts) && peer.routePts.length >= 2
      ? `<button type="button" data-live-load-peer-route="${escapeHtml(peer.clientId)}" style="padding:4px 8px;border-radius:6px;border:1px solid #16a34a;background:#dcfce7;color:#14532d;font-size:11px;font-weight:600;cursor:pointer">📥 Usar su ruta</button>`
      : '';
    return `
      <div style="min-width:190px;max-width:250px;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;line-height:1.35">
        <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px">
          <span style="width:11px;height:11px;border-radius:50%;background:${escapeHtml(peer.color || '#e11d48')};display:inline-block;flex-shrink:0"></span>
          <strong style="font-size:13px">${name}</strong>
        </div>
        <div style="font-size:11px;margin-bottom:5px">${statusBadge}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px;font-size:11px;background:#f1f5f9;padding:5px 6px;border-radius:6px">
          <div><span style="color:#64748b">Vel:</span> <strong>${spd}</strong></div>
          <div><span style="color:#64748b">V.Med:</span> <strong>${avg}</strong></div>
          <div><span style="color:#64748b">Alt:</span> <strong>${ele}</strong></div>
          <div><span style="color:#64748b">Dist:</span> <strong>${dist}</strong></div>
          ${rem ? `<div style="grid-column:1/-1"><span style="color:#64748b">Restante:</span> <strong>${rem}</strong></div>` : ''}
        </div>
        ${routeLine}
        ${(followBtn || loadRouteBtn) ? `<div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">${followBtn}${loadRouteBtn}</div>` : ''}
      </div>`;
  }

  /* ========================================================================
     Minimal Pure-JS MQTT 3.1.1 over WebSocket Client (Zero Dependencies)
     ======================================================================== */

  const textEnc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const textDec = typeof TextDecoder !== 'undefined' ? new TextDecoder() : null;

  function toUtf8Bytes(str) {
    if (textEnc) return textEnc.encode(String(str || ''));
    const s = unescape(encodeURIComponent(String(str || '')));
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  function fromUtf8Bytes(u8) {
    if (textDec) return textDec.decode(u8);
    let s = '';
    for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
    try { return decodeURIComponent(escape(s)); } catch (_) { return s; }
  }

  function encodeMqttString(str) {
    const b = toUtf8Bytes(str);
    const out = new Uint8Array(2 + b.length);
    out[0] = (b.length >> 8) & 0xff;
    out[1] = b.length & 0xff;
    out.set(b, 2);
    return out;
  }

  function encodeVarInt(n) {
    const out = [];
    let x = n;
    do {
      let digit = x % 128;
      x = Math.floor(x / 128);
      if (x > 0) digit |= 0x80;
      out.push(digit);
    } while (x > 0);
    return new Uint8Array(out);
  }

  function concatBytes(arrays) {
    let total = 0;
    for (let i = 0; i < arrays.length; i++) total += arrays[i].length;
    const out = new Uint8Array(total);
    let off = 0;
    for (let i = 0; i < arrays.length; i++) {
      out.set(arrays[i], off);
      off += arrays[i].length;
    }
    return out;
  }

  function buildConnectPacket(clientId, willTopic, willMessage) {
    const proto = new Uint8Array([0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, 0x04]); // MQTT 3.1.1
    const hasWill = Boolean(willTopic);
    const flags = hasWill ? (0x02 | 0x04 | 0x20) : 0x02; // CleanSession (+ WillFlag + WillRetain)
    const keepAlive = new Uint8Array([flags, 0x00, 0x3c]); // 60s
    const cidBytes = encodeMqttString(clientId);
    const parts = [proto, keepAlive, cidBytes];
    if (hasWill) {
      parts.push(encodeMqttString(willTopic));
      parts.push(encodeMqttString(willMessage || ''));
    }
    const body = concatBytes(parts);
    return concatBytes([new Uint8Array([0x10]), encodeVarInt(body.length), body]);
  }

  function buildPublishPacket(topic, payloadStr, retain) {
    const tBytes = encodeMqttString(topic);
    const pBytes = toUtf8Bytes(payloadStr == null ? '' : payloadStr);
    const body = concatBytes([tBytes, pBytes]);
    const headerByte = retain ? 0x31 : 0x30; // QoS 0, optional retain
    return concatBytes([new Uint8Array([headerByte]), encodeVarInt(body.length), body]);
  }

  function buildSubscribePacket(packetId, topicFilter) {
    const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
    const tf = encodeMqttString(topicFilter);
    const qos = new Uint8Array([0x00]);
    const body = concatBytes([pid, tf, qos]);
    return concatBytes([new Uint8Array([0x82]), encodeVarInt(body.length), body]);
  }

  function buildUnsubscribePacket(packetId, topicFilter) {
    const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
    const tf = encodeMqttString(topicFilter);
    const body = concatBytes([pid, tf]);
    return concatBytes([new Uint8Array([0xa2]), encodeVarInt(body.length), body]);
  }

  function createMqttWsTransport({ brokers = DEFAULT_BROKERS, clientId, willTopic, willMessage, onMessage, onStateChange }) {
    let ws = null;
    let connected = false;
    let closed = false;
    let brokerIdx = 0;
    let pingTimer = null;
    let reconnectTimer = null;
    let packetSeq = 1;
    let rxBuf = new Uint8Array(0);
    const activeSubs = new Set();

    function setState(st, detail) {
      if (typeof onStateChange === 'function') {
        try { onStateChange(st, detail); } catch (_) {}
      }
    }

    function sendRaw(bytes) {
      if (ws && ws.readyState === 1) {
        try { ws.send(bytes); return true; } catch (_) {}
      }
      return false;
    }

    function parseIncoming() {
      while (rxBuf.length >= 2) {
        const firstByte = rxBuf[0];
        const pktType = (firstByte >> 4) & 0x0f;
        let multiplier = 1;
        let remLen = 0;
        let pos = 1;
        let encodedByte = 0;
        let hasFullLen = false;
        while (pos < rxBuf.length) {
          encodedByte = rxBuf[pos++];
          remLen += (encodedByte & 0x7f) * multiplier;
          multiplier *= 128;
          if ((encodedByte & 0x80) === 0) {
            hasFullLen = true;
            break;
          }
          if (multiplier > 128 * 128 * 128) break;
        }
        if (!hasFullLen) return;
        const totalLen = pos + remLen;
        if (rxBuf.length < totalLen) return;

        const payload = rxBuf.subarray(pos, totalLen);
        rxBuf = rxBuf.subarray(totalLen);

        if (pktType === 2) { // CONNACK
          if (payload.length >= 2 && payload[1] === 0) {
            connected = true;
            setState('connected', brokers[brokerIdx]);
            // Re-subscribe all active filters
            for (const f of activeSubs) {
              sendRaw(buildSubscribePacket(packetSeq = (packetSeq % 65000) + 1, f));
            }
          } else {
            try { ws && ws.close(); } catch (_) {}
          }
        } else if (pktType === 3) { // PUBLISH
          if (payload.length >= 2) {
            const tLen = (payload[0] << 8) | payload[1];
            let pOff = 2 + tLen;
            if (pOff <= payload.length) {
              const topic = fromUtf8Bytes(payload.subarray(2, pOff));
              const qos = (firstByte >> 1) & 0x03;
              if (qos > 0 && pOff + 2 <= payload.length) {
                const pidHi = payload[pOff];
                const pidLo = payload[pOff + 1];
                pOff += 2;
                if (qos === 1) sendRaw(new Uint8Array([0x40, 0x02, pidHi, pidLo]));
              }
              const msgStr = fromUtf8Bytes(payload.subarray(pOff));
              if (typeof onMessage === 'function') {
                try { onMessage(topic, msgStr); } catch (_) {}
              }
            }
          }
        }
      }
    }

    function connectNow() {
      if (closed) return;
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
      const url = brokers[brokerIdx % brokers.length];
      setState('connecting', url);
      connected = false;
      rxBuf = new Uint8Array(0);

      let connectTimeout = null;
      try {
        ws = new WebSocket(url, ['mqtt']);
        ws.binaryType = 'arraybuffer';
      } catch (err) {
        scheduleReconnect();
        return;
      }

      connectTimeout = setTimeout(() => {
        if (!connected && ws) {
          try { ws.close(); } catch (_) {}
        }
      }, 9000);

      ws.onopen = () => {
        const cid = `${clientId}_${Math.random().toString(36).slice(2, 6)}`.slice(0, 23);
        sendRaw(buildConnectPacket(cid, willTopic, willMessage));
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (connected) sendRaw(new Uint8Array([0xc0, 0x00]));
        }, 35000);
      };

      ws.onmessage = (ev) => {
        if (ev.data instanceof ArrayBuffer) {
          const chunk = new Uint8Array(ev.data);
          rxBuf = rxBuf.length ? concatBytes([rxBuf, chunk]) : chunk;
          parseIncoming();
        } else if (ev.data && typeof ev.data.arrayBuffer === 'function') {
          ev.data.arrayBuffer().then((ab) => {
            const chunk = new Uint8Array(ab);
            rxBuf = rxBuf.length ? concatBytes([rxBuf, chunk]) : chunk;
            parseIncoming();
          }).catch(() => {});
        }
      };

      ws.onerror = () => {};

      ws.onclose = () => {
        if (connectTimeout) clearTimeout(connectTimeout);
        if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
        const wasConn = connected;
        connected = false;
        if (!closed) {
          if (!wasConn) brokerIdx = (brokerIdx + 1) % brokers.length;
          setState('reconnecting', url);
          scheduleReconnect();
        }
      };
    }

    function scheduleReconnect() {
      if (closed || reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connectNow();
      }, 2500);
    }

    connectNow();

    return {
      isConnected: () => connected,
      subscribe(filter) {
        activeSubs.add(filter);
        if (connected) {
          sendRaw(buildSubscribePacket(packetSeq = (packetSeq % 65000) + 1, filter));
        }
      },
      unsubscribe(filter) {
        activeSubs.delete(filter);
        if (connected) {
          sendRaw(buildUnsubscribePacket(packetSeq = (packetSeq % 65000) + 1, filter));
        }
      },
      publish(topic, payloadStr, retain = true) {
        if (!connected) return false;
        return sendRaw(buildPublishPacket(topic, payloadStr, retain));
      },
      close() {
        closed = true;
        if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
        if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
        if (ws) {
          try {
            if (connected) sendRaw(new Uint8Array([0xe0, 0x00]));
            ws.close();
          } catch (_) {}
          ws = null;
        }
        connected = false;
        setState('disconnected', '');
      }
    };
  }

  /* ========================================================================
     Optional Custom Firebase Realtime Database Transport (REST + Poll)
     ======================================================================== */

  function createFirebaseTransport({ baseUrl, onMessage, onStateChange }) {
    const cleanBase = String(baseUrl || '').trim().replace(/\/+$/, '');
    let closed = false;
    let pollTimer = null;
    const subs = new Set();
    const lastSerialized = new Map();

    function notify(st) {
      if (typeof onStateChange === 'function') {
        try { onStateChange(st, cleanBase); } catch (_) {}
      }
    }

    async function pollOnce() {
      if (closed) return;
      for (const filter of subs) {
        const cleanFilter = filter.replace(/\/[#\+]+$/, '');
        try {
          const resp = await fetch(`${cleanBase}/${cleanFilter}.json`, { cache: 'no-store' });
          if (!resp.ok) continue;
          const data = await resp.json();
          if (filter.endsWith('/+')) {
            const entries = (data && typeof data === 'object') ? Object.entries(data) : [];
            const seenKeys = new Set();
            for (const [k, v] of entries) {
              const t = `${cleanFilter}/${k}`;
              seenKeys.add(t);
              const s = v == null ? '' : JSON.stringify(v);
              if (lastSerialized.get(t) !== s) {
                lastSerialized.set(t, s);
                onMessage && onMessage(t, s);
              }
            }
            for (const existingTopic of Array.from(lastSerialized.keys())) {
              if (existingTopic.startsWith(cleanFilter + '/') && !seenKeys.has(existingTopic)) {
                lastSerialized.delete(existingTopic);
                onMessage && onMessage(existingTopic, '');
              }
            }
          } else {
            const s = data == null ? '' : JSON.stringify(data);
            if (lastSerialized.get(cleanFilter) !== s) {
              lastSerialized.set(cleanFilter, s);
              onMessage && onMessage(cleanFilter, s);
            }
          }
        } catch (_) {}
      }
    }

    notify('connected');
    pollTimer = setInterval(pollOnce, 4000);

    return {
      isConnected: () => !closed,
      subscribe(filter) {
        subs.add(filter);
        pollOnce();
      },
      unsubscribe(filter) {
        subs.delete(filter);
      },
      publish(topic, payloadStr) {
        if (closed) return false;
        const url = `${cleanBase}/${topic}.json`;
        if (!payloadStr) {
          fetch(url, { method: 'DELETE' }).catch(() => {});
        } else {
          fetch(url, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: payloadStr
          }).catch(() => {});
        }
        return true;
      },
      close() {
        closed = true;
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        notify('disconnected');
      }
    };
  }

  /* ========================================================================
     High-Level Live Room & Public Directory Session Controller
     ======================================================================== */

  function createLiveSession(options = {}) {
    const clientId = options.clientId || getOrCreateClientId();
    const myColor = options.color || hashColorForId(clientId);
    const firebaseUrl = String(options.firebaseUrl || '').trim().replace(/\/+$/, '');
    const roomCode = sanitizeRoomCode(options.roomCode || '');
    const mode = ['private', 'room', 'public'].includes(options.mode) ? options.mode : 'room';
    const watchPublicDirectory = Boolean(options.watchPublicDirectory);

    const peers = new Map();       // clientId -> peer telemetry object
    const publicRooms = new Map(); // roomCode -> public listing object
    let sharedRoute = null;        // { name, distanceKm, ascentM, activity, points: [[lat,lon],...], updatedAt, hostName }
    let roomMeta = null;
    let state = 'connecting';
    let lastSelfPayload = null;
    let lastPublishedRoute = null;
    let lastPublicListing = null;

    function emitChange(kind, extra) {
      if (typeof options.onUpdate === 'function') {
        try {
          options.onUpdate({
            kind,
            state,
            roomCode,
            mode,
            clientId,
            myColor,
            sharedRoute,
            roomMeta,
            peers: getActivePeers(),
            publicRooms: getActivePublicRooms(),
            ...(extra || {})
          });
        } catch (_) {}
      }
    }

    function getActivePeers() {
      const now = Date.now();
      const out = [];
      for (const [id, p] of peers.entries()) {
        if (!p || !Number.isFinite(Number(p.lat)) || !Number.isFinite(Number(p.lon))) continue;
        if (now - (Number(p.updatedAt) || 0) > STALE_HIDE_MS) continue;
        out.push({ ...p, isSelf: id === clientId, isStale: now - (Number(p.updatedAt) || 0) > STALE_WARN_MS });
      }
      out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      return out;
    }

    function getActivePublicRooms() {
      const now = Date.now();
      const out = [];
      for (const [code, item] of publicRooms.entries()) {
        if (!item || !item.roomCode) continue;
        if (now - (Number(item.updatedAt) || 0) > PUBLIC_EXPIRE_MS) continue;
        out.push(item);
      }
      out.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
      return out;
    }

    function handleTopicMessage(topic, raw) {
      if (!topic || !topic.startsWith(TOPIC_PREFIX + '/')) return;
      const rel = topic.slice(TOPIC_PREFIX.length + 1);
      const parts = rel.split('/');

      if (parts[0] === 'public' && parts[1]) {
        const pCode = sanitizeRoomCode(parts[1]);
        if (!raw) {
          publicRooms.delete(pCode);
          emitChange('public');
          return;
        }
        try {
          const obj = JSON.parse(raw);
          if (obj && obj.roomCode) {
            publicRooms.set(pCode, obj);
            emitChange('public');
          }
        } catch (_) {}
        return;
      }

      if (parts[0] === 'rooms' && parts[1] && sanitizeRoomCode(parts[1]) === roomCode) {
        const kind = parts[2];
        if (kind === 'route') {
          if (!raw) {
            sharedRoute = null;
          } else {
            try {
              const r = JSON.parse(raw);
              if (r && Array.isArray(r.points) && r.points.length >= 2) {
                sharedRoute = r;
              }
            } catch (_) {}
          }
          emitChange('route');
        } else if (kind === 'meta') {
          if (raw) {
            try { roomMeta = JSON.parse(raw); } catch (_) {}
            emitChange('meta');
          }
        } else if (kind === 'users' && parts[3]) {
          const uid = parts[3];
          if (!raw) {
            peers.delete(uid);
            emitChange('peers');
            return;
          }
          try {
            const p = JSON.parse(raw);
            if (p && Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lon))) {
              p.clientId = p.clientId || uid;
              p.color = p.color || hashColorForId(p.clientId);
              peers.set(uid, p);
              emitChange('peers');
            }
          } catch (_) {}
        }
      }
    }

    const userTopic = roomCode ? `${TOPIC_PREFIX}/rooms/${roomCode}/users/${clientId}` : '';
    const routeTopic = roomCode ? `${TOPIC_PREFIX}/rooms/${roomCode}/route` : '';
    const metaTopic = roomCode ? `${TOPIC_PREFIX}/rooms/${roomCode}/meta` : '';
    const publicTopic = roomCode ? `${TOPIC_PREFIX}/public/${roomCode}` : '';

    const transportCfg = {
      clientId,
      willTopic: options.broadcasting ? userTopic : '',
      willMessage: '',
      baseUrl: firebaseUrl,
      onMessage: handleTopicMessage,
      onStateChange: (st, detail) => {
        state = st;
        if (st === 'connected') {
          if (roomCode) {
            transport.subscribe(`${TOPIC_PREFIX}/rooms/${roomCode}/meta`);
            transport.subscribe(`${TOPIC_PREFIX}/rooms/${roomCode}/route`);
            transport.subscribe(`${TOPIC_PREFIX}/rooms/${roomCode}/users/+`);
          }
          if (watchPublicDirectory) {
            transport.subscribe(`${TOPIC_PREFIX}/public/+`);
          }
          // Re-publish current state on reconnect
          if (lastPublishedRoute && routeTopic) {
            transport.publish(routeTopic, JSON.stringify(lastPublishedRoute), true);
          }
          if (lastSelfPayload && userTopic) {
            transport.publish(userTopic, JSON.stringify(lastSelfPayload), true);
          }
          if (lastPublicListing && publicTopic) {
            transport.publish(publicTopic, JSON.stringify(lastPublicListing), true);
          }
        }
        emitChange('state', { detail });
      }
    };

    const transport = mockTransportFactory
      ? mockTransportFactory(transportCfg)
      : (firebaseUrl ? createFirebaseTransport(transportCfg) : createMqttWsTransport(transportCfg));

    // Periodic staleness refresh so UI badges update even if peers stop moving
    const refreshTimer = setInterval(() => {
      if (peers.size > 0 || publicRooms.size > 0) emitChange('tick');
    }, 15000);

    return {
      clientId,
      roomCode,
      mode,
      myColor,
      getState: () => state,
      getSharedRoute: () => sharedRoute,
      getPeers: getActivePeers,
      getPublicRooms: getActivePublicRooms,
      publishSharedRoute(routeObj) {
        if (!roomCode || !routeObj || !Array.isArray(routeObj.points) || routeObj.points.length < 2) return false;
        const pts = simplifyPointsForLive(routeObj.points, 240);
        if (pts.length < 2) return false;
        const payload = {
          name: String(routeObj.name || 'Ruta compartida').slice(0, 80),
          distanceKm: Number(routeObj.distanceKm || 0),
          ascentM: Math.round(Number(routeObj.ascentM || 0)),
          activity: String(routeObj.activity || 'senderismo'),
          hostId: clientId,
          hostName: String(routeObj.hostName || 'Usuario').slice(0, 40),
          points: pts,
          updatedAt: Date.now()
        };
        lastPublishedRoute = payload;
        sharedRoute = payload;
        const metaObj = {
          roomCode,
          mode,
          routeName: payload.name,
          hostName: payload.hostName,
          updatedAt: Date.now()
        };
        roomMeta = metaObj;
        transport.publish(metaTopic, JSON.stringify(metaObj), true);
        return transport.publish(routeTopic, JSON.stringify(payload), true);
      },
      publishTelemetry(data) {
        if (!roomCode || !data || !Number.isFinite(Number(data.lat)) || !Number.isFinite(Number(data.lon))) return false;
        const payload = {
          clientId,
          name: String(data.name || 'Usuario').trim().slice(0, 40) || 'Usuario',
          color: data.color || myColor,
          lat: Math.round(Number(data.lat) * 1e6) / 1e6,
          lon: Math.round(Number(data.lon) * 1e6) / 1e6,
          heading: Number.isFinite(Number(data.heading)) ? Math.round(Number(data.heading)) : 0,
          speedKmh: Number.isFinite(Number(data.speedKmh)) ? Math.round(Number(data.speedKmh) * 10) / 10 : 0,
          avgSpeedKmh: Number.isFinite(Number(data.avgSpeedKmh)) ? Math.round(Number(data.avgSpeedKmh) * 10) / 10 : 0,
          eleM: Number.isFinite(Number(data.eleM)) ? Math.round(Number(data.eleM)) : null,
          distKm: Number.isFinite(Number(data.distKm)) ? Math.round(Number(data.distKm) * 100) / 100 : 0,
          remKm: Number.isFinite(Number(data.remKm)) ? Math.round(Number(data.remKm) * 100) / 100 : null,
          progressPct: Number.isFinite(Number(data.progressPct)) ? Math.round(Number(data.progressPct)) : null,
          routeName: String(data.routeName || '').slice(0, 80),
          routePts: Array.isArray(data.routePts) && data.routePts.length >= 2 ? simplifyPointsForLive(data.routePts, 90) : null,
          trailPts: Array.isArray(data.trailPts) && data.trailPts.length >= 2 ? simplifyPointsForLive(data.trailPts, 180) : null,
          recording: Boolean(data.recording),
          following: Boolean(data.following),
          updatedAt: Date.now()
        };
        lastSelfPayload = payload;
        peers.set(clientId, payload);
        const ok = transport.publish(userTopic, JSON.stringify(payload), true);

        if (mode === 'public' && options.broadcasting) {
          const activeCount = Math.max(1, getActivePeers().length);
          const pubObj = {
            roomCode,
            mode: 'public',
            hostName: payload.name,
            routeName: payload.routeName || (sharedRoute && sharedRoute.name) || 'Salida en vivo',
            lat: payload.lat,
            lon: payload.lon,
            speedKmh: payload.speedKmh,
            participants: activeCount,
            updatedAt: Date.now()
          };
          lastPublicListing = pubObj;
          transport.publish(publicTopic, JSON.stringify(pubObj), true);
        }
        emitChange('self');
        return ok;
      },
      clearPresence() {
        if (userTopic) transport.publish(userTopic, '', true);
        if (mode === 'public' && options.broadcasting && publicTopic) {
          // Only remove public listing if no other active peers remain
          const others = getActivePeers().filter((p) => !p.isSelf && !p.isStale);
          if (others.length === 0) {
            transport.publish(publicTopic, '', true);
          }
        }
        lastSelfPayload = null;
        lastPublicListing = null;
        peers.delete(clientId);
      },
      close({ clearSelf = true } = {}) {
        clearInterval(refreshTimer);
        if (clearSelf && options.broadcasting) {
          try { this.clearPresence(); } catch (_) {}
        }
        transport.close();
      }
    };
  }

  global.GeoDataLiveShare = {
    TOPIC_PREFIX,
    DEFAULT_BROKERS,
    LIVE_WEB_BASE_URL,
    getOrCreateClientId,
    generateRoomCode,
    sanitizeRoomCode,
    hashColorForId,
    simplifyPointsForLive,
    buildShareUrl,
    loadSavedConfig,
    saveConfig,
    createSelfArrowIcon,
    createPeerPersonIcon,
    buildPeerPopupHtml,
    createLiveSession,
    __setMockTransportFactory: (fn) => { mockTransportFactory = fn || null; }
  };
})(window);
