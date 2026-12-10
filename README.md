# Interactive Sharingan

An interactive 3D ASCII eye & Sharingan built with pure **HTML, CSS, and JavaScript** — designed to run smoothly in any browser or as a live desktop wallpaper on **Windows 11 (Lively Wallpaper)**.

![Sharingans Stages Preview](docs/images/preview-showcase.png)

## What It Does
- **Follows your mouse:** The 3D eyeball, iris, and white light reflections smoothly track your cursor across the screen.
- **Reacts on hover:** Hovering over the eye widens the lids, boosts the crimson glow, and speeds up rotation.
- **Click to evolve:** Click anywhere on the eye (or press `Enter` / `Space`) to trigger a shockwave + glitch and switch through all 7 stages:
  1. **Plain Human Eye** (starts calm on open)
  2. **Line Slit Eye** (crimson awakening + blood tears)
  3. **1-Tomoe Sharingan**
  4. **2-Tomoe Sharingan**
  5. **3-Tomoe Sharingan**
  6. **Itachi Mangekyō Sharingan**
  7. **Obito Mangekyō Sharingan**
- **Wallpaper-ready:** Runs up to native **120 FPS+** by default with zero sound, zero external CDN requests, and automatically pauses when hidden or behind fullscreen apps.

---

## How to Apply in Lively Wallpaper (Windows 11)

First, install **[Lively Wallpaper](https://www.rocksdanister.com/lively/)** (free on the Microsoft Store in Windows 11).

### Step 1: Download & Extract the Files
1. On this GitHub page, click the green **`<> Code`** button → **`Download ZIP`** (or run `git clone https://github.com/AamirJamadar/Interactive-Sharingan.git`).
2. Right-click the ZIP file → click **`Extract All...`** → extract it to a folder you will keep (for example `Documents\Interactive-Sharingan`).
3. **Important:** Keep all files (`index.html`, `styles.css`, `script.js`, `fonts/`) together in that same folder.

![Step 1: Keep all files together and pick index.html](docs/images/step1-download-files.png)

---

### Step 2: Add `index.html` into Lively Wallpaper
1. Open **Lively Wallpaper** from the Windows 11 Start Menu.
2. Click the **`+` (Add Wallpaper)** button on the left bar (**Marking 1**).
3. Drag and drop **`index.html`** into the box — or click **`Browse`** and select `index.html` (**Marking 2**).
4. Click **`OK`** (**Marking 3**). Your live Sharingan wallpaper will appear right away!

![Step 2: Add index.html in Lively Wallpaper](docs/images/step2-lively-add.png)

---

### Step 3: Turn ON Mouse Tracking & Clicks on Desktop
To let the eye follow your cursor and change Sharingan stages when you click on your desktop:
1. Click the **Settings (Gear icon)** in Lively Wallpaper (**Marking 1**).
2. Open the **`Wallpaper`** tab (**Marking 2**).
3. Turn **`Desktop Mouse Interaction`** (or *Wallpaper Input*) to **`Mouse` / `ON`** (**Marking 3**).

![Step 3: Turn ON Mouse Interaction in Lively Wallpaper](docs/images/step3-lively-mouse.png)

> **Tip:** In Lively → **Performance**, keep *"Pause when fullscreen app/game runs"* enabled so your PC uses zero background GPU/CPU while gaming.

---

## Files in This Project
- `index.html` — Page structure and `<canvas>` target (open this in Lively or a browser).
- `styles.css` — Full-screen pure-black framing and `@font-face` font loading.
- `script.js` — 3D eyeball projection, ASCII glyph rasterizer, spring physics, and blood-drop simulation.
- `fonts/` — Bundled `DejaVuSansMono-Bold.ttf` for crisp monospace ASCII rendering.
- `favicon.svg` — Sharingan browser tab icon.
- `test.js` — Unit checks (`node test.js`).
