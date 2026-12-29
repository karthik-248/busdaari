"""Build Busdaari's data from open GTFS feeds (github.com/reclaimchennai/India_GTFS).
   Usage: python3 build_data.py <folder> ../data
   <folder> holds the unzipped feeds as: ap/ vja/ ts/ metro/ rail/   (see README.md)"""
import csv,sys,math,re,json,collections,datetime,hashlib
src,out=sys.argv[1:3]
TODAY=datetime.date.today().strftime('%Y%m%d')
R=lambda p:csv.DictReader(open(src+'/'+p,encoding='utf-8-sig'))
def km(a,b): return 6371*math.hypot(math.radians(b[1]-a[1])*math.cos(math.radians((a[0]+b[0])/2)),math.radians(b[0]-a[0]))
box=lambda p:12.55<p[0]<19.95 and 76.7<p[1]<84.85
def secs(t):
    if not t: return None
    h,m,s=t.split(':');return int(h)*3600+int(m)*60+int(s)
UP={'NTR','PVP','AME','DLF','NIMS','NMDC','JNTUH','TSRTC','LIC','CMR','VNR','GMR','BHPV','RTO','SP','DRM','VIP','PNBS','MGBS','JBS','LB','ESI','NRI','BHEL','ECIL','HB','RTC','SRR','IT','GPO','AIIMS','KPHB','NGO','ZPHS','KL','JNTU','RGIA','NAD','RK','MVP','APSRTC','DRDO','HCU','NIT','IIT','IIIT','CBS','KR','BN','AS','AP','ORR','SBI','PG','TV','APIIC','GVMC','II','III'}
FIX=[(r'\bBs\b|\bB\.?\s?S\.?$','Bus Station'),(r'\bTwd\b\.?','towards'),(r'\bX[ -]?Rds?\b|\bX Roads?\b|\bX-?Roads?\b','X Road'),(r'\bRly\.? (Stn|Station)\b|\bRailway Stn\b','Railway Station'),(r'\bJn\b\.?|\bJunction\b','Junction')]
def nice(s):
    s=re.sub(r'\s+',' ',s.replace('_',' ')).strip(' -.,')
    s=re.sub(r"[A-Za-z][A-Za-z']*",lambda m:m[0].upper() if m[0].upper() in UP else m[0][0].upper()+m[0][1:].lower(),s)
    for a,b in FIX:s=re.sub(a,b,s)
    return re.sub(r'\s+',' ',s).strip()
norm=lambda s:re.sub(r'(bus station|bus stop|bus stand|x road|junction|towards.*|[^a-z0-9])','',s.lower())

# ---- stops ----
raw={}                                   # (feed,id) -> [name,lat,lon,kind]
for f in('ap','vja','ts','rail','metro'):
    for r in R(f+'/stops.txt'):
        if f=='metro' and r.get('location_type')=='1': continue
        p=(float(r['stop_lat']),float(r['stop_lon']))
        if box(p): raw[f,r['stop_id']]=[nice(r['stop_name']),*p,{'rail':1,'metro':2}.get(f,0)]
# ---- trips ----
def times(f):
    T=collections.defaultdict(list)
    for r in R(f+'/stop_times.txt'):
        if (f,r['stop_id']) in raw: T[r['trip_id']].append((int(r['stop_sequence']),(f,r['stop_id']),secs(r['arrival_time'] or r['departure_time']),secs(r['departure_time'] or r['arrival_time'])))
    for v in T.values(): v.sort()
    return T
CLS=['City bus','Metro Express','Pallevelugu','Express','Deluxe or Super Luxury','AC bus','Passenger or MEMU train','Express train','MMTS local','Hyderabad Metro','Special city bus']
def cls(t):
    t=t.lower()
    if re.search(r'\bac\b|a/c|garuda|rajadhani|amaravathi|vennela|dolphin|indra|lahari a|aero|pushpak',t) and 'non-ac' not in t: return 5
    if 'metro' in t: return 1
    if 'city' in t: return 0
    if 'pallevelugu' in t: return 2
    if 'luxury' in t or 'deluxe' in t or 'sleeper' in t or 'star liner' in t or 'sup lux' in t: return 4
    return 3
