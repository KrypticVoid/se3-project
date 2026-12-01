import { STATEMENT_MAX_BYTES } from '~/lib/banking/schema'

const READABLE = /\.(csv|ofx|qfx|pdf)$/i
const megabytesFmt = new Intl.NumberFormat('en-ZA', { maximumFractionDigits: 1 })
const MB = 1024 * 1024

/** Why a file can't be read as a statement, or null; sizes round up, so just over never reads as 5 MB. */
export function statementFileProblem(file: Pick<File, 'name' | 'size'>): string | null {
  const name = file.name.length > 48 ? `${file.name.slice(0, 45)}…` : file.name
  if (!READABLE.test(file.name)) return `“${name}” isn’t a statement file ORORA can read. Choose a CSV, OFX/QFX or PDF.`
  if (file.size === 0) return `“${name}” is empty. Download the statement from your bank again and choose the new file.`
  if (file.size > STATEMENT_MAX_BYTES) {
    const size = megabytesFmt.format(Math.ceil((file.size / MB) * 10) / 10)
    return `“${name}” is ${size} MB, and statements can be up to ${megabytesFmt.format(STATEMENT_MAX_BYTES / MB)} MB. Try a shorter date range.`
  }
  return null
}
