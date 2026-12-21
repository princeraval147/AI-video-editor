#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import https from 'node:https';
import { fileURLToPath } from 'node:url';

const SCRIPT_FONTS = [
  { name: 'Noto Sans Devanagari', regex: /[\u0900-\u097F]/, slug: 'noto-devanagari', subsetComment: 'devanagari' },
  { name: 'Noto Sans Gujarati', regex: /[\u0A80-\u0AFF]/, slug: 'noto-gujarati', subsetComment: 'gujarati' }
];

export function detectScript(text) {
  for (const s of SCRIPT_FONTS) {
    if (s.regex.test(text)) return s;
  }
  return null;
}

function fetchUrlBuffer(url, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchUrlBuffer(res.headers.location, headers).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error(`HTTP ${res.statusCode} fetching ${url}`));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    });
    req.on('error', reject);
  });
}

export async function ensureScriptFont(scriptInfo, projectDir) {
  if (!scriptInfo || scriptInfo.bundled) return null;
  const cacheDir = path.join(os.homedir(), '.cache', 'editing-fonts', scriptInfo.slug);
  const projectFontsDir = path.join(projectDir, 'assets', 'fonts');
  fs.mkdirSync(cacheDir, { recursive: true });
  fs.mkdirSync(projectFontsDir, { recursive: true });

  const fileName = `${scriptInfo.slug}.woff2`;
  const cachedWoff = path.join(cacheDir, fileName);
  const targetWoff = path.join(projectFontsDir, fileName);

  // 1. Prefer project-local bundled font (e.g. copied from _subtitle-template/assets/fonts/)
  if (fs.existsSync(targetWoff) && fs.statSync(targetWoff).size > 1000) {
    return {
      family: scriptInfo.name,
      relPath: `assets/fonts/${fileName}`,
      rtl: false
    };
  }

  // 2. Fetch exact script subset from Google Fonts CSS2 if not cached yet
  if (!fs.existsSync(cachedWoff)) {
    const familyQuery = encodeURIComponent(`${scriptInfo.name}:wght@700;900`).replace(/%3A/g, ':');
    const cssUrl = `https://fonts.googleapis.com/css2?family=${familyQuery}&display=swap`;
    try {
      const css = (await fetchUrlBuffer(cssUrl, {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
      })).toString('utf8');
      const subsetRegex = new RegExp(`/\\*\\s*${scriptInfo.subsetComment}\\s*\\*/[\\s\\S]*?url\\((https://[^)]+\\.woff2)\\)`, 'i');
      const subsetMatch = css.match(subsetRegex);
      const fallbackMatch = css.match(/url\((https:\/\/[^)]+\.woff2)\)/);
      const fontUrl = subsetMatch ? subsetMatch[1] : (fallbackMatch ? fallbackMatch[1] : null);
      if (fontUrl) {
        const buf = await fetchUrlBuffer(fontUrl);
        fs.writeFileSync(cachedWoff, buf);
      }
    } catch {
      return null;
    }
  }

  if (fs.existsSync(cachedWoff)) {
    fs.copyFileSync(cachedWoff, targetWoff);
    return {
      family: scriptInfo.name,
      relPath: `assets/fonts/${fileName}`,
      rtl: false
    };
  }
  return null;
}

function parseTimestamp(str) {
  const clean = str.trim().replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number(clean) || 0;
}

export function segmentsToWords(segments) {
  const words = [];
  let idx = 0;
  for (const seg of segments) {
    const cleanText = String(seg.text || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\{\\[^}]+\}/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleanText || /^[♪\u266a\u266b]+$/.test(cleanText)) continue;

    const start = Number(seg.start);
    const end = Math.max(start + 0.15, Number(seg.end));
    const tokens = cleanText.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    if (tokens.length === 1) {
      words.push({ id: `w${idx++}`, text: tokens[0], start: Number(start.toFixed(3)), end: Number(end.toFixed(3)) });
      continue;
    }
    const weights = tokens.map((t) => Math.max(2, t.replace(/[^\p{L}\p{N}]/gu, '').length));
    const totalWeight = weights.reduce((a, b) => a + b, 0);
    let cursor = start;
    const totalDur = end - start;
    tokens.forEach((tok, i) => {
      const slice = (weights[i] / totalWeight) * totalDur;
      const wStart = cursor;
      const wEnd = i === tokens.length - 1 ? end : Math.min(end, cursor + slice);
      words.push({
        id: `w${idx++}`,
        text: tok,
        start: Number(wStart.toFixed(3)),
        end: Number(wEnd.toFixed(3))
      });
      cursor = wEnd;
    });
  }
  return words;
}

