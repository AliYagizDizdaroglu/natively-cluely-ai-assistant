// No-network preload for the calibration: fetch throws and counts; raw sockets, http(s).request and dns.lookup throw and count too.
// Every attempt appends a line to NONET_COUNT_FILE (so child processes are counted). Calibration asserts only the deliberate attempts happened.
import fs from 'node:fs';
import net from 'node:net';
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
const file = process.env.NONET_COUNT_FILE;
const hit = (kind) => { if (file) fs.appendFileSync(file, kind + '\n'); };
const fake = async () => { hit('fetch'); throw new Error('NONET: no network in calibration'); };
fake.__nonet = true;
globalThis.fetch = fake;
net.Socket.prototype.connect = function () { hit('socket'); throw new Error('NONET: socket'); };
http.request = () => { hit('http'); throw new Error('NONET: http'); };
https.request = () => { hit('https'); throw new Error('NONET: https'); };
dns.lookup = () => { hit('dns'); throw new Error('NONET: dns'); };
globalThis.__NONET__ = true;
