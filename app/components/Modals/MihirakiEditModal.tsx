import { Button, Heading, Text } from "@/components"
import { useStores } from "@/models"
import {
  mihirakiEditCancel,
  mihirakiEditStart,
  mihirakiEditStatus,
  mihirakiEditWriteBack,
  type MihirakiEditStatus,
} from "@/utils/electrobunBridge"
import { HStack, Spinner, ScrollView, VStack } from "@gluestack-ui/themed"
import { observer } from "mobx-react-lite"
import { useCallback, useEffect, useRef, useState } from "react"
import type { ModalComponentProp } from "react-native-modalfy"
import { Body } from "./Body"
import { CloseButton } from "./CloseButton"
import { Header } from "./Header"
import { Footer } from "./ModalFooter"
import { Root } from "./Root"
import type { ModalStackParams } from "./Types"

export type MihirakiEditModalProps = ModalComponentProp<ModalStackParams, void, "MihirakiEditModal">

type PollStatus = MihirakiEditStatus & { jobId: string }

/**
 * 「Mihiraki で編集」: 外部のスキャン編集アプリ（Mihiraki）で本を編集し、
 * 書き出しファイルを Calibre へ書き戻すモーダル。
 *
 * フロー:
 *  1. ジョブ開始（メインプロセスが作業フォルダへ書籍を取得 → mihiraki.exe 起動）
 *  2. mihirakiEditStatus をポーリング（2 秒間隔）
 *  3. "exported"（Mihiraki 終了・書き出し検出）→ 書き戻し確認 → 書き戻し実行
 *  4. "uploaded" → 完了メッセージ → ライブラリ再読込
 */
