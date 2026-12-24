using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Logging;

namespace EPStudio.App.Components.Host;

// Extend this dispatcher for future C# services. Copied frontend files stay untouched.
public sealed class NativeBridge(SceneFiles scenes, ILogger<NativeBridge> logger)
{
    public async Task HandleAsync(HybridWebView webView, string message)
    {
        var id = 0;
        string? result = null;
        string? error = null;
        try
        {
            if (Encoding.UTF8.GetByteCount(message) > SceneFiles.MaxSceneBytes * 2)
                throw new InvalidDataException("Host message is too large.");
            using var document = JsonDocument.Parse(message);
            var root = document.RootElement;
            id = root.GetProperty("id").GetInt32();
            if (id <= 0) return;
            var method = root.GetProperty("type").GetString();
            var payload = root.TryGetProperty("payload", out var value) && value.ValueKind == JsonValueKind.String
                ? value.GetString() : null;
            result = await MainThread.InvokeOnMainThreadAsync(async () => method switch
            {
                "saveScene" => await scenes.SaveAsync(payload),
                "openScene" => await scenes.OpenAsync(),
                "ping" => "pong",
                "getAppInfo" => JsonSerializer.Serialize(new HostInfo(AppInfo.Current.Name,
                    AppInfo.Current.VersionString, DeviceInfo.Current.Platform.ToString()), BridgeJsonContext.Default.HostInfo),
                _ => throw new NotSupportedException($"Unknown EPStudio host method: {method}")
            });
        }
        catch (Exception ex)
        {
            logger.LogWarning(ex, "EPStudio host request failed (id {RequestId})", id);
            error = ex.Message;
        }
        if (id <= 0) return;
        var reply = JsonSerializer.Serialize(new HostReply(id, result, error), BridgeJsonContext.Default.HostReply);
        try
        {
            await MainThread.InvokeOnMainThreadAsync(() => webView.EvaluateJavaScriptAsync(
                "window.__epStudioNativeReply(" + reply + ")"));
        }
        catch (Exception ex) { logger.LogWarning(ex, "EPStudio page could not receive the host reply"); }
    }
}

internal sealed record HostReply(
    [property: JsonPropertyName("id")] int Id,
    [property: JsonPropertyName("result")] string? Result,
    [property: JsonPropertyName("error")] string? Error);
internal sealed record HostInfo(string Name, string Version, string Platform);

[JsonSerializable(typeof(HostReply))]
[JsonSerializable(typeof(HostInfo))]
internal partial class BridgeJsonContext : JsonSerializerContext;
