/* EPStudio MAUI adapter. Injected into built output, never into upstream source. */
(() => {
  'use strict';
  const pending = new Map();
  let nextId = 1;

  function send(message) {
    // HybridWebView raw-message framing, matching Microsoft.Maui.Controls 10.0.
    const packet = '__RawMessage|' + JSON.stringify(message);
    if (window.chrome?.webview) window.chrome.webview.postMessage(packet);
    else if (window.webkit?.messageHandlers?.webwindowinterop)
      window.webkit.messageHandlers.webwindowinterop.postMessage(packet);
    else if (window.hybridWebViewHost) window.hybridWebViewHost.sendMessage(packet);
    else throw new Error('EPStudio native host is unavailable. Open this build in the MAUI app.');
  }

  function call(type, payload) {
    return new Promise((resolve, reject) => {
      const id = nextId++;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('EPStudio host request timed out.'));
      }, 10 * 60 * 1000);
      pending.set(id, { resolve, reject, timer });
      try { send({ id, type, payload }); }
      catch (error) { clearTimeout(timer); pending.delete(id); reject(error); }
    });
  }

  window.__epStudioNativeReply = message => {
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    clearTimeout(entry.timer);
    if (message.error) entry.reject(new Error(message.error));
    else entry.resolve(message.result);
  };

  window.epStudioHost = Object.freeze({
    platform: 'maui',
    call,
    ping: () => call('ping'),
    getAppInfo: async () => JSON.parse(await call('getAppInfo')),
    saveScene: json => call('saveScene', json),
    openScene: () => call('openScene')
  });
  window.desktop = Object.freeze({
    saveScene: window.epStudioHost.saveScene,
    openScene: window.epStudioHost.openScene
  });

  function showBootError(event) {
    if (document.documentElement.dataset.ready === 'true') return;
    const status = document.getElementById('loading-status');
    if (status) status.textContent = 'EPStudio gagal dimuat: ' + (event.message || event.reason?.message || 'Periksa dukungan WebGL perangkat.');
  }
  window.addEventListener('error', showBootError);
  window.addEventListener('unhandledrejection', showBootError);
})();