export const MihirakiEditModal = observer((props: MihirakiEditModalProps) => {
  const { settingStore, authenticationStore, calibreRootStore } = useStores()
  const modal = props.modal
  const params = modal.params!

  const [job, setJob] = useState<PollStatus | null>(null)
  // exported 後に「書き戻す」を押した（書き戻し実行中・済み）
  const [confirmed, setConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const jobRef = useRef<string | null>(null)
  // 完了後に一度だけ後片付けを行うためのガード
  const settledRef = useRef(false)
  // props.modal は render ごとに変わりうるため、開始は 1 回だけに絞る
  const startedRef = useRef(false)

  const settle = useCallback(() => {
    if (settledRef.current) return
    settledRef.current = true
    const id = jobRef.current
    jobRef.current = null
    if (id) {
      void mihirakiEditCancel(id)
    }
    modal.closeModal()
  }, [modal])

  // ジョブ開始
  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    void (async () => {
      const mihirakiPath = settingStore.mihirakiPath
      if (!mihirakiPath) {
        modal.openModal("ConfirmModal", {
          titleTx: "mihirakiEdit.pathTitle",
          messageTx: "mihirakiEdit.pathMessage",
          okTx: "userPreferences.title",
        })
        settle()
        return
      }
      const baseUrl = settingStore.api.baseUrl
      if (!baseUrl) {
        modal.openModal("ErrorModal", {
          titleTx: "mihirakiEdit.errorTitle",
          messageTx: "mihirakiEdit.noConnection",
        })
        settle()
        return
      }

      const result = await mihirakiEditStart({
        baseUrl,
        username: authenticationStore.userId,
        password: authenticationStore.password,
        libraryId: params.libraryId,
        bookId: params.bookId,
        format: params.format,
        bookTitle: params.bookTitle,
        mihirakiPath,
      })
      if (result.error) {
        modal.openModal("ErrorModal", {
          titleTx: "mihirakiEdit.errorTitle",
          messageTx: "mihirakiEdit.startFailed",
        })
        settle()
        return
      }
      if (!result.jobId) {
        modal.openModal("ErrorModal", {
          titleTx: "mihirakiEdit.errorTitle",
          messageTx: "mihirakiEdit.startFailed",
        })
        settle()
        return
      }
      jobRef.current = result.jobId
      setJob({ jobId: result.jobId, status: "downloading" })
    })()
  }, [modal, settle, settingStore, authenticationStore, params])

  // ポーリング
  useEffect(() => {
    const timer = setInterval(() => {
      void (async () => {
        const id = jobRef.current
        if (!id) return
        const status = await mihirakiEditStatus(id)
        setJob({ jobId: id, ...status })
      })()
    }, 2000)
    return () => clearInterval(timer)
  }, [])

  // 書き戻し実行（確認後）
  useEffect(() => {
    if (!confirmed || !jobRef.current) return
    void (async () => {
      setBusy(true)
      try {
        const result = await mihirakiEditWriteBack(jobRef.current!)
        if (result.error) {
          modal.openModal("ErrorModal", {
            titleTx: "mihirakiEdit.errorTitle",
            message: result.error,
          })
        }
      } catch (error) {
        modal.openModal("ErrorModal", {
          titleTx: "mihirakiEdit.errorTitle",
          message: String(error),
        })
      } finally {
        setBusy(false)
      }
    })()
  }, [confirmed, modal])

  // uploaded 検知: 完了メッセージ → ライブラリ再読込 → ジョブ後片付け
  useEffect(() => {
    if (job?.status === "uploaded") {
      calibreRootStore.markTagBrowserDirty()
      modal.openModal("ConfirmModal", {
        titleTx: "mihirakiEdit.successTitle",
        messageTx: "mihirakiEdit.successMessage",
        okTx: "common.ok",
      })
      settle()
    }
  }, [job?.status, calibreRootStore, modal, settle])

  const status = job?.status ?? "downloading"
  const exportName = job?.exportName

  return (
    <Root>
      <Header>
        <Heading tx="mihirakiEdit.title" isTruncated={true} />
        <CloseButton
          onPress={() => {
            if (!busy) settle()
          }}
        />
      </Header>
      <Body>
        <ScrollView>
          <VStack space="md" padding="$2">
            {status === "downloading" || status === "editing" ? (
              <HStack space="sm" alignItems="center">
                <Spinner />
                <Text
                  tx={
                    status === "downloading" ? "mihirakiEdit.downloading" : "mihirakiEdit.editing"
                  }
                />
              </HStack>
            ) : null}
            {status === "exported" && !confirmed ? (
              <>
                <Text tx="mihirakiEdit.exportedMessage" />
                {exportName ? <Text fontWeight="$bold">{exportName}</Text> : null}
                <Text tx="mihirakiEdit.writeBackPrompt" />
              </>
            ) : null}
            {status === "error" ? <Text tx="mihirakiEdit.errorDetail">{job?.error}</Text> : null}
            {status === "uploaded" || (status === "exported" && confirmed) ? (
              <HStack space="sm" alignItems="center">
                <Spinner />
                <Text tx="mihirakiEdit.uploading" />
              </HStack>
            ) : null}
          </VStack>
        </ScrollView>
      </Body>
      <Footer>
        {status === "exported" && !confirmed ? (
          <HStack space="sm">
            <Button
              onPress={() => setConfirmed(true)}
              isDisabled={busy}
              testID="mihiraki-writeback-button"
              tx="mihirakiEdit.writeBack"
            />
            <Button
              onPress={() => {
                modal.openModal("ConfirmModal", {
                  titleTx: "mihirakiEdit.title",
                  messageTx: "mihirakiEdit.skipWriteBackMessage",
                  okTx: "common.ok",
                  onOKPress: () => settle(),
                })
              }}
              tx="common.cancel"
              marginLeft="$1"
            />
          </HStack>
        ) : (
          <HStack space="sm">
            <Button
              onPress={settle}
              isDisabled={busy}
              tx={status === "error" ? "common.ok" : "common.cancel"}
            />
          </HStack>
        )}
      </Footer>
    </Root>
  )
})
