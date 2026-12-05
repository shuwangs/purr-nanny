import type { PetSpecies } from '../types/pet';

export const petSpeciesLabels = { cat: 'Cat', dog: 'Dog' } satisfies Record<
  PetSpecies,
  string
>;
