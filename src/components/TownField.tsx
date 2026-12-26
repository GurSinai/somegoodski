import { useId } from 'react';
import { tripTowns } from '../lib/towns';
import type { Trip } from '../types';
import { Field } from './ui';

/** A town, with the towns already typed in this trip as suggestions so the spellings match. */
export default function TownField({ value, onChange, trip, hint, label = 'Town', placeholder = 'e.g. Val d’Isère' }: {
  value: string | undefined;
  onChange: (town: string | undefined) => void;
  trip: Pick<Trip, 'hotels' | 'shops'>;
  hint?: string;
  label?: string;
  placeholder?: string;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint}>
      <input className="input" list={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} placeholder={placeholder} />
      <datalist id={id}>{tripTowns(trip).map((t) => <option key={t} value={t} />)}</datalist>
    </Field>
  );
}
