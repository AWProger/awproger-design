"""Optional offline hint: python route.py "request". No file changes or LLM calls."""
import re, sys, json
RULES = {
 'COMPACT':('сделай компактнее|уплотни интерфейс|плотность интерфейса|крупные кнопки','layout adaptive density'),
 'ORIGINAL':('убери признаки ии|против шаблонов','inspect direction'),
 'PREMIUM':('визуально дороже|усиль характер','direction craft-review'),
 'CRITIQUE':('дизайнерскую критику|критика дизайна','inspect review craft-review'),
 'COMPARE':('сравни с нашими|сравни с эталоном','library review'),
 'MOTION-REVIEW':('разбери движение|проверь плавность','motion-performance'),

 'AUDIT':('аудит|без (?:внесения )?(?:изменений|правок)|не меня[йт]|только (?:проверь|анализ)|audit','visual-qa'),
 'REFERENCE':('референ|разбери (?:скрин|сайт|видео)|reference','screenshots'),
 'REDESIGN':('редизайн|переработ|redesign','acceptance direction'),
 'PERFORMANCE':('тормоз|задержк|производительност|оптимиз|performance','visual-qa motion-performance'),
 'MOTION':('оживи весь|анимац|параллакс|частиц|motion','motion-performance'),
 'MOBILE':('телефон|мобил|адапт|mobile','adaptive'),
 'DASHBOARD':('панел[ьи] (?:админ|управления)|админ|таблиц|кабинет|dashboard','workflows'),
 'ECOMMERCE':('магазин|покупк|тариф|покупка товара|карточк.{0,4} товара|ecommerce','journey'),
 'COMPONENT':('компонент|тумблер|виджет|component','components controls'),
 'BRAND':('бренд|фирменн|арт-дирек|brand','direction'),
 'VISUAL-QA':('визуальн.*провер|проверь (?:вёрстку|верстку)|visual-qa','acceptance visual-qa'),
 'FULL-CYCLE':('полный цикл|от идеи до|full-cycle',''),
 'POLISH':('исправ|правк|шаблонн|полиров|доведи|polish','craft-review'),
 'DESIGN':('спроект|созда[йт]|создание|новый экран|(?<![а-яa-z])дизайн|\\bdesign\\b','layout journey')
}
def route(text):
    t=text.lower()
    if not any(re.search(RULES[k][0],t) for k in ('COMPACT','ORIGINAL','PREMIUM','CRITIQUE','COMPARE','MOTION-REVIEW')) and not re.search('страниц|экран|кноп|сайт|лендинг|вёрст|верст|ui\\b|интерфейс|дизайн|референ|шрифт|приложен|заголов|подпис|график|экран|цвет|икон|текст|макет|палитр|каталог|ссылк|скрин|логотип|меню|обложк|карточк|форм[ауы]|стил|визуал|анимац|магазин|таблиц|админ|кабинет|тумблер|виджет|компонент|dashboard|website|landing|design|visual-qa|motion|ecommerce|mobile|full-cycle|brand|polish|frontend', t):
        return dict(modes=[],modules=[],read_only=True)
    modes=[k for k,(pattern,_) in RULES.items() if re.search(pattern,t)]
    if ('REDESIGN' in modes or 'POLISH' in modes) and 'DESIGN' in modes: modes.remove('DESIGN')
    if 'FULL-CYCLE' in modes:
        for key in ('REDESIGN' if 'REDESIGN' in modes else 'DESIGN','VISUAL-QA'):
            if key not in modes:modes.append(key)
    if 'кноп' in t and not modes:modes=['POLISH']
    if not modes:modes=['DESIGN']
    mods=set(m for k in modes for m in RULES[k][1].split())
    if set(modes) & {'REDESIGN','VISUAL-QA'}:mods.add('density')
    if set(modes) & {'REDESIGN','VISUAL-QA','COMPACT','DASHBOARD'} or re.search('звёздоч|звездоч|второстепенн|обязательн.*пол|форм[ауы]|недоступн.*кноп',t):mods.add('fit')
    if 'кноп' in t or 'ссылк' in t:mods.add('controls')
    return dict(modes=modes,modules=sorted('references/'+m+'.md' for m in mods),
                read_only=bool({'AUDIT','CRITIQUE','COMPARE','MOTION-REVIEW'} & set(modes)) or ('REFERENCE' in modes and not re.search('внедри|реализуй|добавь|переработай',t)))
if __name__=='__main__':print(json.dumps(route(' '.join(sys.argv[1:]))))