export function parseSubtitleFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const ext = path.extname(filePath).toLowerCase();

  if (ext === '.json') {
    const trimmed = raw.trim();
    // Handle JSONL from FFmpeg whisper filter
    if (trimmed.startsWith('{') && trimmed.includes('\n')) {
      const lines = trimmed.split(/\r?\n/).filter(Boolean);
      const segs = [];
      for (const l of lines) {
        try {
          const obj = JSON.parse(l);
          segs.push({ start: Number(obj.start) / 1000, end: Number(obj.end) / 1000, text: obj.text });
        } catch {}
      }
      if (segs.length > 0) return segmentsToWords(segs);
    }

    const parsed = JSON.parse(trimmed);
    if (Array.isArray(parsed)) {
      const looksWordLevel = parsed.every((w) => typeof w.text === 'string' && !w.text.trim().includes(' ') && w.start != null);
      if (looksWordLevel) {
        return parsed
          .filter((w) => w.text && w.text.trim() && !/^[♪\u266a\u266b]+$/.test(w.text.trim()))
          .map((w, i) => ({
            id: w.id || `w${i}`,
            text: w.text.trim(),
            start: Number(w.start),
            end: Math.max(Number(w.start) + 0.08, Number(w.end))
          }));
      }
      return segmentsToWords(parsed);
    }
    if (Array.isArray(parsed.words)) return segmentsToWords(parsed.words.map((w) => ({ start: w.start, end: w.end, text: w.word ?? w.text })));
    if (Array.isArray(parsed.segments)) return segmentsToWords(parsed.segments);
    if (Array.isArray(parsed.transcription)) {
      return segmentsToWords(parsed.transcription.map((t) => ({
        start: t.offsets ? t.offsets.from / 1000 : parseTimestamp(t.timestamps?.from || '0'),
        end: t.offsets ? t.offsets.to / 1000 : parseTimestamp(t.timestamps?.to || '0'),
        text: t.text
      })));
    }
    throw new Error(`Unsupported JSON transcript structure in ${filePath}`);
  }

  // Parse .srt or .vtt
  const lines = raw.replace(/\r/g, '').split('\n');
  const segments = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line || line === 'WEBVTT' || line.startsWith('NOTE')) {
      i++;
      continue;
    }
    const arrowLine = line.includes('-->') ? line : (lines[i + 1] && lines[i + 1].includes('-->') ? lines[++i].trim() : null);
    if (arrowLine) {
      const [left, right] = arrowLine.split('-->');
      const start = parseTimestamp(left);
      const end = parseTimestamp((right || '').trim().split(/\s+/)[0]);
      const textLines = [];
      i++;
      while (i < lines.length && lines[i].trim() !== '') {
        textLines.push(lines[i].trim());
        i++;
      }
      if (textLines.length > 0) {
        segments.push({ start, end, text: textLines.join(' ') });
      }
    } else {
      i++;
    }
  }
  return segmentsToWords(segments);
}

export function groupWords(words, { maxWords = 4, maxChars = 26, maxPause = 0.35 } = {}) {
  const groups = [];
  let current = [];

  const flush = () => {
    if (current.length === 0) return;
    groups.push({
      start: current[0].start,
      end: current[current.length - 1].end,
      words: current
    });
    current = [];
  };

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = current[current.length - 1];
    const gap = prev ? w.start - prev.end : 0;
    const curChars = current.reduce((s, item) => s + item.text.length + 1, 0);

    if (
      current.length >= maxWords ||
      (current.length > 0 && curChars + w.text.length > maxChars) ||
      (current.length > 0 && gap > maxPause)
    ) {
      flush();
    }
    current.push(w);

    if (/[.!?।?!]$/.test(w.text)) {
      flush();
    }
  }
  flush();

  // Prevent group overlap
  for (let i = 0; i < groups.length - 1; i++) {
    if (groups[i].end > groups[i + 1].start) {
      groups[i].end = Math.max(groups[i].start + 0.1, groups[i + 1].start - 0.02);
    }
  }
  return groups;
}

