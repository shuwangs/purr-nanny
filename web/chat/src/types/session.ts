import type { PetProfile } from './pet';

export interface Session {
  cats: PetProfile[];
  recorders?: string[];
  conversation_id?: string;
  mode_label?: string;
  report_email_enabled?: boolean;
}
