import numpy as np, sys
from PIL import Image
from scipy import ndimage as ndi
def clean(im):
    a=np.array(im.convert('RGBA')).astype(np.float32)
    al=a[...,3]; al=np.clip((al-10)/(244-10),0,1)*255; a[...,3]=al
    return a.astype(np.uint8)
def split(name, labels, minpx=1500, dil=9, order='lr'):
    a=clean(Image.open('/tmp/gen/%s.png'%name))
    m=a[...,3]>40
    md=ndi.binary_dilation(m,iterations=dil)
    lab,n=ndi.label(md)
    objs=ndi.find_objects(lab); out=[]
    for i,sl in enumerate(objs):
        cnt=(m[sl]&(lab[sl]==i+1)).sum()
        if cnt<minpx: continue
        out.append((sl,i+1,cnt))
    if order=='lr': out.sort(key=lambda o:o[0][1].start)
    else: out.sort(key=lambda o:(o[0][0].start>450, o[0][1].start))  # 2 rows
    print(name,len(out),'objects')
    for (sl,idx,cnt),lb in zip(out,labels):
        sub=a[sl].copy(); sub[...,3]=np.where(lab[sl]==idx,sub[...,3],0)
        ys,xs=np.where(sub[...,3]>8); sub=sub[ys.min():ys.max()+1,xs.min():xs.max()+1]
        Image.fromarray(sub).save(lb+'.png'); print(' ',lb,sub.shape[1],sub.shape[0])
split('pair1',['sam-1','tanu-1'])
split('pair2',['sam-2','tanu-2'])
split('pair3',['sam-3','tanu-3'])
split('doors',['glass','lift'])
split('props1',['umbrella','sign','bolts','scissors','pebble','spool','tangle','cable'],order='rows')
