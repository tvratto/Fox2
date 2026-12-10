(() => {
  const visit = new URLSearchParams(window.location.search).get("from-results");
  if (!visit) return;

  let resultsUrl;
  try {
    const saved = JSON.parse(sessionStorage.getItem("fox2-about-visit"));
    if (!saved || saved.visit !== visit) return;
    resultsUrl = new URL(saved.resultsUrl);
  } catch {
    return;
  }

  if (resultsUrl.origin !== window.location.origin || resultsUrl.pathname !== "/graphs/") return;
  const link = document.getElementById("return-to-results");
  link.href = resultsUrl.href;
  link.hidden = false;
})();
