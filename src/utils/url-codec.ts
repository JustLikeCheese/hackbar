/**
 * Decodes %XX sequences so a URL is readable, while keeping the request the
 * same when it is sent again. These stay encoded:
 *
 * - control characters (%00-%1F, %7F): browsers strip or reject them in URLs
 * - "%", "&", "#" and "+" ("+" is a space for most servers)
 * - any character in `keepAlso`
 * - bytes that are not valid UTF-8, such as %df in wide-byte injection
 */
export function safeUrlDecode(text: string, keepAlso = ''): string {
  const keep = new Set(Array.from('%&#+' + keepAlso, ch => ch.charCodeAt(0)))

  return text.replace(/(?:%[0-9a-fA-F]{2})+/g, run => {
    const tokens = run.match(/%[0-9a-fA-F]{2}/g)!
    const bytes = tokens.map(token => parseInt(token.slice(1), 16))
    let result = ''

    for (let i = 0; i < bytes.length; ) {
      const byte = bytes[i]

      if (byte < 0x80) {
        const isControl = byte < 0x20 || byte === 0x7f
        result +=
          isControl || keep.has(byte) ? tokens[i] : String.fromCharCode(byte)
        i++
        continue
      }

      // Length of the UTF-8 sequence this byte starts (0: not a lead byte)
      const length =
        byte >= 0xc2 && byte <= 0xdf
          ? 2
          : byte >= 0xe0 && byte <= 0xef
            ? 3
            : byte >= 0xf0 && byte <= 0xf4
              ? 4
              : 0

      if (length && i + length <= bytes.length) {
        try {
          result += decodeURIComponent(tokens.slice(i, i + length).join(''))
          i += length
          continue
        } catch {
          // Invalid continuation bytes: keep the lead byte encoded
        }
      }

      result += tokens[i]
      i++
    }

    return result
  })
}

/**
 * Decodes a whole URL with safeUrlDecode. In the part before the query string,
 * "/" and "?" also stay encoded: decoded they would change the path or start
 * the query string.
 */
export function safeUrlDecodeWholeUrl(url: string) {
  const index = url.search(/[?#]/)
  if (index < 0) {
    return safeUrlDecode(url, '/?')
  }
  return (
    safeUrlDecode(url.slice(0, index), '/?') + safeUrlDecode(url.slice(index))
  )
}

/* Encoding: the reverse of the above */

const HEX_PAIR = /^[0-9a-fA-F]{2}$/

function percentEncode(char: string) {
  const code = char.charCodeAt(0)
  if (char.length === 1 && code < 0x80) {
    return '%' + code.toString(16).toUpperCase().padStart(2, '0')
  }
  try {
    return encodeURIComponent(char)
  } catch {
    return char // A lone surrogate cannot be encoded
  }
}

/** Percent-encodes every character `keep` rejects, leaving %XX as it is. */
function encodeExcept(text: string, keep: RegExp) {
  let result = ''
  for (let i = 0; i < text.length; ) {
    if (text[i] === '%' && HEX_PAIR.test(text.slice(i + 1, i + 3))) {
      result += text.slice(i, i + 3)
      i += 3
      continue
    }
    const char = String.fromCodePoint(text.codePointAt(i)!)
    result += keep.test(char) ? char : percentEncode(char)
    i += char.length
  }
  return result
}

/**
 * Encodes a query string while keeping its structure: unreserved characters,
 * "&", "=", "+", existing %XX and line breaks (from Split) stay as they are.
 * Everything else is encoded, such as "'" -> %27, " " -> %20, "#" -> %23.
 */
export function safeUrlEncode(text: string) {
  return encodeExcept(text, /^[A-Za-z0-9\-_.~&=+\r\n]$/)
}

/**
 * Encodes the part of a URL before the query string: only what cannot appear
 * in a path as is (spaces, quotes, "<", ">", non-ASCII...) is encoded.
 */
export function safeUrlEncodePath(text: string) {
  return encodeExcept(text, /^[A-Za-z0-9\-_.~!$&'()*+,;=:@/\r\n]$/)
}

/** Encodes a whole URL: the path with safeUrlEncodePath, the rest with safeUrlEncode. */
export function safeUrlEncodeWholeUrl(url: string) {
  const index = url.search(/[?#]/)
  if (index < 0) {
    return safeUrlEncodePath(url)
  }
  // Keep the "?" (or "#") that starts the query string / fragment
  return (
    safeUrlEncodePath(url.slice(0, index)) +
    url[index] +
    safeUrlEncode(url.slice(index + 1))
  )
}
