import json, sys
from datetime import date, timedelta
from dateutil.relativedelta import relativedelta
D=lambda s: date.fromisoformat(s)
cases=json.load(open(sys.argv[1])); bad=0
def monthly(anchor, k): return anchor+relativedelta(months=k)   # dateutil clamps to month end, from the ORIGINAL anchor
def paydays(c, n):
    a=D(c['anchor']); after=D(c['after']); out=[]
    if c['frequency']=='monthly':
        k=-400
        while len(out)<n:
            d=monthly(a,k)
            if d>after: out.append(d)
            k+=1
    else:
        step=7 if c['frequency']=='weekly' else 14
        k=-(10**4)
        while len(out)<n:
            d=a+timedelta(days=k*step)
            if d>after: out.append(d)
            k+=1
    return out
def prev(c):
    a=D(c['anchor']); after=D(c['after'])
    if c['frequency']=='monthly':
        k=-400; best=None
        while True:
            d=monthly(a,k)
            if d>after: return best
            best=d; k+=1
    step=7 if c['frequency']=='weekly' else 14
    return D(c['next'])-timedelta(days=step)
for i,c in enumerate(cases):
    exp=[d.isoformat() for d in paydays(c,5)]
    if exp!=c['paydays']: bad+=1; print('PAYDAYS',i,c['anchor'],c['frequency'],c['after'],exp,c['paydays']) if bad<6 else 0
    if c['next']!=exp[0]: bad+=1; print('NEXT',i)
    p=prev(c)
    if p.isoformat()!=c['start']: bad+=1; print('START',i,c['anchor'],c['frequency'],c['after'],p,c['start']) if bad<12 else 0
    # recurring bill occurrences: first occurrence = dueDate, repeats monthly clamped to ITS day
    bd=D(c['billDue']); f=D(c['billFrom']); t=D(c['billTo']); occ=[]; k=0
    while True:
        d=monthly(bd,k)
        if d>t: break
        if d>=f: occ.append(d.isoformat())
        k+=1
    if occ!=c['billDates']: bad+=1; print('BILL',i,c['billDue'],f,t,occ[:3],c['billDates'][:3]) if bad<18 else 0
    if (t-f).days!=c['dd'][2]: bad+=1; print('DAYS',i)
print(len(cases),'cases;', 'MISMATCHES:',bad)
