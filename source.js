/* Little Ideas creator feed. Everything here is public metadata or user-saved links. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const KEY = 'littleideas-sources-v1';
const TOPICS = ['Productivity & habits','Business & entrepreneurship','Psychology & human behaviour','Personal finance','Communication & relationships','Science & technology','Philosophy & life lessons','History & interesting facts'];
let state;
try { state = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { state = {}; }
for (const key of ['links','saved','hidden']) if (!Array.isArray(state[key])) state[key] = [];
let youtube = [], instagram = [], tab = 'all', topic = 'All topics', query = '', layout = 'reels', current = 0, feedStatus = {yt: '', ig: ''};
const CURATED = new Set(['Penguin Books UK','Penguin Random House','Simon & Schuster Books','Talks at Google','Big Think','The Royal Institution','TED']);

// The user's personal backend endpoint; no tokens are stored in the PWA.
const ENDPOINT_KEY = 'littleideas-refresh-endpoint-v1';
const DEFAULT_ENDPOINT = 'https://little-ideas-refresh.architkhandelwal2005.workers.dev';
const LAST_KEY = 'littleideas-live-feed-v4';
let liveInProgress = false;
let lastUpdated = '';
let player = null, playerFrame = null, soundOn = false;
function initActivePlayer() {
  const frame=$('sourceList').querySelector('.videoFrame iframe');
  if(!frame||!window.YT?.Player||playerFrame===frame)return;
  playerFrame=frame;
  const controls=$('sourceList').querySelector('.reelControls');
  try {
    player=new window.YT.Player(frame,{events:{
      onReady:event=>{
        if(playerFrame!==frame)return;
        frame.parentElement.classList.add('managed');
        controls.hidden=false;
        event.target.mute();
        event.target.playVideo();
      },
      onStateChange:event=>{
        const button=controls?.querySelector('[data-pause]');
        if(button)button.textContent=event.data===1?'⏸ Pause':'▶ Play';
      },
      onAutoplayBlocked:()=>{const button=controls?.querySelector('[data-pause]');if(button)button.textContent='▶ Play';}
    }});
  } catch {player=null;playerFrame=null;}
}
function loadPlayerApi() {
  if(window.YT?.Player){initActivePlayer();return;}
  if(document.getElementById('youtube-player-api'))return;
  window.onYouTubeIframeAPIReady=initActivePlayer;
  const script=document.createElement('script');script.id='youtube-player-api';script.async=true;script.src='https://www.youtube.com/iframe_api';document.head.append(script);
}
function loadLastLive() {
  try {
    const saved=JSON.parse(localStorage.getItem(LAST_KEY)||'null');
    if(saved?.items?.length){
      youtube=curate(saved.items.filter(x=>x.type==='youtube'&&CURATED.has(x.channel)));
      instagram=saved.items.filter(x=>x.type==='instagram').map(normalize).filter(Boolean);
      lastUpdated=saved.updated || '';
      feedStatus.yt=youtube.length+' curated videos';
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
  if(!endpoint){$('liveStatus').textContent='Refresh service URL is invalid. The published feed is still available.';return;}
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
    const yt=data.items.filter(x=>x.type==='youtube'&&CURATED.has(x.channel)).map(normalize).filter(Boolean);
    const ig=data.items.filter(x=>x.type==='instagram').map(normalize).filter(Boolean);
    if(!yt.length&&!ig.length)throw Error('Curated feeds are not available yet');
    if(yt.length || ig.length) {
      // A partial upstream failure must not erase existing posts from other sources.
      if(yt.length) youtube=curate(data.sources_ok===data.sources_total?yt:[...yt,...youtube]);
      if(ig.length) instagram=[...new Map([...ig,...instagram].map(x=>[x.id,x])).values()].slice(0,250);
      lastUpdated=data.updated||new Date().toISOString();
      try{localStorage.setItem(LAST_KEY,JSON.stringify({updated:lastUpdated,items:[...youtube,...instagram]}));}catch{}
    }
    const failures=Array.isArray(data.errors)?data.errors:[];
    const igLabel=data.instagram_enabled?(ig.length?ig.length+' Instagram posts':'Instagram API returned no posts'):'Instagram auto-discovery not connected';
    feedStatus.yt=youtube.length+' curated videos';
    feedStatus.ig=igLabel;
    $('liveStatus').textContent=data.fallback?'Showing books from the published selection alongside available new talks. New posts will be checked automatically.':'Updated '+new Date(lastUpdated).toLocaleString()+'. '+yt.length+' curated videos fetched; '+igLabel+'.'+(failures.length?' '+failures.length+' source(s) failed.':'');
    render();
  } catch(err){
    $('liveStatus').textContent='Refresh failed: '+(err.name==='AbortError'?'request timed out':err.message)+'. Your previous feed is preserved.';
  } finally {
    clearTimeout(timer);
    liveInProgress=false;
    $('refreshNow').disabled=false;
    $('refreshNow').textContent='↻ Refresh now';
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
    topics:Array.isArray(item.topics) ? item.topics.filter(t => TOPICS.includes(t)) : [],
    category:['book','speaker'].includes(item.category)?item.category:'personal',
    duration_seconds:Number.isInteger(item.duration_seconds)?item.duration_seconds:null};
}
function curate(items) {
  const unique=new Map();
  for(const input of items){const x=normalize(input);if(x&&CURATED.has(x.channel)&&x.duration_seconds>=5&&x.duration_seconds<=180)unique.set(x.id,x);}
  const books=[...unique.values()].filter(x=>x.category==='book').sort((a,b)=>b.published.localeCompare(a.published));
  const speakers=[...unique.values()].filter(x=>x.category==='speaker').sort((a,b)=>b.published.localeCompare(a.published));
  if(!books.length)return speakers.slice(0,15);
  const result=[];
  while(books.length){for(let i=0;i<3&&books.length;i++)result.push(books.shift());if(speakers.length)result.push(speakers.shift());}
  return result.slice(0,250);
}
function allPosts() {
  const map = new Map();
  for (const input of [...state.links.slice().reverse(), ...youtube, ...instagram]) {
    const item = normalize(input); if (!item) continue;
    const key = item.type + ':' + item.id;
    map.set(key, {...(map.get(key) || {}), ...item});
  }
  return [...map.values()].filter(x => !state.hidden.includes(x.type + ':' + x.id));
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
    frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(x.id) + '?playsinline=1&autoplay=1&mute=1&rel=0&enablejsapi=1&origin='+encodeURIComponent(location.origin);
    frame.title = x.title; frame.loading = 'eager'; frame.allowFullscreen = true;
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.setAttribute('allow', 'accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share');
    node.classList.add('videoFrame'); node.replaceChildren(frame);
    loadPlayerApi();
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
  const topics = x.topics.slice(0,2).map(t=>`<span class="topicPill">${esc(t)}</span>`).join('');
  const kind=x.category==='book'?'From books':x.category==='speaker'?'Expert speaker':'Your link';
  return `<article class="sourcecard" data-card="${i}"><div class="reelMedia"><div class="mediaPlaceholder" id="media-${i}"><span>Loading original video…</span></div>${x.type==='youtube'?'<div class="reelControls" hidden><button type="button" data-pause>▶ Play</button><button type="button" data-sound>🔊 Sound on</button><button type="button" data-native>Player controls</button></div>':''}</div>
    <div class="reelDetails"><div class="sourcehead"><span>${esc(kind)} · ${esc(x.channel)}</span><button class="sourceSave" data-save="${esc(id)}" aria-label="${isSaved?'Unsave':'Save'} video">${isSaved?'♥ Saved':'♡ Save'}</button></div>
    <h3>${esc(x.title)}</h3><div class="topicPills">${topics}</div><div class="cardActions"><a class="sourceLink" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">Open on ${x.type==='youtube'?'YouTube':'Instagram'} ↗</a><button class="quietBtn" data-hide="${esc(id)}">Hide</button></div></div></article>`;
}
function render() {
  const arr = filtered();
  if(player){try{player.destroy();}catch{}player=null;playerFrame=null;soundOn=false;}
  $('sourceCount').textContent = `${arr.length} ${arr.length===1?'video':'videos'} · ${state.saved.length} saved`;
  $('sourceUpdated').textContent = feedStatus.yt || 'Loading books and talks…';
  $('sourceList').classList.toggle('reelLayout',layout==='reels');
  $('sourceList').innerHTML = arr.length ? (layout==='reels' ? contentMarkup(arr[Math.min(current,arr.length-1)],Math.min(current,arr.length-1)) : arr.slice(0,60).map(contentMarkup).join('')) :
    `<div class="empty">${tab==='saved'?'No saved videos yet. Tap ♡ Save on a video to bookmark it.':'No videos match these filters. Check your connection or choose another topic.'}</div>`;
  const nav = $('reelNav');
  nav.hidden = layout !== 'reels' || !arr.length;
  if (layout==='reels') { current = Math.max(0,Math.min(current,arr.length-1)); $('reelPosition').textContent = arr.length ? `${current+1} of ${arr.length}` : '0 of 0'; }
  $('sourceList').querySelectorAll('[data-save]').forEach(b => b.onclick=()=>{
    const key=b.dataset.save; state.saved=state.saved.includes(key) ? state.saved.filter(k=>k!==key) : [...state.saved,key]; saveState();
    if(tab==='saved')render();else{const saved=state.saved.includes(key);b.textContent=saved?'♥ Saved':'♡ Save';b.setAttribute('aria-label',saved?'Unsave video':'Save video');$('sourceCount').textContent=`${arr.length} ${arr.length===1?'video':'videos'} · ${state.saved.length} saved`;}
  });
  $('sourceList').querySelectorAll('[data-hide]').forEach(b => b.onclick=()=>{state.hidden.push(b.dataset.hide);saveState();render();});
  $('sourceList').querySelectorAll('[data-pause]').forEach(b=>b.onclick=()=>{if(!player)return;try{if(player.getPlayerState()===1)player.pauseVideo();else player.playVideo();}catch{}});
  $('sourceList').querySelectorAll('[data-sound]').forEach(b=>b.onclick=()=>{if(!player)return;try{soundOn=!soundOn;if(soundOn){player.unMute();player.playVideo();}else player.mute();b.textContent=soundOn?'🔇 Sound off':'🔊 Sound on';}catch{}});
  $('sourceList').querySelectorAll('[data-native]').forEach(b=>b.onclick=()=>{const node=$('sourceList').querySelector('.videoFrame');if(!node)return;node.classList.toggle('managed');b.textContent=node.classList.contains('managed')?'Player controls':'Swipe mode';});
  $('sourceFilters').querySelectorAll('[data-filter]').forEach(b=>b.classList.toggle('active',b.dataset.filter===tab));
  if(!watch.classList.contains('hidden')&&arr.length)embed(current);
}
const watch = $('watch');
const section = document.createElement('div'); section.className='feedControls';
section.innerHTML=`<div class="reelNav" id="reelNav"><button id="reelPrev" type="button" aria-label="Previous video">↑ Previous</button><span id="reelPosition"></span><button id="reelNext" type="button" aria-label="Next video">Next ↓</button></div>
<details class="watchOptions"><summary>Topics and search</summary><label for="feedTopic">Learning topic</label><select id="feedTopic"><option>All topics</option>${TOPICS.map(t=>`<option>${esc(t)}</option>`).join('')}</select>
<label for="feedSearch">Search videos</label><input id="feedSearch" type="search" placeholder="Search titles or speakers…" autocomplete="off" /></details>`;
watch.insertBefore(section,$('linkForm'));
const refreshControls=document.createElement('div');refreshControls.className='liveRefreshBox';
refreshControls.innerHTML=`<p class="note" id="liveStatus" role="status">New books and talks load automatically.</p>
<details><summary>Feed settings</summary><button id="refreshNow" class="quietBtn" type="button">↻ Refresh now</button><p class="note">Videos come from official book publishers and speaker venues. Instagram automatic discovery is not connected; you can still save a public Reel link.</p>
<label for="refreshEndpoint">Your Cloudflare Worker URL</label><input type="url" id="refreshEndpoint" placeholder="https://little-ideas-refresh.YOUR-SUBDOMAIN.workers.dev" autocomplete="url" />
<button class="quietBtn" id="saveEndpoint" type="button">Save URL on this iPhone</button></details>`;
watch.insertBefore(refreshControls,section);
$('refreshEndpoint').value=localStorage.getItem(ENDPOINT_KEY)||DEFAULT_ENDPOINT;
$('saveEndpoint').onclick=()=>{const e=backendUrl();if(!e){$('liveStatus').textContent='Enter a valid HTTPS Worker origin without /refresh or any other path.';return;}localStorage.setItem(ENDPOINT_KEY,e);$('liveStatus').textContent='Saved service URL. Videos update automatically when you open the app.';};
$('refreshNow').onclick=refreshNow;

$('feedTopic').onchange=e=>{topic=e.target.value;current=0;render();};
$('feedSearch').oninput=e=>{query=e.target.value.trim();current=0;render();};
$('sourceFilters').querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{tab=b.dataset.filter;current=0;render();});
$('reelPrev').onclick=()=>{current=Math.max(0,current-1);render();};
$('reelNext').onclick=()=>{current=Math.min(filtered().length-1,current+1);render();};
let touchY=0,touchX=0;
$('sourceList').addEventListener('touchstart',e=>{touchY=e.changedTouches[0].screenY;touchX=e.changedTouches[0].screenX;},{passive:true});
$('sourceList').addEventListener('touchmove',e=>{if(e.target.closest('.videoFrame.managed')&&Math.abs(e.changedTouches[0].screenY-touchY)>12)e.preventDefault();},{passive:false});
$('sourceList').addEventListener('touchend',e=>{const dy=e.changedTouches[0].screenY-touchY,dx=e.changedTouches[0].screenX-touchX;if(Math.abs(dy)>65&&Math.abs(dy)>Math.abs(dx)*1.4){current=Math.max(0,Math.min(filtered().length-1,current+(dy<0?1:-1)));render();}},{passive:true});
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
let booting=true;
if(watchButton)watchButton.onclick=()=>{document.querySelectorAll('main section').forEach(s=>s.classList.toggle('hidden',s.id!=='watch'));document.querySelectorAll('.nav').forEach(b=>b.classList.toggle('active',b===watchButton));render();window.scrollTo(0,0);if(!booting&&Date.now()-Date.parse(lastUpdated||0)>15*60*1000)refreshNow();};
async function refresh(url,kind) {
  try {
    const resp=await fetch(url+'?v='+Date.now(),{cache:'no-store'});if(!resp.ok)throw Error('HTTP '+resp.status);
    const data=await resp.json();
    if(kind==='yt') {youtube=curate((data.items||[]).filter(x=>x.type==='youtube'&&CURATED.has(x.channel))); feedStatus.yt=youtube.length+' curated videos';}
    else {instagram=(data.items||[]).map(normalize).filter(x=>x?.type==='instagram');feedStatus.ig=instagram.length ? 'Instagram '+instagram.length+' posts' : 'Instagram automatic discovery needs Meta access';}
    render();
  } catch {feedStatus[kind]=kind==='yt'?'YouTube feed unavailable/offline':'Instagram feed unavailable/offline';render();}
}
if (!loadLastLive())refresh('./feed.json','yt').finally(()=>refreshNow());
else{render();refreshNow();}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-Date.parse(lastUpdated||0)>15*60*1000)refreshNow();});
watchButton?.click();
booting=false;
})();
