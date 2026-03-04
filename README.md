# 📰 Free-Living AR Ad

A fully free WebAR magazine ad that uses **Mind-AR.js** for image tracking and overlays a **green-screen talking-head video** on top of the magazine page. Optionally generates new AI responses on demand via the **D-ID API**.

No ARKit license. No Zappar subscription. No Spark AR account. Just open-source tools and a free trial.

---

## Table of Contents

1. [How It Works](#how-it-works)
2. [Project Structure](#project-structure)
3. [Quick Start](#quick-start)
4. [Step-by-Step Asset Preparation](#step-by-step-asset-preparation)
   - [Step 1 — The Target Image](#step-1--the-target-image)
   - [Step 2 — Compile the Mind-AR Target](#step-2--compile-the-mind-ar-target)
   - [Step 3 — The Hero Video (Green Screen)](#step-3--the-hero-video-green-screen)
5. [Configuration](#configuration)
6. [Tuning the Chroma Key](#tuning-the-chroma-key)
7. [D-ID API Integration](#d-id-api-integration)
8. [Deploying to Production](#deploying-to-production)
9. [Testing on Mobile](#testing-on-mobile)
10. [Troubleshooting](#troubleshooting)
11. [Architecture Notes](#architecture-notes)

---

## How It Works

```
User opens URL on phone
        │
        ▼
  Splash screen (captures required user gesture for camera + autoplay)
        │
        ▼
  Mind-AR initialises & opens rear camera
        │
        ▼
  Camera feed scanned for target image (your magazine cover)
        │
   [Target found]
        │
        ▼
  Pre-loaded hero-video.mp4 plays on top of the magazine via WebGL plane
  ┌─────────────────────────────────────────────┐
  │  GLSL chroma-key shader removes green pixels │
  │  in real-time → person appears transparent  │
  └─────────────────────────────────────────────┘
        │
  [User taps "Generate New Response"]
        │
        ▼
  POST /api/generate → Express server → D-ID API
        │
        ▼  (poll every 3 s)
  GET  /api/status/:id → D-ID returns result_url
        │
        ▼
  New .mp4 swapped into the WebGL plane live
```

---

## Project Structure

```
ar/
├── index.html                  ← Main WebAR app (A-Frame + Mind-AR)
├── server.js                   ← Express backend (D-ID API proxy)
├── package.json
├── .env.example                ← Copy to .env and fill in secrets
├── .gitignore
├── README.md
│
├── js/
│   └── chroma-key-component.js ← Custom A-Frame GLSL component
│
└── assets/
    ├── target.jpg              ← YOUR magazine cover photo (you provide)
    ├── targets.mind            ← Compiled by Mind-AR compiler (you generate)
    └── hero-video.mp4          ← Green-screen talking-head video (you provide)
```

---

## Quick Start

### Prerequisites

| Tool | Version | Notes |
|------|---------|-------|
| Node.js | ≥ 18 | Ships with built-in `fetch` |
| npm | ≥ 9 | Included with Node |
| A modern phone | iOS 14.5+ / Android 9+ | Chrome or Safari |
| A magazine (physical or printed) | — | Your tracking target |

### 1 — Install dependencies

```bash
cd ar
npm install
```

### 2 — Set up environment variables

```bash
cp .env.example .env
# Then open .env in your editor and fill in your values
```

### 3 — Add your assets (see full guide below)

```
assets/target.jpg      ← photo of your magazine cover
assets/targets.mind    ← compiled from target.jpg
assets/hero-video.mp4  ← green-screen video of your spokesperson
```

### 4 — Start the server

```bash
npm start
# → http://localhost:3000
```

### 5 — Open on your phone

Because camera access requires HTTPS (except `localhost`), you have two options during development:

**Option A — ngrok tunnel (easiest)**
```bash
npx ngrok http 3000
# Copy the https:// URL and open it on your phone
```

**Option B — local network (same WiFi)**
```bash
# Find your computer's local IP
ipconfig        # Windows
ifconfig        # Mac/Linux

# Open on phone: http://192.168.x.x:3000
# Note: camera may not work without HTTPS on Android Chrome.
# Use ngrok or the deployment options below for reliable results.
```

---

## Step-by-Step Asset Preparation

### Step 1 — The Target Image

Your **target image** is the specific print or visual that the phone's camera will recognise. For a magazine this is typically the front cover.

**Best practices for a trackable image:**
- High contrast with lots of visual detail (logos, faces, text — all help)
- Avoid large plain-coloured areas or repeating patterns
- Minimum resolution: **300 × 300 px** (higher is better)
- Print it at the actual size it will appear in the real world

Save your target image as `assets/target.jpg`.

---

### Step 2 — Compile the Mind-AR Target

Mind-AR needs a pre-computed `.mind` file that describes the feature points of your target image. You generate this **once** using the free online compiler.

**Online method (no install needed):**

1. Go to: **https://hiukim.github.io/mind-ar-js-doc/tools/compile**
2. Click **"Upload Image"** and select your `assets/target.jpg`
3. Wait for the compilation to finish (usually 10–30 seconds)
4. Click **"Export"** — this downloads a file called `targets.mind`
5. Move it to `assets/targets.mind`

**Command-line method (for CI/automation):**

```bash
npx mind-ar-js-compiler compile \
  --input  assets/target.jpg \
  --output assets/targets.mind
```

> **Tip:** If your magazine has multiple trackable pages, you can compile several images at once. Each becomes a separate `targetIndex` (0, 1, 2…) in your A-Frame scene.

---

### Step 3 — The Hero Video (Green Screen)

This is the `.mp4` that plays on top of the magazine. The GLSL shader removes the green background in real time so the person appears to float over the page.

#### Option A — Free trial with D-ID or HeyGen (recommended)

Both services let you generate a talking-head video for free:

**D-ID (https://www.d-id.com)**
1. Sign up → free trial gives ~5 minutes of video
2. Dashboard → "Create Video" → choose a presenter or upload a photo
3. Type your script → Generate
4. Download the `.mp4`

**HeyGen (https://www.heygen.com)**
1. Sign up → free tier gives 1 minute of video
2. "Create" → choose an AI avatar → type your script → Export
3. Download as `.mp4`

#### Option B — Zoom / OBS recording with a physical green screen

1. Hang a green screen or use a green wall behind your subject
2. Record with your phone or webcam
3. Export as `.mp4`

#### Video requirements

| Property | Requirement |
|----------|-------------|
| Format | `.mp4` (H.264) |
| Codec | H.264 for maximum mobile compatibility |
| Resolution | 720p minimum (1080p ideal) |
| Background | Pure green `#00FF00` or blue `#0000FF` |
| Duration | 5–60 seconds (loopable) |
| Audio | Include audio (it will play muted on autoplay; tap restores sound) |
| Aspect ratio | Match the region of the magazine you want the person to occupy |

Save the file as `assets/hero-video.mp4`.

#### Make the video loop seamlessly

If you're using video editing software, ensure the first and last frames are similar so the loop is not jarring. A talking head that gently sways or breathes loops naturally.

---

## Configuration

### `index.html` — Video plane sizing

Find the `<a-plane>` tag and adjust `width` and `height` to match the area of the magazine you want the video to cover.

In Mind-AR's coordinate space, **1 unit = the width of the target image**. So:

```html
<!-- Full-width portrait (magazine aspect ratio ≈ 1 : 1.45) -->
<a-plane width="1" height="1.5" ...>

<!-- Person only takes up the right half of the page, upper portion -->
<a-plane width="0.5" height="0.8" position="0.25 0.2 0.001" ...>
```

Use the `position` attribute (x y z) to shift the plane:
- `x`: left (−) / right (+), range ≈ −0.5 to 0.5 for a full-width target
- `y`: down (−) / up (+)
- `z`: keep at `0.001` to avoid z-fighting

### `index.html` — Mind-AR scene options

```html
mindar-image="
  imageTargetSrc: ./assets/targets.mind;
  filterMinCF:    0.001;   ← Lower = smoother but laggier tracking
  filterBeta:     1000;    ← Higher = more stable on fast movement
  warmupTolerance: 5;      ← Frames needed before 'targetFound' fires
  missTolerance:   5;      ← Frames of no detection before 'targetLost'
"
```

---

## Tuning the Chroma Key

The chroma key is applied by `js/chroma-key-component.js` via a GLSL shader every frame. You can adjust it in `index.html`:

```html
<a-plane
  chroma-key-video="
    videoId:    ar-video;
    keyColor:   #00FF00;   ← The colour to remove (pure green default)
    similarity: 0.35;      ← Core cut radius — increase to remove more green
    smoothness: 0.10;      ← Edge feather — increase for softer edges
    spill:      0.15;      ← Green spill suppression — increase if hair looks green
  "
```

### Chroma key troubleshooting

| Problem | Fix |
|---------|-----|
| Too much green visible | Increase `similarity` (try 0.40–0.50) |
| Person's skin/clothing cut out | Decrease `similarity` (try 0.25–0.30) |
| Hard, jagged edges | Increase `smoothness` (try 0.15–0.20) |
| Green fringe around hair | Increase `spill` (try 0.20–0.30) |
| Blue screen video instead | Change `keyColor` to `#0000FF` |
| Video background is white/grey | D-ID output — use a HeyGen video with a real green screen, or apply a background-removal tool like `ffmpeg` + `rembg` |

### D-ID videos don't have a green screen — what do I do?

D-ID returns videos with a **white or studio background** by default. You have two options:

1. **Use a green background presenter image.** Some D-ID presenters are photographed in front of green screens. Check their presenter library.

2. **Post-process with `rembg` (free, local AI background removal):**
   ```bash
   pip install rembg[gpu] imageio[ffmpeg]
   python -c "
   import imageio, rembg, numpy as np
   reader = imageio.get_reader('assets/hero-video.mp4')
   fps = reader.get_meta_data()['fps']
   writer = imageio.get_writer('assets/hero-video-nobg.mp4', fps=fps)
   for frame in reader:
       out = rembg.remove(frame)
       # Replace transparent pixels with green
       mask = out[:,:,3] == 0
       out[mask] = [0, 255, 0, 255]
       writer.append_data(out[:,:,:3])
   writer.close()
   "
   # Then rename hero-video-nobg.mp4 → hero-video.mp4
   ```

3. **Set `keyColor` to the actual background colour of your D-ID video** (e.g., white `#FFFFFF` or light grey `#E0E0E0`). Adjust `similarity` carefully — this is less clean than a true green screen.

---

## D-ID API Integration

### Getting your API key

1. Sign up at **https://www.d-id.com** (no credit card required for trial)
2. Dashboard → API → copy your key
3. The key looks like: `Basic dXNlckBleGFtcGxlLmNvbTphYmMxMjM=`
4. Paste the **entire string** (including `Basic `) into your `.env`

### API flow

```
Browser                  server.js               D-ID API
   │                         │                       │
   │── POST /api/generate ──▶│── POST /talks ────────▶│
   │                         │◀─ { id, status } ──────│
   │◀─ { id } ───────────────│                        │
   │                         │                        │
   │── GET /api/status/id ──▶│── GET /talks/id ───────▶│
   │                         │◀─ { status: 'done',    │
   │◀─ { result_url } ───────│    result_url } ───────│
   │                         │                        │
   │  [swap video src]       │                        │
```

### Customising the generated speech

In `index.html`, find the `fetch('/api/generate', ...)` call and edit the `text` field:

```javascript
body: JSON.stringify({
  text: 'Welcome to this month\'s issue! Turn to page 12 to discover...'
})
```

### Using your own photo instead of a D-ID preset

1. POST a photo to D-ID's `/images` endpoint (see their docs)
2. Copy the returned `url` field
3. Set `PRESENTER_IMAGE_URL=<that url>` in your `.env`

---

## Deploying to Production

Your app **must** be served over HTTPS for camera access to work on real phones. Here are three free options:

### Option A — Render.com (easiest free tier)

1. Push your code to GitHub (make sure `.env` is in `.gitignore`)
2. Go to **https://render.com** → New Web Service → connect your repo
3. Build command: `npm install`
4. Start command: `npm start`
5. Add environment variables in the Render dashboard (same keys as `.env`)
6. Deploy — Render provides a free `*.onrender.com` HTTPS URL

### Option B — Railway.app

1. Push to GitHub
2. **https://railway.app** → New Project → Deploy from GitHub
3. Add env vars in the Variables tab
4. Railway auto-detects Node and adds HTTPS

### Option C — Fly.io

```bash
npm install -g flyctl
fly auth login
fly launch      # follow prompts, choose free tier
fly secrets set DID_API_KEY="your key here"
fly deploy
```

### Static-only hosting (no D-ID button)

If you skip the "Generate New Response" feature and only want the pre-loaded video to play, you can host everything on **GitHub Pages**, **Netlify**, or **Vercel** with zero backend. Just remove the `/api/generate` and `/api/status` fetch calls from `index.html`.

---

## Testing on Mobile

### iOS (Safari)

- Requires iOS 14.5+ for WebXR-adjacent camera APIs
- Use Safari, not Chrome (Chrome on iOS uses the same WebKit engine but has fewer permissions)
- If the camera shows a black screen, check **Settings → Safari → Camera → Allow**

### Android (Chrome)

- Chrome 90+ required
- Enable camera permission when prompted
- If video doesn't play, tap anywhere on the page first (user gesture requirement)

### General checklist

- [ ] Site is served over HTTPS (or `localhost`)
- [ ] `assets/targets.mind` exists and was compiled from the correct image
- [ ] `assets/hero-video.mp4` exists and plays in a regular `<video>` tag
- [ ] The physical magazine is well-lit (avoid glare)
- [ ] Camera is stable — rapid movement confuses the tracker

---

## Troubleshooting

### "Cannot find assets/targets.mind"

You haven't compiled your target image yet. Follow [Step 2](#step-2--compile-the-mind-ar-target).

### Target image never gets detected

- The image may not have enough feature points. Try a different, more detailed region of the magazine cover.
- Ensure the actual physical print is the same image you compiled. Even minor cropping differences confuse the tracker.
- Improve lighting — shadows and glare dramatically reduce detection rate.
- Hold the phone 20–50 cm from the magazine (not too close, not too far).

### Video plays but no chroma key (still green)

- Check the browser console for GLSL compile errors.
- Ensure your video background colour matches `keyColor`. The default is `#00FF00` (pure green). If it's slightly off, adjust `keyColor` or increase `similarity`.

### Video is black / not rendering

- Confirm `hero-video.mp4` uses H.264 (not HEVC/H.265) — H.265 is not supported in all browsers.
- On iOS, ensure the video element has `playsinline` and `muted` attributes (they are already in `index.html`).
- Open the browser DevTools console for errors.

### D-ID API returns 401 Unauthorized

- Your `DID_API_KEY` is wrong or has expired.
- Make sure you copied the full key including the `Basic ` prefix if D-ID showed it that way.

### D-ID API returns 402 Payment Required

- Your free trial credits are exhausted.
- The pre-loaded `hero-video.mp4` still works — only the "Generate New Response" button is affected.

### `fetch` is not defined (Node < 18)

- Upgrade Node.js to version 18 or higher: **https://nodejs.org**
- Or install `node-fetch`: `npm install node-fetch` and add `const fetch = require('node-fetch');` at the top of `server.js`

---

## Architecture Notes

### Why a backend proxy?

Calling the D-ID API directly from the browser would expose your API key in the JavaScript source (visible to anyone who opens DevTools). The Express server keeps the key server-side and acts as an authenticated proxy.

### Why not Three.js VideoTexture with `<a-video>`?

A-Frame's built-in `<a-video>` uses a basic `MeshBasicMaterial` which doesn't support custom shaders. The `chroma-key-video` component bypasses this by directly replacing the entity's Three.js `material` with a `ShaderMaterial` after the mesh is created.

### Why UV-space chroma keying?

Classic RGB chroma keying (`if green > threshold, discard pixel`) fails when the green screen is unevenly lit — dark green and bright green differ too much in raw RGB. The UV (Cb/Cr) colour-difference approach is luminance-independent, making it dramatically more robust for real-world footage.

### Mind-AR tracking filters

`filterMinCF` and `filterBeta` are one-euro filter parameters that smooth the tracked position. Lower `filterMinCF` reduces jitter at rest; higher `filterBeta` reduces lag during fast movement. The defaults in `index.html` are tuned for a magazine held in two hands at reading distance.

---

## License

MIT — use freely, attribution appreciated but not required.