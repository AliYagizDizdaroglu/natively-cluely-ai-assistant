const r=JSON.parse(require('fs').readFileSync('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/bundle-1/bench/runs/b1c1.json','utf8'));
for(const [id,v] of Object.entries(r)) console.log(id,v.level,v.class,v.route,'|',v.q);
