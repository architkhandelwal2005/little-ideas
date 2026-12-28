"""Optional Instagram Professional-account Business Discovery ingestion.

Requires the correct Meta professional account permissions and GitHub Actions secrets.
No scraping, bypassing platform access controls, or video downloading.
Manual URLs in sources.json are always included, even without credentials.
"""
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import re
from urllib.parse import urlencode
from urllib.request import Request, urlopen

BASE = Path(__file__).resolve().parent
config = json.loads((BASE / 'sources.json').read_text(encoding='utf8'))
path = BASE / 'instagram_feed.json'
try:
    old = json.loads(path.read_text(encoding='utf8')).get('items', [])
except (OSError, ValueError):
    old = []
url_re = re.compile(r'^https://(?:www\.)?instagram\.com/(?:reel|p)/[A-Za-z0-9_-]+/?(?:\?.*)?$')
items = {x['url']: x for x in old if url_re.fullmatch(x.get('url', ''))}
for url in config.get('instagram_post_urls', []):
    if url_re.fullmatch(url):
        clean = url.split('?')[0].rstrip('/') + '/'
        items[clean] = {'url': clean, 'title': 'Instagram post', 'channel': 'Manually curated', 'published': ''}
uid, token = os.getenv('META_IG_USER_ID', '').strip(), os.getenv('META_ACCESS_TOKEN', '').strip()
errors = []
if uid and token and re.fullmatch(r'\d+', uid):
    for account in config.get('instagram_accounts', [])[:30]:
        username = (account if isinstance(account, str) else account.get('username', '')).lstrip('@')
        if not re.fullmatch(r'[A-Za-z0-9._]{1,30}', username):
            continue
        fields = f'business_discovery.username({username}){{username,media.limit(20){{id,permalink,caption,timestamp,media_type}}}}'
        query = urlencode({'fields': fields, 'access_token': token})
        endpoint = f'https://graph.facebook.com/v25.0/{uid}?{query}'
        try:
            with urlopen(Request(endpoint, headers={'User-Agent': 'LittleIdeas/5'}), timeout=25) as resp:
                data = json.loads(resp.read(1_500_000))
            for media in data.get('business_discovery', {}).get('media', {}).get('data', []):
                url = media.get('permalink', '')
                if not url_re.fullmatch(url):
                    continue
                clean = url.split('?')[0].rstrip('/') + '/'
                items[clean] = {'url': clean,
                                'title': (media.get('caption') or 'Instagram post').splitlines()[0][:180],
                                'channel': '@' + username,
                                'published': media.get('timestamp', ''),
                                'topics': account.get('topics', []) if isinstance(account, dict) else []}
        except (OSError, ValueError, KeyError) as exc:
            errors.append(f'{username}: {type(exc).__name__} {str(exc)[:180]}')
else:
    print('Instagram auto-discovery disabled: META_IG_USER_ID and META_ACCESS_TOKEN are required.')
result = {'updated': datetime.now(timezone.utc).isoformat(),
          'automatic_enabled': bool(uid and token), 'errors': errors,
          'items': sorted(items.values(), key=lambda x: x.get('published', ''), reverse=True)[:250]}
path.write_text(json.dumps(result, indent=2, ensure_ascii=False) + '\n', encoding='utf8')
print(f'Instagram index: {len(result["items"])} URLs, {len(errors)} errors')
for error in errors:
    print('WARNING:', error)
