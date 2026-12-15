const RATE = 22050
const SECONDS = 6
const melody = [0, 7, 9, 12, 4, 9, 7, 4, 2, 9, 11, 14, 7, 11, 9, 7] as const

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ track: string }> }
) {
  const { track } = await params
  const variant = Number(track)
  if (!/^\d{1,2}$/.test(track) || variant < 1 || variant > 28) {
    return new Response(null, { status: 404 })
  }

  const samples = RATE * SECONDS
  const wav = new ArrayBuffer(44 + samples * 2)
  const data = new DataView(wav)

  function writeText(offset: number, text: string) {
    for (let index = 0; index < text.length; index += 1) {
      data.setUint8(offset + index, text.charCodeAt(index))
    }
  }

  writeText(0, 'RIFF')
  data.setUint32(4, wav.byteLength - 8, true)
  writeText(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, 1, true)
  data.setUint32(24, RATE, true)
  data.setUint32(28, RATE * 2, true)
  data.setUint16(32, 2, true)
  data.setUint16(34, 16, true)
  writeText(36, 'data')
  data.setUint32(40, samples * 2, true)

  const pulse = SECONDS / melody.length
  const root = 130.81 * 2 ** ((variant % 5) / 12)

  for (let sample = 0; sample < samples; sample += 1) {
    const time = sample / RATE
    const step = Math.floor(time / pulse)
    const phase = time - step * pulse
    const degree = melody[(step + variant) % melody.length]
    const frequency = root * 2 ** (degree / 12)
    const pluck = Math.min(1, phase * 90) * Math.exp(-7 * phase)
    const lead =
      Math.sin(2 * Math.PI * phase * frequency) +
      0.24 * Math.sin(4 * Math.PI * phase * frequency)
    const bass = Math.sin(Math.PI * time * root) * 0.22
    const fade = Math.min(1, time * 8, (SECONDS - time) * 5)
    data.setInt16(
      44 + sample * 2,
      Math.round(12000 * fade * (lead * pluck + bass)),
      true
    )
  }

  return new Response(wav, {
    headers: {
      'Content-Type': 'audio/wav',
      'Content-Length': String(wav.byteLength),
      'Cache-Control': 'public, max-age=86400',
    },
  })
}
