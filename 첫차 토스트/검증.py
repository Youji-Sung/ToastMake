"""첫차 토스트 계약 검사. python -X utf8 검증.py (표준 라이브러리)."""
import json, re, sys, csv
from collections import Counter
from copy import deepcopy
from itertools import permutations
from pathlib import Path
ROOT=Path(__file__).resolve().parent
QA=ROOT/'검수'
sys.path.insert(0,str(QA))

sys.dont_write_bytecode=True
import proto as p
import sim
q=sim.Q
if not __debug__:raise RuntimeError('최적화 옵션 없이 실행하세요.')
FILES=dict(ingredients='id name kind art day tags',menus='id bread layers day',people='id name look',
 orders='id person day request hint items thanks tags recall',calendar='day chapter news lead walk guest works shift',
 threads='person choices tokens reviewOK reviewMiss echo',encounters='day visitor watch intro paths win miss',
 journal='person backed local',bookings='id day name',events='id day title brief prize orders lesson',
 tools='id day name effect',decor='id day name slot',badges='id name desc',endings='id title news last')
def unique(pairs):
    d={}
    for k,v in pairs:
        assert k not in d,('중복',k)
        d[k]=v
    return d

def fields(d,s):
    assert set(d)==set(s.split()),(set(d)^set(s.split()),d)

def check(x):
    if isinstance(x,dict):
        for k,v in x.items():check(k);check(v)
    elif isinstance(x,list):
        for v in x:check(v)
    elif isinstance(x,str):assert x.strip() and not re.search('TODO|미정',x),x

def load():
    spec=(ROOT/'기획서.md').read_text('utf8')
    counts=dict(re.findall(r'^\|([a-z]+)\|(\d+(?: 객체)?)\|',spec,re.M))
    db={}
    for f in (ROOT/'data').glob('*.json'):
        x=json.loads(f.read_text('utf8'),object_pairs_hook=unique)
        check(x);n=f.stem
        if n in FILES:
            assert isinstance(x,list) and len(x)==int(counts[n]),n
            for r in x:
                fields(r,FILES[n])
                for k,v in r.items():
                    if k in ('day','chapter'):assert type(v)==int and 1<=v<=int(counts['calendar'])
                    elif k in 'walk tags layers items choices tokens echo orders paths recall'.split():assert isinstance(v,list)
                    elif k in ('works',):assert type(v)==bool
                    elif k not in ('guest','shift','lesson'):assert isinstance(v,str)
            x=unique((r[FILES[n].split()[0]],r) for r in x)
        else:assert isinstance(x,dict) and counts[n]=='1 객체'
        db[n]=x
    assert set(counts)==set(db)==set(FILES)|{'balance','voice'}
    return db
db=load()
b,O,C,G,M,I,V=[db[k] for k in 'balance orders calendar people menus ingredients voice'.split()]
fields(b,"""start rent discount starsCut rate quick perExtra late ask friend grace relief grant markup house base
 slotCount regularPerDay face crisp burn pan char vent rack limit pickupTime half spoilDay repair prep slow
 festivalTime goal tool food decor launchKRW ventDivisor extraSlots lateRate pickupGrace roomGoal shiftGoal
 burnMargin serviceExtension roundUnit priceDays repairPenalty houseDay stars festivalClear memberTip sealGoal
 pickupPay support worksVent insight lateExtra""")
for k,v in b.items():
    if k not in ('tool','decor','food','priceDays','stars','support'):assert type(v) in (int,float) and 0<=v<float('inf'),k
for k,tab in [('tool','tools'),('decor','decor'),('food','ingredients')]:
    assert set(b[k])==set(db[tab]) and all(type(c)==int and c>0 for c in b[k].values())
for k in 'regularPerDay limit rack slotCount extraSlots prep roundUnit spoilDay roomGoal shiftGoal'.split():
    assert type(b[k])==int and b[k]>0,k
assert 0<b['slow']<=1 and b['ventDivisor']>=1 and b['discount']<=b['rent']
assert 0<b['face']<b['crisp']<b['burn']-b['burnMargin'] and 0<b['pan']<b['char']-b['burnMargin']
assert b['quick']<b['late'] and b['slotCount']>=2 and b['ask']>0 and b['insight']>0
assert b['lateExtra']>=b['perExtra'] and b['worksVent']<b['vent']
assert all(0<=b[k]<=1 for k in ('half','lateRate'))
assert b['stars']==sorted(set(b['stars'])) and len(b['stars'])==3
assert 0<b['goal']<=4 and 0<b['festivalClear']<=3 and 0<b['regularPerDay']<=3
assert all(int(d) in C and C[int(d)]['chapter']==4 and t in {a for x in I.values() for a in x['tags']} for d,t in b['priceDays'].items())
for i in I.values():
    assert i['kind'] in ('빵','판','찬','잼') and len(set(i['tags']))==len(i['tags']) and all(isinstance(t,str) for t in i['tags'])
for m in M.values():
    assert m['day']==max(I[f]['day'] for f in [m['bread']]+m['layers'])
    assert I[m['bread']]['kind']=='빵' and len(m['layers'])<=b['limit'] and all(I[g]['kind']!='빵' for g in m['layers'])
assert set(I)=={i for m in M.values() for i in [m['bread']]+m['layers']}
assert set(M)<={i['menu'] for o in O.values() for i in o['items']}
assert set(db['tools'])==set('double lamp wide rack clip twin rest iron rail guard fan bell'.split())
assert set(db['badges'])==set('first full turn clean letter many all pickup three ledger local mix recipe friend ward fest gold end insight'.split())
assert set(db['endings'])=={'both','lounge','handoff','counter'}
assert set(db['events'])==set('cut press crisp dry clean small chain bare diagonal drypress smallcrisp relay'.split())
assert {d['slot'] for d in db['decor'].values()}=={'창','벽','포장'}
assert all(x['day']<max(C) for cat in ('tools','decor') for x in db[cat].values())
for a,k in [(G,'look'),(G,'name'),(O,'request'),(O,'thanks'),(C,'news'),(db['events'],'prize'),(db['events'],'day'),(db['bookings'],'day')]:
    assert len({x[k] for x in a.values()})==len(a),k
