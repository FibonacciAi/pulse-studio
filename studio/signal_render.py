#!/usr/bin/env python3
"""Unscheduled, local campaign previews. No AI Signal edition or production writes."""
import ast, sys, os, math, json, tempfile, shutil, subprocess, wave, re
from pathlib import Path
from functools import lru_cache
sys.dont_write_bytecode=True
HERE=Path(__file__).resolve().parent
BUNDLE=HERE/'signal_src'
FPS=24
sys.path.insert(0,str(BUNDLE))
from signal_core import FORMATS,preview_timeline,stamp,sound
from postproduction import audit_media
from media_preflight import require_headroom
from caption_text import phrase_lines
import legibility as L
from PIL import Image,ImageDraw,ImageFont
import numpy as np
CHANNELS={'x':'x-feed','youtube':'yt-wide','tiktok':'shorts'}
def cmd(args,**kw):
    return subprocess.run(args,check=True,capture_output=True,timeout=45,**kw).stdout
def audio(scenes,tmp):
    chunks=[]; voiced=False; hz=48000
    try:
        for s in scenes:
            (tmp/'line.txt').write_text(s['narration'].replace('[','').replace(']',''))
            cmd(['/usr/bin/say','-v','Samantha','-r','166','-f',str(tmp/'line.txt'),'-o',str(tmp/'voice.aiff')])
            a=np.frombuffer(cmd(['ffmpeg','-v','error','-i',str(tmp/'voice.aiff'),'-ac','1','-ar',str(hz),'-f','f32le','-']),dtype='<f4').copy()
            edges=np.flatnonzero(np.abs(a)>.001)
            if not len(edges): raise ValueError('empty local voice')
            a=a[max(0,edges[0]-2400):edges[-1]+3600]
            a[:384]*=np.linspace(0,1,384);a[-576:]*=np.linspace(1,0,576)
            a*=min(.14/max(1e-4,float(np.sqrt(np.mean(a*a)))),.8/float(np.abs(a).max()))
            chunks.append(a)
        voiced=True
    except (OSError,ValueError,subprocess.SubprocessError):
        chunks=[np.zeros(round(hz*len(s['narration'].split())/2.65)) for s in scenes]
    for s,c in zip(scenes,chunks):
        s['duration']=math.ceil(max(2.5,len(c)/hz+.22)*FPS)/FPS
    timeline=preview_timeline({'scenes':scenes})
    if timeline[-1]['end']>48:raise ValueError('Shorten narration to fit the 48-second campaign preview.')
    sound(tmp,timeline,pulse=True)
    with wave.open(str(tmp/'sound.wav'),'rb') as f:
        mix=np.frombuffer(f.readframes(f.getnframes()),dtype='<i2').reshape(-1,2).astype('float32')/32768
    mix*=.55 if voiced else 1
    for t,a in zip(timeline,chunks):
        begin=round(t['start']*hz)
        mix[begin:begin+len(a)]+=a[:,None]
    cmd(['ffmpeg','-v','error','-f','f32le','-ac','2','-ar','48000','-i','-','-af','loudnorm=I=-16:TP=-2.5:LRA=9','-ar','48000','-c:a','aac','-b:a','96k',str(tmp/'master.m4a')],input=mix.astype('<f4').tobytes())
    return timeline,voiced
@lru_cache(None)
def font(kind,size):
    names={'head':'Impact.ttf','text':'Arial Bold.ttf','mono':'Menlo.ttc'}
    paths=[Path('/System/Library/Fonts/Supplemental')/names[kind],Path('/System/Library/Fonts')/names[kind],Path('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf')]
    return ImageFont.truetype(str(next(p for p in paths if p.exists())),size)
def fit(text,w,h,kind,maximum,minimum):
    text=' '.join(str(text).split())
    for size in range(maximum,minimum-1,-2):
        f=font(kind,size);rows=[];pending=''
        for word in text.split():
            line=(pending+' '+word).strip()
            if f.getlength(line)>w:
                if pending:rows.append(pending)
                pending=word
                while f.getlength(pending)>w:
                    count=len(pending)-1
                    while count and f.getlength(pending[:count])>w:count-=1
                    if not count:raise ValueError('Text too wide')
                    rows.append(pending[:count]);pending=pending[count:]
            else:pending=line
        if pending:rows.append(pending)
        dy=round(size*(1.13 if kind=='head' else 1.19))
        if dy*len(rows)<=h:
            if kind=='text':rows=phrase_lines(text.split(),f.getlength,w,len(rows)) or rows
            return rows,dy,f
    raise ValueError('Shorten the heading, details or long words in this campaign.')
