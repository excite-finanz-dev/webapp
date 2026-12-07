import { useRef, useState } from 'react';
import { readSheet } from 'read-excel-file/browser';
import { Card, Empty } from '../components/Card';

// SAP account statement (Kontoauszug) as .xlsx. The first row holds the column names.
// The table shows the cells exactly as they are in the file, same columns, same row order.
// Nothing is sent to the backend: the data stays in the browser until the page is reloaded.

const AMOUNT_COLUMNS = ['Budget', 'Obligo', 'Ist', 'Verfügbar'];
const WRAP_COLUMNS = ['Bezeichnung', 'Kreditor/Debitor/Kasse']; // long texts may wrap, keeps the table narrow
const REQUIRED_COLUMNS = ['Konto', 'Ist'];

// CSS class of a column: amounts are right-aligned, long texts wrap.
const columnClass = (column) =>
  AMOUNT_COLUMNS.includes(column) ? 'num' : WRAP_COLUMNS.includes(column) ? 'wrap' : undefined;

// The sample file stores everything as text. Real exports may contain numbers and dates.
function cellText(value, isAmount) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toLocaleDateString('de-DE', { timeZone: 'UTC' });
  if (typeof value === 'number' && isAmount) {
    return value.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  return String(value);
}

async function readStatement(file) {
  let sheet;
  try {
    sheet = await readSheet(file);
  } catch (error) {
    if (error.code === 'XLS_FILE_NOT_SUPPORTED') {
      throw new Error('Alte .xls-Dateien werden nicht unterstützt. Bitte als .xlsx speichern.');
    }
    throw new Error('Die Datei konnte nicht gelesen werden. Bitte eine .xlsx-Datei wählen.');
  }

  const [header = [], ...body] = sheet;
  const columns = header.map((name) => cellText(name));
  if (!REQUIRED_COLUMNS.every((name) => columns.includes(name))) {
    throw new Error('Das sieht nicht nach einem SAP-Kontoauszug aus: Die Spalten „Konto“ und „Ist“ fehlen.');
  }

  const rows = body
    .map((row) => columns.map((column, index) => cellText(row[index], AMOUNT_COLUMNS.includes(column))))
    .filter((row) => row.some((cell) => cell !== '')); // blank spacer rows are skipped
  return { fileName: file.name, columns, rows };
}

export default function Kontoauszug({ statement, setStatement }) {
  const input = useRef();
  const [reading, setReading] = useState(false);
  const [error, setError] = useState('');

  async function importFile(event) {
    const file = event.target.files[0];
    event.target.value = ''; // lets the same file be chosen again
    if (!file) return;
    setReading(true);
    setError('');
    try {
      setStatement(await readStatement(file));
    } catch (reason) {
      setError(reason.message);
    } finally {
      setReading(false);
    }
  }

  // A row with text only in "Bezeichnung" continues the booking above it (SAP booking text).
  const textColumn = statement ? statement.columns.indexOf('Bezeichnung') : -1;
  const isBookingText = (row) =>
    textColumn >= 0 && row[textColumn] !== '' && row.every((cell, index) => index === textColumn || cell === '');

  return (
    <div className="page page--wide">
      <div className="page__head">
        <h1>SAP-Kontoauszug</h1>
        <button type="button" className="btn" disabled={reading} onClick={() => input.current.click()}>
          {reading ? 'Wird gelesen …' : 'Importieren'}
        </button>
        <input ref={input} type="file" accept=".xlsx" hidden aria-label="Kontoauszug importieren"
          onChange={importFile} />
      </div>

      {error && <p role="alert" className="msg msg--error">{error}</p>}

      <Card title={statement ? `${statement.fileName} · ${statement.rows.length} Zeilen` : 'Kontoauszug'}>
        {statement ? (
          <div className="table-scroll">
            <table className="statement">
              <thead>
                <tr>
                  {statement.columns.map((column, index) => (
                    <th key={index} className={columnClass(column)}>{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {statement.rows.map((row, rowIndex) => (
                  <tr key={rowIndex} className={isBookingText(row) ? 'booking-text' : undefined}>
                    {row.map((cell, index) => (
                      <td key={index} className={columnClass(statement.columns[index])}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty />
        )}
      </Card>
    </div>
  );
}
