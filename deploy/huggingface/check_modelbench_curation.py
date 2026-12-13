import argparse
from io import BytesIO
import requests
from openpyxl import Workbook

from release_space import REPOS, authenticated_api


def check(production=False):
    api = authenticated_api()
    info = api.space_info(REPOS["production" if production else "staging"], timeout=15)
    if info.runtime.stage != "RUNNING":
        raise RuntimeError("Release is not ready")
    origin = "https://qsarify.com" if production else info.host
    rows = "CCO CCN CCOC CCC OCC CCCl CCBr CCF CC[NH3+].[Cl-] CCOO".split()
    csv = "smiles,protein_id,bioactivity_class\n" + "".join(
        f"{smiles},A,{'Active' if i < 5 else 'Inactive'}\n" for i, smiles in enumerate(rows)
    )
    workbook = Workbook()
    sheet = workbook.active
    sheet.append(["smiles", "protein_id", "bioactivity_class"])
    sheet.append(["OCC", "A", "Active"])
    spreadsheet = BytesIO()
    workbook.save(spreadsheet)
    with requests.Session() as client:
        if not production:
            client.headers.update(api._build_hf_headers())

        def post(operation, expected=200, **kwargs):
            response = client.post(origin + "/api/training/" + operation, timeout=30,
                                   allow_redirects=False, **kwargs)
            if response.status_code != expected:
                raise RuntimeError(f"{operation} returned HTTP {response.status_code}")
            return response.json()

        options = {"use_fingerprints": {"enabled": True, "radius": 2, "nbits": 128}}
        try:
            post("upload", files=[
                ("files", ("synthetic.csv", csv.encode(), "text/csv")),
                ("files", ("equivalent.xlsx", spreadsheet.getvalue(),
                           "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")),
            ])
            summary = post("process-data", json=options)["summary"]
            audit = summary["activity_curation"]
            if (summary["processed_shape"] != [7, 128] or summary["original_distribution"] != {"0": 4, "1": 3}
                    or audit["input_rows"] != 11 or audit["duplicate_rows_collapsed"] != 2 or audit["conflicting_duplicate_groups"] != 1
                    or audit["conflicting_duplicate_rows"] != 2):
                raise RuntimeError("Unexpected reconciliation of equivalent SMILES")
            print("Eleven CSV and XLSX rows yielded seven feature rows, two merges and one excluded conflict.")
        finally:
            post("reset")
            if "Upload files first" not in post("process-data", 400, json=options)["error"]:
                raise RuntimeError("Anonymous session reset not confirmed")
            print("Temporary anonymous ModelBench session cleared.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--production", action="store_true")
    check(parser.parse_args().production)
