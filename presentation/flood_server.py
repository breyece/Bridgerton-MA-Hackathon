"""Optional localhost USGS demo; Python standard library, no keys required."""
import argparse,datetime as dt,json,math,mimetypes,re,threading,time,urllib.request,urllib.parse,urllib.error,webbrowser
from pathlib import Path
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
ROOT=Path(__file__).resolve().parent
BASE='https://api.waterdata.usgs.gov/ogcapi/v1/collections/'
UTC=dt.timezone.utc
COORDS=json.loads((ROOT/'data/bridge-coordinates.json').read_text(encoding='utf-8'))
CACHE={};LOCK=threading.Lock()
class DataError(Exception):pass

def timestamp():return dt.datetime.now(UTC).isoformat()
def parsed(s):return dt.datetime.fromisoformat(s.replace('Z','+00:00')).astimezone(UTC)
def request(collection,**params):
 url=BASE+collection+'/items?'+urllib.parse.urlencode({'f':'json','limit':10000,**params})
 with LOCK:
  cached=CACHE.get(url)
  if cached and time.monotonic()-cached[0]<300:return cached[1],url
 features=[];next_url=url
 for _ in range(5):
  try:
   req=urllib.request.Request(next_url,headers={'User-Agent':'BridgeDesk-USGS-demo/1.0','Accept':'application/geo+json'})
   with urllib.request.urlopen(req,timeout=25) as response:body=response.read(30_000_001)
   if len(body)>30_000_000:raise DataError('USGS response exceeded size limit.')
   data=json.loads(body)
   if not isinstance(data.get('features'),list):raise DataError('Unexpected USGS response format.')
  except (urllib.error.URLError,TimeoutError,ValueError,OSError) as e:raise DataError('USGS request failed or timed out. No substitute readings were generated.') from e
  features.extend(data['features']);next_url=next((x['href'] for x in data.get('links',[]) if x.get('rel')=='next'),None)
  if not next_url:break
  if not next_url.startswith(BASE):raise DataError('Unexpected USGS pagination link.')
 else:raise DataError('USGS results were truncated; no partial baseline will be scored.')
 with LOCK:CACHE[url]=(time.monotonic(),features)
 return features,url

def distance(a,b):
 lat1,lon1,lat2,lon2=map(math.radians,[*a,*b]);x=math.sin((lat2-lat1)/2)**2+math.cos(lat1)*math.cos(lat2)*math.sin((lon2-lon1)/2)**2
 return 6371*2*math.asin(min(1,math.sqrt(x)))
def observation(feature,now=None):
 p=feature['properties'];now=now or dt.datetime.now(UTC)
 try:
  value=float(p['value']);at=parsed(p['time'])
  if not math.isfinite(value) or value<=-9999 or at>now+dt.timedelta(minutes=5):return None
  if p.get('parameter_code')=='00060' and value<0:return None
  if p.get('unit_of_measure') not in ('ft^3/s','ft3/s','ft'):return None
  return {'value':value,'unit':p['unit_of_measure'],'timestamp':p['time'],'parameter_code':p['parameter_code'],'time_series_id':p['time_series_id'],'approval_status':p.get('approval_status'),'qualifier':p.get('qualifier'),'age_hours':round((now-at).total_seconds()/3600,2)}
 except (ValueError,TypeError,KeyError):return None

def percentile(values,x):return 100*(sum(v<x for v in values)+.5*sum(v==x for v in values))/len(values)
def quantile(values,p):
 s=sorted(values);i=(len(s)-1)*p;return s[int(i)]+(s[min(int(i)+1,len(s)-1)]-s[int(i)])*(i-int(i))
