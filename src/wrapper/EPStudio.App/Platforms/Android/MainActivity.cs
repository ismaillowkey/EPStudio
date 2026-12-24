using Android.App;
using Android.Content.PM;
using Android.OS;
using AndroidX.Core.View;

namespace EPStudio.App;

[Activity(Theme = "@style/Maui.SplashTheme", MainLauncher = true, LaunchMode = LaunchMode.SingleTop,
    ScreenOrientation = ScreenOrientation.SensorLandscape,
    ConfigurationChanges = ConfigChanges.ScreenSize | ConfigChanges.Orientation | ConfigChanges.UiMode | ConfigChanges.ScreenLayout | ConfigChanges.SmallestScreenSize | ConfigChanges.Density)]
public class MainActivity : MauiAppCompatActivity
{
    protected override void OnCreate(Bundle? savedInstanceState)
    {
        base.OnCreate(savedInstanceState);
        EnterFullScreen();
    }

    protected override void OnResume()
    {
        base.OnResume();
        EnterFullScreen();
    }

    public override void OnWindowFocusChanged(bool hasFocus)
    {
        base.OnWindowFocusChanged(hasFocus);
        if (hasFocus) EnterFullScreen();
    }

    private void EnterFullScreen()
    {
        if (Window is not { } window) return;
        WindowCompat.SetDecorFitsSystemWindows(window, false);
        if (WindowCompat.GetInsetsController(window, window.DecorView) is not { } controller) return;
        controller.SystemBarsBehavior = WindowInsetsControllerCompat.BehaviorShowTransientBarsBySwipe;
        controller.Hide(WindowInsetsCompat.Type.SystemBars());
    }
}
