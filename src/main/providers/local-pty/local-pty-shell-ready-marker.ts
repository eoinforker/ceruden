// Leaf module avoids a cycle between wrapper templates, their fileset builder and content-addressed root.
export const SHELL_READY_MARKER_ESCAPED = '\\033]777;ceruden-shell-ready\\007'
