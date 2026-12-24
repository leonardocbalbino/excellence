import { describe, expect, it } from 'vitest';
import { decodeSnapshot } from '../application/access-events.service';
import { newDeviceCode, parseAgentToken } from './device-code';
import { jpegSize } from './jpeg';

/** JPEG mínimo: SOI, um APP0 curto e o SOF0 com altura e largura. */
function fakeJpeg(width: number, height: number): Uint8Array {
  return new Uint8Array([
    0xff,
    0xd8,
    0xff,
    0xe0,
    0x00,
    0x04,
    0x00,
    0x00,
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    0x03,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ]);
}

describe('jpegSize', () => {
  it('lê largura e altura do marcador SOF', () => {
    expect(jpegSize(fakeJpeg(600, 800))).toEqual({ width: 600, height: 800 });
  });

  it('recusa o que não é JPEG', () => {
    expect(jpegSize(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0]))).toBeNull();
    expect(jpegSize(new Uint8Array([0xff, 0xd8]))).toBeNull();
  });
});

describe('códigos dos leitores', () => {
  it('têm 8 dígitos com o prefixo do tipo', () => {
    expect(newDeviceCode('resident')).toMatch(/^1\d{7}$/);
    expect(newDeviceCode('visitor')).toMatch(/^2\d{7}$/);
    expect(newDeviceCode('vehicle')).toMatch(/^3\d{7}$/);
  });
});

describe('parseAgentToken', () => {
  const id = '01900000-0000-7000-8000-000000000001';

  it('separa id e segredo', () => {
    expect(parseAgentToken(`agt_${id}.abcdefghijklmnopqrstuvwxyz012345`)).toEqual({
      id,
      secret: 'abcdefghijklmnopqrstuvwxyz012345',
    });
  });

  it('recusa formatos diferentes', () => {
    expect(parseAgentToken(undefined)).toBeNull();
    expect(parseAgentToken(`${id}.abcdefghijklmnopqrstuvwxyz`)).toBeNull();
    expect(parseAgentToken(`agt_${id}.curto`)).toBeNull();
  });
});

describe('decodeSnapshot', () => {
  it('aceita JPEG e descarta o resto', () => {
    const jpeg = Buffer.from(fakeJpeg(10, 10)).toString('base64');
    expect(decodeSnapshot(jpeg)?.length).toBe(fakeJpeg(10, 10).length);
    expect(decodeSnapshot(Buffer.from('não é foto').toString('base64'))).toBeNull();
    expect(decodeSnapshot(null)).toBeNull();
  });
});