trips=[]                                 # label, class, dest, days, [(stop,arr,dep)]
drop=collections.Counter()
for f in('vja','ap','ts'):
    rt={r['route_id']:r for r in R(f+'/routes.txt')};T=times(f)
    if f=='vja': seen={r['route_short_name'] for r in rt.values()}
    for t in R(f+'/trips.txt'):
        v=T.get(t['trip_id']);r=rt[t['route_id']]
        if not v or len(v)<2: drop[f,'one stop']+=1;continue
        if t['service_id']=='NOTIME': continue
        no=r['route_short_name'].strip()
        if f=='vja': c=1 if 'metro' in r['route_long_name'].lower() else 0
        elif f=='ap': c=cls(t['trip_type'])
        else: c=cls(r['route_desc'].split(' · ')[0]) if r['route_desc'] else 0
        if f=='ap' and c in(0,1) and no in seen and 16.2<raw[v[0][1]][1]<16.8 and 80.2<raw[v[0][1]][2]<81: drop['ap','duplicate of Vijayawada feed']+=1;continue
        if len(no)>7 or re.fullmatch(r'(?=.*\d.*\d)(?=.*[A-Za-z].*[A-Za-z].*[A-Za-z])[A-Za-z0-9]{8}',no): no=''
        trips.append((no,c,'',127,[(s,a,d) for _,s,a,d in v]))
cal={r['service_id']:r for r in R('rail/calendar.txt')};D='monday tuesday wednesday thursday friday saturday sunday'.split()
rt={r['route_id']:r for r in R('rail/routes.txt')};T=times('rail')
for t in R('rail/trips.txt'):
    v=T.get(t['trip_id'])
    if not v or len(v)<2: continue
    c=cal[t['service_id']]
    if c['end_date']<TODAY or c['start_date']>TODAY: drop['rail','not running now']+=1;continue
    m=sum(1<<i for i,d in enumerate(D) if c[d]=='1');n=rt[t['route_id']]['route_long_name'];no=t['trip_id'];off=v[0][3]//86400
    m=sum(1<<((i+off)%7) for i in range(7) if m>>i&1)        # day it reaches our area
    k=8 if no.startswith('47') else 6 if no[0] in '567' or re.search('MEMU|DEMU|DMU|EMU|PASS|LOCAL',n) else 7
    trips.append((no+' '+nice(n) if k!=8 else no,k,nice(t['trip_headsign']),m,[(s,a-off*86400,d-off*86400) for _,s,a,d in v]))
MD={'MF':31,'SA':32,'SU':64};line={'red':'Red Line','blue':'Blue Line','green':'Green Line'}
fq=collections.defaultdict(list)
for r in R('metro/frequencies.txt'): fq[r['trip_id']].append(r)
cm={r['service_id']:sum(1<<i for i,d in enumerate(D) if r[d]=='1') for r in R('metro/calendar.txt')};T=times('metro')
for t in R('metro/trips.txt'):
    v=[(s,a,d) for _,s,a,d in T[t['trip_id']]];b=v[0][2]
    starts=[b] if t['trip_id'] not in fq else [x for r in fq[t['trip_id']] for x in range(secs(r['start_time']),secs(r['end_time']),int(r['headway_secs']))]
    for x in starts: trips.append((line[t['route_id']],9,t['trip_headsign'],cm[t['service_id']],[(s,a-b+x,d-b+x) for s,a,d in v]))

# ---- merge stops: same place in different feeds, or both sides of one road ----
use=collections.Counter(s for t in trips for s,_,_ in t[4]);ids=[s for s in raw if use[s]];par={s:s for s in ids}
def root(x):
    while par[x]!=x: par[x]=par[par[x]];x=par[x]
    return x
