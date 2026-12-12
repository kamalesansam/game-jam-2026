# The room the premonition voice is heard in: 2.2 s of dark, decaying noise used as an echo (fx.sh). Seeded, so it is the same every time.
import numpy as np, soundfile as sf
sr=24000; n=int(sr*2.2); t=np.arange(n)/sr
rng=np.random.default_rng(7)
ir=np.zeros((n,2))
for c in range(2):
    x=rng.standard_normal(n)*np.exp(-t/0.55)
    # darken: one-pole lowpass rising with time
    y=np.zeros(n); a=0.0
    for i in range(n):
        k=0.55-0.4*min(1,t[i]/1.5); a+= k*(x[i]-a); y[i]=a
    y[:int(0.018*sr)]=0  # predelay
    ir[:,c]=y
ir/=np.abs(ir).max()*8
import os
sf.write(os.path.join(os.path.dirname(os.path.abspath(__file__)), "room.wav"), ir, sr)
