// Static catalog of credential managers, OS auth surfaces, and localized security panes across 20+ locales.

function parseLines(lines: readonly string[]): string[] {
  return lines.flatMap((line) => line.split('|'))
}

export const PASSWORD_MANAGER_BUNDLE_EXACT = new Set<string>(
  parseLines([
    'com.1password.1password|com.1password.1password-launcher|com.1password.browser-helper',
    'com.agilebits.onepassword7|com.agilebits.onepassword-osx|com.agilebits.onepassword4',
    'com.bitwarden.desktop|org.keepassxc.keepassxc|org.keepassx.keepassx|net.antelle.keeweb',
    'com.hicknhacksoftware.macpass|com.strongboxsafe.strongbox|com.strongboxsafe.strongbox.macos',
    'com.lastpass.lastpass|com.lastpass.lpmacosx|com.dashlane.dashlane|com.dashlane.dashlanephonefinal',
    'ch.protonmail.pass|me.proton.pass|me.proton.pass.electron|in.sinew.enpass|in.sinew.enpass-desktop',
    'com.nordpass.nordpass|com.nordpass.macos.nordpass|com.keepersecurity.passwordmanager',
    'com.twilio.authy|com.yubico.yubioath|com.apple.passwords|com.apple.passwords.menu',
    'com.apple.keychainaccess|org.gnome.seahorse|org.gnome.seahorse.application',
    'org.kde.kwalletmanager|org.kde.kwalletmanager5'
  ])
)

export const PASSWORD_MANAGER_BUNDLE_PREFIXES: readonly string[] = parseLines([
  'com.1password.|com.agilebits.onepassword|com.bitwarden.|com.lastpass.|com.dashlane.',
  'me.proton.pass.|ch.protonmail.pass.|in.sinew.enpass|com.nordpass.|com.keepersecurity.',
  'com.strongboxsafe.|com.apple.passwords.|org.gnome.seahorse.'
])

export const PASSWORD_MANAGER_NAMES = new Set<string>(
  parseLines([
    '1password|1password 7|1password 8|1password-gui|1password-cli',
    'bitwarden|bitwarden desktop|keepass|keepass2|keepassx|keepassxc',
    'keeweb|macpass|strongbox|lastpass|lastpass pocket|dashlane',
    'proton pass|protonpass|proton-pass|enpass|nordpass|keeper',
    'keeper password manager|roboform|authy|authy desktop|yubico authenticator',
    // Apple Passwords (20+ locales)
    'passwords|contraseñas|mots de passe|passwörter|password|senhas',
    'palavras-passe|wachtwoorden|lösenord|adgangskoder|passord|salasanat',
    'hasła|hesla|пароли|паролі|parolalar|كلمات السر|סיסמאות',
    'パスワード|암호|密码|密碼',
    // Apple Keychain Access (20+ locales)
    "keychain access|acceso a llaveros|trousseau d'accès|schlüsselbundverwaltung",
    'accesso portachiavi|acesso às chaves|acesso a porta-chaves|sleutelhangertoegang',
    'nyckelhanterare|hovednøglering|nøkkelringtilgang|avainnippu',
    "dostęp do pęku kluczy|klíčenka|связка ключей|в'язка ключів",
    'anahtar zinciri erişimi|الوصول إلى سلسلة المفاتيح|גישה לצרור המפתחות',
    'キーチェーンアクセス|키체인 접근|钥匙串访问|鑰匙圈存取',
    // GNOME Keyring / Seahorse / KDE Wallet (15+ locales)
    'seahorse|gnome-keyring|gnome-keyring-daemon|kwalletmanager|kwalletmanager5',
    'kde wallet|passwords and keys|contraseñas y claves|mots de passe et clés',
    'passwörter und schlüssel|password e chiavi|senhas e chaves',
    'wachtwoorden en sleutels|lösenord och nycklar|hasła i klucze|пароли и ключи',
    'パスワードと鍵|암호 및 키|密码和密钥|密碼與金鑰'
  ])
)

export const OS_AUTH_BUNDLE_EXACT = new Set<string>(
  parseLines([
    'com.apple.securityagent|com.apple.coreauthentication|com.apple.coreauthentication.ui',
    'com.apple.localauthentication|com.apple.localauthentication.uiviewservice',
    'com.apple.authorizationhost|com.apple.loginwindow|com.apple.screensaver.engine'
  ])
)

export const OS_AUTH_BUNDLE_PREFIXES: readonly string[] = parseLines([
  'com.apple.securityagent.|com.apple.coreauthentication.|com.apple.localauthentication.|com.apple.authorizationhost.'
])

export const OS_AUTH_PROCESS_NAMES = new Set<string>(
  parseLines([
    // macOS
    'securityagent|coreauthentication|coreautha|coreauthui|localauthentication',
    'localauthenticationui|authorizationhost|loginwindow|screensaverengine',
    // Windows
    'consent|credentialuibroker|winlogon|logonui|lockapp|smartscreen',
    // Linux
    'polkit|polkitd|lxpolkit|xfce-polkit|hyprpolkitagent',
    'polkit-gnome-authentication-agent-1|polkit-kde-authentication-agent-1',
    'polkit-mate-authentication-agent-1|pantheon-agent-polkit',
    'gcr-prompter|gcr-viewer|pinentry|pinentry-gtk|pinentry-gtk-2|pinentry-qt',
    'pinentry-gnome3|pinentry-mac|pinentry-curses|kwalletd|kwalletd5|kwalletd6',
    'ssh-askpass|x11-ssh-askpass|ksshaskpass|gnome-ssh-askpass',
    'lxqt-openssh-askpass|gksu|gksudo|kdesu|kdesudo|pkexec'
  ])
)

