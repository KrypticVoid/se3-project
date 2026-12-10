import { createInterface } from 'node:readline/promises'
import * as messages from '~/paraglide/messages.js'
import { checkedOrigin, signIn } from './session'

// pnpm mcp:sign-in [address]: the password is typed here, hidden, and never stored.

const DEFAULT_ADDRESS = 'https://orora-g2f9.onrender.com'

function askHidden(question: string): Promise<string> {
  const input = process.stdin
  return new Promise((resolve) => {
    process.stdout.write(question)
    input.setRawMode(true)
    input.setEncoding('utf8')
    input.resume()
    let typed = ''
    const finish = () => {
      input.setRawMode(false)
      input.pause()
      input.off('data', onData)
      process.stdout.write('\n')
      resolve(typed)
    }
    function onData(chunk: string) {
      for (const character of chunk) {
        if (character === '\r' || character === '\n') return finish()
        if (character === '\u0003') {
          finish()
          process.exit(130)
        }
        if (character === '\u007f' || character === '\b') typed = typed.slice(0, -1)
        else if (character >= ' ') typed += character
      }
    }
    input.on('data', onData)
  })
}

async function main() {
  if (!process.stdin.isTTY) throw new Error(messages.mcp_needs_terminal())
  const address = checkedOrigin(process.argv[2] ?? process.env.ORORA_URL ?? DEFAULT_ADDRESS)
  const lines = createInterface({ input: process.stdin, output: process.stdout })
  const email = (await lines.question(messages.mcp_prompt_email())).trim()
  lines.close()
  const password = await askHidden(messages.mcp_prompt_password())
  console.log(messages.mcp_signing_in({ address }))
  const user = await signIn(address, email, password)
  console.log(messages.mcp_signed_in({ name: user.name }))
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
