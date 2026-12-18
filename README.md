# Interactive Sharingan

An interactive 3D ASCII eye & Sharingan built with pure **HTML, CSS, and JavaScript** — designed to run smoothly in any browser or as a live desktop wallpaper on **Windows 11 (Lively Wallpaper)**.

![Sharingans Stages Preview (Crimson Round, Hover Line, 1-3 Tomoe, Itachi MS, Obito MS, Sasuke EMS, Shisui MS, Madara MS, Indra MS, Izuna MS)](https://raw.githubusercontent.com/AamirJamadar/Interactive-Sharingan/assets/preview-showcase.png?v=3)

## What It Does
- **Follows your mouse instantly:** The 3D eyeball, sclera shading, deeper two-layer iris parallax, and white corneal catchlights track your cursor (`pointermove` + `mousemove`) with zero rubbery lag, plus natural blinking (with 1-in-5 double blinks).
- **Reacts on hover & Chakra Surge:** Outside the eye it is a crimson round eye; hovering inside morphs the pupil into a vertical **line slit** and speeds up rotation. Fast mouse whips or a rapid double-click trigger a **Chakra Surge** that flares sclera blood vessels and accelerates the iris pulse.
- **Realistic curved blood-drop paths:** Dark venous blood pools across the inner tear duct and lower lid pockets, weaves down four distinct curved skin contours (never straight lines), and cycles paths under gravity.
- **1-in-10 Jutsu Animations:** Switching into or idling on **Itachi MS** (*Amaterasu* — tight shut then wide burning flare + blood burst), **Obito MS** (*Kamui* — eye shut then clockwise space-time vortex warp), or **Sasuke EMS** (*Susanoo* — strain squint tearing twin lines of blood from both sides of the eye) carries a **1 in 10** trigger chance.
- **Click or scroll to evolve (clockwise spin):** Left-click / scroll down / `Enter` steps forward, right-click / scroll up / `ArrowLeft` steps backward (or append `?auto=20` to auto-evolve every 20s) through all 11 stages — every Sharingan turns clockwise (to the right), with each tomoe ball leading on the right:
  1. **Crimson Adaptive Eye** (red round outside → red vertical line slit on hover)
  2. **1-Tomoe Sharingan**
  3. **2-Tomoe Sharingan**
  4. **3-Tomoe Sharingan**
  5. **Itachi Mangekyō Sharingan**
  6. **Obito Mangekyō Sharingan**
  7. **Sasuke Eternal Mangekyō Sharingan**
  8. **Shisui Mangekyō Sharingan**
  9. **Madara Mangekyō Sharingan**
  10. **Indra Mangekyō Sharingan**
  11. **Izuna Mangekyō Sharingan**
- **144 FPS & 144 Hz Wallpaper-ready:** Renders `19,800` ASCII cells (`880×720`) via LUT-accelerated `Uint32` rasterization and a `desynchronized` GPU compositor layer at native **144 FPS** on **144 Hz** monitors (scaling smoothly with 60–240 Hz displays), uses zero sound and zero external CDN requests, sits slightly lowered in the viewport for desktop balance, and pauses automatically when hidden.

---

## How to Apply in Lively Wallpaper (Windows 11)

First, install **[Lively Wallpaper](https://www.rocksdanister.com/lively/)** (free on the Microsoft Store in Windows 11).

### Step 1: Download & Extract the Files
1. On this GitHub page, click the green **`<> Code`** button → **`Download ZIP`** (or run `git clone https://github.com/AamirJamadar/Interactive-Sharingan.git`).
2. Right-click the ZIP file → click **`Extract All...`** → extract it to a folder you will keep (for example `Documents\Interactive-Sharingan`).
3. **Important:** Keep all files (`index.html`, `styles.css`, `script.js`, `fonts/`) together in that same folder.

![Step 1: Keep all files together and pick index.html](https://raw.githubusercontent.com/AamirJamadar/Interactive-Sharingan/assets/step1-download-files.png)

---

### Step 2: Add `index.html` into Lively Wallpaper
1. Open **Lively Wallpaper** from the Windows 11 Start Menu.
2. Click the **`+` (Add Wallpaper)** button on the left bar (**Marking 1**).
3. Drag and drop **`index.html`** into the box — or click **`Browse`** and select `index.html` (**Marking 2**).
4. Click **`OK`** (**Marking 3**). Your live Sharingan wallpaper will appear right away!

![Step 2: Add index.html in Lively Wallpaper](https://raw.githubusercontent.com/AamirJamadar/Interactive-Sharingan/assets/step2-lively-add.png)

---

### Step 3: Turn ON Mouse Tracking & Clicks on Desktop
To let the eye follow your cursor and change Sharingan stages when you click on your desktop:
1. Click the **Settings (Gear icon)** in Lively Wallpaper (**Marking 1**).
2. Open the **`Wallpaper`** tab (**Marking 2**).
3. Turn **`Desktop Mouse Interaction`** (or *Wallpaper Input*) to **`Mouse` / `ON`** (**Marking 3**).

![Step 3: Turn ON Mouse Interaction in Lively Wallpaper](https://raw.githubusercontent.com/AamirJamadar/Interactive-Sharingan/assets/step3-lively-mouse.png)

> **Tips:**
> - In Lively → **Performance**, keep *"Pause when fullscreen app/game runs"* enabled so your PC uses zero background GPU/CPU while gaming.
> - For **144 FPS**, ensure your monitor is set to **144 Hz** (or higher) in Windows 11 **Settings → System → Display → Advanced display**.

---

## Files in This Project
- `index.html` — Page structure (`Sharingans` title) and `<canvas>` target (open this in Lively or a browser).
- `styles.css` — Full-screen pure-black framing, lowered viewport positioning, and `@font-face` font loading.
- `script.js` — 3D eyeball projection, 144 FPS LUT-accelerated ASCII rasterizer, spring physics, and blood-drop simulation.
- `fonts/` — Bundled `DejaVuSansMono-Bold.ttf` for crisp monospace ASCII rendering.
- `favicon.svg` — Sharingan browser tab icon.
- `test.js` — Unit checks (`node test.js`).
