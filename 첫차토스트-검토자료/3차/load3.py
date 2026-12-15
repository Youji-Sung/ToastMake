from p3 import *
import statistics as st
def dem(it,pos=True): return (it['pack']!='즉석')+(it['cut']!='통')+(it['label']!='무표')+it['press']+(it['toast']!='보통')+(pos and it['position']!='자유')+len(it['steps'])+len(it['changes'])
rows=[]
for day in range(1,61):
    vis=visits(day); its=[i for v in vis for i in ORD[v]['items']]
    bk=ORD[BK[day]['id']]['items'] if day in BK else []
    a=sum(dem(i) for i in its+bk); b=sum(dem(i,False) for i in its+bk)
    stp=sorted({s for i in its+bk for s in i['steps']})
    rows.append((day,chap(day),len(vis),len(its),len(bk),a,b,stp))
    print(day,len(vis),len(its),len(bk),a,b,'/'.join(stp))
print('장 홀방문 제품(홀) 예약제품 요구(지난기준) 범위 요구(위치제외)')
for c in range(1,6):
    R=[r for r in rows if r[1]==c]
    print(c, st.mean(r[2] for r in R), round(st.mean(r[3] for r in R),1), round(st.mean(r[4] for r in R),1), round(st.mean(r[5] for r in R),1), min(r[5] for r in R), max(r[5] for r in R), round(st.mean(r[6] for r in R),1))
print('top',sorted(rows,key=lambda r:-r[5])[:6])
