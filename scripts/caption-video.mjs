#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync, execSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import {
  buildHostIndexHtml,
  parseSubtitleFile,
  syncProjectCaptions
} from '../_subtitle-template/sync-captions.mjs';

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    input: { type: 'string', short: 'i' },
    srt: { type: 'string' },
    vtt: { type: 'string' },
    transcript: { type: 'string' },
    lang: { type: 'string', short: 'l', default: 'auto' },
    model: { type: 'string', short: 'm' },
    style: { type: 'string', short: 's', default: 'bold' },
    pos: { type: 'string', short: 'p', default: 'bottom' },
    accent: { type: 'string' },
    size: { type: 'string' },
    name: { type: 'string', short: 'n' },
    quality: { type: 'string', default: 'looks' },
    'no-render': { type: 'boolean', default: false },
    overwrite: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false }
  }
});

if (args.help || (!args.input && positionals.length === 0)) {
  console.log(`
Zero-AI Video Subtitle Tool (English, Hindi & Gujarati)
Usage:
  npm run caption -- <video-file> [options]

Options:
  --lang, -l <lang>     Language: auto | english (en) | hindi (hi) | gujarati (gu) [default: auto]
  --model, -m <name>    Whisper model: tiny, base, small, medium, large-v3 [auto-picks base for en, small for hi/gu]
  --srt <path>          Import an existing .srt / .vtt / .json subtitle file (skips speech recognition)
  --style, -s <preset>  Caption style: bold | pill | clean | light [default: bold]
  --pos, -p <position>  Placement: bottom | center | top [default: bottom]
  --accent <hex>        Highlight color hex (e.g. #FACC15 or #155DFC)
  --size <px>           Override font size in pixels
  --name, -n <slug>     Custom project folder name under projects/
  --quality <level>     Render quality: draft | looks | delivery [default: looks]
  --no-render           Build & check project without rendering MP4 (review in Studio first)

Examples:
  npm run caption -- "raw-clips/talk.mp4" --lang hindi --style bold
  npm run caption -- "raw-clips/clip.mp4" --lang gu --style pill
  npm run caption -- "C:\\Videos\\demo.mp4" --srt "C:\\Videos\\subs.srt"
`);
  process.exit(args.help ? 0 : 1);
}

const LANG_ALIASES = {
  auto: 'auto',
  en: 'en',
  english: 'en',
  eng: 'en',
  hi: 'hi',
  hindi: 'hi',
  hin: 'hi',
  gu: 'gu',
  gujarati: 'gu',
  guj: 'gu'
};

const normalizedLang = LANG_ALIASES[String(args.lang || 'auto').toLowerCase()];
if (!normalizedLang) {
  console.error(`Error: Unsupported language "${args.lang}". Allowed: english (en), hindi (hi), gujarati (gu), auto`);
  process.exit(1);
}
const chosenModel = args.model || (normalizedLang === 'hi' || normalizedLang === 'gu' ? 'small' : 'base');

const rawVideoPath = path.resolve(args.input || positionals[0]);
if (!fs.existsSync(rawVideoPath)) {
  console.error(`Error: Video file not found: ${rawVideoPath}`);
  process.exit(1);
}

const validStyles = ['bold', 'pill', 'clean', 'light'];
if (!validStyles.includes(args.style)) {
  console.error(`Error: Invalid --style "${args.style}". Choose: ${validStyles.join(', ')}`);
  process.exit(1);
}

const rootDir = path.resolve(import.meta.dirname, '..');
const tplDir = path.join(rootDir, '_subtitle-template');
const projectsDir = path.join(rootDir, 'projects');

function probeVideo(videoPath) {
  const out = execFileSync(
    'ffprobe',
    [
      '-v', 'error',
      '-show_entries', 'stream=codec_type,width,height,r_frame_rate,tags:stream_side_data=rotation',
      '-show_entries', 'format=duration',
      '-of', 'json',
      videoPath
    ],
    { encoding: 'utf8' }
  );
  const info = JSON.parse(out);
  const streams = info.streams || [];
  const vStream = streams.find((s) => s.codec_type === 'video');
  if (!vStream) throw new Error('No video stream found in input file.');
  const hasAudio = streams.some((s) => s.codec_type === 'audio');

  let width = Number(vStream.width) || 1080;
  let height = Number(vStream.height) || 1920;

  let rot = 0;
  if (vStream.tags && vStream.tags.rotate) rot = Number(vStream.tags.rotate);
  if (Array.isArray(vStream.side_data_list)) {
    for (const sd of vStream.side_data_list) {
      if (sd.rotation != null) rot = Number(sd.rotation);
    }
  }
  if (Math.abs(rot) === 90 || Math.abs(rot) === 270) {
    [width, height] = [height, width];
  }

  let fps = 30;
  if (vStream.r_frame_rate && vStream.r_frame_rate.includes('/')) {
    const [num, den] = vStream.r_frame_rate.split('/').map(Number);
    if (den > 0) fps = Math.round(num / den);
  }
  fps = Math.min(60, Math.max(24, fps || 30));

  const duration = Math.max(0.5, Number(Number(info.format?.duration || 5).toFixed(2)));
  return { width, height, fps, duration, hasAudio };
}

