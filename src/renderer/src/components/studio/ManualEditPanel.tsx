// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import type React from 'react'
import { MousePointerClick } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useTranslate } from '@/i18n/use-translate'
import type { ManualEditStyles, SelectedElementSnapshot } from '../../../../shared/studio'
import {
  InspectorSection,
  SpacingQuadBox,
  StyleColorField,
  StyleSelectField,
  StyleTextField
} from './ManualEditFields'
import { ManualEditFooter } from './ManualEditFooter'
import type { StudioSaver } from './save-to-code/SaveToCodeCard'
import './studio.css'

export type ManualEditPanelProps = {
  selected: SelectedElementSnapshot | null
  effectiveStyles: ManualEditStyles
  effectiveText: string
  hasElementEdits: boolean
  pendingEditCount: number
  saver?: StudioSaver
  onChangeStyles: (styles: Partial<ManualEditStyles>) => void
  onChangeText: (value: string) => void
  onResetElement: () => void
  onResetAll: () => void
  onCopyCss: () => Promise<boolean> | boolean
  onCopyForAgent: () => Promise<boolean> | boolean
}

const DISPLAY_VALUES = ['block', 'flex', 'inline-flex', 'grid', 'inline-block', 'inline', 'none']
const FLEX_DIR_VALUES = ['row', 'column', 'row-reverse', 'column-reverse']
const JUSTIFY_VALUES = ['flex-start', 'center', 'flex-end', 'space-between', 'space-around']
const ALIGN_VALUES = ['stretch', 'flex-start', 'center', 'flex-end', 'baseline']
const WEIGHT_VALUES = ['300', '400', '500', '600', '700', '800']
const TEXT_ALIGN_VALUES = ['left', 'center', 'right', 'justify']
const BORDER_STYLE_VALUES = ['none', 'solid', 'dashed', 'dotted']

function cssOptions(values: readonly string[]): { value: string; name: string }[] {
  return values.map((value) => ({ value, name: value }))
}

