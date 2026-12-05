import csv,json,collections
from pathlib import Path
P=Path(__file__).resolve().parent;D=P/'data'
def rows(name):return list(csv.DictReader((D/name).open(encoding='utf-8-sig')))
def numeric(s):
 try:return float(s) if '.' in s else int(s)
 except (ValueError,TypeError):return None
def rating(s):
 x=numeric(s);return x if x is not None and 0<=x<=9 else None
def date(s):
 s=(s or '').zfill(4)
 if len(s)!=4 or not s.isdigit():return None
 m,y=int(s[:2]),int(s[2:]);y+=1900 if y>50 else 2000
 return f'{y:04}-{m:02}' if 1<=m<=12 else None
components={'deck':'DECK_COND_058','super':'SUPERSTRUCTURE_COND_059','sub':'SUBSTRUCTURE_COND_060','channel':'CHANNEL_COND_061','culvert':'CULVERT_COND_062'}
hist=collections.defaultdict(list)
for r in rows('DERIVED_rating_history.csv'):
 c={k:rating(r[v]) for k,v in components.items()};valid=[c[k] for k in ['deck','super','sub','culvert'] if c[k] is not None]
 hist[r['CURRENT_STRUCTURE_NUMBER_008']].append({'year':int(r['NBI_YEAR']),'rating':min(valid) if valid else None,**c})
bridges=[]
for r in rows('DERIVED_bridges.csv'):
 c={k:rating(r[v]) for k,v in components.items()};v=[c[k] for k in ['deck','super','sub','culvert'] if c[k] is not None];score=min(v) if v else None
 ident=r['STRUCTURE_NUMBER_008'];dept=f'{ident[0]}-{ident[1:3]}-{ident[3:6]}'
 bridges.append({'id':ident,'dept':dept,'bin':ident[6:9],'town':r['TOWN'],'region':r['CLUSTER'],'road':r['FACILITY_CARRIED_007'].strip(),'crossing':r['FEATURES_DESC_006A'].strip(),'location':r['LOCATION_009'].strip(),'condition':{'P':'Poor','F':'Fair','G':'Good'}.get(r['BRIDGE_CONDITION'],'Unknown'),'rating':score,'components':c,'inspected':date(r['DATE_OF_INSPECT_090']),'inspectionRaw':r['DATE_OF_INSPECT_090'],'frequency':numeric(r['INSPECT_FREQ_MONTHS_091']),'built':numeric(r['YEAR_BUILT_027']),'rebuilt':numeric(r['YEAR_RECONSTRUCTED_106']) or None,'length':numeric(r['STRUCTURE_LEN_MT_049']),'traffic':numeric(r['ADT_029']),'history':sorted(hist[ident],key=lambda z:z['year'])})
assert len(bridges)==200 and len({b['id'] for b in bridges})==200
assert all(b['inspected'] for b in bridges)
assert collections.Counter(b['condition'] for b in bridges)=={'Good':50,'Fair':111,'Poor':39}
data={'inventoryYear':2025,'bridges':bridges,'sources':['DERIVED_bridges.csv','DERIVED_rating_history.csv'],'prepared':'2026-12-05'}
(D/'bridge-data.js').write_text('window.BRIDGE_DATA='+json.dumps(data,separators=(',',':'))+';',encoding='utf-8')

print('Prepared 200 real bridges;',sum(len(b['history']) for b in bridges),'historical records. Inspection dates:',dict(collections.Counter(b['inspected'][:4] for b in bridges)))
