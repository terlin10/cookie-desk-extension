import { describe, expect, it } from 'vitest'
import { makeCookie } from './testing/fakes'
import { NOW, PAGE, setup } from './testing/harness'

const JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI0MiIsImlhdCI6MTc5NTg2MzYwMCwiZXhwIjoxNzk1ODc0NDAwfQ.sig_abc-123'

async function viewOf(value: string) {
  const { wb, view } = setup([makeCookie({ name: 'c', value })])
  await wb.load({ url: PAGE })
  return view('c')
}

describe('Cookie 工作台：值解碼', () => {
  it('JWT 分開解出 header 與 payload，exp、iat 附上絕對與相對時間', async () => {
    const v = await viewOf(JWT)

    expect(v.decoding).toEqual({
      format: 'jwt',
      header: '{\n  "alg": "HS256",\n  "typ": "JWT"\n}',
      payload: '{\n  "sub": "42",\n  "iat": 1795863600,\n  "exp": 1795874400\n}',
      times: [
        { claim: 'exp', at: NOW + 2 * 3_600_000, relative: { value: 2, unit: 'hour' }, expired: false },
        { claim: 'iat', at: NOW - 3_600_000, relative: { value: -1, unit: 'hour' }, expired: false },
      ],
    })
    expect(v.tags[0]).toEqual({ kind: 'format', format: 'jwt', emphasis: false })
  })

  it('value 本身是 JSON 時顯示格式化後的內容', async () => {
    const v = await viewOf('{"theme":"dark","ids":[1,2]}')

    expect(v.decoding).toEqual({ format: 'json', text: '{\n  "theme": "dark",\n  "ids": [\n    1,\n    2\n  ]\n}' })
    expect(v.tags[0]).toEqual({ kind: 'format', format: 'json', emphasis: false })
  })

  it('URL encode 解碼後是 JSON 時標成 URL→JSON，並格式化', async () => {
    const v = await viewOf('%7B%22theme%22%3A%22dark%22%2C%22ids%22%3A%5B1%2C2%5D%7D')

    expect(v.decoding).toEqual({ format: 'urlJson', text: '{\n  "theme": "dark",\n  "ids": [\n    1,\n    2\n  ]\n}' })
    expect(v.tags[0]).toEqual({ kind: 'format', format: 'urlJson', emphasis: false })
  })

  it('URL encode 解碼後不是 JSON 時顯示解碼後的文字', async () => {
    const v = await viewOf('hello%20world%2Fen')

    expect(v.decoding).toEqual({ format: 'url', text: 'hello world/en' })
  })

  it('Base64 解碼後是 JSON 時標成 Base64→JSON，並格式化', async () => {
    const v = await viewOf('eyJ1c2VyIjoiYW15IiwiYWRtaW4iOmZhbHNlfQ==')

    expect(v.decoding).toEqual({ format: 'base64Json', text: '{\n  "user": "amy",\n  "admin": false\n}' })
    expect(v.tags[0]).toEqual({ kind: 'format', format: 'base64Json', emphasis: false })
  })

  it('Base64 解碼後是可列印的文字時顯示該文字', async () => {
    const v = await viewOf('aGVsbG8gd29ybGQh')

    expect(v.decoding).toEqual({ format: 'base64', text: 'hello world!' })
  })

  it.each([
    ['一般字串', 'session-abc'],
    ['數字', '1234'],
    ['Base64 解碼後不是 UTF-8 文字', 'abcd'],
    ['Base64 解碼後含控制字元', 'AQID'],
    ['純量 JSON', 'true'],
    ['三段但 header 沒有 alg', 'eyJ0eXAiOiJKV1QifQ.eyJzdWIiOiI0MiJ9.sig'],
    ['三段但簽章不是 base64url', 'eyJhbGciOiJub25lIn0.eyJleHAiOjE3OTU4NjM2MDB9.a+b/c'],
  ])('%s無法解碼，也沒有格式 tag', async (_, value) => {
    const v = await viewOf(value)

    expect(v.decoding).toBeNull()
    expect(v.tags.map((t) => t.kind)).not.toContain('format')
  })

  it('解碼依畫面上的 value（含未儲存修改）', async () => {
    const { wb, view } = setup([makeCookie({ name: 'c', value: 'plain' })])
    await wb.load({ url: PAGE })

    await wb.edit(view('c').identity, { value: '[1]' })

    expect(view('c').decoding).toEqual({ format: 'json', text: '[\n  1\n]' })
  })

  it('JWT 的 exp 已經過去時標成已過期', async () => {
    // payload: {"exp":1795863600}，比 NOW 早 1 小時
    const v = await viewOf('eyJhbGciOiJub25lIn0.eyJleHAiOjE3OTU4NjM2MDB9.')

    expect(v.decoding).toMatchObject({
      format: 'jwt',
      times: [{ claim: 'exp', at: NOW - 3_600_000, relative: { value: -1, unit: 'hour' }, expired: true }],
    })
  })
})
