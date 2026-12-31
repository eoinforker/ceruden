// A startCerudend test that fails partway must not leave latches closed: later tests in the worker would wait 10 s.
import { afterEach } from 'vitest'
import { _resetCerudendFeatureReadinessForTests } from '../../../../src/main/runtime/rpc/startup/cerudend-readiness'

afterEach(() => {
  _resetCerudendFeatureReadinessForTests()
})
