import type { AcpRegistryDocument } from '../../../shared/acp/acp-registry-types'
import { ACP_REGISTRY_CDN_BASE } from '../../../shared/acp/acp-registry-types'

/** Curated offline snapshot of popular open Agent Client Protocol agents used when the registry CDN is unreachable. */
export const ACP_REGISTRY_FALLBACK_DOCUMENT: AcpRegistryDocument = {
  version: '1.0.0',
  agents: [
    {
      id: 'claude-acp',
      name: 'Claude Agent',
      version: '0.120.1',
      description: 'ACP adapter for Anthropic Claude coding sessions.',
      repository: 'https://github.com/agentclientprotocol/claude-agent-acp',
      authors: ['Anthropic'],
      license: 'proprietary',
      icon: `${ACP_REGISTRY_CDN_BASE}claude-acp.svg`,
      distribution: {
        npx: {
          package: '@agentclientprotocol/claude-agent-acp@latest'
        }
      }
    },
    {
      id: 'codex-acp',
      name: 'Codex',
      version: '2.18.0',
      description: 'ACP adapter for OpenAI Codex CLI coding workflows.',
      repository: 'https://github.com/agentclientprotocol/codex-acp',
      authors: ['OpenAI'],
      license: 'Apache-2.0',
      icon: `${ACP_REGISTRY_CDN_BASE}codex-acp.svg`,
      distribution: {
        npx: {
          package: '@agentclientprotocol/codex-acp@latest'
        }
      }
    },
    {
      id: 'gemini',
      name: 'Gemini CLI',
      version: '0.74.1',
      description: 'Google CLI for Gemini with native Agent Client Protocol support.',
      repository: 'https://github.com/google-gemini/gemini-cli',
      authors: ['Google'],
      license: 'Apache-2.0',
      icon: `${ACP_REGISTRY_CDN_BASE}gemini.svg`,
      distribution: {
        npx: {
          package: '@google/gemini-cli@latest',
          args: ['--experimental-acp']
        }
      }
    },
    {
      id: 'cline',
      name: 'Cline',
      version: '3.0.77',
      description: 'Autonomous coding agent CLI with file editing and command execution.',
      repository: 'https://github.com/cline/cline',
      website: 'https://cline.bot/cli',
      authors: ['Cline Bot Inc.'],
      license: 'Apache-2.0',
      icon: `${ACP_REGISTRY_CDN_BASE}cline.svg`,
      distribution: {
        npx: {
          package: 'cline@latest',
          args: ['--acp']
        }
      }
    },
    {
      id: 'auggie',
      name: 'Auggie CLI',
      version: '1.3.1',
      description: 'Augment Code software engineering agent with codebase context.',
      repository: 'https://github.com/augmentcode/auggie',
      website: 'https://www.augmentcode.com/',
      authors: ['Augment Code'],
      license: 'proprietary',
      icon: `${ACP_REGISTRY_CDN_BASE}auggie.svg`,
      distribution: {
        npx: {
          package: '@augmentcode/auggie@latest',
          args: ['--acp'],
          env: {
            AUGMENT_DISABLE_AUTO_UPDATE: '1'
          }
        }
      }
    },
    {
      id: 'github-copilot-cli',
      name: 'GitHub Copilot',
      version: '1.0.129',
      description: 'GitHub AI pair programming CLI with ACP mode.',
      website: 'https://github.com/features/copilot',
      authors: ['GitHub'],
      license: 'proprietary',
      icon: `${ACP_REGISTRY_CDN_BASE}github-copilot-cli.svg`,
      distribution: {
        npx: {
          package: '@github/copilot@latest',
          args: ['--acp']
        }
      }
    },
    {
      id: 'grok-build',
      name: 'Grok Build',
      version: '1.0.124',
      description: 'xAI coding agent and terminal CLI with ACP stdio mode.',
      authors: ['xAI'],
      license: 'proprietary',
      icon: `${ACP_REGISTRY_CDN_BASE}grok-build.svg`,
      distribution: {
        npx: {
          package: '@xai-official/grok@latest',
          args: ['agent', 'stdio']
        }
      }
    },
    {
      id: 'kilo',
      name: 'Kilo',
      version: '7.8.32',
      description: 'Open source coding agent supporting multiple model providers.',
      repository: 'https://github.com/Kilo-Org/kilocode',
      website: 'https://kilo.ai',
      authors: ['Kilo Org'],
      license: 'Apache-2.0',
      icon: `${ACP_REGISTRY_CDN_BASE}kilo.svg`,
      distribution: {
        npx: {
          package: '@kilocode/cli@latest',
          args: ['acp']
        }
      }
    },
    {
      id: 'opencode',
      name: 'OpenCode',
      version: '2.7.0',
      description: 'Open source terminal coding agent with native ACP support.',
      repository: 'https://github.com/anomalyco/opencode',
      website: 'https://opencode.ai',
      authors: ['Anomaly'],
      license: 'MIT',
      icon: `${ACP_REGISTRY_CDN_BASE}opencode.svg`,
      distribution: {
        npx: {
          package: 'opencode-ai@latest',
          args: ['acp']
        }
      }
    },
    {
      id: 'goose',
      name: 'goose',
      version: '1.64.0',
      description: 'Local, extensible open source AI agent for engineering tasks.',
      repository: 'https://github.com/block/goose',
      authors: ['Block'],
      license: 'Apache-2.0',
      icon: `${ACP_REGISTRY_CDN_BASE}goose.svg`,
      distribution: {
        binary: {
          'darwin-aarch64': {
            archive:
              'https://github.com/block/goose/releases/latest/download/goose-aarch64-apple-darwin.tar.bz2',
            cmd: './goose',
            args: ['acp']
          },
          'darwin-x86_64': {
            archive:
              'https://github.com/block/goose/releases/latest/download/goose-x86_64-apple-darwin.tar.bz2',
            cmd: './goose',
            args: ['acp']
          },
          'linux-x86_64': {
            archive:
              'https://github.com/block/goose/releases/latest/download/goose-x86_64-unknown-linux-gnu.tar.bz2',
            cmd: './goose',
            args: ['acp']
          },
          'windows-x86_64': {
            archive:
              'https://github.com/block/goose/releases/latest/download/goose-x86_64-pc-windows-msvc.zip',
            cmd: 'goose.exe',
            args: ['acp']
          }
        }
      }
    },
    {
      id: 'fast-agent',
      name: 'fast-agent',
      version: '0.11.10',
      description: 'Python coding and workflow agent with multi-provider MCP and ACP support.',
      repository: 'https://github.com/evalstate/fast-agent',
      authors: ['evalstate'],
      license: 'Apache-2.0',
      icon: `${ACP_REGISTRY_CDN_BASE}fast-agent.svg`,
      distribution: {
        uvx: {
          package: 'fast-agent-mcp@latest',
          args: ['--acp']
        }
      }
    },
    {
      id: 'minion-code',
      name: 'Minion Code',
      version: '0.1.44',
      description: 'Python AI code assistant built on the Minion agent framework.',
      authors: ['Minion'],
      license: 'MIT',
      icon: `${ACP_REGISTRY_CDN_BASE}minion-code.svg`,
      distribution: {
        uvx: {
          package: 'minion-code@latest',
          args: ['acp']
        }
      }
    },
    {
      id: 'qwen-code',
      name: 'Qwen Code',
      version: '0.14.0',
      description: 'Alibaba Qwen coding CLI agent with ACP integration.',
      repository: 'https://github.com/QwenLM/qwen-code',
      authors: ['QwenLM'],
      license: 'Apache-2.0',
      icon: `${ACP_REGISTRY_CDN_BASE}qwen-code.svg`,
      distribution: {
        npx: {
          package: '@qwen-code/qwen-code@latest',
          args: ['--acp']
        }
      }
    },
    {
      id: 'factory-droid',
      name: 'Factory Droid',
      version: '1.44.1',
      description: 'Coding agent CLI built by Factory AI with ACP support.',
      website: 'https://factory.ai',
      authors: ['Factory AI'],
      license: 'proprietary',
      icon: `${ACP_REGISTRY_CDN_BASE}factory-droid.svg`,
      distribution: {
        npx: {
          package: '@factory-ai/droid@latest',
          args: ['acp']
        }
      }
    },
    {
      id: 'pi-acp',
      name: 'pi ACP',
      version: '0.0.36',
      description: 'ACP adapter for the pi coding agent.',
      repository: 'https://github.com/svkozak/pi-acp',
      authors: ['pi'],
      license: 'MIT',
      icon: `${ACP_REGISTRY_CDN_BASE}pi-acp.svg`,
      distribution: {
        npx: {
          package: 'pi-acp@latest'
        }
      }
    }
  ]
}
