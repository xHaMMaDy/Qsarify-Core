// Application constants and configuration
export const APP_CONFIG = {
  name: "QSARify",
  description: "QSAR Model Development and Prediction Platform",
  version: "2.0.0",
  github: "",
  changelog: "/changelog.txt",
} as const

export const API_ENDPOINTS = {
  chemblDataStream: "/api/chembl-data-stream",
  predict: "/api/predict",
  modelPlaygroundPredict: "/api/model-playground/predict",
  trainingReset: "/api/training/reset",
  trainingProcessData: "/api/training/process-data",
  trainingTrain: "/api/training/train",
  trainingTuneHyperparameters: "/api/training/tune-hyperparameters",
  trainingTaskStatus: "/api/training/task-status",
  trainingModelsAndParams: "/api/training/models-and-params",
} as const

export const PROTEIN_TARGETS = ["MAO-B", "COX-2", "VISFATIN", "BACE1", "AChE"] as const

export const TEAM_MEMBERS = [
  {
    name: "Ibrahim Abdelkarim Hammad",
    email: "i.abdelkarim@nu.edu.eg",
    img: "https://i.imgur.com/YlZkvAJ.png",
    placeholder: "IAH",
  },
  {
    name: "Mira Moheb Attia",
    email: "m.moheb2119@nu.edu.eg",
    img: "https://i.imgur.com/vCNBi77.jpeg",
    placeholder: "MMA",
  },
  {
    name: "Abdelrahman Wagih",
    email: "a.wagih2160@nu.edu.eg",
    img: "https://i.imgur.com/Cp8PTLS.png",
    placeholder: "AW",
  },
  {
    name: "Reem Sharaf EL-Deen Hassan",
    email: "r.sharaf2187@nu.edu.eg",
    img: "https://i.imgur.com/BSOeTz9.jpeg",
    placeholder: "RSH",
  },
  {
    name: "Lorance Gergis Labeeb",
    email: "l.gergis2184@nu.edu.eg",
    img: "https://i.imgur.com/c8M9LC1.jpeg",
    placeholder: "LGL",
  },
  {
    name: "Mr. Amr Mohamed ElHefnawy",
    email: "AAlhfnawy@nu.edu.eg",
    img: "https://i.imgur.com/rkeMEQ9.png",
    placeholder: "AME",
  },
  {
    name: "Dr. Sameh Ibrahim Hassanien",
    email: "SIbrahem@nu.edu.eg",
    img: "https://i.imgur.com/1YWw6Av.png",
    placeholder: "SIH",
  },
] as const

export const EXAMPLE_COMPOUNDS = {
  general: [
    { name: "Aspirin", smiles: "CC(=O)OC1=CC=CC=C1C(=O)O" },
    { name: "Ibuprofen", smiles: "CC(C)CC1=CC=C(C=C1)C(C)C(=O)O" },
    { name: "Caffeine", smiles: "CN1C=NC2=C1C(=O)N(C(=O)N2C)C" },
    { name: "Bisphenol A", smiles: "CC(C)(C1=CC=C(C=C1)O)C2=CC=C(C=C2)O" },
    { name: "Gallic Acid", smiles: "C1=C(C=C(C(=C1O)O)O)C(=O)O" },
  ],
  alzheimers: [
    { name: "Donepezil", smiles: "COC1=C(C=C2C(=C1)CC(C2=O)CC3CCN(CC3)CC4=CC=CC=C4)OC" },
    { name: "Rivastigmine", smiles: "CCN(C)C(=O)OC1=CC=CC(=C1)[C@H](C)N(C)C" },
    { name: "Galantamine", smiles: "CN1CC[C@@]23C=C[C@@H](C[C@@H]2OC4=C(C=CC(=C34)C1)OC)O" },
    { name: "Memantine", smiles: "CC12CC3CC(C1)(CC(C3)(C2)N)C" },
    { name: "Celecoxib", smiles: "CC1=CC=C(C=C1)C2=CC(=NN2C3=CC=C(C=C3)S(=O)(=O)N)C(F)(F)F" },
    { name: "Tacrine", smiles: "C1CCC2=NC3=CC=CC=C3C(=C2C1)N" },
    { name: "Rasagiline", smiles: "C#CCN[C@@H]1CCC2=CC=CC=C12" },
  ],
} as const
