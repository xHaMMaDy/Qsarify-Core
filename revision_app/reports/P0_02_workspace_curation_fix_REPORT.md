# P0-02 Workspace prediction response validation

The Workspace prediction facade now rejects incoherent worker rows with `RuntimeError` before returning their scores. Classification requires `Inactive` with numeric value 0 or `Active` with numeric value 1. Regression requires equal finite numeric values in `prediction` and `prediction_value`. Any supplied, non-null `probability_active` or `confidence` must be a finite number in the inclusive range [0, 1]. Missing and null optional scores remain valid. Booleans are rejected in numeric fields.

## Verification

The focused test file passed all 55 tests in 6.47 seconds using the project backend virtual environment, with dotenv and queue workers disabled, the remote worker URL cleared, and numeric libraries limited to one thread. The run used real local workers and a mocked remote transport. It exercised conflicting classification labels and values, invalid optional scores, regression mismatches, non-finite values, booleans, out-of-range values, omitted and null scores, and valid boundary values.

## Manuscript impact

No sentence change is needed in Methods, **Target Modeling Workspace**. The paragraph beginning “After scaffold partitioning” describes how query parents supply features and similarity scores and how rejected structures are reported. This follow-up validates the worker response before the facade returns it.
