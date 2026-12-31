import { defineFixture } from '../../../component-fixtures/component-fixture'
import '@/assets/mobile-page.css'
import { ComputerSlide } from './ComputerSlide'
import { HomeSlide } from './HomeSlide'
import { TerminalSlide } from './TerminalSlide'

function PhoneFrame({
  width,
  children
}: {
  width: number
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="mobile-page-root" style={{ height: 'auto', overflow: 'visible' }}>
      <div className="mp-phone-frame" style={{ width }}>
        <div className="mp-phone-screen">{children}</div>
      </div>
    </div>
  )
}

// The carousel's largest frame and the narrow-layout frame.
export const large = defineFixture({
  width: 440,
  render: () => (
    <PhoneFrame width={420}>
      <HomeSlide tapping={false} />
    </PhoneFrame>
  )
})

export const narrow = defineFixture({
  width: 310,
  render: () => (
    <PhoneFrame width={290}>
      <HomeSlide tapping={false} />
    </PhoneFrame>
  )
})

export const computer = defineFixture({
  width: 440,
  render: () => (
    <PhoneFrame width={420}>
      <ComputerSlide tapping={false} />
    </PhoneFrame>
  )
})

export const terminal = defineFixture({
  width: 440,
  render: () => (
    <PhoneFrame width={420}>
      <TerminalSlide />
    </PhoneFrame>
  )
})
