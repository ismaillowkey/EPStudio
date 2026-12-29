# EPStudio

EPStudio packages a TypeScript, Vite, and Three.js frontend in a **.NET MAUI** application for **Windows, Android, and iOS**. A **C# ASP.NET Core** server provides a browser preview. NWPLC integration is planned.

## Simulator features

**New Scene** opens a training board with the fixed air regulator and an **8-port manifold already connected** to it. The supply hose enters the manifold's upper-left port. The manifold is placed below and to the right of the regulator and can be used to distribute air to the circuit.

The parts library includes pneumatic actuators and valves, flow and logic components, 24V electrical supplies, pushbuttons with lamps, relays, sensors, electrical timers, and Relay Counter. Connect pneumatic ports with tubes and electrical terminals with jumper wires, then start simulation.

### Timers

| Part | Inputs and connections | Simulation behavior |
| --- | --- | --- |
| Timer Delay ON / OFF Box | Independent 24V TON and TOF coils, with 2 NO and 2 NC contacts per timer | TON turns ON after continuous coil power for the set delay. TOF turns ON immediately and stays ON for the set delay after coil power is removed. The adjustable range is 0-60 seconds. |
| Pneumatic Timer, Normally Close | Two external fittings: supply **1** and output **2** | Supply at 1 starts the ON delay. Output 2 receives air after the selected 0-60 second delay. Removing supply closes the output and resets the timer. |
| Pneumatic Timer, Normally Open | Three external fittings: pilot **10**, supply **1**, output **2** | With supply present and no pilot trigger, output 2 is immediately ON. Continuous pressure at pilot 10 for the selected 2-30 second delay turns output 2 OFF. Releasing the pilot immediately returns output 2 to ON and resets the count. |

The pneumatic timers exhaust internally through port 3, which appears in the symbols without an extra external fitting. Their connectors are arranged in a vertical column on the left of the panel. Click a timer's setting control, use the Inspector, or use its context menu to change the saved delay. Stopping simulation resets timer runtime state.

### Relay Counter

Find **Relay Counter** under **Electrical**. Its panel has two six-digit seven-segment displays: **PV in red above** and **SV in green below**.

| Terminal or control | Function |
| --- | --- |
| **A1 / A2** | Count input: +24V at A1 and 0V at A2. Each OFF-to-ON transition adds one to PV. Holding the input ON does not count repeatedly. |
| **R1 / R2** | Reset input: +24V at R1 and 0V at R2 resets PV to zero. Reset has priority over counting. Releasing reset while A remains ON does not create another pulse. |
| **COM / NC / NO** | One changeover (SPDT) contact. COM-NC is closed while PV < SV. COM-NO is closed while PV >= SV. Connect the desired external supply to COM. |
| **SET SV** | Set the target count. The default is **5**, with an integer range of **1-999999**. Either display, the Inspector, and the context menu also open or expose the SV setting. |
| **RST** | Reset the current PV to zero from the panel. |
| Red and blue terminal rows | Six linked +24V distribution terminals and six linked 0V distribution terminals. These buses distribute external power; they are not power sources. |

**PV is the measured pulse count**, not a manually editable target. It remains when the count input turns OFF and saturates at 999999. Stopping simulation clears PV while preserving the saved SV. For example, with SV = 5, the fifth pulse transfers COM from NC to NO; resetting returns the contact to NC.

The counter symbol identifies **A1/A2 as the count coil** and **R1/R2 as reset**. The panel shows a single movable COM blade, touching NC in the normal position with a gap to NO.

## Requirements

- Node.js compatible with the frontend's Vite version. Node.js 22.20 has been used successfully.
- .NET SDK 10 and the MAUI workloads for your target platform. The SDK configuration is in `src/global.json`.
- **Windows builds:** the MAUI Windows toolchain and WebView2 Runtime. Creating an installer also requires NSIS 3; set `EPSTUDIO_NSIS` to the full `makensis.exe` path if it is not found automatically.
- **Windows deployment without bundled runtimes:** install .NET 10 and Windows App Runtime 1.7 for the application's architecture, plus WebView2 Runtime, on the target PC.
- **Android:** JDK 21 and Android SDK API 36 with its build tools. Use `EPSTUDIO_JAVA_HOME` or `EPSTUDIO_ANDROID_SDK` to override tool discovery.
- **iOS:** a Mac with Xcode and SDK versions compatible with the installed .NET iOS workload. Physical devices require Apple signing and provisioning.

Open `src/EPStudio.slnx` to work with the C# projects. The launchers run .NET commands from `src/` so the SDK configuration applies.

## Launchers

Use the launchers in the project root:

