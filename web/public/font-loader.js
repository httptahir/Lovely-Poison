// Loads the Google fonts WITHOUT blocking the first paint (the page shows at once, text swaps to the nice font a moment later).
(function () {
  var l = document.createElement("link");
  l.rel = "stylesheet"; l.media = "print";
  l.href = "https://fonts.googleapis.com/css2?family=Caveat:wght@500;700&family=Dancing+Script:wght@600;700&family=Playfair+Display:wght@500;700&family=Poppins:wght@300;400;500;600;700&display=swap";
  l.onload = function () { l.media = "all"; };
  document.head.appendChild(l);
})();