// Shows the real reason if the app can't start (instead of a blank page), plus a one-click "clear cache & reload".
(function () {
  var errs = [];
  function add(m) { if (m) errs.push(String(m).slice(0, 300)); }
  window.addEventListener("error", function (e) { add(e.message); if (e.target && e.target.src) add("failed to load " + e.target.src); }, true);
  window.addEventListener("unhandledrejection", function (e) { add(e.reason && e.reason.message ? e.reason.message : e.reason); });
  function clearAndReload() {
    var jobs = [];
    if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (r) { return Promise.all(r.map(function (x) { return x.unregister(); })); }));
    if (window.caches) jobs.push(caches.keys().then(function (k) { return Promise.all(k.map(function (n) { return caches.delete(n); })); }));
    Promise.all(jobs).catch(function () {}).then(function () { location.reload(); });
  }
  setTimeout(function () {
    var b = document.getElementById("boot");
    if (!b) return;
    b.textContent = "";
    function p(t, st) { var e = document.createElement("p"); e.textContent = t; if (st) e.style.cssText = st; b.appendChild(e); }
    p("Taking longer than expected…");
    p("Try the button below. If it still does not open, send a screenshot of this screen.", "font-size:14px;opacity:.8;max-width:420px");
    if (errs.length) p(errs.slice(0, 3).join(" | "), "font-size:12px;color:#fda4af;max-width:520px;word-break:break-word");
    var btn = document.createElement("button");
    btn.textContent = "Clear cache & reload";
    btn.style.cssText = "padding:12px 20px;border-radius:12px;border:0;background:#e11d48;color:#fff;font-size:16px;cursor:pointer";
    btn.addEventListener("click", clearAndReload);
    b.appendChild(btn);
  }, 6000);
})();
