import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { FieldOption, FormDefinition, FormField } from './definition';
import { submitOperation, type Screen, type SubmissionError } from './operations';

interface ControlProps {
  id: string;
  value: string;
  options: FieldOption[];
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
  'aria-invalid': boolean;
  'aria-describedby'?: string;
}

const controls = {
  select: ({ options, ...props }: ControlProps) => (
    <select {...props} required>
      {options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
    </select>
  ),
  number: ({ options: _options, ...props }: ControlProps) => <input {...props} type="number" required />,
  date: ({ options: _options, ...props }: ControlProps) => <input {...props} type="date" required />,
};

function initialValues(fields: FormField[]): Record<string, string> {
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
  return Object.fromEntries(fields.map((field) => [field.id, field.type === 'date' ? today : String(field.defaultValue)]));
}

export function ConfiguredForm({ definition, products, screen }: {
  definition: FormDefinition;
  products: FieldOption[];
  screen: Screen;
}) {
  const { fields, fixedValues, title } = definition;
  const formId = useId();
  const [values, setValues] = useState(() => initialValues(fields));
  const [errors, setErrors] = useState<SubmissionError[]>([]);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const formErrors = errors.filter(({ field }) => !fields.some(({ id }) => id === field));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    setSaving(true);
    setSaved(false);
    setErrors([]);

    const editable = Object.fromEntries(fields.map(({ id, type }) => [id, type === 'number' ? Number(values[id]) : values[id]]));
    const result = await submitOperation(screen, { ...editable, ...fixedValues });
    setErrors(result);
    setSaved(result.length === 0);
    setSaving(false);
    submitting.current = false;
  }

  return (
    <form className="card" onSubmit={handleSubmit} aria-labelledby={`${formId}-title`}>
      <h2 id={`${formId}-title`}>{title}</h2>
      <fieldset className="form-fields" disabled={saving}>
        {fields.map((field, index) => {
          const Control = controls[field.type];
          const id = `${formId}-${index}`;
          const fieldErrors = errors.filter((error) => error.field === field.id);
          const options = field.type === 'select' ? ('options' in field ? field.options : products) : [];

          return (
            <div className="form-field" key={field.id}>
              <label htmlFor={id}>{field.label}</label>
              <Control id={id} value={values[field.id]} options={options}
                aria-invalid={fieldErrors.length > 0}
                aria-describedby={fieldErrors.length ? `${id}-errors` : undefined}
                onChange={(event) => {
                  const { value } = event.currentTarget;
                  setValues((current) => ({ ...current, [field.id]: value }));
                  setSaved(false);
                  setErrors((current) => current.filter((error) => error.field !== null && error.field !== field.id));
                }}
              />
              {fieldErrors.length > 0 && (
                <p id={`${id}-errors`} className="message error" role="alert">
                  {fieldErrors.map(({ message }) => message).join(' ')}
                </p>
              )}
            </div>
          );
        })}
      </fieldset>
      <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      {saved && <p className="message" role="status">Saved</p>}
      {formErrors.length > 0 && <p className="message error" role="alert">{formErrors.map(({ message }) => message).join(' ')}</p>}
    </form>
  );
}
