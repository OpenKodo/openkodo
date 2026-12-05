import { describe, expect, it } from 'vitest'

import { OPENKODO_CONNECT_URL, openKodoHandoffCode, openKodoHandoffFromArgs } from './handoff-url'

const CODE = 'oP2Q4nWDINcbZ0D7J-8m2Rg8rx-hd914JaE-DR5zCuI'

describe('openKodo handoff URLs', () => {
  it('reads the code from the connect URL', () => {
    expect(openKodoHandoffCode(`openkodo://connect?code=${CODE}`)).toBe(CODE)
  })

  it('round-trips the redirect the browser sends', () => {
    expect(openKodoHandoffCode(`${OPENKODO_CONNECT_URL}?code=${encodeURIComponent(CODE)}`)).toBe(
      CODE
    )
  })

  it('rejects the malformed second-instance rebuild that broke Windows sign-in', () => {
    // index.ts used to rebuild `openkodo://openkodo/connect` and re-parse it, which returns
    // null and left the app stuck waiting for the browser.
    expect(openKodoHandoffCode(`openkodo://openkodo/connect?code=${CODE}`)).toBeNull()
  })

  it('ignores other openkodo links and missing codes', () => {
    expect(openKodoHandoffCode('openkodo://skill-share/abc')).toBeNull()
    expect(openKodoHandoffCode('openkodo://connect')).toBeNull()
    expect(openKodoHandoffCode('openkodo://connect?code=short')).toBeNull()
  })

  it('finds the URL inside second-instance argv', () => {
    expect(
      openKodoHandoffFromArgs(['/Applications/OpenKodo.app', `openkodo://connect?code=${CODE}`])
    ).toBe(CODE)
    expect(openKodoHandoffFromArgs(['--flag'])).toBeNull()
  })
})
