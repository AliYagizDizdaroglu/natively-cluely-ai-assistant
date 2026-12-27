// holds argv[2] GB of touched private memory until killed (random pages so memory compression can't fold them)
import { randomFillSync } from 'node:crypto';
const gb = Number(process.argv[2]); const held = [];
for (let i = 0; i < gb * 4; i++) { const b = Buffer.allocUnsafeSlow(256 * 1024 * 1024); randomFillSync(b); held.push(b); }
console.log('HELD', gb); setInterval(() => held.length, 60000);
