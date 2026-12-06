import { useLayoutEffect, useRef } from 'react';
import type { ObservationPhotoPrompt } from '../types/care';
import { PhotoUpload } from './PhotoUpload';

const observationLabels: Record<string, string> = {
  vomiting: 'vomiting',
  diarrhea: 'diarrhea',
  litter: 'urination',
  stool: 'bowel movement',
  coughing: 'coughing',
  sneezing: 'sneezing',
  limping: 'limping',
  appetite: 'appetite',
  energy: 'energy level',
};

export function ObservationPhotoDialog({
  observation,
  onDismiss,
}: {
  observation: ObservationPhotoPrompt;
  onDismiss: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    dialog.current?.showModal();
  }, []);

  const conversation = encodeURIComponent(observation.conversationId);
  const event = encodeURIComponent(observation.eventId);
  const label = observationLabels[observation.eventType];

  return (
    <dialog
      ref={dialog}
      id="observation-photo-dialog"
      aria-labelledby="observation-photo-title"
      onClose={onDismiss}
    >
      <div className="login-form">
        <h2 id="observation-photo-title">Add a photo to this observation?</h2>
        {observation.warnings.length > 0 && (
          <div className="safety-signals" role="alert">
            {observation.warnings.map((warning, index) => (
              <p key={index}>{warning}</p>
            ))}
          </div>
        )}
        <p>
          The {label} observation is saved. You can attach a photo for
          reference.
        </p>
        <PhotoUpload
          endpoint={`/api/chat/sessions/${conversation}/observations/${event}/photo`}
          label="Observation photo"
          fileId="observation-photo-file"
        />
        <div className="pet-form-actions">
          <button type="button" className="secondary" onClick={onDismiss}>
            Close
          </button>
        </div>
      </div>
    </dialog>
  );
}