fields(V,'fault late skip pickupOK pickupMiss review help open lesson helpDays chapter actions roadOK roadMiss firstReport weather shiftOK shiftMiss insight access perks mood')
fields(V['fault'],'count label bread layers position toast press cut pack steps')
assert all('{want}' in s and '{got}' in s for s in V['fault'].values())
assert len(V['review'])==len(set(V['review']))==len(C) and len(V['mood'])==3 and all(V['mood'])
assert len(V['helpDays'])==len(V['lesson']) and set(V['helpDays'])<=C.keys()
assert all(isinstance(s,str) for k in ['review','actions','lesson','chapter'] for s in V[k])
assert {'되묻기','접근성 · 정답 전체 표시','내 단면'}<=set(V['actions']) and not {'비교','풀어 보기'}&set(V['actions'])
steps={'귀떼기':(7,'귀.{0,3}[떼뗀]|테두리에 가위'),'따로싸기':(21,'따로 싸|따로싸|한 쪽씩 싸|조각마다|속지'),
       '창내기':(29,'창(?!고|가|문|구|밖|에 붙|에 비|문턱|으로 보이는 거리|에서 받|에 달)')}
for action,day in [(k,x[0]) for k,x in steps.items()]+[('세로',2),('누름',2),('사선',3),('바삭',4)]:
    assert any(d<=day and action in s for d,s in zip(V['helpDays'],V['lesson'])),action

def spec(i,d):
    fields(i,'menu changes toast pack cut label press steps position')
    m=i['menu']
    if m in M:assert M[m]['day']<=d
    if m=='우리집':assert d>=b['houseDay']
    if m in ('우리집','자유'):assert not i['changes'] and i['position']=='자유'
    assert isinstance(i['changes'],list)
    for c in i['changes']:
        assert c[0] in '+~^' and I[c[1:]]['day']<=d and (c[0]=='^')==(I[c[1:]]['kind']=='빵')
    assert i['toast'] in ('바삭','보통') and i['pack'] in ('도시락','즉석','선택') and i['cut'] in ('세로','사선','통')
    assert i['label'] in ('시장','병원','무표') and type(i['press']) is bool
    assert isinstance(i['steps'],list) and len(i['steps'])==len(set(i['steps']))
    assert all(steps[t][0]<=d for t in i['steps'])
    if '따로싸기' in i['steps']:assert i['cut']!='통'
    w=p.normalize(i,d,p.RULES['house_default'])
    assert len(w['layers'] or [])<=b['limit']
    return w

def language(k,s,items,d):
    wants=[spec(i,d) for i in items]
    for a,(start,pat) in steps.items():
        active=re.sub(r'어제 (토끼 귀 떼고|창으로)|창은 오늘 안 내요','',s)
        assert bool(re.search(pat,active))==any(a in i['steps'] for i in items),(k,a,s)
    for i,w in zip(items,wants):
        pos=i['position']
        if pos!='자유':
            assert pos=='순서' or re.fullmatch('(위|아래|가운데):.+',pos),k
            pat='사이' if pos.startswith('가운데:') else '사이|위|아래|순서|먼저|도감대로|끼었|거꾸로| 순으로|부터 깔' if pos=='순서' else ('위|꼭대기|보이|보여|지난번' if pos.startswith('위') else '아랫|아래|밑')
            assert re.search(pat,s+' '+' '.join(O[r]['request'] for r in O.get(k,{}).get('recall',[]) if re.search('지난번|처음|어제|그대로',s))),(k,pos,s)
    evidence=s+" "+" ".join(O[r]["request"] for r in O.get(k,{}).get("recall",[]))
    for key,val,pat in [('cut','세로','세로|남북|길|긴 |직사각'),('cut','사선','세모|삼각|대각|사선|뾰족|옷걸이|우산 지붕'),
                       ('press',True,'누르|누른|눌|압착|꾹|납작|얇게'),('toast','바삭','바삭|바싹|진하|진한|뽀드득'),
                       ('pack','도시락','도시락|식힘망|김.{0,4}빼|먹게 싸|큐 보드'),('label','시장','시장|동그라미'),('label','병원','병원|네모')]:
        if any(i[key]==val for i in items):assert re.search(pat,evidence),(k,key,val,s)
    if any(i['pack']=='선택' for i in items):assert re.search('어느 포장|포장.{0,5}(맡|골라)',s),k
    if '바삭' in s:assert any(i['toast']=='바삭' for i in items),k
    if '도시락' in s:assert any(i['pack']=='도시락' for i in items),k
    for sign in ('호밀','쑥빵'):
        if sign in s:assert any(w['bread']==sign for w in wants),(k,sign)
    for food in ('햄','치즈','고추','옥수수','달걀','버섯','새우','버터','채','소금'):
        if re.search(food+'[은는이가을를만 ]{0,3}(?:빼|뺀|빠진)',s):
            assert any(food not in (w['layers'] or []) for w in wants) or '한 장' in s,(k,food)
    if len(items)==1:
        for name in ('보름','화약','고개','달토끼','노을','금니','단짠','짝꿍','첫눈','만차','새벽별','가로등','사과밭','급행','쉼터','줄무늬'):
            if re.match(name+r' (?:하나|한 개)',s):assert items[0]['menu']==name,(k,name)
    return wants

