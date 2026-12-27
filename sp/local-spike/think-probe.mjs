// Calibration: does Spark think when asked think:"low", and not when think:false? Prints counts only.
for (const think of ['low', false]) {
    const r = await fetch('http://127.0.0.1:11434/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: 'SparkLLM/Spark-X2.6-4B:q8_0', stream: false, think, options: { temperature: 0.4 }, messages: [{ role: 'user', content: 'In one sentence: what is a Python decorator?' }] }) });
    const j = await r.json(); const m = j.message || {};
    console.log(`think=${think}: thinking chars ${(m.thinking || '').length}, answer words ${(m.content || '').split(/\s+/).filter(Boolean).length}, eval tokens ${j.eval_count} ${j.error || ''}`);
}
