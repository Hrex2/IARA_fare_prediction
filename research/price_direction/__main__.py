"""Build traceable examples and report readiness without touching the application."""
import argparse
import json
from pathlib import Path

from . import dataset, fixtures
from .evaluation import evaluate


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    mode=parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--fixture",action="store_true",help="Generated synthetic workflow exercise")
    mode.add_argument("--db",type=Path,help="Existing, read-only Phase 1 snapshot")
    parser.add_argument("--permissions",type=Path)
    parser.add_argument("--rows",type=Path,help="Write eligible and missing examples as JSONL")
    args=parser.parse_args()
    if args.rows and any(args.rows.resolve() == path.resolve()
                         for path in (args.db, args.permissions) if path):
        parser.error('Output rows must use a different path from the inputs')
    if args.fixture:
        if args.permissions:
            parser.error("Fixture runs do not take a production permission manifest")
        quotes=fixtures.observations()
        audit={"synthetic":dataset.inventory(quotes)}
    else:
        try:
            all_quotes=dataset.load_db(args.db)
        except Exception as error:
            parser.exit(2,f"Observation database not inspected: {error}\n")
        sources=dataset.approved_sources(args.db,args.permissions)
        audit={"database_status":"inspected","approved_production_sources":sorted(sources)}
        for is_fixture,name in ((True,"fixture"),(False,"production")):
            group=[q for q in all_quotes if q.fixture==is_fixture]
            audit[name]=dataset.inventory(group)
            if is_fixture:
                fixture_rows = dataset.build(group)
                audit[name]["labeled_pairs_by_horizon"]={h:sum(r["label"] is not None for r in fixture_rows
                                                               if r["horizon"]==h) for h in dataset.HORIZONS}
        quotes=[q for q in all_quotes if not q.fixture and q.source in sources]
        audit["permitted_production"]=dataset.inventory(quotes)
    rows=dataset.build(quotes)
    report=evaluate(rows,fixture=args.fixture)
    report["audit"]=audit
    if args.rows:
        args.rows.write_text("".join(json.dumps(r,sort_keys=True)+"\n" for r in rows),encoding="utf-8")
    print(json.dumps(report,indent=2))


if __name__=="__main__":
    main()
