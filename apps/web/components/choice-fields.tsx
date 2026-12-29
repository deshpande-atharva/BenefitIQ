import { decisions, multiplierNames, multipliers, variations, type Choices } from '../lib/choices';
import { monthName } from '../lib/format';
import { months } from '../lib/months';

/** The choices that the comparison and the plan page share. The form around them owns the values. */
export function ChoiceFields({ choices }: { choices: Choices }) {
  return (
    <>
      <label htmlFor="month">Month</label>
      <select id="month" name="month" defaultValue={choices.month}>
        {months.map((month) => (
          <option key={month} value={month}>
            {monthName(month)}
          </option>
        ))}
      </select>
      <label htmlFor="multiplier">Prices of care</label>
      <select id="multiplier" name="multiplier" defaultValue={choices.multiplier}>
        {multipliers.map((item) => (
          <option key={item} value={item}>
            {multiplierNames[item] ?? item}
          </option>
        ))}
      </select>
      <label htmlFor="decision">Your decision</label>
      <select id="decision" name="decision" defaultValue={choices.decision}>
        {Object.entries(decisions).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
      <label htmlFor="variation">Plan variation an Exchange found you eligible for</label>
      <select id="variation" name="variation" defaultValue={choices.variation ?? ''}>
        <option value="">None</option>
        {Object.entries(variations).map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </>
  );
}
