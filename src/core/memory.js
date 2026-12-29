// One memory area of the controller. Words are stored with the high byte first.

import { wrap } from './types.js';

export class Memory {
  constructor(size) {
    this.bytes = new Uint8Array(size);
    this.view = new DataView(this.bytes.buffer);
  }

  read(type, byte, bit) {
    switch (type) {
      case 'Bool': return Boolean((this.bytes[byte] >> bit) & 1);
      case 'Byte': return this.bytes[byte];
      case 'Word': return this.view.getUint16(byte);
      case 'Int': return this.view.getInt16(byte);
      case 'DWord': return this.view.getUint32(byte);
      case 'Real': return this.view.getFloat32(byte);
      default: return this.view.getInt32(byte);
    }
  }

  write(type, byte, bit, value) {
    const v = wrap(type, value);
    switch (type) {
      case 'Bool':
        if (v) this.bytes[byte] |= 1 << bit;
        else this.bytes[byte] &= ~(1 << bit);
        break;
      case 'Byte': this.bytes[byte] = v; break;
      case 'Word': case 'Int': this.view.setUint16(byte, v & 0xffff); break;
      case 'Real': this.view.setFloat32(byte, v); break;
      default: this.view.setInt32(byte, v | 0);
    }
  }

  clear(from = 0) {
    this.bytes.fill(0, from);
  }

  copyFrom(other) {
    this.bytes.set(other.bytes);
  }
}
