from p3 import *
def fmt(i):
    a=[]
    if i['toast']!='보통':a.append(i['toast'])
    if i['pack']!='즉석':a.append(i['pack'])
    if i['cut']!='통':a.append(i['cut'])
    if i['press']:a.append('눌')
    if i['label']!='무표':a.append(i['label'])
    if i['position']!='자유':a.append('pos='+i['position'])
    a+=i['steps']
    return i['menu']+('['+' '.join(i['changes'])+']' if i['changes'] else '')+('('+','.join(a)+')' if a else '')
out=sys.argv[1] if len(sys.argv)>1 else 'new.txt'
with open(out,'w',encoding='utf8') as f:
    for o in OL:
        f.write(f"{o['id']} {o['day']} | {o['request']} |H: {o['hint']} => {' + '.join(fmt(i) for i in o['items'])} # {','.join(o['tags'])} R:{','.join(o['recall'])}\n")
