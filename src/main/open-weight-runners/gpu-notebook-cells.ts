// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { GpuNotebookRunnerId } from './catalog'
import type { LocalRunnerConfigResult } from './models-yaml'
import { NOTEBOOK_YAML_SENTINEL_MODEL_ID } from './validation'

function toNotebookSource(lines: readonly string[]): string[] {
  const flat = lines.flatMap((line) => line.split('\n'))
  return flat.map((line, index) => (index < flat.length - 1 ? `${line}\n` : line))
}

export function makeMarkdownCell(id: string, lines: readonly string[]): Record<string, unknown> {
  return { id, cell_type: 'markdown', metadata: {}, source: toNotebookSource(lines) }
}

export function makeCodeCell(id: string, lines: readonly string[]): Record<string, unknown> {
  return {
    id,
    cell_type: 'code',
    execution_count: null,
    metadata: {},
    outputs: [],
    source: toNotebookSource(lines)
  }
}

export function buildVramCheckCell(minVramGb: number): Record<string, unknown> {
  return makeCodeCell('ceruden-gpu-02-vram-check', [
    '# Fail-fast VRAM pre-check so the notebook stops cleanly on an undersized or CPU-only runtime.',
    'import shutil',
    'import subprocess',
    '',
    `MIN_VRAM_GB = ${minVramGb}`,
    'MIN_VRAM_MIB = MIN_VRAM_GB * 1024',
    '',
    'if not shutil.which("nvidia-smi"):',
    '    raise SystemExit("nvidia-smi not found. Attach a CUDA GPU runtime (for example, L4 24 GB) and retry.")',
    '',
    'proc = subprocess.run(',
    '    ["nvidia-smi", "--query-gpu=name,memory.total", "--format=csv,noheader,nounits"],',
    '    capture_output=True,',
    '    text=True,',
    '    check=False,',
    ')',
    'if proc.returncode != 0 or not proc.stdout.strip():',
    '    raise SystemExit(f"nvidia-smi failed (exit {proc.returncode}). Check GPU runtime allocation.")',
    '',
    'gpus = []',
    'for line in proc.stdout.strip().splitlines():',
    '    parts = [part.strip() for part in line.split(",", 1)]',
    '    if len(parts) != 2:',
    '        continue',
    '    name, mib_raw = parts',
    '    mib = int(float(mib_raw))',
    '    gpus.append((name, mib))',
    '    print(f"Detected GPU: {name} — {mib} MiB ({mib / 1024:.1f} GiB)")',
    '',
    'if not gpus:',
    '    raise SystemExit("No NVIDIA GPUs reported by nvidia-smi.")',
    '',
    'max_mib = max(mib for _, mib in gpus)',
    'if max_mib < MIN_VRAM_MIB:',
    '    raise SystemExit(',
    '        f"Insufficient GPU VRAM: largest GPU has {max_mib} MiB ({max_mib / 1024:.1f} GiB), "',
    '        f"need at least {MIN_VRAM_MIB} MiB ({MIN_VRAM_GB} GiB). "',
    '        "Select a larger GPU runtime or lower MIN_VRAM_GB and re-run."',
    '    )',
    '',
    'print(f"VRAM pre-check passed ({max_mib} MiB >= {MIN_VRAM_MIB} MiB).")'
  ])
}

export function buildInstallAndBridgeCells(runner: GpuNotebookRunnerId): Record<string, unknown>[] {
  const installCell =
    runner === 'lmstudio'
      ? makeCodeCell('ceruden-gpu-03-install-runner', [
          '%%bash',
          'set -euo pipefail',
          '# Install headless LM Studio CLI/daemon and start the local server on loopback.',
          'export PATH="$HOME/.lmstudio/bin:$PATH"',
          'if ! command -v lms >/dev/null 2>&1; then',
          '  curl -fsSL https://lmstudio.ai/install.sh | bash',
          '  export PATH="$HOME/.lmstudio/bin:$PATH"',
          'fi',
          'lms daemon up',
          'lms server start --port 1234',
          'lms status'
        ])
      : makeCodeCell('ceruden-gpu-03-install-runner', [
          '%%bash',
          'set -euo pipefail',
          '# Install Ollama and start the daemon strictly on loopback (127.0.0.1:11434).',
          'if ! command -v ollama >/dev/null 2>&1; then',
          '  curl -fsSL https://ollama.com/install.sh | sh',
          'fi',
          'if ! curl -fsS http://127.0.0.1:11434/api/version >/dev/null 2>&1; then',
          '  OLLAMA_HOST=127.0.0.1:11434 nohup ollama serve >/tmp/ollama-serve.log 2>&1 &',
          'fi',
          'curl --retry 10 --retry-delay 1 --retry-all-errors -fsS http://127.0.0.1:11434/api/version',
          'echo ""',
          'echo "Ollama is listening on http://127.0.0.1:11434."'
        ])

  const bridgeCell =
    runner === 'lmstudio'
      ? makeCodeCell('ceruden-gpu-04-bridge-setup', [
          '%%bash',
          'set -euo pipefail',
          '# Interactive sign-in for LM Link private bridge (no tokens or API keys are stored in this notebook).',
          'export PATH="$HOME/.lmstudio/bin:$PATH"',
          'lms login',
          'echo "Once signed in, enable LM Link here and in your local LM Studio app to bridge models privately to http://127.0.0.1:1234/v1."'
        ])
      : makeCodeCell('ceruden-gpu-04-bridge-setup', [
          '# Ollama binds strictly to 127.0.0.1:11434 with no embedded tokens or public port exposure.',
          'import urllib.request',
          '',
          'with urllib.request.urlopen("http://127.0.0.1:11434/api/version", timeout=5) as resp:',
          '    print("Local Ollama version:", resp.read().decode("utf-8", errors="replace").strip())',
          '',
          'print("\\nConnect privately from your workstation using an SSH tunnel or private tailnet:")',
          'print("  ssh -N -L 11434:127.0.0.1:11434 <user>@<gpu-host>")',
          'print("Do not expose an unauthenticated Ollama port directly to the public internet.")'
        ])

  return [installCell, bridgeCell]
}

