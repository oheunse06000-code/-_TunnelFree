"""Build smartphone discovery tiles from the same Korea OSM extract as the road map."""
import sys, math, json, zlib
from collections import defaultdict
from pathlib import Path
import osmium

categories = dict(cafe='카페', restaurant='음식점', fast_food='음식점', hospital='병원', clinic='의원', pharmacy='약국', fuel='주유소', charging_station='전기차 충전소', toilets='화장실', bus_station='버스터미널', parking='주차장', convenience='편의점', bus_stop='버스정류장', station='역', park='공원')
tiles = defaultdict(list)
class Places(osmium.SimpleHandler):
    def add(self, obj, loc):
        if not loc.valid(): return
        tags=obj.tags
        cat=next((categories[tags.get(k)] for k in ('amenity','highway','railway','shop','leisure') if tags.get(k) in categories),None)
        if not cat: return
        lat,lon=loc.lat,loc.lon
        p=dict(name=tags.get('name:ko') or tags.get('name') or cat,category=cat,latitude=lat,longitude=lon)
        for field,keys in {'phone':('contact:phone','phone'),'website':('contact:website','website'),'hours':('opening_hours',),'wheelchair':('wheelchair',),'brand':('brand','operator'),'fee':('fee',),'cuisine':('cuisine',)}.items():
            value=next((tags.get(k) for k in keys if tags.get(k)),None)
            if value:p[field]=value
        addr=' '.join(v for v in (tags.get('addr:city'),tags.get('addr:street'),tags.get('addr:housenumber')) if v)
        if addr:p['address']=addr
        tiles[math.floor((lat-32)*4)*48+math.floor((lon-123)*4)].append(p)
    def node(self,n):self.add(n,n.location)
    def way(self,w):
        if len(w.nodes):self.add(w,w.nodes[len(w.nodes)//2].location)
if __name__=='__main__':
    Places().apply_file(sys.argv[1],locations=True)
    root=Path(sys.argv[2]);catalog=root/'catalog.ts'
    lines=[x for x in catalog.read_text().splitlines() if '"poiExtra' not in x and x.strip()!='};']
    for k,rows in sorted(tiles.items()):
        name='poiExtra'+str(k)
        (root/(name+'.tfz')).write_bytes(zlib.compress(json.dumps(rows,ensure_ascii=False,separators=(',',':')).encode(),9))
        lines.append(f'  "{name}": require("./{name}.tfz"),')
    catalog.write_text('\n'.join(lines+['};','']))
    print(sum(map(len,tiles.values())),len(tiles))
