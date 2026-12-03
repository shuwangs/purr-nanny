export const petSpeciesLabels = { cat: 'Cat', dog: 'Dog' } as const;
export type PetSpecies = keyof typeof petSpeciesLabels;

export interface PetProfile {
  species?: PetSpecies;
  age?: number;
  special_care?: string;
  cat_id: string;
  name: string;
}

export interface Session {
  cats: PetProfile[];
  recorders?: string[];
  conversation_id?: string;
  mode_label?: string;
}

export interface ChatRequest {
  request_id: string;
  message: string;
  cat_id?: string;
  recorded_by?: string;
  conversation_id?: string;
}

export interface PetRequest {
  species: PetSpecies;
  meals_per_day?: number;
  request_id: string;
  name: string;
  age?: number;
  special_care?: string;
}

interface Question {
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

export interface ChatReply {
  reply: string;
  conversation_id?: string;
  results: {
    tool: string;
    structuredContent?: CareResult;
    is_error?: boolean;
  }[];
  follow_up?: Question[] | { questions?: Question[] };
  cats?: PetProfile[];
}

export type Message =
  | { role: 'user'; text: string }
  | { role: 'assistant'; text: string; signals: string[]; notes: string[] };

export const cardViews = {
  get_today: { title: 'Today’s care', path: '/apps/today.html' },
  get_vet_summary: {
    title: 'Veterinary summary',
    path: '/apps/vet-summary.html',
  },
};

export interface Card {
  tool: keyof typeof cardViews;
  result: CareResult;
}