def facts(o,wants):
    """정답표와 독립적인 의미 검사. 자연어 전반의 타당성은 초독 검토 대상."""
    k,d,h=o['id'],o['day'],o['hint']
    ls=[w['layers'] or [] for w in wants]
    if '치즈' in h and '두 장' in h:
        assert any(x.count('치즈')==2 for x in ls),k
    if '속이 다섯 층' in h:assert any(len(x)==5 for x in ls),k
    if '두 메뉴 모두 치즈' in h:assert all('치즈' in x for x in ls),k
    if '잼 두 종류' in h or '과일잼은 사과 한 종류' in h:
        fruit={x for l in ls for x in l if '과수원' in I[x]['tags'] and I[x]['kind']=='잼'}
        assert len(fruit)==(2 if '잼 두 종류' in h else 1) and ('사과' in fruit or '사과' not in h),k
    if re.search('맨 위|맨 밑|가운데 끼|받치고|바로 아래',h):
        assert any(w['position']!='자유' for w in wants),k
    if '햄 바로 옆 노랑' in h:
        pic=M[o['items'][0]['menu']]['layers'];j=pic.index('햄')
        assert sum('노랑' in I[v]['tags'] for i,v in enumerate(pic) if abs(i-j)==1)==1,k
    if k in ('g55_1','g55_3','n04_2'):
        m=M[{'g55_1':'짝꿍','g55_3':'달토끼','n04_2':'돌김'}[k]]
        assert ls[0]==m['layers'][::-1] and wants[0]['bread']==m['bread'] and wants[0]['position']=='순서'
    if k in ('g56_1','g56_3'):
        name=G[o['person']]['name']
        assert M[name]['day']<=d and ls[0][:-1]==M[name]['layers']
        if k=='g56_3':assert d>=51 and '배차' in C[51]['news'] and ls[0][-1]=='배'
    if k in ('g19_3','g57_3','s33','n03_2','g01_2'):
        prev=O[o['recall'][0]]
        src=spec(prev['items'][0],prev['day'])
        assert ls[0]==src['layers'] and wants[0]['position']==src['position'],k
        if k!='s33':assert wants[0]['cut']==src['cut']
        if k!='n03_2':assert wants[0]['bread']==src['bread']
    if k in ('g01_3','g37_3'):
        def memory(x):return x['bread'],Counter(x['layers']),x['toast']
        expected=[memory(spec(O[z]['items'][0],O[z]['day'])) for z in o['recall']]
        assert all(memory(w)==expected[int(w['pack']=='도시락')] for w in wants),k
    if k in ('g43_1','g43_2','g43_3'):
        assert ls[0].count('치즈')==O['g43_1']['request'].count('치즈'),k
    if k=='g14_2':
        assert ls[0].count('햄')==2 and '~햄' in O[o['recall'][0]]['items'][0]['changes']
    if k in ('g17_2','g17_3','s58','n19_2'):
        assert len(ls)==(3 if k=='s58' else 2),k
    if k=='s58':assert Counter(w['cut'] for w in wants)==Counter({'사선':2,'세로':1})
    if k=='s47':assert '버섯' not in ls[0] and '고추' in ls[0]
    if k=='g54_1':assert '달걀' in ls[0] and '치즈' not in ls[0]
    if k in ('g04_2','g16_2','g30_2','g38_2'):
        first=O[o['person']+'_1']
        assert o['recall']==[first['id']],k
        original=[spec(i,first['day']) for i in first['items']]
        if k=='g04_2':
            assert ls[0]==original[0]['layers']+[g for g in M['첫눈']['layers'] if g!='소금'] and wants[0]['position']=='순서'
        if k=='g16_2':
            assert {w['label']:w['layers'] for w in wants}=={'시장':['딸기'],'병원':[]}
        if k=='g30_2':
            assert original[0]['layers']==['햄'] and Counter(ls[0])==Counter(['햄','베이컨']) and wants[0]['position']=='위:베이컨'
        if k=='g38_2':
            assert ls[0]==original[0]['layers'] and wants[0]['bread']=='식빵' and wants[0]['toast']=='바삭'
    if k=='g42_1':
        assert len(ls)==2 and all(w['bread']=='호밀' for w in wants) and sorted(ls)==[[],['감자']]
    if k=='g46_1':
        both={x for x in I if I[x]['day']<=d and {'밭','노랑'}<=set(I[x]['tags'])}
        assert both=={'옥수수'} and Counter(ls[0])==Counter(['딸기',*both])
    if k=='s18':
        assert '병원은 맵지 않게' in C[d]['news'] and '시장' in C[d]['news']
        assert {w['label']:w['layers'].count('고추') for w in wants}=={'시장':1,'병원':0}
    if k=='r29':
        base=M['돌김']['layers']
        assert sorted(map(sorted,ls))==sorted([sorted(base),sorted(x for x in base if x!='김'),[]])
    if k=='g18_2':
        assert Counter(ls[0])==Counter(x for x in M['밭담']['layers'] if '밭' in I[x]['tags'])
    if k=='n08_1':
        common=set(M['돌김']['layers']) & set(M['새벽별']['layers'])
        assert common=={'김'} and wants[0]['position']=='위:김' and '창내기' in wants[0]['steps']
    if k=='n18_2':
        assert all(g in next(w for w in wants if w['label']==t)['layers'] for t,g in [('시장','배'),('병원','고추')])
    if k=='g58_3':
        assert o['recall']==['g58_1','g58_2']
        a,b2=[spec(O[x]['items'][0],O[x]['day']) for x in o['recall']]
        colors=set(I[a['layers'][0]]['tags']) & set(I[wants[0]['bread']]['tags'])
        assert colors=={'초록'} and b2['layers']==ls[0]
    if k=='g40_3':
        assert o['recall']==['g40_2','g40_1']
        prior=O[o['recall'][0]]
        removed=Counter(M['화약']['layers'])-Counter(spec(prior['items'][0],prior['day'])['layers'])
        assert removed==Counter({'고추':1}) and ls[0].count('고추')==2
    if k=='s57':assert len(ls)==2 and {w['pack'] for w in wants}=={'즉석','도시락'}

