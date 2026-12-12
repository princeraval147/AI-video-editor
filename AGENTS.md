# HyperFrames Multi-Project Video Studio (Root Hub)

This workspace is a multi-project AI video studio powered by HyperFrames. Rules here apply to **every AI coding agent** (Antigravity, Claude Code, Cursor, Codex, GitHub Copilot, Windsurf).

---

## RULE 0 — NEVER OVERWRITE EXISTING VIDEOS (Mandatory Routing)

1. **Creating a NEW video:**
   - **NEVER** create or edit `index.html` at the repository root!
   - **ALWAYS** scaffold a dedicated project folder first by running:
     ```bash
     npm run new -- <short-slug>
     ```
     (e.g., `npm run new -- acme-launch`). This creates `projects/<short-slug>/` from `_template/` with `node_modules`, `.agents/skills`, `.claude/skills`, SFX audio, and agent rules ready.
   - Change into `projects/<short-slug>/` (and run all `hyperframes capture`, `npm run check`, `hyperframes snapshot`, and `npm run render` commands inside that folder!).

2. **Editing an EXISTING video:**
   - Work strictly inside `projects/<project-name>/` (`projects/readyforfile/`, `projects/instagram-reel/`, etc.). Leave sibling projects untouched.

---

## Production Quality & Anti-AI-Slop Contract

Read `.agents/skills/hyperframes/SKILL.md` (`hyperframes-core`, `hyperframes-creative`, `hyperframes-animation`) before authoring any composition.

1. **Match the Website / Brand Strictly:**
   - For any URL, run `npx hyperframes capture <url>` inside the target `projects/<slug>/` folder first.
   - Inspect `capture/extracted/tokens.json` and view `capture/screenshots/` (`read_file`). **Keep light brands crisp & light** (`#F8FAFC` / `#FFFFFF` surfaces, `#0F172A` text). Never force dark neon over a light brand.
   - Reuse the site's local `.woff2` fonts (`capture/assets/fonts/`) via `@font-face`, its real SVG icons (`capture/assets/svgs/`), and cropped seamless screenshots (crop repeated sticky headers off multi-scroll captures). Save `frame.md` before writing HTML.

2. **Strictly Banned AI Clichés:**
   - **ZERO OS emojis** (`🛑`, `💳`, `⚡`, `🔒`, `💯`) inside UI cards or badges — always use crisp inline Lucide/vector SVGs.
   - **NO dark cyan/purple glowing corner blobs** unless explicitly requested.
   - **NO left-border colored accent stripes** on identical stacked cards.
   - **NO generic infomercial text lists** (*"Tired of X? Stop doing this!"*).

3. **Real Interactive Product Demos:**
   - Show clear, real user workflows: custom pointer cursors dragging real file chips into dropzones (`cursor-drag`), counters animating (`tabular-nums`), live keyboard paste/typing flows (`Ctrl+V` / typing), and seamless website UI scrolls.
   - Use readable video scale: `64–84px` headlines, `24–32px` UI body, `>=18px` labels.

---

## Technical Rules & Mandatory Verification Gate

Inside `projects/<slug>/`:
- Put scenes in modular `compositions/scene*.html` wrapped in `<template>...</template>` (`<style>` and `<script>` inside `<template>`), orchestrated cleanly from `index.html`.
- Match host `data-composition-id`, inner root `data-composition-id`, and `window.__timelines["<id>"]` key identically.
- Register one paused `gsap.timeline({ paused: true })` per composition; use deterministic `tl.fromTo(...)` (never `Date.now()`, `Math.random()`, `width`/`height` tweens, or CSS `transform` fighting GSAP).
- Put audio tracks on separate non-overlapping `data-track-index` lanes (`10`, `11`, `12`...) with exact `data-duration`.

**Before presenting any finished video:**
1. Run `npm run check` inside the project folder — must pass with **0 errors** (and 0 contrast/audio-overlap warnings).
2. Run `npx hyperframes snapshot --at <key-timestamps>` and **visually inspect** `snapshots/contact-sheet.jpg` / individual frames to confirm alignment, typography, and cursor positions.
3. Run `npm run render` to export MP4 into `projects/<slug>/renders/`.
4. Start Studio preview with `npx hyperframes preview --background` inside that project folder when handing off for live review.
