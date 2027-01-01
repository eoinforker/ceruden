import { describe, expect, it } from 'vitest'
import {
  assertComputerUseTargetAllowed,
  evaluateComputerUseAppPolicy,
  parseAllowedAppsList
} from './sensitive-apps-policy'
import {
  assertComputerUseSnapshotAllowed,
  setComputerUseAppPolicyOverride
} from './computer-app-policy-store'
import { validateComputerProviderActionParams } from './action-contracts/computer-provider-action-validation'
import type { ComputerSnapshotResult } from '../../shared/computer/computer-use-runtime-types'

describe('computer-use sensitive apps security boundary', () => {
  it('hard-blocks password managers and credential vaults by bundle ID, name, and localized titles', () => {
    const blockedTargets = [
      { app: '1Password' },
      { app: 'com.1password.1password' },
      { bundleId: 'com.agilebits.onepassword7', name: '1Password 7' },
      { app: 'Bitwarden' },
      { bundleId: 'com.bitwarden.desktop', name: 'Bitwarden' },
      { app: 'KeePassXC' },
      { bundleId: 'org.keepassxc.keepassxc' },
      { app: 'LastPass' },
      { app: 'Dashlane' },
      { app: 'Proton Pass' },
      { bundleId: 'me.proton.pass.electron' },
      { app: 'Enpass' },
      { app: 'NordPass' },
      { bundleId: 'com.apple.Passwords' },
      { bundleId: 'com.apple.keychainaccess' },
      { app: 'Seahorse' },
      { app: 'gnome-keyring-daemon' },
      // Localized Apple Passwords & Keychain Access across locales
      { app: 'Contraseñas' },
      { app: 'Mots de passe' },
      { app: 'Passwörter' },
      { app: 'Schlüsselbundverwaltung' },
      { app: "Trousseau d'accès" },
      { app: 'キーチェーンアクセス' },
      { app: 'パスワード' },
      { app: '키체인 접근' },
      { app: '钥匙串访问' },
      { app: '鑰匙圈存取' },
      { app: 'Связка ключей' },
      { app: 'كلمات السر' },
      // Obfuscated with zero-width / format characters
      { app: '1Pass\u200bword' }
    ]

    for (const target of blockedTargets) {
      const decision = evaluateComputerUseAppPolicy(target)
      expect(decision.allowed, JSON.stringify(target)).toBe(false)
      if (!decision.allowed) {
        expect(decision.code).toBe('app_blocked')
        expect(decision.reason).toBe('sensitive_password_manager')
      }
    }
  })

  it('hard-blocks OS auth and security prompts across macOS, Windows, Linux, and 15+ locales', () => {
    const blockedAuthTargets = [
      // macOS
      { app: 'SecurityAgent' },
      { bundleId: 'com.apple.SecurityAgent' },
      { app: 'CoreAuthentication' },
      { bundleId: 'com.apple.LocalAuthentication' },
      { app: 'UserNotificationCenter' },
      { app: 'UserNotificationCenter', windowTitle: 'Touch ID or password required' },
      // Windows
      { app: 'C:\\Windows\\System32\\consent.exe' },
      { processName: 'CredentialUIBroker.exe' },
      { app: 'User Account Control' },
      { app: 'Benutzerkontensteuerung' },
      { app: 'Control de cuentas de usuario' },
      { app: "Contrôle de compte d'utilisateur" },
      { app: 'ユーザー アカウント制御' },
      { app: '사용자 계정 컨트롤' },
      { app: '用户账户控制' },
      { app: 'Контроль учетных записей' },
      { app: 'التحكم في حساب المستخدم' },
      { app: 'Kontrola konta użytkownika' },
      // Linux
      { processName: '/usr/libexec/polkit-gnome-authentication-agent-1' },
      { app: 'gcr-prompter' },
      { app: 'kwalletd5' },
      { processName: '/usr/bin/ssh-askpass' },
      { app: 'Dialog', windowTitle: 'Authentication Required' },
      { app: 'Dialog', windowTitle: 'Authentification requise' },
      { app: 'Dialog', windowTitle: 'Se requiere autenticación' },
      { app: 'Dialog', windowTitle: 'Legitimierung erforderlich' },
      { app: 'Dialog', windowTitle: '認証が必要です' },
      { app: 'Dialog', windowTitle: '인증이 필요합니다' },
      { app: 'Dialog', windowTitle: 'Требуется аутентификация' },
      { app: 'Dialog', windowTitle: 'Unlock Keyring' }
    ]

    for (const target of blockedAuthTargets) {
      const decision = evaluateComputerUseAppPolicy(target)
      expect(decision.allowed, JSON.stringify(target)).toBe(false)
      if (!decision.allowed) {
        expect(decision.code).toBe('app_blocked')
        expect(decision.reason).toBe('sensitive_os_auth')
      }
    }
  })

  it('hard-blocks sensitive or locked System Settings panes while permitting benign panes', () => {
    const blockedSettings = [
      { app: 'System Settings', windowTitle: 'Privacy & Security' },
      { bundleId: 'com.apple.systempreferences', windowTitle: 'FileVault' },
      { app: 'Systemeinstellungen', windowTitle: 'Datenschutz & Sicherheit' },
      { app: 'Réglages Système', windowTitle: 'Confidentialité et sécurité' },
      { app: 'システム設定', windowTitle: 'プライバシーとセキュリティ' },
      { app: '系统设置', windowTitle: '隐私与安全性' },
      { app: 'System Settings', windowTitle: 'Appearance', isLocked: true }
    ]

    for (const target of blockedSettings) {
      const decision = evaluateComputerUseAppPolicy(target)
      expect(decision.allowed, JSON.stringify(target)).toBe(false)
      if (!decision.allowed) {
        expect(decision.reason).toBe('sensitive_system_settings')
      }
    }

    expect(
      evaluateComputerUseAppPolicy({ app: 'System Settings', windowTitle: 'Displays' })
    ).toEqual({ allowed: true })
  })

  it('enforces per-app allowedApps allowlist, refuses whole-screen captures, and never bypasses hard blocklist', () => {
    const policy = {
      allowedApps: parseAllowedAppsList('Safari, com.apple.Notes, 1Password, SecurityAgent')
    }

    expect(evaluateComputerUseAppPolicy({ app: 'Safari' }, policy)).toEqual({ allowed: true })
    expect(evaluateComputerUseAppPolicy({ bundleId: 'com.apple.Notes' }, policy)).toEqual({
      allowed: true
    })

    // Non-allowlisted app is blocked
    const disallowed = evaluateComputerUseAppPolicy({ app: 'Terminal' }, policy)
    expect(disallowed.allowed).toBe(false)
    if (!disallowed.allowed) {
      expect(disallowed.reason).toBe('app_not_allowlisted')
    }

    // Whole-screen capture is refused when allowlist is active
    const wholeScreen = evaluateComputerUseAppPolicy(
      { app: 'Safari', captureScope: 'whole-screen' },
      policy
    )
    expect(wholeScreen.allowed).toBe(false)
    if (!wholeScreen.allowed) {
      expect(wholeScreen.reason).toBe('whole_screen_capture_blocked')
    }

    const untargetedCapture = evaluateComputerUseAppPolicy({}, policy)
    expect(untargetedCapture.allowed).toBe(false)
    if (!untargetedCapture.allowed) {
      expect(untargetedCapture.reason).toBe('whole_screen_capture_blocked')
    }

    // Hard blocklist still wins even if sensitive apps appear in allowedApps
    const forcedPasswordManager = evaluateComputerUseAppPolicy({ app: '1Password' }, policy)
    expect(forcedPasswordManager.allowed).toBe(false)
    if (!forcedPasswordManager.allowed) {
      expect(forcedPasswordManager.reason).toBe('sensitive_password_manager')
    }

    const forcedAuth = evaluateComputerUseAppPolicy({ app: 'SecurityAgent' }, policy)
    expect(forcedAuth.allowed).toBe(false)
    if (!forcedAuth.allowed) {
      expect(forcedAuth.reason).toBe('sensitive_os_auth')
    }
  })

  it('wires enforcement into action validation and snapshot result gating', async () => {
    setComputerUseAppPolicyOverride({ allowedApps: ['Notes'] })
    try {
      await expect(
        validateComputerProviderActionParams('click', { app: '1Password', x: 10, y: 10 })
      ).rejects.toMatchObject({ code: 'app_blocked' })

      await expect(
        validateComputerProviderActionParams('click', { app: 'Terminal', x: 10, y: 10 })
      ).rejects.toMatchObject({ code: 'app_blocked' })

      const allowedApp = await validateComputerProviderActionParams('click', {
        app: 'Notes',
        x: 10,
        y: 10
      })
      expect(allowedApp).toBe('Notes')

      const sensitiveSnapshot: ComputerSnapshotResult = {
        snapshot: {
          id: 'snap-1',
          app: { name: 'Keychain Access', bundleId: 'com.apple.keychainaccess', pid: 42 },
          window: { title: 'login', width: 640, height: 480 },
          coordinateSpace: 'window',
          treeText: '',
          elementCount: 0,
          focusedElementId: null
        },
        screenshot: null,
        screenshotStatus: { state: 'skipped', reason: 'no_screenshot_flag' }
      }
      await expect(assertComputerUseSnapshotAllowed(sensitiveSnapshot)).rejects.toThrow(
        /always protected/
      )
      expect(() => assertComputerUseTargetAllowed({ app: 'Bitwarden' })).toThrow(
        /app_blocked|always protected/
      )
    } finally {
      setComputerUseAppPolicyOverride(null)
    }
  })
})
