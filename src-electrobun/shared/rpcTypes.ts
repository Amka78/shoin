import type { RPCSchema } from "electrobun/bun"

export type AppRPCType = {
  bun: RPCSchema<{
    requests: {
      showNativeConfirm: {
        params: {
          title: string
          message: string
          okLabel: string
          cancelLabel: string
        }
        response: boolean
      }
      showNativeError: {
        params: {
          title: string
          message: string
        }
        response: void
      }
      // WebView の localStorage は Electrobun のローカルサーバーのポートが
      // 起動ごとに変わるため origin 単位のデータが引き継がれない。代わりに
      // メインプロセスのユーザーデータ領域へファイル保存して永続化する。
      storageGet: {
        params: {
          key: string
        }
        response: {
          value: string | null
        }
      }
      storageSet: {
        params: {
          key: string
          value: string
        }
        response: void
      }
      storageRemove: {
        params: {
          key: string
        }
        response: void
      }
      storageClear: {
        params: {}
        response: void
      }
      // ── Mihiraki 連携（デスクトップ版のみ）──────────────────────────────
      // 「Mihiraki で編集」: 作業フォルダへ書籍を取得 → mihiraki.exe を起動し、
      // プロセス終了後に書き出し（<title>_mihiraki.cbz|epub）を検出するジョブを開始する。
      // ジョブはバックグラウンドで進み、進行状況は mihirakiEditStatus でポーリングする。
      mihirakiEditStart: {
        params: {
          /** Calibre の接続元 URL（設定保存・プロキシを含まない実 URL） */
          baseUrl: string
          /** Calibre ログインユーザー（認証未設定なら空文字） */
          username: string
          /** Calibre ログインパスワード（認証未設定なら空文字） */
          password: string
          libraryId: string
          bookId: number
          /** 編集対象の形式（例: "EPUB" / "CBZ"） */
          format: string
          /** 本のタイトル（書き出しファイル名の照合に使う） */
          bookTitle: string
          /** Mihiraki 実行ファイル（mihiraki.exe）のパス */
          mihirakiPath: string
        }
        response: {
          jobId: string
          error?: string
        }
      }
      // 編集ジョブの進行状況のポーリング。
      // status: "downloading" → "editing"（mihiraki 起動済み）→ "exported"（書き出し検出）
      //   → "uploaded"（書き戻し完了）→ "error"（error に理由）
      // exportName / exportPath は "exported" 以降で編集後の書き出しファイルを指す。
      mihirakiEditStatus: {
        params: {
          jobId: string
        }
        response: {
          status: "downloading" | "editing" | "exported" | "uploaded" | "error"
          exportName?: string
          exportPath?: string
          error?: string
        }
      }
      // 書き出しファイルを Calibre の当該書籍の形式としてアップロードする（既存形式を置換）。
      // 完了は mihirakiEditStatus の "uploaded" / "error" で検知する。
      mihirakiEditWriteBack: {
        params: {
          jobId: string
        }
        response: {
          error?: string
        }
      }
      // 編集ジョブの破棄（キャンセル時）。作業フォルダの後片付けも行う。
      mihirakiEditCancel: {
        params: {
          jobId: string
        }
        response: void
      }
      // ── 別ウィンドウでの閲覧（デスクトップ版のみ）────────────────────────
      // ライブラリの本メニュー「別ウィンドウで開く」: 既存の URL deep-link
      // （?viewerTab=...&viewerBookId=...&viewerLibraryId=...&viewerFormat=...）付きの
      // 2 枚目の BrowserWindow を生成する。ウィンドウ側は AppNavigator の
      // deep-link 機構で Viewer / PDFViewer へ自動遷移する。
      openViewerWindow: {
        params: {
          libraryId: string
          bookId: number
          /** 開く形式（例: "EPUB" / "CBZ" / "PDF"）。PDF は PDFViewer を開く */
          format: string
          /** ウィンドウタイトルに使う本のタイトル（省略可） */
          bookTitle?: string
        }
        response: {
          ok: boolean
        }
      }
      // 別ウィンドウ自身の「戻る」ボタンから呼び、そのウィンドウを閉じる。
      // メインプロセスは windowId で該当ウィンドウを特定する。
      closeViewerWindow: {
        params: {
          windowId: string
        }
        response: void
      }
      // ── ダイアログの子ウィンドウ表示（デスクトップ版のみ）──────────────
      // ライブラリ行の「編集」等から、ダイアログ専用の 2 枚目 BrowserWindow を生成する。
      // ウィンドウ内は ?dialog=<dialogType>&windowId=<id> の deep-link でアプリが
      // DialogWindowRoot を起動し、dialogGetParams で引数を受け取ってモーダルを直接描画する。
      openDialogWindow: {
        params: {
          /** 描画するモーダル名（例: "BookEditModal"）とウィンドウタイトルに使う補助情報 */
          dialogType: string
          /** モーダル側へ渡すパラメータ（JSON シリアライズ可能な値のみ） */
          params: Record<string, unknown>
          /** ウィンドウ幅（未指定は 960）。本詳細のように内容サイズで開く場合に指定する */
          width?: number
          /** ウィンドウ高さ（未指定は 680） */
          height?: number
        }
        response: {
          ok: boolean
          dialogId?: string
        }
      }
      // ダイアログウィンドウの完了状態のポーリング。親ウィンドウ側から呼ぶ。
      // done を返した時点でメインプロセスは該当エントリを破棄する。
      dialogPollResult: {
        params: {
          dialogId: string
        }
        response: {
          status: "open" | "done"
          /** status === "done" のときの結果（dialogComplete が渡した値） */
          result?: Record<string, unknown>
        }
      }
      // ダイアログウィンドウ自身が起動後に自分のパラメータを取得する。
      dialogGetParams: {
        params: {
          windowId: string
        }
        response: {
          params: Record<string, unknown> | null
        }
      }
      // ダイアログウィンドウ自身が保存・キャンセル完了時に呼ぶ。result を登録して閉じる。
      dialogComplete: {
        params: {
          windowId: string
          result?: Record<string, unknown>
        }
        response: void
      }
    }
    messages: {}
  }>
  webview: RPCSchema<{
    requests: {}
    messages: {}
  }>
}
