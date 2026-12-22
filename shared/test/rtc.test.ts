import assert from 'node:assert/strict'
import test from 'node:test'
import { withStartBitrate } from '../src/index.ts'

test('every video codec gets the start bitrate and audio is untouched', () => {
  const sdp = ['a=rtpmap:96 VP8/90000', 'a=rtpmap:102 H264/90000', 'a=fmtp:102 packetization-mode=1', 'a=rtpmap:111 opus/48000/2', 'a=fmtp:111 useinbandfec=1', ''].join('\r\n')
  assert.deepEqual(withStartBitrate(sdp, 5000).split('\r\n'), [
    'a=rtpmap:96 VP8/90000',
    'a=fmtp:96 x-google-start-bitrate=5000',
    'a=rtpmap:102 H264/90000',
    'a=fmtp:102 packetization-mode=1;x-google-start-bitrate=5000',
    'a=rtpmap:111 opus/48000/2',
    'a=fmtp:111 useinbandfec=1',
    '',
  ])
})
