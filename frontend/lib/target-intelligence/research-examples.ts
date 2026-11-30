export type ResearchExample = {
  id: string
  category: string
  label: string
  question: string
  sourceHint: string
}

export const TARGET_INTELLIGENCE_EXAMPLES: ResearchExample[] = [
  { id: "parkinsons", category: "Neurodegeneration", label: "Parkinson’s disease target readiness", question: "Which human protein targets are associated with Parkinson’s disease and have reliable ChEMBL bioactivity data for QSAR screening?", sourceHint: "Human evidence + activity availability" },
  { id: "breast-cancer", category: "Cancer biology", label: "Breast cancer target gaps", question: "Which human protein targets are associated with breast cancer but currently lack sufficient chemical data for QSAR modeling?", sourceHint: "Evidence strength + data gaps" },
  { id: "rheumatoid-arthritis", category: "Inflammation", label: "Rheumatoid arthritis priorities", question: "Which human protein targets are implicated in rheumatoid arthritis and have enough comparable ChEMBL activity data for QSAR analysis?", sourceHint: "Target relevance + endpoint compatibility" },
  { id: "type-2-diabetes", category: "Metabolic disease", label: "Type 2 diabetes screening set", question: "Which human protein targets are associated with type 2 diabetes and show the strongest combination of biological evidence and QSAR readiness?", sourceHint: "Biological evidence + QSAR readiness" },
]