export function buildCaptionsHtml({
  width,
  height,
  duration,
  groups,
  stylePreset = 'bold',
  position = 'bottom',
  fontSize,
  accentColor = '#FACC15',
  textColor = '#FFFFFF',
  fontFace = null,
  rtl = false
}) {
  const isPortrait = height > width;
  const baseFontSize = fontSize || (isPortrait ? 64 : 50);
  const maxBoxWidth = Math.round(width * 0.88);
  const fontStack = fontFace
    ? `'${fontFace.family}', 'Montserrat', sans-serif`
    : `'Montserrat', -apple-system, BlinkMacSystemFont, sans-serif`;

  const fontFaceCss = fontFace
    ? `
    @font-face {
      font-family: '${fontFace.family}';
      src: url('${fontFace.relPath}') format('woff2');
      font-weight: 400 900;
      font-style: normal;
      font-display: swap;
    }`
    : '';

  const posMap = {
    top: isPortrait ? 'justify-content: flex-start; padding-top: 220px;' : 'justify-content: flex-start; padding-top: 72px;',
    center: 'justify-content: center;',
    bottom: isPortrait ? 'justify-content: flex-end; padding-bottom: 290px;' : 'justify-content: flex-end; padding-bottom: 84px;'
  };

  const groupsHtml = groups
    .map((g, gi) => {
      const spans = g.words
        .map((w, wi) => `<span class="cap-word" id="cw-${gi}-${wi}">${escapeHtml(w.text)}</span>`)
        .join(' ');
      return `<div class="cap-group" id="cg-${gi}" data-layout-allow-overlap="true" data-layout-allow-occlusion="true">${spans}</div>`;
    })
    .join('\n      ');

  const groupsJson = JSON.stringify(groups);

  return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8" /></head>
<body>
<template>
  <style>${fontFaceCss}
    #root {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      font-family: ${fontStack};
      pointer-events: none;
      overflow: hidden;
    }

    .cap-stage {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      ${posMap[position] || posMap.bottom}
      padding-left: ${Math.round((width - maxBoxWidth) / 2)}px;
      padding-right: ${Math.round((width - maxBoxWidth) / 2)}px;
    }

    .cap-anchor {
      position: relative;
      width: ${maxBoxWidth}px;
      min-height: ${Math.round(baseFontSize * 3.0)}px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .cap-group {
      position: absolute;
      width: fit-content;
      max-width: 100%;
      text-align: center;
      font-size: var(--cap-font-size, ${baseFontSize}px);
      font-weight: 900;
      line-height: 1.25;
      letter-spacing: -0.02em;
      color: var(--cap-text-color, ${textColor});
      opacity: 0;
      overflow: visible;
    }

    /* Style Preset: bold (Viral crisp dark glass backdrop + pop word) */
    .style-bold .cap-group {
      background: rgba(10, 15, 28, 0.78);
      border-radius: 22px;
      padding: 18px 34px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.42);
      text-shadow: 0 2px 10px rgba(0, 0, 0, 0.55);
    }

    /* Style Preset: pill (Sleek compact rounded capsule) */
    .style-pill .cap-group {
      background: rgba(15, 23, 42, 0.9);
      border: 2px solid rgba(255, 255, 255, 0.18);
      border-radius: 9999px;
      padding: 16px 38px;
      box-shadow: 0 16px 32px rgba(0, 0, 0, 0.42);
    }

    /* Style Preset: clean (Minimal broadcast cinema bar) */
    .style-clean .cap-group {
      background: rgba(0, 0, 0, 0.68);
      border-radius: 14px;
      padding: 14px 30px;
      font-weight: 700;
    }

    /* Style Preset: light (Crisp ReadyForFile editorial card) */
    .style-light .cap-group {
      background: #FFFFFF;
      border: 2px solid #CBD5E1;
      border-radius: 22px;
      padding: 18px 34px;
      color: #0F172A;
      box-shadow: 0 18px 38px rgba(15, 23, 42, 0.18);
    }

    .cap-word {
      display: inline-block;
      margin: 0 6px;
      transform-origin: center center;
    }
  </style>

  <div id="root" data-composition-id="captions" data-width="${width}" data-height="${height}" data-layout-allow-overlap="true" data-layout-allow-occlusion="true">
    <div class="cap-stage style-${stylePreset}" ${rtl ? 'dir="rtl"' : ''} data-layout-allow-overlap="true" data-layout-allow-occlusion="true">
      <div class="cap-anchor" data-layout-allow-overlap="true" data-layout-allow-occlusion="true">
        ${groupsHtml}
      </div>
    </div>

    <script>
      const GROUPS = ${groupsJson};
      const tl = gsap.timeline({ paused: true });
      const vars = (window.__hyperframes && window.__hyperframes.getVariables) ? window.__hyperframes.getVariables() : {};
      const stageEl = document.querySelector(".cap-stage");
      if (vars.captionSize && stageEl) {
        const px = parseFloat(vars.captionSize);
        if (Number.isFinite(px) && px > 0) stageEl.style.setProperty("--cap-font-size", px + "px");
      }
      const activeColor = vars.accentColor || "${stylePreset === 'light' && accentColor === '#FACC15' ? '#155DFC' : accentColor}";
      const restColor = vars.textColor || "${stylePreset === 'light' ? '#0F172A' : textColor}";
      if (stageEl && vars.textColor) stageEl.style.setProperty("--cap-text-color", restColor);

      GROUPS.forEach((group, gi) => {
        const groupEl = document.getElementById("cg-" + gi);
        if (!groupEl) return;

        // Crisp pop entrance
        tl.fromTo(
          groupEl,
          { opacity: 0, y: 16, scale: 0.94 },
          { opacity: 1, y: 0, scale: 1, duration: 0.14, ease: "back.out(1.6)", immediateRender: false },
          group.start
        );

        // Per-word karaoke highlight synced deterministically
        group.words.forEach((w, wi) => {
          const wordEl = document.getElementById("cw-" + gi + "-" + wi);
          if (!wordEl) return;
          const dur = Math.max(0.08, w.end - w.start);
          tl.to(wordEl, { color: activeColor, scale: 1.08, duration: Math.min(0.1, dur * 0.4), ease: "power2.out", immediateRender: false }, w.start);
          tl.to(wordEl, { color: restColor, scale: 1, duration: 0.1, ease: "power2.in", immediateRender: false }, w.end);
        });

        // Clean exit & opacity kill
        const nextStart = gi < GROUPS.length - 1 ? GROUPS[gi + 1].start : group.end + 0.3;
        const exitTime = Math.min(group.end, nextStart - 0.08);
        tl.to(groupEl, { opacity: 0, y: -10, duration: 0.1, ease: "power2.in", immediateRender: false }, Math.max(group.start + 0.05, exitTime));
        tl.set(groupEl, { opacity: 0 }, Math.max(group.start + 0.16, exitTime + 0.1));
      });

      window.__timelines["captions"] = tl;
    </script>
  </div>
