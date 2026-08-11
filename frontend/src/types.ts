export type Profile = {
  id: string;
  company_name: string;
  website_url: string;
  summary: string;
  industries: string[];
  services: string[];
  expertise: string[];
  capabilities: string[];
  project_types: string[];
  locations: string[];
  target_customers: string[];
  collaborator_types: string[];
  keywords: string[];
  source_urls: string[];
  created_at: string;
  updated_at: string;
};

export type Match = {
  id: string;
  name: string;
  website_url: string;
  description: string;
  location: string | null;
  contact_email: string | null;
  match_score: number;
  match_reasons: string[];
  source_url: string;
  collaborator_type?: string;
  entity_type?: string;
  intent_signals?: string[];
};
