"""Offline review journal and scoped rule checks. All data stays local."""
import argparse, json, sqlite3, sys
from pathlib import Path

def check_rules(rows):
    seen, errors = {}, []
    for r in rows:
        key = tuple(str(r[k]).strip().casefold() for k in ('scope','target','state','property'))
        if not all(key) or not str(r['value']).strip():
            raise ValueError('Empty rule field')
        value = str(r['value']).strip().casefold()
        for old, prior in seen.items():
            if all(a==b or '*' in (a,b) for a,b in zip(old,key)):
                if old==key and prior==value:
                    errors.append(['duplicate',key])
                elif prior!=value:
                    errors.append(['conflict',old,key])
        seen[key]=value
    return errors

def run(db,action,r):
    db.execute("CREATE TABLE IF NOT EXISTS issues(id TEXT PRIMARY KEY, detail TEXT, evidence TEXT)")
    if action=='open':
        return [json.loads(row[0]) for row in db.execute('SELECT detail FROM issues WHERE evidence IS NULL ORDER BY id')]
    for k in ('id','steps','expected','targets'):
        if not r.get(k): raise ValueError('Missing '+k)
    if not isinstance(r['targets'],list) or not all(isinstance(t,str) and t.strip() for t in r['targets']):
        raise ValueError('List every affected view')
    data=json.dumps(r,ensure_ascii=False)
    if action=='add':
        if r.get('kind') not in ('fact','opinion') or not r.get('observed'):
            raise ValueError('Classify and describe the finding')
        db.execute('INSERT INTO issues VALUES (?,?,NULL)',(r['id'],data))
    elif action=='verify':
        row=db.execute('SELECT detail FROM issues WHERE id=? AND evidence IS NULL',(r['id'],)).fetchone()
        if not row: raise ValueError('Unknown or closed finding')
        before=json.loads(row[0])
        if any(before[k]!=r[k] for k in ('steps','expected','targets')):
            raise ValueError('Repeat original scenario')
        for target in before['targets']:
            result=r['results'][target]
            if result.get('pass') is not True or not result.get('proof','').strip() or result.get('actual')!=before['expected']:
                raise ValueError('Incomplete retest: '+target)
        db.execute('UPDATE issues SET evidence=? WHERE id=?',(data,r['id']))
    else: raise ValueError(action)
    return run(db,'open',{})

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('action',choices=['rules','open','add','verify'])
    p.add_argument('--db',type=Path)
    a=p.parse_args()
    try:
        data={} if a.action=='open' else json.load(sys.stdin)
        if a.action=='rules':
            result=check_rules(data)
        else:
            if not a.db: p.error('Choose an external --db file')
            path=a.db.resolve()
            if Path(__file__).resolve().parents[1] in path.parents or any((d/'.git').exists() for d in path.parents):
                p.error('Keep the journal outside Git and the skill')
            with sqlite3.connect(path) as db: result=run(db,a.action,data)
        print(json.dumps(result,ensure_ascii=False,indent=2))
        if a.action=='rules' and result: sys.exit(1)
    except (ValueError,TypeError,KeyError,AttributeError,sqlite3.Error,OSError) as exc:
        sys.exit('Review: '+str(exc))
