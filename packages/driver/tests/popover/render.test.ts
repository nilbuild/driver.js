import { afterEach, describe, expect, it, vi } from "vitest";
import { hints, type Hints } from "../../src/hints";
import type { DriveStep } from "../../src/driver";
import { createDriver, nextFrame, popoverDescription, pressKey, useDriverHarness } from "../utils";

useDriverHarness();

const description = () => document.querySelector<HTMLElement>(".driver-popover-description")!;

// stands in for a framework: builds its DOM in the container, hands back an unmount
function component(text: string) {
  const unmount = vi.fn();
  const render = vi.fn((container: HTMLElement) => {
    const root = document.createElement("div");
    root.className = "custom-content";
    root.innerHTML = `<p>${text}</p><input id="custom-input" /><button id="custom-button" type="button">Act</button>`;
    container.appendChild(root);
    return unmount;
  });

  return { render, unmount };
}

describe("popover render", () => {
  it("mounts its content in the description slot and shows it", () => {
    const { render } = component("Rich content");
    createDriver({ animate: false }).highlight({ element: "#intro", popover: { title: "Intro", render } });

    expect(render).toHaveBeenCalledTimes(1);
    expect(render.mock.calls[0][0]).toBe(description());
    expect(description().style.display).not.toBe("none");
    expect(description().querySelector(".custom-content")).not.toBeNull();
  });

  it("takes the place of description when both are set", () => {
    const { render } = component("From render");
    createDriver({ animate: false }).highlight({
      element: "#intro",
      popover: { title: "Intro", description: "From description", render },
    });

    expect(popoverDescription()).toContain("From render");
    expect(popoverDescription()).not.toContain("From description");
  });

  it("works without a title or description", () => {
    const { render } = component("Only content");
    createDriver({ animate: false }).highlight({ element: "#intro", popover: { render } });

    expect(document.querySelector(".driver-popover")).not.toBeNull();
    expect(popoverDescription()).toContain("Only content");
  });

  it("passes the hook options", () => {
    const { render } = component("x");
    const d = createDriver({
      animate: false,
      steps: [
        { element: "#intro", popover: { title: "One" } },
        { element: "#card-1", popover: { render } },
      ],
    });
    d.drive(1);

    expect(render.mock.calls[0][1]).toMatchObject({ index: 1, driver: d });
  });

  it("keeps the content mounted across popover updates", () => {
    const { render, unmount } = component("Stays");
    const d = createDriver({ animate: false });
    d.highlight({ element: "#intro", popover: { title: "Intro", render } });
    const mounted = description().querySelector(".custom-content");

    d.updatePopover({ title: "Renamed", description: "ignored while render is set" });
    d.refresh();

    expect(render).toHaveBeenCalledTimes(1);
    expect(unmount).not.toHaveBeenCalled();
    expect(description().querySelector(".custom-content")).toBe(mounted);
  });

  it("unmounts when the step changes, then mounts the next step's content", () => {
    const first = component("First");
    const second = component("Second");
    const steps: DriveStep[] = [
      { element: "#intro", popover: { title: "One", render: first.render } },
      { element: "#card-1", popover: { title: "Two", render: second.render } },
      { element: ".feature-list", popover: { title: "Three", description: "Plain" } },
    ];
    const d = createDriver({ animate: false, steps });
    d.drive();

    d.moveNext();
    expect(first.unmount).toHaveBeenCalledTimes(1);
    expect(popoverDescription()).toContain("Second");

    d.moveNext();
    expect(second.unmount).toHaveBeenCalledTimes(1);
    expect(popoverDescription()).toBe("Plain");
  });

  it("unmounts while the content is still in place", () => {
    let wasInPlace = false;
    const d = createDriver({ animate: false });
    d.highlight({
      element: "#intro",
      popover: {
        render: container => {
          const root = document.createElement("div");
          container.appendChild(root);
          return () => {
            wasInPlace = root.parentNode === container && container.isConnected;
            container.removeChild(root);
          };
        },
      },
    });

    expect(() => d.destroy()).not.toThrow();
    expect(wasInPlace).toBe(true);
  });

  it("unmounts when the tour is destroyed", () => {
    const { render, unmount } = component("x");
    const d = createDriver({ animate: false });
    d.highlight({ element: "#intro", popover: { title: "Intro", render } });

    d.destroy();

    expect(unmount).toHaveBeenCalledTimes(1);
  });

  it("accepts a render that returns nothing", () => {
    const d = createDriver({ animate: false });
    d.highlight({
      element: "#intro",
      popover: { title: "Intro", render: container => void (container.textContent = "Plain node") },
    });

    expect(popoverDescription()).toBe("Plain node");
    expect(() => d.destroy()).not.toThrow();
  });

  it("does not move the tour for clicks or arrow keys inside the content", async () => {
    const { render } = component("x");
    const steps: DriveStep[] = [
      { element: "#intro", popover: { title: "One", render } },
      { element: "#card-1", popover: { title: "Two" } },
    ];
    const d = createDriver({ animate: false, steps });
    d.drive();
    await nextFrame();

    document.querySelector<HTMLButtonElement>("#custom-button")!.click();
    expect(d.getActiveIndex()).toBe(0);

    const input = document.querySelector<HTMLInputElement>("#custom-input")!;
    input.focus();
    pressKey("ArrowRight");
    pressKey("Escape");
    await nextFrame();
    expect(d.isActive()).toBe(true);
    expect(d.getActiveIndex()).toBe(0);

    input.blur();
    pressKey("ArrowRight");
    await nextFrame();
    expect(d.getActiveIndex()).toBe(1);
  });
});

describe("hint popover render", () => {
  let active: Hints | undefined;

  afterEach(() => {
    active?.hide();
    active = undefined;
  });

  it("mounts on open and unmounts on close", () => {
    const { render, unmount } = component("Hint content");
    active = hints({ hints: [{ element: "#intro", id: "intro", popover: { title: "Hint", render } }] });
    active.show();
    active.open("intro");

    expect(popoverDescription()).toContain("Hint content");
    expect(render.mock.calls[0][1]).toMatchObject({ hints: active });

    active.close();
    expect(unmount).toHaveBeenCalledTimes(1);
  });
});
