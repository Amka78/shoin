import {
  BookDetailFieldList,
  BookDetailMenu,
  BookImageItem,
  Box,
  HStack,
  Heading,
  VStack,
} from "@/components"
import type { ModalComponentProp, UsableModalProp } from "react-native-modalfy"

import { useBookDetailActions } from "@/hooks/useBookDetailActions"
import { useOpenViewer } from "@/hooks/useOpenViewer"
import { useStores } from "@/models"
import { observer } from "mobx-react-lite"
import { Body } from "./Body"
import { CloseButton } from "./CloseButton"
import { Header } from "./Header"
import { Root } from "./Root"
import type { ModalStackParams } from "./Types"

/** 詳細の表紙サイズ。デスクトップでは表紙と項目を 2 カラムに並べて大きく見せる。 */
const DETAIL_COVER_WIDTH = 320
const DETAIL_COVER_HEIGHT = 400
/** メニュー（アイコン 9 個）と項目行が収まる右カラムの最小幅 */
const DETAIL_FIELD_MIN_WIDTH = 320

export type BookDetailModalProps = ModalComponentProp<ModalStackParams, void, "BookDetailModal">

export const BookDetailModal = observer((props: BookDetailModalProps) => {
  const openViewerHook = useOpenViewer()

  const openBook = async () => {
    await openViewerHook.execute(props.modal as UsableModalProp<ModalStackParams>)
  }

  return (
    <BookDetailModalContent
      modal={props.modal as UsableModalProp<ModalStackParams>}
      detailParams={props.modal.params}
      imageUrl={props.modal.params?.imageUrl ?? ""}
      imageHeaders={props.modal.params?.imageHeaders}
      openBook={openBook}
      closeDetail={() => {
        props.modal.closeModal()
      }}
    />
  )
})

export type BookDetailModalContentProps = {
  /** サブモーダルを開くための modal API */
  modal: UsableModalProp<ModalStackParams>
  /** 開いた側から渡された詳細パラメータ（項目クリック時の onLinkPress など） */
  detailParams?: ModalStackParams["BookDetailModal"]
  imageUrl: string
  imageHeaders?: Record<string, string>
  openBook: () => Promise<void> | void
  closeDetail: () => void
  /** ダイアログの子ウィンドウ表示: タイトル・閉じるボタンを出さず、ウィンドウ全体を埋める。 */
  presentation?: "window"
}

/**
 * 本の詳細の本体。詳細モーダル（親ウィンドウ）とダイアログの子ウィンドウの
 * 両方から、表示する本とメニュー操作を揃えて使う。
 */
export const BookDetailModalContent = observer(function BookDetailModalContent(
  props: BookDetailModalContentProps,
) {
  const { calibreRootStore } = useStores()
  const selectedLibrary = calibreRootStore.selectedLibrary
  const selectedBook = selectedLibrary?.selectedBook

  const actions = useBookDetailActions({
    modal: props.modal,
    imageUrl: props.imageUrl,
    imageHeaders: props.imageHeaders,
    closeDetail: props.closeDetail,
    openBook: props.openBook,
  })

  if (!selectedLibrary || !selectedBook) return null

  return (
    <BookDetailModalTemplate
      presentation={props.presentation}
      modal={{
        ...(props.modal as unknown as ModalComponentProp<
          ModalStackParams,
          object,
          "BookDetailModal"
        >["modal"]),
        params: {
          ...(props.detailParams ?? {}),
          imageUrl: props.imageUrl,
          imageHeaders: props.imageHeaders,
          selectedBook,
          fieldNameList: selectedLibrary.bookDisplayFields,
          fieldMetadataList: selectedLibrary.fieldMetadataList,
          onOpenBook: actions.onOpenBook,
          onDownloadBook: actions.onDownloadBook,
          onConvertBook: actions.onConvertBook,
          onEditBook: actions.onEditBook,
          onRunCoverOcr: actions.onRunCoverOcr,
          onDeleteBook: actions.onDeleteBook,
          onEditWithMihiraki: actions.canEditWithMihiraki ? actions.onEditWithMihiraki : undefined,
        },
      }}
    />
  )
})

export type BookDetailModalTemplateProps = ModalComponentProp<
  ModalStackParams,
  object,
  "BookDetailModal"
> & {
  /** ダイアログの子ウィンドウ表示（ウィンドウのタイトルバー側に閉じるボタンがあるため
   * コンポーネント側のタイトル・閉じるボタンは出さない）。 */
  presentation?: "window"
}

export function BookDetailModalTemplate(props: BookDetailModalTemplateProps) {
  const isWindow = props.presentation === "window"
  const imageUrl = props.modal.params!.imageUrl ?? ""
  const imageHeaders = props.modal.params!.imageHeaders
  const coverSource = imageHeaders ? { uri: imageUrl, headers: imageHeaders } : imageUrl

  return (
    // デスクトップでは表示項目（表紙＋メニュー＋項目）に合わせた幅に縮め、
    // 画面いっぱいの大きなダイアログにしない。狭い画面では 96% で頭打ちにする。
    <Root
      {...(isWindow
        ? { embedded: true }
        : {
            width: "auto",
            maxWidth: "96%",
            maxHeight: "92%",
            testID: "book-detail-modal-content",
          })}
    >
      {isWindow ? null : (
        <Header>
          <Heading isTruncated={true}>{props.modal.params!.selectedBook!.metaData!.title}</Heading>
          <CloseButton
            onPress={() => {
              props.modal.closeModal()
            }}
          />
        </Header>
      )}
      <Body flex={1} minHeight={0}>
        <HStack space="lg" flex={1} minHeight={0} alignItems="flex-start">
          <Box flexShrink={0}>
            <BookImageItem
              source={coverSource}
              coverWidth={DETAIL_COVER_WIDTH}
              coverHeight={DETAIL_COVER_HEIGHT}
            />
          </Box>
          {/* 幅は自動（内容に合わせる）。右カラムは潰れないよう最小幅を持たせ、
              表紙と同じ高さで固定して項目一覧をその中でスクロールさせる */}
          <VStack
            flex={1}
            minWidth={DETAIL_FIELD_MIN_WIDTH}
            style={{ height: DETAIL_COVER_HEIGHT }}
            testID="book-detail-fields"
          >
            <BookDetailMenu
              onOpenBook={props.modal.params!.onOpenBook!}
              onDownloadBook={props.modal.params!.onDownloadBook!}
              onConvertBook={props.modal.params!.onConvertBook!}
              onEditBook={props.modal.params!.onEditBook!}
              onRunCoverOcr={props.modal.params!.onRunCoverOcr!}
              onDeleteBook={props.modal.params!.onDeleteBook!}
              onEditWithMihiraki={props.modal.params!.onEditWithMihiraki}
            />
            <BookDetailFieldList
              book={props.modal.params!.selectedBook!}
              fieldNameList={props.modal.params!.fieldNameList!}
              fieldMetadataList={props.modal.params!.fieldMetadataList!}
              fillHeight
              alignment="start"
              onFieldPress={(query) => {
                if (props.modal.params!.onLinkPress) {
                  props.modal.params!.onLinkPress(query)
                  props.modal.closeModal()
                }
              }}
            />
          </VStack>
        </HStack>
      </Body>
    </Root>
  )
}