export function buildLoadAndStatusCells(
  runner: GpuNotebookRunnerId,
  displayModelId: string
): Record<string, unknown>[] {
  const loadModelCell =
    runner === 'lmstudio'
      ? makeCodeCell('ceruden-gpu-05-load-model', [
          'import os',
          'import re',
          'import shutil',
          'import subprocess',
          '',
          `MODEL_ID = ${JSON.stringify(displayModelId)}  # Replace with your chosen standard open-weight model ID.`,
          'if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}", MODEL_ID):',
          '    raise SystemExit("Set MODEL_ID to a valid open-weight model identifier before running this cell.")',
          '',
          'os.environ["MODEL_ID"] = MODEL_ID',
          'lms_bin = os.path.expanduser("~/.lmstudio/bin")',
          'os.environ["PATH"] = f"{lms_bin}:{os.environ.get(\'PATH\', \'\')}"',
          'if not shutil.which("lms"):',
          '    raise SystemExit("lms CLI not found on PATH. Run Cell 3 first.")',
          '',
          '# Equivalent CLI: lms load "$MODEL_ID" --gpu max --parallel 1',
          'subprocess.run(["lms", "get", MODEL_ID], check=True)',
          'subprocess.run(["lms", "load", MODEL_ID, "--gpu", "max", "--parallel", "1"], check=True)',
          'print(f"Loaded {MODEL_ID} with LM Studio.")'
        ])
      : makeCodeCell('ceruden-gpu-05-load-model', [
          'import os',
          'import re',
          'import shutil',
          'import subprocess',
          '',
          `MODEL_ID = ${JSON.stringify(displayModelId)}  # Replace with your chosen standard open-weight model ID.`,
          'if not re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}", MODEL_ID):',
          '    raise SystemExit("Set MODEL_ID to a valid open-weight model identifier before running this cell.")',
          '',
          'os.environ["MODEL_ID"] = MODEL_ID',
          'if not shutil.which("ollama"):',
          '    raise SystemExit("ollama CLI not found on PATH. Run Cell 3 first.")',
          '',
          '# Equivalent CLI: ollama pull "$MODEL_ID"',
          'subprocess.run(["ollama", "pull", MODEL_ID], check=True)',
          'print(f"Pulled {MODEL_ID} into Ollama.")'
        ])

  const statusCell = makeCodeCell('ceruden-gpu-06-status-snapshot', [
    '# Read-only one-shot GPU/VRAM and runner status snapshot (no background loop).',
    'from datetime import datetime, timezone',
    ...(runner === 'lmstudio' ? ['import os'] : []),
    'import shutil',
    'import subprocess',
    '',
    'print("Snapshot UTC:", datetime.now(timezone.utc).isoformat())',
    '',
    'if shutil.which("nvidia-smi"):',
    '    gpu_out = subprocess.run(',
    '        ["nvidia-smi", "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader"],',
    '        capture_output=True,',
    '        text=True,',
    '        check=False,',
    '    )',
    '    print("\\nGPU / VRAM:")',
    '    print(gpu_out.stdout.strip() or "(unavailable)")',
    '',
    ...(runner === 'lmstudio'
      ? [
          'lms_bin = os.path.expanduser("~/.lmstudio/bin")',
          'os.environ["PATH"] = f"{lms_bin}:{os.environ.get(\'PATH\', \'\')}"',
          'if shutil.which("lms"):',
          '    print("\\nLM Studio status:")',
          '    subprocess.run(["lms", "status"], check=False)',
          '    print("\\nLoaded models:")',
          '    subprocess.run(["lms", "ps"], check=False)'
        ]
      : [
          'if shutil.which("ollama"):',
          '    print("\\nRunning Ollama models:")',
          '    subprocess.run(["ollama", "ps"], check=False)',
          '    print("\\nInstalled Ollama models:")',
          '    subprocess.run(["ollama", "list"], check=False)'
        ]),
    '',
    'print("\\nDone working? Disconnect and delete this runtime to avoid wasting GPU compute units.")'
  ])

  return [loadModelCell, statusCell]
}

export function buildConfigMarkdownCell(
  configResult: LocalRunnerConfigResult,
  suppliedModelId: string | undefined
): Record<string, unknown> {
  return makeMarkdownCell('ceruden-gpu-07-models-config', [
    '## Connect `omp`',
    '',
    ...(suppliedModelId
      ? []
      : [
          `Replace \`${NOTEBOOK_YAML_SENTINEL_MODEL_ID}\` below with the exact model identifier you loaded in Cell 5.`,
          ''
        ]),
    `Add this provider block to \`${configResult.modelsYmlPath}\`:`,
    '',
    '```yaml',
    configResult.modelsYaml.trimEnd(),
    '```',
    '',
    `Optionally bind a role in \`${configResult.configYmlPath}\`:`,
    '',
    '```yaml',
    configResult.configYamlSnippet.trimEnd(),
    '```',
    '',
    'Verify from your workstation:',
    '',
    '```bash',
    configResult.verifyCommand,
    '```',
    '',
    ...configResult.notes.map((note) => `- ${note}`)
  ])
}
