using CommunityToolkit.Maui;
using EPStudio.App.Components.Host;
using EPStudio.App.Components.Updates;
using Microsoft.Extensions.Logging;
using Microsoft.Maui.LifecycleEvents;

namespace EPStudio.App;

public static class MauiProgram
{
    public static MauiApp CreateMauiApp()
    {
#if WINDOWS
        // Configure before DI constructs MainPage and initializes its WebView.
        Environment.SetEnvironmentVariable("WEBVIEW2_USER_DATA_FOLDER", Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EPStudio", "WebView2"));
#endif
        var builder = MauiApp.CreateBuilder();
        builder.UseMauiApp<App>()
            .UseMauiCommunityToolkit()
            .ConfigureFonts(fonts =>
            {
                fonts.AddFont("OpenSans-Regular.ttf", "OpenSansRegular");
                fonts.AddFont("OpenSans-Semibold.ttf", "OpenSansSemibold");
            });
        builder.Services.AddSingleton<SceneFiles>();
        builder.Services.AddSingleton<NativeBridge>();
        builder.Services.AddSingleton<StartupUpdateCheck>();
        builder.Services.AddSingleton<MainPage>();
#if WINDOWS
        builder.ConfigureLifecycleEvents(events => events.AddWindows(windows =>
            windows.OnWindowCreated(nativeWindow => nativeWindow.AppWindow.SetPresenter(
                Microsoft.UI.Windowing.AppWindowPresenterKind.FullScreen))));
#endif
#if DEBUG
        builder.Logging.AddDebug();
        builder.Services.AddHybridWebViewDeveloperTools();
#endif
        return builder.Build();
    }
}
