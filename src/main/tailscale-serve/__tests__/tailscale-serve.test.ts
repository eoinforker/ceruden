// Tests for Ceruden Tailscale Serve helper (adapted from pingdotgg/t3code packages/tailscale, MIT, see resources/licenses/t3code/LICENSE — unofficial, not affiliated with T3 Tools Inc.).

import { describe, expect, it, vi } from 'vitest'
import type { ProcessResult, ProcessSpec } from '@ceruden/process-host/process-spec'
import {
  buildTailscaleHttpsBaseUrl,
  checkTailscaleServeRootHolder,
  findTailscaleBinary,
  getTailscalePrefs,
  getTailscaleStatus,
  manageTailscaleServe,
  parseTailscalePrefs,
  parseTailscaleServeRootHolders,
  parseTailscaleStatus,
  redactTailscaleStderr,
  type TailscaleRunner
} from '../tailscale-serve'
import { joinPrefix } from '../../security-hygiene/token-prefix'

function makeResult(partial: Partial<ProcessResult> = {}): ProcessResult {
  return {
    code: 0,
    signal: null,
    stdout: '',
    stderr: '',
    timedOut: false,
    ...partial
  }
}

function makeRunner(handler: (spec: ProcessSpec) => ProcessResult | Promise<ProcessResult>) {
  const calls: ProcessSpec[] = []
  const run = vi.fn(async (spec: ProcessSpec) => {
    calls.push(spec)
    return await handler(spec)
  }) as unknown as TailscaleRunner
  return { run, calls }
}

