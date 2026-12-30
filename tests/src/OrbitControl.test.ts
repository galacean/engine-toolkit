import { Camera, WebGLEngine } from "@galacean/engine";
import { OrbitControl } from "@galacean/engine-toolkit-controls";
import { expect } from "chai";

describe("orbit control test", function () {
  let canvasDOM: HTMLCanvasElement;
  let orbitControl: OrbitControl;
  beforeEach(async () => {
    canvasDOM = document.createElement("canvas");
    document.body.appendChild(canvasDOM);
    const engine = await WebGLEngine.create({ canvas: canvasDOM });
    const node = engine.sceneManager.activeScene.createRootEntity();
    node.transform.setPosition(0, 0, 10);
    node.addComponent(Camera);
    orbitControl = node.addComponent(OrbitControl);
  });

  afterEach(() => {
    orbitControl.engine.destroy();
    canvasDOM.remove();
  });

  it("constructor", () => {
    expect(orbitControl.autoRotate).to.eq(false);
    expect(orbitControl.autoRotateSpeed).to.eq(Math.PI);
  });

  function send(
    type: string,
    pointerId: number,
    clientX: number,
    buttons = type === "down" || type === "move" ? 1 : 0
  ) {
    canvasDOM.dispatchEvent(new PointerEvent("pointer" + type, { pointerType: "touch", pointerId, clientX, buttons }));
  }

  it("ignores rounding noise when both fingers move together on a scaled canvas", () => {
    const { engine, cameraTransform } = orbitControl;
    canvasDOM.style.cssText = "position: fixed; left: 0; width: 375px";
    engine.canvas.setResolution(300, 300);
    send("down", 1, 21);
    send("down", 2, 71);
    engine.update();
    send("move", 1, 31);
    send("move", 2, 81);
    engine.update();
    expect(cameraTransform.position.length()).to.be.closeTo(10, 1e-5);

    send("move", 2, 82);
    engine.update();
    expect(cameraTransform.position.length()).to.be.lessThan(10);
  });

  it("keeps the last pinch movement and resets when a finger re-enters without a down", () => {
    const { engine, cameraTransform } = orbitControl;
    send("down", 1, 20);
    send("down", 2, 120);
    engine.update();
    send("leave", 1, -10, 1);
    engine.update();
    const radius = cameraTransform.position.length();
    expect(radius).to.be.lessThan(10);

    // Both fingers move right by 30, but the returning finger has no previous position.
    send("move", 1, 20);
    send("move", 2, 150);
    engine.update();
    expect(cameraTransform.position.length()).to.be.closeTo(radius, 1e-5);

    send("move", 2, 140);
    engine.update();
    expect(cameraTransform.position.length()).to.be.greaterThan(radius);
  });

  it("starts a new pinch when a finger is replaced between updates", () => {
    const { engine, cameraTransform } = orbitControl;
    send("down", 1, 50);
    send("down", 2, 150);
    engine.update();
    send("up", 1, 50);
    send("leave", 1, 50);
    send("down", 1, 5);
    send("move", 1, 10);
    engine.update();
    expect(cameraTransform.position.length()).to.be.closeTo(10, 1e-5);

    // Listening can resume mid-touch, with no new down to reset the pinch.
    orbitControl.enabled = false;
    send("up", 1, 10);
    send("leave", 1, 10);
    engine.update();
    send("move", 3, 15);
    engine.update();
    orbitControl.enabled = true;
    engine.update();
    expect(cameraTransform.position.length()).to.be.closeTo(10, 1e-5);

    send("move", 3, 20);
    engine.update();
    expect(cameraTransform.position.length()).to.be.greaterThan(10);
  });
});
