import { createHash, randomBytes } from 'node:crypto'

const XS_ALPHABET = 'A4NjFqYu5wPHsO0XTdDgMa2r1ZQocVte9UJBvk6/7=yRnhISGKblCWi+LpfE8xzm3'
const B64_LOOKUP = [
  'Z', 'm', 's', 'e', 'r', 'b', 'B', 'o', 'H', 'Q', 't', 'N', 'P', '+', 'w', 'O',
  'c', 'z', 'a', '/', 'L', 'p', 'n', 'g', 'G', '8', 'y', 'J', 'q', '4', '2', 'K',
  'W', 'Y', 'j', '0', 'D', 'S', 'f', 'd', 'i', 'k', 'x', '3', 'V', 'T', '1', '6',
  'I', 'l', 'U', 'A', 'F', 'M', '9', '7', 'h', 'E', 'C', 'v', 'u', 'R', 'X', '5'
] as const

const XS_COMMON_FINGERPRINT =
  'I38rHdgsjopgIvesdVwgIC+oIELmBZ5e3VwXLgFTIxS3bqwErFeexd0ekncAzMFYnqthIhJeSBMDKutRI3KsYorWHPtGrbV0P9WfIi/eWc6eYqtyQApPI37ekmR6QL+5Ii6sdneeSfqYHqwl2qt5B0DBIx+PGDi/sVtkIxdsxuwr4qtiIhuaIE3e3LV0I3VTIC7e0utl2ADmsLveDSKsSPw5IEvsiVtJOqw8BuwfPpdeTFWOIx4TIiu6ZPwrPut5IvlaLbgs3qtxIxes1VwHIkumIkIyejgsY/WTge7eSqte/D7sDcpipedeYrDtIC6eDVw2IENsSqtlnlSuNjVtIvoekqt3cZ7sVo4gIESyIhE2HfquIxhnqz8gIkIfoqwkICqWJ73sdlOeVPw3IvAe0fgedfVtIi5s3IcA2utAIiKsidvekZNeTPt4nAOeWPwEIvkLcA0eSuwuLB/sDqweI3RrIxE5Luwwaqw+rekhZANe1MNe0PwjIveskDoeSmrvIiAsfI/sxBidIkve3PwlIhQk2VtqOqt1IxesTVtjIk0siqwdIh/sjut3wutnsPw5ICclI3l4wA4jwIAsWVw4IE4qIhOsSqtZBbTt/A0ejjp1IkGPGutKoqw3I3OexqtYQL5eicAs3phwIhos3BOs3utscPwaICJsWPwUIigekeqLIxKsSedsSuwFIv3eiqt5Q0ioI3RPIx0ekl5s306sWjJe1qwMICQqIEqmqqw9IiHKIxOeSe88pMKeiVw6IxHIqPwmodveVANsxVtNaVtcI3PiIhp2mutyrqwHI3OsfI6e1uwmpqtnIhSNbutlIxcrm/c9Ii/sfdosS9geVPwttPtNIiVcI3AsfqtYIEAe0SYxIv+aez8GIvpBICde1PwSaqtz+qtMIkPIIhes3AAe6PwlprFMICF4yqtmZVtQIxDwI38ZIi+fIh/e3rvskbkUwVwGIvI68PwaoqwMIE3ekfPkIkZf/B7eDVtpHPtW+AiieduWIkMkguwRIx6sWeY9IxQMPuwqI3MeQPtSrPtWIEP6IvzlICzgZPwDIiLKIhosxuw6sjmFIEG4IC6sfn3s3qwXIv4BIELEalIYIvMS/lh4Ihes0L0eDqwJIE3sxqtwICWgIC/sSuw4Iv+bQqwlIC/sklWmpqteePtPIv6eYqtoIhAsS9bYIE5sDrKsVPtew00s0VwHoMdsfVt4IxesiYKeTVtoIhH3IkTvePwNObRtI36sduwsr/ee6SM7'

const CRC_POLY = 3988292384
const CRC_TABLE: number[] = (() => {
  const table = new Array<number>(256)
  for (let o = 256; o--; ) {
    let t = o
    for (let n = 8; n--; ) {
      t = (1 & t) !== 0 ? (t >>> 1) ^ CRC_POLY : t >>> 1
    }
    table[o] = t >>> 0
  }
  return table
})()

const mcr = (input: string): number => {
  let n = -1
  for (let i = 0; i < input.length; i += 1) {
    n = (CRC_TABLE[255 & (n ^ input.charCodeAt(i))] ?? 0) ^ (n >>> 8)
  }
  return ~n ^ CRC_POLY
}

