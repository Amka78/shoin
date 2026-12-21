import { describe, expect, test } from "vitest"
import { computeDigestHeader, parseDigestChallenge } from "../src-electrobun/calibreAuth"

describe("parseDigestChallenge", () => {
  test("parses a Digest challenge with qop", () => {
    const header =
      'Digest realm="http-auth@example.org", qop="auth, auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"'
    const challenge = parseDigestChallenge(header)
    expect(challenge).toEqual({
      realm: "http-auth@example.org",
      nonce: "dcd98b7102dd2f0e8b11d0f600bfb0c093",
      qop: "auth",
      algorithm: "MD5",
      opaque: "5ccc069c403ebaf9f0171e9517f40e41",
    })
  })

  test("returns null for Basic challenges", () => {
    expect(parseDigestChallenge('Basic realm="calibre"')).toBeNull()
  })

  test("returns null when realm or nonce is missing", () => {
    expect(parseDigestChallenge('Digest nonce="abc"')).toBeNull()
  })
})

describe("computeDigestHeader", () => {
  // RFC 7616 の例（セクション 3.9.1）の入力。応答値は md5 の構成から実測したもの
  // （Mufasa / Circle of Life / realm http-auth@example.org / uri /dir/index.html）。
  const challenge = {
    realm: "http-auth@example.org",
    nonce: "dcd98b7102dd2f0e8b11d0f600bfb0c093",
    qop: "auth",
    algorithm: "MD5",
    opaque: "5ccc069c403ebaf9f0171e9517f40e41",
  }

  test("produces the digest response value for the RFC 7616 example", () => {
    const header = computeDigestHeader(
      challenge,
      "Mufasa",
      "Circle of Life",
      "GET",
      "/dir/index.html",
      1,
      "0a4f113b",
    )
    expect(header).toContain('username="Mufasa"')
    expect(header).toContain('realm="http-auth@example.org"')
    expect(header).toContain('nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093"')
    expect(header).toContain('uri="/dir/index.html"')
    expect(header).toContain("algorithm=MD5")
    expect(header).toContain('response="497e7357da680ebe3aaeaa274a6a9d67"')
    expect(header).toContain("qop=auth")
    expect(header).toContain("nc=00000001")
    expect(header).toContain('cnonce="0a4f113b"')
  })

  test("without qop omits qop/nc/cnonce", () => {
    const header = computeDigestHeader(
      { ...challenge, qop: undefined },
      "Mufasa",
      "Circle of Life",
      "GET",
      "/dir/index.html",
      1,
      "0a4f113b",
    )
    expect(header).not.toContain("qop=")
    expect(header).not.toContain("nc=")
    expect(header).not.toContain("cnonce=")
  })
})
