# Proposed Journal of Cheminformatics wording

**Availability and requirements.** After “The backend uses Python, Flask, RDKit, scikit-learn and imbalanced-learn,” add “For local Data Collection runs against a legacy backend that returns raw measurements, set `QSARIFY_COLLECTION_PYTHON` to the interpreter installed with the backend dependency lock (RDKit 2026.03.1).”

**Methods, Collection.** After “The browser shows activity distributions, drug-likeness flags, and molecular weight versus LogP,” add “A search for a ChEMBL molecule identifier retrieves the group containing that measurement. Expanding the group shows the contributing identifiers, qualifiers, values and units. The summary counts measurements with missing or invalid activity, unsupported qualifiers, unusable units or missing or invalid structures. It separately counts retained groups, groups with conflicting labels and groups with only inconclusive bounds.”

**Methods, Collection.** After “It combines those records with physicochemical properties and reports progress through server-sent events,” add “If the collection stream contains malformed JSON, the interface displays an error and ends the run.”

**CSV representation and row identity.** The empty-field quoting and React row key are implementation details. The Collection additions above describe the visible search and expansion behaviour. The manuscript makes no claim about CSV quote syntax or React keys.

**Results, Platform functionality.** Replace “The interface reports retrieval progress and summarises record counts, coverage and compound properties.” with “The interface reports retrieval progress, coverage and compound properties. The interface counts source measurements and shows how many had missing or invalid activities, unsupported qualifiers, unusable units or missing or invalid structures. It separately reports retained groups, groups with conflicting labels and groups with only inconclusive bounds.”
