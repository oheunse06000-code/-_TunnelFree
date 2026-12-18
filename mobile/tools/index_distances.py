"""Optional route accelerator and island connectivity, built after build_korea.py.
python -m pip install numpy scipy
python tools/index_distances.py assets/korea WORK_DIRECTORY
"""
import sys,zlib,collections
from pathlib import Path
import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components,dijkstra
out,work=map(Path,sys.argv[1:3]); cap=1<<20
tiles=sorted((int(p.stem[1:]),p) for p in out.glob('g*.tfz'))
base=np.zeros(2048,np.int32); ranges={};n=0
for t,p in tiles:
    raw=zlib.decompress(p.read_bytes());cnt=int(np.frombuffer(raw,'<i4',1)[0]);base[t]=n;ranges[t]=slice(n,n+cnt);n+=cnt
key=[];flag=[];dur=[];meters=[];xy=np.zeros((n,2),np.int32)
for t,p in tiles:
    a=np.frombuffer(zlib.decompress(p.read_bytes()),'<i4');cnt,ar,_=map(int,a[:3])
    xy[ranges[t]]=a[3:3+cnt*2].reshape(-1,2);off=a[3+cnt*2:4+cnt*3]
    g=a[4+cnt*3:4+cnt*3+ar*6].reshape(-1,6)
    u=np.repeat(np.arange(cnt,dtype=np.int32)+base[t],np.diff(off));v=base[g[:,0]//cap]+g[:,0]%cap
    key.append((np.minimum(u,v).astype(np.int64)<<32)|np.maximum(u,v))
    flag.append((g[:,4]&3).astype(np.uint8));meters.append((g[:,3]*.1).astype(np.float32));dur.append((g[:,3]*.36/(g[:,4]>>2)).astype(np.float32))
key=np.concatenate(key);flag=np.concatenate(flag);dur=np.concatenate(dur);meters=np.concatenate(meters)
points=[(37.55,126.97),(35.12,129.04),(34.8,126.39),(38.21,128.59),(36.34,127.38),(35.87,128.59),(33.50,126.52),(37.49,130.90)]
for m,code,time in [('w',2,meters/1.3),('d',1,dur)]:
    use=(flag&code)!=0;k=key[use];w=time[use];perm=np.argsort(k);k=k[perm];w=w[perm];idx=np.flatnonzero(np.r_[True,k[1:]!=k[:-1]]);w=np.minimum.reduceat(w,idx);k=k[idx]
    u=(k>>32).astype(np.int32);v=(k&0xffffffff).astype(np.int32)
    matrix=csr_matrix((np.r_[w,w],(np.r_[u,v],np.r_[v,u])),shape=(n,n))
    _,cc=connected_components(matrix,directed=False)
    sizes=np.bincount(cc);valid=sizes[cc]>500
    # The values fit in uint16. Component equality and landmark bounds are advisory.
    comps=np.zeros(n,np.int32)
    # map cluster IDs in one vectorised pass
    remap=np.zeros(len(sizes),np.int32);active=np.flatnonzero(sizes>=2);remap[active]=np.arange(1,len(active)+1);comps=remap[cc]
    vals=np.memmap(work/('lm'+m+'.bin'),np.uint16,'w+',shape=(n,len(points)))
    for j,(lat,lon) in enumerate(points):
        ds=(xy[:,0]*.000001-lat)**2+((xy[:,1]*.000001-lon)*.81)**2
        ds[~valid]=np.inf;start=int(np.argmin(ds));d=dijkstra(matrix,indices=start,directed=True)
        vals[:,j]=np.where(np.isfinite(d),np.minimum(d//15,65534),65535).astype(np.uint16)
    for t,p in tiles:
        data=comps[ranges[t]].astype('<i4').tobytes()+vals[ranges[t]].astype('<u2').tobytes()
        (out/(m+str(t)+'.tfz')).write_bytes(zlib.compress(data,6))
    print(m,'components',len(active),'landmarks',len(points),flush=True)
files=sorted(out.glob('*.tfz'))
(out/'catalog.ts').write_text('export const catalog:Record<string,number> = {\n'+''.join(f'  "{f.stem}": require("./{f.name}"),\n' for f in files)+'};\n',encoding='utf8')
