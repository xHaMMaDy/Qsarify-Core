# B2_csv_export_and_browser_aggregation: the export must preserve chemistry, and the browser must say how it aggregates

## Why this task exists

Four independent referees reviewed the Journal of Cheminformatics manuscript on 3 December 2026. Read `Paper/Journal Submissions/Journal of Cheminformatics/2026-12-01_Software_Article_v4/reviews/synthesis/2026-12-03_round1_synthesis.md`, findings 4 and 5, and the detail in `reviews/reviewer-2_software-usability/` (read-only), before you start.

1. **The CSV export corrupts data.** `downloadCSV` in `frontend/app/DataCollection/page.tsx` escapes each field as a JSON string instead of using CSV quoting rules. The referee's offline round trip through a standard CSV reader found:
   - a stereochemical SMILES containing one backslash came back with two;
   - a three-field row whose assay description contained a comma inside quotes parsed into four fields.
   2,020 rows of the archived pooled input contain a backslash. The platform's own next step (ModelBench) consumes CSV, so this can change a molecule's identity between two steps of the advertised workflow.
2. **The browser's aggregation is undocumented and differs from the backend's.** `getUniqueCompounds` keeps the **minimum** numeric value per `molecule_chembl_id`, while the benchmark takes the median per target and curated SMILES. 170 of 31,634 groups flip between active and inactive depending on which rule applies. The user is never told which they are looking at or saving.
3. **The transformed endpoint is mislabelled.** The collection endpoint accepts activity types other than IC50, while the transformed column and the chart are called `pIC50`.

Task B1 settles the backend and benchmark policy. Do not re-litigate it here: read its brief (`revision_app/briefs/B1_activity_qualifiers_and_aggregation.md`) and follow the policy it defines. If B1's report already exists, follow the policy as implemented there.

## What to do

1. **Write CSV properly.** Replace the JSON-escaping serializer with correct CSV quoting: wrap a field in double quotes when it contains a comma, a double quote, a newline or a leading or trailing space, and escape an embedded double quote by doubling it. Leave backslashes untouched. Use a well-tested serializer rather than hand-rolling one, if a dependency is already available; otherwise write one small function with tests.
2. **Add an export round-trip test** that parses the exported text with a standard CSV reader and compares field contents exactly. Cover: a stereochemical SMILES with one and with two backslashes, a quoted assay description containing a comma, a field containing a double quote, an empty field, a field with a newline, and a unicode field. Assert that the parsed SMILES string is byte-identical to the input.
3. **Make the aggregation visible and consistent.**
   - Show the user which rule produced the table they see, in the interface itself, not only in a tooltip.
   - Use the rule B1 defines for anything that is saved, submitted to a study, or exported. If the display keeps a different convenience view, label it as such and never let it be the thing that gets saved.
   - Carry the activity qualifier into the table and the export, so a censored measurement is visible as censored.
   - Offer the user the underlying measurements for a compound with more than one, or at minimum say how many were collapsed.
4. **Label the endpoint correctly.** Where the collected activity type is not IC50, do not call the transformed column or the chart `pIC50`. Derive the label from the data.
5. **Checks.** From `frontend/`: `pnpm build`, and `pnpm lint` if it exists. Run the new tests. Do not submit anything to the live site.

## Constraints

- Edit only: `frontend/app/DataCollection/`, `frontend/lib/`, `frontend/components/`, the frontend test files for the above, and your report.
- Do not touch `backend/` (task B1 holds it).
- Do not change the visual design beyond what these points require.
- Do not call production or staging endpoints, and create no account.

## Report

The usual contract sections, with these in particular:

- the round-trip test output, showing the before and after for the backslash case;
- exactly which values the interface now saves versus displays;
- **Manuscript impact**: the sentences in `manuscript/02_implementation_methods.md` and `03_results.md` that describe dataset assembly, the export, or the pIC50 transform, quoted, with proposed replacement wording.
