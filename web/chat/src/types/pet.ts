export type PetSpecies = 'cat' | 'dog';

export interface PetProfile {
  species?: PetSpecies;
  age?: number;
  special_care?: string;
  cat_id: string;
  name: string;
}

export interface PetRequest {
  species: PetSpecies;
  meals_per_day?: number;
  request_id: string;
  name: string;
  age?: number;
  special_care?: string;
}
