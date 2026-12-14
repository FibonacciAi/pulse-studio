import math, re, wave
import numpy as np
from caption_text import phrase_chunks,timed_cues
FORMATS={'shorts':(1080,1920),'x-square':(1080,1080),'x-feed':(1080,1350),'yt-wide':(1920,1080)}
def stamp(t):
    ms=round(t*1000)
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'

def groups(text,limit=7):
    # Keep the release name intact instead of dividing "five point" / "five".
    # This is standard display notation; provider input and speech stay intact.
    text=re.sub(r"\bHaiku five point five('s)?\b",lambda m:"Haiku 5.5"+(m[1] or ''),text,flags=re.I)
    text=re.sub(r'\bd one\b','d1',text,flags=re.I)
    text=re.sub(r'\bthree B model\b','3B model',text,flags=re.I)
    # Keep spoken initialisms together on screen instead of splitting "U" / "I"
    # across successive captions. This changes display text, never speech input.
    for abbreviation in ('CEO','UI','AI','API','GPU','CPU','LLM','MCP','ASR','TII','CPP','OCR','GPT','US','EU','CVS','MRI'):
        text=re.sub(r'\b'+r'\s+'.join(abbreviation)+r'\b',abbreviation,text)
    text=re.sub(r'\bGPT six point one Sol\b','GPT-6.1 Sol',text,flags=re.I)
    text=re.sub(r'\bllama dot CPP\b','llama.cpp',text,flags=re.I)
    text=re.sub(r'\bQwen four Max\b','Qwen4-Max',text,flags=re.I)
    text=re.sub(r'\ba thousand and twenty four tokens\b','1,024 tokens',text,flags=re.I)
    words=text.split()
    if not words:return []
    # Phrase-aware cues (October 17): break at punctuation/clause boundaries,
    # never end a cue on a function word, keep names and number+unit together,
    # never flash a one-word tail. Same word limit; provider spans retained.
    return [' '.join(c) for c in phrase_chunks(words,limit)]

def preview_timeline(edition):
    timeline=[];start=0
    for s in edition['scenes']:
        end=start+s['duration'];chunks=groups(s['narration'])
        cues=timed_cues(chunks,start,end)
        timeline.append({'start':start,'end':end,'cues':cues});start=end
    return timeline

def sound(folder,timeline,prism=False,air=False,pulse=False):
    sr=48000;length=timeline[-1]['end'];x=np.arange(math.ceil(length*sr))/sr
    if pulse:
        # Original minimal breakbeat at 132 BPM. Low level keeps narration dominant.
        a=np.zeros((len(x),2));rng=np.random.default_rng(741);beat=60/132
        for k in range(math.ceil(length/beat*2)):
            start=int(k*beat*.5*sr);n=min(int(.18*sr),len(a)-start)
            if n<=0:continue
            u=np.arange(n)/sr
            if k%8 in (0,3,4):
                kick=np.sin(math.tau*(62*u+8*(1-np.exp(-u*35))))*np.exp(-u*26)*np.minimum(u/.006,1)*.035
                a[start:start+n,:]+=kick[:,None]
            if k%8 in (2,6):
                noise=rng.normal(0,1,n);snare=np.convolve(noise,np.ones(4)/4,'same')*np.exp(-u*36)*np.minimum(u/.003,1)*.015
                a[start:start+n,:]+=snare[:,None]
            hat=(rng.normal(0,1,n)-rng.normal(0,1,n))*.002*np.exp(-u*95)*np.minimum(u/.002,1)
            a[start:start+n,k%2]+=hat
        for s in timeline:
            start=int(s['start']*sr);n=min(int(.22*sr),len(a)-start);u=np.arange(n)/sr
            blip=np.sin(math.tau*(520*u+1100*u*u))*np.exp(-u*22)*np.minimum(u/.01,1)*.02
            a[start:start+n,:]+=blip[:,None]
        a*=np.minimum(x/.12,1)[:,None]*np.clip((length-x)/.6,0,1)[:,None]
        with wave.open(str(folder/'sound.wav'),'wb') as f:
            f.setnchannels(2);f.setsampwidth(2);f.setframerate(sr);f.writeframes((a*32767).astype('<i2').tobytes())
        return
    if air:
        # Short stereo air swells and soft plucks, with silence under most speech.
        a=np.zeros((len(x),2));rng=np.random.default_rng(741)
        for i,s in enumerate(timeline):
            start=max(0,int((s['start']-.08)*sr));count=min(int(.55*sr),len(a)-start)
            u=np.arange(count)/sr;noise=rng.normal(0,1,count)
            noise=noise-np.convolve(noise,np.ones(20)/20,mode='same')
            envelope=np.sin(np.pi*u/.55)**2*np.exp(-u*3)
            sweep=(noise*.06+np.sin(math.tau*(670*u+430*u*u))*.015)*envelope
            pan=np.linspace(.2,.8,count)
            a[start:start+count,0]+=sweep*(1-pan);a[start:start+count,1]+=sweep*pan
            if i==0:
                for j,freq in enumerate([440,554.37,659.25]):
                    offset=start+int(j*.16*sr);n=min(int(.55*sr),len(a)-offset);tt=np.arange(n)/sr
                    note=np.sin(math.tau*freq*tt)*np.exp(-tt*9)*np.minimum(tt/.025,1)*.022
                    a[offset:offset+n,:]+=note[:,None]*np.array([.6,.6])
        with wave.open(str(folder/'sound.wav'),'wb') as f:
            f.setnchannels(2);f.setsampwidth(2);f.setframerate(sr);f.writeframes((a*32767).astype('<i2').tobytes())
        return
    # Original restrained tonal bed and short transition pulses; no licensed music.
    a=np.zeros(len(x))
    for freq,amp in ([(146.83,.003),(220,.002),(293.66,.001)] if prism else [(110,.006),(164.8138,.004),(220,.002)]):
        a+=np.sin(x*freq*math.tau)*amp*(.6+.4*np.sin(x*.2)**2)
    for s in timeline:
        local=x-s['start'];mask=(local>=0)&(local<.5)
        a[mask]+=np.sin(2*math.pi*(420*local[mask]-160*local[mask]**2))*np.exp(-local[mask]*13)*(.02 if prism else .045)
    a*=np.minimum(x/.5,1)*np.minimum((length-x)/.8,1)
    with wave.open(str(folder/'sound.wav'),'wb') as f:
        f.setnchannels(1);f.setsampwidth(2);f.setframerate(sr);f.writeframes((a*32767).astype('<i2').tobytes())
