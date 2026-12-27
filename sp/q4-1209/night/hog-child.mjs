// q4-1209 night S1-P: the hog process itself (see hog.mjs). Started ONLY by the orchestrator's S1 step; never run by hand or by a test.
// usage: node hog-child.mjs --parent <pid> --pidfile <f> --status <f>
import { runHog, realHogDeps } from './hog.mjs';

const arg = (k) => process.argv[process.argv.indexOf(`--${k}`) + 1];
const deps = realHogDeps({ parent: Number(arg('parent')), pidFile: arg('pidfile'), statusFile: arg('status') });
await runHog(deps);
process.exit(0);