function linkDir(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (fs.existsSync(dst)) return;
  if (process.platform === 'win32') {
    execSync(`cmd /c mklink /J "${dst}" "${src}"`, { stdio: 'ignore' });
  } else {
    fs.symlinkSync(src, dst, 'dir');
  }
}

function ensureWhisperModel(modelName) {
  const modelsDir = path.join(os.homedir(), '.cache', 'hyperframes', 'whisper', 'models');
  fs.mkdirSync(modelsDir, { recursive: true });
  const modelFile = path.join(modelsDir, `ggml-${modelName}.bin`);
  if (fs.existsSync(modelFile) && fs.statSync(modelFile).size > 1_000_000) {
    return modelFile;
  }
  const url = `https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-${modelName}.bin`;
  console.log(`Downloading Whisper multilingual model "${modelName}" (one-time cache)...`);
  const tmpFile = `${modelFile}.part`;
  if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
  const curlBin = process.platform === 'win32' ? 'curl.exe' : 'curl';
  execFileSync(curlBin, ['-L', '-sS', url, '-o', tmpFile], { stdio: 'inherit', timeout: 600_000 });
  if (!fs.existsSync(tmpFile) || fs.statSync(tmpFile).size < 1_000_000) {
    throw new Error(`Failed downloading model ${modelName} from ${url}`);
  }
  fs.renameSync(tmpFile, modelFile);
  return modelFile;
}

function ffmpegHasWhisper() {
  try {
    const filters = execFileSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    return /\bwhisper\b/.test(filters);
  } catch {
    return false;
  }
}

function transcribeLocal(videoPath, targetDir, { model, lang, hfBin }) {
  if (ffmpegHasWhisper()) {
    const rawOutPath = path.join(targetDir, 'whisper_raw.json');
    const modelPath = ensureWhisperModel(model);
    const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:');
    const langArg = !lang || lang === 'auto' ? 'auto' : lang;
    const flt = `whisper=model='${esc(modelPath)}':language=${langArg}:format=json:destination='${esc(rawOutPath)}':use_gpu=false`;
    console.log(`Transcribing audio locally via FFmpeg Whisper (model: ${model}, lang: ${langArg})...`);
    execFileSync('ffmpeg', ['-y', '-i', videoPath, '-vn', '-af', flt, '-f', 'null', '-'], {
      stdio: ['ignore', 'ignore', 'pipe'],
      timeout: 1_800_000
    });
    const words = fs.existsSync(rawOutPath) ? parseSubtitleFile(rawOutPath) : [];
    if (fs.existsSync(rawOutPath)) fs.unlinkSync(rawOutPath);
    return words;
  }

  console.log(`Transcribing audio via HyperFrames CLI (model: ${model}, lang: ${lang || 'auto'})...`);
  const cliArgs = ['transcribe', videoPath, '--dir', targetDir, '--model', model];
  if (lang && lang !== 'auto') cliArgs.push('--language', lang);
  execFileSync(hfBin, cliArgs, { cwd: targetDir, stdio: 'inherit', timeout: 1_800_000 });
  const trPath = path.join(targetDir, 'transcript.json');
  return fs.existsSync(trPath) ? parseSubtitleFile(trPath) : [];
}

