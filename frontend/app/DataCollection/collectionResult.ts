type Measurement = {
  molecule_chembl_id?: string
  standard_relation: string
  standard_value: number
  standard_units: string
}

export interface CompoundRow {
  [key: string]: unknown
  molecule_chembl_id?: string
  standard_type?: string
  standard_relation: string | null
  standard_relations: string[]
  activity_measurements: Measurement[]
  bioactivity_class: string
}

export interface CollectionSummary {
  aggregation_policy: string
  qualifier_policy: string
  input_rows: number
  invalid_activity_rows: number
  invalid_smiles_rows: number
  exclusion_counts: { unsupported_relation: number; invalid_units: number }
  conflicting_duplicate_groups: number
  ambiguous_groups_dropped: number
}

export function matchesChemblId(row: CompoundRow, query: string): boolean {
  return !query || !!row.molecule_chembl_id?.toLowerCase().includes(query)
    || row.activity_measurements.some(item => item.molecule_chembl_id?.toLowerCase().includes(query))
}

function endpointName(type: string): string {
  const name = type.trim()
  const common: Record<string, string> = { KI: "Ki", KD: "Kd", IC50: "IC50", EC50: "EC50" }
  return common[name.toUpperCase()] ?? name
}

export function prepareCollection(rows: CompoundRow[], summary: CollectionSummary, requestedType: string) {
  const endpoints = new Set(rows.map(row => endpointName(row.standard_type || requestedType)))
  const activityType = endpoints.size === 1 ? [...endpoints][0] : endpointName(requestedType)
  const transformed = endpoints.size > 1 ? "pActivity" : "p" + activityType
  const records: CompoundRow[] = rows.map(({
    molecule_chembl_id, standard_type, smiles, standard_value, standard_units, pIC50,
    bioactivity_class, standard_relation, standard_relations, activity_measurements, ...metadata
  }) => ({
    molecule_chembl_id, standard_type, smiles, standard_value, standard_units,
    [transformed]: pIC50,
    bioactivity_class, standard_relation, standard_relations,
    measurement_count: activity_measurements.length,
    activity_measurements,
    ...metadata,
    aggregation_policy: summary.aggregation_policy,
    qualifier_policy: summary.qualifier_policy,
  }))
  return { records, transformed, activityType }
}
