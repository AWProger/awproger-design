"""Acceptance checks on synthetic briefs, local resources and score decisions."""
from pathlib import Path
import re,sys
base=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(base/'scripts'))
from route import route
from score import score,WEIGHTS

cases=[
("Редизайн игровой посадочной страницы с сохранением запуска","REDESIGN"),
("Спроектируй магазин цифровых товаров","DESIGN ECOMMERCE"),
("Создай административную панель","DESIGN DASHBOARD"),
("Адаптируй таблицу для телефона","MOBILE DASHBOARD"),
("Оптимизируй сайт с тяжёлыми анимациями","PERFORMANCE MOTION"),
("Разбери референс интерфейса по кадрам","REFERENCE"),
("Создай самостоятельный компонент выбора цвета","COMPONENT"),
("Исправь шаблонный дизайн страницы","POLISH"),
("Аудит сайта без изменений","AUDIT"),
("Исправь только одну кнопку","POLISH"),
("Спроектируй экран каталога, данных о товарах пока нет","DESIGN"),
("Редизайн кабинета с сохранением фильтров","REDESIGN DASHBOARD"),
("Проверь вёрстку с длинными русскими подписями","VISUAL-QA"),
("Аудит анимации сайта, сделай ярче, но ничего не меняй","AUDIT MOTION"),
("Полный цикл сайта, фирменный стиль и мобильный магазин","FULL-CYCLE DESIGN BRAND MOBILE ECOMMERCE VISUAL-QA")]
for i,(q,expected) in enumerate(cases,1):
    result=route(q)
    assert set(expected.split())<=set(result['modes']), (i,result)
    assert all((base/m).is_file() for m in result['modules'])
    if i in (6,9,14):assert result['read_only']
    if i==10:assert set(result['modules'])=={'references/controls.md','references/craft-review.md'}
    print(i,*result['modes'])
assert not route('Оптимизируй индексы базы данных')['modes']
assert route('Только проверь сайт без изменений')['read_only']
rows=[[w,'sample'] for w in WEIGHTS]
def calc(b=None):return score(dict(rows=rows,blockers=b or []))['status']
assert sum(WEIGHTS)==100 and calc()=='eligible' and calc(['lost data'])=='blocked'
rows[0][0]=0
assert calc()=='eligible'
rows[1][0]=0
assert calc()=='improve'
rows[1][0]=None
assert calc()=='incomplete'
rows[1][1]=''
try:calc()
except ValueError:pass
else:raise AssertionError('Empty evidence accepted')
links=0
for file in base.rglob('*'):
    if not file.is_file():continue
    t=file.read_text(encoding='utf-8-sig')
    if file.suffix in ('.md','.html'):assert not re.search(r'[\u2012-\u2015]',t), file
    targets=re.findall(r'\]\(([^)]+)\)',t) if file.suffix=='.md' else re.findall(r'(?:src|href)="([^"]+)"',t) if file.suffix=='.html' else []
    for target in targets:
        if target.startswith(('http:','https:','data:','#')):continue
        p=(file.parent/target.split('#')[0]).resolve()
        assert p.is_relative_to(base) and p.is_file(),(file,target)
        links+=1
print('OK routes, score thresholds, local links:',links)
