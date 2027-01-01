import {
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024;

function detectImageMimeFromBytes(buffer: Buffer): string | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

const ALLOWED_ROLES = new Set([
  'guest',
  'petani',
  'pembeli_investor',
  'admin',
  'super_admin',
]);

export interface UploadedImageFile {
  buffer: Buffer;
  mimetype: string;
  originalname: string;
  size: number;
}

export interface FruitClassificationResponse {
  success: boolean;
  fruit: string;
  fruit_en?: string;
  quality?: string;
  grade: string;
  confidence: number;
  price_multiplier: number;
  predicted_price?: number | null;
  raw_label?: string;
  good_probability?: number;
  bad_probability?: number;
  needs_review?: boolean;
  review_threshold?: number;
  temperature_used?: number;
  grade_note?: string;
  top_predictions?: Array<{
    label: string;
    fruit: string;
    quality: string;
    probability: number;
  }>;
}

export interface ChatResponse {
  answer: string;
  sources: Array<{
    source: string;
    category: string;
    score: number;
    role_scope: string;
    content: string;
  }>;
  role: string;
  blocked?: boolean;
  mode?: string;
}

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);
  private readonly baseUrl: string;
  private readonly internalApiKey: string;

  constructor(private readonly configService: ConfigService) {
    const rawUrl =
      this.configService.get<string>('AI_SERVICE_URL') ?? 'http://127.0.0.1:8001';
    this.baseUrl = rawUrl.replace(/\/+$/, '');
    this.internalApiKey = (
      this.configService.get<string>('AI_INTERNAL_API_KEY') ?? ''
    ).trim();
  }

  private buildHeaders(extra?: Record<string, string>): Record<string, string> {
    return {
      ...(this.internalApiKey ? { 'X-Internal-Api-Key': this.internalApiKey } : {}),
      ...extra,
    };
  }

  normalizeRole(rawRole?: unknown): string {
    if (typeof rawRole !== 'string') return 'guest';
    const normalized = rawRole.trim().toLowerCase();
    return ALLOWED_ROLES.has(normalized) ? normalized : 'guest';
  }

  async getHealth(): Promise<Record<string, unknown>> {
    try {
      const response = await fetch(`${this.baseUrl}/internal/health`, {
        method: 'GET',
        headers: this.buildHeaders(),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        return {
          status: 'unavailable',
          ai_service_reachable: false,
          http_status: response.status,
          price_prediction_model: {
            loaded: false,
            error: 'model_harga_buah.pkl tidak tersedia di Model_capstone.',
          },
        };
      }

      const data = (await response.json()) as Record<string, unknown>;
      return {
        ...data,
        ai_service_reachable: true,
      };
    } catch (error) {
      this.logger.warn(`AI service health check gagal: ${String(error)}`);
      return {
        status: 'unavailable',
        ai_service_reachable: false,
        error:
          'Service AI Python belum aktif. Jalankan D:\\backend-Panenara\\ai-service\\app.py terlebih dahulu.',
        price_prediction_model: {
          loaded: false,
          error: 'model_harga_buah.pkl tidak tersedia di Model_capstone.',
        },
      };
    }
  }

  async classifyFruit(
    file: UploadedImageFile | undefined,
  ): Promise<FruitClassificationResponse> {
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('File gambar buah wajib diunggah (field: file).');
    }

    const rawMime = (file.mimetype ?? '').toLowerCase();
    const detectedMime = detectImageMimeFromBytes(file.buffer);
    const effectiveMime =
      ALLOWED_IMAGE_MIME_TYPES.has(rawMime) && detectedMime
        ? detectedMime
        : rawMime === 'application/octet-stream' && detectedMime
          ? detectedMime
          : null;

    if (!effectiveMime) {
      throw new BadRequestException(
        'Format gambar tidak didukung atau file rusak. Gunakan JPG, PNG, atau WebP.',
      );
    }

    if (file.size > MAX_IMAGE_SIZE_BYTES || file.buffer.length > MAX_IMAGE_SIZE_BYTES) {
      throw new BadRequestException('Ukuran gambar maksimal 5 MB.');
    }

    const formData = new FormData();
    const blobBytes = new Uint8Array(file.buffer);
    const blob = new Blob([blobBytes], { type: effectiveMime });
    formData.append('file', blob, file.originalname || 'fruit.jpg');

    try {
      const response = await fetch(`${this.baseUrl}/internal/classify-fruit`, {
        method: 'POST',
        headers: this.buildHeaders(),
        body: formData,
        signal: AbortSignal.timeout(25000),
      });

      if (!response.ok) {
        const detail = await this.extractDetail(response);
        if (response.status >= 400 && response.status < 500) {
          throw new HttpException(detail, response.status);
        }
        throw new ServiceUnavailableException(
          detail || 'Layanan klasifikasi buah sedang bermasalah.',
        );
      }

      return (await response.json()) as FruitClassificationResponse;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      this.logger.error(`Gagal memanggil /internal/classify-fruit: ${String(error)}`);
      throw new ServiceUnavailableException(
        'Layanan AI klasifikasi buah tidak dapat dijangkau. Pastikan service Python berjalan.',
      );
    }
  }

  async chat(question: string, verifiedRole?: unknown): Promise<ChatResponse> {
    const trimmed = question.trim();
    if (trimmed.length < 2) {
      throw new BadRequestException('Pertanyaan minimal 2 karakter.');
    }

    const role = this.normalizeRole(verifiedRole);

    try {
      const response = await fetch(`${this.baseUrl}/internal/chat`, {
        method: 'POST',
        headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          question: trimmed,
          role,
          top_k: 3,
        }),
        signal: AbortSignal.timeout(20000),
      });

      if (!response.ok) {
        const detail = await this.extractDetail(response);
        if (response.status >= 400 && response.status < 500) {
          throw new HttpException(detail, response.status);
        }
        throw new ServiceUnavailableException(
          detail || 'Layanan chatbot AI sedang bermasalah.',
        );
      }

      return (await response.json()) as ChatResponse;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      this.logger.error(`Gagal memanggil /internal/chat: ${String(error)}`);
      throw new ServiceUnavailableException(
        'Layanan AI chatbot tidak dapat dijangkau. Pastikan service Python berjalan.',
      );
    }
  }

  private async extractDetail(response: Response): Promise<string> {
    try {
      const json = (await response.json()) as { detail?: string; message?: string };
      return json.detail ?? json.message ?? `HTTP ${response.status}`;
    } catch {
      return `HTTP ${response.status}`;
    }
  }
}