| Launcher | Menu options |
| --- | --- |
| `runapp_or_build_apk.bat` | Build a Debug or Release APK; run Debug on a selected ADB device or emulator |
| `runapp_or_build_windows.bat` | Run Debug; build Windows without runtimes; open the S22 web preview; build a portable single EXE; create an NSIS installer |
| `build_vite_web.bat` | Build the frontend as static files for web hosting in `output/web` |
| `copy.bat` | Fully synchronize the upstream EP Studio source, including `node_modules` and `dist` |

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
- **BUILD WINDOWS (WITHOUT RUNTIMES):** publish a Windows x64 Release application without the .NET or Windows App SDK runtimes. Run `EPStudio.App.exe` from its complete `FrameworkDependent` folder in `output/windows`.
- **PREVIEW WEB (S22):** start the C# browser preview server.
- **BUILD PORTABLE (SINGLE EXE):** create one distributable EXE with the .NET and Windows App SDK runtimes bundled inside. The EXE is larger and extracts dependencies at startup. WebView2 Runtime is still required.
- **CREATE INSTALLER (NSIS):** publish Windows x64 Release without runtimes, then build the setup executable in `output/windows/installer`.

```bat
runapp_or_build_windows.bat --action run --no-sync
runapp_or_build_windows.bat --action build
runapp_or_build_windows.bat --action build --configuration Debug
runapp_or_build_windows.bat --action portable
runapp_or_build_windows.bat --action installer
runapp_or_build_windows.bat --action web
runapp_or_build_windows.bat --action web --no-build --no-open --port 4174
```

Normal builds use `SelfContained=false` and `WindowsAppSDKSelfContained=false`; the shared runtimes must already be installed on the target PC. Portable builds use a separate `Portable` output folder containing only `EPStudio.App.exe`. Existing artifacts are retained in their original versioned directories.

The build lock is released before the application launches, allowing other platform builds while it runs. Close the application before overwriting the same Windows binaries.

### NSIS installer

The installer targets **Windows x64 Release**, installs for the current Windows account, and defaults to `%LOCALAPPDATA%\Programs\Ismail Lowkey\EP Studio`. Its Start Menu shortcut follows this path:

```text
Start Menu
  Ismail Lowkey
    EP Studio
      EP Studio
```

Setup files use the name `EPStudio_vX.Y.Z_win-x64_Setup.exe`. Creating a setup file does not launch it or install the application on the build PC. The welcome page lists the separately installed .NET 10 x64, Windows App Runtime 1.7 x64, and WebView2 requirements. Runtimes are not bundled or downloaded by setup.

The application appears in Windows installed apps with an uninstaller. Uninstall removes the packaged application files and shortcut while leaving unrelated files and user data in place. Installer sources are in `src/installer/windows`.

## Web preview

To create a standalone frontend build for static hosting, run `build_vite_web.bat`. Upload the contents of `output/web` to your web host. The launcher synchronizes the upstream frontend before building; use `build_vite_web.bat --no-sync` to build the source already in this project, or `build_vite_web.bat --source "path"` to select another upstream source directory. The Vite build uses relative asset URLs, so it can be hosted at a site root or under a subpath.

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
    installer/windows/              # NSIS installer source
    EPStudio.slnx                   # C# solution
    global.json                     # .NET SDK configuration
    version.props                   # Shared application version
    signing.local.props.example     # Signing configuration template
  build/                            # Generated MAUI assets, staging, caches, and logs
  output/
    windows/                        # FrameworkDependent and Portable publishes
      installer/                    # NSIS setup executables
    android/                        # APK files
    mac/                            # Reserved for future Mac builds
    ios/                            # iOS publishes built on a Mac
    web/                            # Browser HTML, CSS, JavaScript, and assets
  runapp_or_build_apk.bat
  runapp_or_build_windows.bat
  build_vite_web.bat
  copy.bat
