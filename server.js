/**
 * server.js
 * Express backend for the Free-Living AR Ad.
 *
 * Responsibilities:
 *   1. Serve the static front-end files (index.html, assets/, js/).
 *   2. Proxy POST /api/generate  → D-ID  POST /talks
 *   3. Proxy GET  /api/status/:id → D-ID  GET  /talks/:id
 *
 * The D-ID API key NEVER leaves this file, so it is safe from client exposure.
 *
 * Start: node server.js
 * Env  : copy .env.example → .env and fill in your values.
 */

'use strict';

const express  = require('express');
const cors     = require('cors');
const path     = require('path');
const https    = require('https');
require('dotenv').config();

// ─── Config ──────────────────────────────────────────────────────────────────

const PORT             = process.env.PORT            || 3000;
const DID_API_KEY      = process.env.DID_API_KEY;          // Required
const DID_API_URL      = 'https://api.d-id.com';

/**
 * URL of the presenter image D-ID will animate.
 * You can:
 *   a) Use one of D-ID's built-in presenters (default below).
 *   b) Upload your own photo to D-ID's /images endpoint and use that URL.
 *   c) Point to any publicly reachable portrait photo (HTTPS).
 */
const PRESENTER_IMAGE_URL =
  process.env.PRESENTER_IMAGE_URL ||
  'https://create-images-results.d-id.com/DefaultPresenters/Noelle_f/image.jpeg';

/**
 * Microsoft Azure Neural Voice for the TTS.
 * Full list: https://docs.microsoft.com/azure/cognitive-services/speech-service/language-support
 */
const TTS_VOICE = process.env.TTS_VOICE || 'en-US-JennyNeural';

// ─── Validate required env vars ───────────────────────────────────────────────

if (!DID_API_KEY) {
  console.error(
    '\n[server] ❌  DID_API_KEY is not set.\n' +
    '         Create a .env file from .env.example and add your D-ID API key.\n'
  );
  // Don't crash on startup so the static AR demo still loads;
  // API routes will return a friendly 503 instead.
}

// ─── Express setup ────────────────────────────────────────────────────────────

const app = express();

app.use(cors());
app.use(express.json({ limit: '16kb' }));

// Serve everything in the project root as static files
app.use(express.static(path.join(__dirname)));

// ─── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Lightweight fetch wrapper that uses Node's built-in https module
 * so we don't need the `node-fetch` package on older Node versions.
 * Falls back to the global fetch() that ships with Node 18+.
 */
