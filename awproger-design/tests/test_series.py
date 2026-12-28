import json
from tempfile import TemporaryDirectory
from pathlib import Path
from unittest import TestCase, main
from series import summarize, label_for

class SeriesTest(TestCase):
    def test_groups(self):
        for groups,size in [(2,3),(3,5),(4,10)]:
            n=groups*size
            cases=['catalog','orders','form']
            keys={c:{label_for(i):(i+j)%n+1 for i in range(n)} for j,c in enumerate(cases)}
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
                self.assertEqual(result['baseline']['weakScreens'],3*size)
                if groups==4:
                    self.assertEqual(label_for(39),'AN')
                    self.assertEqual(result['candidate']['weakScreens'],0)
                    self.assertEqual(result['candidate']['bottom20'],60)
                    for case in cases:
                        for label,r in keys[case].items():
                            if r==40:scores[case][label]=[5,5,5,5,2] if case=='orders' else [3,3,4,4,4]
                            if r==39:scores[case][label]=[1,1,1,1,1]
                    updated=run()['candidate']
                    self.assertEqual(updated['bottom20'],36.5)
                    self.assertEqual(updated['worst'],[39])
                    self.assertEqual(updated['weakRuns'],2)
                    self.assertEqual(updated['weakScreens'],6)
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