def block(draw,x,y,width,height,text,kind,size,minimum,color,center=False):
    rows,gap,f=fit(text,width,height,kind,size,minimum)
    y0=y+(height-len(rows)*gap)//2 if center else y
    for j,r in enumerate(rows):draw.text((x+width//2 if center else x,y0+j*gap),r,font=f,fill=color,anchor='mt' if center else 'lt')
    return len(rows)*gap
def layout(scene,i,fmt,brief):
    w,h=FORMATS[fmt];wide=w>h;vertical=fmt=='shorts'
    accent=['#c8fb60','#ff855c','#83dffc'][i%3]
    ink='#10151b';white='#f8f8ee'
    pad=70 if not vertical else 62
    top=118 if vertical else 62
    safe=w-pad*2-(L.UI_RIGHT_PORTRAIT if vertical else 0)
    out=Image.new('RGB',(w,h),ink);d=ImageDraw.Draw(out)
    d.rectangle((pad,top,pad+29,top+29),fill=accent)
    block(d,pad+48,top,safe-224,62,brief['brand'].upper(),'mono',36,18,white)
    d.text((pad+safe,top),f'{i+1:02d} / {len(brief["scenes"]):02d}',font=font('mono',30),anchor='rt',fill=accent)
    d.line((pad,top+70,pad+safe,top+70),'#485260',3)
    caption_y=h-L.UI_BOTTOM[fmt]-L.CAPTION_BAR[fmt]-48
    text_w=810 if wide else safe
    y=top+132
    y+=block(d,pad,y,text_w,314 if wide else (322 if not vertical else 348),scene['heading'],'head',148 if wide else 136,52,white)+24
    y+=block(d,pad,y,text_w,320 if wide else (426 if vertical else 286),scene['body'],'text',54,L.SECONDARY[fmt],'#d3dbe5')+36
    if i==len(brief['scenes'])-1 and brief['cta']:
        y+=block(d,pad,y,text_w,134,brief['cta'],'text',46,34,accent)+20
    x0,y0=(962,top+126) if wide else (pad,y)
    aw=w-pad-x0;ah=(h-100 if wide else caption_y-30)-y0
    if (wide and y>h-10) or ah<48:raise ValueError('Shorten campaign text to fit mobile safety margins.')
    return out,(x0,y0,aw,ah),accent,caption_y,safe,pad
def artwork(im,area,i,u,accent):
    x,y,w,h=area
    tile=Image.new('RGB',(w,h),accent);d=ImageDraw.Draw(tile)
    ink='#111821';white='#fcfaf3'
    if i%3==0:
        for j in range(19):
            k=j/18;cx=w*(.05+.9*k);cy=h*(.52+.14*math.sin(k*5+u*4))
            a=w*(.09+.085*math.sin(k*3+u*2));b=h*(.33+.22*math.cos(k*4+u*3))
            d.ellipse((cx-a,cy-b,cx+a,cy+b),outline=ink,width=7)
    if i%3==1:
        for j in range(17):
            k=j/16;yy=h*(.18+.64*(.5+.5*math.cos(4*k+4*u)))
            d.rounded_rectangle((j*w/17+4,yy-16,(j+1)*w/17-4,h*1.35),radius=20,fill=white if j==8 else ink)
    if i%3==2:
        for j in range(7):
            xx=w*(j-2+u*2)/5;th=w*.095
            d.polygon([(xx,-10),(xx+th,-10),(xx+th*2,h*.5),(xx+th,h+10),(xx,h+10),(xx+th,h*.5)],fill=ink if j!=4 else white)
    im.paste(tile,(x,y))
def encode(brief,ch,timeline,tmp,out):
    fmt=CHANNELS[ch];w,h=FORMATS[fmt];target=out/(ch+'.mp4')
    rate=int(min(1400,13300/timeline[-1]['end']-96))
    args=['ffmpeg','-v','error','-nostdin','-f','rawvideo','-pix_fmt','rgb24','-s',f'{w}x{h}','-framerate',str(FPS),'-i','pipe:0','-i',str(tmp/'master.m4a'),'-c:a','copy','-c:v','libx264','-threads','3','-preset','veryfast','-pix_fmt','yuv420p','-crf','22','-maxrate',f'{rate}k','-bufsize',f'{rate}k','-movflags','+faststart',str(target)]
    with subprocess.Popen(args,stdin=subprocess.PIPE) as proc:
        try:
            for i,(s,t) in enumerate(zip(brief['scenes'],timeline)):
                base,area,accent,cy,safe,pad=layout(s,i,fmt,brief)
                count=round(s['duration']*FPS);prev=None
                for j in range(count):
                    now=t['start']+j/FPS;u=j/count
                    cue=next(c['text'] for c in t['cues'] if c['end']>now)
                    if cue!=prev:
                        picture=base.copy();d=ImageDraw.Draw(picture)
                        if ch!='youtube':
                            block(d,pad,cy,safe,L.CAPTION_BAR[fmt]+20,cue,'text',L.CAPTION[fmt],32,'#ffffff',True)
                        prev=cue
                    artwork(picture,area,i,u,accent)
                    d.line((0,6,w*now/timeline[-1]['end'],6),fill=accent,width=12)
                    proc.stdin.write(picture.tobytes())
        finally:proc.stdin.close()
        if proc.wait(timeout=30):raise RuntimeError('Video encoding failed.')
    report=out/(ch+'-audit.json')
    audit_media(target,timeline,report)
    result=json.loads(report.read_text());result['bytes']=target.stat().st_size
    if result['bytes']>=2000000:raise ValueError('Clip exceeded Studio upload size. Shorten the script.')
    return result
def main():
    brief=json.load(sys.stdin);scenes=brief['scenes']
    channels=list(dict.fromkeys(brief.get('channels') or list(CHANNELS)))
    if not 1<=len(scenes)<=6 or not set(channels)<=CHANNELS.keys():raise ValueError('Unsupported scene count or channel.')
    for s in scenes:
        for k,limit in [('heading',80),('body',175),('narration',400)]:
            if not isinstance(s.get(k),str) or not s[k].strip() or len(s[k])>limit:raise ValueError('Invalid scene '+k)
    brief['brand']=str(brief.get('brand') or brief.get('title') or 'Campaign')[:42]
    brief['cta']=str(brief.get('cta') or '')[:56]
    out=Path(sys.argv[1]).resolve();out.mkdir(exist_ok=True,parents=True);require_headroom(out)
    if any((out/file).exists() for file in ['captions.srt','audit.json','timeline.json']+[c+e for c in channels for e in ('.mp4','-audit.json')]):
        raise ValueError('Output already exists. Choose a fresh directory.')
    with tempfile.TemporaryDirectory(dir=out) as scratch:
        tmp=Path(scratch)
        timeline,voiced=audio(scenes,tmp)
        cues=[c for t in timeline for c in t['cues']]
        (out/'captions.srt').write_text(''.join(f"{n}\n{stamp(c['start'])} --> {stamp(c['end'])}\n{c['text']}\n\n" for n,c in enumerate(cues,1)))
        (out/'timeline.json').write_text(json.dumps(timeline,indent=2))
        cuts={ch:encode(brief,ch,timeline,tmp,out) for ch in channels}
        result={'technical_status':'passed' if all(v['technical_status']=='passed' for v in cuts.values()) else 'blocked','editorial_status':'needs_review','channels':cuts,'audio':'macOS local speech' if voiced else 'instrumental only; speech unavailable','paid_provider_calls':0,'publication':'not_performed','captions':'X and TikTok burned in; YouTube sidecar','pipeline':['produce.preview_timeline','produce.sound','caption_text','mobile_graphics.FORMATS','legibility','postproduction.audit_media']}
        (out/'audit.json').write_text(json.dumps(result,indent=2,allow_nan=False))
        print(json.dumps({k:v for k,v in result.items() if k!='channels'}))
        if result['technical_status']!='passed':sys.exit(1)
if __name__=='__main__':
    try: main()
    except (ValueError,KeyError) as e:
        print(str(e),file=sys.stderr);sys.exit(1)

