"""Private test feedback never touches the user's design memory."""
import importlib.util
import json
from pathlib import Path
import sqlite3
from tempfile import TemporaryDirectory

spec = importlib.util.spec_from_file_location("design_library", Path(__file__).resolve().parents[1]/"scripts/library.py")
lib = importlib.util.module_from_spec(spec)
spec.loader.exec_module(lib)
catalog = json.loads(lib.CATALOG.read_text(encoding="utf8"))
assert all(r["check"] and r["features"] for r in catalog)
assert {r["category"] for r in lib.search(catalog,"лаунчер")} == {"scene","layout","type"}
assert lib.search(catalog,"неизвестно") == []
with TemporaryDirectory() as tmp:
    root = Path(tmp)/"private"
    row = dict(id="one", project="demo", status="approved", category="scene", scope="hero",
               date="unknown", rule="calm", reason="visible", source="first", example="waves",
               exceptions="none", features=dict(color="blue", size="24px", shape="wave"))
    def fail(r, **kwargs):
        try:
            lib.save(root,r,**kwargs)
        except (ValueError,sqlite3.IntegrityError):
            return
        raise AssertionError("accepted invalid write")
    fail(row)
    fail(dict(row, reason=""), consent=True)
    assert not root.exists()
    lib.save(root,row,True)
    assert lib.read(root,"other")==[] and lib.read(root,"demo","type")==[]
    assert not lib.trends(lib.read(root,"demo"))
    lib.save(root,dict(row,id="two",source="second"),True)
    assert lib.trends(lib.read(root,"demo"))[0]["counts"]=={"approved":2}
    fail(dict(row,id="two"),consent=True,replaces="one")
    fail(dict(row,id="bad",project="other"),consent=True,replaces="one")
    assert len(lib.read(root,"demo"))==2
    lib.save(root,dict(row,id="three",status="rejected"),True,"one")
    active=lib.read(root,"demo")
    assert len(active)==2 and len(lib.read(root,"demo",history=True))==3
    assert lib.trends(active)[0]["action"]=="resolve conflict"
    result=lib.search(active,"",{"color":"blue","size":"21px"})[0]
    assert result["same"]==["color"] and result["different"]=={"size":["24px","21px"]} and result["unknown"]==["shape"]
    lib.save(root,dict(row,id="global",project="*"),True)
    assert len(lib.read(root,"other"))==1
print("PASS library: consent, search, scope, conflicts, revisions, rollback, comparison,",len(catalog),"catalog entries")
