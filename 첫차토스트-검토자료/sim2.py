import sys; D=sys.argv[1]
from sim import *
for prof in [dict(acc=1,fast=1),dict(acc=0.9,fast=0.7),dict(acc=0.75,fast=0.4)]:
    r=run(**prof,buy_tools=False,buy_decor=False)
    cum=[row[2] for row in r['log']]
    # tools-first: when would each tool be bought (greedy, tools only)
    r2=run(**prof,buy_decor=False)
    print(prof,'no-shop cash@d12,24,36,48,60:',[cum[i-1] for i in (12,24,36,48,60)],
          '| tools-only end cash',r2['cash'],'tools',r2['tools'])
    # day each tool bought
from sim import run as R
import proto
r=R(acc=0.9,fast=0.7,buy_decor=False)
prev=0
for d,net,cash,nt,nd in r['log']:
    if nt!=prev: print('day',d,'tools owned',nt,'cash',cash); prev=nt