def score_readings(latest,history,recent):
 # Score only sufficient, same-unit daily-mean history, never fabricated thresholds.
 values=[x['value'] for x in history]
 if len(values)<365:return None,[],None
 pct=percentile(values,latest['value']);pressure=max(0,min(100,2*(pct-50)))
 factors=[{'name':'Historical high-water exposure','value':round(pct,2),'unit':'percentile','weight':1.0,'points':round(pressure,2),'explanation':'2 × max(0, percentile − 50); capped at 100. Current instantaneous reading compared with prior five-year daily means, across all seasons.'}]
 target=parsed(latest['timestamp'])-dt.timedelta(hours=24)
 previous=min(recent,key=lambda x:abs((parsed(x['timestamp'])-target).total_seconds()),default=None)
 rise=None
 if previous and abs((parsed(previous['timestamp'])-target).total_seconds())<=7200:
  spread=quantile(values,.75)-quantile(values,.25)
  if spread>0:
   delta=latest['value']-previous['value'];rise=max(0,min(100,100*delta/spread))
   factors[0]['weight']=.9;factors[0]['points']=round(.9*pressure,2)
   factors.append({'name':'Rise over approximately 24 hours','value':round(delta,3),'unit':latest['unit'],'weight':.1,'points':round(.1*rise,2),'comparison_timestamp':previous['timestamp'],'explanation':'10% × clamp(100 × positive rise / historical interquartile range, 0, 100). Falling water contributes zero.'})
 return round(pressure if rise is None else .9*pressure+.1*rise),factors,round(pct,2)

def risk(bid):
 result={'bridge_id':bid,'score':None,'status':'unavailable','timestamp':timestamp(),'measurements':[],'gauge':None,'factors':[],'warnings':[],'sources':[],
 'method':'Hydrologic exposure index v1; not a calibrated flood probability, scour-depth prediction, bridge-condition rating or safety assessment. Foundation geometry, bed material, channel hydraulics and hydraulic connectivity are not evaluated.'}
 if bid not in COORDS:result['warnings'].append('No verified bridge coordinates available.');return result
 b=COORDS[bid];result['bridge_coordinates']=b
 if b.get('ambiguous'):result['warnings'].append('Structure number identifies multiple crossings. Coordinates are ambiguous; no match made.');return result
 if not re.search(r'RIVER|BROOK|CREEK|STREAM|WATER|CANAL|CHANNEL|DRAIN|SPILLWAY|DITCH',b['crossing'],re.I):result['warnings'].append('Inventory does not clearly identify a river or stream crossing. No river exposure score computed.');return result
 now=dt.datetime.now(UTC);lat,lon=b['latitude'],b['longitude'];dy=25/111;dx=25/(111*math.cos(math.radians(lat)));bbox=f'{lon-dx},{lat-dy},{lon+dx},{lat+dy}'
 try:
  candidates={}
  for code in ('00060','00065'):
   features,url=request('latest-continuous',bbox=bbox,parameter_code=code);result['sources'].append(url)
   for f in features:
    p=f['properties'];o=observation(f,now)
    if not o or o['age_hours']>24 or not p['monitoring_location_id'].startswith('USGS-'):continue
    lon2,lat2=f['geometry']['coordinates'][:2];km=distance((lat,lon),(lat2,lon2))
    if km>25:continue
    c=candidates.setdefault(p['monitoring_location_id'],{'distance_km':km,'latitude':lat2,'longitude':lon2,'observations':{}})
    # Prefer newest series if multiple sensor methods exist.
    old=c['observations'].get(code)
    if old is None or parsed(o['timestamp'])>parsed(old['timestamp']):c['observations'][code]=o
  matched=None
  for gid,c in sorted(candidates.items(),key=lambda x:x[1]['distance_km']):
   features,url=request('monitoring-locations',id=gid);result['sources'].append(url)
   metadata=next((f['properties'] for f in features if f['properties'].get('id')==gid),None)
   if metadata and metadata.get('site_type_code','').startswith('ST'):
    matched=(gid,c,metadata);break
  if not matched:result['warnings'].append('No reporting USGS stream gauge within 25 km with an observation in the last 24 hours.');return result
  gid,c,meta=matched
  result['gauge']={'id':gid,'name':meta['monitoring_location_name'],'distance_km':round(c['distance_km'],3),'latitude':c['latitude'],'longitude':c['longitude'],'match_method':'Approximate nearest-distance match among reporting USGS stream gauges within 25 km. Same river/basin or upstream/downstream connectivity NOT verified.','url':'https://waterdata.usgs.gov/monitoring-location/'+gid+'/'}
  result['measurements']=list(c['observations'].values());result['warnings'].append('Nearest-distance matching is approximate; the gauge may be on a different river or across a watershed divide. Do not infer scour damage from this score.')
  latest=c['observations'].get('00060') or c['observations']['00065'];result['scoring_parameter']=latest['parameter_code'];result['measurement_timestamp']=latest['timestamp']
  start=(now.date()-dt.timedelta(days=5*365+1)).isoformat();end=(now.date()-dt.timedelta(days=1)).isoformat()
  history=[];history_error=None
  try:
   features,url=request('daily',monitoring_location_id=gid,parameter_code=latest['parameter_code'],statistic_id='00003',time=start+'/'+end);result['sources'].append(url)
   unique={}
   for f in features:
    o=observation(f,now)
    if o and o['unit']==latest['unit']:unique[o['timestamp']]=o
   history=sorted(unique.values(),key=lambda x:x['timestamp'])
  except DataError as e:history_error=str(e)
  result['baseline']={'requested_start':start,'requested_end':end,'count':len(history),'start':history[0]['timestamp'] if history else None,'end':history[-1]['timestamp'] if history else None,'statistic':'Daily means, all seasons; at least 365 distinct days required. Instantaneous-vs-daily comparison is an approximation.'}
  recent=[]
  try:
   features,url=request('continuous',time_series_id=latest['time_series_id'],time=(now-dt.timedelta(days=3)).isoformat()+'/'+now.isoformat());result['sources'].append(url)
   recent=sorted((o for f in features if (o:=observation(f,now)) and o['unit']==latest['unit']),key=lambda x:x['timestamp'])
  except DataError:result['warnings'].append('Recent series unavailable; 24-hour rise factor omitted.')
  result['recent_readings']=recent
  result['score'],result['factors'],result['historical_percentile']=score_readings(latest,history,recent)
  if result['score'] is None:result['warnings'].append(history_error or 'Fewer than 365 historical daily readings; score withheld. Gauge measurements remain available.')
  else:result['status']='ok';result['confidence']='low: approximate spatial match and heuristic index'
  if any(o['age_hours']>6 for o in result['measurements']):result['warnings'].append('Some gauge readings are older than 6 hours; inspect individual timestamps.')
  if any(o['approval_status']=='Provisional' for o in result['measurements']):result['warnings'].append('USGS marks some measurements provisional and subject to revision.')
 except DataError as e:result['status']='upstream_error';result['warnings'].append(str(e))
 return result

