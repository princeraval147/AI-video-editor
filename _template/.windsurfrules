# HyperFrames Video Project — Agent Production Rules

> **Before creating or editing ANY video composition, read `.agents/skills/hyperframes/SKILL.md` (and `hyperframes-core`, `hyperframes-creative`, `hyperframes-animation`).**

---

## 1. Design Craft & Anti-AI-Slop Contract (MANDATORY)

Every video you create must look **agency-crafted, human-directed, and immediately clear to real users** — never like a generic LLM template.

1. **Match the Brand / Website Strictly:**
   - When given a website URL, **always** run `npx hyperframes capture <url>` first.
   - Read `capture/extracted/tokens.json` and view `capture/screenshots/` to match the real aesthetic. **If the website is light-themed, build a crisp light-themed video** (`#F8FAFC` / `#FFFFFF` surfaces, subtle architectural dot/hairline grids, `#0F172A` ink). Never override a light brand with dark neon!
   - Copy the site's downloaded `.woff2` fonts (`capture/assets/fonts/`) into `assets/brand/fonts/` with explicit `@font-face` declarations, and reuse its real crisp SVG icons (`capture/assets/svgs/`) and cropped seamless screenshots.
   - Write a `frame.md` color/type spec before coding HTML.

2. **Banned AI Clichés ("Slop Tells"):**
   - **ZERO OS emojis** (`🛑`, `💳`, `⚡`, `🔒`, `💯`, etc.) inside UI cards or badges — always use crisp inline SVG line icons.
   - **NO glowing cyan/purple corner blobs** on dark backgrounds unless explicitly requested.
   - **NO left-border colored accent stripes** on stacked cards.
   - **NO generic "Tired of X? Stop doing this!" bullet-list slides.**

3. **Show Real Interactive Workflows:**
   - Demonstrate how the product actually works for everyday users: custom pointer cursors dragging real files into dropzones (`cursor-drag`), counters animating (`tabular-nums`), live keyboard paste/typing flows, and smooth website scroll previews (`y` pan inside overflow-clipped frames — crop sticky navbars off scrolled images so they never duplicate).
   - Keep text large enough for mobile viewing (64–84px headlines, 24–32px body/UI labels, >=18px metadata).

---

## 2. HyperFrames Technical Rules

1. **Modular Architecture (`compositions/`):**
   - Put each scene in `compositions/scene1-*.html`, etc., wrapped in `<template>...</template>`.
   - Put `<style>` (including `@font-face`) and `<script>` **inside** `<template>` — never in `<head>` of sub-compositions.
   - Match host `data-composition-id`, inner root `data-composition-id`, and `window.__timelines["<id>"]` key identically. Keep root `#root` sized with `width: 100%; height: 100%;` (canvas pixels go in `data-width` / `data-height`).
   - Place shared audio (`bgm` + SFX) on separate `data-track-index` lanes (`10`, `11`, `12`...) in `index.html` with exact `data-duration` matching each file's length.

2. **Deterministic Seek-Safe GSAP:**
   - Register one paused `gsap.timeline({ paused: true })` per composition on `window.__timelines["<id>"]`.
   - Use explicit `tl.fromTo(...)` inside sub-compositions (`immediateRender: false` on secondary tweens). Never pair CSS `transform` with GSAP `x`/`y`/`scale` on the same element.
   - Never use `Date.now()`, `Math.random()`, `width`/`height` layout tweens, or unpinned runtime clocks.

---

## 3. Mandatory Verification Gate (Before Final Render)

Always complete these 3 checks after edits before running `npm run render`:

1. **`npm run check`** — Must pass with **0 errors** and review all warnings (fix Contrast WCAG AA warnings and overlapping audio track warnings cleanly).
2. **`npx hyperframes snapshot --at <key-timestamps>`** — Inspect `snapshots/contact-sheet.jpg` and key frames visually to catch cursor alignment, spacing, font loading, or clipped text issues.
3. **Render & Preview:**
   ```bash
   npm run render                         # Export final MP4 to renders/
   npx hyperframes preview --background   # Persistent Studio preview (http://localhost:3002)
   npx hyperframes preview --status       # Verify server is listening
   ```
