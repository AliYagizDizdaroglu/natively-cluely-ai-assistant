// stub for a cmd-syntax dry run of launch-smoke-hedge.cmd - never touches the real app.
const cmd = process.argv[2];
console.log(`STUB interview60.run.mjs invoked with: ${cmd}`);
if (cmd === 'app:stop') {
    console.log('APP STOP  killed 0 process(es) of this checkout');
}
process.exit(0);
