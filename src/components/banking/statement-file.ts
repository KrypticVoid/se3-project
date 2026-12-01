import { STATEMENT_MAX_BYTES } from '~/lib/banking/schema'

const READABLE = /\.(csv|ofx|qfx|pdf)$/i
const megabytes = new Intl.NumberFormat('en-ZA', { maximumFractionDigits: 1 })
const MB = 1024 * 1024

/**
 * Why a file can't be read as a statement, in words that say what to do, or
 * null when it's worth reading. Sizes round up, so a file just over the limit
 * never reads as exactly 5 MB.
 */
export function statementFileProblem(file: Pick<File, 'name' | 'size'>): string | null {
  const name = file.name.length > 48 ? `${file.name.slice(0, 45)}…` : file.name
  if (!READABLE.test(file.name)) return `“${name}” isn’t a statement file ORORA can read. Choose a CSV, OFX/QFX or PDF.`
  if (file.size === 0) return `“${name}” is empty. Download the statement from your bank again and choose the new file.`
  if (file.size > STATEMENT_MAX_BYTES) {
    const size = megabytes.format(Math.ceil((file.size / MB) * 10) / 10)
    return `“${name}” is ${size} MB, and statements can be up to ${megabytes.format(STATEMENT_MAX_BYTES / MB)} MB. Try a shorter date range.`
  }
  return null
}
