/**
 * Welcome to the main entry point of the app. In this file, we'll
 * be kicking off our app.
 *
 * Most of this file is boilerplate and you shouldn't need to modify
 * it very often. But take some time to look through and understand
 * what is going on here.
 *
 * The app navigation resides in ./app/navigators, so head over there
 * if you're interested in adding screens and navigators.
 */
import "./i18n"
import "./utils/ignoreWarnings"

import { useFonts } from "expo-font"
import React from "react"
import { Platform, View, useColorScheme } from "react-native"
import { SafeAreaProvider, initialWindowMetrics } from "react-native-safe-area-context"

import { GluestackUIProvider } from "@gluestack-ui/themed"
import { GestureHandlerRootView } from "react-native-gesture-handler"
import { ModalProvider, createModalStack } from "react-native-modalfy"
import { modalConfig } from "./components/Modals/ModalConfig"
import Config from "./config"
import { useInitialRootStore } from "./models"
import { AppNavigator, type NavigationStateLike, useNavigationPersistence } from "./navigators"
import { DialogWindowRoot } from "./navigators/DialogWindowNavigator"
import { ViewerWindowRoot } from "./navigators/ViewerWindowNavigator"
import { ErrorBoundary } from "./screens/ErrorScreen/ErrorBoundary"
import { customFontsToLoad, gluestackConfig } from "./theme"
import { isDialogWindow } from "./utils/dialogWindow"
import { installLogSink } from "./utils/logSink"
import { logger } from "./utils/logger"
import * as storage from "./utils/storage"
import { isViewerWindow } from "./utils/viewerWindow"
import { installWebViewportGuard } from "./utils/webViewportGuard"

const IS_STORYBOOK_ENABLED = process.env.EXPO_PUBLIC_STORYBOOK_ENABLED === "true"

// 開発中だけ、ログをローカルの受け口（logs/*.ndjson）へも流す。
// scripts/logSink.ts を起動していなければ自動で無効化されるので、本番・通常起動には影響しない。
installLogSink()

// ウィンドウレベルのスクロールバー出現 ↔ ウィンドウ尺寸変化のフィードバックを防ぐ。
installWebViewportGuard()

// TEMP DIAGNOSTIC: webp 本の初回画像 fetch 失敗の HTTP ステータス特定用。確認後に削除予定。
if (Platform.OS === "web" && typeof window !== "undefined") {
  const diagWindow = window as unknown as Record<string, unknown>
  if (!diagWindow.__fetchDiag) {
    diagWindow.__fetchDiag = true
    logger.debug("[webp-diag] fetch wrapper installed")
    const originalFetch = window.fetch.bind(window)
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      const isBookFile = url.includes("/book-file/")
      try {
        const response = await originalFetch(input, init)
        if (isBookFile) {
          logger.debug("[webp-diag] fetch response", {
            status: response.status,
            urlTail: url.slice(-60),
          })
        }
        return response
      } catch (error) {
        if (isBookFile) {
          logger.debug("[webp-diag] fetch threw", {
            message: String(error),
            urlTail: url.slice(-60),
          })
        }
        throw error
      }
    }
  }
}

// Set up Reactotron, which is a free desktop app for inspecting and debugging
// React Native apps. Learn more here: https://github.com/infinitered/reactotron
if (__DEV__) {
  const { setupReactotron } = require("./services/reactotron")
  setupReactotron({
    // clear the Reactotron window when the app loads/reloads
    clearOnLoad: true,
    // generally going to be localhost
    host: "localhost",
    // Reactotron can monitor AsyncStorage for you
    useAsyncStorage: true,
    // log the initial restored state from AsyncStorage
    logInitialState: true,
    // log out any snapshots as they happen (this is useful for debugging but slow)
    logSnapshots: false,
  })
}

export const NAVIGATION_PERSISTENCE_KEY = "NAVIGATION_STATE"

// ダイアログの子ウィンドウはフルアプリを起動しないため、自前の modal スタックを持つ。
// 詳細（BookDetailModal）のサブモーダル（変換・編集・OCR・Mihiraki・削除確認など）を
// このウィンドウ内に開くために使う。
const dialogModalStack = createModalStack(modalConfig, {})

interface AppProps {
  hideSplashScreen: () => Promise<void>
}

/**
 * 別ウィンドウ（viewer / ダイアログ）専用ルート共通のプロバイダ群。
 * フルアプリ（AppNavigator）と同じテーマ・エラーバウンダリを適用する。
 */
