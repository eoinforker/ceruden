import type { NewBotComputer } from './new-bot-computers'
import type { ListedBot, PhoneBot } from './host-bots-operations'
import type { RpcClient } from '../transport/rpc/rpc-client-contract'
import type { NewBotSeed } from './MobileNewBotPickers'

export type NewBotSheetProps = {
  visible: boolean
  /** The computer it starts on, by `NewBotComputer.id`; Runs on changes it. */
  computerId: string | null
  /** Runs on's choices: this computer, then each server. */
  computers: readonly NewBotComputer[]
  /** The bots on a computer now, so a template's name is free there ("Pull request review 2"), and a
   *  link one was made from offers that bot. */
  botsOn: (computerId: string) => readonly ListedBot[]
  /** Opens a bot already made from a pasted link or an earlier import, `homeDraft` in its Home Chat;
   *  absent, From a link doesn't show. */
  onOpenBot?: (bot: ListedBot, computer: NewBotComputer, homeDraft?: string) => void
  /** The route to a computer's bots.create; null once it can't be reached. */
  clientFor: (computerId: string) => RpcClient | null
  /** The route to the paired computer that reaches it, whose Ceruden account a server's is compared with. */
  pairedClientFor: (computerId: string) => RpcClient | null
  onClose: () => void
  /** The form's drawer finished closing, when a picker hasn't replaced it. */
  onAfterClose?: () => void
  /** The bot the computer made; its Home opens next, where it speaks first. */
  onCreated: (bot: PhoneBot, computer: NewBotComputer) => void
  /** A filled-in form, on a computer it pins: an offer card's proposal, whose bot answers that card,
   *  or Hand to bot's, whose bot takes the workspace over. */
  seed?: NewBotSeed
  /** Opens with this template already picked; every field stays the owner's to change. */
  startTemplateId?: string
}
