using System.Diagnostics;
using System.Net;
using System.Reflection;
using Microsoft.Extensions.FileProviders;

try
{
    var options = PreviewOptions.Parse(args);
    if (options.Help)
    {
        Console.WriteLine("runapp_or_build_windows.bat --action web [--no-sync] [--source <path>] [--port 4173] [--no-open] [--desktop] [--no-build]");
        Console.WriteLine("Default: sync/build frontend, start C# server, open S22 landscape viewport preview (780 x 360 CSS px).");
        Console.WriteLine("--no-build serves the last frontend build, without invoking Node.js.");
        return 0;
    }
    var programRoot = FindProgramRoot();
    var workspace = Directory.GetParent(programRoot)!.FullName;
    if (!options.NoBuild)
    {
        var build = new ProcessStartInfo("node") { WorkingDirectory = workspace, UseShellExecute = false,
            CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
        build.ArgumentList.Add(Path.Combine(programRoot, "scripts", "build.mjs"));
        build.ArgumentList.Add("web");
        if (options.NoSync) build.ArgumentList.Add("--no-sync");
        if (options.Source is not null) { build.ArgumentList.Add("--source"); build.ArgumentList.Add(options.Source); }
        using var process = Process.Start(build) ?? throw new InvalidOperationException("Cannot start frontend build.");
        process.OutputDataReceived += (_, output) => { if (output.Data is not null) Console.WriteLine(output.Data); };
        process.ErrorDataReceived += (_, output) => { if (output.Data is not null) Console.Error.WriteLine(output.Data); };
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
        await process.WaitForExitAsync();
        if (process.ExitCode != 0) return process.ExitCode;
    }
    var frontend = Path.Combine(workspace, "output", "web");
    var preview = Path.Combine(AppContext.BaseDirectory, "components", "preview");
    var index = Path.Combine(frontend, "index.html");
    if (!File.Exists(index)) throw new FileNotFoundException("Frontend build not found. Run runapp_or_build_windows.bat --action web without --no-build.");
    var appVersion = typeof(Program).Assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()!.InformationalVersion;
    var previewHtml = File.ReadAllText(Path.Combine(preview, "index.html")).Replace("{{VERSION}}", appVersion, StringComparison.Ordinal);
    var builder = WebApplication.CreateBuilder(new WebApplicationOptions { Args = [], ContentRootPath = programRoot });
    builder.WebHost.ConfigureKestrel(server => server.Listen(IPAddress.Loopback, options.Port));
    builder.Logging.AddFilter("Microsoft.AspNetCore", LogLevel.Warning);
    var app = builder.Build();
    app.Use(async (context, next) => { context.Response.Headers.CacheControl = "no-store"; await next(context); });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = new PhysicalFileProvider(frontend), RequestPath = "/app" });
    app.UseStaticFiles(new StaticFileOptions { FileProvider = new PhysicalFileProvider(preview), RequestPath = "/_preview" });
    app.MapGet("/", () => Results.Content(previewHtml, "text/html; charset=utf-8"));
    // ASP.NET matches trailing slashes on the same route; use one endpoint for both.
    app.MapGet("/app", (HttpRequest request) => request.Path.Value!.EndsWith('/')
        ? (IResult)Results.File(index, "text/html; charset=utf-8") : Results.Redirect("/app/"));
    app.MapGet("/_preview/health", () => Results.Json(new { name = "EPStudio.WebPreview", version = appVersion, processId = Environment.ProcessId }));
    var url = $"http://127.0.0.1:{options.Port}/" + (options.Desktop ? "app/" : "");
    app.Lifetime.ApplicationStarted.Register(() =>
    {
        Console.WriteLine($"[WEB] EPStudio v{appVersion}: {url}");
        Console.WriteLine("[WEB] C# preview server. Press Ctrl+C to stop.");
        if (options.NoOpen) return;
        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
        catch (Exception error) { Console.WriteLine("[INFO] Open the URL manually: " + error.Message); }
    });
    await app.RunAsync();
    return 0;
}
catch (Exception error)
{
    Console.Error.WriteLine("[ERROR] " + error.Message);
    Console.Error.WriteLine("If the port is busy, use runapp_or_build_windows.bat --action web --port 4174.");
    return 1;
}

static string FindProgramRoot()
{
    for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
        if (File.Exists(Path.Combine(directory.FullName, "version.props")) && File.Exists(Path.Combine(directory.FullName, "scripts", "build.mjs")))
            return directory.FullName;
    throw new DirectoryNotFoundException("EPStudio workspace not found.");
}

internal sealed class PreviewOptions
{
    public int Port { get; private set; } = 4173;
    public bool NoSync { get; private set; }
    public bool NoBuild { get; private set; }
    public bool NoOpen { get; private set; }
    public bool Desktop { get; private set; }
    public bool Help { get; private set; }
    public string? Source { get; private set; }

    public static PreviewOptions Parse(string[] args)
    {
        var options = new PreviewOptions();
        for (var index = 0; index < args.Length; index++)
        {
            switch (args[index])
            {
                case "--no-sync": options.NoSync = true; break;
                case "--no-build": options.NoBuild = true; break;
                case "--no-open": options.NoOpen = true; break;
                case "--desktop": options.Desktop = true; break;
                case "--help" or "-h": options.Help = true; break;
                case "--port":
                    if (++index >= args.Length || !int.TryParse(args[index], out var port) || port < 1024 || port > 65535)
                        throw new ArgumentException("--port must be a number between 1024 and 65535.");
                    options.Port = port;
                    break;
                case "--source":
                    if (++index >= args.Length || string.IsNullOrWhiteSpace(args[index]) || args[index].StartsWith("--", StringComparison.Ordinal))
                        throw new ArgumentException("--source needs a directory path.");
                    options.Source = Path.GetFullPath(args[index]);
                    break;
                default: throw new ArgumentException("Unknown option: " + args[index]);
            }
        }
        return options;
    }
}