const encodeUtf8Bytes = (value: string): number[] => {
  const encoded = encodeURIComponent(value)
  const bytes: number[] = []
  for (let i = 0; i < encoded.length; i += 1) {
    const ch = encoded.charAt(i)
    if (ch === '%') {
      bytes.push(parseInt(encoded.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      bytes.push(ch.charCodeAt(0))
    }
  }
  return bytes
}

const tripletToBase64 = (value: number): string =>
  (B64_LOOKUP[(value >> 18) & 63] ?? '') +
  (B64_LOOKUP[(value >> 12) & 63] ?? '') +
  (B64_LOOKUP[(value >> 6) & 63] ?? '') +
  (B64_LOOKUP[value & 63] ?? '')

const b64Encode = (bytes: number[]): string => {
  const len = bytes.length
  const extra = len % 3
  const chunks: string[] = []
  const maxChunkLength = 16383
  const mainLen = len - extra

  for (let start = 0; start < mainLen; start += maxChunkLength) {
    const end = Math.min(start + maxChunkLength, mainLen)
    const parts: string[] = []
    for (let i = start; i < end; i += 3) {
      const triplet =
        (((bytes[i] ?? 0) << 16) & 0xff0000) +
        (((bytes[i + 1] ?? 0) << 8) & 0x00ff00) +
        ((bytes[i + 2] ?? 0) & 0x0000ff)
      parts.push(tripletToBase64(triplet))
    }
    chunks.push(parts.join(''))
  }

  if (extra === 1) {
    const last = bytes[len - 1] ?? 0
    chunks.push(`${B64_LOOKUP[last >> 2] ?? ''}${B64_LOOKUP[(last << 4) & 63] ?? ''}==`)
  } else if (extra === 2) {
    const last = ((bytes[len - 2] ?? 0) << 8) + (bytes[len - 1] ?? 0)
    chunks.push(
      `${B64_LOOKUP[last >> 10] ?? ''}${B64_LOOKUP[(last >> 4) & 63] ?? ''}${B64_LOOKUP[(last << 2) & 63] ?? ''}=`
    )
  }

  return chunks.join('')
}

const customBase64 = (ascii: string): string => {
  let out = ''
  let index = 0
  while (index < ascii.length) {
    const b1 = ascii.charCodeAt(index++)
    const b2 = ascii.charCodeAt(index++)
    const b3 = ascii.charCodeAt(index++)
    const c1 = b1 >> 2
    const c2 = ((3 & b1) << 4) | (b2 >> 4)
    let c3 = ((15 & b2) << 2) | (b3 >> 6)
    let c4 = 63 & b3
    if (Number.isNaN(b2)) {
      c3 = 64
      c4 = 64
    } else if (Number.isNaN(b3)) {
      c4 = 64
    }
    out +=
      XS_ALPHABET.charAt(c1) +
      XS_ALPHABET.charAt(c2) +
      XS_ALPHABET.charAt(c3) +
      XS_ALPHABET.charAt(c4)
  }
  return out
}

export const extractCookieValue = (cookieHeader: string | undefined, name: string): string | undefined => {
  if (!cookieHeader) return undefined
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${escaped}=([^;]*)`))
  return match?.[1]?.trim() || undefined
}

export const buildXsCommon = (a1: string | null | undefined): string => {
  const payload = {
    s0: 5,
    s1: '',
    x0: '1',
    x1: '4.1.4',
    x2: 'Windows',
    x3: 'ratlin-shell',
    x4: '0.0.971',
    x5: a1 ?? null,
    x6: '',
    x7: '',
    x8: XS_COMMON_FINGERPRINT,
    x9: mcr(XS_COMMON_FINGERPRINT),
    x10: 0,
    x11: 'lite'
  }
  return b64Encode(encodeUtf8Bytes(JSON.stringify(payload)))
}

export interface PgySignResult {
  'X-s': string
  'X-t': string
}

export const signPgyRequest = (
  url: URL | string,
  body?: string,
  timestamp: number = Date.now()
): PgySignResult => {
  const parsed = typeof url === 'string' ? new URL(url) : url
  let signInput = parsed.pathname
  if (parsed.searchParams.toString()) signInput += parsed.search
  if (body !== undefined && body !== '') signInput += body
  const digest = createHash('md5').update(`${timestamp}test${signInput}`).digest('hex')
  return {
    'X-s': customBase64(digest),
    'X-t': String(timestamp)
  }
}

const getHeaderCaseInsensitive = (
  headers: Record<string, string | string[]>,
  targetName: string
): string | undefined => {
  const lower = targetName.toLowerCase()
  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() === lower) {
      return Array.isArray(value) ? value.join('; ') : value
    }
  }
  return undefined
}

export interface SignedReplayHeadersInput {
  url: URL | string
  capturedHeaders: Record<string, string | string[]>
  body?: string
  cookieOverride?: string
  timestamp?: number
  traceId?: string
}

export const buildSignedReplayHeaders = ({
  url,
  capturedHeaders,
  body,
  cookieOverride,
  timestamp = Date.now(),
  traceId = randomBytes(8).toString('hex')
}: SignedReplayHeadersInput): Record<string, string | string[]> => {
  const capturedCookie = getHeaderCaseInsensitive(capturedHeaders, 'cookie')
  const effectiveCookie = cookieOverride ?? capturedCookie
  const capturedA1 = extractCookieValue(capturedCookie, 'a1')
  const effectiveA1 = extractCookieValue(effectiveCookie, 'a1')
  const capturedXsCommon = getHeaderCaseInsensitive(capturedHeaders, 'x-s-common')
  const shouldRebuildXsCommon =
    !capturedXsCommon || (Boolean(effectiveA1) && effectiveA1 !== capturedA1)

  const stripNames = new Set([
    'host',
    'content-length',
    'accept-encoding',
    'x-s',
    'x-t',
    'x-b3-traceid'
  ])
  if (cookieOverride !== undefined) stripNames.add('cookie')
  if (shouldRebuildXsCommon) stripNames.add('x-s-common')

  const headers: Record<string, string | string[]> = {}
  for (const [name, value] of Object.entries(capturedHeaders)) {
    if (name.startsWith(':') || stripNames.has(name.toLowerCase())) continue
    headers[name] = value
  }

  const sign = signPgyRequest(url, body, timestamp)
  headers['X-s'] = sign['X-s']
  headers['X-t'] = sign['X-t']
  headers['x-b3-traceid'] = traceId
  if (shouldRebuildXsCommon && effectiveA1) {
    headers['X-S-Common'] = buildXsCommon(effectiveA1)
  }
  if (cookieOverride !== undefined) {
    headers.Cookie = cookieOverride
  }
  headers['accept-encoding'] = 'identity'
  if (body !== undefined) {
    headers['content-length'] = String(Buffer.byteLength(body))
  }

  return headers
}