def semantic(o):
    k=o['id'];s=o['request'];d=o['day'];a=o['items']
    assert 1<=len(a)<=3 and o['hint']!=s and not re.search('[=/·→]|[.!?] ',o['hint']),k
    wants=language(k,s,a,d)
    facts(o,wants)
    assert p.judge(wants,[p.sample(w) for w in wants],d)[0],k
    for w in wants:
        if w['layers'] is None:continue
        for perm in set(permutations(w['layers'])):
            g=dict(p.sample(w),layers=list(perm));pos=w['position']
            expected=pos=='자유' or (pos=='순서' and list(perm)==w['layers']) or (pos.startswith('위:') and perm[-1]==pos[2:]) or (pos.startswith('아래:') and perm[0]==pos[3:]) or (pos.startswith('가운데:') and len(perm)==3 and perm[1]==pos[4:])
            assert p.judge([w],[g],d)[0]==expected,(k,perm)
    tags=set(o['tags'])
    assert all(x in O and O[x]['day']<d and x[0] in 'gsn' for x in o['recall']),k
    assert len(set(o['recall']))==len(o['recall'])
    group=lambda t:{f for f in I if I[f]['day']<=d and I[f]['kind']!='빵' and t in I[f]['tags']}
    menu=lambda n:set(M[n]['layers'])
    sets={
        'n02_1':('합집합',group('밭'),group('노랑')),
        'g48_1':('합집합',group('고기'),group('매운')),
        'n10_2':('합집합',group('고기'),group('해물')),
        's23':('교집합',group('밭'),group('노랑')),
        'n12_1':('교집합',menu('짝꿍'),group('노랑')),
        's47':('차집합',group('밭'),group('구이')),
        'g39_3':('차집합',group('밭'),menu('밭담')|group('매운')),
        'n10_1':('차집합',menu('회식'),group('고기')),
        'r42':('차집합',menu('급행'),group('해물')),
        **{j:('차집합',group('밭'),group('매운')) for j in ['g57_2','g57_3']}}
    assert (tags & {'합집합','교집합','차집합'})==({sets[k][0]} if k in sets else set()),k
    if k in sets:
        op,x,y=sets[k]
        ans={'합집합':x|y,'교집합':x&y,'차집합':x-y}[op]
        assert ans and ans!=x and ans!=y,(k,x,y)
        if k=='n02_1':assert x&y=={'옥수수'}
        if k=='n12_1':ans=ans|{'김'}
        if k=='g39_3':ans=ans|menu('밭담')
        assert Counter(wants[0]['layers'])==Counter(ans),k
    if k=='n14_2':assert Counter(wants[0]['layers'])==Counter(group('단'))
    if k=='s60':assert wants[1]['layers']==spec(O[o['recall'][0]]['items'][0],1)['layers']
    return wants

def fingerprint(w):
    ls=w['layers']
    if ls is None:ls=['속 자유']
    if w['position']!='순서':ls=sorted(ls)
    return '/'.join([w['bread'],','.join(ls),w['position'],w['toast'],'압착' if w['press'] else '기본',w['cut'],w['pack'],w['label'],*w['steps']])
def row(o):
    answers=' 또는 '.join(' + '.join(fingerprint(spec(i,o['day'])) for i in a) for a in p.readings(o['id'],o['items']))
    return (o['request'],o['hint'],answers,','.join(o['recall']),','.join(o['tags']),str(o['day']),o['person'])
def records():
    for k,o in O.items():yield k,row(o)
    for person,t in db['threads'].items():
        for q in t['choices']:
            for j,z in enumerate(q['options']):
                yield f"{person}/{q['day']}/{j}",(z['reply'],z['label'],str(z['override']) if z.get('override') else fingerprint(spec(z['extra'],q['day']+12)) if z['extra'] else '-')
    for d,e in db['encounters'].items():yield f'마감/{d}',(e['watch'],e['win'],e['miss'])
def verify_record(k,r):
    assert ref[k]==r,('검수 대조표와 다름',k,r)

def continuity(c):
    d=c['day']
    assert c['works']==(27<=d<=35)
    assert bool(c['guest'])==(d>=21),d
    assert bool(c['shift'])==(c['chapter']==5),d
    assert sum([c['works'],bool(c['shift']),bool(p.marked(d))])<=1
    if c['guest']:
        o=O[c['guest']]
        assert o['day']==d and o['person'].startswith('n')
        if c['guest'].endswith('_2'):
            prev=O[C[d-1]['guest']]
            assert prev['person']==o['person'] and prev['items']!=o['items']
            assert prev['request']!=o['request'] and prev['thanks']!=o['thanks'],d
    if c['shift']:
        a=c['shift'];fields(a,'order recipient')
        assert a['order'] in p.visits(d) and isinstance(a['recipient'],str)
        assert all(any(i['pack']=='도시락' for i in v) for v in p.variants(a['order']))

