export type LimitedBodyResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; tooLarge: boolean }

export async function readLimitedRequestBody(
  request: Request,
  maxBytes: number,
): Promise<LimitedBodyResult> {
  if (!request.body) return { ok: false, tooLarge: false }

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break

      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {})
        return { ok: false, tooLarge: true }
      }

      chunks.push(value)
    }

    const bytes = new Uint8Array(totalBytes)
    let offset = 0
    for (const chunk of chunks) {
      bytes.set(chunk, offset)
      offset += chunk.byteLength
    }

    return { ok: true, bytes }
  } catch {
    return { ok: false, tooLarge: false }
  } finally {
    reader.releaseLock()
  }
}

export function fileMatchesMimeSignature(bytes: Uint8Array, type: string) {
  if (type === 'application/pdf') {
    return new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-'
  }

  if (type === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }

  if (type === 'image/png') {
    return bytes.slice(0, 8).join(',') === '137,80,78,71,13,10,26,10'
  }

  if (type === 'image/webp') {
    return bytes.slice(0, 4).join(',') === '82,73,70,70'
      && bytes.slice(8, 12).join(',') === '87,69,66,80'
  }

  return false
}
