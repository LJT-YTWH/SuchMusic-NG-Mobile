package com.suchmusic.app;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.annotation.NonNull;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;
import com.suchmusic.app.plugins.AppPrefsPlugin;
import com.suchmusic.app.plugins.FileExportPlugin;
import com.suchmusic.app.plugins.FloatingLyricPlugin;
import com.suchmusic.app.plugins.MediaSessionPlugin;
import com.suchmusic.app.plugins.SuchLocalMusicPlugin;

public class MainActivity extends BridgeActivity {

    /**
     * 是否运行在电视设备上（Android TV / Google TV / 电视盒子）。
     * 电视没有触摸屏，交互全靠遥控器方向键 + OK + 返回，Web 端据此启用空间导航。
     */
    private boolean isTelevision = false;

    private int pendingInsetTop = -1;
    private int pendingInsetRight = -1;
    private int pendingInsetBottom = -1;
    private int pendingInsetLeft = -1;
    private int appliedInsetTop = -1;
    private int appliedInsetRight = -1;
    private int appliedInsetBottom = -1;
    private int appliedInsetLeft = -1;
    private boolean insetsInjected = false;
    private final Runnable injectInsetsRunnable = new Runnable() {
        @Override
        public void run() {
            if (pendingInsetTop == appliedInsetTop && pendingInsetRight == appliedInsetRight
                    && pendingInsetBottom == appliedInsetBottom && pendingInsetLeft == appliedInsetLeft) {
                return;
            }
            appliedInsetTop = pendingInsetTop;
            appliedInsetRight = pendingInsetRight;
            appliedInsetBottom = pendingInsetBottom;
            appliedInsetLeft = pendingInsetLeft;
            insetsInjected = true;
            WebView webView = getBridge() != null ? getBridge().getWebView() : null;
            if (webView != null) {
                String js = "try{var s=document.documentElement.style;"
                        + "s.setProperty('--safe-area-inset-top','" + appliedInsetTop + "px');"
                        + "s.setProperty('--safe-area-inset-right','" + appliedInsetRight + "px');"
                        + "s.setProperty('--safe-area-inset-bottom','" + appliedInsetBottom + "px');"
                        + "s.setProperty('--safe-area-inset-left','" + appliedInsetLeft + "px');"
                        + "}catch(e){}";
                webView.evaluateJavascript(js, null);
            }
        }
    };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // 注册自定义原生插件
        registerPlugin(SuchLocalMusicPlugin.class);
        registerPlugin(MediaSessionPlugin.class);
        registerPlugin(FloatingLyricPlugin.class);
        registerPlugin(AppPrefsPlugin.class);
        registerPlugin(FileExportPlugin.class);
        super.onCreate(savedInstanceState);
        // 调试期开启 WebView 远程调试（chrome://inspect / CDP），方便定位播放与插件问题
        if ((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true);
        }
        // 电视环境识别（uiMode 由系统根据设备类型给出，比 UA 判断更可靠）
        isTelevision = (getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_TYPE_MASK) == Configuration.UI_MODE_TYPE_TELEVISION;
        WebView bridgeView = getBridge() != null ? getBridge().getWebView() : null;
        if (bridgeView != null) {
            // 暴露给 Web 端：window.SuchTvInfo.isTv()
            bridgeView.addJavascriptInterface(new TvInfoBridge(), "SuchTvInfo");
            bridgeView.addJavascriptInterface(new ThemeBridge(), "SuchTheme");
            if (isTelevision) {
                // 遥控器方向键必须落在 WebView 上才能变成 DOM 键盘事件
                bridgeView.setFocusable(true);
                bridgeView.setFocusableInTouchMode(true);
                bridgeView.setBackgroundColor(Color.BLACK);
            }
        }
        // 沉浸式：WebView 内容延伸到状态栏与导航栏区域，系统栏全透明
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        // 将系统栏/刘海安全区注入为 CSS 变量（--safe-area-inset-*），
        // 不消费 insets、不加 padding，页面真正延伸到屏幕顶端与两侧
        ViewCompat.setOnApplyWindowInsetsListener(getWindow().getDecorView(), (v, insets) -> {
            Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            float density = getResources().getDisplayMetrics().density;
            int top = (int) (bars.top / density);
            int right = (int) (bars.right / density);
            int bottom = (int) (bars.bottom / density);
            int left = (int) (bars.left / density);
            // 1.6.2：值不变不重复注入；旋转时系统会连续派发多次中间态 insets，
            // 合并到 90ms 后只写一次，避免整页多次全局样式重算（转屏卡顿的主要来源之一）
            if (top == pendingInsetTop && right == pendingInsetRight
                    && bottom == pendingInsetBottom && left == pendingInsetLeft) {
                return insets;
            }
            pendingInsetTop = top;
            pendingInsetRight = right;
            pendingInsetBottom = bottom;
            pendingInsetLeft = left;
            View decor = getWindow().getDecorView();
            decor.removeCallbacks(injectInsetsRunnable);
            if (!insetsInjected) {
                decor.post(injectInsetsRunnable);
            } else {
                decor.postDelayed(injectInsetsRunnable, 90);
            }
            return insets;
        });
        // 主动触发一次 insets 分发，确保首帧即注入
        getWindow().getDecorView().post(() ->
                ViewCompat.requestApplyInsets(getWindow().getDecorView()));
        // 横屏自动隐藏状态栏（粘性沉浸）
        getWindow().getDecorView().post(this::applySystemBarsForOrientation);
        // 电视：首帧后把焦点交给 WebView，否则遥控器方向键会被 DecorView 吞掉
        if (isTelevision) {
            getWindow().getDecorView().post(this::requestWebViewFocus);
        }
    }

    /** 把输入焦点交给 WebView（电视遥控器方向键依赖它） */
    private void requestWebViewFocus() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);
        if (!webView.hasFocus()) webView.requestFocus();
    }

    /**
     * 遥控器媒体键（播放/暂停、上一首、下一首）转给 Web 端的播放器。
     * 其它按键（方向键、返回键、OK）保持系统默认流转：
     * 方向键/OK 由 WebView 转成 DOM 键盘事件交给空间导航，返回键走 onBackPressed 的既有逻辑。
     */
    private boolean isTvHandledKey(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_DPAD_UP:
            case KeyEvent.KEYCODE_DPAD_DOWN:
            case KeyEvent.KEYCODE_DPAD_LEFT:
            case KeyEvent.KEYCODE_DPAD_RIGHT:
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
            case KeyEvent.KEYCODE_BACK:
            case KeyEvent.KEYCODE_MENU:
            case KeyEvent.KEYCODE_CHANNEL_UP:
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
            case KeyEvent.KEYCODE_PAGE_UP:
            case KeyEvent.KEYCODE_PAGE_DOWN:
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_NEXT:
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
            case KeyEvent.KEYCODE_MEDIA_REWIND:
            case KeyEvent.KEYCODE_MEDIA_STOP:
                return true;
            default:
                return keyCode >= KeyEvent.KEYCODE_1 && keyCode <= KeyEvent.KEYCODE_6;
        }
    }

    private long lastDpadRepeatAt = 0L;
    /** Web 端打开电视模式（含强制）后，即使系统没识别成 Android TV，也统一转发遥控器按键 */
    private boolean tvKeyForwarding = false;

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        // 方向键的 ACTION_UP 也必须吞掉：否则 WebView 会在抬起时再做一次原生焦点导航，
        // 造成“按一次右键跳两格 / 跳到奇怪控件”的问题。
        if ((isTelevision || tvKeyForwarding) && event.getAction() == KeyEvent.ACTION_UP
                && isTvHandledKey(event.getKeyCode())) {
            return true;
        }
        if ((isTelevision || tvKeyForwarding) && event.getAction() == KeyEvent.ACTION_DOWN) {
            // 方向键长按连续移动：Android 会持续下发 repeat 事件，限速到约 8 次/秒，
            // 既不会一下冲过头，也不会像之前那样长按只走一格。
            int keyCode = event.getKeyCode();
            boolean isDpad = keyCode == KeyEvent.KEYCODE_DPAD_UP || keyCode == KeyEvent.KEYCODE_DPAD_DOWN
                    || keyCode == KeyEvent.KEYCODE_DPAD_LEFT || keyCode == KeyEvent.KEYCODE_DPAD_RIGHT;
            if (isDpad) {
                long now = android.os.SystemClock.uptimeMillis();
                if (event.getRepeatCount() == 0 || now - lastDpadRepeatAt >= 125) {
                    lastDpadRepeatAt = now;
                    switch (keyCode) {
                        case KeyEvent.KEYCODE_DPAD_UP: dispatchTvKeyToWeb("up"); break;
                        case KeyEvent.KEYCODE_DPAD_DOWN: dispatchTvKeyToWeb("down"); break;
                        case KeyEvent.KEYCODE_DPAD_LEFT: dispatchTvKeyToWeb("left"); break;
                        default: dispatchTvKeyToWeb("right"); break;
                    }
                }
                return true;
            }
            if (event.getRepeatCount() != 0) return true;

            String action = mediaActionForKey(event.getKeyCode());
            if (action != null && dispatchMediaActionToWeb(action)) return true;

            // 方向键 / OK 统一转给 Web 端空间导航。
            // Android TV WebView 对 DPAD 的默认处理在不同厂商盒子上差异很大（有的走原生 focus，
            // 有的直接吞掉），显式转发可以保证所有电视 / 盒子行为一致。
            switch (event.getKeyCode()) {
                case KeyEvent.KEYCODE_DPAD_CENTER:
                case KeyEvent.KEYCODE_ENTER:
                case KeyEvent.KEYCODE_NUMPAD_ENTER:
                    dispatchTvKeyToWeb("enter");
                    return true;
                case KeyEvent.KEYCODE_CHANNEL_UP:
                case KeyEvent.KEYCODE_PAGE_UP:
                    dispatchTvKeyToWeb("pageup");
                    return true;
                case KeyEvent.KEYCODE_CHANNEL_DOWN:
                case KeyEvent.KEYCODE_PAGE_DOWN:
                    dispatchTvKeyToWeb("pagedown");
                    return true;
                case KeyEvent.KEYCODE_MENU:
                    dispatchTvKeyToWeb("menu");
                    return true;
                case KeyEvent.KEYCODE_1:
                case KeyEvent.KEYCODE_2:
                case KeyEvent.KEYCODE_3:
                case KeyEvent.KEYCODE_4:
                case KeyEvent.KEYCODE_5:
                case KeyEvent.KEYCODE_6:
                    dispatchTvKeyToWeb("digit:" + (event.getKeyCode() - KeyEvent.KEYCODE_0));
                    return true;
                case KeyEvent.KEYCODE_BACK:
                    // 先把返回交给 Web：关闭播放页 / 弹层 / 菜单；Web 不需要时才退出应用
                    dispatchBackToWeb();
                    return true;
                default:
                    break;
            }
        }
        return super.dispatchKeyEvent(event);
    }

    private void dispatchTvKeyToWeb(String detail) {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return;
        String js = "try{window.dispatchEvent(new CustomEvent('tv:key',{detail:'" + detail + "'}));}catch(e){}";
        webView.evaluateJavascript(js, null);
    }

    private void dispatchBackToWeb() {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) {
            finish();
            return;
        }
        String js = "(function(){try{var e=new CustomEvent('mobile:back',{cancelable:true});"
                + "window.dispatchEvent(e);return e.defaultPrevented?'1':'0';}catch(err){return '0';}})()";
        webView.evaluateJavascript(js, value -> {
            // Web 没有消费返回：按系统习惯退出（电视端没有手势返回）
            if (value == null || value.equals("\"0\"") || value.equals("0")) {
                finish();
            }
        });
    }

    private String mediaActionForKey(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                return "toggle";
            case KeyEvent.KEYCODE_MEDIA_PLAY:
                return "play";
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
                return "pause";
            case KeyEvent.KEYCODE_MEDIA_NEXT:
                return "next";
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
                return "prev";
            default:
                return null;
        }
    }

    private boolean dispatchMediaActionToWeb(String action) {
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView == null) return false;
        String js = "try{window.dispatchEvent(new CustomEvent('tv:media',{detail:'" + action + "'}));}catch(e){}";
        webView.evaluateJavascript(js, null);
        return true;
    }

    /** 状态栏图标深浅：Android 15 上 Capacitor StatusBar 插件偶发不生效，这里直连系统控制器 */
    public class ThemeBridge {
        @JavascriptInterface
        public void setDark(final boolean dark) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowInsetsController controller = getWindow().getInsetsController();
                    if (controller != null) {
                        int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                        controller.setSystemBarsAppearance(dark ? 0 : mask, mask);
                    }
                } else {
                    View decor = getWindow().getDecorView();
                    int flags = decor.getSystemUiVisibility();
                    int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                            | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    decor.setSystemUiVisibility(dark ? (flags & ~light) : (flags | light));
                }
            });
        }
    }

    /** 暴露给 Web 端的电视环境信息：window.SuchTvInfo.isTv() */
    public class TvInfoBridge {
        @JavascriptInterface
        public boolean isTv() {
            return isTelevision || tvKeyForwarding;
        }

        @JavascriptInterface
        public void setTvMode(final boolean on) {
            tvKeyForwarding = on;
        }
    }

    /**
     * 横屏：隐藏状态栏，顶部下滑仅短暂显示并自动隐藏（BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE），
     * 避免状态栏常驻导致注入的 --sat 跳变、挤压页面布局；
     * 竖屏：恢复显示状态栏。
     */
    private void applySystemBarsForOrientation() {
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        boolean landscape = getResources().getConfiguration().orientation
                == Configuration.ORIENTATION_LANDSCAPE;
        if (landscape) {
            controller.setSystemBarsBehavior(
                    WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            controller.hide(WindowInsetsCompat.Type.statusBars());
        } else {
            controller.show(WindowInsetsCompat.Type.statusBars());
        }
    }

    @Override
    public void onConfigurationChanged(@NonNull Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        applySystemBarsForOrientation();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // 重回前台时重新应用，防止系统恢复状态栏
        if (hasFocus) {
            applySystemBarsForOrientation();
            if (isTelevision || tvKeyForwarding) requestWebViewFocus();
        }
    }

    @Override
    public void onPause() {
        super.onPause();
        // 保持 WebView 活跃，使音乐在后台继续播放（BridgeActivity.onPause 会暂停 WebView）
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.onResume();
        }
    }
}
