"""After independent scoring: python -B tests/series.py TRIAL_FOLDER."""
import json,statistics,sys
from pathlib import Path

def summarize(folder):
    def read(name):
        return json.loads((folder/name).read_text(encoding="utf-8-sig"))
    scores,report,key=map(read,['verdict.json','report.json','key.json'])
    n=len(key['hashes'])
    if not all(isinstance(h,str) and len(h)==64 and all(c in '0123456789abcdef' for c in h) for h in key['hashes']):
        raise ValueError('Invalid SHA-256')
    groups=key.get('groups',2)
    if type(groups) is not int or groups not in (2,3) or n<3*groups or n>18 or n%groups or len(set(key['hashes']))!=n or report.get('unique')!=n:
        raise ValueError('Supply two or three equal groups of at least three distinct generations')
    labels={chr(65+i) for i in range(n)}
    results={}
    for case in ('catalog','orders','form'):
        mapping=key['keys'][case]
        if set(scores[case])!=labels or set(mapping)!=labels or sorted(mapping.values())!=list(range(1,n+1)):
            raise ValueError('Incomplete label set: '+case)
        for label,row in scores[case].items():
            if not isinstance(row,list) or len(row)!=5 or not all(type(v) is int and 0<=v<=5 for v in row):
                raise ValueError('Expected five integer scores from 0 to 5')
            i=mapping[label]
            names=['baseline','candidate'] if groups==2 else ['baseline','previous','candidate']
            group=names[(i-1)//(n//groups)]
            result=results.setdefault(group,{}).setdefault(i,{'score':0,'cases':{}})
            total=sum(row)
            result['score']+=total
            result['cases'][case]={'label':label,'score':total}
    def summary(runs):
        values=[r['score'] for r in runs.values()]
        return dict(runs=runs,median=statistics.median(values),low=min(values),high=max(values),
                    means={c:round(statistics.mean(r['cases'][c]['score'] for r in runs.values()),2)
                           for c in ('catalog','orders','form')})
    return {group:summary(runs) for group,runs in results.items()}

if __name__=='__main__':
    print(json.dumps(summarize(Path(sys.argv[1])),indent=2))
