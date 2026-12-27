// A fake machine for the probe and run tests: scripted GPU temperature, thermal samples, private MB, void hooks. No process, no nvidia-smi.
export function fakeEnv(o = {}) {
  const temps = o.temps ?? [60]; let ti = 0; const calls = { cool: 0, thermal: 0 }; let voidReason = null;
  return {
    calls, setVoid: (v) => { voidReason = v; },
    gpuTempC: async () => { calls.cool++; return typeof temps === 'function' ? temps() : temps[Math.min(ti++, temps.length - 1)]; },
    thermal: async () => { calls.thermal++; return { tempC: 60, smClockMHz: 1900, swThermalSlowdown: false, powerW: 100, vramMiB: o.vramMiB ?? 12000 }; },
    voidReason: () => (typeof o.voidReason === 'function' ? o.voidReason() : voidReason),
    privateMB: async () => o.privateMB ?? 20000, vramPeakMiB: async () => o.vramPeak ?? 13000,
  };
}
export const noSleep = async () => {};
