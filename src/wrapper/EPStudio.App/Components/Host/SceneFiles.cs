using System.Text;
using System.Text.Json;
using CommunityToolkit.Maui.Storage;

namespace EPStudio.App.Components.Host;

public sealed class SceneFiles
{
    public const int MaxSceneBytes = 5 * 1024 * 1024;
    private readonly SemaphoreSlim _dialog = new(1, 1);

    public async Task<string?> SaveAsync(string? json)
    {
        Validate(json);
        using var document = JsonDocument.Parse(json!);
        var name = document.RootElement.TryGetProperty("name", out var value)
            && value.ValueKind == JsonValueKind.String ? value.GetString() : null;
        var safeName = new string((name ?? "PneumaticBoard")
            .Select(c => char.IsLetterOrDigit(c) || c is ' ' or '-' or '_' ? c : '_').ToArray());
        if (string.IsNullOrWhiteSpace(safeName)) safeName = "PneumaticBoard";
        safeName = safeName[..Math.Min(safeName.Length, 80)] + ".epstudio";
        await _dialog.WaitAsync();
        try
        {
            using var stream = new MemoryStream(Encoding.UTF8.GetBytes(json!));
            var saved = await FileSaver.Default.SaveAsync(safeName, stream, CancellationToken.None);
            if (saved.IsSuccessful) return Path.GetFileName(saved.FilePath);
            if (saved.Exception is OperationCanceledException) return null;
            throw saved.Exception ?? new IOException("Scene could not be saved.");
        }
        finally { _dialog.Release(); }
    }

    public async Task<string?> OpenAsync()
    {
        await _dialog.WaitAsync();
        try
        {
            var file = await FilePicker.Default.PickAsync(new PickOptions
            {
                PickerTitle = "Open EPStudio scene",
                FileTypes = new FilePickerFileType(new Dictionary<DevicePlatform, IEnumerable<string>>
                {
                    [DevicePlatform.WinUI] = [".epstudio", ".json"],
                    [DevicePlatform.Android] = ["*/*"],
                    [DevicePlatform.iOS] = ["public.data"]
                })
            });
            if (file is null) return null;
            await using var input = await file.OpenReadAsync();
            using var output = new MemoryStream();
            var buffer = new byte[8192];
            int count;
            while ((count = await input.ReadAsync(buffer)) > 0)
            {
                if (output.Length + count > MaxSceneBytes)
                    throw new InvalidDataException("Scene exceeds 5 MB.");
                output.Write(buffer, 0, count);
            }
            output.Position = 0;
            using var reader = new StreamReader(output, Encoding.UTF8, detectEncodingFromByteOrderMarks: true);
            var json = await reader.ReadToEndAsync();
            Validate(json);
            return json;
        }
        finally { _dialog.Release(); }
    }

    private static void Validate(string? json)
    {
        if (string.IsNullOrWhiteSpace(json) || Encoding.UTF8.GetByteCount(json) > MaxSceneBytes)
            throw new InvalidDataException("Scene is empty or exceeds 5 MB.");
        using var document = JsonDocument.Parse(json);
        var root = document.RootElement;
        if (root.ValueKind != JsonValueKind.Object ||
            !root.TryGetProperty("format", out var format) || format.GetString() != "epstudio-scene" ||
            !root.TryGetProperty("version", out var version) || !version.TryGetInt32(out var number) || number != 1)
            throw new InvalidDataException("Invalid EPStudio scene format.");
    }
}
