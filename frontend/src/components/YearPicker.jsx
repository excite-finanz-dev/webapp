import { useEffect, useState } from 'react';

const MIN_YEAR = 2000; // the backend accepts 2000-2100
const MAX_YEAR = 2100;

// Year field with arrows. Typing reports the year only once it is valid.
export default function YearPicker({ year, onChange }) {
  const [text, setText] = useState(String(year));

  // Keep the field in sync when the year changes from outside (arrows, saved value).
  useEffect(() => setText(String(year)), [year]);

  function change(event) {
    const value = event.target.value;
    setText(value);
    const number = Number(value);
    if (Number.isInteger(number) && number >= MIN_YEAR && number <= MAX_YEAR) onChange(number);
  }

  return (
    <div className="year-picker">
      <button type="button" aria-label="Previous year" disabled={year <= MIN_YEAR}
        onClick={() => onChange(year - 1)}>‹</button>
      <input type="number" aria-label="Year" min={MIN_YEAR} max={MAX_YEAR} value={text}
        onChange={change} onBlur={() => setText(String(year))} />
      <button type="button" aria-label="Next year" disabled={year >= MAX_YEAR}
        onClick={() => onChange(year + 1)}>›</button>
    </div>
  );
}
