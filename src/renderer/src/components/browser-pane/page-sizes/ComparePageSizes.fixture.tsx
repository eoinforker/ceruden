import { defineFixture } from '../../../component-fixtures/component-fixture'
import { ComparePageSizesView } from './ComparePageSizes'

function picture(width: number, height: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#fff"/><rect x="24" y="24" width="${width / 2}" height="36" rx="6" fill="#1f2937"/><rect x="24" y="90" width="${width - 48}" height="${height / 3}" rx="12" fill="#cfe4f5"/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

const noop = (): void => {}

export const taking = defineFixture({
  width: 1100,
  render: () => (
    <div className="relative h-[560px]">
      <ComparePageSizesView
        pictures={{ 'mobile-m': picture(375, 900), tablet: picture(768, 1024) }}
        busy
        onRefresh={noop}
        onClose={noop}
        onOpen={noop}
      />
    </div>
  )
})
