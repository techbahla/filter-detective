// Minimal declarations for cross-building against the macOS system ABI.
// Native macOS builds import the framework headers instead.
#include <objc/NSObject.h>
typedef struct {
    double x, y;
} NSPoint;
typedef struct {
    double width, height;
} NSSize;
typedef struct {
    NSPoint origin;
    NSSize size;
} NSRect;
typedef struct {
    NSUInteger location, length;
} NSRange;
#define NSMakeRect(x, y, w, h) ((NSRect){{x, y}, {w, h}})
#define NSMakeSize(w, h) ((NSSize){w, h})
#define NSNotFound __LONG_MAX__
#define NSWindowStyleMaskTitled 1
#define NSWindowStyleMaskClosable 2
#define NSWindowStyleMaskMiniaturizable 4
#define NSWindowStyleMaskResizable 8
#define NSBackingStoreBuffered 2
#define NSApplicationActivationPolicyRegular 0
#define NSModalResponseOK 1
#define WKNavigationActionPolicyAllow 1
#define WKNavigationActionPolicyCancel 0
#define NSUTF8StringEncoding 4
typedef NSInteger WKNavigationActionPolicy;
@class NSArray, NSURL, NSMenu, NSMenuItem, NSWindow, NSNotification, NSError, WKWebView, WKFrameInfo,
    WKUserContentController;
@interface NSString : NSObject
+ (instancetype)stringWithUTF8String:(const char *)s;
- (NSRange)rangeOfString:(NSString *)s;
- (instancetype)substringFromIndex:(NSUInteger)n;
- (instancetype)substringToIndex:(NSUInteger)n;
- (instancetype)lastPathComponent;
- (const char *)UTF8String;
- (BOOL)isEqualToString:(NSString *)s;
@end
@interface NSData : NSObject
- (instancetype)initWithBase64EncodedString:(NSString *)s options:(NSUInteger)opts;
- (NSUInteger)length;
- (BOOL)writeToURL:(NSURL *)url atomically:(BOOL)a;
@end
@interface NSURL : NSObject
- (NSString *)absoluteString;
@end
@interface NSApplication : NSObject
+ (NSApplication *)sharedApplication;
- (BOOL)setActivationPolicy:(NSInteger)p;
- (void)setDelegate:(id)d;
- (void)setMainMenu:(NSMenu *)m;
- (void)activateIgnoringOtherApps:(BOOL)flag;
- (void)run;
- (void)terminate:(id)sender;
@end
@interface NSMenuItem : NSObject
- (void)setSubmenu:(NSMenu *)m;
@end
@interface NSMenu : NSObject
- (instancetype)initWithTitle:(NSString *)s;
- (void)addItem:(NSMenuItem *)item;
- (NSMenuItem *)addItemWithTitle:(NSString *)title action:(SEL)a keyEquivalent:(NSString *)key;
@end
@interface NSWindow : NSObject
- (instancetype)initWithContentRect:(NSRect)rect
                          styleMask:(NSUInteger)style
                            backing:(NSUInteger)b
                              defer:(BOOL)d;
- (void)setTitle:(NSString *)s;
- (void)setMinSize:(NSSize)s;
- (void)setContentView:(id)v;
- (void)center;
- (void)makeKeyAndOrderFront:(id)sender;
- (void)performClose:(id)sender;
@end
@interface NSSavePanel : NSObject
+ (instancetype)savePanel;
- (void)setNameFieldStringValue:(NSString *)s;
- (NSInteger)runModal;
- (NSURL *)URL;
@end
@interface NSOpenPanel : NSSavePanel
+ (instancetype)openPanel;
- (void)setAllowsMultipleSelection:(BOOL)b;
- (void)setCanChooseDirectories:(BOOL)b;
- (NSArray *)URLs;
@end
@interface WKOpenPanelParameters : NSObject
- (BOOL)allowsMultipleSelection;
@end
@interface WKUserContentController : NSObject
- (void)addScriptMessageHandler:(id)obj name:(NSString *)n;
@end
@interface WKWebViewConfiguration : NSObject
- (WKUserContentController *)userContentController;
@end
@interface WKWebView : NSObject
- (instancetype)initWithFrame:(NSRect)rect configuration:(WKWebViewConfiguration *)cfg;
- (void)setUIDelegate:(id)d;
- (void)setNavigationDelegate:(id)d;
- (id)loadHTMLString:(NSString *)s baseURL:(NSURL *)url;
- (void)evaluateJavaScript:(NSString *)source completionHandler:(void (^)(id, NSError *))cb;
@end
@interface WKFrameInfo : NSObject
- (BOOL)isMainFrame;
@end
@interface WKScriptMessage : NSObject
- (id)body;
- (WKFrameInfo *)frameInfo;
@end
@interface NSURLRequest : NSObject
- (NSURL *)URL;
@end
@interface WKNavigationAction : NSObject
- (NSURLRequest *)request;
@end
