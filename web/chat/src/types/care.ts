import type { PetProfile } from './pet';

export interface Question {
  field: string;
  question: string;
}

export interface CareResult {
  schema_version?: string;
  error?: { message?: string };
  red_flags?: { rule_id: string; level: string; recommended_wording: string }[];
  follow_up?: Question[];
  includes_sample_data?: boolean;
  notification_status?: { state: string };
  cats?: PetProfile[];
  cat?: PetProfile;
}

export interface Card {
  tool: 'get_today' | 'get_vet_summary';
  result: CareResult;
}
