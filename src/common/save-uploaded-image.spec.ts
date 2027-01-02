import { BadRequestException } from '@nestjs/common';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  resolveImageExtensionFromBytes,
  saveUploadedImage,
} from './save-uploaded-image.js';

describe('saveUploadedImage', () => {
  let tempDir: string | undefined;

  afterEach(async () => {
    vi.restoreAllMocks();
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
      tempDir = undefined;
    }
  });

  it('detects JPG, PNG, and WebP from magic bytes', () => {
    expect(resolveImageExtensionFromBytes(Buffer.from([0xff, 0xd8, 0xff]))).toBe(
      '.jpg',
    );
    expect(
      resolveImageExtensionFromBytes(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe('.png');
    expect(
      resolveImageExtensionFromBytes(
        Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'binary'),
      ),
    ).toBe('.webp');
    expect(
      resolveImageExtensionFromBytes(Buffer.from('%PDF-1.4', 'ascii')),
    ).toBeNull();
  });

  it('rejects non-image files even when filename ends with .jpg', async () => {
    await expect(
      saveUploadedImage(
        {
          buffer: Buffer.from('MZ-executable-content'),
          originalname: 'fake.jpg',
          mimetype: 'image/jpeg',
          size: 21,
        },
        'lelang',
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('saves valid PNG file and returns relative uploads path', async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'panenara-upload-test-'));
    vi.spyOn(process, 'cwd').mockReturnValue(tempDir);

    const relPath = await saveUploadedImage(
      {
        buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        originalname: 'apel.png',
        mimetype: 'image/png',
        size: 8,
      },
      'lelang',
    );

    expect(relPath).toMatch(/^uploads\/lelang\/.+\.png$/);
  });
});
