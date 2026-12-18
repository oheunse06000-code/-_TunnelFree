"""Create offline national display tiles from the same OSM source as routing."""
import sys,math,json,zlib,collections
from pathlib import Path
import osmium
src=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
tiles=collections.defaultdict(lambda:{'r':[],'a':[],'l':[]})
levels=[7,10,12]
def xy(lat,lon,z):
 n=2**z
 return ((lon+180)/360*n,(1-math.asinh(math.tan(math.radians(lat)))/math.pi)/2*n)
def put(kind,pts,rank,name,minimum):
 for z in levels:
  if z<minimum:continue
  coords=[xy(lat,lon,z) for lat,lon in pts]
  lo=tuple(map(math.floor,(min(x for x,y in coords),min(y for x,y in coords))));hi=tuple(map(math.floor,(max(x for x,y in coords),max(y for x,y in coords))))
  for x in range(lo[0],hi[0]+1):
   for y in range(lo[1],hi[1]+1):
    q=[]
    for u,v in coords:
     a,b=round((u-x)*4096),round((v-y)*4096)
     if not q or abs(q[-2]-a)+abs(q[-1]-b)> (16 if z==7 else 3 if z==10 else 0):q.extend((a,b))
    if len(q)<4 and kind!='l':continue
    tiles[z,x,y][kind].append([rank,name,q])
class Scan(osmium.SimpleHandler):
 def node(self,n):
  t=n.tags;name=t.get('name:ko') or t.get('name')
  if not name or not n.location.valid():return
  if t.get('place') in ('city','town','village','suburb','quarter','neighbourhood'):
   p=t.get('place');level=7 if p=='city' else 10 if p in ('town','suburb') else 12
   put('l',[(n.location.lat,n.location.lon)],'region',name,level)
  elif t.get('amenity') or t.get('shop') or t.get('tourism') or t.get('railway')=='station':
   k='cafe' if t.get('amenity')=='cafe' else 'food' if t.get('amenity') in ('restaurant','fast_food') else 'station' if t.get('railway')=='station' else 'health' if t.get('amenity') in ('hospital','clinic','pharmacy') else 'shop' if t.get('shop') else 'place'
   put('l',[(n.location.lat,n.location.lon)],k,name,12)
 def way(self,w):
  t=w.tags;hw=t.get('highway');name=t.get('name:ko') or t.get('name','')
  k=None;minimum=12;rank=''
  if hw:
   rank=hw.removesuffix('_link')
   if rank not in ('motorway','trunk','primary','secondary','tertiary','residential','unclassified','living_street','service','pedestrian','footway','path','steps','track','cycleway'):return
   minimum=7 if rank in ('motorway','trunk') else 10 if rank in ('primary','secondary','tertiary') else 12;k='r'
  elif t.get('building'):k='a';rank='building'
  elif t.get('natural') in ('water','wood','scrub') or t.get('landuse') in ('forest','grass','recreation_ground','reservoir') or t.get('leisure') in ('park','garden','pitch'):
   k='a';rank='water' if t.get('natural')=='water' or t.get('landuse')=='reservoir' else 'park';minimum=10
  elif t.get('waterway') in ('river','stream'):k='r';rank='water';minimum=10
  if not k:return
  pts=[(n.location.lat,n.location.lon) for n in w.nodes if n.location.valid()]
  if len(pts)<2:return
  put(k,pts,rank,name,minimum)
  if name and k=='a' and rank=='building' and (t.get('amenity') or t.get('shop') or len(name)<24):
   put('l',[pts[0]],'place',name,12)
Scan().apply_file(str(src),locations=True,idx='flex_mem')
size=0
for (z,x,y),data in tiles.items():
 f=out/f'{z}_{x}_{y}.tfz';buf=zlib.compress(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode(),6);f.write_bytes(buf);size+=len(buf)
(out/'catalog.ts').write_text('export const displayTiles: Record<string, number> = {\n'+''.join(f'  "{f.stem}": require("./{f.name}"),\n' for f in sorted(out.glob('*.tfz')))+'};\n')
print('display tiles',len(tiles),'compressed MB',round(size/1e6,1))
