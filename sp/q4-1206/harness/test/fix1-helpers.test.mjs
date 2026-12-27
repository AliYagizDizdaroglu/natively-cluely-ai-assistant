// Fix round 1, should-fix 1: process selection by PID / command line, never by image name; NaN-safe nvidia-smi parsing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { selectOllamaRunnerPids, selectBonsaiPids, parseSmiNumber } from '../lib/real-helpers.mjs';

const procs = [
  { ProcessId: 10, Name: 'ollama.exe', CommandLine: '"C:\\Users\\x\\AppData\\Local\\Programs\\Ollama\\ollama.exe" serve', ExecutablePath: 'C:\\Users\\x\\AppData\\Local\\Programs\\Ollama\\ollama.exe' },
  { ProcessId: 11, Name: 'ollama app.exe', CommandLine: '"ollama app.exe"', ExecutablePath: 'C:\\Users\\x\\AppData\\Local\\Programs\\Ollama\\ollama app.exe' },
  { ProcessId: 12, Name: 'ollama.exe', CommandLine: '"C:\\Users\\x\\AppData\\Local\\Programs\\Ollama\\ollama.exe" runner --model blob --port 5555', ExecutablePath: 'C:\\Users\\x\\AppData\\Local\\Programs\\Ollama\\ollama.exe' },
  { ProcessId: 13, Name: 'llama-server.exe', CommandLine: 'llama-server.exe -m x', ExecutablePath: 'C:\\Users\\x\\AppData\\Local\\Programs\\Ollama\\lib\\ollama\\llama-server.exe' },
  { ProcessId: 14, Name: 'llama-server.exe', CommandLine: 'llama-server.exe -m Ternary --port 8091', ExecutablePath: 'C:\\Users\\sotka\\natively-models\\llama.cpp\\b12854\\llama-server.exe' },
  { ProcessId: 15, Name: 'Wow.exe', CommandLine: 'Wow.exe', ExecutablePath: 'C:\\Games\\Wow.exe' },
];
test('Ollama runner = ollama.exe with " runner" in its command line, or the bundled lib\\ollama\\llama-server.exe; never serve, the tray app or Bonsai', () => {
  assert.deepEqual(selectOllamaRunnerPids(procs).sort(), [12, 13]);
});
test('Bonsai = llama-server.exe under natively-models only (never Ollama\'s bundled one)', () => {
  assert.deepEqual(selectBonsaiPids(procs), [14]);
});
test('nvidia-smi output parsing is null-safe: missing/garbage -> NaN (the safe direction: memOk false)', () => {
  assert.ok(Number.isNaN(parseSmiNumber(null))); assert.ok(Number.isNaN(parseSmiNumber(undefined))); assert.ok(Number.isNaN(parseSmiNumber('')));
  assert.ok(Number.isNaN(parseSmiNumber('No devices were found'))); assert.equal(parseSmiNumber('9300\r\n'), 9300);
});