def calendar():
    assert list(C)==list(range(1,len(C)+1))
    assert len(C)==len(V['chapter'])*len(db['threads'])
    refs=[];seen=set();ops=set();comb=set();menu=set()
    for d,c in C.items():
        continuity(c)
        assert c['chapter']==(d-1)//len(db['threads'])+1 and len(c['walk'])==3
        assert c['lead']==f's{d:02}' and O[c['lead']]['person']==f'c{(d-1)%12+1:02}'
        assert all(O[k]['person'].startswith('g') for k in c['walk'])
        ids=c['walk']+[c['lead']]+([c['guest']] if c['guest'] else [])
        refs.extend(ids)
        for k in ids:
            o=O[k];assert o['person'] in G and o['day']==d
            seen.add(o['person'])
            for i in o['items']:ops.update(i['steps'])
    assert seen==G.keys() and set(steps)<=ops
    for g in G:
        visits=[k for k in refs if O[k]['person']==g]
        n={'n':2,'g':3,'c':5}[g[0]]
        assert len(visits)==len({O[k]['thanks'] for k in visits})==n,g
        if g[0]!='c':assert visits==[f'{g}_{j+1}' for j in range(n)]
    for k,a in db['bookings'].items():
        o=O[k];refs.append(k)
        assert o['day']==a['day'] and o['person']=='dispatch' and all(i['pack']=='도시락' for i in o['items'])
    for k,e in db['events'].items():
        assert len(e['orders'])==4
        if k=='relay':
            finish=[i['pack'] for z in e['orders'] for i in O[z]['items']]
            assert finish[-1]=='즉석' and all(x=='도시락' for x in finish[:-1])
        ops={t for z in e['orders'] for i in O[z]['items'] for t in i['steps']}
        assert len(ops)<=1 and bool(ops)==bool(e['lesson'])
        if ops:assert isinstance(e['lesson'],str) and {'창내기':'창','따로싸기':'속지','귀떼기':'가장자리'}[next(iter(ops))] in e['lesson']
        for oid in e['orders']:
            o=O[oid];refs.append(oid)
            assert o['person']=='festival' and o['day']==e['day']
            for i in o['items']:
                if k=='press':assert i['press']
                if k=='drypress':assert (i['pack'],i['press'])==(('즉석',False) if i['menu']=='배꽃' else ('도시락',True))
                if k=='cut':assert i['cut']=='세로'
                if k=='diagonal':assert i['cut']==('통' if i['menu']=='금니' else '사선')
                if k in ('crisp','smallcrisp'):assert i['toast']==('보통' if i['menu']=='야근' else '바삭')
                if k=='dry':assert i['pack']=='도시락'
    assert sorted(refs)==sorted(O)

def branches():
    assert db['threads'].keys()==db['journal'].keys()=={k for k in G if k.startswith('c')}
    assert len({x for t in db['threads'].values() for x in t['tokens']})==2*len(db['threads'])
    for g,t in db['threads'].items():
        assert len(t['choices'])==len(t['echo'])==len(t['tokens'])==2
        for j,q in enumerate(t['choices']):
            fields(q,'day prompt options')
            assert q['day']==int(g[1:])+j*24 and len(q['options'])==2
            day=q['day']+12;order=O[C[day]['lead']]
            for n,z in enumerate(q['options']):
                fields(z,'label reply extra'+(' override' if 'override' in z else ''))
                assert isinstance(z['label'],str) and isinstance(z['reply'],str)
                items,r=p.compose(order,{(g,j):n})
                assert r==z['reply'] and len(items)<=3
                if n==0:
                    assert z['extra']==items[-1]
                    language(g,r,[z['extra']],day)
                else:
                    assert z['extra'] is None and z.get('override',{}).keys()<={'cut','press','toast'}
                    if 'override' in z:language(g,order['request']+' '+r,items,day)
                for i in items:spec(i,day)
    assert b['roomGoal']<=sum(len(t['choices']) for t in db['threads'].values())
    assert b['shiftGoal']<=sum(bool(c['shift']) for c in C.values())
    assert set(b['support'])==set(map(str,db['encounters'])) and set(V['perks'])=={'rent','stock','time'}
    pairs=set()
    for d,e in db['encounters'].items():
        assert d<max(C) and e['intro'].startswith(G[e['visitor']]['name'])
        w=O[e['watch']]
        assert w['day']<=d and G[w['person']]['name'] in e['win']+e['miss']
        assert len(e['paths'])==2
        assert len({a['label'] for a in e['paths']})==2
        for a in e['paths']:
            fields(a,'label after perk');perk=a['perk']
            assert perk in V['perks'] and all(isinstance(s,str) for s in a.values())
        perks=b['support'][str(d)]
        assert set(perks)=={a['perk'] for a in e['paths']} and len(perks)==2
        assert all(type(v)==int and v>0 for v in perks.values())
        pair=frozenset(perks.items())
        assert pair not in pairs
        pairs.add(pair)
def basic():
    for o in O.values():semantic(o)
    assert {t for o in O.values() for t in o['tags']}==set('합집합 교집합 차집합 그림 간판 자유 수량 자리 변경 마감 구성 해석'.split())
    calendar()
    branches()

with (QA/'대조표.tsv').open(encoding='utf8',newline='') as f:
    t=csv.reader(f,delimiter='\t');next(t)
    ref=unique((k,tuple(rest)) for k,*rest in t)
def contract():
    assert set(ref)=={k for k,r in records()}
    for k,r in records():verify_record(k,r)
    # 기획 수량은 문서의 각 범주, 독립 편성 및 실제 배열을 삼자 대조한다.
    text=(ROOT/'기획서.md').read_text('utf8')
    for group,name in zip('gsnrf',['일반','단골','이틀 연작','단체','행사']):
        jobs=[o for k,o in O.items() if k.startswith(group)]
        assert f"{name} {len(jobs)}건 {sum(len(o['items']) for o in jobs)}개" in text,name
    assert len({o['hint'] for o in O.values()})==len(O)
    assert all(len(o['tags'])==len(set(o['tags'])) for o in O.values())
    for o in O.values():
        if '위에' in o['request'] and '그림 위에' not in o['request']:
            assert any(i['position']!='자유' for i in o['items']),o['id']
        for i in o['items']:
            if i['menu']=='우리집':
                for m in M.values():
                    if m['day']<=o['day']:
                        w=p.normalize(i,o['day'],m)
                        assert p.judge([w],[p.sample(w)],o['day'])[0]
    assert set(b['support'])==set(map(str,db['encounters']))
    labels=[c['options'][0]['label'] for t in db['threads'].values() for c in t['choices']]
    assert len(labels)==len(set(labels))
    for k in ('letter','many','all'):
        assert '이틀 연작 손님 제외' in db['badges'][k]['desc']
    assert len({tuple(c['walk']) for c in C.values()})==len(C)

