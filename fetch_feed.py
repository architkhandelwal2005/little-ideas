"""Build a rolling YouTube learning feed from public channel Atom feeds.

No API key, third-party Python packages, or video downloads required.
Preserves older posts on temporary channel failures; de-duplicates by YouTube video ID.
"""
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

BASE = Path(__file__).resolve().parent
NS = {'a': 'http://www.w3.org/2005/Atom', 'yt': 'http://www.youtube.com/xml/schemas/2015', 'm': 'http://search.yahoo.com/mrss/'}
config = json.loads((BASE / 'sources.json').read_text(encoding='utf-8'))
channels = config.get('youtube_channels', [])[:30]
path = BASE / 'feed.json'
try:
    previous = json.loads(path.read_text(encoding='utf-8'))
    old = previous.get('items', [])
except (OSError, ValueError):
    previous = {}
    old = []
allowed = {c['name']: c for c in channels}
PROMO = re.compile(r'\b(?:trailer|cover reveal|cover stories|pitch your book|book quiz|best of|giftmas|pre.?order|giveaway|gift guide|sale|unboxing|subscribe|rapid.fire|our author|rounding out|is obsessed|funniest family holiday)\b', re.I)

def video_length_seconds(video_id):
    """Read the public watch-page duration; never download video media."""
    request = Request(f'https://www.youtube.com/watch?v={video_id}',
                      headers={'User-Agent': 'Mozilla/5.0 (compatible; LittleIdeasReader/6.0)'})
    with urlopen(request, timeout=18) as response:
        page = response.read(2_500_000).decode('utf-8', errors='replace')
    match = re.search(r'"lengthSeconds":"(\d+)"', page)
    if not match:
        raise ValueError('Video duration unavailable')
    return int(match.group(1))
def on_topic(item):
    channel = allowed.get(item.get('channel'))
    if not channel or not re.fullmatch(r'[\w-]{11}', item.get('id', '')):
        return False
    title = item.get('title', '')
    if PROMO.search(title):
        return False
    return channel['category'] != 'book' or channel['name'] == 'Talks at Google' or bool(re.search(r'\b(?:books?|authors?|read\w*|writ\w*|novels?|memoirs?|poems?|stories|story|publish\w*|literar\w*|chapters?)\b', title, re.I))
by_id = {i['id']: i for i in old if on_topic(i)}
errors = []
success = 0
for channel in channels:
    cid = str(channel.get('channel_id', ''))
    if not re.fullmatch(r'UC[\w-]{22}', cid):
        errors.append(f'Invalid channel ID: {channel.get("name", "unknown")}')
        continue
    url = f'https://www.youtube.com/feeds/videos.xml?channel_id={cid}'
    try:
        request = Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; LittleIdeasReader/5.0)'})
        with urlopen(request, timeout=25) as response:
            root = ET.fromstring(response.read(1_000_000))
        count = 0
        for entry in root.findall('a:entry', NS):
            vid = entry.findtext('yt:videoId', default='', namespaces=NS)
            if not re.fullmatch(r'[A-Za-z0-9_-]{11}', vid):
                continue
            title = entry.findtext('a:title', default='Untitled', namespaces=NS)[:220]
            description = entry.findtext('.//m:description', default='', namespaces=NS)[:1200]
            published = entry.findtext('a:published', default='', namespaces=NS)
            if not re.match(r'^\d{4}-\d\d-\d\dT', published):
                continue
            if PROMO.search(title):
                continue
            if re.search(r'\b(?:content creator|social media creator|influencer)\b', title + ' ' + description, re.I):
                continue
            if channel['name'] == 'Talks at Google' and not re.search(r'\b(?:books?|authors?|novels?|memoirs?|bestsell\w*)\b', title + ' ' + description, re.I):
                continue
            if channel['category'] == 'book' and channel['name'] != 'Talks at Google' and not re.search(r'\b(?:books?|authors?|read\w*|writ\w*|novels?|memoirs?|poems?|stories|story|publish\w*|literar\w*|chapters?)\b', title, re.I):
                continue
            duration = by_id.get(vid, {}).get('duration_seconds')
            by_id[vid] = {'id': vid, 'type': 'youtube', 'title': title,
                          'channel': channel['name'], 'topics': channel.get('topics', []),
                          'category': channel['category'],
                          'published': published, 'url': f'https://www.youtube.com/watch?v={vid}'}
            if isinstance(duration, int):
                by_id[vid]['duration_seconds'] = duration
            count += 1
            if count >= (10 if channel['category'] == 'book' else 5):
                break
        success += 1
        print(f'{channel["name"]}: {count} videos')
    except (OSError, ET.ParseError, ValueError) as exc:
        errors.append(f'{channel.get("name", cid)}: {type(exc).__name__}: {exc}')

unchecked = [item for item in by_id.values() if not isinstance(item.get('duration_seconds'), int)]
with ThreadPoolExecutor(max_workers=6) as pool:
    futures = {pool.submit(video_length_seconds, item['id']): item for item in unchecked}
    for future in as_completed(futures):
        item = futures[future]
        try:
            item['duration_seconds'] = future.result()
        except (OSError, ValueError) as exc:
            errors.append(f'{item["id"]}: duration check failed: {type(exc).__name__}')

# A reel-style feed should not unexpectedly open a full-length talk.
short_items = [i for i in by_id.values() if isinstance(i.get('duration_seconds'), int)
               and 5 <= i['duration_seconds'] <= 180]
books = sorted((x for x in short_items if x.get('category') == 'book'), key=lambda x: x.get('published', ''), reverse=True)
speakers = sorted((x for x in short_items if x.get('category') == 'speaker'), key=lambda x: x.get('published', ''), reverse=True)
items = []
while books:
    items.extend(books[:3])
    del books[:3]
    items.extend(speakers[:1])
    del speakers[:1]
items = items[:250]
if not items:
    raise SystemExit('No verified short videos available; leaving existing feed unchanged')
result = {'updated': datetime.now(timezone.utc).isoformat(),
          'sources_ok': success, 'sources_total': len(channels), 'errors': errors,
          'items': items}
if items == previous.get('items', []):
    print(f'No new verified short videos; keeping {len(items)} published posts')
    raise SystemExit(0)
path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'Feed complete: {len(items)} posts; {success}/{len(channels)} sources reachable')
for error in errors:
    print('WARNING:', error)
