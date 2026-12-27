// Per backup delivery: delay after the last voice stop, and order against 4 Live's tool call. usage: node detail.cjs <run>
const fs = require('fs'), path = require('path');
const d = JSON.parse(fs.readFileSync(path.join(__dirname, 'out-' + (process.env.COMMIT || '8e90def3'), `events-${process.argv[2]}.json`)));
for (const e of d.events) {
  if (e.k !== 'delivered' || e.src !== 'live') continue;
  const c = [...d.clips].reverse().find(c => c.start <= e.t) || d.clips[0];
  const voice = d.events.filter(x => x.k === 'voice' && x.t <= e.t).pop();
  const off = d.events.filter(x => x.k === 'voice' && !x.on && x.t <= e.t).pop();
  const turns = d.events.filter(x => x.k === 'turn' && Math.abs(x.t - e.t) < 8000).sort((a, b) => Math.abs(a.t - e.t) - Math.abs(b.t - e.t));
  const tk = d.events.filter(x => x.k === 'takeover' && x.t <= e.t).pop();
  console.log(c.id, tk.reason, 'words=' + e.w.length, 'voice_on=' + voice.on, 'after_stop_ms=' + Math.round(e.t - off.at), 'vs_tool_call_ms=' + (turns.length ? e.t - turns[0].t : 'none'));
}