</template>
</body>
</html>
`;
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildHostIndexHtml({
  title,
  width,
  height,
  duration,
  fps,
  videoSrc,
  hasAudio,
  stylePreset = 'bold',
  position = 'bottom',
  fontSize,
  accentColor = '#FACC15',
  textColor = '#FFFFFF'
}) {
  const isPortrait = height > width;
  const baseFontSize = fontSize || (isPortrait ? 58 : 48);
  const varsJson = JSON.stringify([
    { id: 'accentColor', type: 'color', label: 'Highlight Color', default: stylePreset === 'light' && accentColor === '#FACC15' ? '#155DFC' : accentColor },
    { id: 'textColor', type: 'color', label: 'Caption Text Color', default: stylePreset === 'light' ? '#0F172A' : textColor },
    { id: 'captionSize', type: 'number', label: 'Font Size (px)', default: baseFontSize, min: 24, max: 110, step: 2, unit: 'px' }
  ]);

  return `<!DOCTYPE html>
<html lang="en" data-composition-variables='${varsJson}'>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=${width}, height=${height}" />
  <title>${escapeHtml(title)}</title>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/gsap/3.12.5/gsap.min.js"></script>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #000000;
    }
    #root {
      position: relative;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: #000000;
    }
    #source-video {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    [data-composition-id="main"] > div[data-composition-src] {
      position: absolute;
      inset: 0;
    }
  </style>
