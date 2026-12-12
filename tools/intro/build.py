import glob, os, re
from PIL import Image, ImageEnhance, ImageChops
W,H=960,540
def frames(d, start):
    fs=sorted(glob.glob(f'/tmp/rec/{d}/*.jpg'))
    if d=='sky':  # 4 fps frames f0000.. ; time of frame i = (i+1)/4
        out=[f for i,f in enumerate(fs) if (i+1)/4 >= start]
        return [f for f in out for _ in range(6)]
    return [f for f in fs if float(re.search(r't([\d.]+)\.jpg',f).group(1)) >= start-1e-3]
CUTS=[('sky',21.0,0.75,None),('k24',21.5,0.45,None),('k24b',11.0,0.55,'white'),('g24',1.2,0.4,None),('g24',7.8,0.5,None),
      ('k24b',7.5,0.6,'red'),('k24b',10.1,0.45,None),('c24',1.2,0.4,None),('c24',2.2,0.45,None),('c24',8.5,0.8,'white'),
      ('s24',1.2,0.35,None),('s24',6.3,0.5,None),('k24b',5.5,0.4,'red'),('g24',6.3,0.35,None),('k24b',12.0,0.5,None),('sky',58.25,0.55,'white')]
n=0; times=[]
red=Image.new('RGB',(W,H),(216,57,43)); white=Image.new('RGB',(W,H),(255,250,245))
for d,start,dur,flash in CUTS:
    fs=frames(d,start); k=round(dur*24); times.append(round(n/24,3))
    if len(fs)<k: print('short',d,start,len(fs),k); fs=fs+[fs[-1]]*(k-len(fs))
    for i in range(k):
        im=Image.open(fs[i]).convert('RGB').resize((W,H))
        z=1.0+0.06*(i/k)  # push in
        cw,ch=W/z,H/z; im=im.crop(((W-cw)/2,(H-ch)/2,(W+cw)/2,(H+ch)/2)).resize((W,H),Image.BICUBIC)
        im=ImageEnhance.Contrast(im).enhance(1.15); im=ImageEnhance.Color(im).enhance(0.8)
        if flash and i<3:
            im=Image.blend(im, white if flash=='white' else red, [0.75,0.4,0.15][i])
        im.save(f'/tmp/reel/frames/{n:04d}.jpg',quality=92); n+=1
print('frames',n,'seconds',n/24); print('cuts',times)
