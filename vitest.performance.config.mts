import config from './vitest.config.ts'

export default {
  ...config,
  test: {
    ...config.test,
    include: ['tests/performance/search.test.ts'],
    testTimeout: 90000
  }
}
