"""Towns of India from GeoNames (CC BY 4.0), through the geonamescache package: pip install geonamescache
   Usage: python3 build_towns.py towns.json   Writes [name, other names, lat, lon, state, population]."""
import json,re,sys,unicodedata,os,importlib.util
d=sys.argv[2] if len(sys.argv)>2 else os.path.dirname(importlib.util.find_spec('geonamescache').origin)+'/data'
c=json.load(open(d+'/cities5000.json',encoding='utf-8'))
ST={'01':'Andaman and Nicobar','02':'Andhra Pradesh','03':'Assam','05':'Chandigarh','07':'Delhi','09':'Gujarat','10':'Haryana','11':'Himachal Pradesh','12':'Jammu and Kashmir','13':'Kerala','14':'Lakshadweep','16':'Maharashtra','17':'Manipur','18':'Meghalaya','19':'Karnataka','20':'Nagaland','21':'Odisha','22':'Puducherry','23':'Punjab','24':'Rajasthan','25':'Tamil Nadu','26':'Tripura','28':'West Bengal','29':'Sikkim','30':'Arunachal Pradesh','31':'Mizoram','33':'Goa','34':'Bihar','35':'Madhya Pradesh','36':'Uttar Pradesh','37':'Chhattisgarh','38':'Jharkhand','39':'Uttarakhand','40':'Telangana','41':'Ladakh','52':'Dadra, Nagar Haveli, Daman and Diu'}
SAY={'Rajahmundry':'Rajamahendravaram','Bangalore':'Bengaluru','Mysore':'Mysuru','Mangalore':'Mangaluru','Belgaum':'Belagavi','Hubli':'Hubballi','Gulbarga':'Kalaburagi','Bellary':'Ballari','Bijapur':'Vijayapura','Shimoga':'Shivamogga','Tumkur':'Tumakuru','Allahabad':'Prayagraj','Gurgaon':'Gurugram','Trivandrum':'Thiruvananthapuram','Calicut':'Kozhikode','Cochin':'Kochi','Trichur':'Thrissur','Benares':'Varanasi','Cuddapah':'Kadapa','Panjim':'Panaji','Sholapur':'Solapur','Teni':'Theni'}
WRONG={'Rasapudipalem','Kallakurichi','Nowrangapur','Teni','Gorakhpur|Haryana'} # population figures that are clearly a district's

EXTRA={'Hyderabad':'hyd bhagyanagar','Secunderabad':'sec bad','Vijayawada':'bezawada vja','Visakhapatnam':'vizag vsp waltair','Tirupati':'tirupathi','Warangal':'orugallu','Mahbubnagar':'palamuru mahabubnagar','Machilipatnam':'bandar masula','Mumbai':'bombay','Chennai':'madras','Kolkata':'calcutta','Pune':'poona','Aurangabad':'chhatrapati sambhajinagar','New Delhi':'delhi ndls','Delhi':'dilli','Bengaluru':'bangalore blr','Prayagraj':'allahabad','Varanasi':'banaras kashi','Kochi':'cochin ernakulam','Thiruvananthapuram':'trivandrum','Puducherry':'pondicherry','Rajamahendravaram':'rajahmundry rjy','Gurugram':'gurgaon'}
plain=lambda s:''.join(x for x in unicodedata.normalize('NFKD',s) if not unicodedata.combining(x)).replace('ʼ','').strip()
indic=re.compile(r'^[\u0900-\u0D7F\u200c\u200d ()-]+$');out=[]
for v in c.values():
    if v['countrycode']!='IN' or v['admin1code'] not in ST: continue
    n=plain(v['name']);say=SAY.get(n,n);al=[];big=v['population']>=40000
    for a in v['alternatenames']:
        if indic.match(a) and(big or v['population']>=15000): al.append(a)
        elif a.isascii() and re.fullmatch(r"[A-Za-z' -]{4,24}",a) and a.lower()!=say.lower() and a[0].isupper() and big: al.append(a)
    seen=[];[seen.append(a) for a in [*EXTRA.get(say,'').split(),*(([n]) if n!=say else []),*sorted(al,key=lambda a:a.isascii())] if a and a.lower() not in [x.lower() for x in seen]]
    out.append([say,' '.join(seen[:20]).lower(),round(v['latitude'],4),round(v['longitude'],4),ST[v['admin1code']],min(v['population'],60000) if {n,n+'|'+ST[v['admin1code']]}&WRONG else v['population']])
out.sort(key=lambda x:-x[5]);json.dump(out,open(sys.argv[1],'w',encoding='utf-8'),ensure_ascii=False,separators=(',',':'))
print(len(out),os.path.getsize(sys.argv[1]));print([ (o[0],o[4]) for o in out[:60]]);print(out[3])
