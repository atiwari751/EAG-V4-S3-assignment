export function showPocketWatch(toggle, token) {
  const marker = "__stillPointCompanion";
  if (globalThis[marker]) {
    if (toggle) globalThis[marker].close();

    return;
  }

  const host = document.createElement("div");
  host.style.cssText = "all:initial!important;position:fixed!important;inset:0!important;z-index:2147483647!important;pointer-events:none!important";
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let closing = false;
  const root = host.attachShadow({ mode: "closed" });
  const hanger = document.createElement("div");
  hanger.style.cssText = "position:absolute;top:0;text-align:center;pointer-events:none";
  const chain = document.createElement("div");
  chain.style.cssText = "position:relative;overflow:hidden;pointer-events:none";
  const crown = document.createElement("div");
  crown.style.cssText = "position:absolute;z-index:1;top:100%;left:50%;transform:translate(-50%,-55%);width:30px;height:19px;border:1px solid #80521e;border-radius:7px;background:repeating-linear-gradient(90deg,#80521e 0 2px,#c48d3d 2px 4px,#ffdc75 4px 6px)";
  const frame = document.createElement("iframe");
  frame.title = "Still Point pocket watch";
  frame.style.cssText = "display:block;border:0;background:transparent;border-radius:50%;pointer-events:auto";
  const url = new URL(chrome.runtime.getURL("watch.html"));
  url.searchParams.set("token", token);
  frame.src = url.href;
  hanger.append(chain, crown, frame);
  root.append(hanger);

  function position() {
    const diameter = Math.max(1, Math.min(380, innerWidth - 16, innerHeight - 20));
    const length = Math.max(0, Math.min(Math.round(innerHeight / 2), innerHeight - diameter - 8));
    const gutter = Math.min(36, Math.max(8, innerWidth - diameter - 8));
    hanger.style.right = gutter + "px";
    frame.style.width = frame.style.height = diameter + "px";
    chain.style.height = length + "px";
    crown.style.top = length + "px";
    const links = Math.ceil(length / 10) + 1;
    while (chain.childElementCount > links) chain.lastChild.remove();
    while (chain.childElementCount < links) {
      const link = document.createElement("div");
      link.style.cssText = "box-sizing:border-box;width:15px;height:17px;margin:-1px auto -6px;border:3px solid #cfa452;border-top-color:#ffe8a6;border-bottom-color:#8a541e;border-radius:50%;box-shadow:0 1px 2px #321d0a8c";
      if (chain.childElementCount % 2) link.style.transform = "scaleX(.52)";
      chain.append(link);
    }
  }

  const extensionOrigin = `chrome-extension://${chrome.runtime.id}`;
  let ready = false;

  function receive(event) {
    if (event.source !== frame.contentWindow || event.origin !== extensionOrigin) return;
    if (event.data === "still-point-ready") {
      ready = true;
      clearTimeout(fallback);
    }
    if (event.data === "still-point-close") retract();
  }

  function escape(event) {
    if (event.key === "Escape") requestClose();
  }

  function requestClose() {
    if (closing) return;
    if (!ready) {
      retract();
      return;
    }
    frame.contentWindow.postMessage("still-point-close-request", extensionOrigin);
  }

  function retract() {
    if (closing) return;
    closing = true;
    clearTimeout(fallback);
    frame.style.pointerEvents = "none";
    if (reducedMotion) {
      dismiss();
      return;
    }
    hanger.getAnimations().forEach(animation => animation.cancel());
    const motion = hanger.animate(
      [{ transform: "translateY(0)" }, { transform: "translateY(-100%)" }],
      { duration: 420, easing: "cubic-bezier(.6,0,.8,.3)", fill: "forwards" }
    );
    motion.onfinish = dismiss;
  }

  function dismiss() {
    clearTimeout(fallback);
    removeEventListener("message", receive);
    removeEventListener("resize", position);
    removeEventListener("keydown", escape);
    host.remove();
    delete globalThis[marker];
  }

  const fallback = setTimeout(() => {
    dismiss();
    // The watch stays on the page; an injection failure has no window fallback.
  }, 4000);
  globalThis[marker] = { close: requestClose };
  addEventListener("message", receive);
  addEventListener("resize", position);
  addEventListener("keydown", escape);
  position();
  document.documentElement.append(host);
  if (!reducedMotion) {
    hanger.animate([{ transform: "translateY(-100%)" }, { transform: "translateY(0)" }], {
      duration: 480, easing: "cubic-bezier(.19,.8,.27,1)"
    });
  }
}
