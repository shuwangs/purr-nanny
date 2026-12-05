import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { petSpeciesLabels } from '../config/pets';
import type { PetRequest } from '../types/pet';

interface Props {
  open: boolean;
  onClose: () => void;
  busy: boolean;
  pending?: PetRequest;
  onSave: (request: PetRequest) => Promise<boolean>;
}

export function PetDialog({ open, onClose, busy, pending, onSave }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const name = useRef<HTMLInputElement>(null);
  const speciesSelect = useRef<HTMLSelectElement>(null);
  const ageInput = useRef<HTMLInputElement>(null);
  const specialCareInput = useRef<HTMLTextAreaElement>(null);
  const meals = useRef<HTMLInputElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  const [status, setStatus] = useState('');

  useLayoutEffect(() => {
    if (!dialog.current) return;
    if (open && !dialog.current.open) {
      dialog.current.showModal();
      (pending ? submitButton.current : name.current)?.focus();
    } else if (!open && dialog.current.open) {
      dialog.current.close();
    }
  }, [open, pending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const petName = name.current?.value.trim() ?? '';
    const species = speciesSelect.current?.value;
    if (species !== 'cat' && species !== 'dog') return;
    const ageValue = ageInput.current?.value;
    const age = ageValue ? Number(ageValue) : undefined;
    const specialCare = specialCareInput.current?.value.trim();
    const mealValue = meals.current?.value;
    const count = mealValue ? Number(mealValue) : undefined;
    if (
      !pending &&
      (!petName ||
        petName.length > 80 ||
        (age !== undefined && (!Number.isFinite(age) || age < 0)) ||
        (specialCare?.length ?? 0) > 500 ||
        (count !== undefined &&
          (!Number.isInteger(count) || count < 1 || count > 12)))
    ) {
      setStatus(
        'Check the pet name, age, special care notes, and meals per day.',
      );
      return;
    }
    const form = event.currentTarget;
    setStatus('Saving pet…');
    try {
      const saved = await onSave(
        pending ?? {
          name: petName,
          species,
          age,
          special_care: specialCare || undefined,
          request_id: crypto.randomUUID(),
          meals_per_day: count,
        },
      );
      setStatus('');
      if (saved) {
        form.reset();
        onClose();
      }
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'Could not confirm the save. Retry to check.',
      );
    }
  }

  return (
    <dialog
      id="pet-dialog"
      ref={dialog}
      aria-labelledby="pet-title"
      onClose={onClose}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
    >
      <form id="pet-form" className="login-form" onSubmit={submit}>
        <span className="eyebrow">YOUR HOUSEHOLD</span>
        <h2 id="pet-title">Add a new pet</h2>
        <p>Create a pet profile to start keeping their care in one place.</p>
        <label htmlFor="pet-name">
          Pet name <span aria-hidden="true">*</span>
        </label>
        <input
          id="pet-name"
          ref={name}
          name="name"
          maxLength={80}
          required
          placeholder="e.g. Miso"
          autoComplete="off"
          disabled={busy || Boolean(pending)}
        />
        <label htmlFor="pet-species">Species</label>
        <select
          id="pet-species"
          ref={speciesSelect}
          name="species"
          defaultValue="cat"
          disabled={busy || Boolean(pending)}
        >
          {Object.entries(petSpeciesLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <label htmlFor="pet-age">
          Age in years <span className="optional">(optional)</span>
        </label>
        <input
          id="pet-age"
          ref={ageInput}
          name="age"
          type="number"
          min={0}
          step="any"
          placeholder="e.g. 0.5 or 8"
          disabled={busy || Boolean(pending)}
        />
        <label htmlFor="pet-special-care">
          Special care notes <span className="optional">(optional)</span>
        </label>
        <textarea
          id="pet-special-care"
          ref={specialCareInput}
          name="special_care"
          rows={3}
          maxLength={500}
          placeholder="e.g. Use a slow feeder"
          disabled={busy || Boolean(pending)}
        />
        <label htmlFor="pet-meals">
          Meals per day <span className="optional">(optional)</span>
        </label>
        <input
          id="pet-meals"
          ref={meals}
          name="meals_per_day"
          type="number"
          min={1}
          max={12}
          step={1}
          placeholder="e.g. 2"
          disabled={busy || Boolean(pending)}
        />
        <p id="pet-status" role="status" aria-live="polite">
          {status}
        </p>
        <div className="pet-form-actions">
          <button
            id="pet-cancel"
            className="secondary"
            type="button"
            disabled={busy}
            onClick={onClose}
          >
            {pending ? 'Close' : 'Cancel'}
          </button>
          <button
            id="pet-submit"
            ref={submitButton}
            type="submit"
            disabled={busy}
          >
            {pending ? 'Retry save' : 'Add pet'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
