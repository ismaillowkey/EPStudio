using EPStudio.App.Components.Host;
using EPStudio.App.Components.Updates;
using Microsoft.Maui.ApplicationModel;

namespace EPStudio.App;

public partial class MainPage : ContentPage
{
    private readonly NativeBridge _bridge;
    private readonly StartupUpdateCheck _updates;

    public MainPage(NativeBridge bridge, StartupUpdateCheck updates)
    {
        InitializeComponent();
        _bridge = bridge;
        _updates = updates;
        Loaded += OnLoaded;
    }

    private void OnLoaded(object? sender, EventArgs e)
    {
        // Windows may expose a fourth assembly/package revision; releases use x.y.z.
        var installedVersion = AppInfo.Current.Version;
        var currentVersion = $"{installedVersion.Major}.{installedVersion.Minor}.{Math.Max(installedVersion.Build, 0)}";
        _ = Task.Run(() => _updates.RunOnceAsync(currentVersion, update =>
            MainThread.InvokeOnMainThreadAsync(async () =>
            {
                if (Window is null || Handler is null) return;
                var open = await DisplayAlertAsync("Update tersedia",
                    $"EPStudio {update.Version} tersedia. Versi aplikasi saat ini {currentVersion}.",
                    "Buka update", "Nanti");
                if (!open) return;

                // Android needs HTTPS intent visibility in its manifest. A browser can still be
                // missing or disabled, so keep the release URL visible if launching fails.
                var launched = false;
                try { launched = await Browser.Default.OpenAsync(update.Url, BrowserLaunchMode.External); }
                catch (Exception) { /* Try the system browser presentation below. */ }
                if (!launched)
                {
                    try { launched = await Browser.Default.OpenAsync(update.Url, BrowserLaunchMode.SystemPreferred); }
                    catch (Exception) { /* Show the URL so the user can open it manually. */ }
                }
                if (!launched)
                    await DisplayAlertAsync("Browser tidak tersedia",
                        $"Buka halaman update ini secara manual:\n{update.Url}", "OK");
            })));
    }

    private async void OnRawMessageReceived(object? sender, HybridWebViewRawMessageReceivedEventArgs e)
    {
        if (e.Message is not null) await _bridge.HandleAsync(StudioWebView, e.Message);
    }
}
