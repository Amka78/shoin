import { getPalette } from "@/theme"
import { DefaultTheme, type LinkingOptions, NavigationContainer } from "@react-navigation/native"
import { createNativeStackNavigator } from "@react-navigation/native-stack"
import { observer } from "mobx-react-lite"
import type React from "react"
import { useEffect, useRef, useState } from "react"
import { Platform, useColorScheme } from "react-native"
import type { AppStackParamList, AppStackScreenProps } from "./types"

import { modalConfig } from "@/components/Modals/ModalConfig"
import { useConvergence } from "@/hooks/useConvergence"
import { cacheBookImages } from "@/utils/bookImageCache"
import { getCalibreRequestBase } from "@/utils/calibreProxy"
import { isCalibreHtmlViewerFormat } from "@/utils/calibreHtmlViewer"
import { closeCurrentViewerWindow, isViewerWindow } from "@/utils/viewerWindow"
import { ModalProvider, createModalStack } from "react-native-modalfy"

const modalStack = createModalStack(modalConfig, {})
import Config from "../config"
import { useStores } from "../models"
import { ReadingHistoryModel } from "../models/calibre"
import {
  AboutScreen,
  AcquisitionScreen,
  BookConvertScreen,
  BookDetailScreen,
  BookEditScreen,
  BookFieldEditScreen,
  BookOcrReviewScreen,
  BulkEditScreen,
  CalibreRootScreen,
  ConnectScreen,
  DetailSearchScreen,
  LibraryScreen,
  OPDSRootScreen,
  ViewerScreen,
} from "../screens"
import { PDFViewerScreen } from "../screens/PDFViewerScreen/PDFViewerScreen"
import { ViewerErrorBoundary } from "../screens/ViewerScreen/ViewerErrorBoundary"
import { api } from "../services/api"
import { navigationRef, useBackButtonHandler } from "./navigationUtilities"
import { ResponsiveModalCoordinator } from "./ResponsiveModalCoordinator"

/**
 * This type allows TypeScript to know what routes are defined in this navigator
 * as well as what properties (if any) they might take when navigating to them.
 *
 * If no params are allowed, pass through `undefined`. Generally speaking, we
 * recommend using your MobX-State-Tree store(s) to keep application state
 * rather than passing state through navigation params.
 *
 * For more information, see this documentation:
 *   https://reactnavigation.org/docs/params/
 *   https://reactnavigation.org/docs/typescript#type-checking-the-navigator
 *   https://reactnavigation.org/docs/typescript/#organizing-types
 */

/**
 * Linking configuration for web routing.
 * This enables URL path synchronization with navigation states.
 */
const getLinking = (): LinkingOptions<AppStackParamList> => {
  return {
    prefixes: [""],
    config: {
      screens: {
        Connect: "connect",
        OPDSRoot: "opds",
        CalibreRoot: "calibre",
        Library: "library",
        About: "about",
        Acquisition: "acquisition",
        Viewer: "viewer",
        PDFViewer: "pdf-viewer",
        BookDetail: "book-detail",
        BookEdit: "book-edit",
        BookOcrReview: "book-ocr-review",
        BookConvert: "book-convert",
        DetailSearch: "detail-search",
      },
    },
  }
}

/**
 * This is a list of all the route names that will exit the app if the back button
 * is pressed while in that screen. Only affects Android.
 */
const exitRoutes = Config.exitRoutes

// Documentation: https://reactnavigation.org/docs/stack-navigator/
const Stack = createNativeStackNavigator<AppStackParamList>()

const ViewerRoute = (props: AppStackScreenProps<"Viewer">) => (
  <ViewerErrorBoundary
    onBackToLibrary={() => {
      // 別ウィンドウ（viewer）は戻り先の Library が無いのでウィンドウを閉じる
      if (isViewerWindow()) {
        void closeCurrentViewerWindow()
      } else {
        props.navigation.popTo("Library")
      }
    }}
  >
    <ViewerScreen />
  </ViewerErrorBoundary>
)

