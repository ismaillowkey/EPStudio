# EPStudio

EPStudio packages a TypeScript, Vite, and Three.js frontend in a **.NET MAUI** application for **Windows, Android, and iOS**. A **C# ASP.NET Core** server provides a browser preview. NWPLC integration is planned.

## Requirements

- Node.js compatible with the frontend's Vite version. Node.js 22.20 has been used successfully.
- .NET SDK 10 and the MAUI workloads for your target platform. The SDK configuration is in `src/global.json`.
- **Windows:** the MAUI Windows toolchain and WebView2 Runtime.
- **Android:** JDK 21 and Android SDK API 36 with its build tools. Use `EPSTUDIO_JAVA_HOME` or `EPSTUDIO_ANDROID_SDK` to override tool discovery.
- **iOS:** a Mac with Xcode and SDK versions compatible with the installed .NET iOS workload. Physical devices require Apple signing and provisioning.

Open `src/EPStudio.slnx` to work with the C# projects. The launchers run .NET commands from `src/` so the SDK configuration applies.

## Launchers

Use the two launchers in the project root:

| Launcher | Menu options |
| --- | --- |
| `runapp_or_build_apk.bat` | Build a Debug or Release APK; run Debug on a selected ADB device or emulator |
| `runapp_or_build_windows.bat` | Run Debug; build Windows; open the S22 web preview |

Choose `0` to exit a menu. When started without arguments, the launchers pause at the end so you can read the result. With command-line arguments, they return the process exit code without an extra pause.

## Android

Run `runapp_or_build_apk.bat` and choose:

1. **BUILD APK:** select **DEBUG APK** or **RELEASE APK**. The default architecture is ARM64, and APKs are written to `output/android`.
2. **RUN DEBUG:** select a connected USB/Wi-Fi ADB device, a running emulator, or an available Android Virtual Device. Use `R` to refresh or `0` to exit.

Debug deployment waits for boot, detects the target architecture, builds the APK, installs it on the selected device, and opens EPStudio. Approve USB debugging on the device when needed. Offline or unauthorized devices must be ready before deployment. Application data is preserved if installation fails.

```bat
runapp_or_build_apk.bat --list
runapp_or_build_apk.bat --serial YOUR_ADB_SERIAL
runapp_or_build_apk.bat --avd pixel_7_-_api_35
runapp_or_build_apk.bat --avd pixel_7_-_api_36 --no-sync
runapp_or_build_apk.bat --avd pixel_7_-_api_35 --headless --timeout 300
```

`--serial` and `--avd` are mutually exclusive. `--headless` applies when starting a new emulator. For an APK build without the menu:

```sh
node src/scripts/apk-menu.mjs --configuration Debug --no-sync
node src/scripts/apk-menu.mjs --configuration Release
```

Android application ID: **`com.ismaillowkey.epstudio`**.

## Windows

Run `runapp_or_build_windows.bat` and choose:

- **RUN DEBUG:** build and launch the Debug application.
- **BUILD WINDOWS:** publish a portable Windows x64 Release application, including its runtime, to `output/windows`. Run `EPStudio.App.exe` from the complete published folder.
- **PREVIEW WEB (S22):** start the C# browser preview server.

```bat
runapp_or_build_windows.bat --action run --no-sync
runapp_or_build_windows.bat --action build
runapp_or_build_windows.bat --action build --configuration Debug
runapp_or_build_windows.bat --action web
runapp_or_build_windows.bat --action web --no-build --no-open --port 4174
```

Windows builds produce portable application folders rather than installers. The build lock is released before the application launches, allowing other platform builds while it runs. Close the application before overwriting the same Windows binaries.

## Web preview

The web preview builds the frontend with Node.js and serves it through **C# ASP.NET Core** at `http://127.0.0.1:4173/`. It opens the default browser automatically. Press **Ctrl+C** in the terminal to stop the server.

The preview uses a **780 x 360 CSS pixel** landscape iframe, with a portrait toggle and a link to the full frontend. This checks layout dimensions. Device pixel ratio, touch input, GPU/WebGL behavior, browser controls, and safe areas follow the desktop browser. Use browser device tools for additional touch and pixel-ratio emulation.

| Option | Behavior |
| --- | --- |
| `--no-build` | Serve the last web build without invoking the Node.js frontend build |
| `--no-sync` | Build the existing local frontend source |
| `--source "path"` | Set the upstream source directory |
| `--desktop` | Open the full frontend directly |
| `--no-open` | Start the server without opening a browser |
| `--port 4174` | Use another local port |

The server is in `src/tools/WebPreview`, and its preview UI is in `src/tools/WebPreview/components/preview`. Browser assets are published to `output/web` and served from that directory. Native MAUI assets, including the native bridge adapter, are prepared separately in `build/web`.

## iOS

Run the cross-platform build helper on a Mac:

```sh
node src/scripts/build.mjs ios --simulator --source "/path/MPSPneumaticSimulator/src/EPStudio"
node src/scripts/build.mjs ios --simulator --no-sync
node src/scripts/build.mjs ios --no-sync
```

Simulator builds disable code signing. Device builds require signing and provisioning. Published iOS files are written to `output/ios`.

## Project structure