grid=collections.defaultdict(list)
for s in ids: grid[int(raw[s][1]*200),int(raw[s][2]*200)].append(s)
for s in sorted(ids,key=lambda s:-use[s]):
    p=raw[s]
    if root(s)!=s: continue
    gx,gy=int(p[1]*200),int(p[2]*200)
    for i in(-1,0,1):
        for j in(-1,0,1):
            for q in grid.get((gx+i,gy+j),()):
                r=raw[q]
                if q==s or par[q]!=q or r[3]!=p[3] or p[3]: continue
                d=km(p[1:3],r[1:3])
                if d<0.05 or (d<0.4 and norm(p[0])==norm(r[0])): par[q]=s
keep=sorted({root(s) for s in ids},key=lambda s:(raw[s][1],raw[s][2]));idx={s:i for i,s in enumerate(keep)}
for s in keep:
    if raw[s][0]=='Vijayawada' and abs(raw[s][1]-16.509)<.01: raw[s][0]='Vijayawada Bus Station (PNBS)'
    if raw[s][0]=='PNBS': raw[s][0]='PNBS city bus side'
    if raw[s][3]==1 and 'station' not in raw[s][0].lower(): raw[s][0]+=' station'
    if raw[s][3]==2 and 'metro' not in raw[s][0].lower(): raw[s][0]+=' metro'
pos=[raw[s][1:3] for s in keep]

# ---- patterns ----
P={}
for no,c,dest,days,v in trips:
    w=[]
    for s,a,d in v:
        i=idx[root(s)]
        if a is None: continue
        if w and w[-1][0]==i: w[-1]=(i,w[-1][1],d);continue
        w.append((i,a,d))
    # clean: times must move forward and speeds must be possible
    lim=130 if c in(6,7) else 90;ok=[w[0]] if w else []
    for x in w[1:]:
        y=ok[-1];dt=(x[1]-y[2])/3600;dist=km(pos[x[0]],pos[y[0]])
        if dt<0 or (dist>1.5 and dist>lim*max(dt,1/60)+1): drop[CLS[c],'bad stop']+=1;continue
        ok.append(x)
    if len(ok)<2 or len(ok)<len(w)*0.7: drop[CLS[c],'bad trip']+=1;continue
    b=round(ok[0][2]/60);pro=[]
    for i,a,d in ok: pro+= [round(a/60)-b,round(d/60)-b]
    pro[0]=0
    for k in range(1,len(pro)): pro[k]=max(pro[k],pro[k-1])
    key=(no,c,dest,days,tuple(i for i,_,_ in ok),tuple(pro))
    P.setdefault(key,set()).add(b%1440)
# nearly equal timings of one route are merged when every stop is within 2 minutes
G=collections.defaultdict(list)
for k,v in P.items():
    for g in G[k[:5]]:
        if all(abs(x-y)<=2 for x,y in zip(g[0],k[5])): g[1].update(v);break
    else: G[k[:5]].append([k[5],set(v)])
delta=lambda a:[a[0]]+[y-x for x,y in zip(a,a[1:])]
rows=[]
for (no,c,dest,days,st),gs in G.items():
    for pro,dep in gs:
        arr=pro[::2];dw=[pro[i+1]-pro[i] for i in range(0,len(pro),2)];dw[0]=0
        rows.append([no,c,dest,days,delta(list(st)),delta(arr),dw if any(dw) else 0,delta(sorted(dep))])
