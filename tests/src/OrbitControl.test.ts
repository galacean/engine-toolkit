import { Camera, WebGLEngine } from "@galacean/engine";
import { OrbitControl } from "@galacean/engine-toolkit-controls";
import { expect } from "chai";

const canvasDOM = document.createElement("canvas");
canvasDOM.width = 1024;
canvasDOM.height = 1024;

describe("orbit control test", function () {
  let orbitControl: OrbitControl;
  before(async () => {
    document.body.appendChild(canvasDOM);
    const engine = await WebGLEngine.create({ canvas: canvasDOM });
    const node = engine.sceneManager.activeScene.createRootEntity();
    node.transform.setPosition(0, 0, 10);
    node.addComponent(Camera);
    orbitControl = node.addComponent(OrbitControl);
  });

  after(() => {
    orbitControl.engine.destroy();
    canvasDOM.remove();
  });

  it("constructor", () => {
    expect(orbitControl.autoRotate).to.eq(false);
    expect(orbitControl.autoRotateSpeed).to.eq(Math.PI);
  });

  it("starts a new pinch when a finger is replaced between updates", () => {
    const { engine, cameraTransform } = orbitControl;
    const send = (type: string, pointerId: number, clientX: number) => {
      const buttons = type === "down" || type === "move" ? 1 : 0;
      canvasDOM.dispatchEvent(
        new PointerEvent("pointer" + type, { pointerType: "touch", pointerId, clientX, buttons })
      );
    };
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