def alternative_tests():
    # 판정표와 독립적으로 플레이어가 담을 실물과 반례를 만든다.
    alternatives={
        's54':(1,dict(layers=['팥']),dict(layers=['배'])),
        'g58_2':(0,dict(press=True),dict(bread='식빵')),
        'g58_3':(0,dict(press=True),dict(pack='즉석')),
        'g22_3':(0,dict(toast=['바삭']*4),dict(toast=['바삭','보통']*2)),
        'g40_3':(0,dict(layers=['고추']*3+['햄','채']),dict(layers=['고추','햄','채']))}
    assert set(p.RULES['also'])==set(alternatives)
    for k,(idx,change,bad) in alternatives.items():
        o=O[k];d=o['day'];w=[spec(i,d) for i in o['items']]
        answers=list(p.readings(k,o['items']))
        assert len(answers)==2
        for a in answers:
            assert len(a)==len(w)
            ws=[spec(i,d) for i in a]
            for h in q['handSeconds']:
                if h<=q['guaranteeThrough']:
                    assert p.estimate(ws,d,h,dirty=True,worst=True)<=p.thresholds(len(ws),0)[1],k
        g=list(map(p.sample,w))
        assert p.judge(w,g,d,k)[0]
        g[idx].update(change)
        assert p.judge(w,g[::-1],d,k)[0] and p.judge(w,g,d)[0],k
        assert not p.judge(w,g,d,'unrelated')[0]
        if k=='s54':
            assert not p.judge(w,[dict(g[0],layers=['팥']),g[1]],d,k)[0]
            assert not p.judge(w,[dict(g[0],label='병원'),dict(g[1],label='시장')],d,k)[0]
        g[idx].update(bad)
        assert not p.judge(w,g,d,k)[0],k
    print('두 읽기 및 오답 대조',len(alternatives),'건')

def regression():
    alternative_tests()
    def want(k):
        o=O[k];return [spec(i,o['day']) for i in o['items']]
    for k in 'g12_2 g12_3 g14_2 g21_2 g29_2 g37_2 g37_3 g43_3 g48_1 g09_2'.split():
        assert all(i['position']=='자유' for i in O[k]['items']),k
    r=want('r29')
    assert all(p.judge(r,list(g),29,'r29')[0] for g in permutations(r))
    assert not p.judge(r,[r[0],r[0],r[1]],29,'r29')[0]
    s=want('s06');assert p.judge(s,s[::-1],6)[0]
    assert not p.judge(s,[dict(x,label=y['label']) for x,y in zip(s,s[::-1])],6)[0]
    s=want('n19_2');assert p.judge(s,s[::-1],58)[0]
    s=want('s22')
    for a,ok in [([],False),(['딸기','딸기'],True),(['오징어'],False),(['호밀'],False)]:
        assert p.judge(s,[dict(s[0],layers=a)],22)[0]==ok
    for k,o in O.items():
        if any(i['pack']=='선택' for i in o['items']):
            for x in ('즉석','도시락'):
                s=want(k);g=[dict(w,pack=x) if w['pack']=='선택' else w for w in s]
                assert p.judge(s,g,o['day'])[0]
    s=want('g01_1')
    mixed_toast=p.judge(s,[dict(s[0],toast=['보통','바삭']*2)],1)
    assert not mixed_toast[0] and p.display_fault(mixed_toast)[3]=='아랫빵 앞 보통·뒤 바삭 / 윗빵 앞 보통·뒤 바삭'
    assert p.price(s[0],1)==p.rnd(b['base']+b['food']['식빵']*2+b['food']['달걀'])
    state={}
    assert p.aid(state,'s01')==(None,0,True)
    for _ in range(2):assert p.aid(state,'s01',ask=True)==(O['s01']['hint'],b['ask'],False)
    p.aid(state,'s02',access=True)
    assert not p.aid(state,'s02')[2]
    for d in C:
        assert p.marked(d)==({b['priceDays'][str(d)]} if str(d) in b['priceDays'] else set())
        for item in I:
            expected=b['food'][item]*(b['markup'] if p.marked(d).intersection(I[item]['tags']) else 1)
            free={item:1}
            assert p.draw_cost(item,d,free)==0 and p.draw_cost(item,d,free)==p.rnd(expected)
    for k,t in steps.items():
        assert min(o['day'] for o in O.values() if o['person']!='festival' and any(k in i['steps'] for i in o['items']))==t[0]
    assert len(want('g36_2')[0]['layers'])<len(want('g36_3')[0]['layers'])
    for k in ('s15','g14_2','s37'):
        w=want(k)[0];ls=w['layers']
        assert p.judge([w],[dict(w,layers=ls[::-1] if k!='s37' else [ls[1],ls[0],ls[2]])],O[k]['day'])[0]
    for a in q['mistakeEvery']:
        ends=set()
        for n,name,r in sim.profiles():
            if n!=a:continue
            assert 0<r['backed']<2*len(db['threads']) and 0<r['taken']<sum(bool(c['shift']) for c in C.values())
            print('오답 간격',n,name,r['end'],'후원·교대·성공·잔액',r['backed'],r['taken'],r['handed'],r['cash'])
            ends.add(r['end'])
        assert_endings(ends)
    assert sim.run(True,True)['tools']==len(db['tools'])
    queue_tests()
    audit()
