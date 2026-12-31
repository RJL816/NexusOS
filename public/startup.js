// Independent of the React bundle so a startup failure has a way out.
(() => {
  const screen = document.getElementById("startup");
  const actions = document.getElementById("startActions");
  const reason = document.getElementById("startReason");
  const title = document.getElementById("startTitle");
  const retry = document.getElementById("startRetry");
  const exit = document.getElementById("startExit");
  let resolved = false;
  let watchdog;
  try {
    const preset = localStorage.getItem("nexus:opening");
    if (preset === "lake" || preset === "wave")
      screen.style.setProperty(
        "--opening-image",
        'url("./' + preset + '.png")',
      );
  } catch {}
  retry.onclick = () => location.reload();
  exit.hidden = !window.desktop;
  exit.onclick = () => window.desktop?.("close");
  function explain(message, slow = false) {
    if (resolved || !screen.isConnected) return;
    clearTimeout(watchdog);
    screen.dataset.issue = slow ? "slow" : "error";
    title.textContent = slow ? "仍在打开工作区" : "暂时无法打开工作区";
    reason.textContent = message;
    actions.hidden = false;
    if (!slow) {
      screen.setAttribute("role", "alert");
      retry.focus();
    }
  }
  function fail(event) {
    if (event.target?.tagName === "SCRIPT" || event.error)
      explain("界面未能载入，请重新打开。若多次出现，请检查安装文件是否完整。");
  }
  window.addEventListener("error", fail, true);
  watchdog = setTimeout(
    () =>
      explain("资料较多时可能需要一些时间。你可以继续等待，或重新载入。", true),
    12000,
  );
  window.addEventListener("nexus-start-failed", (e) => explain(e.detail), {
    once: true,
  });
  window.addEventListener(
    "nexus-first-frame",
    async () => {
      resolved = true;
      clearTimeout(watchdog);
      window.removeEventListener("error", fail, true);
      // Avoid a blank frame while the actual desktop wallpaper is decoding.
      const wallpaper = document.querySelector(".desktop > .wall");
      const src =
        wallpaper &&
        getComputedStyle(wallpaper).backgroundImage.match(
          /^url\("(.+)"\)$/,
        )?.[1];
      if (src) {
        const img = new Image();
        img.src = src;
        await Promise.race([
          img.decode().catch(() => {}),
          new Promise((r) => setTimeout(r, 450)),
        ]);
      }
      requestAnimationFrame(() => {
        screen.inert = true;
        screen.dataset.fade = "";
        if (matchMedia("(prefers-reduced-motion: reduce)").matches)
          return screen.remove();
        screen.addEventListener("transitionend", () => screen.remove(), {
          once: true,
        });
        setTimeout(() => screen.remove(), 330);
      });
    },
    { once: true },
  );
})();