</head>
<body>
  <div id="root"
       data-composition-id="main"
       data-width="${width}"
       data-height="${height}"
       data-duration="${duration}"
       data-fps="${fps}"
       data-layout-allow-overlap="true"
       data-layout-allow-occlusion="true">

    <video id="source-video"
           class="clip"
           src="${videoSrc}"
           playsinline
           ${hasAudio ? 'data-has-audio="true"' : 'muted'}
           data-start="0"
           data-duration="${duration}"
           data-track-index="1"
           data-volume="1"></video>

    <div id="slot-captions"
         data-composition-id="captions"
         data-composition-src="compositions/captions.html"
         data-track-kind="captions"
         data-start="0"
         data-duration="${duration}"
         data-track-index="2"
         data-width="${width}"
         data-height="${height}"></div>
  </div>

  <script>
    const mainTl = gsap.timeline({ paused: true });
    window.__timelines["main"] = mainTl;
  </script>
</body>
</html>
`;
}

export async function syncProjectCaptions(projectDir, opts = {}) {
  const transcriptPath = path.join(projectDir, 'transcript.json');
  const indexHtmlPath = path.join(projectDir, 'index.html');
  if (!fs.existsSync(transcriptPath)) {
    throw new Error(`transcript.json not found in ${projectDir}`);
  }
  const words = parseSubtitleFile(transcriptPath);
  const fullText = words.map((w) => w.text).join(' ');
  const scriptInfo = detectScript(fullText);
  const fontFace = await ensureScriptFont(scriptInfo, projectDir);

  let width = opts.width || 1080;
  let height = opts.height || 1920;
  let duration = opts.duration || 10;

  if ((!opts.width || !opts.height || !opts.duration) && fs.existsSync(indexHtmlPath)) {
    const html = fs.readFileSync(indexHtmlPath, 'utf8');
    const wMatch = html.match(/data-width="(\d+)"/);
    const hMatch = html.match(/data-height="(\d+)"/);
    const dMatch = html.match(/data-duration="([\d.]+)"/);
    if (wMatch && !opts.width) width = Number(wMatch[1]);
    if (hMatch && !opts.height) height = Number(hMatch[1]);
    if (dMatch && !opts.duration) duration = Number(dMatch[1]);
  }

  const isPortrait = height > width;
  const groups = groupWords(words, {
    maxWords: isPortrait ? 4 : 7,
    maxChars: isPortrait ? 26 : 46
  });

  const captionsHtml = buildCaptionsHtml({
    width,
    height,
    duration,
    groups,
    stylePreset: opts.stylePreset || 'bold',
    position: opts.position || 'bottom',
    fontSize: opts.fontSize,
    accentColor: opts.accentColor || '#FACC15',
    textColor: opts.textColor || '#FFFFFF',
    fontFace,
    rtl: Boolean(scriptInfo?.rtl)
  });

  fs.mkdirSync(path.join(projectDir, 'compositions'), { recursive: true });
  fs.writeFileSync(path.join(projectDir, 'compositions', 'captions.html'), captionsHtml, 'utf8');
  return { wordCount: words.length, groupCount: groups.length, fontFamily: fontFace?.family || 'Montserrat' };
}

// Run as standalone CLI when executed directly (`npm run sync` inside project)
const isDirect = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirect) {
  const projectDir = process.cwd();
  const cfgPath = path.join(projectDir, 'caption-config.json');
  const cfg = fs.existsSync(cfgPath) ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : {};
  syncProjectCaptions(projectDir, cfg).then((res) => {
    console.log(`Synced captions: ${res.wordCount} words -> ${res.groupCount} groups (font: ${res.fontFamily})`);
  });
}