describe('tailscale-serve', () => {
  it('locates the tailscale binary across PATH and platform fallbacks', async () => {
    const linux = await findTailscaleBinary({
      platform: 'linux',
      env: { PATH: '/opt/bin:/usr/bin' },
      checkExecutable: async (file) => file === '/opt/bin/tailscale'
    })
    expect(linux).toBe('/opt/bin/tailscale')

    const mac = await findTailscaleBinary({
      platform: 'darwin',
      env: { PATH: '/usr/bin' },
      checkExecutable: async (file) =>
        file === '/Applications/Tailscale.app/Contents/MacOS/Tailscale'
    })
    expect(mac).toBe('/Applications/Tailscale.app/Contents/MacOS/Tailscale')

    const win = await findTailscaleBinary({
      platform: 'win32',
      env: { Path: 'C:\\Windows\\System32', ProgramFiles: 'C:\\Program Files' },
      checkExecutable: async (file) => file === 'C:\\Program Files\\Tailscale\\tailscale.exe'
    })
    expect(win).toBe('C:\\Program Files\\Tailscale\\tailscale.exe')

    const missing = await findTailscaleBinary({
      platform: 'linux',
      env: { PATH: '/nope' },
      checkExecutable: async () => false
    })
    expect(missing).toBeNull()
  })

  it('parses status JSON and handles spawn, timeout, parse, and redacted exit errors', async () => {
    const { run } = makeRunner(() =>
      makeResult({
        stdout: JSON.stringify({
          BackendState: 'Running',
          Self: {
            DNSName: 'studio.tail1234.ts.net.',
            TailscaleIPs: ['100.64.12.3', 'fd7a:115c:a1e0::1', '192.168.1.5'],
            CapMap: { https: [] }
          }
        })
      })
    )
    const ok = await getTailscaleStatus({ run })
    expect(ok).toEqual({
      ok: true,
      value: {
        running: true,
        backendState: 'Running',
        magicDnsName: 'studio.tail1234.ts.net',
        tailnetIpv4Addresses: ['100.64.12.3'],
        httpsServeEnabled: true
      }
    })

    const badJson = await getTailscaleStatus({
      run: makeRunner(() => makeResult({ stdout: '{bad' })).run
    })
    expect(badJson.ok).toBe(false)
    if (!badJson.ok) {
      expect(badJson.error.kind).toBe('parse')
    }

    const spawnErr = await getTailscaleStatus({
      run: makeRunner(() => {
        throw new Error('ENOENT')
      }).run
    })
    expect(spawnErr.ok).toBe(false)
    if (!spawnErr.ok) {
      expect(spawnErr.error.kind).toBe('spawn')
    }

    const timedOut = await getTailscaleStatus({
      run: makeRunner(() => makeResult({ timedOut: true, code: null })).run
    })
    expect(timedOut.ok).toBe(false)
    if (!timedOut.ok) {
      expect(timedOut.error.kind).toBe('timeout')
    }

    const authKey = joinPrefix('ts', 'key-auth-k9X2fake001')
    const exitErr = await getTailscaleStatus({
      run: makeRunner(() =>
        makeResult({
          code: 1,
          stderr: `Not logged in using ${authKey} at https://login.tailscale.com/a/1?token=secret123`
        })
      ).run
    })
    expect(exitErr.ok).toBe(false)
    if (!exitErr.ok) {
      expect(exitErr.error.kind).toBe('exit')
      expect(exitErr.error.diagnostic).toBe('not-logged-in')
      expect(exitErr.error.stderr).not.toContain(authKey)
      expect(exitErr.error.stderr).not.toContain('secret123')
    }
  })

  it('parses debug prefs SSH state', async () => {
    const enabled = await getTailscalePrefs({
      run: makeRunner(() =>
        makeResult({ stdout: JSON.stringify({ RunSSH: true, WantRunning: true }) })
      ).run
    })
    expect(enabled).toEqual({
      ok: true,
      value: { runSsh: true, wantRunning: true, sshEnabled: true }
    })

    const stopped = await getTailscalePrefs({
      run: makeRunner(() =>
        makeResult({ stdout: JSON.stringify({ RunSSH: true, WantRunning: false }) })
      ).run
    })
    expect(stopped).toEqual({
      ok: true,
      value: { runSsh: true, wantRunning: false, sshEnabled: false }
    })
  })

  it('classifies root holders including TCP conflicts, dead loopbacks, and IPv4-mapped targets', async () => {
    const target = { host: '127.0.0.1', port: 4123 }
    expect(parseTailscaleServeRootHolders('null', 443, target)).toEqual([])
    expect(
      parseTailscaleServeRootHolders(
        JSON.stringify({ TCP: { '443': { TCPForward: '127.0.0.1:9999' } } }),
        443,
        target
      )
    ).toEqual([{ ours: false }])

    const mapped = parseTailscaleServeRootHolders(
      JSON.stringify({
        Web: {
          'studio.ts.net:443': { Handlers: { '/': { Proxy: 'http://[::ffff:7f00:1]:4123' } } }
        }
      }),
      443,
      target
    )
    expect(mapped).toEqual([{ ours: true, host: 'studio.ts.net' }])

    const otherJson = JSON.stringify({
      Web: { 'studio.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:5000' } } } }
    })
    const liveOther = await checkTailscaleServeRootHolder(443, target, {
      run: makeRunner(() => makeResult({ stdout: otherJson })).run,
      hasListenerOnHost: async () => true
    })
    expect(liveOther).toEqual({ ok: true, value: 'other' })

    const deadOther = await checkTailscaleServeRootHolder(443, target, {
      run: makeRunner(() => makeResult({ stdout: otherJson })).run,
      hasListenerOnHost: async () => false
    })
    expect(deadOther).toEqual({ ok: true, value: 'dead' })
  })

  it('manages Tailscale Serve start, HTTPS URL, and ownership-checked stop', async () => {
    let serveStatus: unknown = null
    const statusPayload = {
      BackendState: 'Running',
      Self: { DNSName: 'studio.tail1234.ts.net.', CapMap: { https: [] } }
    }
    const { run, calls } = makeRunner((spec) => {
      const args = spec.args ?? []
      if (args[0] === 'serve' && args[1] === 'status') {
        return makeResult({ stdout: JSON.stringify(serveStatus) })
      }
      if (args[0] === 'status') {
        return makeResult({ stdout: JSON.stringify(statusPayload) })
      }
      if (args[0] === 'serve' && args[1] === '--bg') {
        serveStatus = {
          Web: {
            'studio.tail1234.ts.net:8443': {
              Handlers: { '/': { Proxy: 'http://127.0.0.1:4123' } }
            }
          }
        }
        return makeResult()
      }
      if (args[0] === 'serve' && args.at(-1) === 'off') {
        serveStatus = null
        return makeResult()
      }
      return makeResult({ code: 1, stderr: 'unexpected command' })
    })

    const started = await manageTailscaleServe({ localPort: 4123, servePort: 8443, run })
    expect(started.ok).toBe(true)
    if (!started.ok) {
      return
    }
    expect(started.value.httpsUrl).toBe(buildTailscaleHttpsBaseUrl('studio.tail1234.ts.net', 8443))
    expect(started.value.alreadyPublished).toBe(false)
    expect(
      calls.some((call) => call.args?.join(' ') === 'serve --bg --https=8443 http://127.0.0.1:4123')
    ).toBe(true)

    expect(await started.value.stop()).toEqual({ ok: true, value: true })
    expect(
      calls.some((call) => call.args?.join(' ') === 'serve --https=8443 --set-path=/ off')
    ).toBe(true)
    expect(await started.value.stop()).toEqual({ ok: true, value: false })
  })

  it('refuses conflicts, HTTPS-disabled tailnets, invalid inputs, and skips stop when overtaken', async () => {
    const invalid = await manageTailscaleServe({ localPort: 0 })
    expect(invalid.ok).toBe(false)
    if (!invalid.ok) {
      expect(invalid.error.kind).toBe('invalid-input')
    }

    const conflict = await manageTailscaleServe({
      localPort: 4123,
      hasListenerOnHost: async () => true,
      run: makeRunner(() =>
        makeResult({
          stdout: JSON.stringify({
            Web: { 'studio.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:9000' } } } }
          })
        })
      ).run
    })
    expect(conflict.ok).toBe(false)
    if (!conflict.ok) {
      expect(conflict.error.kind).toBe('conflict')
    }

    const noHttps = await manageTailscaleServe({
      localPort: 4123,
      run: makeRunner((spec) =>
        spec.args?.[0] === 'serve'
          ? makeResult({ stdout: 'null' })
          : makeResult({
              stdout: JSON.stringify({ BackendState: 'Running', Self: { CapMap: {} } })
            })
      ).run
    })
    expect(noHttps.ok).toBe(false)
    if (!noHttps.ok) {
      expect(noHttps.error.kind).toBe('https-disabled')
    }

    let currentServe: unknown = {
      Web: { 'studio.ts.net:443': { Handlers: { '/': { Proxy: '4123' } } } }
    }
    const { run, calls } = makeRunner((spec) => {
      const args = spec.args ?? []
      if (args[0] === 'serve' && args[1] === 'status') {
        return makeResult({ stdout: JSON.stringify(currentServe) })
      }
      if (args[0] === 'status') {
        return makeResult({
          stdout: JSON.stringify({
            BackendState: 'Running',
            Self: { DNSName: 'studio.ts.net.', CapMap: { https: [] } }
          })
        })
      }
      if (args[0] === 'serve' && args[1] === '--bg') {
        return makeResult({ code: 1, stderr: 'Access denied' })
      }
      return makeResult()
    })
    const reused = await manageTailscaleServe({ localPort: 4123, run })
    expect(reused.ok).toBe(true)
    if (!reused.ok) {
      return
    }
    expect(reused.value.alreadyPublished).toBe(true)
    currentServe = {
      Web: { 'studio.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:7777' } } } }
    }
    expect(await reused.value.stop()).toEqual({ ok: true, value: false })
    expect(calls.some((call) => call.args?.at(-1) === 'off')).toBe(false)
  })

  it('redacts auth keys, bearer tokens, cookies, query strings, and node keys from stderr', () => {
    const authKey = joinPrefix('ts', 'key-ephemeral-kFakeToken99')
    const nodeKey = joinPrefix('node', 'key:0123456789abcdef0123456789abcdef')
    const privKey = joinPrefix('priv', 'key:fedcba9876543210')
    const raw = [
      `auth failed: ${authKey}`,
      `--auth-key=inlineSecretKey`,
      `Authorization: Bearer topSecretJwt.abc.def`,
      `Bearer strayBearerToken123`,
      `Cookie: ts_session=cookieSecret; other=1`,
      `Set-Cookie: sid=setCookieSecret; HttpOnly`,
      `GET https://alice:pw123@controlplane.tailscale.com/key?v=90&secret=qSecret#frag`,
      `peer ${nodeKey} local ${privKey}`,
      `safe diagnostic: tailscaled.service not running`
    ].join('\n')

    const cleaned = redactTailscaleStderr(raw)
    for (const secret of [
      authKey,
      'inlineSecretKey',
      'topSecretJwt',
      'strayBearerToken123',
      'cookieSecret',
      'setCookieSecret',
      'alice:pw123',
      'qSecret',
      nodeKey,
      privKey
    ]) {
      expect(cleaned).not.toContain(secret)
    }
    expect(cleaned).toContain('safe diagnostic: tailscaled.service not running')
    expect(cleaned).toContain('https://[redacted]@controlplane.tailscale.com/key')
  })

  it('rejects unsafe or non-loopback localHost inputs and invalid ports', async () => {
    const okRunner = () =>
      makeRunner((spec) => {
        const args = spec.args ?? []
        if (args[0] === 'serve' && args[1] === 'status') {
          return makeResult({ stdout: 'null' })
        }
        if (args[0] === 'status') {
          return makeResult({
            stdout: JSON.stringify({
              BackendState: 'Running',
              Self: { DNSName: 'box.ts.net.', CapMap: { https: [] } }
            })
          })
        }
        return makeResult()
      })

    for (const badHost of [
      '',
      '   ',
      '--foo',
      '-bg',
      '127.0.0.1/../../bar',
      '127.0.0.1#',
      '127.0.0.1?x=1',
      'user@127.0.0.1',
      '127.0.0.1:9999',
      '[[::1]]',
      '127.0.0.1\u0000evil',
      '127.0.0.1\n--set-path=/',
      'evil.com',
      '169.254.169.254',
      '0.0.0.0'
    ]) {
      const res = await manageTailscaleServe({
        localPort: 3000,
        localHost: badHost,
        run: okRunner().run
      })
      expect(res.ok, `expected rejection for ${JSON.stringify(badHost)}`).toBe(false)
      if (!res.ok) {
        expect(res.error.kind).toBe('invalid-input')
      }
    }

    const nullServePort = await manageTailscaleServe({
      localPort: 3000,
      servePort: null as unknown as number,
      run: okRunner().run
    })
    expect(nullServePort.ok).toBe(false)

    const ipv6Bracket = await manageTailscaleServe({
      localPort: 3000,
      localHost: '[::1]',
      run: okRunner().run
    })
    expect(ipv6Bracket.ok).toBe(true)
    if (ipv6Bracket.ok) {
      expect(ipv6Bracket.value.localHost).toBe('::1')
    }

    const optedInNonLoopback = await manageTailscaleServe({
      localPort: 3000,
      localHost: '0.0.0.0',
      allowNonLoopback: true,
      run: okRunner().run
    })
    expect(optedInNonLoopback.ok).toBe(true)
  })

  it('refuses unknown hostnames, mixed TCP conflicts, and malformed proxy URLs without crashing', async () => {
    const target = { host: '127.0.0.1', port: 3000 }
    const wrap = (proxy: string, key = 'box.ts.net:443') =>
      JSON.stringify({ Web: { [key]: { Handlers: { '/': { Proxy: proxy } } } } })

    for (const remote of ['http://evil.com:3000', 'http://other.internal:3000', 'http://:3000']) {
      expect(parseTailscaleServeRootHolders(wrap(remote), 443, target)).toEqual([{ ours: false }])
    }

    expect(parseTailscaleServeRootHolders(wrap('http://localhost:3000'), 443, target)).toEqual([
      { ours: true, host: 'box.ts.net', ambiguous: true }
    ])
    expect(
      parseTailscaleServeRootHolders(wrap('http://localhost:3000'), 443, {
        host: 'localhost',
        port: 3000
      })
    ).toEqual([{ ours: true, host: 'box.ts.net' }])
    expect(parseTailscaleServeRootHolders(wrap('HTTP://127.0.0.1:3000'), 443, target)).toEqual([
      { ours: true, host: 'box.ts.net' }
    ])
    expect(
      parseTailscaleServeRootHolders(wrap('http+insecure://127.0.0.1:9999'), 443, {
        host: '127.0.0.1',
        port: 80
      })
    ).toEqual([{ ours: false, loopback: { host: '127.0.0.1', port: 9999 } }])
    expect(parseTailscaleServeRootHolders(wrap('https://127.0.0.1:3000'), 443, target)).toEqual([
      { ours: false, loopback: { host: '127.0.0.1', port: 3000 } }
    ])
    expect(
      parseTailscaleServeRootHolders(wrap('http://127.0.0.1:3000/other-app'), 443, target)
    ).toEqual([{ ours: false, loopback: { host: '127.0.0.1', port: 3000 } }])
    expect(parseTailscaleServeRootHolders(wrap('http://127.0.0.1:3000abc'), 443, target)).toEqual([
      { ours: false }
    ])
    expect(parseTailscaleServeRootHolders(wrap('http://127.0.0.1:3000#frag'), 443, target)).toEqual(
      [{ ours: false, loopback: { host: '127.0.0.1', port: 3000 } }]
    )
    expect(
      parseTailscaleServeRootHolders(wrap('http://[0:0:0:0:0:0:0:1]:9999'), 443, target)
    ).toEqual([{ ours: false, loopback: { host: '::1', port: 9999 } }])
    expect(
      parseTailscaleServeRootHolders(
        JSON.stringify({ TCP: { '443': { TCPForward: '' } } }),
        443,
        target
      )
    ).toEqual([])
    expect(
      parseTailscaleServeRootHolders(wrap('http://127.0.0.1:3000', '443'), 443, target)
    ).toEqual([])

    const badPortCheck = await checkTailscaleServeRootHolder(443, target, {
      run: makeRunner(() => makeResult({ stdout: wrap('http://127.0.0.1:99999') })).run
    })
    expect(badPortCheck).toEqual({ ok: true, value: 'other' })

    const mixed = await checkTailscaleServeRootHolder(443, target, {
      run: makeRunner(() =>
        makeResult({
          stdout: JSON.stringify({
            TCP: { '443': { TCPForward: '127.0.0.1:9999' } },
            Web: { 'box.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:3000' } } } }
          })
        })
      ).run
    })
    expect(mixed).toEqual({ ok: true, value: 'other' })
  })

  it('handles stop retries, concurrent stop coalescing, localhost/trailing-dot stop, and bad DNSName before publish', async () => {
    let published = false
    const badDns = await manageTailscaleServe({
      localPort: 3000,
      run: makeRunner((spec) => {
        const args = spec.args ?? []
        if (args[0] === 'serve' && args[1] === 'status') {
          return makeResult({ stdout: 'null' })
        }
        if (args[0] === 'status') {
          return makeResult({
            stdout: JSON.stringify({
              BackendState: 'Running',
              Self: { DNSName: 'bad host name!', CapMap: { https: [] } }
            })
          })
        }
        if (args[0] === 'serve' && args[1] === '--bg') {
          published = true
        }
        return makeResult()
      }).run
    })
    expect(badDns.ok).toBe(false)
    expect(published).toBe(false)

    let statusCalls = 0
    let serveStatusCalls = 0
    let offCalls = 0
    let releaseConcurrentStop: (() => void) | undefined
    const firstStopStarted = new Promise<void>((resolve) => {
      releaseConcurrentStop = resolve
    })
    let gateConcurrentStop: (() => void) | undefined
    const { run } = makeRunner(async (spec) => {
      const args = spec.args ?? []
      if (args[0] === 'serve' && args[1] === 'status') {
        serveStatusCalls += 1
        if (serveStatusCalls === 3) {
          return makeResult({ stdout: '{corrupt' })
        }
        if (serveStatusCalls === 4) {
          releaseConcurrentStop?.()
          await new Promise<void>((resolve) => {
            gateConcurrentStop = resolve
          })
        }
        return makeResult({
          stdout: JSON.stringify({
            Web: { 'box.ts.net.:443': { Handlers: { '/': { Proxy: 'http://localhost:3000' } } } }
          })
        })
      }
      if (args[0] === 'status') {
        statusCalls += 1
        if (statusCalls === 2) {
          return makeResult({ timedOut: true, code: null })
        }
        return makeResult({
          stdout: JSON.stringify({
            BackendState: 'Running',
            Self: { DNSName: 'box.ts.net..', CapMap: { https: [] } }
          })
        })
      }
      if (args[0] === 'serve' && args.at(-1) === 'off') {
        offCalls += 1
      }
      return makeResult()
    })

    const handle = await manageTailscaleServe({ localPort: 3000, localHost: 'localhost', run })
    expect(handle.ok).toBe(true)
    if (!handle.ok) {
      return
    }
    expect((await handle.value.stop()).ok).toBe(false)
    expect((await handle.value.stop()).ok).toBe(false)
    const p1 = handle.value.stop()
    await firstStopStarted
    const p2 = handle.value.stop()
    gateConcurrentStop?.()
    expect(await Promise.all([p1, p2])).toEqual([
      { ok: true, value: true },
      { ok: true, value: true }
    ])
    expect(offCalls).toBe(1)
  })

  it('redacts JSON, quoted KV, single-dash flags, hyphenated keys, and insecure URL credentials', () => {
    const tk = joinPrefix('ts', 'key-auth-kPrefixed99')
    const samples: readonly (readonly [string, string])[] = [
      [`{"token":"jTok1","api_key":"jAk2","password":"jPw3"}`, 'jTok1'],
      [`{"Authorization":"Basic dXNlcjpwYXNz","Cookie":"sid=jCook4"}`, 'jCook4'],
      [`token="qTok5" api_key='qAk6' token: "qTok7"`, 'qTok5'],
      [`--auth-key="fSec8" --authkey='fSec9' -auth-key=fSec10 -authkey fSec11`, 'fSec11'],
      [`api-key=hAk12 auth-key=hAuth13 X-Api-Key: hHdr14 client_secret=cSec15`, 'hHdr14'],
      [`TS_AUTHKEY=envSec16 id_token=idSec17 foo_${tk}`, 'kPrefixed99'],
      [`https+insecure://user:insPw18@host/p?sig=s https://u:p@ssWord19@host/p`, 'ssWord19']
    ]
    for (const [input, needle] of samples) {
      expect(redactTailscaleStderr(input)).not.toContain(needle)
    }
  })

  it('strictly parses status, prefs, and Windows empty-PATH fallback', async () => {
    expect(
      parseTailscaleStatus(
        '{"BackendState":null,"Self":{"DNSName":".","TailscaleIPs":["::ffff:100.64.0.1","100.064.000.003"],"CapMap":{"https":null}}}'
      )
    ).toEqual({
      ok: true,
      value: {
        running: null,
        backendState: null,
        magicDnsName: null,
        tailnetIpv4Addresses: ['100.64.0.1'],
        httpsServeEnabled: false
      }
    })
    expect(parseTailscaleStatus('{"Self":{"CapMap":{"__proto__":{"https":[]}}}}')).toMatchObject({
      ok: true,
      value: { httpsServeEnabled: false }
    })
    expect(parseTailscalePrefs('{}')).toEqual({
      ok: true,
      value: { runSsh: false, wantRunning: false, sshEnabled: false }
    })
    expect(parseTailscalePrefs('{"RunSSH":true,"WantRunning":null}')).toEqual({
      ok: true,
      value: { runSsh: true, wantRunning: false, sshEnabled: false }
    })
    expect(
      await findTailscaleBinary({
        platform: 'win32',
        env: { PATH: '', Path: 'C:\\Tools' },
        checkExecutable: async (file) => file === 'C:\\Tools\\tailscale.exe'
      })
    ).toBe('C:\\Tools\\tailscale.exe')
  })
})
