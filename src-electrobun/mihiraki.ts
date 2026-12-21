/**
 * Mihiraki（外部編集アプリ）との連携ジョブ。
 *
 * - 作業フォルダ（%APPDATA%/com.electrobun.shoin/mihiraki-work/<jobId>/）を作成し、
 *   Calibre から編集対象の形式（epub/cbz）を取得して `book.<ext>` として保存する
 * - mihiraki.exe を起動し、プロセス終了を待つ
 * - 終了後、作業フォルダをスキャンして書き出しファイル（<title>_mihiraki.cbz|epub）を検出する
 * - 書き戻しは cdb/set-fields の added_formats（data URL）+ removed_formats で
 *   既存形式を置換する（アプリ側 api.editBook と同じ形）
 */

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs"
import { basename, extname, join } from "node:path"

export type MihirakiEditRequest = {
  baseUrl: string
  username: string
  password: string
  libraryId: string
  bookId: number
  format: string
  bookTitle: string
  mihirakiPath: string
}

export type MihirakiJobState = {
  status: "downloading" | "editing" | "exported" | "uploaded" | "error"
  exportName?: string
  exportPath?: string
  error?: string
}

export class MihirakiJob {
  readonly jobId: string
  readonly workDir: string
  private state: MihirakiJobState = { status: "downloading" }
  private proc: ReturnType<typeof Bun.spawn> | null = null
  /** ジョブ開始時に渡されたリクエスト（書き戻しで認証・本情報を再使用する） */
  private request: MihirakiEditRequest | null = null

  constructor(jobId: string, workRoot: string) {
    this.jobId = jobId
    this.workDir = join(workRoot, jobId)
  }

  getState(): MihirakiJobState {
    return { ...this.state }
  }

  /**
   * ダウンロード → Mihiraki 起動 → 終了待ち → 書き出し検出までを非同期で実行する。
   * RPC から fire-and-forget で呼ばれる（ポーリングは mihirakiEditStatus）。
   */
  async run(req: MihirakiEditRequest): Promise<void> {
    this.request = req
    try {
      mkdirSync(this.workDir, { recursive: true })

      // 1. Calibre から編集対象の形式を取得して作業フォルダへ保存
      const ext = req.format.toLowerCase()
      const bookPath = join(this.workDir, `book.${ext}`)
      const downloadUrl = `${req.baseUrl.replace(/\/+$/, "")}/get/${encodeURIComponent(
        req.format,
      )}/${req.bookId}/${encodeURIComponent(req.libraryId)}`
      const { fetchCalibre } = await import("./calibreAuth")
      const res = await fetchCalibre(downloadUrl, { method: "GET" }, {
        username: req.username,
        password: req.password,
      })
      if (!res.ok) {
        this.state = {
          status: "error",
          error: `書籍の取得に失敗しました（HTTP ${res.status}）`,
        }
        return
      }
      const bytes = new Uint8Array(await res.arrayBuffer())
      await Bun.write(bookPath, bytes)
      this.state = { status: "editing" }

      // 2. Mihiraki を起動して終了を待つ
      this.proc = Bun.spawn({
        cmd: [req.mihirakiPath, bookPath],
        cwd: this.workDir,
        stdout: "ignore",
        stderr: "pipe",
      })
      const stderr = (await new Response(this.proc.stderr).text()).trim()
      const code = await this.proc.exited
      this.proc = null
      if (code !== 0) {
        this.state = {
          status: "error",
          error:
            `Mihiraki が異常終了しました（code ${code}）` +
            (stderr ? `\n${stderr.slice(-500)}` : ""),
        }
        return
      }

      // 3. 書き出しファイル（<title>_mihiraki.cbz|epub）を検出する
      const exportPath = await this.detectExport()
      if (!exportPath) {
        this.state = {
          status: "error",
          error:
            "書き出しファイルが見つかりません。Mihiraki で「書き出し」を行ってから終了してください",
        }
        return
      }
      this.state = {
        status: "exported",
        exportName: basename(exportPath),
        exportPath,
      }
    } catch (error) {
      console.error("[mihiraki] job failed", error)
      this.state = { status: "error", error: String(error) }
    }
  }

  /**
   * 書き出しファイルを Calibre の当該書籍の形式としてアップロードする（既存形式を置換）。
   * 完了後に exported → uploaded へ遷移し、作業フォルダを削除する。
   */
  async writeBack(): Promise<void> {
    const req = this.request
    if (!req) {
      this.state = { status: "error", error: "ジョブの情報がありません" }
      return
    }
    const exportPath = this.state.exportPath
    if (!exportPath || !existsSync(exportPath)) {
      this.state = {
        status: "error",
        error: "書き出しファイルが見つかりません",
      }
      return
    }
    try {
      const bytes = readFileSync(exportPath)
      const ext = extname(exportPath).slice(1).toLowerCase()
      const mime = ext === "epub" ? "application/epub+zip" : "application/zip"
      const dataUrl = `data:${mime};base64,${bytes.toString("base64")}`
      const setName = basename(exportPath)

      // アプリ側 editBook と同じ cdb/set-fields を使い、既存形式を置き換える
      const url = `${req.baseUrl.replace(/\/+$/, "")}/cdb/set-fields/${req.bookId}/${encodeURIComponent(
        req.libraryId,
      )}`
      const { fetchCalibre } = await import("./calibreAuth")
      const res = await fetchCalibre(
        url,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            changes: {
              removed_formats: [req.format],
              added_formats: [
                {
                  ext,
                  data_url: dataUrl,
                  name: setName,
                  size: bytes.length,
                  type: mime,
                },
              ],
            },
            loaded_book_ids: [req.bookId],
          }),
        },
        { username: req.username, password: req.password },
      )
      if (!res.ok) {
        const body = (await res.text()).slice(0, 500)
        this.state = {
          status: "error",
          error: `Calibre への書き戻しに失敗しました（HTTP ${res.status}）${body ? `: ${body}` : ""}`,
        }
        return
      }
      this.state = { ...this.state, status: "uploaded" }
      this.cleanup()
    } catch (error) {
      console.error("[mihiraki] write-back failed", error)
      this.state = { status: "error", error: String(error) }
    }
  }

  /** キャンセル: 起動中の Mihiraki を終了し、作業フォルダを片付ける。 */
  kill(): void {
    try {
      this.proc?.kill()
    } catch {
      // すでに終了済み
    }
    this.cleanup()
  }

  /** 作業フォルダを削除する（書き戻し完了後 or キャンセル時）。 */
  cleanup(): void {
    try {
      rmSync(this.workDir, { recursive: true, force: true })
    } catch (error) {
      console.error("[mihiraki] cleanup failed", error)
    }
  }

  /** 作業フォルダ内の書き出しファイル（<title>_mihiraki.cbz|epub）を最新の 1 件返す。 */
  private async detectExport(): Promise<string | null> {
    if (!existsSync(this.workDir)) return null
    const files = readdirSync(this.workDir).filter((f) => {
      const m = /_mihiraki\.(cbz|epub)$/i.test(f)
      return m && statSync(join(this.workDir, f)).isFile()
    })
    if (files.length === 0) return null
    files.sort((a, b) => statSync(join(this.workDir, b)).mtimeMs - statSync(join(this.workDir, a)).mtimeMs)
    return join(this.workDir, files[0])
  }
}