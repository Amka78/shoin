import { NavigationContainer } from "@react-navigation/native"
import { createNativeStackNavigator } from "@react-navigation/native-stack"
import { observer } from "mobx-react-lite"
import { useEffect } from "react"
import type { AppStackParamList, AppStackScreenProps } from "./types"

import { modalConfig } from "@/components/Modals/ModalConfig"
import { closeCurrentViewerWindow, parseViewerWindowRequest } from "@/utils/viewerWindow"
import { ModalProvider, createModalStack } from "react-native-modalfy"

import { useStores } from "../models"
import { ViewerScreen } from "../screens"
import { PDFViewerScreen } from "../screens/PDFViewerScreen/PDFViewerScreen"
import { ViewerErrorBoundary } from "../screens/ViewerScreen/ViewerErrorBoundary"
import { api } from "../services/api"

const modalStack = createModalStack(modalConfig, {})

const ViewerStack = createNativeStackNavigator<AppStackParamList>()

const ViewerRoute = (props: AppStackScreenProps<"Viewer">) => (
  <ViewerErrorBoundary
    onBackToLibrary={() => {
      // 別ウィンドウ（viewer）は戻り先の Library が無いのでウィンドウを閉じる
      void closeCurrentViewerWindow()
    }}
  >
    <ViewerScreen />
  </ViewerErrorBoundary>
)

const PDFViewerRoute = (props: AppStackScreenProps<"PDFViewer">) => (
  <ViewerErrorBoundary
    onBackToLibrary={() => {
      void closeCurrentViewerWindow()
    }}
  >
    <PDFViewerScreen />
  </ViewerErrorBoundary>
)

/**
 * 別ウィンドウ（viewer）専用ルート。
 *
 * フルアプリ（AppNavigator）は起動せず、URL の deep-link パラメータ
 * （?viewerTab=...&viewerBookId=...&viewerLibraryId=...&viewerFormat=...）から
 * 組み立てた Viewer / PDFViewer の単一画面スタックだけを表示する。
 * アプリ起動 → Library → 遷移という動線が無いため、Library が一瞬でも表示されない。
 */
export const ViewerWindowRoot = observer(function ViewerWindowRoot() {
  const { authenticationStore, settingStore } = useStores()
  const parsed = parseViewerWindowRequest()

  // AppNavigator の AppStack と同様に API の URL / 認証情報を同期する。
  // biome-ignore lint/correctness/useExhaustiveDependencies: MST observable properties (userId, password) are accessible via observer(); the effect tracks isAuthenticated and token as the change triggers
  useEffect(() => {
    if (settingStore.api.baseUrl) {
      api.setUrl(settingStore.api.baseUrl)
    }

    if (authenticationStore.isAuthenticated) {
      api.setCredentials(
        authenticationStore.userId,
        authenticationStore.password,
        authenticationStore.token ?? "",
      )
    }
  }, [authenticationStore.isAuthenticated, authenticationStore.token, settingStore.api.baseUrl])

  if (!parsed) {
    return <InvalidViewerWindow />
  }

  const { route, request } = parsed

  return (
    <NavigationContainer>
      <ModalProvider stack={modalStack}>
        <ViewerStack.Navigator
          initialRouteName={route}
          screenOptions={{ headerShown: false, animation: "none" }}
        >
          <ViewerStack.Screen name="Viewer" component={ViewerRoute} initialParams={{ request }} />
          <ViewerStack.Screen
            name="PDFViewer"
            component={PDFViewerRoute}
            initialParams={{ request }}
          />
        </ViewerStack.Navigator>
      </ModalProvider>
    </NavigationContainer>
  )
})

/**
 * URL に有効なパラメータが無い場合のフォールバック。
 * このウィンドウはアプリ本体しか開かないため、自己完結で閉じる。
 */
function InvalidViewerWindow() {
  useEffect(() => {
    void closeCurrentViewerWindow()
  }, [])

  return null
}
