import { gluestackConfig } from "@/theme"
import { styled } from "@gluestack-ui/themed"
import { type CSSProperties, type Ref, createElement } from "react"
import { useColorScheme } from "react-native"

export type DateTimePickerProps = {
  value?: string
  onChange: (date?: string) => void
  /** 入力欄の密度。テーブルのセルなど狭い場所では sm を使う */
  size?: "sm" | "md"
  testID?: string
  coreStyle?: CSSProperties
  ref?: Ref<HTMLInputElement>
}

// raw な <input> は gluestack のスタイル（InputField の color）を継承しないため、
// 兄弟の InputField と同じトークン色（$textLight900 / $textDark50）を実値で渡す。
const TEXT_COLOR_LIGHT = gluestackConfig.tokens.colors.textLight900
const TEXT_COLOR_DARK = gluestackConfig.tokens.colors.textDark50

// fontSize は gluestack の fontSizes トークン（sm: 14 / xl: 20）に合わせる。
const FONT_SIZE = { sm: 14, md: 20 } as const

const DateTimePickerCore = ({ ref, size = "md", testID, ...props }: DateTimePickerProps) => {
  const scheme = useColorScheme()
  const isDark = scheme === "dark"

  return createElement("input", {
    type: "date",
    "data-testid": testID,
    // 空文字で uncontrolled に切り替わらないよう、値なしでも "" を渡す
    value: props.value ? props.value.split("T")[0] : "",
    onChange: (event) => {
      if (event.target.value === "") {
        props.onChange(undefined)
      } else {
        props.onChange(new Date(event.target.value).toISOString())
      }
    },
    ref,
    style: {
      ...props.coreStyle,
      width: "100%",
      height: "100%",
      borderWidth: 0,
      marginLeft: 1.5,
      fontSize: FONT_SIZE[size],
      backgroundColor: "transparent",
      // color-scheme を合わせないとカレンダーのアイコン・ポップアップが
      // ブラウザ既定（ライト）のままになり、ダークテーマで浮く。
      colorScheme: isDark ? "dark" : "light",
      color: isDark ? TEXT_COLOR_DARK : TEXT_COLOR_LIGHT,
    },
  })
}

export const DateTimePicker = styled(DateTimePickerCore, {})
