"""Final encoded-media checks; editorial quality is never inferred from decoding."""
import argparse
import datetime as dt
import hashlib
import json
import math
import re
import subprocess
from pathlib import Path

CONTRACT = 'postproduction.v1'


def audit_media(video, timeline=None, report_path=None):
    video = Path(video)
    probe = subprocess.run(['ffprobe','-v','error','-show_streams','-show_format','-of','json',str(video)],
                           capture_output=True,text=True,check=True)
    meta = json.loads(probe.stdout)
    length = float(meta['format']['duration'])
    streams = meta['streams']
    picture = next(s for s in streams if s['codec_type']=='video')
    sound = next((s for s in streams if s['codec_type']=='audio'), None)
    findings = []
    if sound is None:
        findings.append({'severity':'block','code':'missing_audio'})
    if timeline and abs(length-float(timeline[-1]['end'])) > .15:
        findings.append({'severity':'block','code':'timeline_duration_mismatch'})
    if sound and abs(float(picture.get('start_time',0))-float(sound.get('start_time',0))) > .08:
        findings.append({'severity':'block','code':'audio_video_start_offset'})
    filters = ['ffmpeg','-hide_banner','-nostats','-xerror','-i',str(video),
               '-vf','blackdetect=d=0.12:pix_th=0.01:pic_th=0.98']
    if sound:
        filters += ['-af','silencedetect=noise=-38dB:d=0.25,loudnorm=I=-16:TP=-1.5:LRA=9:print_format=json']
    try:
        result = subprocess.run([*filters,'-f','null','-'],capture_output=True,text=True,timeout=240)
    except subprocess.TimeoutExpired:
        result = subprocess.CompletedProcess(filters, 1, '', 'Encoded-media analysis timed out.')
    if result.returncode:
        findings.append({'severity':'block','code':'decode_error','detail':result.stderr[-1000:]})
    silences=[];begin=None
    for line in result.stderr.splitlines():
        start=re.search(r'silence_start: ([\d.]+)',line)
        end=re.search(r'silence_end: ([\d.]+)',line)
        if start:begin=float(start.group(1))
        if end and begin is not None:
            silences.append({'start':begin,'end':float(end.group(1))})
            begin=None
    if begin is not None:silences.append({'start':begin,'end':length})
    for gap in silences:
        span=gap['end']-gap['start']
        head=gap['start']<.05
        tail=gap['end']>=length-.1
        if (head and span>.5) or (tail and span>.8) or (not head and not tail and span>1.5):
            findings.append({'severity':'review','code':'long_quiet_head' if head else 'long_quiet_tail' if tail else 'long_quiet_gap',**gap})
    blacks=[]
    for match in re.finditer(r'black_start:([\d.]+) black_end:([\d.]+) black_duration:([\d.]+)',result.stderr):
        start,end,span=map(float,match.groups())
        blacks.append({'start':start,'end':end,'duration':span})
        findings.append({'severity':'review','code':'black_interval','start':start,'end':end})
    loudness=None
    if sound:
        offset=result.stderr.rfind('{')
        if offset>=0:
            try:
                values=json.JSONDecoder().raw_decode(result.stderr[offset:])[0]
                loudness={k:float(values[k]) for k in ['input_i','input_tp','input_lra']}
            except (ValueError, KeyError, TypeError):
                loudness=None
            if loudness and not all(math.isfinite(v) for v in loudness.values()):
                loudness={k:v if math.isfinite(v) else None for k,v in loudness.items()}
                findings.append({'severity':'block','code':'inaudible_audio'})
            elif loudness and loudness['input_tp']>-.1:
                findings.append({'severity':'review','code':'peak_headroom','true_peak_db':loudness['input_tp']})
            if loudness and loudness['input_i'] is not None and not -20<=loudness['input_i']<=-12:
                findings.append({'severity':'review','code':'loudness_balance','integrated_lufs':loudness['input_i']})
        if loudness is None and not result.returncode:
            findings.append({'severity':'block','code':'audio_analysis_failed'})
    report={'contract':CONTRACT,'audited_at':dt.datetime.now(dt.timezone.utc).isoformat(),
            'video_sha256':hashlib.sha256(video.read_bytes()).hexdigest(),'duration_seconds':length,
            'width':picture['width'],'height':picture['height'],
            'technical_status':'blocked' if any(f['severity']=='block' for f in findings) else 'passed',
            'editorial_status':'needs_review','findings':findings,'quiet_intervals':silences,
            'black_intervals':blacks,'loudness':loudness,
            'cut_points':[float(s['start']) for s in (timeline or [])[1:]],
            'required_editorial_checks':['complete spoken starts and endings','each transition in context',
                'intentional pause and reaction lengths','sound consistency and clicks',
                'subject and caption framing at platform size'],
            'editorial_review':'No listening or subjective approval inferred from these automated checks.',
            'paid_provider_calls':0}
    if report_path:
        Path(report_path).write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
    return {'contract':CONTRACT,'report':Path(report_path).name if report_path else None,
            'technical_status':report['technical_status'],'editorial_status':report['editorial_status'],
            'finding_count':len(findings)}


if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('video',type=Path)
    parser.add_argument('--timeline',type=Path);parser.add_argument('--report',type=Path,required=True)
    args=parser.parse_args()
    timeline=json.loads(args.timeline.read_text()) if args.timeline else None
    print(json.dumps(audit_media(args.video,timeline,args.report)))