const PDFViewerRoute = (props: AppStackScreenProps<"PDFViewer">) => (
  <ViewerErrorBoundary
    onBackToLibrary={() => {
      if (isViewerWindow()) {
        void closeCurrentViewerWindow()
      } else {
        props.navigation.popTo("Library")
      }
    }}
  >
    <PDFViewerScreen />
  </ViewerErrorBoundary>
)

const AppStack = observer(function AppStack() {
  const { authenticationStore, settingStore } = useStores()
  const { isLarge } = useConvergence()
  const colorScheme = useColorScheme()
  const palette = getPalette(colorScheme === "dark" ? "dark" : "light")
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

  return (
    <Stack.Navigator
      id="AppStack"
      screenOptions={{
        headerShown: true,
        headerStyle: { backgroundColor: palette.surfaceStrong },
        headerTintColor: palette.textPrimary,
        headerTitleStyle: { color: palette.textPrimary },
        headerShadowVisible: false,
      }}
      initialRouteName={isLarge ? "Library" : "Connect"}
    >
      <Stack.Screen name="Connect" component={ConnectScreen} />
      <Stack.Screen name="OPDSRoot" component={OPDSRootScreen} />
      <Stack.Screen name="Acquisition" component={AcquisitionScreen} />
      <Stack.Screen name="CalibreRoot" component={CalibreRootScreen} />
      <Stack.Screen name="Library" component={LibraryScreen} />
      <Stack.Screen name="About" component={AboutScreen} />
      <Stack.Screen
        name="Viewer"
        component={ViewerRoute}
        options={{ statusBarHidden: true, headerShown: false }}
      />
      <Stack.Screen
        name="PDFViewer"
        component={PDFViewerRoute}
        options={{ statusBarHidden: true, headerShown: false }}
      />
      <Stack.Screen name="BookDetail" component={BookDetailScreen} />
      <Stack.Screen name="BookEdit" component={BookEditScreen} />
      <Stack.Screen name="BulkEdit" component={BulkEditScreen} />
      <Stack.Screen name="BookFieldEdit" component={BookFieldEditScreen} />
      <Stack.Screen name="BookOcrReview" component={BookOcrReviewScreen} />
      <Stack.Screen name="BookConvert" component={BookConvertScreen} />
      <Stack.Screen name="DetailSearch" component={DetailSearchScreen} />
    </Stack.Navigator>
  )
})

type NavigationProps = Partial<React.ComponentProps<typeof NavigationContainer>>

type ViewerRoute = "Viewer" | "PDFViewer"

type ViewerTabInfo = {
  route: ViewerRoute
  bookId?: number
  libraryId?: string
  format?: string
}

type NavigationLikeState = {
  index?: number
  routes?: Array<{
    name?: string
    state?: NavigationLikeState
  }>
}

const getRouteName = (navState?: NavigationLikeState): string => {
  if (!navState || !Array.isArray(navState.routes) || navState.routes.length === 0) {
    return ""
  }

  const routeIndex =
    typeof navState.index === "number" ? navState.index : navState.routes.length - 1
  const safeIndex = Math.min(Math.max(routeIndex, 0), navState.routes.length - 1)
  const route = navState.routes[safeIndex]
  const nestedState = route?.state
  if (nestedState) {
    return getRouteName(nestedState)
  }

  return typeof route?.name === "string" ? route.name : ""
}

const getViewerTabInfo = (): ViewerTabInfo | null => {
  if (Platform.OS !== "web" || typeof globalThis === "undefined") {
    return null
  }

  const location = (globalThis as { location?: Location }).location
  if (!location?.search) {
    return null
  }

  const params = new URLSearchParams(location.search)
  const rawRoute = params.get("viewerTab")
  const rawBookId = params.get("viewerBookId")
  const bookId = rawBookId ? Number(rawBookId) : undefined
  const libraryId = params.get("viewerLibraryId") ?? undefined
  const format = params.get("viewerFormat") ?? undefined

  if (!rawBookId && !libraryId && !format && !rawRoute) {
    return null
  }

  const route =
    rawRoute === "Viewer" || rawRoute === "PDFViewer"
      ? rawRoute
      : format === "PDF"
        ? "PDFViewer"
        : "Viewer"

  return {
    route,
    bookId: Number.isNaN(bookId) ? undefined : bookId,
    libraryId,
    format,
  }
}

