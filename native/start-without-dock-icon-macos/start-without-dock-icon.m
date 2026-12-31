// Loaded by Ceruden's Mac program before it starts. Behind the fast window it must never get a Dock icon,
// and macOS reads that from the bundle, which both share, as the program first registers.
#import <Foundation/Foundation.h>
#import <crt_externs.h>
#import <string.h>

__attribute__((constructor)) static void startWithoutDockIcon(void) {
  int count = *_NSGetArgc();
  char **given = *_NSGetArgv();
  for (int at = 1; at < count; at += 1) {
    if (strcmp(given[at], "--behind-fast-window") != 0) {
      continue;
    }
    @autoreleasepool {
      NSDictionary *about = NSBundle.mainBundle.infoDictionary;
      if ([about isKindOfClass:NSMutableDictionary.class]) {
        ((NSMutableDictionary *)about)[@"LSUIElement"] = @"1";
      }
    }
    return;
  }
}
