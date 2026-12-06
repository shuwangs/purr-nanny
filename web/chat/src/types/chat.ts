import type { CareResult, ObservationPhotoPrompt, Question } from './care';
import type { PetProfile } from './pet';

export interface ChatRequest {
  request_id: string;
  message: string;
  cat_id?: string;
  recorded_by?: string;
  conversation_id?: string;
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
  | {
      role: 'assistant';
      text: string;
      signals: string[];
      notes: string[];
      photoOffer?: ObservationPhotoPrompt;
    };
