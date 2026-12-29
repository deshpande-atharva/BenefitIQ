import { monthName } from '../lib/format';
import { months } from '../lib/months';

/** Works without a script: it loads the page again for another month. */
export function MonthForm({ month }: { month: string }) {
  return (
    <form method="get" className="choices">
      <label htmlFor="month">Month</label>
      <select id="month" name="month" defaultValue={month}>
        {months.map((item) => (
          <option key={item} value={item}>
            {monthName(item)}
          </option>
        ))}
      </select>
      <button type="submit">Show</button>
    </form>
  );
}
