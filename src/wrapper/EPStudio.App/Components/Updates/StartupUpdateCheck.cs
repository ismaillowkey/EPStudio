using System.Net.Http;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace EPStudio.App.Components.Updates;

public sealed class StartupUpdateCheck
{
    private const string Endpoint = "https://api.github.com/repos/ismaillowkey/EPStudio/releases/latest";
    private const string ReleasePath = "/ismaillowkey/EPStudio/releases/tag/";
    private static readonly HttpClient SharedClient = new() { MaxResponseContentBufferSize = 1024 * 1024 };
    private readonly HttpClient _client;
    private int _started;

    public StartupUpdateCheck() : this(SharedClient) { }

    internal StartupUpdateCheck(HttpClient client) => _client = client;

    // The caller starts this off the UI thread and dispatches only the notification to it.
    public async Task RunOnceAsync(string currentVersion, Func<ReleaseUpdate, Task> notifyAsync)
    {
        if (Interlocked.Exchange(ref _started, 1) != 0) return;
        try
        {
            if (!TryVersion(currentVersion, out var current)) return;
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(6));
            using var request = new HttpRequestMessage(HttpMethod.Get, Endpoint);
            request.Headers.UserAgent.ParseAdd("EPStudio/" + currentVersion);
            request.Headers.Accept.ParseAdd("application/vnd.github+json");
            using var response = await _client.SendAsync(request, HttpCompletionOption.ResponseContentRead,
                timeout.Token).ConfigureAwait(false);
            if (!response.IsSuccessStatusCode) return;

            using var document = JsonDocument.Parse(await response.Content.ReadAsStringAsync(timeout.Token).ConfigureAwait(false));
            var release = document.RootElement;
            if (release.GetProperty("draft").GetBoolean() || release.GetProperty("prerelease").GetBoolean()) return;
            if (!TryVersion(release.GetProperty("tag_name").GetString(), out var latest) || latest <= current) return;
            if (!Uri.TryCreate(release.GetProperty("html_url").GetString(), UriKind.Absolute, out var url)
                || url.Scheme != Uri.UriSchemeHttps || url.Host != "github.com" || !url.IsDefaultPort
                || url.UserInfo.Length != 0 || url.Query.Length != 0 || url.Fragment.Length != 0
                || !url.AbsolutePath.StartsWith(ReleasePath, StringComparison.OrdinalIgnoreCase)
                || url.AbsolutePath.Length <= ReleasePath.Length) return;

            await notifyAsync(new ReleaseUpdate(latest!.ToString(3), url)).ConfigureAwait(false);
        }
        catch (Exception)
        {
            // Offline, timeout, rate limits, malformed responses, and UI/browser failures are optional work.
            // Keep startup silent and usable, without retrying or reporting an error to the user.
        }
    }

    private static bool TryVersion(string? value, out Version? version)
    {
        version = null;
        if (value is null) return false;
        var match = Regex.Match(value.Trim(), @"^v?(\d+)\.(\d+)\.(\d+)$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        return match.Success && Version.TryParse(match.Value.TrimStart('v', 'V'), out version);
    }
}

public sealed record ReleaseUpdate(string Version, Uri Url);
