import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(process.argv[2], { readOnly: true });
console.log(db.prepare("select name from sqlite_master where type='table'").all().map(r => r.name).join(','));
console.log(db.prepare("select type, count(*) n, sum(ai_response is not null and ai_response<>'') nn from ai_interactions group by type").all());
console.log(db.prepare("pragma table_info(ai_interactions)").all().map(r => r.name).join(','));
