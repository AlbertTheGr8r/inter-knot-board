// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { IkProxy } from "./ik-proxy";

class TestDialog extends HTMLElement {}
customElements.define("ui-dialog", TestDialog);

const closeDialog = (proxy: IkProxy): void => {
  proxy
    .querySelector("ui-dialog")
    ?.dispatchEvent(
      new CustomEvent("openchange", { detail: { value: false } }),
    );
};

describe("IkProxy description", () => {
  it("uses the identity subtitle as the dialog description", async () => {
    const proxy = new IkProxy();
    document.body.append(proxy);
    await proxy.updateComplete;

    const description = proxy.querySelector("ui-dialog-description");
    expect(description).not.toBeNull();
    expect(description?.textContent).toContain("Local profile");

    proxy.remove();
  });
});

describe("IkProxy lifecycle", () => {
  it("reports closes after the element reconnects", async () => {
    const proxy = new IkProxy();
    document.body.append(proxy);
    await proxy.updateComplete;

    const closed = vi.fn();
    proxy.addEventListener("ik-proxy-closed", closed);

    closeDialog(proxy);
    expect(closed).toHaveBeenCalledTimes(1);

    proxy.remove();
    document.body.append(proxy);
    await proxy.updateComplete;

    closeDialog(proxy);
    expect(closed).toHaveBeenCalledTimes(2);
    proxy.remove();
  });
});
