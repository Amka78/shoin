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

import { useDeleteBook } from "@/hooks/useDeleteBook"
import { useDownloadBook } from "@/hooks/useDownloadBook"
import { useOpenViewer } from "@/hooks/useOpenViewer"
import { useStores } from "@/models"
import { api } from "@/services/api"
import { logger } from "@/utils/logger"
import { observer } from "mobx-react-lite"
import { Body } from "./Body"
import { CloseButton } from "./CloseButton"
import { Header } from "./Header"
import { Root } from "./Root"
import type { ModalStackParams } from "./Types"

export type BookDetailModalProps = ModalComponentProp<ModalStackParams, void, "BookDetailModal">

export const BookDetailModal = observer((props: BookDetailModalProps) => {
  const { calibreRootStore } = useStores()
  const openViewerHook = useOpenViewer()
  const deleteBookHook = useDeleteBook()
  const downloadBookHook = useDownloadBook()

  const selectedLibrary = calibreRootStore.selectedLibrary!
  const selectedBook = selectedLibrary.selectedBook!

  const onOpenBook = async () => {
    await openViewerHook.execute(props.modal as UsableModalProp<ModalStackParams>)
    props.modal.closeModal()
  }

  const onDownloadBook = async () => {
    await downloadBookHook.execute(props.modal as UsableModalProp<ModalStackParams>)
  }

  const onEditBook = () => {
    props.modal.openModal("BookEditModal", {
      imageUrl: props.modal.params!.imageUrl ?? "",
    })
  }

  const onRunCoverOcr = () => {
    props.modal.openModal("BookOcrReviewModal", {
      imageUrl: api.getBookThumbnailUrl(selectedBook.id, selectedLibrary.id, "1200x1600"),
    })
  }

  const onDeleteBook = async () => {
    await deleteBookHook.execute(props.modal as UsableModalProp<ModalStackParams>)
  }
  return (
    <BookDetailModalTemplate
      modal={{
        ...props.modal,
        params: {
          ...props.modal.params,
          imageUrl: props.modal.params?.imageUrl ?? "",
          selectedBook: selectedBook,
          fieldNameList: selectedLibrary.bookDisplayFields,
          fieldMetadataList: selectedLibrary.fieldMetadataList,
          onOpenBook,
          onDownloadBook,
          onDeleteBook,
          onEditBook,
          onRunCoverOcr,
        } as ModalStackParams["BookDetailModal"],
      }}
    />
  )
})

export type BookDetailModalTemplateProps = ModalComponentProp<
  ModalStackParams,
  object,
  "BookDetailModal"
>

export function BookDetailModalTemplate(props: BookDetailModalTemplateProps) {
  logger.debug("BookDetailModal params", props.modal.params)
  return (
    <Root>
      <Header>
        <Heading isTruncated={true}>{props.modal.params!.selectedBook!.metaData!.title}</Heading>
        <CloseButton
          onPress={() => {
            props.modal.closeModal()
          }}
        />
      </Header>
      <Body>
        <HStack space="md">
          <Box>
            <BookImageItem source={props.modal.params!.imageUrl ?? ""} />
          </Box>
          <VStack flex={1}>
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
