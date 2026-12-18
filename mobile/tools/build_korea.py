"""Build the national mobile data from the Geofabrik South Korea OSM PBF.
python -m pip install osmium
python tools/build_korea.py south-korea-latest.osm.pbf assets/korea WORK_DIRECTORY
"""
import array
import collections
import hashlib
import json
import math
from pathlib import Path
import re
import sqlite3
import struct
import sys
import zlib
import osmium

PBF, OUT, WORK = map(Path, sys.argv[1:4])
OUT.mkdir(parents=True, exist_ok=True)
WORK.mkdir(parents=True, exist_ok=True)
CAP = 1 << 20
SPEED = dict(motorway=90, trunk=70, primary=55, secondary=45, tertiary=40,
             unclassified=35, residential=30, living_street=15, service=15, road=30)
FOOT = {'footway', 'pedestrian', 'path', 'steps', 'track', 'cycleway', 'bridleway'}
BLOCK = {'no', 'private', 'agricultural', 'forestry', 'emergency', 'military'}
def tile(lat, lon):
    return ((lat-32000000)//250000)*48+(lon-123000000)//250000
def pack(x):
    return json.dumps(x, ensure_ascii=False, separators=(',', ':')).encode()
def dump(stem, data):
    buf=zlib.compress(data,6)
    path=OUT/(stem+'.tfz')
    path.write_bytes(buf)
    return len(buf)
def distance(a,b):
    return math.hypot((a[1]-b[1])*.11132,(a[2]-b[2])*.11132*math.cos((a[1]+b[1])*math.pi/360e6))
def masks(tags):
    h=tags.get('highway','')
    base=h.removesuffix('_link')
    if base not in SPEED and h not in FOOT: return (0,0,0)
    access=tags.get('access','yes')
    car=tags.get('motorcar',tags.get('motor_vehicle',tags.get('vehicle',access)))
    foot=tags.get('foot',access)
    drive=base in SPEED and car not in BLOCK and tags.get('area')!='yes'
    walk=(base not in ('motorway','trunk') or foot in ('designated','permissive') or tags.get('foot')=='yes') and foot not in BLOCK
    if h in ('cycleway','bridleway') and tags.get('foot') not in ('yes','designated','permissive'): walk=False
    one=tags.get('oneway','yes' if tags.get('junction')=='roundabout' or base=='motorway' else 'no')
    wf=tags.get('oneway:foot','no')
    speed=SPEED.get(base,15)
    if h.endswith('_link'):speed=min(speed,45)
    sign=re.match(r'^(\d+)$',tags.get('maxspeed',''))
    if sign:speed=max(5,min(speed,int(sign.group(1))))
    return ((1 if drive and one!='-1' else 0)|(2 if walk and wf!='-1' else 0),
            (1 if drive and one not in ('1','yes','true') else 0)|(2 if walk and wf not in ('1','yes','true') else 0), speed)
def category(t):
    if t.get('railway') in ('station','halt'): return ('역',0)
    if t.get('aeroway') in ('aerodrome','terminal'):return ('공항',1)
    if t.get('amenity') in ('bus_station','university','townhall','hospital'):return ('주요 시설',1)
    if t.get('place'): return ('지역',2)
    if t.get('amenity')=='parking':return ('주차장',8)
    if t.get('tourism') or t.get('leisure'):return ('여행·여가',3)
    if t.get('amenity') or t.get('shop') or t.get('office'):return ('장소',4)
    if t.get('building') or t.get('addr:street'):return ('건물·주소',5)
    if t.get('highway') not in ('bus_stop','crossing','traffic_signals',None):return ('도로',7)
    return ('장소',6)

db=sqlite3.connect(WORK/'stage.sqlite')
db.executescript("""
PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; PRAGMA temp_store=FILE;
DROP TABLE IF EXISTS ways; DROP TABLE IF EXISTS poi; DROP TABLE IF EXISTS arcs; DROP TABLE IF EXISTS geom;
CREATE TABLE ways(id INTEGER PRIMARY KEY,osm INTEGER, f INTEGER,b INTEGER,speed INTEGER,tunnel INTEGER,name TEXT,refs BLOB);
CREATE TABLE poi(n TEXT,lat INTEGER,lon INTEGER,cat TEXT,rank INTEGER);
CREATE TABLE arcs(tile INTEGER,v INTEGER,w INTEGER,shape INTEGER,way INTEGER,dm INTEGER,mask INTEGER);
CREATE TABLE geom(tile INTEGER,slot INTEGER,name TEXT,poly TEXT);
""")
seen=set(); junction=set(); restricted=[]; blocked={}; tunnel_parts={}; next_way=0
class Scan(osmium.SimpleHandler):
    def poi(self,t,lat,lon):
        if not (32800000<=lat<=38800000 and 124000000<=lon<=132100000):return
        nm=t.get('name:ko') or t.get('name') or ''
        street=t.get('addr:street'); num=t.get('addr:housenumber')
        address=(street+' '+num) if street and num else ''
        cat,rank=category(t)
        if not nm and cat=='주차장' and t.get('access') not in BLOCK:nm='주차장'
        if cat=='주차장' and t.get('access') in BLOCK:return
        for name in dict.fromkeys([nm,address]):
            if name and len(name)<160:db.execute('INSERT INTO poi VALUES(?,?,?,?,?)',(name,lat,lon,cat if name==nm else '주소',rank))
    def node(self,n):
        t=n.tags
        if t.get('barrier'):
            car=t.get('motor_vehicle',t.get('motorcar',t.get('access','')))
            if car in BLOCK or (not car and t.get('barrier') in ('bollard','block','cycle_barrier','bus_trap','jersey_barrier')):
                blocked[n.id]=1;junction.add(n.id)
            if t.get('foot') in BLOCK:blocked[n.id]=blocked.get(n.id,0)|2;junction.add(n.id)
        if t.get('name') or t.get('name:ko') or t.get('addr:housenumber') or t.get('amenity')=='parking':
            self.poi(t,round(n.location.lat*1e6),round(n.location.lon*1e6))
    def way(self,w):
        global next_way
        t=w.tags
        f,b,sp=masks(t) if t.get('highway') else (0,0,0)
        if not (f or b or t.get('name') or t.get('name:ko') or t.get('addr:housenumber') or t.get('amenity')=='parking'):return
        if not len(w.nodes):return
        try:
            nr=w.nodes[len(w.nodes)//2].location
        except TypeError:
            nr=next(iter(w.nodes)).location
        if nr.valid():self.poi(t,round(nr.lat*1e6),round(nr.lon*1e6))
        if not (f or b):return
        coords=[(n.ref,round(n.location.lat*1e6),round(n.location.lon*1e6)) for n in w.nodes if n.location.valid()]
        if len(coords)!=len(w.nodes) or len(coords)<2:return
        nm=t.get('name:ko') or t.get('name') or ''
        is_tunnel=t.get('tunnel','no') not in ('no','false','0','culvert') or '지하차도' in nm
        next_way+=1
        if is_tunnel:tunnel_parts[next_way]=(coords[0][0],coords[-1][0],nm,sum(distance(x,y) for x,y in zip(coords,coords[1:])))
        vals=array.array('q')
        for ref,lat,lon in coords:
            if ref in seen:junction.add(ref)
            else:seen.add(ref)
            vals.extend((ref,lat,lon))
        junction.update((coords[0][0],coords[-1][0]))
        db.execute('INSERT INTO ways VALUES(?,?,?,?,?,?,?,?)',(next_way,w.id,f,b,sp,int(is_tunnel),nm,vals.tobytes()))
    def relation(self,r):
        t=r.tags
        if t.get('type')!='restriction' or any(x in t.get('except','') for x in ('motorcar','motor_vehicle')):return
        rule=t.get('restriction:motorcar') or t.get('restriction:motor_vehicle') or t.get('restriction','')
        if not rule.startswith(('only_','no_')):return
        members=list((m.role,m.type,m.ref) for m in r.members)
        frm=[v for role,k,v in members if role=='from' and k=='w'];to=[v for role,k,v in members if role=='to' and k=='w'];via=[v for role,k,v in members if role=='via' and k=='n']
        if len(via)==1:
            junction.add(via[0]);restricted.extend((via[0],a,b,rule) for a in frm for b in to)

header=osmium.io.Reader(str(PBF));stamp=header.header().get('osmosis_replication_timestamp');header.close()
Scan().apply_file(str(PBF),locations=True,idx='flex_mem')
db.commit();seen.clear()
print('source',stamp,'ways',next_way,'junctions',len(junction),flush=True)
# Join adjoining pieces of the same named tunnel; connect unnamed pieces only at unambiguous two-way joins.
parent={w:w for w in tunnel_parts}
def root(w):
    while parent[w]!=w:parent[w]=parent[parent[w]];w=parent[w]
    return w
joins=collections.defaultdict(list)
for w,(a,b,n,d) in tunnel_parts.items():
    joins[a,n].append(w);joins[b,n].append(w)
for (node,name),group in joins.items():
    if name or len(group)==2:
        for w in group[1:]:parent[root(w)]=root(group[0])
lengths=collections.defaultdict(float)
for w,v in tunnel_parts.items():lengths[root(w)]+=v[3]
tw={w:max(1,round(lengths[root(w)])) for w in tunnel_parts}
tiles=collections.defaultdict(lambda:array.array('i'));vertices={};shapes=collections.Counter();wayids={}
def vertex(p):
    n,lat,lon=p
    idx=vertices.get(n)
    if idx is not None:return idx
    t=tile(lat,lon); ar=tiles[t]; slot=len(ar)//2
    if not(0<=t<2047 and slot<CAP):raise ValueError('tile bounds')
    idx=t*CAP+slot; ar.extend((lat,lon));vertices[n]=idx;return idx
def polyline(pts):
    out=[];a=b=0
    for _,lat,lon in pts:
        for dif in (lat-a,lon-b):
            d=(dif<<1)^(dif>>31)
            while d>=32:out.append(chr((d&31)+95));d>>=5
            out.append(chr(d+63))
        a,b=lat,lon
    return ''.join(out)
for w,osm,f,b,sp,tunnel,nm,raw in db.execute('SELECT * FROM ways'):
    wayids[osm]=w
    pts=list(struct.iter_unpack('=qqq',raw));i=0;meter=0
    for j in range(1,len(pts)):
        meter+=distance(pts[j-1],pts[j])
        if pts[j][0] not in junction and meter<185 and j+1<len(pts):continue
        u=vertex(pts[i]);v=vertex(pts[j]);t=u//CAP
        if u!=v and meter>.05:
            slot=shapes[t];shapes[t]+=1
            assert slot<CAP-1
            key=t*CAP+slot+1
            db.execute('INSERT INTO geom VALUES(?,?,?,?)',(t,slot,nm,polyline(pts[i:j+1])))
            for origin,dest,sign,mask,ref in [(u,v,1,f,pts[i][0]),(v,u,-1,b,pts[j][0])]:
                mask&=~blocked.get(ref,0)
                if mask:db.execute('INSERT INTO arcs VALUES(?,?,?,?,?,?,?)',(origin//CAP,origin%CAP,dest,key*sign,w,max(1,round(meter*10)),sp*4+mask))
        i=j;meter=0
db.commit()
rules=collections.defaultdict(list)
for via,a,b,kind in restricted:
    if via in vertices and a in wayids and b in wayids:
        idx=vertices[via];rules[idx//CAP].append([idx%CAP,wayids[a],wayids[b],int(kind.startswith('only_')),int(kind.endswith('u_turn'))])
db.execute('CREATE INDEX ai ON arcs(tile,v)');db.execute('CREATE INDEX gi ON geom(tile,slot)')
graph={};geom={};spatial={};buckets=collections.defaultdict(list)
print('tiles',len(tiles),'vertices',len(vertices),'shapes',sum(shapes.values()),flush=True)
for t,coords in sorted(tiles.items()):
    count=len(coords)//2; offsets=array.array('i',[0])*(count+1);arcs=array.array('i')
    for v,dest,shape,w,dm,flags in db.execute('SELECT v,w,shape,way,dm,mask FROM arcs WHERE tile=? ORDER BY v',(t,)):
        arcs.extend((dest,shape,w,dm,flags,tw.get(w,0)));offsets[v+1]+=1
    for i in range(count):offsets[i+1]+=offsets[i]
    rr=array.array('i',[v for row in rules[t] for v in row])
    data=b''.join([struct.pack('<iii',count,len(arcs)//6,len(rr)//5),coords.tobytes(),offsets.tobytes(),arcs.tobytes(),rr.tobytes()])
    dump('g'+str(t),data);graph[t]=len(data)
    entries=list(db.execute('SELECT name,poly FROM geom WHERE tile=? ORDER BY slot',(t,)))
    dump('s'+str(t),pack(entries));geom[t]=len(entries)
# Group by initial character. A nationwide contains fallback uses the native geocoder.
for n,lat,lon,cat,rank in db.execute('SELECT n,round(avg(lat)),round(avg(lon)),cat,min(rank) FROM poi GROUP BY n,lat/700,lon/700,cat ORDER BY min(rank),n'):
    norm=''.join(n.split()).lower()
    if not norm:continue
    row=[n,int(lat),int(lon),cat,rank]
    buckets[ord(norm[0])%101].append(row)
    if cat=='주차장':spatial.setdefault(tile(int(lat),int(lon)),[]).append(row)
for key,rows in buckets.items():dump('p'+str(key),pack(rows))
for key,rows in spatial.items():dump('k'+str(key),pack(rows))
files=sorted(OUT.glob('*.tfz'))
(OUT/'catalog.ts').write_text('export const catalog:Record<string,number> = {\n'+''.join(f'  "{f.stem}": require("./{f.name}"),\n' for f in files)+'};\n',encoding='utf8')
meta={'timestamp':stamp,'ways':next_way,'vertices':len(vertices),'edges':sum(shapes.values()),'places':sum(map(len,buckets.values())),'tiles':len(graph),'restrictions':sum(map(len,rules.values())),'source':'Geofabrik South Korea, OpenStreetMap contributors, ODbL 1.0'}
(OUT/'metadata.json').write_bytes(pack(meta));print(meta,flush=True)
