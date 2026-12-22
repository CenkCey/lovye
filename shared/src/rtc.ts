export function gathered(pc: RTCPeerConnection, limit = 1500): Promise<string> {
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer)
      pc.removeEventListener('icegatheringstatechange', check)
      resolve(pc.localDescription?.sdp ?? '')
    }
    const check = () => {
      if (pc.iceGatheringState === 'complete') finish()
    }
    const timer = setTimeout(finish, limit)
    pc.addEventListener('icegatheringstatechange', check)
    check()
  })
}

export async function drained(channel: RTCDataChannel, limit = 4 * 1024 * 1024): Promise<void> {
  if (channel.bufferedAmount < limit) return
  channel.bufferedAmountLowThreshold = limit / 4
  await new Promise<void>((resolve, reject) => {
    const settle = () => {
      channel.removeEventListener('bufferedamountlow', settle)
      channel.removeEventListener('close', settle)
      if (channel.readyState === 'open') resolve()
      else reject(new Error('connection closed'))
    }
    channel.addEventListener('bufferedamountlow', settle)
    channel.addEventListener('close', settle)
  })
}

const VIDEO_CODEC = /^a=rtpmap:(\d+) (?:H264|H265|VP8|VP9|AV1)\//

export function withStartBitrate(sdp: string, kilobits: number): string {
  const hint = `x-google-start-bitrate=${kilobits}`
  const lines = sdp.split('\r\n')
  return lines
    .flatMap((line) => {
      const codec = VIDEO_CODEC.exec(line)?.[1]
      if (codec && !lines.some((l) => l.startsWith(`a=fmtp:${codec} `))) return [line, `a=fmtp:${codec} ${hint}`]
      const format = /^a=fmtp:(\d+) /.exec(line)?.[1]
      const isVideo = format !== undefined && lines.some((l) => VIDEO_CODEC.exec(l)?.[1] === format)
      return isVideo ? [`${line};${hint}`] : [line]
    })
    .join('\r\n')
}
