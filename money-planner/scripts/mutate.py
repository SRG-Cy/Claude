import subprocess, shutil, os, sys
import os
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M=[
("planner","overview forgets debts","- billsDue - goalsHold - debtsHold;","- billsDue - goalsHold;"),
("planner","bills due ON payday counted","addDays(payday, -1)).\n    .filter","addDays(payday, -1)).\n    .filter"),  # placeholder replaced below
("planner","perDay rounds instead of floors","Math.floor(safeToSpend / daysLeft)","Math.round(safeToSpend / daysLeft)"),
("planner","pace status inverted","used / total > timeFrac ? \"tight\"","used / total < timeFrac ? \"tight\""),
("planner","goal hold uses max","Math.min(g.perPayday, Math.max(0, g.target - g.saved))","Math.max(g.perPayday, Math.max(0, g.target - g.saved))"),
("planner","debt: payment==interest treated as payable","d.perPayday <= i && rate > 0","d.perPayday < i && rate > 0"),
("planner","budget window excludes first day","t.date >= from && t.date <= to","t.date > from && t.date <= to"),
("planner","payday income never added","if (d === payday) bal += s.pay.income;","if (d === payday) bal += 0;"),
("planner","one-off bill window excludes start day","bill.dueDate >= from && bill.dueDate <= to","bill.dueDate > from && bill.dueDate <= to"),
("planner","goal paydays floors","Math.ceil(need / g.perPayday)","Math.floor(need / g.perPayday)"),
("dates","month clamp removed","Math.min(day, daysInMonth(y, m))","day"),
("dates","payday today counts as upcoming","if (d > after) {\n      out.push(d);","if (d >= after) {\n      out.push(d);"),
("dates","local date month off by one","now.getMonth() + 1","now.getMonth()"),
("money","convert multiplies by wrong rate","(toMajor(minor, from) / rf) * rt","(toMajor(minor, from) * rf) / rt"),
("money","rounding back to plain Math.round","const r = Math.sign(x) * Math.round(Number(Math.abs(x).toPrecision(14)));","const r = Math.round(x);"),
("money","format drops decimals always","minimumFractionDigits: whole && opts.compact ? 0 : decimals","minimumFractionDigits: 0"),
("rates","cache age boundary off","now - cached.fetchedAt < maxAgeMs","now - cached.fetchedAt <= maxAgeMs"),
("rates","rebase multiplies","rates[c] = r.rates[c] / k;","rates[c] = r.rates[c] * k;"),
("rates","manual rate drops cross factor","rates: { ...r.rates, [to]: perOne * rf }","rates: { ...r.rates, [to]: perOne }"),
("rates","transaction home value not locked (uses 1:1)","homeMinor: convertMinor(t.amount.minor, t.amount.currency, home, rates)","homeMinor: t.amount.minor"),
]
path={'planner':'src/lib/engine/planner.ts','dates':'src/lib/engine/dates.ts','money':'src/lib/currency/money.ts','rates':'src/lib/currency/rates.ts'}
# fix placeholder mutation 2 (bills due on payday counted)
M[1]=("planner","bills due ON payday counted","billsBetween(s.bills, today, addDays(payday, -1))","billsBetween(s.bills, today, payday)")
shutil.copytree(root+'/src',root+'/.src_backup',dirs_exist_ok=True)
survived=[]
try:
  for key,name,old,new in M:
    f=os.path.join(root,path[key]); src=open(f).read()
    if src.count(old)!=1: print('SKIP (pattern count %d): %s'%(src.count(old),name)); continue
    open(f,'w').write(src.replace(old,new))
    r=subprocess.run(['npx','vitest','run'],cwd=root,capture_output=True,text=True)
    killed=r.returncode!=0
    print(('KILLED   ' if killed else 'SURVIVED ')+name)
    if not killed: survived.append(name)
    open(f,'w').write(src)
finally:
  shutil.copytree(root+'/.src_backup',root+'/src',dirs_exist_ok=True); shutil.rmtree(root+'/.src_backup')
print('\nsurvivors:',survived)
