// q4-1210 night step 1 (U1-P): the hog process itself (see hog.mjs). Started ONLY by the orchestrator's step 1; never run by hand or by a test.
// usage: node --expose-gc hog-child.mjs --parent <pid> --pidfile <f> --status <f> --ctl <f> [--cap <MB>]
import { runHog, realHogDeps } from './hog.mjs';

const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : undefined; };
const deps = realHogDeps({ parent: Number(arg('parent')), pidFile: arg('pidfile'), statusFile: arg('status'), ctlFile: arg('ctl'), capMB: arg('cap') });
await runHog(deps);
process.exit(0);
