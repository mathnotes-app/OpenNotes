#!/usr/bin/env python3
"""Seed an installed OpenNotes simulator app so a library promo card is eligible
and owns the promo slot the GitHub star card shares with the MathNotes
invitation. `--card githubStar` (the default) seeds the star card;
`--card mathNotes` seeds the MathNotes invitation, not yet dismissed.

Writes only the AsyncStorage keys below; every other stored value is kept.
The app is stopped first. Simulator only; never targets a physical device.
"""
import argparse
from datetime import datetime, timedelta
import hashlib
import json
from pathlib import Path
import subprocess

parser = argparse.ArgumentParser()
parser.add_argument('simulator', help='Simulator UUID (not a physical device)')
parser.add_argument('--card', choices=['githubStar', 'mathNotes'], default='githubStar',
                    help='Which promo card owns the shared slot')
args = parser.parse_args()
bundle = 'com.builderpro.opennotes'
subprocess.run(['xcrun', 'simctl', 'terminate', args.simulator, bundle],
               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
container = Path(subprocess.check_output(
    ['xcrun', 'simctl', 'get_app_container', args.simulator, bundle, 'data'], text=True).strip())
storage = container / 'Library' / 'Application Support' / bundle / 'RCTAsyncLocalStorage_V1'
storage.mkdir(parents=True, exist_ok=True)
manifest_path = storage / 'manifest.json'
manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else {}
if not isinstance(manifest, dict):
    raise ValueError('Unexpected AsyncStorage manifest shape; leaving it unchanged')

now = datetime.now().astimezone()
def ago(days):
    return (now - timedelta(days=days)).isoformat()
def day_key(days):
    return (now - timedelta(days=days)).strftime('%Y-%m-%d')

values = {
    '@opennotes:onboarding:v1': 'complete',
    # The chosen card owns the shared promo slot, so the other one stays out
    # of the way (on an unclaimed slot the MathNotes invitation is first).
    '@opennotes:libraryPromoSlot:v1': {'card': args.card, 'claimedAt': ago(1)},
    '@opennotes:mathnotes-invitation-dismissed:v1': 'false',
    '@opennotes:lifecycle:v1': {
        'firstSeenAt': ago(30), 'lastSuccessfulSaveAt': ago(1),
        'savedNoteIds': ['seed-1', 'seed-2', 'seed-3'],
        'communityPromptState': 'dismissed', 'communityHandledAt': ago(20),
    },
    '@opennotes:reviewPrompt:v1': {
        'lastPromptedAt': ago(30), 'promptCount': 1, 'notesSaved': 12, 'pendingPositiveMoment': False,
    },
    '@opennotes:promptActivity:v1': {'mathNotesInvitation': ago(25), 'communityInvite': ago(20)},
    '@opennotes:githubStarPrompt:v1': {
        'firstOpenedAt': ago(30), 'openDays': [day_key(10), day_key(5), day_key(2)],
        'status': 'pending', 'resolvedAt': None,
    },
}
for key, value in values.items():
    encoded = value if isinstance(value, str) else json.dumps(value, separators=(',', ':'))
    if len(encoded) > 1024:
        raise ValueError(f'{key} exceeds the inline AsyncStorage threshold')
    manifest[key] = encoded
    # Inline values win; drop any out-of-line file left from an older large value.
    (storage / hashlib.md5(key.encode()).hexdigest()).unlink(missing_ok=True)
temporary = manifest_path.with_suffix('.seed-tmp')
temporary.write_text(json.dumps(manifest))
temporary.replace(manifest_path)
print(f'Seeded {args.card} promo eligibility in {manifest_path}')
