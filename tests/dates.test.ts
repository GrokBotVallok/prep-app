import { describe, expect, it } from 'vitest';
import { addDays, isValidDate, localToday } from '../src/dates';

const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone;

describe('localToday', () => {
  it('uses local date parts: 23:59 and 00:00 are different days', () => {
    expect(localToday(new Date(2026, 11, 1, 23, 59))).toBe('2026-12-01');
    expect(localToday(new Date(2026, 11, 2, 0, 0))).toBe('2026-12-02');
  });
});

describe('addDays', () => {
  it('crosses month and year ends', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('handles Feb 29 of a leap year', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2028-02-29', 1)).toBe('2028-03-01');
  });
  it('adds 21 days', () => {
    expect(addDays('2026-12-20', 21)).toBe('2027-01-10');
  });
});

describe('isValidDate', () => {
  it('accepts real dates and rejects malformed or impossible ones', () => {
    expect(isValidDate('2026-12-01')).toBe(true);
    expect(isValidDate('2026-2-01')).toBe(false);
    expect(isValidDate('2026-02-30')).toBe(false);
    expect(isValidDate('yesterday')).toBe(false);
  });
});

describe.runIf(TZ === 'Asia/Yekaterinburg')('TZ=Asia/Yekaterinburg', () => {
  it('00:30 and 04:59 local are still today, not yesterday (UTC)', () => {
    expect(localToday(new Date('2026-12-02T00:30:00+05:00'))).toBe('2026-12-02');
    expect(localToday(new Date('2026-12-02T04:59:00+05:00'))).toBe('2026-12-02');
  });
  it('addDays does not parse the string as UTC', () => {
    expect(addDays('2026-12-01', 1)).toBe('2026-12-02');
  });
});

describe.runIf(TZ === 'Europe/Berlin')('TZ=Europe/Berlin', () => {
  it('crosses the DST switch', () => {
    expect(addDays('2027-03-27', 1)).toBe('2027-03-28');
    expect(addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(addDays('2027-10-30', 1)).toBe('2027-10-31');
  });
});