async function main() {
  const baseSlug = (args.name || `${path.basename(rawVideoPath, path.extname(rawVideoPath))}-captioned`)
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'captioned-video';

  let slug = baseSlug;
  let targetDir = path.join(projectsDir, slug);
  if (!args.overwrite) {
    let n = 2;
    while (fs.existsSync(targetDir)) {
      slug = `${baseSlug}-${n++}`;
      targetDir = path.join(projectsDir, slug);
    }
  } else if (fs.existsSync(targetDir)) {
    throw new Error(`Project projects/${slug} already exists (remove --overwrite safety or pass a new --name).`);
  }

  console.log(`\n[1/5] Probing input video: ${path.basename(rawVideoPath)}`);
  const meta = probeVideo(rawVideoPath);
  console.log(`      ${meta.width}x${meta.height} · ${meta.fps}fps · ${meta.duration}s · audio=${meta.hasAudio}`);

  console.log(`[2/5] Creating project folder: projects/${slug}`);
  fs.mkdirSync(projectsDir, { recursive: true });
  fs.cpSync(tplDir, targetDir, { recursive: true });

  // Copy agent rules from _template/ so every project works with any AI tool too
  const baseTemplateDir = path.join(rootDir, '_template');
  for (const item of ['AGENTS.md', 'CLAUDE.md', '.cursorrules', '.windsurfrules', '.cursor', '.github']) {
    const src = path.join(baseTemplateDir, item);
    const dst = path.join(targetDir, item);
    if (fs.existsSync(src)) fs.cpSync(src, dst, { recursive: true });
  }

  const pkgPath = path.join(targetDir, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  pkg.name = slug;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');

  const metaPath = path.join(targetDir, 'meta.json');
  fs.writeFileSync(
    metaPath,
    JSON.stringify({ id: 'main', name: `${path.basename(rawVideoPath)} (Subtitled)`, createdAt: new Date().toISOString() }, null, 2) + '\n'
  );

  for (const d of ['compositions', 'assets/clips', 'assets/fonts', 'renders', 'snapshots']) {
    fs.mkdirSync(path.join(targetDir, d), { recursive: true });
  }

  const ext = path.extname(rawVideoPath) || '.mp4';
  const relVideoSrc = `assets/clips/input${ext}`;
  const copiedVideoPath = path.join(targetDir, relVideoSrc);
  fs.copyFileSync(rawVideoPath, copiedVideoPath);

  if (fs.existsSync(path.join(rootDir, 'node_modules'))) {
    linkDir(path.join(rootDir, 'node_modules'), path.join(targetDir, 'node_modules'));
  }
  if (fs.existsSync(path.join(rootDir, '.agents'))) {
    linkDir(path.join(rootDir, '.agents'), path.join(targetDir, '.agents'));
    linkDir(path.join(rootDir, '.agents', 'skills'), path.join(targetDir, '.claude', 'skills'));
  }

  const hfBin = path.join(rootDir, 'node_modules', '.bin', process.platform === 'win32' ? 'hyperframes.cmd' : 'hyperframes');

  console.log(`[3/5] Preparing transcript...`);
  const subInput = args.srt || args.vtt || args.transcript;
  let words = [];
  if (subInput) {
    const subPath = path.resolve(subInput);
    if (!fs.existsSync(subPath)) throw new Error(`Subtitle file not found: ${subPath}`);
    words = parseSubtitleFile(subPath);
    console.log(`      Imported ${words.length} timed words from ${path.basename(subPath)}`);
  } else {
    if (!meta.hasAudio) {
      throw new Error('Input video has no audio track. Provide subtitles using --srt <file.srt>.');
    }
    words = transcribeLocal(copiedVideoPath, targetDir, { model: chosenModel, lang: normalizedLang, hfBin });
    console.log(`      Transcribed ${words.length} timed words.`);
  }

  fs.writeFileSync(path.join(targetDir, 'transcript.json'), JSON.stringify(words, null, 2) + '\n', 'utf8');

  const fontSizeNum = args.size ? Number(args.size) : undefined;
  const accentColor = args.accent || (args.style === 'light' ? '#155DFC' : '#FACC15');
  const captionConfig = {
    width: meta.width,
    height: meta.height,
    duration: meta.duration,
    stylePreset: args.style,
    position: args.pos,
    fontSize: fontSizeNum,
    accentColor,
    textColor: args.style === 'light' ? '#0F172A' : '#FFFFFF'
  };
  fs.writeFileSync(path.join(targetDir, 'caption-config.json'), JSON.stringify(captionConfig, null, 2) + '\n');

  const hostHtml = buildHostIndexHtml({
    title: `${path.basename(rawVideoPath)} — Subtitled`,
    width: meta.width,
    height: meta.height,
    duration: meta.duration,
    fps: meta.fps,
    videoSrc: relVideoSrc,
    hasAudio: meta.hasAudio,
    ...captionConfig
  });
  fs.writeFileSync(path.join(targetDir, 'index.html'), hostHtml, 'utf8');

  console.log(`[4/5] Building subtitle composition & validating...`);
  const syncInfo = await syncProjectCaptions(targetDir, captionConfig);
  console.log(`      Generated ${syncInfo.groupCount} caption cards (font: ${syncInfo.fontFamily})`);

  if (process.platform === 'win32') {
    execSync(`"${hfBin}" check`, { cwd: targetDir, stdio: 'inherit' });
  } else {
    execFileSync(hfBin, ['check'], { cwd: targetDir, stdio: 'inherit' });
  }

  if (args['no-render']) {
    console.log(`\nProject ready (render skipped via --no-render):`);
    console.log(`  cd projects/${slug}`);
    console.log(`  npm run dev     # Edit text/styles in Studio`);
    console.log(`  npm run render  # Export MP4\n`);
    return;
  }

  console.log(`[5/5] Rendering subtitled video (${args.quality})...`);
  const outMp4 = `renders/${slug}.mp4`;
  if (process.platform === 'win32') {
    execSync(`"${hfBin}" render --quality ${args.quality} --output ${outMp4}`, { cwd: targetDir, stdio: 'inherit' });
  } else {
    execFileSync(hfBin, ['render', '--quality', args.quality, '--output', outMp4], { cwd: targetDir, stdio: 'inherit' });
  }

  console.log(`\nDone! Subtitled video saved to:`);
  console.log(`  ${path.join(targetDir, outMp4)}`);
  console.log(`\nWant to adjust caption text or colors?`);
  console.log(`  1. Edit projects/${slug}/transcript.json and run: npm run sync`);
  console.log(`  2. Or open Studio: cd projects/${slug} && npm run dev\n`);
}

main().catch((err) => {
  console.error('\nCaption error:', err.message || err);
  process.exit(1);
});
