"""Build the public archive from reviewed files only. Python 3.10+."""
import hashlib, json, re, sys, zipfile
from pathlib import Path
root=Path(__file__).resolve().parent
def read_public(name, digest):
    f=(root/name).resolve()
    if not f.is_relative_to(root) or name!=f.relative_to(root).as_posix() or not (name=='INSTALL.txt' or name.startswith('awproger-design/')):
        raise ValueError(name)
    if '/projects/' in name and not name.endswith('/projects/index.md'): raise ValueError(name)
    if f.suffix not in '.md .json .txt .yaml .py .cjs .js .html .css .ps1'.split(): raise ValueError(name)
    text=f.read_text(encoding='utf-8-sig')
    if re.search(r'HandyHost|[A-Za-z]:[\\/](Users|codexWorkSpace)|(?:ghp_|github_pat_)[a-zA-Z0-9_]{20,}|PRIVATE KEY-----|публикацию экспериментов|127\.0\.0\.1:8787',text,re.I):
        raise ValueError('Private context: '+name)
    data=text.encode('utf8')
    if hashlib.sha256(data).hexdigest()!=digest: raise ValueError('Review required: '+name)
    return data

if __name__=='__main__':
    if len(sys.argv)!=3: raise SystemExit("Usage: python release.py OUTPUT.zip BLIND_REPORT.json")
    report=json.loads(Path(sys.argv[2]).read_text(encoding="utf-8-sig"))
    import runpy
    series=runpy.run_path(str(root/'awproger-design/tests/series.py'))
    summarize,label_for=series['summarize'],series['label_for']
    summary=summarize(Path(sys.argv[2]).resolve().parent)
    print('Series medians:',{k:r['median'] for k,r in summary.items()})
    rows=report['rows']
    labels={r['label'] for r in rows}
    expected={(case,label,width,theme) for case in ('catalog','orders','form') for label in labels
              for width in (320,390,768,1024,1440,1920) for theme in ('light','dark')}
    actual={(r['name'],r['label'],r['width'],r['theme']) for r in rows}
    if labels!={'source'}|{label_for(i) for i in range(report['unique'])} or actual!=expected or len(rows)!=len(expected):
        raise SystemExit('Missing blind comparison across three interfaces')
    if report['errors'] or any(r.get('flow') is not True for r in rows if r['width'] in (320,390,1440)):
        raise SystemExit('Resolve failed scenarios before release')
    out=Path(sys.argv[1]).resolve()
    if out.is_relative_to(root): raise ValueError('Use an external destination')
    files=json.loads((root/'public-files.json').read_text(encoding='utf8'))
    data={name:read_public(name,files[name]) for name in sorted(files)}
    if 'awproger-design/SKILL.md' not in data: raise ValueError('Missing skill')
    with zipfile.ZipFile(out,'x') as z:
        for name,value in data.items():
            z.writestr(zipfile.ZipInfo(name),value,compress_type=zipfile.ZIP_DEFLATED)
    print(len(data),hashlib.sha256(out.read_bytes()).hexdigest())
