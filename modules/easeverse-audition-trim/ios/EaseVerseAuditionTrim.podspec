Pod::Spec.new do |s|
  s.name = 'EaseVerseAuditionTrim'
  s.version = '1.0.0'
  s.summary = 'Local audition video trimming for EaseVerse'
  s.description = s.summary
  s.license = { :type => 'Proprietary' }
  s.author = 'Creatorhub AS'
  s.homepage = 'https://easeverse.netlify.app'
  s.platforms = { :ios => '16.4' }
  s.swift_version = '5.9'
  s.source = { :git => 'https://github.com/creaotrhubn26/EaseVerse.git' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.framework = 'AVFoundation'
  s.source_files = '**/*.swift'
end
