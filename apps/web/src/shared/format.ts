export const eventDate = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});
const number = new Intl.NumberFormat();
const centsNumber = new Intl.NumberFormat(undefined, {
  minimumIntegerDigits: 2,
  useGrouping: false,
});
const decimal =
  number.formatToParts(1.5).find(({ type }) => type === 'decimal')?.value ??
  '.';
export function price(value: string, quantity = 1) {
  const [whole, fractional = '00'] = value.split('.');
  const cents =
    (BigInt(whole) * 100n + BigInt(fractional.padEnd(2, '0'))) *
    BigInt(quantity);
  return `${number.format(cents / 100n)}${decimal}${centsNumber.format(cents % 100n)}`;
}
export function localDateTime(iso: string) {
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}
