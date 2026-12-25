export const categories = {
  mobile: ["Mobile Money", "Mobile Money"],
  telecom: ["Télécommunications", "Telecommunications"],
  bank: ["Banque", "Banking"],
  fintech: ["Fintech", "Fintech"],
  insurance: ["Assurance", "Insurance"],
  commerce: ["Commerce en ligne", "E-commerce"],
  transport: ["Transport", "Transportation"],
  energy: ["Énergie et services essentiels", "Energy and utilities"],
  public: ["Services publics", "Public services"],
  education: ["Éducation", "Education"],
  social: ["Réseaux sociaux", "Social networks"],
  other: ["Autre", "Other"],
} as const;

export const states = {
  submitted: ["Reçue", "Submitted"],
  review: ["En cours d’examen", "Under review"],
  approved: ["Approuvée", "Approved"],
  active: ["Suivi actif", "Monitoring active"],
  rejected: ["Refusée", "Rejected"],
} as const;
