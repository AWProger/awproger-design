import json
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest import TestCase, main
from series import summarize

class SeriesTest(TestCase):
    def test_groups(self):
        for groups,size in [(2,3),(3,5)]:
            n=groups*size
            cases=['catalog','orders','form']
            keys={c:{chr(65+i):(i+j)%n+1 for i in range(n)} for j,c in enumerate(cases)}
            scores={c:{l:[(r-1)//size+1]*5 for l,r in m.items()} for c,m in keys.items()}
            key=dict(groups=groups,keys=keys,hashes=[f'{i:064x}' for i in range(n)])
            with TemporaryDirectory() as d:
                def run():
                    for name,obj in [('key',key),('report',dict(unique=n)),('verdict',scores)]:
                        (Path(d)/(name+'.json')).write_text(json.dumps(obj),encoding='utf8')
                    return summarize(Path(d))
                result=run()
                self.assertEqual(result['candidate']['median'],15*groups)
                self.assertEqual(result['baseline']['high'],15)
                if groups==3:
                    self.assertEqual(result['previous']['low'],30)
                original=key['hashes'][1]
                key['hashes'][1]=key['hashes'][0]
                self.assertRaises(ValueError,run)
                key['hashes'][1]=original
                scores['catalog']['A'][0]=6
                self.assertRaises(ValueError,run)
                del scores['catalog']['A']
                self.assertRaises(ValueError,run)

if __name__=='__main__':
    main()