export const OS_AUTH_LOCALIZED_PHRASES: readonly string[] = parseLines([
  // Windows UAC (20+ locales)
  "user account control|control de cuentas de usuario|contrôle de compte d'utilisateur",
  "benutzerkontensteuerung|controllo dell'account utente|controle de conta de usuário",
  'controlo de conta de utilizador|gebruikersaccountbeheer|kontroll av användarkonto',
  'brugerkontokontrol|brukerkontokontroll|käyttäjätilien valvonta',
  'kontrola konta użytkownika|řízení uživatelských účtů|контроль учетных записей',
  'контроль учётных записей|контроль облікових записів|kullanıcı hesabı denetimi',
  'التحكم في حساب المستخدم|בקרת חשבון משתמש|ユーザー アカウント制御',
  'ユーザーアカウント制御|사용자 계정 컨트롤|用户账户控制|使用者帳戶控制',
  // Windows Security (15+ locales)
  'windows security|seguridad de windows|sécurité windows|windows-sicherheit',
  'sicurezza di windows|segurança do windows|windows-beveiliging|windows-säkerhet',
  'zabezpieczenia systemu windows|безопасность windows|windows セキュリティ',
  'windowsセキュリティ|windows 보안|windows 安全中心|windows 安全性',
  // Polkit / OS authentication dialogs (20+ locales)
  'authentication required|se requiere autenticación|authentification requise',
  'legitimierung erforderlich|authentifizierung erforderlich|autenticazione richiesta',
  'autenticação necessária|authenticatie vereist|autentisering krävs',
  'godkendelse påkrævet|autentisering kreves|todennus vaaditaan',
  'wymagane jest uwierzytelnienie|wymagane uwierzytelnianie|vyžadováno ověření',
  'требуется аутентификация|потрібна автентифікація|kimlik doğrulaması gerekli',
  'المصادقة مطلوبة|נדרש אימות|認証が必要です|인증이 필요합니다',
  '需要认证|需要身份验证|需要驗證',
  // Keyring unlock prompts (15+ locales)
  'unlock keyring|unlock login keyring|desbloquear el depósito de claves',
  'déverrouiller le trousseau|schlüsselbund entsperren|sblocca portachiavi',
  'desbloquear chaveiro|sleutelbos ontgrendelen|lås upp nyckelring',
  'odblokuj bazę kluczy|разблокировать связку ключей|キーリングのロック解除',
  '키 모음 잠금 해제|解锁密钥环|解鎖鑰匙圈'
])

export const USER_NOTIFICATION_CENTER_IDENTIFIERS = new Set<string>([
  'usernotificationcenter',
  'com.apple.usernotificationcenter'
])

export const AUTH_SHEET_KEYWORDS: readonly string[] = parseLines([
  'password|passcode|touch id|face id|authenticate|authentication',
  'authorization|authorize|keychain|permission|allow access|trust this',
  'certificate|admin|administrator|contraseña|autenticación|mot de passe',
  'authentification|passwort|kennwort|authentifizierung|senha|wachtwoord',
  'lösenord|hasło|пароль|аутентификация|parola|كلمة السر|סיסמה',
  'パスワード|認証|암호|인증|密码|密碼|验证|驗證'
])

export const SYSTEM_SETTINGS_BUNDLE_IDS = new Set<string>([
  'com.apple.systempreferences',
  'com.apple.systemsettings',
  'org.gnome.settings',
  'org.kde.systemsettings'
])

export const SYSTEM_SETTINGS_NAMES = new Set<string>(
  parseLines([
    'system settings|system preferences|systemsettings|systemsettings5',
    'gnome-control-center|configuración del sistema|ajustes del sistema',
    'preferencias del sistema|réglages système|préférences système|systemeinstellungen',
    'impostazioni di sistema|preferenze di sistema|ajustes do sistema',
    'definições do sistema|preferências do sistema|systeeminstellingen',
    'systeemvoorkeuren|systeminställningar|systemindstillinger|systeminnstillinger',
    'järjestelmäasetukset|ustawienia systemowe|preferencje systemowe',
    'nastavení systému|předvolby systému|системные настройки|системні параметри',
    'sistem ayarları|إعدادات النظام|הגדרות המערכת|システム設定',
    'システム環境設定|시스템 설정|시스템 환경설정|系统设置|系统偏好设置',
    '系統設定|系統偏好設定'
  ])
)

export const SENSITIVE_SETTINGS_PANE_PHRASES: readonly string[] = parseLines([
  'privacy & security|privacy and security|security & privacy|security and privacy',
  'touch id|filevault|login password|passwords|accessibility|screen recording',
  'screen & system audio recording|full disk access|lock screen|sign-in options',
  'windows hello|bitlocker|credential manager|account protection|device encryption',
  'privacidad y seguridad|seguridad y privacidad|confidentialité et sécurité',
  'sécurité et confidentialité|datenschutz & sicherheit|datenschutz und sicherheit',
  'privacy e sicurezza|sicurezza e privacy|privacidade e segurança',
  'segurança e privacidade|privacy en beveiliging|beveiliging en privacy',
  'integritet och säkerhet|säkerhet och integritet|anonymitet og sikkerhed',
  'sikkerhed og anonymitet|personvern og sikkerhet|sikkerhet og personvern',
  'tietosuoja ja suojaus|prywatność i ochrona|prywatność i bezpieczeństwo',
  'soukromí a zabezpečení|конфиденциальность и безопасность|защита и безопасность',
  'приватність і безпека|gizlilik ve güvenlik|الخصوصية والأمان|פרטיות ואבטחה',
  'プライバシーとセキュリティ|セキュリティとプライバシー|개인정보 보호 및 보안',
  '보안 및 개인 정보 보호|隐私与安全性|安全性与隐私|隱私權與安全性',
  '安全性與隱私權|locked'
])
