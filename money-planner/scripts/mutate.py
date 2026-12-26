import subprocess, shutil, os, sys
sys.stdout.reconfigure(line_buffering=True)  # show progress as it happens, not only at the end
# usage: mutate.py [name-fragment ...]   (no arguments = every mutant)
ONLY=sys.argv[1:]
import os
root=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M=[
("planner","overview forgets debts","- billsDue - goalsHold - debtsHold;","- billsDue - goalsHold;"),
("planner","bills due ON payday counted","addDays(payday, -1)).\n    .filter","addDays(payday, -1)).\n    .filter"),  # placeholder replaced below
("planner","perDay rounds instead of floors","Math.floor(safeToSpend / daysLeft)","Math.round(safeToSpend / daysLeft)"),
("planner","pace status inverted","used / total > timeFrac ? \"tight\"","used / total < timeFrac ? \"tight\""),
("planner","goal hold uses max","const goalsHold = s.goals.reduce((t, g) => t + Math.min(","const goalsHold = s.goals.reduce((t, g) => t + Math.max("),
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
("csv","formula guard removed","const safe = /^[=+\\-@\\t\\r]/.test(v) ? `'${v}` : v;","const safe = v;"),
("csv","guard forgets the minus sign","/^[=+\\-@\\t\\r]/","/^[=+@\\t\\r]/"),
("csv","guard forgets the at sign","/^[=+\\-@\\t\\r]/","/^[=+\\-\\t\\r]/"),
("csv","quotes not doubled",'.replace(/"/g, \'""\')',".replace(/\"/g, '\"')"),
("csv","NaN written as a number","return Number.isFinite(n) ? String(n) : '\"\"';","return String(n);"),
("insights","debt order: lowest interest first","b.apr - a.apr || a.balance - b.balance","a.apr - b.apr || a.balance - b.balance"),
("insights","debt order: ignores the balance tie-break","b.apr - a.apr || a.balance - b.balance ||","b.apr - a.apr ||"),
("insights","debt order: includes paid-off debts","const open = debts.filter((d) => d.balance > 0);","const open = debts;"),
("insights","what-if extra can be negative","perPayday: d.perPayday + Math.max(0, extra) }, ppy)","perPayday: d.perPayday + extra }, ppy)"),
("insights","interest saved backwards","interestSaved: base.paydays !== null ? base.interest - alt.interest : null,","interestSaved: base.paydays !== null ? alt.interest - base.interest : null,"),
("insights","paydays sooner backwards","paydaysSooner: base.paydays !== null && alt.paydays !== null ? base.paydays - alt.paydays : null,","paydaysSooner: base.paydays !== null && alt.paydays !== null ? alt.paydays - base.paydays : null,"),
("insights","goal sooner backwards","sooner: base !== null && alt !== null ? base - alt : null","sooner: base !== null && alt !== null ? alt - base : null"),
("insights","debt lines ignore the pay frequency","const ppy = periodsPerYear(s.pay.frequency);\n  return s.debts","const ppy = 12;\n  return s.debts"),
("insights","payoff date off by one payday","return n <= 0 ? today : paydaysAfter(s.pay, today, n)[n - 1];","return n <= 0 ? today : paydaysAfter(s.pay, today, n + 1)[n];"),
("insights","stuck reason swapped","debt.apr > 0 && debt.perPayday <= debt.balance","debt.apr > 0 && debt.perPayday > debt.balance"),
("insights","report counts pay not yet received","paydaysAfter(s.pay, addDays(rangeFrom, -1), 400).filter((d) => d <= today)","paydaysAfter(s.pay, addDays(rangeFrom, -1), 400)"),
("insights","report shows months before tracking began","if (monthEnd(m) >= startDay) list.push(m);","list.push(m);"),
("insights","report: kept ignores bills","const kept = income - bills - spending;","const kept = income - spending;"),
("insights","report: share divides by spending","share: income > 0 ? kept / income : null","share: income > 0 ? kept / spending : null"),
("insights","report: unpaid bills counted","filter((o) => o.paid && o.date <= today).length * b.amount, 0);\n    const spending","filter((o) => o.date <= today).length * b.amount, 0);\n    const spending"),
("insights","rating: 20% is not strong","return share >= 0.2 ? \"Strong\"","return share > 0.2 ? \"Strong\""),
("insights","rating: 0% is overspent","share >= 0 ? \"Thin\"","share > 0 ? \"Thin\""),
("insights","tracking starts at the latest record","dates.reduce((a, b) => (a < b ? a : b))","dates.reduce((a, b) => (a > b ? a : b))"),
("insights","net worth ignores an overdrawn bank","Math.max(0, -s.bank);\n  return { own","0;\n  return { own"),
("insights","net worth counts a negative bank as owned","const own = Math.max(0, s.bank) +","const own = s.bank +"),
("insights","month breakdown forgets the bills","(n, b) => n + billOccurrences(b, from, to).filter((o) => o.paid && o.date <= today).length * b.amount, 0);\n  return { categories","(n, b) => n + 0, 0);\n  return { categories"),
("reducer","extra debt payment not capped at the balance","const pay = Math.min(a.amount, Math.max(0, d.balance));","const pay = a.amount;"),
("reducer","extra debt payment leaves the bank alone","bank: s.bank - pay, debts:","bank: s.bank, debts:"),
("reducer","debt payment can be negative","if (!d || a.amount <= 0) return s;\n      const pay","if (!d) return s;\n      const pay"),
("reducer","debt nudge can go below zero","perPayday: Math.max(0, d.perPayday + a.delta) } : d)) };\n    case \"payDebt\"","perPayday: d.perPayday + a.delta } : d)) };\n    case \"payDebt\""),
("reducer","duplicate debt ids accepted","s.debts.some((d) => d.id === a.debt.id) ? s : { ...s, debts","false ? s : { ...s, debts"),
("backup","size limit removed","if (text.length > MAX_BACKUP_BYTES)","if (false)"),
("backup","backup is not validated","if (!isPlannerState(candidate)) return","if (false) return"),
("backup","wrapped backups not unwrapped","const candidate = j && typeof j === \"object\" && \"state\" in j ? (j as { state: unknown }).state : j;","const candidate = j;"),
("csv","no byte-order mark","return CSV_BOM + [head","return [head"),
("reducer","paying a bill adds to the bank","bank: s.bank + (a.paid ? -b.amount : b.amount),","bank: s.bank + (a.paid ? b.amount : -b.amount),"),
("reducer","transaction does not touch the bank","bank: s.bank - t.homeMinor };\n    }\n    case \"removeTransaction\"","bank: s.bank };\n    }\n    case \"removeTransaction\""),
("reducer","removing a transaction does not refund","bank: s.bank + t.homeMinor }","bank: s.bank }"),
("reducer","goal contribution not capped","const add = Math.min(a.amount, Math.max(0, g.target - g.saved));","const add = a.amount;"),
("reducer","deleting a goal loses its savings","bank: s.bank + g.saved, goals:","bank: s.bank, goals:"),
("reducer","budget move not capped at what the source has","const amt = Math.min(a.amount, from.limit);","const amt = a.amount;"),
("reducer","nudge can go negative","limit: Math.max(0, b.limit + a.delta)","limit: b.limit + a.delta"),
("reducer","home switch forgets the bank","bank: cv(s.bank),","bank: s.bank,"),
("reducer","home switch keeps stale transaction values","homeMinor: convertMinor(t.amount.minor, t.amount.currency, a.currency, a.rates)","homeMinor: t.homeMinor"),
("reducer","duplicate goal ids accepted","s.goals.some((g) => g.id === a.goal.id) ? s :","false ? s :"),
("planner2","rollover forgets income","bank += s.pay.income;","bank += 0;"),
("planner2","rollover overpays goals","const c = Math.min(g.perPayday, Math.max(0, g.target - g.saved));","const c = g.perPayday;"),
("planner2","rollover skips interest","const interest = Math.round((d.balance * d.apr) / 100 / ppy);","const interest = 0;"),
("planner2","overdue bills ignored","billsBetween(s.bills, periodStart(s.pay, today), addDays(payday, -1)).filter((o) => !o.paid);","billsBetween(s.bills, today, addDays(payday, -1)).filter((o) => !o.paid);"),
("quick","negative sign ignored","negative: rest[(m.index ?? 0) - 1] === \"-\",","negative: false,"),
("quick","future dates allowed","if (date && date > ctx.today) return","if (false) return"),
("quick","weekday: same day counts as today","|| 7; // \"friday\" said on a friday means last friday","|| 0;"),
("validate","amount cap removed","v > 0 && v <= MAX_MAJOR ? v : null","v > 0 ? v : null"),
("validate","zero accepted","v > 0 && v <= MAX_MAJOR","v >= 0 && v <= MAX_MAJOR"),
("validate","impossible dates accepted","return !Number.isNaN(d.getTime()) && toISO(d) === s;","return !Number.isNaN(d.getTime());"),
("storage","corrupt state accepted","return j && j.v === VERSION && isPlannerState(j.state) ? j.state : null;","return j && j.v === VERSION ? (j.state as PlannerState) : null;"),
("storage","fractional money accepted","Number.isInteger(n) && Math.abs(n) < 1e14","typeof n === \"number\" && Math.abs(n) < 1e14"),
("rates","transaction home value not locked (uses 1:1)","homeMinor: convertMinor(t.amount.minor, t.amount.currency, home, rates)","homeMinor: t.amount.minor"),
("reminders","day window not capped at 14","Math.min(MAX_DAYS_BEFORE, Math.max(0, Math.floor(daysBefore)))","Math.max(0, Math.floor(daysBefore))"),
("reminders","negative day window not floored at 0","Math.min(MAX_DAYS_BEFORE, Math.max(0, Math.floor(daysBefore)))","Math.min(MAX_DAYS_BEFORE, Math.floor(daysBefore))"),
("reminders","NaN window treated as the maximum","Math.floor(daysBefore))) : 0;","Math.floor(daysBefore))) : MAX_DAYS_BEFORE;"),
("reminders","paid bills still reminded",".filter((o) => !o.paid)\n    .map((o) => {","\n    .map((o) => {"),
("reminders","due today counted as overdue","daysAway < 0 ? \"overdue\"","daysAway <= 0 ? \"overdue\""),
("reminders","today kind is tomorrow","daysAway === 0 ? \"today\"","daysAway === 1 ? \"today\""),
("reminders","overdue look-back ignored","billsBetween(s.bills, periodStart(s.pay, today), addDays(today, ahead))","billsBetween(s.bills, today, addDays(today, ahead))"),
("reminders","same urgency announced again","RANK[r.kind] > RANK[seen]","RANK[r.kind] >= RANK[seen]"),
("reminders","urgency compared backwards","RANK[r.kind] > RANK[seen]","RANK[r.kind] < RANK[seen]"),
("reminders","old entries kept forever","daysBetween(date, today) <= 60","daysBetween(date, today) <= 99999"),
("reminders","entries dropped after 6 days","daysBetween(date, today) <= 60","daysBetween(date, today) <= 6"),
("reminders","tomorrow wording on the wrong day","r.daysAway === 1 ? `${r.name} is due tomorrow`","r.daysAway === 2 ? `${r.name} is due tomorrow`"),
("reminders","yesterday wording on the wrong day","r.daysAway === -1 ? `${r.name} was due yesterday`","r.daysAway === -2 ? `${r.name} was due yesterday`"),
("prefs","stored day count not capped","o.daysBefore <= MAX_DAYS_BEFORE","o.daysBefore <= 99"),
("prefs","stored day count may be fractional","Number.isInteger(o.daysBefore) && ",""),
("prefs","reminders default off when unreadable","enabled: typeof o.enabled === \"boolean\" ? o.enabled : DEFAULT_PREFS.enabled","enabled: typeof o.enabled === \"boolean\" ? o.enabled : false"),
("prefs","stored note keys not length limited","&& k.length <= 200","&& true"),
]
path={'reminders':'src/lib/engine/reminders.ts','prefs':'src/lib/store/reminderPrefs.ts','reducer':'src/lib/store/reducer.ts','planner2':'src/lib/engine/planner.ts','quick':'src/lib/engine/quickAdd.ts','validate':'src/lib/engine/validate.ts','storage':'src/lib/store/storage.ts','csv':'src/lib/engine/csv.ts','insights':'src/lib/engine/insights.ts','backup':'src/lib/store/backup.ts','planner':'src/lib/engine/planner.ts','dates':'src/lib/engine/dates.ts','money':'src/lib/currency/money.ts','rates':'src/lib/currency/rates.ts'}
# fix placeholder mutation 2 (bills due on payday counted)
M[1]=("planner","bills due ON payday counted","periodStart(s.pay, today), addDays(payday, -1)).filter","periodStart(s.pay, today), payday).filter")
# crash recovery: if an earlier run was killed mid-way, .src_backup still holds the pristine source. Restore it first.
if os.path.isdir(root+'/.src_backup'):
  print('found a backup from an interrupted run: restoring it before starting')
  shutil.copytree(root+'/.src_backup',root+'/src',dirs_exist_ok=True); shutil.rmtree(root+'/.src_backup')
shutil.copytree(root+'/src',root+'/.src_backup',dirs_exist_ok=True)
survived=[]
try:
  for key,name,old,new in M:
    if ONLY and not any(o in name or o == key for o in ONLY): continue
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
