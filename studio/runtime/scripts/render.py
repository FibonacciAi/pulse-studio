"""Portable silent editorial video renderer. No model calls, speech charges, or posting."""
import argparse, hashlib, json, math, shutil, subprocess, tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

FORMATS={'x':(1080,1350),'youtube':(1080,1920),'tiktok':(1080,1920),'farcaster':(1080,1080),'zora':(1080,1080),'linkedin':(1080,1350)}

def font(size,bold=False):
    names=['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf','/System/Library/Fonts/Supplemental/Arial Bold.ttf' if bold else '/System/Library/Fonts/Supplemental/Arial.ttf']
    for name in names:
        if Path(name).is_file():return ImageFont.truetype(name,size)
    return ImageFont.load_default(size=size)

def wrap(draw,text,f,width):
    rows=[];line=''
    for word in text.split():
        trial=(line+' '+word).strip()
        if draw.textbbox((0,0),trial,font=f)[2]>width and line:rows.append(line);line=word
        else:line=trial
    if line:rows.append(line)
    return rows

def frame(scene,w,h,index,count,title,demo,art=None):
    im=Image.new('RGB',(w,h),'#0a1020');draw=ImageDraw.Draw(im);scale=w/1080;margin=round(64*scale)
    for y in range(h):
        k=y/h;draw.line((0,y,w,y),fill=(round(10+9*k),round(16+12*k),round(32+20*k)))
    if art:
        illustration=Image.open(art).convert('RGB');illustration.thumbnail((round(w*.45),round(h*.26)))
        overlay=Image.new('RGB',(w,h),'#0a1020');overlay.paste(illustration,(w-illustration.width,round(h*.60)));im=Image.blend(im,overlay,.22);draw=ImageDraw.Draw(im)
    orange='#ff7954';muted='#9caec7';draw.rectangle((margin,round(86*scale),margin+round(120*scale),round(100*scale)),fill=orange)
    draw.text((margin,round(130*scale)),'SYNTHETIC DEMO' if demo else 'DRAFT · REVIEW BEFORE POSTING',font=font(round(28*scale)),fill=muted)
    available=h-round(460*scale);head_size=round(86*scale);body_size=round(41*scale)
    while True:
        hf,bf=font(head_size,True),font(body_size);heads=wrap(draw,scene['heading'],hf,w-2*margin);bodies=wrap(draw,scene['body'],bf,w-2*margin)
        if len(heads)*head_size*1.18+len(bodies)*body_size*1.45+70*scale<=available:break
        head_size-=2;body_size-=1
        if body_size<round(25*scale):raise ValueError('Scene copy exceeds readable mobile layout.')
    y=round(260*scale)
    for row in heads:draw.text((margin,y),row,font=hf,fill='white');y+=round(head_size*1.18)
    y+=round(55*scale)
    for row in bodies:draw.text((margin,y),row,font=bf,fill='#c7d6ed');y+=round(body_size*1.45)
    footer=h-round(140*scale);draw.line((margin,footer,w-margin,footer),fill='#35445e',width=max(1,round(2*scale)))
    draw.text((margin,footer+round(30*scale)),title[:52],font=font(round(24*scale)),fill=muted)
    draw.text((w-margin-round(80*scale),round(126*scale)),f'{index+1:02d}',font=font(round(35*scale),True),fill=orange)
    return im

