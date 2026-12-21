/**
 * Calibre の Basic / Digest 認証ヘッダー計算と、認証付き fetch。
 *
 * アプリ側（app/services/api/digestAuth.ts / AuthenticateParser.ts）のロジックを
 * メインプロセス（Bun）から使うために移植したもの。md5 は node:crypto を使う
 * （Web 版の js-md5 依存を持ち込まない）。
 */

import { createHash } from "node:crypto"

// ── Authenticate ヘッダーのパース（RFC 7230 の params） ───────────────────────
type AuthParams = Record<string, string | string[]>

function parseAuthHeader(value: string): { scheme: string; params: AuthParams } {
  const idx = value.indexOf(" ")
  const scheme = idx === -1 ? value : value.slice(0, idx)
  const rest = idx === -1 ? "" : value.slice(idx + 1)
  const params: AuthParams = {}
  const re =
    /([a-zA-Z0-9._~+/-]+(?:=(?:[^"=\s,]+|"(?:[^"\\]|\\.)*"))?)(?:,|\s*$)/g
  let m: RegExpExecArray | null
  while ((m = re.exec(rest)) !== null) {
    const kv = m[1]
    const eq = kv.indexOf("=")
    if (eq === -1) {
      continue
    }
    let key = kv.slice(0, eq).trim()
    let val = kv.slice(eq + 1).trim()
    if (val.startsWith('"') && val.endsWith('"')) {
      val = val.slice(1, -1).replace(/\\"/g, '"')
    }
    if (key in params) {
      const prev = params[key]
      params[key] = Array.isArray(prev) ? [...prev, val] : [prev as string, val]
    } else {
      params[key] = val
    }
  }
  return { scheme: scheme.toLowerCase(), params }
}

type DigestChallenge = {
  realm: string
  nonce: string
  qop?: string
  algorithm?: string
  opaque?: string
}

/** WWW-Authenticate の Digest チャレンジを解析する（アプリ側 digestAuth と同じ形式）。 */
export function parseDigestChallenge(wwwAuthenticate: string): DigestChallenge | null {
  const { scheme, params } = parseAuthHeader(wwwAuthenticate)
  if (scheme !== "digest") return null
  const str = (key: string): string => {
    const v = params[key]
    if (Array.isArray(v)) return v[0] ?? ""
    return v ?? ""
  }
  const realm = str("realm")
  const nonce = str("nonce")
  if (!realm || !nonce) return null
  const qopRaw = str("qop")
  const qop = qopRaw ? qopRaw.split(",").map((s) => s.trim())[0] : undefined
  return {
    realm,
    nonce,
    qop,
    algorithm: str("algorithm") || "MD5",
    opaque: str("opaque") || undefined,
  }
}

function md5Hex(input: string): string {
  return createHash("md5").update(input, "utf8").digest("hex")
}

/** Digest 認証ヘッダーを計算する（RFC 7616・アプリ側 digestAuth と同じ入力/出力）。 */
export function computeDigestHeader(
  challenge: DigestChallenge,
  username: string,
  password: string,
  method: string,
  uri: string,
  nc: number,
  cnonce: string,
): string {
  const ncStr = nc.toString(16).padStart(8, "0")
  const ha1 = md5Hex(`${username}:${challenge.realm}:${password}`)
  const ha2 = md5Hex(`${method}:${uri}`)
  const response = challenge.qop
    ? md5Hex(`${ha1}:${challenge.nonce}:${ncStr}:${cnonce}:${challenge.qop}:${ha2}`)
    : md5Hex(`${ha1}:${challenge.nonce}:${ha2}`)

  let header = `Digest username="${username}", realm="${challenge.realm}", nonce="${challenge.nonce}", uri="${uri}", algorithm=${challenge.algorithm ?? "MD5"}, response="${response}"`
  if (challenge.qop) {
    header += `, qop=${challenge.qop}, nc=${ncStr}, cnonce="${cnonce}"`
  }
  if (challenge.opaque) {
    header += `, opaque="${challenge.opaque}"`
  }
  return header
}

function generateCnonce(): string {
  const bytes = new Uint8Array(8)
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Math.floor(Math.random() * 256)
  }
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
}

export type CalibreCredentials = {
  username: string
  password: string
}

/**
 * 認証付きで Calibre へリクエストする。認証方式は 401 の WWW-Authenticate で
 * 判別する（Basic / Digest）。認証情報が無い場合は素通しで 401 を返す。
 */
export async function fetchCalibre(
  url: string,
  init: RequestInit & { method?: "GET" | "POST" | "PUT" | "DELETE" },
  credentials: CalibreCredentials,
): Promise<Response> {
  const method = init.method ?? "GET"
  const allowUnauthorized = (res: Response) => res.status === 401
  const uri = new URL(url).pathname + new URL(url).search

  // 素通し → 401 ならチャレンジを見て認証ヘッダーを付けて再送
  const initial = await fetch(url, init)
  if (!allowUnauthorized(initial)) return initial

  const challenge = initial.headers.get("www-authenticate")
  if (!challenge || !credentials.username) return initial

  const digest = parseDigestChallenge(challenge)
  if (digest) {
    const cnonce = generateCnonce()
    const authHeader = computeDigestHeader(
      digest,
      credentials.username,
      credentials.password,
      method,
      uri,
      1,
      cnonce,
    )
    const retry = await fetch(url, {
      ...init,
      headers: { ...(init.headers as Record<string, string>), Authorization: authHeader },
    })
    if (retry.status === 401) {
      // nonce 切れ等で一度だけ認証を取り直す
      const again = retry.headers.get("www-authenticate")
      if (again) {
        const digest2 = parseDigestChallenge(again)
        if (digest2) {
          const authHeader2 = computeDigestHeader(
            digest2,
            credentials.username,
            credentials.password,
            method,
            uri,
            2,
            cnonce,
          )
          return fetch(url, {
            ...init,
            headers: { ...(init.headers as Record<string, string>), Authorization: authHeader2 },
          })
        }
      }
    }
    return retry
  }

  // Basic
  const token = Buffer.from(`${credentials.username}:${credentials.password}`, "utf8").toString(
    "base64",
  )
  return fetch(url, {
    ...init,
    headers: {
      ...(init.headers as Record<string, string>),
      Authorization: `Basic ${token}`,
    },
  })
}