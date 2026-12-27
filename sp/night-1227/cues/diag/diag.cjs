// One Opus session, through the grader token wrapper: codes which part of each question the cue lines miss. Prints exit/model only.
const fs=require('fs'),path=require('path'),{spawnSync}=require('child_process');
const cwd=path.join(__dirname,'g1'); fs.mkdirSync(cwd);
const fix=p=>path.resolve(p).replace(/\\/g,'/');
const rule=(t,p)=>{const m=/^([A-Za-z]):\/(.*)$/.exec(fix(p));return `${t}(//${m[1].toLowerCase()}/${m[2]})`};
const items=path.join(__dirname,'items.json'), out=path.join(__dirname,'codes.json');
const prompt=`Read the file ${items} . Each item is one turn of a spoken interview. The interviewer sometimes pauses mid-question, so the app answers the part before the pause as its own turn (earlier_question, earlier_answer; null when there was no split) and then answers the rest (question_sent_now is the ONLY text the app treated as the current question; it is a speech transcript). full_question is the whole scripted question. cue_lines are the short key lines shown above answer.
A "part" is one distinct thing a question asks for. For each item write these codes, judging only meaning, not wording:
 earlier_parts: number of parts asked by the stretch of full_question that is NOT in question_sent_now (0 when earlier_question is null or that stretch is only a lead-in asking nothing)
 earlier_is_question: true if earlier_question by itself asks something answerable
 earlier_in_cues: how many of the earlier_parts some cue line covers
 earlier_in_answer: how many of the earlier_parts the answer covers
 earlier_answered_before: how many of the earlier_parts earlier_answer already covers
 now_parts: number of parts asked by question_sent_now
 now_in_cues: how many of them some cue line covers
 now_in_answer: how many of them the answer covers
 now_needs_earlier: true if question_sent_now cannot be understood without the earlier stretch
Write ONE JSON object to ${out} mapping each item key to an object with exactly those nine fields. Do not read any other file, do not dispatch subagents, never print question or answer text. Reply with only the number of items coded.`;
const args=[path.join('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp','claude-grader.cjs'),'-p',prompt,'--model','claude-opus-5-6','--output-format','json','--permission-mode','dontAsk','--tools','Read,Write,Edit','--strict-mcp-config','--setting-sources','project,local','--allowed-tools',rule('Read',items),rule('Edit',out)];
const r=spawnSync(process.execPath,args,{cwd,encoding:'utf8',timeout:900000,maxBuffer:64<<20});
let j={};try{j=JSON.parse(r.stdout)}catch{}
console.log('exit',r.status,'models',Object.keys(j.modelUsage||{}).join(','),'out',fs.existsSync(out));