def mutations():
    def rejected(title,fn):
        try:fn()
        except (AssertionError,ValueError,KeyError,IndexError):print('탐지',title)
        else:raise AssertionError(title)
    def alter(k,**kw):
        o=deepcopy(O[k]);o['items'][0].update(kw);semantic(o);verify_record(k,row(o))
    rejected('미래 회상',lambda:semantic(dict(O['g19_3'],recall=['s60'])))
    rejected('두 잼 오안내',lambda:semantic(dict(O['f07_4'],hint='잼 두 종류가 남아요.')))
    rejected('양쪽 노랑',lambda:semantic(dict(O['g54_1'],hint='햄 바로 옆 노랑만 빼요.')))
    rejected('숨은 자리 단서',lambda:semantic(dict(O['g06_2'],hint='가운데 끼는 달걀까지 주세요.')))
    rejected('최대 요구 초과',lambda:bounds(1,q['requirementsMax']+1))
    rejected('제품 초과',lambda:bounds(q['productsMax']+1,1))
    rejected('해석 교집합 변조',lambda:alter('s23',changes=['+치즈']))
    rejected('숨은 위치',lambda:alter('g14_2',position='순서'))
    rejected('수량',lambda:alter('g14_2',changes=[]))
    rejected('누락된 고추',lambda:alter('g48_1',changes=['+햄']))
    rejected('말하지 않은 손질',lambda:alter('g01_1',steps=['창내기']))
    rejected('누락된 바삭',lambda:alter('g33_1',toast='보통'))
    rejected('주문문만 변경',lambda:semantic(dict(O['g01_1'],request='도시락으로 주세요.')))
    rejected('교대 대상',lambda:continuity(dict(C[60],shift=dict(C[60]['shift'],order='s01'))))
    rejected('첫날에 이미 본 연작 손님',lambda:check_episode(21,'n01_1',{'n01'},None))
    rejected('다른 손님의 뒷이야기',lambda:check_episode(24,'n02_2',{'n02'},O['n01_1']))
    original=O['n18_2']
    try:
        O['n18_2']=dict(original,request='두 분이 주문하셨어요.',thanks='잘 받았어요.')
        rejected('빈 사연에 다른 주문만 배치',lambda:check_episode(56,'n18_2',{'n18'},O['n18_1']))
    finally:O['n18_2']=original
    rejected('후반 날짜 공백',lambda:continuity(dict(C[52],guest=None)))
    rejected('빠른 해금',lambda:alter('s01',menu='달토끼'))
    rejected('회신 엇갈림',lambda:verify_record('c08/8/0',('호밀로 주세요.',*ref['c08/8/0'][1:])))
    rejected('마감 오연결',lambda:verify_record('마감/59',('s01',*ref['마감/59'][1:])))
    rejected('결말 편향',lambda:assert_endings({p.outcome(0,0)}))
def assert_endings(s):assert s==set(db['endings'])
def queue_tests():
    def blocked(f,*args):
        try:f(*args)
        except ValueError:return
        raise AssertionError('순서 위반')
    for d,e in p.BOOKINGS.items():
        k=e['id']
        assert p.jobs(d,False)==p.visits(d)
        for delta in [0,1]:
            a=p.Queue(d)
            first=a.keys[0]
            a.start(first);a.tick(a.limit*2)
            blocked(a.prep,k)
            a.finish(first)
            blocked(a.prep,k);blocked(a.start,C[d]['lead'])
            a.tick(a.limit*2)
            assert a.elapsed==0 and a.keys[0]==k
            a.ask(k);a.start(k);a.ask(k)
            assert a.elapsed==b['ask']
            blocked(a.start,k)
            a.tick(a.limit-b['ask']+delta)
            if delta:assert a.expired
            else:
                assert not a.expired
                a.finish(k)
            assert a.keys[0]==C[d]['lead']
            blocked(a.prep,k)

def bounds(n,t):
    assert n<=q['productsMax'] and t<=q['requirementsMax'],(n,t)

# 둘째 날에 실제로 새로 등장하는 사건·주문 단서. 인사말만 달라진 경우는 제외한다.
STORY=dict(zip((f'n{i:02}' for i in range(1,21)),(
    '불어 버렸','온실에 줄','철거반','자막','간호사','시장','삼각자','창 두 개','버터','월급날',
    '형이 늦','감독님','낙찰','호외','앉아서','혼났','딸기','우산','앞줄 네 분','인계 끝')))

def check_episode(d,guest,seen,prev):
    o=O[guest];person=o['person']
    assert o['day']==d and person in STORY and guest in p.visits(d),d
    if (d-21)%2==0:
        assert person not in seen and guest==person+'_1',('새 인물 없음',d)
    else:
        assert guest==person+'_2' and person in seen and prev['person']==person,d
        assert prev['day']==d-1 and prev['id']==person+'_1',d
        anchor=STORY[person]
        assert anchor in o['request']+o['thanks'] and anchor not in prev['request']+prev['thanks'],('사연 누락',d)
        def meals(z):
            return Counter(fingerprint(spec(i,z['day'])) for i in z['items'])
        assert meals(prev)!=meals(o),('이전 주문 반복',d)

