import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module.js';

describe('AppModule', () => {
  it('compiles all modules and resolves guard/service dependencies', async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret';

    const mockDataSource = {
      isInitialized: true,
      options: { type: 'postgres' },
      entityMetadatas: [],
      getRepository: vi.fn(() => ({})),
      getTreeRepository: vi.fn(() => ({})),
      getMongoRepository: vi.fn(() => ({})),
      manager: {},
      destroy: vi.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DataSource)
      .useValue(mockDataSource)
      .compile();

    expect(moduleRef).toBeDefined();
    await moduleRef.close();
  });
});
