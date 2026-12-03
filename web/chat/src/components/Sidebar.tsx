import { petSpeciesLabels } from '../config/pets';
import type { Card } from '../types/care';
import type { PetProfile } from '../types/pet';
import { CareCard } from './CareCard';

interface Props {
  cats: PetProfile[];
  catId: string;
  onChooseCat: (id: string) => void;
  recorder: string;
  recorders: string[];
  onChooseRecorder: (name: string) => void;
  preview?: { card: Card; version: number };
  mode: string;
  disabled: boolean;
  loading: boolean;
  canAddPet: boolean;
  canReset: boolean;
  onAddPet: () => void;
  onToday: () => void;
  onVet: () => void;
  onReset: () => void;
}

export function Sidebar(props: Props) {
  const selectedPet = props.cats.find((pet) => pet.cat_id === props.catId);
  const canOpenCard = !props.disabled && Boolean(props.catId);
  return (
    <aside
      className="sidebar"
      aria-label="Echo display preview and household settings"
    >
      <a className="brand" href="/" aria-label="Purr Nanny home">
        <span className="brand-icon" aria-hidden="true">
          ✳
        </span>
        <span>
          Purr Nanny<small>A little care, together.</small>
        </span>
      </a>
      <div className="preview-heading">
        <span className="eyebrow">ECHO SHOW PREVIEW</span>
        <h2>A little window into their day.</h2>
        <p>Your care cards appear here as you chat.</p>
      </div>
      <div className="echo-device">
        <div className="echo-camera" aria-hidden="true" />
        <div className="echo-screen">
          <div
            id="echo-empty"
            className="echo-empty"
            hidden={Boolean(props.preview)}
          >
            <span className="echo-app">✳ &nbsp; Purr Nanny</span>
            <div className="echo-orbit" aria-hidden="true">
              ✳
            </div>
            <h3>Care, all together.</h3>
            <p>
              Ask about today’s care or prepare a veterinary summary to see it
              on this screen.
            </p>
            <span className="echo-ready">Ready for your next care moment</span>
          </div>
          <div id="echo-content" aria-live="polite">
            {props.preview && (
              <CareCard key={props.preview.version} card={props.preview.card} />
            )}
          </div>
        </div>
        <div className="echo-light" aria-hidden="true" />
      </div>
      <p className="preview-caption">
        Echo-style display simulation · No Alexa connection
      </p>
      <div className="household-controls">
        <label className="eyebrow" htmlFor="cat-select">
          Chat about
        </label>
        <select
          id="cat-select"
          aria-label="Choose a pet"
          disabled={props.disabled || !props.cats.length}
          value={props.catId}
          onChange={(event) => props.onChooseCat(event.target.value)}
        >
          <option value="">
            {props.loading
              ? 'Loading your pets…'
              : props.cats.length
                ? 'Choose a pet…'
                : 'No pets yet'}
          </option>
          {props.cats.map((cat) => (
            <option key={cat.cat_id} value={cat.cat_id}>
              {cat.name} ({petSpeciesLabels[cat.species ?? 'cat']})
            </option>
          ))}
        </select>
        <p className="hint">
          {props.cats.length
            ? 'Choose a pet to keep every observation in the right record.'
            : 'Use Add pet to create your first pet profile.'}
        </p>
        <label className="eyebrow" htmlFor="recorder-select">
          Current recorder
        </label>
        <select
          id="recorder-select"
          aria-label="Current recorder"
          value={props.recorder}
          disabled={props.disabled}
          onChange={(event) => props.onChooseRecorder(event.target.value)}
        >
          <option value="">Choose a recorder…</option>
          {props.recorders.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
        <p className="hint">
          Records and follow-up updates include the recorder. Another family
          member may have performed the care.
        </p>
        {selectedPet &&
          (selectedPet.age !== undefined || selectedPet.special_care) && (
            <dl className="pet-profile-details">
              {selectedPet.age !== undefined && (
                <div>
                  <dt>Profile age</dt>
                  <dd>
                    {selectedPet.age} {selectedPet.age === 1 ? 'year' : 'years'}
                  </dd>
                </div>
              )}
              {selectedPet.special_care && (
                <div>
                  <dt>Special care</dt>
                  <dd>{selectedPet.special_care}</dd>
                </div>
              )}
            </dl>
          )}
        <div className="sidebar-actions">
          <button
            id="add-pet"
            className="secondary"
            type="button"
            disabled={!props.canAddPet}
            onClick={props.onAddPet}
          >
            + Add pet
          </button>
          <button
            id="today-shortcut"
            className="secondary"
            type="button"
            disabled={!canOpenCard}
            onClick={props.onToday}
          >
            Today’s care <span aria-hidden="true">↗</span>
          </button>
          <button
            id="vet-shortcut"
            className="secondary"
            type="button"
            disabled={!canOpenCard}
            onClick={props.onVet}
          >
            Veterinary summary <span aria-hidden="true">↗</span>
          </button>
          <button
            id="new-chat"
            className="text-button"
            type="button"
            disabled={!props.canReset}
            onClick={props.onReset}
          >
            Start a new conversation
          </button>
        </div>
      </div>
      <p className="demo-label" id="environment-label">
        {props.mode}
      </p>
    </aside>
  );
}
