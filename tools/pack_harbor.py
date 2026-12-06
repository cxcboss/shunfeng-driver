"""Rebuild the compact scenery library from the GLB folders of the four Kenney CC0 kits.
Usage: python tools/pack_harbor.py <folder-containing-unpacked-kits>
Requires numpy and Pillow. The production build uses the checked-in output.
"""
import json
import struct
import sys
import zlib
from pathlib import Path
import numpy as np
from PIL import Image

CATALOG = {
    'car-kit': ['sedan','delivery','van','suv','hatchback-sports'],
    'city-kit-commercial':['building-a','building-b','building-c','building-e','building-g','building-j','building-k'],
    'city-kit-suburban':['building-type-b','building-type-d','building-type-g','building-type-k','building-type-m'],
    'watercraft-kit':['boat-sail-a','boat-fishing-small','boat-tug-a','ship-ocean-liner-small'],
}
def load(path):
    data=path.read_bytes()
    size=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+size])
    return doc,data[28+size:]
def accessor(doc,buf,index):
    a=doc['accessors'][index]
    v=doc['bufferViews'][a['bufferView']]
    columns={'SCALAR':1,'VEC3':3,'VEC2':2}[a['type']]
    dtype={5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
    offset=v.get('byteOffset',0)+a.get('byteOffset',0)
    stride=v.get('byteStride',np.dtype(dtype).itemsize*columns)
    return np.ndarray((a['count'],columns),dtype=dtype,buffer=buf,offset=offset,
        strides=(stride,np.dtype(dtype).itemsize))
def main():
    source=Path(sys.argv[1])
    body=bytearray()
    header={}
    for kit,names in CATALOG.items():
        root=source/kit/'Models'/'GLB format'
        texture=np.asarray(Image.open(root/'Textures/colormap.png').convert('RGB'))
        for name in names:
            doc,buf=load(root/(name+'.glb'))
            parts=[]
            parents={kid:i for i,node in enumerate(doc['nodes']) for kid in node.get('children',[])}
            def world(i):
                node=doc['nodes'][i]
                x,y,z,w=node.get('rotation',[0,0,0,1])
                m=np.eye(4)
                m[:3,:3]=np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
                   [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
                   [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])@np.diag(node.get('scale',[1,1,1]))
                m[:3,3]=node.get('translation',[0,0,0])
                if 'matrix' in node:m=np.array(node['matrix']).reshape(4,4).T
                return world(parents[i])@m if i in parents else m
            for i,node in enumerate(doc['nodes']):
                if 'mesh' not in node:continue
                transform=world(i)
                for prim in doc['meshes'][node['mesh']]['primitives']:
                    attrs=prim['attributes']
                    pos=accessor(doc,buf,attrs['POSITION']).astype('f4')@transform[:3,:3].T+transform[:3,3]
                    normal=accessor(doc,buf,attrs['NORMAL'])@np.linalg.inv(transform[:3,:3])
                    normal/=np.maximum(np.linalg.norm(normal,axis=1,keepdims=True),1e-8)
                    if kit=='car-kit':
                        pos[:,[0,2]]*=-1
                        normal[:,[0,2]]*=-1
                    uv=accessor(doc,buf,attrs['TEXCOORD_0'])
                    px=np.minimum((uv[:,0]%1*texture.shape[1]).astype(int),texture.shape[1]-1)
                    py=np.minimum((uv[:,1]%1*texture.shape[0]).astype(int),texture.shape[0]-1)
                    rgb=texture[py,px]
                    lo,hi=pos.min(axis=0),pos.max(axis=0)
                    span=np.maximum(hi-lo,1e-8)
                    quant=np.round((pos-lo)/span*65535).astype('<u2')
                    indices=accessor(doc,buf,prim['indices']).ravel().astype('<u2')
                    item={'id':node.get('name','body'),'min':lo.round(6).tolist(),'span':span.round(6).tolist(),
                          'v':len(pos),'n':len(indices),'o':len(body)}
                    body.extend(quant.tobytes())
                    body.extend(np.round(normal*127).astype('i1').tobytes())
                    body.extend(rgb.tobytes());body.extend(indices.tobytes())
                    parts.append(item)
            header[name]=parts
    description=json.dumps(header,separators=(',',':')).encode()
    preamble=struct.pack('<I',len(description))+description
    preamble+=bytes((-len(preamble))%4)
    target=Path('harbor/assets/harbor-meshes.bin')
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_bytes(zlib.compress(preamble+body,9))
    print(len(header),'models,',target.stat().st_size,'bytes')
if __name__=='__main__': main()