def run(bundle,out,channels,size=None,audio=None,art=None):
    if not shutil.which('ffmpeg') or not shutil.which('ffprobe'):raise RuntimeError('Install ffmpeg and ffprobe.')
    e=bundle['edition'];assert 3<=len(e['scenes'])<=7
    out.mkdir(parents=True,exist_ok=True);results=[]
    declared=sum(s['seconds'] for s in e['scenes']);audio_seconds=None
    if audio:
        audio_info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(audio)]))
        if not any(s['codec_type']=='audio' for s in audio_info['streams']):raise ValueError('Provided narration has no audio stream.')
        audio_seconds=float(audio_info['format']['duration'])
        if not 1<audio_seconds<=180:raise ValueError('Narration duration is outside the bounded range.')
    scene_seconds=[s['seconds']*(audio_seconds/declared if audio_seconds else 1) for s in e['scenes']]
    for ch in channels:
        if ch not in FORMATS or ch not in bundle['project']['channels']:raise ValueError('Unsupported project destination.')
        native_w,native_h=FORMATS[ch];w=size or native_w;h=round(native_h*w/native_w)//2*2
        with tempfile.TemporaryDirectory(prefix='pulse-render-') as temp:
            temp=Path(temp);parts=[]
            for i,scene in enumerate(e['scenes']):
                if not isinstance(scene['seconds'],(int,float)) or not 4<=scene['seconds']<=30:raise ValueError('Invalid scene duration.')
                png=temp/f'{i}.png';frame(scene,w,h,i,len(e['scenes']),e['title'],e.get('demo',False),art).save(png)
                part=temp/f'{i}.mp4';subprocess.run(['ffmpeg','-v','error','-y','-loop','1','-framerate','30','-i',str(png),'-t',str(scene_seconds[i]),'-vf',f"scale={w+32}:{h+40},crop={w}:{h}:x='16+12*sin(t*.22)':y='20+15*cos(t*.18)'",'-an','-c:v','libx264','-preset','veryfast','-crf','21','-pix_fmt','yuv420p',str(part)],check=True);parts.append(part)
            listing=temp/'concat.txt';listing.write_text(''.join(f"file '{p}'\n" for p in parts));silent=temp/'silent.mp4'
            subprocess.run(['ffmpeg','-v','error','-y','-f','concat','-safe','0','-i',str(listing),'-c','copy',str(silent)],check=True)
            target=out/f'{ch}-preview.mp4'
            if audio:
                subprocess.run(['ffmpeg','-v','error','-y','-i',str(silent),'-i',str(audio),'-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac','-b:a','160k','-shortest','-movflags','+faststart',str(target)],check=True)
            else:subprocess.run(['ffmpeg','-v','error','-y','-i',str(silent),'-c','copy','-movflags','+faststart',str(target)],check=True)
            subprocess.run(['ffmpeg','-v','error','-i',str(target),'-f','null','-'],check=True)
            info=json.loads(subprocess.check_output(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(target)]));stream=next(x for x in info['streams'] if x['codec_type']=='video')
            assert stream['width']==w and stream['height']==h and stream['r_frame_rate']=='30/1'
            expected=audio_seconds or declared;duration=float(info['format']['duration']);assert abs(duration-expected)<.25
            if audio:assert any(s['codec_type']=='audio' for s in info['streams'])
            results.append({'channel':ch,'file':target.name,'width':w,'height':h,'seconds':duration,'sha256':hashlib.sha256(target.read_bytes()).hexdigest(),'decode':'passed','speech':'user_supplied_unverified' if audio else 'absent','publication':'not_performed'})
    result={'contract':'pulse-render.v1','edition_fingerprint':e['fingerprint'],'demo':e.get('demo',False),'status':'local_render_verified','results':results,'scene_seconds':scene_seconds,'audio_full_length_verified':bool(audio),'caption_status':'provider_aligned_captions_exported_separately' if e.get('speech_captions_srt') else 'scene_reading_captions_not_speech_timestamps','paid_provider_calls':0}
    (out/'render-receipt.json').write_text(json.dumps(result,indent=2)+'\n');return result

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--bundle',type=Path,required=True);ap.add_argument('--out',type=Path,required=True);ap.add_argument('--formats',default='youtube,x,farcaster');ap.add_argument('--preview-width',type=int);ap.add_argument('--audio',type=Path);ap.add_argument('--image',type=Path);args=ap.parse_args()
    if args.preview_width and (args.preview_width<360 or args.preview_width>1080 or args.preview_width%2):raise ValueError('Preview width must be an even value between 360 and 1080.')
    print(json.dumps(run(json.loads(args.bundle.read_text()),args.out,args.formats.split(','),args.preview_width,args.audio,args.image)))
