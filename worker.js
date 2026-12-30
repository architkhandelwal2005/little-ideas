/** Little Ideas V6 - curated Cloudflare Worker.
 * No YouTube API key: uses public channel Atom feeds. Instagram discovery is disabled.
 * Video is never downloaded, copied or rehosted.
 */
/** @type {[string, string, string[], 'book'|'speaker'][]} */
const CHANNELS = [
  ['Penguin Books UK','UChTmMMt5nuRBEdmCItFHmAw',['Philosophy & life lessons','Psychology & human behaviour'],'book'],
  ['Penguin Random House','UC4OnzY1OgwUE0XPAHpqlcvQ',['Philosophy & life lessons','Psychology & human behaviour'],'book'],
  ['Simon & Schuster Books','UC76b6XAkcfMLqgCV4xBuoTQ',['Philosophy & life lessons','History & interesting facts'],'book'],
  ['Talks at Google','UCbmNph6atAoGfqLoCL_duAg',['Science & technology','Philosophy & life lessons'],'book'],
  ['Big Think','UCvQECJukTDE2i6aCoMnS-Vg',['Psychology & human behaviour','Philosophy & life lessons'],'speaker'],
  ['The Royal Institution','UCYeF244yNGuFefuFKqxIAXw',['Science & technology','History & interesting facts'],'speaker'],
  ['TED','UCAuUUnT6oDeKwE6v1NGQxug',['Communication & relationships','Science & technology'],'speaker']
];
const decode = s => String(s || '').replace(/&(?:amp|lt|gt|quot|apos|#(\d+)|#x([0-9a-f]+));/gi, (m,d,h) => {
  if (d || h) {const n = parseInt(d || h,d?10:16);return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;}
  return {'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[m.toLowerCase()] || m;
});
const match = (xml,tag) => decode(xml.match(new RegExp('<'+tag+'(?:\\s[^>]*)?>([\\s\\S]*?)<\\/'+tag+'>','i'))?.[1] || '');
const json = (body,status=200,cache=false) => new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':cache?'public, max-age=300':'no-store','Access-Control-Allow-Origin':'*','X-Content-Type-Options':'nosniff'}});
const PROMO = /\b(?:trailer|cover reveal|cover stories|pitch your book|book quiz|best of|giftmas|pre.?order|giveaway|gift guide|sale|unboxing|subscribe)\b/i;
const BOOK_TOPIC = /\b(?:books?|authors?|read\w*|writ\w*|novels?|memoirs?|poems?|stories|story|publish\w*|literar\w*|chapters?)\b/i;
const BOOK_TALK = /\b(?:books?|authors?|novels?|memoirs?|bestsell\w*)\b/i;
const INFLUENCER = /\b(?:content creator|social media creator|influencer)\b/i;
async function youtubeOne([name,cid,topics,category]) {
  const url='https://www.youtube.com/feeds/videos.xml?channel_id='+encodeURIComponent(cid);
  const r=await fetch(url,{headers:{'User-Agent':'LittleIdeasFeed/6.0'},cf:{cacheTtl:180,cacheEverything:true}});
  if (!r.ok) throw Error('Feed HTTP '+r.status);
  const xml=await r.text(); if(!xml.includes('<feed'))throw Error('Invalid Atom response');
  const entries=[...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)];
  const items=[];
  for(const [,entry] of entries){
    const id=match(entry,'yt:videoId');const published=match(entry,'published');
    if(!/^[\w-]{11}$/.test(id) || !/^\d{4}-\d\d-\d\dT/.test(published))continue;
    const title=match(entry,'title').slice(0,220);
    const description=match(entry,'media:description').slice(0,1200);
    if(PROMO.test(title) || INFLUENCER.test(title+' '+description))continue;
    if(category==='book'&&name==='Talks at Google'&&!BOOK_TALK.test(title+' '+description))continue;
    if(category==='book'&&name!=='Talks at Google'&&!BOOK_TOPIC.test(title))continue;
    items.push({id,type:'youtube',url:'https://www.youtube.com/watch?v='+id,title,channel:name,published,topics,category});
  }
  return items.slice(0,category==='book'?10:5);
}
function arrange(items) {
  const books=items.filter(x=>x.category==='book').sort((a,b)=>b.published.localeCompare(a.published));
  const speakers=items.filter(x=>x.category==='speaker').sort((a,b)=>b.published.localeCompare(a.published));
  const ordered=[];
  while(books.length){
    for(let i=0;i<3&&books.length;i++)ordered.push(books.shift());
    if(speakers.length)ordered.push(speakers.shift());
  }
  return ordered;
}
export default {
  async fetch(request,env,ctx){
    const u=new URL(request.url);
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'Content-Type'}});
    if(request.method!=='GET'||u.pathname!=='/refresh')return json({error:'Use GET /refresh'},404);
    const cache=(/** @type {any} */ (globalThis)).caches?.default;
    const cacheKey=new Request(u.origin+'/refresh?curation=3');
    try {const hit=await cache?.match(cacheKey);if(hit)return hit;}catch{}
    const ytResults=await Promise.allSettled(CHANNELS.map(c=>youtubeOne(c)));
    const youtube=ytResults.flatMap(r=>r.status==='fulfilled'?r.value:[]);
    const errors=ytResults.flatMap((r,i)=>r.status==='rejected'?[{source:'YouTube '+CHANNELS[i][0],message:String(r.reason).slice(0,120)}]:[]);
    let selected=youtube;
    let fallback=false;
    if(youtube.filter(x=>x.category==='book').length<9){
      try {
        const r=await fetch('https://architkhandelwal2005.github.io/little-ideas/feed.json',{cf:{cacheTtl:300}});
        if(r.ok){
          const published=await r.json();
          const names=new Set(CHANNELS.map(c=>c[0]));
          const seed=(published.items||[]).filter(x=>x.type==='youtube'&&x.category==='book'&&names.has(x.channel)&&/^[\w-]{11}$/.test(x.id));
          selected=[...youtube,...seed];
          fallback=seed.length>0;
        }
      }catch{}
    }
    const seen=new Set();let items=arrange(selected).filter(x=> {const key=x.type+':'+x.id;if(seen.has(key))return false;seen.add(key);return true;}).slice(0,250);
    const response=json({updated:new Date().toISOString(),items,counts:{youtube:items.length,instagram:0},sources_ok:ytResults.filter(r=>r.status==='fulfilled').length,sources_total:CHANNELS.length,instagram_enabled:false,fallback,errors,note:fallback?'Recent videos are combined with the published book selection while some YouTube feeds are unavailable. Instagram discovery is disabled.':'Instagram automatic discovery is not connected. Public Reel links can be saved manually.'},items.length?200:503,items.length>0);
    if(cache&&items.length){const save=cache.put(cacheKey,response.clone()).catch(()=>{});if(ctx?.waitUntil)ctx.waitUntil(save);else await save;}
    return response;
  }
};
