# HELLGATE — Doom-style FPS

A classic raycasting first-person shooter you can play in the browser.

## How to play

- **W / A / S / D** — Move and turn (or use mouse to look)
- **Mouse** — Look around (click the game to lock pointer)
- **Click** — Shoot
- **R** — Reload

Clear the maze of demons without getting touched. Win by killing all enemies.

## Run locally

1. **Quick test:** Open `index.html` in your browser (some features like pointer lock work best over HTTP).
2. **With a local server (recommended):**
   ```bash
   npx serve .
   ```
   Then open http://localhost:3000 (or the port shown).

## Deploy as a website

Upload the folder to any static host (Netlify, Vercel, GitHub Pages, etc.). No build step required — just serve `index.html`, `style.css`, and `game.js`.
