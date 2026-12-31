import { Children, isValidElement, type ReactNode } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import { useResponsiveLayout } from '../../layout/responsive-layout'
import { radii, spacing } from '../../theme/mobile-theme'
import { themedStyleSheet, useThemedStyles } from '../../theme/themed-styles'
import { COMPUTER_TILE_HEIGHT } from './ComputerTile'

// Past this the names no longer fit side by side.
const ONE_COLUMN_FONT_SCALE = 1.35

export function useComputerColumns(): number {
  const { fontScale } = useWindowDimensions()
  const { isWideLayout } = useResponsiveLayout()
  return fontScale > ONE_COLUMN_FONT_SCALE ? 1 : isWideLayout ? 3 : 2
}

/** Rows of equal tiles; `after` takes the last row's free slot, or a row of its own. */
export function ComputerGrid({
  children,
  after
}: {
  children: ReactNode
  after?: (ownRow: boolean) => ReactNode
}) {
  const columns = useComputerColumns()
  const tiles = Children.toArray(children).filter(isValidElement)
  const ownRow = tiles.length % columns === 0
  const last = after?.(ownRow)
  const cells = last && !ownRow ? [...tiles, last] : tiles
  const rows = Array.from({ length: Math.ceil(cells.length / columns) }, (_, at) =>
    cells.slice(at * columns, (at + 1) * columns)
  )
  return (
    <View style={styles.grid}>
      {rows.map((row, at) => (
        <View key={at} style={styles.row}>
          {Array.from({ length: columns }, (_, column) => (
            <View key={column} style={styles.cell}>
              {row[column]}
            </View>
          ))}
        </View>
      ))}
      {last && ownRow ? <View style={styles.row}>{last}</View> : null}
    </View>
  )
}

export function ComputerTilePlaceholder({ revealed }: { revealed: boolean }) {
  const themed = useThemedStyles(placeholderSheet)
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[themed.tile, !revealed && themed.reserved]}
    />
  )
}

const styles = StyleSheet.create({
  grid: { gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md },
  cell: { flex: 1, minWidth: 0 }
})

const placeholderSheet = themedStyleSheet((colors) => ({
  reserved: { opacity: 0 },
  tile: {
    height: COMPUTER_TILE_HEIGHT,
    borderRadius: radii.surface,
    backgroundColor: colors.sheetGroup
  }
}))
