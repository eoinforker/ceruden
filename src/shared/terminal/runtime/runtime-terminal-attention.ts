/** Use of a PTY that its host's own window can't see: a remote client showing it, or input from anywhere. */
export type RuntimeTerminalAttention = {
  /** A paired client or phone is displaying it. Clients too old to report hidden panes never count. */
  shownRemotely: boolean
  /** Last user input from any client; null if none reached its current process. */
  lastInputAt: number | null
  /** This host refuses to put an agent to sleep over a command it left running; older hosts omit it. */
  sleepChecksRunningWork?: boolean
}
