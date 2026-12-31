Pod::Spec.new do |s|
  s.name = 'CerudenNotificationDismissal'
  s.version = '0.0.1'
  s.summary = 'Native notification dismissal and sequence fencing'
  s.description = s.summary
  s.license = { :type => 'MIT' }
  s.author = 'Ceruden'
  s.homepage = 'https://ceruden.com'
  s.source = { :git => 'https://github.com/eoinforker/ceruden.git' }
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end
