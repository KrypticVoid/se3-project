import { addMonths, startOfMonth, todayIso } from '~/lib/dates'

/** A small, realistic CSV to try the importer with. */
export function sampleCsv() {
  const start = startOfMonth(addMonths(todayIso(), -1))
  const day = (dayOfMonth: number) => `${start.slice(0, 8)}${String(dayOfMonth).padStart(2, '0')}`
  const lines = [
    'Account,Capitec Savings,1234567890',
    '',
    'Date,Description,Amount,Balance',
    `${day(1)},Opening balance,,8450.00`,
    `${day(2)},POS PURCHASE SHOPRITE BRACKENFELL,-412.35,8037.65`,
    `${day(3)},DEBIT ORDER VIRGIN ACTIVE,-649.00,7388.65`,
    `${day(5)},POS PURCHASE WOOLWORTHS FOOD,-286.90,7101.75`,
    `${day(8)},ENGEN FUEL N1 CITY,-850.00,6251.75`,
    `${day(12)},UBER *TRIP,-123.40,6128.35`,
    `${day(15)},"MR D FOOD, ORDER 5531",-214.00,5914.35`,
    `${day(20)},NETFLIX.COM,-199.00,5715.35`,
    `${day(25)},SALARY ACME HOLDINGS,18500.00,24215.35`,
    `${day(27)},TAKEALOT.COM,-1349.00,22866.35`,
    `${day(28)},Closing balance,,22866.35`,
  ]
  return new File([lines.join('\n')], 'capitec-statement-sample.csv', { type: 'text/csv' })
}
