# phongink

Personal space — immersive web experience.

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

## Stack

- Three.js — WebGL scene
- GSAP + ScrollTrigger — scroll-driven text
- Lenis — smooth scroll
- Acid Grotesk

## Run locally

```bash
npx serve .
# or
python3 -m http.server 3000
```

Open http://localhost:3000 — click **Enter the space** to start (audio needs a user gesture).

## Deploy

Push the whole folder to GitHub and enable **GitHub Pages**, or drop on Netlify / Vercel / Cloudflare Pages.

## Customize

| What | File |
|------|------|
| Text content | `index.html` |
| Colors / layout | `css/style.css` |
| 3D, scroll, audio | `js/main.js` |
