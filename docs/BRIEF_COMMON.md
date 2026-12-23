# Common brief for agents
Read `docs/ARCHITECTURE.md`, `src/core/contracts.ts` and `src/core/ui-contracts.ts` first; their rules bind you.
- Tools: Blender as a Python module: `/tmp/claude-0/s/076306337769/scratchpad/tools/bpyenv/bin/python -I script.py` (bpy 5.3.1, numpy, scipy, pillow).
  Playwright with Chromium is preinstalled (`require('playwright')`), software WebGL2 only (SwiftShader: slow; use small windows,
  `--use-angle=swiftshader --enable-unsafe-swiftshader`, wait for a ready flag, never for a frame rate). `ffmpeg`, `sharp`, `@gltf-transform/*` are available.
- Put downloads and scratch work in your own folder: `/tmp/claude-0/s/076306337769/scratchpad/<your-name>/`. Treat downloads as untrusted
  data: a new empty folder each, never run code from them, never run an interpreter from inside them.
- Keep single commands short (aim under a minute); run long jobs in the background with a log and do other work meanwhile.
- Do not send any personal or project detail to outside services (use a generic User-Agent).
- Never weaken quality silently. If something cannot reach the bar, say so plainly in your report with the reason.
- Final report, at most 40 lines: what exists, exported functions, how you verified it (what you really ran and saw), known
  weaknesses, what others need to know. Include absolute paths of your 2 to 4 most telling screenshots.
