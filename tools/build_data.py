"""Build Busdaari's data for all of India from open GTFS feeds (github.com/reclaimchennai/India_GTFS).
   Usage: python3 build_data.py <folder with feed zips named by feed id> <data folder> <towns.json> [pack ...]
   Each state is one pack in data/p/. All trains are the pack "rail". See README.md."""
import csv,io,sys,math,re,json,collections,datetime,hashlib,os,zipfile
src,out,townfile=sys.argv[1:4]
PACKS=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'packs.json')))
TODAY=datetime.date.today().strftime('%Y%m%d');DAY='monday tuesday wednesday thursday friday saturday sunday'.split()
def km(a,b): return 6371*math.hypot(math.radians(b[1]-a[1])*math.cos(math.radians((a[0]+b[0])/2)),math.radians(b[0]-a[0]))
def secs(t):
    if not t: return None
    h,m,s=t.split(':');return int(h)*3600+int(m)*60+int(float(s))
UP={'NTR','PVP','AME','DLF','NIMS','NMDC','JNTUH','TSRTC','LIC','CMR','VNR','GMR','BHPV','RTO','SP','DRM','VIP','PNBS','MGBS','JBS','LB','ESI','NRI','BHEL','ECIL','HB','RTC','SRR','IT','GPO','AIIMS','KPHB','NGO','ZPHS','KL','JNTU','RGIA','NAD','RK','MVP','APSRTC','DRDO','HCU','NIT','IIT','IIIT','CBS','KR','BN','AS','AP','ORR','SBI','PG','TV','APIIC','GVMC','II','III','CMBT','MGR','ISBT','KSRTC','BMTC','MG','HAL','BEML','BEL','IIM','ITPL','CSMT','BKC','JNU','DTC','BHU','KGMU','SG','CG','CST','JLN','PCMC','TNSTC','SETC','MSRTC','GSRTC','AMTS','BRTS','UP','MP','HP','UK','JP','MIDC','GIDC','CRPF','BSF','NTPC','ONGC','ISRO','TIDEL','SIPCOT'}
FIX=[(r'\bBs\b|\bB\.?\s?S\.?$','Bus Station'),(r'\bTwd\b\.?','towards'),(r'\bX[ -]?Rds?\b|\bX Roads?\b|\bX-?Roads?\b','X Road'),(r'\bRly\.? (Stn|Station)\b|\bRailway Stn\b','Railway Station'),(r'\bJn\b\.?|\bJunction\b','Junction'),(r'\bStn\b\.?','Station')]
def nice(s):
    s=re.sub(r'\s+',' ',s.replace('_',' ')).strip(' -.,')
    s=re.sub(r"[A-Za-z][A-Za-z']*",lambda m:m[0].upper() if m[0].upper() in UP and (m[0].isupper() or len(m[0])>2) else m[0][0].upper()+m[0][1:].lower(),s)
    for a,b in FIX:s=re.sub(a,b,s)
    return re.sub(r'\s+',' ',s).strip()
norm=lambda s:re.sub(r'(bus station|bus stop|bus stand|x road|junction|towards.*|[^a-z0-9])','',s.lower())
CLS=['City bus','Metro Express','Pallevelugu','Express','Deluxe or Super Luxury','AC bus','Passenger or MEMU train','Express train','MMTS local','Metro','Special city bus','Local train','Ferry','Ordinary bus','State bus','Tram']
CITYFEED=set('vijayawada guwahati patna tricity delhi ahmedabad rajkot vapi gurugram jammu srinagar belgaum bengaluru davangere hubballi mangaluru udupi kannur kasaragod kochi kottayam kozhikode thiruvananthapuram thrissur wayanad bhopal indore jabalpur ujjain mumbai nagpur pune solapur rourkela jaipur udaipur mtc agra ayodhya bareilly ghaziabad gorakhpur jhansi kanpur lucknow mathura meerut noida prayagraj varanasi kolkata'.split())
# Buses that are free for eligible residents in the state's own scheme, by class.
FREE={'ap':[0,1,2,3],'ts':[0,1,2,3],'ka':[0,14],'tn':[0],'dl':[0]}
def cls(t,old):
    t=t.lower()
    if re.search(r'\ba\.?c\b|a/c|garuda|rajadhani|amaravathi|vennela|dolphin|indra|lahari a|aero|pushpak|volvo|shivneri|e-?shivai|airavat|janrath|vajra',t) and not re.search(r'non[- ]?a\.?c',t): return 5
    if old and 'metro' in t: return 1
    if old and 'city' in t: return 0
    if 'pallevelugu' in t: return 2
    if re.search('luxury|deluxe|sleeper|star liner|sup lux|semi',t): return 4
    if 'express' in t or old: return 3
    if re.search('ordinary|passenger|parivartan|lal pari|town',t): return 13
    return 14
