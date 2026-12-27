// q4-1210 night: the two llama-server log counts of PREREG 1.2 (counts only; no line is ever printed or kept).
//   host allocation lines: `failed to allocate` / `out of memory` NOT mentioning CUDA, cuda, VRAM or device   -> criterion 1 (a RAM/commit failure)
//   VRAM lines: `cudaMalloc`, `CUDA error`, and `out of memory` / `failed to allocate` WITH CUDA / VRAM / device -> "VRAM fit failure" (INFRA, never criterion 1)
const GPU = /CUDA|cuda|VRAM|device/;
const HOST = /failed to allocate|out of memory/i;
export function countLog(text) {
  let hostAlloc = 0, vramLines = 0;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (!line) continue;
    if (/cudaMalloc|CUDA error/.test(line) || (HOST.test(line) && GPU.test(line))) vramLines++;
    else if (HOST.test(line)) hostAlloc++;
  }
  return { hostAlloc, vramLines };
}
