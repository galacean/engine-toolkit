import { Camera, MeshRenderer, PrimitiveMesh, UnlitMaterial, WebGLEngine } from "@galacean/engine";
import { FramebufferPicker } from "@galacean/engine-toolkit-framebuffer-picker";
import { expect } from "chai";

it("reads the renderer ID from the picker's color buffer", async () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const engine = await WebGLEngine.create({ canvas });
  try {
    const root = engine.sceneManager.activeScene.createRootEntity();
    const camera = root.createChild();
    camera.transform.setPosition(0, 0, 5);
    camera.addComponent(Camera);
    const picker = camera.addComponent(FramebufferPicker);
    picker.frameBufferSize.set(64, 64);
    const renderer = root.addComponent(MeshRenderer);
    renderer.mesh = PrimitiveMesh.createCuboid(engine, 1, 1, 1);
    renderer.setMaterial(new UnlitMaterial(engine));
    engine.update();

    expect(await picker.pick(32, 32)).to.equal(renderer);
    expect(await picker.pick(0, 0)).to.be.undefined;
  } finally {
    engine.destroy();
  }
});