class Feed:
    def __init__(s,i): s.z=zipfile.ZipFile(f'{src}/{i}.zip');s.n={n.split('/')[-1]:n for n in s.z.namelist()}
    def rows(s,f,cols):
        if f not in s.n: return
        r=csv.reader(io.TextIOWrapper(s.z.open(s.n[f]),encoding='utf-8-sig',newline=''));h=[c.strip() for c in next(r)];ix=[h.index(c) if c in h else -1 for c in cols];m=max(ix)
        for v in r:
            if v: yield [v[i] if 0<=i<len(v) else '' for i in ix]
J=lambda x:json.dumps(x,separators=(',',':'),ensure_ascii=False)
def fold(s): # the same rules as fold() in js/app.js
    s=re.sub(r'[^a-z0-9]','',s.lower())
    for a,c in(('iah','ya'),('ee','i'),('oo','u'),('w','v'),(r'([tdksbgcp])h',r'\1'),('iy','y'),(r'ai?y+a?','ay'),(r'(.)\1+',r'\1')): s=re.sub(a,c,s)
    return s
delta=lambda a:[a[0]]+[y-x for x,y in zip(a,a[1:])]

def build(pack):
    raw={};trips=[];drop=collections.Counter();fares=[];zone={};seen=set()
    for f in PACKS[pack][1:]:
        F=Feed(f);rail=f=='indian-railways';metro=f.endswith('-metro')
        for i,n,a,o,t in F.rows('stops.txt',['stop_id','stop_name','stop_lat','stop_lon','location_type']):
            if t in('1','2','3','4'): continue
            try: p=(float(a),float(o))
            except ValueError: continue
            if 6<p[0]<37.5 and 67.5<p[1]<98: raw[f,i]=[nice(n),*p,1 if rail else 2 if metro else 0]
        rt={r[0]:r[1:] for r in F.rows('routes.txt',['route_id','route_short_name','route_long_name','route_type','route_desc'])}
        cal={r[0]:(sum(1<<i for i in range(7) if r[1+i]=='1'),r[8],r[9]) for r in F.rows('calendar.txt',['service_id',*DAY,'start_date','end_date'])}
        dates=collections.defaultdict(set)
        for s,d,e in F.rows('calendar_dates.txt',['service_id','date','exception_type']):
            if e=='1': dates[s].add(datetime.datetime.strptime(d,'%Y%m%d').weekday())
        for s,w in dates.items():
            if s not in cal or not cal[s][0]: cal[s]=(sum(1<<i for i in w),'0','99999999')
        live=[v for v in cal.values() if v[1]<=TODAY<=v[2]] # a feed whose whole calendar has ended is kept as it was
        def days(s):
            c=cal.get(s)
            if not c: return 127 if not cal else 0
            return 0 if live and not(c[1]<=TODAY<=c[2]) else c[0]
        fq=collections.defaultdict(list)
        for t,a,b,h in F.rows('frequencies.txt',['trip_id','start_time','end_time','headway_secs']): fq[t].append((secs(a),secs(b),int(h)))
        T={}
        for t,r,s,h,tt in F.rows('trips.txt',['trip_id','route_id','service_id','trip_headsign','trip_type']):
            if r in rt and s!='NOTIME':
                d=days(s)
                if d: T[t]=(r,d,h,tt)
                else: drop[f,'not running now']+=1
        S=collections.defaultdict(list)
        for t,a,d,s,q in F.rows('stop_times.txt',['trip_id','arrival_time','departure_time','stop_id','stop_sequence']):
            if t in T and (f,s) in raw: S[t].append((int(q),(f,s),secs(a or d),secs(d or a)))
        if f=='vijayawada': seen={r[0] for r in rt.values()}
        if metro:
            pr={r[0]:int(float(r[1])) for r in F.rows('fare_attributes.txt',['fare_id','price'])};ru=[r for r in F.rows('fare_rules.txt',['fare_id','origin_id','destination_id']) if r[1] and r[2]]
            M=sorted({r[1] for r in ru}|{r[2] for r in ru});mi={m:i for i,m in enumerate(M)};X=[[0]*len(M) for _ in M]
            for a,b,c in ru: X[mi[b]][mi[c]]=pr.get(a,0)
            if M:
                zi={r[0]:r[1] for r in F.rows('stops.txt',['stop_id','zone_id'])}
                for (ff,i) in list(raw):
                    if ff==f:
                        k=next((k for k in(zi.get(i),i,i.split(':')[0]) if k in mi),None)
                        if k is not None: zone[ff,i]=(len(fares),mi[k])
                fares.append(X)
        for t,v in S.items():
            r,m,head,tt=T[t];no,ln,ty,desc=rt[r];v.sort();no=no.strip();dest=''
            if f=='kolkata' and ty in('1','2','12','109'): continue
            # fill in times the feed leaves blank, spread by distance
            if any(x[2] is None for x in v):
                k=[i for i,x in enumerate(v) if x[2] is not None]
                if len(k)<2: drop[f,'no times']+=1;continue
                v=v[k[0]:k[-1]+1];k=[i-k[0] for i in k]
                for a,b in zip(k,k[1:]):
                    if b-a>1:
                        c=[0.0]
                        for i in range(a,b): c.append(c[-1]+km(raw[v[i][1]][1:3],raw[v[i+1][1]][1:3])+.05)
                        for i in range(a+1,b): x=round(v[a][3]+(v[b][2]-v[a][3])*c[i-a]/c[-1]);v[i]=(v[i][0],v[i][1],x,x)
            if len(v)<2: drop[f,'one stop']+=1;continue
            if rail:
                n=ln;no=t;k=8 if no.startswith('47') else 6 if no[0] in '567' or re.search('MEMU|DEMU|DMU|PASS',n) else 11 if re.search(r'\bEMU\b|LOCAL',n) or no[0] in '349' else 7
                no=no+' '+nice(n) if k!=8 else no;c=k;dest=nice(head)
            elif metro: c=9;no=(ln or no).replace('Metro ','');dest=nice(head);
            elif ty in('4','1200') or 'ferry' in f: c=12
            elif ty in('0','900'): c=15
            elif ty in('2','109','400') or ty=='1': c=11;no='Local '+(no if len(no)<14 else '');no=no.strip()
            elif f=='vijayawada': c=1 if 'metro' in ln.lower() else 0
            elif f=='apsrtc': c=cls(tt,1)
            elif f=='tgsrtc': c=cls(desc.split(' · ')[0],1) if desc else 0
            elif f in CITYFEED: c=5 if re.match(r'AC[- ]?\d|V-?\d|A-?\d+\s*AC',no) else 0
            else: c=cls(' '.join((desc,tt)),0)
            if f=='apsrtc' and c in(0,1) and no in seen and 16.2<raw[v[0][1]][1]<16.8 and 80.2<raw[v[0][1]][2]<81: drop[f,'in the Vijayawada feed']+=1;continue
            if c not in(6,7,8,9,11):
                if len(no)>9 or re.fullmatch(r'(?=.*\d.*\d)(?=.*[A-Za-z].*[A-Za-z].*[A-Za-z])[A-Za-z0-9]{8}',no) or(c>1 and f not in('apsrtc','tgsrtc') and not re.search(r'\d',no)): no=''
            b=v[0][3];w=[(s,a,d) for _,s,a,d in v]
            if t in fq:
                for x0,x1,hw in fq[t]:
                    for x in range(x0,x1,max(hw,60)): trips.append((no,c,dest,m,[(s,a-b+x,d-b+x) for s,a,d in w]))
            else:
                off=b//86400
                if off: w=[(s,a-off*86400,d-off*86400) for s,a,d in w];m=sum(1<<((i+off)%7) for i in range(7) if m>>i&1)
                trips.append((no,c,dest,m,w))
        del S,T
    # ---- merge stops: same place in different feeds, or both sides of one road ----
    use=collections.Counter(s for t in trips for s,_,_ in t[4]);ids=[s for s in raw if use[s]];par={s:s for s in ids}
    def root(x):
        while par[x]!=x: par[x]=par[par[x]];x=par[x]
        return x
    grid=collections.defaultdict(list)
    for s in ids: grid[int(raw[s][1]*200),int(raw[s][2]*200)].append(s)
    nm={s:norm(raw[s][0]) for s in ids}
    for s in sorted(ids,key=lambda s:-use[s]):
        p=raw[s]
        if root(s)!=s or p[3]: continue
        gx,gy=int(p[1]*200),int(p[2]*200)
        for i in(-1,0,1):
            for j in(-1,0,1):
                for q in grid.get((gx+i,gy+j),()):
                    r=raw[q]
                    if q==s or par[q]!=q or r[3]: continue
                    d=km(p[1:3],r[1:3])
                    if d<0.05 or (d<0.4 and nm[s]==nm[q]): par[q]=s
    keep=sorted({root(s) for s in ids},key=lambda s:(raw[s][1],raw[s][2]));idx={s:i for i,s in enumerate(keep)}
    for s in keep:
        r=raw[s]
        if pack=='ap' and r[0]=='Vijayawada' and abs(r[1]-16.509)<.01: r[0]='Vijayawada Bus Station (PNBS)'
        if r[0]=='PNBS': r[0]='PNBS city bus side'
        if r[3]==1 and 'station' not in r[0].lower(): r[0]+=' station'
        if r[3]==2 and 'metro' not in r[0].lower(): r[0]+=' metro'
        if s[0] in('chennai-suburban','mumbai-suburban'): r[3]=1;r[0]+='' if 'station' in r[0].lower() else ' station'
    pos=[raw[s][1:3] for s in keep]
    # ---- patterns ----
    P={}
    for no,c,dest,days_,v in trips:
        w=[]
        for s,a,d in v:
            i=idx[root(s)]
            if w and w[-1][0]==i: w[-1]=(i,w[-1][1],d);continue
            w.append((i,a,d))
        lim=165 if c in(6,7,11,9) else 90;ok=[w[0]] if w else []   # times must move forward and speeds must be possible
        for x in w[1:]:
            y=ok[-1];dt=(x[1]-y[2])/3600;dist=km(pos[x[0]],pos[y[0]])
            if dt<0 or (dist>1.5 and dist>lim*max(dt,1/60)+1): drop[CLS[c],'bad stop']+=1;continue
            ok.append(x)
        if len(ok)<2 or len(ok)<len(w)*0.7: drop[CLS[c],'bad trip']+=1;continue
        b=round(ok[0][2]/60);pro=[]
        for i,a,d in ok: pro+=[round(a/60)-b,round(d/60)-b]
        pro[0]=0
        for k in range(1,len(pro)): pro[k]=max(pro[k],pro[k-1])
        P.setdefault((no,c,dest,days_,tuple(i for i,_,_ in ok),tuple(pro)),set()).add(b%1440)
    G=collections.defaultdict(list)   # nearly equal timings of one route are merged when every stop is within a few minutes
    for k,v in P.items():
        for g in G[k[:5]]:
            if all(abs(x-y)<=(2 if n<40 else 4) for n,(x,y) in enumerate(zip(g[0],k[5]))): g[1].update(v);break
        else: G[k[:5]].append([k[5],set(v)])
    rows=[]
    for (no,c,dest,d,st),gs in G.items():
        for pro,dep in gs:
            arr=pro[::2];dw=[pro[i+1]-pro[i] for i in range(0,len(pro),2)];dw[0]=0
            rows.append([no,c,dest,d,delta(list(st)),delta(arr),dw if any(dw) else 0,delta(sorted(dep))])
    rows.sort(key=lambda r:(r[1],r[0]))
    zz={idx[root(s)]:z for s,z in zone.items() if s in par}
    body='{"s":[\n'+',\n'.join(J([raw[s][0],round(raw[s][1],5),round(raw[s][2],5),raw[s][3]]) for s in keep)+'\n],"v":[\n'+',\n'.join(map(J,rows))+'\n],"z":'+J({k:v for k,v in zz.items()})+',"f":'+J(fares)+',"free":'+J(FREE.get(pack,[]))+'}\n'
    os.makedirs(out+'/p',exist_ok=True);open(f'{out}/p/{pack}.json','w',encoding='utf-8').write(body)
    cnt=collections.Counter()
    for r in rows: cnt[r[1]]+=len(r[7])
    print(pack,len(keep),'stops',len(rows),'patterns',sum(cnt.values()),'trips',round(len(body.encode())/1e6,2),'MB',{CLS[k]:v for k,v in cnt.items()},drop.most_common(6),flush=True)

