import assert from 'node:assert/strict';
import worker from './worker.js';

const realFetch=globalThis.fetch;
const make=(id,category,seconds,channel=category==='book'?'Penguin Books UK':'TED')=>({
  id,type:'youtube',title:'A useful idea',channel,category,duration_seconds:seconds,
  published:'2026-12-28T00:00:00Z',topics:['Philosophy & life lessons'],url:'https://example.invalid/video'
});
const feed={updated:'2026-12-30T00:00:00Z',sources_ok:7,sources_total:7,items:[
  make('AAAAAAAAAAA','book',50),make('BBBBBBBBBBB','book',180),
  make('CCCCCCCCCCC','book',90),make('DDDDDDDDDDD','book',60),
  make('EEEEEEEEEEE','speaker',45),make('FFFFFFFFFFF','speaker',60),
  make('GGGGGGGGGGG','speaker',70),make('HHHHHHHHHHH','book',181),
  make('IIIIIIIIIII','book',70,'Unapproved channel'),make('AAAAAAAAAAA','book',50)
]};
globalThis.fetch=async url=>{
  assert.equal(String(url),'https://architkhandelwal2005.github.io/little-ideas/feed.json');
  return new Response(JSON.stringify(feed));
};
try {
  const result=await worker.fetch(new Request('https://example.workers.dev/refresh'),{});
  const data=await result.json();
  assert.equal(result.status,200);
  assert.equal(data.items.length,6);
  assert.deepEqual(data.items.map(x=>x.category),['book','book','book','speaker','book','speaker']);
  assert.ok(data.items.every(x=>x.duration_seconds<=180));
  assert.equal(data.items[0].url,'https://www.youtube.com/watch?v=AAAAAAAAAAA');
  assert.equal(data.instagram_enabled,false);
  assert.equal(result.headers.get('Access-Control-Allow-Origin'),'*');
  assert.equal((await worker.fetch(new Request('https://example.workers.dev/other'),{})).status,404);
  assert.equal((await worker.fetch(new Request('https://example.workers.dev/refresh',{method:'OPTIONS'}),{})).status,204);

  globalThis.fetch=async()=>{throw Error('Published feed unavailable');};
  const failed=await worker.fetch(new Request('https://example.workers.dev/refresh'),{});
  assert.equal(failed.status,503);
  assert.match((await failed.json()).error,/Published feed unavailable/);
} finally {globalThis.fetch=realFetch;}
console.log('PASS: short duration, approved sources, book-first order, deduplication, CORS, and feed failure');
