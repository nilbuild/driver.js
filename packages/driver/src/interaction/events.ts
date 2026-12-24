import { Context } from "../core/context";
import { refreshActiveHighlight } from "../tour/highlight";
import { getFocusableElements } from "../core/utils";
import { isPageInteractive, stepOption } from "../core/options";
import { initGate } from "./gate";
import {
  handledKeys,
  isFocusInPlay,
  isKeyCarriedOverFromEarlierStep,
  isKeyInPlay,
  keyId,
  trackPressedKeys,
} from "./keys";
import { ALLOWED_CLASS } from "../tour/allowed";

export function requireRefresh(ctx: Context) {
  const resizeTimeout = ctx.state.__resizeTimeout;
  if (resizeTimeout) {
    window.cancelAnimationFrame(resizeTimeout);
  }

  ctx.state.__resizeTimeout = window.requestAnimationFrame(() => refreshActiveHighlight(ctx));
}

function onActiveElementResize(ctx: Context) {
  const rect = ctx.state.__activeElement?.getBoundingClientRect();
  if (!rect || (rect.width === 0 && rect.height === 0)) {
    return;
  }

  requireRefresh(ctx);
}

function trapFocus(ctx: Context, e: KeyboardEvent) {
  const isActivated = ctx.state.isInitialized;
  if (!isActivated) {
    return;
  }

  const isTabKey = e.key === "Tab" || e.keyCode === 9;
  if (!isTabKey || isPageInteractive(ctx)) {
    return;
  }

  const activeElement = ctx.state.__activeElement;
  const popoverEl = ctx.state.popover?.wrapper;
  const blockedElement =
    stepOption(ctx, ctx.state.activeStep, "disableActiveInteraction") === true ? ctx.state.activeElement : undefined;

  const focusableEls = [
    ...new Set(
      getFocusableElements([
        ...(popoverEl ? [popoverEl] : []),
        ...(activeElement && !blockedElement ? [activeElement] : []),
        ...Array.from(document.querySelectorAll(`.${ALLOWED_CLASS}`)),
      ])
    ),
  ];

  e.preventDefault();

  const direction = e.shiftKey ? -1 : 1;
  const currentIndex = focusableEls.indexOf(document.activeElement as HTMLElement);
  const startIndex = currentIndex === -1 && direction === -1 ? focusableEls.length : currentIndex;

  for (let offset = 1; offset <= focusableEls.length; offset++) {
    const index =
      (((startIndex + direction * offset) % focusableEls.length) + focusableEls.length) % focusableEls.length;
    const candidate = focusableEls[index];
    // An allowed ancestor can also contain the blocked highlight.
    if (blockedElement?.contains(candidate) && !popoverEl?.contains(candidate)) {
      continue;
    }

    candidate.focus();
    if (candidate.matches(":focus")) {
      return;
    }
  }
}

function onKeydownCapture(ctx: Context, e: KeyboardEvent) {
  handledKeys(ctx).add(keyId(e));

  if (isKeyInPlay(ctx, e.composedPath()) || isFocusInPlay(ctx)) {
    ctx.state.__widgetKey = keyId(e);
  }
}

function onKeydownBubble(ctx: Context, e: KeyboardEvent) {
  const id = keyId(e);
  if (!e.defaultPrevented && ctx.state.__widgetKey !== id) {
    handledKeys(ctx).delete(id);
  }
}

function onKeyup(ctx: Context, e: KeyboardEvent) {
  const allowKeyboardControl = ctx.config.allowKeyboardControl ?? true;
  const wasHandledByApp = handledKeys(ctx).delete(keyId(e));
  const isCarriedOver = isKeyCarriedOverFromEarlierStep(ctx, e);
  ctx.state.__pressedKeys?.delete(keyId(e));
  if (ctx.state.__widgetKey === keyId(e)) {
    ctx.state.__widgetKey = undefined;
  }

  if (!allowKeyboardControl || wasHandledByApp || isCarriedOver || isFocusInPlay(ctx)) {
    return;
  }

  if (e.key === "Escape") {
    ctx.tour.escape();
  } else if (e.key === "ArrowRight") {
    ctx.tour.arrowRight();
  } else if (e.key === "ArrowLeft") {
    ctx.tour.arrowLeft();
  }
}

export function initEvents(ctx: Context) {
  if (ctx.state.__events) {
    return;
  }

  const onWindowKeyup = (e: KeyboardEvent) => onKeyup(ctx, e);
  const onWindowKeydown = (e: KeyboardEvent) => {
    onKeydownBubble(ctx, e);
    trapFocus(ctx, e);
  };
  const onWindowKeydownCapture = (e: KeyboardEvent) => onKeydownCapture(ctx, e);
  const onWindowResize = () => requireRefresh(ctx);
  // captured, so a panel scrolling inside the page moves the highlight too (scroll doesn't bubble); not the popover's own
  const onWindowScroll = (event: Event) => {
    if (event.target instanceof Node && ctx.state.popover?.wrapper.contains(event.target)) {
      return;
    }

    requireRefresh(ctx);
  };

  ctx.state.__events = {
    onKeyup: onWindowKeyup,
    onKeydown: onWindowKeydown,
    onKeydownCapture: onWindowKeydownCapture,
    onResize: onWindowResize,
    onScroll: onWindowScroll,
  };

  if (typeof ResizeObserver !== "undefined") {
    ctx.state.__resizeObserver = new ResizeObserver(() => onActiveElementResize(ctx));
  }

  const openObserver = new MutationObserver(() => requireRefresh(ctx));
  openObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["open"], subtree: true });
  ctx.state.__openObserver = openObserver;

  const teardownGate = initGate(ctx);
  const teardownKeys = trackPressedKeys(ctx);
  ctx.state.__teardownGate = () => {
    teardownGate();
    teardownKeys();
  };
  window.addEventListener("keydown", onWindowKeydownCapture, true);
  window.addEventListener("keyup", onWindowKeyup, false);
  window.addEventListener("keydown", onWindowKeydown, false);
  window.addEventListener("resize", onWindowResize);
  window.addEventListener("scroll", onWindowScroll, true);
  document.addEventListener("close", onWindowResize, true);
}

export function destroyEvents(ctx: Context) {
  const events = ctx.state.__events;
  if (!events) {
    return;
  }

  window.removeEventListener("keyup", events.onKeyup);
  window.removeEventListener("keydown", events.onKeydown);
  window.removeEventListener("keydown", events.onKeydownCapture, true);
  ctx.state.__teardownGate?.();
  ctx.state.__resizeObserver?.disconnect();
  ctx.state.__openObserver?.disconnect();
  window.removeEventListener("resize", events.onResize);
  document.removeEventListener("close", events.onResize, true);
  window.removeEventListener("scroll", events.onScroll, true);
}