# Main bus stand or station of the biggest cities, so that a trip "from the city" starts there.
HUBS='''Hyderabad|17.3785|78.4850
Secunderabad|17.4340|78.5020
Vijayawada|16.5089|80.6166
Visakhapatnam|17.7240|83.3060
Guntur|16.2961|80.4563
Tirupati|13.6288|79.4260
Warangal|17.9689|79.6050
Karimnagar|18.4350|79.1330
Nizamabad|18.6780|78.0980
Khammam|17.2480|80.1480
Kurnool|15.8220|78.0300
Kadapa|14.4740|78.8170
Nellore|14.4440|79.9860
Ongole|15.5040|80.0480
Eluru|16.7110|81.1010
Rajamahendravaram|17.0060|81.7890
Kakinada|16.9680|82.2370
Anantapur|14.6810|77.6000
Bengaluru|12.9774|77.5713
Mysuru|12.3130|76.6590
Chennai|13.0825|80.2755
Coimbatore|11.0168|76.9700
Madurai|9.9195|78.1110
Mumbai|18.9400|72.8355
Pune|18.5285|73.8740
Nagpur|21.1525|79.0885
Delhi|28.6425|77.2200
Kolkata|22.5830|88.3430
Ahmedabad|23.0250|72.6010
Surat|21.2050|72.8410
Jaipur|26.9230|75.7990
Lucknow|26.8310|80.9200
Kanpur|26.4540|80.3510
Varanasi|25.3270|82.9860
Patna|25.6030|85.1370
Bhopal|23.2660|77.4130
Indore|22.7170|75.8680
Kochi|9.9690|76.2900
Thiruvananthapuram|8.4880|76.9520
Kozhikode|11.2460|75.7810
Chandigarh|30.7410|76.7830
Guwahati|26.1830|91.7510
Bhubaneswar|20.2660|85.8430
Ranchi|23.3500|85.3350
Raipur|21.2560|81.6300'''
def index():
    """Town list, which packs cover which places, and the nationwide stop search."""
    towns=json.load(open(townfile,encoding='utf-8'));cell=collections.defaultdict(collections.Counter);stops=[];cnt=collections.Counter();vers={}
    for p in PACKS:
        b=open(f'{out}/p/{p}.json','rb').read();vers[p]=[hashlib.sha256(b).hexdigest()[:10],len(b)];d=json.loads(b);act=collections.Counter()
        for r in d['v']:
            x=0;cnt[r[1]]+=len(r[7])
            for q in r[4]: x+=q;act[x]+=len(r[7])
        for i,s in enumerate(d['s']):
            stops.append((s[0],s[1],s[2],s[3],p,act[i]))
            if p!='rail': cell[int(s[1]*4),int(s[2]*4)][p]+=act[i]
    # a pack serves a cell if it holds a fair share of the departures there
    cover={}
    for c,v in cell.items():
        t=sum(v.values());cover[f'{c[0]},{c[1]}']=[p for p,n in v.most_common() if n>=.12*t or n>=60]
    G=collections.defaultdict(list)
    for s in stops: G[int(s[1]*50),int(s[2]*50)].append(s)
    HUB={l.split('|')[0]:tuple(map(float,l.split('|')[1:])) for l in HUBS.splitlines()};T=[];had=set()
    for t in towns:
        n,al,la,lo,state,pop=t;hub=n in HUB and n not in had and km(HUB[n],(la,lo))<12
        if hub: la,lo=HUB[n];had.add(n)
        lim=.7 if hub else 3.5 if pop>4e5 else 2.2
        near=[s for i in(-2,-1,0,1,2) for j in(-2,-1,0,1,2) for s in G.get((int(la*50)+i,int(lo*50)+j),()) if km((la,lo),s[1:3])<lim]
        bus=[s for s in near if s[3]==0];pick=max(bus or [s for s in near if s[3]==1] or [None],key=lambda s:s[5]*(1.6 if re.search('bus sta|bus stand|terminus|cbs|isbt',s[0].lower()) else 1) if s else 0)
        if pick: la,lo=pick[1],pick[2]
        T.append([n,al,round(la,4),round(lo,4),state,pop])
    R=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'rides.json')));rides=[*R['fixed']];big={}
    for t in T: big.setdefault(t[0],t)
    for n in set(R['ola'])|set(R['uber'])|{t[0] for t in T if t[5]>=150000 and t[4] not in('Andhra Pradesh','Telangana','Goa')}:
        t=big.get(n)
        if not t: print('ride town not found:',n);continue
        if any(km(t[2:4],z[:2])<z[2]*.6 for z in R['fixed']): continue
        k=('r' if t[5]>=150000 else '')+('o' if n in R['ola'] else '')+('u' if n in R['uber'] else '')
        rides.append([t[2],t[3],32 if t[5]>4e6 else 22 if t[5]>15e5 else 14 if t[5]>6e5 else 9 if t[5]>25e4 else 6,k])
    # search shards by the first two letters of each word
    STOP={'bus','stop','road','station','stand','towards','nagar','the','and','of','to','near','opp','gate','cross','junction','colony','village','temple','school','street','main','metro','circle','chowk','more','no','x'}
    sh=collections.defaultdict(dict);order=list(PACKS)
    for n,la,lo,k,p,a in stops:
        words=re.findall(r'[a-z0-9]+',n.lower());full=fold(''.join(words));keys={fold(w)[:2] for w in words if len(w)>1 and w not in STOP};keys.add(full[:2])
        for q in keys:
            e=(n,round(la,3),round(lo,3))
            if len(q)==2 and (e not in sh[q] or sh[q][e][3]<a): sh[q][e]=[la,lo,k,a,order.index(p)]
    os.makedirs(out+'/find',exist_ok=True)
    for f in os.listdir(out+'/find'): os.remove(f'{out}/find/{f}')
    big=0
    for q,d in sh.items():
        l=sorted(([n,*v] for (n,_,_),v in d.items()),key=lambda x:-x[4]);b='[\n'+',\n'.join(map(J,l))+'\n]\n';big=max(big,len(b));open(f'{out}/find/{q}.json','w',encoding='utf-8').write(b)
    meta={'v':hashlib.sha256(J(vers).encode()).hexdigest()[:12],'classes':CLS,'built':TODAY,'packs':{p:[PACKS[p][0],*vers[p]] for p in PACKS},'cover':cover,'rides':rides,'towns':[t[:5] for t in T],'pops':[t[5] for t in T],'counts':{'stops':len(stops),'byClass':[cnt[i] for i in range(len(CLS))]}}
    tw={'towns':meta.pop('towns'),'pops':meta.pop('pops')};b=J(tw);open(out+'/towns.json','w',encoding='utf-8').write(b);meta['tv']=hashlib.sha256(b.encode()).hexdigest()[:10];open(out+'/meta.json','w',encoding='utf-8').write(J(meta))
    print('index:',len(stops),'stops',len(T),'towns',len(sh),'shards, biggest',big,'meta',os.path.getsize(out+'/meta.json'),{CLS[i]:n for i,n in cnt.items()})
todo=sys.argv[4:]
if todo==['index']: index()
else:
    for p in todo or PACKS: build(p)
    if not todo: index()
