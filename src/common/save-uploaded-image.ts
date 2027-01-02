import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';

import type { UploadedImageFile } from '../ai/ai.service.js';

function resolveImageExtension(file: UploadedImageFile): string {
  const buf = file.buffer;
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return '.jpg';
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47
  ) {
    return '.png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return '.webp';
  }
  const ext = extname(file.originalname || '').toLowerCase();
  return ext === '.jpg' || ext === '.jpeg' || ext === '.png' || ext === '.webp'
    ? ext
    : '.jpg';
}

export async function saveUploadedImage(
  file: UploadedImageFile,
  subDir: string,
): Promise<string> {
  const filename = `${randomUUID()}${resolveImageExtension(file)}`;
  const targetDir = join(process.cwd(), 'uploads', subDir);
  await mkdir(targetDir, { recursive: true });
  await writeFile(join(targetDir, filename), file.buffer);
  return `uploads/${subDir}/${filename}`;
}
