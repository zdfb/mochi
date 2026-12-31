#import <AppKit/AppKit.h>
#import <unistd.h>

// Only move focus between this windowless accessory and the isolated test app.
int main(int argc, char **argv) {
    @autoreleasepool {
        if (argc != 2) return 1;
        NSWorkspace *workspace = NSWorkspace.sharedWorkspace;
        NSRunningApplication *target = workspace.frontmostApplication;
        if (target.processIdentifier != atoi(argv[1])) return 2;
        NSApplication *app = [NSApplication sharedApplication];
        [app setActivationPolicy:NSApplicationActivationPolicyAccessory];
        [app finishLaunching];
        [app activateIgnoringOtherApps:YES];
        [NSTimer scheduledTimerWithTimeInterval:10 repeats:NO block:^(NSTimer *timer) {
            if (workspace.frontmostApplication.processIdentifier != getpid() || target.terminated)
                exit(3);
            exit([target activateWithOptions:0] ? 0 : 4);
        }];
        [app run];
    }
    return 1;
}
