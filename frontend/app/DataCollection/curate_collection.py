"""Convert one collected ChEMBL result to the shared B1 dataset format."""

import json
import sys

from services.activity_curation import curate_activity_records


def main():
    request = json.load(sys.stdin)
    rows = request["rows"]
    for row in rows:
        row["uniprot_id"] = request["target"]
    records, summary = curate_activity_records(rows, threshold_nm=float(request["cutoff"]))
    json.dump({"type": "result", "data": records, "summary": summary}, sys.stdout, allow_nan=False)


if __name__ == "__main__":
    main()
