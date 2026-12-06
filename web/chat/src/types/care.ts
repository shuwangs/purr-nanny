import type { PetProfile } from './pet';

export interface Question {
  field: string;
  question: string;
}

interface CareEvent {
  event_id: string;
  event_type: string;
  occurred_at?: string;
  performed_by?: string;
  recorded_by?: string;
  details?: Record<string, unknown>;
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
  logged?: boolean;
  events?: CareEvent[];
  timeline?: CareEvent[];
  display_timezone?: string;
  window?: { start?: string; end?: string; timezone?: string };
  limitations?: string[];
  patterns?: Record<string, unknown>[];
  event?: { event_id: string; event_type: string };
}

export interface Card {
  tool: 'get_today' | 'get_vet_summary';
  result: CareResult;
}

export interface ObservationPhotoPrompt {
  conversationId: string;
  eventId: string;
  eventType: string;
  warnings: string[];
}
