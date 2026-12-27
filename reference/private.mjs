// Evaluate public, declarative rates entirely on the user's device.
// Inputs are integer units and cents. Only the matched band affects the price.
export function evaluate(table, count, budgetCents) {
  function check(ok) {
    if (!ok) throw new TypeError('Invalid rate table or local input');
  }
  function record(obj, fields) {
    check(obj !== null && typeof obj === 'object' &&
      [Object.prototype, null].includes(Object.getPrototypeOf(obj)) &&
      Reflect.ownKeys(obj).length === fields.length &&
      fields.every(key => Object.getOwnPropertyDescriptor(obj, key)?.enumerable &&
        Object.hasOwn(Object.getOwnPropertyDescriptor(obj, key), 'value')));
  }
  function integer(value, min, max) {
    check(Number.isSafeInteger(value) && min <= value && value <= max);
  }

  record(table, ['v', 'currency', 'period', 'bands']);
  const {v, currency, period, bands} = table;
  check(v === 1 && currency === 'USD' && period === 'month' && Array.isArray(bands));
  integer(bands.length, 1, 32);
  check(Reflect.ownKeys(bands).length === bands.length + 1);
  integer(count, 1, 100000);
  integer(budgetCents, 0, 1e9);
  let next = 1;
  let match;
  for (let i = 0; i < bands.length; i++) {
    const band = Object.getOwnPropertyDescriptor(bands, i)?.value;
    record(band, ['from', 'to', 'label', 'unitCents']);
    const {from, to, label, unitCents} = band;
    check(from === next);
    integer(to, from, 100000);
    integer(unitCents, 0, 1e8);
    check(typeof label === 'string' && label.length <= 50 &&
      /^[A-Za-z][A-Za-z0-9 -]*$/.test(label) && label.trim() === label);
    if (count >= from && count <= to) match = {label, unitCents};
    next = to + 1;
  }
  check(match !== undefined);
  const totalCents = count * match.unitCents;
  const remainingCents = budgetCents - totalCents;
  return {label: match.label, totalCents, fits: remainingCents >= 0, remainingCents};
}
