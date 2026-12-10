import { STATEMENT_MAX_BYTES } from '~/lib/banking/schema'
import { m } from '~/paraglide/messages.js'

const READABLE = /\.(csv|ofx|qfx|pdf)$/i
const megabytesFmt = new Intl.NumberFormat('en-ZA', { maximumFractionDigits: 1 })
const MB = 1024 * 1024

/** Why a file can't be read as a statement, or null; sizes round up, so just over never reads as 5 MB. */
export function statementFileProblem(file: Pick<File, 'name' | 'size'>): string | null {
  const name = file.name.length > 48 ? `${file.name.slice(0, 45)}…` : file.name
  if (!READABLE.test(file.name)) return m.banking_statement_file_unreadable({ fileName: name })
  if (file.size === 0) return m.banking_statement_file_empty({ fileName: name })
  if (file.size > STATEMENT_MAX_BYTES) {
    const size = megabytesFmt.format(Math.ceil((file.size / MB) * 10) / 10)
    return m.banking_statement_file_too_big({ fileName: name, size, max: megabytesFmt.format(STATEMENT_MAX_BYTES / MB) })
  }
  return null
}
