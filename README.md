# phongink

Personal space — an immersive WebGL journey, structured like a showcase site.

## Structure

```
.
├── index.html
├── css/
│   └── style.css
├── js/
│   └── main.js
├── ambient.mp3
└── README.md
```

## Experience

| Stage | What happens |
|-------|--------------|
| Preload | Percentage counter tracks real milestones (scene built → fonts ready → page loaded), then unlocks **Enter the space** |
| Header | Wordmark, ambient-sound toggle, 3×3 grid menu |
| Menu | Full-screen chapter index — jump straight to any section |
| Journey | Five chapters revealed by scroll, each with its own colour and 3D object |
| Contact | Big statement, stacked social links, email |

Chapter colour drives the label, the section index and the contact accent;
the electric-blue brand colour stays fixed across the whole journey.

## FX stack

- **GPU nebula** — fullscreen fbm-noise shader behind the scene, tinted per
  chapter, breathing with the ambient track and brightening during warps.
- **Twinkling starfield** — custom point shader, per-star phase (computed in
  the vertex stage so fp16 mobile GPUs stay precise).
- **Hyperspace warp** — jumping chapters through the menu kicks the FOV,
  raises streak lines and fires a flash; scroll velocity does a softer
  version of the same and rolls the camera.
- **Audio-reactive pulse** — a WebAudio analyser taps the ambient track's low
  band; the hero, asteroid cores and nebula pulse with it.
- **Chromatic type** — letters land with a collapsing red/cyan split;
  settled titles glitch for ~100ms every few seconds.
- **Comet trail & shockwaves** — pointer trail particles (desktop) and a
  thin expanding ring on click/tap, both in chapter colour.

## Stack

- **Three.js** — WebGL scene
- **GSAP + ScrollTrigger** — scroll-driven reveals
- **Lenis** — smooth scroll (wheel only; touch keeps native inertia)
- **Acid Grotesk** with a system-sans fallback, system mono for labels

## How it behaves

- **Graceful degradation** — if the CDNs are blocked, scroll falls back to a
  native listener and the site still works end to end. If WebGL is
  unavailable, an aurora gradient stands in for the scene.
- **Adaptive quality** — mobile builds a lighter scene (fewer stars, points and
  shards, capped pixel ratio). Frame rate is sampled after entry, and
  resolution drops once if the device can't hold ~45fps.
- **Battery-aware** — the render loop and ambient audio stop while the tab is
  hidden, and audio is only fetched once the visitor opts in.
- **Reduced motion** — `prefers-reduced-motion` disables smooth scroll and the
  per-character cascade, calms the camera drift and starts muted.
- **Keyboard & screen readers** — skip link, real `<button>` elements, focus
  rings, `inert` menu, `<noscript>` summary of the content.

## Run locally

```bash
npx serve .
# or
python3 -m http.server 3000
```

Open http://localhost:3000 — click **Enter the space** to start (audio needs a
user gesture).

## Deploy

Push the folder to GitHub and enable **GitHub Pages**, or drop it on Netlify /
Vercel / Cloudflare Pages. No build step.

## Customize

| What | Where |
|------|-------|
| Text content | `index.html` |
| Colours, layout, type | `css/style.css` (`:root` variables) |
| Chapter palette, 3D, scroll, audio | `js/main.js` (`PALETTES`, `Q`, `Scene`) |
| Scene weight per device | `Q` in `js/main.js` |
| Journey length | `--scroll-len` in `css/style.css` |
