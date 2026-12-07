import { useState } from 'react';

// Number field that reports the year only once it is valid (the backend accepts 2000-2100).
export default function YearPicker({ year, onChange, label = 'Year', disabled = false }) {
  const [text, setText] = useState(String(year));

  function change(event) {
    const value = event.target.value;
    setText(value);
    const number = Number(value);
    if (Number.isInteger(number) && number >= 2000 && number <= 2100) onChange(number);
  }

  return (
    <label className="year-picker">
      {label}
      <input type="number" min={2000} max={2100} value={text} disabled={disabled} onChange={change} />
    </label>
  );
}
