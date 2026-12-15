"""python -X utf8 전일대본.py 시작일 마지막일 [답]. 첫 회차, 예약 전부 수락."""
from proto import *
if __name__=='__main__':
    start,stop=map(int,sys.argv[1:3])
    answer=sys.argv[3:]==['답']
    people={x['id']:x['name'] for x in L('people')}
    for d in range(start,stop+1):
        print(d,'일',CAL[d]['news'] if not answer else '')
        if not answer:
            for i in ING.values():
                if i['day']==d:print(i['id'],i['name'],i['art'],*i['tags'])
            for m in MEN.values():
                if m['day']==d:print(m['id'],m['bread'],*m['layers'])
            for day,line in zip(L('voice')['helpDays'],L('voice')['lesson']):
                if day==d:print(line)
        for k in jobs(d)+[z for e in L('events') if e['day']==d for z in e['orders']]:
            o=ORD[k];t=THR.get(o['person'])
            if not answer:
                print(k,people.get(o['person'],o['person']),o['request'],*o['recall'])
                if t:
                    for c in t['choices']:
                        if c['day']+12==d:print('갈림',*(a['reply'] for a in c['options']),sep=' / ')
                continue
            def show(i):
                w=normalize(i,d,RULES['house_default'])
                return ' '.join([i['menu'],w['bread'],','.join(w['layers'] or []),w['position'],*[str(i[x]) for x,v in dict(press=False,toast='보통',cut='통',label='무표',pack='즉석').items() if i[x]!=v],*i['steps']])
            print(k,' / '.join(' 또는 '.join(' + '.join(map(show,a)) for a in readings(k,v)) for v in variants(k)),o['hint'])
