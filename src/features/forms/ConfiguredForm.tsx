import { useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import type { FieldOption, FormDefinition, FormField } from './definition';
import { submitOperation, type Screen, type SubmissionError } from './operations';

interface ControlProps {
  id: string;
  label: string;
  value: string;
  options: FieldOption[];
  onChange: (event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => void;
  'aria-invalid': boolean;
  'aria-describedby'?: string;
}

function LabelledControl({ label, type, options, ...props }: ControlProps & { type: 'select' | 'number' | 'date' }) {
  return (
    <>
      <label htmlFor={props.id}>{label}</label>
      {type === 'select' ? (
        <select {...props} required>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      ) : <input {...props} type={type} required />}
    </>
  );
}

function RadioControl({ id, label, value, options, onChange, ...accessibility }: ControlProps) {
  return (
    <fieldset className="radio-field" {...accessibility}>
      <legend>{label}</legend>
      {options.map((option) => (
        <label className="radio-option" key={option.value}>
          <input type="radio" name={id} value={option.value} checked={value === option.value} onChange={onChange} required />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

const controls = {
  select: (props: ControlProps) => <LabelledControl {...props} type="select" />,
  number: (props: ControlProps) => <LabelledControl {...props} type="number" />,
  date: (props: ControlProps) => <LabelledControl {...props} type="date" />,
  radio: RadioControl,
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
          const options = 'options' in field ? field.options : 'optionsSource' in field ? products : [];

          return (
            <div className="form-field" key={field.id}>
              <Control id={id} label={field.label} value={values[field.id]} options={options}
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