def audit():
    from itertools import product
    def read(name):
        with (QA/name).open(encoding='utf8') as f:return list(csv.reader(f,delimiter='\t'))[1:]
    before=unique((k,(int(c),z)) for c,k,z,*_ in read('개편전분류.tsv'))
    reasons=unique((k,x) for d,k,x in read('해석근거.tsv') if int(d)==O[k]['day'] and x.strip())
    direct=set('g57_1 s21 g36_2 g48_2 g18_3 g30_3 g36_3 g29_1 g10_1 g10_2 g19_2 g33_2 g45_1 g51_3 g02_2 g05_2 g32_2 g26_2 g46_2 g25_3 r57 g21_1'.split())
    assert direct<=set(O) and direct.isdisjoint(reasons),'3차 직접 주문 재분류'
    assert set(before)==set(O) and set(reasons)=={k for k,o in O.items() if '해석' in o['tags']}
    assert set(q['facility'])<={c['options'][0]['label'] for t in db['threads'].values() for c in t['choices']}
    assert q['handSeconds']==[1,2,3] and q['guaranteeThrough']==2
    assert all(set(t)<=set('귀떼기 따로싸기 창내기'.split()) for t in (i['steps'] for o in O.values() for i in o['items']))
    assert not any(re.search(r'\d+번 (?:버스|첫차)|새벽\d+번',str(v)) for v in db.values())
    assert not set(q)&set(b)
    spec_text=(ROOT/'기획서.md').read_text('utf8')
    assert f"최대 {q['productsMax']}개, 요구는 최대 {q['requirementsMax']}개" in spec_text
    assert f"평균 상한을 {q['chapterMeanMax']}로" in spec_text
    assert '·'.join(map(str,q['interpretMinPct']))+'%' in spec_text
    assert len(q['interpretMinPct'])==len(V['chapter'])
    logs=[];times=[];peaks={};last=0;seen=set()
    for d,c in C.items():
        keys=p.jobs(d)
        assert set(keys)==set(c['walk']+[c['lead']]+([c['guest']] if c['guest'] else [])+([p.BOOKINGS[d]['id']] if d in p.BOOKINGS else []))
        cases=[]
        for accept in (True,False):
            for path in product(*(p.variants(k) for k in p.jobs(d,accept))):
                n=sum(map(len,path));t=sum(map(p.load,path))
                bounds(n,t);cases.append((n,t))
        N=max(n for n,t in cases);T=max(t for n,t in cases)
        peaks[d]=N,T
        people=[O[k]['person'] for k in p.visits(d)]
        faces=[G[k]['name'] for k in people if k not in seen]
        if d>=21:
            check_episode(d,c['guest'],seen,O.get(C[d-1]['guest']))
        seen.update(people)
        note=''
        if c['guest']:
            o=O[c['guest']]
            note=G[o['person']]['name']+' · '+o['request']+' / '+o['thanks']
        logs.append([d,c['chapter'],' '.join(keys),min(n for n,t in cases),N,min(t for n,t in cases),T,','.join(faces),note,
                     ','.join(k for k in keys if k in reasons),','.join(k for k,m in M.items() if m['day']==d),
                     next((r['title'] for r in db['events'].values() if r['day']==d),''),c['news']])
        for h in q['handSeconds']:
            row=[d,h];bad=[[],[]];margins=[[],[]]
            for k in keys:
                booking=int(k in db['bookings'])
                opts=[]
                for items in p.variants(k):
                    limit=p.pickup_limit() if booking else p.thresholds(len(items),0)[1]
                    t=p.estimate([spec(i,d) for i in items],d,h,dirty=True,worst=True)
                    opts.append(limit-t)
                if min(opts)<0:bad[booking].append(k)
                margins[booking].append(min(opts))
            times.append(row+[min(margins[0]),min(margins[1],default=''),','.join(bad[0]),','.join(bad[1])])
            if h<=q['guaranteeThrough']:assert not any(bad),(d,h,bad)
    print('본편 최대 제품/요구',max(n for n,t in peaks.values()),max(t for n,t in peaks.values()))
    for c,minimum in enumerate(q['interpretMinPct'],1):
        days=[d for d in C if C[d]['chapter']==c]
        z=[k for d in days for k in p.jobs(d)]
        assert all(before[k][0]==c for k in z)
        count=sum(k in reasons for k in z)
        avg=sum(peaks[d][1] for d in days)/len(days)
        print(c,'장 해석',sum(before[k][1]=='해석' for k in z),'→',count,'/',len(z),'요구 평균',round(avg,2),'범위',min(peaks[d][1] for d in days),max(peaks[d][1] for d in days))
        assert count/len(z)>last and count*100>=minimum*len(z)
        assert avg<=q['chapterMeanMax'] and len({peaks[d][1] for d in days})>=3
        last=count/len(z)
    for h in q['handSeconds']:
        z=[x for x in times if x[1]==h]
        print(h,'초 지각/초과',[(a[0],a[4],a[5]) for a in z if any(a[4:])],'최소 여유',min(x[2]for x in z),min(x[3]for x in z if x[3]!=''))
    for k,e in db['events'].items():
        products=[i for z in e['orders'] for i in O[z]['items']]
        bounds(len(products),p.load(products))
        for h in q['handSeconds']:
            durations=[p.estimate([spec(i,e['day']) for i in O[z]['items']],e['day'],h,event=k,worst=True) for z in e['orders']]
            if h<=q['guaranteeThrough']:
                if k not in ('clean','chain'):assert sum(durations)<=b['festivalTime']
                if k=='chain':
                    streak=best=0
                    for z,t in zip(e['orders'],durations):
                        streak=streak+1 if t<=p.thresholds(len(O[z]['items']),0)[0] else 0
                        best=max(best,streak)
                    assert best>=b['goal']
    for name,header,rows in [('일별검사','일 장 순번 제품최소 제품최대 요구최소 요구최대 첫방문 연작 해석 메뉴해금 별도행사 뉴스',logs),
                              ('시간검사','일 조작초 홀최소여유 예약최소여유 지각ID 초과ID',times)]:
        from io import StringIO
        f=StringIO()
        w=csv.writer(f,delimiter='\t',lineterminator='\n');w.writerow(header.split());w.writerows(rows)
        reports[name+'.tsv']=f.getvalue()

reports={}
if __name__=='__main__':
    import argparse,contextlib,io
    parser=argparse.ArgumentParser(description='기본 실행은 화면에만 출력합니다.')
    parser.add_argument('--output-dir',type=Path,help='성공 시에만 세 결과 파일을 저장할 별도 폴더')
    dest=parser.parse_args().output_dir
    if dest:
        dest=dest.resolve()
        protected=[(ROOT/'data').resolve(),(ROOT.parent/'첫차토스트-검토자료').resolve()]
        if dest in (ROOT,QA,ROOT.parent) or any(x==dest or x in dest.parents for x in protected):
            parser.error('데이터 및 원본 폴더와 분리된 결과 폴더를 지정하세요.')
    stream=io.StringIO()
    try:
        with contextlib.redirect_stdout(stream):
            basic();contract();regression();mutations()
            print('PASS',len(db),'JSON',len(O),'건',sum(len(o['items']) for o in O.values()),'개',len(C),'일')
    finally:print(stream.getvalue(),end='')
    if dest:
        dest.mkdir(parents=True,exist_ok=True)
        reports['실행결과.txt']=stream.getvalue()
        for name,body in reports.items():
            (dest/name).write_bytes(body.encode('utf8'))
