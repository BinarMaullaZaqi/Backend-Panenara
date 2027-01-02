import { BadRequestException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { UploadedImageFile } from '../ai/ai.service.js';

export function resolveImageExtensionFromBytes(buffer: Buffer): string | null {
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return '.jpg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return '.png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  return null;
}

export async function saveUploadedImage(
  file: UploadedImageFile,
  subDir: string,
): Promise<string> {
  if (!file?.buffer?.length) {
    throw new BadRequestException('File gambar tidak boleh kosong.');
  }

  const ext = resolveImageExtensionFromBytes(file.buffer);
  if (!ext) {
    throw new BadRequestException(
      'Format gambar harus berupa JPG, PNG, atau WebP.',
    );
  }

  const filename = `${randomUUID()}${ext}`;
  const targetDir = join(process.cwd(), 'uploads', subDir);
  await mkdir(targetDir, { recursive: true });
  await writeFile(join(targetDir, filename), file.buffer);
  return `uploads/${subDir}/${filename}`;
}
