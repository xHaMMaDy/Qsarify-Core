import { timingSafeEqual } from "node:crypto"
import { headers } from "next/headers"

async function isApexProxyRequest() {
  const configured = process.env.QSARIFY_APEX_PROXY_TOKEN
  const supplied = (await headers()).get("x-hf-apex-token")
  if (!configured || !supplied) return false
  const expected = Buffer.from(configured)
  const actual = Buffer.from(supplied)
  return expected.length === actual.length && timingSafeEqual(expected, actual)
}

export async function getAuthOrigin(fallback: string) {
  if (await isApexProxyRequest()) return "https://qsarify.com"
  return fallback.replace(/\/+$/, "")
}