rows.sort(key=lambda r:(r[1],r[0]))
J=lambda x:json.dumps(x,separators=(',',':'),ensure_ascii=False)
open(out+'/stops.json','w',encoding='utf-8').write('[\n'+',\n'.join(J([raw[s][0],round(raw[s][1],5),round(raw[s][2],5),raw[s][3]]) for s in keep)+'\n]\n')
# split in parts so each file stays small enough to edit and review
N=4;lens=[len(J(r)) for r in rows];tot=sum(lens);parts=[[] for _ in range(N)];acc=0
for r,l in zip(rows,lens): parts[min(N-1,acc*N//tot)].append(r);acc+=l
for i,p in enumerate(parts): open(f'{out}/services-{i+1}.json','w',encoding='utf-8').write('[\n'+',\n'.join(map(J,p))+'\n]\n')
fare={r['fare_id']:int(float(r['price'])) for r in R('metro/fare_attributes.txt')}
M=sorted({r['origin_id'] for r in R('metro/fare_rules.txt')});mi={m:i for i,m in enumerate(M)};F=[[0]*len(M) for _ in M]
for r in R('metro/fare_rules.txt'): F[mi[r['origin_id']]][mi[r['destination_id']]]=fare[r['fare_id']]
sm={idx[root(s)]:mi[s[1].split(':')[0]] for s in raw if s[0]=='metro' and use[s] and s[1].split(':')[0] in mi}
# towns: pinned to their busiest bus stop. [name, other names, lat, lon]
CITY='''Hyderabad|hyd bhagyanagar mgbs|17.3785|78.4850
Secunderabad|sec bad|17.4340|78.5020
Vijayawada|bezawada vja|16.5089,80.6166
Visakhapatnam|vizag vsp waltair|17.7240|83.3060
Guntur||16.2961|80.4563
Tirupati|tirupathi|13.6288|79.4260
Warangal|orugallu|17.9689|79.6050
Hanumakonda|hanamkonda|18.0070|79.5620
Karimnagar||18.4350|79.1330
Nizamabad||18.6780|78.0980
Khammam||17.2480|80.1480
Nalgonda||17.0560|79.2650
Mahabubnagar|palamuru|16.7440|77.9910
Adilabad||19.6680|78.5320
Kurnool||15.8220|78.0300
Kadapa|cuddapah|14.4740|78.8170
Nellore||14.4440|79.9860
Ongole||15.5040|80.0480
Eluru||16.7110|81.1010
Rajamahendravaram|rajahmundry rjy|17.0060|81.7890
Kakinada|cocanada|16.9680|82.2370
Anantapur|anantapuramu|14.6810|77.6000
Srikakulam|chicacole|18.2980|83.8960
Vizianagaram||18.1110|83.3970
Chittoor||13.2170|79.1000
Machilipatnam|bandar masula|16.1840|81.1320
Nandyal||15.4850|78.4830
Bhimavaram||16.5440|81.5230
Tenali||16.2430|80.6430
Siddipet||18.1040|78.8510
Sangareddy||17.6190|78.0860
Suryapet||17.1400|79.6230
Mancherial||18.8720|79.4600
Bhadrachalam||17.6700|80.8890'''
towns=[];tn=[r[0] for r in rows];act=collections.Counter()
for r in rows:
    if r[1]<6:
        x=0
        for q in r[4]: x+=q;act[x]+=len(r[7])
for l in CITY.replace(',','|').splitlines():
    n,al,la,lo=l.split('|');p=(float(la),float(lo));c=[(act[i],i) for i in range(len(keep)) if raw[keep[i]][3]==0 and abs(pos[i][0]-p[0])<.012 and abs(pos[i][1]-p[1])<.012]
    if not c: print('no stop near',n);continue
    i=max(c)[1];towns.append([n,al,*map(lambda v:round(v,5),pos[i])]);print(n,'->',raw[keep[i]][0],max(c)[0])
cnt=collections.Counter()
for r in rows: cnt[r[1]]+=len(r[7])
json.dump({'v':hashlib.sha256(b''.join(open(out+'/'+f,'rb').read() for f in ['stops.json']+[f'services-{i+1}.json' for i in range(N)])).hexdigest()[:12],'classes':CLS,'metroZone':sm,'metroFare':F,'built':TODAY,'towns':towns,'bytes':sum(len(open(out+'/'+f,'rb').read()) for f in ['stops.json']+[f'services-{i+1}.json' for i in range(N)]),'counts':{'stops':len(keep),'byClass':[cnt[i] for i in range(len(CLS))]}},open(out+'/meta.json','w'),separators=(',',':'))
print(len(keep),'stops from',len(ids),'|',len(rows),'patterns |',sum(cnt.values()),'trips |',sum(len(r[4]) for r in rows),'stop refs');print({CLS[k]:v for k,v in cnt.items()});print(drop.most_common(30));print(sum(1 for r in rows if not r[0]),'patterns without number')
