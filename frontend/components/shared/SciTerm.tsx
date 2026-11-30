"use client"

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Info } from "lucide-react"

const GLOSSARY: Record<string, string> = {
  "SMILES": "Simplified Molecular-Input Line-Entry System — a text notation for describing chemical structures.",
  "IC50": "Half-maximal Inhibitory Concentration — the drug concentration needed to inhibit a biological process by 50%.",
  "pIC50": "Negative log of IC50 in molar units. Higher values indicate more potent compounds.",
  "QSAR": "Quantitative Structure–Activity Relationship — statistical models predicting biological activity from molecular structure.",
  "ChEMBL": "A public database of bioactive drug-like small molecules maintained by EMBL-EBI.",
  "UniProt": "A comprehensive protein sequence and functional information database.",
  "MAO-B": "Monoamine Oxidase B — an enzyme targeted in Alzheimer's and Parkinson's therapy.",
  "BACE1": "Beta-secretase 1 — a protease involved in amyloid-beta production, a key Alzheimer's drug target.",
  "AChE": "Acetylcholinesterase — an enzyme that breaks down acetylcholine; inhibited by drugs like Donepezil.",
  "GSK-3β": "Glycogen Synthase Kinase 3 Beta — a kinase implicated in tau phosphorylation in Alzheimer's.",
  "Morgan Fingerprint": "A circular fingerprint encoding molecular substructures as fixed-length bit vectors for ML models.",
  "Lipinski": "Lipinski's Rule of Five — guidelines predicting whether a compound is likely orally bioavailable.",
  "Random Forest": "An ensemble ML method building many decision trees and averaging their predictions.",
  "XGBoost": "Extreme Gradient Boosting — a fast, accurate gradient-boosted tree algorithm.",
  "LightGBM": "Light Gradient Boosting Machine — a gradient boosting framework optimized for speed and efficiency.",
  "Gradient Boosting": "An ensemble technique that builds models sequentially, each correcting errors of the previous one.",
  "SVM": "Support Vector Machine — a classifier that finds the optimal boundary separating data classes.",
  "KNN": "K-Nearest Neighbors — classifies compounds based on similarity to the K closest training examples.",
  "CatBoost": "Categorical Boosting — a gradient boosting algorithm that handles categorical features natively.",
  "AdaBoost": "Adaptive Boosting — an ensemble method that focuses on misclassified samples in each iteration.",
  "Decision Tree": "A model that splits data into branches based on feature thresholds to make predictions.",
  "Logistic Regression": "A linear model estimating the probability of a binary outcome (active vs inactive).",
  "R²": "Coefficient of Determination — measures how well a model's predictions match actual values (1.0 = perfect).",
  "RMSE": "Root Mean Square Error — average prediction error magnitude in the same units as the target variable.",
  "ROC-AUC": "Area Under the ROC Curve — measures a classifier's ability to distinguish between classes (1.0 = perfect).",
  "Cross-Validation": "A technique that trains and tests on different data splits to estimate real-world model performance.",
  "Overfitting": "When a model memorizes training data noise and performs poorly on unseen compounds.",
}

interface SciTermProps {
  term: string
  children?: React.ReactNode
  showIcon?: boolean
}

export default function SciTerm({ term, children, showIcon = false }: SciTermProps) {
  const definition = GLOSSARY[term]
  if (!definition) return <>{children ?? term}</>

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="underline decoration-dotted decoration-muted-foreground/50 underline-offset-2 cursor-help inline-flex items-center gap-1">
            {children ?? term}
            {showIcon && <Info className="w-3.5 h-3.5 text-muted-foreground" />}
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs text-sm">
          <p><strong>{term}</strong>: {definition}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export { GLOSSARY }
