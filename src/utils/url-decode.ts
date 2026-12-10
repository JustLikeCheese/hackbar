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
