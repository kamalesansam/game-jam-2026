import sys,glob,os
from rembg import remove, new_session
from PIL import Image
s=new_session('isnet-general-use')
root='/mnt/user-data/uploads/Game Jam/Hairline - Blender References/Props'
for f in sorted(glob.glob(root+'/*/*/01 - Front study.png')):
    name=f.split('/')[-2]
    im=Image.open(f).convert('RGB')
    out=remove(im,session=s,post_process_mask=True)
    out.save(name+'.png'); print(name,out.size)
