"""Read the browser's UTF-8 export with the Python standard library."""

import csv
import io
import json
from pathlib import Path
import subprocess
import sys
import unittest


def export(rows, *, legacy=False):
    script = """
        import { readFileSync } from 'node:fs'
        import { collectionCsv } from './collectionCsv.ts'
        const { rows, legacy } = JSON.parse(readFileSync(0, 'utf8'))
        const headers = Object.keys(rows[0] ?? {})
        const oldCsv = () => [headers.join(','), ...rows.map(row =>
          headers.map(key => JSON.stringify(row[key], (_, v) => v === null ? '' : v)).join(',')
        )].join('\\n')
        process.stdout.write(legacy ? oldCsv() : collectionCsv(rows))
    """
    result = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        cwd=Path(__file__).parent, input=json.dumps({"rows": rows, "legacy": legacy}).encode(),
        capture_output=True, check=True,
    )
    return result.stdout.decode("utf-8")


def read_csv(text):
    return list(csv.reader(io.StringIO(text, newline="")))


class CollectionCsvTests(unittest.TestCase):
    def test_chemistry_and_assay_round_trip(self):
        rows = [
            {"smiles": r"F/C=C\Cl", "assay": 'Assay of "alpha, beta"', "note": ""},
            {"smiles": r"F\C=C\Cl", "assay": 'one "quote"', "note": "first\r\nsecond"},
            {"smiles": "CCO", "assay": " β ≤ 1 µM ", "note": "a\nb", "extra,field": "Ω"},
        ]
        old_first = read_csv(export(rows, legacy=True))[1]
        self.assertEqual(old_first[0], r"F/C=C\\Cl")
        self.assertEqual(len(old_first), 4)
        self.assertEqual(read_csv(export(rows[:1]))[1], list(rows[0].values()))
        text = export(rows)
        header, *parsed = read_csv(text)
        self.assertEqual(header, ["smiles", "assay", "note", "extra,field"])
        self.assertEqual(parsed, [[row.get(key, "") for key in header] for row in rows])
        for row, fields in zip(rows, parsed, strict=True):
            self.assertEqual(row["smiles"].encode("utf-8"), fields[0].encode("utf-8"))
        self.assertIn('" β ≤ 1 µM "', text)
        print(f"SMILES input {rows[0]['smiles']} | legacy {old_first[0]} | export {parsed[0][0]}")

    def test_headers_null_zero_false_and_cr(self):
        text = export([{'a"b': None, " edge": 0, "edge ": False, "other": "line\rbreak"}])
        self.assertEqual(text, '"a""b"," edge","edge ",other\r\n"",0,false,"line\rbreak"')
        self.assertEqual(read_csv(text)[1], ["", "0", "false", "line\rbreak"])
        self.assertEqual(export([]), "")

    def test_single_empty_cell_round_trip(self):
        text = export([{"note": ""}])
        self.assertEqual(text, 'note\r\n""')
        self.assertEqual(read_csv(text), [["note"], [""]])

    def test_collection_policy_to_download(self):
        page_dir = Path(__file__).resolve().parent
        backend = page_dir.parents[2] / "backend"
        source = (page_dir / "curate_collection.py").read_text(encoding="utf-8")
        samples = [
            ("CCO", "=", 10), ("OCC", "~", 30), ("CCO", "<", 50),
            ("CCN", ">", 50), ("CCC", "=", 5), ("CCC", ">", 50),
            ("CCCl", ">", 10), ("CCBr", "=", 0), ("CCF", "=", None),
        ]
        rows = [
            {"activity_id": i, "molecule_chembl_id": f"C{i}", "smiles": smiles, "standard_type": "Ki",
             "standard_units": "nM", "standard_value": value, "standard_relation": relation}
            for i, (smiles, relation, value) in enumerate(samples)
        ]
        result = subprocess.run(
            [sys.executable, "-B", "-X", "utf8", "-c", source], cwd=backend,
            input=json.dumps({"rows": rows, "target": "TEST1", "cutoff": 50}).encode(),
            capture_output=True, check=True,
        )
        script = """
            import { readFileSync } from 'node:fs'
            import { matchesChemblId, prepareCollection } from './collectionResult.ts'
            import { collectionCsv } from './collectionCsv.ts'
            const { data, summary } = JSON.parse(readFileSync(0, 'utf8'))
            const { records, transformed } = prepareCollection(data, summary, 'IC50')
            const matches = records.filter(row => matchesChemblId(row, 'c1')).map(row => row.molecule_chembl_id)
            console.log(JSON.stringify({ records, summary, transformed, matches, csv: collectionCsv(records) }))
        """
        projection = subprocess.run(
            ["node", "--input-type=module", "-e", script], cwd=page_dir, input=result.stdout,
            capture_output=True, check=True,
        )
        dataset = json.loads(projection.stdout)
        summary = dataset["summary"]
        self.assertEqual(summary["conflicting_duplicate_groups"], 1)
        self.assertEqual(summary["ambiguous_groups_dropped"], 1)
        self.assertEqual(summary["invalid_activity_rows"], 2)
        point, bound = dataset["records"]
        self.assertEqual(dataset["matches"], ["C0"])
        self.assertEqual((point["uniprot_id"], point["measurement_count"], point["standard_value"]), ("TEST1", 3, 20))
        self.assertEqual(point["bioactivity_class"], "Active")
        self.assertEqual(set(point["standard_relations"]), {"=", "~", "<"})
        self.assertEqual(dataset["transformed"], "pKi")
        self.assertAlmostEqual(point["pKi"], 7.698970004336019)
        self.assertEqual((bound["standard_relation"], bound["bioactivity_class"]), (">", "Inactive"))
        self.assertIsNone(bound["standard_value"])
        self.assertIsNone(bound["pKi"])
        downloaded = list(csv.DictReader(io.StringIO(dataset["csv"], newline="")))
        self.assertEqual(len(downloaded), 2)
        for record, fields in zip(dataset["records"], downloaded, strict=True):
            self.assertNotIn("pIC50", fields)
            self.assertEqual(fields["aggregation_policy"], summary["aggregation_policy"])
            self.assertEqual(fields["standard_relation"], record["standard_relation"] or "")
            self.assertEqual(json.loads(fields["activity_measurements"]), record["activity_measurements"])
            self.assertEqual(fields["smiles"].encode(), record["smiles"].encode())
        # A subsequent curation must still understand the CSV's nested provenance,
        # including the lower bound whose numeric aggregate cell is empty.
        reimported = subprocess.run(
            [sys.executable, "-B", "-X", "utf8", "-c", source], cwd=backend,
            input=json.dumps({"rows": downloaded, "target": "TEST1", "cutoff": 50}).encode(),
            capture_output=True, check=True,
        )
        for record, again in zip(dataset["records"], json.loads(reimported.stdout)["data"], strict=True):
            for field in ("smiles", "standard_value", "bioactivity_class", "activity_measurements"):
                self.assertEqual(again[field], record[field])


if __name__ == "__main__":
    unittest.main()
