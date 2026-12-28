"""Build the offline reference graph. Input is OSM API 0.6 map.json
bbox=32.254,30.615,32.2855,30.629. Run from the repository root.
Only existing adjacent nodes are linked. No junctions inferred by proximity.
"""
import json, sys
from pathlib import Path
elements=json.loads(Path(sys.argv[1]).read_text())['elements']
nodes={x['id']:x for x in elements if x['type']=='node'}
coords={i:[n['lon'],n['lat']] for i,n in nodes.items()}
border=next(w for w in elements if w['type']=='way' and w['id']==97234548)
bounds=[coords[n] for n in border['nodes']]
assert bounds[0]==bounds[-1]

def inside(x,y):
    return sum((j>y)!=(l>y) and x<(k-i)*(y-j)/(l-j)+i for (i,j),(k,l) in zip(bounds,bounds[1:]))%2

def allowed(tags):
    return tags.get('foot',tags.get('access','yes')) in ('yes','permissive','designated') and not any(
        k in tags for k in ('barrier','construction','indoor','tunnel','bridge','steps'))

def valid(i):
    return i not in border['nodes'] and inside(*coords[i]) and allowed(nodes[i].get('tags',{}))

index={}
edges=[]
for way in elements:
    if way['type']!='way': continue
    t=way.get('tags',{})
    if t.get('highway') not in ('footway','pedestrian','service') or not allowed(t) or t.get('service') or t.get('area')=='yes': continue
    direction=t.get('oneway:foot',t.get('oneway','no'))
    if direction not in ('yes','no','-1'): continue
    for a,b in zip(way['nodes'],way['nodes'][1:]):
        if a==b or not valid(a) or not valid(b):continue
        if not inside(*[(x+y)/2 for x,y in zip(coords[a],coords[b])]):continue
        if direction=='-1': a,b=b,a
        edges.append([index.setdefault(a,len(index)),index.setdefault(b,len(index)),int(t['highway']=='service'),int(direction!='no')])
# Retain the campus-connected network only. Isolated stubs must not
# capture a GPS fix and imply a path from an unattached parking lot.
adj={i:set() for i in index.values()}
for a,b,_,_ in edges:
    adj[a].add(b)
    adj[b].add(a)
components=[]
pending=set(adj)
while pending:
    queue=[pending.pop()]
    found=set(queue)
    while queue:
        for i in adj[queue.pop()]:
            if i in pending:
                pending.remove(i)
                found.add(i)
                queue.append(i)
    components.append(found)
main=max(components,key=len)
key={i:j for j,i in enumerate(sorted(main))}
edges=[[key[a],key[b],road,one] for a,b,road,one in edges if a in main]
index={i:key[j] for i,j in index.items() if j in main}
assert len(edges)>800
data={'attribution':'© OpenStreetMap contributors https://www.openstreetmap.org/copyright','license':'https://opendatacommons.org/licenses/odbl/1-0/',
      'bounds':bounds,'nodes':[coords[i] for i in index],'edges':edges}
Path('apps/mobile/public/assets/campus-walk-v1.json').write_text(json.dumps(data,separators=(',',':'))+'\n')
print(len(index),len(edges),sum(e[2]==0 for e in edges))
