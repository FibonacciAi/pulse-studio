#!/usr/bin/env python3
"""Offline Studio films. One numbered narration WAV per scene, no external media."""
import json
import math
import subprocess
import sys
import tempfile
import wave
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

import numpy as np
from PIL import Image, ImageDraw

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from signal_render import block, require_headroom, sound, stamp, audit_media, FORMATS, L
from caption_text import phrase_chunks, timed_cues

FPS, SR = 30, 48000
FORM = {'wide':'yt-wide', 'portrait':'shorts', 'square':'x-square'}
INK, WHITE, MUTED = '#091521', '#fff9ec', '#a6bccc'
MINT, GOLD, CORAL = '#59eaca', '#ffc865', '#ff8967'
GRID = '#2b4252'


def run(*args):
    return subprocess.check_output(args, timeout=90)


def plan(out, job):
    starts = []
    if job['mode'] == 'demo':
        duration = float(run('ffprobe','-v','error','-show_entries','format=duration',
                             '-of','csv=p=0',str(out/'rec.mp4')))
        starts = [round(float(t)*FPS) for t in job['starts']] + [round(duration*FPS)]
        if (len(starts)!=len(job['lines'])+1 or starts[0]!=0
                or any(a>=b for a,b in zip(starts,starts[1:]))):
            raise ValueError('Give each recorded scene its own start and a visible pause.')
    timeline, chunks = [], []
    cursor = 0
    for i,line in enumerate(job['lines']):
        raw = run('ffmpeg','-v','error','-i',str(out/f'{i}.wav'),'-ac','1',
                  '-ar',str(SR),'-f','f32le','-')
        a = np.frombuffer(raw, '<f4').copy()
        edges = np.flatnonzero(np.abs(a)>.002)
        if not len(edges) or not np.isfinite(a).all():
            raise ValueError(f'Line {i+1} has no usable speech. Regenerate it.')
        a = a[max(0,edges[0]-1440):edges[-1]+2880]
        ramp = min(384, len(a)//2)
        a[:ramp] *= np.linspace(0,1,ramp)
        a[-ramp:] *= np.linspace(1,0,ramp)
        a *= min(.12/max(.001,np.sqrt(np.mean(a*a))), .84/np.abs(a).max())
        begin = cursor/FPS
        offset = .24 if starts else .14
        end = begin + offset + len(a)/SR
        clip = starts[i+1]-starts[i] if starts else 0
        frames = max(clip, math.ceil((end-begin+(.46 if i==len(job['lines'])-1 else .23))*FPS))
        words = line['text'].split()
        if not words:
            raise ValueError(f'Add narration to line {i+1}.')
        parts = [' '.join(p) for p in phrase_chunks(words,7 if job['aspect']=='wide' else 5)]
        cues = timed_cues(parts, begin+offset*.5, end+.1)
        cursor += frames
        timeline.append(dict(start=begin, end=cursor/FPS, frames=frames, recorded=clip, cues=cues))
        chunks.append((round((begin+offset)*SR),a))
    if cursor > 600*FPS:
        raise ValueError('This cut exceeds ten minutes. Split it into two films.')
    return timeline, chunks


def mix(tmp, timeline, chunks, music):
    n = round(timeline[-1]['end']*SR)
    if music:
        sound(tmp, timeline, pulse=True)
        with wave.open(str(tmp/'sound.wav'),'rb') as f:
            track = np.frombuffer(f.readframes(n),'<i2').reshape(-1,2).astype('f')/32768
    else:
        track = np.zeros((n,2),'f')
    for i,a in chunks:
        if music:
            track[i:i+len(a)] *= .54
        track[i:i+len(a)] += a[:,None]
    with wave.open(str(tmp/'mix.wav'),'wb') as f:
        f.setparams((2,2,SR,0,'NONE',''))
        f.writeframes((np.clip(track,-1,1)*32767).astype('<i2').tobytes())


def ease(x):
    t = min(1,max(0,x))
    return t*t*(3-2*t)


@lru_cache(90)
def label(w,h,s,kind,size,minimum,c):
    im = Image.new('RGBA',(w,h))
    if s:
        block(ImageDraw.Draw(im),0,0,w,h,s,kind,size,minimum,c,True)
    return im


def text(im,x,y,w,h,s,size,c=WHITE,kind='text',floor=24):
    w,h = int(w),int(h)
    pic = label(w,h,str(s),kind,size,floor,c)
    im.paste(pic,(round(x-w/2),round(y-h/2)),pic)


def bars(detail):
    parts = detail.split('|')
    if not 2<=len(parts)<=4:
        raise ValueError('Add two to four values separated by |, for example Sum=128|Radical=30.')
    defaults = ['Sum','Radical'] if detail.strip()=='128|30' else 'ABCD'
    values = []
    for i,part in enumerate(parts):
        name,_,number = part.rpartition('=')
        try:
            v = float(number)
        except ValueError:
            raise ValueError('Use numbers or Label=number separated by | for bars.') from None
        if not math.isfinite(v) or v<0:
            raise ValueError('Bar values must be finite and nonnegative.')
        values.append((name.strip() or defaults[i],number.strip(),v))
    return values


def diagram(im,rect,style,detail,u,accent):
    x,y,w,h = rect
    cx,cy = x+w/2,y+h/2
    d = ImageDraw.Draw(im)
    if style=='factors':
        r = int(min(h/9,w/25))
        for row,(num,factor,n,c) in enumerate([(3,3,1,GOLD),(125,5,3,CORAL),(128,2,7,MINT)]):
            ty = int(y+h*(row+.5)/3)
            left = x+w*.23
            step = w*.118
            spread = ease(u*4.6-row*.36)
            fold = ease((u-.64)*4.8)
            text(im,x+w*.081,ty,w*.15,h*.3,num,int(r*1.57),c)
            text(im,x+w*.18,ty,w*.055,h*.27,'=' if spread==1 and fold==0 else '→',int(r*1.1))
            for k in reversed(range(n)):
                tx = int(left+r+step*k*spread*(1-fold))
                d.ellipse((tx-r,ty-r+5,tx+r,ty+r+5),fill=GRID)
                d.ellipse((tx-r,ty-r,tx+r,ty+r),fill=c)
                text(im,tx,ty,2*r,2*r,factor,int(r*1.12),INK)
                if k and spread==1 and fold==0:
                    text(im,tx-step/2,ty,step-2*r,h*.27,'×',int(r*.72),MUTED,floor=14)
        if u>.86:
            text(im,x+w*.68,cy,w*.54,h*.57,'2 × 3 × 5 = 30',int(w*.075),WHITE)
    elif style=='bars':
        series = bars(detail)
        peak = max(v for _,_,v in series) or 1
        for j,(name,value,v) in enumerate(series):
            ty = y+h*(j+.5)/len(series)
            bh = min(72,h*.37/len(series))
            left = x+w*.265
            length = w*.51
            color = [accent,MINT if accent==GOLD else GOLD,CORAL,'#aacaff'][j]
            text(im,x+w*.12,ty,w*.23,h*.9/len(series),name,48)
            d.rounded_rectangle((left,ty-bh/2,left+length,ty+bh/2),7,GRID)
            size = length*(v/peak)*ease(u*2.7-j*.15)
            if size>0:
                d.rounded_rectangle((left,ty-bh/2,left+size,ty+bh/2),min(7,size/2),color)
            text(im,x+w*.89,ty,w*.2,h*.8/len(series),value,64,color)
    elif style=='timeline':
        steps = [s.strip() for s in detail.split('|') if s.strip()]
        if not 1<=len(steps)<=4:
            raise ValueError('Add up to four timeline labels separated by |.')
        bh = h/len(steps)
        left = x+w*.12
        d.line((left,y+bh/2,left,y+h-bh/2),GRID,6)
        d.line((left,y+bh/2,left,y+bh/2+ease(u)*(h-bh)),accent,6)
        for j,s in enumerate(steps):
            ty = y+bh*(j+.5)
            c = accent if j<=ease(u)*(len(steps)-1) else MUTED
            r = min(36,int(bh*.36))
            d.ellipse((left-r,ty-r,left+r,ty+r),c)
            text(im,left,ty,2*r,2*r,j+1,r,INK)
            text(im,cx+w*.07,ty,w*.73,bh*.91,s,64,WHITE if c==accent else MUTED)
    else:
        if not detail:
            raise ValueError('Add a detail for this '+style+' visual.')
        # A restrained kinetic rosette behind the focal phrase.
        radius = min(h*.46,w*.32)
        for k in range(26):
            angle = k*math.pi/26 + u*.45
            pts = []
            for p in range(61):
                phi = p*math.tau/60
                a,b = radius*math.cos(phi),radius*.52*math.sin(phi)
                pts.append((cx+a*math.cos(angle)-b*math.sin(angle),
                            cy+a*math.sin(angle)+b*math.cos(angle)))
            d.line(pts,'#183645',2)
        s = '“'+detail+'”' if style=='quote' else detail
        text(im,cx,cy+32*(1-ease(u*4)),w*.95,h*.87,s,
                 96 if style=='quote' else 218,WHITE if style=='quote' else accent,
                 'text' if style=='quote' else 'head',32)


@contextmanager
def screen(out,size):
    if size is None:
        yield None
        return
    w,h = size
    vf = f'fps={FPS},scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:0x091521'
    with subprocess.Popen(['ffmpeg','-v','error','-i',str(out/'rec.mp4'),'-vf',vf,
                           '-pix_fmt','rgb24','-f','rawvideo','-'],stdout=subprocess.PIPE) as reader:
        try:
            yield reader.stdout
        finally:
            if reader.poll() is None:
                reader.terminate()


def render(out,job,timeline,tmp):
    fmt = FORM[job['aspect']]
    w,h = FORMATS[fmt]
    short = fmt=='shorts'
    mode = job['mode']
    demo = mode=='demo'
    accent = job.get('brandAccent') or {'demo':CORAL,'news':GOLD,'explainer':MINT}[mode]
    x = 56 if short else int(w*.058)
    safe = w-2*x-(L.UI_RIGHT_PORTRAIT if short else 0)
    cx = x+safe/2
    top = 145 if short else 69
    cap = h-L.UI_BOTTOM[fmt]-L.CAPTION_BAR[fmt]
    source = str(job.get('source') or '').strip()
    if source.startswith(('http://','https://')):
        source = urlsplit(source).hostname or ''
    if mode=='news' and job.get('date'):
        source = f"{job['date']}    /    {source}"
    bottom = cap-(96 if source else 24)
    header_end = top+60
    scene_top = header_end+(246 if short else 174)
    rect = (x,scene_top,safe,bottom-scene_top)
    base = Image.new('RGB',(w,h),INK)
    bd = ImageDraw.Draw(base)
    for k in range(2):
        bd.rectangle((x+k*35,top-14,x+28+k*35,top+14),[accent,WHITE][k])
    name = {'demo':'DEMO','news':'THE AI SIGNAL','explainer':'EXPLAINER'}[mode]
    text(base,x+223,top,292,54,name,36,accent,'mono')
    bd.line((x,top+50,x+safe,top+50),GRID,3)
    if source:
        text(base,cx,bottom+42,safe,72,'Source   /   '+source,38,MUTED)
    bd.rectangle((0,cap,w,h),'#040d15')
    size = None
    if demo:
        size = (safe//2*2,(bottom-scene_top-10)//2*2)
    args = ['ffmpeg','-v','error','-nostdin','-y','-f','rawvideo','-pix_fmt','rgb24',
            '-s',f'{w}x{h}','-framerate',str(FPS),'-i','pipe:0','-i',str(tmp/'mix.wav'),
            '-af','highpass=f=65,loudnorm=I=-16:TP=-2:LRA=7','-ar',str(SR),
            '-c:a','aac','-b:a','192k','-c:v','libx264','-threads','4','-preset','veryfast',
            '-pix_fmt','yuv420p','-crf','18','-movflags','+faststart',str(tmp/'film.mp4')]
    with screen(out,size) as frames, subprocess.Popen(args,stdin=subprocess.PIPE) as enc:
        try:
            for i,(line,t) in enumerate(zip(job['lines'],timeline)):
                picture = base.copy()
                detail = (line.get('detail') or '').strip()
                heading = line.get('heading') or job['title']
                text(picture,x+safe-94,top,188,58,f'{i+1:02d} / {len(timeline):02d}',32,WHITE,'mono')
                style = line.get('visual','title')
                if not demo and not detail and style=='title':
                    detail = heading
                    heading = job['title'] if heading!=job['title'] else ''
                text(picture,cx, (header_end+scene_top)/2+4, safe, scene_top-header_end-16,
                     (heading or detail) if demo else heading,90 if demo else 100,WHITE,'head',30)
                prev = None
                for n in range(t['frames']):
                    now = t['start']+n/FPS
                    u = n/max(1,t['frames']-1)
                    im = picture.copy()
                    if demo:
                        if n<t['recorded']:
                            raw = frames.read(size[0]*size[1]*3)
                            if raw:
                                prev = Image.frombytes('RGB',size,raw)
                            elif prev is None or n<t['recorded']-2:
                                raise ValueError('Incomplete recording. Record the demo again.')
                        im.paste(prev,(x,scene_top+5))
                    else:
                        diagram(im,rect,style,detail,u,accent)
                    cue = next((c for c in t['cues'] if c['start']<=now<c['end']),None)
                    if cue:
                        text(im,cx,cap+L.CAPTION_BAR[fmt]/2,safe,L.CAPTION_BAR[fmt]-6,
                             cue['text'],L.CAPTION[fmt],WHITE,'text',30)
                    ImageDraw.Draw(im).line((x,top+50,x+safe*now/timeline[-1]['end'],top+50),accent,4)
                    enc.stdin.write(im.tobytes())
        finally:
            enc.stdin.close()
        if enc.wait(timeout=60):
            raise ValueError('Film encoding failed. Check FFmpeg and free disk space.')


def main(out):
    require_headroom(out)
    job = json.loads((out/'input.json').read_text())
    timeline,chunks = plan(out,job)
    with tempfile.TemporaryDirectory(dir=out) as scratch:
        tmp = Path(scratch)
        mix(tmp,timeline,chunks,job.get('music',False))
        render(out,job,timeline,tmp)
        audit = audit_media(tmp/'film.mp4',timeline,out/'audit.json')
        if audit['technical_status']!='passed':
            raise ValueError('The encoded film failed its technical audit.')
        cues = [c for scene in timeline for c in scene['cues']]
        (out/'captions.srt').write_text(''.join(
            f"{i}\n{stamp(c['start'])} --> {stamp(c['end'])}\n{c['text']}\n\n"
            for i,c in enumerate(cues,1)))
        (out/'timeline.json').write_text(json.dumps(timeline,indent=2))
        (tmp/'film.mp4').replace(out/'film.mp4')
        print(json.dumps(audit))


if __name__=='__main__':
    try:
        main(Path(sys.argv[1]).resolve())
    except ValueError as e:
        sys.exit(str(e))
