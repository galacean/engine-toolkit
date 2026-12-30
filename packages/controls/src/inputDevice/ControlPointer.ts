import { InputManager, MathUtil, PointerButton, PointerPhase, Vector3 } from "@galacean/engine";
import { OrbitControl } from "../OrbitControl";
import { ControlHandlerType } from "../enums/ControlHandlerType";
import { IControlInput } from "./IControlInput";

enum DeltaType {
  Moving,
  Distance,
  None
}

export class ControlPointer implements IControlInput {
  private _deltaType: DeltaType = DeltaType.None;
  private _handlerType: ControlHandlerType = ControlHandlerType.None;
  private _frameIndex: number = 0;
  private _lastUsefulFrameIndex: number = -1;
  onUpdateHandler(input: InputManager): ControlHandlerType {
    ++this._frameIndex;
    const { pointers } = input;
    switch (pointers.length) {
      case 1:
        if (input.isPointerHeldDown(PointerButton.Secondary)) {
          this._updateType(ControlHandlerType.PAN, DeltaType.Moving);
        } else if (input.isPointerHeldDown(PointerButton.Auxiliary)) {
          this._updateType(ControlHandlerType.ZOOM, DeltaType.Moving);
        } else if (input.isPointerHeldDown(PointerButton.Primary)) {
          this._updateType(ControlHandlerType.ROTATE, DeltaType.Moving);
        } else {
          // When `onPointerMove` happens on the same frame as `onPointerUp`
          // Need to record the movement of this frame
          const { deltaPosition } = input.pointers[0];
          if (deltaPosition.x !== 0 && deltaPosition.y !== 0) {
            if (input.isPointerUp(PointerButton.Secondary)) {
              this._updateType(ControlHandlerType.PAN, DeltaType.Moving);
            } else if (input.isPointerUp(PointerButton.Auxiliary)) {
              this._updateType(ControlHandlerType.ZOOM, DeltaType.Moving);
            } else if (input.isPointerUp(PointerButton.Primary)) {
              this._updateType(ControlHandlerType.ROTATE, DeltaType.Moving);
            } else {
              this._updateType(ControlHandlerType.None, DeltaType.None);
            }
          } else {
            this._updateType(ControlHandlerType.None, DeltaType.None);
          }
        }
        break;
      case 2:
        this._updateType(ControlHandlerType.ZOOM, DeltaType.Distance);
        break;
      case 3:
        this._updateType(ControlHandlerType.PAN, DeltaType.Moving);
        break;
      default:
        this._updateType(ControlHandlerType.None, DeltaType.None);
        break;
    }
    return this._handlerType;
  }

  onUpdateDelta(control: OrbitControl, outDelta: Vector3): void {
    const { _frameIndex: frameIndex } = this;
    switch (this._deltaType) {
      case DeltaType.Moving:
        outDelta.x = 0;
        outDelta.y = 0;
        if (this._lastUsefulFrameIndex === frameIndex - 1) {
          const { pointers } = control.input;
          const length = pointers.length;
          for (let i = length - 1; i >= 0; i--) {
            const { deltaPosition } = pointers[i];
            outDelta.x += deltaPosition.x;
            outDelta.y += deltaPosition.y;
          }
          outDelta.x /= length;
          outDelta.y /= length;
        }
        break;
      case DeltaType.Distance: {
        const [a, b] = control.input.pointers;
        outDelta.set(0, 0, 0);
        if (this._lastUsefulFrameIndex === frameIndex - 1 && !control.input.isPointerDown(PointerButton.Primary)) {
          // Both distances must describe the current pair, even if a contact started with a move.
          const x = a.position.x - b.position.x;
          const y = a.position.y - b.position.y;
          const prevX = x - (a.deltaPosition.x - b.deltaPosition.x);
          const prevY = y - (a.deltaPosition.y - b.deltaPosition.y);
          const previous = Math.hypot(prevX, prevY);
          const current = Math.hypot(x, y);
          // The controls turn even a rounding error from scaled coordinates into a full zoom step.
          if (!MathUtil.equals(previous, current)) outDelta.y = previous - current;
        }
        // Keep this frame's movement, but a pointer can re-enter on a move without a new down.
        if (a.phase === PointerPhase.Leave || b.phase === PointerPhase.Leave) {
          this._lastUsefulFrameIndex = -1;
          return;
        }
        break;
      }
      default:
        break;
    }
    this._lastUsefulFrameIndex = frameIndex;
  }

  private _updateType(handlerType: ControlHandlerType, deltaType: DeltaType) {
    if (this._handlerType !== handlerType || this._deltaType !== deltaType) {
      this._handlerType = handlerType;
      this._deltaType = deltaType;
      this._lastUsefulFrameIndex = -1;
    }
  }
}
