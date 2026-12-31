import type { BotTemplate } from '../../../../../shared/bots/bot-templates'
import { BotMascotBitmapTile } from '../BotMascotBitmapTile'

/** The mascot a bot made from the template starts with. Decorative: the name always sits beside it. */
export function BotTemplateMascot({
  template,
  className = 'size-8 rounded-lg'
}: {
  template: Pick<BotTemplate, 'mascot' | 'color'>
  className?: string
}): React.JSX.Element {
  return <BotMascotBitmapTile id={template.mascot} color={template.color} className={className} />
}
