"""Build a rolling YouTube learning feed from public channel Atom feeds.

No API key, third-party Python packages, or video downloads required.
Preserves older posts on temporary channel failures; de-duplicates by YouTube video ID.
"""
from datetime import datetime, timezone
import json
from pathlib import Path
import re
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

BASE = Path(__file__).resolve().parent
NS = {'a': 'http://www.w3.org/2005/Atom', 'yt': 'http://www.youtube.com/xml/schemas/2015'}
config = json.loads((BASE / 'sources.json').read_text(encoding='utf-8'))
channels = config.get('youtube_channels', [])[:30]
path = BASE / 'feed.json'
try:
    old = json.loads(path.read_text(encoding='utf-8')).get('items', [])
except (OSError, ValueError):
    old = []
by_id = {i['id']: i for i in old if re.fullmatch(r'[\w-]{11}', i.get('id', ''))}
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
            published = entry.findtext('a:published', default='', namespaces=NS)
            if not re.match(r'^\d{4}-\d\d-\d\dT', published):
                continue
            by_id[vid] = {'id': vid, 'type': 'youtube', 'title': title,
                          'channel': channel['name'], 'topics': channel.get('topics', []),
                          'published': published, 'url': f'https://www.youtube.com/watch?v={vid}'}
            count += 1
        success += 1
        print(f'{channel["name"]}: {count} videos')
    except (OSError, ET.ParseError, ValueError) as exc:
        errors.append(f'{channel.get("name", cid)}: {type(exc).__name__}: {exc}')

items = sorted(by_id.values(), key=lambda x: x.get('published', ''), reverse=True)[:250]
if success == 0 and channels and not items:
    raise SystemExit('No YouTube feeds available; leaving existing feed unchanged')
result = {'updated': datetime.now(timezone.utc).isoformat(),
          'sources_ok': success, 'sources_total': len(channels), 'errors': errors,
          'items': items}
path.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'Feed complete: {len(items)} posts; {success}/{len(channels)} sources reachable')
for error in errors:
    print('WARNING:', error)
