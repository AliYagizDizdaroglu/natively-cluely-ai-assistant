// q4-1210 video-call stand-in: counts frames from the camera track (MediaStreamTrackProcessor readable, transferred from the page) and POSTs the count.
let frames = 0, label = '';
async function post() {
  try { await fetch('/hb', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ frames, t: Date.now(), label }) }); } catch (e) { /* server down: the harness sees a stale heartbeat */ }
  postMessage({ frames });
}
onmessage = async (e) => {
  label = String(e.data.label || '').slice(0, 100);
  const reader = e.data.readable.getReader();
  setInterval(post, 5000); post();
  for (;;) { const { value, done } = await reader.read(); if (done) break; frames++; value.close(); }
};
