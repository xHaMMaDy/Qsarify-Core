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
    { name: "Bisphenol A", smiles: "C1=CC=C(C=C1)C(C2=CC=C(C=C2)O)O" },
    { name: "Gallic Acid", smiles: "C1=CC(=C(C=C1O)O)C(=O)O" },
  ],
  alzheimers: [
    { name: "Donepezil", smiles: "O=C1/C(=C/c2ccc(OC)c(OC)c2)c2cc(ccc2O1)N1CCOCC1" },
    { name: "Rivastigmine", smiles: "CC(C)N(C)C(=O)OC1=CC=CC(=C1)N(C)C(=O)C" },
    { name: "Galantamine", smiles: "CN1CC[C@]2(C[C@H]1C3=C2C=C(C=C3)OC)O" },
    { name: "Memantine", smiles: "C1C2CC3CC1C(C2)(N)C3" },
    { name: "Celecoxib", smiles: "CC1=CC=C(C=C1)C1=C(C=NN1C1=CC=C(C=C1)S(N)(=O)=O)C(F)(F)F" },
    { name: "Tacrine", smiles: "c1ccc2c(c1)c(c3cccc(N)c3)nc2N" },
    { name: "Rasagiline", smiles: "C#C[C@H]1CCCNC1" },
  ],
} as const
