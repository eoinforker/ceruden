import type { PageSizesApi } from './page-sizes-api'

export type PageReadingApi = PageSizesApi & {
  /** The open page's measured style as JSON, or null when the page could not be read. */
  readPageLook: (args: { browserPageId: string }) => Promise<string | null>
}
