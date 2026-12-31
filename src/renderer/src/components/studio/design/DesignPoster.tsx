import type React from 'react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { buildDesignMarkup } from '../../../../../shared/studio/design/design-markup'
import type { DesignRecipe } from '../../../../../shared/studio/design/design-recipe'
import { measureDesignLine } from './design-assets'

/** A design drawn at its real size, sealed off from the app's styles, then scaled to fit. */
export function DesignPoster({
  recipe,
  title
}: {
  recipe: DesignRecipe
  title: string
}): React.JSX.Element {
  const holder = useRef<HTMLDivElement>(null)
  const [space, setSpace] = useState({ width: 0, height: 0 })
  const poster = useRef<HTMLDivElement>(null)
  const { html, css, width, height } = buildDesignMarkup(recipe, measureDesignLine)

  useLayoutEffect(() => {
    const node = poster.current
    if (node) {
      const sealed = node.shadowRoot ?? node.attachShadow({ mode: 'open' })
      sealed.innerHTML = `<style>:host{all:initial}${css}</style>${html}`
    }
  }, [html, css])

  useEffect(() => {
    const node = holder.current
    if (!node) {
      return
    }
    const observer = new ResizeObserver(([entry]) => {
      setSpace({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  const scale = Math.min(space.width / width, space.height / height)
  return (
    <div ref={holder} className="flex size-full items-center justify-center overflow-hidden">
      <div
        className="relative shrink-0 overflow-hidden shadow-floating"
        style={{ width: width * scale, height: height * scale }}
      >
        <div
          ref={poster}
          role="img"
          aria-label={title}
          style={{ position: 'absolute', transformOrigin: '0 0', transform: `scale(${scale})` }}
        />
      </div>
    </div>
  )
}
