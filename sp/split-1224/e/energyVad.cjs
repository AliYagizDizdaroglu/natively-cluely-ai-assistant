var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// electron/audio/energyVad.ts
var energyVad_exports = {};
__export(energyVad_exports, {
  createEnergyVad: () => createEnergyVad,
  frameDbfs: () => frameDbfs
});
module.exports = __toCommonJS(energyVad_exports);
function frameDbfs(pcm16, offset, samples) {
  let sumSquares = 0;
  for (let i = 0; i < samples; i++) {
    const sample = pcm16.readInt16LE(offset + i * 2);
    sumSquares += sample * sample;
  }
  const rms = Math.sqrt(sumSquares / samples);
  if (rms === 0) return -100;
  return 20 * Math.log10(rms / 32768);
}
function createEnergyVad(opts) {
  const frameMs = opts.frameMs ?? 20;
  const hangoverMs = opts.hangoverMs ?? 250;
  const marginDb = opts.marginDb ?? 10;
  const floorDbfs = opts.floorDbfs ?? -45;
  const historySec = opts.historySec ?? 30;
  const recentSec = opts.recentSec ?? 5;
  const frameSamples = Math.round(opts.sampleRate * frameMs / 1e3);
  const frameBytes = frameSamples * 2;
  const historyCapacity = Math.round(historySec * 1e3 / frameMs);
  const recentCapacity = Math.round(recentSec * 1e3 / frameMs);
  const history = [];
  const recent = [];
  let leftover = Buffer.alloc(0);
  let isSpeaking = false;
  let lastLoudEnd = -Infinity;
  function percentile(levels, p) {
    if (levels.length === 0) return -100;
    const sorted = [...levels].sort((a, b) => a - b);
    return sorted[Math.floor(p * sorted.length)];
  }
  function noiseFloor() {
    const quiet = percentile(history, 0.15);
    return recent.length < recentCapacity ? quiet : Math.max(quiet, percentile(recent, 0.02));
  }
  function threshold() {
    return Math.max(noiseFloor() + marginDb, floorDbfs);
  }
  function recordLevel(levels, capacity, level) {
    levels.push(level);
    if (levels.length > capacity) levels.shift();
  }
  function push(pcm16, at) {
    const working = leftover.length > 0 ? Buffer.concat([leftover, pcm16]) : pcm16;
    const n = Math.floor(working.length / frameBytes);
    leftover = Buffer.from(working.subarray(n * frameBytes));
    let lastTransition = null;
    for (let k = 0; k < n; k++) {
      const frameEnd = at - (n - 1 - k) * frameMs;
      const level = frameDbfs(working, k * frameBytes, frameSamples);
      const loud = level >= threshold();
      if (!loud) recordLevel(history, historyCapacity, level);
      recordLevel(recent, recentCapacity, level);
      if (loud) {
        lastLoudEnd = frameEnd;
        if (!isSpeaking) {
          isSpeaking = true;
          lastTransition = { speaking: true, changed: true, at: frameEnd };
        }
      } else if (isSpeaking && frameEnd - lastLoudEnd >= hangoverMs) {
        isSpeaking = false;
        lastTransition = { speaking: false, changed: true, at: lastLoudEnd };
      }
    }
    return lastTransition ?? { speaking: isSpeaking, changed: false, at };
  }
  return {
    push,
    speaking: () => isSpeaking,
    thresholdDbfs: () => threshold()
  };
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  createEnergyVad,
  frameDbfs
});
