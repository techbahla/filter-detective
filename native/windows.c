// Filter Detective: Win32 host for the bundled, offline WebView2 app.
#define WIN32_LEAN_AND_MEAN
#define UNICODE
#define _UNICODE
#define COBJMACROS
#define WINVER 0x0A00
#include <windows.h>
#include <shlobj.h>
#include <commdlg.h>
#include <wincrypt.h>
#include <wchar.h>
#include <WebView2.h>
#include "payload.h"

static HWND win;
static ICoreWebView2Controller *controller;
static ICoreWebView2 *view;
static const UINT SAVE_DATA = WM_APP + 1;
static const UINT FAIL_INIT = WM_APP + 2;
static int saving = 0;
static void fail(void) { PostMessageW(win, FAIL_INIT, 0, 0); }
static void notify(int status) {
    if (view)
        view->lpVtbl->ExecuteScript(view,
                                    status == 1   ? L"window.saveDone('saved')"
                                    : status == 0 ? L"window.saveDone('cancelled')"
                                                  : L"window.saveDone('failed')",
                                    NULL);
}

// Only accept named downloads from our own bundled page. Always show Save As.
static void save_data(LPWSTR msg) {
    int status = -1;
    BYTE *buf = NULL;
    LPWSTR data = wcschr(msg, L'|');
    if (!data || data - msg > 96 || data == msg)
        goto done;
    *data++ = 0;
    if (wcsspn(msg, L"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-.") != wcslen(msg))
        goto done;
    const wchar_t *ext = wcsrchr(msg, L'.');
    if (!ext || (wcscmp(ext, L".png") && wcscmp(ext, L".cube") && wcscmp(ext, L".json") &&
                 wcscmp(ext, L".zip") && wcscmp(ext, L".py") && wcscmp(ext, L".glsl")))
        goto done;
    DWORD size = 0;
    if (!CryptStringToBinaryW(data, 0, CRYPT_STRING_BASE64, NULL, &size, NULL, NULL) || !size ||
        size > 180 * 1024 * 1024)
        goto done;
    buf = malloc(size);
    if (!buf || !CryptStringToBinaryW(data, 0, CRYPT_STRING_BASE64, buf, &size, NULL, NULL))
        goto done;
    WCHAR target[4096] = {0};
    wcscpy(target, msg);
    OPENFILENAMEW dialog = {0};
    dialog.lStructSize = sizeof(dialog);
    dialog.hwndOwner = win;
    dialog.lpstrFile = target;
    dialog.nMaxFile = 4096;
    dialog.lpstrDefExt = ext + 1;
    dialog.lpstrTitle = L"Save from Filter Detective";
    dialog.lpstrFilter = L"All files\0*.*\0\0";
    dialog.Flags = OFN_OVERWRITEPROMPT | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR | OFN_EXPLORER;
    if (!GetSaveFileNameW(&dialog)) {
        status = CommDlgExtendedError() ? -1 : 0;
        goto done;
    }
    HANDLE out = CreateFileW(target, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    if (out != INVALID_HANDLE_VALUE) {
        DWORD wrote = 0;
        BOOL ok = WriteFile(out, buf, size, &wrote, NULL);
        if (CloseHandle(out) && ok && wrote == size)
            status = 1;
    }
done:
    free(buf);
    CoTaskMemFree(msg);
    saving = 0;
    notify(status);
}

// These callbacks have process lifetime. Each exposes only its declared COM type.
#define CALLBACK_OBJ(key, Type, IID, A, B)                                                                 \
    static HRESULT STDMETHODCALLTYPE key##_qi(Type *s, REFIID iid, void **out) {                           \
        static GUID kind = IID;                                                                            \
        static GUID unk = {0, 0, 0, {192, 0, 0, 0, 0, 0, 0, 70}};                                          \
        if (!out)                                                                                          \
            return E_POINTER;                                                                              \
        *out = NULL;                                                                                       \
        if (!IsEqualGUID(iid, &kind) && !IsEqualGUID(iid, &unk))                                           \
            return E_NOINTERFACE;                                                                          \
        *out = s;                                                                                          \
        return S_OK;                                                                                       \
    }                                                                                                      \
    static ULONG STDMETHODCALLTYPE key##_hold(Type *s) {                                                   \
        (void)s;                                                                                           \
        return 2;                                                                                          \
    }                                                                                                      \
    static ULONG STDMETHODCALLTYPE key##_drop(Type *s) {                                                   \
        (void)s;                                                                                           \
        return 1;                                                                                          \
    }                                                                                                      \
    static HRESULT STDMETHODCALLTYPE key##_invoke(Type *, A, B);                                           \
    static Type##Vtbl key##_methods = {key##_qi, key##_hold, key##_drop, key##_invoke};                    \
    static Type key = {&key##_methods};                                                                    \
    static HRESULT STDMETHODCALLTYPE key##_invoke(Type *self, A first, B second)
#define MSGID {0x57213f19, 0x00e6, 0x49fa, {0x8e, 7, 0x89, 0x8e, 0xa0, 0x1e, 0xcb, 0xd2}}
#define NAVID {0x9adbe429, 0xf36d, 0x432b, {0x9d, 0xdc, 0xf8, 0x88, 0x1f, 0xbd, 0x76, 0xe3}}
#define WINID {0xd4c185fe, 0xc81c, 0x4989, {0x97, 0xaf, 0x2d, 0x3f, 0xa7, 0xab, 0x56, 0x51}}
#define CTRLID {0x6c4819f3, 0xc9b7, 0x4260, {0x81, 0x27, 0xc9, 0xf5, 0xbd, 0xe7, 0xf6, 0x8c}}
#define ENVID {0x4e8a3389, 0xc9d8, 0x4bd2, {0xb6, 0xb5, 0x12, 0x4f, 0xee, 0x6c, 0xc1, 0x4d}}
CALLBACK_OBJ(message, ICoreWebView2WebMessageReceivedEventHandler, MSGID, ICoreWebView2 *,
             ICoreWebView2WebMessageReceivedEventArgs *) {
    LPWSTR body = NULL, origin = NULL;
    if (SUCCEEDED(second->lpVtbl->get_Source(second, &origin)) && origin &&
        !wcscmp(origin, L"about:blank") &&
        SUCCEEDED(second->lpVtbl->TryGetWebMessageAsString(second, &body)) && body) {
        if (!saving && PostMessageW(win, SAVE_DATA, 0, (LPARAM)body)) {
            saving = 1;
            body = NULL;
        }
    }
    CoTaskMemFree(origin);
    CoTaskMemFree(body);
    return S_OK;
}
CALLBACK_OBJ(nav, ICoreWebView2NavigationStartingEventHandler, NAVID, ICoreWebView2 *,
             ICoreWebView2NavigationStartingEventArgs *) {
    LPWSTR uri = NULL;
    if (FAILED(second->lpVtbl->get_Uri(second, &uri)) || !uri || wcscmp(uri, L"about:blank"))
        second->lpVtbl->put_Cancel(second, TRUE);
    CoTaskMemFree(uri);
    return S_OK;
}
CALLBACK_OBJ(popup, ICoreWebView2NewWindowRequestedEventHandler, WINID, ICoreWebView2 *,
             ICoreWebView2NewWindowRequestedEventArgs *) {
    second->lpVtbl->put_Handled(second, TRUE);
    return S_OK;
}
static void resize(void) {
    if (controller) {
        RECT r;
        GetClientRect(win, &r);
        controller->lpVtbl->put_Bounds(controller, r);
    }
}
CALLBACK_OBJ(ready, ICoreWebView2CreateCoreWebView2ControllerCompletedHandler, CTRLID, HRESULT,
             ICoreWebView2Controller *) {
    if (FAILED(first) || !second) {
        fail();
        return S_OK;
    }
    controller = second;
    controller->lpVtbl->AddRef(controller);
    if (FAILED(controller->lpVtbl->get_CoreWebView2(controller, &view)) || !view) {
        fail();
        return S_OK;
    }
    EventRegistrationToken t;
    if (FAILED(view->lpVtbl->add_NavigationStarting(view, &nav, &t)) ||
        FAILED(view->lpVtbl->add_NewWindowRequested(view, &popup, &t)) ||
        FAILED(view->lpVtbl->add_WebMessageReceived(view, &message, &t))) {
        fail();
        return S_OK;
    }
    ICoreWebView2Settings *settings = NULL;
    if (SUCCEEDED(view->lpVtbl->get_Settings(view, &settings))) {
        settings->lpVtbl->put_AreDefaultContextMenusEnabled(settings, FALSE);
        settings->lpVtbl->put_AreDevToolsEnabled(settings, FALSE);
        settings->lpVtbl->put_IsWebMessageEnabled(settings, TRUE);
        settings->lpVtbl->Release(settings);
    }
    resize();
    controller->lpVtbl->put_IsVisible(controller, TRUE);
    int len = MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, (LPCSTR)payload, -1, NULL, 0);
    LPWSTR html = calloc(len, sizeof(WCHAR));
    if (!html || !MultiByteToWideChar(CP_UTF8, 0, (LPCSTR)payload, -1, html, len) ||
        FAILED(view->lpVtbl->NavigateToString(view, html)))
        fail();
    free(html);
    return S_OK;
}
CALLBACK_OBJ(environment, ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler, ENVID, HRESULT,
             ICoreWebView2Environment *) {
    if (FAILED(first) || !second ||
        FAILED(second->lpVtbl->CreateCoreWebView2Controller(second, win, &ready)))
        fail();
    return S_OK;
}
static LRESULT CALLBACK wndproc(HWND h, UINT msg, WPARAM w, LPARAM l) {
    if (msg == SAVE_DATA) {
        save_data((LPWSTR)l);
        return 0;
    }
    if (msg == FAIL_INIT) {
        MessageBoxW(
            h,
            L"Could not start WebView2. Keep the included DLL beside the application and check the "
            L"Microsoft Edge WebView2 Runtime. You can also open FilterDetective.html in your browser.",
            L"Filter Detective", MB_ICONINFORMATION | MB_OK);
        DestroyWindow(h);
        return 0;
    }
    switch (msg) {
    case WM_SIZE:
        resize();
        return 0;
    case WM_MOVE:
        if (controller)
            controller->lpVtbl->NotifyParentWindowPositionChanged(controller);
        break;
    case WM_SETFOCUS:
        if (controller)
            controller->lpVtbl->MoveFocus(controller, COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
        break;
    case WM_DPICHANGED: {
        RECT *r = (RECT *)l;
        SetWindowPos(h, NULL, r->left, r->top, r->right - r->left, r->bottom - r->top,
                     SWP_NOZORDER | SWP_NOACTIVATE);
        return 0;
    }
    case WM_DESTROY:
        if (view) {
            view->lpVtbl->Release(view);
            view = NULL;
        }
        if (controller) {
            controller->lpVtbl->Close(controller);
            controller->lpVtbl->Release(controller);
            controller = NULL;
        }
        PostQuitMessage(0);
        return 0;
    }
    return DefWindowProcW(h, msg, w, l);
}
typedef HRESULT(STDAPICALLTYPE *StartFn)(PCWSTR, PCWSTR, ICoreWebView2EnvironmentOptions *,
                                         ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler *);
int WINAPI WinMain(HINSTANCE instance, HINSTANCE prev, LPSTR command, int show) {
    if (FAILED(CoInitializeEx(NULL, COINIT_APARTMENTTHREADED)))
        return 1;
    WNDCLASSW wc = {0};
    wc.lpfnWndProc = wndproc;
    wc.hInstance = instance;
    wc.hIcon = LoadIconW(instance, MAKEINTRESOURCEW(101));
    wc.hCursor = LoadCursorW(NULL, IDC_ARROW);
    wc.hbrBackground = (HBRUSH)(COLOR_WINDOW + 1);
    wc.lpszClassName = L"FilterDetectiveDesktop";
    if (!RegisterClassW(&wc))
        return 2;
    win = CreateWindowW(wc.lpszClassName, L"Filter Detective", WS_OVERLAPPEDWINDOW, CW_USEDEFAULT,
                        CW_USEDEFAULT, 1300, 900, NULL, NULL, instance, NULL);
    if (!win)
        return 3;
    ShowWindow(win, (GetSystemMetrics(SM_CXSCREEN) < 1350 || GetSystemMetrics(SM_CYSCREEN) < 940)
                        ? SW_SHOWMAXIMIZED
                        : show);
    WCHAR profile[MAX_PATH + 48] = {0};
    HMODULE dll = LoadLibraryExW(L"WebView2Loader.dll", NULL,
                                 LOAD_LIBRARY_SEARCH_APPLICATION_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32);
    StartFn start = dll ? (StartFn)GetProcAddress(dll, "CreateCoreWebView2EnvironmentWithOptions") : NULL;
    if (!start ||
        FAILED(SHGetFolderPathW(NULL, CSIDL_LOCAL_APPDATA | CSIDL_FLAG_CREATE, NULL, 0, profile)) ||
        FAILED(start(NULL, wcscat(profile, L"\\FilterDetective.WebView2"), NULL, &environment)))
        fail();
    MSG msg;
    while (GetMessageW(&msg, NULL, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }
    CoUninitialize();
    return 0;
}
