// Lets the viewer move the little song/video player: grab the strip at its top and drag it anywhere (mouse or finger).
(function () {
  function setup(el) {
    if (el.querySelector(".yt-drag")) return;
    var h = document.createElement("div");
    h.className = "yt-drag";
    h.setAttribute("aria-label", "Drag to move the video");
    h.appendChild(document.createTextNode("\u283F drag to move"));
    var t = document.createElement("button");
    t.type = "button"; t.className = "yt-toggle"; t.setAttribute("aria-label", "Make the video smaller or bigger"); t.textContent = "\u2212";
    t.addEventListener("click", function () { var small = el.classList.toggle("yt-small"); t.textContent = small ? "+" : "\u2212"; });
    h.appendChild(t);
    el.appendChild(h);
    var sx = 0, sy = 0, ox = 0, oy = 0, on = false;
    h.addEventListener("pointerdown", function (e) {
      if (e.target.closest && e.target.closest(".yt-toggle")) return;
      var r = el.getBoundingClientRect();
      on = true; ox = r.left; oy = r.top; sx = e.clientX; sy = e.clientY;
      el.style.left = ox + "px"; el.style.top = oy + "px"; el.style.bottom = "auto"; el.style.right = "auto";
      try { h.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      e.preventDefault();
    });
    h.addEventListener("pointermove", function (e) {
      if (!on) return;
      var x = Math.min(Math.max(0, ox + e.clientX - sx), window.innerWidth - el.offsetWidth);
      var y = Math.min(Math.max(0, oy + e.clientY - sy), window.innerHeight - el.offsetHeight);
      el.style.left = x + "px"; el.style.top = y + "px";
    });
    var end = function () { on = false; };
    h.addEventListener("pointerup", end);
    h.addEventListener("pointercancel", end);
  }
  function scan() { var l = document.querySelectorAll(".yt-mini"); for (var i = 0; i < l.length; i++) setup(l[i]); }
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
  scan();
})();
