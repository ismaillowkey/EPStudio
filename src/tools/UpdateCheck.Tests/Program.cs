using System.Net;
using System.Text;
using System.Text.Json;
using EPStudio.App.Components.Updates;

var passed = 0;

string Release(string tag, bool draft = false, bool prerelease = false,
    string url = "https://github.com/ismaillowkey/EPStudio/releases/tag/v0.1.10") =>
    JsonSerializer.Serialize(new { tag_name = tag, html_url = url, draft, prerelease });

async Task Verify(string name, string body, string? expectedVersion = null,
    HttpStatusCode status = HttpStatusCode.OK, Exception? error = null, string current = "0.1.8")
{
    using var handler = new FakeGitHub(body, status, error);
    using var client = new HttpClient(handler);
    var checker = new StartupUpdateCheck(client);
    var notifications = new List<ReleaseUpdate>();
    await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => checker.RunOnceAsync(current, update =>
    {
        notifications.Add(update);
        return Task.CompletedTask;
    })));
    if (handler.Requests != 1) throw new Exception(name + ": startup must make exactly one request.");
    if (notifications.Count != (expectedVersion is null ? 0 : 1)
        || (expectedVersion is not null && notifications[0].Version != expectedVersion))
        throw new Exception(name + ": wrong update notification.");
    if (notifications.Count > 0 && notifications[0].Url.AbsoluteUri !=
        "https://github.com/ismaillowkey/EPStudio/releases/tag/v0.1.10")
        throw new Exception(name + ": wrong release link.");
    Console.WriteLine("PASS " + name);
    passed++;
}

await Verify("numeric patch comparison", Release("v0.1.10"), "0.1.10");
await Verify("tag without v prefix", Release("0.1.10"), "0.1.10");
await Verify("new major version", Release("v1.0.0"), "1.0.0");
await Verify("same version stays silent", Release("v0.1.8"));
await Verify("older release stays silent", Release("v0.1.7"));
await Verify("numeric minor comparison", Release("v0.9.99"), current: "0.10.0");
await Verify("draft is ignored", Release("v0.1.10", draft: true));
await Verify("prerelease is ignored", Release("v0.1.10", prerelease: true));
await Verify("prerelease tag is ignored", Release("v0.1.10-beta.1"));
await Verify("nonversion tag is ignored", Release("latest"));
await Verify("overflowing version is ignored", Release("v99999999999999.0.0"));
await Verify("invalid JSON is ignored", "not JSON");
await Verify("wrong JSON shape is ignored", "[]");
await Verify("missing fields are ignored", "{}");
await Verify("wrong field types are ignored", "{\"draft\":\"false\"}");
await Verify("404 is silent", "{}", status: HttpStatusCode.NotFound);
await Verify("rate limit is silent", "{}", status: HttpStatusCode.Forbidden);
await Verify("server error is silent", "{}", status: HttpStatusCode.InternalServerError);
await Verify("offline is silent", "", error: new HttpRequestException("offline"));
await Verify("timeout is silent", "", error: new TaskCanceledException("timeout"));
await Verify("external link is ignored", Release("v0.1.10", url: "https://example.com/update"));
await Verify("different repository is ignored", Release("v0.1.10", url: "https://github.com/another/repo/releases/tag/v0.1.10"));
await Verify("insecure link is ignored", Release("v0.1.10", url: "http://github.com/ismaillowkey/EPStudio/releases/tag/v0.1.10"));

using (var handler = new FakeGitHub("", HttpStatusCode.OK, waitForCancellation: true))
using (var client = new HttpClient(handler))
{
    var clock = System.Diagnostics.Stopwatch.StartNew();
    await new StartupUpdateCheck(client).RunOnceAsync("0.1.8", _ => throw new Exception("must stay silent"));
    if (clock.Elapsed < TimeSpan.FromSeconds(5) || clock.Elapsed > TimeSpan.FromSeconds(10) || !handler.Cancelled)
        throw new Exception("Network deadline did not cancel the pending request.");
    Console.WriteLine("PASS pending network request is cancelled after six seconds");
    passed++;
}

using (var handler = new FakeGitHub(Release("v0.1.10"), HttpStatusCode.OK))
using (var client = new HttpClient(handler))
{
    var checker = new StartupUpdateCheck(client);
    await checker.RunOnceAsync("0.1.8", _ => throw new InvalidOperationException("browser unavailable"));
    await checker.RunOnceAsync("0.1.8", _ => throw new Exception("must not retry"));
    if (handler.Requests != 1) throw new Exception("UI/browser failure must not retry.");
    Console.WriteLine("PASS UI/browser failure is silent and does not retry");
    passed++;
}

Console.WriteLine($"{passed} update checks passed.");

sealed class FakeGitHub(string body, HttpStatusCode status, Exception? error = null, bool waitForCancellation = false) : HttpMessageHandler
{
    public int Requests { get; private set; }
    public bool Cancelled { get; private set; }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Requests++;
        if (request.RequestUri?.AbsoluteUri != "https://api.github.com/repos/ismaillowkey/EPStudio/releases/latest"
            || request.Method != HttpMethod.Get || !request.Headers.UserAgent.ToString().StartsWith("EPStudio/")
            || request.Headers.Accept.ToString() != "application/vnd.github+json" || !cancellationToken.CanBeCanceled)
            throw new Exception("Wrong GitHub request.");
        await Task.Yield();
        if (waitForCancellation)
        {
            try { await Task.Delay(Timeout.Infinite, cancellationToken); }
            catch (OperationCanceledException) { Cancelled = true; throw; }
        }
        if (error is not null) throw error;
        return new HttpResponseMessage(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };
    }
}
