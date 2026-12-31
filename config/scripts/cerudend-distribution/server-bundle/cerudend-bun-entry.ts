import process from 'node:process'
import {
  isCerudenInternalChildName,
  CERUDEN_INTERNAL_CHILD_FLAG
} from '../../../../src/shared/runtime/cerudend-internal-child'

async function bootCerudendBunBinary(): Promise<void> {
  if (process.argv[2] === CERUDEN_INTERNAL_CHILD_FLAG) {
    const childName = process.argv[3] ?? ''
    const remainingArgs = process.argv.slice(4)
    if (!isCerudenInternalChildName(childName)) {
      process.stderr.write(`Unknown internal Ceruden child target: ${childName}\n`)
      process.exit(1)
    }
    if (childName === 'cli') {
      process.argv = [process.argv[0] ?? process.execPath, process.execPath, ...remainingArgs]
      const cliCwd =
        typeof process.env.CERUDEN_CLI_CWD === 'string' && process.env.CERUDEN_CLI_CWD.length > 0
          ? process.env.CERUDEN_CLI_CWD
          : process.cwd()
      if (remainingArgs[0] === 'mcp' && remainingArgs[1] === 'stdio-bridge') {
        const { main } = await import('../../../../src/cli/index')
        await main(remainingArgs, cliCwd)
      } else {
        await import('../../../../src/cli/runtime/app-launch/packaged-cli-interpreter')
        const { runCliExecutable } = await import('../../../../src/cli/cli-main')
        await runCliExecutable(remainingArgs, cliCwd)
      }
      return
    }
    const { dispatchCerudendInternalMainChild } = await import('./cerudend-internal-child-dispatch')
    await dispatchCerudendInternalMainChild(childName, remainingArgs)
    return
  }

  await import('../../../../src/main/cerudend/main')
}

void bootCerudendBunBinary().catch((error: unknown) => {
  console.error('[cerudend-bun] Fatal startup error:', error)
  process.exit(1)
})
