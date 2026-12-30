"""Prints each crash report of Safari's page process: when, why, and the frames it stopped in."""
import glob, json, os, sys

for path in sorted(glob.glob(os.path.expanduser('~/Library/Logs/DiagnosticReports/**/*.ips'), recursive=True)):
    try:
        head, _, body = open(path, encoding='utf-8', errors='replace').read().partition('\n')
        head, body = json.loads(head), json.loads(body)
    except ValueError:
        print('unread', os.path.basename(path)); continue
    print('CRASH', head.get('app_name'), body.get('captureTime'), json.dumps(body.get('exception')), json.dumps(body.get('termination')), json.dumps(body.get('asi'))[:300])
    images = [i.get('name') for i in body.get('usedImages', [])]
    for thread in body.get('threads', []):
        if not thread.get('triggered'): continue
        print('  thread', thread.get('name') or thread.get('queue'))
        for frame in thread.get('frames', [])[:int(sys.argv[1]) if len(sys.argv) > 1 else 14]:
            print('   ', images[frame['imageIndex']], frame.get('symbol'))
