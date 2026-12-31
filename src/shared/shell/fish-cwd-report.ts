// A single event handler keeps cwd reporting independent of the user's prompt function.
export const FISH_CWD_REPORT_BLOCK = `function __ceruden_cwd_report --on-event fish_prompt
  if not set -q __ceruden_cwd_reported; or test "$PWD" != "$__ceruden_cwd_reported"
    set -g __ceruden_cwd_encoded (string escape --style=url -- "$PWD")
    set -g __ceruden_cwd_reported "$PWD"
  end
  builtin printf '\\033]7;file://localhost%s\\007' "$__ceruden_cwd_encoded"
end`
