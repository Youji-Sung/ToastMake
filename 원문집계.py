"""Python 3.10+. 보관 원문은 읽기만 하고 원문색인.md를 갱신한다."""
import collections
import datetime
from pathlib import Path
import re
from urllib.parse import quote

root = Path(__file__).resolve().parent
pages = {f.stem: f.read_text(encoding="utf-8-sig") for f in sorted((root/"위키원문").glob("*.txt"))}
out = ["# 원문 색인과 재현 집계", "", "원문집계.py 실행 결과. 문서에서 파일명과 숫자로 인용한 줄은 TITLE을 1로 센다. TS는 보관 파일의 원문 시각이다. 페이지마다 시점이 다르며 색인 포함 자체가 내용 검증을 뜻하지 않는다.", "", "## 주문 목록", "List of orders 본편만 집계. 대소문자를 무시하고 줄 중간의 템플릿 시작도 센다. 필드명 뒤 등호 기준이며 빈도와 고유 정답 수를 뜻하지 않는다. 합계에는 꾸미기 지시와 사건도 포함한다.", "", "|구획·시작 줄|Order 블록|D숫자|D+a|D+b,c|N숫자|N+접미사|","|---|---:|---:|---:|---:|---:|---:|"]
def row(label,s):
    fields=collections.Counter(re.findall(r"^\|\s*([dn])\d+([abc]?)\s*=",s.lower(),re.M))
    n=len(re.findall(r"{{order\b",s,re.I))
    out.append(f"|{label}|{n}|{fields['d','']}|{fields['d','a']}|{fields['d','b']+fields['d','c']}|{fields['n','']}|{sum(fields['n',c] for c in 'abc')}|")

s=pages["List of orders"]
row("전체",s)
heads=list(re.finditer(r"^(={2,})\s*([^=\n]+?)\s*\1\s*$",s,re.M))
for i,m in enumerate(heads):
    level=len(m[1])
    if level==2 or level==3 and (m[2] in ("Pineapple","Jalapeno","Coastal Classic","Fruit and Fungi Pizza") or major in ("Special characters","Chapters")):
        if level==2:
            major=m[2]
        end=next((x.start() for x in heads[i+1:] if len(x[1])<=level),len(s))
        row(("↳ " if level==3 else "")+m[2].replace("|","/")+" · "+str(s.count("\n",0,m.start())+1),s[m.start():end])

out.extend(["","## 행사 연표","Events 연도별 표에서 시작·종료 날짜가 쌍인 행 기준. 패스와 미니 행사 포함, 같은 이름의 재개최는 별개, 판매 순환은 제외. 양 끝 날짜 포함. 원표의 오기는 수정하지 않는다.","","|연도|회차|14일|일수별 횟수|","|---|---:|---:|---|"])
months = "January February March April May June July August September October November December".split()
for year in range(2022,2027):
    part=pages["Events"].split(f"=== {year} ===")[1].split("\n==")[0]
    days=[]
    for record in part.split("|-")[1:]:
        dates=[datetime.date(int(y),months.index(m)+1,int(d)) for m,d,y in re.findall(r'([A-Z][a-z]+) (\d+), (\d{4})',record)]
        if len(dates)!=2:
            print("날짜 확인 필요",year,record[:120])
            continue
        days.append((dates[1]-dates[0]).days+1)
    out.append(f"|{year}|{len(days)}|{days.count(14)}|"+", ".join(f"{k}일 {v}회" for k,v in sorted(collections.Counter(days).items()))+"|")
out.extend(["","## 다른 표의 집계 단위","각 제목 구획 안에서 지정한 행을 센다. 중복 인물이나 업적 단계를 합치지 않는다.","","|원문|구획|행의 기준|수|","|---|---|---|---:|"])
def count_rows(page,level,labels,pattern,unit):
    header="="*level
    parts=re.split(r"(?m)^"+header+r" *([^=\n]+?) *"+header+r" *$",pages[page])
    for label,body in zip(parts[1::2],parts[2::2]):
        if label in labels:
            count=len(re.findall(pattern,body,re.M))
            out.append(f"|{page}|{label}|{unit}|{count}|")

count_rows("List of achievements",2,["Story","Progression","Event","Other"],r"^{{ACHTR\|","단계별 ACHTR")
count_rows("Ingredients",3,["Chapter","Missable","Temporary"],r"^.*File:.*80x60px","품목 그림")
regulars=pages["Character Gallery"].split("== Events ==")[0]
for label,body in re.findall(r'caption="(.*?)">(.*?)</gallery>',regulars,re.S):
    out.append(f"|Character Gallery|{label}|그림 File 행|{len(re.findall('(?m)^File:',body))}|")
hires=re.findall(r"'{3}Hire (.*?)'{3}",pages["Upgrades"])
for suffix in ["Buddy","Cutter","Mascot"]:
    out.append(f"|Upgrades|Hire|{suffix}|{sum(name.endswith(suffix) for name in hires)}|")
out.extend(["",f"## 보관 원문 {len(pages)}쪽","","|파일명|TS (UTC)|줄 수|","|---|---|---:|"])
for key,s in pages.items():
    lines=s.splitlines()
    ts=next((l[4:] for l in lines[:3] if l.startswith("TS: ")),"미상")
    out.append(f"|[{key}](위키원문/{quote(key)}.txt)|{ts}|{len(lines)}|")
(root/"원문색인.md").write_text("\n".join(out)+"\n",encoding="utf-8-sig")
