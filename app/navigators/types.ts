import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from "@react-navigation/native-stack"

import type { Link } from "../models/opds"

export type ViewerOpenRequest = {
  bookId: number
  libraryId: string
  format: string
}

export type BookFieldEditDatatype =
  | "text"
  | "int"
  | "float"
  | "comments"
  | "identifiers"
  | "multiple"

/** フィールド行タップで BookFieldEdit に渡す情報（onSave/initialValue は EditScreen 側で付与） */
export type BookFieldEditNavRequest = {
  title: string
  formPath: string
  datatype: BookFieldEditDatatype
  suggestions?: string[]
  textToValue?: string
  valueToText?: string
}

export type AppStackParamList = {
  Welcome: undefined
  Connect: undefined
  OPDSRoot: undefined
  CalibreRoot: undefined
  Library: undefined
  About: undefined
  Acquisition: {
    link: Link
  }
  Viewer: { request: ViewerOpenRequest } | undefined
  PDFViewer: { request: ViewerOpenRequest } | undefined
  BookDetail: {
    imageUrl: string
    onLinkPress: (query: string) => void
    onOpenBookAction?: () => void | Promise<void>
    onDownloadBookAction?: () => void | Promise<void>
    onDeleteBookAction?: () => void | Promise<void>
    onNavigateToBookConvert?: (params: { imageUrl: string }) => void
    onNavigateToBookEdit?: (params: { imageUrl: string }) => void
    onNavigateToBookOcr?: (params: { imageUrl: string }) => void
  }
  BookEdit: {
    imageUrl: string
    /** imageUrl の取得に必要な認証ヘッダー（未指定時はヘッダーなしで表示） */
    imageHeaders?: Record<string, string>
  }
  BulkEdit: {
    bookIds: number[]
    libraryId: string
    onComplete?: () => void
  }
  BookFieldEdit: {
    title: string
    formPath: string
    datatype: BookFieldEditDatatype
    initialValue: unknown
    suggestions?: string[]
    textToValue?: string
    valueToText?: string
    onSave: (value: unknown) => void
  }
  BookOcrReview: {
    imageUrl: string
  }
  BookConvert: {
    imageUrl: string
  }
  DetailSearch: {
    initialQuery: string
    onSearch: (query: string) => void
  }
}

export type AppStackScreenProps<T extends keyof AppStackParamList> = NativeStackScreenProps<
  AppStackParamList,
  T
>

export type ApppNavigationProp = NativeStackNavigationProp<AppStackParamList>
