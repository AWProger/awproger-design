from pathlib import Path
import sys,sqlite3,json
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from review import check_rules,run

rules=json.loads(Path(__file__).with_name('rules.json').read_text(encoding='utf8'))
assert not check_rules(rules)
assert check_rules(rules+[rules[0]])[0][0]=='duplicate'
assert check_rules(rules+[dict(rules[-1],scope='app',value='light')])[0][0]=='conflict'
db=sqlite3.connect(':memory:')
r=dict(id='focus',steps='tab',targets=['home','list'],observed='gone',expected='visible',kind='fact')
assert run(db,'add',r)==[r]
ok=dict(actual='visible',proof='test.trace',**{'pass':True})
proof=dict(home=ok,list=ok)
for patch in [dict(steps='click'),dict(results={'home':ok}),dict(results=dict(proof,list=dict(ok,proof=''))),dict(results=dict(proof,list=dict(ok,actual='gone')))]:
    try: run(db,'verify',{**r,'results':proof,**patch})
    except (ValueError,KeyError): pass
    else: raise AssertionError(patch)
    assert run(db,'open',{})==[r]
assert run(db,'verify',dict(r,results=proof))==[]
print('PASS journal, incomplete evidence, repeat, duplicate, conflict')
