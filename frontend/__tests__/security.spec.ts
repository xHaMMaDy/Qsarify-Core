import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NextResponse } from 'next/server'
import { addSecurityHeaders } from '../lib/utils/security'

test('production pages allow the Cloudflare beacon script and HTTPS telemetry', () => {
  assert.equal(process.env.NODE_ENV, 'production', 'Run this test with NODE_ENV=production')
  const response = addSecurityHeaders(NextResponse.next())
  const header = response.headers.get('Content-Security-Policy')
  assert.ok(header)
  const directives = header.split(';').map(value => value.trim())
  assert.equal(directives.find(value => value.startsWith('script-src ')),
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://static.cloudflareinsights.com")
  assert.ok(directives.includes("connect-src 'self' https:"))
})
