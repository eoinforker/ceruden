import { createRoot, type Root } from 'react-dom/client'

type RendererRootHotData = {
  cerudenRendererRoot?: Root
}

export function getOrCreateRendererRoot(
  container: HTMLElement,
  hotData?: RendererRootHotData
): Root {
  const existingRoot = hotData?.cerudenRendererRoot
  if (existingRoot) {
    return existingRoot
  }
  const root = createRoot(container)
  if (hotData) {
    hotData.cerudenRendererRoot = root
  }
  return root
}