const clearViewerTabRoute = () => {
  if (Platform.OS !== "web" || typeof globalThis === "undefined") {
    return
  }

  const location = (globalThis as { location?: Location }).location
  if (!location?.href) {
    return
  }

  const url = new URL(location.href)
  if (
    !url.searchParams.has("viewerTab") &&
    !url.searchParams.has("viewerBookId") &&
    !url.searchParams.has("viewerLibraryId") &&
    !url.searchParams.has("viewerFormat")
  ) {
    return
  }

  url.searchParams.delete("viewerTab")
  url.searchParams.delete("viewerBookId")
  url.searchParams.delete("viewerLibraryId")
  url.searchParams.delete("viewerFormat")
  globalThis.history?.replaceState({}, "", url.toString())
}

export const AppNavigator = observer(function AppNavigator(props: NavigationProps) {
  const { authenticationStore, calibreRootStore, settingStore } = useStores()
  const { isLarge } = useConvergence()
  const [pendingViewerInfo, setPendingViewerInfo] = useState<ViewerTabInfo | null>(null)
  const handlingViewerInfoRef = useRef(false)
  const colorScheme = useColorScheme()
  const palette = getPalette(colorScheme === "dark" ? "dark" : "light")
  const appTheme = {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
      background: palette.bg0,
      card: palette.surfaceStrong,
      text: palette.textPrimary,
      border: palette.borderSubtle,
      primary: palette.textPrimary,
      notification: palette.accent,
    },
  }

  useBackButtonHandler((routeName) => exitRoutes.includes(routeName))

  // biome-ignore lint/correctness/useExhaustiveDependencies: MST observable properties (userId, password) are accessible via observer(); pendingViewerInfo drives this effect
  useEffect(() => {
    if (!pendingViewerInfo || handlingViewerInfoRef.current) {
      return undefined
    }

    let cancelled = false
    handlingViewerInfoRef.current = true

    const resolveViewerInfo = async (): Promise<void> => {
      try {
        if (settingStore.api.baseUrl) {
          api.setUrl(settingStore.api.baseUrl)
        }

        if (authenticationStore.isAuthenticated && authenticationStore.token) {
          api.setCredentials(
            authenticationStore.userId,
            authenticationStore.password,
            authenticationStore.token,
          )
        }

        if (!calibreRootStore.libraryMap.size) {
          await calibreRootStore.initialize()
        }

        if (
          pendingViewerInfo.libraryId &&
          calibreRootStore.selectedLibrary?.id !== pendingViewerInfo.libraryId
        ) {
          if (calibreRootStore.libraryMap.has(pendingViewerInfo.libraryId)) {
            calibreRootStore.setLibrary(pendingViewerInfo.libraryId)
          }
        }

        const selectedLibrary = calibreRootStore.selectedLibrary
        if (!selectedLibrary) {
          if (!cancelled) {
            clearViewerTabRoute()
            setPendingViewerInfo(null)
          }
          return
        }

        if (pendingViewerInfo.bookId) {
          const bookIdKey = String(pendingViewerInfo.bookId)
          if (!selectedLibrary.books?.has(bookIdKey)) {
            await calibreRootStore.searchLibrary()
          }

          if (!selectedLibrary.books?.has(bookIdKey) && selectedLibrary.searchSetting) {
            selectedLibrary.searchSetting.setProp("query", `id:=${pendingViewerInfo.bookId}`)
            await calibreRootStore.searchLibrary()
          }

          if (selectedLibrary.books?.has(bookIdKey)) {
            selectedLibrary.setBook(pendingViewerInfo.bookId)
          }
        }

        const selectedBook = selectedLibrary.selectedBook
        if (!selectedBook) {
          if (!cancelled) {
            clearViewerTabRoute()
            setPendingViewerInfo(null)
          }
          return
        }

        const format =
          pendingViewerInfo.format ??
          (selectedBook.metaData?.formats?.length ? selectedBook.metaData.formats[0] : undefined)

        if (format && selectedBook.metaData) {
          selectedBook.metaData.setProp("selectedFormat", format)
        }

        if (pendingViewerInfo.route === "PDFViewer" || format === "PDF") {
          if (!cancelled) {
            navigationRef.navigate("PDFViewer" as never)
            clearViewerTabRoute()
            setPendingViewerInfo(null)
          }
          return
        }

        if (format) {
          const isHtmlViewerFormat = isCalibreHtmlViewerFormat(format)
          const history = calibreRootStore.readingHistories.find((value) => {
            return (
              value.libraryId === selectedLibrary.id &&
              value.bookId === selectedBook.id &&
              value.format === format
            )
          })

          if (isHtmlViewerFormat && selectedBook.path.length === 0) {
            await selectedBook.convert(format, selectedLibrary.id, async () => {})
          }

          if (!history) {
            await selectedBook.convert(format, selectedLibrary.id, async () => {
              const size = selectedBook.metaData?.size ?? 0
              const hash = selectedBook.hash ?? 0
              const bookImageList = isHtmlViewerFormat
                ? selectedBook.path.slice()
                : await cacheBookImages({
                    bookId: selectedBook.id,
                    format,
                    libraryId: selectedLibrary.id,
                    baseUrl: getCalibreRequestBase(settingStore.api.baseUrl ?? ""),
                    size,
                    hash,
                    pathList: selectedBook.path.slice(),
                  })

              const historyModel = ReadingHistoryModel.create({
                bookId: selectedBook.id,
                currentPage: 0,
                libraryId: selectedLibrary.id,
                cachedPath: bookImageList,
                format: format,
                serverPosFrac: selectedBook.manifestServerPosFrac ?? null,
                serverEpoch: selectedBook.manifestServerEpoch ?? null,
              })
              calibreRootStore.addReadingHistory(historyModel)
            })
          }
        }

        if (!cancelled) {
          navigationRef.navigate("Viewer" as never)
          clearViewerTabRoute()
          setPendingViewerInfo(null)
        }
      } catch (error) {
        if (!cancelled) {
          clearViewerTabRoute()
          setPendingViewerInfo(null)
        }
      } finally {
        if (!cancelled) {
          handlingViewerInfoRef.current = false
        }
      }
    }

    resolveViewerInfo()

    return () => {
      cancelled = true
    }
  }, [
    authenticationStore.getHeader,
    authenticationStore.isAuthenticated,
    authenticationStore.token,
    calibreRootStore,
    pendingViewerInfo,
    settingStore.api.baseUrl,
  ])

  return (
    <NavigationContainer
      {...props}
      ref={navigationRef}
      theme={/* colorScheme === "dark" ? DarkTheme : */ appTheme}
      linking={Platform.OS === "web" ? getLinking() : undefined}
      onStateChange={(state) => {
        props.onStateChange?.(state)
        const navState = state as NavigationLikeState | undefined

        const currentRoute = getRouteName(navState)
        if (pendingViewerInfo && currentRoute !== "Viewer" && currentRoute !== "PDFViewer") {
          clearViewerTabRoute()
          setPendingViewerInfo(null)
        }
      }}
      onReady={() => {
        const viewerInfo = getViewerTabInfo()
        if (viewerInfo && navigationRef.isReady()) {
          setPendingViewerInfo(viewerInfo)
        }

        if (isLarge && navigationRef.isReady()) {
          const currentRoute = navigationRef.getCurrentRoute()?.name
          if (currentRoute === "Connect" || currentRoute === "CalibreRoot") {
            navigationRef.resetRoot({ index: 0, routes: [{ name: "Library" }] })
          }
        }
      }}
    >
      <ModalProvider stack={modalStack}>
        <AppStack />
        <ResponsiveModalCoordinator />
      </ModalProvider>
    </NavigationContainer>
  )
})
