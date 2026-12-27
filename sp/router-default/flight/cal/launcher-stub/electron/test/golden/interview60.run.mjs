// stub harness. The marker the launcher greps for: process.on('exit', appStop)
const a = process.argv[2];
process.exit(a === 'wav:check' ? (process.env.STUB_WAVCHECK === 'fail' ? 1 : 0) : 0);