export function ManualEditPanel({
  selected,
  effectiveStyles,
  effectiveText,
  hasElementEdits,
  pendingEditCount,
  saver,
  onChangeStyles,
  onChangeText,
  onResetElement,
  onResetAll,
  onCopyCss,
  onCopyForAgent
}: ManualEditPanelProps): React.JSX.Element {
  const t = useTranslate()

  const axes = {
    top: t('perient.studio.edit.axisTop', 'T'),
    right: t('perient.studio.edit.axisRight', 'R'),
    bottom: t('perient.studio.edit.axisBottom', 'B'),
    left: t('perient.studio.edit.axisLeft', 'L')
  }

  const handlePaddingSide = (side: 'top' | 'right' | 'bottom' | 'left', value: string): void => {
    const key =
      side === 'top'
        ? 'paddingTop'
        : side === 'right'
          ? 'paddingRight'
          : side === 'bottom'
            ? 'paddingBottom'
            : 'paddingLeft'
    onChangeStyles({ [key]: value })
  }

  const handleMarginSide = (side: 'top' | 'right' | 'bottom' | 'left', value: string): void => {
    const key =
      side === 'top'
        ? 'marginTop'
        : side === 'right'
          ? 'marginRight'
          : side === 'bottom'
            ? 'marginBottom'
            : 'marginLeft'
    onChangeStyles({ [key]: value })
  }

  const handleBorderWidth = (value: string): void => {
    const next: Partial<ManualEditStyles> = {
      borderTopWidth: value,
      borderRightWidth: value,
      borderBottomWidth: value,
      borderLeftWidth: value
    }
    if (
      value &&
      value !== '0' &&
      value !== '0px' &&
      (!effectiveStyles.borderStyle || effectiveStyles.borderStyle === 'none')
    ) {
      next.borderStyle = 'solid'
    }
    onChangeStyles(next)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        {!selected ? (
          <div className="flex flex-col items-center justify-center gap-2.5 px-5 py-12 text-center">
            <div className="flex size-9 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
              <MousePointerClick className="size-4" />
            </div>
            <p className="text-xs font-medium text-foreground">
              {t('perient.studio.edit.emptyTitle', 'No element selected')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t(
                'perient.studio.edit.emptyBody',
                'Click any element on the page to inspect and tweak its styles live.'
              )}
            </p>
          </div>
        ) : (
          <div key={selected.id} className="flex flex-col">
            <div className="flex flex-col gap-1.5 border-b border-border px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate font-mono text-xs font-semibold text-foreground">
                  {selected.label}
                </span>
                <Badge variant="compactMuted" className="shrink-0">
                  {`${Math.round(selected.rect.width)}×${Math.round(selected.rect.height)}`}
                </Badge>
              </div>
              {selected.selector && selected.selector !== selected.label ? (
                <span className="truncate font-mono text-3xs text-muted-foreground">
                  {selected.selector}
                </span>
              ) : null}
            </div>

            {selected.isTextLeaf ? (
              <InspectorSection heading={t('perient.studio.edit.sectionContent', 'Content')}>
                <StyleTextField
                  fieldLabel={t('perient.studio.edit.text', 'Text')}
                  value={effectiveText}
                  allowRaw
                  onChange={onChangeText}
                />
              </InspectorSection>
            ) : null}

            <InspectorSection heading={t('perient.studio.edit.sectionLayout', 'Layout')}>
              <div className="grid grid-cols-2 gap-2">
                <StyleSelectField
                  fieldLabel={t('perient.studio.edit.display', 'Display')}
                  value={effectiveStyles.display}
                  options={cssOptions(DISPLAY_VALUES)}
                  onChange={(value) => onChangeStyles({ display: value })}
                />
                <StyleSelectField
                  fieldLabel={t('perient.studio.edit.direction', 'Direction')}
                  value={effectiveStyles.flexDirection}
                  options={cssOptions(FLEX_DIR_VALUES)}
                  onChange={(value) => onChangeStyles({ flexDirection: value })}
                />
                <StyleSelectField
                  fieldLabel={t('perient.studio.edit.justify', 'Justify')}
                  value={effectiveStyles.justifyContent}
                  options={cssOptions(JUSTIFY_VALUES)}
                  onChange={(value) => onChangeStyles({ justifyContent: value })}
                />
                <StyleSelectField
                  fieldLabel={t('perient.studio.edit.align', 'Align')}
                  value={effectiveStyles.alignItems}
                  options={cssOptions(ALIGN_VALUES)}
                  onChange={(value) => onChangeStyles({ alignItems: value })}
                />
              </div>
              <StyleTextField
                fieldLabel={t('perient.studio.edit.gap', 'Gap')}
                value={effectiveStyles.gap}
                mono
                stepUnit="px"
                onChange={(value) => onChangeStyles({ gap: value })}
              />
            </InspectorSection>

            <InspectorSection heading={t('perient.studio.edit.sectionSpacing', 'Spacing')}>
              <SpacingQuadBox
                fieldLabel={t('perient.studio.edit.padding', 'Padding')}
                values={{
                  top: effectiveStyles.paddingTop,
                  right: effectiveStyles.paddingRight,
                  bottom: effectiveStyles.paddingBottom,
                  left: effectiveStyles.paddingLeft
                }}
                axes={axes}
                onSideChange={handlePaddingSide}
              />
              <SpacingQuadBox
                fieldLabel={t('perient.studio.edit.margin', 'Margin')}
                values={{
                  top: effectiveStyles.marginTop,
                  right: effectiveStyles.marginRight,
                  bottom: effectiveStyles.marginBottom,
                  left: effectiveStyles.marginLeft
                }}
                axes={axes}
                onSideChange={handleMarginSide}
              />
            </InspectorSection>

            <InspectorSection heading={t('perient.studio.edit.sectionSize', 'Size')}>
              <div className="grid grid-cols-3 gap-1.5">
                <StyleTextField
                  fieldLabel={t('perient.studio.edit.width', 'Width')}
                  value={effectiveStyles.width}
                  mono
                  stepUnit="px"
                  onChange={(value) => onChangeStyles({ width: value })}
                />
                <StyleTextField
                  fieldLabel={t('perient.studio.edit.height', 'Height')}
                  value={effectiveStyles.height}
                  mono
                  stepUnit="px"
                  onChange={(value) => onChangeStyles({ height: value })}
                />
                <StyleTextField
                  fieldLabel={t('perient.studio.edit.minHeight', 'Min H')}
                  value={effectiveStyles.minHeight}
                  mono
                  stepUnit="px"
                  onChange={(value) => onChangeStyles({ minHeight: value })}
                />
              </div>
            </InspectorSection>

            <InspectorSection heading={t('perient.studio.edit.sectionTypography', 'Typography')}>
              <StyleTextField
                fieldLabel={t('perient.studio.edit.fontFamily', 'Font')}
                value={effectiveStyles.fontFamily}
                onChange={(value) => onChangeStyles({ fontFamily: value })}
              />
              <div className="grid grid-cols-2 gap-2">
                <StyleTextField
                  fieldLabel={t('perient.studio.edit.fontSize', 'Size')}
                  value={effectiveStyles.fontSize}
                  mono
                  stepUnit="px"
                  onChange={(value) => onChangeStyles({ fontSize: value })}
                />
                <StyleSelectField
                  fieldLabel={t('perient.studio.edit.fontWeight', 'Weight')}
                  value={effectiveStyles.fontWeight}
                  options={cssOptions(WEIGHT_VALUES)}
                  onChange={(value) => onChangeStyles({ fontWeight: value })}
                />
                <StyleTextField
                  fieldLabel={t('perient.studio.edit.lineHeight', 'Line height')}
                  value={effectiveStyles.lineHeight}
                  mono
                  stepUnit="px"
                  onChange={(value) => onChangeStyles({ lineHeight: value })}
                />
                <StyleTextField
                  fieldLabel={t('perient.studio.edit.letterSpacing', 'Tracking')}
                  value={effectiveStyles.letterSpacing}
                  mono
                  stepUnit="px"
                  onChange={(value) => onChangeStyles({ letterSpacing: value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <StyleSelectField
                  fieldLabel={t('perient.studio.edit.textAlign', 'Align')}
                  value={effectiveStyles.textAlign}
                  options={cssOptions(TEXT_ALIGN_VALUES)}
                  onChange={(value) => onChangeStyles({ textAlign: value })}
                />
                <StyleColorField
                  fieldLabel={t('perient.studio.edit.color', 'Color')}
                  value={effectiveStyles.color}
                  swatchAria={t('perient.studio.edit.pickTextColor', 'Pick text color')}
                  onChange={(value) => onChangeStyles({ color: value })}
                />
              </div>
            </InspectorSection>

            <InspectorSection heading={t('perient.studio.edit.sectionSurface', 'Surface')}>
              <StyleColorField
                fieldLabel={t('perient.studio.edit.background', 'Background')}
                value={effectiveStyles.backgroundColor}
                swatchAria={t('perient.studio.edit.pickBgColor', 'Pick background color')}
                onChange={(value) => onChangeStyles({ backgroundColor: value })}
              />
              <div className="grid grid-cols-2 gap-2">
                <StyleTextField
                  fieldLabel={t('perient.studio.edit.opacity', 'Opacity')}
                  value={effectiveStyles.opacity}
                  mono
                  onChange={(value) => onChangeStyles({ opacity: value })}
                />
                <StyleTextField
                  fieldLabel={t('perient.studio.edit.radius', 'Radius')}
                  value={effectiveStyles.borderRadius}
                  mono
                  stepUnit="px"
                  onChange={(value) => onChangeStyles({ borderRadius: value })}
                />
                <StyleTextField
                  fieldLabel={t('perient.studio.edit.borderWidth', 'Border')}
                  value={effectiveStyles.borderTopWidth}
                  mono
                  stepUnit="px"
                  onChange={handleBorderWidth}
                />
                <StyleSelectField
                  fieldLabel={t('perient.studio.edit.borderStyle', 'Stroke')}
                  value={effectiveStyles.borderStyle}
                  options={cssOptions(BORDER_STYLE_VALUES)}
                  onChange={(value) => onChangeStyles({ borderStyle: value })}
                />
              </div>
              <StyleColorField
                fieldLabel={t('perient.studio.edit.borderColor', 'Border color')}
                value={effectiveStyles.borderColor}
                swatchAria={t('perient.studio.edit.pickBorderColor', 'Pick border color')}
                onChange={(value) => onChangeStyles({ borderColor: value })}
              />
              <StyleTextField
                fieldLabel={t('perient.studio.edit.shadow', 'Shadow')}
                value={effectiveStyles.boxShadow}
                mono
                onChange={(value) => onChangeStyles({ boxShadow: value })}
              />
            </InspectorSection>
          </div>
        )}
      </ScrollArea>

      <ManualEditFooter
        canResetElement={selected ? hasElementEdits : null}
        pendingEditCount={pendingEditCount}
        saver={saver}
        onResetElement={onResetElement}
        onResetAll={onResetAll}
        onCopyCss={onCopyCss}
        onCopyForAgent={onCopyForAgent}
      />
    </div>
  )
}
