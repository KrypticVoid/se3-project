import { formatCount } from '~/lib/money'

/** "1 transaction", "1 234 transactions". */
export const transactionsWord = (n: number) => `${formatCount(n)} ${n === 1 ? 'transaction' : 'transactions'}`