class Handler(BaseHTTPRequestHandler):
 def log_message(self,*args):pass
 def send(self,body,kind='application/json',status=200):
  self.send_response(status);self.send_header('Content-Type',kind+'; charset=utf-8');self.send_header('Cache-Control','no-store');self.send_header('X-Content-Type-Options','nosniff');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
 def do_GET(self):
  if self.headers.get('Host') not in (f'127.0.0.1:{self.server.server_port}',f'localhost:{self.server.server_port}'):self.send(b'{"error":"Local access only"}',status=403);return
  path=urllib.parse.unquote(urllib.parse.urlsplit(self.path).path)
  match=re.fullmatch(r'/api/bridges/([^/]+)/risk',path)
  if match:
   bid=match[1]
   if bid not in COORDS:self.send(json.dumps({'bridge_id':bid,'score':None,'status':'unavailable','timestamp':timestamp(),'measurements':[],'gauge':None,'factors':[],'warnings':['Unknown bridge or no coordinates available.']}).encode(),status=404);return
   try:r=risk(bid);self.send(json.dumps(r,allow_nan=False).encode())
   except Exception:self.send(b'{"score":null,"status":"error","warnings":["Could not process gauge data. No substitute readings generated."]}',status=502)
   return
  if path=='/':path='/index.html'
  file=(ROOT/path.lstrip('/')).resolve()
  if not file.is_relative_to(ROOT) or file.suffix not in ('.html','.js','.css','.json','.pdf','.png') or not file.is_file():self.send(b'{"error":"Not found"}',status=404);return
  self.send(file.read_bytes(),mimetypes.guess_type(file.name)[0] or 'application/octet-stream')
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--port',type=int,default=8770);parser.add_argument('--open',action='store_true');args=parser.parse_args()
 print(f'USGS demo: http://127.0.0.1:{args.port}/index.html',flush=True)
 server=ThreadingHTTPServer(('127.0.0.1',args.port),Handler)
 if args.open:threading.Timer(.5,lambda:webbrowser.open(f'http://127.0.0.1:{args.port}/index.html?bridge=A130200FMMUNNBI')).start()
 try:server.serve_forever()
 except KeyboardInterrupt:server.server_close()
