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
                await DisplayAlertAsync("Update tersedia",
                    $"EPStudio {update.Version} tersedia. Versi aplikasi saat ini {currentVersion}.", "Buka update");
                await Browser.Default.OpenAsync(update.Url, BrowserLaunchMode.External);
            })));
    }

    private async void OnRawMessageReceived(object? sender, HybridWebViewRawMessageReceivedEventArgs e)
    {
        if (e.Message is not null) await _bridge.HandleAsync(StudioWebView, e.Message);
    }
}
