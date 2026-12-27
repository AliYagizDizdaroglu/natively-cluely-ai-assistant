// is the Gemini key accepted? prints status only, never the key
const k=process.env.GEMINI_API_KEY;console.log('present',!!k);const r=await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1',{headers:{'x-goog-api-key':k??''}});console.log('status',r.status);
