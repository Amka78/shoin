import type { MessageKey } from "@/i18n"
import type {
  Book,
  Category,
  FieldMetadataMap,
  MetadataSnapshotIn,
  TocItem,
} from "@/models/calibre"
import type { LoginType } from "./LoginModal"

export type { TocItem }

export type ModalStackParams = {
  ConnectModal: Record<string, never>
  CalibreRootModal: Record<string, never>
  ConfirmModal: {
    title?: string
    titleTx?: MessageKey
    message?: string
    messageTx?: MessageKey
    okTx?: MessageKey
    cancelTx?: MessageKey
    onOKPress?: () => void
    onCancelPress?: () => void
    onDismiss?: () => void
  }
  ErrorModal: {
    title?: string
    titleTx?: MessageKey
    message?: string
    messageTx?: MessageKey
  }
  FormatSelectModal: {
    title?: string
    titleTx?: MessageKey
    message?: string
    messageTx?: MessageKey
    formats: string[]
    onSelectFormat: (format: string) => void
  }
  LoginModal: { onLoginPress?: (data: LoginType) => void }
  BookDetailModal: {
    imageUrl: string
    /** imageUrl の取得に必要な認証ヘッダー（未指定時はヘッダーなしで表示） */
    imageHeaders?: Record<string, string>
    selectedBook?: Book
    fieldNameList?: string[]
    fieldMetadataList?: FieldMetadataMap
    onLinkPress?: (linkName: string) => void
    onOpenBook?: () => Promise<void>
    onDownloadBook?: () => Promise<void>
    onConvertBook?: () => void
    onEditBook?: () => void
    onRunCoverOcr?: () => void
    onDeleteBook?: () => void
    /** デスクトップ版のみ: 外部のスキャン編集アプリ（Mihiraki）で編集 */
    onEditWithMihiraki?: () => void
  }
  BookEditModal: {
    imageUrl: string
    /** imageUrl の取得に必要な認証ヘッダー（未指定時はヘッダーなしで表示） */
    imageHeaders?: Record<string, string>
    selectedBook?: Book
    fieldMetadataList?: FieldMetadataMap
    tagBrowser?: Category[]
    onOKPress?: (value: MetadataSnapshotIn, editFields: string[]) => unknown
  }
  BookOcrReviewModal: {
    imageUrl: string
  }
  ViewerAutoPageTurnSettingModal: {
    intervalMs: number
    onSave: (intervalMs: number) => void
  }
  BookConvertModal: {
    imageUrl: string
    selectedBook?: Book
    formats?: string[]
    onConvertComplete?: () => void
  }
  ViewerRatingModal: {
    initialRating: number
    onSubmit: (rating: number) => void | Promise<void>
  }
  BulkEditModal: {
    books: Book[]
    libraryId: string
    onComplete?: () => void
  }
  AnnotationModal: {
    selectedText?: string
    supportsHighlight?: boolean
    onSave: (params: { text?: string; notes: string; styleWhich: string }) => void
  }
  ReadingStatsModal: Record<string, never>
  UserPreferencesModal: Record<string, never>
  JobQueueModal: Record<string, never>
  AboutModal: Record<string, never>
  ReadingSettingsModal: {
    autoPageTurnIntervalMs: number
    onAutoPageTurnIntervalChange?: (intervalMs: number) => void
  }
  TocModal: {
    toc: TocItem
    onNavigate: (dest: string) => void
  }
  ColumnVisibilityModal: {
    columns: Array<{ key: string; label: string }>
    visibility: Record<string, boolean>
    onToggle: (key: string, visible: boolean) => void
  }
  SaveSearchModal: {
    initialName?: string
    editingName?: string
  }
  SavedSearchManagerModal: Record<string, never>
  /** 「Mihiraki で編集」: 外部のスキャン編集アプリで本を編集して Calibre へ書き戻す。 */
  MihirakiEditModal: {
    libraryId: string
    bookId: number
    /** 編集対象の形式（"EPUB" / "CBZ"。大文字） */
    format: string
    bookTitle: string
  }
}
