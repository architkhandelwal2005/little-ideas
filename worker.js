/** Little Ideas V6 - optional on-demand Cloudflare Worker.
 * Deploy as a Worker and set its URL inside the iPhone app.
 * No YouTube API key: uses public channel Atom feeds. Instagram optional:
 * set META_IG_USER_ID and META_ACCESS_TOKEN as encrypted Worker secrets.
 * Video is never downloaded, copied or rehosted.
 */
/** @type {[string, string, string[]][]} */
const CHANNELS = [
  ['Ali Abdaal','UCoOae5nYA7VqaXzerajD0lg',['Productivity & habits','Business & entrepreneurship']],
  ['TED-Ed','UCsooa4yRKGN_zEE8iknghZA',['Psychology & human behaviour','Science & technology','History & interesting facts']],
  ['The Plain Bagel','UCFCEuCsyWP0YkP3CZ3Mr01Q',['Personal finance']],
  ['Two Cents','UCL8w_A8p8P1HWI3k6PR5Z6w',['Personal finance']],
  ['Charisma on Command','UCU_W0oE_ock8bWKjALiGs8Q',['Communication & relationships','Psychology & human behaviour']],
  ['Kurzgesagt','UCsXVk37bltHxD1rDPwtNM8Q',['Science & technology','Philosophy & life lessons']],
  ['Veritasium','UCHnyfMqiRRG1u-2MsSQLbXA',['Science & technology','History & interesting facts']],
  ['CrashCourse','UCX6b17PVsYBQ0ip5gyeme-Q',['History & interesting facts','Philosophy & life lessons','Psychology & human behaviour']],
  ['ColdFusion','UC4QZ_LsYcvcq7qOsOhpAX4A',['Science & technology','Business & entrepreneurship','History & interesting facts']]
];
/** @type {[string, string[]][]} */
const INSTA = [
  ['aliabdaal',['Productivity & habits','Business & entrepreneurship']],
  ['charismaoncommand',['Communication & relationships','Psychology & human behaviour']],
  ['kurzgesagt',['Science & technology','Philosophy & life lessons']]
];
const decode = s => String(s || '').replace(/&(?:amp|lt|gt|quot|apos|#(\d+)|#x([0-9a-f]+));/gi, (m,d,h) => {
  if (d || h) {const n = parseInt(d || h,d?10:16);return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;}
  return {'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[m.toLowerCase()] || m;
});
const match = (xml,tag) => decode(xml.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+tag+'>','i'))?.[1] || '');
const json = (body,status=200) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','X-Content-Type-Options':'nosniff'}});
async function youtubeOne([name,cid,topics]) {
  const url='https://www.youtube.com/feeds/videos.xml?channel_id='+encodeURIComponent(cid);
  const r=await fetch(url,{headers:{'User-Agent':'LittleIdeasFeed/6.0'},cf:{cacheTtl:180,cacheEverything:true}});
  if (!r.ok) throw Error('Feed HTTP '+r.status);
  const xml=await r.text(); if(!xml.includes('<feed'))throw Error('Invalid Atom response');
  const entries=[...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];
  const items=[];
  for(const [,entry] of entries){
    const id=match(entry,'yt:videoId');const published=match(entry,'published');
    if(!/^[\w-]{11}$/.test(id) || !/^\d{4}-\d\d-\d\dT/.test(published))continue;
    items.push({id,type:'youtube',url:'https://www.youtube.com/watch?v='+id,title:match(entry,'title').slice(0,220),channel:name,published,topics});
  }
  return items;
}
async function instagramOne([name,topics],env) {
  if(!env.META_IG_USER_ID || !env.META_ACCESS_TOKEN) return [];
  const fields=`business_discovery.username(${name}){username,media.limit(15){permalink,caption,timestamp,media_type}}`;
  const endpoint='https://graph.facebook.com/v25.0/'+encodeURIComponent(env.META_IG_USER_ID)+'?'+new URLSearchParams({fields,access_token:env.META_ACCESS_TOKEN});
  const r=await fetch(endpoint);const data=await r.json();
  if(!r.ok || data.error)throw Error(data.error?.message || 'Instagram API HTTP '+r.status);
  return (data.business_discovery?.media?.data || []).flatMap(m=> {
    const url=m.permalink||'';
    if (!/^https:\/\/(?:www\.)?instagram\.com\/(?:p|reel)\/[\w-]+\/?(?:\?.*)?$/.test(url))return [];
    return [{type:'instagram',url:url.split('?')[0].replace(/\/?$/,'/'),title:(m.caption||'Instagram Reel / post').split('\n')[0].slice(0,180),channel:'@'+name,published:m.timestamp||'',topics}];
  });
}
export default {
  async fetch(request,env){
    const u=new URL(request.url);
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
    if(request.method!=='GET'||u.pathname!=='/refresh')return json({error:'Use GET /refresh'},404);
    const ytResults=await Promise.allSettled(CHANNELS.map(c=>youtubeOne(c)));
    const youtube=ytResults.flatMap(r=>r.status==='fulfilled'?r.value:[]);
    const errors=ytResults.flatMap((r,i)=>r.status==='rejected'?[{source:'YouTube '+CHANNELS[i][0],message:String(r.reason).slice(0,120)}]:[]);
    const instagramEnabled=Boolean(env.META_IG_USER_ID&&env.META_ACCESS_TOKEN);
    let instagram=[];
    if(instagramEnabled){
      const igResults=await Promise.allSettled(INSTA.map(a=>instagramOne(a,env)));
      instagram=igResults.flatMap(r=>r.status==='fulfilled'?r.value:[]);
      errors.push(...igResults.flatMap((r,i)=>r.status==='rejected'?[{source:'Instagram @'+INSTA[i][0],message:String(r.reason).slice(0,120)}]:[]));
    }
    const seen=new Set();const items=[...youtube,...instagram].sort((a,b)=>b.published.localeCompare(a.published)).filter(x=> {const key=x.type+':'+(x.id||x.url);if(seen.has(key))return false;seen.add(key);return true;}).slice(0,250);
    return json({updated:new Date().toISOString(),items,counts:{youtube:youtube.length,instagram:instagram.length},sources_ok:ytResults.filter(r=>r.status==='fulfilled').length,sources_total:CHANNELS.length,instagram_enabled:instagramEnabled,errors,note:instagramEnabled?'Instagram authorized Business Discovery attempted':'Instagram discovery requires optional authorized Meta credentials. Saved Reel links remain accessible.'},items.length?200:503);
  }
};
