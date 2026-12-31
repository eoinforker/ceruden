import { defineFixture } from '../../../component-fixtures/component-fixture'
import { PageErrorNoticeView } from './PageErrorNotice'

export const buildError = defineFixture({
  width: 720,
  render: () => (
    <div className="relative h-40 bg-background">
      <PageErrorNoticeView
        error={{
          title: 'Build error',
          message: "Expected ',', got '}'",
          location: 'app/checkout/BuyButton.tsx:11:1',
          code: null
        }}
        worktreeId="fixture"
        menu={null}
        onDismiss={() => {}}
      />
    </div>
  )
})
