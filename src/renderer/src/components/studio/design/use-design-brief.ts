import { useActiveWorktree } from '@/store/workspaces/selection/use-selected-worktree'
import { buildDesignMarkup } from '../../../../../shared/studio/design/design-markup'
import type { DesignRecipe } from '../../../../../shared/studio/design/design-recipe'
import { saveStudioPng } from '../studio-screenshot'
import { measureDesignLine } from './design-assets'
import { renderDesignPng } from './design-export'

function designBrief(recipe: DesignRecipe, picturePath: string | null): string {
  const { html, css, width, height } = buildDesignMarkup(
    { ...recipe, picture: recipe.picture ? 'picture.png' : null },
    measureDesignLine
  )
  return [
    'Build this design in the project.',
    `The screenshot shows how it should look at ${width} by ${height}. The markup below is a measured reference: match its hierarchy, colors and proportions, but write it with the project's own components and styles, and make it work at every size.`,
    ...(recipe.picture
      ? [
          picturePath
            ? `picture.png is saved at ${picturePath}. Copy it into the project.`
            : 'picture.png stands for a picture from the project.'
        ]
      : []),
    '```html',
    html,
    '```',
    '```css',
    css,
    '```'
  ].join('\n')
}

/** Sends the design as a picture, its own image file and its measurements, not the open page. */
export function useDesignBrief(
  send: (prompt: string, screenshotPath: string | null) => Promise<boolean>
): (recipe: DesignRecipe) => Promise<boolean> {
  const worktree = useActiveWorktree()
  return async (recipe) => {
    const save = (blob: Blob, name: string): Promise<string | null> =>
      worktree ? saveStudioPng(blob, worktree.id, name) : Promise.resolve(null)
    const [design, picture] = await Promise.all([
      renderDesignPng(recipe, 1).then((png) => save(png, 'design.png')),
      recipe.picture ? pictureToPng(recipe.picture).then((png) => save(png, 'picture.png')) : null
    ])
    return send(designBrief(recipe, picture), design)
  }
}

async function pictureToPng(dataUrl: string): Promise<Blob> {
  const bitmap = await createImageBitmap(await (await fetch(dataUrl)).blob())
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
    return await canvas.convertToBlob({ type: 'image/png' })
  } finally {
    bitmap.close()
  }
}