```text
EPStudio/
  src/
    source/EPStudio/                 # Synchronized frontend and component source
    wrapper/EPStudio.App/            # MAUI application
    wrapper/components/web/          # JavaScript/C# bridge adapter
    tools/WebPreview/                # C# server and S22 preview UI
    tools/UpdateCheck.Tests/         # Update-check verification tool
    scripts/                        # Build, synchronization, and launcher helpers
    EPStudio.slnx                   # C# solution
    global.json                     # .NET SDK configuration
    version.props                   # Shared application version
    signing.local.props.example     # Signing configuration template
  build/                            # Generated MAUI assets, staging, caches, and logs
  output/
    windows/                        # Windows publishes by version/runtime/configuration
    android/                        # APK files
    mac/                            # Reserved for future Mac builds
    ios/                            # iOS publishes built on a Mac
    web/                            # Browser HTML, CSS, JavaScript, and assets
  runapp_or_build_apk.bat
  runapp_or_build_windows.bat
```

All final build artifacts belong in `output/`. Existing Android and Windows artifacts retain their filenames and contents after migration to the platform subdirectories. The `mac` directory is reserved; a macOS/Mac Catalyst build target has not been added.

The launchers synchronize source from `../MPSPneumaticSimulator/src/EPStudio` by default. Set `--source "path"` or `EPSTUDIO_SOURCE` to use another location, or `--no-sync` to build the existing local source. The upstream directory is read-only to these helpers. The frontend, `part-lib`, and components retain their source structure; generated dependencies, build directories, and Git metadata are excluded from synchronization. Deleted or renamed upstream files are reflected in the synchronized source. Managed paths reject symbolic links and junctions.

`.gitignore` excludes synchronized source, `output/`, generated files, dependencies, caches, local signing configuration, and private signing files. Both main launchers remain available for version control. The helpers do not initialize a Git repository automatically.

## Signing

Debug APKs use the default debug key. Release builds also use the debug key for local testing unless `src/signing.local.props` supplies a release signing configuration.

For distribution, create `src/signing.local.props` from `src/signing.local.props.example` and configure your Android release key or iOS signing settings. Keep signing credentials and private keys out of version control.

## Appearance and fullscreen behavior

The application icon shows white EP lettering above a double-acting cylinder symbol on a blue background. Its MAUI resource is `src/wrapper/EPStudio.App/Resources/AppIcon/appicon.png`.

Android and iOS start in landscape orientation and support both landscape directions. The Android configuration includes large-screen orientation compatibility for API 36. The current iPad configuration uses `UIRequiresFullScreen` compatibility behavior.

At startup, Windows requests a fullscreen presenter, Android hides system bars in immersive mode, and iOS hides the status bar and automatically hides the home indicator. Android edge gestures can temporarily reveal system bars. Use **Alt+F4** to close the Windows application. Safe-area handling remains enabled.

## Startup update checks

The native application checks the latest public [GitHub Release](https://github.com/ismaillowkey/EPStudio/releases) once per process after the main page loads. The request runs in the background with a six-second timeout and does not hold up startup.

When a newer stable version is available, an update notification appears. Its action button opens that release's page in the external browser. The application does not download or install updates automatically.

The endpoint is `https://api.github.com/repos/ismaillowkey/EPStudio/releases/latest`. Publish releases with a **`vX.Y.Z`** or **`X.Y.Z`** tag, such as `v0.1.11`, and attach the appropriate platform builds. Versions are compared numerically, so `0.1.10` is newer than `0.1.9`.

Drafts, prereleases, equal or older versions, invalid tags, unavailable releases, offline connections, timeouts, and other errors are skipped silently without retries. The repository must be publicly accessible for checks without a token. The browser preview does not perform native update checks.

The implementation is in `src/wrapper/EPStudio.App/Components/Updates`.

## Version and verification

Current project version: **0.1.10**.

`src/version.props` supplies the application display version, platform build number, assembly version, and file version. The Windows package manifest is kept in sync. The synchronized frontend retains its upstream package version. Running a build does not increment the project version automatically.

Run the launcher, synchronization, and bridge checks from the project root:

```sh
node --test src/scripts/sync.test.mjs src/scripts/bridge.test.mjs src/scripts/android-run.test.mjs src/scripts/windows-menu.test.mjs
```

Run the update-check verification tool from `src/`:

```sh
dotnet run --project tools/UpdateCheck.Tests/UpdateCheck.Tests.csproj
```

Previous functional verification includes 33 launcher/synchronization/bridge checks and 25 update checks. Windows x64 Debug compilation and HTTP delivery of the browser preview have succeeded. Android ARM64 Debug/Release packages, APK signatures, and generated icons were verified on version 0.1.5. Artifact integrity was checked during output-folder migration.

Native fullscreen behavior and the live update popup have not been tested interactively. iOS has not been built in the Windows development environment. The documentation update in version 0.1.10 does not rebuild existing release artifacts.

## References

- [MAUI HybridWebView](https://learn.microsoft.com/en-us/dotnet/maui/user-interface/controls/hybridwebview?view=net-maui-10.0)
- [Android Debug Bridge](https://developer.android.com/tools/adb)
- [Android immersive mode](https://developer.android.com/develop/ui/views/layout/immersive)
- [iOS home indicator behavior](https://learn.microsoft.com/en-us/dotnet/maui/ios/platform-specifics/page-home-indicator?view=net-maui-10.0)
- [GitHub Releases API](https://docs.github.com/en/rest/releases/releases)
- [MAUI popups](https://learn.microsoft.com/en-us/dotnet/maui/user-interface/pop-ups?view=net-maui-10.0)
