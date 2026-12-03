# Data Collection regression results

The locked backend interpreter reported RDKit 2026.03.1. Run the following commands from `frontend/` after setting the interpreter as described in [the local setup](README.md).

```powershell
& $env:QSARIFY_COLLECTION_PYTHON -B app/DataCollection/test_collection_csv.py -v
node app/DataCollection/test_collection_stream.mjs
```

| Offline check | Observed result |
|---|---|
| Four CSV and curation tests | At 50 nM, nine Ki measurements yielded two groups. Case-insensitive search for C1 matched representative C0. The group retained three measurements. Its two point values, 10 nM and 30 nM, gave a 20 nM median and pKi of 7.69897. The inactive lower-bound group retained `>` and empty concentration and pKi cells. Both groups' measurement arrays survived CSV reimport. |
| Empty-field regression | Python's CSV reader recovered one header and one data row containing an empty string from `note\r\n""`. |
| Audit on the nine measurements | Two measurements had missing or invalid activity values. One group had conflicting labels and one group had only inconclusive bounds. The page separately reads the unsupported-qualifier, unusable-unit and missing-or-invalid-structure counts from the backend summary. |
| Five-measurement exclusion check | A missing activity value, unsupported qualifier, unusable unit and missing structure each contributed one to their respective counters. The fifth measurement produced one retained group. |
| Three HTTP stream tests with an in-memory upstream | B1 result frames with two retained groups or zero retained groups passed through byte for byte with zero Python runner calls. Raw rows and either unrecognized policy ID invoked the runner. A split JSON frame containing `-Infinity` yielded progress followed by one error. The output closed, the upstream was cancelled and the trailing result was discarded. The upstream HTTP 429 response passed through intact. |

The 27 activity and dataset curation tests passed. Frontend lint and TypeScript passed. The Next.js production build compiled, then Windows denied a child-process launch with `spawn EPERM`. The same restriction prevented a real Python launch through the Node route. Browser and Linux image checks remain in the [B2 follow-up report](../../../revision_app/reports/B2_csv_export_and_browser_aggregation_fix_REPORT.md).

The integrated follow-up replay used the Flask stream generator, merge function and shared curation with in-memory ChEMBL inputs. The Next.js results route returned the entire upstream stream byte for byte in each case. At 50 nM the nine-row Ki fixture retained two groups and reported two invalid or missing activities, one conflicting group and one inconclusive-only group. The five-row fixture retained one group and counted one missing activity, unsupported qualifier, unusable unit and missing structure each. The single `"inf"` measurement yielded zero groups and one invalid activity. See the [audit preservation report](../../../revision_app/reports/B2_csv_export_and_browser_aggregation_fix_fix_REPORT.md) for this run’s checks.
