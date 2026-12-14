"""Bounded primary-source feed discovery. Candidates need editorial verification."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import datetime as dt
import email.utils
import json
from pathlib import Path
import urllib.request
import xml.etree.ElementTree as ET
from zoneinfo import ZoneInfo

NY=ZoneInfo('America/New_York')

ROOT=Path(__file__).resolve().parent.parent
MAX_BYTES=2_000_000
KEYWORDS=('model','agent','llm','voice','speech','audio','memory','context','reason','inference','open','codex','claude','gemini','gpt','realtime','tool','embedding')

def search_plan(now, production=None):
    """Expandable discovery prompts, not an eligibility whitelist or evidence."""
    if production is None:
        production=json.loads((ROOT/'config/production.json').read_text())
    scope=production.get('research_scope') or {}
    dimensions=scope.get('dimensions') or production.get('topics') or []
    since=(now-dt.timedelta(hours=48)).date().isoformat()
    # Keep older clients compatible, while the owner-approved broad scope does
    # not force a mathematics, science or technology result to mention AI.
    ai_term=' AI' if scope.get('require_ai_connection',True) else ''
    return [{'dimension':d,'query':f'{d}{ai_term} research paper experiment release results after:{since}',
             'required':'Open the original paper, theorem, experiment, data/code or official release. Verify publication/announcement versus submission/revision/observation dates, methods, assumptions, availability and caveats. Distinguish claimed proof, preprint, peer-reviewed result, simulation, measured experiment and replication; no forced AI connection.'}
            for d in dimensions]

def normalize_date(value):
    try:return dt.datetime.fromisoformat(value.replace('Z','+00:00'))
    except ValueError:return email.utils.parsedate_to_datetime(value)

def read_feed(source,now):
    if 'url' not in source:return {'source':source['name'],'status':'requires_browser_discovery','page':source['discovery_page'],'candidates':[]}
    try:
        req=urllib.request.Request(source['url'],headers={'User-Agent':'TheAISignal/1.0 (public news research)'})
        with urllib.request.urlopen(req,timeout=15) as response:
            body=response.read(MAX_BYTES+1)
        if len(body)>MAX_BYTES:raise ValueError('Feed exceeds bounded size')
        root=ET.fromstring(body);items=root.findall('.//item');ns={'a':'http://www.w3.org/2005/Atom'}
        if not items:items=root.findall('a:entry',ns)
        out=[]
        for item in items[:100]:
            title=item.findtext('title') or item.findtext('a:title',namespaces=ns) or ''
            date=item.findtext('pubDate') or item.findtext('a:published',namespaces=ns) or item.findtext('a:updated',namespaces=ns)
            url=item.findtext('link')
            if not url:
                links=item.findall('a:link',ns);url=next((x.get('href') for x in links if x.get('rel','alternate')=='alternate'),None)
            if not date or not url:continue
            try:published=normalize_date(date)
            except (ValueError,TypeError):continue
            if published.tzinfo is None:published=published.replace(tzinfo=dt.timezone.utc)
            age=(now-published).total_seconds()/3600
            if not 0<=age<=48:continue
            score=sum(k in title.lower() for k in KEYWORDS)
            # Score helps triage; never drop a fresh primary-feed item because its
            # title lacks our current vocabulary. A field can advance under new names.
            out.append({'title':title,'url':url,'feed_timestamp':published.isoformat(),'relevance':score,'verified':False})
        return {'source':source['name'],'status':'feed_read','candidates':out[:20]}
    except Exception as error:
        # Never serialize arbitrary provider errors or raw payloads.
        return {'source':source['name'],'status':'degraded','error_type':type(error).__name__,'candidates':[]}

def discover(folder):
    now=dt.datetime.now(NY);sources=json.loads((ROOT/'config/sources.json').read_text())
    with ThreadPoolExecutor(max_workers=4) as pool:results=list(pool.map(lambda x:read_feed(x,now),sources))
    folder.mkdir(parents=True,exist_ok=True)
    result={'discovered_at':now.isoformat(),'lookback_hours':48,'sources':results,'search_plan':search_plan(now),
            'scope_policy':'Topic dimensions and source registry are expandable discovery seeds, not a closed category or publisher whitelist. Follow adjacent primary evidence across AI, mathematics, science and technology; an AI connection is optional. Do not claim an ASI timeline from a release or benchmark.',
            'status':'candidates_only','required_next_step':'Open canonical primary pages and verify event dates, claims, availability, caveats; search missed sources and adjacent domains in browser. Never render feed text directly. Review research/learning context under docs/RESEARCH_AND_LEARNING_2026-11-18.md and docs/MATH_SCIENCE_TECH_COVERAGE_2026-11-23.md before selecting the episode mode.'}
    (folder/'discovery.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({'path':str(folder/'discovery.json'),'candidates':sum(len(r['candidates']) for r in results),'sources':[{'name':r['source'],'status':r['status']} for r in results]}))

if __name__=='__main__':
    ap=argparse.ArgumentParser();ap.add_argument('--out',type=Path,required=True);args=ap.parse_args();discover(args.out)