function apiFetch(url, options = {}) {
  // Node 18+ ships a global fetch; use it when available.
  if (typeof globalThis.fetch === 'function') {
    return globalThis.fetch(url, options);
  }

  // Fallback: manual HTTPS request for Node <18
  return new Promise((resolve, reject) => {
    const parsed  = new URL(url);
    const bodyStr = options.body ? options.body.toString() : '';

    const req = https.request(
      {
        hostname: parsed.hostname,
        path:     parsed.pathname + parsed.search,
        method:   options.method || 'GET',
        headers:  {
          'Content-Length': Buffer.byteLength(bodyStr),
          ...options.headers
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end',  () => {
          // Mimic the fetch Response interface minimally
          resolve({
            ok:     res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            json:   () => Promise.resolve(JSON.parse(raw)),
            text:   () => Promise.resolve(raw)
          });
        });
      }
    );

    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

/**
 * Build the Authorization header value expected by D-ID.
 * D-ID uses HTTP Basic auth where the API key IS the full
 * base-64-encoded "username:password" string it provides you.
 */
function didAuthHeader() {
  // D-ID gives you a key that is already base64(email:key).
  // If yours looks like raw text, encode it; if it already
  // contains a colon it needs encoding first.
  const key = DID_API_KEY || '';
  // Detect if the key is already base64 (no raw colon visible)
  const isEncoded = !key.includes(':');
  return isEncoded ? `Basic ${key}` : `Basic ${Buffer.from(key).toString('base64')}`;
}

/** Central error responder */
function sendError(res, status, message, detail = '') {
  console.error(`[server] ❌  ${message}`, detail);
  return res.status(status).json({ error: message });
}

// ─── Middleware: check API key exists before hitting D-ID routes ──────────────

function requireApiKey(req, res, next) {
  if (!DID_API_KEY) {
    return sendError(res, 503,
      'D-ID API key is not configured on the server. ' +
      'Add DID_API_KEY to your .env file.'
    );
  }
  next();
}

// ─── Route: POST /api/generate ────────────────────────────────────────────────
/**
 * Creates a new D-ID "talk" (a lip-synced talking-head video).
 *
 * Request body (JSON):
 *   {
 *     text: string          — what the presenter should say (required)
 *     voice?: string        — override TTS_VOICE for this request
 *     presenterUrl?: string — override the presenter image URL
 *   }
 *
 * Success response (JSON):
 *   { id: string, status: string }
 *
 * The client should then poll GET /api/status/:id until status === "done".
 */
app.post('/api/generate', requireApiKey, async (req, res) => {
  const {
    text,
    voice        = TTS_VOICE,
    presenterUrl = PRESENTER_IMAGE_URL
  } = req.body;

  if (!text || typeof text !== 'string' || text.trim().length === 0) {
    return sendError(res, 400, 'Request body must include a non-empty "text" field.');
  }

  if (text.length > 1500) {
    return sendError(res, 400, 'Text must be 1 500 characters or fewer.');
  }

  const payload = {
    source_url: presenterUrl,
    script: {
      type:      'text',
      subtitles: false,
      provider: {
        type:     'microsoft',
        voice_id: voice
      },
      input: text.trim()
    },
    config: {
      fluent:    true,   // smoother lip-sync transitions
      pad_audio: 0.0     // no silence padding
    }
  };

  console.log(`[server] ▶  Creating D-ID talk — voice: ${voice}, chars: ${text.length}`);

  try {
    const didRes = await apiFetch(`${DID_API_URL}/talks`, {
      method:  'POST',
      headers: {
        'Authorization': didAuthHeader(),
        'Content-Type':  'application/json',
        'Accept':        'application/json'
      },
      body: JSON.stringify(payload)
    });

    const data = await didRes.json();

    if (!didRes.ok) {
      const msg = data?.description || data?.message || JSON.stringify(data);
      return sendError(res, didRes.status, `D-ID API error: ${msg}`);
    }

    console.log(`[server] ✔  Talk created — id: ${data.id}  status: ${data.status}`);
    return res.status(201).json({ id: data.id, status: data.status });

  } catch (err) {
    return sendError(res, 502, 'Failed to reach D-ID API.', err.message);
  }
});

// ─── Route: GET /api/status/:id ───────────────────────────────────────────────
/**
 * Polls the status of an existing D-ID talk.
 *
 * URL params:
 *   id — the talk id returned by POST /api/generate
 *
 * Success response (JSON):
 *   {
 *     id:         string,
 *     status:     'created' | 'started' | 'done' | 'error' | 'rejected',
 *     result_url: string | null   — populated when status === 'done'
 *   }
 */
app.get('/api/status/:id', requireApiKey, async (req, res) => {
  const { id } = req.params;

  // Basic sanity check to avoid log pollution / path traversal
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return sendError(res, 400, 'Invalid talk id.');
  }

  try {
    const didRes = await apiFetch(`${DID_API_URL}/talks/${encodeURIComponent(id)}`, {
      method:  'GET',
      headers: {
        'Authorization': didAuthHeader(),
        'Accept':        'application/json'
      }
    });

    const data = await didRes.json();

    if (!didRes.ok) {
      const msg = data?.description || data?.message || JSON.stringify(data);
      return sendError(res, didRes.status, `D-ID API error: ${msg}`);
    }

    console.log(`[server] ↻  Poll id=${id}  status=${data.status}`);

    return res.json({
      id:         data.id,
      status:     data.status,
      result_url: data.result_url || null
    });

  } catch (err) {
    return sendError(res, 502, 'Failed to reach D-ID API.', err.message);
  }
});

// ─── Route: GET /api/health ───────────────────────────────────────────────────
/**
 * Simple health-check endpoint. Useful for uptime monitors and debugging.
 */
app.get('/api/health', (req, res) => {
  res.json({
    ok:          true,
    timestamp:   new Date().toISOString(),
    apiKeySet:   Boolean(DID_API_KEY),
    nodeVersion: process.version
  });
});

// ─── Catch-all: serve index.html for any unmatched path ──────────────────────
// Ensures deep links / refreshes still load the app.
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ─── Start server ─────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`  🚀  Free-Living AR Ad server`);
  console.log(`  🌐  http://localhost:${PORT}`);
  console.log(`  🔑  D-ID key: ${DID_API_KEY ? '✔ loaded' : '✗ NOT SET — add to .env'}`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
});
