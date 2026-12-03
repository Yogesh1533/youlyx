// Local FFmpeg Shorts Clipper Helper (zero external deps, shell: false, strict path containment)

import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const ALLOWED_VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v']);

export function findFfmpegBinary() {
  const candidates = [
    process.env.YOULYX_FFMPEG_PATH,
    'ffmpeg',
    '/opt/homebrew/bin/ffmpeg',
    '/usr/local/bin/ffmpeg',
    '/usr/bin/ffmpeg'
  ].filter(Boolean);

  for (const bin of candidates) {
    try {
      const check = spawnSync(bin, ['-version'], {
        encoding: 'utf8',
        timeout: 2500,
        windowsHide: true
      });
      if (check.status === 0) {
        const firstLine = String(check.stdout || '').split(/\r?\n/)[0] || 'ffmpeg';
        return { available: true, binary: bin, version: firstLine.trim() };
      }
    } catch {
      // Try next candidate
    }
  }
  return {
    available: false,
    binary: '',
    version: '',
    installHint: 'Install FFmpeg locally (e.g. `brew install ffmpeg` on macOS or `apt install ffmpeg` on Linux).'
  };
}

export function sanitizeOutputBasename(raw = 'youlyx-short') {
  const clean = String(raw || 'youlyx-short')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || `youlyx-short-${Date.now()}`;
}

export function buildVerticalClipArgs({
  inputPath,
  outputPath,
  startSec = 0,
  durationSec = 30,
  cropMode = 'center'
} = {}) {
  const safeStart = Math.max(0, Math.min(86400, Number(startSec) || 0));
  const safeDuration = Math.max(3, Math.min(180, Number(durationSec) || 30));

  const vf =
    cropMode === 'blur-bg'
      ? 'split[bg][fg];[bg]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=20:5[bgb];[fg]scale=1080:-2[fgs];[bgb][fgs]overlay=(W-w)/2:(H-h)/2'
      : 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920';

  return [
    '-y',
    '-ss',
    String(safeStart),
    '-t',
    String(safeDuration),
    '-i',
    String(inputPath),
    '-vf',
    vf,
    '-c:v',
    'libx264',
    '-preset',
    'fast',
    '-crf',
    '22',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    String(outputPath)
  ];
}

export async function runLocalClipExport({
  inputPath,
  startSec = 0,
  durationSec = 30,
  outputName = 'short-clip',
  cropMode = 'center',
  exportsDir
} = {}) {
  const ff = findFfmpegBinary();
  if (!ff.available) {
    return { ok: false, error: ff.installHint, ffmpegAvailable: false };
  }

  const resolvedInput = path.resolve(String(inputPath || '').trim());
  const ext = path.extname(resolvedInput).toLowerCase();
  if (!resolvedInput || !ALLOWED_VIDEO_EXTS.has(ext) || !fs.existsSync(resolvedInput)) {
    return {
      ok: false,
      error: 'Provide an existing local video file (.mp4, .mov, .mkv, .webm, or .m4v).'
    };
  }

  const stat = fs.statSync(resolvedInput);
  if (!stat.isFile()) {
    return { ok: false, error: 'Input path must point to a video file.' };
  }

  const outDir = path.resolve(exportsDir || path.join(process.cwd(), 'exports'));
  fs.mkdirSync(outDir, { recursive: true });

  const safeBase = sanitizeOutputBasename(outputName);
  const outputPath = path.join(outDir, `${safeBase}.mp4`);
  if (!outputPath.startsWith(`${outDir}${path.sep}`)) {
    return { ok: false, error: 'Invalid output filename.' };
  }

  const args = buildVerticalClipArgs({
    inputPath: resolvedInput,
    outputPath,
    startSec,
    durationSec,
    cropMode
  });

  return new Promise((resolve) => {
    const proc = spawn(ff.binary, args, { shell: false, windowsHide: true });
    let stderr = '';
    proc.stderr?.on('data', (d) => {
      stderr += d.toString('utf8').slice(-400);
    });
    proc.on('error', (err) => {
      resolve({ ok: false, error: String(err?.message || 'FFmpeg execution failed.') });
    });
    proc.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputPath)) {
        resolve({
          ok: true,
          outputPath,
          sizeBytes: fs.statSync(outputPath).size,
          commandPreview: `ffmpeg ${args.join(' ')}`
        });
      } else {
        resolve({
          ok: false,
          error: `FFmpeg exited with code ${code}: ${stderr.trim().slice(-200)}`
        });
      }
    });
  });
}
