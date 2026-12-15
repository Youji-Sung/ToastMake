import re
from proto import *
NAME={i:ING[i]['name'] for i in ING}
def expect(it):
    m=it['menu']
    if m in ('해물전부','밭전부','고기전부'):
        t=m[:-2]; s=f'오늘 열린 {t} 표식을 도감 순서로 세어 보세요.'
        if it['changes']: s+=' '+' '.join(NAME[c[1:]]+'는 건너뛰어요.' for c in it['changes'])
        return s
    if m=='우리집': return '개점 때 적어 놓은 간판을 보세요.'
    if m=='자유': return '흰빵 안이 비지만 않으면 돼요.'
    if not it['changes']:
        mm=MEN[m]; return f"{m} = {NAME[mm['bread']]} · " + (' → '.join(NAME[l] for l in mm['layers']) or '속 비우기')
    op={'^':'빵 교체','~':'한 번 빼기','+':'위에 추가'}
    return f"{m} 기준으로 "+', '.join(f"{op[c[0]]}({NAME[c[1:]]})" for c in it['changes'])
bad=0
for oid,o in ORD.items():
    exp=' / '.join(expect(i) for i in o['items'])
    if exp!=o['hint']:
        bad+=1; print(oid,'\n  hint:',o['hint'],'\n  exp :',exp)
print('mismatch',bad)
