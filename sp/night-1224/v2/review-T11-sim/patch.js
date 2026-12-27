const fs=require('fs');const f='fix/src/electron/services/spotter.ts';let s=fs.readFileSync('new/src/electron/services/spotter.ts','utf8').replace(/\r\n/g,'\n');const r=(a,b)=>{if(!s.includes(a))throw Error('missing '+a);s=s.replace(a,b);};
const on=process.argv[2]??'abc';
if(on.includes('a')) r("if (covering && !voiceSince(covering.dispatchedAt!)) callLine(","if (covering && !voiceSince(covering.dispatchedAt!)) { covering.called = true; callLine("), r("covering.id, after, 'no', 'answered');","covering.id, after, 'no', 'answered'); }");
if(on.includes('b')) r("const ASSUMED_BACK_MS = 1000;","const ASSUMED_BACK_MS = 600;");
if(on.includes('w')){ // word-timed instead of "never called"
 r("let lastDispatchAt = -Infinity;","let lastDispatchAt = -Infinity;\n    let newWordsAt: number | null = null;");
 r("(heardAt <= lastDispatchAt || (t !== null && t.dispatchedAt !== null && !t.called))","(newWordsAt === null || at - newWordsAt < 1000)");
 s=s.split("heardAt = at;").join("heardAt = at; newWordsAt ??= at;"); r("lastDispatchAt = at;","lastDispatchAt = at; newWordsAt = null;"); }
if(on.includes('p')){ // pending words needed to keep a call for a later turn
 r("let lastDispatchAt = -Infinity;","let lastDispatchAt = -Infinity;\n    let lastFinalAt = -Infinity;");
 r("t.finals.push(text);","t.finals.push(text); lastFinalAt = at;");
 r("        v.question = true;\n","        v.question = true;\n        if (cut && heardAt <= lastFinalAt && at - lastFinalAt < 3000 && !(open && open.finals.length)) { callLine('question', key, null, after, 'no', 'answered'); return; }\n");
}
fs.writeFileSync(f,s);
