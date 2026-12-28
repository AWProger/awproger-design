"""Compare routing on identical briefs. Only execute trusted skill versions."""
from pathlib import Path
import sys,json,subprocess
cases=[
 ('Сделай компактнее','COMPACT',False),
 ('Убери признаки ИИ-дизайна','ORIGINAL',False),
 ('Сделай визуально дороже','PREMIUM',False),
 ('Проведи дизайнерскую критику','CRITIQUE',True),
 ('Сравни с нашими лучшими работами','COMPARE',True),
 ('Разбери движение меню','MOTION-REVIEW',True),
 ('Оживи весь сайт','MOTION',False),
 ('Сделай компактнее, но ничего не меняй','AUDIT',True),
 ('Редизайн сайта с фильтрами','REDESIGN',False),
 ('Только анализ сайта','AUDIT',True),
 ('Аудит анимаций сайта','MOTION',True),
 ('Создай компонент выбора темы','COMPONENT',False),
 ('Спроектируй мобильный магазин','ECOMMERCE',False),
 ('Оптимизируй индексы базы данных',None,True)]
def bench(base):
    out=[]
    for q,mode,ro in cases:
        r=json.loads(subprocess.check_output([sys.executable,'-B',str(base/'scripts/route.py'),q]))
        out.append((mode in r['modes'] if mode else not r['modes']) and r['read_only']==ro and all((base/m).is_file() for m in r['modules']))
    return out
now=bench(Path(__file__).resolve().parents[1])
old=bench(Path(sys.argv[1])) if len(sys.argv)>1 else None
for i,(q,*_) in enumerate(cases):
    print(q,('PASS' if old[i] else 'FAIL') if old else '', '=>', 'PASS' if now[i] else 'FAIL')
print('routes',sum(now),'/',len(now),'previous',sum(old) if old else 'n/a')
if not all(now): sys.exit(1)
