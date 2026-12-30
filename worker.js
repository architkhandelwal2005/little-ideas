/** Little Ideas refresh service. Serves verified short videos from the published feed.
 * The scheduled publisher checks official channel feeds and public duration metadata.
 * Videos stay on YouTube; the app displays YouTube's own player.
 */
const FEED_URL = 'https://architkhandelwal2005.github.io/little-ideas/feed.json';
const CHANNELS = new Set(['Penguin Books UK','Penguin Random House','Simon & Schuster Books','Talks at Google','Big Think','The Royal Institution','TED']);
const headers = {'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=300','Access-Control-Allow-Origin':'*','X-Content-Type-Options':'nosniff'};
const reply = (data,status=200) => new Response(JSON.stringify(data),{status,headers});

function arrange(feed) {
  const seen = new Set();
  const safe = (Array.isArray(feed.items)?feed.items:[]).filter(item => {
    if(item?.type!=='youtube'||!CHANNELS.has(item.channel)||!['book','speaker'].includes(item.category))return false;
    if(!/^[A-Za-z0-9_-]{11}$/.test(item.id)||!Number.isInteger(item.duration_seconds))return false;
    if(item.duration_seconds<5||item.duration_seconds>180||seen.has(item.id))return false;
    seen.add(item.id);
    return true;
  }).map(item=>({id:item.id,type:'youtube',url:'https://www.youtube.com/watch?v='+item.id,
    title:String(item.title||'Learning video').slice(0,220),channel:item.channel,
    category:item.category,published:String(item.published||''),
    topics:Array.isArray(item.topics)?item.topics.slice(0,2):[],duration_seconds:item.duration_seconds}));
  const books=safe.filter(x=>x.category==='book');
  const speakers=safe.filter(x=>x.category==='speaker');
  const result=[];
  while(books.length){
    for(let n=0;n<3&&books.length;n++)result.push(books.shift());
    if(speakers.length)result.push(speakers.shift());
  }
  return result.slice(0,250);
}

export default {
  async fetch(request,env,ctx) {
    const url=new URL(request.url);
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, OPTIONS'}});
    if(request.method!=='GET'||url.pathname!=='/refresh')return reply({error:'Use GET /refresh'},404);
    const cache=globalThis.caches?.default;
    const key=new Request(url.origin+'/refresh?curation=4');
    try {const hit=await cache?.match(key);if(hit)return hit;} catch {}
    try {
      const upstream=await fetch(FEED_URL,{cf:{cacheTtl:300}});
      if(!upstream.ok)throw Error('Published feed HTTP '+upstream.status);
      const feed=await upstream.json();
      const items=arrange(feed);
      if(!items.length)throw Error('No verified short videos');
      const response=reply({updated:feed.updated,items,counts:{youtube:items.length,instagram:0},
        sources_ok:feed.sources_ok??0,sources_total:feed.sources_total??0,
        instagram_enabled:false,fallback:false,errors:feed.errors||[],
        note:'Short book and expert videos are collected automatically. Instagram account discovery is not connected.'});
      if(cache){const save=cache.put(key,response.clone()).catch(()=>{});if(ctx?.waitUntil)ctx.waitUntil(save);else await save;}
      return response;
    } catch(error) {
      return reply({error:String(error.message||error),items:[]},503);
    }
  }
};
