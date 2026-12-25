# Third-party components

The browser application uses platform APIs and system fonts. Its chart data and mark are generated for this project. No external JavaScript framework or remote service is required.

Windows builds retrieve the Microsoft WebView2 SDK from https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.2903.40 . The redistributable WebView2Loader.dll, LICENSE.txt and NOTICE.txt are extracted from that package. Both text files are included in the Windows release under the WebView2 prefix. Microsoft Edge WebView2 Runtime is a separate system dependency.

The macOS host links to the system AppKit, Foundation, CoreFoundation, Objective-C and WebKit libraries. The source does not bundle Apple frameworks or SDKs.

Zig, Xcode Command Line Tools and resvg-py are build tools. The optional reference CLI, smoke tests and exported Python filters use installed dependencies. Consult their respective licenses if you redistribute those tools or packages.
