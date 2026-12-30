import json,os,sys,urllib.request as u,concurrent.futures as f

B='https://snowlightmap.com/data/'; O='public/data/'
def get(p):
    for i in range(4):
        try: return u.urlopen(u.Request(B+p,headers={'User-Agent':'Mozilla/5.0'}),timeout=60).read()
        except Exception as e: err=e
    raise err
raw=get('files.json'); files=json.loads(raw)['files']; os.makedirs(O,exist_ok=True); open(O+'files.json','wb').write(raw); todo=[v for v in files.values() if not os.path.exists(O+v)]
for part in ('details','areas'):
    i=json.loads(get(files[f'schools/{part}/index.json'])); todo+=[f'schools/{part}/{x}' if '/' not in x else x for x in i['files']]
print(len(todo), todo[:3], todo[-2:])
def one(p):
    b=get(p); os.makedirs(os.path.dirname(O+p),exist_ok=True); open(O+p,'wb').write(b); return len(b)
with f.ThreadPoolExecutor(16) as ex: print(sum(ex.map(one,todo)))