```

All final build artifacts belong in `output/`. Existing Android and Windows artifacts retain their filenames and contents after migration to the platform subdirectories. The `mac` directory is reserved; a macOS/Mac Catalyst build target has not been added.

The launchers synchronize source from `../MPSPneumaticSimulator/src/EPStudio` by default. Set `--source "path"` or `EPSTUDIO_SOURCE` to use another location, or `--no-sync` to build the existing local source. The upstream directory is read-only to these helpers. The frontend, `part-lib`, and components retain their source structure. Automatic launcher synchronization skips generated dependencies, build directories, and Git metadata so local build caches remain usable. A full source synchronization also includes these generated directories. Deleted or renamed upstream files are reflected in the synchronized source. Managed paths reject symbolic links and junctions.

For a full copy before building, run:

```bat
copy.bat
copy.bat --source "D:\path\to\MPSPneumaticSimulator\src\EPStudio"
```

`copy.bat` includes generated upstream directories such as `node_modules` and `dist`. Automatic synchronization during launcher builds skips these generated directories to preserve usable local caches. Use `--no-sync` to build the source already copied into this project.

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

When a newer stable version is available, the dialog offers **Open update** and **Later**. Open update launches the release page in an external browser, then tries the system browser presentation if needed. If neither opens, the app displays the release URL for manual use. The application does not download or install updates automatically.

The endpoint is `https://api.github.com/repos/ismaillowkey/EPStudio/releases/latest`. Publish releases with a **`vX.Y.Z`** or **`X.Y.Z`** tag, such as `v0.1.14`, and attach the appropriate platform builds. Versions are compared numerically, so `0.1.10` is newer than `0.1.9`.

Drafts, prereleases, equal or older versions, invalid tags, unavailable releases, offline connections, timeouts, and other errors are skipped silently without retries. The repository must be publicly accessible for checks without a token. The browser preview does not perform native update checks.

The implementation is in `src/wrapper/EPStudio.App/Components/Updates`.

## Version and verification

Current wrapper project version: **0.1.15**.

The currently synchronized frontend reports **0.2.46** in `src/source/EPStudio/frontend/package.json`. The wrapper and frontend have independent versions; synchronization retains the upstream frontend version.

`src/version.props` supplies the application display version, platform build number, assembly version, and file version. The Windows package manifest is kept in sync. The synchronized frontend retains its upstream package version. Running a build does not increment the project version automatically.

Run the launcher, synchronization, and bridge checks from the project root:

```sh
node --test src/scripts/sync.test.mjs src/scripts/bridge.test.mjs src/scripts/android-run.test.mjs src/scripts/windows-menu.test.mjs src/scripts/windows-build.test.mjs
```

Run the update-check verification tool from `src/`:

```sh
dotnet run --project tools/UpdateCheck.Tests/UpdateCheck.Tests.csproj
```

Previously recorded verification includes 40 launcher, synchronization, bridge, deployment, and installer-manifest checks, plus 25 earlier update checks. Windows x64 Debug compilation and HTTP delivery of the browser preview have succeeded. Android ARM64 Debug/Release packages, APK signatures, and generated icons were verified on version 0.1.5. Artifact integrity was checked during output-folder migration.

Version 0.1.11 was published successfully in both Windows deployment modes. The framework-dependent folder contains 159 files totaling about 69.80 MiB, with no bundled .NET or WinUI runtime binaries. The portable folder contains exactly one 97.91 MiB EXE. The NSIS installer was built through the Windows launcher, including a switch back from portable to framework-dependent publishing, and is about 15.95 MiB. NSIS compilation completed with warnings treated as errors, and the installer archive passed an integrity check. The setup executable was not run.

Native fullscreen behavior and the live update popup have not been tested interactively. iOS has not been built in the Windows development environment. Installer execution and Start Menu placement require running setup on the target PC; building setup alone does not install shortcuts.

Version 0.1.12 adds Android HTTPS intent visibility for the update link and checks whether browser launching succeeds. The update dialog now has a Later action, and a failed browser launch shows the release URL. Network checks remain silent when unavailable.

Version 0.1.13 adds full source synchronization, including `node_modules` and `dist`, while the automatic launcher build flow continues to preserve local generated files. After a full synchronization, all 2,890 source files and 343 directories matched the upstream tree exactly.

Version 0.1.14 adds a dedicated static frontend build launcher. Its deployable files are in `output/web`.

Version 0.1.15 updates this README to match `build_vite_web.bat` and `copy.bat`, and documents the connected manifold on New Scene, electrical and pneumatic timer behavior, and Relay Counter PV/SV, count/reset inputs, and changeover contacts. The synchronized component source was inspected for these descriptions; native packages and installers were not rebuilt for this documentation update.

## References

- [MAUI HybridWebView](https://learn.microsoft.com/en-us/dotnet/maui/user-interface/controls/hybridwebview?view=net-maui-10.0)
- [Android Debug Bridge](https://developer.android.com/tools/adb)
- [Android immersive mode](https://developer.android.com/develop/ui/views/layout/immersive)
- [iOS home indicator behavior](https://learn.microsoft.com/en-us/dotnet/maui/ios/platform-specifics/page-home-indicator?view=net-maui-10.0)
- [GitHub Releases API](https://docs.github.com/en/rest/releases/releases)
- [MAUI popups](https://learn.microsoft.com/en-us/dotnet/maui/user-interface/pop-ups?view=net-maui-10.0)
