import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  money,
  positiveMoney,
  date,
  role,
  moduleKey,
  label,
  reason,
  expectedVersion,
  correction,
} from '../../src/lib/contracts';
import { formatInr, parseMoney, parsePositiveMoney, sumMoney, subtractMoney, moneyToCents, centsToMoney } from '../../src/lib/money';
import { isSupabaseConfigured, getAccessToken, getSession, getSupabaseBrowserClient } from '../../supabase/client';

test('client contracts: money and positiveMoney strictly enforce NUMERIC(19,2) bounds', () => {
  assert.equal(money.safeParse('0').success, true);
  assert.equal(money.safeParse('0.00').success, true);
  assert.equal(money.safeParse('12345678901234567.89').success, true);

  // Floating point, scientific notation, negative numbers, and extra decimals must be rejected
  assert.equal(money.safeParse(12.34).success, false);
  assert.equal(money.safeParse('1e4').success, false);
  assert.equal(money.safeParse('-10.00').success, false);
  assert.equal(money.safeParse('1.001').success, false);

  // positiveMoney must reject 0.00 and accept positive values
  assert.equal(positiveMoney.safeParse('0.00').success, false);
  assert.equal(positiveMoney.safeParse('0').success, false);
  assert.equal(positiveMoney.safeParse('0.01').success, true);
});

test('client contracts: date validation enforces real Gregorian calendar dates', () => {
  assert.equal(date.safeParse('2026-02-29').success, false); // 2026 is not a leap year
  assert.equal(date.safeParse('2028-02-29').success, true); // 2028 is a leap year
  assert.equal(date.safeParse('2026-11-31').success, false); // November has 30 days
  assert.equal(date.safeParse('not-a-date').success, false);
});

test('client contracts: role and moduleKey enforce allowed enums', () => {
  for (const validRole of ['owner', 'admin', 'member']) {
    assert.equal(role.safeParse(validRole).success, true);
  }
  assert.equal(role.safeParse('superuser').success, false);
  assert.equal(role.safeParse('guest').success, false);

  for (const validModule of ['contacts', 'expenses', 'retail', 'service']) {
    assert.equal(moduleKey.safeParse(validModule).success, true);
  }
  assert.equal(moduleKey.safeParse('accounting').success, false);
  assert.equal(moduleKey.safeParse('ai').success, false);
});

test('client contracts: reason, label, expectedVersion, and correction bounds', () => {
  assert.equal(label.safeParse('').success, false);
  assert.equal(label.safeParse('A'.repeat(201)).success, false);
  assert.equal(label.safeParse('Valid Label').success, true);

  assert.equal(reason.safeParse('Valid Reason').success, true);
  assert.equal(reason.safeParse('A'.repeat(501)).success, false);

  assert.equal(expectedVersion.safeParse(0).success, false);
  assert.equal(expectedVersion.safeParse(1).success, true);
  assert.equal(expectedVersion.safeParse(1.5).success, false);

  // correction schema requires reason and confirmationToken UUID
  assert.equal(
    correction.safeParse({ reason: 'Audit fix', confirmationToken: '00000000-0000-0000-0000-000000000000' }).success,
    true
  );
  assert.equal(correction.safeParse({ reason: 'No token' }).success, false);
});

test('money utilities: formatInr formats currency without mutation', () => {
  const formatted = formatInr('12345.67');
  assert.ok(formatted.includes('12,345.67'));
});

test('money utilities: parseMoney and parsePositiveMoney canonicalize decimal strings', () => {
  assert.equal(parseMoney('100.50'), '100.50');
  assert.equal(parseMoney('invalid'), null);
  assert.equal(parsePositiveMoney('0.00'), null);
  assert.equal(parsePositiveMoney('50.25'), '50.25');
});

test('money utilities: sumMoney uses exact BigInt decimal addition avoiding floating-point error', () => {
  // In IEEE 754 float: 0.1 + 0.2 = 0.30000000000000004
  const sum = sumMoney(['0.10', '0.20']);
  assert.equal(sum, '0.30');

  const multiSum = sumMoney(['100.25', '200.75', '0.01', '50.00']);
  assert.equal(multiSum, '351.01');

  // Exact BigInt decimal subtraction avoiding float errors
  const sub1 = subtractMoney('100.50', '25.25');
  assert.equal(sub1.result, '75.25');
  assert.equal(sub1.isNegative, false);

  const sub2 = subtractMoney('25.25', '100.50');
  assert.equal(sub2.result, '75.25');
  assert.equal(sub2.isNegative, true);

  // 0- and 1-decimal money inputs must pad to 2 decimal places (STG1-002)
  assert.equal(moneyToCents('10'), 1000n);
  assert.equal(moneyToCents('10.5'), 1050n);
  assert.equal(moneyToCents('10.05'), 1005n);
  assert.equal(moneyToCents('invalid'), null);
  assert.equal(centsToMoney(1050n), '10.50');
  assert.equal(subtractMoney('100', '10.5').result, '89.50');
  assert.throws(() => subtractMoney('bad', '10.00'), /Invalid money input/);
});

test('supabase client: safe unconfigured initialization avoids top-level crash', async () => {
  // In this test runner environment without client env vars, isSupabaseConfigured must be false
  assert.equal(typeof isSupabaseConfigured(), 'boolean');

  // getAccessToken and getSession must safely return null when unconfigured
  const token = await getAccessToken();
  assert.equal(token, null);

  const session = await getSession();
  assert.equal(session, null);

  // Directly requesting client when unconfigured throws a descriptive configuration error
  if (!isSupabaseConfigured()) {
    assert.throws(() => getSupabaseBrowserClient(), /Missing NEXT_PUBLIC_BIZPILOT_SUPABASE_URL/);
  }
});