function SubWindowProviders({
  colorScheme,
  children,
}: {
  colorScheme: ReturnType<typeof useColorScheme>
  children: React.ReactNode
}) {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <GluestackUIProvider
          config={gluestackConfig}
          colorMode={colorScheme === "dark" ? "dark" : "light"}
        >
          <ErrorBoundary catchErrors={Config.catchErrors}>{children}</ErrorBoundary>
        </GluestackUIProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  )
}

/**
 * This is the root component of our app.
 */
function App(props: AppProps) {
  const { hideSplashScreen } = props
  const colorScheme = useColorScheme()
  const {
    initialNavigationState,
    onNavigationStateChange,
    isRestored: isNavigationStateRestored,
  } = useNavigationPersistence(
    {
      load: (key: string) =>
        // 別ウィンドウ（viewer / ダイアログ）は独自のナビゲーション状態を持たない。
        // 共有ストレージのメインウィンドウの NAVIGATION_STATE を復元・上書きしないため、
        // 読み込みは undefined、保存は no-op にする。
        isViewerWindow() || isDialogWindow()
          ? Promise.resolve(undefined)
          : (storage.load(key) as Promise<NavigationStateLike | undefined>),
      save: async (key, value) => {
        if (isViewerWindow() || isDialogWindow()) return
        await storage.save(key, value)
      },
    },
    NAVIGATION_PERSISTENCE_KEY,
  )

  const [areFontsLoaded] = useFonts(customFontsToLoad)

  React.useEffect(() => {
    logger.debug("App mounted", { dev: __DEV__, logLevel: logger.level })
  }, [])

  const { rehydrated } = useInitialRootStore(() => {
    // This runs after the root store has been initialized and rehydrated.

    logger.debug("Root store rehydrated")

    // If your initialization scripts run very fast, it's good to show the splash screen for just a bit longer to prevent flicker.
    // Slightly delaying splash screen hiding for better UX; can be customized or removed as needed,
    // Note: (vanilla Android) The splash-screen will not appear if you launch your app via the terminal or Android Studio. Kill the app and launch it normally by tapping on the launcher icon. https://stackoverflow.com/a/69831106
    // Note: (vanilla iOS) You might notice the splash-screen logo change size. This happens in debug/development mode. Try building the app for release.
    setTimeout(hideSplashScreen, 500)
  })

  React.useEffect(() => {
    if (rehydrated && isNavigationStateRestored && areFontsLoaded) {
      logger.debug("App ready", {
        rehydrated,
        navigationRestored: isNavigationStateRestored,
        fontsLoaded: areFontsLoaded,
      })
    }
  }, [rehydrated, isNavigationStateRestored, areFontsLoaded])

  // Before we show the app, we have to wait for our state to be ready.
  // In the meantime, don't render anything. This will be the background
  // color set in native by rootView's background color.
  // In iOS: application:didFinishLaunchingWithOptions:
  // In Android: https://stackoverflow.com/a/45838109/204044
  // You can replace with your own loading component if you wish.
  if (!rehydrated || !isNavigationStateRestored || !areFontsLoaded) return null

  // webモードではStorybookを無効化（ネイティブモジュールが存在しないため）
  if (IS_STORYBOOK_ENABLED && Platform.OS !== "web") {
    const StorybookUI = require("../.storybook/native").default
    return (
      <View style={{ flex: 1 }}>
        <StorybookUI />
      </View>
    )
  }

  // 別ウィンドウ（viewer）ではフルアプリ（AppNavigator）を起動しない。
  // Viewer / PDFViewer の単一画面スタックだけを表示する専用ルートを使う。
  if (isViewerWindow()) {
    return (
      <SubWindowProviders colorScheme={colorScheme}>
        <ViewerWindowRoot />
      </SubWindowProviders>
    )
  }

  // ダイアログの子ウィンドウ（?dialog=...&windowId=...）でもフルアプリを起動しない。
  // DialogWindowRoot が指定モーダル（BookEditModal / BookDetailModal）を直接描画する。
  // 詳細のサブモーダルをウィンドウ内に開くため、modalfy のスタックだけは用意する。
  if (isDialogWindow()) {
    return (
      <SubWindowProviders colorScheme={colorScheme}>
        <ModalProvider stack={dialogModalStack}>
          <DialogWindowRoot />
        </ModalProvider>
      </SubWindowProviders>
    )
  }

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <GluestackUIProvider
          config={gluestackConfig}
          colorMode={colorScheme === "dark" ? "dark" : "light"}
        >
          <ErrorBoundary catchErrors={Config.catchErrors}>
            <AppNavigator
              initialState={initialNavigationState}
              onStateChange={onNavigationStateChange}
            />
          </ErrorBoundary>
        </GluestackUIProvider>
      </GestureHandlerRootView>
    </SafeAreaProvider>
  )
}

export default App
