// A dedicated AppKit window using the system WebKit runtime. No server.
#ifdef FD_CROSS
#import "mac_abi.h"
#else
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#endif
#include <string.h>
#include "payload.h"

@interface Detective : NSObject
#ifndef FD_CROSS
                       <NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate, WKScriptMessageHandler>
#endif
{
    NSWindow *window;
    WKWebView *browser;
}
@end
@implementation Detective
- (void)applicationDidFinishLaunching:(NSNotification *)note {
    NSApplication *app = [NSApplication sharedApplication];
    NSMenu *bar = [NSMenu new];
    NSMenuItem *root = [NSMenuItem new];
    NSMenu *menu = [[NSMenu alloc] initWithTitle:@"Filter Detective"];
    [menu addItemWithTitle:@"Close window" action:@selector(performClose:) keyEquivalent:@"w"];
    [menu addItemWithTitle:@"Quit Filter Detective" action:@selector(terminate:) keyEquivalent:@"q"];
    [bar addItem:root];
    [root setSubmenu:menu];
    [app setMainMenu:bar];
    NSRect rect = NSMakeRect(0, 0, 1200, 780);
    window =
        [[NSWindow alloc] initWithContentRect:rect
                                    styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable |
                                              NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable
                                      backing:NSBackingStoreBuffered
                                        defer:NO];
    [window setTitle:@"Filter Detective"];
    [window setMinSize:NSMakeSize(760, 540)];
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    [[config userContentController] addScriptMessageHandler:self name:@"exportFile"];
    browser = [[WKWebView alloc] initWithFrame:rect configuration:config];
    [browser setUIDelegate:self];
    [browser setNavigationDelegate:self];
    [window setContentView:browser];
    [window center];
    [window makeKeyAndOrderFront:nil];
    [app activateIgnoringOtherApps:YES];
    [browser loadHTMLString:[NSString stringWithUTF8String:(const char *)payload] baseURL:nil];
}
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)sender {
    return YES;
}
- (void)webView:(WKWebView *)web
    decidePolicyForNavigationAction:(WKNavigationAction *)action
                    decisionHandler:(void (^)(WKNavigationActionPolicy))answer {
    NSString *url = [[[action request] URL] absoluteString];
    answer(!url || [url isEqualToString:@"about:blank"] ? WKNavigationActionPolicyAllow
                                                        : WKNavigationActionPolicyCancel);
}
- (void)webView:(WKWebView *)web
    runOpenPanelWithParameters:(WKOpenPanelParameters *)params
              initiatedByFrame:(WKFrameInfo *)frame
             completionHandler:(void (^)(NSArray *))reply {
    NSOpenPanel *open = [NSOpenPanel openPanel];
    [open setAllowsMultipleSelection:[params allowsMultipleSelection]];
    [open setCanChooseDirectories:NO];
    reply([open runModal] == NSModalResponseOK ? [open URLs] : nil);
}
- (void)userContentController:(WKUserContentController *)sender
      didReceiveScriptMessage:(WKScriptMessage *)msg {
    if (![[msg frameInfo] isMainFrame] || ![[msg body] isKindOfClass:[NSString class]])
        return;
    NSString *body = [msg body];
    NSRange split = [body rangeOfString:@"|"];
    if (split.location == NSNotFound || split.location > 96 || !split.location)
        return;
    NSString *name = [[body substringToIndex:split.location] lastPathComponent];
    const char *file = [name UTF8String];
    const char *ext = file ? strrchr(file, '.') : NULL;
    if (!ext ||
        strspn(file, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-.") != strlen(file) ||
        (strcmp(ext, ".png") && strcmp(ext, ".json") && strcmp(ext, ".cube") && strcmp(ext, ".py") &&
         strcmp(ext, ".glsl") && strcmp(ext, ".zip")))
        return;
    NSData *data = [[NSData alloc] initWithBase64EncodedString:[body substringFromIndex:split.location + 1]
                                                       options:0];
    NSString *result = @"window.saveDone('failed')";
    if ([data length] > 0 && [data length] <= 180 * 1024 * 1024) {
        NSSavePanel *save = [NSSavePanel savePanel];
        [save setNameFieldStringValue:name];
        if ([save runModal] != NSModalResponseOK)
            result = @"window.saveDone('cancelled')";
        else if ([data writeToURL:[save URL] atomically:YES])
            result = @"window.saveDone('saved')";
    }
    [data release];
    [browser evaluateJavaScript:result completionHandler:nil];
}
@end
int main(void) {
    @autoreleasepool {
        NSApplication *app = [NSApplication sharedApplication];
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        Detective *delegate = [Detective new];
        [app setDelegate:delegate];
        [app run];
    }
    return 0;
}
