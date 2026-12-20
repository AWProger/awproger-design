"""python score.py assessment.json"""
import json, sys
from pathlib import Path

WEIGHTS = (10,10,8,7,8,12,10,7,10,8,10)

def score(data):
    rows, blockers = data["rows"], data["blockers"]
    if len(rows) != len(WEIGHTS) or not isinstance(blockers,list):
        raise ValueError("Expected 11 rows and blockers list")
    points = checked = 0
    for weight, (value, evidence) in zip(WEIGHTS, rows):
        if not isinstance(evidence,str) or not evidence.strip():
            raise ValueError("Observation or reason required")
        if value is None:
            continue
        if type(value) not in (float,int) or value not in (0,weight/2,weight):
            raise ValueError("Use zero, half or full weight")
        points += value
        checked += weight
    status = "blocked" if blockers else "incomplete" if checked != 100 else "improve" if points < 90 else "eligible"
    return dict(points=points, checked=checked, status=status, blockers=blockers)

if __name__ == "__main__":
    print(json.dumps(score(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8-sig")))))
