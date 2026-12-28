/* Little Ideas creator feed. Everything here is public metadata or user-saved links. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const KEY = 'littleideas-sources-v1';
const TOPICS = ['Productivity & habits','Business & entrepreneurship','Psychology & human behaviour','Personal finance','Communication & relationships','Science & technology','Philosophy & life lessons','History & interesting facts'];
let state;
try { state = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { state = {}; }
for (const key of ['links','saved','hidden']) if (!Array.isArray(state[key])) state[key] = [];
let youtube = [], instagram = [], tab = 'all', topic = 'All topics', query = '', layout = 'feed', current = 0, feedStatus = {yt: '', ig: ''};

// The user's personal backend endpoint; no tokens are stored in the PWA.
const ENDPOINT_KEY = 'littleideas-refresh-endpoint-v1';
const DEFAULT_ENDPOINT = 'https://little-ideas-refresh.architkhandelwal2005.workers.dev';
const LAST_KEY = 'littleideas-live-feed-v1';
let liveInProgress = false;
let lastUpdated = '';
function loadLastLive() {
  try {
    const saved=JSON.parse(localStorage.getItem(LAST_KEY)||'null');
    if(saved?.items?.length){
      youtube=saved.items.filter(x=>x.type==='youtube').map(normalize).filter(Boolean);
      instagram=saved.items.filter(x=>x.type==='instagram').map(normalize).filter(Boolean);
      lastUpdated=saved.updated || '';
      feedStatus.yt='YouTube '+youtube.length+' videos (last refresh)';
      feedStatus.ig=instagram.length?'Instagram '+instagram.length+' posts (last refresh)':'Instagram account discovery not connected';
      return true;
    }
  } catch {}
  return false;
}
function backendUrl() {
  const text=$('refreshEndpoint').value.trim();
  try {
    const parsed = new URL(text);
    if(parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) throw Error();
    if(parsed.pathname!=='/' && parsed.pathname!=='')throw Error();
    return parsed.origin;
  } catch {return null;}
}
async function refreshNow() {
  if(liveInProgress)return;
  const endpoint=backendUrl();
  if(!endpoint){$('liveStatus').textContent='Enter your HTTPS Worker URL below to fetch new posts on demand. Without it, only the last published feed can be reloaded.';return;}
  liveInProgress=true;
  $('refreshNow').disabled=true;
  $('refreshNow').textContent='Refreshing…';
  $('liveStatus').textContent='Contacting your feed service…';
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),25000);
  try {
    const resp=await fetch(endpoint+'/refresh',{cache:'no-store',signal:controller.signal});
    const data=await resp.json();
    if(!resp.ok)throw Error(data?.error || ('Server returned '+resp.status+(data?.errors?.length ? ': '+data.errors[0].message : '')));
    if(!Array.isArray(data.items) || !data.items.length)throw Error('No valid posts returned');
    const yt=data.items.filter(x=>x.type==='youtube').map(normalize).filter(Boolean);
    const ig=data.items.filter(x=>x.type==='instagram').map(normalize).filter(Boolean);
    if(yt.length || ig.length) {
      // A partial upstream failure must not erase existing posts from other sources.
      if(yt.length) youtube=[...new Map([...yt,...youtube].map(x=>[x.id,x])).values()].slice(0,250);
      if(ig.length) instagram=[...new Map([...ig,...instagram].map(x=>[x.id,x])).values()].slice(0,250);
      lastUpdated=data.updated||new Date().toISOString();
      try{localStorage.setItem(LAST_KEY,JSON.stringify({updated:lastUpdated,items:[...youtube,...instagram]}));}catch{}
    }
    const failures=Array.isArray(data.errors)?data.errors:[];
    const igLabel=data.instagram_enabled?(ig.length?ig.length+' Instagram posts':'Instagram API returned no posts'):'Instagram auto-discovery not connected';
    feedStatus.yt='YouTube '+youtube.length+' videos';
    feedStatus.ig=igLabel;
    $('liveStatus').textContent='Updated '+new Date(lastUpdated).toLocaleString()+'. '+yt.length+' YouTube entries fetched; '+igLabel+'.'+(failures.length?' '+failures.length+' source(s) failed.':'');
    render();
  } catch(err){
    $('liveStatus').textContent='Refresh failed: '+(err.name==='AbortError'?'request timed out':err.message)+'. Your previous feed is preserved.';
  } finally {
    clearTimeout(timer);
    liveInProgress=false;
    $('refreshNow').disabled=false;
    $('refreshNow').textContent='↻ Fetch latest posts';
  }
}

const saveState = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { notice('Storage is full or unavailable. Export a backup.'); } };
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const valid = value => {
  try {
    const u = new URL(value); if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase(); let id;
    if (['youtube.com','www.youtube.com','m.youtube.com','youtu.be','www.youtube-nocookie.com'].includes(host)) {
      const chunks = u.pathname.split('/').filter(Boolean);
      if (host === 'youtu.be') id = chunks[0];
      else if (['shorts','embed','live'].includes(chunks[0])) id = chunks[1];
      else if (u.pathname === '/watch') id = u.searchParams.get('v');
      if (!/^[\w-]{11}$/.test(id || '')) return null;
      return {type:'youtube', id, url:'https://www.youtube.com/watch?v=' + id};
    }
    if (host === 'instagram.com' || host === 'www.instagram.com') {
      const m = u.pathname.match(/^\/(reel|p|tv)\/([A-Za-z0-9_-]+)\/?$/);
      if (!m) return null;
      return {type:'instagram', id:m[2], url:`https://www.instagram.com/${m[1]}/${m[2]}/`};
    }
    return null;
  } catch { return null; }
};
function notice(message) { $('sourceNotice').textContent = message; }
function normalize(item) {
  const v = valid(item.url || '');
  if (!v) return null;
  return {...v, title:String(item.title || (v.type === 'instagram' ? 'Instagram Reel / post' : 'YouTube video')).slice(0,230),
    channel:String(item.channel || 'Your collection').slice(0,100), published:String(item.published || ''),
    topics:Array.isArray(item.topics) ? item.topics.filter(t => TOPICS.includes(t)) : []};
}
function allPosts() {
  const map = new Map();
  for (const input of [...youtube, ...instagram, ...state.links]) {
    const item = normalize(input); if (!item) continue;
    const key = item.type + ':' + item.id;
    map.set(key, {...(map.get(key) || {}), ...item});
  }
  return [...map.values()].filter(x => !state.hidden.includes(x.type + ':' + x.id))
    .sort((a,b) => (b.published || '').localeCompare(a.published || ''));
}
function filtered() {
  return allPosts().filter(x => (tab === 'all' || (tab === 'saved' ? state.saved.includes(x.type + ':' + x.id) : x.type === tab)) &&
    (topic === 'All topics' || x.topics.includes(topic)) &&
    (!query || `${x.title} ${x.channel} ${x.topics.join(' ')}`.toLowerCase().includes(query.toLowerCase())));
}
function embed(i) {
  const x = filtered()[i]; if (!x) return;
  const node = $('media-' + i); if (!node || node.dataset.loaded) return;
  node.dataset.loaded = '1';
  if (x.type === 'youtube') {
    const frame = document.createElement('iframe');
    frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(x.id) + '?playsinline=1';
    frame.title = x.title; frame.loading = 'lazy'; frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.setAttribute('allow', 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share');
    node.classList.add('videoFrame'); node.replaceChildren(frame);
  } else {
    const block = document.createElement('blockquote'); block.className = 'instagram-media';
    block.setAttribute('data-instgrm-permalink', x.url); block.setAttribute('data-instgrm-version', '14');
    const a = document.createElement('a'); a.href = x.url; a.textContent = 'Open original on Instagram'; a.target='_blank'; a.rel='noopener noreferrer'; block.appendChild(a);
    node.classList.add('igbox'); node.replaceChildren(block);
    if (window.instgrm?.Embeds?.process) window.instgrm.Embeds.process();
    else if (!document.getElementById('instagram-embed-library')) {
      const script=document.createElement('script'); script.id='instagram-embed-library'; script.async=true; script.src='https://www.instagram.com/embed.js';
      script.onerror=()=>notice('Instagram embed could not load. Use the Open original link.');
      document.body.appendChild(script);
    }
  }
}
function contentMarkup(x,i) {
  const id = x.type + ':' + x.id;
  const isSaved = state.saved.includes(id);
  const short = x.type==='youtube' && /(?:^|[\s#])shorts?(?:\s|$)/i.test(x.title);
  const topics = x.topics.slice(0,2).map(t=>`<span class="topicPill">${esc(t)}</span>`).join('');
  return `<article class="sourcecard" data-card="${i}"><div class="sourcehead"><span>${x.type==='youtube'?'YouTube':'Instagram'} · ${esc(x.channel)}</span><button class="sourceSave" data-save="${esc(id)}" aria-label="${isSaved?'Unsave':'Save'} video">${isSaved?'♥ Saved':'♡ Save'}</button></div>
    <h3>${esc(x.title)}</h3><div class="metaLine">${x.published?`<small>${esc(x.published.slice(0,10))}</small>`:''}${short?'<small>Tagged Short</small>':''}</div>
    <div class="mediaPlaceholder" id="media-${i}"><button class="watchPlay" data-play="${i}" aria-label="Load the original ${esc(x.type)} player">▶ Watch original ${x.type==='youtube'?'video':'Reel / post'}</button><span>Original creator's player · internet required</span></div>
    <div class="topicPills">${topics}</div><div class="cardActions"><a class="sourceLink" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Open original ↗</a><button class="quietBtn" data-hide="${esc(id)}">Hide</button></div></article>`;
}
function render() {
  const arr = filtered();
  $('sourceCount').textContent = `${arr.length} ${arr.length===1?'post':'posts'} · ${state.saved.length} saved · Originals remain on creator platforms`;
  $('sourceUpdated').textContent = [feedStatus.yt,feedStatus.ig].filter(Boolean).join(' · ') || 'Checking latest creator feeds…';
  $('sourceList').classList.toggle('reelLayout',layout==='reels');
  $('sourceList').innerHTML = arr.length ? (layout==='reels' ? contentMarkup(arr[Math.min(current,arr.length-1)],Math.min(current,arr.length-1)) : arr.slice(0,60).map(contentMarkup).join('')) :
    `<div class="empty">${tab==='saved'?'No saved posts yet. Tap ♡ Save on a video to bookmark it.':'No matching posts yet. Choose another topic, tap Fetch latest posts, or add a public YouTube or Instagram URL below.'}</div>`;
  const nav = $('reelNav');
  nav.hidden = layout !== 'reels';
  if (layout==='reels') { current = Math.max(0,Math.min(current,arr.length-1)); $('reelPosition').textContent = arr.length ? `${current+1} of ${arr.length}` : '0 of 0'; }
  $('sourceList').querySelectorAll('[data-save]').forEach(b => b.onclick=()=>{
    const key=b.dataset.save; state.saved=state.saved.includes(key) ? state.saved.filter(k=>k!==key) : [...state.saved,key]; saveState(); render();
  });
  $('sourceList').querySelectorAll('[data-hide]').forEach(b => b.onclick=()=>{state.hidden.push(b.dataset.hide);saveState();render();});
  $('sourceList').querySelectorAll('[data-play]').forEach(b => b.onclick=()=>embed(Number(b.dataset.play)));
  $('sourceFilters').querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===tab));
  document.querySelectorAll('[data-layout]').forEach(b=>b.classList.toggle('active',b.dataset.layout===layout));
}
const watch = $('watch');
const section = document.createElement('div'); section.className='feedControls';
section.innerHTML=`<label for="feedTopic">Learning topic</label><select id="feedTopic"><option>All topics</option>${TOPICS.map(t=>`<option>${esc(t)}</option>`).join('')}</select>
<label for="feedSearch">Search creator posts</label><input id="feedSearch" type="search" placeholder="Search titles or creators…" autocomplete="off" />
<div class="sourceFilters" id="layoutControls"><button class="active" type="button" data-layout="feed">Feed</button><button type="button" data-layout="reels">One at a time</button></div>
<div class="reelNav" id="reelNav" hidden><button id="reelPrev" type="button">← Previous</button><span id="reelPosition"></span><button id="reelNext" type="button">Next →</button></div>`;
watch.insertBefore(section,$('sourceUpdated'));
const refreshControls=document.createElement('div');refreshControls.className='liveRefreshBox';
refreshControls.innerHTML=`<button id="refreshNow" class="primary" type="button">↻ Fetch latest posts</button>
<p class="note" id="liveStatus" role="status">Tap to fetch new public creator posts. Instagram account discovery requires separate Meta authorization.</p>
<details><summary>Refresh service settings</summary><p class="note">The free Cloudflare refresh service is already connected. Change the URL only if you deploy a different Worker. No API key is needed for public YouTube channel feeds. Instagram automatic discovery additionally needs eligible Meta permissions and server-side secrets. Known Instagram Reel links can still be added manually.</p>
<label for="refreshEndpoint">Your Cloudflare Worker URL</label><input type="url" id="refreshEndpoint" placeholder="https://little-ideas-refresh.YOUR-SUBDOMAIN.workers.dev" autocomplete="url" />
<button class="quietBtn" id="saveEndpoint" type="button">Save URL on this iPhone</button></details>`;
watch.insertBefore(refreshControls,section);
$('refreshEndpoint').value=localStorage.getItem(ENDPOINT_KEY)||DEFAULT_ENDPOINT;
$('saveEndpoint').onclick=()=>{const e=backendUrl();if(!e){$('liveStatus').textContent='Enter a valid HTTPS Worker origin without /refresh or any other path.';return;}localStorage.setItem(ENDPOINT_KEY,e);$('liveStatus').textContent='Saved service URL. Tap Fetch latest posts to update the feed.';};
$('refreshNow').onclick=refreshNow;

$('feedTopic').onchange=e=>{topic=e.target.value;current=0;render();};
$('feedSearch').oninput=e=>{query=e.target.value.trim();current=0;render();};
$('sourceFilters').querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{tab=b.dataset.filter;current=0;render();});
section.querySelectorAll('[data-layout]').forEach(b=>b.onclick=()=>{layout=b.dataset.layout;current=0;render();});
$('reelPrev').onclick=()=>{current=Math.max(0,current-1);render();};
$('reelNext').onclick=()=>{current=Math.min(filtered().length-1,current+1);render();};
$('linkForm').onsubmit=e=>{e.preventDefault();const url = valid($('linkUrl').value.trim());
  if (!url) {notice('Paste a valid public YouTube video or Instagram Reel/post URL.');return;}
  const entry={...url,title:$('linkTitle').value.trim() || (url.type==='instagram'?'Saved Instagram Reel/post':'Saved YouTube video'),channel:'Your collection',published:new Date().toISOString(),topics:[]};
  state.links=state.links.filter(x=>x.type+':'+x.id!==entry.type+':'+entry.id);state.links.push(entry);saveState();$('linkForm').reset();tab='all';topic='All topics';$('feedTopic').value='All topics';query='';$('feedSearch').value='';current=0;notice('Saved locally on this iPhone. The original creator retains the video.');render();};
const backup = document.createElement('div'); backup.className='feedBackup';
backup.innerHTML='<strong>Your saved video library</strong><p class="note">Video links and bookmarks are stored on this device. Export them before changing phones or clearing Safari data.</p><button class="quietBtn" id="exportVideos">Export video backup</button> <label class="importLabel">Import video backup<input id="importVideos" type="file" accept="application/json,.json" hidden></label><button class="quietBtn" id="restoreHidden">Restore hidden posts</button><p class="note" id="backupStatus"></p>';
watch.append(backup);
$('exportVideos').onclick=()=>{
  const blob=new Blob([JSON.stringify({app:'littleideas-videos',version:1,data:state},null,2)],{type:'application/json'});
  const link=document.createElement('a');const url=URL.createObjectURL(blob);link.href=url;link.download='little-ideas-videos-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2500);
};
$('importVideos').onchange=async e=>{
  try{const file=e.target.files[0];if(!file)return;if(file.size>2_000_000)throw Error('File too large');const obj=JSON.parse(await file.text());
    if(obj.app!=='littleideas-videos'||!obj.data||!Array.isArray(obj.data.links)||!Array.isArray(obj.data.saved))throw Error('Not a Little Ideas video backup');
    state.links=[...new Map([...state.links,...obj.data.links].map(v=>[v.type+':'+v.id,v])).values()].filter(x=>normalize(x)).slice(-500);
    state.saved=[...new Set([...state.saved,...obj.data.saved.filter(s=>typeof s==='string')])].slice(-1000);
    // Older backups may omit hidden posts; keep the in-memory state valid.
    if(!Array.isArray(state.hidden))state.hidden=[];
    saveState();$('backupStatus').textContent='Video backup imported.';render();
  }catch(ex){$('backupStatus').textContent='Could not import: '+ex.message;}finally{e.target.value='';}
};
$('restoreHidden').onclick=()=>{state.hidden=[];saveState();render();$('backupStatus').textContent='All hidden posts restored.';};
const watchButton=document.querySelector('.nav[data-tab="watch"]');
if(watchButton)watchButton.onclick=()=>{document.querySelectorAll('main section').forEach(s=>s.classList.toggle('hidden',s.id!=='watch'));document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('active',b===watchButton));render();window.scrollTo(0,0);};
async function refresh(url,kind) {
  try {
    const resp=await fetch(url+'?v='+Date.now(),{cache:'no-store'});if(!resp.ok)throw Error('HTTP '+resp.status);
    const data=await resp.json();
    if(kind==='yt') {youtube=(data.items||[]).filter(x=>x.type==='youtube').map(normalize).filter(Boolean); feedStatus.yt='YouTube '+youtube.length+' posts'+(data.updated?' · '+new Date(data.updated).toLocaleDateString():'');}
    else {instagram=(data.items||[]).map(normalize).filter(x=>x?.type==='instagram');feedStatus.ig=instagram.length ? 'Instagram '+instagram.length+' posts' : 'Instagram automatic discovery needs Meta access';}
    render();
  } catch {feedStatus[kind]=kind==='yt'?'YouTube feed unavailable/offline':'Instagram feed unavailable/offline';render();}
}
if (!loadLastLive()){refresh('./feed.json','yt');refresh('./instagram_feed.json','ig');}else{render();}
render();
})();
