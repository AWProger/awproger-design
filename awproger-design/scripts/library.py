"""Local design examples, explicit feedback and scoped comparisons. Python 3.10+."""
import argparse
from contextlib import closing
import json
import os
from pathlib import Path
import re
import sqlite3
import sys

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "catalog" / "design.json"
FIELDS = {"id", "source", "date", "project", "category", "scope", "reason", "status",
          "example", "exceptions", "features", "rule"}
STATES = {"approved", "rejected"}


def tokens(s):
    return set(re.findall(r"[\w#]+", s.casefold().replace("ё", "е")))


def validate(row):
    if not isinstance(row, dict) or set(row) != FIELDS:
        raise ValueError("Expected keys: " + ", ".join(sorted(FIELDS)))
    for name in FIELDS - {"features"}:
        if not isinstance(row[name], str) or not row[name].strip():
            raise ValueError(name)
    if row["status"] not in STATES or not re.fullmatch(r"[\w.-]+", row["id"]):
        raise ValueError("Invalid status or id")
    features = row["features"]
    if not isinstance(features, dict) or not features or not all(
            k.strip() and isinstance(v, str) and v.strip() for k, v in features.items()):
        raise ValueError("Use visual feature names and nonempty string values")
    return row


def memory_root():
    path = (Path.home() / ".awproger-design-memory").resolve()
    if ROOT in (path, *path.parents) or any((p / ".git").exists() for p in (path, *path.parents)):
        raise ValueError("Keep memory outside Git and the skill")
    return path


def save(path, row, consent=False, replaces=None):
    if not consent:
        raise ValueError("Explicit owner consent required")
    validate(row)
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    with closing(sqlite3.connect(path / "examples.sqlite3")) as db, db:
        db.execute("CREATE TABLE IF NOT EXISTS examples(id TEXT PRIMARY KEY, body TEXT, replaced_by TEXT)")
        if replaces:
            old = db.execute("SELECT body FROM examples WHERE id=? AND replaced_by IS NULL", (replaces,)).fetchone()
            if not old or any(json.loads(old[0])[k] != row[k] for k in ("project", "category", "scope", "rule")):
                raise ValueError("Unknown, retired or differently scoped example")
            if db.execute("UPDATE examples SET replaced_by=? WHERE id=? AND replaced_by IS NULL",
                          (row["id"], replaces)).rowcount != 1:
                raise ValueError("Concurrent revision")
        db.execute("INSERT INTO examples VALUES(?,?,NULL)", (row["id"], json.dumps(row)))
    return {"saved": row["id"], "replaces": replaces}


def read(path, project, category=None, history=False):
    dbfile = path / "examples.sqlite3"
    if not dbfile.is_file():
        return []
    rows = []
    with closing(sqlite3.connect(dbfile.as_uri() + "?mode=ro", uri=True)) as db:
        for body, newer in db.execute("SELECT body,replaced_by FROM examples ORDER BY rowid DESC"):
            row = json.loads(body)
            if newer and not history:
                continue
            if row["project"] in {"*", project} and (not category or row["category"] == category):
                rows.append(dict(row, replaced_by=newer))
    return rows


def trends(rows):
    groups = {}
    for r in rows:
        if r.get("replaced_by"):
            continue
        key = tuple(r[k] for k in ("project", "category", "scope", "rule"))
        groups.setdefault(key, {}).setdefault(r["status"], set()).add(r["source"])
    return [dict(project=p, category=c, scope=s, rule=k, counts={a:len(b) for a,b in states.items()},
                 action="resolve conflict" if len(states)>1 else "ask owner before promotion")
            for (p,c,s,k),states in groups.items() if len(states)>1 or len(next(iter(states.values())))>=2]


def search(rows, query, features=None):
    terms = tokens(query)
    hits = []
    for r in rows:
        words = tokens(" ".join(str(v) for v in r.values()))
        matches = sorted(terms & words)
        target = r["features"]
        same, different, unknown = [], {}, []
        if features is not None:
            for name, wanted in target.items():
                if name not in features:
                    unknown.append(name)
                elif str(features[name]).casefold() == wanted.casefold():
                    same.append(name)
                else:
                    different[name] = [wanted, features[name]]
        if (terms or features) and not (matches or same or different):
            continue
        rank = len(matches) / max(len(terms),1) + 2*len(same)/len(target)
        hit = dict(r, matches=matches, relevance=round(rank,3))
        if features is not None:
            hit.update(same=same, different=different, unknown=unknown)
        hits.append(hit)
    return sorted(hits, key=lambda r: -r["relevance"])


def main():
    sys.stdin.reconfigure(encoding='utf-8-sig')
    sys.stdout.reconfigure(encoding='utf-8')
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("action", choices=["search", "compare", "save", "history", "trends"])
    cli.add_argument("query", nargs="?", default="")
    cli.add_argument("--project", default="*")
    cli.add_argument("--category")
    cli.add_argument("--consent", action="store_true")
    cli.add_argument("--replaces")
    args = cli.parse_args()
    path = memory_root()
    if args.action == "save":
        if not args.consent:
            cli.error("Explicit owner consent required")
        return save(path, json.load(sys.stdin), args.consent, args.replaces)
    rows = read(path, args.project, args.category, args.action == "history")
    if args.action == "history":
        return rows
    if args.action == "trends":
        return trends(rows)
    if args.action == "compare":
        features = json.load(sys.stdin)
        if not isinstance(features,dict) or not features:
            raise ValueError("Expected a nonempty feature object")
        return search(rows, args.query, features)
    catalog = json.loads(CATALOG.read_text(encoding="utf-8"))
    return {"feedback": search(rows, args.query),
            "catalog": search([r for r in catalog if not args.category or r["category"] == args.category], args.query)}


if __name__ == "__main__":
    try:
        print(json.dumps(main(), ensure_ascii=False, indent=2))
    except (ValueError, OSError, sqlite3.Error) as exc:
        sys.exit(str(exc))
