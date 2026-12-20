export interface CompanyBriefPage {
  url: string;
  title: string;
  text: string;
  observedAt: string;
  region?: string;
}

export interface CompanyEvidence {
  url: string;
  title: string;
  observedAt: string;
  quote: string;
  heading: string;
  areas: string[];
}

export interface CompanyTopic {
  id: string;
  title: string;
  summary: string;
  evidence: CompanyEvidence[];
  actions: string[];
}

export interface CompanyBrief {
  country: string;
  pages: number;
  topics: CompanyTopic[];
  missing: string[];
}
